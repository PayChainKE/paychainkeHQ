import Merchant from '../models/Merchant.js';
import Transaction from '../models/Transaction.js';
import { LIVE_DATA_CUTOFF } from '../config/liveDataCutoff.js';
import { getLatestShadowRecords, getShadowTotals } from '../services/stellarShadowService.js';
import { getLiveKesToUsdcRate } from '../utils/rateEngine.js';

// ── Public traction stats ─────────────────────────────────────────────────
// Powers the private /traction page (see middleware/tractionAccess.js) on the marketing site. No merchant
// names, phone numbers, references or per-merchant figures ever leave this
// endpoint. The only individual payments listed are ones already public on
// Stellar, with just their hash, amount and time.
//
// Every transaction figure is clamped to LIVE_DATA_CUTOFF (same rule as the
// admin Insights page) so pre-production sandbox traffic never counts, and
// only completed/verified transactions are included.
//
// Volume deliberately excludes internal legs (settlement, fx_swap, top_up):
// one customer payment can produce several ledger rows, and counting them
// all would inflate the number. "Payment volume" = money collected from
// customers + money paid out on merchants' behalf, each counted once.

const COLLECTION_TYPES = ['inbound', 'ncba_inbound'];
const PAYOUT_TYPES = [
  'outbound', 'ncba_outbound', 'bulk_pay', 'mpesa_b2c', 'mpesa_b2b', 'withdrawal',
  'ncba_mobile_b2w', 'ncba_lipa_na_mpesa', 'ncba_kplc', 'ncba_kplc_prepaid', 'ncba_ncwsc',
];
const PAYMENT_TYPES = [...COLLECTION_TYPES, ...PAYOUT_TYPES];
const DONE = { $in: ['completed', 'verified'] };

const KES_VOL = {
  $ifNull: ['$kesAmount', { $cond: [{ $eq: ['$currency', 'USDC'] }, 0, '$amount'] }],
};
const USDC_VOL = {
  $ifNull: ['$usdcAmount', { $cond: [{ $eq: ['$currency', 'USDC'] }, '$amount', 0] }],
};

// Short, because the page refreshes every 10 seconds. Visitors share one result,
// so the database is queried at most once per window however many are watching.
const CACHE_TTL_MS = 10 * 1000;
let cache = null;
let cacheExpiresAt = 0;
let inFlight = null;

// Demo and app-store review accounts run on simulated balances — never real
// merchants, never real money. Excluded from every count below.
const REAL_MERCHANT = { isDemoMerchant: { $ne: true }, isAppReviewAccount: { $ne: true } };

// Payer ids are stored as 0712…, 254712… or +254712… depending on the channel,
// so phones are compared on their last 9 digits. Payments with no payer, or a
// masked number, can't be told apart and are left out rather than guessed at.
export const countUniquePayers = (ids) => new Set(ids.map((id) => {
  const raw = String(id ?? '').trim();
  if (/^G[A-Z2-7]{55}$/.test(raw)) return raw; // Stellar wallet
  if (!/^[+\d\s()-]+$/.test(raw)) return null;
  const digits = raw.replace(/\D/g, '');
  return /^(?:254|0)?[17]\d{8}$/.test(digits) ? digits.slice(-9) : null;
}).filter(Boolean)).size;

async function computeStats() {
  const now = new Date();
  const testMerchantIds = await Merchant.distinct('_id', {
    $or: [{ isDemoMerchant: true }, { isAppReviewAccount: true }],
  });
  const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
  const sixtyDaysAgo = new Date(now.getTime() - 60 * 24 * 60 * 60 * 1000);
  const clamp = (d) => (d < LIVE_DATA_CUTOFF ? LIVE_DATA_CUTOFF : d);

  const paymentMatch = (from, to) => ({
    type: { $in: PAYMENT_TYPES },
    status: DONE,
    createdAt: to ? { $gte: clamp(from), $lt: to } : { $gte: clamp(from) },
    merchantId: { $nin: testMerchantIds },
  });

  const [
    registeredMerchants,
    verifiedMerchants,
    stellarWallets,
    lifetimeAgg,
    last30Agg,
    prev30Agg,
    activeMerchants30d,
    fxAgg,
    monthlyAgg,
    monthlyActiveAgg,
    stellarTestnet,
    payerIds,
    latestOnStellar,
    usdPerKes,
  ] = await Promise.all([
    Merchant.countDocuments({ ...REAL_MERCHANT, status: { $ne: 'locked' } }),
    Merchant.countDocuments({ ...REAL_MERCHANT, status: { $ne: 'locked' }, isVerified: true }),
    Merchant.countDocuments({ ...REAL_MERCHANT, stellarPublicKey: { $ne: null } }),
    Transaction.aggregate([
      { $match: paymentMatch(LIVE_DATA_CUTOFF) },
      {
        $group: {
          _id: null,
          count: { $sum: 1 },
          collections: { $sum: { $cond: [{ $in: ['$type', COLLECTION_TYPES] }, 1, 0] } },
          volume: { $sum: KES_VOL },
          collected: { $sum: { $cond: [{ $in: ['$type', COLLECTION_TYPES] }, KES_VOL, 0] } },
          paidOut: { $sum: { $cond: [{ $in: ['$type', PAYOUT_TYPES] }, KES_VOL, 0] } },
        },
      },
    ]),
    Transaction.aggregate([
      { $match: paymentMatch(thirtyDaysAgo) },
      { $group: { _id: null, count: { $sum: 1 }, volume: { $sum: KES_VOL } } },
    ]),
    Transaction.aggregate([
      { $match: paymentMatch(sixtyDaysAgo, thirtyDaysAgo) },
      { $group: { _id: null, count: { $sum: 1 }, volume: { $sum: KES_VOL } } },
    ]),
    Transaction.distinct('merchantId', { ...paymentMatch(thirtyDaysAgo), merchantId: { $nin: [...testMerchantIds, null] } }),
    Transaction.aggregate([
      { $match: { type: 'fx_swap', status: DONE, createdAt: { $gte: LIVE_DATA_CUTOFF }, merchantId: { $nin: testMerchantIds } } },
      { $group: { _id: null, count: { $sum: 1 }, usdc: { $sum: USDC_VOL } } },
    ]),
    Transaction.aggregate([
      { $match: paymentMatch(LIVE_DATA_CUTOFF) },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m', date: '$createdAt', timezone: 'Africa/Nairobi' } },
          count: { $sum: 1 },
          volume: { $sum: KES_VOL },
        },
      },
      { $sort: { _id: 1 } },
    ]),
    Transaction.aggregate([
      { $match: { ...paymentMatch(LIVE_DATA_CUTOFF), merchantId: { $nin: [...testMerchantIds, null] } } },
      {
        $group: {
          _id: {
            month: { $dateToString: { format: '%Y-%m', date: '$createdAt', timezone: 'Africa/Nairobi' } },
            merchant: '$merchantId',
          },
        },
      },
      { $group: { _id: '$_id.month', activeMerchants: { $sum: 1 } } },
    ]),
    getShadowTotals(testMerchantIds),
    Transaction.aggregate([
      { $match: { ...paymentMatch(LIVE_DATA_CUTOFF), type: { $in: COLLECTION_TYPES } } },
      { $group: { _id: '$sender.id' } },
    ]),
    getLatestShadowRecords(testMerchantIds),
    getLiveKesToUsdcRate(),
  ]);

  const activeByMonth = new Map(monthlyActiveAgg.map((r) => [r._id, r.activeMerchants]));
  const monthly = monthlyAgg.map((m) => ({
    month: m._id,
    volume: Math.round(m.volume),
    count: m.count,
    activeMerchants: activeByMonth.get(m._id) || 0,
  }));

  const last30Volume = last30Agg[0]?.volume || 0;
  const prev30Volume = prev30Agg[0]?.volume || 0;
  // Only report growth when the comparison window is entirely live data and
  // non-empty; otherwise the percentage is meaningless.
  const growthComparable = sixtyDaysAgo >= LIVE_DATA_CUTOFF && prev30Volume > 0;

  return {
    currency: 'KES',
    kesPerUsd: Number((1 / usdPerKes).toFixed(2)),
    liveSince: LIVE_DATA_CUTOFF.toISOString(),
    generatedAt: now.toISOString(),
    merchants: {
      registered: registeredMerchants,
      verified: verifiedMerchants,
      activeLast30Days: activeMerchants30d.length,
      stellarWallets,
    },
    lifetime: {
      paymentVolume: Math.round(lifetimeAgg[0]?.volume || 0),
      collected: Math.round(lifetimeAgg[0]?.collected || 0),
      paidOut: Math.round(lifetimeAgg[0]?.paidOut || 0),
      transactions: lifetimeAgg[0]?.count || 0,
      customersServed: countUniquePayers(payerIds.map((r) => r._id)),
      usdcConversions: fxAgg[0]?.count || 0,
      usdcConverted: Number((fxAgg[0]?.usdc || 0).toFixed(2)),
    },
    last30Days: {
      paymentVolume: Math.round(last30Volume),
      transactions: last30Agg[0]?.count || 0,
      volumeGrowthPct: growthComparable
        ? Number((((last30Volume - prev30Volume) / prev30Volume) * 100).toFixed(1))
        : null,
    },
    // Testnet copies of payments already counted above — never added to any total.
    stellarTestnet: { ...stellarTestnet, totalCollections: lifetimeAgg[0]?.collections || 0, latest: latestOnStellar },
    monthly,
  };
}

// @desc    Aggregate, anonymised platform traction stats
// @route   GET /api/public/stats
// @access  Private: traction access code (cached 10 s)
export const getPublicStats = async (req, res) => {
  try {
    if (!cache || Date.now() > cacheExpiresAt) {
      inFlight ??= computeStats()
        .then((stats) => { cache = stats; cacheExpiresAt = Date.now() + CACHE_TTL_MS; })
        .finally(() => { inFlight = null; });
      await inFlight;
    }
    res.json(cache);
  } catch (err) {
    console.error(JSON.stringify({ event: 'public_stats_error', error: err.message }));
    res.status(500).json({ message: 'Stats are temporarily unavailable' });
  }
};
