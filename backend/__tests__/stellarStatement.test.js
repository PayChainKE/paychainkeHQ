import { PDFDocument, PDFName } from 'pdf-lib';
import { describeFilters, parseStatementFilters, statementTotals } from '../services/stellarStatementService.js';
import { buildStatementPdf } from '../services/stellarStatementPdf.js';
import { ledgerToCsv, RECONCILIATION_COLUMNS } from '../services/stellarSettlementService.js';

const settlement = {
  createdAt: '2026-11-20T10:00:00.000Z', kind: 'split_settlement', status: 'completed', businessName: 'Nyeri Hills Coffee Traders',
  sourceReference: 'FT1', splitPercent: 50, kesAmount: 490, usdcAmount: 3.7692308, rate: 1 / 130, kesPerUsdc: 130,
  grossKes: 1000, mpesaFeeKes: 5, paychainFeeKes: 15, netKes: 980, networkFeeXlm: 0.00001,
  stellarTxHash: 'a'.repeat(64), stellarExpertUrl: `https://stellar.expert/explorer/testnet/tx/${'a'.repeat(64)}`, receiptHash: 'b'.repeat(64),
};
const payout = { ...settlement, kind: 'redemption', sourceReference: null, kesAmount: 130, usdcAmount: 1, grossKes: null, mpesaFeeKes: null, paychainFeeKes: null, netKes: null };
const failed = { ...settlement, status: 'failed', stellarTxHash: null, stellarExpertUrl: null, errorMessage: 'Did not go through' };

describe('filters', () => {
  test('dates are whole Nairobi days', () => {
    const f = parseStatementFilters({ from: '2026-11-01', to: '2026-11-30' });
    expect(f.from.toISOString()).toBe('2026-10-31T21:00:00.000Z');
    expect(f.to.toISOString()).toBe('2026-11-30T20:59:59.999Z');
  });
  test.each([
    [{ from: 'yesterday' }], [{ to: '2026-13-45' }], [{ from: '2026-12-02', to: '2026-12-01' }],
    [{ kind: 'manual_swap' }], [{ status: 'done' }], [{ status: { $ne: null } }], [{ kind: ['redemption'] , status: ['x'] }],
  ])('rejects %j', (query) => {
    expect(() => parseStatementFilters(query)).toThrow();
  });
  test('describes what was filtered', () => {
    expect(describeFilters(parseStatementFilters({}))).toBe('All dates');
    expect(describeFilters(parseStatementFilters({ from: '2026-11-01', kind: 'redemption', status: 'completed', search: 'FT1' })))
      .toBe('2026-11-01 to today · payouts only · completed only · matching "FT1"');
  });
});

test('totals count completed rows only and keep settlements and payouts apart', () => {
  expect(statementTotals([settlement, payout, failed])).toMatchObject({
    entries: 3, onChain: 2, settledKes: 490, redeemedKes: 130, redeemedUsdc: 1,
    grossKes: 1000, mpesaFeeKes: 5, paychainFeeKes: 15, networkFeeXlm: 0.00002,
  });
});

test('CSV carries the fee breakdown and the exchange rate', () => {
  const [head, row] = ledgerToCsv([settlement]).split('\r\n').map((l) => l.split(','));
  const at = (name) => row[head.indexOf(name)];
  expect(row).toHaveLength(RECONCILIATION_COLUMNS.length);
  expect([at('Payment KES'), at('M-Pesa fee KES'), at('PayChain fee KES'), at('Net credited KES')]).toEqual(['1000', '5', '15', '980']);
  expect(at('KES per USDC')).toBe('130');
  expect(at('Stellar network fee XLM')).toBe('0.00001');
});

test('a CSV for several merchants names the merchant on every row', () => {
  const [head, row] = ledgerToCsv([{ ...settlement, businessName: 'Duka Moja' }], { withMerchant: true }).split('\r\n').map((l) => l.split(','));
  expect([head[0], row[0]]).toEqual(['Merchant', 'Duka Moja']);
  expect(row).toHaveLength(RECONCILIATION_COLUMNS.length + 1);
});

test('PDF breaks across pages and links every transaction to StellarExpert', async () => {
  const entries = [...Array.from({ length: 40 }, () => settlement), failed, { ...settlement, businessName: 'Café 🦁 数' }];
  const bytes = await buildStatementPdf({ title: 'All', filters: 'All dates', entries, totals: statementTotals(entries) });
  const pdf = await PDFDocument.load(bytes);
  const links = pdf.getPages().flatMap((p) => p.node.Annots()?.asArray() || []).map((ref) =>
    pdf.context.lookup(ref).lookup(PDFName.of('A')).lookup(PDFName.of('URI')).asString());
  expect(pdf.getPageCount()).toBeGreaterThan(1);
  expect(links).toHaveLength(41);
  expect(new Set(links)).toEqual(new Set([settlement.stellarExpertUrl]));
});

test('PDF with no rows still builds', async () => {
  const bytes = await buildStatementPdf({ title: 'None', filters: 'All dates', entries: [], totals: statementTotals([]) });
  expect((await PDFDocument.load(bytes)).getPageCount()).toBe(1);
});
