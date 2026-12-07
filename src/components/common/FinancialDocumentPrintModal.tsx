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
          #printed-watermark {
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
          {/* Preview toolbar — not printed */}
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
                  {documentNumber} · A5 professional layout
                </p>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-2 rounded-lg bg-[#1B6FD1] px-3.5 py-2 text-xs font-bold text-white hover:bg-blue-600"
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
            className="print-a5 relative mx-auto min-h-[210mm] w-full max-w-[148mm] bg-white px-[7mm] py-[6mm] text-[10px] font-semibold leading-snug text-slate-900"
          >
            {/* Very light status watermark */}
            <div
              id="printed-watermark"
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 flex items-center justify-center"
            >
              <span className="rotate-[-24deg] text-[64px] font-black uppercase tracking-[0.18em] text-slate-900 opacity-[0.035]">
                {status}
              </span>
            </div>

            {/* Letterhead */}
            <header className="relative flex items-start justify-between gap-4 border-b-2 border-[#1B6FD1] pb-3">
              <div className="flex min-w-0 items-start gap-2.5">
                {header.logoUrl ? (
                  <img
                    src={header.logoUrl}
                    alt={header.name}
                    referrerPolicy="no-referrer"
                    className="h-16 w-16 shrink-0 object-contain"
                  />
                ) : (
                  <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-[#1B6FD1] text-xl font-black text-white">
                    {header.logoText}
                  </div>
                )}
                <div className="min-w-0">
                  <h1 className="text-[17px] font-black leading-tight tracking-tight text-slate-900">
                    {header.name}
                  </h1>
                  <p className="mt-0.5 text-[8px] font-semibold leading-snug text-slate-500">
                    {header.tagline}
                  </p>
                  <p className="text-[8px] font-semibold leading-snug text-slate-500">
                    {header.address}
                    {header.ghanaPostGps ? ` · ${header.ghanaPostGps}` : ''}
                  </p>
                  <p className="text-[8px] font-semibold text-slate-500">
                    {header.phone} · {header.email}
                  </p>
                </div>
              </div>

              <div className="shrink-0 text-right">
                <h2 className="text-[19px] font-black uppercase leading-none tracking-tight text-[#1B6FD1]">
                  {type === 'receipt' ? 'Receipt' : 'Invoice'}
                </h2>
                <div className="mt-2 grid grid-cols-[auto_auto] gap-x-3 gap-y-0.5 text-[8px]">
                  <span className="text-right font-semibold text-slate-400">Document no.</span>
                  <span className="text-right font-mono font-black text-slate-900">{documentNumber}</span>
                  <span className="text-right font-semibold text-slate-400">Invoice no.</span>
                  <span className="text-right font-mono font-bold text-slate-800">{invoice.invoiceNumber}</span>
                  <span className="text-right font-semibold text-slate-400">Date</span>
                  <span className="text-right font-bold text-slate-800">
                    {new Date(issuedAt).toLocaleDateString()}
                  </span>
                  <span className="text-right font-semibold text-slate-400">Status</span>
                  <span className="text-right font-black uppercase text-[#1B6FD1]">{status}</span>
                </div>
              </div>
            </header>

            {/* From / Bill to */}
            <section className="relative mt-4 grid grid-cols-2 gap-6">
              <div>
                <div className="text-[8px] font-black uppercase tracking-[0.14em] text-slate-400">
                  From
                </div>
                <div className="mt-1 text-[10px] font-black text-slate-900">{header.name}</div>
                <div className="mt-1 space-y-0.5 text-[8px] font-semibold leading-relaxed text-slate-600">
                  <div>{header.address}</div>
                  <div>{header.phone}</div>
                  <div>{header.email}</div>
                  <div>{header.accreditationNumber}</div>
                </div>
              </div>
              <div className="text-right">
                <div className="text-[8px] font-black uppercase tracking-[0.14em] text-slate-400">
                  Bill to
                </div>
                <div className="mt-1 text-[10px] font-black text-slate-900">{patientName}</div>
                <div className="mt-1 space-y-0.5 text-[8px] font-semibold leading-relaxed text-slate-600">
                  <div>{patient?.phone || 'Phone not recorded'}</div>
                  <div>{patient?.email || 'Email not recorded'}</div>
                  <div>MRN: {patient?.mrn || '—'}</div>
                  <div>Patient ID: {patient?.publicId || '—'}</div>
                </div>
                <div className="mt-2 text-[8px] font-black uppercase tracking-[0.14em] text-slate-400">
                  {type === 'receipt' ? 'Payment' : 'Balance'}
                </div>
                <div className="text-[9px] font-black text-slate-900">
                  {type === 'receipt'
                    ? `${money(currency, paidAmount)} · ${paymentMethod}`
                    : money(currency, invoice.balance)}
                </div>
              </div>
            </section>

            {/* Line items */}
            <section className="relative mt-4">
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
                      <td className="border-b border-slate-100 px-2 py-2 text-right font-mono text-[8px] font-semibold text-slate-700">
                        {money(currency, item.unitPrice)}
                      </td>
                      <td className="border-b border-slate-100 px-2 py-2 text-center font-mono text-[8px] font-semibold text-slate-700">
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

            {/* Payment instructions and totals */}
            <section className="relative mt-4 grid grid-cols-2 gap-6">
              <div>
                <div className="text-[8px] font-black uppercase tracking-[0.14em] text-slate-400">
                  Payment instructions
                </div>
                <div className="mt-1 space-y-1 text-[8px] font-semibold leading-relaxed text-slate-600">
                  <div>Pay at the facility cashier or through the approved mobile-money / Paystack channel.</div>
                  <div>
                    Reference: <span className="font-mono font-bold text-slate-800">{invoice.invoiceNumber}</span>
                  </div>
                  {type === 'receipt' && (
                    <>
                      <div>
                        Receipt: <span className="font-mono font-bold">{receipt?.receiptNumber || documentNumber}</span>
                      </div>
                      <div>
                        Transaction: <span className="font-mono font-bold">{receipt?.transactionRef || '—'}</span>
                      </div>
                    </>
                  )}
                </div>

                <div className="mt-3 text-[8px] font-black uppercase tracking-[0.14em] text-slate-400">
                  Notes
                </div>
                <p className="mt-1 text-[8px] font-semibold leading-relaxed text-slate-600">
                  Thank you for choosing {header.name}. Please keep this document for your records.
                  {invoice.balance > 0
                    ? ' The outstanding balance remains payable at the facility.'
                    : ' This document is settled in full.'}
                </p>
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between px-2 py-1 text-[8px] font-bold text-slate-600">
                  <span>Subtotal</span>
                  <span className="font-mono">{money(currency, invoice.subtotal)}</span>
                </div>
                {invoice.discount > 0 && (
                  <div className="flex items-center justify-between px-2 py-1 text-[8px] font-bold text-slate-600">
                    <span>Discount</span>
                    <span className="font-mono">-{money(currency, invoice.discount)}</span>
                  </div>
                )}
                {invoice.tax > 0 && (
                  <div className="flex items-center justify-between px-2 py-1 text-[8px] font-bold text-slate-600">
                    <span>Tax</span>
                    <span className="font-mono">{money(currency, invoice.tax)}</span>
                  </div>
                )}
                <div className="flex items-center justify-between border-t-2 border-[#1B6FD1] px-2 py-1.5 text-[10px] font-black text-slate-900">
                  <span>Total</span>
                  <span className="font-mono">{money(currency, invoice.total)}</span>
                </div>
                <div className="flex items-center justify-between bg-slate-50 px-2 py-1 text-[8px] font-bold text-slate-700">
                  <span>{type === 'receipt' ? 'Amount received' : 'Amount paid'}</span>
                  <span className="font-mono">{money(currency, paidAmount)}</span>
                </div>
                <div className="flex items-center justify-between bg-slate-100 px-2 py-1.5 text-[10px] font-black text-slate-900">
                  <span>Balance due</span>
                  <span className="font-mono">{money(currency, invoice.balance)}</span>
                </div>
              </div>
            </section>

            {/* Security and signature */}
            <footer className="relative mt-5 border-t border-slate-200 pt-3">
              <div className="flex items-end justify-between gap-4">
                <div className="flex items-start gap-2">
                  <QrCodeSvg value={verificationUrl} size={58} />
                  <div className="max-w-[58mm]">
                    <div className="flex items-center gap-1 text-[7px] font-black uppercase tracking-wide text-slate-500">
                      <ShieldCheck className="h-3 w-3 text-[#1B6FD1]" /> Scan to verify
                    </div>
                    <div className="mt-0.5 break-all font-mono text-[6.5px] font-bold text-slate-700">
                      {verificationCode}
                    </div>
                    <div className="break-all font-mono text-[6px] font-semibold text-slate-400">
                      FP {fingerprint.slice(0, 40)}
                      {fingerprint.length > 40 ? '…' : ''}
                    </div>
                    <p className="mt-0.5 text-[6px] font-semibold leading-snug text-slate-400">
                      Any alteration or photocopy invalidates this document.
                    </p>
                  </div>
                </div>

                <div className="min-w-[42mm] text-right">
                  <div className="flex h-9 items-end justify-end">
                    <span className="font-serif text-lg italic text-[#1B6FD1]">
                      {type === 'receipt' ? receipt?.cashierName || 'Authorized Officer' : 'Authorized Officer'}
                    </span>
                  </div>
                  <div className="border-t border-slate-400 pt-1">
                    <div className="text-[8px] font-black text-slate-800">
                      {type === 'receipt' ? receipt?.cashierName || 'Authorized Officer' : 'Authorized Officer'}
                    </div>
                    <div className="text-[6.5px] font-semibold uppercase tracking-wide text-slate-400">
                      Authorized signature / stamp
                    </div>
                  </div>
                </div>
              </div>

              <div className="mt-2 border-t border-slate-100 pt-1 text-center text-[6.5px] font-semibold text-slate-400">
                {header.name} · {header.phone} · {header.email} · Computer-generated document
              </div>
            </footer>
          </div>
        </div>
      </div>
    </>
  );
};

export default FinancialDocumentPrintModal;
