import mongoose from 'mongoose';

// One row per payment webhook received for a Stellar pilot merchant, including
// repeats and failures. Shown on the Connection Health card; kept 90 days.
const PaymentNotificationLogSchema = new mongoose.Schema({
  merchantId: { type: mongoose.Schema.Types.ObjectId, ref: 'Merchant', required: true },
  source: { type: String, enum: ['bank', 'mpesa'], required: true },
  reference: { type: String, required: true },
  kesAmount: { type: Number, default: null },
  // credited: money added. duplicate: same payment sent again, ignored.
  // failed: could not be credited.
  outcome: { type: String, enum: ['credited', 'duplicate', 'failed'], required: true },
  error: { type: String, default: null },
  at: { type: Date, default: Date.now, expires: 90 * 24 * 60 * 60 },
});
PaymentNotificationLogSchema.index({ merchantId: 1, at: -1 });

export default mongoose.model('PaymentNotificationLog', PaymentNotificationLogSchema);
