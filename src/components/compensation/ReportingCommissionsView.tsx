import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownToLine,
  BadgeCheck,
  Briefcase,
  CalendarClock,
  CheckCircle2,
  Clock,
  HandCoins,
  Receipt,
  Wallet
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useStaffCompensation } from '../../context/StaffCompensationContext';
import { TableSummaryCards } from '../common/TableSummaryCards';
import { TableToolbar } from '../common/TableToolbar';
import { TablePagination, useTablePagination } from '../common/TablePagination';
import { downloadCsv, rowsToCsv } from '../../utils/tableExport';
import type { ProcedureAssignment } from '../../types/staffCompensation';

type CommissionStatus = 'paid' | 'earned' | 'pending';

interface CommissionRow {
  id: string;
  assignmentId: string;
  date: string;
  patientName: string;
  procedure: string;
  serviceCode: string;
  module: string;
  assignmentRole: string;
  amount: number;
  status: CommissionStatus;
  earningStatus: string;
  payoutReference: string;
  payoutProvider: string;
  paidAt: string;
}

const STATUS_LABELS: Record<CommissionStatus, string> = {
  paid: 'Paid',
  earned: 'Earned',
  pending: 'Pending'
};

const STATUS_STYLES: Record<CommissionStatus, string> = {
  paid: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  earned: 'border-amber-200 bg-amber-50 text-amber-800',
  pending: 'border-sky-200 bg-sky-50 text-sky-700'
};

const money = (currency: string, value: number) =>
  `${currency} ${Number(value || 0).toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })}`;

const todayKey = () => new Date().toISOString().slice(0, 10);

export const ReportingCommissionsView: React.FC<{ title?: string }> = ({
  title = 'My Reporting Commissions'
}) => {
  const { currentTenant, authenticatedUser, currentUser, patients } = useApp();
  const { profiles, assignments, earnings, salaryPayments, loading, error } = useStaffCompensation();
  const activeUser = authenticatedUser || currentUser;
  const currency = currentTenant.currency || 'GHS';

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | CommissionStatus>('all');
  const [moduleFilter, setModuleFilter] = useState<'all' | 'radiology' | 'lab'>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const profile = useMemo(
    () => profiles.find((item) => item.userId === activeUser.id) || null,
    [profiles, activeUser.id]
  );
  const employmentType = profile?.employmentType || null;
  const isContract = employmentType === 'contract';
  const isPermanent = employmentType === 'permanent';

  const patientById = useMemo(
    () => new Map(patients.map((patient) => [patient.id, patient])),
    [patients]
  );

  const myEarnings = useMemo(
    () => earnings.filter((item) => item.userId === activeUser.id && item.status !== 'void'),
    [earnings, activeUser.id]
  );

  const mySalaryPayments = useMemo(
    () =>
      salaryPayments
        .filter((item) => item.userId === activeUser.id && item.status !== 'void')
        .sort((a, b) => (b.paidAt || b.createdAt).localeCompare(a.paidAt || a.createdAt)),
    [salaryPayments, activeUser.id]
  );

  const commissionRows = useMemo<CommissionRow[]>(() => {
    const myAssignments: ProcedureAssignment[] = assignments.filter(
      (item) => item.assignedUserId === activeUser.id && item.status !== 'cancelled'
    );
    return myAssignments
      .map((assignment) => {
        const related = myEarnings.filter(
          (earning) => earning.assignmentId === assignment.id
        );
        const relatedTotal = related.reduce(
          (sum, earning) => sum + Number(earning.amount || 0),
          0
        );
        const amount = relatedTotal || Number(assignment.feeAmount || 0);
        let status: CommissionStatus = 'pending';
        if (related.some((earning) => earning.status === 'paid')) status = 'paid';
        else if (related.some((earning) => earning.status === 'earned')) status = 'earned';
        else if (related.some((earning) => earning.status === 'accrued')) status = 'pending';
        else if (assignment.status === 'completed') status = 'earned';

        const paidEarning = related.find((earning) => earning.status === 'paid') || related[0];
        const patient = assignment.patientId ? patientById.get(assignment.patientId) : undefined;
        const patientName = patient
          ? `${patient.firstName} ${patient.lastName}`.trim()
          : '—';
        const date =
          paidEarning?.earnedAt ||
          paidEarning?.paidAt ||
          paidEarning?.createdAt ||
          assignment.completedAt ||
          assignment.assignedAt ||
          assignment.createdAt;
        return {
          id: assignment.id,
          assignmentId: assignment.id,
          date,
          patientName,
          procedure: assignment.serviceName || assignment.serviceCode,
          serviceCode: assignment.serviceCode,
          module: assignment.module,
          assignmentRole: assignment.assignmentRole,
          amount,
          status,
          earningStatus: paidEarning?.status || assignment.status,
          payoutReference: paidEarning?.payoutReference || '',
          payoutProvider: paidEarning?.payoutProvider || '',
          paidAt: paidEarning?.paidAt || ''
        };
      })
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  }, [assignments, myEarnings, activeUser.id, patientById]);

  const dateInRange = (value: string) => {
    if (!value) return !dateFrom && !dateTo;
    const date = value.slice(0, 10);
    if (dateFrom && date < dateFrom) return false;
    if (dateTo && date > dateTo) return false;
    return true;
  };

  const filteredRows = useMemo(() => {
    const term = search.trim().toLowerCase();
    return commissionRows.filter((row) => {
      if (!dateInRange(row.date)) return false;
      if (statusFilter !== 'all' && row.status !== statusFilter) return false;
      if (moduleFilter !== 'all' && row.module !== moduleFilter) return false;
      if (!term) return true;
      return [
        row.patientName,
        row.procedure,
        row.serviceCode,
        row.assignmentRole,
        row.status,
        row.module
      ]
        .join(' ')
        .toLowerCase()
        .includes(term);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [commissionRows, search, statusFilter, moduleFilter, dateFrom, dateTo]);

  const pagination = useTablePagination(filteredRows, 10);

  const totals = useMemo(() => {
    const total = filteredRows.reduce((sum, row) => sum + row.amount, 0);
    const paid = filteredRows
      .filter((row) => row.status === 'paid')
      .reduce((sum, row) => sum + row.amount, 0);
    const earned = filteredRows
      .filter((row) => row.status === 'earned')
      .reduce((sum, row) => sum + row.amount, 0);
    const pending = filteredRows
      .filter((row) => row.status === 'pending')
      .reduce((sum, row) => sum + row.amount, 0);
    const completed = filteredRows.filter((row) => row.status !== 'pending').length;
    return { total, paid, earned, pending, completed };
  }, [filteredRows]);

  const payoutRows = useMemo(
    () =>
      myEarnings
        .filter((earning) => earning.status === 'paid' || earning.payoutReference)
        .sort((a, b) => (b.paidAt || b.createdAt).localeCompare(a.paidAt || a.createdAt)),
    [myEarnings]
  );

  const exportCommissionStatement = () => {
    downloadCsv(
      `reporting-commissions-${todayKey()}.csv`,
      rowsToCsv([
        ['Date', 'Patient', 'Procedure', 'Code', 'Module', 'Reporting role', 'Amount', 'Status', 'Payout reference'],
        ...filteredRows.map((row) => [
          row.date ? new Date(row.date).toISOString() : '',
          row.patientName,
          row.procedure,
          row.serviceCode,
          row.module,
          row.assignmentRole,
          row.amount.toFixed(2),
          STATUS_LABELS[row.status],
          row.payoutReference
        ])
      ])
    );
  };

  const clearFilters = () => {
    setSearch('');
    setStatusFilter('all');
    setModuleFilter('all');
    setDateFrom('');
    setDateTo('');
  };

  const contractStatusLabel = !profile
    ? 'Not configured'
    : isContract
    ? profile.contractEnd && profile.contractEnd.slice(0, 10) < todayKey()
      ? 'Contract expired'
      : 'Active contract'
    : 'Permanent staff';

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
              <HandCoins className="h-5 w-5 text-[#2589FF]" /> {title}
            </h2>
            <span
              className={`rounded-full border px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide ${
                isContract
                  ? 'border-amber-200 bg-amber-50 text-amber-800'
                  : isPermanent
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                  : 'border-slate-200 bg-slate-100 text-slate-600'
              }`}
            >
              {isContract ? 'Contract' : isPermanent ? 'Permanent' : 'Employment not set'}
            </span>
          </div>
          <p className="mt-0.5 text-xs text-slate-500">
            {isContract
              ? 'Contract reporting clinician — commission is earned per completed reporting/procedure assignment.'
              : isPermanent
              ? 'Permanent reporting clinician — view procedure commissions and salary payments on your profile.'
              : 'Your compensation profile has not been set up yet. Ask the facility administrator to configure your contract or permanent profile.'}
          </p>
        </div>
        <button
          type="button"
          onClick={exportCommissionStatement}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:border-[#2589FF] hover:text-[#2589FF]"
        >
          <ArrowDownToLine className="h-3.5 w-3.5" /> Download statement
        </button>
      </div>

      {loading && (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center text-xs font-semibold text-slate-500">
          Loading your commission records…
        </div>
      )}

      {error && (
        <div className="flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs font-semibold text-rose-800">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {error}
        </div>
      )}

      {!loading && !profile && (
        <div className="flex items-start gap-2 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs font-semibold text-amber-900">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          No employment type or pay profile is attached to your account yet. Your commission history will
          appear here once the facility administrator sets up your Staff Compensation profile.
        </div>
      )}

      {profile && (
        <div className="grid grid-cols-1 gap-3 rounded-2xl border border-slate-200 bg-white p-4 text-xs sm:grid-cols-3">
          <div className="flex items-start gap-2">
            <Briefcase className="mt-0.5 h-4 w-4 text-[#2589FF]" />
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wide text-slate-400">
                Employment class
              </div>
              <div className="mt-0.5 font-bold capitalize text-slate-900">
                {profile.employmentType} · {profile.payBasis.replace(/_/g, ' ')}
              </div>
            </div>
          </div>
          <div className="flex items-start gap-2">
            <CalendarClock className="mt-0.5 h-4 w-4 text-[#2589FF]" />
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wide text-slate-400">
                Contract status
              </div>
              <div className="mt-0.5 font-bold text-slate-900">{contractStatusLabel}</div>
              {isContract && (profile.contractStart || profile.contractEnd) && (
                <div className="text-[10px] text-slate-500">
                  {profile.contractStart || '—'} to {profile.contractEnd || '—'}
                </div>
              )}
            </div>
          </div>
          <div className="flex items-start gap-2">
            <Wallet className="mt-0.5 h-4 w-4 text-[#2589FF]" />
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wide text-slate-400">
                Payout method
              </div>
              <div className="mt-0.5 font-bold capitalize text-slate-900">
                {profile.payoutProvider || 'manual'} · {profile.payoutFrequency || 'monthly'}
              </div>
            </div>
          </div>
        </div>
      )}

      <TableSummaryCards
        cards={[
          {
            label: 'Commission records',
            value: money(currency, totals.total),
            hint: `${filteredRows.length} assignment record(s) in view`,
            tone: 'brand'
          },
          {
            label: 'Paid',
            value: money(currency, totals.paid),
            hint: 'Settled commission',
            tone: 'success'
          },
          {
            label: 'Earned / outstanding',
            value: money(currency, totals.earned + totals.pending),
            hint: `${money(currency, totals.earned)} earned · ${money(currency, totals.pending)} pending`,
            tone: 'warning'
          },
          {
            label: 'Completed assignments',
            value: totals.completed,
            hint: 'Reporting/procedure work completed',
            tone: 'info'
          }
        ]}
      />

      <TableToolbar
        search={search}
        onSearchChange={setSearch}
        placeholder="Search patient, procedure, code, role or status…"
        resultCount={filteredRows.length}
        resultLabel="commission line"
        onClear={clearFilters}
        filters={[
          {
            key: 'status',
            label: 'Filter by commission status',
            value: statusFilter,
            options: [
              { value: 'all', label: 'All statuses' },
              { value: 'paid', label: 'Paid' },
              { value: 'earned', label: 'Earned' },
              { value: 'pending', label: 'Pending' }
            ],
            onChange: (value: string) => setStatusFilter(value as typeof statusFilter)
          },
          {
            key: 'module',
            label: 'Filter by module',
            value: moduleFilter,
            options: [
              { value: 'all', label: 'All modules' },
              { value: 'radiology', label: 'Radiology' },
              { value: 'lab', label: 'Laboratory' }
            ],
            onChange: (value: string) => setModuleFilter(value as typeof moduleFilter)
          }
        ]}
      >
        <div className="flex flex-wrap items-center gap-1.5">
          <label className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide text-slate-500">
            From
            <input
              type="date"
              value={dateFrom}
              max={dateTo || undefined}
              onChange={(event) => setDateFrom(event.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 font-mono text-[11px] font-semibold text-slate-700"
            />
          </label>
          <label className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide text-slate-500">
            To
            <input
              type="date"
              value={dateTo}
              min={dateFrom || undefined}
              onChange={(event) => setDateTo(event.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 font-mono text-[11px] font-semibold text-slate-700"
            />
          </label>
        </div>
      </TableToolbar>

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <div className="flex items-center justify-between border-b border-slate-100 p-4">
          <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <HandCoins className="h-4 w-4 text-emerald-700" /> Commission history
          </h3>
          <span className="text-[10px] font-bold uppercase tracking-wide text-slate-400">
            {filteredRows.length} line(s)
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] text-left text-xs">
            <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3 font-bold">Date</th>
                <th className="px-4 py-3 font-bold">Patient</th>
                <th className="px-4 py-3 font-bold">Procedure</th>
                <th className="px-4 py-3 font-bold">Module</th>
                <th className="px-4 py-3 font-bold">Reporting role</th>
                <th className="px-4 py-3 text-right font-bold">Commission</th>
                <th className="px-4 py-3 font-bold">Status</th>
                <th className="px-4 py-3 font-bold">Payout reference</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {pagination.paged.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-slate-400">
                    No reporting commission records match the current filters.
                  </td>
                </tr>
              ) : (
                pagination.paged.map((row) => (
                  <tr key={row.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-mono text-[10px] text-slate-500">
                      {row.date ? new Date(row.date).toLocaleDateString() : '—'}
                    </td>
                    <td className="px-4 py-3 font-semibold text-slate-800">{row.patientName}</td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-800">{row.procedure}</div>
                      <div className="font-mono text-[10px] text-slate-400">{row.serviceCode}</div>
                    </td>
                    <td className="px-4 py-3 capitalize text-slate-600">{row.module}</td>
                    <td className="px-4 py-3 text-slate-600">{row.assignmentRole}</td>
                    <td className="px-4 py-3 text-right font-mono font-bold text-slate-900">
                      {money(currency, row.amount)}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[9px] font-bold uppercase ${STATUS_STYLES[row.status]}`}
                      >
                        {row.status === 'paid' ? (
                          <CheckCircle2 className="h-3 w-3" />
                        ) : row.status === 'earned' ? (
                          <BadgeCheck className="h-3 w-3" />
                        ) : (
                          <Clock className="h-3 w-3" />
                        )}
                        {STATUS_LABELS[row.status]}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-mono text-[10px] text-slate-500">
                      {row.payoutReference || '—'}
                      {row.payoutProvider ? (
                        <span className="ml-1 capitalize text-slate-400">({row.payoutProvider})</span>
                      ) : null}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <TablePagination
          page={pagination.page}
          pageSize={pagination.pageSize}
          total={filteredRows.length}
          pageSizeOptions={[10, 25, 50, 100]}
          onPageChange={pagination.setPage}
          onPageSizeChange={pagination.setPageSize}
        />
      </div>

      {payoutRows.length > 0 && (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
          <div className="flex items-center justify-between border-b border-slate-100 p-4">
            <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <Receipt className="h-4 w-4 text-emerald-700" /> Commission payout history
            </h3>
            <span className="text-[10px] font-bold uppercase tracking-wide text-slate-400">
              {payoutRows.length} payout(s)
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[620px] text-left text-xs">
              <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-bold">Paid on</th>
                  <th className="px-4 py-3 text-right font-bold">Amount</th>
                  <th className="px-4 py-3 font-bold">Provider</th>
                  <th className="px-4 py-3 font-bold">Reference</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {payoutRows.slice(0, 10).map((payout) => (
                  <tr key={payout.id}>
                    <td className="px-4 py-3 font-mono text-[10px] text-slate-500">
                      {payout.paidAt ? new Date(payout.paidAt).toLocaleString() : '—'}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-bold text-emerald-700">
                      {money(currency, Number(payout.amount || 0))}
                    </td>
                    <td className="px-4 py-3 capitalize text-slate-600">
                      {payout.payoutProvider || 'manual'}
                    </td>
                    <td className="px-4 py-3 font-mono text-[10px] text-slate-500">
                      {payout.payoutReference || '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {isPermanent && mySalaryPayments.length > 0 && (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
          <div className="flex items-center justify-between border-b border-slate-100 p-4">
            <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <Wallet className="h-4 w-4 text-[#2589FF]" /> Permanent staff salary payments
            </h3>
            <span className="text-[10px] font-bold uppercase tracking-wide text-slate-400">
              {mySalaryPayments.length} payment(s)
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-left text-xs">
              <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-bold">Period / date</th>
                  <th className="px-4 py-3 font-bold">Type</th>
                  <th className="px-4 py-3 text-right font-bold">Amount</th>
                  <th className="px-4 py-3 font-bold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {mySalaryPayments.slice(0, 10).map((payment) => (
                  <tr key={payment.id}>
                    <td className="px-4 py-3 font-mono text-[10px] text-slate-500">
                      {payment.periodStart
                        ? `${payment.periodStart} to ${payment.periodEnd || ''}`
                        : new Date(payment.createdAt).toLocaleDateString()}
                    </td>
                    <td className="px-4 py-3 capitalize text-slate-700">{payment.kind}</td>
                    <td className="px-4 py-3 text-right font-mono font-bold text-slate-900">
                      {money(currency, Number(payment.amount || 0))}
                    </td>
                    <td className="px-4 py-3 capitalize text-slate-600">{payment.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};

export default ReportingCommissionsView;
