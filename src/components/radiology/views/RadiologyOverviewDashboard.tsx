import React, { useState } from 'react';
import {
  ScanLine,
  MonitorPlay,
  FileCheck2,
  HardDrive,
  AlertTriangle,
  Clock,
  ArrowUpRight,
  Cpu
} from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { useRadiology } from '../../../context/RadiologyContext';
import { TableToolbar } from '../../common/TableToolbar';
import { isWithinDateRange } from '../../../utils/dateRange';
import { TablePagination, useTablePagination } from '../../common/TablePagination';
import { RowAction } from '../../common/RowAction';
import { SuperAdminDeleteButton } from '../../common/SuperAdminDeleteButton';
import { PortalHero } from '../../ui/PortalHero';

interface RadiologyOverviewDashboardProps {
  title?: string;
  subtitle?: string;
}

export const RadiologyOverviewDashboard: React.FC<RadiologyOverviewDashboardProps> = ({
  title = 'Radiology & PACS Command Overview',
  subtitle = 'Unified RIS scheduling, modality acquisition, Orthanc PACS storage, and radiologist reporting.'
}) => {
  const { currentTenant, radiologyOrders, patients, deleteRadiologyOrder } = useApp();
  const {
    modalities,
    storagePools,
    openStudyInDicomViewer,
    setActiveMenu,
    allowedRoles,
    pushToast
  } = useRadiology();
  const [branchFilter, setBranchFilter] = useState<'all' | 'active'>('all');
  const [tableSearch, setTableSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [modalityFilter, setModalityFilter] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [deletingOrderId, setDeletingOrderId] = useState<string | null>(null);

  const handleDeleteStudy = async (order: {
    id: string;
    accessionNumber: string;
    examName: string;
    patientId: string;
  }) => {
    const patient = patients.find((item) => item.id === order.patientId);
    const patientLabel = patient
      ? `${patient.firstName} ${patient.lastName}`
      : 'this patient';
    const confirmed = window.confirm(
      `Permanently delete study ${order.accessionNumber} (${order.examName}) for ${patientLabel}?\n\n` +
        'The RIS study will be removed from the pipeline. Linked invoices and audit history are retained.'
    );
    if (!confirmed) return;

    setDeletingOrderId(order.id);
    const result = await deleteRadiologyOrder(
      order.id,
      'Deleted from the RIS-PACS study pipeline'
    );
    setDeletingOrderId(null);
    if (!result.ok) {
      pushToast('error', result.error || 'The study could not be deleted.');
      return;
    }
    pushToast('success', `Study ${order.accessionNumber} deleted.`);
  };

  const orders = radiologyOrders.filter((o) => o.tenantId === currentTenant.id);
  const acquiredOrReported = orders.filter((o) => o.status === 'acquired' || o.status === 'reported');
  const verifiedStudies = orders.filter((o) => o.status === 'verified');
  const statCount = orders.filter((o) => o.priority === 'stat' && o.status !== 'verified').length;

  const tatDurationsMins = verifiedStudies
    .map((o) => {
      const startIso = o.acquiredAt || o.createdAt;
      if (!startIso || !o.verifiedAt) return null;
      const diff = (new Date(o.verifiedAt).getTime() - new Date(startIso).getTime()) / 60000;
      return diff >= 0 && diff < 10080 ? Math.round(diff) : null;
    })
    .filter((v): v is number => v !== null);
  const avgTatLabel =
    tatDurationsMins.length > 0
      ? `Avg TAT ${Math.round(tatDurationsMins.reduce((a, b) => a + b, 0) / tatDurationsMins.length)}m`
      : 'TAT awaiting verified reports';

  const totalUsedGb = storagePools.reduce((s, p) => s + p.usedGb, 0);
  const totalAllocGb = storagePools.reduce((s, p) => s + p.allocatedGb, 0);
  const avgCompression =
    storagePools.length > 0
      ? (storagePools.reduce((s, p) => s + p.compressionRatio, 0) / storagePools.length).toFixed(2)
      : null;

  const modalityCounts = [
    { code: 'CT / MRI', count: orders.filter((o) => o.modality === 'CT' || o.modality === 'MR').length, color: '#2589FF' },
    { code: 'X-Ray / DR', count: orders.filter((o) => o.modality === 'DX' || o.modality === 'DR' || o.modality === 'CR').length, color: '#06B6D4' },
    { code: 'Ultrasound', count: orders.filter((o) => o.modality === 'US').length, color: '#F59E0B' },
    { code: 'MG / RF / DXA', count: orders.filter((o) => o.modality === 'MG' || o.modality === 'RF' || o.modality === 'DXA').length, color: '#F43F5E' }
  ];
  const totalModCount = Math.max(1, orders.length);

  const displayOrders = branchFilter === 'all' ? orders : orders.filter((o) => o.status !== 'verified');
  const modalityOptions = Array.from(new Set(displayOrders.map((order) => order.modality))).sort();
  const filteredDisplayOrders = displayOrders.filter((order) => {
    if (!isWithinDateRange(order.createdAt || order.scheduledDate, dateFrom, dateTo)) return false;
    if (statusFilter !== 'all' && order.status !== statusFilter) return false;
    if (modalityFilter !== 'all' && order.modality !== modalityFilter) return false;
    const term = tableSearch.trim().toLowerCase();
    if (!term) return true;
    const patient = patients.find((item) => item.id === order.patientId);
    return [
      order.accessionNumber,
      order.examName,
      order.modality,
      order.priority,
      order.status,
      order.referringDoctor,
      patient?.firstName,
      patient?.lastName,
      patient?.mrn
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase()
      .includes(term);
  });

  const pagination = useTablePagination(filteredDisplayOrders, 10);

  return (
    <div className="space-y-6">
      <PortalHero
        eyebrow="Imaging command center"
        title={title}
        description={subtitle}
        statusLabel={statCount > 0 ? `${statCount} STAT priorit${statCount === 1 ? 'y' : 'ies'}` : 'Live worklist'}
        metrics={[
          { label: 'Total studies', value: orders.length, hint: `${orders.filter((o) => o.status === 'scheduled' || o.status === 'checked_in').length} scheduled`, tone: 'sky' },
          { label: 'Awaiting read', value: acquiredOrReported.length, hint: avgTatLabel, tone: 'amber' },
          { label: 'Verified', value: verifiedStudies.length, hint: 'Signed reports', tone: 'emerald' },
          { label: 'STAT queue', value: statCount, hint: statCount > 0 ? 'Needs prioritisation' : 'No open STAT', tone: statCount > 0 ? 'rose' : 'teal' }
        ]}
        actions={[
          ...(allowedRoles.includes('rad_admin')
            ? [
                {
                  label: 'Access control',
                  onClick: () => setActiveMenu('admin_rbac'),
                  primary: true
                },
                {
                  label: 'Facility settings',
                  onClick: () => setActiveMenu('admin_facility')
                }
              ]
            : allowedRoles.includes('radiologist')
            ? [
                {
                  label: 'Open reading worklist',
                  onClick: () => setActiveMenu('rad_worklist'),
                  primary: true
                }
              ]
            : allowedRoles.includes('pacs_admin')
            ? [
                {
                  label: 'PACS storage',
                  onClick: () => setActiveMenu('pacs_dashboard')
                }
              ]
            : [])
        ]}
      />

      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-1 rounded-xl border border-slate-200 bg-white p-1">
          <button
            onClick={() => setBranchFilter('all')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
              branchFilter === 'all' ? 'bg-[#06182B] text-white shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            All studies
          </button>
          <button
            onClick={() => setBranchFilter('active')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
              branchFilter === 'active' ? 'bg-[#06182B] text-white shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Active queue
          </button>
        </div>
        <span className="text-[11px] font-medium text-slate-500">
          {displayOrders.length} stud{displayOrders.length === 1 ? 'y' : 'ies'} in view
        </span>
      </div>

      {/* 4 KPI Cards (MediKit pastel icon style, tabular numbers, clean metadata) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-[0_2px_14px_-3px_rgba(15,23,42,0.05)] hover:-translate-y-0.5 transition-transform">
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-full bg-sky-50 text-[#2589FF] flex items-center justify-center shrink-0">
              <ScanLine className="w-5 h-5" />
            </div>
            <div>
              <div className="text-2xl font-extrabold text-slate-900 tabular-nums">{orders.length}</div>
              <div className="text-xs text-slate-500 font-medium">Total Imaging Studies</div>
            </div>
          </div>
          <div className="mt-3 pt-2.5 border-t border-slate-100 text-[11px] text-slate-500 flex items-center justify-between">
            <span>{orders.filter((o) => o.status === 'scheduled' || o.status === 'checked_in').length} scheduled/waiting</span>
            <span className="font-mono text-[#2589FF] font-semibold">MWL Active</span>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-[0_2px_14px_-3px_rgba(15,23,42,0.05)] hover:-translate-y-0.5 transition-transform">
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-full bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
              <Clock className="w-5 h-5" />
            </div>
            <div>
              <div className="text-2xl font-extrabold text-slate-900 tabular-nums">{acquiredOrReported.length}</div>
              <div className="text-xs text-slate-500 font-medium">Awaiting interpretation</div>
            </div>
          </div>
          <div className="mt-3 pt-2.5 border-t border-slate-100 text-[11px] text-slate-500 flex items-center justify-between">
            <span>{statCount} STAT emergency priority</span>
            <span className="font-mono text-amber-700 font-semibold">{avgTatLabel}</span>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-[0_2px_14px_-3px_rgba(15,23,42,0.05)] hover:-translate-y-0.5 transition-transform">
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
              <FileCheck2 className="w-5 h-5" />
            </div>
            <div>
              <div className="text-2xl font-extrabold text-slate-900 tabular-nums">{verifiedStudies.length}</div>
              <div className="text-xs text-slate-500 font-medium">Verified Reports</div>
            </div>
          </div>
          <div className="mt-3 pt-2.5 border-t border-slate-100 text-[11px] text-slate-500 flex items-center justify-between">
            <span>Digitally signed reports</span>
            <span className="font-mono text-emerald-700 font-semibold">Verified</span>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-[0_2px_14px_-3px_rgba(15,23,42,0.05)] hover:-translate-y-0.5 transition-transform">
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-full bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
              <HardDrive className="w-5 h-5" />
            </div>
            <div>
              <div className="text-2xl font-extrabold text-slate-900 tabular-nums">{totalUsedGb.toLocaleString()} GB</div>
              <div className="text-xs text-slate-500 font-medium">PACS Storage ({totalAllocGb.toLocaleString()} GB)</div>
            </div>
          </div>
          <div className="mt-3 pt-2.5 border-t border-slate-100 text-[11px] text-slate-500 flex items-center justify-between">
            <span>Lossless compression ratio</span>
            <span className="font-mono text-slate-800 font-semibold">
              {avgCompression ? `${avgCompression}× saved` : 'No compression data'}
            </span>
          </div>
        </div>
      </div>

      <h2 className="sr-only">Radiology dashboard analytics</h2>
      {/* Middle Analytics Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Concentric Modality Mix Radial */}
        <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200/80 p-5 shadow-[0_2px_14px_-3px_rgba(15,23,42,0.05)] flex flex-col justify-between">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-bold text-slate-900">Study Mix by Modality</h3>
            <span className="text-[11px] font-mono text-slate-400">DICOM 3.0</span>
          </div>

          <div className="flex items-center justify-center my-2">
            <svg viewBox="0 0 180 180" className="w-40 h-40">
              {modalityCounts.map((m, idx) => {
                const radius = 72 - idx * 14;
                const circ = 2 * Math.PI * radius;
                const pct = Math.max(0.12, m.count / totalModCount);
                return (
                  <g key={m.code}>
                    <circle cx="90" cy="90" r={radius} fill="none" stroke="#F1F5F9" strokeWidth="9" />
                    <circle
                      cx="90"
                      cy="90"
                      r={radius}
                      fill="none"
                      stroke={m.color}
                      strokeWidth="9"
                      strokeLinecap="round"
                      strokeDasharray={`${circ * pct} ${circ}`}
                      transform="rotate(-90 90 90)"
                    />
                  </g>
                );
              })}
              <text x="90" y="88" textAnchor="middle" className="fill-slate-900 text-lg font-extrabold font-mono">
                {orders.length}
              </text>
              <text x="90" y="104" textAnchor="middle" className="fill-slate-400 text-[10px]">
                Studies
              </text>
            </svg>
          </div>

          <div className="grid grid-cols-2 gap-2 pt-3 border-t border-slate-100 text-xs">
            {modalityCounts.map((m) => (
              <div key={m.code} className="flex items-center justify-between text-slate-700">
                <span className="flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full" style={{ backgroundColor: m.color }} />
                  <span className="truncate">{m.code}</span>
                </span>
                <span className="font-mono font-bold tabular-nums">{m.count}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Modality & Equipment Readiness */}
        <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200/80 p-5 shadow-[0_2px_14px_-3px_rgba(15,23,42,0.05)] space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900">Modality Utilisation</h3>
            {allowedRoles.includes('rad_admin') && (
              <button
                onClick={() => setActiveMenu('admin_modalities')}
                className="text-xs font-semibold text-[#2589FF] hover:underline"
              >
                Manage Devices
              </button>
            )}
          </div>
          <div className="space-y-3">
            {modalities.length === 0 ? (
              <div className="p-4 rounded-xl bg-[#F8FAFD] text-xs text-slate-500">
                No DICOM modalities paired yet for {currentTenant.name}. Connect a scanner in Radiology Admin or PACS Devices.
              </div>
            ) : (
              modalities.slice(0, 5).map((dev) => (
                <div key={dev.id} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-800 truncate pr-2">
                      {dev.modality} · {dev.model}
                    </span>
                    <span className="font-mono text-slate-600 tabular-nums shrink-0">{dev.utilizationPct}%</span>
                  </div>
                  <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full ${
                        dev.status === 'maintenance' ? 'bg-amber-500' : 'bg-[#2589FF]'
                      }`}
                      style={{ width: `${dev.utilizationPct}%` }}
                    />
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* PACS & Clinical Operational Alerts */}
        <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200/80 p-5 shadow-[0_2px_14px_-3px_rgba(15,23,42,0.05)] space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900">Operational &amp; PACS Alerts</h3>
            {allowedRoles.includes('pacs_admin') && (
              <button
                onClick={() => setActiveMenu('pacs_logs')}
                className="text-xs font-semibold text-[#2589FF] hover:underline"
              >
                System Logs
              </button>
            )}
          </div>
          <div className="space-y-2.5 text-xs">
            {statCount > 0 && (
              <div className="w-full rounded-xl bg-rose-50/70 p-3 text-left">
                <div className="flex items-center gap-2.5">
                  <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                  <div>
                    <div className="font-bold text-slate-900">{statCount} STAT Study Pending Read</div>
                    <div className="text-[11px] text-slate-500">
                      Immediate radiologist review and sign-off required.
                    </div>
                  </div>
                </div>
              </div>
            )}

            {modalities
              .filter((m) => m.status === 'maintenance' || m.qaStatus === 'due_soon')
              .slice(0, 2)
              .map((m) => (
                <div
                  key={m.id}
                  className="p-3 rounded-xl bg-[#F8FAFD] flex items-center justify-between gap-2"
                >
                  <div className="flex items-center gap-2.5">
                    <Cpu className="w-4 h-4 text-amber-600 shrink-0" />
                    <div>
                      <div className="font-semibold text-slate-900">{m.model} ({m.aeTitle})</div>
                      <div className="text-[11px] text-slate-500">
                        {m.status === 'maintenance' ? 'Under scheduled maintenance' : `QA due · ${m.nextMaintenanceDate}`}
                      </div>
                    </div>
                  </div>
                </div>
              ))}

            <div className="p-3 rounded-xl bg-[#F8FAFD] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <HardDrive className="w-4 h-4 text-[#2589FF] shrink-0" />
                <div>
                  <div className="font-semibold text-slate-900">PACS archive &amp; compression</div>
                  <div className="text-[11px] text-slate-500">
                    Review storage pools, archive jobs and lossless compression in PACS Administration.
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Live Integrated RIS/PACS Worklist Preview Table */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-[0_2px_14px_-3px_rgba(15,23,42,0.05)] overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-slate-900">Live Integrated RIS–PACS Study Pipeline</h3>
            <p className="text-[11px] text-slate-500">
              Single-flow tracking from Scheduling → Check-In → Modality Acquisition → PACS → Radiologist Verification
            </p>
          </div>
        </div>
        <div className="p-3">
          <TableToolbar
            search={tableSearch}
            onSearchChange={setTableSearch}
            placeholder="Search accession, patient, MRN, examination or clinician…"
            resultCount={filteredDisplayOrders.length}
            resultLabel="study"
            dateFrom={dateFrom}
            dateTo={dateTo}
            onDateFromChange={setDateFrom}
            onDateToChange={setDateTo}
            onClear={() => {
              setTableSearch('');
              setStatusFilter('all');
              setModalityFilter('all');
              setDateFrom('');
              setDateTo('');
            }}
            filters={[
              {
                key: 'status',
                label: 'Filter by study status',
                value: statusFilter,
                onChange: setStatusFilter,
                options: [
                  { value: 'all', label: 'All statuses' },
                  { value: 'scheduled', label: 'Scheduled' },
                  { value: 'checked_in', label: 'Checked in' },
                  { value: 'acquired', label: 'Acquired' },
                  { value: 'reported', label: 'Reported' },
                  { value: 'verified', label: 'Verified' }
                ]
              },
              {
                key: 'modality',
                label: 'Filter by modality',
                value: modalityFilter,
                onChange: setModalityFilter,
                options: [
                  { value: 'all', label: 'All modalities' },
                  ...modalityOptions.map((modality) => ({ value: modality, label: modality }))
                ]
              }
            ]}
          />
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50/70 text-slate-500 border-b border-slate-100">
              <tr>
                <th className="py-2.5 px-4 font-semibold">Accession</th>
                <th className="py-2.5 px-4 font-semibold">Patient</th>
                <th className="py-2.5 px-4 font-semibold">Examination &amp; Modality</th>
                <th className="py-2.5 px-4 font-semibold">Priority</th>
                <th className="py-2.5 px-4 font-semibold">Status</th>
                <th className="py-2.5 px-4 font-semibold text-right">PACS Size</th>
                <th className="py-2.5 px-4 font-semibold text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredDisplayOrders.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-400">
                    {displayOrders.length === 0
                      ? `No imaging studies recorded yet for ${currentTenant.name}.`
                      : 'No studies match the current search or filters.'}
                  </td>
                </tr>
              ) : (
                pagination.paged.map((o) => {
                const pat = patients.find((p) => p.id === o.patientId);
                return (
                  <tr key={o.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3 px-4 font-mono font-semibold text-slate-800">{o.accessionNumber}</td>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900">
                        {pat ? `${pat.firstName} ${pat.lastName}` : 'Unknown'}
                      </div>
                      <div className="text-[11px] font-mono text-slate-400">
                        {pat?.mrn || '-'}
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-slate-800">{o.examName}</div>
                      <div className="text-[11px] text-slate-500">
                        {o.modality} · {o.referringDoctor}
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`font-mono text-[11px] font-bold uppercase ${
                          o.priority === 'stat'
                            ? 'text-rose-600'
                            : o.priority === 'urgent'
                            ? 'text-amber-600'
                            : 'text-slate-600'
                        }`}
                      >
                        {o.priority}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`font-semibold text-[11px] capitalize ${
                          o.status === 'verified'
                            ? 'text-emerald-700'
                            : o.status === 'acquired' || o.status === 'reported'
                            ? 'text-[#2589FF]'
                            : 'text-amber-700'
                        }`}
                      >
                        {o.status.replace('_', ' ')}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-600">
                      {o.compressedSizeMb ? `${o.compressedSizeMb} MB` : '—'}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="flex flex-wrap items-center justify-end gap-1.5">
                        {allowedRoles.includes('radiologist') || allowedRoles.includes('pacs_admin') ? (
                          <RowAction
                            icon={<MonitorPlay className="h-3.5 w-3.5" />}
                            onClick={() => openStudyInDicomViewer(o.id, true)}
                          >
                            Open DICOM
                          </RowAction>
                        ) : (
                          <span className="text-[10px] font-semibold text-slate-400">
                            Impersonate a radiologist to view
                          </span>
                        )}
                        <SuperAdminDeleteButton
                          label={deletingOrderId === o.id ? 'Deleting…' : 'Delete'}
                          disabled={deletingOrderId === o.id}
                          onClick={() => void handleDeleteStudy(o)}
                          title="Permanently delete this imaging study from the RIS-PACS pipeline"
                        />
                      </div>
                    </td>
                  </tr>
                );
              })
              )}
            </tbody>
          </table>
        </div>
        <TablePagination
          page={pagination.page}
          pageSize={pagination.pageSize}
          total={filteredDisplayOrders.length}
          onPageChange={pagination.setPage}
          onPageSizeChange={pagination.setPageSize}
        />
      </div>
    </div>
  );
};
