import Merchant from '../models/Merchant.js';
import Transaction from '../models/Transaction.js';
import StellarShadowWallet from '../models/StellarShadowWallet.js';
import StellarShadowRecord from '../models/StellarShadowRecord.js';
import * as stellar from '../utils/stellarHelper.js';
import { encryptKey } from '../utils/cryptoHelper.js';
import { getLiveKesToUsdcRate } from '../utils/rateEngine.js';
import { LIVE_DATA_CUTOFF } from '../config/liveDataCutoff.js';
import { isDefinitiveFailure, sendTracked, MASTER_LOCK } from './stellarSettlementService.js';

// Stellar shadow mode: each real payment received by an included merchant is
// copied to Stellar TESTNET as a matching transfer of test USDC.
//
//  - Copies only. Never writes to Merchant or Transaction, so KES balances,
//    login, payouts and statements are unaffected.
//  - Silent. No email, SMS or in-app notification is ever sent from here.
//  - Off unless STELLAR_SHADOW_MODE=true, and only for merchants added with
//    scripts/stellar-shadow-mode.js. Refuses to run on the public network.
//  - Runs as a sweep over completed payments, not from the payment path, so it
//    can't slow down or break a payment.
//  - The public ledger shows amounts, times and wallet addresses. No name,
//    phone number or payment reference is written to it.

export const SHADOW_PAYMENT_TYPES = ['inbound', 'ncba_inbound'];
const DONE = ['completed', 'verified'];
const REAL_MERCHANT = { isDemoMerchant: { $ne: true }, isAppReviewAccount: { $ne: true } };
const BATCH = 10;
const MAX_ATTEMPTS = 5;
const RETRY_AFTER_MS = 30 * 60 * 1000;
const ABANDONED_AFTER_MS = 10 * 60 * 1000;

const deps = {
  settle: stellar.settleInflationShield,
  lookup: stellar.lookupTransaction,
  provision: stellar.provisionMerchantWallet,
  rate: getLiveKesToUsdcRate,
  network: () => stellar.STELLAR_NETWORK,
};
export const __setShadowDeps = (overrides) => Object.assign(deps, overrides);

export const isShadowModeOn = () =>
  String(process.env.STELLAR_SHADOW_MODE || '').trim().toLowerCase() === 'true' && deps.network() === 'TESTNET';

const round7 = (n) => Math.round(n * 1e7) / 1e7;

/**
 * Includes a merchant (creating a separate testnet wallet the first time).
 * Payments from `since` onwards are recorded, never earlier than go-live.
 */
export async function enrollInShadowMode(merchantId, { since = new Date() } = {}) {
  if (deps.network() !== 'TESTNET') throw new Error('Shadow mode is testnet-only.');
  const merchant = await Merchant.findOne({ _id: merchantId, ...REAL_MERCHANT, status: { $ne: 'locked' } }).select('_id').lean();
  if (!merchant) throw new Error('Not an open, real merchant account.');
  const from = since < LIVE_DATA_CUTOFF ? LIVE_DATA_CUTOFF : since;

  const existing = await StellarShadowWallet.findOneAndUpdate(
    { merchantId }, { $set: { active: true, since: from } }, { returnDocument: 'after' }
  );
  if (existing) return existing;
  const { publicKey, secretKey } = await deps.provision();
  return StellarShadowWallet.create({ merchantId, publicKey, encryptedSecretKey: encryptKey(secretKey), since: from });
}

/** Stops recording new payments. What is already on Stellar can't be removed. */
export const removeFromShadowMode = (merchantId) =>
  StellarShadowWallet.updateOne({ merchantId }, { $set: { active: false } });

async function finish(record, hash) {
  await StellarShadowRecord.updateOne(
    { _id: record._id, status: { $in: ['pending', 'unconfirmed'] } },
    { $set: { status: 'completed', stellarTxHash: hash, errorMessage: null } }
  );
}

async function send(record, wallet) {
  try {
    const hash = await sendTracked(
      record._id, MASTER_LOCK, (hooks) => deps.settle(wallet.publicKey, record.usdcAmount, hooks), StellarShadowRecord
    );
    await finish(record, hash);
    return true;
  } catch (err) {
    const status = err.notSent || isDefinitiveFailure(err) ? 'failed' : 'unconfirmed';
    await StellarShadowRecord.updateOne({ _id: record._id, status: 'pending' }, { $set: { status, errorMessage: err.message } });
    console.error(`❌ Stellar shadow record ${record._id} ${status}: ${err.message}`);
    return false;
  }
}

// Settles copies whose outcome was never confirmed, from what the ledger says.
async function resolveUnconfirmed() {
  const stuck = await StellarShadowRecord.find({
    $or: [
      { status: 'unconfirmed' },
      { status: 'pending', updatedAt: { $lt: new Date(Date.now() - ABANDONED_AFTER_MS) } },
    ],
  }).sort({ updatedAt: 1 }).limit(50);
  for (const record of stuck) {
    const hash = record.pendingTxHash;
    const outcome = hash ? await deps.lookup(hash, record.pendingTxExpiresAt) : 'never_sent';
    if (outcome === 'success') await finish(record, hash);
    else if (outcome !== 'unknown') {
      await StellarShadowRecord.updateOne(
        { _id: record._id, status: record.status, pendingTxHash: hash },
        { $set: { status: 'failed', errorMessage: `The Stellar transaction did not go through (${outcome}).` } }
      );
    }
  }
}

let running = false;

/** One pass: settle uncertain copies, copy new payments, then retry failed ones. */
export async function runShadowSweep({ limit = BATCH } = {}) {
  const summary = { recorded: 0, failed: 0 };
  if (running || !isShadowModeOn()) return summary;
  running = true;
  try {
    await resolveUnconfirmed();

    const wallets = await StellarShadowWallet.find({ active: true }).lean();
    if (!wallets.length) return summary;
    const eligible = new Set((await Merchant.distinct('_id', {
      _id: { $in: wallets.map((w) => w.merchantId) }, ...REAL_MERCHANT, status: { $ne: 'locked' },
    })).map(String));
    const byMerchant = new Map(wallets.filter((w) => eligible.has(String(w.merchantId))).map((w) => [String(w.merchantId), w]));
    if (!byMerchant.size) return summary;

    const payments = await Transaction.aggregate([
      { $match: {
        type: { $in: SHADOW_PAYMENT_TYPES }, status: { $in: DONE }, currency: 'KES',
        $or: [...byMerchant.values()].map((w) => ({ merchantId: w.merchantId, createdAt: { $gte: w.since } })),
      } },
      { $project: { merchantId: 1, createdAt: 1, kes: { $cond: [{ $gt: ['$kesAmount', 0] }, '$kesAmount', '$amount'] } } },
      { $match: { kes: { $gt: 0 } } },
      { $lookup: { from: StellarShadowRecord.collection.name, localField: '_id', foreignField: 'transactionId', as: 'copy' } },
      { $match: { copy: { $size: 0 } } },
      { $sort: { createdAt: 1 } },
      { $limit: limit },
    ]);

    const rate = payments.length ? await deps.rate() : null;
    for (const p of payments) {
      let record;
      try {
        record = await StellarShadowRecord.create({
          transactionId: p._id, merchantId: p.merchantId, paidAt: p.createdAt,
          kesAmount: p.kes, usdcAmount: round7(p.kes * rate), rate,
        });
      } catch (err) {
        if (err?.code === 11000) continue; // another server instance took it
        throw err;
      }
      // Stop on the first problem (network down, wallet out of test USDC)
      // rather than failing the whole backlog.
      if (!(await send(record, byMerchant.get(String(p.merchantId))))) { summary.failed++; return summary; }
      summary.recorded++;
    }

    for (let i = payments.length; i < limit; i++) {
      const record = await StellarShadowRecord.findOneAndUpdate(
        {
          status: 'failed', attempts: { $lt: MAX_ATTEMPTS }, updatedAt: { $lt: new Date(Date.now() - RETRY_AFTER_MS) },
          merchantId: { $in: [...byMerchant.values()].map((w) => w.merchantId) },
        },
        { $set: { status: 'pending', pendingTxHash: null, pendingTxExpiresAt: null }, $inc: { attempts: 1 } },
        { sort: { updatedAt: 1 }, returnDocument: 'after' }
      );
      if (!record) break;
      if (!(await send(record, byMerchant.get(String(record.merchantId))))) { summary.failed++; break; }
      summary.recorded++;
    }
    return summary;
  } finally {
    running = false;
    if (summary.recorded || summary.failed) console.log('[STELLAR_SHADOW]', JSON.stringify(summary));
  }
}

/**
 * The most recent confirmed copies, for the public ledger on the traction page.
 * Returns only what is already public on Stellar: no merchant, payer or reference.
 */
export async function getLatestShadowRecords(excludeMerchantIds = [], limit = 12) {
  const rows = await StellarShadowRecord.find({
    status: 'completed', stellarTxHash: { $type: 'string', $ne: '' },
    paidAt: { $gte: LIVE_DATA_CUTOFF }, merchantId: { $nin: excludeMerchantIds },
  }).sort({ updatedAt: -1 }).limit(limit).select('kesAmount usdcAmount stellarTxHash updatedAt -_id').lean();
  return rows.map((r) => ({ hash: r.stellarTxHash, kes: r.kesAmount, usdc: r.usdcAmount, recordedAt: r.updatedAt.toISOString() }));
}

/** Confirmed copies only: aggregate figures for the public traction page. */
export async function getShadowTotals(excludeMerchantIds = []) {
  const [row] = await StellarShadowRecord.aggregate([
    { $match: { status: 'completed', paidAt: { $gte: LIVE_DATA_CUTOFF }, merchantId: { $nin: excludeMerchantIds } } },
    { $group: { _id: null, payments: { $sum: 1 }, kes: { $sum: '$kesAmount' }, merchants: { $addToSet: '$merchantId' } } },
  ]);
  return {
    network: 'testnet',
    paymentsRecorded: row?.payments || 0,
    kesValue: Math.round(row?.kes || 0),
    merchants: row?.merchants.length || 0,
  };
}
