import mongoose from 'mongoose';
import StellarLedgerEntry from '../models/StellarLedgerEntry.js';
import StellarBatch from '../models/StellarBatch.js';
import Transaction from '../models/Transaction.js';
import { explorerTxUrl, SettlementError, STATEMENT_KINDS } from './stellarSettlementService.js';

// The Stellar financial statement: one set of filters, rows and totals behind
// the merchant's own statement and the admin one, on screen, as CSV and as PDF.

export const MAX_STATEMENT_ROWS = 5000;
const STATUSES = ['queued', 'pending', 'completed', 'failed', 'unconfirmed'];
const round2 = (n) => Math.round(n * 100) / 100;
const round7 = (n) => Math.round(n * 1e7) / 1e7;
const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function parseDay(value, label, endOfDay) {
  if (!value) return null;
  const day = String(value);
  const d = /^\d{4}-\d{2}-\d{2}$/.test(day)
    ? new Date(`${day}T${endOfDay ? '23:59:59.999' : '00:00:00.000'}+03:00`) // Nairobi days
    : new Date(NaN);
  if (Number.isNaN(d.getTime())) throw new SettlementError(`${label} must be a date like 2026-11-30.`, 'INVALID_FILTER');
  return d;
}

/** Checks the query string and returns clean filters. Throws SettlementError on a bad value. */
export function parseStatementFilters(query = {}) {
  const from = parseDay(query.from, 'From', false);
  const to = parseDay(query.to, 'To', true);
  if (from && to && from > to) throw new SettlementError('The From date is after the To date.', 'INVALID_FILTER');
  if (query.kind && !STATEMENT_KINDS.includes(query.kind)) throw new SettlementError('Unknown transaction type.', 'INVALID_FILTER');
  if (query.status && !STATUSES.includes(query.status)) throw new SettlementError('Unknown status.', 'INVALID_FILTER');
  return {
    from, to,
    fromDay: query.from ? String(query.from) : null,
    toDay: query.to ? String(query.to) : null,
    kind: query.kind || null,
    status: query.status || null,
    onChainOnly: query.onChainOnly === 'true',
    search: query.search ? String(query.search).trim().slice(0, 100) : '',
  };
}

/** The filters in words, for the top of an exported statement. */
export function describeFilters(f) {
  return [
    f.fromDay || f.toDay ? `${f.fromDay || 'start'} to ${f.toDay || 'today'}` : 'All dates',
    f.kind && (f.kind === 'redemption' ? 'payouts only' : 'settlements only'),
    f.status && `${f.status} only`,
    f.onChainOnly && 'on-chain only',
    f.search && `matching "${f.search}"`,
  ].filter(Boolean).join(' · ');
}

export function statementTotals(entries) {
  const done = entries.filter((e) => e.status === 'completed');
  const sum = (kind, field) => round7(done.filter((e) => !kind || e.kind === kind).reduce((t, e) => t + (e[field] || 0), 0));
  return {
    entries: entries.length,
    onChain: entries.filter((e) => e.stellarTxHash).length,
    transactions: new Set(entries.map((e) => e.stellarTxHash).filter(Boolean)).size,
    settledKes: sum('split_settlement', 'kesAmount'),
    settledUsdc: sum('split_settlement', 'usdcAmount'),
    redeemedKes: sum('redemption', 'kesAmount'),
    redeemedUsdc: sum('redemption', 'usdcAmount'),
    grossKes: sum('split_settlement', 'grossKes'),
    mpesaFeeKes: sum('split_settlement', 'mpesaFeeKes'),
    paychainFeeKes: sum('split_settlement', 'paychainFeeKes'),
    networkFeeXlm: sum(null, 'networkFeeXlm'),
  };
}

/**
 * Statement rows for these merchants, newest first. Settlements carry the fees
 * of the payment they came from, as stored on that payment.
 */
export async function loadStatementEntries(merchantIds, filters) {
  const ids = merchantIds.map((id) => new mongoose.Types.ObjectId(String(id)));
  const match = { merchantId: { $in: ids }, kind: filters.kind || { $in: STATEMENT_KINDS } };
  if (filters.status) match.status = filters.status;
  if (filters.from || filters.to) {
    match.createdAt = { ...(filters.from ? { $gte: filters.from } : {}), ...(filters.to ? { $lte: filters.to } : {}) };
  }
  if (filters.onChainOnly) match.stellarTxHash = { $type: 'string', $ne: '' };
  if (filters.search) {
    const rx = new RegExp(escapeRegex(filters.search), 'i');
    match.$or = [{ sourceReference: rx }, { stellarTxHash: rx }, { receiptHash: rx }];
  }

  const rows = await StellarLedgerEntry.find(match).sort({ createdAt: -1 }).limit(MAX_STATEMENT_ROWS).lean();
  const references = rows.map((r) => r.sourceReference).filter(Boolean);
  const payments = references.length
    ? await Transaction.find({ merchantId: { $in: ids }, reference: { $in: references } })
      .select('merchantId reference amount kesAmount safaricomFee paychainFee').lean()
    : [];
  const key = (merchantId, reference) => `${merchantId}:${reference}`;
  const byPayment = new Map(payments.map((p) => [key(p.merchantId, p.reference), p]));

  const batchIds = [...new Set(rows.filter((r) => r.batchId).map((r) => String(r.batchId)))];
  const batches = batchIds.length ? await StellarBatch.find({ _id: { $in: batchIds } }).select('batchNumber').lean() : [];
  const batchNumberOf = new Map(batches.map((b) => [String(b._id), b.batchNumber]));

  const entries = rows.map((r) => {
    const p = r.sourceReference ? byPayment.get(key(r.merchantId, r.sourceReference)) : null;
    const gross = p ? (p.kesAmount > 0 ? p.kesAmount : p.amount) : null;
    return {
      ...r,
      stellarExpertUrl: explorerTxUrl(r.stellarTxHash),
      batchNumber: batchNumberOf.get(String(r.batchId)) || null,
      kesPerUsdc: r.rate > 0 ? round2(1 / r.rate) : null,
      grossKes: gross,
      mpesaFeeKes: p ? p.safaricomFee || 0 : null,
      paychainFeeKes: p ? p.paychainFee || 0 : null,
      netKes: p ? round2(gross - (p.safaricomFee || 0) - (p.paychainFee || 0)) : null,
    };
  });
  return { entries, totals: statementTotals(entries), truncated: rows.length === MAX_STATEMENT_ROWS };
}
