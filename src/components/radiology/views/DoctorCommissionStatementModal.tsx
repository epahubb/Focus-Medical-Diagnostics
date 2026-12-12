import React from 'react';
import { createPortal } from 'react-dom';
import { Printer, X } from 'lucide-react';
import type { Tenant } from '../../../types';

export interface DoctorCommissionStatementRow {
  id: string;
  doctorName: string;
  commission: number;
  total: number;
  referrals?: number;
}

interface Props {
  tenant: Tenant;
  dateFrom: string;
  dateTo: string;
  rows: DoctorCommissionStatementRow[];
  onClose: () => void;
}

const money = (currency: string, value: number) =>
  `${currency} ${Number(value || 0).toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })}`;

const displayDate = (value: string) =>
  value ? new Date(`${value}T00:00:00`).toLocaleDateString() : 'All dates';

/**
 * Simplified doctor-level referral commission statement, modelled on the
 * finance team's monthly printout: doctor, ID, commission and total.
 */
export const DoctorCommissionStatementModal: React.FC<Props> = ({
  tenant,
  dateFrom,
  dateTo,
  rows,
  onClose
}) => {
  const currency = tenant.currency || 'GHS';
  const totalCommission = rows.reduce((sum, row) => sum + row.commission, 0);
  const totalValue = rows.reduce((sum, row) => sum + row.total, 0);

  return createPortal(
    <>
      <style>{`
        @page { size: A4 portrait; margin: 12mm; }
        @media print {
          html, body {
            margin: 0 !important;
            padding: 0 !important;
            background: #ffffff !important;
          }
          body > #root { display: none !important; }
          .doctor-commission-print { display: block !important; }
          .doctor-commission-print .no-print { display: none !important; }
          .doctor-commission-print .print-area {
            box-shadow: none !important;
            border: 0 !important;
            border-radius: 0 !important;
            max-height: none !important;
            overflow: visible !important;
          }
        }
      `}</style>

      <div className="doctor-commission-print fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-950/65 p-3 backdrop-blur-sm print:static print:block print:overflow-visible print:bg-white print:p-0">
        <div className="my-4 w-full max-w-[190mm] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl print:my-0 print:rounded-none print:border-0 print:shadow-none">
          <div className="no-print flex items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-3">
            <div>
              <h2 className="text-sm font-black text-slate-900">Doctor commission statement</h2>
              <p className="text-[11px] font-medium text-slate-500">
                {displayDate(dateFrom)} to {displayDate(dateTo)}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-2 rounded-xl bg-[#1B6FD1] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#155DB3]"
              >
                <Printer className="h-4 w-4" /> Print / Save PDF
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close commission statement"
                className="rounded-xl border border-slate-200 p-2 text-slate-400 hover:bg-slate-50 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="print-area max-h-[calc(100vh-100px)] overflow-auto p-6 print:max-h-none print:overflow-visible print:p-0">
            <header className="flex items-start justify-between gap-4 border-b-2 border-slate-800 pb-3">
              <div>
                <h1 className="text-lg font-black uppercase tracking-tight text-slate-900">
                  Referral Doctors Commission
                </h1>
                <p className="mt-1 text-[11px] font-semibold text-slate-600">{tenant.name}</p>
                <p className="text-[10px] text-slate-500">
                  {tenant.address || ''}
                  {tenant.phone ? ` · ${tenant.phone}` : ''}
                </p>
              </div>
              <div className="text-right text-[10px] text-slate-600">
                <div>
                  From <strong>{displayDate(dateFrom)}</strong>
                </div>
                <div>
                  To <strong>{displayDate(dateTo)}</strong>
                </div>
                <div className="mt-1 font-mono">{tenant.code}</div>
              </div>
            </header>

            <table className="mt-4 w-full border-collapse text-left text-[10px]">
              <thead>
                <tr className="bg-slate-100 text-slate-700">
                  <th className="border border-slate-300 px-2 py-2 font-bold">#</th>
                  <th className="border border-slate-300 px-2 py-2 font-bold">Doctor</th>
                  <th className="border border-slate-300 px-2 py-2 font-bold">ID</th>
                  <th className="border border-slate-300 px-2 py-2 text-right font-bold">
                    Doctor Commission
                  </th>
                  <th className="border border-slate-300 px-2 py-2 text-right font-bold">Total</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row, index) => (
                  <tr key={`${row.id}-${row.doctorName}`} className="even:bg-slate-50">
                    <td className="border border-slate-200 px-2 py-1.5 font-mono">{index + 1}</td>
                    <td className="border border-slate-200 px-2 py-1.5 font-semibold text-slate-900">
                      {row.doctorName}
                    </td>
                    <td className="border border-slate-200 px-2 py-1.5 font-mono text-slate-600">
                      {row.id}
                    </td>
                    <td className="border border-slate-200 px-2 py-1.5 text-right font-mono">
                      {money(currency, row.commission)}
                    </td>
                    <td className="border border-slate-200 px-2 py-1.5 text-right font-mono font-bold">
                      {money(currency, row.total)}
                    </td>
                  </tr>
                ))}
                {rows.length === 0 && (
                  <tr>
                    <td colSpan={5} className="border border-slate-200 px-2 py-8 text-center text-slate-400">
                      No doctor commissions match the selected date range.
                    </td>
                  </tr>
                )}
              </tbody>
              <tfoot>
                <tr className="bg-slate-100 font-bold text-slate-900">
                  <td colSpan={3} className="border border-slate-300 px-2 py-2 text-right">
                    Totals
                  </td>
                  <td className="border border-slate-300 px-2 py-2 text-right font-mono">
                    {money(currency, totalCommission)}
                  </td>
                  <td className="border border-slate-300 px-2 py-2 text-right font-mono">
                    {money(currency, totalValue)}
                  </td>
                </tr>
              </tfoot>
            </table>

            <footer className="mt-4 flex items-center justify-between border-t border-slate-200 pt-2 text-[8px] text-slate-500">
              <span>
                System-generated commission statement · {tenant.name} · System developed by Epahubb
                Consult
              </span>
              <span className="font-mono">{new Date().toLocaleString()}</span>
            </footer>
          </div>
        </div>
      </div>
    </>,
    document.body
  );
};

export default DoctorCommissionStatementModal;
