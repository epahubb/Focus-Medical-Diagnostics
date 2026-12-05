import React, { useMemo, useState } from 'react';
import { AlertTriangle, Loader2, Pencil, Receipt, Save, Trash2, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { Invoice, InvoiceItem, PaymentMethod, PaymentReceipt } from '../../types';

type Mode = 'invoice-edit' | 'invoice-delete' | 'receipt-edit' | 'receipt-delete';

interface Props {
  mode: Mode;
  invoice: Invoice;
  receipt?: PaymentReceipt;
  onClose: () => void;
}

const PAYMENT_LABELS: Record<PaymentMethod, string> = {
  cash: 'Cash counter',
  momo_mtn: 'MTN Mobile Money',
  momo_telecel: 'Telecel Cash',
  card: 'Visa / Mastercard POS',
  paystack: 'Paystack online',
  ussd: 'Paystack USSD',
  bank_transfer: 'Bank transfer / Insurance',
  insurance: 'Insurance / HMO'
};

const PAYMENT_METHODS: PaymentMethod[] = [
  'cash',
  'momo_mtn',
  'momo_telecel',
  'card',
  'bank_transfer',
  'insurance',
  'paystack',
  'ussd'
];

const TITLES: Record<Mode, string> = {
  'invoice-edit': 'Edit invoice or bill',
  'invoice-delete': 'Delete invoice or bill',
  'receipt-edit': 'Edit receipt',
  'receipt-delete': 'Delete receipt'
};

export const FinanceCorrectionModal: React.FC<Props> = ({ mode, invoice, receipt, onClose }) => {
  const {
    currentTenant,
    editInvoiceRecord,
    deleteInvoiceRecord,
    editPaymentReceipt,
    deletePaymentReceipt
  } = useApp();
  const currency = currentTenant.currency;
  const isInvoiceMode = mode === 'invoice-edit' || mode === 'invoice-delete';
  const [items, setItems] = useState<InvoiceItem[]>(invoice.items);
  const [discount, setDiscount] = useState(String(invoice.discount || 0));
  const [tax, setTax] = useState(String(invoice.tax || 0));
  const [amount, setAmount] = useState(String(receipt?.amount ?? ''));
  const [method, setMethod] = useState<PaymentMethod>(receipt?.method || 'cash');
  const [transactionRef, setTransactionRef] = useState(receipt?.transactionRef || '');
  const [momoPhone, setMomoPhone] = useState(receipt?.momoPhoneNumber || '');
  const [momoNetwork, setMomoNetwork] = useState(receipt?.momoNetwork || '');
  const [insuranceProvider, setInsuranceProvider] = useState(receipt?.insuranceProvider || '');
  const [insuranceMember, setInsuranceMember] = useState(receipt?.insuranceMemberNumber || '');
  const [reason, setReason] = useState('');
  const [cascadeReceipts, setCascadeReceipts] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const subtotal = useMemo(
    () =>
      Number(
        items
          .reduce((sum, item) => sum + Number(item.quantity || 0) * Number(item.unitPrice || 0), 0)
          .toFixed(2)
      ),
    [items]
  );
  const total = useMemo(
    () =>
      Number(
        Math.max(0, subtotal - Math.max(0, Number(discount) || 0) + Math.max(0, Number(tax) || 0)).toFixed(2)
      ),
    [subtotal, discount, tax]
  );

  const updateItem = (index: number, patch: Partial<InvoiceItem>) =>
    setItems((current) =>
      current.map((item, itemIndex) => (itemIndex === index ? { ...item, ...patch } : item))
    );

  const addItem = () => {
    const module = invoice.items[0]?.module || 'radiology';
    setItems((current) => [
      ...current,
      {
        id: `item-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        module,
        serviceCode: '',
        description: '',
        quantity: 1,
        unitPrice: 0,
        total: 0,
        referenceId: invoice.id
      }
    ]);
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    if (reason.trim().length < 5) {
      setError('Enter a reason of at least 5 characters.');
      return;
    }
    setBusy(true);
    try {
      if (mode === 'invoice-edit') {
        const cleanedItems = items.filter((item) => item.description.trim());
        if (cleanedItems.length === 0) {
          setError('Add at least one invoice item.');
          return;
        }
        const result = await editInvoiceRecord(
          invoice.id,
          {
            items: cleanedItems.map((item) => ({
              ...item,
              quantity: Math.max(0, Number(item.quantity) || 0),
              unitPrice: Math.max(0, Number(item.unitPrice) || 0),
              total: Number(
                (Math.max(0, Number(item.quantity) || 0) * Math.max(0, Number(item.unitPrice) || 0)).toFixed(2)
              )
            })),
            discount: Math.max(0, Number(discount) || 0),
            tax: Math.max(0, Number(tax) || 0)
          },
          reason.trim()
        );
        if (!result.ok) {
          setError(result.error || 'The invoice could not be updated.');
          return;
        }
        onClose();
        return;
      }

      if (mode === 'invoice-delete') {
        const result = await deleteInvoiceRecord(invoice.id, reason.trim(), {
          cascadeReceipts
        });
        if (!result.ok) {
          setError(result.error || 'The invoice could not be deleted.');
          return;
        }
        onClose();
        return;
      }

      const selectedReceipt = receipt;
      if (!selectedReceipt) {
        setError('Receipt not found.');
        return;
      }

      if (mode === 'receipt-edit') {
        const numericAmount = Number(amount);
        if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
          setError('Enter a positive receipt amount.');
          return;
        }
        const result = await editPaymentReceipt(
          invoice.id,
          selectedReceipt.id,
          {
            amount: numericAmount,
            method,
            transactionRef: transactionRef.trim() || undefined,
            momoPhoneNumber: method.startsWith('momo') ? momoPhone.trim() || undefined : undefined,
            momoNetwork: method.startsWith('momo') ? momoNetwork.trim() || undefined : undefined,
            insuranceProvider:
              method === 'insurance' ? insuranceProvider.trim() || undefined : undefined,
            insuranceMemberNumber:
              method === 'insurance' ? insuranceMember.trim() || undefined : undefined
          },
          reason.trim()
        );
        if (!result.ok) {
          setError(result.error || 'The receipt could not be updated.');
          return;
        }
        onClose();
        return;
      }

      const result = await deletePaymentReceipt(invoice.id, selectedReceipt.id, reason.trim());
      if (!result.ok) {
        setError(result.error || 'The receipt could not be deleted.');
        return;
      }
      onClose();
    } finally {
      setBusy(false);
    }
  };

  const destructive = mode === 'invoice-delete' || mode === 'receipt-delete';
  const receiptCount = (invoice.payments || []).length;

  return (
    <div className="fixed inset-0 z-[60] flex items-start justify-center overflow-y-auto bg-slate-950/70 p-4 backdrop-blur-sm">
      <form
        onSubmit={submit}
        className="my-8 w-full max-w-2xl space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="flex items-center gap-2 text-base font-bold text-slate-900">
              {isInvoiceMode ? (
                <Pencil className="h-4 w-4 text-[#2589FF]" />
              ) : (
                <Receipt className="h-4 w-4 text-[#2589FF]" />
              )}
              {TITLES[mode]}
            </h3>
            <p className="mt-0.5 text-[11px] text-slate-500">
              {isInvoiceMode
                ? `${invoice.invoiceNumber} · ${invoice.patientName}`
                : `${receipt?.receiptNumber || 'Receipt'} · ${invoice.invoiceNumber} · ${invoice.patientName}`}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {error && (
          <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-[11px] font-semibold text-rose-800">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {mode === 'invoice-edit' && (
          <>
            <div className="space-y-2 rounded-xl border border-slate-200 p-3">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wide text-slate-600">
                  Invoice items
                </span>
                <button
                  type="button"
                  onClick={addItem}
                  className="rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1 text-[10px] font-bold text-sky-800 hover:bg-sky-100"
                >
                  Add item
                </button>
              </div>
              <div className="space-y-2">
                {items.map((item, index) => (
                  <div
                    key={item.id}
                    className="grid grid-cols-1 gap-2 rounded-lg border border-slate-100 bg-slate-50/60 p-2 md:grid-cols-[1fr_70px_100px_auto]"
                  >
                    <input
                      value={item.description}
                      onChange={(event) => updateItem(index, { description: event.target.value })}
                      placeholder="Description"
                      className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-[11px] font-semibold"
                    />
                    <input
                      type="number"
                      min={0}
                      step={1}
                      value={item.quantity}
                      onChange={(event) => updateItem(index, { quantity: Number(event.target.value) })}
                      placeholder="Qty"
                      className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-[11px] font-semibold"
                    />
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      value={item.unitPrice}
                      onChange={(event) => updateItem(index, { unitPrice: Number(event.target.value) })}
                      placeholder="Unit price"
                      className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 font-mono text-[11px] font-semibold"
                    />
                    <button
                      type="button"
                      onClick={() => setItems((current) => current.filter((_, i) => i !== index))}
                      className="inline-flex items-center justify-center rounded-lg border border-rose-200 bg-rose-50 px-2 py-1.5 text-rose-700 hover:bg-rose-100"
                      aria-label="Remove invoice item"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <label className="space-y-1 text-[11px] font-semibold text-slate-600">
                Subtotal
                <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs font-bold text-slate-800">
                  {currency} {subtotal.toFixed(2)}
                </div>
              </label>
              <label className="space-y-1 text-[11px] font-semibold text-slate-600">
                Discount
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={discount}
                  onChange={(event) => setDiscount(event.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs font-semibold"
                />
              </label>
              <label className="space-y-1 text-[11px] font-semibold text-slate-600">
                Tax
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={tax}
                  onChange={(event) => setTax(event.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs font-semibold"
                />
              </label>
            </div>
            <div className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-xs">
              <span className="font-semibold text-slate-600">New invoice total</span>
              <span className="font-mono font-bold text-slate-900">
                {currency} {total.toFixed(2)}
              </span>
            </div>
            {receiptCount > 0 && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-[11px] text-amber-900">
                This invoice has {receiptCount} receipt(s). The total cannot be reduced below the amount already
                receipted. Edit or delete receipts first if needed.
              </div>
            )}
            <p className="text-[10px] text-slate-500">
              Laboratory item prices are re-resolved from the active catalogue by the server. Other item prices
              can be corrected here.
            </p>
          </>
        )}

        {mode === 'receipt-edit' && (
          <div className="space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-[11px] font-semibold text-slate-600">
                Amount ({currency})
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={amount}
                  onChange={(event) => setAmount(event.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs font-semibold"
                />
              </label>
              <label className="space-y-1 text-[11px] font-semibold text-slate-600">
                Payment method
                <select
                  value={method}
                  onChange={(event) => setMethod(event.target.value as PaymentMethod)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold"
                >
                  {PAYMENT_METHODS.map((paymentMethod) => (
                    <option key={paymentMethod} value={paymentMethod}>
                      {PAYMENT_LABELS[paymentMethod]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1 text-[11px] font-semibold text-slate-600 sm:col-span-2">
                Transaction reference
                <input
                  value={transactionRef}
                  onChange={(event) => setTransactionRef(event.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs font-semibold"
                />
              </label>
              {method.startsWith('momo') && (
                <>
                  <label className="space-y-1 text-[11px] font-semibold text-slate-600">
                    Mobile money phone
                    <input
                      value={momoPhone}
                      onChange={(event) => setMomoPhone(event.target.value)}
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs font-semibold"
                    />
                  </label>
                  <label className="space-y-1 text-[11px] font-semibold text-slate-600">
                    Network
                    <input
                      value={momoNetwork}
                      onChange={(event) => setMomoNetwork(event.target.value)}
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
                    />
                  </label>
                </>
              )}
              {method === 'insurance' && (
                <>
                  <label className="space-y-1 text-[11px] font-semibold text-slate-600">
                    Insurance provider
                    <input
                      value={insuranceProvider}
                      onChange={(event) => setInsuranceProvider(event.target.value)}
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
                    />
                  </label>
                  <label className="space-y-1 text-[11px] font-semibold text-slate-600">
                    Member number
                    <input
                      value={insuranceMember}
                      onChange={(event) => setInsuranceMember(event.target.value)}
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs font-semibold"
                    />
                  </label>
                </>
              )}
            </div>
            <div className="rounded-xl bg-slate-50 px-3 py-2 text-[11px] text-slate-600">
              Original receipt: {receipt?.receiptNumber} · {currency}{' '}
              {Number(receipt?.amount || 0).toFixed(2)} · {receipt?.method?.replace(/_/g, ' ')}
            </div>
          </div>
        )}

        {destructive && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-[11px] text-rose-900">
            <div className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <div>
                {mode === 'invoice-delete' ? (
                  <>
                    This permanently deletes <strong>{invoice.invoiceNumber}</strong>.
                    {receiptCount > 0 && (
                      <>
                        {' '}It currently has {receiptCount} receipt(s). Those receipts and their ledger entries
                        will also be reversed.
                      </>
                    )}
                  </>
                ) : (
                  <>
                    This permanently deletes receipt <strong>{receipt?.receiptNumber}</strong> and restores the
                    invoice balance.
                  </>
                )}
              </div>
            </div>
          </div>
        )}

        {mode === 'invoice-delete' && receiptCount > 0 && (
          <label className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-[11px] font-semibold text-amber-900">
            <input
              type="checkbox"
              checked={cascadeReceipts}
              onChange={(event) => setCascadeReceipts(event.target.checked)}
              className="mt-0.5"
            />
            <span>
              Also delete the {receiptCount} receipt(s) attached to this invoice and reverse their accounting
              entries.
            </span>
          </label>
        )}

        <label className="block space-y-1 text-[11px] font-semibold text-slate-600">
          Reason for {destructive ? 'deletion' : 'edit'} *
          <textarea
            required
            rows={3}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder="Explain why this financial record is being corrected…"
            className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-medium text-slate-900 placeholder:text-slate-400"
          />
        </label>

        <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy || (mode === 'invoice-delete' && receiptCount > 0 && !cascadeReceipts)}
            className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold text-white disabled:opacity-50 ${
              destructive ? 'bg-rose-700 hover:bg-rose-800' : 'bg-[#2589FF] hover:bg-blue-600'
            }`}
          >
            {busy ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : destructive ? (
              <Trash2 className="h-3.5 w-3.5" />
            ) : (
              <Save className="h-3.5 w-3.5" />
            )}
            {destructive ? 'Delete permanently' : 'Save correction'}
          </button>
        </div>
      </form>
    </div>
  );
};
