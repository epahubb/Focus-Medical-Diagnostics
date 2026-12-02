import React from 'react';
import { Pencil, Plus, Receipt, UserCheck, X } from 'lucide-react';
import { RowAction } from '../common/RowAction';
import type {
  ProcedureAssignment,
  StaffCompensationProfile,
  StaffEarning,
  StaffProcedureRate,
  StaffSalaryPayment
} from '../../types/staffCompensation';

interface StaffWorkerDetailModalProps {
  profile: StaffCompensationProfile;
  staffName: string;
  staffRole: string;
  currency: string;
  rates: StaffProcedureRate[];
  assignments: ProcedureAssignment[];
  earnings: StaffEarning[];
  salaryPayments: StaffSalaryPayment[];
  canManage: boolean;
  canAssign: boolean;
  onClose: () => void;
  onEditProfile: () => void;
  onAddRate: () => void;
  onAssignWork: () => void;
}

const statusBadge = (status: string) => {
  if (status === 'completed' || status === 'paid' || status === 'earned') {
    return 'border-emerald-200 bg-emerald-50 text-emerald-700';
  }
  if (status === 'cancelled' || status === 'void') {
    return 'border-slate-200 bg-slate-100 text-slate-500';
  }
  if (status === 'pending' || status === 'accrued' || status === 'assigned' || status === 'in_progress') {
    return 'border-amber-200 bg-amber-50 text-amber-800';
  }
  return 'border-slate-200 bg-white text-slate-600';
};

export const StaffWorkerDetailModal: React.FC<StaffWorkerDetailModalProps> = ({
  profile,
  staffName,
  staffRole,
  currency,
  rates,
  assignments,
  earnings,
  salaryPayments,
  canManage,
  canAssign,
  onClose,
  onEditProfile,
  onAddRate,
  onAssignWork
}) => {
  const today = new Date().toISOString().slice(0, 10);
  const dayLabels: Record<number, string> = {
    1: 'Mon',
    2: 'Tue',
    3: 'Wed',
    4: 'Thu',
    5: 'Fri',
    6: 'Sat',
    7: 'Sun'
  };
  const scheduleLabel =
    profile.workingDays && profile.workingDays.length > 0
      ? profile.workingDays.map((day) => dayLabels[day] || String(day)).join(', ')
      : 'No restriction';
  const todayWeekday = (() => {
    const day = new Date(`${today}T00:00:00.000Z`).getUTCDay();
    return day === 0 ? 7 : day;
  })();
  const worksToday =
    !profile.workingDays ||
    profile.workingDays.length === 0 ||
    profile.workingDays.includes(todayWeekday);
  const contractActive =
    (!profile.contractStart || today >= profile.contractStart.slice(0, 10)) &&
    (!profile.contractEnd || today <= profile.contractEnd.slice(0, 10));
  const workerRates = rates.filter(
    (rate) => rate.userId === profile.userId || (!rate.userId && rate.role === staffRole)
  );
  const hasRate = workerRates.some((rate) => rate.active) || profile.defaultProcedureFee > 0;
  const payoutConfigured =
    profile.payoutProvider === 'manual' || Boolean(profile.payoutNetwork && profile.payoutAccount);
  const procedurePayExpected =
    profile.employmentType === 'contract' || profile.payBasis !== 'salary';
  const setupChecks = [
    { label: 'Active profile', ok: profile.active },
    ...(profile.employmentType === 'contract'
      ? [{ label: 'Contract in date', ok: contractActive }]
      : []),
    ...(procedurePayExpected
      ? [
          { label: 'Procedure pay enabled', ok: profile.payBasis !== 'salary' },
          { label: 'Pay rate configured', ok: hasRate }
        ]
      : []),
    { label: 'Payout method configured', ok: payoutConfigured }
  ];
  const workerAssignments = assignments.filter((item) => item.assignedUserId === profile.userId);
  const workerEarnings = earnings.filter((item) => item.userId === profile.userId);
  const workerSalary = salaryPayments.filter((item) => item.userId === profile.userId);
  const outstanding = workerEarnings
    .filter((item) => item.status === 'earned')
    .reduce((sum, item) => sum + item.amount, 0);
  const paidEarnings = workerEarnings
    .filter((item) => item.status === 'paid')
    .reduce((sum, item) => sum + item.amount, 0);
  const pendingSalary = workerSalary
    .filter((item) => item.status === 'pending' && item.kind !== 'deduction')
    .reduce((sum, item) => sum + item.amount, 0);
  const payoutRows = [
    ...workerEarnings
      .filter((item) => item.paidAt)
      .map((item) => ({
        id: item.id,
        date: item.paidAt || '',
        source: 'Procedure earning',
        amount: item.amount,
        method: item.payoutProvider || 'manual',
        reference: item.payoutReference || '—'
      })),
    ...workerSalary
      .filter((item) => item.paidAt)
      .map((item) => ({
        id: item.id,
        date: item.paidAt || '',
        source: item.kind === 'salary' ? 'Salary' : item.kind,
        amount: item.amount,
        method: item.payoutProvider || 'manual',
        reference: item.payoutReference || '—'
      }))
  ].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-950/70 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={`Contract worker details for ${staffName}`}
    >
      <div className="my-8 w-full max-w-5xl rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex flex-col gap-3 border-b border-slate-100 p-5 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <div className="text-[10px] font-bold uppercase tracking-wide text-slate-400">
              {profile.employmentType === 'contract' ? 'Contract staff' : 'Permanent staff'}
            </div>
            <h3 className="mt-0.5 text-lg font-bold text-slate-900">{staffName}</h3>
            <p className="mt-0.5 text-[11px] text-slate-500">
              {staffRole.replace(/_/g, ' ')} · {profile.employmentType} · {profile.payBasis.replace(/_/g, ' ')} ·{' '}
              {scheduleLabel} · {worksToday ? 'available today' : 'off today'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 self-start">
            {canManage && (
              <RowAction variant="secondary" icon={<Pencil className="h-3 w-3" />} onClick={onEditProfile}>
                Edit profile
              </RowAction>
            )}
            {canManage && (
              <RowAction variant="secondary" icon={<Receipt className="h-3 w-3" />} onClick={onAddRate}>
                Add pay rate
              </RowAction>
            )}
            {canAssign && (
              <RowAction variant="primary" icon={<Plus className="h-3 w-3" />} onClick={onAssignWork}>
                Assign work
              </RowAction>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              aria-label="Close worker details"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="space-y-4 p-5">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              { label: 'Contract', value: contractActive ? 'In date' : 'Outside dates' },
              { label: 'Assignments', value: String(workerAssignments.length) },
              { label: 'Outstanding earnings', value: `${currency} ${outstanding.toFixed(2)}` },
              { label: 'Pending salary', value: `${currency} ${pendingSalary.toFixed(2)}` }
            ].map((item) => (
              <div key={item.label} className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                <div className="text-[9px] font-bold uppercase tracking-wide text-slate-400">{item.label}</div>
                <div className="mt-1 truncate font-mono text-sm font-extrabold text-slate-900">{item.value}</div>
              </div>
            ))}
          </div>

          <div className="rounded-xl border border-slate-200 p-4">
            <h4 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-600">
              <UserCheck className="h-3.5 w-3.5 text-[#2589FF]" /> Setup checklist
            </h4>
            <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">
              {setupChecks.map((check) => (
                <div
                  key={check.label}
                  className={`rounded-lg border px-2.5 py-2 text-[10px] font-semibold ${
                    check.ok
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                      : 'border-amber-200 bg-amber-50 text-amber-900'
                  }`}
                >
                  {check.ok ? '✓' : '•'} {check.label}
                </div>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="overflow-hidden rounded-xl border border-slate-200">
              <div className="border-b border-slate-100 bg-slate-50 px-3 py-2 text-[10px] font-bold uppercase tracking-wide text-slate-500">
                Pay rates
              </div>
              <div className="max-h-56 overflow-y-auto">
                <table className="w-full text-left text-[11px]">
                  <thead className="bg-white text-slate-500">
                    <tr>
                      <th className="px-3 py-2 font-semibold">Procedure</th>
                      <th className="px-3 py-2 text-right font-semibold">Fee</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {workerRates.length === 0 ? (
                      <tr>
                        <td colSpan={2} className="px-3 py-6 text-center text-slate-400">
                          No rates configured.
                        </td>
                      </tr>
                    ) : (
                      workerRates.map((rate) => (
                        <tr key={rate.id}>
                          <td className="px-3 py-2">
                            <div className="font-semibold text-slate-700">{rate.serviceName}</div>
                            <div className="font-mono text-[9px] text-slate-400">
                              {rate.userId ? 'Personal' : `Role: ${rate.role}`} · {rate.serviceCode}
                            </div>
                          </td>
                          <td className="px-3 py-2 text-right font-mono text-slate-800">
                            {currency} {rate.feeAmount.toFixed(2)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="overflow-hidden rounded-xl border border-slate-200">
              <div className="border-b border-slate-100 bg-slate-50 px-3 py-2 text-[10px] font-bold uppercase tracking-wide text-slate-500">
                Recent work
              </div>
              <div className="max-h-56 overflow-y-auto">
                <table className="w-full text-left text-[11px]">
                  <thead className="bg-white text-slate-500">
                    <tr>
                      <th className="px-3 py-2 font-semibold">Procedure</th>
                      <th className="px-3 py-2 font-semibold">Status</th>
                      <th className="px-3 py-2 text-right font-semibold">Fee</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {workerAssignments.length === 0 ? (
                      <tr>
                        <td colSpan={3} className="px-3 py-6 text-center text-slate-400">
                          No assignments yet.
                        </td>
                      </tr>
                    ) : (
                      workerAssignments.slice(0, 10).map((assignment) => (
                        <tr key={assignment.id}>
                          <td className="px-3 py-2">
                            <div className="font-semibold text-slate-700">{assignment.serviceName}</div>
                            <div className="font-mono text-[9px] text-slate-400">{assignment.serviceCode}</div>
                          </td>
                          <td className="px-3 py-2">
                            <span
                              className={`rounded-full border px-1.5 py-0.5 text-[8px] font-bold uppercase ${statusBadge(
                                assignment.status
                              )}`}
                            >
                              {assignment.status.replace(/_/g, ' ')}
                            </span>
                          </td>
                          <td className="px-3 py-2 text-right font-mono text-slate-800">
                            {currency} {assignment.feeAmount.toFixed(2)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          <div className="overflow-hidden rounded-xl border border-slate-200">
            <div className="border-b border-slate-100 bg-slate-50 px-3 py-2 text-[10px] font-bold uppercase tracking-wide text-slate-500">
              Payout history
            </div>
            <div className="max-h-56 overflow-y-auto">
              <table className="w-full text-left text-[11px]">
                <thead className="bg-white text-slate-500">
                  <tr>
                    <th className="px-3 py-2 font-semibold">Date</th>
                    <th className="px-3 py-2 font-semibold">Source</th>
                    <th className="px-3 py-2 font-semibold">Method</th>
                    <th className="px-3 py-2 font-semibold">Reference</th>
                    <th className="px-3 py-2 text-right font-semibold">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {payoutRows.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-3 py-6 text-center text-slate-400">
                        No payouts recorded.
                      </td>
                    </tr>
                  ) : (
                    payoutRows.map((row) => (
                      <tr key={row.id}>
                        <td className="px-3 py-2 text-slate-500">
                          {new Date(row.date).toLocaleDateString()}
                        </td>
                        <td className="px-3 py-2 capitalize text-slate-700">{row.source}</td>
                        <td className="px-3 py-2 capitalize text-slate-600">{row.method.replace(/_/g, ' ')}</td>
                        <td className="px-3 py-2 font-mono text-[10px] text-slate-500">{row.reference}</td>
                        <td className="px-3 py-2 text-right font-mono font-semibold text-emerald-700">
                          {currency} {row.amount.toFixed(2)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="text-right text-[10px] text-slate-400">
            Paid procedure earnings {currency} {paidEarnings.toFixed(2)}
          </div>
        </div>
      </div>
    </div>
  );
};
