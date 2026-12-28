import React, { useMemo, useState } from 'react';
import {
  ArrowDownUp,
  ChevronDown,
  ChevronUp,
  FileText,
  Lock,
  MonitorPlay,
  Printer,
  Download,
  RefreshCw
} from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { isStudyAssignedToClinician, useRadiology } from '../../../context/RadiologyContext';
import type { RadiologyOrder } from '../../../types';
import { TablePagination } from '../../common/TablePagination';
import { TableSummaryCards } from '../../common/TableSummaryCards';
import { RowAction } from '../../common/RowAction';
import { SuperAdminDeleteButton } from '../../common/SuperAdminDeleteButton';
import { MedicalReportPrintModal } from '../../common/MedicalReportPrintModal';
import { RadiologyReportViewerModal } from './RadiologyReportViewerModal';
import { getReportingStatus } from '../../../utils/radiologyReporting';
import { downloadPrivateDocument } from '../../../utils/documentDownload';
import { isCardiacStudy } from '../../../utils/cardiology';
import { confirmMessage } from '../../../utils/confirmDialog';

type HistoryStatus = 'signed' | 'released' | 'amended';
type SortKey = 'accession' | 'patient' | 'reportDate' | 'radiologist';

const HISTORY_LABELS: Record<HistoryStatus, string> = {
  signed: 'Signed',
  released: 'Released',
  amended: 'Amended'
};

const HISTORY_STYLES: Record<HistoryStatus, string> = {
  signed: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  released: 'border-teal-200 bg-teal-50 text-teal-700',
  amended: 'border-orange-200 bg-orange-50 text-orange-800'
};

function historyStatus(order: RadiologyOrder): HistoryStatus {
  const lastVersion = order.reportVersions?.[order.reportVersions.length - 1];
  if (
    order.reportStatus === 'addendum' ||
    order.lastAmendedAt ||
    lastVersion?.status === 'amended'
  ) {
    return 'amended';
  }
  if (order.releasedAt) return 'released';
  return 'signed';
}

const radiologistOf = (order: RadiologyOrder) =>
  order.verifiedBy || order.reportedBy || order.assignedRadiologist || 'Radiologist';

interface RadiologistReportHistoryProps {
  modalityScope?: string;
  cardiacOnly?: boolean;
  title?: string;
  description?: string;
}

export const RadiologistReportHistory: React.FC<RadiologistReportHistoryProps> = ({
  modalityScope,
  cardiacOnly = false,
  title = 'Report History',
  description = 'Signed, released and amended radiology reports with complete version traceability.'
}) => {
  const {
    currentTenant,
    authenticatedUser,
    currentUser,
    patients,
    radiologyOrders,
    refreshBootstrap,
    deleteRadiologyOrder
  } = useApp();
  const { setSelectedViewerOrderId, setActiveMenu, pushToast } = useRadiology();
  const activeUser = authenticatedUser || currentUser;
  const canViewAllImages = ['super_admin', 'org_admin'].includes(activeUser.role);

  const [search, setSearch] = useState('');
  const [modality, setModality] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [radiologist, setRadiologist] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('reportDate');
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [refreshing, setRefreshing] = useState(false);
  const [viewing, setViewing] = useState<RadiologyOrder | null>(null);
  const [printing, setPrinting] = useState<RadiologyOrder | null>(null);
  const [deleteError, setDeleteError] = useState('');

  const handleDeleteOrder = async (order: RadiologyOrder) => {
    const patient = patients.find((item) => item.id === order.patientId);
    const patientName = patient
      ? `${patient.firstName} ${patient.lastName}`.trim()
      : order.patientId;
    const reportLabel = isCardiacStudy(order) ? 'cardiology report' : 'radiology report';
    const confirmed = await confirmMessage({
      title: 'Remove result',
      message: `Remove ${reportLabel} ${order.accessionNumber} (${order.examName}) for ${patientName}? It will disappear from report sections immediately. Linked PACS images, where present, will also be removed. Any invoice remains unchanged.`,
      confirmLabel: 'Remove result',
      tone: 'danger'
    });
    if (!confirmed) return;
    const result = await deleteRadiologyOrder(
      order.id,
      `Administrator removed ${order.accessionNumber} (${order.examName}) for ${patientName}.`
    );
    if (!result.ok) {
      setDeleteError(result.error || 'The result could not be removed.');
      return;
    }
    setDeleteError('');
    if (viewing?.id === order.id) setViewing(null);
    if (printing?.id === order.id) setPrinting(null);
  };

  const verifiedOrders = useMemo(
    () =>
      radiologyOrders.filter(
        (order) =>
          order.tenantId === currentTenant.id &&
          order.status === 'verified' &&
          (!modalityScope || order.modality === modalityScope) &&
          (!cardiacOnly || isCardiacStudy(order))
      ),
    [radiologyOrders, currentTenant.id, modalityScope, cardiacOnly]
  );

  const radiologistOptions = useMemo(
    () =>
      Array.from(
        new Set(verifiedOrders.map((order) => radiologistOf(order)).filter(Boolean))
      ).sort((a, b) => a.localeCompare(b)),
    [verifiedOrders]
  );

  const modalityOptions = useMemo(
    () =>
      Array.from(new Set(verifiedOrders.map((order) => order.modality).filter(Boolean))).sort(),
    [verifiedOrders]
  );

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return verifiedOrders.filter((order) => {
      const patient = patients.find((item) => item.id === order.patientId);
      const status = historyStatus(order);
      const signedDate = order.verifiedAt ? order.verifiedAt.slice(0, 10) : '';
      if (modality !== 'all' && order.modality !== modality) return false;
      if (statusFilter !== 'all' && status !== statusFilter) return false;
      if (radiologist !== 'all' && radiologistOf(order) !== radiologist) return false;
      if (dateFrom && signedDate < dateFrom) return false;
      if (dateTo && signedDate > dateTo) return false;
      if (!term) return true;
      return [
        order.accessionNumber,
        order.examName,
        order.modality,
        patient?.firstName,
        patient?.middleName,
        patient?.lastName,
        patient?.mrn,
        radiologistOf(order)
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(term);
    });
  }, [verifiedOrders, patients, search, modality, statusFilter, radiologist, dateFrom, dateTo]);

  const sorted = useMemo(() => {
    const value = (order: RadiologyOrder, key: SortKey): string | number => {
      const patient = patients.find((item) => item.id === order.patientId);
      switch (key) {
        case 'accession':
          return new Date(order.acquiredAt || order.scheduledDate).getTime() || 0;
        case 'patient':
          return `${patient?.lastName || ''} ${patient?.firstName || ''}`.toLowerCase();
        case 'reportDate':
          return new Date(order.verifiedAt || order.reportedAt || 0).getTime() || 0;
        case 'radiologist':
          return radiologistOf(order).toLowerCase();
      }
    };
    return [...filtered].sort((a, b) => {
      const av = value(a, sortKey);
      const bv = value(b, sortKey);
      const result =
        typeof av === 'number' && typeof bv === 'number'
          ? av - bv
          : String(av).localeCompare(String(bv));
      return sortDirection === 'asc' ? result : -result;
    });
  }, [filtered, patients, sortKey, sortDirection]);

  const pageCount = Math.max(1, Math.ceil(sorted.length / pageSize));
  const paged = sorted.slice((page - 1) * pageSize, page * pageSize);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) setSortDirection((value) => (value === 'asc' ? 'desc' : 'asc'));
    else {
      setSortKey(key);
      setSortDirection('asc');
    }
    setPage(1);
  };

  const SortHeader: React.FC<{ label: string; sort: SortKey; className?: string }> = ({
    label,
    sort,
    className = ''
  }) => (
    <th
      className={`py-3 px-4 font-semibold ${className}`}
      aria-sort={sortKey === sort ? (sortDirection === 'asc' ? 'ascending' : 'descending') : 'none'}
    >
      <button type="button" onClick={() => toggleSort(sort)} className="inline-flex items-center gap-1 hover:text-slate-800">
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
    </th>
  );

  const counts = useMemo(() => {
    const result: Record<HistoryStatus, number> = { signed: 0, released: 0, amended: 0 };
    verifiedOrders.forEach((order) => {
      result[historyStatus(order)] += 1;
    });
    return result;
  }, [verifiedOrders]);

  const clearFilters = () => {
    setSearch('');
    setModality('all');
    setStatusFilter('all');
    setRadiologist('all');
    setDateFrom('');
    setDateTo('');
    setPage(1);
  };

  const refresh = async () => {
    setRefreshing(true);
    await refreshBootstrap();
    setRefreshing(false);
    pushToast('info', 'Report history refreshed.');
  };

  const canViewImages = (order: RadiologyOrder) =>
    canViewAllImages || isStudyAssignedToClinician(order, activeUser);

  const openImages = (order: RadiologyOrder) => {
    setSelectedViewerOrderId(order.id);
    setActiveMenu('rad_viewer');
  };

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

      {deleteError && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] font-semibold text-rose-800">
          {deleteError}
        </div>
      )}

      <TableSummaryCards
        cards={[
          { label: 'Total reports', value: verifiedOrders.length, hint: 'Finalised radiology reports', tone: 'brand' },
          { label: 'Signed reports', value: counts.signed, hint: 'Electronically signed', tone: 'success' },
          { label: 'Released reports', value: counts.released, hint: 'Available in the clinical record', tone: 'info' },
          { label: 'Amended reports', value: counts.amended, hint: 'Addendum or revised version', tone: 'warning' }
        ]}
      />

      <div className="rounded-2xl border border-slate-200 bg-white p-4">
        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-[minmax(240px,1fr)_repeat(4,minmax(130px,auto))]">
          <input
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
            }}
            placeholder="Search accession, patient, MRN or radiologist…"
            aria-label="Search report history"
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
            value={statusFilter}
            onChange={(event) => {
              setStatusFilter(event.target.value);
              setPage(1);
            }}
            aria-label="Filter by report status"
            className="rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-semibold text-slate-700"
          >
            <option value="all">All statuses</option>
            <option value="signed">Signed</option>
            <option value="released">Released</option>
            <option value="amended">Amended</option>
          </select>
          <select
            value={radiologist}
            onChange={(event) => {
              setRadiologist(event.target.value);
              setPage(1);
            }}
            aria-label="Filter by reporting radiologist"
            className="rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-semibold text-slate-700"
          >
            <option value="all">All radiologists</option>
            {radiologistOptions.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
          <div className="flex items-center gap-1.5">
            <input
              type="date"
              value={dateFrom}
              onChange={(event) => {
                setDateFrom(event.target.value);
                setPage(1);
              }}
              aria-label="Report signed from"
              className="w-full rounded-xl border border-slate-200 bg-white px-2 py-2 text-[11px] font-semibold text-slate-700"
            />
            <span className="text-[10px] text-slate-400">to</span>
            <input
              type="date"
              value={dateTo}
              onChange={(event) => {
                setDateTo(event.target.value);
                setPage(1);
              }}
              aria-label="Report signed to"
              className="w-full rounded-xl border border-slate-200 bg-white px-2 py-2 text-[11px] font-semibold text-slate-700"
            />
          </div>
        </div>
        <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500">
          <span>{sorted.length} historical report{sorted.length === 1 ? '' : 's'}</span>
          <button type="button" onClick={clearFilters} className="font-bold text-slate-600 hover:text-slate-900">
            Clear filters
          </button>
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1150px] text-left text-xs">
            <thead className="border-b border-slate-100 bg-slate-50 text-slate-500">
              <tr>
                <SortHeader label="Accession" sort="accession" />
                <SortHeader label="Patient" sort="patient" />
                <th className="py-3 px-4 font-semibold">Examination</th>
                <SortHeader label="Reporting Clinician" sort="radiologist" />
                <SortHeader label="Report Date" sort="reportDate" />
                <th className="py-3 px-4 font-semibold">Report Status</th>
                <th className="py-3 px-4 text-right font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {paged.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-12 text-center text-slate-400">
                    No signed reports match the current filters.
                  </td>
                </tr>
              ) : (
                paged.map((order) => {
                  const patient = patients.find((item) => item.id === order.patientId);
                  const status = historyStatus(order);
                  return (
                    <tr key={order.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <div className="font-mono font-bold text-slate-900">{order.accessionNumber}</div>
                        <div className="text-[10px] text-slate-500">
                          {new Date(order.acquiredAt || order.scheduledDate).toLocaleDateString()}
                        </div>
                        <div
                          className={`text-[9px] font-bold uppercase ${
                            order.priority === 'stat'
                              ? 'text-rose-600'
                              : order.priority === 'urgent'
                              ? 'text-amber-600'
                              : 'text-slate-400'
                          }`}
                        >
                          {order.priority}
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
                      <td className="max-w-[230px] px-4 py-3">
                        <div className="font-semibold text-slate-800">{order.examName}</div>
                        <div className="text-[10px] font-mono text-slate-500">{order.modality}</div>
                      </td>
                      <td className="px-4 py-3 font-semibold text-slate-800">{radiologistOf(order)}</td>
                      <td className="px-4 py-3 text-[11px] text-slate-600">
                        {order.verifiedAt ? new Date(order.verifiedAt).toLocaleString() : 'Not recorded'}
                      </td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex rounded-full border px-2 py-0.5 text-[9px] font-bold uppercase ${HISTORY_STYLES[status]}`}>
                          {HISTORY_LABELS[status]}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap items-center justify-end gap-1.5">
                          <RowAction
                            icon={<FileText className="h-3 w-3" />}
                            onClick={() => setViewing(order)}
                          >
                            View Report
                          </RowAction>
                          {order.externalReport ? (
                            <RowAction
                              icon={<Download className="h-3 w-3" />}
                              onClick={() => {
                                void downloadPrivateDocument(
                                  order.externalReport!.fileId,
                                  order.externalReport!.originalName
                                ).then((result) => {
                                  if (!result.ok && result.error) pushToast('error', result.error);
                                });
                              }}
                            >
                              Uploaded Report
                            </RowAction>
                          ) : (
                            <RowAction
                              icon={<Printer className="h-3 w-3" />}
                              onClick={() => setPrinting(order)}
                            >
                              PDF
                            </RowAction>
                          )}
                          <RowAction
                            disabled={!canViewImages(order)}
                            title={
                              canViewImages(order)
                                ? 'Open DICOM study'
                                : 'Images are restricted to the assigned radiologist'
                            }
                            onClick={() => openImages(order)}
                            icon={canViewImages(order) ? <MonitorPlay className="h-3 w-3" /> : <Lock className="h-3 w-3" />}
                          >
                            View Images
                          </RowAction>
                          <SuperAdminDeleteButton
                            confirmLocally
                            label="Remove"
                            title={`Remove report ${order.accessionNumber}`}
                            onClick={() => void handleDeleteOrder(order)}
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

      {viewing && (
        <RadiologyReportViewerModal
          order={viewing}
          patient={patients.find((item) => item.id === viewing.patientId)}
          tenant={currentTenant}
          canViewImages={canViewImages(viewing)}
          onClose={() => setViewing(null)}
          onPrint={(orderToPrint) => {
            setPrinting(orderToPrint);
            setViewing(null);
          }}
          onViewImages={() => {
            openImages(viewing);
            setViewing(null);
          }}
        />
      )}

      {printing && (
        <MedicalReportPrintModal
          type="radiology"
          tenant={currentTenant}
          patient={patients.find((item) => item.id === printing.patientId)}
          radiologyOrder={printing}
          onClose={() => setPrinting(null)}
        />
      )}
    </div>
  );
};
