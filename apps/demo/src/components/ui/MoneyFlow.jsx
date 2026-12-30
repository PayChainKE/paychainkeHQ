import { validators } from '../../utils/validators'
import { ValidatedInput } from '../ValidatedInput'

// Shared pieces of the Send Money and Request Money walkthroughs.

// Same per-transaction limit the Overview "Move Money" menu shows.
export const TRANSACTION_LIMIT_KES = 250000

const inputClass = 'w-full bg-slate-50 border border-slate-200 rounded-2xl py-3.5 px-4 text-base font-bold text-primary outline-none focus:border-emerald-500 focus:bg-white transition-all placeholder:text-slate-300 placeholder:font-medium'
const labelClass = 'block text-[11px] font-black uppercase tracking-widest text-slate-500 mb-2'

/** A labelled, validated input. Change `kind` or `id` to get a fresh field. */
export function FlowField({ id, label, kind, value, onChange, optional = false, error, ...rest }) {
  return (
    <div>
      <label htmlFor={id} className={labelClass}>{label}{optional ? ' (optional)' : '*'}</label>
      <ValidatedInput id={id} kind={kind} value={value} optional={optional} onChange={(e) => onChange(e.target.value)} className={inputClass} {...rest} />
      {error && <p role="alert" className="text-red-600 text-[11px] font-bold mt-1.5 pl-1">{error}</p>}
    </div>
  )
}

export function FlowSelect({ id, label, value, onChange, options, placeholder }) {
  return (
    <div>
      <label htmlFor={id} className={labelClass}>{label}*</label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className={inputClass}>
        <option value="" disabled>{placeholder}</option>
        {options.map((o) => <option key={o} value={o}>{o}</option>)}
      </select>
    </div>
  )
}

/** Label/value rows for the confirm and receipt screens. Rows without a value are skipped. */
export function FlowSummary({ rows }) {
  return (
    <dl className="rounded-2xl border border-emerald-100 bg-[#F0FDF4]/40 divide-y divide-emerald-100 text-left">
      {rows.filter(([, value]) => value).map(([label, value, strong]) => (
        <div key={label} className="flex justify-between items-start gap-6 px-5 py-3.5">
          <dt className="text-[13px] text-slate-500 font-medium shrink-0">{label}</dt>
          <dd className={`text-right break-words min-w-0 tabular-nums text-primary ${strong ? 'text-lg font-headline' : 'text-[13px] font-bold'}`}>{value}</dd>
        </div>
      ))}
    </dl>
  )
}

export function FlowDone({ title, message, children }) {
  return (
    <div className="text-center" role="status">
      <div className="w-16 h-16 bg-emerald-50 text-emerald-600 rounded-full flex items-center justify-center mx-auto mb-5">
        <span className="material-symbols-outlined text-4xl">check_circle</span>
      </div>
      <h3 className="text-2xl font-headline font-bold text-primary mb-2">{title}</h3>
      <p className="text-sm text-on-surface-variant mb-8">{message}</p>
      {children}
    </div>
  )
}

/** '' when the amount is fine or still empty, otherwise what is wrong with it. */
export function amountProblem(amount, { max = TRANSACTION_LIMIT_KES, maxMessage } = {}) {
  if (!amount || !validators.amount(amount).valid) return ''
  if (!/^\d*(\.\d{1,2})?$/.test(amount)) return 'Use at most 2 decimal places.'
  if (Number(amount) > TRANSACTION_LIMIT_KES) return `The limit is Ksh ${TRANSACTION_LIMIT_KES.toLocaleString('en-US')} per transaction.`
  if (Number(amount) > max) return maxMessage
  return ''
}

export const isAmountOk = (amount, opts) => validators.amount(amount).valid && !amountProblem(amount, opts)

export const sampleReference = () => `DEMO${Date.now().toString(36).toUpperCase()}`
