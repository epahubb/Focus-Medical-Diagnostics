import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownUp,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  FileText,
  Lock,
  MonitorPlay,
  Printer,
  RefreshCw,
  UserCheck
} from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { isStudyAssignedToClinician, useRadiology } from '../../../context/RadiologyContext';
import { openHorosStudy } from '../../../utils/horos';
import type { RadiologyOrder } from '../../../types';
import { TablePagination } from '../../common/TablePagination';
import { isCardiacStudy } from '../../../utils/cardiology';
import { TableSummaryCards } from '../../common/TableSummaryCards';
import { RowAction } from '../../common/RowAction';
import { DateRangeFilter } from '../../common/DateRangeFilter';
import { MedicalReportPrintModal } from '../../common/MedicalReportPrintModal';
import { isWithinDateRange } from '../../../utils/dateRange';
import {
  formatElapsed,
  getReportingStatus,
  PRIORITY_ORDER,
  REPORTING_STATUS_LABELS,
  REPORTING_STATUS_STYLES,
  reportActionEnabled,
  reportActionLabel,
  waitingSince
} from '../../../utils/radiologyReporting';

type SortKey = 'priority' | 'accession' | 'patient' | 'examination' | 'assigned' | 'status' | 'waiting';

interface RadiologistWorklistProps {
  modalityScope?: string;
  cardiacOnly?: boolean;
  allowSelfAssign?: boolean;
  title?: string;
  description?: string;
}

export const RadiologistWorklist: React.FC<RadiologistWorklistProps> = ({
  modalityScope,
  cardiacOnly = false,
  allowSelfAssign = false,
  title = 'Radiology Interpretation Worklist',
  description = 'Studies assigned to you, prioritised by clinical urgency and interpretation waiting time.'
}) => {
  const {
    currentTenant,
    authenticatedUser,
    currentUser,
    patients,
    radiologyOrders,
    refreshBootstrap
  } = useApp();
  const { setSelectedViewerOrderId, setActiveMenu, pushToast, settings, assignStudyToRadiologist } = useRadiology();
  const activeUser = authenticatedUser || currentUser;
  const canReviewAll = ['super_admin', 'org_admin'].includes(activeUser.role);

  const [search, setSearch] = useState('');
  const [modality, setModality] = useState('all');
  const [priority, setPriority] = useState('all');
  const [reportStatus, setReportStatus] = useState('all');
  const [radiologist, setRadiologist] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [sortKey, setSortKey] = useState<SortKey | null>(null);
  const [printOrder, setPrintOrder] = useState<RadiologyOrder | null>(null);
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [refreshing, setRefreshing] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const authorizedOrders = useMemo(
    () =>
      radiologyOrders.filter(
        (order) =>
          order.tenantId === currentTenant.id &&
          (!modalityScope || order.modality === modalityScope) &&
          (!cardiacOnly || isCardiacStudy(order)) &&
          (canReviewAll ||
            isStudyAssignedToClinician(order, activeUser) ||
            (allowSelfAssign && !order.assignedRadiologistId && !order.assignedRadiologist))
      ),
    [
      radiologyOrders,
      currentTenant.id,
      canReviewAll,
      activeUser,
      modalityScope,
      cardiacOnly,
      allowSelfAssign
    ]
  );

  const radiologistOptions = useMemo(
    () =>
      Array.from(
        new Set(
          authorizedOrders
            .map((order) => order.assignedRadiologist || '')
            .filter((name) => name.trim().length > 0)
        )
      ).sort((a, b) => a.localeCompare(b)),
    [authorizedOrders]
  );

  const modalityOptions = useMemo(
    () =>
      Array.from(new Set(authorizedOrders.map((order) => order.modality).filter(Boolean))).sort(),
    [authorizedOrders]
  );

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return authorizedOrders.filter((order) => {
      const patient = patients.find((item) => item.id === order.patientId);
      const status = getReportingStatus(order);
      if (!isWithinDateRange(order.acquiredAt || order.scheduledDate || order.createdAt, dateFrom, dateTo)) {
        return false;
      }
      if (modality !== 'all' && order.modality !== modality) return false;
      if (priority !== 'all' && order.priority !== priority) return false;
      if (reportStatus !== 'all' && status !== reportStatus) return false;
      if (
        radiologist !== 'all' &&
        (order.assignedRadiologist || '').trim().toLowerCase() !== radiologist.toLowerCase()
      ) {
        return false;
      }
      if (!term) return true;
      return [
        order.accessionNumber,
        order.examName,
        order.modality,
        patient?.firstName,
        patient?.middleName,
        patient?.lastName,
        patient?.mrn,
        order.assignedRadiologist
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(term);
    });
  }, [authorizedOrders, patients, search, modality, priority, reportStatus, radiologist, dateFrom, dateTo]);

  const sorted = useMemo(() => {
    const list = [...filtered];
    const compareWaiting = (a: RadiologyOrder, b: RadiologyOrder) =>
      (waitingSince(b, now) ?? 0) - (waitingSince(a, now) ?? 0);
    const comparePriority = (a: RadiologyOrder, b: RadiologyOrder) =>
      PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority];
    const value = (order: RadiologyOrder, key: SortKey): string | number => {
      const patient = patients.find((item) => item.id === order.patientId);
      switch (key) {
        case 'priority':
          return PRIORITY_ORDER[order.priority];
        case 'accession':
          return new Date(order.acquiredAt || order.scheduledDate).getTime() || 0;
        case 'patient':
          return `${patient?.lastName || ''} ${patient?.firstName || ''}`.toLowerCase();
        case 'examination':
          return `${order.examName} ${order.modality}`.toLowerCase();
        case 'assigned':
          return (order.assignedRadiologist || '').toLowerCase();
        case 'status':
          return REPORTING_STATUS_LABELS[getReportingStatus(order)];
        case 'waiting':
          return waitingSince(order, now) ?? -1;
      }
    };
    list.sort((a, b) => {
      if (!sortKey) {
        const p = comparePriority(a, b);
        return p !== 0 ? p : compareWaiting(a, b);
      }
      const av = value(a, sortKey);
      const bv = value(b, sortKey);
      const result =
        typeof av === 'number' && typeof bv === 'number'
          ? av - bv
          : String(av).localeCompare(String(bv));
      if (result !== 0) return sortDirection === 'asc' ? result : -result;
      const p = comparePriority(a, b);
      return p !== 0 ? p : compareWaiting(a, b);
    });
    return list;
  }, [filtered, patients, sortKey, sortDirection, now]);

  const pageCount = Math.max(1, Math.ceil(sorted.length / pageSize));
  useEffect(() => {
    if (page > pageCount) setPage(pageCount);
  }, [page, pageCount]);

  const paged = sorted.slice((page - 1) * pageSize, page * pageSize);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDirection((direction) => (direction === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDirection('asc');
    }
    setPage(1);
  };

  const SortHeader: React.FC<{ label: string; sort?: SortKey; className?: string }> = ({
    label,
    sort,
    className = ''
  }) => (
    <th className={`py-3 px-4 font-semibold ${className}`} aria-sort={sort && sortKey === sort ? (sortDirection === 'asc' ? 'ascending' : 'descending') : 'none'}>
      {sort ? (
        <button
          type="button"
          onClick={() => toggleSort(sort)}
          className="inline-flex items-center gap-1 hover:text-slate-800"
        >
          {label}
          {sortKey === sort ? (
            sortDirection === 'asc' ? (
              <ChevronUp className="h-3 w-3" />
            ) : (
              <ChevronDown className="h-3 w-3" />
            )
          ) : (
            <ArrowDownUp className="h-3 w-3 opacity-40" />
          )}
        </button>
      ) : (
        label
      )}
    </th>
  );

  const clearFilters = () => {
    setSearch('');
    setModality('all');
    setPriority('all');
    setReportStatus('all');
    setRadiologist('all');
    setDateFrom('');
    setDateTo('');
    setSortKey(null);
    setPage(1);
  };

  const refresh = async () => {
    setRefreshing(true);
    await refreshBootstrap();
    setNow(Date.now());
    setRefreshing(false);
    pushToast('info', 'Interpretation worklist refreshed.');
  };

  const openReport = (order: RadiologyOrder) => {
    setSelectedViewerOrderId(order.id);
    setActiveMenu('rad_reporting');
  };

  const openViewer = (order: RadiologyOrder) => {
    setSelectedViewerOrderId(order.id);
    setActiveMenu('rad_viewer');
  };

  const statusCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    authorizedOrders.forEach((order) => {
      const status = getReportingStatus(order);
      counts[status] = (counts[status] || 0) + 1;
    });
    return counts;
  }, [authorizedOrders]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="text-lg font-bold text-slate-900">{title}</h2>
          <p className="text-xs text-slate-500">{description}</p>
        </div>
        <button
          type="button"
          onClick={() => void refresh()}
          disabled={refreshing}
          className="inline-flex items-center gap-1.5 self-start rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:border-[#2589FF] disabled:opacity-60"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          {refreshing ? 'Refreshing…' : 'Refresh'}
        </button>
      </div>

      <TableSummaryCards
        cards={[
          {
            label: 'Awaiting images',
            value: statusCounts.awaiting_images || 0,
            hint: 'Acquisition not complete',
            tone: 'warning'
          },
          {
            label: 'Ready to report',
            value: statusCounts.ready_to_report || 0,
            hint: 'Images available',
            tone: 'brand'
          },
          {
            label: 'Draft / pending',
            value: (statusCounts.draft || 0) + (statusCounts.pending_verification || 0),
            hint: 'In the reporting workflow',
            tone: 'info'
          },
          {
            label: 'Signed / released',
            value:
              (statusCounts.signed || 0) +
              (statusCounts.released || 0) +
              (statusCounts.addendum || 0),
            hint: 'Finalised reports',
            tone: 'success'
          }
        ]}
      />

      <div className="rounded-2xl border border-slate-200 bg-white p-4">
        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-[minmax(260px,1fr)_repeat(4,minmax(130px,auto))]">
          <input
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
            }}
            placeholder="Search accession, patient, MRN or examination…"
            aria-label="Search interpretation worklist"
            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:border-[#2589FF] focus:outline-none"
          />
          <select
            value={modality}
            onChange={(event) => {
              setModality(event.target.value);
              setPage(1);
            }}
            aria-label="Filter by modality"
            className="rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-semibold text-slate-700"
          >
            <option value="all">All modalities</option>
            {modalityOptions.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
          <select
            value={priority}
            onChange={(event) => {
              setPriority(event.target.value);
              setPage(1);
            }}
            aria-label="Filter by priority"
            className="rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-semibold text-slate-700"
          >
            <option value="all">All priorities</option>
            <option value="stat">STAT</option>
            <option value="urgent">Urgent</option>
            <option value="routine">Routine</option>
          </select>
          <select
            value={reportStatus}
            onChange={(event) => {
              setReportStatus(event.target.value);
              setPage(1);
            }}
            aria-label="Filter by reporting status"
            className="rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-semibold text-slate-700"
          >
            <option value="all">All report statuses</option>
            {Object.entries(REPORTING_STATUS_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
          <select
            value={radiologist}
            onChange={(event) => {
              setRadiologist(event.target.value);
              setPage(1);
            }}
            aria-label="Filter by assigned radiologist"
            className="rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-semibold text-slate-700"
          >
            <option value="all">All radiologists</option>
            {radiologistOptions.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </div>
        <div className="mt-2">
          <DateRangeFilter
            dateFrom={dateFrom}
            dateTo={dateTo}
            onDateFromChange={(value) => {
              setDateFrom(value);
              setPage(1);
            }}
            onDateToChange={(value) => {
              setDateTo(value);
              setPage(1);
            }}
            label="Filter interpretation worklist by date"
          />
        </div>
        <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500">
          <span>
            {sorted.length} assigned study{sorted.length === 1 ? '' : 'ies'}
          </span>
          <button type="button" onClick={clearFilters} className="font-bold text-slate-600 hover:text-slate-900">
            Clear filters
          </button>
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1180px] text-left text-xs">
            <thead className="border-b border-slate-100 bg-slate-50 text-slate-500">
              <tr>
                <SortHeader label="Accession" sort="accession" />
                <SortHeader label="Patient" sort="patient" />
                <SortHeader label="Examination" sort="examination" />
                <SortHeader label="Priority" sort="priority" />
                <SortHeader label="Assigned Radiologist" sort="assigned" />
                <SortHeader label="Report Status" sort="status" />
                <SortHeader label="Waiting Time" sort="waiting" />
                <th className="py-3 px-4 text-right font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {paged.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-12 text-center text-slate-400">
                    No studies match the current search and filters.
                  </td>
                </tr>
              ) : (
                paged.map((order) => {
                  const patient = patients.find((item) => item.id === order.patientId);
                  const status = getReportingStatus(order);
                  const assignedToMe = isStudyAssignedToClinician(order, activeUser);
                  const wait = waitingSince(order, now);
                  const canOpen = reportActionEnabled(status) && assignedToMe;
                  return (
                    <tr key={order.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <div className="font-mono font-bold text-slate-900">{order.accessionNumber}</div>
                        <div className="text-[10px] text-slate-500">
                          {new Date(order.acquiredAt || order.scheduledDate).toLocaleString()}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-bold text-slate-900">
                          {patient ? `${patient.firstName} ${patient.lastName}` : 'Patient'}
                        </div>
                        <div className="text-[10px] font-mono text-slate-500">{patient?.mrn}</div>
                        <div className="text-[10px] text-slate-400">
                          {patient?.age} yrs · {patient?.gender}
                        </div>
                      </td>
                      <td className="max-w-[250px] px-4 py-3">
                        <div className="font-semibold text-slate-800">{order.examName}</div>
                        <div className="text-[10px] font-mono text-slate-500">{order.modality}</div>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex rounded-full border px-2 py-0.5 text-[9px] font-bold uppercase ${
                            order.priority === 'stat'
                              ? 'border-rose-200 bg-rose-50 text-rose-700'
                              : order.priority === 'urgent'
                              ? 'border-amber-200 bg-amber-50 text-amber-800'
                              : 'border-slate-200 bg-slate-100 text-slate-600'
                          }`}
                        >
                          {order.priority.toUpperCase()}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-800">
                          {order.assignedRadiologist || 'Unassigned'}
                        </div>
                        {assignedToMe && (
                          <div className="text-[10px] font-bold text-emerald-700">Assigned to you</div>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex rounded-full border px-2 py-0.5 text-[9px] font-bold ${REPORTING_STATUS_STYLES[status]}`}
                        >
                          {REPORTING_STATUS_LABELS[status]}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px] font-semibold text-slate-700">
                        {status === 'awaiting_images' ? 'Not ready' : formatElapsed(wait)}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap items-center justify-end gap-1.5">
                          {allowSelfAssign &&
                            !order.assignedRadiologistId &&
                            !order.assignedRadiologist && (
                              <RowAction
                                variant="primary"
                                title="Assign this unassigned cardiac study to yourself"
                                onClick={() =>
                                  assignStudyToRadiologist(order.id, activeUser.name, activeUser.id)
                                }
                                icon={<UserCheck className="h-3 w-3" />}
                              >
                                Assign to me
                              </RowAction>
                            )}
                          {(settings.pacsViewer || 'horos') === 'horos' && canOpen && (
                            <RowAction
                              variant="secondary"
                              title="Open this study in Horos on the reporting workstation"
                              onClick={() =>
                                openHorosStudy(settings.horosViewerUrl, {
                                  accession: order.accessionNumber,
                                  studyUid: order.studyInstanceUid,
                                  patientId: order.patientId,
                                  patientName: patient
                                    ? `${patient.firstName} ${patient.lastName}`.trim()
                                    : ''
                                })
                              }
                              icon={<ExternalLink className="h-3 w-3" />}
                            >
                              Horos
                            </RowAction>
                          )}
                          <RowAction
                            disabled={!canOpen}
                            title={
                              !assignedToMe
                                ? `Restricted to ${order.assignedRadiologist || 'the assigned radiologist'}`
                                : status === 'awaiting_images'
                                ? 'Images have not been acquired yet'
                                : 'Open DICOM viewer'
                            }
                            onClick={() => openViewer(order)}
                            icon={canOpen ? <MonitorPlay className="h-3 w-3" /> : <Lock className="h-3 w-3" />}
                          >
                            DICOM
                          </RowAction>
                          <RowAction
                            variant="primary"
                            disabled={!canOpen}
                            title={
                              !assignedToMe
                                ? `Restricted to ${order.assignedRadiologist || 'the assigned radiologist'}`
                                : status === 'awaiting_images'
                                ? 'Images have not been acquired yet'
                                : reportActionLabel(status)
                            }
                            onClick={() => openReport(order)}
                            icon={<FileText className="h-3 w-3" />}
                          >
                            {reportActionLabel(status)}
                          </RowAction>
                          {(order.status === 'verified' ||
                            order.status === 'reported' ||
                            Boolean(order.findings?.trim()) ||
                            Boolean(order.impression?.trim()) ||
                            Boolean(order.externalReport)) && (
                            <RowAction
                              variant="secondary"
                              title="Print or save the signed report as PDF"
                              onClick={() => setPrintOrder(order)}
                              icon={<Printer className="h-3 w-3" />}
                            >
                              PDF
                            </RowAction>
                          )}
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
          page={page}
          pageSize={pageSize}
          total={sorted.length}
          pageSizeOptions={[10, 25, 50, 100]}
          onPageChange={setPage}
          onPageSizeChange={(size) => {
            setPageSize(size);
            setPage(1);
          }}
        />
      </div>

      {printOrder && (
        <MedicalReportPrintModal
          type="radiology"
          tenant={currentTenant}
          patient={patients.find((item) => item.id === printOrder.patientId)}
          radiologyOrder={printOrder}
          onClose={() => setPrintOrder(null)}
        />
      )}
    </div>
  );
};
