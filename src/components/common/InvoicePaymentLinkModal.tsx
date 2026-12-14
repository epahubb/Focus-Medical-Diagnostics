import React, { useEffect, useState } from 'react';
import { AlertCircle, Check, Copy, ExternalLink, Link2, Loader2, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { Invoice } from '../../types';

interface InvoicePaymentLinkModalProps {
  open: boolean;
  invoice: Invoice | null;
  onClose: () => void;
}

export const InvoicePaymentLinkModal: React.FC<InvoicePaymentLinkModalProps> = ({
  open,
  invoice,
  onClose
}) => {
  const { createInvoicePaymentLink } = useApp();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [url, setUrl] = useState('');
  const [expiresAt, setExpiresAt] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let active = true;
    if (!open || !invoice) {
      setUrl('');
      setError('');
      setExpiresAt('');
      setCopied(false);
      return;
    }
    setLoading(true);
    setError('');
    setUrl('');
    setCopied(false);
    void createInvoicePaymentLink(invoice.id).then((result) => {
      if (!active) return;
      setLoading(false);
      if (!result.ok || !result.url) {
        setError(result.error || 'The payment link could not be created.');
        return;
      }
      setUrl(result.url);
      setExpiresAt(result.expiresAt || '');
    });
    return () => {
      active = false;
    };
    // The link is created once per opened invoice; context functions may change
    // identity on unrelated state updates.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, invoice?.id]);

  if (!open || !invoice) return null;

  const copy = async () => {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setError('Clipboard access was blocked. Select and copy the link manually.');
    }
  };

  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-900/75 p-4 backdrop-blur-sm">
      <div className="w-full max-w-lg overflow-hidden rounded-2xl border border-slate-200 bg-white text-xs shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50 px-5 py-4">
          <div className="flex items-center gap-2">
            <span className="rounded-lg bg-sky-50 p-2 text-sky-700">
              <Link2 className="h-4 w-4" />
            </span>
            <div>
              <h3 className="text-sm font-bold text-slate-900">Invoice payment link</h3>
              <p className="text-[11px] text-slate-500">{invoice.invoiceNumber}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close payment link"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-3 p-5">
          <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 p-3">
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Balance due</div>
              <div className="font-mono text-base font-extrabold text-slate-900">
                {invoice.status === 'paid' ? 'Paid' : invoice.balance.toFixed(2)}
              </div>
            </div>
            <div className="max-w-[60%] truncate text-right text-[11px] font-semibold text-slate-600">
              {invoice.patientName}
            </div>
          </div>

          {loading && (
            <div className="flex items-center justify-center gap-2 py-8 text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin text-sky-700" /> Creating a secure payment link…
            </div>
          )}

          {error && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-[11px] font-semibold text-rose-800">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> {error}
            </div>
          )}

          {!loading && url && (
            <>
              <label className="block text-[11px] font-semibold text-slate-600">
                Shareable link
                <div className="mt-1 flex items-center gap-2">
                  <input
                    readOnly
                    value={url}
                    onFocus={(event) => event.currentTarget.select()}
                    className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-[10px] text-slate-700"
                  />
                  <button
                    type="button"
                    onClick={() => void copy()}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 font-bold text-slate-700 hover:bg-slate-50"
                  >
                    {copied ? <Check className="h-3.5 w-3.5 text-emerald-700" /> : <Copy className="h-3.5 w-3.5" />}
                    {copied ? 'Copied' : 'Copy'}
                  </button>
                </div>
              </label>
              <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-500">
                <span>
                  {expiresAt
                    ? `Valid until ${new Date(expiresAt).toLocaleDateString()}`
                    : 'Send this link to the client. No login is required.'}
                </span>
                <a
                  href={url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-bold text-sky-700 hover:underline"
                >
                  Open payment page <ExternalLink className="h-3 w-3" />
                </a>
              </div>
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-[10px] leading-relaxed text-emerald-900">
                The client pays through Hubtel Online Checkout. The invoice is updated only after Hubtel
                confirms the payment, and a receipt is issued automatically.
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
