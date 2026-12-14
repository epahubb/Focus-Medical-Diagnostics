import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  CreditCard,
  Loader2,
  Lock,
  Phone,
  Receipt,
  ShieldCheck
} from 'lucide-react';

interface PublicInvoicePaymentPageProps {
  token: string;
}

interface PublicInvoicePayment {
  ok: boolean;
  invoice: {
    id: string;
    invoiceNumber: string;
    patientName: string;
    items: Array<{ description: string; quantity: number; unitPrice?: number; total: number }>;
    subtotal: number;
    discount: number;
    tax: number;
    total: number;
    amountPaid: number;
    balance: number;
    status: 'unpaid' | 'partial' | 'paid';
    createdAt: string;
    payments: Array<{
      receiptNumber: string;
      amount: number;
      method: string;
      paidAt: string;
      transactionRef: string;
    }>;
  };
  tenant: {
    name: string;
    currency: string;
    phone: string;
    email: string;
    address: string;
    logoUrl: string;
  };
  payment: {
    provider: 'hubtel';
    configured: boolean;
  };
  expiresAt: string;
}

const money = (currency: string, amount: number) =>
  `${currency} ${Number(amount || 0).toFixed(2)}`;

/**
 * Public, token-scoped invoice payment page. The token is unguessable and
 * scoped to one invoice; the page never exposes patient contact details and no
 * balance changes until Hubtel confirms the payment.
 */
export const PublicInvoicePaymentPage: React.FC<PublicInvoicePaymentPageProps> = ({ token }) => {
  const [data, setData] = useState<PublicInvoicePayment | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [starting, setStarting] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [verifyMessage, setVerifyMessage] = useState('');
  const [verifiedReceipt, setVerifiedReceipt] = useState<string>('');
  const [reference, setReference] = useState(() => {
    if (typeof window === 'undefined') return '';
    return new URLSearchParams(window.location.search).get('hubtelRef')?.trim() || '';
  });

  const storageKey = `fmdhubtelref:${token}`;

  const loadInvoice = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`/api/public/invoice-payment/${encodeURIComponent(token)}`, {
        headers: { Accept: 'application/json' }
      });
      const json = (await res.json().catch(() => null)) as
        | (PublicInvoicePayment & { error?: string })
        | null;
      if (!res.ok || !json?.ok) {
        setError(json?.error || 'This payment link could not be loaded.');
        setData(null);
        return;
      }
      setData(json);
    } catch {
      setError('Unable to reach the payment service. Check your connection and try again.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void loadInvoice();
  }, [loadInvoice]);

  const verifyPayment = useCallback(
    async (paymentReference: string) => {
      if (!paymentReference) {
        setVerifyMessage('No Hubtel transaction reference was found for this payment.');
        return;
      }
      setVerifying(true);
      setVerifyMessage('');
      try {
        const res = await fetch(
          `/api/public/invoice-payment/${encodeURIComponent(token)}/hubtel/verify`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Requested-With': 'TeapCare-SPA'
            },
            body: JSON.stringify({ reference: paymentReference })
          }
        );
        const json = await res.json().catch(() => null);
        if (!res.ok || !json?.ok) {
          setVerifyMessage(
            (json as { error?: string } | null)?.error ||
              'Hubtel has not confirmed this payment yet. Try again shortly.'
          );
          return;
        }
        const receiptNumber = String((json as { receipt?: { receiptNumber?: string } }).receipt?.receiptNumber || '');
        setVerifiedReceipt(receiptNumber);
        setVerifyMessage('Payment verified. Your receipt has been issued.');
        setReference('');
        try {
          sessionStorage.removeItem(storageKey);
        } catch {
          // Ignore storage failures.
        }
        await loadInvoice();
      } catch {
        setVerifyMessage('Unable to verify the payment right now. Please try again.');
      } finally {
        setVerifying(false);
      }
    },
    [loadInvoice, storageKey, token]
  );

  useEffect(() => {
    if (typeof window === 'undefined' || !data) return;
    const params = new URLSearchParams(window.location.search);
    const fromReturn = params.get('hubtelRef')?.trim() || '';
    const stored = (() => {
      try {
        return sessionStorage.getItem(storageKey) || '';
      } catch {
        return '';
      }
    })();
    const activeReference = fromReturn || reference || stored;
    if (!activeReference) return;
    if (!reference) setReference(activeReference);
    if (fromReturn) {
      const url = new URL(window.location.href);
      url.searchParams.delete('hubtelRef');
      window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
    }
    void verifyPayment(activeReference);
    // Verification is triggered once when the invoice data is available.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data?.invoice.id]);

  const startPayment = async () => {
    setStarting(true);
    setError('');
    try {
      const res = await fetch(
        `/api/public/invoice-payment/${encodeURIComponent(token)}/hubtel/initialize`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'TeapCare-SPA'
          },
          body: JSON.stringify({})
        }
      );
      const json = (await res.json().catch(() => null)) as
        | { ok?: boolean; checkoutUrl?: string; reference?: string; error?: string }
        | null;
      if (!res.ok || !json?.ok || !json.checkoutUrl) {
        setError(json?.error || 'Hubtel checkout could not be started. Please try again.');
        return;
      }
      if (json.reference) {
        setReference(json.reference);
        try {
          sessionStorage.setItem(storageKey, json.reference);
        } catch {
          // Ignore storage failures.
        }
      }
      window.location.assign(json.checkoutUrl);
    } catch {
      setError('Unable to reach the payment service. Please try again.');
    } finally {
      setStarting(false);
    }
  };

  const totalItems = useMemo(
    () => data?.invoice.items.reduce((sum, item) => sum + Number(item.quantity || 0), 0) || 0,
    [data]
  );

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-100 p-4">
        <div className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-white px-6 py-5 text-sm font-semibold text-slate-600 shadow-xl">
          <Loader2 className="h-4 w-4 animate-spin text-emerald-700" /> Loading invoice…
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-100 p-4">
        <div className="w-full max-w-md rounded-2xl border border-rose-200 bg-white p-6 text-center shadow-xl">
          <AlertCircle className="mx-auto h-9 w-9 text-rose-600" />
          <h1 className="mt-3 text-lg font-bold text-slate-900">Payment link unavailable</h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">
            {error || 'This payment link is invalid or has expired.'}
          </p>
          <p className="mt-3 text-xs text-slate-500">
            Ask the facility to send a new payment link or contact them using the details on your invoice.
          </p>
        </div>
      </div>
    );
  }

  const { invoice, tenant, payment } = data;
  const isPaid = invoice.balance <= 0 || invoice.status === 'paid';

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-100 to-slate-200 px-3 py-6 sm:px-5 sm:py-10">
      <div className="mx-auto w-full max-w-3xl space-y-4">
        <div className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-xl">
          <header className="flex flex-col gap-3 border-b-2 border-[#0B2A4A] bg-[#0B2A4A] px-5 py-5 text-white sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 items-center gap-3">
              {tenant.logoUrl ? (
                <img
                  src={tenant.logoUrl}
                  alt={tenant.name}
                  className="h-12 w-12 shrink-0 rounded-xl border border-white/20 bg-white object-contain p-1"
                />
              ) : (
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-white/10 text-lg font-black text-emerald-300">
                  {tenant.name.slice(0, 2).toUpperCase()}
                </div>
              )}
              <div className="min-w-0">
                <h1 className="truncate text-base font-extrabold">{tenant.name}</h1>
                <p className="text-[11px] text-slate-300">Secure invoice payment</p>
              </div>
            </div>
            <div className="flex items-center gap-1.5 rounded-xl border border-emerald-400/30 bg-emerald-500/15 px-3 py-1.5 text-[10px] font-bold uppercase tracking-wide text-emerald-200">
              <ShieldCheck className="h-3.5 w-3.5" /> Hubtel secured
            </div>
          </header>

          <div className="space-y-5 p-5 sm:p-7">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">
                  Invoice
                </div>
                <div className="font-mono text-lg font-extrabold text-slate-900">
                  {invoice.invoiceNumber}
                </div>
                <div className="mt-1 text-xs text-slate-600">
                  Patient: <strong className="text-slate-900">{invoice.patientName}</strong>
                </div>
                <div className="text-[11px] text-slate-500">
                  Issued {new Date(invoice.createdAt).toLocaleString()}
                </div>
              </div>
              <div className="text-left sm:text-right">
                <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">
                  Balance due
                </div>
                <div className="font-mono text-2xl font-extrabold tabular-nums text-[#0B2A4A]">
                  {money(tenant.currency, invoice.balance)}
                </div>
                <div className="text-[11px] text-slate-500">
                  Total {money(tenant.currency, invoice.total)} · Paid{' '}
                  {money(tenant.currency, invoice.amountPaid)}
                </div>
              </div>
            </div>

            <div className="overflow-hidden rounded-2xl border border-slate-200">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-4 py-2.5 font-semibold">Service</th>
                    <th className="px-4 py-2.5 text-center font-semibold">Qty</th>
                    <th className="px-4 py-2.5 text-right font-semibold">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {invoice.items.map((item, index) => (
                    <tr key={`${item.description}-${index}`}>
                      <td className="px-4 py-2.5 font-medium text-slate-800">{item.description}</td>
                      <td className="px-4 py-2.5 text-center font-mono text-slate-600">
                        {Number(item.quantity || 1)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono font-semibold text-slate-900">
                        {money(tenant.currency, Number(item.total || 0))}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="bg-slate-50 font-semibold text-slate-800">
                  <tr>
                    <td className="px-4 py-2" colSpan={2}>
                      Subtotal ({totalItems} item{totalItems === 1 ? '' : 's'})
                    </td>
                    <td className="px-4 py-2 text-right font-mono">
                      {money(tenant.currency, invoice.subtotal)}
                    </td>
                  </tr>
                  {invoice.discount > 0 && (
                    <tr>
                      <td className="px-4 py-2" colSpan={2}>
                        Discount
                      </td>
                      <td className="px-4 py-2 text-right font-mono">
                        -{money(tenant.currency, invoice.discount)}
                      </td>
                    </tr>
                  )}
                  {invoice.tax > 0 && (
                    <tr>
                      <td className="px-4 py-2" colSpan={2}>
                        Tax
                      </td>
                      <td className="px-4 py-2 text-right font-mono">
                        {money(tenant.currency, invoice.tax)}
                      </td>
                    </tr>
                  )}
                </tfoot>
              </table>
            </div>

            {error && (
              <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-800">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> {error}
              </div>
            )}

            {verifyMessage && (
              <div
                className={`flex items-start gap-2 rounded-xl border p-3 text-xs font-semibold ${
                  verifiedReceipt
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                    : 'border-amber-200 bg-amber-50 text-amber-800'
                }`}
              >
                {verifiedReceipt ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                ) : (
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                )}
                <span>
                  {verifyMessage}
                  {verifiedReceipt ? ` Receipt: ${verifiedReceipt}.` : ''}
                </span>
              </div>
            )}

            {isPaid ? (
              <div className="flex items-start gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-900">
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" />
                <div>
                  <div className="text-sm font-bold">Invoice paid in full</div>
                  <p className="mt-0.5 text-xs">
                    No balance remains on this invoice. Keep your receipt for your records.
                  </p>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                {payment.configured ? (
                  <button
                    type="button"
                    onClick={() => void startPayment()}
                    disabled={starting || verifying}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-emerald-700 px-5 py-3.5 text-sm font-bold text-white shadow-lg shadow-emerald-700/20 transition hover:bg-emerald-800 disabled:opacity-60"
                  >
                    {starting ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" /> Opening Hubtel checkout…
                      </>
                    ) : (
                      <>
                        <CreditCard className="h-4 w-4" /> Pay {money(tenant.currency, invoice.balance)} with Hubtel
                      </>
                    )}
                  </button>
                ) : (
                  <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
                    Online payment is not configured for this facility. Please contact the facility using the
                    details below to arrange payment.
                  </div>
                )}

                {reference && !verifiedReceipt && (
                  <button
                    type="button"
                    onClick={() => void verifyPayment(reference)}
                    disabled={verifying}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-2xl border border-slate-300 bg-white px-5 py-3 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                  >
                    {verifying ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" /> Checking payment status…
                      </>
                    ) : (
                      'Check payment status'
                    )}
                  </button>
                )}

                <div className="flex items-start gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-[10px] leading-relaxed text-slate-500">
                  <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-700" />
                  <span>
                    You will be redirected to Hubtel’s secure checkout to pay by mobile money, card or Hubtel
                    wallet. This page updates only after Hubtel confirms the payment.
                  </span>
                </div>
              </div>
            )}

            {invoice.payments.length > 0 && (
              <div className="rounded-2xl border border-slate-200 p-4">
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                  <Receipt className="h-4 w-4 text-slate-500" /> Payment history
                </div>
                <div className="mt-2 divide-y divide-slate-100 text-[11px]">
                  {invoice.payments.map((paymentRow) => (
                    <div key={paymentRow.receiptNumber} className="flex justify-between py-1.5">
                      <span className="font-mono text-slate-600">{paymentRow.receiptNumber}</span>
                      <span className="font-semibold text-slate-900">
                        {money(tenant.currency, paymentRow.amount)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <footer className="border-t border-slate-200 bg-slate-50 px-5 py-4 text-[11px] text-slate-500 sm:px-7">
            <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
              <span>{tenant.address}</span>
              <span className="inline-flex items-center gap-1.5">
                <Phone className="h-3 w-3" /> {tenant.phone} · {tenant.email}
              </span>
            </div>
          </footer>
        </div>

        <p className="text-center text-[10px] text-slate-400">
          Secure payment powered by Hubtel · {tenant.name}
        </p>
      </div>
    </div>
  );
};
