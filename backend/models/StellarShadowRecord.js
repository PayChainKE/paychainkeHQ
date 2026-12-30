import mongoose from 'mongoose';

// The Stellar TESTNET copy of one real incoming payment. An evidence record
// only: it is not money, never changes a balance, and never becomes a
// Transaction row. See services/stellarShadowService.js.
const StellarShadowRecordSchema = new mongoose.Schema({
  // Unique, so one payment can never be copied twice.
  transactionId: { type: mongoose.Schema.Types.ObjectId, ref: 'Transaction', required: true, unique: true },
  merchantId: { type: mongoose.Schema.Types.ObjectId, ref: 'Merchant', required: true, index: true },
  // When the real payment happened (createdAt is when the copy was made).
  paidAt: { type: Date, required: true },
  kesAmount: { type: Number, required: true },
  usdcAmount: { type: Number, required: true },
  rate: { type: Number, required: true }, // USDC per 1 KES
  // Same meanings as StellarLedgerEntry.status. 'failed' means it provably
  // never landed, so it is safe to try again.
  status: { type: String, enum: ['pending', 'completed', 'failed', 'unconfirmed'], default: 'pending' },
  attempts: { type: Number, default: 1 },
  stellarTxHash: { type: String, default: null },
  pendingTxHash: { type: String, default: null },
  pendingTxExpiresAt: { type: Date, default: null },
  errorMessage: { type: String, default: null },
}, { timestamps: true });

StellarShadowRecordSchema.index({ status: 1, updatedAt: 1 });

export default mongoose.model('StellarShadowRecord', StellarShadowRecordSchema);
