import React, { useMemo } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BadgeCheck,
  ClipboardList,
  Clock3,
  FlaskConical,
  Microscope,
  TestTubes,
  TrendingUp
} from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { useLaboratory } from '../../../context/LaboratoryContext';
import { roleHasPermission } from '../../../config/rbacCatalog';
import { TableSummaryCards } from '../../common/TableSummaryCards';
import {
  APPROVAL_STAGE_LABELS,
  LAB_PRIORITY_LABELS,
  LAB_STATUS_LABELS,
  fullPatientName,
  formatLabDate,
  hasPendingLabTests,
  testsForOrder
} from '../../../utils/laboratory';

export const LaboratoryDashboardView: React.FC = () => {
  const { currentTenant, currentUser, authenticatedUser, labOrders, patients } = useApp();
  const {
    setActiveMenu,
    testCatalogue,
    specimens,
    criticalAlerts,
    orderMetaMap
  } = useLaboratory();
  const activeUser = authenticatedUser || currentUser;

  const tenantOrders = useMemo(
    () => labOrders.filter((order) => order.tenantId === currentTenant.id),
    [labOrders, currentTenant.id]
  );

  const awaitingCollection = specimens.filter(
    (specimen) => specimen.status === 'awaiting_collection'
  ).length;
  const awaitingReception = specimens.filter(
    (specimen) => specimen.status === 'collected' || specimen.status === 'in_transit'
  ).length;
  const awaitingValidation = tenantOrders.filter((order) => {
    const stage = orderMetaMap[order.id]?.approvalStage;
    return stage === 'preliminary_submitted' || stage === 'technically_verified';
  }).length;
  const resultQueue = tenantOrders.filter(
    (order) =>
      order.status === 'sample_collected' ||
      order.status === 'in_progress' ||
      order.status === 'partially_released'
  ).length;
  const unacknowledgedCriticals = criticalAlerts.filter((alert) => !alert.acknowledged);
  const activeOrders = tenantOrders.filter((order) => hasPendingLabTests(order));
  const verifiedOrders = tenantOrders.filter(
    (order) => order.status === 'verified' || order.status === 'delivered'
  );
  const verifiedToday = verifiedOrders.filter(
    (order) => order.verifiedAt && new Date(order.verifiedAt).toDateString() === new Date().toDateString()
  ).length;

  const averageTatHours = useMemo(() => {
    const measured = verifiedOrders
      .filter((order) => order.verifiedAt)
      .map(
        (order) =>
          (new Date(order.verifiedAt as string).getTime() - new Date(order.createdAt).getTime()) / 3_600_000
      )
      .filter((hours) => Number.isFinite(hours) && hours >= 0);
    if (measured.length === 0) return null;
    return measured.reduce((sum, hours) => sum + hours, 0) / measured.length;
  }, [verifiedOrders]);

  const departmentMix = useMemo(() => {
    const counts = new Map<string, number>();
    tenantOrders.forEach((order) => {
      const tests = testsForOrder(order, testCatalogue);
      const department = tests[0]?.department || 'Unassigned';
      counts.set(department, (counts.get(department) || 0) + 1);
    });
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6);
  }, [tenantOrders, testCatalogue]);

  const maxDepartmentCount = Math.max(1, ...departmentMix.map(([, count]) => count));

  const recentOrders = [...tenantOrders]
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, 6);

  const canCreate = roleHasPermission(
    activeUser.role,
    'lab.order.create',
    currentTenant.rolePermissions
  );
  const canManageCatalogue = roleHasPermission(
    activeUser.role,
    'lab.catalog.manage',
    currentTenant.rolePermissions
  );
  const canValidate = roleHasPermission(
    activeUser.role,
    'lab.result.verify',
    currentTenant.rolePermissions
  );

  const queues = [
    {
      id: 'sample_collection' as const,
      label: 'Sample collection',
      detail: `${awaitingCollection} specimen${awaitingCollection === 1 ? '' : 's'} waiting`,
      count: awaitingCollection,
      tone: 'border-amber-200 bg-amber-50 text-amber-900',
      icon: TestTubes
    },
    {
      id: 'specimen_reception' as const,
      label: 'Specimen reception',
      detail: `${awaitingReception} in transit or delivered`,
      count: awaitingReception,
      tone: 'border-sky-200 bg-sky-50 text-sky-900',
      icon: ClipboardList
    },
    {
      id: 'result_entry' as const,
      label: 'Result entry',
      detail: `${resultQueue} order${resultQueue === 1 ? '' : 's'} on the bench`,
      count: resultQueue,
      tone: 'border-indigo-200 bg-indigo-50 text-indigo-900',
      icon: Microscope
    },
    {
      id: 'validation_queue' as const,
      label: 'Clinical validation',
      detail: `${awaitingValidation} awaiting release`,
      count: awaitingValidation,
      tone: 'border-rose-200 bg-rose-50 text-rose-900',
      icon: BadgeCheck
    }
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
            <FlaskConical className="h-5 w-5 text-teal-700" /> Laboratory Dashboard
          </h2>
          <p className="text-xs text-slate-500">
            Live workload, specimen movement, validation queue and critical-result safety across the laboratory.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {canCreate && (
            <button
              type="button"
              onClick={() => setActiveMenu('requests_orders')}
              className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2 text-xs font-bold text-white hover:bg-teal-800"
            >
              <ClipboardList className="h-3.5 w-3.5" /> Service Requested
            </button>
          )}
          {canManageCatalogue && (
            <button
              type="button"
              onClick={() => setActiveMenu('test_catalogue')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:border-teal-400"
            >
              <FlaskConical className="h-3.5 w-3.5" /> Procedures &amp; Pricing
            </button>
          )}
        </div>
      </div>

      <TableSummaryCards
        cards={[
          {
            label: 'Active requests',
            value: activeOrders.length,
            hint: `${resultQueue} on the bench`,
            tone: 'brand'
          },
          {
            label: 'Awaiting collection',
            value: awaitingCollection,
            hint: 'Phlebotomy queue',
            tone: 'warning'
          },
          {
            label: 'Awaiting validation',
            value: awaitingValidation,
            hint: canValidate ? 'Ready for release' : 'Supervisor queue',
            tone: 'info'
          },
          {
            label: 'Critical alerts',
            value: unacknowledgedCriticals.length,
            hint: unacknowledgedCriticals.length ? 'Requires read-back' : 'No open alerts',
            tone: unacknowledgedCriticals.length ? 'danger' : 'success'
          }
        ]}
      />

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <section className="space-y-3 xl:col-span-2">
          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">Workflow queues</h3>
              <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                Live
              </span>
            </div>
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
              {queues.map((queue) => {
                const Icon = queue.icon;
                return (
                  <button
                    key={queue.id}
                    type="button"
                    onClick={() => setActiveMenu(queue.id)}
                    className={`group rounded-2xl border p-4 text-left transition hover:-translate-y-0.5 hover:shadow-sm ${queue.tone}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Icon className="h-4 w-4" />
                        <span className="text-xs font-bold">{queue.label}</span>
                      </div>
                      <ArrowRight className="h-3.5 w-3.5 opacity-50 transition group-hover:translate-x-0.5 group-hover:opacity-100" />
                    </div>
                    <div className="mt-3 text-2xl font-extrabold tabular-nums">{queue.count}</div>
                    <div className="mt-0.5 text-[10px] font-semibold opacity-75">{queue.detail}</div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">Recent laboratory requests</h3>
              <button
                type="button"
                onClick={() => setActiveMenu('service_requested')}
                className="text-[10px] font-bold text-teal-700 hover:underline"
              >
                View all
              </button>
            </div>
            {recentOrders.length === 0 ? (
              <div className="mt-4 rounded-xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-400">
                No laboratory requests yet. Create the first request to start the workflow.
              </div>
            ) : (
              <div className="mt-3 divide-y divide-slate-100">
                {recentOrders.map((order) => {
                  const patient = patients.find((item) => item.id === order.patientId);
                  const stage = orderMetaMap[order.id]?.approvalStage;
                  return (                    <div key={order.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                      <div className="min-w-0">
                        <div className="truncate text-xs font-bold text-slate-800">
                          {order.orderNumber} · {fullPatientName(patient)}
                        </div>
                        <div className="truncate text-[10px] text-slate-500">
                          {order.testNames.join(', ')} · {formatLabDate(order.createdAt)}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span className={`rounded-full border px-2 py-0.5 text-[9px] font-bold ${order.priority === 'stat' ? 'border-rose-200 bg-rose-50 text-rose-700' : order.priority === 'urgent' ? 'border-amber-200 bg-amber-50 text-amber-800' : 'border-slate-200 bg-slate-50 text-slate-600'}`}>
                          {LAB_PRIORITY_LABELS[order.priority]}
                        </span>
                        <span className="rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[9px] font-bold text-slate-600">
                          {order.status === 'partially_released'
                            ? APPROVAL_STAGE_LABELS.partially_released
                            : stage && stage !== 'draft'
                            ? APPROVAL_STAGE_LABELS[stage]
                            : LAB_STATUS_LABELS[order.status]}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        <section className="space-y-3">
          <div className="rounded-2xl border border-rose-200 bg-white p-5">
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                <AlertTriangle className="h-4 w-4 text-rose-600" /> Critical results
              </h3>
              <button
                type="button"
                onClick={() => setActiveMenu('critical_results')}
                className="text-[10px] font-bold text-rose-700 hover:underline"
              >
                Open queue
              </button>
            </div>
            {unacknowledgedCriticals.length === 0 ? (
              <div className="mt-4 rounded-xl border border-dashed border-emerald-200 bg-emerald-50/50 p-5 text-center text-xs font-semibold text-emerald-700">
                No unacknowledged critical results. Safe.
              </div>
            ) : (
              <div className="mt-3 space-y-2">
                {unacknowledgedCriticals.slice(0, 4).map((alert) => (
                  <div key={alert.id} className="rounded-xl border border-rose-200 bg-rose-50 p-3">
                    <div className="text-[10px] font-bold uppercase tracking-wide text-rose-700">
                      {alert.orderNumber} · {alert.patientName}
                    </div>
                    <div className="mt-1 text-xs font-bold text-rose-950">
                      {alert.parameterName}: {alert.observedValue} {alert.unit}
                    </div>
                    <div className="text-[10px] text-rose-700">
                      {alert.testName} · {formatLabDate(alert.detectedAt)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
              <TrendingUp className="h-4 w-4 text-teal-700" /> Turnaround
            </h3>
            <div className="mt-3 grid grid-cols-2 gap-3">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <div className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Average TAT</div>
                <div className="mt-1 text-lg font-extrabold text-slate-900">
                  {averageTatHours === null ? '—' : `${averageTatHours.toFixed(1)} h`}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <div className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Released today</div>
                <div className="mt-1 text-lg font-extrabold text-slate-900">{verifiedToday}</div>
              </div>
            </div>
            <div className="mt-3 flex items-center gap-1.5 text-[10px] text-slate-500">
              <Clock3 className="h-3 w-3" /> TAT measured from request creation to final release.
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <h3 className="text-sm font-bold text-slate-900">Department workload</h3>
            {departmentMix.length === 0 ? (
              <div className="mt-4 text-xs text-slate-400">No department activity yet.</div>
            ) : (
              <div className="mt-3 space-y-2.5">
                {departmentMix.map(([department, count]) => (
                  <div key={department}>
                    <div className="flex items-center justify-between text-[10px] font-semibold text-slate-600">
                      <span className="truncate">{department}</span>
                      <span className="tabular-nums">{count}</span>
                    </div>
                    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100">
                      <div
                        className="h-full rounded-full bg-teal-600"
                        style={{ width: `${Math.max(8, (count / maxDepartmentCount) * 100)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
