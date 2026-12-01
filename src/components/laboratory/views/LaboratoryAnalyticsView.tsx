import React, { useMemo } from 'react';
import { BarChart3, Clock3, FlaskConical, TrendingUp } from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { useLaboratory } from '../../../context/LaboratoryContext';
import { TableSummaryCards } from '../../common/TableSummaryCards';
import { formatLabShortDate, testsForOrder } from '../../../utils/laboratory';

export const LaboratoryAnalyticsView: React.FC = () => {
  const { currentTenant, labOrders, patients } = useApp();
  const { testCatalogue, specimens, orderMetaMap } = useLaboratory();

  const tenantOrders = useMemo(
    () => labOrders.filter((order) => order.tenantId === currentTenant.id),
    [labOrders, currentTenant.id]
  );

  const verified = tenantOrders.filter(
    (order) => order.status === 'verified' || order.status === 'delivered'
  );

  const averageTat = useMemo(() => {
    const measured = verified
      .filter((order) => order.verifiedAt)
      .map(
        (order) =>
          (new Date(order.verifiedAt as string).getTime() - new Date(order.createdAt).getTime()) / 3_600_000
      )
      .filter((hours) => Number.isFinite(hours) && hours >= 0);
    if (measured.length === 0) return null;
    return measured.reduce((sum, hours) => sum + hours, 0) / measured.length;
  }, [verified]);

  const departmentVolumes = useMemo(() => {
    const counts = new Map<string, { total: number; verified: number }>();
    tenantOrders.forEach((order) => {
      const department = testsForOrder(order, testCatalogue)[0]?.department || 'Unassigned';
      const current = counts.get(department) || { total: 0, verified: 0 };
      current.total += 1;
      if (order.status === 'verified' || order.status === 'delivered') current.verified += 1;
      counts.set(department, current);
    });
    return Array.from(counts.entries())
      .map(([department, values]) => ({ department, ...values }))
      .sort((a, b) => b.total - a.total);
  }, [tenantOrders, testCatalogue]);

  const maxVolume = Math.max(1, ...departmentVolumes.map((item) => item.total));

  const lastSevenDays = useMemo(() => {
    const days: Array<{ label: string; count: number }> = [];
    for (let offset = 6; offset >= 0; offset -= 1) {
      const date = new Date();
      date.setDate(date.getDate() - offset);
      const key = date.toDateString();
      days.push({
        label: formatLabShortDate(date.toISOString()),
        count: tenantOrders.filter(
          (order) => new Date(order.createdAt).toDateString() === key
        ).length
      });
    }
    return days;
  }, [tenantOrders]);

  const maxDay = Math.max(1, ...lastSevenDays.map((day) => day.count));

  const rejected = specimens.filter((specimen) => specimen.status === 'rejected').length;
  const rejectionRate = specimens.length > 0 ? (rejected / specimens.length) * 100 : 0;
  const overdue = tenantOrders.filter((order) => {
    if (order.status === 'verified' || order.status === 'delivered' || order.status === 'cancelled') return false;
    const tests = testsForOrder(order, testCatalogue);
    const targetHours = Math.max(1, ...tests.map((test) => test.tatHours));
    return (Date.now() - new Date(order.createdAt).getTime()) / 3_600_000 > targetHours;
  }).length;

  const averageParams = tenantOrders.length
    ? (
        tenantOrders.reduce((sum, order) => sum + order.testIds.length, 0) / tenantOrders.length
      ).toFixed(1)
    : '0';

  return (
    <div className="space-y-5">
      <div>
        <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
          <BarChart3 className="h-5 w-5 text-teal-700" /> TAT &amp; Analytics
        </h2>
        <p className="text-xs text-slate-500">
          Operational indicators for turnaround time, departmental workload and pre-analytical quality.
        </p>
      </div>

      <TableSummaryCards
        cards={[
          {
            label: 'Average TAT',
            value: averageTat === null ? '—' : `${averageTat.toFixed(1)} h`,
            hint: 'Request to verified report',
            tone: 'brand'
          },
          {
            label: 'Overdue orders',
            value: overdue,
            hint: 'Beyond configured TAT',
            tone: overdue ? 'danger' : 'success'
          },
          {
            label: 'Rejection rate',
            value: `${rejectionRate.toFixed(1)}%`,
            hint: `${rejected} specimen(s) rejected`,
            tone: rejectionRate > 3 ? 'warning' : 'success'
          },
          {
            label: 'Tests per request',
            value: averageParams,
            hint: `${tenantOrders.length} request(s)`,
            tone: 'info'
          }
        ]}
      />

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
            <FlaskConical className="h-4 w-4 text-teal-700" /> Department workload
          </h3>
          {departmentVolumes.length === 0 ? (
            <div className="mt-4 text-xs text-slate-400">No laboratory activity yet.</div>
          ) : (
            <div className="mt-4 space-y-3">
              {departmentVolumes.map((item) => (
                <div key={item.department}>
                  <div className="flex items-center justify-between text-[10px] font-semibold text-slate-600">
                    <span className="truncate">{item.department}</span>
                    <span className="tabular-nums">
                      {item.total} total · {item.verified} verified
                    </span>
                  </div>
                  <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full rounded-full bg-teal-600"
                      style={{ width: `${Math.max(6, (item.total / maxVolume) * 100)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
            <TrendingUp className="h-4 w-4 text-teal-700" /> Request volume — last 7 days
          </h3>
          <div className="mt-5 flex h-44 items-end gap-2">
            {lastSevenDays.map((day) => (
              <div key={day.label} className="flex min-w-0 flex-1 flex-col items-center gap-1">
                <span className="text-[9px] font-bold text-slate-500">{day.count}</span>
                <div
                  className="w-full rounded-t-lg bg-teal-600"
                  style={{ height: `${Math.max(4, (day.count / maxDay) * 140)}px` }}
                />
                <span className="w-full truncate text-center text-[8px] text-slate-400">{day.label}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 xl:col-span-2">
          <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
            <Clock3 className="h-4 w-4 text-teal-700" /> Operational notes
          </h3>
          <div className="mt-3 grid grid-cols-1 gap-3 text-[11px] text-slate-600 sm:grid-cols-3">
            <div className="rounded-xl bg-slate-50 p-3">
              <div className="font-bold text-slate-800">Validation backlog</div>
              <p className="mt-1">
                {
                  tenantOrders.filter((order) => {
                    const stage = orderMetaMap[order.id]?.approvalStage;
                    return stage === 'preliminary_submitted' || stage === 'technically_verified';
                  }).length
                }{' '}
                report(s) awaiting release.
              </p>
            </div>
            <div className="rounded-xl bg-slate-50 p-3">
              <div className="font-bold text-slate-800">Collection backlog</div>
              <p className="mt-1">
                {specimens.filter((specimen) => specimen.status === 'awaiting_collection').length} specimen(s)
                awaiting phlebotomy.
              </p>
            </div>
            <div className="rounded-xl bg-slate-50 p-3">
              <div className="font-bold text-slate-800">Patients served</div>
              <p className="mt-1">
                {new Set(tenantOrders.map((order) => order.patientId)).size} unique patient(s);{' '}
                {patients.filter((patient) => patient.tenantId === currentTenant.id).length} registered.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
