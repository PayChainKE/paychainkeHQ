// Stellar connection recovery, shown on the real testnet.
//
// A small local server stands in front of the main Horizon server and can be told
// to fail. The backup is a different, independent Horizon provider. Every payment
// below is a real testnet transaction sent by the same code the backend uses.
//
//   node backend/scripts/stellar-failover-test.js [--log=docs/stellar-round3/failover-test.log]
//
// Needs PAYCHAIN_MASTER_SECRET_KEY (holding a little test USDC) and
// USDC_ISSUER_ADDRESS. No database, no merchants.
import dotenv from 'dotenv';
import fs from 'fs';
import http from 'http';

dotenv.config({ path: new URL('../.env', import.meta.url).pathname });
const args = Object.fromEntries(process.argv.slice(2).map((a) => a.replace(/^--/, '').split('=')));
const MAIN = 'https://horizon-testnet.stellar.org';
const BACKUP = 'https://rpc.ankr.com/http/stellar_testnet_horizon';

const startedAt = Date.now();
const lines = [];
const realLog = console.log;
const say = (text = '') => { const line = text ? `${((Date.now() - startedAt) / 1000).toFixed(1).padStart(5)}s  ${text}` : ''; lines.push(line); realLog(line); };
console.log = () => {}; console.warn = () => {}; console.error = () => {};

// ── The main server, with faults ──
let fault = null; // 'down' | 'lost-reply' | 'fee-too-low'
const proxy = http.createServer(async (req, res) => {
  const chunks = []; for await (const c of req) chunks.push(c);
  const sending = req.method === 'POST';
  const json = (status, body) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
  if (fault === 'down') return json(503, { status: 503, title: 'Service Unavailable' });
  if (fault === 'fee-too-low' && sending) {
    fault = null;
    return json(400, { status: 400, title: 'Transaction Failed', extras: { result_codes: { transaction: 'tx_insufficient_fee' } } });
  }
  try {
    const answer = await fetch(MAIN + req.url, {
      method: req.method, headers: { accept: 'application/json', ...(sending ? { 'content-type': req.headers['content-type'] } : {}) }, body: sending ? Buffer.concat(chunks) : undefined,
    });
    const body = await answer.text();
    if (fault === 'lost-reply' && sending) { fault = null; say('   (main server: transaction passed on, then the connection is cut before the reply)'); return req.socket.destroy(); }
    res.writeHead(answer.status, { 'content-type': 'application/json' }); return res.end(body);
  } catch { return json(502, { status: 502 }); }
});
await new Promise((r) => { proxy.listen(0, '127.0.0.1', r); });
process.env.STELLAR_HORIZON_URL = `http://127.0.0.1:${proxy.address().port}`;
process.env.STELLAR_FALLBACK_HORIZON_URLS = BACKUP;

const horizon = await import('../utils/horizonClient.js');
const stellar = await import('../utils/stellarHelper.js');
const StellarSdk = await import('@stellar/stellar-sdk');
if (stellar.STELLAR_NETWORK === 'PUBLIC') { realLog('Refusing to run: STELLAR_NETWORK is PUBLIC.'); process.exit(1); }

const name = (host) => (host.startsWith('127.') ? 'main server' : `backup (${host})`);
const words = {
  provider_error: (e) => `${name(e.host)} failed: ${e.error}`,
  failover: (e) => `SWITCHED from ${name(e.from)} to ${name(e.to)}`,
  primary_retried: () => 'trying the main server again',
  recovered: (e) => `${name(e.host)} is back`,
  retry: (e) => `waiting ${e.waitMs} ms before attempt ${e.attempt}`,
  fee_bump: (e) => `FEE BUMP on the same transaction, now up to ${e.feePerOperation} stroops per operation`,
};
const seen = [];
horizon.onNetworkEvent((e) => { seen.push(e.type); say(`   ${words[e.type]?.(e) || e.type}`); });

let failures = 0;
const check = (text, ok) => { say(`   ${ok ? 'PASS' : 'FAIL'}  ${text}`); if (!ok) failures++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const direct = new StellarSdk.Horizon.Server(MAIN);
const pays = async (label, wallets, amount) => {
  const before = await Promise.all(wallets.map((w) => balance(w)));
  let prepared = 0;
  const hash = await stellar.settleBatch(wallets.map((destination) => ({ destination, amount })), label, { onPrepared: () => { prepared++; } });
  await sleep(1500);
  const after = await Promise.all(wallets.map((w) => balance(w)));
  say(`   https://stellar.expert/explorer/testnet/tx/${hash}`);
  check(`all ${wallets.length} wallets were paid exactly once`, prepared === 1 && after.every((b, i) => Math.abs(b - before[i] - amount) < 1e-7));
  return hash;
};
// Read straight from the real main server, so the check doesn't rely on the code under test.
const balance = async (pub) => Number((await direct.loadAccount(pub)).balances.find((b) => b.asset_issuer === stellar.USDC_ISSUER_ADDRESS)?.balance || 0);

say('Setting up three test wallets on Stellar testnet');
const wallets = [];
for (let i = 0; i < 3; i++) wallets.push((await stellar.provisionMerchantWallet()).publicKey);
seen.length = 0;

say(); say('1. Everything is working');
await pays('recovery-1-normal', wallets, 1);
check('no switching needed', seen.length === 0);

say(); say('2. The main server goes down before a batch is sent');
fault = 'down';
await pays('recovery-2-main-down', wallets, 1);
check('the backup took over', seen.includes('failover') && horizon.networkStatus()[1].active);

say(); say('3. The main server comes back');
fault = null;
say('   waiting for it to be tried again');
for (let i = 0; i < 90 && !seen.includes('recovered'); i++) { await sleep(1000); await stellar.getWalletBalance(wallets[0]); }
check('the main server is in use again', horizon.networkStatus()[0].active && horizon.networkStatus()[0].healthy);

say(); say('4. The batch is sent, but the reply never arrives');
fault = 'lost-reply';
await pays('recovery-4-lost-reply', wallets, 1);
check('the reply really was lost', seen.filter((e) => e === 'provider_error').length === 2);
say('   confirmed from the public ledger, not sent again as a new payment');
for (let i = 0; i < 90 && !horizon.networkStatus()[0].healthy; i++) { await sleep(1000); await stellar.getWalletBalance(wallets[0]); }

say(); say('5. The network says the fee is too low (the rejection is simulated, the fee bump is real)');
fault = 'fee-too-low';
const bumped = await pays('recovery-5-fee-bump', wallets, 1);
const tx = await direct.transactions().transaction(bumped).call();
check(`the ledger shows a fee-bump transaction (limit ${tx.fee_bump_transaction ? tx.max_fee : '-'} stroops, charged ${tx.fee_charged})`, !!tx.fee_bump_transaction);

say(); say(failures ? `${failures} CHECKS FAILED` : 'ALL CHECKS PASSED');
if (args.log) fs.writeFileSync(args.log, `Stellar connection recovery test, ${new Date(startedAt).toISOString()}\nMain: ${MAIN} (through a local stand-in that can be told to fail)\nBackup: ${BACKUP}\n\n${lines.join('\n')}\n`);
proxy.close();
process.exit(failures ? 1 : 0);
