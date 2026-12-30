import Merchant from '../models/Merchant.js';
import Transaction from '../models/Transaction.js';
import { getIncomingUsdcPayments, getWalletBalance } from '../utils/stellarHelper.js';

// Customers paying a merchant directly in USDC on Stellar. The payment lands in
// the merchant's own wallet; this finds it on the ledger and records it.

const shortKey = (key) => `${key.slice(0, 4)}…${key.slice(-4)}`;

/**
 * Records any new incoming USDC payments and refreshes the wallet balance.
 * Each payment is saved once: the Stellar transaction hash is its unique
 * reference, so overlapping checks can't record it twice.
 */
export async function recordIncomingUsdc(merchant) {
  const payments = await getIncomingUsdcPayments(merchant.stellarPublicKey);

  if (payments.length) {
    const known = new Set(await Transaction.distinct('reference', { reference: { $in: payments.map((p) => p.hash) } }));
    // Before payments were saved by hash, a deposit was saved as 'External
    // Deposit' without one. Anything up to that point is already recorded.
    const legacy = await Transaction.findOne({ merchantId: merchant._id, reference: 'External Deposit' }).select('createdAt').lean();
    for (const p of payments) {
      if (known.has(p.hash) || (legacy && p.createdAt <= legacy.createdAt)) continue;
      try {
        await Transaction.create({
          merchantId: merchant._id, accountNumber: merchant.ncbaMerchantCode, type: 'inbound',
          amount: p.amount, kesAmount: 0, usdcAmount: p.amount, currency: 'USDC', status: 'completed', reference: p.hash,
          sender: { name: `Stellar wallet ${shortKey(p.from)}`, id: p.from },
          recipient: { name: merchant.businessName, id: merchant.stellarPublicKey },
        });
      } catch (err) {
        if (err?.code !== 11000) throw err; // another check recorded it first
      }
    }
  }

  const usdcBalance = await getWalletBalance(merchant.stellarPublicKey);
  await Merchant.updateOne({ _id: merchant._id }, { $set: { usdcBalance } });
  return { payments, usdcBalance };
}
