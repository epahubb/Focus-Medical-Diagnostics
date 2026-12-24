import React, { useMemo, useState } from 'react';
import {
  ClipboardList,
  Download,
  X
} from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { TableToolbar } from '../../common/TableToolbar';
import { TablePagination, useTablePagination } from '../../common/TablePagination';
import { resolveReferralCommissionStatus, summarizeCommissionLines } from '../../../utils/referralCommission';
import { hasReleasedLabReport } from '../../../utils/laboratory';
import type { ReferralCommissionDisplayStatus } from '../../../utils/referralCommission';
import type { PhysicianReferral } from '../../../types';

type CommissionLine = {
  referralId: string;
  patientName: string;
  procedure: string;
  commission: number;
  hasAmount: boolean;
  status: ReferralCommissionDisplayStatus;
  createdAt: string;
  settlement: string;
};

type ReferralProgress = 'submitted' | 'scheduled' | 'checked_in' | 'in_progress' | 'completed' | 'cancelled';

const PROGRESS_LABELS: Record<ReferralProgress, string> = {
  submitted: 'Submitted',
  scheduled: 'Scheduled',
  checked_in: 'Checked In',
  in_progress: 'In Progress',
  completed: 'Completed',
  cancelled: 'Cancelled'
};

function progressStyle(status: ReferralProgress): string {
  if (status === 'completed') return 'bg-emerald-50 text-emerald-700';
  if (status === 'cancelled') return 'bg-rose-50 text-rose-700';
  if (status === 'in_progress') return 'bg-sky-50 text-sky-700';
  if (status === 'checked_in') return 'bg-violet-50 text-violet-700';
  if (status === 'scheduled') return 'bg-amber-50 text-amber-700';
  return 'bg-slate-100 text-slate-600';
}

function commissionLabel(status: string | undefined): string {
  if (status === 'paid') return 'Paid';
  if (status === 'earned') return 'Earned';
  return 'Awaiting payment';
}

function commissionStyle(status: string | undefined): string {
  if (status === 'paid') return 'bg-emerald-50 text-emerald-700';
  if (status === 'earned') return 'bg-amber-50 text-amber-700';
  return 'bg-sky-50 text-sky-700';
}

export const ReferringMyReferralsView: React.FC<{
  initialTab?: 'patient' | 'commission';
}> = ({ initialTab = 'patient' }) => {
  const {
    currentTenant,
    radiologyOrders,
    labOrders,
    invoices,
    patientAppointments,
    physicianReferrals,
    authenticatedUser,
    currentUser
  } = useApp();
  const activeUser = authenticatedUser || currentUser;
  const [tab, setTab] = useState<'patient' | 'commission'>(initialTab);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | ReferralProgress>('all');
  const [commissionSearch, setCommissionSearch] = useState('');
  const [commissionStatus, setCommissionStatus] = useState('all');
  const [commissionDateFrom, setCommissionDateFrom] = useState('');
  const [commissionDateTo, setCommissionDateTo] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const myReferrals = useMemo(
    () =>
      physicianReferrals
        .filter((referral) => referral.physicianUserId === activeUser.id)
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
    [physicianReferrals, activeUser.id]
  );

  const orderFor = (referral: PhysicianReferral) =>
    radiologyOrders.find((order) => order.id === referral.radiologyOrderId) ||
    radiologyOrders.find(
      (order) =>
        order.patientId === referral.patientId &&
        (order.examName === referral.serviceSummary || referral.serviceSummary.includes(order.examName))
    ) ||
    null;

  const invoiceFor = (referral: PhysicianReferral) =>
    invoices.find((invoice) => invoice.id === referral.invoiceId) ||
    invoices.find(
      (invoice) => invoice.patientId === referral.patientId && invoice.items.some((item) => item.module === 'radiology')
    ) ||
    null;

  const appointmentFor = (referral: PhysicianReferral) =>
    patientAppointments.find(
      (appointment) =>
        appointment.patientId === referral.patientId &&
        (!referral.appointmentDate ||
          Math.abs(
            new Date(appointment.scheduledDate).getTime() - new Date(referral.appointmentDate).getTime()
          ) < 86_400_000)
    ) || null;

  const labOrderFor = (referral: PhysicianReferral) =>
    labOrders.find((order) => order.id === referral.labOrderId) ||
    labOrders.find(
      (order) =>
        order.patientId === referral.patientId &&
        referral.serviceSummary.includes(order.testNames[0] || '__none__')
    ) ||
    null;

  const progressFor = (referral: PhysicianReferral): ReferralProgress => {
    const appointment = appointmentFor(referral);
    if (appointment?.status === 'cancelled') return 'cancelled';
    const order = orderFor(referral);
    if (order) {
      if (order.status === 'checked_in') return 'checked_in';
      if (order.status === 'acquired') return 'in_progress';
      if (order.status === 'reported' || order.status === 'verified') return 'completed';
      return referral.appointmentDate ? 'scheduled' : 'submitted';
    }
    const labOrder = labOrderFor(referral);
    if (labOrder) {
      if (labOrder.status === 'cancelled') return 'cancelled';
      if (labOrder.status === 'in_progress') return 'in_progress';
      if (labOrder.status === 'verified' || labOrder.status === 'delivered') return 'completed';
      return 'scheduled';
    }
    return referral.appointmentDate ? 'scheduled' : 'submitted';
  };

  const eligibilityFor = (referral: PhysicianReferral) => {
    const order = orderFor(referral);
    const labOrder = labOrderFor(referral);
    const invoice = invoiceFor(referral);
    const completed = order
      ? ['acquired', 'reported', 'verified'].includes(order.status)
      : labOrder
      ? ['verified', 'delivered'].includes(labOrder.status)
      : false;
    const paid = Boolean(invoice && (invoice.status === 'paid' || invoice.balance <= 0.01));
    return { completed, paid, eligible: completed && paid, order, labOrder, invoice };
  };

  const money = (value: number) =>
    currentTenant.currency === 'GHS' ? `₵${value.toFixed(2)}` : `${currentTenant.currency} ${value.toFixed(2)}`;

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return myReferrals.filter((referral) => {
      if (statusFilter !== 'all' && progressFor(referral) !== statusFilter) return false;
      if (!term) return true;
      return [
        referral.referralNumber,
        referral.patientName,
        referral.serviceSummary,
        referral.physicianName
      ]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(term));
    });
    // The helper reads current orders/invoices/appointments.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [myReferrals, statusFilter, search, radiologyOrders, invoices, patientAppointments]);

  const commissionStatusFor = (referral: PhysicianReferral) =>
    resolveReferralCommissionStatus(referral, invoices);
  // Include processing referrals even before an amount is calculated, otherwise
  // the "Awaiting payment" card and history table undercount them.
  const commissionRows = myReferrals.filter(
    (referral) =>
      (referral.commissionAmount || 0) > 0 ||
      commissionStatusFor(referral) === 'processing'
  );
  const monthlyCommissions = Array.from({ length: 6 }).map((_, index) => {
    const date = new Date();
    date.setMonth(date.getMonth() - (5 - index));
    const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
    return {
      key,
      label: date.toLocaleDateString(undefined, { month: 'short' }),
      amount: commissionRows
        .filter((referral) => {
          const status = commissionStatusFor(referral);
          return (status === 'earned' || status === 'paid') && referral.createdAt.slice(0, 7) === key;
        })
        .reduce((sum, referral) => sum + (referral.commissionAmount || 0), 0)
    };
  });
  const maxMonthlyCommission = Math.max(...monthlyCommissions.map((item) => item.amount), 1);
  const payoutHistory = commissionRows
    .flatMap((referral) =>
      (referral.commissionPayouts || []).map((payout) => ({
        ...payout,
        referralNumber: referral.referralNumber
      }))
    )
    .sort((a, b) => new Date(b.paidAt).getTime() - new Date(a.paidAt).getTime());

  const commissionLines: CommissionLine[] = commissionRows.flatMap((referral): CommissionLine[] => {
    const status = commissionStatusFor(referral);
    const settlement = referral.commissionPayouts?.length
      ? `${referral.commissionPayouts[referral.commissionPayouts.length - 1].method.replace(/_/g, ' ')}${
          referral.commissionPayouts[referral.commissionPayouts.length - 1].reference
            ? ` · ${referral.commissionPayouts[referral.commissionPayouts.length - 1].reference}`
            : ''
        }`
      : '—';

    // Never expose the commission breakdown or amount until the invoice exists.
    if (status === 'processing') {
      return [
        {
          referralId: referral.referralNumber,
          patientName: referral.patientName,
          procedure: referral.serviceSummary,
          commission: 0,
          hasAmount: false,
          status,
          createdAt: referral.createdAt,
          settlement
        }
      ];
    }

    return (referral.commissionBreakdown && referral.commissionBreakdown.length > 0
      ? referral.commissionBreakdown
      : [
          {
            serviceCode: referral.serviceSummary,
            serviceName: referral.serviceSummary,
            commissionAmount: referral.commissionAmount || 0
          }
        ]
    ).map((line) => ({
      referralId: referral.referralNumber,
      patientName: referral.patientName,
      procedure: line.serviceName || referral.serviceSummary,
      commission: line.commissionAmount || 0,
      hasAmount: true,
      status,
      createdAt: referral.createdAt,
      settlement
    }));
  });

  const filteredCommissionLines = commissionLines.filter((line) => {
    if (commissionStatus !== 'all' && line.status !== commissionStatus) return false;
    const lineDate = line.createdAt.slice(0, 10);
    if (commissionDateFrom && lineDate < commissionDateFrom) return false;
    if (commissionDateTo && lineDate > commissionDateTo) return false;
    const term = commissionSearch.trim().toLowerCase();
    if (!term) return true;
    return [line.procedure, line.referralId, line.patientName, line.status, line.settlement]
      .filter(Boolean)
      .join(' ')
      .toLowerCase()
      .includes(term);
  });

  const referralPagination = useTablePagination(filtered, 10);
  const payoutPagination = useTablePagination(payoutHistory, 10);
  const commissionPagination = useTablePagination(filteredCommissionLines, 10);

  const commissionDateFilterActive = Boolean(commissionDateFrom || commissionDateTo);
  const commissionSummary = summarizeCommissionLines(
    commissionLines,
    commissionDateFrom,
    commissionDateTo
  );
  const {
    earnedUnpaid: earnedUnpaidTotal,
    processingCount,
    paid: paidTotal,
    lifetimeEarned: lifetimeEarnedTotal,
    inRange: commissionLinesInRange
  } = commissionSummary;
  const commissionStatusBars = (['earned', 'paid'] as const).map((status) => ({
    status,
    amount: commissionLinesInRange
      .filter((line) => line.status === status)
      .reduce((sum, line) => sum + line.commission, 0)
  }));
  const maxStatusBar = Math.max(...commissionStatusBars.map((item) => item.amount), 1);

  const downloadStatement = () => {
    const rows: string[][] = [
      ['Referral ID', 'Patient', 'Procedure', 'Commission', 'Status', 'Generated']
    ];
    commissionLines.forEach((line) => {
      rows.push([
        line.referralId,
        line.patientName,
        line.procedure,
        line.hasAmount ? line.commission.toFixed(2) : '',
        commissionLabel(line.status),
        new Date().toISOString()
      ]);
    });
    const csv = rows
      .map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
      .join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `commission-statement-${new Date().toISOString().slice(0, 10)}.csv`;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const selected = myReferrals.find((referral) => referral.id === selectedId) || null;
  const selectedOrder = selected ? orderFor(selected) : null;
  const selectedLabOrder = selected ? labOrderFor(selected) : null;
  const selectedInvoice = selected ? invoiceFor(selected) : null;
  const selectedAppointment = selected ? appointmentFor(selected) : null;
  const selectedProgress = selected ? progressFor(selected) : null;
  const selectedEligibility = selected ? eligibilityFor(selected) : null;
  const selectedCommissionStatus = selected ? commissionStatusFor(selected) : null;

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
            <ClipboardList className="h-5 w-5 text-[#2589FF]" />{' '}
            {tab === 'commission' ? 'My Commissions' : 'My Referrals'}
          </h2>
          <p className="text-xs text-slate-500">
            {tab === 'commission'
              ? 'Track earned, awaiting-payment and settled referral commissions.'
              : 'Monitor referred patients, procedure progress and commission earnings.'}
          </p>
        </div>
        <div className="flex items-center gap-1 rounded-xl border border-slate-200 bg-white p-1">
          <button
            type="button"
            onClick={() => setTab('patient')}
            className={`rounded-lg px-3 py-1.5 text-[11px] font-bold ${
              tab === 'patient' ? 'bg-[#2589FF] text-white' : 'text-slate-600 hover:bg-slate-50'
            }`}
          >
            Patient Referrals
          </button>
          <button
            type="button"
            onClick={() => setTab('commission')}
            className={`rounded-lg px-3 py-1.5 text-[11px] font-bold ${
              tab === 'commission' ? 'bg-[#2589FF] text-white' : 'text-slate-600 hover:bg-slate-50'
            }`}
          >
            Commission Earnings
          </button>
        </div>
      </div>

      {tab === 'patient' ? (
        <>
          <div className="flex flex-col gap-2 rounded-2xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center">
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search referrals, patients or procedures…"
              className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900 focus:border-[#2589FF] focus:outline-none"
            />
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
              className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900"
            >
              <option value="all">All referral statuses</option>
              <option value="submitted">Submitted</option>
              <option value="scheduled">Scheduled</option>
              <option value="checked_in">Checked In</option>
              <option value="in_progress">In Progress</option>
              <option value="completed">Completed</option>
              <option value="cancelled">Cancelled</option>
            </select>
            <span className="text-[11px] font-semibold text-slate-500">{filtered.length} shown</span>
          </div>

          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Referral ID</th>
                    <th className="px-4 py-3 font-semibold">Patient</th>
                    <th className="px-4 py-3 font-semibold">Procedure</th>
                    <th className="px-4 py-3 font-semibold">Appointment Date</th>
                    <th className="px-4 py-3 text-right font-semibold">Commission</th>
                    <th className="px-4 py-3 text-center font-semibold">Referral Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filtered.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-10 text-center text-slate-400">
                        No referrals match the filter.
                      </td>
                    </tr>
                  ) : (
                    referralPagination.paged.map((referral) => {
                      const progress = progressFor(referral);
                      const commissionStatus = commissionStatusFor(referral);
                      return (
                        <tr
                          key={referral.id}
                          onClick={() => setSelectedId(referral.id)}
                          className="cursor-pointer hover:bg-slate-50/70"
                        >
                          <td className="px-4 py-3">
                            <div className="font-mono font-bold text-slate-900">{referral.referralNumber}</div>
                            <div className="text-[10px] text-slate-400">
                              {new Date(referral.createdAt).toLocaleDateString()}
                            </div>
                          </td>
                          <td className="px-4 py-3 font-semibold text-slate-700">{referral.patientName}</td>
                          <td className="px-4 py-3 text-slate-600">{referral.serviceSummary}</td>
                          <td className="px-4 py-3 font-mono text-[11px] text-slate-500">
                            {referral.appointmentDate
                              ? new Date(referral.appointmentDate).toLocaleString()
                              : 'Not scheduled'}
                          </td>
                          <td className="px-4 py-3 text-right">
                            {commissionStatus === 'processing' ? (
                              <div className="text-[11px] font-bold uppercase text-sky-700">Awaiting payment</div>
                            ) : (
                              <div className="font-mono font-bold text-emerald-700">
                                {currentTenant.currency} {(referral.commissionAmount || 0).toFixed(2)}
                              </div>
                            )}
                            <div className="text-[10px] font-semibold uppercase text-slate-400">
                              {commissionStatus === 'processing' ? 'Awaiting invoice' : commissionLabel(commissionStatus)}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-center">
                            <span className={`rounded-lg px-2 py-1 text-[10px] font-bold uppercase ${progressStyle(progress)}`}>
                              {PROGRESS_LABELS[progress]}
                            </span>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
            <TablePagination
              page={referralPagination.page}
              pageSize={referralPagination.pageSize}
              total={filtered.length}
              onPageChange={referralPagination.setPage}
              onPageSizeChange={referralPagination.setPageSize}
            />
            <div className="border-t border-slate-100 bg-slate-50/60 px-4 py-2 text-[10px] text-slate-500">
              Click a referral to open full progress and commission details. Referral status and commission status are tracked separately.
            </div>
          </div>
        </>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Earned (unpaid)</div>
              <div className="mt-1 text-2xl font-extrabold tabular-nums text-emerald-700">{money(earnedUnpaidTotal)}</div>
              <div className="mt-1 text-[11px] text-slate-500">
                {commissionDateFilterActive
                  ? 'Earned in the selected dates, awaiting payout'
                  : 'Invoice fully paid, awaiting payout'}
              </div>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Awaiting payment</div>
              <div className="mt-1 text-2xl font-extrabold tabular-nums text-amber-700">
                {processingCount} referral{processingCount === 1 ? '' : 's'}
              </div>
              <div className="mt-1 text-[11px] text-slate-500">
                {commissionDateFilterActive
                  ? 'In the selected dates · commission hidden until the invoice is fully paid'
                  : 'Commission hidden until the invoice is fully paid'}
              </div>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Paid</div>
              <div className="mt-1 text-2xl font-extrabold tabular-nums text-sky-700">{money(paidTotal)}</div>
              <div className="mt-1 text-[11px] text-slate-500">
                {commissionDateFilterActive
                  ? 'Settled in the selected dates'
                  : 'Settled by the facility'}
              </div>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                {commissionDateFilterActive ? 'Total earned in range' : 'Lifetime earned'}
              </div>
              <div className="mt-1 text-2xl font-extrabold tabular-nums text-slate-900">{money(lifetimeEarnedTotal)}</div>
              <div className="mt-1 text-[11px] text-slate-500">
                {commissionDateFilterActive ? 'Earned + paid in the selected dates' : 'Earned unpaid + paid'}
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-sky-200 bg-sky-50 p-4 text-[11px] leading-relaxed text-sky-900">
            Commission becomes <strong>Earned</strong> only after the patient has fully paid the invoice and a
            receipt exists. It is then paid automatically when your payout account and the facility gateway are
            configured, otherwise finance can settle it. Every payout is recorded with its reference.
          </div>

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <h3 className="text-sm font-bold text-slate-900">Commission by status</h3>
              <div className="mt-4 space-y-3">
                {commissionStatusBars.map((item) => (
                  <div key={item.status}>
                    <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600">
                      <span className="capitalize">{item.status}</span>
                      <span className="font-mono text-slate-800">{money(item.amount)}</span>
                    </div>
                    <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-100">
                      <div
                        className={`h-full rounded-full ${
                          item.status === 'paid'
                            ? 'bg-emerald-500'
                            : item.status === 'earned'
                            ? 'bg-amber-500'
                            : 'bg-slate-400'
                        }`}
                        style={{ width: `${Math.max(4, (item.amount / maxStatusBar) * 100)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <h3 className="text-sm font-bold text-slate-900">Last six months</h3>
              <div className="mt-4 flex h-32 items-end gap-2">
                {monthlyCommissions.map((item) => (
                  <div key={item.key} className="flex flex-1 flex-col items-center gap-1">
                    <div className="text-[9px] font-mono text-slate-500">
                      {item.amount > 0 ? item.amount.toFixed(0) : ''}
                    </div>
                    <div className="flex h-20 w-full items-end rounded-t-lg bg-slate-100">
                      <div
                        className="w-full rounded-t-lg bg-sky-500"
                        style={{ height: `${Math.max(3, (item.amount / maxMonthlyCommission) * 100)}%` }}
                      />
                    </div>
                    <div className="text-[9px] font-semibold text-slate-500">{item.label}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
            <div className="border-b border-slate-100 px-4 py-3">
              <h3 className="text-sm font-bold text-slate-900">Payout history</h3>
              <p className="text-[11px] text-slate-500">Amounts actually settled to you, with method and reference.</p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Referral</th>
                    <th className="px-4 py-3 font-semibold">Method</th>
                    <th className="px-4 py-3 font-semibold">Reference</th>
                    <th className="px-4 py-3 font-semibold">Date</th>
                    <th className="px-4 py-3 text-right font-semibold">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {payoutHistory.length === 0 ? (
                    <tr><td colSpan={5} className="px-4 py-8 text-center text-slate-400">No payouts yet.</td></tr>
                  ) : (
                    payoutPagination.paged.map((payout) => (
                      <tr key={payout.id}>
                        <td className="px-4 py-2.5 font-mono text-slate-600">{payout.referralNumber}</td>
                        <td className="px-4 py-2.5 capitalize text-slate-700">{payout.method.replace(/_/g, ' ')}</td>
                        <td className="px-4 py-2.5 font-mono text-[11px] text-slate-500">{payout.reference || '—'}</td>
                        <td className="px-4 py-2.5 text-slate-500">{new Date(payout.paidAt).toLocaleString()}</td>
                        <td className="px-4 py-2.5 text-right font-mono font-semibold text-emerald-700">{money(payout.amount)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            <TablePagination
              page={payoutPagination.page}
              pageSize={payoutPagination.pageSize}
              total={payoutHistory.length}
              onPageChange={payoutPagination.setPage}
              onPageSizeChange={payoutPagination.setPageSize}
            />
          </div>

          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
            <div className="flex flex-col gap-2 border-b border-slate-100 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Commission History</h3>
                <p className="text-[11px] text-slate-500">Procedure-level calculations, not a flat referral count.</p>
              </div>
              <button
                type="button"
                onClick={downloadStatement}
                className="inline-flex items-center gap-1.5 self-start rounded-xl border border-slate-200 px-3 py-2 text-[11px] font-bold text-slate-700 hover:bg-slate-50"
              >
                <Download className="h-3.5 w-3.5" /> Download commission statement
              </button>
            </div>
            <div className="p-3">
              <TableToolbar
                search={commissionSearch}
                onSearchChange={setCommissionSearch}
                placeholder="Search procedure, referral, patient or settlement…"
                resultCount={filteredCommissionLines.length}
                resultLabel="commission line"
                onClear={() => {
                  setCommissionSearch('');
                  setCommissionStatus('all');
                  setCommissionDateFrom('');
                  setCommissionDateTo('');
                }}
                filters={[
                  {
                    key: 'status',
                    label: 'Filter by commission status',
                    value: commissionStatus,
                    onChange: setCommissionStatus,
                    options: [
                      { value: 'all', label: 'All statuses' },
                      { value: 'processing', label: 'Awaiting payment' },
                      { value: 'earned', label: 'Earned' },
                      { value: 'paid', label: 'Paid' }
                    ]
                  }
                ]}
              />
              <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] font-semibold text-slate-600">
                <span>Date range</span>
                <label className="flex items-center gap-1.5">
                  <span className="text-slate-400">From</span>
                  <input
                    type="date"
                    value={commissionDateFrom}
                    max={commissionDateTo || undefined}
                    onChange={(event) => setCommissionDateFrom(event.target.value)}
                    className="rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono text-[11px] text-slate-800"
                  />
                </label>
                <label className="flex items-center gap-1.5">
                  <span className="text-slate-400">To</span>
                  <input
                    type="date"
                    value={commissionDateTo}
                    min={commissionDateFrom || undefined}
                    onChange={(event) => setCommissionDateTo(event.target.value)}
                    className="rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono text-[11px] text-slate-800"
                  />
                </label>
                {(commissionDateFrom || commissionDateTo) && (
                  <button
                    type="button"
                    onClick={() => {
                      setCommissionDateFrom('');
                      setCommissionDateTo('');
                    }}
                    className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-[10px] font-bold text-slate-600 hover:bg-slate-50"
                  >
                    Clear range
                  </button>
                )}
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Procedure</th>
                    <th className="px-4 py-3 font-semibold">Referral</th>
                    <th className="px-4 py-3 text-right font-semibold">Commission</th>
                    <th className="px-4 py-3 text-center font-semibold">Status</th>
                    <th className="px-4 py-3 font-semibold">Settlement</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredCommissionLines.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-10 text-center text-slate-400">
                        {commissionLines.length === 0
                          ? 'No commission has been calculated for this facility yet.'
                          : 'No commission lines match the current search or filters.'}
                      </td>
                    </tr>
                  ) : (
                    commissionPagination.paged.map((line, index) => (
                      <tr key={`${line.referralId}-${index}`} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3 font-semibold text-slate-800">{line.procedure}</td>
                        <td className="px-4 py-3 font-mono text-[11px] text-slate-500">{line.referralId}</td>
                        <td className="px-4 py-3 text-right font-mono font-bold">
                          {line.hasAmount ? (
                            <span className="text-emerald-700">{money(line.commission)}</span>
                          ) : (
                            <span className="text-[10px] uppercase text-sky-700">Awaiting payment</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-center">
                          <span className={`rounded-lg px-2 py-1 text-[10px] font-bold uppercase ${commissionStyle(line.status)}`}>
                            {commissionLabel(line.status)}
                          </span>
                        </td>
                        <td className="px-4 py-3 font-mono text-[10px] text-slate-500">{line.settlement}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            <TablePagination
              page={commissionPagination.page}
              pageSize={commissionPagination.pageSize}
              total={filteredCommissionLines.length}
              onPageChange={commissionPagination.setPage}
              onPageSizeChange={commissionPagination.setPageSize}
            />
          </div>
        </>
      )}

      {selected && selectedProgress && selectedEligibility && (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-950/70 p-4 backdrop-blur-sm">
          <div className="my-8 w-full max-w-3xl space-y-4">
            <div className="rounded-2xl border border-slate-200 bg-white shadow-2xl">
              <div className="flex items-start justify-between gap-3 border-b border-slate-100 p-5">
                <div>
                  <h3 className="text-base font-bold text-slate-900">{selected.referralNumber}</h3>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    Submitted {new Date(selected.createdAt).toLocaleString()} · {selected.patientName}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedId(null)}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                  aria-label="Close referral details"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 gap-3 border-b border-slate-100 p-5 sm:grid-cols-3">
                <div className="rounded-xl bg-slate-50 p-3">
                  <div className="text-[10px] font-bold uppercase text-slate-400">Patient</div>
                  <div className="mt-1 text-xs font-semibold text-slate-800">{selected.patientName}</div>
                  <div className="text-[10px] text-slate-500">{selected.patientPhone}</div>
                </div>
                <div className="rounded-xl bg-slate-50 p-3">
                  <div className="text-[10px] font-bold uppercase text-slate-400">Referral progress</div>
                  <div className="mt-1">
                    <span className={`rounded-lg px-2 py-1 text-[10px] font-bold uppercase ${progressStyle(selectedProgress)}`}>
                      {PROGRESS_LABELS[selectedProgress]}
                    </span>
                  </div>
                  <div className="mt-1 text-[10px] text-slate-500">
                    Appointment: {selectedAppointment ? selectedAppointment.status : 'not booked'}
                  </div>
                </div>
                <div className="rounded-xl bg-slate-50 p-3">
                  <div className="text-[10px] font-bold uppercase text-slate-400">Commission</div>
                  {selectedCommissionStatus === 'processing' ? (
                    <div className="mt-1 text-[11px] font-bold uppercase text-sky-700">Awaiting payment</div>
                  ) : (
                    <div className="mt-1 font-mono text-sm font-bold text-emerald-700">
                      {money(selected.commissionAmount || 0)}
                    </div>
                  )}
                  <div className={`mt-1 inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${commissionStyle(selectedCommissionStatus || undefined)}`}>
                    {commissionLabel(selectedCommissionStatus || undefined)}
                  </div>
                  <div className="text-[10px] text-slate-500">
                    {selectedCommissionStatus === 'paid'
                      ? 'settled'
                      : selectedCommissionStatus === 'earned'
                      ? 'ready for finance payout'
                      : 'awaiting full payment'}
                  </div>
                </div>
              </div>

              <div className="space-y-4 p-5 text-xs">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <div className="text-[10px] font-bold uppercase text-slate-400">Referred procedures</div>
                    <div className="mt-1 text-slate-700">{selected.serviceSummary}</div>
                  </div>
                  <div>
                    <div className="text-[10px] font-bold uppercase text-slate-400">Appointment date</div>
                    <div className="mt-1 text-slate-700">
                      {selected.appointmentDate ? new Date(selected.appointmentDate).toLocaleString() : 'Not scheduled'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] font-bold uppercase text-slate-400">Diagnostic status</div>
                    <div className="mt-1 capitalize text-slate-700">
                      {selectedOrder
                        ? selectedOrder.status.replace(/_/g, ' ')
                        : selectedLabOrder
                        ? selectedLabOrder.status.replace(/_/g, ' ')
                        : 'not started'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] font-bold uppercase text-slate-400">Report availability</div>
                    <div className="mt-1 text-slate-700">
                      {selectedOrder?.status === 'verified' ||
                      (selectedLabOrder ? hasReleasedLabReport(selectedLabOrder) : false)
                        ? selectedLabOrder?.status === 'partially_released'
                          ? 'Partially released report available (pending tests will follow)'
                          : 'Released report available'
                        : selectedOrder?.status === 'reported'
                        ? 'Preliminary report only'
                        : 'Not available'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] font-bold uppercase text-slate-400">Commission eligibility</div>
                    <div className="mt-1 text-slate-700">
                      {selectedCommissionStatus === 'paid'
                        ? 'Commission paid'
                        : selectedCommissionStatus === 'earned'
                        ? 'Earned after full payment; awaiting finance payout'
                        : 'Awaiting payment — commission is earned when the invoice is fully paid'}
                    </div>
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
                  <div className="text-[10px] font-bold uppercase text-slate-400">Commission calculation</div>
                  {selectedCommissionStatus === 'processing' ? (
                    <div className="mt-2 rounded-lg border border-sky-200 bg-sky-50 p-3 text-[11px] text-sky-800">
                      Commission amount and composition stay hidden until the invoice for this referral is
                      fully paid.
                    </div>
                  ) : selected.commissionBreakdown && selected.commissionBreakdown.length > 0 ? (
                    <div className="mt-2 space-y-1">
                      {selected.commissionBreakdown.map((line, index) => (
                        <div key={`${line.serviceCode}-${index}`} className="flex items-center justify-between gap-2 text-[11px]">
                          <span className="text-slate-600">{line.serviceName}</span>
                          <span className="font-mono font-bold text-slate-900">{money(line.commissionAmount)}</span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="mt-1 text-[11px] text-slate-600">
                      {selected.commissionType === 'percentage'
                        ? `${selected.commissionRate}% of the procedure value`
                        : `Fixed ${currentTenant.currency} ${selected.commissionRate} commission`}
                    </div>
                  )}
                  <div className="mt-2 text-[10px] text-slate-500">
                    Invoice {selectedInvoice?.invoiceNumber || 'not linked'} ·{' '}
                    {selectedInvoice ? selectedInvoice.status : 'not raised'} · balance{' '}
                    {selectedInvoice ? money(selectedInvoice.balance) : '—'}
                  </div>
                  {selected.commissionPayouts && selected.commissionPayouts.length > 0 && (
                    <div className="mt-2 space-y-1 rounded-lg bg-emerald-50 p-2 text-[10px] text-emerald-900">
                      {selected.commissionPayouts.map((payout) => (
                        <div key={payout.id} className="flex items-center justify-between gap-2">
                          <span>
                            {payout.method.replace(/_/g, ' ')} · {new Date(payout.paidAt).toLocaleDateString()}
                          </span>
                          <span className="font-mono font-bold">
                            {money(payout.amount)}
                            {payout.reference ? ` · ${payout.reference}` : ''}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
