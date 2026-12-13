import React from 'react';
import { X } from 'lucide-react';
import { PaginatedTableRows } from '../common/TablePagination';

export interface PerformanceDetailRow {
  id: string;
  date: string;
  staffName: string;
  procedure: string;
  module: string;
  patientName: string;
  status: string;
  revenue: number;
  cost: number;
}

interface Props {
  title: string;
  subtitle?: string;
  currency: string;
  rows: PerformanceDetailRow[];
  onClose: () => void;
}

const money = (currency: string, value: number) =>
  `${currency} ${Number(value || 0).toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })}`;

export const PerformanceDetailModal: React.FC<Props> = ({
  title,
  subtitle,
  currency,
  rows,
  onClose
}) => {
  const totalRevenue = rows.reduce((sum, row) => sum + row.revenue, 0);
  const totalCost = rows.reduce((sum, row) => sum + row.cost, 0);

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-950/65 p-4 backdrop-blur-sm">
      <div className="my-8 w-full max-w-5xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 p-5">
          <div>
            <h3 className="text-base font-bold text-slate-900">{title}</h3>
            {subtitle && <p className="mt-0.5 text-[11px] text-slate-500">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close performance details"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[65vh] overflow-auto">
          <table className="w-full min-w-[860px] text-left text-xs">
            <thead className="sticky top-0 bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3 font-bold">Date</th>
                <th className="px-4 py-3 font-bold">Staff</th>
                <th className="px-4 py-3 font-bold">Procedure</th>
                <th className="px-4 py-3 font-bold">Patient</th>
                <th className="px-4 py-3 font-bold">Module</th>
                <th className="px-4 py-3 font-bold">Status</th>
                <th className="px-4 py-3 text-right font-bold">Income</th>
                <th className="px-4 py-3 text-right font-bold">Staff cost</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              <PaginatedTableRows
                items={rows}
                colSpan={8}
                renderRow={(row) => (
                <tr key={row.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-2.5 font-mono text-[10px] text-slate-500">
                    {new Date(row.date).toLocaleString()}
                  </td>
                  <td className="px-4 py-2.5 font-semibold text-slate-800">{row.staffName}</td>
                  <td className="px-4 py-2.5 text-slate-700">{row.procedure}</td>
                  <td className="px-4 py-2.5 text-slate-600">{row.patientName}</td>
                  <td className="px-4 py-2.5 capitalize text-slate-500">{row.module}</td>
                  <td className="px-4 py-2.5 capitalize text-slate-600">
                    {row.status.replace(/_/g, ' ')}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono text-emerald-700">
                    {money(currency, row.revenue)}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono text-amber-700">
                    {money(currency, row.cost)}
                  </td>
                </tr>
                )}
              />
              {rows.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-slate-400">
                    No records match the selected filters.
                  </td>
                </tr>
              )}
            </tbody>
            <tfoot className="sticky bottom-0 bg-slate-50 font-bold text-slate-900">
              <tr>
                <td colSpan={6} className="px-4 py-3 text-right">
                  Totals
                </td>
                <td className="px-4 py-3 text-right font-mono">
                  {money(currency, totalRevenue)}
                </td>
                <td className="px-4 py-3 text-right font-mono">
                  {money(currency, totalCost)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </div>
  );
};

export default PerformanceDetailModal;
