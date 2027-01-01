import Merchant from '../models/Merchant.js';
import { explorerTxUrl, ledgerEntryToRow, RECONCILIATION_COLUMNS, SettlementError } from '../services/stellarSettlementService.js';
import { describeFilters, loadStatementEntries, parseStatementFilters } from '../services/stellarStatementService.js';
import { buildStatementPdf } from '../services/stellarStatementPdf.js';
import { STELLAR_NETWORK } from '../utils/stellarHelper.js';
import StellarBatch from '../models/StellarBatch.js';
import StellarShadowWallet from '../models/StellarShadowWallet.js';
import StellarShadowRecord from '../models/StellarShadowRecord.js';
import { isShadowModeOn } from '../services/stellarShadowService.js';
import { logAudit } from '../utils/auditLog.js';
import { adminActor } from './adminController.js';

// Stellar Instaward evidence: an exportable statement of every on-chain
// Stellar movement (auto-settlement splits + redemptions) across the pilot
// (isDemoMerchant) accounts, with working StellarExpert links. Admin-only and
// read-only. Same rows/columns as the pilots' own reconciliation export
// (stellarSettlementService.js#ledgerEntryToRow), plus which merchant.

const csvCell = (v) => {
  let s = v === null || v === undefined ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; // spreadsheet formula injection guard
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

async function loadStatement(query) {
  const pilots = await Merchant.find({ isDemoMerchant: true })
    .select('businessName email stellarPublicKey')
    .sort('businessName')
    .lean();
  const chosen = query.merchantId ? pilots.filter((p) => String(p._id) === String(query.merchantId)) : pilots;
  if (query.merchantId && !chosen.length) throw new SettlementError('Choose one of the Stellar pilot accounts.', 'INVALID_FILTER');

  const filters = parseStatementFilters(query);
  const data = await loadStatementEntries(chosen.map((p) => p._id), filters);
  const names = new Map(pilots.map((p) => [String(p._id), p.businessName]));
  return {
    pilots: pilots.map((p) => ({ _id: p._id, businessName: p.businessName, email: p.email, stellarPublicKey: p.stellarPublicKey || null })),
    title: query.merchantId ? chosen[0].businessName : `All ${pilots.length} pilot accounts`,
    filters: describeFilters(filters),
    entries: data.entries.map((e) => ({ ...e, businessName: names.get(String(e.merchantId)) || '—' })),
    totals: data.totals,
    truncated: data.truncated,
    network: STELLAR_NETWORK === 'PUBLIC' ? 'public' : 'testnet',
  };
}

const sendError = (res, error, label) => {
  if (error instanceof SettlementError) return res.status(error.status).json({ error: error.message });
  console.error(`${label} Error:`, error);
  return res.status(500).json({ error: 'Server Error' });
};

const logExport = (req, format, entries) => logAudit({
  action: 'admin.stellar_statement.exported', category: 'admin', severity: 'info',
  message: `Exported Stellar pilot statement as ${format} (${entries} entries)`,
  actor: adminActor(req.admin), req,
  metadata: { merchantId: req.query.merchantId || null, from: req.query.from || null, to: req.query.to || null },
});

// @desc    Stellar pilot statement (JSON) for the admin page + client-side PDF.
// @route   GET /api/admin/stellar/statement?merchantId=&from=YYYY-MM-DD&to=YYYY-MM-DD&kind=&status=&search=&onChainOnly=true
// @access  Private (Admin, not officer)
export const getStellarStatement = async (req, res) => {
  try {
    const data = await loadStatement(req.query);
    res.json({ success: true, data });
  } catch (error) {
    sendError(res, error, 'Get Stellar Statement');
  }
};

// @desc    Same statement as a CSV download, one row per ledger entry, with
//          a StellarExpert link column.
// @route   GET /api/admin/stellar/statement.csv (same query params)
// @access  Private (Admin, not officer)
export const exportStellarStatementCsv = async (req, res) => {
  try {
    const data = await loadStatement(req.query);

    const header = ['Merchant', ...RECONCILIATION_COLUMNS];
    const lines = [header, ...data.entries.map((e) => [e.businessName, ...ledgerEntryToRow(e)])]
      .map((row) => row.map(csvCell).join(','));
    lines.push('');
    lines.push(csvCell(`Completed totals — settled to Stellar: KES ${data.totals.settledKes} / USDC ${data.totals.settledUsdc}; redeemed: KES ${data.totals.redeemedKes} / USDC ${data.totals.redeemedUsdc}`));
    lines.push(csvCell(`${data.totals.entries} entries, ${data.totals.onChain} with a Stellar ${data.network} transaction hash. Generated ${new Date().toISOString()}.`));

    logExport(req, 'CSV', data.totals.entries);

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="paychain-stellar-statement-${new Date().toISOString().slice(0, 10)}.csv"`);
    res.send(lines.join('\r\n'));
  } catch (error) {
    sendError(res, error, 'Export Stellar Statement CSV');
  }
};

// @desc    Same statement as a PDF.
// @route   GET /api/admin/stellar/statement.pdf (same query params)
// @access  Private (Admin, not officer)
export const exportStellarStatementPdf = async (req, res) => {
  try {
    const data = await loadStatement(req.query);
    const pdf = await buildStatementPdf(data);
    logExport(req, 'PDF', data.totals.entries);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="paychain-stellar-statement-${new Date().toISOString().slice(0, 10)}.pdf"`);
    res.send(Buffer.from(pdf));
  } catch (error) {
    sendError(res, error, 'Export Stellar Statement PDF');
  }
};

// @desc    End-of-day settlement batches (newest 60) with their logs.
// @route   GET /api/admin/stellar/batches
// @access  Private (Admin, not officer)
export const getStellarBatches = async (req, res) => {
  try {
    const batches = await StellarBatch.find().sort({ createdAt: -1 }).limit(60)
      .select('batchNumber settlementDay trigger status payments.kesAmount entryCount kesAmount usdcAmount stellarTxHash errorMessage log createdAt completedAt').lean();
    res.json({
      success: true,
      data: batches.map(({ payments, ...b }) => ({ ...b, merchants: payments.length, stellarExpertUrl: explorerTxUrl(b.stellarTxHash) })),
    });
  } catch (error) {
    console.error('Get Stellar Batches Error:', error);
    res.status(500).json({ error: 'Server Error' });
  }
};

// @desc    Shadow mode: real payments copied to Stellar testnet (newest 100).
// @route   GET /api/admin/stellar/shadow
// @access  Private (Admin, not officer)
export const getStellarShadow = async (req, res) => {
  try {
    const [merchants, counts, rows] = await Promise.all([
      StellarShadowWallet.countDocuments({ active: true }),
      StellarShadowRecord.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
      StellarShadowRecord.find().sort({ createdAt: -1 }).limit(100).populate('merchantId', 'businessName').lean(),
    ]);
    const count = (s) => counts.find((c) => c._id === s)?.count || 0;
    res.json({
      success: true,
      data: {
        enabled: isShadowModeOn(),
        merchants,
        completed: count('completed'),
        waiting: count('pending') + count('unconfirmed'),
        failed: count('failed'),
        records: rows.map((r) => ({
          _id: r._id, businessName: r.merchantId?.businessName || '—', paidAt: r.paidAt, kesAmount: r.kesAmount,
          usdcAmount: r.usdcAmount, status: r.status, errorMessage: r.errorMessage,
          stellarTxHash: r.stellarTxHash, stellarExpertUrl: explorerTxUrl(r.stellarTxHash),
        })),
      },
    });
  } catch (error) {
    console.error('Get Stellar Shadow Error:', error);
    res.status(500).json({ error: 'Server Error' });
  }
};
