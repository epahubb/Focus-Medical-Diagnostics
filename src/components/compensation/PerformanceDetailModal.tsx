import React, { useMemo, useState } from 'react';
import { CheckCircle2, Download, Loader2, Search, Wallet, X } from 'lucide-react';
import { downloadCsv, rowsToCsv } from '../../utils/tableExport';
import { PaginatedTableRows } from '../common/TablePagination';
import { RightDrawer } from '../common/RightDrawer';
import type { PayoutProvider } from '../../types/staffCompensation';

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
  earningId?: string;
  earningStatus?: string;
  payoutStatus?: string | null;
  /** Amount eligible for a payout request: earned and not already pending gateway confirmation. */
  outstanding?: number;
}

interface Props {
  title: string;
  subtitle?: string;
  currency: string;
  rows: PerformanceDetailRow[];
  canManagePay?: boolean;
  onPayAll?: (
    earningIds: string[],
    provider: PayoutProvider,
    reference?: string
  ) => Promise<{ ok: boolean; message?: string; error?: string }>;
  onClose: () => void;
}

const money = (currency: string, value: number) =>
  `${currency} ${Number(value || 0).toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })}`;

const statusBadgeClass = (status: string) =>
  status === 'completed'
    ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
    : status === 'cancelled'
    ? 'border-slate-200 bg-slate-100 text-slate-500'
    : status === 'in_progress'
    ? 'border-sky-200 bg-sky-50 text-sky-700'
    : 'border-amber-200 bg-amber-50 text-amber-700';

export const PerformanceDetailModal: React.FC<Props> = ({
  title,
  subtitle,
  currency,
  rows,
  canManagePay = false,
  onPayAll,
  onClose
}) => {
  const [search, setSearch] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [moduleFilter, setModuleFilter] = useState<'all' | 'radiology' | 'lab'>('all');
  const [statusFilter, setStatusFilter] = useState<
    'all' | 'assigned' | 'in_progress' | 'completed' | 'cancelled'
  >('all');
  const [method, setMethod] = useState<PayoutProvider>('manual');
  const [reference, setReference] = useState('');
  const [paying, setPaying] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const totalRevenue = rows.reduce((sum, row) => sum + Number(row.revenue || 0), 0);
  const totalCost = rows.reduce((sum, row) => sum + Number(row.cost || 0), 0);
  const completedCount = rows.filter((row) => row.status === 'completed').length;
  const outstanding = rows.reduce((sum, row) => sum + Number(row.outstanding || 0), 0);
  const payableEarningIds = Array.from(
    new Set(
      rows
        .filter(
          (row) =>
            row.earningId &&
            row.earningStatus === 'earned' &&
            row.payoutStatus !== 'pending'
        )
        .map((row) => row.earningId as string)
    )
  );

  const filteredRows = useMemo(() => {
    const term = search.trim().toLowerCase();
    return rows.filter((row) => {
      const rowDate = row.date ? row.date.slice(0, 10) : '';
      if (dateFrom && rowDate < dateFrom) return false;
      if (dateTo && rowDate > dateTo) return false;
      if (moduleFilter !== 'all' && row.module.toLowerCase() !== moduleFilter) return false;
      if (statusFilter !== 'all' && row.status !== statusFilter) return false;
      if (!term) return true;
      return [row.staffName, row.procedure, row.patientName, row.module, row.status]
        .join(' ')
        .toLowerCase()
        .includes(term);
    });
  }, [rows, search, dateFrom, dateTo, moduleFilter, statusFilter]);

  const filteredRevenue = filteredRows.reduce((sum, row) => sum + Number(row.revenue || 0), 0);
  const filteredCost = filteredRows.reduce((sum, row) => sum + Number(row.cost || 0), 0);

  const clearFilters = () => {
    setSearch('');
    setDateFrom('');
    setDateTo('');
    setModuleFilter('all');
    setStatusFilter('all');
  };

  const exportRows = () => {
    const safeName = title
      .replace(/[^a-z0-9]+/gi, '-')
      .replace(/^-+|-+$/g, '')
      .toLowerCase();
    downloadCsv(
      `performance-detail-${safeName || 'staff'}-${new Date().toISOString().slice(0, 10)}.csv`,
      rowsToCsv([
        [
          'Date',
          'Staff',
          'Procedure',
          'Patient',
          'Module',
          'Status',
          'Income',
          'Staff cost',
          'Outstanding'
        ],
        ...filteredRows.map((row) => [
          row.date ? new Date(row.date).toISOString() : '',
          row.staffName,
          row.procedure,
          row.patientName,
          row.module,
          row.status,
          row.revenue.toFixed(2),
          row.cost.toFixed(2),
          Number(row.outstanding || 0).toFixed(2)
        ])
      ])
    );
  };

  const submitPayAll = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!onPayAll || payableEarningIds.length === 0) return;
    if (method === 'manual' && reference.trim().length < 3) {
      setError('Enter the bank, mobile-money or payroll reference.');
      return;
    }
    setPaying(true);
    setError('');
    setMessage('');
    const result = await onPayAll(
      payableEarningIds,
      method,
      reference.trim() || undefined
    );
    setPaying(false);
    if (!result.ok) {
      setError(result.error || result.message || 'Staff payout requests could not be submitted.');
      return;
    }
    setMessage(result.message || 'Payout approval request(s) submitted.');
    setReference('');
  };

  const filterKey = `${search}|${dateFrom}|${dateTo}|${moduleFilter}|${statusFilter}`;

  return (
    <RightDrawer open onClose={onClose} widthClassName="max-w-6xl" zClassName="z-[80]">
      <div className="flex items-start justify-between gap-4 border-b border-slate-100 bg-slate-50 px-5 py-4">
        <div className="min-w-0">
          <h3 className="truncate text-base font-extrabold text-slate-900">{title}</h3>
          {subtitle && <p className="mt-0.5 text-[11px] text-slate-500">{subtitle}</p>}
          <p className="mt-0.5 text-[10px] text-slate-400">
            {completedCount}/{rows.length} procedures completed · {money(currency, outstanding)}{' '}
            outstanding staff earnings
          </p>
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

      <div className="flex-1 space-y-4 overflow-y-auto p-5">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
            <div className="text-[9px] font-bold uppercase tracking-wide text-slate-400">
              Procedures
            </div>
            <div className="mt-1 font-mono text-lg font-black text-slate-900">
              {completedCount}/{rows.length}
            </div>
            <div className="mt-0.5 text-[10px] text-slate-400">Completed / assigned</div>
          </div>
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3">
            <div className="text-[9px] font-bold uppercase tracking-wide text-emerald-700">
              Income
            </div>
            <div className="mt-1 font-mono text-lg font-black text-emerald-800">
              {money(currency, totalRevenue)}
            </div>
            <div className="mt-0.5 text-[10px] text-emerald-700/70">Generated revenue</div>
          </div>
          <div className="rounded-xl border border-sky-200 bg-sky-50 p-3">
            <div className="text-[9px] font-bold uppercase tracking-wide text-sky-700">
              Staff cost
            </div>
            <div className="mt-1 font-mono text-lg font-black text-sky-800">
              {money(currency, totalCost)}
            </div>
            <div className="mt-0.5 text-[10px] text-sky-700/70">Procedure fees</div>
          </div>
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-3">
            <div className="text-[9px] font-bold uppercase tracking-wide text-amber-700">
              Outstanding
            </div>
            <div className="mt-1 font-mono text-lg font-black text-amber-800">
              {money(currency, outstanding)}
            </div>
            <div className="mt-0.5 text-[10px] text-amber-700/70">Earned, awaiting payout</div>
          </div>
        </div>

        {canManagePay && onPayAll && (
          <form
            onSubmit={submitPayAll}
            className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wide text-emerald-800">
                  Pay all outstanding staff earnings
                </div>
                <div className="mt-0.5 text-[11px] text-emerald-700">
                  {payableEarningIds.length} earned payment
                  {payableEarningIds.length === 1 ? '' : 's'} ·{' '}
                  {money(currency, outstanding)}
                </div>
                <div className="mt-0.5 text-[10px] text-emerald-700/80">
                  Submits payout approval request(s) for every outstanding earning in this detail.
                  A facility administrator must approve before funds move. Table filters only affect
                  the list below.
                </div>
              </div>
              <button
                type="submit"
                disabled={paying || payableEarningIds.length === 0}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {paying ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Wallet className="h-3.5 w-3.5" />
                )}
                {paying
                  ? 'Submitting...'
                  : payableEarningIds.length === 0
                  ? 'All earnings settled'
                  : `Pay all ${money(currency, outstanding)}`}
              </button>
            </div>
            {payableEarningIds.length > 0 && (
              <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-[180px_1fr]">
                <select
                  value={method}
                  onChange={(event) => setMethod(event.target.value as PayoutProvider)}
                  className="rounded-xl border border-emerald-200 bg-white px-3 py-2 text-xs font-semibold text-slate-900"
                >
                  <option value="manual">Manual / payroll reference</option>
                  <option value="paystack">Paystack transfer</option>
                  <option value="hubtel">Hubtel disbursement</option>
                </select>
                <input
                  value={reference}
                  onChange={(event) => setReference(event.target.value)}
                  placeholder={
                    method === 'manual'
                      ? 'Bank, MoMo or payroll batch reference *'
                      : 'Reference prefix (optional)'
                  }
                  className="rounded-xl border border-emerald-200 bg-white px-3 py-2 font-mono text-xs font-semibold text-slate-900"
                />
              </div>
            )}
            {error && (
              <div className="mt-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] font-semibold text-rose-700">
                {error}
              </div>
            )}
            {message && (
              <div className="mt-2 flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-white px-3 py-2 text-[11px] font-semibold text-emerald-700">
                <CheckCircle2 className="h-3.5 w-3.5" /> {message}
              </div>
            )}
          </form>
        )}

        <div className="border-b border-slate-100 pb-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[220px] flex-1">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search procedure, patient, staff or status"
                className="w-full rounded-lg border border-slate-200 bg-white py-1.5 pl-8 pr-3 text-[11px] font-semibold text-slate-800 placeholder:text-slate-400 focus:border-[#2589FF] focus:outline-none"
              />
            </div>
            <div className="flex items-center gap-1.5 text-[10px] font-semibold text-slate-500">
              <span>Procedure date</span>
              <input
                type="date"
                value={dateFrom}
                max={dateTo || undefined}
                onChange={(event) => setDateFrom(event.target.value)}
                aria-label="Performance detail date from"
                className="rounded-lg border border-slate-200 px-2 py-1.5 font-mono text-[10px] text-slate-800"
              />
              <span>to</span>
              <input
                type="date"
                value={dateTo}
                min={dateFrom || undefined}
                onChange={(event) => setDateTo(event.target.value)}
                aria-label="Performance detail date to"
                className="rounded-lg border border-slate-200 px-2 py-1.5 font-mono text-[10px] text-slate-800"
              />
            </div>
            <select
              value={moduleFilter}
              onChange={(event) =>
                setModuleFilter(event.target.value as typeof moduleFilter)
              }
              aria-label="Filter performance detail by module"
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700"
            >
              <option value="all">All modules</option>
              <option value="radiology">Radiology</option>
              <option value="lab">Laboratory</option>
            </select>
            <select
              value={statusFilter}
              onChange={(event) =>
                setStatusFilter(event.target.value as typeof statusFilter)
              }
              aria-label="Filter performance detail by status"
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700"
            >
              <option value="all">All statuses</option>
              <option value="assigned">Assigned</option>
              <option value="in_progress">In progress</option>
              <option value="completed">Completed</option>
              <option value="cancelled">Cancelled</option>
            </select>
            <button
              type="button"
              onClick={clearFilters}
              className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-[10px] font-bold text-slate-600 hover:bg-slate-50"
            >
              Clear
            </button>
            <button
              type="button"
              onClick={exportRows}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[10px] font-bold text-slate-700 hover:border-[#2589FF]"
            >
              <Download className="h-3 w-3" /> Export CSV
            </button>
          </div>
          <div className="mt-2 text-[10px] font-semibold text-slate-400">
            Showing {filteredRows.length} of {rows.length} procedure
            {rows.length === 1 ? '' : 's'} · {money(currency, filteredRevenue)} income ·{' '}
            {money(currency, filteredCost)} staff cost
          </div>
        </div>

        <div className="overflow-hidden rounded-2xl border border-slate-200">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[980px] text-left text-xs">
              <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-bold">Date</th>
                  <th className="px-4 py-3 font-bold">Staff</th>
                  <th className="px-4 py-3 font-bold">Procedure</th>
                  <th className="px-4 py-3 font-bold">Patient</th>
                  <th className="px-4 py-3 font-bold">Module</th>
                  <th className="px-4 py-3 text-center font-bold">Status</th>
                  <th className="px-4 py-3 text-right font-bold">Income</th>
                  <th className="px-4 py-3 text-right font-bold">Staff cost</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                <PaginatedTableRows
                  key={filterKey}
                  items={filteredRows}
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
                      <td className="px-4 py-2.5 text-center">
                        <span
                          className={`inline-flex rounded-full border px-2 py-0.5 text-[9px] font-bold uppercase ${statusBadgeClass(
                            row.status
                          )}`}
                        >
                          {row.status.replace(/_/g, ' ')}
                        </span>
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
                {filteredRows.length === 0 && (
                  <tr>
                    <td colSpan={8} className="px-4 py-10 text-center text-slate-400">
                      No procedures match the current filters.
                    </td>
                  </tr>
                )}
              </tbody>
              <tfoot className="bg-slate-50 font-bold text-slate-900">
                <tr>
                  <td colSpan={6} className="px-4 py-3 text-right">
                    Totals · filtered view
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-emerald-700">
                    {money(currency, filteredRevenue)}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-amber-700">
                    {money(currency, filteredCost)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      </div>
    </RightDrawer>
  );
};

export default PerformanceDetailModal;
