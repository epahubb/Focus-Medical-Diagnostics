import React, { useMemo } from 'react';
import { FileCheck2, Printer, X } from 'lucide-react';
import type { Invoice, Patient, PaymentReceipt, Tenant } from '../../types';
import { useApp } from '../../context/AppContext';
import { QrCodeSvg } from './QrCodeSvg';
import {
  buildReportVerificationCode,
  buildReportVerificationUrl,
  computeDeterministicHexDigest,
  getFacilityReportHeader
} from '../../utils/reportSecurity';

interface FinancialDocumentPrintModalProps {
  type: 'receipt' | 'invoice';
  tenant: Tenant;
  invoice: Invoice;
  receipt?: PaymentReceipt;
  patient?: Patient;
  onClose: () => void;
}

const money = (currency: string, value: number) =>
  `${currency} ${Number(value || 0).toFixed(2)}`;

const statusLabel = (status: Invoice['status']) => {
  if (status === 'paid') return 'PAID';
  if (status === 'partial') return 'PART PAID';
  return 'UNPAID';
};

const fullName = (patient?: Patient) =>
  patient ? [patient.firstName, patient.middleName, patient.lastName].filter(Boolean).join(' ') : '';

export const FinancialDocumentPrintModal: React.FC<FinancialDocumentPrintModalProps> = ({
  type,
  tenant,
  invoice,
  receipt,
  patient,
  onClose
}) => {
  const { systemBranding } = useApp();

  const header = useMemo(() => {
    const base = getFacilityReportHeader(tenant);
    return {
      ...base,
      logoUrl: base.logoUrl || systemBranding.logoUrl || '',
      logoText: base.logoText && base.logoText !== 'TR' ? base.logoText : 'FM'
    };
  }, [tenant, systemBranding.logoUrl]);

  const currency = tenant.currency || 'GHS';
  const documentNumber =
    type === 'receipt' ? receipt?.receiptNumber || invoice.invoiceNumber : invoice.invoiceNumber;
  const issuedAt = type === 'receipt' ? receipt?.paidAt || invoice.createdAt : invoice.createdAt;
  const verificationCode =
    type === 'receipt'
      ? receipt?.verificationCode ||
        buildReportVerificationCode('RCP', receipt?.receiptNumber || documentNumber, header.code)
      : buildReportVerificationCode('INV', invoice.invoiceNumber, header.code);
  const verificationUrl = buildReportVerificationUrl(verificationCode);
  const fingerprint =
    type === 'receipt'
      ? receipt?.securityHash ||
        computeDeterministicHexDigest(
          `RCP|${tenant.id}|${documentNumber}|${receipt?.amount || 0}|${issuedAt}`
        )
      : computeDeterministicHexDigest(
          `INV|${tenant.id}|${invoice.invoiceNumber}|${invoice.total}|${invoice.amountPaid}|${invoice.createdAt}`
        );
  const status = statusLabel(invoice.status);
  const paidAmount = type === 'receipt' ? receipt?.amount || 0 : invoice.amountPaid;
  const patientName = fullName(patient) || invoice.patientName;
  const paymentMethod = (receipt?.method || 'payment').replace(/_/g, ' ');

  // The QR carries the full document summary so the printed page can stay clean.
  const qrPayload = useMemo(() => {
    const itemLines = invoice.items.slice(0, 6).map((item) => {
      const description = String(item.description || 'Service').slice(0, 28);
      return `- ${description} | x${Number(item.quantity || 1)} | ${money(currency, item.total)}`;
    });
    const extraItems =
      invoice.items.length > 6 ? `- +${invoice.items.length - 6} more item(s)` : '';
    return [
      `${header.name}`.toUpperCase(),
      `${type === 'receipt' ? 'PAYMENT RECEIPT' : 'INVOICE / BILL'} ${documentNumber}`,
      `Invoice: ${invoice.invoiceNumber}`,
      `Date: ${new Date(issuedAt).toLocaleString()}`,
      `Patient: ${patientName}`,
      `MRN: ${patient?.mrn || '—'}`,
      `Patient ID: ${patient?.publicId || '—'}`,
      'Items:',
      ...itemLines,
      extraItems,
      `Total: ${money(currency, invoice.total)}`,
      `Paid: ${money(currency, paidAmount)}`,
      `Balance: ${money(currency, invoice.balance)}`,
      `Status: ${status}`,
      type === 'receipt' ? `Method: ${paymentMethod}` : '',
      `Reference: ${receipt?.transactionRef || invoice.invoiceNumber}`,
      `Verify: ${verificationUrl}`,
      `Code: ${verificationCode}`,
      `Fingerprint: ${fingerprint.slice(0, 32)}`
    ]
      .filter(Boolean)
      .join('\n');
  }, [
    header.name,
    type,
    documentNumber,
    invoice,
    issuedAt,
    patientName,
    patient?.mrn,
    patient?.publicId,
    currency,
    paidAmount,
    status,
    paymentMethod,
    receipt?.transactionRef,
    verificationUrl,
    verificationCode,
    fingerprint
  ]);

  return (
    <>
      <style>{`
        @page { size: A5 portrait; margin: 6mm; }
        @media print {
          #printable-area.print-a5 {
            padding: 0 !important;
            margin: 0 !important;
            width: 100% !important;
            min-height: 0 !important;
            box-shadow: none !important;
            border: 0 !important;
          }
          #printable-area.print-a5 table thead th {
            color: #ffffff !important;
            background-color: #1B6FD1 !important;
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
          }
        }
        #printable-area.print-a5 table thead th {
          color: #ffffff !important;
          background-color: #1B6FD1 !important;
        }
      `}</style>

      <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/60 p-2 backdrop-blur-sm sm:p-4">
        <div className="my-3 w-full max-w-[178mm] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
          <div className="no-print flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-3 sm:px-5">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="shrink-0 rounded-lg bg-blue-50 p-2 text-[#1B6FD1]">
                <FileCheck2 className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <h2 className="truncate text-sm font-bold text-slate-900">
                  {type === 'receipt' ? 'Payment Receipt' : 'Invoice / Bill'}
                </h2>
                <p className="truncate text-[11px] text-slate-500">
                  {documentNumber} · simple A5 layout
                </p>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-2 rounded-lg bg-[#1B6FD1] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#155DB3]"
              >
                <Printer className="h-4 w-4" /> Print A5
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close print preview"
                className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
          </div>

          <div
            id="printable-area"
            className="print-a5 relative mx-auto min-h-[210mm] w-full max-w-[148mm] bg-white px-[8mm] py-[7mm] text-[10px] font-semibold leading-snug text-slate-900"
          >
            {/* Header */}
            <header className="flex items-start justify-between gap-4 border-b-2 border-[#1B6FD1] pb-3">
              <div className="flex min-w-0 items-start gap-2.5">
                {header.logoUrl ? (
                  <img
                    src={header.logoUrl}
                    alt={header.name}
                    referrerPolicy="no-referrer"
                    className="h-14 w-14 shrink-0 object-contain"
                  />
                ) : (
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#1B6FD1] text-lg font-black text-white">
                    {header.logoText}
                  </div>
                )}
                <div className="min-w-0">
                  <h1 className="text-[15px] font-black leading-tight text-slate-900">
                    {header.name}
                  </h1>
                  <p className="mt-0.5 text-[8px] font-semibold text-slate-600">
                    {header.address} · {header.phone}
                  </p>
                </div>
              </div>
              <div className="shrink-0 text-right">
                <h2 className="text-[20px] font-black uppercase leading-none text-[#1B6FD1]">
                  {type === 'receipt' ? 'Receipt' : 'Invoice'}
                </h2>
                <div className="mt-1 font-mono text-[10px] font-black text-slate-900">
                  {documentNumber}
                </div>
                <div className="text-[8px] font-bold text-slate-500">
                  {new Date(issuedAt).toLocaleDateString()} · {status}
                </div>
              </div>
            </header>

            {/* Compact patient summary */}
            <section className="mt-3 grid grid-cols-3 gap-3 rounded-lg bg-slate-50 px-3 py-2">
              <div>
                <div className="text-[7px] font-black uppercase tracking-wide text-slate-400">
                  Patient
                </div>
                <div className="text-[10px] font-black text-slate-900">{patientName}</div>
              </div>
              <div>
                <div className="text-[7px] font-black uppercase tracking-wide text-slate-400">
                  MRN
                </div>
                <div className="font-mono text-[9px] font-bold text-slate-700">
                  {patient?.mrn || '—'}
                </div>
              </div>
              <div className="text-right">
                <div className="text-[7px] font-black uppercase tracking-wide text-slate-400">
                  Phone
                </div>
                <div className="font-mono text-[9px] font-bold text-slate-700">
                  {patient?.phone || '—'}
                </div>
              </div>
            </section>

            {/* Items */}
            <section className="mt-3">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="bg-[#1B6FD1] text-white">
                    <th className="px-2 py-1.5 text-[8px] font-black uppercase tracking-wide text-white">
                      Description
                    </th>
                    <th className="px-2 py-1.5 text-right text-[8px] font-black uppercase tracking-wide text-white">
                      Rate
                    </th>
                    <th className="px-2 py-1.5 text-center text-[8px] font-black uppercase tracking-wide text-white">
                      Qty
                    </th>
                    <th className="px-2 py-1.5 text-right text-[8px] font-black uppercase tracking-wide text-white">
                      Amount
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {invoice.items.map((item, index) => (
                    <tr
                      key={item.id || index}
                      className={index % 2 === 1 ? 'bg-slate-50' : 'bg-white'}
                    >
                      <td className="border-b border-slate-100 px-2 py-2 text-[9px] font-bold text-slate-800">
                        {item.description}
                      </td>
                      <td className="border-b border-slate-100 px-2 py-2 text-right font-mono text-[9px] font-semibold text-slate-700">
                        {money(currency, item.unitPrice)}
                      </td>
                      <td className="border-b border-slate-100 px-2 py-2 text-center font-mono text-[9px] font-semibold text-slate-700">
                        {Number(item.quantity || 1)}
                      </td>
                      <td className="border-b border-slate-100 px-2 py-2 text-right font-mono text-[9px] font-black text-slate-900">
                        {money(currency, item.total)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>

            {/* Totals */}
            <section className="mt-3 flex justify-end">
              <div className="w-[70mm]">
                {(invoice.discount > 0 || invoice.tax > 0) && (
                  <div className="flex justify-between px-2 py-1 text-[8px] font-bold text-slate-600">
                    <span>Subtotal</span>
                    <span className="font-mono">{money(currency, invoice.subtotal)}</span>
                  </div>
                )}
                {invoice.discount > 0 && (
                  <div className="flex justify-between px-2 py-1 text-[8px] font-bold text-slate-600">
                    <span>Discount</span>
                    <span className="font-mono">-{money(currency, invoice.discount)}</span>
                  </div>
                )}
                {invoice.tax > 0 && (
                  <div className="flex justify-between px-2 py-1 text-[8px] font-bold text-slate-600">
                    <span>Tax</span>
                    <span className="font-mono">{money(currency, invoice.tax)}</span>
                  </div>
                )}
                <div className="flex justify-between border-t-2 border-[#1B6FD1] px-2 py-1.5 text-[10px] font-black text-slate-900">
                  <span>Total</span>
                  <span className="font-mono">{money(currency, invoice.total)}</span>
                </div>
                <div className="flex justify-between bg-slate-50 px-2 py-1 text-[8px] font-bold text-slate-700">
                  <span>{type === 'receipt' ? 'Amount received' : 'Amount paid'}</span>
                  <span className="font-mono">{money(currency, paidAmount)}</span>
                </div>
                <div className="flex justify-between bg-slate-100 px-2 py-1.5 text-[10px] font-black text-slate-900">
                  <span>Balance due</span>
                  <span className="font-mono">{money(currency, invoice.balance)}</span>
                </div>
              </div>
            </section>

            {type === 'receipt' && (
              <p className="mt-2 text-[8px] font-semibold text-slate-500">
                Received via {paymentMethod}
                {receipt?.transactionRef ? ` · Reference ${receipt.transactionRef}` : ''}
              </p>
            )}
            {invoice.balance > 0 && (
              <p className="mt-1 text-[8px] font-semibold text-slate-500">
                Balance payable at the facility cashier.
              </p>
            )}

            {/* QR stores the full document summary */}
            <footer className="mt-4 flex items-end justify-between gap-4 border-t border-slate-200 pt-3">
              <div className="flex items-center gap-2.5">
                <QrCodeSvg value={qrPayload} size={108} errorCorrectionLevel="L" />
                <div className="max-w-[52mm]">
                  <div className="text-[8px] font-black uppercase tracking-wide text-slate-700">
                    Scan for full details
                  </div>
                  <p className="mt-0.5 text-[7px] font-semibold leading-snug text-slate-500">
                    Patient, invoice, items, totals, status, verification code and fingerprint are stored in this QR code.
                  </p>
                </div>
              </div>
              <div className="min-w-[42mm] text-right">
                <div className="flex h-8 items-end justify-end">
                  <span className="font-serif text-base italic text-[#1B6FD1]">
                    {type === 'receipt' ? receipt?.cashierName || 'Authorized Officer' : 'Authorized Officer'}
                  </span>
                </div>
                <div className="border-t border-slate-400 pt-1">
                  <div className="text-[8px] font-black text-slate-800">
                    {type === 'receipt' ? receipt?.cashierName || 'Authorized Officer' : 'Authorized Officer'}
                  </div>
                  <div className="text-[7px] font-semibold uppercase tracking-wide text-slate-400">
                    Authorized signature
                  </div>
                </div>
              </div>
            </footer>
          </div>
        </div>
      </div>
    </>
  );
};

export default FinancialDocumentPrintModal;
