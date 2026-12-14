import React, { useMemo, useState } from 'react';
import {
  ArrowDownToLine,
  BarChart3,
  CheckCircle2,
  Clock,
  HeartPulse,
  ShieldAlert,
  TrendingUp
} from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { isCardiacStudy } from '../../../utils/cardiology';
import { TablePagination, useTablePagination } from '../../common/TablePagination';
import { downloadCsv, rowsToCsv } from '../../../utils/tableExport';
import type { RadiologyOrder } from '../../../types';

const STUDY_CLASS_ORDER = ['Echocardiography', 'ECG', 'Stress Test', 'Holter Monitor', 'Cardiac Imaging', 'Other Cardiac'];

function studyClass(order: RadiologyOrder): string {
  const text = `${order.examName || ''} ${order.cardiologyData?.studyType || ''}`.toLowerCase();
  if (/holter|ambulatory ecg|ambulatory blood/.test(text)) return 'Holter Monitor';
  if (/stress|dobutamine|treadmill/.test(text)) return 'Stress Test';
  if (/ecg|ekg|electrocardio/.test(text)) return 'ECG';
  if (/echo|echocardiog/.test(text)) return 'Echocardiography';
  if (/cardiac|heart|coronary|myocard|valve|aort|pericard/.test(text)) return 'Cardiac Imaging';
  return 'Other Cardiac';
}

function diffMinutes(start?: string | null, end?: string | null): number | null {
  if (!start || !end) return null;
  const startMs = new Date(start).getTime();
  const endMs = new Date(end).getTime();
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs < startMs) return null;
  return Math.round((endMs - startMs) / 60000);
}

function formatDuration(minutes: number | null): string {
  if (minutes === null) return '—';
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (hours < 24) return `${hours}h ${mins}m`;
  return `${Math.floor(hours / 24)}d ${hours % 24}h`;
}

const moneyTime = (value: number | null) => formatDuration(value);

export const CardiologyAnalyticsView: React.FC = () => {
  const { currentTenant, radiologyOrders, patients, authenticatedUser, currentUser } = useApp();
  const activeUser = authenticatedUser || currentUser;
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [classFilter, setClassFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [search, setSearch] = useState('');

  const cardiacOrders = useMemo(
    () =>
      radiologyOrders
        .filter((order) => order.tenantId === currentTenant.id && isCardiacStudy(order))
        .sort(
          (a, b) =>
            new Date(b.verifiedAt || b.reportedAt || b.createdAt).getTime() -
            new Date(a.verifiedAt || a.reportedAt || a.createdAt).getTime()
        ),
    [radiologyOrders, currentTenant.id]
  );

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return cardiacOrders.filter((order) => {
      const date = (order.verifiedAt || order.reportedAt || order.createdAt || '').slice(0, 10);
      if (dateFrom && date < dateFrom) return false;
      if (dateTo && date > dateTo) return false;
      if (classFilter !== 'all' && studyClass(order) !== classFilter) return false;
      if (statusFilter !== 'all' && order.status !== statusFilter) return false;
      if (!term) return true;
      const patient = patients.find((item) => item.id === order.patientId);
      return [
        order.accessionNumber,
        order.examName,
        order.referringDoctor,
        order.verifiedBy,
        order.reportedBy,
        patient?.firstName,
        patient?.lastName,
        patient?.mrn
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(term);
    });
  }, [cardiacOrders, dateFrom, dateTo, classFilter, statusFilter, search, patients]);

  const pagination = useTablePagination(filtered, 10);

  const stats = useMemo(() => {
    const verified = filtered.filter((order) => order.status === 'verified');
    const awaiting = filtered.filter((order) => order.status === 'acquired' || order.status === 'reported');
    const critical = filtered.filter((order) => order.isCriticalFinding);
    const pendingEscalation = critical.filter(
      (order) =>
        !order.cardiologyData?.criticalEscalation?.status ||
        order.cardiologyData.criticalEscalation.status === 'not_escalated'
    );

    const toVerify = verified
      .map((order) =>
        diffMinutes(
          order.acquiredAt || order.checkedInAt || order.scheduledDate || order.createdAt,
          order.verifiedAt || order.reportedAt
        )
      )
      .filter((value): value is number => value !== null);
    const toReport = verified
      .map((order) =>
        diffMinutes(
          order.acquiredAt || order.checkedInAt || order.scheduledDate || order.createdAt,
          order.reportedAt || order.verifiedAt
        )
      )
      .filter((value): value is number => value !== null);
    const checkinToAcquire = filtered
      .map((order) => diffMinutes(order.checkedInAt, order.acquiredAt))
      .filter((value): value is number => value !== null);
    const statVerified = verified.filter(
      (order) => order.priority === 'stat'
    );
    const statWithinSla = statVerified.filter((order) => {
      const minutes = diffMinutes(
        order.acquiredAt || order.checkedInAt || order.scheduledDate || order.createdAt,
        order.verifiedAt || order.reportedAt
      );
      return minutes !== null && minutes <= 60;
    });

    const average = (values: number[]) =>
      values.length > 0 ? Math.round(values.reduce((sum, value) => sum + value, 0) / values.length) : null;

    return {
      total: filtered.length,
      verified: verified.length,
      awaiting: awaiting.length,
      critical: critical.length,
      pendingEscalation: pendingEscalation.length,
      avgToReport: average(toReport),
      avgToVerify: average(toVerify),
      avgCheckinToAcquire: average(checkinToAcquire),
      statSlaPercent:
        statVerified.length > 0 ? Math.round((statWithinSla.length / statVerified.length) * 100) : null,
      myVerified: verified.filter((order) => order.verifiedBy === activeUser.name).length
    };
  }, [filtered, activeUser.name]);

  const byClass = useMemo(() => {
    const counts = new Map<string, { total: number; verified: number }>();
    STUDY_CLASS_ORDER.forEach((name) => counts.set(name, { total: 0, verified: 0 }));
    filtered.forEach((order) => {
      const key = studyClass(order);
      const current = counts.get(key) || { total: 0, verified: 0 };
      current.total += 1;
      if (order.status === 'verified') current.verified += 1;
      counts.set(key, current);
    });
    return Array.from(counts.entries())
      .map(([name, value]) => ({ name, ...value }))
      .filter((item) => item.total > 0);
  }, [filtered]);

  const maxClass = Math.max(1, ...byClass.map((item) => item.total));

  const exportCsv = () => {
    downloadCsv(
      `cardiology-analytics-${new Date().toISOString().slice(0, 10)}.csv`,
      rowsToCsv([
        [
          'Accession',
          'Patient',
          'Examination',
          'Class',
          'Priority',
          'Status',
          'Referred by',
          'Signed by',
          'Reported at',
          'Verified at',
          'TAT minutes',
          'Critical'
        ],
        ...filtered.map((order) => {
          const patient = patients.find((item) => item.id === order.patientId);
          return [
            order.accessionNumber,
            patient ? `${patient.firstName} ${patient.lastName}`.trim() : '',
            order.examName,
            studyClass(order),
            order.priority,
            order.status,
            order.referringDoctor || '',
            order.verifiedBy || order.reportedBy || '',
            order.reportedAt || '',
            order.verifiedAt || '',
            String(
              diffMinutes(
                order.acquiredAt || order.checkedInAt || order.scheduledDate || order.createdAt,
                order.verifiedAt || order.reportedAt
              ) ?? ''
            ),
            order.isCriticalFinding ? 'Yes' : 'No'
          ];
        })
      ])
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
            <BarChart3 className="h-5 w-5 text-[#2589FF]" /> Cardiology Analytics &amp; TAT
          </h2>
          <p className="text-xs text-slate-500">
            Cardiac study volumes, report turnaround performance, critical result closure and STAT SLA tracking.
          </p>
        </div>
        <button
          type="button"
          onClick={exportCsv}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:border-[#2589FF]"
        >
          <ArrowDownToLine className="h-3.5 w-3.5" /> Export CSV
        </button>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          {
            label: 'Cardiac studies',
            value: stats.total,
            hint: `${stats.verified} verified`,
            icon: HeartPulse,
            tone: 'bg-rose-50 text-rose-700'
          },
          {
            label: 'Awaiting report',
            value: stats.awaiting,
            hint: 'Acquired or reported',
            icon: Clock,
            tone: 'bg-amber-50 text-amber-700'
          },
          {
            label: 'Average report TAT',
            value: moneyTime(stats.avgToReport),
            hint: 'Acquisition to signed report',
            icon: TrendingUp,
            tone: 'bg-sky-50 text-sky-700'
          },
          {
            label: 'Critical results',
            value: stats.critical,
            hint: `${stats.pendingEscalation} awaiting escalation`,
            icon: ShieldAlert,
            tone: 'bg-rose-50 text-rose-700'
          }
        ].map((card) => {
          const Icon = card.icon;
          return (
            <div key={card.label} className="rounded-2xl border border-slate-200 bg-white p-4">
              <div className="flex items-start justify-between">
                <div className={`flex h-9 w-9 items-center justify-center rounded-xl ${card.tone}`}>
                  <Icon className="h-4 w-4" />
                </div>
                <span className="text-[10px] font-bold uppercase tracking-wide text-slate-400">
                  Cardiology
                </span>
              </div>
              <div className="mt-3 text-2xl font-black text-slate-900">{card.value}</div>
              <div className="mt-0.5 text-[10px] font-semibold text-slate-500">{card.hint}</div>
            </div>
          );
        })}
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="text-[10px] font-bold uppercase tracking-wide text-slate-400">
            Average TAT stages
          </div>
          <div className="mt-3 space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-slate-600">Check-in → acquisition</span>
              <span className="font-mono font-bold text-slate-900">
                {moneyTime(stats.avgCheckinToAcquire)}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-600">Acquisition → reporting</span>
              <span className="font-mono font-bold text-slate-900">
                {moneyTime(stats.avgToReport)}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-600">Acquisition → final verification</span>
              <span className="font-mono font-bold text-slate-900">
                {moneyTime(stats.avgToVerify)}
              </span>
            </div>
            <div className="flex items-center justify-between border-t border-slate-100 pt-2">
              <span className="text-slate-600">STAT within 60 min</span>
              <span className="font-mono font-bold text-slate-900">
                {stats.statSlaPercent === null ? '—' : `${stats.statSlaPercent}%`}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-600">Signed by me</span>
              <span className="font-mono font-bold text-slate-900">{stats.myVerified}</span>
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 lg:col-span-2">
          <div className="text-[10px] font-bold uppercase tracking-wide text-slate-400">
            Volume by cardiac study class
          </div>
          <div className="mt-3 space-y-3">
            {byClass.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-400">
                No cardiac studies match the current filters.
              </div>
            ) : (
              byClass.map((item) => (
                <div key={item.name} className="space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-semibold text-slate-700">{item.name}</span>
                    <span className="font-mono text-slate-500">
                      {item.verified}/{item.total} verified
                    </span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-rose-500 to-rose-300"
                      style={{ width: `${Math.max(4, (item.total / maxClass) * 100)}%` }}
                    />
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200 bg-white p-3">
        <input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search accession, patient, examination or signed clinician…"
          className="min-w-[220px] flex-1 rounded-xl border border-slate-200 px-3 py-2 text-xs font-medium text-slate-900"
        />
        <select
          value={classFilter}
          onChange={(event) => setClassFilter(event.target.value)}
          className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-[11px] font-semibold text-slate-700"
        >
          <option value="all">All cardiac classes</option>
          {STUDY_CLASS_ORDER.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
        <select
          value={statusFilter}
          onChange={(event) => setStatusFilter(event.target.value)}
          className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-[11px] font-semibold text-slate-700"
        >
          <option value="all">All statuses</option>
          <option value="scheduled">Scheduled</option>
          <option value="checked_in">Checked in</option>
          <option value="acquired">Acquired</option>
          <option value="reported">Reported</option>
          <option value="verified">Verified</option>
          <option value="cancelled">Cancelled</option>
        </select>
        <input
          type="date"
          value={dateFrom}
          onChange={(event) => setDateFrom(event.target.value)}
          className="rounded-xl border border-slate-200 px-2.5 py-2 font-mono text-[11px] text-slate-700"
        />
        <input
          type="date"
          value={dateTo}
          onChange={(event) => setDateTo(event.target.value)}
          className="rounded-xl border border-slate-200 px-2.5 py-2 font-mono text-[11px] text-slate-700"
        />
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1040px] text-left text-xs">
            <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3 font-bold">Accession</th>
                <th className="px-4 py-3 font-bold">Patient</th>
                <th className="px-4 py-3 font-bold">Cardiac study</th>
                <th className="px-4 py-3 font-bold">Status</th>
                <th className="px-4 py-3 font-bold">Signed by</th>
                <th className="px-4 py-3 text-right font-bold">Report TAT</th>
                <th className="px-4 py-3 font-bold">Critical</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {pagination.paged.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-slate-400">
                    No cardiac studies match the current filters.
                  </td>
                </tr>
              ) : (
                pagination.paged.map((order) => {
                  const patient = patients.find((item) => item.id === order.patientId);
                  const tat =
                    order.status === 'verified'
                      ? diffMinutes(
                          order.acquiredAt || order.checkedInAt || order.scheduledDate || order.createdAt,
                          order.verifiedAt || order.reportedAt
                        )
                      : null;
                  return (
                    <tr key={order.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-mono font-bold text-slate-900">
                        {order.accessionNumber}
                      </td>
                      <td className="px-4 py-3 font-semibold text-slate-700">
                        {patient ? `${patient.firstName} ${patient.lastName}` : 'Patient'}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-800">{order.examName}</div>
                        <div className="text-[10px] text-slate-400">{studyClass(order)}</div>
                      </td>
                      <td className="px-4 py-3 capitalize text-slate-600">
                        {order.status.replace(/_/g, ' ')}
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {order.verifiedBy || order.reportedBy || '—'}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-bold text-slate-900">
                        {formatDuration(tat)}
                      </td>
                      <td className="px-4 py-3">
                        {order.isCriticalFinding ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-[9px] font-bold uppercase text-rose-700">
                            <CheckCircle2 className="h-3 w-3" /> Critical
                          </span>
                        ) : (
                          <span className="text-[10px] text-slate-400">—</span>
                        )}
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
          total={filtered.length}
          pageSizeOptions={[10, 25, 50, 100]}
          onPageChange={pagination.setPage}
          onPageSizeChange={pagination.setPageSize}
        />
      </div>
    </div>
  );
};
