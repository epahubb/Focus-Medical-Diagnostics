import React, { useEffect, useState } from 'react';
import { AlertCircle, CreditCard, ExternalLink, Loader2, Lock, ShieldCheck, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { Invoice } from '../../types';

interface HubtelCheckoutModalProps {
  open: boolean;
  invoice: Invoice | null;
  payerEmail?: string;
  onClose: () => void;
}

/**
 * Creates a Hubtel Online Checkout session and sends the client to Hubtel's
 * hosted payment page. The invoice is only marked paid after the server
 * verifies the payment with Hubtel's Transaction Status API or callback.
 */
export const HubtelCheckoutModal: React.FC<HubtelCheckoutModalProps> = ({
  open,
  invoice,
  payerEmail,
  onClose
}) => {
  const { initializeHubtelPayment, currentTenant } = useApp();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [session, setSession] = useState<{
    reference: string;
    checkoutUrl: string;
    amount: number;
    currency: string;
  } | null>(null);

  useEffect(() => {
    let active = true;
    if (!open || !invoice) {
      setSession(null);
      setError('');
      return;
    }
    setLoading(true);
    setError('');
    setSession(null);
    void initializeHubtelPayment({
      invoiceId: invoice.id,
      amount: invoice.balance,
      email: payerEmail
    }).then((result) => {
      if (!active) return;
      setLoading(false);
      if (!result.ok || !result.data) {
        setError(result.error || 'Hubtel checkout could not be started.');
        return;
      }
      setSession({
        reference: result.data.reference,
        checkoutUrl: result.data.checkoutUrl,
        amount: result.data.amount,
        currency: result.data.currency
      });
    });
    return () => {
      active = false;
    };
  }, [open, invoice?.id]);

  if (!open || !invoice) return null;

  const continueToHubtel = () => {
    if (!session?.checkoutUrl) return;
    window.location.assign(session.checkoutUrl);
  };

  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-900/75 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white text-xs shadow-2xl">
        <div className="flex items-center justify-between bg-[#0B2A4A] px-5 py-4 text-white">
          <div className="flex items-center gap-2.5">
            <span className="rounded-lg bg-emerald-500/20 p-2 text-emerald-300">
              <CreditCard className="h-4 w-4" />
            </span>
            <div>
              <div className="font-mono text-[10px] uppercase tracking-wide text-emerald-300">
                Hubtel Online Checkout
              </div>
              <h3 className="mt-0.5 text-sm font-bold">{currentTenant.name}</h3>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Hubtel checkout"
            className="rounded-lg p-1.5 text-white/70 hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-5">
          {loading && (
            <div className="flex flex-col items-center justify-center gap-2 py-8 text-slate-500">
              <Loader2 className="h-6 w-6 animate-spin text-emerald-700" />
              <span>Creating your secure Hubtel payment session…</span>
            </div>
          )}

          {error && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-rose-800">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {!loading && session && (
            <>
              <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 p-4">
                <div>
                  <div className="text-[11px] text-slate-500">Invoice {invoice.invoiceNumber}</div>
                  <div className="mt-0.5 font-mono text-[10px] text-slate-500">
                    Ref: {session.reference}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-[11px] text-slate-500">Amount due</div>
                  <div className="font-mono text-lg font-extrabold tabular-nums text-[#0B2A4A]">
                    {session.currency} {session.amount.toFixed(2)}
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-[11px] leading-relaxed text-emerald-900">
                <div className="flex items-center gap-1.5 font-bold">
                  <ShieldCheck className="h-4 w-4" /> Secure hosted payment
                </div>
                <p className="mt-1">
                  Continue to Hubtel to pay with mobile money, card or Hubtel wallet. Your receipt is issued
                  only after the payment is verified.
                </p>
              </div>

              <div className="flex items-start gap-2 rounded-xl border border-slate-200 bg-white p-3 text-[10px] text-slate-500">
                <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-700" />
                <span>
                  You will leave this page and return automatically after payment. Keep this invoice number
                  if you need to contact the facility.
                </span>
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-3">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-xl border border-slate-200 px-4 py-2 font-semibold text-slate-600 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={continueToHubtel}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 font-bold text-white hover:bg-emerald-800"
                >
                  Continue to Hubtel <ExternalLink className="h-3.5 w-3.5" />
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
