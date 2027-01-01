import PaymentNotificationLog from '../models/PaymentNotificationLog.js';
import StellarLedgerEntry from '../models/StellarLedgerEntry.js';
import StellarNetworkEvent from '../models/StellarNetworkEvent.js';
import { networkStatus, onNetworkEvent } from '../utils/horizonClient.js';

// What the Connection Health card shows: payment webhooks received for the
// merchant and where each one's settlement stands, plus connection problems with
// Stellar and how they were handled.

/** Starts saving network events. Called once at startup. */
export const recordNetworkEvents = () => onNetworkEvent(({ type, at, ...detail }) => {
  StellarNetworkEvent.create({ type, at, detail }).catch((err) => console.error('Could not save a network event:', err.message));
});

/** Never throws and is never awaited by payment code: a log must not affect a credit. */
export function logPaymentNotification(merchant, { source, reference, kesAmount = null, outcome, error = null }) {
  if (!merchant?.isDemoMerchant) return;
  PaymentNotificationLog.create({ merchantId: merchant._id, source, reference, kesAmount, outcome, error })
    .catch((err) => console.error('Could not log a payment notification:', err.message));
}

const eventText = {
  provider_error: (d) => `${d.host} did not respond properly (${d.error})`,
  failover: (d) => `Switched from ${d.from} to ${d.to}`,
  primary_retried: (d) => `Trying the main server again (${d.to})`,
  recovered: (d) => `${d.host} is answering again`,
  retry: (d) => `Waiting ${d.waitMs} ms, then attempt ${d.attempt}`,
  fee_bump: (d) => `Raised the network fee to ${d.feePerOperation} stroops per operation`,
};

export async function loadConnectionHealth(merchantId, { limit = 25 } = {}) {
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const [notifications, counts, events] = await Promise.all([
    PaymentNotificationLog.find({ merchantId }).sort({ at: -1 }).limit(limit).lean(),
    PaymentNotificationLog.aggregate([{ $match: { merchantId, at: { $gte: since } } }, { $group: { _id: '$outcome', n: { $sum: 1 } } }]),
    StellarNetworkEvent.find().sort({ at: -1, _id: -1 }).limit(12).lean(),
  ]);
  const entries = await StellarLedgerEntry.find({
    merchantId, kind: 'split_settlement', sourceReference: { $in: notifications.map((n) => n.reference) },
  }).select('sourceReference status stellarTxHash errorMessage').lean();
  const entryOf = new Map(entries.map((e) => [e.sourceReference, e]));
  const count = (outcome) => counts.find((c) => c._id === outcome)?.n || 0;
  return {
    servers: networkStatus(),
    last24h: { credited: count('credited'), duplicate: count('duplicate'), failed: count('failed') },
    notifications: notifications.map((n) => {
      const e = n.outcome === 'failed' ? null : entryOf.get(n.reference);
      return { ...n, settlement: e ? { status: e.status, stellarTxHash: e.stellarTxHash, error: e.errorMessage } : null };
    }),
    events: events.map((e) => ({ _id: e._id, type: e.type, at: e.at, text: (eventText[e.type] || (() => e.type))(e.detail || {}) })),
  };
}
