import React, { useMemo } from 'react';
import { FileCheck2, Printer, ShieldCheck, X } from 'lucide-react';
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
  const watermark = statusLabel(invoice.status);
  const paidAmount = type === 'receipt' ? receipt?.amount || 0 : invoice.amountPaid;
  const balance = type === 'receipt' ? invoice.balance : invoice.balance;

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
          #printable-area.print-a5 .a5-page {
            width: 100% !important;
            min-height: 0 !important;
            padding: 0 !important;
          }
          #printable-area.print-a5 .a5-watermark {
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
          }
        }
      `}</style>

      <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-950/80 p-2 backdrop-blur-sm sm:p-4">
        <div className="my-3 w-full max-w-[170mm] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
          <div className="no-print flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 bg-slate-900 px-4 py-3 text-white sm:px-5">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="shrink-0 rounded-lg bg-emerald-500/15 p-2 text-emerald-300">
                <FileCheck2 className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <h2 className="truncate text-sm font-bold">
                  {type === 'receipt' ? 'Payment Receipt' : 'Invoice / Bill'}
                </h2>
                <p className="truncate text-[11px] text-slate-400">
                  {documentNumber} · A5 print format
                </p>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-500"
              >
                <Printer className="h-4 w-4" /> Print A5
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close print preview"
                className="rounded-lg p-2 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
          </div>

          <div
            id="printable-area"
            className="print-a5 a5-page relative mx-auto min-h-[210mm] w-full max-w-[148mm] bg-white px-[8mm] py-[7mm] text-[11px] font-semibold leading-snug text-slate-950"
          >
            <div
              aria-hidden="true"
              className="a5-watermark pointer-events-none absolute inset-0 flex items-center justify-center"
            >
              <span className="rotate-[-28deg] text-[64px] font-black uppercase tracking-[0.14em] text-slate-900 opacity-[0.055]">
                {watermark}
              </span>
            </div>

            {/* Facility letterhead */}
            <header className="relative flex items-start justify-between gap-3 border-b-4 border-slate-900 pb-3">
              <div className="flex min-w-0 items-start gap-2.5">
                {header.logoUrl ? (
                  <img
                    src={header.logoUrl}
                    alt={header.name}
                    referrerPolicy="no-referrer"
                    className="h-14 w-14 shrink-0 rounded-md border-2 border-slate-200 bg-white object-contain p-1"
                  />
                ) : (
                  <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-md bg-slate-900 text-lg font-black text-white">
                    {header.logoText}
                  </div>
                )}
                <div className="min-w-0">
                  <h1 className="text-[17px] font-black uppercase leading-tight tracking-tight text-slate-950">
                    {header.name}
                  </h1>
                  <p className="mt-0.5 text-[9px] font-semibold leading-snug text-slate-700">
                    {header.address}
                    {header.ghanaPostGps ? ` · GPS: ${header.ghanaPostGps}` : ''}
                  </p>
                  <p className="text-[9px] font-semibold text-slate-700">
                    {header.phone} · {header.email}
                  </p>
                  <p className="text-[8px] font-bold uppercase tracking-wide text-slate-500">
                    {header.accreditationNumber}
                  </p>
                </div>
              </div>
              <div className="shrink-0 text-right">
                <div className="inline-block border-2 border-slate-900 px-2 py-1 text-[11px] font-black uppercase tracking-[0.12em]">
                  {type === 'receipt' ? 'Official Receipt' : 'Invoice / Bill'}
                </div>
                <div className="mt-1.5 font-mono text-[13px] font-black">{documentNumber}</div>
                <div className="text-[9px] font-bold text-slate-600">
                  {new Date(issuedAt).toLocaleString()}
                </div>
                <div
                  className={`mt-1 inline-block border px-1.5 py-0.5 text-[8px] font-black uppercase ${
                    invoice.status === 'paid'
                      ? 'border-emerald-700 bg-emerald-50 text-emerald-800'
                      : invoice.status === 'partial'
                      ? 'border-amber-700 bg-amber-50 text-amber-800'
                      : 'border-rose-700 bg-rose-50 text-rose-800'
                  }`}
                >
                  {statusLabel(invoice.status)}
                </div>
              </div>
            </header>

            {/* Patient & payment summary */}
            <section className="relative mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5 border-2 border-slate-900 p-2.5">
              <div>
                <div className="text-[8px] font-black uppercase tracking-wide text-slate-500">Patient</div>
                <div className="text-[12px] font-black text-slate-950">
                  {patient ? `${patient.firstName} ${patient.lastName}` : invoice.patientName}
                </div>
                <div className="font-mono text-[9px] font-bold text-slate-700">
                  MRN {patient?.mrn || '—'} · ID {patient?.publicId || '—'}
                </div>
              </div>
              <div>
                <div className="text-[8px] font-black uppercase tracking-wide text-slate-500">
                  {type === 'receipt' ? 'Receipt details' : 'Invoice details'}
                </div>
                <div className="text-[9px] font-bold text-slate-800">
                  Invoice: <span className="font-mono">{invoice.invoiceNumber}</span>
                </div>
                <div className="text-[9px] font-bold text-slate-800">
                  {type === 'receipt'
                    ? `Method: ${(receipt?.method || 'payment').replace(/_/g, ' ')}`
                    : `Created: ${new Date(invoice.createdAt).toLocaleDateString()}`}
                </div>
                <div className="text-[9px] font-bold text-slate-800">
                  {type === 'receipt'
                    ? `Reference: ${receipt?.transactionRef || '—'}`
                    : `Cashier / desk: ${invoice.payments?.[0]?.cashierName || 'Finance desk'}`}
                </div>
              </div>
            </section>

            {/* Line items */}
            <section className="relative mt-3">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="bg-slate-900 text-white">
                    <th className="px-2 py-1.5 text-[8px] font-black uppercase tracking-wide">Description</th>
                    <th className="px-1.5 py-1.5 text-center text-[8px] font-black uppercase tracking-wide">Qty</th>
                    <th className="px-1.5 py-1.5 text-right text-[8px] font-black uppercase tracking-wide">Unit</th>
                    <th className="px-2 py-1.5 text-right text-[8px] font-black uppercase tracking-wide">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y-2 divide-slate-200 border-b-2 border-slate-900">
                  {invoice.items.map((item, index) => (
                    <tr key={item.id || index}>
                      <td className="px-2 py-1.5 text-[10px] font-bold text-slate-900">
                        {item.description}
                      </td>
                      <td className="px-1.5 py-1.5 text-center font-mono text-[10px] font-bold">
                        {Number(item.quantity || 1)}
                      </td>
                      <td className="px-1.5 py-1.5 text-right font-mono text-[10px] font-semibold">
                        {money(currency, item.unitPrice)}
                      </td>
                      <td className="px-2 py-1.5 text-right font-mono text-[10px] font-black">
                        {money(currency, item.total)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>

            {/* Totals */}
            <section className="relative mt-3 flex justify-end">
              <div className="w-[72mm] border-2 border-slate-900">
                <div className="flex justify-between border-b border-slate-300 px-2 py-1 text-[9px] font-bold">
                  <span>Subtotal</span>
                  <span className="font-mono">{money(currency, invoice.subtotal)}</span>
                </div>
                {invoice.discount > 0 && (
                  <div className="flex justify-between border-b border-slate-300 px-2 py-1 text-[9px] font-bold">
                    <span>Discount</span>
                    <span className="font-mono">-{money(currency, invoice.discount)}</span>
                  </div>
                )}
                {invoice.tax > 0 && (
                  <div className="flex justify-between border-b border-slate-300 px-2 py-1 text-[9px] font-bold">
                    <span>Tax</span>
                    <span className="font-mono">{money(currency, invoice.tax)}</span>
                  </div>
                )}
                <div className="flex items-center justify-between bg-slate-900 px-2 py-2 text-white">
                  <span className="text-[9px] font-black uppercase tracking-wide">Total</span>
                  <span className="font-mono text-[16px] font-black">{money(currency, invoice.total)}</span>
                </div>
                <div className="flex justify-between border-b border-slate-300 px-2 py-1 text-[9px] font-bold">
                  <span>{type === 'receipt' ? 'Amount received' : 'Amount paid'}</span>
                  <span className="font-mono">{money(currency, paidAmount)}</span>
                </div>
                <div className="flex justify-between px-2 py-1 text-[10px] font-black">
                  <span>Balance due</span>
                  <span className="font-mono">{money(currency, balance)}</span>
                </div>
              </div>
            </section>

            {/* Security block */}
            <footer className="relative mt-4 border-t-4 border-slate-900 pt-3">
              <div className="grid grid-cols-[24mm_1fr] gap-3">
                <div>
                  <QrCodeSvg value={verificationUrl} size={82} />
                  <div className="mt-1 text-center text-[7px] font-black uppercase tracking-wide text-slate-600">
                    Scan to verify
                  </div>
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1 text-[8px] font-black uppercase tracking-wide text-slate-700">
                    <ShieldCheck className="h-3 w-3" /> Security &amp; verification
                  </div>
                  <div className="mt-1 break-all font-mono text-[8px] font-bold text-slate-800">
                    Code: {verificationCode}
                  </div>
                  <div className="mt-0.5 break-all font-mono text-[7px] font-semibold text-slate-600">
                    Fingerprint: {fingerprint.slice(0, 48)}
                    {fingerprint.length > 48 ? '…' : ''}
                  </div>
                  <p className="mt-1 text-[7px] font-semibold leading-snug text-slate-600">
                    Scan the QR or enter the code to confirm the amount and status held by the issuing facility.
                    Any alteration, overwriting or photocopy invalidates this document.
                  </p>
                  <div className="mt-3 flex items-end justify-between gap-3">
                    <div className="text-[7px] font-semibold uppercase tracking-wide text-slate-500">
                      Computer-generated document
                    </div>
                    <div className="min-w-[42mm] border-t-2 border-slate-700 pt-1 text-right">
                      <div className="text-[9px] font-black text-slate-900">
                        {type === 'receipt' ? receipt?.cashierName || 'Authorized Officer' : 'Authorized Officer'}
                      </div>
                      <div className="text-[7px] font-bold uppercase tracking-wide text-slate-500">
                        Authorized signature / stamp
                      </div>
                    </div>
                  </div>
                </div>
              </div>
              <div className="mt-2 border-t border-slate-300 pt-1 text-center text-[7px] font-semibold text-slate-500">
                {header.name} · {header.phone} · {header.email} · Keep this document for your records.
              </div>
            </footer>
          </div>
        </div>
      </div>
    </>
  );
};

export default FinancialDocumentPrintModal;
