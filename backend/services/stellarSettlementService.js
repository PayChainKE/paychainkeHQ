import crypto from 'crypto';
import mongoose from 'mongoose';
import Merchant from '../models/Merchant.js';
import Transaction from '../models/Transaction.js';
import StellarLedgerEntry from '../models/StellarLedgerEntry.js';
import * as stellar from '../utils/stellarHelper.js';
import { getLiveKesToUsdcRate } from '../utils/rateEngine.js';
import { debitAvailableBalance } from '../utils/availableBalance.js';

// Stellar Instaward round two — testnet only, fiat side simulated.
//
//  Deliverable 1: a per-merchant settlement rule. A Stellar pilot merchant
//    (Merchant.isDemoMerchant) sets what share of each incoming payment is
//    auto-converted to testnet USDC in their Stellar wallet; the rest stays
//    liquid in KES. Applied AFTER the KES credit, off the payment path, so a
//    slow Stellar network can never delay or break a payment notification
//    (the reason the old automatic conversion was switched off — see
//    config/inflationShieldFlag.js).
//  Deliverable 2: Request Payout — debits the merchant's Stellar wallet
//    on-chain and produces a SIMULATED M-Pesa B2C disbursement to their
//    registered phone, with a receipt hash. No real money moves and no NCBA
//    rail is touched.
//
// Every event is written to StellarLedgerEntry, the source of the
// reconciliation statement (with StellarExpert testnet links).

export const MIN_SPLIT_KES = 1;
// Ledger kinds shown on the reconciliation statements (manual swaps are only
// tracked so a stuck one can be resolved).
export const STATEMENT_KINDS = ['split_settlement', 'redemption'];
let stellarCallTimeoutMs = Number(process.env.STELLAR_CALL_TIMEOUT_MS) || 25_000;
// Test hook: the stress test shortens this to prove RPC-timeout handling.
export const __setStellarTimeoutMs = (ms) => { stellarCallTimeoutMs = ms; };

export class SettlementError extends Error {
  constructor(message, code, status = 400) {
    super(message);
    this.name = 'SettlementError';
    this.code = code;
    this.status = status;
  }
}

// Stellar / rate dependencies, overridable so the stress test and unit tests
// can run without the network (see scripts/stellar-stress-test.js).
const deps = {
  settle: stellar.settleInflationShield,
  settleBatch: stellar.settleBatch,
  sweep: stellar.swapUsdcToKesOnChain,
  balance: stellar.getWalletBalance,
  lookup: stellar.lookupTransaction,
  finalHash: stellar.getFinalHash,
  feeCharged: stellar.getFeeCharged,
  rate: getLiveKesToUsdcRate,
};
export const stellarDeps = deps;
export const __setStellarDeps = (overrides) => Object.assign(deps, overrides);

const round2 = (n) => Math.round(n * 100) / 100;
const round7 = (n) => Math.round(n * 1e7) / 1e7;

// ── Pure helpers (unit-tested) ──────────────────────────────────────────

/** Splits a net KES credit: stellarKes goes to USDC, liquidKes stays in KES. */
export function computeSplit(netAmount, percent) {
  const net = Number(netAmount);
  const pct = Number(percent);
  const safeNet = Number.isFinite(net) && net > 0 ? net : 0;
  if (!safeNet || !Number.isFinite(pct) || pct <= 0) return { stellarKes: 0, liquidKes: round2(safeNet) };
  const stellarKes = round2((safeNet * Math.min(pct, 100)) / 100);
  return { stellarKes, liquidKes: round2(safeNet - stellarKes) };
}

const stableStringify = (value) => {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().map((k) => `${JSON.stringify(k)}:${stableStringify(value[k])}`).join(',')}}`;
  }
  return JSON.stringify(value);
};

/** SHA-256 over the canonical (key-sorted) JSON of the receipt fields. */
export const buildReceiptHash = (fields) =>
  crypto.createHash('sha256').update(stableStringify(fields)).digest('hex');

export const explorerTxUrl = (hash) => {
  if (!hash) return null;
  const net = String(stellar.STELLAR_NETWORK).toUpperCase() === 'PUBLIC' ? 'public' : 'testnet';
  return `https://stellar.expert/explorer/${net}/tx/${hash}`;
};

const toMsisdn254 = (phone) => {
  const d = String(phone || '').replace(/\D/g, '');
  if (/^254[71]\d{8}$/.test(d)) return d;
  if (/^0[71]\d{8}$/.test(d)) return `254${d.slice(1)}`;
  if (/^[71]\d{8}$/.test(d)) return `254${d}`;
  return d || null;
};

export const maskPhone = (phone) => {
  const d = toMsisdn254(phone);
  if (!d || d.length < 9) return null;
  const local = d.startsWith('254') ? `0${d.slice(3)}` : d;
  return `${local.slice(0, 4)} *** ${local.slice(-3)}`;
};

/**
 * Builds a Safaricom-Daraja-shaped B2C request and a successful result payload.
 * SIMULATION ONLY: it is never sent anywhere (the callback URLs are on the
 * reserved `.invalid` TLD so nothing could ever resolve them) and every field
 * says so. Stored on the ledger entry as the audit trail of the disbursement.
 */
export function buildSimulatedB2C({ phone, kesAmount, reference, now = new Date() }) {
  const msisdn = toMsisdn254(phone);
  const originator = crypto.randomUUID();
  const transactionId = `SIM${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  return {
    simulated: true,
    request: {
      InitiatorName: 'PAYCHAIN_SIMULATION',
      SecurityCredential: 'SIMULATED',
      CommandID: 'BusinessPayment',
      Amount: kesAmount,
      PartyA: 'SIMULATED',
      PartyB: msisdn,
      Remarks: `PayChain Stellar redemption ${reference}`,
      QueueTimeOutURL: 'https://simulated.invalid/b2c/timeout',
      ResultURL: 'https://simulated.invalid/b2c/result',
      Occasion: 'STELLAR_REDEMPTION',
    },
    response: {
      Result: {
        ResultType: 0,
        ResultCode: 0,
        ResultDesc: 'The service request is processed successfully. (SIMULATED)',
        OriginatorConversationID: originator,
        ConversationID: `AG_SIM_${originator.slice(0, 8)}`,
        TransactionID: transactionId,
        ResultParameters: {
          ResultParameter: [
            { Key: 'TransactionAmount', Value: kesAmount },
            { Key: 'TransactionReceipt', Value: transactionId },
            { Key: 'ReceiverPartyPublicName', Value: `${maskPhone(phone) || msisdn} (simulated)` },
            { Key: 'TransactionCompletedDateTime', Value: now.toISOString() },
          ],
        },
      },
    },
  };
}

// Spreadsheet formula injection guard for the CSV export.
const csvCell = (v) => {
  let s = v === null || v === undefined ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export const RECONCILIATION_COLUMNS = [
  'Date (UTC)', 'Type', 'Status', 'Source payment', 'Payment KES', 'M-Pesa fee KES', 'PayChain fee KES', 'Net credited KES',
  'Settled', 'Split %', 'KES', 'USDC', 'Rate (USDC per KES)', 'KES per USDC', 'Stellar network fee XLM', 'Stellar tx hash', 'StellarExpert link', 'Receipt hash', 'Simulated M-Pesa receipt', 'Note',
];

export function ledgerEntryToRow(e) {
  return [
    new Date(e.createdAt).toISOString(),
    e.kind === 'split_settlement' ? 'Auto-settlement to Stellar' : 'Redemption to M-Pesa (simulated)',
    e.status,
    e.sourceReference || '',
    e.grossKes ?? '',
    e.mpesaFeeKes ?? '',
    e.paychainFeeKes ?? '',
    e.netKes ?? '',
    e.kind !== 'split_settlement' ? '' : e.batchNumber ? `End of day, batch ${e.batchNumber}` : e.status === 'queued' ? 'End of day, waiting' : 'Instant',
    e.splitPercent ?? '',
    e.kesAmount ?? '',
    e.usdcAmount ?? '',
    e.rate ?? '',
    e.kesPerUsdc ?? '',
    e.networkFeeXlm ?? '',
    e.stellarTxHash || '',
    explorerTxUrl(e.stellarTxHash) || '',
    e.receiptHash || '',
    e.simulatedB2C?.response?.Result?.TransactionID || '',
    e.errorMessage || '',
  ];
}

export function ledgerToCsv(entries, { withMerchant = false } = {}) {
  const row = (e) => (withMerchant ? [e.businessName, ...ledgerEntryToRow(e)] : ledgerEntryToRow(e));
  return [withMerchant ? ['Merchant', ...RECONCILIATION_COLUMNS] : RECONCILIATION_COLUMNS, ...entries.map(row)]
    .map((row) => row.map(csvCell).join(','))
    .join('\r\n');
}

// A failure that provably left nothing on the ledger (funds short, no
// trustline, network rejected the tx) versus an ambiguous one (timeout, dropped
// connection) where the transaction may still have landed.
const DEFINITIVE_FAILURE = [
  /insufficient usdc/i, /no usdc trustline/i, /does not exist/i, /too small/i,
  /\bop_[a-z_]+/i, /\btx_[a-z_]+/i, /is not set/i, /could not decrypt/i,
];
export const isDefinitiveFailure = (err) =>
  err?.code === 'INSUFFICIENT_USDC' || DEFINITIVE_FAILURE.some((re) => re.test(String(err?.message || '')));

export const withTimeout = (promise, ms = stellarCallTimeoutMs) => {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(
      () => reject(new SettlementError('The Stellar network did not respond in time.', 'RPC_TIMEOUT', 504)),
      ms
    );
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
};

const assertPilotMerchant = (merchant) => {
  if (!merchant?.isDemoMerchant) {
    throw new SettlementError('This feature is not available on your account.', 'NOT_AVAILABLE', 403);
  }
  if (!merchant.stellarPublicKey) {
    throw new SettlementError('No Stellar wallet configured for this merchant.', 'NO_WALLET', 400);
  }
};

// ── Tracked on-chain sends ──────────────────────────────────────────────
//
// Every movement goes: ledger entry 'pending' -> transaction hash saved ->
// sent -> 'completed' or 'failed'. If the outcome isn't known in time it is
// left 'unconfirmed', and resolveStuckEntries() settles it later from what the
// Stellar ledger says about that hash. Completing or failing an entry claims it
// and moves the KES in one database transaction, so it can only happen once
// whoever gets there first.

export const MASTER_LOCK = 'MASTER_WALLET';
const UNFINISHED = ['pending', 'unconfirmed'];

export const inTransaction = async (fn) => {
  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => { result = await fn(session); });
    return result;
  } finally {
    await session.endSession();
  }
};

/**
 * Runs one on-chain send in the sending wallet's queue. The timeout covers the
 * send itself, not the wait in the queue. On error, err.notSent says that
 * nothing ever left for the network. Model is where the entry lives (shadow mode
 * keeps its own, see stellarShadowService.js).
 */
export const sendTracked = (entryId, lockKey, send, Model = StellarLedgerEntry, timeoutMs = undefined) => stellar.withAccountLock(lockKey, async () => {
  const state = { prepared: false, cancelled: false };
  const hooks = {
    isCancelled: () => state.cancelled,
    onPrepared: async ({ hash, expiresAt }) => {
      state.prepared = false; // any earlier attempt was definitively rejected
      if (state.cancelled) throw new Error('Cancelled before it was sent.');
      state.prepared = true; // assume the worst while the write is in flight
      try {
        // Only while still pending: if the resolver already failed this entry
        // (and refunded it), it must not be sent any more.
        const saved = await Model.findOneAndUpdate(
          { _id: entryId, status: 'pending' },
          { $set: { pendingTxHash: hash, pendingTxExpiresAt: expiresAt } }
        );
        if (!saved || state.cancelled) throw new Error('Cancelled before it was sent.');
      } catch (err) {
        state.prepared = false;
        throw err;
      }
    },
  };
  try {
    return await withTimeout(send(hooks), timeoutMs);
  } catch (err) {
    state.cancelled = true;
    err.notSent = !state.prepared;
    throw err;
  }
});

const isKesFunded = (entry) =>
  entry.kind === 'split_settlement' || (entry.kind === 'manual_swap' && entry.direction === 'KES_TO_USDC');

/** Marks an entry failed and returns any KES taken for it. False if someone else already finished it. */
async function failEntry(entry, { errorCode, errorMessage, match = {} }) {
  const refundKes = isKesFunded(entry);
  return inTransaction(async (session) => {
    const claimed = await StellarLedgerEntry.findOneAndUpdate(
      { _id: entry._id, status: { $in: UNFINISHED }, ...match },
      { $set: { status: 'failed', errorCode, errorMessage: refundKes ? `${errorMessage} KES was returned to the merchant.` : errorMessage } },
      { session }
    );
    if (!claimed) return false;
    if (refundKes) await Merchant.updateOne({ _id: entry.merchantId }, { $inc: { kesBalance: entry.kesAmount } }, { session });
    return true;
  });
}

export const mirrorTransaction = (entry, merchant, txHash) => {
  const wallet = { name: merchant.businessName, id: merchant.stellarPublicKey };
  const common = {
    merchantId: merchant._id, accountNumber: merchant.ncbaMerchantCode, type: 'fx_swap',
    kesAmount: entry.kesAmount, usdcAmount: entry.usdcAmount, status: 'completed', reference: txHash,
  };
  if (isKesFunded(entry)) {
    const name = entry.kind === 'manual_swap' ? 'Manual Swap' : 'Auto-settlement';
    return { ...common, amount: entry.usdcAmount, currency: 'USDC', sender: { name, id: 'MASTER_WALLET' }, recipient: wallet };
  }
  const recipient = entry.kind === 'manual_swap'
    ? { name: 'Manual Swap', id: 'MASTER_WALLET' }
    : { name: 'M-Pesa payout (simulated)', id: maskPhone(merchant.phone) || 'REGISTERED_PHONE' };
  return { ...common, amount: entry.kesAmount, currency: 'KES', sender: wallet, recipient };
};

/**
 * Records a confirmed on-chain movement: ledger entry, transaction row and
 * balances together. Returns { entry, merchant } as they now stand; safe to
 * call twice for the same entry.
 */
async function completeEntry(entry, txHash) {
  const merchant = await Merchant.findById(entry.merchantId);
  const usdcDelta = isKesFunded(entry) ? entry.usdcAmount : -entry.usdcAmount;

  const receipt = {
    entryId: String(entry._id), merchantId: String(entry.merchantId), kind: entry.kind,
    kesAmount: entry.kesAmount, usdcAmount: entry.usdcAmount, rate: entry.rate, stellarTxHash: txHash,
  };
  let b2c = null;
  if (entry.kind === 'split_settlement') receipt.sourceReference = entry.sourceReference || null;
  if (entry.kind === 'redemption') {
    b2c = buildSimulatedB2C({ phone: merchant.phone, kesAmount: entry.kesAmount, reference: String(entry._id) });
    receipt.b2cTransactionId = b2c.response.Result.TransactionID;
  }

  // Prefer the real wallet balance; if it can't be read, adjust our own figure.
  const liveUsdc = await withTimeout(deps.balance(merchant.stellarPublicKey), 5_000).catch(() => null);
  const update = liveUsdc === null ? { $inc: { usdcBalance: usdcDelta } } : { $set: { usdcBalance: liveUsdc } };
  if (entry.kind === 'manual_swap' && entry.direction === 'USDC_TO_KES') {
    update.$inc = { ...update.$inc, kesBalance: entry.kesAmount };
  }

  const done = await inTransaction(async (session) => {
    const claimed = await StellarLedgerEntry.findOneAndUpdate(
      { _id: entry._id, status: { $in: UNFINISHED } },
      { $set: { status: 'completed', stellarTxHash: txHash, receiptHash: buildReceiptHash(receipt), simulatedB2C: b2c, errorCode: null, errorMessage: null } },
      { returnDocument: 'after', session }
    );
    if (!claimed) return null;
    await Transaction.create([mirrorTransaction(entry, merchant, txHash)], { session });
    const updated = await Merchant.findByIdAndUpdate(entry.merchantId, update, { returnDocument: 'after', session });
    return { entry: claimed, merchant: updated };
  });
  if (done) return done;
  // The resolver finished it first.
  return { entry: await StellarLedgerEntry.findById(entry._id), merchant: await Merchant.findById(entry.merchantId) };
}

/**
 * Handles a failed send: refunds straight away when nothing can have moved,
 * otherwise leaves the entry for resolveStuckEntries(). Returns true if definitive.
 */
async function handleSendError(entry, err) {
  const definitive = err.notSent || isDefinitiveFailure(err);
  if (definitive) {
    await failEntry(entry, { errorCode: err.code || 'STELLAR_REJECTED', errorMessage: err.message });
  } else {
    await StellarLedgerEntry.updateOne({ _id: entry._id, status: 'pending' }, {
      $set: {
        status: 'unconfirmed',
        errorCode: err.code || 'STELLAR_UNCONFIRMED',
        errorMessage: `${err.message} Checking the Stellar ledger; this completes or is reversed automatically.`,
      },
    });
  }
  console.error(`❌ Stellar ${entry.kind} ${definitive ? 'failed' : 'unconfirmed'} entry=${entry._id}: ${err.message}`);
  return definitive;
}

// A 'pending' entry this old was abandoned (e.g. by a restart mid-send).
export const ABANDONED_AFTER_MS = 10 * 60 * 1000;
let resolving = false;

/**
 * Settles entries whose outcome was never confirmed: completed if the
 * transaction is on the ledger, failed (and refunded) if it was rejected, was
 * never sent, or expired without landing. Anything still undecided waits for
 * the next run. Entries from before hashes were tracked are left alone: there
 * is nothing to look up, so they need a manual check.
 */
export async function resolveStuckEntries({ limit = 100 } = {}) {
  const summary = { completed: 0, refunded: 0, waiting: 0 };
  if (resolving) return summary;
  resolving = true;
  try {
    const stuck = await StellarLedgerEntry.find({
      hashTracked: true,
      batchId: null, // batched ones are settled by resolveStuckBatches()
      $or: [
        { status: 'unconfirmed' },
        { status: 'pending', createdAt: { $lt: new Date(Date.now() - ABANDONED_AFTER_MS) } },
      ],
    }).sort({ updatedAt: 1 }).limit(limit);

    for (const entry of stuck) {
      try {
        const hash = entry.pendingTxHash;
        const outcome = hash ? await withTimeout(deps.lookup(hash, entry.pendingTxExpiresAt)) : 'never_sent';
        if (outcome === 'success') {
          await completeEntry(entry, await deps.finalHash(hash).catch(() => hash));
          summary.completed++;
        } else if (outcome === 'unknown') {
          summary.waiting++;
        } else {
          // match: skip it if a newer attempt has replaced this hash meanwhile.
          const failed = await failEntry(entry, {
            errorCode: `STELLAR_${outcome.toUpperCase()}`,
            errorMessage: 'The Stellar transaction did not go through.',
            match: { pendingTxHash: hash },
          });
          if (failed) summary.refunded++;
        }
      } catch (err) {
        summary.waiting++;
        console.error(`⚠️ Could not resolve Stellar entry ${entry._id}:`, err.message);
      }
    }
    if (stuck.length) console.log('[STELLAR_RESOLVE]', JSON.stringify(summary));
    return summary;
  } finally {
    resolving = false;
  }
}

/**
 * Fills in what the network charged for completed movements (shown on the
 * statements). A batch's fee is shared equally between the payments in it. Done afterwards so it can never slow down or fail a settlement.
 */
export async function recordNetworkFees({ limit = 50 } = {}) {
  const missing = await StellarLedgerEntry.find({
    status: 'completed', stellarTxHash: { $type: 'string' }, networkFeeXlm: null,
  }).sort({ createdAt: -1 }).limit(limit).select('stellarTxHash').lean();
  const entries = [...new Map(missing.map((e) => [e.stellarTxHash, e])).values()];
  let recorded = 0;
  for (let i = 0; i < entries.length; i += 5) {
    await Promise.all(entries.slice(i, i + 5).map(async (e) => {
      try {
        const charged = await withTimeout(deps.feeCharged(e.stellarTxHash));
        const sharedBy = await StellarLedgerEntry.countDocuments({ stellarTxHash: e.stellarTxHash });
        const { modifiedCount } = await StellarLedgerEntry.updateMany(
          { stellarTxHash: e.stellarTxHash, networkFeeXlm: null }, { $set: { networkFeeXlm: charged / sharedBy } }
        );
        recorded += modifiedCount;
      } catch (err) {
        console.error(`⚠️ Could not read the network fee for ${e.stellarTxHash}:`, err.message);
      }
    }));
  }
  return recorded;
}

// ── Settlement rule (Deliverable 1) ─────────────────────────────────────

export const getSettlementRule = (merchant) => {
  const enabled = !!merchant?.settlementRule?.enabled;
  const stellarSharePercent = Number(merchant?.settlementRule?.stellarSharePercent) || 0;
  const schedule = merchant?.settlementRule?.schedule === 'daily' ? 'daily' : 'instant';
  return { enabled, stellarSharePercent, liquidSharePercent: 100 - stellarSharePercent, schedule };
};

export async function saveSettlementRule(merchantId, { enabled, stellarSharePercent, schedule }) {
  const merchant = await Merchant.findById(merchantId).select('isDemoMerchant stellarPublicKey settlementRule');
  assertPilotMerchant(merchant);

  const pct = Number(stellarSharePercent);
  if (!Number.isFinite(pct) || pct < 0 || pct > 100) {
    throw new SettlementError('Stellar share must be a percentage between 0 and 100.', 'INVALID_PERCENT');
  }
  if (typeof enabled !== 'boolean') {
    throw new SettlementError('enabled must be true or false.', 'INVALID_ENABLED');
  }
  if (schedule !== undefined && !['instant', 'daily'].includes(schedule)) {
    throw new SettlementError('Schedule must be instant or daily.', 'INVALID_SCHEDULE');
  }

  const updated = await Merchant.findByIdAndUpdate(
    merchantId,
    { $set: { 'settlementRule.enabled': enabled, 'settlementRule.stellarSharePercent': Math.round(pct * 100) / 100, ...(schedule ? { 'settlementRule.schedule': schedule } : {}) } },
    { returnDocument: 'after' }
  );
  return getSettlementRule(updated);
}

/**
 * Applies the merchant's rule to one incoming payment that has already been
 * credited in KES. Returns a small result object and never throws for an
 * expected outcome (skipped / failed / unconfirmed) — callers run it detached.
 */
export async function applySettlementSplit({ merchantId, netAmount, sourceReference }) {
  const merchant = await Merchant.findById(merchantId)
    .select('isDemoMerchant stellarPublicKey settlementRule businessName ncbaMerchantCode');
  if (!merchant?.isDemoMerchant) return { skipped: 'not_pilot_merchant' };
  const rule = getSettlementRule(merchant);
  if (!rule.enabled || rule.stellarSharePercent <= 0) return { skipped: 'rule_off' };
  if (!merchant.stellarPublicKey) return { skipped: 'no_wallet' };

  const { stellarKes } = computeSplit(netAmount, rule.stellarSharePercent);
  if (stellarKes < MIN_SPLIT_KES) return { skipped: 'below_minimum' };

  // End-of-day merchants: only noted here. The KES stays with the merchant until
  // the nightly sweep (services/stellarBatchService.js).
  if (rule.schedule === 'daily') {
    try {
      const queued = await StellarLedgerEntry.create({
        merchantId, kind: 'split_settlement', status: 'queued', sourceReference: sourceReference || null,
        splitPercent: rule.stellarSharePercent, kesAmount: stellarKes,
      });
      return { queued: true, entryId: queued._id, kesAmount: stellarKes };
    } catch (err) {
      if (err?.code === 11000) return { skipped: 'already_split' };
      throw err;
    }
  }

  const ratePerKes = await deps.rate();
  const usdcAmount = round7(stellarKes * ratePerKes);
  if (!(usdcAmount > 0)) return { skipped: 'below_minimum' };

  // One split per incoming payment: the unique index makes a webhook retry a
  // no-op. The entry and the KES debit are saved together, so a crash can't
  // leave one without the other.
  let entry; let debited;
  try {
    await inTransaction(async (session) => {
      [entry] = await StellarLedgerEntry.create([{
        merchantId, kind: 'split_settlement', status: 'pending', sourceReference: sourceReference || null,
        splitPercent: rule.stellarSharePercent, kesAmount: stellarKes, usdcAmount, rate: ratePerKes, hashTracked: true,
      }], { session });
      debited = await Merchant.findOneAndUpdate(
        { _id: merchantId, kesBalance: { $gte: stellarKes } },
        { $inc: { kesBalance: -stellarKes } },
        { returnDocument: 'after', session }
      );
      if (!debited) {
        await StellarLedgerEntry.updateOne({ _id: entry._id }, {
          $set: { status: 'failed', errorCode: 'INSUFFICIENT_KES', errorMessage: 'Not enough KES balance to settle to Stellar.' },
        }, { session });
      }
    });
  } catch (err) {
    if (err?.code === 11000) return { skipped: 'already_split' };
    throw err;
  }
  if (!debited) return { failed: 'INSUFFICIENT_KES', entryId: entry._id };

  let txHash;
  try {
    txHash = await sendTracked(entry._id, MASTER_LOCK, (hooks) => deps.settle(merchant.stellarPublicKey, usdcAmount, hooks));
  } catch (err) {
    const definitive = await handleSendError(entry, err);
    return { [definitive ? 'failed' : 'unconfirmed']: err.code || err.message, entryId: entry._id };
  }
  // If this throws, the entry stays pending with its hash and is completed by
  // resolveStuckEntries().
  await completeEntry(entry, txHash);
  return { completed: true, entryId: entry._id, txHash, kesAmount: stellarKes, usdcAmount };
}

/** Fire-and-forget wrapper used at the incoming-payment credit points. */
export function scheduleSettlementSplit(merchant, netAmount, sourceReference) {
  // Cheap pre-check so the vast majority of merchants pay nothing for this.
  if (!merchant?.isDemoMerchant || !merchant?.settlementRule?.enabled) return;
  setImmediate(() => {
    applySettlementSplit({ merchantId: merchant._id, netAmount, sourceReference })
      .catch((err) => console.error(`❌ Settlement split crashed for ${merchant._id}:`, err.message));
  });
}

// ── Request Payout / redemption (Deliverable 2) ─────────────────────────

/**
 * Debits the merchant's Stellar wallet on-chain and records a SIMULATED M-Pesa
 * B2C disbursement to their registered phone, returning a receipt.
 */
export async function redeemToMpesa({ merchantId, usdcAmount }) {
  const amount = round7(Number(usdcAmount));
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new SettlementError('Enter a payout amount greater than zero.', 'INVALID_AMOUNT');
  }

  const merchant = await Merchant.findById(merchantId).select('+stellarEncryptedSecretKey');
  assertPilotMerchant(merchant);
  if (!merchant.phone) throw new SettlementError('No registered phone number to pay out to.', 'NO_PHONE');

  // Verify the on-chain balance first.
  let liveUsdc;
  try {
    liveUsdc = await withTimeout(deps.balance(merchant.stellarPublicKey));
  } catch (err) {
    throw new SettlementError(
      err.code === 'RPC_TIMEOUT' ? err.message : 'Could not read the Stellar wallet balance. Please try again.',
      err.code === 'RPC_TIMEOUT' ? 'RPC_TIMEOUT' : 'RPC_ERROR', 503
    );
  }
  if (!(liveUsdc >= amount)) {
    throw new SettlementError(
      `Insufficient USDC in your Stellar wallet (you have ${liveUsdc} USDC, requested ${amount}).`, 'INSUFFICIENT_USDC'
    );
  }

  const ratePerKes = await deps.rate();
  const kesEquivalent = round2(amount / ratePerKes);

  const entry = await StellarLedgerEntry.create({
    merchantId, kind: 'redemption', status: 'pending', kesAmount: kesEquivalent, usdcAmount: amount, rate: ratePerKes,
    destinationPhoneMasked: maskPhone(merchant.phone), hashTracked: true,
  });
  // Grant evidence: greppable server-log trail of each payout (search Render logs for [STELLAR_REDEEM]).
  console.log(`[STELLAR_REDEEM] trigger entry=${entry._id} merchant=${merchantId} usdc=${amount} kes=${kesEquivalent} rate=${ratePerKes} to=${maskPhone(merchant.phone)}`);

  let txHash;
  try {
    txHash = await sendTracked(entry._id, merchant.stellarPublicKey, (hooks) => deps.sweep(merchant.stellarEncryptedSecretKey, amount, hooks));
  } catch (err) {
    const definitive = await handleSendError(entry, err);
    console.error(`[STELLAR_REDEEM] ${definitive ? 'failed' : 'unconfirmed'} entry=${entry._id} code=${err.code || '-'} ${err.message}`);
    throw new SettlementError(
      definitive ? err.message : 'The Stellar network did not confirm the payout in time. Check your balance before retrying.',
      err.code || (definitive ? 'STELLAR_REJECTED' : 'STELLAR_UNCONFIRMED'),
      definitive ? 400 : 504
    );
  }

  const { entry: completed } = await completeEntry(entry, txHash);
  const { receiptHash, simulatedB2C: b2c } = completed;
  console.log(`[STELLAR_REDEEM] stellar_debit_confirmed entry=${entry._id} tx=${txHash} ${explorerTxUrl(txHash)}`);
  console.log(`[STELLAR_REDEEM] simulated_b2c_request entry=${entry._id} ${JSON.stringify({ ...b2c.request, PartyB: maskPhone(merchant.phone) })}`);
  console.log(`[STELLAR_REDEEM] simulated_b2c_response entry=${entry._id} ${JSON.stringify(b2c.response)}`);
  console.log(`[STELLAR_REDEEM] completed entry=${entry._id} receipt=${receiptHash}`);

  return {
    entryId: String(entry._id),
    status: 'completed',
    usdcAmount: amount,
    kesEquivalent,
    rate: ratePerKes,
    stellarTxHash: txHash,
    stellarExpertUrl: explorerTxUrl(txHash),
    receiptHash,
    simulatedB2C: b2c,
    destinationPhoneMasked: maskPhone(merchant.phone),
    remainingUsdc: Math.max(0, round7(liveUsdc - amount)),
  };
}

// ── Manual swap (the merchant's Convert button) ─────────────────────────

/**
 * Converts KES to USDC or back at the merchant's request. Throws a
 * SettlementError; when its code is SWAP_UNCONFIRMED nothing was refunded yet,
 * because the transfer may still land — resolveStuckEntries() decides.
 */
export async function swapManually({ merchantId, direction, amount }) {
  const merchant = await Merchant.findById(merchantId).select('+stellarEncryptedSecretKey');
  assertPilotMerchant(merchant);
  const toUsdc = direction === 'KES_TO_USDC';
  const ratePerKes = await deps.rate();
  const kesAmount = toUsdc ? amount : round2(amount / ratePerKes);
  const usdcAmount = toUsdc ? round7(amount * ratePerKes) : round7(amount);
  if (!(usdcAmount > 0 && kesAmount > 0)) throw new SettlementError('Swap amount too small.', 'INVALID_AMOUNT');

  if (!toUsdc) {
    let liveUsdc;
    try {
      liveUsdc = await withTimeout(deps.balance(merchant.stellarPublicKey));
    } catch {
      throw new SettlementError('Could not read the Stellar wallet balance. Please try again.', 'RPC_ERROR', 503);
    }
    if (liveUsdc < usdcAmount) throw new SettlementError('Insufficient USDC balance', 'INSUFFICIENT_USDC');
  }

  const entry = await inTransaction(async (session) => {
    if (toUsdc) {
      // Also holds back money credited in the last 2 minutes (see
      // utils/availableBalance.js). Internal, no money leaves PayChain.
      const debited = await debitAvailableBalance(merchant._id, kesAmount, { allowTestAccounts: true, session });
      if (!debited) {
        throw new SettlementError('Insufficient available KES balance — a recent credit may still be briefly held.', 'INSUFFICIENT_KES');
      }
    }
    const [created] = await StellarLedgerEntry.create([{
      merchantId, kind: 'manual_swap', direction, status: 'pending', kesAmount, usdcAmount, rate: ratePerKes, hashTracked: true,
    }], { session });
    return created;
  });

  let txHash;
  try {
    txHash = toUsdc
      ? await sendTracked(entry._id, MASTER_LOCK, (hooks) => deps.settle(merchant.stellarPublicKey, usdcAmount, hooks))
      : await sendTracked(entry._id, merchant.stellarPublicKey, (hooks) => deps.sweep(merchant.stellarEncryptedSecretKey, usdcAmount, hooks));
  } catch (err) {
    if (await handleSendError(entry, err)) {
      throw new SettlementError(`${err.message} ${toUsdc ? 'Your KES was refunded.' : 'Your USDC was not converted.'}`, err.code || 'STELLAR_REJECTED', 502);
    }
    throw new SettlementError(
      'The Stellar network has not confirmed this swap yet. It will complete or be reversed automatically within a few minutes, so please don\'t retry it.',
      'SWAP_UNCONFIRMED', 504
    );
  }
  const { merchant: updated } = await completeEntry(entry, txHash);
  return { txHash, kesAmount, usdcAmount, kesBalance: updated.kesBalance, usdcBalance: updated.usdcBalance };
}
