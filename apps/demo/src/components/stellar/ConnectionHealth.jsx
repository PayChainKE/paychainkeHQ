import React, { useCallback, useEffect, useState } from 'react'
import api from '../../api/config'
import { formatKES } from '../../utils/formatCurrency'
import { EXPLORER_TX_BASE, shortHash } from './explorer'

const GOOD = 'bg-emerald-50 text-emerald-700 border-emerald-200'
const WAIT = 'bg-amber-50 text-amber-700 border-amber-200'
const BAD = 'bg-red-50 text-red-700 border-red-200'
const OUTCOME = { credited: ['Credited', GOOD], duplicate: ['Repeat, ignored', WAIT], failed: ['Failed', BAD] }
const SETTLEMENT = { completed: ['Settled', GOOD], queued: ['Waiting for 23:59', WAIT], pending: ['Settling', WAIT], unconfirmed: ['Checking', WAIT], failed: ['Not settled', BAD] }
const SOURCE = { bank: 'Bank', mpesa: 'M-PESA' }

const Badge = ({ of: [label, cls], title }) => (
  <span title={title || undefined} className={`inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-bold border whitespace-nowrap ${cls}`}>{label}</span>
)
const when = (d) => new Date(d).toLocaleString('en-KE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit' })

// Payment webhooks received for this merchant and what happened to each, plus
// the state of the connection to Stellar.
export default function ConnectionHealth({ refreshKey = 0 }) {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)

  const load = useCallback(() => {
    setLoading(true)
    return api.get('/api/transactions/wallet/connection-health')
      .then((res) => { setData(res.data); setError('') })
      .catch((err) => setError(err.response?.data?.error || 'Could not load the connection health.'))
      .finally(() => setLoading(false))
  }, [])
  useEffect(() => {
    load()
    const t = setInterval(load, 15000)
    return () => clearInterval(t)
  }, [load, refreshKey])

  const active = data?.servers.find((s) => s.active)
  const day = data?.last24h
  return (
    <div className="bg-white p-6 md:p-10 rounded-[32px] lg:rounded-[40px] border border-outline-variant/10 shadow-2xl editorial-shadow animate-fade-in-up">
      <div className="flex items-start justify-between gap-4 mb-8">
        <div>
          <h3 className="font-headline text-2xl md:text-3xl text-primary tracking-tight">Connection Health</h3>
          <p className="text-[13px] text-on-surface-variant mt-1">Payment notifications received, and the connection to Stellar</p>
        </div>
        <button type="button" onClick={load} disabled={loading} className="shrink-0 px-5 py-3 rounded-xl border border-primary/20 text-primary text-[12px] font-bold hover:bg-primary/5 disabled:opacity-40">
          {loading ? 'Checking…' : 'Refresh'}
        </button>
      </div>

      {error && <p className="mb-4 text-[13px] font-bold text-red-600">{error}</p>}
      {data && (
        <>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-8">
            {data.servers.map((s) => (
              <div key={s.host} className="flex items-center justify-between gap-3 p-4 rounded-2xl bg-gray-50 border border-gray-100">
                <div className="min-w-0">
                  <p className="text-[12px] text-on-surface-variant">{s.role === 'primary' ? 'Main Stellar server' : 'Backup Stellar server'}</p>
                  <p className="text-[13px] font-bold text-primary truncate">{s.host}</p>
                </div>
                <Badge of={s.healthy ? [s === active ? 'In use' : 'Ready', GOOD] : ['Not responding', BAD]} />
              </div>
            ))}
          </div>

          <div className="grid grid-cols-3 gap-3 md:gap-4 mb-8">
            {[['Credited', day.credited], ['Repeats ignored', day.duplicate], ['Failed', day.failed]].map(([label, n]) => (
              <div key={label} className="p-4 rounded-2xl bg-gray-50 border border-gray-100">
                <p className="text-[12px] text-on-surface-variant">{label}, last 24 hours</p>
                <p className={`font-headline text-2xl tabular-nums mt-1 ${label === 'Failed' && n ? 'text-red-600' : 'text-primary'}`}>{n}</p>
              </div>
            ))}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-[13px]">
              <thead>
                <tr className="text-[12px] text-on-surface-variant">
                  {['Received', 'From', 'Reference', 'Amount', 'Payment', 'Settlement', 'Stellar tx'].map((h) => <th key={h} className="px-3 py-3 font-semibold whitespace-nowrap">{h}</th>)}
                </tr>
              </thead>
              <tbody>
                {data.notifications.length === 0 && <tr><td colSpan={7} className="px-3 py-10 text-center text-on-surface-variant">No payment notifications yet. They appear here as customers pay.</td></tr>}
                {data.notifications.map((n) => (
                  <tr key={n._id} className="border-t border-outline-variant/10">
                    <td className="px-3 py-3 whitespace-nowrap text-on-surface-variant">{when(n.at)}</td>
                    <td className="px-3 py-3 whitespace-nowrap">{SOURCE[n.source] || n.source}</td>
                    <td className="px-3 py-3 whitespace-nowrap font-mono text-[12px]">{n.reference}</td>
                    <td className="px-3 py-3 whitespace-nowrap tabular-nums">{n.kesAmount == null ? '—' : formatKES(n.kesAmount)}</td>
                    <td className="px-3 py-3"><Badge of={OUTCOME[n.outcome]} title={n.error} /></td>
                    <td className="px-3 py-3">{n.settlement ? <Badge of={SETTLEMENT[n.settlement.status] || SETTLEMENT.pending} title={n.settlement.error} /> : '—'}</td>
                    <td className="px-3 py-3 whitespace-nowrap">
                      {n.settlement?.stellarTxHash
                        ? <a href={`${EXPLORER_TX_BASE}${n.settlement.stellarTxHash}`} target="_blank" rel="noreferrer" className="font-mono text-emerald-700 underline">{shortHash(n.settlement.stellarTxHash)}</a>
                        : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {data.events.length > 0 && (
            <div className="mt-8">
              <p className="text-[13px] font-bold text-primary mb-2">Recent connection events</p>
              <ul className="space-y-1.5">
                {data.events.map((e) => (
                  <li key={e._id} className="flex gap-4 text-[13px]">
                    <span className="shrink-0 w-32 text-on-surface-variant tabular-nums">{when(e.at)}</span>
                    <span className="text-primary break-words min-w-0">{e.text}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </div>
  )
}
