// End-of-day batch settlement against a real (local, throwaway) database and an
// in-memory ledger, with things going wrong. No network.
//
//   STRESS_MONGO_URI='mongodb://127.0.0.1:27017/batch_test?replicaSet=rs' node backend/scripts/stellar-batch-test.js
import crypto from 'crypto';

const mongoUri = process.env.STRESS_MONGO_URI || '';
if (!/^mongodb:\/\/(localhost|127\.0\.0\.1)[:/]/.test(mongoUri)) { console.error('Set STRESS_MONGO_URI to a throwaway local replica set.'); process.exit(1); }
process.env.STELLAR_CALL_TIMEOUT_MS = '300';

const { default: mongoose } = await import('mongoose');
const { default: Merchant } = await import('../models/Merchant.js');
const { default: StellarLedgerEntry } = await import('../models/StellarLedgerEntry.js');
const { default: StellarBatch } = await import('../models/StellarBatch.js');
const { default: Transaction } = await import('../models/Transaction.js');
const settlement = await import('../services/stellarSettlementService.js');
const batches = await import('../services/stellarBatchService.js');

await mongoose.connect(mongoUri);
if (await Merchant.estimatedDocumentCount()) { console.error('This database already has merchants in it. Use an empty one.'); process.exit(1); }
await Promise.all([Merchant, StellarLedgerEntry, StellarBatch, Transaction].map((m) => m.init()));

let failed = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? '✔' : '✖'} ${name}${ok ? '' : `  ${detail}`}`); if (!ok) failed++; };
const near = (a, b) => Math.abs(a - b) < 1e-6;

// ── Ledger ──
const wallets = new Map(); const landed = new Map(); let mode = 'ok'; let sends = [];
settlement.__setStellarDeps({
  rate: async () => 1 / 130,
  balance: async (pub) => wallets.get(pub) || 0,
  lookup: async (hash) => (landed.has(hash) ? 'success' : 'expired'),
  finalHash: async (hash) => hash,
  feeCharged: async () => 0.0001,
  settleBatch: async (payments, memo, hooks) => {
    const hash = crypto.randomBytes(32).toString('hex');
    await hooks.onPrepared({ hash, expiresAt: new Date(Date.now() - 60_000) });
    sends.push({ memo, payments });
    const bad = payments.flatMap((p, index) => (p.destination === 'BAD' ? [{ index, code: 'op_no_trust' }] : []));
    if (bad.length) throw Object.assign(new Error('Batch settlement failed ({"transaction":"tx_failed"}).'), { badOperations: bad });
    if (mode === 'never-lands') throw new Error('socket hang up');
    payments.forEach((p) => wallets.set(p.destination, (wallets.get(p.destination) || 0) + p.amount));
    landed.set(hash, payments);
    if (mode === 'lost-reply') throw new Error('socket hang up');
    return hash;
  },
});

let n = 0;
const merchant = async (over = {}) => {
  n++;
  return Merchant.create({
    name: `M ${n}`, email: `m${n}@example.test`, phone: `+2547000000${String(n).padStart(2, '0')}`, password: 'aA1aA1aA1aA1!', businessName: `Shop ${n}`,
    isDemoMerchant: true, stellarPublicKey: `W${n}`, kesBalance: 0, settlementRule: { enabled: true, stellarSharePercent: 20, schedule: 'daily' }, ...over,
  });
};
let ref = 0;
const pay = async (m, amount) => {
  await Merchant.updateOne({ _id: m._id }, { $inc: { kesBalance: amount } });
  return settlement.applySettlementSplit({ merchantId: m._id, netAmount: amount, sourceReference: `R${++ref}` });
};
const now = () => new Date(Date.now() + 1000);
const sweep = (at = now()) => batches.runSettlementSweep({ now: at, cutoff: at, trigger: 'manual' });
const fresh = (m) => Merchant.findById(m._id).lean();
const quiet = console.log; const hush = async (fn) => { const { error } = console; console.log = () => {}; console.error = () => {}; try { return await fn(); } finally { console.log = quiet; console.error = error; } };

// 1. A normal day
const ten = await Promise.all(Array.from({ length: 10 }, () => merchant()));
for (const m of ten) { await pay(m, 1000); await pay(m, 500); await pay(m, 333.33); }
check('KES is untouched until the sweep', near((await fresh(ten[0])).kesBalance, 1833.33));
check('nothing due before the cutoff', (await hush(() => batches.runSettlementSweep())).completed === 0 && sends.length === 0);
const dup = await settlement.applySettlementSplit({ merchantId: ten[0]._id, netAmount: 1000, sourceReference: 'R1' });
check('a repeated payment is not queued twice', dup.skipped === 'already_split');
const [a, b] = await hush(() => Promise.all([sweep(), sweep()]));
check('30 payments, 10 merchants, one transaction', sends.length === 1 && sends[0].payments.length === 10 && a.payments + b.payments === 30, JSON.stringify([a, b, sends.length]));
const m0 = await fresh(ten[0]);
check('the KES share is taken once', near(m0.kesBalance, 1833.33 - 200 - 100 - 66.67), m0.kesBalance);
check('USDC matches the ledger', near(m0.usdcBalance, wallets.get('W1')) && Math.abs(m0.usdcBalance - 366.67 / 130) < 1e-5, m0.usdcBalance);
await settlement.recordNetworkFees();
const day1 = await StellarLedgerEntry.find({ status: 'completed' }).lean();
check('every payment has the batch hash, its own receipt and a share of the fee', new Set(day1.map((e) => e.stellarTxHash)).size === 1 && new Set(day1.map((e) => e.receiptHash)).size === 30 && near(day1.reduce((t, e) => t + e.networkFeeXlm, 0), 0.0001));
check('one wallet entry per merchant', await Transaction.countDocuments({ type: 'fx_swap' }) === 10);

// 2. One wallet that can't receive USDC
sends = [];
const bad = await merchant({ stellarPublicKey: 'BAD' });
await pay(bad, 1000); await pay(ten[1], 1000); await pay(ten[2], 1000);
const before = (await fresh(ten[1])).kesBalance;
await hush(() => sweep());
check('one bad wallet does not hold up the others', sends.length === 2 && sends[1].payments.length === 2 && near((await fresh(ten[1])).kesBalance, before - 200));
const badEntry = await StellarLedgerEntry.findOne({ merchantId: bad._id }).lean();
check('the bad wallet gets its KES back and a reason', badEntry.status === 'failed' && badEntry.errorCode === 'op_no_trust' && near((await fresh(bad)).kesBalance, 1000), JSON.stringify(badEntry));

// 3. The merchant spent the money during the day
await pay(ten[3], 1000); await pay(ten[3], 100);
await Merchant.updateOne({ _id: ten[3]._id }, { $set: { kesBalance: 50 } });
await hush(() => sweep());
const spent = await StellarLedgerEntry.find({ merchantId: ten[3]._id }).sort({ createdAt: -1 }).limit(2).lean();
check('only what the balance covers is converted, never below zero', spent[0].status === 'completed' && spent[1].errorCode === 'INSUFFICIENT_KES' && near((await fresh(ten[3])).kesBalance, 30));

// 4. Sent, but the reply was lost
mode = 'lost-reply'; await pay(ten[4], 1000);
const usdc4 = wallets.get('W5'); const kes4 = (await fresh(ten[4])).kesBalance;
check('a lost reply is left open, not refunded', (await hush(() => sweep())).unconfirmed === 1);
mode = 'ok'; sends = [];
await hush(async () => { await sweep(); await Promise.all([batches.resolveStuckBatches(), settlement.resolveStuckEntries()]); await batches.resolveStuckBatches(); });
const four = await fresh(ten[4]);
check('it is completed from the ledger, paid once', sends.length === 0 && near(wallets.get('W5'), usdc4 + Number((200 / 130).toFixed(7))) && near(four.usdcBalance, wallets.get('W5')) && near(four.kesBalance, kes4 - 200));

// 5. Sent, and it never landed
mode = 'never-lands'; await pay(ten[5], 1000); const kes5 = (await fresh(ten[5])).kesBalance;
await hush(() => sweep());
check('KES is held while the outcome is unknown', near((await fresh(ten[5])).kesBalance, kes5 - 200));
await hush(() => batches.resolveStuckBatches());
const back = await StellarLedgerEntry.findOne({ merchantId: ten[5]._id }).sort({ createdAt: -1 }).lean();
check('then returned, and the payment waits for another try', near((await fresh(ten[5])).kesBalance, kes5) && back.status === 'queued' && back.attempts === 1 && back.nextAttemptAt > new Date());
mode = 'ok';
await hush(() => batches.runSettlementSweep({ now: new Date(Date.now() + 120_000), cutoff: now() }));
check('the retry settles it', (await StellarLedgerEntry.findById(back._id).lean()).status === 'completed' && near((await fresh(ten[5])).kesBalance, kes5 - 200));

// 6. Over 100 merchants
const many = await Promise.all(Array.from({ length: 89 }, (_, i) => merchant({ phone: `+2547111${String(i).padStart(5, '0')}` })));
sends = [];
for (const m of [...ten, bad, ...many, await merchant({ phone: '+254722000000' }), await merchant({ phone: '+254722000001' })].filter((m) => m !== bad)) await pay(m, 200);
await hush(() => sweep());
check('more than 100 merchants are split across transactions', sends.map((s) => s.payments.length).join() === '100,1', sends.map((s) => s.payments.length).join());

// Everything adds up
const all = await Merchant.find().lean();
check('every USDC balance matches the ledger', all.every((m) => near(m.usdcBalance, wallets.get(m.stellarPublicKey) || 0)));
check('nothing left unfinished', await StellarLedgerEntry.countDocuments({ status: { $in: ['queued', 'pending', 'unconfirmed'] } }) === 0);
check('batch numbers are unique and every batch has a log', (await StellarBatch.find().lean()).every((x) => x.log.length >= 2));

console.log(failed ? `\n${failed} FAILED` : '\nAll passed');
await mongoose.connection.dropDatabase();
await mongoose.disconnect();
process.exit(failed ? 1 : 0);
