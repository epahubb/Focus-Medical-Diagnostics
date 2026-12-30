import React, { useMemo } from 'react';
import { HandCoins, X } from 'lucide-react';
import { PaginatedTableRows } from '../../common/TablePagination';
import { RightDrawer } from '../../common/RightDrawer';
import type { PhysicianReferral } from '../../../types';

interface CommissionEarnedDetailModalProps {
  referrals: PhysicianReferral[];
  currency: string;
  canViewReferredValue: boolean;
  onClose: () => void;
}

interface CommissionLine {
  key: string;
  referralNumber: string;
  patientName: string;
  physicianName: string;
  physicianPublicId: string;
  createdAt: string;
  procedure: string;
  serviceCode: string;
  baseAmount: number;
  commissionType: string;
  commissionRate: number;
  commissionAmount: number;
  status: 'earned' | 'paid';
}

const money = (currency: string, value: number) => `${currency} ${value.toFixed(2)}`;

const statusStyle = (status: 'earned' | 'paid') =>
  status === 'paid' ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700';

export const CommissionEarnedDetailModal: React.FC<CommissionEarnedDetailModalProps> = ({
  referrals,
  currency,
  canViewReferredValue,
  onClose
}) => {
  const earnedReferrals = useMemo(
    () =>
      referrals
        .filter(
          (referral) =>
            referral.commissionStatus === 'earned' || referral.commissionStatus === 'paid'
        )
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
    [referrals]
  );

  const lines = useMemo<CommissionLine[]>(
    () =>
      earnedReferrals.flatMap((referral) => {
        const breakdown =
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
        return breakdown.map((line, index) => ({
          key: `${referral.id}-${index}`,
          referralNumber: referral.referralNumber,
          patientName: referral.patientName,
          physicianName: referral.physicianName,
          physicianPublicId: referral.physicianPublicId || '',
          createdAt: referral.createdAt,
          procedure: line.serviceName || referral.serviceSummary,
          serviceCode: line.serviceCode,
          baseAmount: line.baseAmount || 0,
          commissionType: line.commissionType || referral.commissionType || 'percentage',
          commissionRate: line.commissionRate || 0,
          commissionAmount: line.commissionAmount || 0,
          status: referral.commissionStatus === 'paid' ? 'paid' : 'earned'
        }));
      }),
    [earnedReferrals]
  );

  const totals = useMemo(
    () => ({
      earned: earnedReferrals.reduce((sum, referral) => sum + (referral.commissionAmount || 0), 0),
      outstanding: earnedReferrals
        .filter((referral) => referral.commissionStatus === 'earned')
        .reduce((sum, referral) => sum + (referral.commissionAmount || 0), 0),
      paid: earnedReferrals
        .filter((referral) => referral.commissionStatus === 'paid')
        .reduce((sum, referral) => sum + (referral.commissionAmount || 0), 0)
    }),
    [earnedReferrals]
  );

  return (
    <RightDrawer open onClose={onClose} widthClassName="max-w-6xl" zClassName="z-[80]">
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 p-5">
          <div>
            <h3 className="flex items-center gap-2 text-lg font-bold text-slate-900">
              <HandCoins className="h-5 w-5 text-emerald-600" /> Commission earned detail
            </h3>
            <p className="mt-0.5 text-[11px] text-slate-500">
              Procedures that generated earned or paid commission for this facility.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close commission detail"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3">
              <div className="text-[9px] font-bold uppercase tracking-wide text-emerald-700">
                Commission earned
              </div>
              <div className="mt-1 font-mono text-lg font-extrabold text-emerald-900">
                {money(currency, totals.earned)}
              </div>
            </div>
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3">
              <div className="text-[9px] font-bold uppercase tracking-wide text-amber-700">
                Outstanding
              </div>
              <div className="mt-1 font-mono text-lg font-extrabold text-amber-900">
                {money(currency, totals.outstanding)}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <div className="text-[9px] font-bold uppercase tracking-wide text-slate-500">
                Paid
              </div>
              <div className="mt-1 font-mono text-lg font-extrabold text-slate-900">
                {money(currency, totals.paid)}
              </div>
            </div>
          </div>

          <div className="overflow-hidden rounded-xl border border-slate-200">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[860px] text-left text-[11px]">
                <thead className="border-b border-slate-100 bg-slate-50 text-slate-500">
                  <tr>
                    <th className="px-3 py-2.5 font-semibold">Referral</th>
                    <th className="px-3 py-2.5 font-semibold">Patient</th>
                    <th className="px-3 py-2.5 font-semibold">Clinician</th>
                    <th className="px-3 py-2.5 font-semibold">Procedure</th>
                    {canViewReferredValue && (
                      <th className="px-3 py-2.5 text-right font-semibold">Base amount</th>
                    )}
                    <th className="px-3 py-2.5 text-right font-semibold">Rate</th>
                    <th className="px-3 py-2.5 text-right font-semibold">Commission</th>
                    <th className="px-3 py-2.5 text-center font-semibold">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {lines.length === 0 ? (
                    <tr>
                      <td
                        colSpan={canViewReferredValue ? 8 : 7}
                        className="px-3 py-10 text-center text-slate-400"
                      >
                        No earned or paid commission procedures yet.
                      </td>
                    </tr>
                  ) : (
                    <PaginatedTableRows
                      items={lines}
                      colSpan={canViewReferredValue ? 8 : 7}
                      renderRow={(line) => (
                      <tr key={line.key} className="hover:bg-slate-50/70">
                        <td className="px-3 py-2.5">
                          <div className="font-mono font-semibold text-slate-800">
                            {line.referralNumber}
                          </div>
                          <div className="text-[9px] text-slate-400">
                            {new Date(line.createdAt).toLocaleDateString()}
                          </div>
                        </td>
                        <td className="px-3 py-2.5 font-semibold text-slate-800">
                          {line.patientName}
                        </td>
                        <td className="px-3 py-2.5 text-slate-600">
                          <div>{line.physicianName}</div>
                          {line.physicianPublicId && (
                            <div className="font-mono text-[9px] text-slate-400">
                              ID {line.physicianPublicId}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="font-medium text-slate-800">{line.procedure}</div>
                          {line.serviceCode && (
                            <div className="font-mono text-[9px] text-slate-400">
                              {line.serviceCode}
                            </div>
                          )}
                        </td>
                        {canViewReferredValue && (
                          <td className="px-3 py-2.5 text-right font-mono text-slate-700">
                            {money(currency, line.baseAmount)}
                          </td>
                        )}
                        <td className="px-3 py-2.5 text-right font-mono text-slate-600">
                          {line.commissionType === 'fixed'
                            ? money(currency, line.commissionRate)
                            : `${line.commissionRate}%`}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono font-bold text-emerald-700">
                          {money(currency, line.commissionAmount)}
                        </td>
                        <td className="px-3 py-2.5 text-center">
                          <span
                            className={`inline-flex rounded px-2 py-1 text-[9px] font-bold uppercase ${statusStyle(
                              line.status
                            )}`}
                          >
                            {line.status}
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

          <p className="text-[10px] text-slate-500">
            This detail lists only procedures with earned or paid commission. A commission is earned
            only when the patient has fully paid the invoice and a receipt exists; pending referrals
            remain excluded until then.
          </p>
        </div>
    </RightDrawer>
  );
};
