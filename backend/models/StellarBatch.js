import mongoose from 'mongoose';

// One end-of-day settlement transaction: one payment per merchant, covering
// everything that merchant had waiting. See services/stellarBatchService.js.
const StellarBatchSchema = new mongoose.Schema({
  // e.g. B20270101-1. Also the memo on the Stellar transaction.
  batchNumber: { type: String, required: true, unique: true },
  // The Nairobi day being settled, and the time payments had to be in by.
  settlementDay: { type: String, required: true, index: true },
  cutoff: { type: Date, required: true },
  trigger: { type: String, enum: ['scheduled', 'manual'], default: 'scheduled' },
  // Same meaning as on StellarLedgerEntry.
  status: { type: String, enum: ['pending', 'completed', 'failed', 'unconfirmed'], default: 'pending', index: true },
  payments: [{
    _id: false,
    merchantId: { type: mongoose.Schema.Types.ObjectId, ref: 'Merchant', required: true },
    destination: { type: String, required: true },
    kesAmount: { type: Number, required: true },
    usdcAmount: { type: Number, required: true },
    entryCount: { type: Number, required: true },
  }],
  entryCount: { type: Number, default: 0 },
  kesAmount: { type: Number, default: 0 },
  usdcAmount: { type: Number, default: 0 },
  rate: { type: Number, required: true },
  pendingTxHash: { type: String, default: null },
  pendingTxExpiresAt: { type: Date, default: null },
  stellarTxHash: { type: String, default: null },
  completedAt: { type: Date, default: null },
  errorMessage: { type: String, default: null },
  log: [{ _id: false, at: { type: Date, default: Date.now }, message: String }],
}, { timestamps: true });

export default mongoose.model('StellarBatch', StellarBatchSchema);
