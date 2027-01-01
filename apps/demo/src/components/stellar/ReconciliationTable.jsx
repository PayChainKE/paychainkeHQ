import React, { useEffect, useState } from 'react'
import api from '../../api/config'
import { formatKES, formatUSDC } from '../../utils/formatCurrency'
import { EXPLORER_TX_BASE, shortHash } from './explorer'

const STATUS = {
  queued: { label: 'Waiting for 23:59', cls: 'bg-amber-50 text-amber-700 border-amber-200' },
  completed: { label: 'Completed', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  pending: { label: 'Pending', cls: 'bg-amber-50 text-amber-700 border-amber-200' },
  unconfirmed: { label: 'Unconfirmed', cls: 'bg-amber-50 text-amber-700 border-amber-200' },
  failed: { label: 'Failed', cls: 'bg-red-50 text-red-700 border-red-200' },
}
const KIND = { split_settlement: 'Auto-settlement to Stellar', redemption: 'Payout to M-PESA' }

const NO_FILTERS = { from: '', to: '', kind: '', status: '', search: '' }
const FIELD = 'h-11 w-full px-3 rounded-xl border border-gray-200 bg-white text-[13px] text-primary focus:outline-none focus:border-primary'

// Reconciliation table linking every settlement and payout to its StellarExpert
// testnet hash. The filters apply to the table and to the CSV and PDF downloads.
export default function ReconciliationTable({ refreshKey = 0 }) {
  const [entries, setEntries] = useState([])
  const [totals, setTotals] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [downloading, setDownloading] = useState('')
  const [filters, setFilters] = useState(NO_FILTERS)
  const [search, setSearch] = useState('')

  const set = (field) => (e) => setFilters((f) => ({ ...f, [field]: e.target.value }))
  const filtered = Object.values(filters).some(Boolean)
  const query = new URLSearchParams(Object.entries(filters).filter(([, v]) => v)).toString()

  useEffect(() => {
    const t = setTimeout(() => setFilters((f) => (f.search === search.trim() ? f : { ...f, search: search.trim() })), 350)
    return () => clearTimeout(t)
  }, [search])

  useEffect(() => {
    let stale = false
    setLoading(true); setError('')
    api.get(`/api/transactions/wallet/reconciliation?${query}`)
      .then((res) => {
        if (stale) return
        setEntries(res.data.entries || [])
        setTotals(res.data.totals || null)
      })
      .catch((err) => {
        if (stale) return
        setEntries([]); setTotals(null)
        setError(err.response?.data?.error || 'Could not load the reconciliation statement.')
      })
      .finally(() => { if (!stale) setLoading(false) })
    return () => { stale = true }
  }, [query, refreshKey])

  async function download(format) {
    setDownloading(format); setError('')
    try {
      const res = await api.get(`/api/transactions/wallet/reconciliation.${format}?${query}`, { responseType: 'blob' })
      const url = URL.createObjectURL(res.data)
      const a = document.createElement('a')
      a.href = url
      a.download = `paychain-stellar-statement-${new Date().toISOString().slice(0, 10)}.${format}`
      document.body.appendChild(a); a.click(); a.remove()
      URL.revokeObjectURL(url)
    } catch {
      setError('Could not download the statement. Please try again.')
    } finally {
      setDownloading('')
    }
  }

  return (
    <div className="bg-white p-6 md:p-10 rounded-[32px] lg:rounded-[40px] border border-outline-variant/10 shadow-2xl editorial-shadow animate-fade-in-up">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-8">
        <div>
          <h3 className="font-headline text-2xl md:text-3xl text-primary tracking-tight">Settlement Statement</h3>
          <p className="text-[10px] text-on-surface-variant font-bold uppercase tracking-[0.2em] mt-1 opacity-60">Reconciled against Stellar</p>
        </div>
        <div className="flex gap-2">
          {['csv', 'pdf'].map((format) => (
            <button key={format} type="button" onClick={() => download(format)} disabled={!!downloading || entries.length === 0}
              className="flex items-center gap-2 px-5 py-3 rounded-xl border border-primary/20 text-primary text-[11px] font-black uppercase tracking-widest hover:bg-primary/5 disabled:opacity-40">
              <span className="material-symbols-outlined text-base">download</span>{downloading === format ? 'Preparing…' : format}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 mb-8">
        <input type="date" aria-label="From date" value={filters.from} max={filters.to || undefined} onChange={set('from')} className={FIELD} />
        <input type="date" aria-label="To date" value={filters.to} min={filters.from || undefined} onChange={set('to')} className={FIELD} />
        <select aria-label="Type" value={filters.kind} onChange={set('kind')} className={FIELD}>
          <option value="">All types</option>
          {Object.entries(KIND).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
        </select>
        <select aria-label="Status" value={filters.status} onChange={set('status')} className={FIELD}>
          <option value="">All statuses</option>
          {Object.entries(STATUS).map(([k, { label }]) => <option key={k} value={k}>{label}</option>)}
        </select>
        <input type="search" aria-label="Search by payment reference or hash" placeholder="Payment ref or hash" value={search} onChange={(e) => setSearch(e.target.value)} className={`${FIELD} col-span-2 lg:col-span-1`} />
      </div>

      {totals && (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4 mb-8">
          {[
            ['Settled to Stellar', formatUSDC(totals.settledUsdc)],
            ['From KES', formatKES(totals.settledKes)],
            ['Payment fees', formatKES(totals.mpesaFeeKes + totals.paychainFeeKes)],
            ['Paid out (USDC)', formatUSDC(totals.redeemedUsdc)],
            ['Paid out (KES)', formatKES(totals.redeemedKes)],
          ].map(([label, value]) => (
            <div key={label} className="p-4 rounded-2xl bg-gray-50 border border-gray-100">
              <p className="text-[9px] font-black uppercase tracking-widest text-on-surface-variant/50">{label}</p>
              <p className="font-headline text-lg text-primary tabular-nums mt-1">{value}</p>
            </div>
          ))}
        </div>
      )}

      {error && <p className="mb-4 text-[12px] font-bold text-red-600">{error}</p>}

      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="text-[10px] font-black uppercase tracking-widest text-on-surface-variant/50">
              {['Date', 'Type', 'Status', 'Payment', 'Fees', 'Converted', 'KES per USDC', 'USDC', 'Stellar tx', 'Receipt'].map((h) => (
                <th key={h} className="px-3 py-3 whitespace-nowrap">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={10} className="px-3 py-10 text-center text-on-surface-variant/50">Loading…</td></tr>
            ) : entries.length === 0 ? (
              <tr><td colSpan={10} className="px-3 py-10 text-center text-on-surface-variant/50">{filtered ? 'Nothing matches these filters.' : 'No Stellar settlements yet. Set a rule above and receive a payment, or request a payout.'}</td></tr>
            ) : entries.map((e) => {
              const st = STATUS[e.status] || STATUS.pending
              return (
                <tr key={e._id} className="border-t border-outline-variant/10 hover:bg-gray-50/60">
                  <td className="px-3 py-3 whitespace-nowrap text-on-surface-variant/70">{new Date(e.createdAt).toLocaleString('en-KE', { dateStyle: 'medium', timeStyle: 'short' })}</td>
                  <td className="px-3 py-3 whitespace-nowrap font-bold text-primary">{KIND[e.kind] || e.kind}{e.splitPercent ? <span className="text-on-surface-variant/50 font-normal"> · {e.splitPercent}%</span> : null}{e.batchNumber ? <span className="block text-[11px] font-normal text-on-surface-variant/70">End of day, batch {e.batchNumber}</span> : null}</td>
                  <td className="px-3 py-3 whitespace-nowrap">
                    <span title={e.errorMessage || ''} className={`inline-flex px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-widest border whitespace-nowrap ${st.cls}`}>{st.label}</span>
                  </td>
                  <td className="px-3 py-3 whitespace-nowrap tabular-nums">{e.grossKes == null ? '—' : formatKES(e.grossKes)}</td>
                  <td className="px-3 py-3 whitespace-nowrap tabular-nums">{e.grossKes == null ? '—' : formatKES(e.mpesaFeeKes + e.paychainFeeKes)}</td>
                  <td className="px-3 py-3 whitespace-nowrap tabular-nums">{formatKES(e.kesAmount)}</td>
                  <td className="px-3 py-3 whitespace-nowrap tabular-nums">{e.kesPerUsdc ?? '—'}</td>
                  <td className="px-3 py-3 whitespace-nowrap tabular-nums">{e.status === 'queued' ? '—' : formatUSDC(e.usdcAmount)}</td>
                  <td className="px-3 py-3 whitespace-nowrap">
                    {e.stellarTxHash
                      ? <a href={`${EXPLORER_TX_BASE}${e.stellarTxHash}`} target="_blank" rel="noreferrer" className="font-mono text-emerald-700 underline">{shortHash(e.stellarTxHash)}</a>
                      : <span className="text-on-surface-variant/40">—</span>}
                  </td>
                  <td className="px-3 py-3 whitespace-nowrap font-mono text-on-surface-variant/70">{e.receiptHash ? shortHash(e.receiptHash, 8, 4) : '—'}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}
