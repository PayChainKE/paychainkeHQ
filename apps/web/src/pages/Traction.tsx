import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
} from 'recharts';
import { ArrowUpRight, RefreshCw } from 'lucide-react';
import Navbar from '@/components/Navbar';
import Footer from '@/components/Footer';
import Seo from '@/components/Seo';
import api from '@/lib/api';

/*
  Traction.tsx — private, live platform metrics. The server only sends the
  figures to someone with the access code (TRACTION_ACCESS_KEY).
  Every figure comes from GET /api/public/stats, which aggregates real
  completed transactions since the platform went live, and is re-read every
  10 seconds. Nothing on this page is hard-coded or simulated: numbers only
  move when a payment happens, and if the API is down the page says so.
*/

const REFRESH_MS = 10 * 1000;
const KEY_STORE = 'traction-access'; // this tab only; forgotten when it closes

type MonthRow = { month: string; volume: number; count: number; activeMerchants: number };
type LedgerRow = { hash: string; kes: number; usdc: number; recordedAt: string };
type Stats = {
  liveSince: string;
  generatedAt: string;
  kesPerUsd?: number; // this and `latest` are absent until the matching backend is deployed
  merchants: { registered: number; verified: number; activeLast30Days: number; stellarWallets: number };
  lifetime: {
    paymentVolume: number; collected: number; paidOut: number; transactions: number;
    customersServed?: number; usdcConversions: number;
  };
  last30Days: { paymentVolume: number; transactions: number; volumeGrowthPct: number | null };
  stellarTestnet?: {
    paymentsRecorded: number; totalCollections: number; kesValue: number; merchants: number; latest?: LedgerRow[];
  };
  monthly: MonthRow[];
};

const INK = 'text-[#0b2a1f] dark:text-white';
const SOFT = 'text-[#52645c] dark:text-slate-400';
const RULE = 'border-[#d9ddd3] dark:border-slate-800';
const LINK = 'font-medium text-emerald-800 underline decoration-emerald-800/30 underline-offset-4 hover:decoration-emerald-800 dark:text-emerald-400';

const num = (n: number) => Math.round(n).toLocaleString('en-KE');
const kes = (n: number) => `KES ${num(n)}`;
const usd = (n: number) => `$${Math.round(n).toLocaleString('en-US')}`;
const compact = (n: number) => new Intl.NumberFormat('en-KE', { notation: 'compact', maximumFractionDigits: 1 }).format(n);
const monthLabel = (m: string) =>
  new Date(`${m}-01T00:00:00`).toLocaleDateString('en-KE', { month: 'short', year: '2-digit' });
const fullDate = (iso: string) =>
  new Date(iso).toLocaleDateString('en-KE', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Africa/Nairobi' });
const clock = (iso: string) =>
  new Date(iso).toLocaleTimeString('en-KE', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false, timeZone: 'Africa/Nairobi' });
const ago = (iso: string, now: number) => {
  const s = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} hr ago`;
  return new Date(iso).toLocaleDateString('en-KE', { day: 'numeric', month: 'short', timeZone: 'Africa/Nairobi' });
};

/** Rolls from the last real value to the new real value when it changes. */
function Figure({ value, format }: { value: number; format: (n: number) => string }) {
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    const start = from.current;
    if (start === value) return;
    if (document.hidden || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      from.current = value;
      setShown(value);
      return;
    }
    const t0 = performance.now();
    let id = 0;
    const step = (t: number) => {
      const p = Math.min(1, Math.max(0, (t - t0) / 900));
      from.current = p === 1 ? value : start + (value - start) * (1 - (1 - p) ** 3);
      setShown(from.current);
      if (p < 1) id = requestAnimationFrame(step);
    };
    id = requestAnimationFrame(step);
    return () => cancelAnimationFrame(id);
  }, [value]);
  return <>{format(shown)}</>;
}

function Stat({ label, value, format = num, note }: { label: string; value: number; format?: (n: number) => string; note?: string }) {
  return (
    <div className={`border-t pt-4 ${RULE}`}>
      <dt className={`text-sm ${SOFT}`}>{label}</dt>
      <dd className={`mt-2 text-3xl font-semibold tracking-tight tabular-nums ${INK}`}><Figure value={value} format={format} /></dd>
      {note && <dd className={`mt-1 text-sm ${SOFT}`}>{note}</dd>}
    </div>
  );
}

type TooltipProps = { active?: boolean; payload?: { value: number }[]; label?: string; format: (n: number) => string };

function ChartTooltip({ active, payload, label, format }: TooltipProps) {
  if (!active || !payload?.length || !label) return null;
  return (
    <div className={`rounded-md border bg-white px-3 py-2 text-sm dark:bg-slate-900 ${RULE}`}>
      <div className={`font-medium ${INK}`}>{monthLabel(label)}</div>
      <div className={`tabular-nums ${SOFT}`}>{format(payload[0].value)}</div>
    </div>
  );
}

function MonthlyChart({ title, data, dataKey, format, tick, yWidth }: {
  title: string; data: MonthRow[]; dataKey: 'volume' | 'activeMerchants'; format: (n: number) => string; tick: (n: number) => string; yWidth: number;
}) {
  const axis = { tick: { fill: '#64748b', fontSize: 12 }, axisLine: false, tickLine: false } as const;
  return (
    <figure>
      <figcaption className={`text-sm font-medium ${INK}`}>{title}</figcaption>
      <div className="mt-4 h-60">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 8, right: 0, left: 0, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke="#94a3b8" strokeOpacity={0.25} />
            <XAxis dataKey="month" tickFormatter={monthLabel} {...axis} />
            <YAxis width={yWidth} allowDecimals={false} tickFormatter={tick} {...axis} />
            <Tooltip cursor={{ fill: 'rgba(100,116,139,0.08)' }} content={<ChartTooltip format={format} />} />
            <Bar dataKey={dataKey} fill="#059669" radius={[3, 3, 0, 0]} maxBarSize={44} isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </figure>
  );
}

function StellarLedger({ data, now }: { data: NonNullable<Stats['stellarTestnet']>; now: number }) {
  const rows = useMemo(() => data.latest ?? [], [data.latest]);
  // Highlight rows that arrive while the page is open, not the first load.
  const seen = useRef<Set<string> | null>(null);
  const isNew = (hash: string) => seen.current !== null && !seen.current.has(hash);
  useEffect(() => { seen.current = new Set([...(seen.current ?? []), ...rows.map((r) => r.hash)]); }, [rows]);

  return (
    <section aria-labelledby="stellar" className="mt-20">
      <div className="grid gap-x-12 gap-y-6 lg:grid-cols-3">
        <div>
          <h2 id="stellar" className={`text-2xl font-semibold tracking-tight ${INK}`}>Payments on Stellar</h2>
          <p className={`mt-3 text-sm leading-relaxed ${SOFT}`}>
            Real customer payments, settled in KES and already counted above. Each has a matching record on the
            Stellar test network, using test USDC with no cash value. Open any hash to check it yourself.
          </p>
          <dl className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-1">
            <Stat label="Payments recorded" value={data.paymentsRecorded} note={`of ${num(data.totalCollections)} customer payments`} />
            <Stat label="Value of those payments" value={data.kesValue} format={kes} note={`${num(data.merchants)} ${data.merchants === 1 ? 'merchant' : 'merchants'}`} />
          </dl>
        </div>

        <div className={`min-w-0 self-start overflow-x-auto rounded-lg border bg-white lg:col-span-2 dark:bg-slate-900 ${RULE}`}>
          {rows.length === 0 ? (
            <p className={`p-8 text-sm ${SOFT}`}>
              No payments listed yet. New ones appear here once Stellar confirms them.
            </p>
          ) : (
            <table className="w-full text-sm">
              <caption className="sr-only">Latest payments recorded on the Stellar test network</caption>
              <thead>
                <tr className={`border-b text-left ${RULE} ${SOFT}`}>
                  <th scope="col" className="px-3 py-3 font-medium sm:px-6">Stellar hash</th>
                  <th scope="col" className="px-3 py-3 text-right font-medium sm:px-6">Amount</th>
                  <th scope="col" className="hidden px-6 py-3 text-right font-medium sm:table-cell">Test USDC</th>
                  <th scope="col" className="px-3 py-3 text-right font-medium sm:px-6">Recorded</th>
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {rows.map((r) => (
                  <tr key={r.hash} className={`border-b last:border-0 ${RULE} ${isNew(r.hash) ? 'motion-safe:animate-in motion-safe:fade-in motion-safe:duration-700' : ''}`}>
                    <td className="px-3 py-3 sm:px-6">
                      <a
                        href={`https://stellar.expert/explorer/testnet/tx/${r.hash}`}
                        target="_blank" rel="noopener noreferrer" title={r.hash}
                        className="inline-flex items-center gap-1 whitespace-nowrap font-[ui-monospace,SFMono-Regular,Menlo,Consolas,monospace] text-xs sm:text-[13px] text-emerald-800 hover:underline dark:text-emerald-400"
                      >
                        {r.hash.slice(0, 6)}…{r.hash.slice(-6)}
                        <ArrowUpRight className="h-3.5 w-3.5" aria-hidden />
                        <span className="sr-only">(opens Stellar Expert)</span>
                      </a>
                    </td>
                    <td className={`whitespace-nowrap px-3 py-3 text-right font-medium sm:px-6 ${INK}`}>KES {r.kes.toLocaleString('en-KE', { maximumFractionDigits: 2 })}</td>
                    <td className={`hidden px-6 py-3 text-right sm:table-cell ${SOFT}`}>{r.usdc.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                    <td className={`whitespace-nowrap px-3 py-3 text-right sm:px-6 ${SOFT}`}>{ago(r.recordedAt, now)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </section>
  );
}

function AccessForm({ rejected, busy, onSubmit }: { rejected: boolean; busy: boolean; onSubmit: (code: string) => void }) {
  const [code, setCode] = useState('');
  return (
    <form className="max-w-sm" onSubmit={(e) => { e.preventDefault(); if (code.trim()) onSubmit(code.trim()); }}>
      <h1 className={`text-3xl font-semibold tracking-tight ${INK}`}>This page is private</h1>
      <label htmlFor="access-code" className={`mt-6 block text-sm ${SOFT}`}>Access code</label>
      <input
        id="access-code" type="password" autoComplete="off" value={code} onChange={(e) => setCode(e.target.value)}
        aria-invalid={rejected} aria-describedby={rejected ? 'access-error' : undefined}
        className={`mt-2 w-full rounded-md border bg-white px-3 py-2.5 outline-none focus:ring-2 focus:ring-emerald-700 dark:bg-slate-900 ${RULE} ${INK}`}
      />
      {rejected && <p id="access-error" role="alert" className="mt-2 text-sm text-red-700 dark:text-red-400">That code didn't work. Check it and try again.</p>}
      <button type="submit" disabled={busy} className="mt-4 rounded-md bg-emerald-800 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-900 disabled:opacity-60">
        {busy ? 'Checking…' : 'Open'}
      </button>
    </form>
  );
}

export default function Traction(): JSX.Element {
  const [stats, setStats] = useState<Stats | null>(null);
  const [error, setError] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [accessKey, setAccessKey] = useState(() => sessionStorage.getItem(KEY_STORE) || '');
  const [rejected, setRejected] = useState(false);
  const busy = useRef(false);

  const load = useCallback(() => {
    if (busy.current || !accessKey) return;
    busy.current = true;
    api.get('/api/public/stats', { timeout: 30000, headers: { Authorization: `Bearer ${accessKey}` } })
      .then((r) => { setStats(r.data); setError(false); sessionStorage.setItem(KEY_STORE, accessKey); })
      .catch((e) => {
        if (e?.response?.status !== 401) { setError(true); return; }
        sessionStorage.removeItem(KEY_STORE);
        setAccessKey(''); setStats(null); setError(false); setRejected(true);
      })
      .finally(() => { busy.current = false; setNow(Date.now()); });
  }, [accessKey]);

  useEffect(() => {
    load();
    // Don't poll from background tabs; catch up when the visitor returns.
    const refresh = window.setInterval(() => { if (!document.hidden) load(); }, REFRESH_MS);
    const tick = window.setInterval(() => { if (!document.hidden) setNow(Date.now()); }, 1000);
    const onShow = () => { if (!document.hidden) load(); };
    document.addEventListener('visibilitychange', onShow);
    return () => {
      window.clearInterval(refresh);
      window.clearInterval(tick);
      document.removeEventListener('visibilitychange', onShow);
    };
  }, [load]);

  const rate = stats?.kesPerUsd;
  const volume = stats?.lifetime.paymentVolume ?? 0;
  const growth = stats?.last30Days.volumeGrowthPct;
  const inUsd = (n: number) => (rate ? `About ${usd(n / rate)}` : undefined);

  return (
    <div className="min-h-screen bg-[#f7f6f1] dark:bg-slate-950">
      <Seo title="Traction | PayChain" description="Private page." path="/traction" noindex />
      <Navbar />

      <main className="mx-auto min-h-[70vh] max-w-6xl px-5 pb-24 pt-28 sm:px-6 sm:pt-32">
        {!stats && !error ? (
          <AccessForm rejected={rejected} busy={!!accessKey} onSubmit={(code) => { setRejected(false); setAccessKey(code); }} />
        ) : (
        <>
        <header className="flex flex-wrap items-end justify-between gap-x-12 gap-y-4">
          <div className="max-w-2xl">
            <h1 className={`text-4xl font-semibold tracking-tight sm:text-5xl ${INK}`}>PayChain traction</h1>
            <p className={`mt-4 text-lg leading-relaxed ${SOFT}`}>
              What Kenyan merchants have collected and paid out through PayChain, counted from completed payments.
            </p>
          </div>
          {stats && (
            <p className={`text-sm tabular-nums ${SOFT}`}>
              {error ? 'Reconnecting. Last updated' : 'Updated'} {clock(stats.generatedAt)} EAT
            </p>
          )}
        </header>

        {error && !stats && (
          <div className={`mt-12 border-y py-10 ${RULE}`}>
            <p className={INK}>Live figures are temporarily unavailable.</p>
            <button onClick={load} className="mt-4 inline-flex items-center gap-2 rounded-md bg-emerald-800 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-900">
              <RefreshCw className="h-4 w-4" aria-hidden /> Try again
            </button>
          </div>
        )}

        {stats && (
          <>
            <section aria-label="Totals since launch" className="mt-12 rounded-lg bg-[#0b2a1f] text-white">
              <div className="p-6 sm:p-10">
                <p className="text-sm text-emerald-100/80">Payment volume processed since {fullDate(stats.liveSince)}</p>
                <p className="mt-3 text-5xl font-semibold tracking-tight tabular-nums sm:text-7xl">
                  {rate ? <Figure value={volume / rate} format={usd} /> : <Figure value={volume} format={kes} />}
                </p>
                {rate && (
                  <p className="mt-3 text-lg tabular-nums text-emerald-100/90">
                    <Figure value={volume} format={kes} />
                    <span className="block text-sm text-emerald-100/70 sm:ml-3 sm:inline">Dollar value estimated at KES {rate} to $1</span>
                  </p>
                )}
              </div>
              <dl className="grid border-t border-white/15 sm:grid-cols-3">
                {[
                  { label: 'Transactions', value: stats.lifetime.transactions, note: 'Completed collections and payouts' },
                  { label: 'Registered merchants', value: stats.merchants.registered, note: `${num(stats.merchants.verified)} verified` },
                  stats.lifetime.customersServed
                    ? { label: 'Customers served', value: stats.lifetime.customersServed, note: 'Each customer counted once' }
                    : { label: 'Active merchants', value: stats.merchants.activeLast30Days, note: 'In the last 30 days' },
                ].map((s) => (
                  <div key={s.label} className="border-b border-white/15 p-6 last:border-0 sm:border-b-0 sm:border-r sm:px-10 sm:py-8">
                    <dt className="text-sm text-emerald-100/80">{s.label}</dt>
                    <dd className="mt-2 text-4xl font-semibold tracking-tight tabular-nums"><Figure value={s.value} format={num} /></dd>
                    <dd className="mt-1 text-sm text-emerald-100/70">{s.note}</dd>
                  </div>
                ))}
              </dl>
            </section>

            <section aria-label="More figures" className="mt-12">
              <dl className="grid gap-x-8 gap-y-10 sm:grid-cols-2 lg:grid-cols-4">
                <Stat label="Collected from customers" value={stats.lifetime.collected} format={kes} note={inUsd(stats.lifetime.collected)} />
                <Stat label="Paid out for merchants" value={stats.lifetime.paidOut} format={kes} note={inUsd(stats.lifetime.paidOut)} />
                <Stat
                  label="Volume, last 30 days" value={stats.last30Days.paymentVolume} format={kes}
                  note={growth == null ? `${num(stats.last30Days.transactions)} transactions` : `${growth >= 0 ? '+' : ''}${growth}% on the previous 30 days`}
                />
                {stats.lifetime.customersServed ? (
                  <Stat label="Active merchants" value={stats.merchants.activeLast30Days} note="Transacted in the last 30 days" />
                ) : (
                  <Stat label="Stellar wallets" value={stats.merchants.stellarWallets} note={`${num(stats.lifetime.usdcConversions)} KES to USDC conversions`} />
                )}
              </dl>
            </section>

            {!!stats.stellarTestnet?.paymentsRecorded && <StellarLedger data={stats.stellarTestnet} now={now} />}

            {stats.monthly.length > 0 && (
              <section aria-labelledby="trends" className="mt-20">
                <h2 id="trends" className={`text-2xl font-semibold tracking-tight ${INK}`}>Month by month</h2>
                <div className="mt-8 grid gap-12 lg:grid-cols-2">
                  <MonthlyChart title="Payment volume (KES)" data={stats.monthly} dataKey="volume" format={kes} tick={compact} yWidth={52} />
                  <MonthlyChart title="Merchants with a completed payment" data={stats.monthly} dataKey="activeMerchants" format={(v) => `${num(v)} ${v === 1 ? 'merchant' : 'merchants'}`} tick={num} yWidth={40} />
                </div>
                <details className={`mt-8 border-y py-4 ${RULE}`}>
                  <summary className={`cursor-pointer text-sm font-medium ${INK}`}>See the monthly figures as a table</summary>
                  <div className="mt-4 overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className={`border-b text-left ${RULE} ${SOFT}`}>
                          <th className="py-2 pr-4 font-medium">Month</th>
                          <th className="py-2 pr-4 text-right font-medium">Volume (KES)</th>
                          <th className="py-2 pr-4 text-right font-medium">Transactions</th>
                          <th className="py-2 text-right font-medium">Active merchants</th>
                        </tr>
                      </thead>
                      <tbody className={`tabular-nums ${INK}`}>
                        {stats.monthly.map((m) => (
                          <tr key={m.month} className={`border-b last:border-0 ${RULE}`}>
                            <td className="py-2 pr-4">{monthLabel(m.month)}</td>
                            <td className="py-2 pr-4 text-right">{num(m.volume)}</td>
                            <td className="py-2 pr-4 text-right">{num(m.count)}</td>
                            <td className="py-2 text-right">{num(m.activeMerchants)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </details>
              </section>
            )}

            <section aria-labelledby="method" className="mt-20 grid gap-x-12 gap-y-6 lg:grid-cols-3">
              <h2 id="method" className={`text-2xl font-semibold tracking-tight ${INK}`}>How we count</h2>
              <ul className={`space-y-4 text-sm leading-relaxed lg:col-span-2 ${SOFT}`}>
                <li><strong className={INK}>Completed payments only.</strong> Pending and failed transactions are left out, and so is everything before {fullDate(stats.liveSince)}, when we were testing.</li>
                <li><strong className={INK}>Nothing counted twice.</strong> Volume is customer collections plus merchant payouts. Settlements, currency swaps and top-ups are not added on top.</li>
                {!!stats.lifetime.customersServed && (
                  <li><strong className={INK}>One customer, one count.</strong> However many times someone pays, they count once. Payments with no identifiable payer are left out.</li>
                )}
                {!!stats.stellarTestnet?.paymentsRecorded && (
                  <li><strong className={INK}>Stellar records are copies.</strong> They run on the test network and add nothing to volume or transaction counts.</li>
                )}
                <li><strong className={INK}>No names.</strong> We never publish who paid or who was paid.{!!stats.stellarTestnet?.paymentsRecorded && ' Stellar records show only the amount, time and wallet addresses.'}</li>
              </ul>
            </section>

            <p className={`mt-20 border-t pt-8 text-lg ${RULE} ${INK}`}>
              Investor, partner or grant reviewer? <Link to="/book-demo" className={LINK}>Book a walk-through</Link> and we'll show you the platform.
            </p>
          </>
        )}
        </>
        )}
      </main>

      <Footer />
    </div>
  );
}
