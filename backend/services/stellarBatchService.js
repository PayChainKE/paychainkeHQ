import Merchant from '../models/Merchant.js';
import Transaction from '../models/Transaction.js';
import StellarLedgerEntry from '../models/StellarLedgerEntry.js';
import StellarBatch from '../models/StellarBatch.js';
import { MAX_BATCH_OPERATIONS } from '../utils/stellarHelper.js';
import {
  ABANDONED_AFTER_MS, MASTER_LOCK, buildReceiptHash, explorerTxUrl, inTransaction, isDefinitiveFailure,
  mirrorTransaction, sendTracked, stellarDeps as deps, withTimeout,
} from './stellarSettlementService.js';

// End-of-day batch settlement (Stellar Instaward round three). Testnet only.
//
// A merchant on the 'daily' schedule keeps every payment in KES during the day;
// each one's Stellar share waits as a 'queued' ledger entry. At 23:59 Nairobi
// time the sweep turns everything waiting into one transaction with one payment
// per merchant. KES is taken only then, in the same database transaction that
// creates the batch, and is returned if the batch does not go through.
//
// The sweep settles anything from before the last 23:59 that is still waiting,
// so a server that was down at that moment catches up when it starts.

const EAT_MS = 3 * 60 * 60 * 1000; // Nairobi is UTC+3 all year
const DAY_MS = 24 * 60 * 60 * 1000;
const SWEEP_AT_MS = (23 * 60 + 59) * 60 * 1000;
const MAX_ENTRIES = 500;
const MAX_ENTRY_ATTEMPTS = 8;
const BATCH_TIMEOUT_MS = 90_000;
const round2 = (n) => Math.round(n * 100) / 100;
const round7 = (n) => Math.round(n * 1e7) / 1e7;
const UNFINISHED = ['pending', 'unconfirmed'];

// ── Times ───────────────────────────────────────────────────────────────

/** The most recent 23:59 in Nairobi, at or before now. */
export function lastCutoff(now = new Date()) {
  const nairobi = new Date(now).getTime() + EAT_MS;
  const today = Math.floor(nairobi / DAY_MS) * DAY_MS + SWEEP_AT_MS;
  return new Date((today <= nairobi ? today : today - DAY_MS) - EAT_MS);
}
export const nextCutoff = (now = new Date()) => new Date(lastCutoff(now).getTime() + DAY_MS);
export const settlementDay = (cutoff) => new Date(new Date(cutoff).getTime() + EAT_MS).toISOString().slice(0, 10);

/** Takes each merchant's oldest entries for as long as their KES balance covers them. */
export function chooseAffordable(entries, kesBalance) {
  const take = []; const short = [];
  let total = 0;
  for (const e of entries) {
    const next = round2(total + e.kesAmount);
    if (next <= kesBalance) { take.push(e); total = next; } else short.push(e);
  }
  return { take, short, total };
}

// ── Creating a batch ────────────────────────────────────────────────────

const note = (batch, message) => {
  console.log(`[STELLAR_BATCH] ${batch.batchNumber} ${message}`);
  return StellarBatch.updateOne({ _id: batch._id }, { $push: { log: { at: new Date(), message } } });
};

/** Claims what is waiting and takes the KES. Returns the batch, 'retry' if only unpayable entries were found, or null if nothing is waiting. */
async function claimBatch({ cutoff, now, trigger }) {
  const waiting = { status: 'queued', createdAt: { $lte: cutoff }, $or: [{ nextAttemptAt: null }, { nextAttemptAt: { $lte: now } }] };
  if (!(await StellarLedgerEntry.exists(waiting))) return null;
  const rate = await deps.rate();

  return inTransaction(async (session) => {
    const entries = await StellarLedgerEntry.find(waiting).sort({ createdAt: 1 }).limit(MAX_ENTRIES).session(session).lean();
    if (!entries.length) return null;
    const byMerchant = new Map();
    for (const e of entries) {
      const key = String(e.merchantId);
      if (!byMerchant.has(key)) {
        if (byMerchant.size === MAX_BATCH_OPERATIONS) continue; // goes in the next batch
        byMerchant.set(key, []);
      }
      byMerchant.get(key).push(e);
    }
    const merchants = await Merchant.find({ _id: { $in: [...byMerchant.keys()] } }).select('stellarPublicKey isDemoMerchant kesBalance').session(session).lean();
    const merchantOf = new Map(merchants.map((m) => [String(m._id), m]));

    const payments = []; const taken = []; const unpayable = [];
    for (const [id, theirs] of byMerchant) {
      const m = merchantOf.get(id);
      if (!m?.stellarPublicKey || !m.isDemoMerchant) {
        unpayable.push(...theirs.map((e) => [e, 'NO_WALLET', 'This merchant has no Stellar wallet.']));
        continue;
      }
      const { take, short, total } = chooseAffordable(theirs, m.kesBalance || 0);
      unpayable.push(...short.map((e) => [e, 'INSUFFICIENT_KES', 'Not enough KES left at the end of the day. Nothing was converted.']));
      if (!take.length) continue;
      const withUsdc = take.map((e) => ({ ...e, usdcAmount: round7(e.kesAmount * rate) }));
      payments.push({
        merchantId: m._id, destination: m.stellarPublicKey, kesAmount: total,
        usdcAmount: round7(withUsdc.reduce((t, e) => t + e.usdcAmount, 0)), entryCount: take.length,
      });
      taken.push(...withUsdc);
    }

    const updates = unpayable.map(([e, errorCode, errorMessage]) => ({
      updateOne: { filter: { _id: e._id, status: 'queued' }, update: { $set: { status: 'failed', errorCode, errorMessage } } },
    }));
    let batch = 'retry';
    if (payments.length) {
      const day = settlementDay(cutoff);
      const sequence = await StellarBatch.countDocuments({ settlementDay: day }).session(session);
      [batch] = await StellarBatch.create([{
        batchNumber: `B${day.replaceAll('-', '')}-${sequence + 1}`, settlementDay: day, cutoff, trigger, rate, payments,
        entryCount: taken.length,
        kesAmount: round2(payments.reduce((t, p) => t + p.kesAmount, 0)),
        usdcAmount: round7(payments.reduce((t, p) => t + p.usdcAmount, 0)),
      }], { session });
      updates.push(...taken.map((e) => ({
        updateOne: {
          filter: { _id: e._id, status: 'queued' },
          update: { $set: { status: 'pending', batchId: batch._id, rate, usdcAmount: e.usdcAmount, errorCode: null, errorMessage: null } },
        },
      })));
      const debits = await Merchant.bulkWrite(payments.map((p) => ({
        updateOne: { filter: { _id: p.merchantId, kesBalance: { $gte: p.kesAmount } }, update: { $inc: { kesBalance: -p.kesAmount } } },
      })), { session });
      if (debits.modifiedCount !== payments.length) throw new Error('A balance changed while the batch was being prepared.');
    }
    const marked = await StellarLedgerEntry.bulkWrite(updates, { session });
    if (marked.modifiedCount !== updates.length) throw new Error('A waiting settlement changed while the batch was being prepared.');
    return batch;
  });
}

// ── Finishing a batch ───────────────────────────────────────────────────

async function completeBatch(batch, txHash) {
  const merchants = await Merchant.find({ _id: { $in: batch.payments.map((p) => p.merchantId) } });
  const merchantOf = new Map(merchants.map((m) => [String(m._id), m]));
  // Prefer each real wallet balance; if it can't be read, adjust our own figure.
  const balances = new Map();
  for (let i = 0; i < batch.payments.length; i += 10) {
    await Promise.all(batch.payments.slice(i, i + 10).map(async (p) => {
      balances.set(String(p.merchantId), await withTimeout(deps.balance(p.destination), 5_000).catch(() => null));
    }));
  }
  const entries = await StellarLedgerEntry.find({ batchId: batch._id }).lean();

  const done = await inTransaction(async (session) => {
    const claimed = await StellarBatch.findOneAndUpdate(
      { _id: batch._id, status: { $in: UNFINISHED } },
      { $set: { status: 'completed', stellarTxHash: txHash, completedAt: new Date(), errorMessage: null } }, { session }
    );
    if (!claimed) return false;
    await StellarLedgerEntry.bulkWrite(entries.map((e) => ({
      updateOne: {
        filter: { _id: e._id, batchId: batch._id },
        update: { $set: {
          status: 'completed', stellarTxHash: txHash, errorCode: null, errorMessage: null,
          receiptHash: buildReceiptHash({
            entryId: String(e._id), merchantId: String(e.merchantId), kind: e.kind, kesAmount: e.kesAmount, usdcAmount: e.usdcAmount,
            rate: e.rate, stellarTxHash: txHash, sourceReference: e.sourceReference || null, batchNumber: batch.batchNumber,
          }),
        } },
      },
    })), { session });
    // One row per merchant. References are unique, so each carries its position
    // in the transaction; "#1" is ignored when the hash is opened as a link.
    await Transaction.create(batch.payments.map((p, i) => mirrorTransaction(
      { kind: 'split_settlement', kesAmount: p.kesAmount, usdcAmount: p.usdcAmount }, merchantOf.get(String(p.merchantId)), `${txHash}#${i + 1}`
    )), { session, ordered: true });
    await Merchant.bulkWrite(batch.payments.map((p) => {
      const live = balances.get(String(p.merchantId));
      return { updateOne: { filter: { _id: p.merchantId }, update: live === null ? { $inc: { usdcBalance: p.usdcAmount } } : { $set: { usdcBalance: live } } } };
    }), { session });
    return true;
  });
  if (done) await note(batch, `confirmed on Stellar: ${explorerTxUrl(txHash)}`);
  return done;
}

/**
 * A batch that did not go through: returns the KES, then puts its entries back in
 * the queue. Payments Stellar named as the cause fail on their own, so one bad
 * wallet can't hold up everyone else.
 */
async function releaseBatch(batch, message, badOperations = []) {
  const blamed = new Map(badOperations.map(({ index, code }) => [String(batch.payments[index]?.merchantId), code]));
  const entries = await StellarLedgerEntry.find({ batchId: batch._id }).lean();
  const released = await inTransaction(async (session) => {
    const claimed = await StellarBatch.findOneAndUpdate(
      { _id: batch._id, status: { $in: UNFINISHED } }, { $set: { status: 'failed', errorMessage: message } }, { session }
    );
    if (!claimed) return false;
    await Merchant.bulkWrite(batch.payments.map((p) => ({
      updateOne: { filter: { _id: p.merchantId }, update: { $inc: { kesBalance: p.kesAmount } } },
    })), { session });
    await StellarLedgerEntry.bulkWrite(entries.map((e) => {
      const code = blamed.get(String(e.merchantId));
      // Held back by someone else's wallet: goes straight into the next batch.
      const attempts = (e.attempts || 0) + (blamed.size ? 0 : 1);
      const set = code || attempts >= MAX_ENTRY_ATTEMPTS
        ? { status: 'failed', errorCode: code || 'BATCH_FAILED', errorMessage: `${code ? `Stellar would not accept this wallet (${code}).` : message} KES was returned to the merchant.` }
        : {
          status: 'queued', batchId: null, usdcAmount: 0, rate: null, attempts,
          nextAttemptAt: blamed.size ? null : new Date(Date.now() + 60_000 * 2 ** (attempts - 1)),
        };
      return { updateOne: { filter: { _id: e._id, batchId: batch._id }, update: { $set: set } } };
    }), { session });
    return true;
  });
  if (released) {
    await note(batch, `did not go through, KES returned: ${message}${blamed.size ? ` ${blamed.size} wallet(s) removed, the rest will be sent again.` : ''}`);
  }
  return released;
}

async function sendBatch(batch) {
  await note(batch, `${batch.trigger} sweep: ${batch.entryCount} payments for ${batch.payments.length} merchants, KES ${batch.kesAmount} -> ${batch.usdcAmount} USDC in one transaction of ${batch.payments.length} operations`);
  let txHash;
  try {
    const payments = batch.payments.map((p) => ({ destination: p.destination, amount: p.usdcAmount }));
    txHash = await sendTracked(batch._id, MASTER_LOCK, (hooks) => deps.settleBatch(payments, batch.batchNumber, hooks), StellarBatch, BATCH_TIMEOUT_MS);
  } catch (err) {
    if (err.notSent || isDefinitiveFailure(err)) {
      await releaseBatch(batch, err.message, err.badOperations);
      return 'failed';
    }
    await StellarBatch.updateOne({ _id: batch._id, status: 'pending' }, { $set: { status: 'unconfirmed', errorMessage: err.message } });
    await note(batch, `no confirmation yet (${err.message}); checking the ledger`);
    return 'unconfirmed';
  }
  // If this throws, the batch stays pending with its hash and
  // resolveStuckBatches() completes it.
  await completeBatch(batch, txHash);
  return 'completed';
}

// ── The sweep ───────────────────────────────────────────────────────────

let sweeping = false;

/**
 * Settles everything that was waiting at the cutoff (by default the last 23:59).
 * Cheap to call often: one small query when nothing is due.
 */
export async function runSettlementSweep({ now = new Date(), cutoff = lastCutoff(now), trigger = 'scheduled' } = {}) {
  const summary = { completed: 0, failed: 0, unconfirmed: 0, payments: 0 };
  if (sweeping) return summary;
  sweeping = true;
  try {
    for (let i = 0; i < 50; i++) {
      const batch = await claimBatch({ cutoff, now, trigger });
      if (!batch) break;
      if (batch === 'retry') continue;
      const outcome = await sendBatch(batch);
      summary[outcome]++;
      if (outcome === 'completed') summary.payments += batch.entryCount;
    }
    return summary;
  } finally {
    sweeping = false;
    if (summary.completed || summary.failed || summary.unconfirmed) console.log('[STELLAR_BATCH] sweep', JSON.stringify({ day: settlementDay(cutoff), ...summary }));
  }
}

let resolving = false;

/** Same as resolveStuckEntries(), for batches: the Stellar ledger decides. */
export async function resolveStuckBatches() {
  const summary = { completed: 0, released: 0, waiting: 0 };
  if (resolving) return summary;
  resolving = true;
  try {
    const stuck = await StellarBatch.find({
      $or: [{ status: 'unconfirmed' }, { status: 'pending', createdAt: { $lt: new Date(Date.now() - ABANDONED_AFTER_MS) } }],
    }).sort({ updatedAt: 1 }).limit(20);
    for (const batch of stuck) {
      try {
        const hash = batch.pendingTxHash;
        const outcome = hash ? await withTimeout(deps.lookup(hash, batch.pendingTxExpiresAt)) : 'never_sent';
        if (outcome === 'success') {
          await completeBatch(batch, await deps.finalHash(hash).catch(() => hash));
          summary.completed++;
        } else if (outcome === 'unknown') summary.waiting++;
        else if (await releaseBatch(batch, `The Stellar transaction did not go through (${outcome}).`)) summary.released++;
      } catch (err) {
        summary.waiting++;
        console.error(`⚠️ Could not resolve Stellar batch ${batch.batchNumber}:`, err.message);
      }
    }
    return summary;
  } finally {
    resolving = false;
  }
}
