import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Loader2, RefreshCw, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { Invoice, PaymentReceipt } from '../../types';

interface ReturnState {
  invoiceId: string;
  reference: string;
}

/**
 * Finishes a Hubtel Online Checkout started from an authenticated workspace.
 * Hubtel returns the browser with `hubtelReturn` and `invoiceId`; the server
 * verifies the transaction before any invoice balance changes.
 */
export const HubtelPaymentReturnVerifier: React.FC = () => {
  const { verifyHubtelPayment, refreshBootstrap, currentTenant } = useApp();
  const [returnState, setReturnState] = useState<ReturnState | null>(null);
  const [status, setStatus] = useState<'verifying' | 'success' | 'error'>('verifying');
  const [message, setMessage] = useState('Verifying your Hubtel payment…');
  const [receipt, setReceipt] = useState<PaymentReceipt | null>(null);
  const [invoice, setInvoice] = useState<Invoice | null>(null);
  const started = useRef(false);

  const runVerification = async (state: ReturnState) => {
    setStatus('verifying');
    setMessage('Verifying your Hubtel payment…');
    const result = await verifyHubtelPayment(state);
    if (!result.ok || !result.invoice || !result.receipt) {
      setStatus('error');
      setMessage(
        result.error ||
          'Hubtel has not confirmed this payment yet. If you completed payment, do not pay again; check the status below.'
      );
      return;
    }
    setStatus('success');
    setReceipt(result.receipt);
    setInvoice(result.invoice);
    setMessage('Payment verified and receipt issued.');
    await refreshBootstrap().catch(() => undefined);
  };

  useEffect(() => {
    if (typeof window === 'undefined' || started.current) return;
    const params = new URLSearchParams(window.location.search);
    const reference = params.get('hubtelReturn')?.trim() || '';
    const invoiceId = params.get('invoiceId')?.trim() || '';
    if (!reference || !invoiceId) return;
    started.current = true;
    const state = { invoiceId, reference };
    setReturnState(state);
    void runVerification(state);
    // The verification is intentionally started once from the return URL.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!returnState) return null;

  const close = () => {
    setReturnState(null);
    if (typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    url.searchParams.delete('hubtelReturn');
    url.searchParams.delete('invoiceId');
    window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
  };

  return (
    <div className="fixed inset-0 z-[95] flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white text-xs shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50 px-5 py-4">
          <h3 className="text-sm font-bold text-slate-900">Hubtel payment</h3>
          <button
            type="button"
            onClick={close}
            aria-label="Close payment result"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="space-y-4 p-5 text-center">
          {status === 'verifying' && (
            <>
              <Loader2 className="mx-auto h-8 w-8 animate-spin text-emerald-700" />
              <p className="text-slate-600">{message}</p>
            </>
          )}
          {status === 'success' && (
            <>
              <CheckCircle2 className="mx-auto h-9 w-9 text-emerald-700" />
              <div>
                <h4 className="text-base font-bold text-slate-900">Payment verified</h4>
                <p className="mt-1 text-slate-500">{message}</p>
              </div>
              {receipt && invoice && (
                <div className="space-y-1.5 rounded-xl border border-slate-200 bg-slate-50 p-3 text-left font-mono text-[11px]">
                  <div className="flex justify-between">
                    <span className="text-slate-500">Receipt</span>
                    <span className="font-bold text-slate-900">{receipt.receiptNumber}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Invoice</span>
                    <span className="font-semibold text-slate-800">{invoice.invoiceNumber}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Amount</span>
                    <span className="font-bold text-slate-900">
                      {currentTenant.currency} {receipt.amount.toFixed(2)}
                    </span>
                  </div>
                </div>
              )}
            </>
          )}
          {status === 'error' && (
            <>
              <AlertCircle className="mx-auto h-9 w-9 text-amber-600" />
              <div>
                <h4 className="text-base font-bold text-slate-900">Payment not confirmed</h4>
                <p className="mt-1 leading-relaxed text-slate-500">{message}</p>
              </div>
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-left text-[10px] leading-relaxed text-amber-900">
                Do not start a second payment. Check the status again first. If it still fails, contact the
                facility with reference <span className="font-mono">{returnState.reference}</span>.
              </div>
              <button
                type="button"
                onClick={() => void runVerification(returnState)}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white py-2.5 font-bold text-slate-700 hover:bg-slate-50"
              >
                <RefreshCw className="h-3.5 w-3.5" /> Check again
              </button>
            </>
          )}
          <button
            type="button"
            onClick={close}
            className="w-full rounded-xl bg-[#0B2A4A] py-2.5 font-bold text-white hover:bg-[#123b66]"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
