import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  CreditCard,
  ExternalLink,
  Loader2,
  Lock,
  Smartphone,
  Building,
  X
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { Invoice, PaymentReceipt } from '../../types';
import { formatCurrency } from '../../utils/currency';

interface PaystackCheckoutModalProps {
  open: boolean;
  invoice: Invoice | null;
  payerEmail?: string;
  onClose: () => void;
  onSuccess?: (receipt: PaymentReceipt, updatedInvoice: Invoice) => void;
}

const CHANNELS = [
  { id: 'Paystack Card (Visa / Mastercard)', label: 'Debit / Credit Card', icon: CreditCard },
  { id: 'Paystack MTN Mobile Money', label: 'MTN Mobile Money', icon: Smartphone },
  { id: 'Paystack Telecel Cash', label: 'Telecel / AT Cash', icon: Smartphone },
  { id: 'Paystack Bank Transfer', label: 'Direct Bank Transfer', icon: Building },
  { id: 'Paystack USSD', label: 'USSD (Paystack)', icon: Smartphone }
] as const;

export const PaystackCheckoutModal: React.FC<PaystackCheckoutModalProps> = ({
  open,
  invoice,
  payerEmail,
  onClose,
  onSuccess
}) => {
  const { initializePaystackPayment, verifyPaystackPayment, currentTenant } = useApp();

  const [initializing, setInitializing] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [channel, setChannel] = useState<string>(CHANNELS[0].id);
  const [initData, setInitData] = useState<{
    mode: 'live' | 'sandbox';
    reference: string;
    publicKey: string;
    amount: number;
    currency: string;
    email: string;
    facilityName: string;
    authorizationUrl: string | null;
    gatewayNotice: string;
  } | null>(null);
  const [completedReceipt, setCompletedReceipt] = useState<PaymentReceipt | null>(null);

  useEffect(() => {
    if (!open || !invoice) {
      setInitData(null);
      setCompletedReceipt(null);
      setErrorMsg('');
      return;
    }
    let active = true;
    setInitializing(true);
    setErrorMsg('');
    setCompletedReceipt(null);
    void initializePaystackPayment({
      invoiceId: invoice.id,
      amount: invoice.balance,
      email: payerEmail
    }).then((res) => {
      if (!active) return;
      setInitializing(false);
      if (!res.ok || !res.data) {
        setErrorMsg(res.error || 'Could not initialize Paystack checkout.');
        return;
      }
      setInitData(res.data);
    });
    return () => {
      active = false;
    };
  }, [open, invoice?.id]);

  if (!open || !invoice) return null;

  const handleConfirmPayment = async () => {
    if (!initData) return;
    setVerifying(true);
    setErrorMsg('');
    try {
      const res = await verifyPaystackPayment({
        invoiceId: invoice.id,
        reference: initData.reference,
        amount: initData.amount,
        channel
      });
      if (!res.ok || !res.receipt || !res.invoice) {
        setErrorMsg(res.error || 'Could not verify Paystack payment.');
        return;
      }
      setCompletedReceipt(res.receipt);
      if (onSuccess) {
        onSuccess(res.receipt, res.invoice);
      }
    } finally {
      setVerifying(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/75 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-md w-full overflow-hidden text-xs">
        <div className="px-5 py-4 bg-[#022759] text-white flex items-center justify-between">
          <div>
            <div className="text-[11px] font-mono text-teal-300 uppercase">Paystack Secure Checkout</div>
            <h3 className="text-sm font-bold mt-0.5">
              {initData?.facilityName || 'Diagnostic Facility Settlement'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={verifying}
            className="text-white/70 hover:text-white p-1 rounded-lg cursor-pointer"
            aria-label="Close Paystack modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {initializing && (
            <div className="py-8 flex flex-col items-center justify-center text-slate-500 gap-2">
              <Loader2 className="w-6 h-6 animate-spin text-[#022759]" />
              <span>Initializing facility Paystack transaction...</span>
            </div>
          )}

          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {!initializing && completedReceipt && (
            <div className="space-y-4 text-center py-2">
              <div className="w-12 h-12 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <div>
                <h4 className="text-base font-bold text-[#022759]">Payment Verified &amp; Recorded</h4>
                <p className="text-slate-500 mt-1">
                  Receipt <span className="font-mono font-bold text-[#022759]">{completedReceipt.receiptNumber}</span> issued for invoice {invoice.invoiceNumber}.
                </p>
              </div>
              <div className="p-3 rounded-xl bg-[#F8FAFC] border border-slate-200 text-left space-y-1.5 font-mono text-[11px]">
                <div className="flex justify-between">
                  <span className="text-slate-500">Amount Settled</span>
                  <span className="font-bold text-[#022759] tabular-nums">
                    {formatCurrency(completedReceipt.amount, currentTenant.currency)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Paystack Ref</span>
                  <span className="font-semibold text-slate-800">{completedReceipt.transactionRef}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Channel</span>
                  <span className="text-slate-700">{completedReceipt.momoNetwork || 'Paystack'}</span>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="w-full py-2.5 rounded-xl bg-[#022759] hover:bg-[#03367A] text-white font-bold cursor-pointer"
              >
                Done
              </button>
            </div>
          )}

          {!initializing && !completedReceipt && initData && (
            <>
              <div className="p-4 rounded-xl bg-[#F8FAFC] border border-slate-200 flex items-center justify-between">
                <div>
                  <div className="text-[11px] text-slate-500">Invoice {invoice.invoiceNumber}</div>
                  <div className="font-mono text-[11px] text-slate-500 mt-0.5">
                    Ref: {initData.reference}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-[11px] text-slate-500">Amount Due</div>
                  <div className="text-lg font-extrabold font-mono tabular-nums text-[#022759]">
                    {initData.currency} {initData.amount.toFixed(2)}
                  </div>
                </div>
              </div>

              <div className="space-y-1.5">
                <span className="font-semibold text-slate-700 block">Select Paystack Payment Channel</span>
                <div className="grid grid-cols-1 gap-2">
                  {CHANNELS.map((ch) => {
                    const Icon = ch.icon;
                    const active = channel === ch.id;
                    return (
                      <button
                        key={ch.id}
                        type="button"
                        onClick={() => setChannel(ch.id)}
                        className={`px-3.5 py-2.5 rounded-xl border text-left flex items-center justify-between cursor-pointer transition-colors ${
                          active
                            ? 'border-teal-600 bg-[#F0F7F7] text-[#022759] font-bold'
                            : 'border-slate-200 hover:bg-slate-50 text-slate-700'
                        }`}
                      >
                        <span className="flex items-center gap-2.5">
                          <Icon className="w-4 h-4 text-teal-700" />
                          <span>{ch.label}</span>
                        </span>
                        <span
                          className={`w-3.5 h-3.5 rounded-full border ${
                            active ? 'border-teal-700 bg-teal-600' : 'border-slate-300'
                          }`}
                        />
                      </button>
                    );
                  })}
                </div>
                {channel.includes('USSD') && (
                  <div className="rounded-xl border border-teal-200 bg-teal-50 p-2.5 text-[11px] text-teal-900">
                    USSD is processed by Paystack. Open the secure Paystack checkout below, choose
                    USSD, then dial the code Paystack displays on your phone. The receipt is issued
                    only after Paystack confirms the transaction.
                  </div>
                )}
              </div>

              <div className="text-[11px] text-slate-500 bg-slate-50 border border-slate-200 rounded-xl p-2.5 flex items-start gap-2">
                <Lock className="w-3.5 h-3.5 text-teal-700 shrink-0 mt-0.5" />
                <div>
                  <span className="font-semibold text-slate-700 block">
                    {initData.mode === 'live' ? 'Live Facility Paystack Keys Active' : 'Gateway Verification Ready'}
                  </span>
                  <span>{initData.gatewayNotice}</span>
                </div>
              </div>

              {initData.authorizationUrl && (
                <a
                  href={initData.authorizationUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="w-full py-2 rounded-xl border border-slate-300 hover:bg-slate-50 text-[#022759] font-semibold flex items-center justify-center gap-1.5"
                >
                  <span>Open Hosted Paystack Checkout</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={onClose}
                  disabled={verifying}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-semibold hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleConfirmPayment}
                  disabled={verifying}
                  className="px-5 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-500 disabled:opacity-60 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {verifying ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Verifying...</span>
                    </>
                  ) : (
                    <span>Verify &amp; Complete Payment</span>
                  )}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
