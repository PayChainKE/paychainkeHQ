import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import MerchantLayout from '../components/layout/MerchantLayout'
import { useNotification } from '../context/NotificationContext'
import { useMerchantAuth } from '../context/MerchantAuthContext'
import StellarConnectPanel from '../components/ui/StellarConnectPanel'
import UsdcRequest from '../components/stellar/UsdcRequest'
import { FlowField, FlowSummary, FlowDone, amountProblem, isAmountOk, sampleReference } from '../components/ui/MoneyFlow'
import { validators } from '../utils/validators'
import { formatKES, formatUSDC } from '../utils/formatCurrency'

const EMPTY_FORM = { phone: '', amount: '', note: '' }

export default function RequestMoney() {
  const navigate = useNavigate()
  const { addNotification } = useNotification()
  const [step, setStep] = useState(1)
  const [selectedOption, setSelectedOption] = useState(null)
  const [form, setForm] = useState(EMPTY_FORM)
  const [receipt, setReceipt] = useState(null)
  const [copied, setCopied] = useState(false)
  const { displayMerchant: account, realMerchant } = useMerchantAuth()
  const [usdcPaid, setUsdcPaid] = useState(false)

  const steps = [
    { id: 1, label: 'Selection' },
    { id: 2, label: 'Payment Details' },
    { id: 3, label: 'Confirm & Request' }
  ]

  const options = [
    {
      id: 'mpesa',
      title: 'Instant M-PESA Prompt',
      description: 'Send prompt to M-PESA phone',
      icon: 'smartphone',
      color: 'bg-[#00351D]',
      textColor: 'text-[#5EFEB3]',
      tag: 'Most Popular'
    },
    {
      id: 'link',
      title: 'Payment Link',
      description: 'Create a shareable payment link',
      icon: 'link',
      color: 'bg-emerald-50',
      textColor: 'text-emerald-700',
      tag: 'Versatile'
    },
    {
      id: 'usdc',
      title: 'Digital Dollars (USDC)',
      description: 'Get paid in stablecoin, straight to your wallet',
      icon: 'currency_exchange',
      color: 'bg-[#0A2540]',
      textColor: 'text-blue-300',
      tag: 'Stellar'
    }
  ]

  const handleSelect = (opt) => {
    setSelectedOption(opt)
    setStep(2)
  }

  const isPrompt = selectedOption?.id === 'mpesa'
  const isUsdc = selectedOption?.id === 'usdc'
  const needsWallet = isUsdc && !realMerchant?.stellarPublicKey
  const money = isUsdc ? formatUSDC : formatKES
  const setField = (key) => (value) => setForm((f) => ({ ...f, [key]: value }))
  const canContinue = !needsWallet && isAmountOk(form.amount) && (!isPrompt || validators.phoneKE(form.phone).valid)
  // Same link format as the payment link on the Wallet page.
  const link = `https://pay.paychain.ke/${account.virtualAccountNumber}/${Number(form.amount)}`

  const summary = [
    ['Request by', selectedOption?.title],
    ['Customer phone', isPrompt && form.phone],
    ['Paid to', account.businessName],
    ['Note', form.note.trim()],
    ['Amount', money(form.amount), true],
  ]

  function handleNext() {
    if (step < 3) return setStep(step + 1)
    setReceipt(sampleReference())
    addNotification({
      type: 'notifications',
      title: 'Request created',
      message: `Request for ${money(form.amount)} created.`,
    })
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(link)
      setCopied(true)
    } catch {
      setCopied(false)
    }
  }

  function startAgain() {
    setReceipt(null)
    setUsdcPaid(false)
    setCopied(false)
    setForm(EMPTY_FORM)
    setSelectedOption(null)
    setStep(1)
  }

  return (
    <MerchantLayout title="Request Money">
      <div className="max-w-4xl mx-auto animate-fade-in-up">
        {/* Back Button */}
        <button 
          onClick={() => step === 1 || receipt ? navigate('/overview') : setStep(step - 1)}
          className="flex items-center gap-2 text-slate-400 hover:text-primary transition-colors mb-6 group"
        >
          <span className="material-symbols-outlined text-lg group-hover:-translate-x-1 transition-transform">arrow_back</span>
          <span className="text-[10px] font-black uppercase tracking-widest">
            {step === 1 || receipt ? 'Back to Dashboard' : 'Previous Step'}
          </span>
        </button>

        {/* Header - Adaptive based on step */}
        <header className="mb-10 text-center lg:text-left">
          <h2 className="font-headline font-bold text-4xl text-primary tracking-tight mb-3">Request Money</h2>
          <p className="text-on-surface-variant font-medium opacity-70 max-w-2xl px-4 lg:px-0 mx-auto lg:mx-0">
            {step === 1 
              ? "Easily request payment from your customers by any of the options below."
              : `Complete your request using the ${selectedOption?.title} option.`}
          </p>
        </header>

        {/* Stepper (Visible after selection) */}
        {step > 1 && (
          <div className="flex items-center justify-between mb-12 px-4 relative max-w-2xl mx-auto lg:mx-0">
            <div className="absolute top-1/2 left-0 w-full h-0.5 bg-emerald-100 -translate-y-1/2 z-0"></div>
            {steps.map((s) => (
              <div key={s.id} className="relative z-10 flex flex-col items-center">
                <div className={`w-10 h-10 rounded-full flex items-center justify-center font-black text-sm border-2 transition-all duration-500 ${step >= s.id ? 'bg-[#00351D] border-[#00351D] text-white' : 'bg-white border-emerald-100 text-emerald-200'}`}>
                  {s.id}
                </div>
                <p className={`mt-3 text-[10px] uppercase tracking-widest font-black transition-colors duration-500 ${step >= s.id ? 'text-primary' : 'text-emerald-200'}`}>{s.label}</p>
              </div>
            ))}
          </div>
        )}

        {/* Main Content Area */}
        {step === 1 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {options.map((opt) => (
              <div
                key={opt.id}
                className="bg-white rounded-[32px] border border-slate-100 p-8 text-left transition-all hover:border-emerald-500 hover:shadow-[0_20px_50px_rgba(0,0,0,0.08)] group relative overflow-hidden"
              >
                {/* Visual Accent */}
                <div className="absolute top-0 right-0 -translate-y-1/2 translate-x-1/2 w-48 h-48 bg-emerald-50 rounded-full opacity-40 blur-3xl group-hover:bg-[#5EFEB3]/20 transition-colors"></div>
                
                <div className="relative z-10 flex flex-col h-full">
                  <div className="flex items-center justify-between mb-8">
                    <div className={`w-14 h-14 rounded-2xl ${opt.color} ${opt.textColor} flex items-center justify-center shadow-lg group-hover:rotate-6 transition-transform`}>
                      <span className="material-symbols-outlined text-2xl">{opt.icon}</span>
                    </div>
                    <span className="text-[9px] font-black uppercase tracking-[0.2em] bg-slate-100 text-slate-500 py-1.5 px-3 rounded-full">
                      {opt.tag}
                    </span>
                  </div>
                  
                  <h3 className="text-2xl font-headline font-bold text-primary mb-2 group-hover:text-emerald-950 transition-colors">
                    {opt.title}
                  </h3>
                  <p className="text-[13px] text-on-surface-variant font-medium opacity-70 mb-8 leading-relaxed">
                    {opt.description}
                  </p>
                  
                  <button 
                    onClick={() => handleSelect(opt)}
                    className="mt-auto py-2.5 px-6 bg-[#5EFEB3] text-[#00351D] rounded-full text-[11px] font-black uppercase tracking-widest self-start hover:brightness-105 hover:scale-105 active:scale-95 transition-all shadow-md group-hover:shadow-emerald-200"
                  >
                    Select Option
                  </button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="bg-white rounded-[32px] border border-slate-200 shadow-2xl p-8 lg:p-12 relative max-w-2xl mx-auto lg:mx-0">
            {needsWallet && (
              <StellarConnectPanel subtitle="Sign in to receive digital dollars in your wallet." />
            )}

            {step === 2 && !needsWallet && (
              <div className="space-y-6">
                <p className="text-sm font-bold text-primary">{selectedOption.title}</p>
                {isPrompt && (
                  <FlowField id="phone" label="Customer phone number" kind="phoneKE" placeholder="0712345678" value={form.phone} onChange={setField('phone')} />
                )}
                <FlowField id="amount" label={`Amount (${isUsdc ? 'USDC' : 'KES'})`} kind="amount" placeholder="0.00" value={form.amount} onChange={setField('amount')} error={amountProblem(form.amount)} />
                <FlowField id="note" label="Note" kind="text" optional maxLength={60} placeholder="What is this for?" value={form.note} onChange={setField('note')} />
              </div>
            )}

            {step === 3 && !receipt && (
              <div className="space-y-5">
                <h3 className="text-xl font-headline font-bold text-primary">Check the details</h3>
                <FlowSummary rows={summary} />
              </div>
            )}

            {receipt && isUsdc && (
              <UsdcRequest amount={form.amount} note={form.note.trim()} reference={receipt} onPaid={() => setUsdcPaid(true)} />
            )}

            {receipt && !isUsdc && (
              <FlowDone
                title={isPrompt ? 'Request created' : 'Payment link created'}
                message={isPrompt ? 'The customer approves the payment with their M-PESA PIN.' : 'Customers open this link to pay.'}
              >
                {!isPrompt && (
                  <div className="flex items-center gap-3 mb-5 p-3 pl-5 rounded-2xl bg-slate-50 border border-slate-200 text-left">
                    <span className="flex-1 min-w-0 break-all text-[13px] font-bold text-primary">{link}</span>
                    <button onClick={copyLink} className="shrink-0 py-2.5 px-4 rounded-xl bg-emerald-50 text-emerald-700 text-[11px] font-black uppercase tracking-widest hover:bg-emerald-100 transition-colors">
                      {copied ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                )}
                <FlowSummary rows={[...summary, ['Reference', receipt]]} />
              </FlowDone>
            )}

            <div className="mt-10 flex gap-4">
              <button
                onClick={() => (receipt ? startAgain() : setStep(step - 1))}
                className="flex-1 py-4 bg-slate-50 rounded-2xl text-[11px] font-black uppercase tracking-widest text-slate-500 hover:bg-slate-100 transition-all border border-slate-100"
              >
                {receipt ? (isUsdc && !usdcPaid ? 'Cancel' : 'New request') : 'Back'}
              </button>
              <button
                onClick={() => (receipt ? navigate('/overview') : handleNext())}
                disabled={!canContinue}
                className={`flex-1 py-4 rounded-2xl text-[11px] font-black uppercase tracking-widest transition-all ${canContinue ? 'bg-[#00351D] text-white hover:brightness-110 shadow-xl' : 'bg-slate-100 text-slate-400 cursor-not-allowed'}`}
              >
                {receipt ? 'Done' : step === 3 ? 'Confirm & Request' : 'Continue'}
              </button>
            </div>
          </div>
        )}

        {/* Footer info/cta */}
        {step === 1 && (
          <div className="mt-16 p-8 rounded-[32px] bg-[#00351D] text-white relative overflow-hidden group">
             <div className="absolute top-0 right-0 w-80 h-80 bg-[#5EFEB3]/10 rounded-full -translate-y-1/2 translate-x-1/2 blur-3xl group-hover:bg-[#5EFEB3]/20 transition-colors"></div>
             <div className="relative z-10 flex flex-col md:flex-row items-center justify-between gap-6 text-center md:text-left">
                <div>
                  <p className="text-[10px] font-black uppercase tracking-widest text-[#5EFEB3] mb-1 opacity-80">Developer Friendly</p>
                  <h4 className="text-2xl font-headline font-bold tracking-tight">Integrate our Request API</h4>
                  <p className="text-emerald-100/60 text-sm mt-1">Automate collections with our REST endpoints.</p>
                </div>
                <button className="py-4 px-10 bg-[#5EFEB3] text-[#00351D] rounded-2xl text-[11px] font-black uppercase tracking-widest hover:brightness-110 hover:scale-105 active:scale-95 transition-all shadow-2xl">
                  View API Docs
                </button>
             </div>
          </div>
        )}
        
        <p className="mt-12 text-center text-[10px] font-bold text-slate-400 uppercase tracking-widest opacity-60">
           Payments handled securely by PayChain Global Network
        </p>
      </div>
    </MerchantLayout>
  )
}
