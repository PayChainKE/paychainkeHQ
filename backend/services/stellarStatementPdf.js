import { PDFDocument, PDFName, PDFString, StandardFonts, rgb } from 'pdf-lib';
import { STELLAR_NETWORK } from '../utils/stellarHelper.js';

// The Stellar financial statement as a PDF (A4 landscape). Every transaction
// hash is printed in full and links to StellarExpert, so both a screen copy and
// a printed one can be checked.

const PAGE = { w: 841.89, h: 595.28, margin: 29 };
const INK = rgb(0.12, 0.16, 0.14);
const MUTED = rgb(0.42, 0.47, 0.44);
const GREEN = rgb(6 / 255, 32 / 255, 27 / 255);
const LINK = rgb(0.11, 0.31, 0.85);
const LINE = rgb(0.88, 0.9, 0.89);
const WHITE = rgb(1, 1, 1);
const STATUS_COLOR = { completed: rgb(0.02, 0.45, 0.24), failed: rgb(0.7, 0.12, 0.12) };
const KIND = { split_settlement: 'Settlement to Stellar', redemption: 'Payout to M-PESA (sim.)' };

const COLUMNS = [
  { head: 'Date (Nairobi)', w: 58 },
  { head: 'Merchant / payment', w: 112 },
  { head: 'Type / status', w: 92 },
  { head: 'Payment KES', w: 54, right: true },
  { head: 'Fees KES', w: 42, right: true },
  { head: 'Converted KES', w: 60, right: true },
  { head: 'KES per USDC', w: 52, right: true },
  { head: 'USDC', w: 50, right: true },
  { head: 'Stellar fee XLM', w: 56, right: true },
  { head: 'Stellar transaction (click to verify) / receipt hash', w: 207, pad: 8 },
];
const ROW_H = 23;

const money = (v, digits = 2) => (v === null || v === undefined ? '-' : Number(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: digits }));
const day = (d) => new Date(d).toLocaleDateString('en-GB', { timeZone: 'Africa/Nairobi', day: '2-digit', month: 'short', year: 'numeric' });
const time = (d) => new Date(d).toLocaleTimeString('en-GB', { timeZone: 'Africa/Nairobi', hour: '2-digit', minute: '2-digit', second: '2-digit' });

/**
 * @param {{ title: string, filters: string, entries: object[], totals: object, truncated?: boolean }} statement
 *   entries as returned by loadStatementEntries, each with businessName.
 * @returns {Promise<Uint8Array>}
 */
export async function buildStatementPdf({ title, filters, entries, totals, truncated = false }) {
  const pdf = await PDFDocument.create();
  const [regular, bold, mono] = await Promise.all(
    [StandardFonts.Helvetica, StandardFonts.HelveticaBold, StandardFonts.Courier].map((f) => pdf.embedFont(f))
  );
  pdf.setTitle(`PayChain Stellar statement: ${title}`);
  const supported = new Set(regular.getCharacterSet());
  // The built-in fonts can't draw every character (e.g. emoji in a name).
  const clean = (s) => [...String(s ?? '')].map((c) => (supported.has(c.codePointAt(0)) ? c : '?')).join('');
  const fit = (s, font, size, width) => {
    let t = clean(s);
    if (font.widthOfTextAtSize(t, size) <= width) return t;
    while (t && font.widthOfTextAtSize(`${t}…`, size) > width) t = t.slice(0, -1);
    return `${t}…`;
  };

  let page; let y;
  const text = (s, x, yy, { font = regular, size = 7, color = INK, width = 400, right = false } = {}) => {
    const t = fit(s, font, size, width);
    page.drawText(t, { x: right ? x + width - font.widthOfTextAtSize(t, size) : x, y: yy, size, font, color });
  };
  const link = (url, x, yy, w, h) => {
    const ref = pdf.context.register(pdf.context.obj({
      Type: 'Annot', Subtype: 'Link', Rect: [x, yy, x + w, yy + h], Border: [0, 0, 0],
      A: { Type: 'Action', S: 'URI', URI: PDFString.of(url) },
    }));
    const existing = page.node.Annots();
    if (existing) existing.push(ref);
    else page.node.set(PDFName.of('Annots'), pdf.context.obj([ref]));
  };
  const tableHead = () => {
    page.drawRectangle({ x: PAGE.margin, y: y - 5, width: PAGE.w - 2 * PAGE.margin, height: 17, color: GREEN });
    let x = PAGE.margin;
    for (const c of COLUMNS) {
      const pad = c.pad || 4;
      text(c.head, x + pad, y, { font: bold, size: 6.3, color: WHITE, width: c.w - pad, right: c.right });
      x += c.w;
    }
    y -= 20;
  };

  // ── First page: heading and totals ──
  const network = STELLAR_NETWORK === 'PUBLIC' ? 'public network' : 'testnet';
  page = pdf.addPage([PAGE.w, PAGE.h]);
  y = PAGE.h - 42;
  text('PayChain Stellar statement', PAGE.margin, y, { font: bold, size: 17, color: GREEN });
  text(`Generated ${day(new Date())} ${time(new Date())} (Nairobi)`, PAGE.w - PAGE.margin - 250, y, { size: 8, color: MUTED, width: 250, right: true });
  y -= 17;
  text(`${title}  ·  ${filters}`, PAGE.margin, y, { size: 9, width: PAGE.w - 2 * PAGE.margin });
  y -= 12;
  text(network === 'testnet'
    ? 'Stellar testnet: the USDC is test money and M-PESA payouts are simulated. No real money moved.'
    : 'Stellar public network.', PAGE.margin, y, { size: 8, color: MUTED, width: PAGE.w - 2 * PAGE.margin });
  y -= 24;

  const boxes = [
    ['Entries', String(totals.entries), `In ${totals.transactions} Stellar transactions`],
    ['Payments received', `KES ${money(totals.grossKes)}`, 'Completed settlements only'],
    ['Payment fees', `KES ${money(totals.mpesaFeeKes + totals.paychainFeeKes)}`, `M-PESA ${money(totals.mpesaFeeKes)} · PayChain ${money(totals.paychainFeeKes)}`],
    ['Settled to Stellar', `${money(totals.settledUsdc, 7)} USDC`, `From KES ${money(totals.settledKes)}`],
    ['Paid out', `${money(totals.redeemedUsdc, 7)} USDC`, `To KES ${money(totals.redeemedKes)}`],
    ['Stellar network fees', `${Number(totals.networkFeeXlm).toFixed(5)} XLM`, 'As charged on the ledger'],
  ];
  const boxW = (PAGE.w - 2 * PAGE.margin) / boxes.length;
  boxes.forEach(([label, value, sub], i) => {
    const x = PAGE.margin + i * boxW;
    text(label, x, y, { size: 7, color: MUTED, width: boxW - 8 });
    text(value, x, y - 13, { font: bold, size: 10, width: boxW - 8 });
    text(sub, x, y - 23, { size: 6.5, color: MUTED, width: boxW - 8 });
  });
  y -= 46;
  tableHead();
  if (!entries.length) text('No transactions match these filters.', PAGE.margin + 4, y - 4, { size: 9, color: MUTED });

  // ── Rows ──
  for (const e of entries) {
    if (y - ROW_H < 34) {
      page = pdf.addPage([PAGE.w, PAGE.h]);
      y = PAGE.h - 42;
      tableHead();
    }
    const fees = e.grossKes === null || e.grossKes === undefined ? null : (e.mpesaFeeKes || 0) + (e.paychainFeeKes || 0);
    const cells = [
      [day(e.createdAt), time(e.createdAt)],
      [e.businessName, e.sourceReference || ''],
      [KIND[e.kind] || e.kind, e.batchNumber ? `${e.status} · ${e.batchNumber}` : e.status],
      [money(e.grossKes)], [money(fees)], [money(e.kesAmount)], [money(e.kesPerUsdc)], [money(e.usdcAmount, 4)],
      [e.networkFeeXlm === null || e.networkFeeXlm === undefined ? '-' : Number(e.networkFeeXlm).toFixed(5)],
    ];
    let x = PAGE.margin;
    cells.forEach(([top, under], i) => {
      const { w, right } = COLUMNS[i];
      text(top, x + 4, y - 1, { width: w - 4, right });
      if (under) text(under, x + 4, y - 10, { size: 6.3, color: (i === 2 && STATUS_COLOR[under.split(' ')[0]]) || MUTED, width: w - 6 });
      x += w;
    });
    const hash = { font: mono, size: 5.1, width: 199 };
    if (e.stellarTxHash) {
      text(e.stellarTxHash, x + 8, y - 1, { ...hash, color: LINK });
      link(e.stellarExpertUrl, x + 8, y - 4, 199, 10);
    } else {
      text(e.errorMessage || 'No transaction on the ledger', x + 8, y - 1, { size: 6.3, color: MUTED, width: 199 });
    }
    if (e.receiptHash) text(e.receiptHash, x + 8, y - 10, { ...hash, color: MUTED });
    page.drawLine({ start: { x: PAGE.margin, y: y - 14.5 }, end: { x: PAGE.w - PAGE.margin, y: y - 14.5 }, thickness: 0.5, color: LINE });
    y -= ROW_H;
  }

  const pages = pdf.getPages();
  pages.forEach((p, i) => {
    page = p;
    text(`PayChain · Stellar ${network} · page ${i + 1} of ${pages.length}${truncated ? ` · newest ${entries.length} entries only` : ''}`, PAGE.margin, 18, { size: 7, color: MUTED });
  });
  return pdf.save();
}
