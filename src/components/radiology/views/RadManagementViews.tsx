import React, { useState } from 'react';
import {
  BarChart3,
  TrendingUp,
  Clock,
  Activity,
  CheckCircle2,
  Cpu,
  HardDrive
} from 'lucide-react';
import { RadiologyNavMenu } from '../../../types/radiology';
import { useApp } from '../../../context/AppContext';
import { useRadiology } from '../../../context/RadiologyContext';
import { RadiologyOverviewDashboard } from './RadiologyOverviewDashboard';
import { TableToolbar } from '../../common/TableToolbar';
import { TablePagination, useTablePagination } from '../../common/TablePagination';
import { TableSummaryCards } from '../../common/TableSummaryCards';

interface Props {
  menu: RadiologyNavMenu;
}

export const RadManagementViews: React.FC<Props> = ({ menu }) => {
  const { currentTenant, radiologyOrders, invoices } = useApp();
  const { modalities, storagePools, examCatalogue, staffUsers } = useRadiology();
  const [period, setPeriod] = useState<'7d' | '30d' | '90d'>('30d');
  const [equipmentSearch, setEquipmentSearch] = useState('');
  const [equipmentStatus, setEquipmentStatus] = useState('all');

  const orders = radiologyOrders.filter((o) => o.tenantId === currentTenant.id);
  const radInvoices = invoices.filter(
    (inv) => inv.tenantId === currentTenant.id && inv.items.some((i) => i.module === 'radiology')
  );

  if (menu === 'mgmt_dashboard') {
    return (
      <RadiologyOverviewDashboard
        title="Radiology Executive Management & Analytics"
        subtitle="Real-time examination volumes, departmental revenue, turnaround time (TAT) SLAs, and equipment utilisation."
      />
    );
  }

  if (menu === 'mgmt_exam_analytics') {
    const modalitiesGrouped = [
      { code: 'CT', label: 'Computed Tomography (CT)' },
      { code: 'MR', label: 'Magnetic Resonance (MRI)' },
      { code: 'DX', label: 'Digital X-Ray (DX/DR)' },
      { code: 'US', label: 'Ultrasound & Doppler (US)' },
      { code: 'MG', label: 'Mammography (MG)' },
      { code: 'RF', label: 'Fluoroscopy (RF)' },
      { code: 'DXA', label: 'Bone Densitometry (DEXA)' }
    ].map((m) => {
      const list = orders.filter((o) => o.modality === m.code);
      return { ...m, count: list.length, verified: list.filter((o) => o.status === 'verified').length };
    });

    const maxMod = Math.max(1, ...modalitiesGrouped.map((m) => m.count));
    const radiologists = staffUsers.filter((u) => u.role === 'Consultant Radiologist');

    return (
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-slate-900 tracking-tight">Examination Volume &amp; Productivity Analytics</h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Modality throughput, branch distribution, and radiologist sign-off volumes.
            </p>
          </div>
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl text-xs">
            {(['7d', '30d', '90d'] as const).map((p) => (
              <button
                key={p}
                onClick={() => setPeriod(p)}
                className={`px-3 py-1.5 rounded-lg font-semibold uppercase ${
                  period === p ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
                }`}
              >
                {p}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200/80 p-5 space-y-4">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-[#2589FF]" /> Study Distribution Across All Modalities
            </h2>
            <div className="space-y-3 text-xs">
              {modalitiesGrouped.map((m) => (
                <div key={m.code} className="space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-800">{m.label}</span>
                    <span className="font-mono text-slate-600 tabular-nums">
                      {m.count} total · {m.verified} verified
                    </span>
                  </div>
                  <div className="h-2.5 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#2589FF] rounded-full"
                      style={{ width: `${Math.max(5, Math.round((m.count / maxMod) * 100))}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200/80 p-5 space-y-4">
            <h2 className="text-sm font-bold text-slate-900">Radiologist Reporting Output</h2>
            <div className="space-y-3 text-xs">
              {radiologists.length === 0 ? (
                <div className="p-4 rounded-xl bg-[#F6F8FC] text-slate-500">
                  No Consultant Radiologists registered yet. Add radiologist accounts under Radiology Admin → Users.
                </div>
              ) : (
                radiologists.map((rad) => {
                  const assignedOrders = orders.filter(
                    (o) => o.assignedRadiologist === rad.name || o.verifiedBy === rad.name
                  );
                  const verifiedByRad = assignedOrders.filter((o) => o.status === 'verified').length;
                  const completionPct =
                    assignedOrders.length > 0
                      ? Math.round((verifiedByRad / assignedOrders.length) * 100)
                      : 100;
                  return (
                    <div key={rad.id} className="p-3.5 rounded-xl bg-[#F6F8FC] border border-slate-200/70 flex items-center justify-between">
                      <div>
                        <div className="font-bold text-slate-900">{rad.name}</div>
                        <div className="text-[11px] text-slate-500">{rad.subspecialty || rad.role}</div>
                      </div>
                      <div className="text-right">
                        <div className="font-mono font-extrabold text-[#2589FF] text-sm tabular-nums">
                          {assignedOrders.length} {assignedOrders.length === 1 ? 'study' : 'studies'}
                        </div>
                        <div className="text-[11px] text-emerald-700 font-semibold">
                          {verifiedByRad} verified ({completionPct}%)
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (menu === 'mgmt_revenue') {
    const totalBilled = radInvoices.reduce((s, i) => s + i.total, 0);
    const totalPaid = radInvoices.reduce((s, i) => s + i.amountPaid, 0);
    const branchBreakdown = currentTenant.branches.map((b) => {
      const bOrders = orders.filter((o) => o.branchId === b.id);
      const estRev = bOrders.reduce((s, o) => s + (examCatalogue.find((e) => e.id === o.examId)?.price || 0), 0);
      return { branch: b, count: bOrders.length, estRev };
    });

    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">Radiology Revenue &amp; Branch Yield</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Financial performance across imaging branches, high-margin cross-sectional modalities, and PACS storage ROI.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-white rounded-2xl border border-slate-200/80 p-5">
            <div className="text-xs text-slate-500">Gross Imaging Billed</div>
            <div className="text-2xl font-extrabold text-slate-900 tabular-nums mt-1">
              {currentTenant.currency} {totalBilled.toFixed(2)}
            </div>
          </div>
          <div className="bg-white rounded-2xl border border-slate-200/80 p-5">
            <div className="text-xs text-slate-500">Collected Payments</div>
            <div className="text-2xl font-extrabold text-emerald-700 tabular-nums mt-1">
              {currentTenant.currency} {totalPaid.toFixed(2)}
            </div>
          </div>
          <div className="bg-white rounded-2xl border border-slate-200/80 p-5">
            <div className="text-xs text-slate-500">Average Revenue per Study</div>
            <div className="text-2xl font-extrabold text-[#2589FF] tabular-nums mt-1">
              {currentTenant.currency} {orders.length > 0 ? (totalBilled / orders.length).toFixed(2) : '0.00'}
            </div>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 space-y-4">
          <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-[#2589FF]" /> Revenue by Imaging Branch
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            {branchBreakdown.map((item) => (
              <div key={item.branch.id} className="p-4 rounded-xl bg-[#F6F8FC] border border-slate-200/70 flex items-center justify-between">
                <div>
                  <div className="font-bold text-slate-900">{item.branch.name}</div>
                  <div className="text-[11px] text-slate-500">{item.branch.city || item.branch.address} · {item.count} imaging studies</div>
                </div>
                <div className="font-mono font-extrabold text-slate-900 text-sm tabular-nums">
                  {currentTenant.currency} {item.estRev.toFixed(2)}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (menu === 'mgmt_tat') {
    const calcAvgMins = (pairs: Array<[string | undefined, string | undefined]>) => {
      const diffs = pairs
        .map(([start, end]) => {
          if (!start || !end) return null;
          const m = (new Date(end).getTime() - new Date(start).getTime()) / 60000;
          return m >= 0 && m < 10080 ? m : null;
        })
        .filter((v): v is number => v !== null);
      return diffs.length > 0 ? Math.round(diffs.reduce((a, b) => a + b, 0) / diffs.length) : null;
    };

    const priorityConfigs = [
      { key: 'stat' as const, priority: 'STAT Emergency', targetMins: 30 },
      { key: 'urgent' as const, priority: 'Urgent Clinical', targetMins: 90 },
      { key: 'routine' as const, priority: 'Routine Outpatient', targetMins: 240 }
    ];

    const tatRows = priorityConfigs.map((cfg) => {
      const subset = orders.filter((o) => o.priority === cfg.key && o.status === 'verified');
      const durations = subset
        .map((o) => {
          const start = o.acquiredAt || o.createdAt;
          if (!start || !o.verifiedAt) return null;
          const m = (new Date(o.verifiedAt).getTime() - new Date(start).getTime()) / 60000;
          return m >= 0 && m < 10080 ? m : null;
        })
        .filter((v): v is number => v !== null);
      const avgActualMins =
        durations.length > 0 ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length) : null;
      const withinSla = durations.filter((d) => d <= cfg.targetMins).length;
      const compliancePct = durations.length > 0 ? Math.round((withinSla / durations.length) * 100) : null;
      return { ...cfg, count: durations.length, avgActualMins, compliancePct };
    });

    const checkinToAcq = calcAvgMins(orders.map((o) => [o.checkedInAt || o.createdAt, o.acquiredAt]));
    const acqToVerify = calcAvgMins(orders.map((o) => [o.acquiredAt, o.verifiedAt]));
    const reportToVerify = calcAvgMins(orders.map((o) => [o.reportedAt || o.acquiredAt, o.verifiedAt]));

    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">Report Turnaround Time (TAT) Performance</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Live SLA metrics calculated from Patient Check-in → Image Acquisition → Radiologist Verification timestamps.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {tatRows.map((row) => (
            <div key={row.priority} className="bg-white rounded-2xl border border-slate-200/80 p-5 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-800">{row.priority}</span>
                <Clock className="w-4 h-4 text-[#2589FF]" />
              </div>
              <div className="text-2xl font-extrabold text-slate-900 tabular-nums">
                {row.avgActualMins !== null ? `${row.avgActualMins} mins` : '—'}
              </div>
              <div className="text-[11px] text-slate-500">
                Target SLA: &le; {row.targetMins} mins ·{' '}
                {row.compliancePct !== null ? (
                  <strong className="text-emerald-700">
                    {row.compliancePct}% on time ({row.count} verified)
                  </strong>
                ) : (
                  <span>No verified studies yet</span>
                )}
              </div>
              <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                <div
                  className="h-full bg-emerald-500 rounded-full"
                  style={{ width: `${row.compliancePct ?? 0}%` }}
                />
              </div>
            </div>
          ))}
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 space-y-3">
          <h2 className="text-sm font-bold text-slate-900">Pipeline Stage Duration Analysis</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
            <div className="p-4 rounded-xl bg-[#F6F8FC]">
              <div className="text-slate-500">Request / Check-in → Acquisition</div>
              <div className="text-lg font-extrabold text-slate-900 font-mono mt-1">
                {checkinToAcq !== null ? `${checkinToAcq} mins avg` : '—'}
              </div>
            </div>
            <div className="p-4 rounded-xl bg-[#F6F8FC]">
              <div className="text-slate-500">Acquisition → Verified Sign-off</div>
              <div className="text-lg font-extrabold text-[#2589FF] font-mono mt-1">
                {acqToVerify !== null ? `${acqToVerify} mins avg` : '—'}
              </div>
            </div>
            <div className="p-4 rounded-xl bg-[#F6F8FC]">
              <div className="text-slate-500">Draft Report → Verification</div>
              <div className="text-lg font-extrabold text-emerald-700 font-mono mt-1">
                {reportToVerify !== null ? `${reportToVerify} mins avg` : '—'}
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // mgmt_equipment
  const totalUsedGb = storagePools.reduce((s, p) => s + p.usedGb, 0);
  const totalAllocGb = storagePools.reduce((s, p) => s + p.allocatedGb, 0);
  const onlineDevices = modalities.filter((m) => m.status === 'online' || m.status === 'busy').length;
  const qaPassedDevices = modalities.filter((m) => m.qaStatus === 'passed').length;
  const downtimeHours = modalities.reduce((sum, m) => sum + m.downtimeHoursMonth, 0);
  const deviceAvailability =
    modalities.length > 0 ? Math.round((onlineDevices / modalities.length) * 100) : null;
  const equipmentTerm = equipmentSearch.trim().toLowerCase();
  const filteredModalities = modalities.filter((m) => {
    if (equipmentStatus !== 'all' && m.status !== equipmentStatus) return false;
    if (!equipmentTerm) return true;
    return [m.name, m.modality, m.aeTitle, m.roomLocation, m.manufacturer, m.model, m.status, m.qaStatus]
      .filter(Boolean)
      .some((value) => String(value).toLowerCase().includes(equipmentTerm));
  });

  const pagination = useTablePagination(filteredModalities, 10);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900 tracking-tight">Equipment Utilisation &amp; PACS Infrastructure</h1>
        <p className="text-xs text-slate-500 mt-0.5">
          Scanner uptime, monthly downtime hours, QA compliance, and lossless PACS storage capacity.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-8 bg-white rounded-2xl border border-slate-200/80 overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Cpu className="w-4 h-4 text-[#2589FF]" /> Imaging Modality Performance ({modalities.length} Devices)
            </h2>
          </div>
          <div className="px-4 pt-4">
            <TableSummaryCards
              cards={[
                {
                  label: 'Total devices',
                  value: modalities.length,
                  hint: 'Registered imaging machines',
                  tone: 'brand'
                },
                {
                  label: 'Online',
                  value: onlineDevices,
                  hint: 'Online or busy',
                  tone: 'success'
                },
                {
                  label: 'QA passed',
                  value: qaPassedDevices,
                  hint: 'Current quality assurance',
                  tone: 'info'
                },
                {
                  label: 'Downtime hours',
                  value: `${downtimeHours}h`,
                  hint: 'This month across devices',
                  tone: 'warning'
                }
              ]}
            />
          </div>
          <div className="px-4 pt-3">
            <TableToolbar
              search={equipmentSearch}
              onSearchChange={setEquipmentSearch}
              placeholder="Search modality, device, AE title or room…"
              filters={[
                {
                  key: 'status',
                  label: 'Device status',
                  value: equipmentStatus,
                  onChange: setEquipmentStatus,
                  options: [
                    { value: 'all', label: 'All statuses' },
                    { value: 'online', label: 'Online' },
                    { value: 'busy', label: 'Busy' },
                    { value: 'maintenance', label: 'Maintenance' },
                    { value: 'offline', label: 'Offline' }
                  ]
                }
              ]}
              resultCount={filteredModalities.length}
              resultLabel="device"
              onClear={() => {
                setEquipmentSearch('');
                setEquipmentStatus('all');
              }}
            />
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50/70 text-slate-500 border-b border-slate-100">
                <tr>
                  <th className="py-2.5 px-4 font-semibold">Modality &amp; Device</th>
                  <th className="py-2.5 px-4 font-semibold">Status</th>
                  <th className="py-2.5 px-4 font-semibold">Utilisation</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Downtime (Mo)</th>
                  <th className="py-2.5 px-4 font-semibold">QA</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredModalities.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-10 text-center text-slate-400">
                      No DICOM modalities match the current search or filter.
                    </td>
                  </tr>
                ) : (
                  pagination.paged.map((m) => (
                    <tr key={m.id} className="hover:bg-slate-50/60">
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900">{m.name}</div>
                        <div className="text-[11px] font-mono text-slate-400">{m.aeTitle} · {m.roomLocation}</div>
                      </td>
                      <td className="py-3 px-4">
                        <span className={`font-semibold capitalize ${m.status === 'online' || m.status === 'busy' ? 'text-emerald-700' : 'text-amber-700'}`}>
                          {m.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 w-40">
                        <div className="flex items-center gap-2">
                          <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
                            <div className="h-full bg-[#2589FF] rounded-full" style={{ width: `${m.utilizationPct}%` }} />
                          </div>
                          <span className="font-mono tabular-nums text-slate-700">{m.utilizationPct}%</span>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-600">{m.downtimeHoursMonth}h</td>
                      <td className="py-3 px-4">
                        <span className={`font-semibold inline-flex items-center gap-1 ${m.qaStatus === 'passed' ? 'text-emerald-700' : 'text-amber-700'}`}>
                          <CheckCircle2 className="w-3.5 h-3.5" /> {m.qaStatus.replace('_', ' ')}
                        </span>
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
            total={filteredModalities.length}
            onPageChange={pagination.setPage}
            onPageSizeChange={pagination.setPageSize}
          />
        </div>

        <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200/80 p-5 space-y-4">
          <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <HardDrive className="w-4 h-4 text-[#2589FF]" /> PACS Storage Consumption
          </h2>
          <div className="p-4 rounded-xl bg-[#F6F8FC] space-y-1">
            <div className="text-xs text-slate-500">Cluster Utilisation</div>
            <div className="text-xl font-extrabold text-slate-900 tabular-nums">
              {totalUsedGb.toLocaleString()} / {totalAllocGb.toLocaleString()} GB
            </div>
            <div className="text-[11px] text-emerald-700 font-semibold">
              {Math.round((totalUsedGb / Math.max(1, totalAllocGb)) * 100)}% used · Lossless JPEG-LS active
            </div>
          </div>
          <div className="space-y-3 text-xs">
            {storagePools.map((pool) => {
              const pct = Math.round((pool.usedGb / Math.max(1, pool.allocatedGb)) * 100);
              return (
                <div key={pool.id} className="space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-800 truncate pr-2">{pool.tier}</span>
                    <span className="font-mono text-slate-500 tabular-nums">{pool.usedGb} GB ({pct}%)</span>
                  </div>
                  <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div className="h-full bg-[#2589FF] rounded-full" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
          <div className="flex items-center justify-between border-t border-slate-100 pt-2 text-xs text-slate-500">
            <span className="flex items-center gap-1">
              <Activity className="h-3.5 w-3.5 text-emerald-600" /> Device availability
            </span>
            <span
              className={`font-mono font-bold ${
                deviceAvailability === null
                  ? 'text-slate-500'
                  : deviceAvailability >= 90
                    ? 'text-emerald-700'
                    : 'text-amber-700'
              }`}
            >
              {deviceAvailability === null
                ? 'No devices registered'
                : `${onlineDevices}/${modalities.length} online (${deviceAvailability}%)`}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
