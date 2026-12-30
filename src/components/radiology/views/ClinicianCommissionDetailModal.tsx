import React, { useMemo, useState } from 'react';
import { Download, X } from 'lucide-react';
import { RowAction } from '../../common/RowAction';
import { PaginatedTableRows } from '../../common/TablePagination';
import { RightDrawer } from '../../common/RightDrawer';
import { countReferralProcedures } from '../../../utils/referralCommission';
import type { PhysicianReferral } from '../../../types';

export interface ClinicianCommissionSummary {
  physicianUserId: string;
  physicianName: string;
  physicianPublicId?: string;
  physicianEmail: string;
  licenseNumber: string;
  referrals: PhysicianReferral[];
  lastReferralAt: string;
}

interface ClinicianCommissionDetailModalProps {
  clinician: ClinicianCommissionSummary;
  currency: string;
  canManage: boolean;
  canViewReferredValue: boolean;
  busyReferral: string | null;
  onMarkCommission: (referralId: string, status: 'pending' | 'earned' | 'paid') => void;
  onClose: () => void;
}

type ModalTab = 'referrals' | 'procedures' | 'payouts';

const money = (currency: string, value: number) => `${currency} ${value.toFixed(2)}`;

const statusLabel = (status: string | undefined) => {
  if (status === 'paid') return 'Paid';
  if (status === 'earned') return 'Earned';
  return 'Awaiting payment';
};

const statusStyle = (status: string | undefined) => {
  if (status === 'paid') return 'bg-emerald-50 text-emerald-700';
  if (status === 'earned') return 'bg-amber-50 text-amber-700';
  return 'bg-slate-100 text-slate-500';
};

export const ClinicianCommissionDetailModal: React.FC<ClinicianCommissionDetailModalProps> = ({
  clinician,
  currency,
  canManage,
  canViewReferredValue,
  busyReferral,
  onMarkCommission,
  onClose
}) => {
  const [tab, setTab] = useState<ModalTab>('referrals');

  const referrals = useMemo(
    () =>
      [...clinician.referrals].sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      ),
    [clinician.referrals]
  );

  const totals = useMemo(() => {
    let procedures = 0;
    let referredValue = 0;
    let commissionEarned = 0;
    let commissionOutstanding = 0;
    let commissionPaid = 0;
    let pending = 0;
    referrals.forEach((referral) => {
      procedures += countReferralProcedures(referral);
      referredValue += referral.totalCost || 0;
      const commission = referral.commissionAmount || 0;
      if (referral.commissionStatus === 'paid') {
        commissionEarned += commission;
        commissionPaid += commission;
      } else if (referral.commissionStatus === 'earned') {
        commissionEarned += commission;
        commissionOutstanding += commission;
      } else {
        pending += 1;
      }
    });
    return {
      referrals: referrals.length,
      procedures,
      referredValue,
      commissionEarned,
      commissionOutstanding,
      commissionPaid,
      pending
    };
  }, [referrals]);

  const procedureLines = useMemo(
    () =>
      referrals.flatMap((referral) => {
        const lines =
          referral.commissionBreakdown && referral.commissionBreakdown.length > 0
            ? referral.commissionBreakdown
            : [
                {
                  serviceCode: referral.serviceSummary,
                  serviceName: referral.serviceSummary,
                  commissionType: referral.commissionType || 'percentage',
                  commissionRate: referral.commissionRate || 0,
                  baseAmount: referral.totalCost || 0,
                  commissionAmount: referral.commissionAmount || 0
                }
              ];
        return lines.map((line, index) => ({
          key: `${referral.id}-${index}`,
          referralNumber: referral.referralNumber,
          patientName: referral.patientName,
          procedure: line.serviceName || referral.serviceSummary,
          serviceCode: line.serviceCode,
          baseAmount: line.baseAmount || 0,
          commissionType: line.commissionType,
          commissionRate: line.commissionRate || 0,
          commissionAmount: line.commissionAmount || 0,
          status: referral.commissionStatus || 'pending'
        }));
      }),
    [referrals]
  );

  const payouts = useMemo(
    () =>
      referrals
        .flatMap((referral) =>
          (referral.commissionPayouts || []).map((payout) => ({
            ...payout,
            referralNumber: referral.referralNumber,
            patientName: referral.patientName
          }))
        )
        .sort((a, b) => new Date(b.paidAt).getTime() - new Date(a.paidAt).getTime()),
    [referrals]
  );

  const downloadStatement = () => {
    const header = [
      'Referral ID',
      'Patient',
      'Referral date',
      'Procedures',
      ...(canViewReferredValue ? ['Referred value'] : []),
      'Commission',
      'Status'
    ];
    const rows: string[][] = [header];
    referrals.forEach((referral) => {
      rows.push([
        referral.referralNumber,
        referral.patientName,
        new Date(referral.createdAt).toISOString().slice(0, 10),
        referral.serviceSummary,
        ...(canViewReferredValue ? [(referral.totalCost || 0).toFixed(2)] : []),
        (referral.commissionAmount || 0).toFixed(2),
        statusLabel(referral.commissionStatus)
      ]);
    });
    const csv = rows
      .map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
      .join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `clinician-commission-${clinician.physicianName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')}-${new Date().toISOString().slice(0, 10)}.csv`;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const statCards = [
    { label: 'Referrals', value: String(totals.referrals), hint: `${totals.pending} pending` },
    { label: 'Procedures', value: String(totals.procedures), hint: 'Billable procedure lines' },
    ...(canViewReferredValue
      ? [{ label: 'Referred value', value: money(currency, totals.referredValue), hint: 'Quoted services' }]
      : []),
    { label: 'Commission earned', value: money(currency, totals.commissionEarned), hint: 'Earned and paid' },
    { label: 'Outstanding', value: money(currency, totals.commissionOutstanding), hint: 'Earned, not yet paid' },
    { label: 'Paid', value: money(currency, totals.commissionPaid), hint: 'Settled to date' }
  ];

  const tabs: Array<{ id: ModalTab; label: string; count: number }> = [
    { id: 'referrals', label: 'Referrals', count: referrals.length },
    { id: 'procedures', label: 'Procedures & Commission', count: procedureLines.length },
    { id: 'payouts', label: 'Payouts', count: payouts.length }
  ];

  return (
    <RightDrawer open onClose={onClose} widthClassName="max-w-6xl" zClassName="z-[80]">
        <div className="flex flex-col gap-3 border-b border-slate-100 p-5 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <div className="text-[10px] font-bold uppercase tracking-wide text-slate-400">
              Referring clinician
            </div>
            <h3 className="mt-0.5 text-lg font-bold text-slate-900">
              {clinician.physicianName}
              {clinician.physicianPublicId ? (
                <span className="ml-2 font-mono text-[11px] font-bold text-slate-400">
                  ID {clinician.physicianPublicId}
                </span>
              ) : null}
            </h3>
            <p className="mt-0.5 text-[11px] text-slate-500">
              {clinician.licenseNumber}
              {clinician.physicianEmail ? ` · ${clinician.physicianEmail}` : ''}
            </p>
          </div>
          <div className="flex items-center gap-2 self-start">
            <button
              type="button"
              onClick={downloadStatement}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-[11px] font-bold text-slate-700 hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5" /> Download statement
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              aria-label="Close clinician details"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
            {statCards.map((stat) => (
              <div key={stat.label} className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                <div className="text-[9px] font-bold uppercase tracking-wide text-slate-400">{stat.label}</div>
                <div className="mt-1 truncate font-mono text-sm font-extrabold tabular-nums text-slate-900">
                  {stat.value}
                </div>
                <div className="mt-0.5 truncate text-[9px] text-slate-500">{stat.hint}</div>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1 rounded-xl border border-slate-200 bg-white p-1">
            {tabs.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[11px] font-bold ${
                  tab === item.id ? 'bg-[#2589FF] text-white' : 'text-slate-600 hover:bg-slate-50'
                }`}
              >
                {item.label}
                <span
                  className={`rounded px-1.5 py-0.5 text-[9px] ${
                    tab === item.id ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-500'
                  }`}
                >
                  {item.count}
                </span>
              </button>
            ))}
          </div>

          {tab === 'referrals' && (
            <div className="overflow-hidden rounded-xl border border-slate-200">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[980px] text-left text-xs">
                  <thead className="border-b border-slate-100 bg-slate-50 text-slate-500">
                    <tr>
                      <th className="px-3 py-2.5 font-semibold">Referral</th>
                      <th className="px-3 py-2.5 font-semibold">Patient</th>
                      <th className="px-3 py-2.5 font-semibold">Date</th>
                      <th className="px-3 py-2.5 font-semibold">Procedures</th>
                      {canViewReferredValue && (
                        <th className="px-3 py-2.5 text-right font-semibold">Value</th>
                      )}
                      <th className="px-3 py-2.5 text-right font-semibold">Commission</th>
                      <th className="px-3 py-2.5 text-center font-semibold">Status</th>
                      <th className="px-3 py-2.5 text-right font-semibold">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {referrals.length === 0 ? (
                      <tr>
                        <td colSpan={canViewReferredValue ? 8 : 7} className="px-4 py-8 text-center text-slate-400">
                          No referrals for this clinician.
                        </td>
                      </tr>
                    ) : (
                      <PaginatedTableRows
                        items={referrals}
                        colSpan={canViewReferredValue ? 8 : 7}
                        renderRow={(referral) => {
                        const status = referral.commissionStatus || 'pending';
                        return (
                          <tr key={referral.id} className="hover:bg-slate-50/70">
                            <td className="px-3 py-2.5">
                              <div className="font-mono font-bold text-slate-800">
                                {referral.referralNumber}
                              </div>
                              <div className="text-[10px] text-slate-400">{referral.priority}</div>
                            </td>
                            <td className="px-3 py-2.5 font-semibold text-slate-700">
                              {referral.patientName}
                            </td>
                            <td className="px-3 py-2.5 font-mono text-[10px] text-slate-500">
                              {new Date(referral.createdAt).toLocaleDateString()}
                            </td>
                            <td className="max-w-[240px] px-3 py-2.5 text-slate-600">
                              <div className="line-clamp-2">{referral.serviceSummary}</div>
                              <div className="text-[10px] text-slate-400">
                                {countReferralProcedures(referral)} procedure
                                {countReferralProcedures(referral) === 1 ? '' : 's'}
                              </div>
                            </td>
                            {canViewReferredValue && (
                              <td className="px-3 py-2.5 text-right font-mono text-slate-700">
                                {money(currency, referral.totalCost || 0)}
                              </td>
                            )}
                            <td className="px-3 py-2.5 text-right font-mono font-bold text-emerald-700">
                              {money(currency, referral.commissionAmount || 0)}
                            </td>
                            <td className="px-3 py-2.5 text-center">
                              <span
                                className={`inline-flex rounded-md px-2 py-0.5 text-[9px] font-bold uppercase ${statusStyle(
                                  status
                                )}`}
                              >
                                {statusLabel(status)}
                              </span>
                            </td>
                            <td className="px-3 py-2.5 text-right">
                              {canManage && status !== 'paid' ? (
                                <RowAction
                                  variant="success"
                                  disabled={busyReferral === referral.id}
                                  onClick={() =>
                                    onMarkCommission(referral.id, status === 'pending' ? 'earned' : 'paid')
                                  }
                                >
                                  {status === 'pending' ? 'Mark earned' : 'Mark paid'}
                                </RowAction>
                              ) : (
                                <span className="text-[10px] font-semibold text-slate-400">Settled</span>
                              )}
                            </td>
                          </tr>
                        );
                        }}
                      />
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {tab === 'procedures' && (
            <div className="overflow-hidden rounded-xl border border-slate-200">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[900px] text-left text-xs">
                  <thead className="border-b border-slate-100 bg-slate-50 text-slate-500">
                    <tr>
                      <th className="px-3 py-2.5 font-semibold">Procedure</th>
                      <th className="px-3 py-2.5 font-semibold">Referral / patient</th>
                      {canViewReferredValue && (
                        <th className="px-3 py-2.5 text-right font-semibold">Base amount</th>
                      )}
                      <th className="px-3 py-2.5 text-right font-semibold">Rate</th>
                      <th className="px-3 py-2.5 text-right font-semibold">Commission</th>
                      <th className="px-3 py-2.5 text-center font-semibold">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {procedureLines.length === 0 ? (
                      <tr>
                        <td colSpan={canViewReferredValue ? 6 : 5} className="px-4 py-8 text-center text-slate-400">
                          No procedure commission lines for this clinician.
                        </td>
                      </tr>
                    ) : (
                      <PaginatedTableRows
                        items={procedureLines}
                        colSpan={canViewReferredValue ? 6 : 5}
                        renderRow={(line) => (
                        <tr key={line.key} className="hover:bg-slate-50/70">
                          <td className="px-3 py-2.5">
                            <div className="font-semibold text-slate-800">{line.procedure}</div>
                            <div className="font-mono text-[10px] text-slate-400">{line.serviceCode}</div>
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="font-mono text-[11px] text-slate-600">{line.referralNumber}</div>
                            <div className="text-[10px] text-slate-400">{line.patientName}</div>
                          </td>
                          {canViewReferredValue && (
                            <td className="px-3 py-2.5 text-right font-mono text-slate-700">
                              {money(currency, line.baseAmount)}
                            </td>
                          )}
                          <td className="px-3 py-2.5 text-right font-mono text-slate-500">
                            {line.commissionType === 'percentage'
                              ? `${line.commissionRate}%`
                              : money(currency, line.commissionRate)}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono font-bold text-emerald-700">
                            {money(currency, line.commissionAmount)}
                          </td>
                          <td className="px-3 py-2.5 text-center">
                            <span
                              className={`inline-flex rounded-md px-2 py-0.5 text-[9px] font-bold uppercase ${statusStyle(
                                line.status
                              )}`}
                            >
                              {statusLabel(line.status)}
                            </span>
                          </td>
                        </tr>
                        )}
                      />
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {tab === 'payouts' && (
            <div className="overflow-hidden rounded-xl border border-slate-200">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[760px] text-left text-xs">
                  <thead className="border-b border-slate-100 bg-slate-50 text-slate-500">
                    <tr>
                      <th className="px-3 py-2.5 font-semibold">Date</th>
                      <th className="px-3 py-2.5 font-semibold">Referral</th>
                      <th className="px-3 py-2.5 font-semibold">Patient</th>
                      <th className="px-3 py-2.5 font-semibold">Method</th>
                      <th className="px-3 py-2.5 font-semibold">Reference</th>
                      <th className="px-3 py-2.5 text-right font-semibold">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {payouts.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                          No commission payouts recorded for this clinician.
                        </td>
                      </tr>
                    ) : (
                      <PaginatedTableRows
                        items={payouts}
                        colSpan={6}
                        renderRow={(payout) => (
                        <tr key={payout.id} className="hover:bg-slate-50/70">
                          <td className="px-3 py-2.5 text-slate-500">
                            {new Date(payout.paidAt).toLocaleString()}
                          </td>
                          <td className="px-3 py-2.5 font-mono text-slate-600">{payout.referralNumber}</td>
                          <td className="px-3 py-2.5 font-semibold text-slate-700">{payout.patientName}</td>
                          <td className="px-3 py-2.5 capitalize text-slate-600">
                            {payout.method.replace(/_/g, ' ')}
                          </td>
                          <td className="px-3 py-2.5 font-mono text-[11px] text-slate-500">
                            {payout.reference || payout.providerReference || '—'}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono font-bold text-emerald-700">
                            {money(currency, payout.amount)}
                          </td>
                        </tr>
                        )}
                      />
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
    </RightDrawer>
  );
};
