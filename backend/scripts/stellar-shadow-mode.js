// Chooses which REAL merchants are in Stellar shadow mode: their incoming
// payments are copied to Stellar TESTNET. Never changes a merchant's account or
// balance and never notifies them. See services/stellarShadowService.js.
//
// Amounts, times and wallet addresses are public on the testnet explorer, so
// get each merchant's agreement before adding them.
//
// Run where the real environment is set (e.g. the Render shell):
//   node backend/scripts/stellar-shadow-mode.js                               current status
//   node backend/scripts/stellar-shadow-mode.js --email=a@x.com,b@y.com       preview adding these
//   node backend/scripts/stellar-shadow-mode.js --all                         preview adding every verified merchant
//   ... --since=2026-07-28                                                    also record past payments from this date
//   ... --yes                                                                 actually do it
//   node backend/scripts/stellar-shadow-mode.js --remove --email=a@x.com --yes
//
// Recording only happens while the server runs with STELLAR_SHADOW_MODE=true.
import dotenv from 'dotenv';
dotenv.config();

const args = Object.fromEntries(process.argv.slice(2).map((a) => {
  const [k, ...v] = a.replace(/^--/, '').split('=');
  return [k, v.length ? v.join('=') : true];
}));
const die = (msg) => { console.error(`\n✖ ${msg}\n`); process.exit(1); };
if (!process.env.MONGO_URI) die('MONGO_URI is not set.');

const { default: mongoose } = await import('mongoose');
const { default: Merchant } = await import('../models/Merchant.js');
const { default: StellarShadowWallet } = await import('../models/StellarShadowWallet.js');
const { default: StellarShadowRecord } = await import('../models/StellarShadowRecord.js');
const { default: Transaction } = await import('../models/Transaction.js');
const { STELLAR_NETWORK } = await import('../utils/stellarHelper.js');
const { LIVE_DATA_CUTOFF } = await import('../config/liveDataCutoff.js');
const { getLiveKesToUsdcRate } = await import('../utils/rateEngine.js');
const { enrollInShadowMode, removeFromShadowMode, isShadowModeOn, SHADOW_PAYMENT_TYPES } = await import('../services/stellarShadowService.js');
if (STELLAR_NETWORK !== 'TESTNET') die('Refusing to run: shadow mode is testnet-only.');

let since = new Date();
if (args.since) {
  since = new Date(`${args.since}T00:00:00+03:00`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(args.since)) || Number.isNaN(since.getTime())) die('--since must look like 2026-07-28.');
  if (since < LIVE_DATA_CUTOFF) since = LIVE_DATA_CUTOFF;
}
if (args.all && args.email) die('Use either --all or --email, not both.');
if (args.remove && !args.all && !args.email) die('Say who to remove with --email or --all.');

await mongoose.connect(process.env.MONGO_URI);
console.log(`\nDatabase: ${mongoose.connection.host} · Stellar ${STELLAR_NETWORK} · STELLAR_SHADOW_MODE here: ${isShadowModeOn() ? 'on' : 'off'}`);

if (!args.all && !args.email) {
  const wallets = await StellarShadowWallet.find().populate('merchantId', 'businessName').lean();
  const counts = await StellarShadowRecord.aggregate([{ $group: { _id: '$status', n: { $sum: 1 } } }]);
  wallets.forEach((w) => console.log(`  ${w.active ? 'on ' : 'off'}  ${w.merchantId?.businessName || '(deleted)'} · since ${w.since.toISOString().slice(0, 10)} · ${w.publicKey}`));
  console.log(`\n${wallets.length} merchant(s). Records: ${counts.map((c) => `${c.n} ${c._id}`).join(', ') || 'none'}\n`);
  process.exit(0);
}

const real = { isDemoMerchant: { $ne: true }, isAppReviewAccount: { $ne: true }, status: { $ne: 'locked' } };
let merchants;
if (args.all && args.remove) {
  merchants = await Merchant.find({ _id: { $in: await StellarShadowWallet.distinct('merchantId') } }).select('businessName email').lean();
} else if (args.all) {
  merchants = await Merchant.find({ ...real, isVerified: true }).select('businessName email').lean();
} else {
  const emails = String(args.email).split(',').map((e) => e.trim().toLowerCase()).filter(Boolean);
  merchants = await Merchant.find({ email: { $in: emails }, ...(args.remove ? {} : real) }).select('businessName email').lean();
  const missing = emails.filter((e) => !merchants.some((m) => m.email?.toLowerCase() === e));
  if (missing.length) die(`Not found, locked, or a demo/test account: ${missing.join(', ')}`);
}

console.log(`\n${args.yes ? '' : 'PREVIEW — nothing will be written. '}${args.remove ? 'Remove' : 'Add'} ${merchants.length} merchant(s):`);
merchants.forEach((m) => console.log(`  ${m.businessName || m.email}`));
if (!args.remove) {
  const [past] = await Transaction.aggregate([
    { $match: { merchantId: { $in: merchants.map((m) => m._id) }, type: { $in: SHADOW_PAYMENT_TYPES }, status: { $in: ['completed', 'verified'] }, currency: 'KES', createdAt: { $gte: since } } },
    { $group: { _id: null, n: { $sum: 1 }, kes: { $sum: { $cond: [{ $gt: ['$kesAmount', 0] }, '$kesAmount', '$amount'] } } } },
  ]);
  const usdc = (past?.kes || 0) * (await getLiveKesToUsdcRate());
  console.log(`\nPast payments to record: ${past?.n || 0} (needs about ${Math.ceil(usdc)} test USDC in the master wallet; top up with fund-master-wallet-usdc.js)`);
}
if (!args.yes) { console.log('Re-run with --yes to do it.\n'); process.exit(0); }

let failed = 0;
for (const m of merchants) {
  try {
    if (args.remove) await removeFromShadowMode(m._id);
    else await enrollInShadowMode(m._id, { since });
    console.log(`  ✔ ${m.businessName || m.email}`);
  } catch (err) {
    failed++;
    console.log(`  ✖ ${m.businessName || m.email}: ${err.message}`);
  }
}
console.log(`\nDone${failed ? `, ${failed} failed — run it again to retry` : ''}.\n`);
process.exit(failed ? 1 : 0);
