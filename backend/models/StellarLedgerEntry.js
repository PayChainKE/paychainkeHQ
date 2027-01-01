import mongoose from 'mongoose';

// One row per Stellar-side settlement event for a Stellar pilot merchant
// (the isDemoMerchant accounts): either the auto-routed share of an incoming
// M-Pesa payment ('split_settlement', KES -> testnet USDC) or a merchant's
// Request Payout ('redemption', testnet USDC debited on-chain + a SIMULATED
// M-Pesa B2C disbursement). It is the source for the reconciliation table /
// statement that links each row to its StellarExpert testnet transaction.
//
// Testnet + simulated fiat only — nothing here moves real money.
const StellarLedgerEntrySchema = new mongoose.Schema({
  merchantId: { type: mongoose.Schema.Types.ObjectId, ref: 'Merchant', required: true, index: true },
  kind: { type: String, enum: ['split_settlement', 'redemption', 'manual_swap'], required: true },
  // manual_swap only (the merchant's own Convert button). Kept so a stuck swap
  // can be resolved; not part of the settlement/redemption statements.
  direction: { type: String, enum: ['KES_TO_USDC', 'USDC_TO_KES', null], default: null },
  // queued: waiting for the end-of-day batch, KES not taken yet.
  // pending: on-chain leg not finished yet. completed: confirmed on the
  // ledger. failed: definitively rejected (nothing moved, KES refunded).
  // unconfirmed: the network call timed out / errored ambiguously — it may or
  // may not have landed. resolveStuckEntries() looks up pendingTxHash and
  // completes it, or refunds it once the transaction has provably expired.
  status: { type: String, enum: ['queued', 'pending', 'completed', 'failed', 'unconfirmed'], default: 'pending' },
  // The incoming payment (Transaction.reference) a split was taken from.
  sourceReference: { type: String, default: null },
  splitPercent: { type: Number, default: null },
  kesAmount: { type: Number, default: 0 },
  usdcAmount: { type: Number, default: 0 },
  // USDC per 1 KES at the time.
  rate: { type: Number, default: null },
  stellarTxHash: { type: String, default: null },
  // The transaction being attempted, saved before it is sent. Moves to
  // stellarTxHash only once confirmed on the ledger.
  pendingTxHash: { type: String, default: null },
  pendingTxExpiresAt: { type: Date, default: null },
  // True when pendingTxHash is reliably recorded, so its absence proves
  // nothing was sent. Older rows lack this and are never auto-resolved.
  hashTracked: { type: Boolean, default: false },
  // What the network charged, in XLM. Filled in after completion by
  // recordNetworkFees().
  networkFeeXlm: { type: Number, default: null },
  // End-of-day settlements only (see services/stellarBatchService.js).
  batchId: { type: mongoose.Schema.Types.ObjectId, ref: 'StellarBatch', default: null, index: true },
  attempts: { type: Number, default: 0 },
  nextAttemptAt: { type: Date, default: null },
  receiptHash: { type: String, default: null },
  // Redemptions only: the simulated Safaricom B2C request/response. Never sent
  // anywhere — generated locally and stored for the audit trail.
  simulatedB2C: { type: mongoose.Schema.Types.Mixed, default: null },
  destinationPhoneMasked: { type: String, default: null },
  errorCode: { type: String, default: null },
  errorMessage: { type: String, default: null },
}, { timestamps: true });

StellarLedgerEntrySchema.index({ merchantId: 1, createdAt: -1 });
StellarLedgerEntrySchema.index({ status: 1, createdAt: 1 });
// At most one split per incoming payment, so a webhook retry can never split
// the same payment twice.
StellarLedgerEntrySchema.index(
  { kind: 1, sourceReference: 1 },
  { unique: true, partialFilterExpression: { kind: 'split_settlement', sourceReference: { $type: 'string' } } }
);

export default mongoose.model('StellarLedgerEntry', StellarLedgerEntrySchema);
