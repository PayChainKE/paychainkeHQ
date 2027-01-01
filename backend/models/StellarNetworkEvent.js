import mongoose from 'mongoose';

// Connection problems with Stellar and how they were handled (see
// utils/horizonClient.js). Shown on the Connection Health card; kept 30 days.
const StellarNetworkEventSchema = new mongoose.Schema({
  type: { type: String, required: true },
  detail: { type: mongoose.Schema.Types.Mixed, default: {} },
  at: { type: Date, default: Date.now, expires: 30 * 24 * 60 * 60 },
});

export default mongoose.model('StellarNetworkEvent', StellarNetworkEventSchema);
