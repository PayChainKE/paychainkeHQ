import * as settlement from '../services/stellarSettlementService.js';
import { describeFilters, loadStatementEntries, parseStatementFilters } from '../services/stellarStatementService.js';
import { buildStatementPdf } from '../services/stellarStatementPdf.js';
import StellarLedgerEntry from '../models/StellarLedgerEntry.js';
import { nextCutoff } from '../services/stellarBatchService.js';
import { loadConnectionHealth } from '../services/stellarHealthService.js';
import { claimPayoutSubmission, DuplicateSubmissionError } from '../utils/idempotencyGuard.js';

// Stellar Instaward round two endpoints. Pilot merchants only (the
// isDemoMerchant accounts) — anyone else gets the same 403 as the other
// Stellar endpoints in transactionController.js. Testnet + simulated B2C.

const notAvailable = (res) => res.status(403).json({ error: 'This feature is not available on your account.' });

const sendError = (res, err, fallback) => {
  if (err instanceof settlement.SettlementError) return res.status(err.status).json({ error: err.message, code: err.code });
  if (err instanceof DuplicateSubmissionError) return res.status(409).json({ error: err.message });
  console.error(`❌ ${fallback}:`, err);
  return res.status(500).json({ error: fallback });
};

// @route   GET /api/transactions/settlement-rule
export const getRule = async (req, res) => {
  if (!req.merchant.isDemoMerchant) return notAvailable(res);
  try {
    const [waiting] = await StellarLedgerEntry.aggregate([
      { $match: { merchantId: req.merchant._id, status: 'queued' } },
      { $group: { _id: null, payments: { $sum: 1 }, kesAmount: { $sum: '$kesAmount' } } },
    ]);
    res.json({
      success: true,
      rule: settlement.getSettlementRule(req.merchant),
      hasWallet: !!req.merchant.stellarPublicKey,
      waiting: { payments: waiting?.payments || 0, kesAmount: Math.round((waiting?.kesAmount || 0) * 100) / 100 },
      nextBatchAt: nextCutoff(),
    });
  } catch (err) {
    sendError(res, err, 'Failed to load settlement rule');
  }
};

// @route   GET /api/transactions/wallet/connection-health
export const getConnectionHealth = async (req, res) => {
  try {
    if (!req.merchant.isDemoMerchant) return notAvailable(res);
    res.json({ success: true, ...(await loadConnectionHealth(req.merchant._id)) });
  } catch (err) {
    sendError(res, err, 'Failed to load connection health');
  }
};

// @route   PUT /api/transactions/settlement-rule   { enabled, stellarSharePercent, schedule? }
export const updateRule = async (req, res) => {
  try {
    const rule = await settlement.saveSettlementRule(req.merchant._id, {
      enabled: req.body?.enabled,
      stellarSharePercent: req.body?.stellarSharePercent,
      schedule: req.body?.schedule,
    });
    res.json({ success: true, rule });
  } catch (err) {
    sendError(res, err, 'Failed to save settlement rule');
  }
};

// @route   POST /api/transactions/wallet/redeem   { usdcAmount }
export const redeem = async (req, res) => {
  try {
    if (!req.merchant.isDemoMerchant) return notAvailable(res);
    // Same double-click/retry guard as every other money-movement endpoint.
    await claimPayoutSubmission(req.merchant._id, ['stellar-redeem', Number(req.body?.usdcAmount)]);
    const receipt = await settlement.redeemToMpesa({ merchantId: req.merchant._id, usdcAmount: req.body?.usdcAmount });
    res.status(200).json({ success: true, receipt });
  } catch (err) {
    sendError(res, err, 'Failed to process payout');
  }
};

// Same filters for the table and both downloads: from, to (YYYY-MM-DD), kind,
// status, search (payment reference, transaction hash or receipt hash).
const loadOwnStatement = async (req) => {
  const filters = parseStatementFilters(req.query);
  const data = await loadStatementEntries([req.merchant._id], filters);
  return { ...data, filters, entries: data.entries.map((e) => ({ ...e, businessName: req.merchant.businessName })) };
};
const attachment = (ext) => `attachment; filename="paychain-stellar-statement-${new Date().toISOString().slice(0, 10)}.${ext}"`;

// @route   GET /api/transactions/wallet/reconciliation
export const getReconciliation = async (req, res) => {
  try {
    if (!req.merchant.isDemoMerchant) return notAvailable(res);
    const { entries, totals, truncated } = await loadOwnStatement(req);
    res.json({ success: true, entries, totals, truncated });
  } catch (err) {
    sendError(res, err, 'Failed to load reconciliation');
  }
};

// @route   GET /api/transactions/wallet/reconciliation.csv
export const downloadReconciliationCsv = async (req, res) => {
  try {
    if (!req.merchant.isDemoMerchant) return notAvailable(res);
    const { entries } = await loadOwnStatement(req);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', attachment('csv'));
    res.send(settlement.ledgerToCsv(entries));
  } catch (err) {
    sendError(res, err, 'Failed to export reconciliation');
  }
};

// @route   GET /api/transactions/wallet/reconciliation.pdf
export const downloadReconciliationPdf = async (req, res) => {
  try {
    if (!req.merchant.isDemoMerchant) return notAvailable(res);
    const { filters, ...data } = await loadOwnStatement(req);
    const pdf = await buildStatementPdf({ ...data, title: req.merchant.businessName, filters: describeFilters(filters) });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', attachment('pdf'));
    res.send(Buffer.from(pdf));
  } catch (err) {
    sendError(res, err, 'Failed to export reconciliation');
  }
};
