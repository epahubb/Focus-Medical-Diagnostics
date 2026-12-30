import React, { useMemo, useState } from 'react';
import { CheckCircle2, Download, Loader2, Search, Wallet, X } from 'lucide-react';
import { downloadCsv, rowsToCsv } from '../../../utils/tableExport';
import { PaginatedTableRows } from '../../common/TablePagination';
import { RightDrawer } from '../../common/RightDrawer';
import type { PhysicianReferral } from '../../../types';

type SettlementMethod =
  | 'paystack'
  | 'hubtel'
  | 'bank_transfer'
  | 'cash'
  | 'momo_mtn'
  | 'momo_telecel';

interface PhysicianCommissionDetailModalProps {
  physicianName: string;
  physicianPublicId?: string;
  designation?: string;
  licenseNumber?: string;
  referrals: PhysicianReferral[];
  currency: string;
  canManage: boolean;
  onClose: () => void;
  onPayAll: (
    method: SettlementMethod,
    reference?: string
  ) => Promise<{ ok: boolean; settled: number; failed: number; error?: string }>;
}

const money = (currency: string, value: number) =>
  `${currency} ${Number(value || 0).toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })}`;

const statusStyle = (status: string) =>
  status === 'paid'
    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
    : status === 'earned'
      ? 'bg-amber-50 text-amber-700 border-amber-200'
      : 'bg-slate-100 text-slate-600 border-slate-200';

export const PhysicianCommissionDetailModal: React.FC<
  PhysicianCommissionDetailModalProps
> = ({
  physicianName,
  physicianPublicId,
  designation,
  licenseNumber,
  referrals,
  currency,
  canManage,
  onClose,
  onPayAll
}) => {
  const [method, setMethod] = useState<SettlementMethod>('paystack');
  const [reference, setReference] = useState('');
  const [paying, setPaying] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [search, setSearch] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [moduleFilter, setModuleFilter] = useState<
    'all' | 'Radiology' | 'Laboratory' | 'Referral'
  >('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'earned' | 'paid'>(
    'all'
  );

  const rows = useMemo(
    () =>
      referrals.flatMap((referral) => {
        const status = referral.commissionStatus || 'pending';
        const module = referral.radiologyOrderId
          ? 'Radiology'
          : referral.labOrderId
            ? 'Laboratory'
            : 'Referral';
        if (referral.commissionBreakdown?.length) {
          return referral.commissionBreakdown.map((line, index) => ({
            id: `${referral.id}-${line.serviceCode}-${index}`,
            date: referral.createdAt,
            referralNumber: referral.referralNumber,
            procedure: line.serviceName,
            patientName: referral.patientName,
            module,
            status,
            baseAmount: line.baseAmount,
            commission: line.commissionAmount
          }));
        }
        return [
          {
            id: referral.id,
            date: referral.createdAt,
            referralNumber: referral.referralNumber,
            procedure: referral.serviceSummary || 'Referred procedure',
            patientName: referral.patientName,
            module,
            status,
            baseAmount: referral.totalCost || 0,
            commission: referral.commissionAmount || 0
          }
        ];
      }),
    [referrals]
  );

  const filteredRows = useMemo(() => {
    const term = search.trim().toLowerCase();
    return rows.filter((row) => {
      const rowDate = row.date.slice(0, 10);
      if (dateFrom && rowDate < dateFrom) return false;
      if (dateTo && rowDate > dateTo) return false;
      if (moduleFilter !== 'all' && row.module !== moduleFilter) return false;
      if (statusFilter !== 'all' && row.status !== statusFilter) return false;
      if (!term) return true;
      return [row.referralNumber, row.procedure, row.patientName, row.module, row.status]
        .join(' ')
        .toLowerCase()
        .includes(term);
    });
  }, [rows, search, dateFrom, dateTo, moduleFilter, statusFilter]);

  const filteredCommission = filteredRows.reduce(
    (sum, row) => sum + row.commission,
    0
  );

  const clearFilters = () => {
    setSearch('');
    setDateFrom('');
    setDateTo('');
    setModuleFilter('all');
    setStatusFilter('all');
  };

  const exportRows = () => {
    downloadCsv(
      `physician-commission-detail-${physicianName.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}-${new Date().toISOString().slice(0, 10)}.csv`,
      rowsToCsv([
        ['Date', 'Referral', 'Procedure', 'Patient', 'Module', 'Status', 'Base amount', 'Commission'],
        ...filteredRows.map((row) => [
          new Date(row.date).toISOString(),
          row.referralNumber,
          row.procedure,
          row.patientName,
          row.module,
          row.status,
          row.baseAmount.toFixed(2),
          row.commission.toFixed(2)
        ])
      ])
    );
  };

  const totalCommission = rows.reduce((sum, row) => sum + row.commission, 0);
  const totalProcedures = rows.length;
  const settledProcedures = rows.filter((row) => row.status === 'paid').length;
  const totalPaid = referrals.reduce((sum, referral) => {
    const payouts = (referral.commissionPayouts || []).reduce(
      (payoutSum, payout) => payoutSum + Number(payout.amount || 0),
      0
    );
    return (
      sum +
      (payouts ||
        (referral.commissionStatus === 'paid'
          ? Number(referral.commissionAmount || 0)
          : 0))
    );
  }, 0);
  const outstanding = referrals
    .filter((referral) => referral.commissionStatus === 'earned')
    .reduce((sum, referral) => sum + Number(referral.commissionAmount || 0), 0);
  const earnedReferrals = referrals.filter(
    (referral) => referral.commissionStatus === 'earned'
  );

  const submitPayAll = async (event: React.FormEvent) => {
    event.preventDefault();
    if (earnedReferrals.length === 0) return;
    if (method !== 'cash' && method !== 'hubtel' && reference.trim().length < 3) {
      setError('Enter the Paystack, Hubtel, bank or mobile-money transfer reference.');
      return;
    }
    setPaying(true);
    setError('');
    setMessage('');
    const result = await onPayAll(method, reference.trim() || undefined);
    setPaying(false);
    if (!result.ok) {
      setError(
        result.error ||
          `${result.settled} settled, ${result.failed} could not be settled.`
      );
      return;
    }
    setMessage(
      `${result.settled} commission settlement${result.settled === 1 ? '' : 's'} recorded.`
    );
    setReference('');
  };

  return (
    <RightDrawer open onClose={onClose} widthClassName="max-w-6xl" zClassName="z-[80]">
        <div className="flex items-start justify-between gap-4 border-b border-slate-100 bg-slate-50 px-5 py-4">
          <div className="min-w-0">
            <h2 className="truncate text-base font-extrabold text-slate-900">
              {physicianName}
              {physicianPublicId ? (
                <span className="ml-2 font-mono text-[11px] font-bold text-slate-400">
                  ID {physicianPublicId}
                </span>
              ) : null}{' '}
              — referral commission detail
            </h2>
            <p className="mt-0.5 text-[11px] text-slate-500">
              {settledProcedures}/{totalProcedures} procedures settled ·{' '}
              {money(currency, totalCommission)} total commission ·{' '}
              {money(currency, outstanding)} outstanding
            </p>
            <p className="mt-0.5 text-[10px] text-slate-400">
              {designation || 'Referring clinician'}
              {licenseNumber ? ` · Licence ${licenseNumber}` : ''} · All referrals in this facility
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close referral commission detail"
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
                {settledProcedures}/{totalProcedures}
              </div>
            </div>
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3">
              <div className="text-[9px] font-bold uppercase tracking-wide text-emerald-700">
                Commission
              </div>
              <div className="mt-1 font-mono text-lg font-black text-emerald-800">
                {money(currency, totalCommission)}
              </div>
            </div>
            <div className="rounded-xl border border-sky-200 bg-sky-50 p-3">
              <div className="text-[9px] font-bold uppercase tracking-wide text-sky-700">
                Paid
              </div>
              <div className="mt-1 font-mono text-lg font-black text-sky-800">
                {money(currency, totalPaid)}
              </div>
            </div>
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3">
              <div className="text-[9px] font-bold uppercase tracking-wide text-amber-700">
                Outstanding
              </div>
              <div className="mt-1 font-mono text-lg font-black text-amber-800">
                {money(currency, outstanding)}
              </div>
            </div>
          </div>

          {canManage && (
            <form
              onSubmit={submitPayAll}
              className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wide text-emerald-800">
                    Pay all outstanding commission
                  </div>
                  <div className="mt-0.5 text-[11px] text-emerald-700">
                    {earnedReferrals.length} earned referral
                    {earnedReferrals.length === 1 ? '' : 's'} ·{' '}
                    {money(currency, outstanding)}
                  </div>
                  <div className="mt-0.5 text-[10px] text-emerald-700/80">
                    Pays every outstanding referral for this physician. The table filters only
                    affect the list below.
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={paying || earnedReferrals.length === 0}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {paying ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Wallet className="h-3.5 w-3.5" />
                  )}
                  {paying
                    ? 'Paying…'
                    : earnedReferrals.length === 0
                      ? 'All commissions settled'
                      : `Pay all ${money(currency, outstanding)}`}
                </button>
              </div>
              {earnedReferrals.length > 0 && (
                <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-[180px_1fr]">
                  <select
                    value={method}
                    onChange={(event) =>
                      setMethod(event.target.value as SettlementMethod)
                    }
                    className="rounded-xl border border-emerald-200 bg-white px-3 py-2 text-xs font-semibold text-slate-900"
                  >
                    <option value="paystack">Paystack transfer</option>
                    <option value="hubtel">Hubtel</option>
                    <option value="bank_transfer">Bank transfer</option>
                    <option value="momo_mtn">MTN Mobile Money</option>
                    <option value="momo_telecel">Telecel Cash</option>
                    <option value="cash">Cash</option>
                  </select>
                  <input
                    value={reference}
                    onChange={(event) => setReference(event.target.value)}
                    placeholder={
                      method === 'cash'
                        ? 'Reference (optional)'
                        : method === 'hubtel'
                          ? 'Client reference (optional)'
                          : 'Transfer / payment reference'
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
                  placeholder="Search procedure, patient, referral or status"
                  className="w-full rounded-lg border border-slate-200 bg-white py-1.5 pl-8 pr-3 text-[11px] font-semibold text-slate-800 placeholder:text-slate-400 focus:border-[#2589FF] focus:outline-none"
                />
              </div>
              <div className="flex items-center gap-1.5 text-[10px] font-semibold text-slate-500">
                <span>Referral date</span>
                <input
                  type="date"
                  value={dateFrom}
                  max={dateTo || undefined}
                  onChange={(event) => setDateFrom(event.target.value)}
                  className="rounded-lg border border-slate-200 px-2 py-1.5 font-mono text-[10px] text-slate-800"
                />
                <span>to</span>
                <input
                  type="date"
                  value={dateTo}
                  min={dateFrom || undefined}
                  onChange={(event) => setDateTo(event.target.value)}
                  className="rounded-lg border border-slate-200 px-2 py-1.5 font-mono text-[10px] text-slate-800"
                />
              </div>
              <select
                value={moduleFilter}
                onChange={(event) =>
                  setModuleFilter(event.target.value as typeof moduleFilter)
                }
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700"
              >
                <option value="all">All modules</option>
                <option value="Radiology">Radiology</option>
                <option value="Laboratory">Laboratory</option>
                <option value="Referral">Referral</option>
              </select>
              <select
                value={statusFilter}
                onChange={(event) =>
                  setStatusFilter(event.target.value as typeof statusFilter)
                }
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700"
              >
                <option value="all">All commission statuses</option>
                <option value="pending">Awaiting invoice</option>
                <option value="earned">Ready to settle</option>
                <option value="paid">Paid</option>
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
              {rows.length === 1 ? '' : 's'} · {money(currency, filteredCommission)} commission
            </div>
          </div>

          <div className="overflow-hidden rounded-2xl border border-slate-200">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[980px] text-left text-xs">
                <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-4 py-3 font-bold">Date</th>
                    <th className="px-4 py-3 font-bold">Referral</th>
                    <th className="px-4 py-3 font-bold">Procedure</th>
                    <th className="px-4 py-3 font-bold">Patient</th>
                    <th className="px-4 py-3 font-bold">Module</th>
                    <th className="px-4 py-3 text-center font-bold">Status</th>
                    <th className="px-4 py-3 text-right font-bold">Base</th>
                    <th className="px-4 py-3 text-right font-bold">Commission</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  <PaginatedTableRows
                    items={filteredRows}
                    colSpan={8}
                    renderRow={(row) => (
                      <tr key={row.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-2.5 font-mono text-[10px] text-slate-500">
                          {new Date(row.date).toLocaleString()}
                        </td>
                        <td className="px-4 py-2.5 font-mono text-[10px] font-bold text-slate-700">
                          {row.referralNumber}
                        </td>
                        <td className="max-w-[260px] px-4 py-2.5 text-slate-700">
                          {row.procedure}
                        </td>
                        <td className="px-4 py-2.5 text-slate-600">{row.patientName}</td>
                        <td className="px-4 py-2.5 text-slate-500">{row.module}</td>
                        <td className="px-4 py-2.5 text-center">
                          <span
                            className={`inline-flex rounded-full border px-2 py-0.5 text-[9px] font-bold uppercase ${statusStyle(row.status)}`}
                          >
                            {row.status === 'earned' ? 'Ready' : row.status}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono text-slate-600">
                          {money(currency, row.baseAmount)}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono font-bold text-emerald-700">
                          {money(currency, row.commission)}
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
                    <td colSpan={7} className="px-4 py-3 text-right">
                      Total commission · filtered view
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-emerald-700">
                      {money(currency, filteredCommission)}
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
