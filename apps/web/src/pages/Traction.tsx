import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
} from 'recharts';
import { Activity, ArrowDownLeft, ArrowUpRight, BadgeCheck, Building2, Globe2, RefreshCw, ShieldCheck, Users } from 'lucide-react';
import Navbar from '@/components/Navbar';
import Footer from '@/components/Footer';
import api from '@/lib/api';

/*
  Traction.tsx — public, live platform metrics.
  Every figure comes from GET /api/public/stats, which aggregates real
  completed transactions since the platform went live. Nothing on this page
  is hard-coded: if the API is down the page says so instead of showing
  placeholder numbers.
*/

type MonthRow = { month: string; volume: number; count: number; activeMerchants: number };
type Stats = {
  currency: string;
  liveSince: string;
  generatedAt: string;
  merchants: { registered: number; verified: number; activeLast30Days: number; stellarWallets: number };
  lifetime: {
    paymentVolume: number; collected: number; paidOut: number; transactions: number;
    customersServed?: number; // absent until the matching backend is deployed
    usdcConversions: number; usdcConverted: number;
  };
  last30Days: { paymentVolume: number; transactions: number; volumeGrowthPct: number | null };
  // Absent until the backend with shadow mode is deployed.
  stellarTestnet?: { paymentsRecorded: number; totalCollections: number; kesValue: number; merchants: number };
  monthly: MonthRow[];
};

const BAR = '#059669'; // emerald-600: >=3:1 against white for non-text marks

const kes = (n: number) => `KES ${n.toLocaleString('en-KE')}`;
const compactKes = (n: number) =>
  `KES ${new Intl.NumberFormat('en-KE', { notation: 'compact', maximumFractionDigits: 1 }).format(n)}`;
const monthLabel = (m: string) =>
  new Date(`${m}-01T00:00:00`).toLocaleDateString('en-KE', { month: 'short', year: '2-digit' });
const fullDate = (iso: string) =>
  new Date(iso).toLocaleDateString('en-KE', { day: 'numeric', month: 'long', year: 'numeric' });

function StatTile({ icon: Icon, label, value, sub }: { icon: React.ElementType; label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <div className="flex items-center gap-2 text-sm font-medium text-slate-500 dark:text-slate-400">
        <Icon className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden />
        {label}
      </div>
      <div className="mt-3 text-3xl font-semibold tracking-tight text-slate-900 tabular-nums dark:text-white">{value}</div>
      {sub && <div className="mt-1 text-sm text-slate-500 dark:text-slate-400">{sub}</div>}
    </div>
  );
}

function ChartCard({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <h3 className="text-base font-semibold text-slate-900 dark:text-white">{title}</h3>
      <p className="mb-4 text-sm text-slate-500 dark:text-slate-400">{subtitle}</p>
      <div className="h-64">{children}</div>
    </div>
  );
}

function ChartTooltip({ active, payload, label, format }: any) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm shadow-md dark:border-slate-700 dark:bg-slate-800">
      <div className="font-medium text-slate-900 dark:text-white">{monthLabel(label)}</div>
      <div className="text-slate-600 tabular-nums dark:text-slate-300">{format(payload[0].value)}</div>
    </div>
  );
}

const axisProps = { tick: { fill: '#64748b', fontSize: 12 }, axisLine: false, tickLine: false } as const;

export default function Traction(): JSX.Element {
  const [stats, setStats] = useState<Stats | null>(null);
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(true);

  const load = () => {
    setLoading(true);
    api.get('/api/public/stats')
      .then((r) => { setStats(r.data); setError(false); })
      .catch(() => setError(true))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    document.title = 'Traction — PayChain live platform metrics';
    load();
    const id = window.setInterval(load, 5 * 60 * 1000);
    return () => window.clearInterval(id);
  }, []);

  const monthly = useMemo(() => stats?.monthly ?? [], [stats]);
  const growth = stats?.last30Days.volumeGrowthPct;
  const hasCustomers = !!stats?.lifetime.customersServed;
  const activeTile = stats && (
    <StatTile icon={BadgeCheck} label="Active merchants (30 days)" value={stats.merchants.activeLast30Days.toLocaleString('en-KE')} sub="Transacted in the last 30 days" />
  );

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950">
      <Navbar />

      <main className="mx-auto max-w-6xl px-4 pb-20 pt-28 sm:px-6">
        {/* Header */}
        <header className="max-w-3xl">
          <div className="inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-300">
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-500 opacity-60 motion-reduce:hidden" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
            </span>
            Live data
          </div>
          <h1 className="mt-4 text-4xl font-semibold tracking-tight text-slate-900 sm:text-5xl dark:text-white">
            PayChain traction
          </h1>
          <p className="mt-4 text-lg text-slate-600 dark:text-slate-300">
            Real, verifiable numbers from the PayChain platform — Kenyan merchants collecting via NCBA virtual
            accounts and M-PESA, and paying out over PesaLink. Updated automatically.
          </p>
          {stats && (
            <p className="mt-3 text-sm text-slate-500 dark:text-slate-400">
              Live since {fullDate(stats.liveSince)} · Last updated{' '}
              {new Date(stats.generatedAt).toLocaleTimeString('en-KE', { hour: '2-digit', minute: '2-digit' })} EAT
            </p>
          )}
        </header>

        {/* States */}
        {loading && !stats && (
          <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-4" aria-busy="true">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="h-32 animate-pulse rounded-2xl bg-slate-200 dark:bg-slate-800" />
            ))}
          </div>
        )}

        {error && !stats && (
          <div className="mt-12 rounded-2xl border border-slate-200 bg-white p-8 text-center dark:border-slate-800 dark:bg-slate-900">
            <p className="text-slate-700 dark:text-slate-200">Live stats are temporarily unavailable.</p>
            <button onClick={load} className="mt-4 inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700">
              <RefreshCw className="h-4 w-4" aria-hidden /> Try again
            </button>
          </div>
        )}

        {stats && (
          <>
            {/* Headline metrics */}
            <section aria-labelledby="headline" className="mt-12">
              <h2 id="headline" className="sr-only">Headline metrics</h2>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <StatTile icon={Activity} label="Payment volume processed" value={compactKes(stats.lifetime.paymentVolume)} sub={kes(stats.lifetime.paymentVolume)} />
                <StatTile icon={ArrowDownLeft} label="Transactions" value={stats.lifetime.transactions.toLocaleString('en-KE')} sub="Completed collections & payouts" />
                <StatTile icon={Building2} label="Registered merchants" value={stats.merchants.registered.toLocaleString('en-KE')} sub={`${stats.merchants.verified.toLocaleString('en-KE')} KYC-verified`} />
                {hasCustomers ? (
                  <StatTile icon={Users} label="Customers served" value={stats.lifetime.customersServed!.toLocaleString('en-KE')} sub="Unique customers who paid a merchant" />
                ) : activeTile}
              </div>
            </section>

            {/* Secondary metrics */}
            <section aria-labelledby="secondary" className="mt-4">
              <h2 id="secondary" className="sr-only">Last 30 days and Stellar</h2>
              <div className={`grid gap-4 sm:grid-cols-2 ${hasCustomers ? 'lg:grid-cols-5' : 'lg:grid-cols-4'}`}>
                {hasCustomers && activeTile}
                <StatTile
                  icon={ArrowUpRight}
                  label="Volume, last 30 days"
                  value={compactKes(stats.last30Days.paymentVolume)}
                  sub={growth == null ? `${stats.last30Days.transactions.toLocaleString('en-KE')} transactions` : `${growth >= 0 ? '+' : ''}${growth}% vs previous 30 days`}
                />
                <StatTile icon={ArrowDownLeft} label="Collected from customers" value={compactKes(stats.lifetime.collected)} sub="NCBA & M-PESA inbound" />
                <StatTile icon={ArrowUpRight} label="Paid out for merchants" value={compactKes(stats.lifetime.paidOut)} sub="PesaLink, B2C & bulk pay" />
                <StatTile icon={Globe2} label="Stellar wallets" value={stats.merchants.stellarWallets.toLocaleString('en-KE')} sub={`${stats.lifetime.usdcConversions.toLocaleString('en-KE')} KES→USDC conversions`} />
              </div>
            </section>

            {/* Real payments also copied to Stellar testnet. Not extra volume. */}
            {!!stats.stellarTestnet?.paymentsRecorded && (
              <section aria-labelledby="stellar" className="mt-12">
                <div className="flex flex-wrap items-center gap-3">
                  <h2 id="stellar" className="text-xl font-semibold text-slate-900 dark:text-white">Also recorded on Stellar</h2>
                  <span className="rounded-full border border-slate-300 px-2.5 py-0.5 text-xs font-medium text-slate-600 dark:border-slate-700 dark:text-slate-300">Testnet</span>
                </div>
                <p className="mt-2 max-w-3xl text-sm text-slate-600 dark:text-slate-300">
                  These are real customer payments, settled in KES and already counted above. Each one also has a
                  matching transaction on the Stellar test network, using test USDC with no cash value.
                </p>
                <div className="mt-4 grid gap-4 sm:grid-cols-3">
                  <StatTile icon={Globe2} label="Payments recorded" value={stats.stellarTestnet.paymentsRecorded.toLocaleString('en-KE')} sub={`of ${stats.stellarTestnet.totalCollections.toLocaleString('en-KE')} customer payments`} />
                  <StatTile icon={Activity} label="KES value of those payments" value={compactKes(stats.stellarTestnet.kesValue)} sub="Included in the volume above" />
                  <StatTile icon={Building2} label="Merchants included" value={stats.stellarTestnet.merchants.toLocaleString('en-KE')} />
                </div>
              </section>
            )}

            {/* Charts */}
            {monthly.length > 0 && (
              <section aria-labelledby="trends" className="mt-12">
                <h2 id="trends" className="text-xl font-semibold text-slate-900 dark:text-white">Monthly trend</h2>
                <div className="mt-4 grid gap-4 lg:grid-cols-2">
                  <ChartCard title="Payment volume" subtitle="KES processed per month">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={monthly} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                        <CartesianGrid vertical={false} stroke="#e2e8f0" strokeOpacity={0.6} />
                        <XAxis dataKey="month" tickFormatter={monthLabel} {...axisProps} />
                        <YAxis width={70} tickFormatter={(v) => new Intl.NumberFormat('en-KE', { notation: 'compact' }).format(v)} {...axisProps} />
                        <Tooltip cursor={{ fill: 'rgba(100,116,139,0.08)' }} content={<ChartTooltip format={kes} />} />
                        <Bar dataKey="volume" fill={BAR} radius={[4, 4, 0, 0]} maxBarSize={48} />
                      </BarChart>
                    </ResponsiveContainer>
                  </ChartCard>
                  <ChartCard title="Active merchants" subtitle="Merchants with at least one completed transaction">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={monthly} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                        <CartesianGrid vertical={false} stroke="#e2e8f0" strokeOpacity={0.6} />
                        <XAxis dataKey="month" tickFormatter={monthLabel} {...axisProps} />
                        <YAxis width={40} allowDecimals={false} {...axisProps} />
                        <Tooltip cursor={{ fill: 'rgba(100,116,139,0.08)' }} content={<ChartTooltip format={(v: number) => `${v} merchants`} />} />
                        <Bar dataKey="activeMerchants" fill={BAR} radius={[4, 4, 0, 0]} maxBarSize={48} />
                      </BarChart>
                    </ResponsiveContainer>
                  </ChartCard>
                </div>

                {/* Table view */}
                <details className="mt-4 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                  <summary className="cursor-pointer text-sm font-medium text-slate-700 dark:text-slate-200">View monthly data as a table</summary>
                  <div className="mt-4 overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-slate-200 text-left text-slate-500 dark:border-slate-700">
                          <th className="py-2 pr-4 font-medium">Month</th>
                          <th className="py-2 pr-4 text-right font-medium">Volume (KES)</th>
                          <th className="py-2 pr-4 text-right font-medium">Transactions</th>
                          <th className="py-2 text-right font-medium">Active merchants</th>
                        </tr>
                      </thead>
                      <tbody className="tabular-nums text-slate-800 dark:text-slate-200">
                        {monthly.map((m) => (
                          <tr key={m.month} className="border-b border-slate-100 last:border-0 dark:border-slate-800">
                            <td className="py-2 pr-4">{monthLabel(m.month)}</td>
                            <td className="py-2 pr-4 text-right">{m.volume.toLocaleString('en-KE')}</td>
                            <td className="py-2 pr-4 text-right">{m.count.toLocaleString('en-KE')}</td>
                            <td className="py-2 text-right">{m.activeMerchants}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </details>
              </section>
            )}

            {/* Methodology */}
            <section aria-labelledby="method" className="mt-12 grid gap-6 rounded-2xl border border-slate-200 bg-white p-8 lg:grid-cols-3 dark:border-slate-800 dark:bg-slate-900">
              <div className="lg:col-span-1">
                <ShieldCheck className="h-6 w-6 text-emerald-600 dark:text-emerald-400" aria-hidden />
                <h2 id="method" className="mt-3 text-xl font-semibold text-slate-900 dark:text-white">How we count</h2>
                <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
                  We'd rather show a smaller number you can trust than a big one you can't.
                </p>
              </div>
              <ul className="space-y-3 text-sm text-slate-600 lg:col-span-2 dark:text-slate-300">
                <li><strong className="text-slate-900 dark:text-white">Only completed money movement.</strong> Pending and failed transactions are excluded.</li>
                <li><strong className="text-slate-900 dark:text-white">No double counting.</strong> Volume is customer collections plus merchant payouts. Internal legs — settlements, FX swaps and top-ups — are not added on top.</li>
                {hasCustomers && (
                  <li><strong className="text-slate-900 dark:text-white">Each customer counts once.</strong> Customers served is the number of different payers, however many times they paid. Payments with no identifiable payer are left out.</li>
                )}
                {!!stats.stellarTestnet?.paymentsRecorded && (
                  <li><strong className="text-slate-900 dark:text-white">Stellar records are copies.</strong> They run on testnet and add nothing to volume or transaction counts.</li>
                )}
                <li><strong className="text-slate-900 dark:text-white">Production only.</strong> Everything before {fullDate(stats.liveSince)} was pre-launch testing and is excluded.</li>
                <li><strong className="text-slate-900 dark:text-white">Anonymised.</strong> Figures are aggregates; no merchant or customer data is published.</li>
              </ul>
            </section>

            <div className="mt-12 flex flex-col items-start justify-between gap-4 rounded-2xl bg-slate-900 p-8 sm:flex-row sm:items-center dark:bg-emerald-950">
              <div>
                <h2 className="text-xl font-semibold text-white">Want to see PayChain in action?</h2>
                <p className="mt-1 text-sm text-slate-300">Partners, investors and grant reviewers — we're happy to walk you through the platform.</p>
              </div>
              <Link to="/book-demo" className="rounded-lg bg-emerald-500 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-600">
                Book a demo
              </Link>
            </div>
          </>
        )}
      </main>

      <Footer />
    </div>
  );
}
