// Stellar Instaward round three: the ten-merchant pilot run.
//
// Creates the ten pilot merchants in a throwaway LOCAL database, sends payments
// through the real backend code (credit -> settlement split), pays out from every
// wallet, then checks the balances and looks every transaction up on the ledger.
// Writes the report, the transaction list and the statements (CSV and PDF).
//
//   STRESS_MONGO_URI='mongodb://127.0.0.1:27017/pilot_run?replicaSet=rs' \
//     node backend/scripts/stellar-pilot-run.js --mode=mock
//   ... --mode=live --out=docs/stellar-round3        (real Stellar TESTNET)
//
// Rounds 1-3 settle instantly, one transaction per payment. Every merchant then
// switches to end of day, and rounds 4-6 are settled in two batches.
//
//   --mode=mock  (default) in-memory ledger, no network
//   --mode=live  needs PAYCHAIN_MASTER_SECRET_KEY (holding ~2,000 test USDC),
//                USDC_ISSUER_ADDRESS and ENCRYPTION_MASTER_KEY
//
// Payments are test payments: no M-PESA, bank, SMS or email is involved.
import dotenv from 'dotenv';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

dotenv.config({ path: new URL('../.env', import.meta.url).pathname });
const args = Object.fromEntries(process.argv.slice(2).map((a) => a.replace(/^--/, '').split('=')));
const LIVE = args.mode === 'live';
const die = (msg) => { console.error(`\n✖ ${msg}\n`); process.exit(1); };

// It creates merchants, so never anything but a local database.
const mongoUri = process.env.STRESS_MONGO_URI || '';
const host = (mongoUri.match(/^mongodb(?:\+srv)?:\/\/(?:[^@/]*@)?([^/:?,]+)/) || [])[1];
if (!['localhost', '127.0.0.1'].includes(host)) die(`Set STRESS_MONGO_URI to a throwaway local replica set (got "${host || 'nothing'}").`);
process.env.MONGO_URI = mongoUri;

const { default: mongoose } = await import('mongoose');
const StellarSdk = await import('@stellar/stellar-sdk');
const { default: Merchant } = await import('../models/Merchant.js');
const { default: StellarLedgerEntry } = await import('../models/StellarLedgerEntry.js');
const { default: StellarBatch } = await import('../models/StellarBatch.js');
const { default: Transaction } = await import('../models/Transaction.js');
const settlement = await import('../services/stellarSettlementService.js');
const batches = await import('../services/stellarBatchService.js');
const health = await import('../services/stellarHealthService.js');
const statement = await import('../services/stellarStatementService.js');
const { buildStatementPdf } = await import('../services/stellarStatementPdf.js');
const { creditNcbaCollection } = await import('../services/ncbaLedgerService.js');
const stellar = await import('../utils/stellarHelper.js');
const { encryptKey } = await import('../utils/cryptoHelper.js');
const { PILOTS } = await import('./data/stellarPilots.js');
if (stellar.STELLAR_NETWORK === 'PUBLIC') die('Refusing to run: STELLAR_NETWORK is PUBLIC.');

const INSTANT_ROUNDS = 3;
const BATCHED_ROUNDS = [2, 1]; // payments each before each sweep
const PAYOUTS_EACH = 8;
const AMOUNTS = [1500, 3200, 950, 4800, 2100];
const RUN_ID = crypto.randomBytes(3).toString('hex');
const failures = [];
const check = (name, ok, detail = '') => { if (!ok) { failures.push(`${name}: ${detail}`); console.error(`  ✖ ${name}: ${detail}`); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const near = (a, b, by) => Math.abs(a - b) <= by;
const inGroups = async (items, size, fn) => {
  const out = [];
  for (let i = 0; i < items.length; i += size) out.push(...await Promise.all(items.slice(i, i + size).map(fn)));
  return out;
};
const startedAt = new Date();

// ── Mock ledger ─────────────────────────────────────────────────────────
const wallets = new Map();
if (!LIVE) {
  const send = async (pub, delta, hooks) => {
    const hash = crypto.randomBytes(32).toString('hex');
    await hooks.onPrepared({ hash, expiresAt: new Date(Date.now() + 30_000) });
    wallets.set(pub, (wallets.get(pub) || 0) + delta);
    return hash;
  };
  settlement.__setStellarDeps({
    settle: (pub, amount, hooks) => send(pub, Number(amount), hooks),
    sweep: (enc, amount, hooks) => send(enc.slice(4), -Number(amount), hooks),
    balance: async (pub) => wallets.get(pub) || 0,
    settleBatch: async (payments, memo, hooks) => {
      const hash = await send(payments[0].destination, 0, hooks);
      payments.forEach((p) => wallets.set(p.destination, (wallets.get(p.destination) || 0) + p.amount));
      return hash;
    },
    lookup: async () => 'success',
    finalHash: async (hash) => hash,
    feeCharged: async () => 0.00001,
  });
}
const balanceOf = (pub) => (LIVE ? stellar.getWalletBalance(pub) : wallets.get(pub) || 0);
const masterPub = LIVE ? StellarSdk.Keypair.fromSecret(process.env.PAYCHAIN_MASTER_SECRET_KEY).publicKey() : 'MOCK_MASTER';
const masterBefore = LIVE ? await balanceOf(masterPub) : 0;
if (LIVE && masterBefore < 500) die(`The master wallet holds only ${masterBefore} test USDC; 500 is needed.`);

// ── Ten merchants ───────────────────────────────────────────────────────
console.log(`\nPilot run ${RUN_ID} (${LIVE ? 'Stellar testnet' : 'mock'})\n`);
await mongoose.connect(mongoUri);
health.recordNetworkEvents();
if (await Merchant.estimatedDocumentCount()) die('This database already has merchants in it. Use an empty one.');
await Promise.all([Merchant.init(), StellarBatch.init(), StellarLedgerEntry.init(), Transaction.init()]);

const pilots = await inGroups(PILOTS, 5, async (p) => {
  const i = PILOTS.indexOf(p);
  let wallet = { publicKey: `MOCK${i}`, encrypted: `ENC_MOCK${i}` };
  if (LIVE) {
    for (let attempt = 1; ; attempt++) {
      try { const w = await stellar.provisionMerchantWallet(); wallet = { publicKey: w.publicKey, encrypted: encryptKey(w.secretKey) }; break; }
      catch (err) { if (attempt === 4) throw err; await sleep(2000); }
    }
  }
  const doc = await Merchant.create({
    name: `${p.first} ${p.surname}`, email: `${p.slug}@example.test`, phone: `+2547000000${String(i).padStart(2, '0')}`,
    password: crypto.randomBytes(18).toString('base64') + 'aA1', businessName: p.businessName, businessType: p.businessType, county: p.county,
    isDemoMerchant: true, stellarPublicKey: wallet.publicKey, stellarEncryptedSecretKey: wallet.encrypted, settlementRule: p.rule,
  });
  return { ...p, id: doc._id, wallet: wallet.publicKey, credited: 0 };
});
console.log(`  ${pilots.length} merchants and wallets ready`);

// ── Payments ────────────────────────────────────────────────────────────
// One treasury wallet pays all ten merchants, so these land one after another.
const entryFor = async (ref) => {
  const until = Date.now() + 600_000;
  while (Date.now() < until) {
    const e = await StellarLedgerEntry.findOne({ sourceReference: ref }).lean();
    if (e && e.status !== 'pending') return e;
    await sleep(100);
  }
  return null;
};
let payments = 0;
const pay = async (pilot, round) => {
  const ref = `PILOT-${RUN_ID}-${pilot.slug}-${round + 1}`;
  const amount = AMOUNTS[(round + pilots.indexOf(pilot)) % AMOUNTS.length];
  const { netAmount } = await creditNcbaCollection({ merchant: await Merchant.findById(pilot.id), grossAmount: amount, bankRef: ref });
  pilot.credited += netAmount;
  payments++;
  return ref;
};
const control = pilots.find((p) => !p.rule.enabled);
for (let round = 0; round < INSTANT_ROUNDS; round++) {
  const refs = await Promise.all(pilots.map(async (p) => ({ p, ref: await pay(p, round) })));
  const entries = await Promise.all(refs.filter(({ p }) => round > 0 || p !== control).map(({ ref }) => entryFor(ref)));
  entries.forEach((e) => check('payment settled', e?.status === 'completed', `${e?.status} ${e?.errorMessage || ''}`));
  if (round === 0) {
    // One merchant starts with the rule off (nothing may convert), then turns it on.
    check('rule off converts nothing', await StellarLedgerEntry.countDocuments({ merchantId: control.id }) === 0, 'found entries');
    await settlement.saveSettlementRule(control.id, { enabled: true, stellarSharePercent: 25 });
  }
  console.log(`  payment round ${round + 1}/${INSTANT_ROUNDS} settled`);
}

// ── End-of-day batches ──────────────────────────────────────────────────
// Everyone moves to the daily schedule. The sweep is started by hand here
// instead of waiting for 23:59; from there on it is the same code.
for (const p of pilots) {
  const { enabled, stellarSharePercent } = settlement.getSettlementRule(await Merchant.findById(p.id).lean());
  await settlement.saveSettlementRule(p.id, { enabled, stellarSharePercent, schedule: 'daily' });
}
let nextRound = INSTANT_ROUNDS;
for (const rounds of BATCHED_ROUNDS) {
  for (let i = 0; i < rounds; i++, nextRound++) await Promise.all(pilots.map((p) => pay(p, nextRound)));
  const expected = rounds * pilots.length;
  const waiting = { status: 'queued' };
  for (let i = 0; i < 100 && await StellarLedgerEntry.countDocuments(waiting) < expected; i++) await sleep(100);
  check('payments wait for the sweep', await StellarLedgerEntry.countDocuments(waiting) === expected, String(await StellarLedgerEntry.countDocuments(waiting)));
  const now = new Date();
  const done = await batches.runSettlementSweep({ now, cutoff: now, trigger: 'manual' });
  if (done.unconfirmed) { await sleep(60_000); await batches.resolveStuckBatches(); }
  check('the sweep settles all of them in one transaction', done.completed === 1 && done.payments === expected, JSON.stringify(done));
}


// ── Payouts ─────────────────────────────────────────────────────────────
// Each merchant signs from its own wallet, so merchants pay out side by side.
await Promise.all(pilots.map(async (p) => {
  const share = Math.floor((await balanceOf(p.wallet)) * 1e4 / (PAYOUTS_EACH + 2)) / 1e4;
  for (let k = 0; k < PAYOUTS_EACH; k++) {
    try { await settlement.redeemToMpesa({ merchantId: p.id, usdcAmount: share }); }
    catch (err) { check(`${p.businessName} payout ${k + 1}`, false, `${err.code}: ${err.message}`); }
  }
}));
await settlement.resolveStuckEntries();
for (let i = 0; i < 4; i++) await settlement.recordNetworkFees({ limit: 300 });
console.log('  payouts done');

// ── Checks ──────────────────────────────────────────────────────────────
const { entries: raw, totals } = await statement.loadStatementEntries(pilots.map((p) => p.id), statement.parseStatementFilters());
const byId = new Map(pilots.map((p) => [String(p.id), p]));
const entries = raw.map((e) => ({ ...e, businessName: byId.get(String(e.merchantId)).businessName }));
const confirmed = entries.filter((e) => e.status === 'completed' && e.stellarTxHash);
check('at least 100 confirmed transactions', totals.transactions >= 100, String(totals.transactions));
const batchList = await StellarBatch.find({ status: 'completed' }).sort({ createdAt: 1 }).lean();
check('nothing unfinished', entries.every((e) => e.status === 'completed'), entries.filter((e) => e.status !== 'completed').map((e) => e.status).join());
check('every settlement has its payment fees', entries.every((e) => e.kind !== 'split_settlement' || e.grossKes > 0), 'missing');
check('every network fee recorded', entries.every((e) => e.networkFeeXlm > 0), 'missing');

const sum = (rows, field) => rows.reduce((t, e) => t + e[field], 0);
const perPilot = [];
for (const p of pilots) {
  const mine = confirmed.filter((e) => String(e.merchantId) === String(p.id));
  const inn = mine.filter((e) => e.kind === 'split_settlement'); const out = mine.filter((e) => e.kind === 'redemption');
  const now = await Merchant.findById(p.id).lean();
  const chain = await balanceOf(p.wallet);
  check(`${p.businessName} KES balance`, near(now.kesBalance, p.credited - sum(inn, 'kesAmount'), 0.01), `${now.kesBalance} vs ${p.credited - sum(inn, 'kesAmount')}`);
  check(`${p.businessName} USDC on the ledger`, near(chain, sum(inn, 'usdcAmount') - sum(out, 'usdcAmount'), 1e-6), `${chain} vs ${sum(inn, 'usdcAmount') - sum(out, 'usdcAmount')}`);
  check(`${p.businessName} recorded USDC`, near(now.usdcBalance, chain, 1e-6), `${now.usdcBalance} vs ${chain}`);
  perPilot.push({ p, settled: inn.length, paidOut: out.length, chain });
}
if (LIVE) {
  const after = await balanceOf(masterPub);
  check('treasury wallet balance', near(masterBefore - after, totals.settledUsdc - totals.redeemedUsdc, 1e-5), `${masterBefore - after} vs ${totals.settledUsdc - totals.redeemedUsdc}`);
  // What the public ledger says about each transaction, not our own records.
  const server = new StellarSdk.Horizon.Server(stellar.HORIZON_URL);
  await inGroups(confirmed.filter((e) => !e.batchId), 10, async (e) => {
    const { records } = await server.operations().forTransaction(e.stellarTxHash).call();
    const [op] = records; const own = byId.get(String(e.merchantId)).wallet;
    const [from, to] = e.kind === 'split_settlement' ? [masterPub, own] : [own, masterPub];
    check(`ledger record ${e.stellarTxHash}`, records.length === 1 && op.transaction_successful && op.from === from && op.to === to
      && near(Number(op.amount), e.usdcAmount, 1e-7) && op.asset_issuer === stellar.USDC_ISSUER_ADDRESS, JSON.stringify(records).slice(0, 200));
  });
  for (const b of batchList) {
    const { records } = await server.operations().forTransaction(b.stellarTxHash).limit(100).call();
    const tx = await server.transactions().transaction(b.stellarTxHash).call();
    check(`ledger record of batch ${b.batchNumber}`, tx.successful && tx.memo === b.batchNumber && records.length === b.payments.length
      && b.payments.every((p, i) => records[i].from === masterPub && records[i].to === p.destination && near(Number(records[i].amount), p.usdcAmount, 1e-7) && records[i].asset_issuer === stellar.USDC_ISSUER_ADDRESS), JSON.stringify(records).slice(0, 200));
  }
}

// ── Output ──────────────────────────────────────────────────────────────
const payouts = confirmed.filter((e) => e.kind === 'redemption').length;
const batched = confirmed.filter((e) => e.batchId).length;
const link = (hash) => (LIVE ? `[${hash}](https://stellar.expert/explorer/testnet/tx/${hash})` : hash);
const report = [
  '# Ten-merchant pilot run',
  '',
  `${LIVE ? 'Stellar **testnet**' : '**Mock run, no network**'}, ${startedAt.toISOString()} to ${new Date().toISOString()}.`,
  '',
  `- Confirmed transactions: **${totals.transactions}**: ${confirmed.length - payouts - batched} instant settlements, ${batchList.length} end-of-day batches and ${payouts} payouts`,
  `- Test payments: **${payments}**, of which ${batched} were settled in the ${batchList.length} batches`,
  `- Merchant wallets: **${pilots.length}**`,
  `- Failed checks: **${failures.length}**`,
  '',
  'The ten businesses are invented test accounts. Payments were created by the script and passed through the normal backend code; M-PESA payouts are simulated. The USDC is a test asset issued for this run. The end-of-day sweep was started by hand instead of waiting for 23:59; a batch is one transaction with one payment per merchant.',
  '',
  'Checks: every KES balance, every USDC wallet balance against the ledger, the treasury wallet, and the sender, receiver and amount of every transaction as read back from Horizon.',
  '',
  ...(failures.length ? ['## Failed checks', '', ...failures.map((f) => `- ${f}`), ''] : []),
  `Treasury wallet: \`${masterPub}\`  `,
  `Test USDC issuer: \`${LIVE ? stellar.USDC_ISSUER_ADDRESS : 'mock'}\``,
  '',
  '| Merchant | Wallet | Settlements | Payouts | USDC left |',
  '|---|---|---|---|---|',
  ...perPilot.map(({ p, settled, paidOut, chain }) => `| ${p.businessName} | ${LIVE ? `[${p.wallet.slice(0, 6)}…${p.wallet.slice(-6)}](https://stellar.expert/explorer/testnet/account/${p.wallet})` : p.wallet} | ${settled} | ${paidOut} | ${chain} |`),
  '',
  '## End-of-day batches',
  '',
  '| Batch | Payments | Merchants (operations) | KES | USDC | Transaction |',
  '|---|---|---|---|---|---|',
  ...batchList.map((b) => `| ${b.batchNumber} | ${b.entryCount} | ${b.payments.length} | ${b.kesAmount} | ${b.usdcAmount} | ${link(b.stellarTxHash)} |`),
  '',
  'Log:',
  '',
  '```',
  ...batchList.flatMap((b) => b.log.map((l) => `${l.at.toISOString()} ${b.batchNumber} ${l.message}`)),
  '```',
  '',
  '## Payments and payouts',
  '',
  '| # | Merchant | Type | USDC | Transaction |',
  '|---|---|---|---|---|',
  ...[...confirmed].reverse().map((e, i) => `| ${i + 1} | ${e.businessName} | ${e.kind === 'redemption' ? 'Payout' : e.batchNumber ? `Settlement, batch ${e.batchNumber}` : 'Settlement'} | ${e.usdcAmount} | [${e.stellarTxHash}](${e.stellarExpertUrl}) |`),
  '',
].join('\n');
if (args.out) {
  fs.mkdirSync(args.out, { recursive: true });
  const save = (name, data) => fs.writeFileSync(path.join(args.out, name), data);
  save('pilot-run-report.md', report);
  save('statement-all-pilots.csv', settlement.ledgerToCsv(entries, { withMerchant: true }));
  save('statement-all-pilots.pdf', await buildStatementPdf({ title: `All ${pilots.length} pilot accounts`, filters: 'All dates', entries, totals }));
  const one = entries.filter((e) => e.businessName === pilots[0].businessName);
  save('statement-one-merchant.pdf', await buildStatementPdf({ title: pilots[0].businessName, filters: 'All dates', entries: one, totals: statement.statementTotals(one) }));
}
console.log(`\n${totals.transactions} confirmed transactions, ${failures.length} failed checks, ${Math.round((Date.now() - startedAt) / 1000)}s\n`);
await mongoose.disconnect();
process.exit(failures.length ? 1 : 0);
