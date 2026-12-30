import { useEffect, useRef, useState } from 'react'
import api from '../../api/config'
import { useMerchantAuth } from '../../context/MerchantAuthContext'
import { formatUSDC } from '../../utils/formatCurrency'
import { FlowSummary, FlowDone } from '../ui/MoneyFlow'
import { EXPLORER_TX_BASE, shortHash } from './explorer'

const CHECK_EVERY_MS = 4000
const STOP_AFTER_MS = 15 * 60 * 1000

/**
 * Shows the merchant's Stellar address and QR for one USDC request, and watches
 * the ledger until the customer's payment arrives.
 */
export default function UsdcRequest({ amount, note, reference, onPaid }) {
  const { realMerchant, refreshRealMerchant } = useMerchantAuth()
  const address = realMerchant.stellarPublicKey
  const [details, setDetails] = useState(null)
  const [payment, setPayment] = useState(null)
  const [problem, setProblem] = useState('')
  const [copied, setCopied] = useState(false)
  const paidRef = useRef(onPaid)
  paidRef.current = onPaid

  useEffect(() => {
    const startedAt = Date.now()
    let timer
    let stopped = false
    async function check() {
      try {
        const { data } = await api.post('/api/transactions/sync-wallet')
        if (stopped) return
        setProblem('')
        setDetails(data.usdc)
        // The reference travels with the payment, so another customer's
        // payment can't be mistaken for this one.
        const found = data.payments.find((p) => p.memo === reference && p.amount >= Number(amount))
        if (found) {
          setPayment(found)
          refreshRealMerchant()
          paidRef.current?.(found)
          return
        }
      } catch (err) {
        if (stopped) return
        setProblem(err.response?.data?.error || 'Could not check for the payment. Trying again.')
      }
      if (Date.now() - startedAt < STOP_AFTER_MS) timer = setTimeout(check, CHECK_EVERY_MS)
      else setProblem('Stopped checking after 15 minutes. Start a new request to try again.')
    }
    check()
    return () => { stopped = true; clearTimeout(timer) }
  }, [amount, reference, refreshRealMerchant])

  if (payment) {
    return (
      <FlowDone title="Payment received" message={`${formatUSDC(payment.amount)} is in your wallet.`}>
        <FlowSummary rows={[
          ['From', shortHash(payment.from)],
          ['Note', note],
          ['Reference', reference],
          ['Amount', formatUSDC(payment.amount), true],
        ]} />
        <a href={`${EXPLORER_TX_BASE}${payment.hash}`} target="_blank" rel="noreferrer" className="inline-block mt-5 text-[13px] font-bold text-emerald-700 underline">
          View on StellarExpert
        </a>
      </FlowDone>
    )
  }

  // Standard Stellar payment request (SEP-7), which wallets can scan.
  const payUri = details && `web+stellar:pay?${new URLSearchParams({
    destination: address, amount: String(Number(amount)), asset_code: details.assetCode, asset_issuer: details.assetIssuer,
    memo: reference, memo_type: 'MEMO_TEXT', network_passphrase: details.networkPassphrase,
  }).toString().replace(/\+/g, '%20')}`

  async function copyAddress() {
    try { await navigator.clipboard.writeText(address); setCopied(true) } catch { setCopied(false) }
  }

  return (
    <div className="text-center">
      <h3 className="text-2xl font-headline font-bold text-primary mb-1">{formatUSDC(amount)}</h3>
      <p className="text-sm text-on-surface-variant mb-6">Ask your customer to scan this with their Stellar wallet.</p>
      <div className="w-56 h-56 mx-auto mb-6 rounded-3xl border border-slate-200 p-3 bg-white">
        {payUri && <img src={`https://api.qrserver.com/v1/create-qr-code/?size=440x440&margin=0&color=00351D&data=${encodeURIComponent(payUri)}`} alt="Payment QR code" className="w-full h-full" />}
      </div>
      <div className="flex items-center gap-3 mb-4 p-3 pl-5 rounded-2xl bg-slate-50 border border-slate-200 text-left">
        <span className="flex-1 min-w-0 break-all text-[12px] font-mono text-primary">{address}</span>
        <button type="button" onClick={copyAddress} className="shrink-0 py-2.5 px-4 rounded-xl bg-emerald-50 text-emerald-700 text-[11px] font-black uppercase tracking-widest hover:bg-emerald-100 transition-colors">
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <FlowSummary rows={[['Network', 'Stellar'], ['Memo', reference], ['Note', note]]} />
      <p className="mt-4 text-[12px] text-slate-500">Paying by address? The memo must be included. This is a demo wallet, so don't send real USDC.</p>
      <p role="status" className={`mt-5 inline-flex items-center gap-2 text-[13px] font-bold ${problem ? 'text-amber-700' : 'text-emerald-700'}`}>
        {!problem && <span className="material-symbols-outlined animate-spin text-base">progress_activity</span>}
        {problem || 'Waiting for the payment…'}
      </p>
    </div>
  )
}
