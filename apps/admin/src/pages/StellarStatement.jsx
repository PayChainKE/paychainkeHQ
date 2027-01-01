import React, { useState, useEffect, useCallback } from 'react';
import Layout from '../components/layout/Layout';
import api from '../api/api';
import { formatKES } from '../utils/formatCurrency';

// Stellar Instaward evidence: every on-chain Stellar movement (auto-settlement
// splits + redemptions) across the pilot accounts, exportable as CSV or PDF (both
// from the backend, see stellarStatementController.js) with working StellarExpert
// links. Read-only.

const KIND_LABEL = { split_settlement: 'Auto-settlement to Stellar', redemption: 'Redemption to M-Pesa (simulated)' };
const STATUS_STYLE = {
  queued: 'bg-amber-50 text-amber-700 border-amber-200',
  completed: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  pending: 'bg-blue-50 text-blue-700 border-blue-200',
  unconfirmed: 'bg-amber-50 text-amber-700 border-amber-200',
  failed: 'bg-red-50 text-red-700 border-red-200',
};
const shortHash = (h) => (h ? `${h.slice(0, 8)}…${h.slice(-6)}` : '');
const fmtUsdc = (v) => `${Number(v || 0).toLocaleString('en-US', { maximumFractionDigits: 4 })} USDC`;
const fmtDate = (d) => new Date(d).toLocaleString('en-KE', { timeZone: 'Africa/Nairobi', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

// End-of-day settlements (see backend services/stellarBatchService.js).
function Batches() {
  const [batches, setBatches] = useState(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    api.get('/api/admin/stellar/batches').then((r) => setBatches(r.data.data)).catch(() => setError(true));
  }, []);
  if (error) return <p className="text-xs text-red-600">Could not load the end-of-day batches.</p>;
  if (!batches) return null;
  return (
    <section className="bg-surface-container-lowest border border-outline-variant/40 rounded-lg overflow-hidden">
      <div className="p-4">
        <h3 className="text-sm font-bold text-on-surface">End-of-day batches</h3>
        <p className="text-xs text-on-surface-variant mt-1">
          One Stellar transaction at 23:59 Nairobi time for every merchant on the end-of-day schedule.
          {batches.length === 0 && ' None yet.'}
        </p>
      </div>
      {batches.length > 0 && (
        <div className="overflow-x-auto border-t border-outline-variant/40">
          <table className="w-full text-xs">
            <thead className="bg-surface-container/70 text-2xs font-bold uppercase tracking-[0.14em] text-on-surface-variant">
              <tr>
                <th className="text-left px-4 py-3">Batch</th>
                <th className="text-left px-3 py-3">Status</th>
                <th className="text-right px-3 py-3">Payments</th>
                <th className="text-right px-3 py-3">Merchants</th>
                <th className="text-right px-3 py-3">KES</th>
                <th className="text-right px-3 py-3">USDC</th>
                <th className="text-left px-3 py-3">Stellar transaction</th>
                <th className="text-left px-4 py-3">Log</th>
              </tr>
            </thead>
            <tbody>
              {batches.map((b) => (
                <tr key={b._id} className="border-t border-outline-variant/40 align-top">
                  <td className="px-4 py-3 whitespace-nowrap">
                    <div className="font-semibold text-on-surface">{b.batchNumber}</div>
                    <div className="text-2xs text-on-surface-variant">{b.trigger === 'manual' ? 'Run by hand' : 'Scheduled'} · {fmtDate(b.createdAt)}</div>
                  </td>
                  <td className="px-3 py-3"><span className={`inline-block px-2 py-0.5 rounded border text-2xs font-bold uppercase tracking-wide ${STATUS_STYLE[b.status] || ''}`}>{b.status}</span></td>
                  <td className="px-3 py-3 text-right tabular-nums">{b.entryCount}</td>
                  <td className="px-3 py-3 text-right tabular-nums">{b.merchants}</td>
                  <td className="px-3 py-3 text-right tabular-nums">{formatKES(b.kesAmount)}</td>
                  <td className="px-3 py-3 text-right tabular-nums">{fmtUsdc(b.usdcAmount)}</td>
                  <td className="px-3 py-3">
                    {b.stellarExpertUrl
                      ? <a href={b.stellarExpertUrl} target="_blank" rel="noopener noreferrer" className="font-mono text-blue-700 hover:underline">{shortHash(b.stellarTxHash)}</a>
                      : '—'}
                  </td>
                  <td className="px-4 py-3">
                    <details>
                      <summary className="cursor-pointer text-blue-700">{b.log.length} steps</summary>
                      <ol className="mt-1 space-y-1 w-72">
                        {b.log.map((l) => <li key={`${l.at}${l.message}`} className="text-on-surface-variant break-all">{new Date(l.at).toLocaleTimeString('en-GB', { timeZone: 'Africa/Nairobi' })} {l.message}</li>)}
                      </ol>
                    </details>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

// Real payments copied to testnet (see backend services/stellarShadowService.js).
function ShadowMode() {
  const [shadow, setShadow] = useState(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    api.get('/api/admin/stellar/shadow').then((r) => setShadow(r.data.data)).catch(() => setError(true));
  }, []);
  if (error) return <p className="text-xs text-red-600">Could not load the shadow mode records.</p>;
  if (!shadow) return null;
  return (
    <section className="bg-surface-container-lowest border border-outline-variant/40 rounded-lg overflow-hidden">
      <div className="p-4">
        <h3 className="text-sm font-bold text-on-surface">Real payments recorded on testnet · {shadow.enabled ? 'on' : 'off'}</h3>
        <p className="text-xs text-on-surface-variant mt-1">
          Testnet copies of real merchant payments. No money moves, and merchants are not notified.
          {' '}{shadow.merchants} merchants included · {shadow.completed} recorded · {shadow.waiting} waiting · {shadow.failed} failed.
        </p>
      </div>
      {shadow.records.length > 0 && (
        <div className="overflow-x-auto border-t border-outline-variant/40">
          <table className="w-full text-xs">
            <thead className="bg-surface-container/70 text-2xs font-bold uppercase tracking-[0.14em] text-on-surface-variant">
              <tr>
                <th className="text-left px-4 py-3">Payment date</th>
                <th className="text-left px-3 py-3">Merchant</th>
                <th className="text-left px-3 py-3">Status</th>
                <th className="text-right px-3 py-3">KES</th>
                <th className="text-right px-3 py-3">Test USDC</th>
                <th className="text-left px-4 py-3">Stellar transaction</th>
              </tr>
            </thead>
            <tbody>
              {shadow.records.map((r) => (
                <tr key={r._id} className="border-t border-outline-variant/40">
                  <td className="px-4 py-3 whitespace-nowrap text-on-surface-variant">{fmtDate(r.paidAt)}</td>
                  <td className="px-3 py-3 font-semibold text-on-surface">{r.businessName}</td>
                  <td className="px-3 py-3">
                    <span className={`inline-block px-2 py-0.5 rounded border text-2xs font-bold uppercase tracking-wide ${STATUS_STYLE[r.status] || ''}`}>{r.status}</span>
                    {r.errorMessage && <div className="text-2xs text-red-600 mt-1 max-w-56">{r.errorMessage}</div>}
                  </td>
                  <td className="px-3 py-3 text-right tabular-nums">{formatKES(r.kesAmount)}</td>
                  <td className="px-3 py-3 text-right tabular-nums">{fmtUsdc(r.usdcAmount)}</td>
                  <td className="px-4 py-3">
                    {r.stellarExpertUrl
                      ? <a href={r.stellarExpertUrl} target="_blank" rel="noopener noreferrer" className="font-mono text-blue-700 hover:underline">{shortHash(r.stellarTxHash)}</a>
                      : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export default function StellarStatement() {
  const [filters, setFilters] = useState({ merchantId: '', from: '', to: '', kind: '', status: '', search: '', onChainOnly: false });
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [exporting, setExporting] = useState('');

  const params = useCallback(() => ({
    ...(filters.merchantId ? { merchantId: filters.merchantId } : {}),
    ...(filters.from ? { from: filters.from } : {}),
    ...(filters.to ? { to: filters.to } : {}),
    ...(filters.kind ? { kind: filters.kind } : {}),
    ...(filters.status ? { status: filters.status } : {}),
    ...(filters.search ? { search: filters.search } : {}),
    ...(filters.onChainOnly ? { onChainOnly: 'true' } : {}),
  }), [filters]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    api.get('/api/admin/stellar/statement', { params: params() })
      .then((res) => { if (!cancelled) setData(res.data?.data || null); })
      .catch((e) => { if (!cancelled) setError(e.response?.data?.error || 'Could not load the statement.'); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [params]);

  async function download(format) {
    setExporting(format);
    setError('');
    try {
      const res = await api.get(`/api/admin/stellar/statement.${format}`, { params: params(), responseType: 'blob' });
      const url = window.URL.createObjectURL(res.data);
      const a = document.createElement('a');
      a.href = url;
      a.download = `paychain-stellar-statement-${new Date().toISOString().slice(0, 10)}.${format}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch {
      setError(`Could not export the ${format.toUpperCase()}.`);
    } finally {
      setExporting('');
    }
  }

  const t = data?.totals;
  const input = 'bg-surface-container border border-outline-variant/40 rounded-md px-3 py-2 text-xs text-on-surface focus:outline-none focus:border-primary';

  return (
    <Layout>
      <div className="max-w-7xl mx-auto w-full space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold text-on-surface tracking-tight font-headline">Stellar Statement</h2>
            <p className="text-xs text-on-surface-variant mt-1 max-w-2xl">
              Every on-chain Stellar movement across the pilot accounts — auto-settlement splits and redemptions — with links to verify each transaction on StellarExpert. Stellar {data?.network || 'testnet'}; M-Pesa disbursements are simulated.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button onClick={() => download('csv')} disabled={!data || !!exporting} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md bg-surface-container border border-outline-variant/40 text-on-surface text-2xs font-bold uppercase tracking-widest hover:bg-surface-container-high disabled:opacity-50">
              <span className="material-symbols-outlined text-sm">{exporting === 'csv' ? 'progress_activity' : 'download'}</span>
              {exporting === 'csv' ? 'Preparing…' : 'Download CSV'}
            </button>
            <button onClick={() => download('pdf')} disabled={!data || !!exporting} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md bg-emerald-700 text-white text-2xs font-bold uppercase tracking-widest hover:bg-emerald-800 disabled:opacity-50">
              <span className="material-symbols-outlined text-sm">{exporting === 'pdf' ? 'progress_activity' : 'picture_as_pdf'}</span>
              {exporting === 'pdf' ? 'Building…' : 'Download PDF'}
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-end gap-3 bg-surface-container-lowest border border-outline-variant/40 rounded-lg p-4">
          <label className="flex flex-col gap-1">
            <span className="text-2xs font-bold uppercase tracking-widest text-on-surface-variant">Pilot account</span>
            <select value={filters.merchantId} onChange={(e) => setFilters((f) => ({ ...f, merchantId: e.target.value }))} className={`${input} min-w-56`}>
              <option value="">All pilot accounts</option>
              {(data?.pilots || []).map((p) => <option key={p._id} value={p._id}>{p.businessName}</option>)}
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-2xs font-bold uppercase tracking-widest text-on-surface-variant">From</span>
            <input type="date" value={filters.from} onChange={(e) => setFilters((f) => ({ ...f, from: e.target.value }))} className={input} />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-2xs font-bold uppercase tracking-widest text-on-surface-variant">To</span>
            <input type="date" value={filters.to} onChange={(e) => setFilters((f) => ({ ...f, to: e.target.value }))} className={input} />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-2xs font-bold uppercase tracking-widest text-on-surface-variant">Type</span>
            <select value={filters.kind} onChange={(e) => setFilters((f) => ({ ...f, kind: e.target.value }))} className={input}>
              <option value="">All types</option>
              {Object.entries(KIND_LABEL).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-2xs font-bold uppercase tracking-widest text-on-surface-variant">Status</span>
            <select value={filters.status} onChange={(e) => setFilters((f) => ({ ...f, status: e.target.value }))} className={input}>
              <option value="">All statuses</option>
              {Object.keys(STATUS_STYLE).map((k) => <option key={k} value={k}>{k[0].toUpperCase() + k.slice(1)}</option>)}
            </select>
          </label>
          <form className="flex flex-col gap-1" onSubmit={(e) => { e.preventDefault(); setFilters((f) => ({ ...f, search: e.target.elements.search.value.trim() })); }}>
            <label htmlFor="stellar-search" className="text-2xs font-bold uppercase tracking-widest text-on-surface-variant">Search (press Enter)</label>
            <input id="stellar-search" name="search" type="search" placeholder="Payment ref or hash" onInput={(e) => { if (!e.target.value) setFilters((f) => ({ ...f, search: '' })); }} className={input} />
          </form>
          <label className="flex items-center gap-2 text-xs text-on-surface py-2">
            <input type="checkbox" checked={filters.onChainOnly} onChange={(e) => setFilters((f) => ({ ...f, onChainOnly: e.target.checked }))} className="accent-emerald-700" />
            On-chain only (hide failed attempts)
          </label>
        </div>

        {error && <div className="text-[13px] text-red-600 bg-red-50 border border-red-100 rounded-lg px-3 py-2 font-medium">{error}</div>}

        {t && (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {[
              ['Entries', t.entries, `In ${t.transactions} Stellar transactions`],
              ['Settled to Stellar', formatKES(t.settledKes), fmtUsdc(t.settledUsdc)],
              ['Redeemed to M-Pesa', fmtUsdc(t.redeemedUsdc), `${formatKES(t.redeemedKes)} (simulated B2C)`],
              ['Payment fees', formatKES(t.mpesaFeeKes + t.paychainFeeKes), `M-Pesa ${formatKES(t.mpesaFeeKes)} · PayChain ${formatKES(t.paychainFeeKes)}`],
            ].map(([label, value, sub]) => (
              <div key={label} className="bg-surface-container-lowest border border-outline-variant/40 rounded-lg px-4 py-3">
                <div className="text-2xs font-bold uppercase tracking-widest text-on-surface-variant">{label}</div>
                <div className="text-lg font-bold text-on-surface tabular-nums mt-1">{value}</div>
                <div className="text-2xs text-on-surface-variant mt-0.5">{sub}</div>
              </div>
            ))}
          </div>
        )}

        <div className="bg-surface-container-lowest border border-outline-variant/40 rounded-lg overflow-hidden">
          {loading ? (
            <div className="p-12 text-center text-on-surface-variant text-xs">Loading…</div>
          ) : !data || data.entries.length === 0 ? (
            <div className="p-12 text-center text-on-surface-variant text-xs">No Stellar activity for these filters.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-surface-container/70 border-b border-outline-variant/40">
                  <tr className="text-2xs font-bold uppercase tracking-[0.14em] text-on-surface-variant">
                    <th className="text-left px-4 py-3">Date</th>
                    <th className="text-left px-3 py-3">Merchant</th>
                    <th className="text-left px-3 py-3">Type</th>
                    <th className="text-left px-3 py-3">Status</th>
                    <th className="text-right px-3 py-3">Payment</th>
                    <th className="text-right px-3 py-3">Fees</th>
                    <th className="text-right px-3 py-3">Converted</th>
                    <th className="text-right px-3 py-3">KES per USDC</th>
                    <th className="text-right px-3 py-3">USDC</th>
                    <th className="text-left px-4 py-3">Stellar transaction</th>
                  </tr>
                </thead>
                <tbody>
                  {data.entries.map((e) => (
                    <tr key={e._id} className="border-b border-outline-variant/40 last:border-b-0 hover:bg-surface-container/60">
                      <td className="px-4 py-3 whitespace-nowrap text-on-surface-variant">{fmtDate(e.createdAt)}</td>
                      <td className="px-3 py-3 font-semibold text-on-surface">{e.businessName}</td>
                      <td className="px-3 py-3 text-on-surface-variant">
                        {KIND_LABEL[e.kind] || e.kind}
                        {e.kind === 'split_settlement' && e.splitPercent != null && <span className="text-2xs"> · {e.splitPercent}%</span>}
                        {e.batchNumber && <div className="text-2xs">End of day, batch {e.batchNumber}</div>}
                      </td>
                      <td className="px-3 py-3">
                        <span className={`inline-block px-2 py-0.5 rounded border text-2xs font-bold uppercase tracking-wide ${STATUS_STYLE[e.status] || ''}`}>{e.status}</span>
                        {e.errorMessage && <div className="text-2xs text-red-600 mt-1 max-w-56">{e.errorMessage}</div>}
                      </td>
                      <td className="px-3 py-3 text-right tabular-nums">{e.grossKes == null ? '—' : formatKES(e.grossKes)}</td>
                      <td className="px-3 py-3 text-right tabular-nums">{e.grossKes == null ? '—' : formatKES(e.mpesaFeeKes + e.paychainFeeKes)}</td>
                      <td className="px-3 py-3 text-right tabular-nums">{formatKES(e.kesAmount || 0)}</td>
                      <td className="px-3 py-3 text-right tabular-nums">{e.kesPerUsdc ?? '—'}</td>
                      <td className="px-3 py-3 text-right tabular-nums">{e.status === 'queued' ? '—' : fmtUsdc(e.usdcAmount)}</td>
                      <td className="px-4 py-3">
                        {e.stellarExpertUrl ? (
                          <a href={e.stellarExpertUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-mono text-blue-700 hover:underline">
                            {shortHash(e.stellarTxHash)}
                            <span className="material-symbols-outlined text-[13px]">open_in_new</span>
                          </a>
                        ) : <span className="text-on-surface-variant/50">—</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {data?.truncated && <div className="px-4 py-2 text-2xs text-amber-700 border-t border-outline-variant/40">Showing the newest 5,000 entries — narrow the dates to see older ones.</div>}
        </div>

        <Batches />
        <ShadowMode />
      </div>
    </Layout>
  );
}
