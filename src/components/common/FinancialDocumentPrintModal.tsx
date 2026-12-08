import React, { useMemo } from 'react';
import { BadgeCheck, FileCheck2, Printer, ShieldCheck, X } from 'lucide-react';
import type { Invoice, Patient, PaymentReceipt, Tenant } from '../../types';
import { useApp } from '../../context/AppContext';
import { QrCodeSvg } from './QrCodeSvg';
import {
  buildReportVerificationCode,
  buildReportVerificationUrl,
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
  `${currency} ${Number(value || 0).toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })}`;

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
  const status = statusLabel(invoice.status);
  const paidAmount = type === 'receipt' ? receipt?.amount || 0 : invoice.amountPaid;
  const patientName = fullName(patient) || invoice.patientName;
  const paymentMethod = (receipt?.method || 'payment').replace(/_/g, ' ');
  const isPaid = status === 'PAID';
  const qrPayload = verificationUrl;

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

      <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-950/65 p-2 backdrop-blur-sm sm:p-4 print:static print:block print:overflow-visible print:bg-white print:p-0">
        <div className="my-3 w-full max-w-[190mm] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 print:my-0 print:max-w-none print:overflow-visible print:rounded-none print:border-0 print:shadow-none">
          <div className="no-print flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-3 sm:px-5">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="shrink-0 rounded-xl bg-blue-50 p-2 text-[#1B6FD1]">
                <FileCheck2 className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <h2 className="truncate text-sm font-black text-slate-900">
                  {type === 'receipt' ? 'Payment Receipt' : 'Invoice / Bill'}
                </h2>
                <p className="truncate text-[11px] font-medium text-slate-500">
                  {documentNumber} · A5 verified document
                </p>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <span
                className={`hidden items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-black uppercase tracking-wide sm:inline-flex ${
                  isPaid
                    ? 'bg-emerald-50 text-emerald-700'
                    : status === 'PART PAID'
                    ? 'bg-amber-50 text-amber-700'
                    : 'bg-rose-50 text-rose-700'
                }`}
              >
                <BadgeCheck className="h-3 w-3" />
                {status}
              </span>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-2 rounded-xl bg-[#1B6FD1] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#155DB3]"
              >
                <Printer className="h-4 w-4" /> Print A5
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close print preview"
                className="rounded-xl border border-slate-200 p-2 text-slate-400 hover:bg-slate-50 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="max-h-[calc(100vh-120px)] overflow-y-auto bg-slate-100 p-3 sm:p-5 print:max-h-none print:overflow-visible print:bg-white print:p-0">
            <div
              id="printable-area"
              className="print-a5 relative mx-auto min-h-[210mm] w-full max-w-[148mm] rounded-xl bg-white px-[8mm] py-[7mm] text-[10px] font-semibold leading-snug text-slate-900 shadow-xl print:rounded-none print:shadow-none"
            >
              <div className="absolute inset-x-0 top-0 h-1.5 bg-[#1B6FD1]" />

              {/* Header */}
              <header className="flex items-start justify-between gap-4 border-b border-slate-200 pb-3">
                <div className="flex min-w-0 items-start gap-2.5">
                  {header.logoUrl ? (
                    <img
                      src={header.logoUrl}
                      alt={header.name}
                      referrerPolicy="no-referrer"
                      className="h-14 w-14 shrink-0 rounded-xl object-contain"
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
                    <p className="mt-0.5 text-[7px] font-medium text-slate-400">
                      Integrated Diagnostic Services · LIMS &amp; RIS/PACS
                    </p>
                  </div>
                </div>
                <div className="shrink-0 text-right">
                  <h2 className="text-[22px] font-black uppercase leading-none tracking-tight text-[#1B6FD1]">
                    {type === 'receipt' ? 'Receipt' : 'Invoice'}
                  </h2>
                  <div className="mt-1 font-mono text-[10px] font-black text-slate-900">
                    {documentNumber}
                  </div>
                  <div className="mt-0.5 text-[8px] font-bold text-slate-500">
                    {new Date(issuedAt).toLocaleDateString()}
                  </div>
                  <span
                    className={`mt-1 inline-flex rounded-full px-2 py-0.5 text-[7px] font-black uppercase tracking-wide ${
                      isPaid
                        ? 'bg-emerald-100 text-emerald-700'
                        : status === 'PART PAID'
                        ? 'bg-amber-100 text-amber-700'
                        : 'bg-rose-100 text-rose-700'
                    }`}
                  >
                    {status}
                  </span>
                </div>
              </header>

              {/* Patient summary */}
              <section className="mt-3 grid grid-cols-4 gap-2 rounded-xl border border-slate-100 bg-slate-50 px-3 py-2.5">
                <div className="col-span-2">
                  <div className="text-[7px] font-black uppercase tracking-wide text-slate-400">
                    Billed to
                  </div>
                  <div className="text-[10px] font-black text-slate-900">{patientName}</div>
                  <div className="font-mono text-[8px] font-semibold text-slate-500">
                    {patient?.phone || '—'}
                  </div>
                </div>
                <div>
                  <div className="text-[7px] font-black uppercase tracking-wide text-slate-400">MRN</div>
                  <div className="font-mono text-[9px] font-bold text-slate-700">
                    {patient?.mrn || '—'}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-[7px] font-black uppercase tracking-wide text-slate-400">
                    {type === 'receipt' ? 'Received' : 'Issued'}
                  </div>
                  <div className="text-[9px] font-bold text-slate-700">
                    {new Date(issuedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </div>
                </div>
              </section>

              {/* Items */}
              <section className="mt-3">
                <table className="w-full border-collapse text-left">
                  <thead>
                    <tr className="bg-[#1B6FD1] text-white">
                      <th className="rounded-l-md px-2 py-1.5 text-[8px] font-black uppercase tracking-wide text-white">
                        Description
                      </th>
                      <th className="px-2 py-1.5 text-right text-[8px] font-black uppercase tracking-wide text-white">
                        Rate
                      </th>
                      <th className="px-2 py-1.5 text-center text-[8px] font-black uppercase tracking-wide text-white">
                        Qty
                      </th>
                      <th className="rounded-r-md px-2 py-1.5 text-right text-[8px] font-black uppercase tracking-wide text-white">
                        Amount
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {invoice.items.map((item, index) => (
                      <tr key={item.id || index} className={index % 2 === 1 ? 'bg-slate-50/70' : 'bg-white'}>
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

              {/* Totals and payment summary */}
              <section className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-3">
                  <div className="text-[7px] font-black uppercase tracking-wide text-slate-400">
                    Payment details
                  </div>
                  <div className="mt-1.5 space-y-1 text-[8px]">
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500">Channel</span>
                      <span className="font-bold capitalize text-slate-800">{paymentMethod}</span>
                    </div>
                    {receipt?.transactionRef && (
                      <div className="flex justify-between gap-2">
                        <span className="text-slate-500">Reference</span>
                        <span className="truncate font-mono font-bold text-slate-800">
                          {receipt.transactionRef}
                        </span>
                      </div>
                    )}
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500">Cashier / officer</span>
                      <span className="font-bold text-slate-800">
                        {receipt?.cashierName || 'Authorized Officer'}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500">Currency</span>
                      <span className="font-mono font-bold text-slate-800">{currency}</span>
                    </div>
                  </div>
                </div>
                <div className="w-full">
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
                  <div className="flex justify-between rounded-lg border border-slate-200 px-2 py-1.5 text-[10px] font-black text-slate-900">
                    <span>Total</span>
                    <span className="font-mono">{money(currency, invoice.total)}</span>
                  </div>
                  <div className="mt-1 flex justify-between rounded-lg bg-emerald-50 px-2 py-1 text-[8px] font-bold text-emerald-800">
                    <span>{type === 'receipt' ? 'Amount received' : 'Amount paid'}</span>
                    <span className="font-mono">{money(currency, paidAmount)}</span>
                  </div>
                  <div className="mt-1 flex justify-between rounded-lg bg-slate-100 px-2 py-1.5 text-[10px] font-black text-slate-900">
                    <span>Balance due</span>
                    <span className="font-mono">{money(currency, invoice.balance)}</span>
                  </div>
                </div>
              </section>

              {invoice.balance > 0 && (
                <p className="mt-2 rounded-lg bg-amber-50 px-2 py-1 text-[8px] font-semibold text-amber-800">
                  Balance payable at the facility cashier. This document is not a receipt for the outstanding amount.
                </p>
              )}

              {/* Verification */}
              <footer className="mt-4 flex items-end justify-between gap-4 border-t border-slate-200 pt-3">
                <div className="flex items-center gap-2.5 rounded-xl border border-slate-100 bg-white p-2">
                  <QrCodeSvg value={qrPayload} size={62} errorCorrectionLevel="M" />
                  <div className="max-w-[54mm]">
                    <div className="flex items-center gap-1 text-[8px] font-black uppercase tracking-wide text-slate-700">
                      <ShieldCheck className="h-2.5 w-2.5 text-[#1B6FD1]" />
                      Scan to verify
                    </div>
                    <p className="mt-0.5 text-[7px] font-semibold leading-snug text-slate-500">
                      Opens the secure facility verification page and confirms the document, status and
                      amount held on record.
                    </p>
                    <p className="mt-0.5 font-mono text-[6px] font-bold uppercase text-slate-400">
                      {verificationCode}
                    </p>
                  </div>
                </div>
                <div className="min-w-[42mm] text-right">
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

              <p className="mt-3 border-t border-slate-100 pt-2 text-center text-[6.5px] font-medium text-slate-400">
                System-generated document · {header.name} · Keep this {type} for your records.
              </p>
            </div>
          </div>
        </div>
      </div>
    </>
  );
};

export default FinancialDocumentPrintModal;
