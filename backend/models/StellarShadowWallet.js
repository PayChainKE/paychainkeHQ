import mongoose from 'mongoose';

// A real merchant included in Stellar shadow mode (see
// services/stellarShadowService.js). Deliberately NOT stored on Merchant: the
// merchant's own account, wallet fields and balances must stay untouched, and
// nothing merchant-facing reads this collection.
const StellarShadowWalletSchema = new mongoose.Schema({
  merchantId: { type: mongoose.Schema.Types.ObjectId, ref: 'Merchant', required: true, unique: true },
  publicKey: { type: String, required: true, unique: true },
  encryptedSecretKey: { type: String, required: true, select: false },
  active: { type: Boolean, default: true },
  // Payments created before this are not recorded.
  since: { type: Date, required: true },
}, { timestamps: true });

export default mongoose.model('StellarShadowWallet', StellarShadowWalletSchema);
