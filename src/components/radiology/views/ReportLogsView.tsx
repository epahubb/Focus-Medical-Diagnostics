import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  FileClock,
  FileText,
  FlaskConical,
  Printer,
  ShieldCheck,
  X
} from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import type { LabOrder, RadiologyOrder } from '../../../types';
import { buildModalityOptions, modalityLabel } from '../../../config/radiologyModalities';
import { TableToolbar } from '../../common/TableToolbar';
import { RowAction } from '../../common/RowAction';
import { TableSummaryCards } from '../../common/TableSummaryCards';
import { TablePagination, useTablePagination } from '../../common/TablePagination';
import { RightDrawer } from '../../common/RightDrawer';
import { SuperAdminDeleteButton } from '../../common/SuperAdminDeleteButton';
import { MedicalReportPrintModal } from '../../common/MedicalReportPrintModal';
import { RichText } from '../../common/RichText';
import { hasNarrativeContent, splitLegacyCombinedFindings } from '../../../utils/richText';
import { isWithinDateRange } from '../../../utils/dateRange';
import { confirmMessage } from '../../../utils/confirmDialog';
import { isCardiacStudy } from '../../../utils/cardiology';
import {
  hasReleasedLabReport,
  releasedLabResults
} from '../../../utils/laboratory';

type ReportFilter = 'all' | 'verified' | 'awaiting' | 'critical' | 'amended';

interface ReportLogEntry {
  key: string;
  source: 'radiology' | 'lab';
  id: string;
  reference: string;
  patientId: string;
  examName: string;
  modality: string;
  status: string;
  reportedBy?: string;
  reportedAt?: string;
  verifiedBy?: string;
  verifiedAt?: string;
  verifiedByLicense?: string;
  assignedRadiologist?: string;
  isCriticalFinding: boolean;
  verificationCode?: string;
  securityHash?: string;
  createdAt: string;
  reportVersions: NonNullable<RadiologyOrder['reportVersions']>;
  amendmentReason?: string;
  radiologyOrder?: RadiologyOrder;
  labOrder?: LabOrder;
}

function isEntryVerified(entry: ReportLogEntry): boolean {
  if (entry.source === 'lab') {
    const normalized = {
      status: entry.status as LabOrder['status'],
      testIds: entry.labOrder?.testIds || [],
      releasedTestIds: entry.labOrder?.releasedTestIds || []
    };
    return hasReleasedLabReport(normalized);
  }
  return entry.status === 'verified';
}

function isEntryAmended(entry: ReportLogEntry): boolean {
  if (entry.source === 'lab') return Boolean(entry.amendmentReason);
  return entry.reportVersions.some((version) => version.status === 'amended');
}

function modalityDisplay(modality: string): string {
  return modality.trim().toUpperCase() === 'LAB' ? 'Laboratory' : modality;
}

function modalityOptionLabel(modality: string): string {
  if (modality.trim().toUpperCase() === 'LAB') return 'Laboratory (LAB)';
  return modalityLabel(modality) || modality;
}

function downloadCsv(filename: string, rows: string[][]) {
  const csv = rows
    .map((row) =>
      row
        .map((cell) => `"${String(cell ?? '').replace(/"/g, '""')}"`)
        .join(',')
    )
    .join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

export const ReportLogsView: React.FC = () => {
  const {
    currentTenant,
    radiologyOrders,
    labOrders,
    patients,
    auditLogs,
    deleteLabOrder,
    deleteRadiologyOrder
  } = useApp();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<ReportFilter>('all');
  const [modalityFilter, setModalityFilter] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [selected, setSelected] = useState<ReportLogEntry | null>(null);
  const [printOpen, setPrintOpen] = useState(false);
  const [actionError, setActionError] = useState('');

  const handleDeleteEntry = async (entry: ReportLogEntry) => {
    const patient = patientName(entry.patientId);
    const sourceLabel =
      entry.source === 'lab'
        ? 'laboratory result'
        : entry.radiologyOrder && isCardiacStudy(entry.radiologyOrder)
        ? 'cardiology report'
        : 'radiology report';
    const confirmed = await confirmMessage({
      title: 'Remove result',
      message: `Remove ${sourceLabel} ${entry.reference} (${entry.examName}) for ${patient}? It will disappear from report sections immediately. Linked PACS images, where present, will also be removed. Any invoice remains unchanged.`,
      confirmLabel: 'Remove result',
      tone: 'danger'
    });
    if (!confirmed) return;
    const reason = `Administrator removed ${entry.reference} (${entry.examName}) for ${patient}.`;
    const result =
      entry.source === 'lab'
        ? await deleteLabOrder(entry.id, reason)
        : await deleteRadiologyOrder(entry.id, reason);
    if (!result.ok) {
      setActionError(result.error || 'The result could not be removed.');
      return;
    }
    setActionError('');
    setSelected((current) => (current?.key === entry.key ? null : current));
  };

  const tenantRadiologyOrders = useMemo(
    () => radiologyOrders.filter((order) => order.tenantId === currentTenant.id),
    [radiologyOrders, currentTenant.id]
  );

  const tenantLabOrders = useMemo(
    () => labOrders.filter((order) => order.tenantId === currentTenant.id),
    [labOrders, currentTenant.id]
  );

  const reportEntries = useMemo(() => {
    const radiologyEntries: ReportLogEntry[] = tenantRadiologyOrders
      .filter(
        (order) =>
          Boolean(order.findings || order.impression || order.reportedAt || order.verifiedAt) ||
          (order.reportVersions?.length || 0) > 0
      )
      .map((order) => ({
        key: `rad-${order.id}`,
        source: 'radiology' as const,
        id: order.id,
        reference: order.accessionNumber,
        patientId: order.patientId,
        examName: order.examName,
        modality: order.modality,
        status: order.status,
        reportedBy: order.reportedBy,
        reportedAt: order.reportedAt,
        verifiedBy: order.verifiedBy,
        verifiedAt: order.verifiedAt,
        verifiedByLicense: order.verifiedByLicense,
        assignedRadiologist: order.assignedRadiologist,
        isCriticalFinding: Boolean(order.isCriticalFinding),
        verificationCode: order.verificationCode,
        securityHash: order.securityHash,
        createdAt: order.createdAt,
        reportVersions: order.reportVersions || [],
        amendmentReason: order.lastAmendedAt ? 'Amended' : undefined,
        radiologyOrder: order
      }));

    const laboratoryEntries: ReportLogEntry[] = tenantLabOrders
      .filter((order) => {
        if (order.status === 'cancelled') return false;
        const hasResults = Object.values(order.results || {}).some(
          (params) => Array.isArray(params) && params.length > 0
        );
        return (
          hasResults ||
          Boolean(order.pathologistNotes || order.verifiedAt || order.verificationCode) ||
          hasReleasedLabReport(order)
        );
      })
      .map((order) => {
        const parameterLists = Object.values(order.results || {});
        const isCritical = parameterLists.some((params) =>
          (params || []).some((param) => param.flag === 'critical')
        );
        const name =
          order.testNames?.length > 0
            ? order.testNames.join(', ')
            : Object.keys(order.results || {}).length > 0
            ? Object.keys(order.results || {})
                .map((testId) => testId.replace('test-', '').toUpperCase())
                .join(', ')
            : 'Laboratory investigation';
        return {
          key: `lab-${order.id}`,
          source: 'lab' as const,
          id: order.id,
          reference: order.orderNumber,
          patientId: order.patientId,
          examName: name,
          modality: 'LAB',
          status: order.status,
          reportedBy: order.performedBy || order.verifiedBy,
          reportedAt: order.collectedAt,
          verifiedBy: order.verifiedBy,
          verifiedAt: order.verifiedAt,
          verifiedByLicense: order.verifiedByLicense,
          assignedRadiologist: order.performedBy,
          isCriticalFinding: isCritical,
          verificationCode: order.verificationCode,
          securityHash: order.securityHash,
          createdAt: order.createdAt,
          reportVersions: [],
          amendmentReason: order.amendmentReason,
          labOrder: order
        };
      });

    return [...radiologyEntries, ...laboratoryEntries];
  }, [tenantRadiologyOrders, tenantLabOrders]);

  const patientName = (patientId: string) => {
    const patient = patients.find((item) => item.id === patientId);
    return patient ? `${patient.firstName} ${patient.lastName}` : patientId;
  };

  const modalities = useMemo(() => {
    const codes = new Set<string>([
      'LAB',
      ...buildModalityOptions(currentTenant.radiologyModalities).map((option) =>
        option.code.toUpperCase()
      )
    ]);
    tenantRadiologyOrders.forEach((order) => {
      if (order.modality) codes.add(String(order.modality).toUpperCase());
    });
    reportEntries.forEach((entry) => codes.add(entry.modality.toUpperCase()));
    return Array.from(codes).sort();
  }, [currentTenant.radiologyModalities, reportEntries, tenantRadiologyOrders]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return reportEntries
      .filter((entry) => {
        if (
          !isWithinDateRange(
            entry.verifiedAt || entry.reportedAt || entry.createdAt,
            dateFrom,
            dateTo
          )
        ) {
          return false;
        }
        const verified = isEntryVerified(entry);
        if (filter === 'verified' && !verified) return false;
        if (filter === 'awaiting' && verified) return false;
        if (filter === 'critical' && !entry.isCriticalFinding) return false;
        if (filter === 'amended' && !isEntryAmended(entry)) return false;
        if (
          modalityFilter !== 'all' &&
          entry.modality.toUpperCase() !== modalityFilter.toUpperCase()
        ) {
          return false;
        }
        if (!term) return true;
        return [
          entry.reference,
          entry.examName,
          entry.modality,
          modalityDisplay(entry.modality),
          entry.status,
          entry.reportedBy,
          entry.verifiedBy,
          entry.assignedRadiologist,
          patientName(entry.patientId)
        ]
          .filter(Boolean)
          .some((value) => String(value).toLowerCase().includes(term));
      })
      .sort((a, b) => {
        const aDate = new Date(a.verifiedAt || a.reportedAt || a.createdAt).getTime();
        const bDate = new Date(b.verifiedAt || b.reportedAt || b.createdAt).getTime();
        return bDate - aDate;
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reportEntries, filter, modalityFilter, search, dateFrom, dateTo, patients]);

  const verified = reportEntries.filter(isEntryVerified).length;
  const awaiting = reportEntries.filter((entry) => !isEntryVerified(entry)).length;
  const amended = reportEntries.filter(isEntryAmended).length;
  const critical = reportEntries.filter((entry) => entry.isCriticalFinding).length;

  const exportCsv = () => {
    const rows: string[][] = [
      [
        'Reference',
        'Patient',
        'Examination',
        'Modality',
        'Status',
        'Reported by',
        'Verified by',
        'Reported at',
        'Verified at',
        'Versions',
        'Verification code'
      ]
    ];
    filtered.forEach((entry) => {
      rows.push([
        entry.reference,
        patientName(entry.patientId),
        entry.examName,
        modalityDisplay(entry.modality),
        entry.status,
        entry.reportedBy || '',
        entry.verifiedBy || '',
        entry.reportedAt || '',
        entry.verifiedAt || '',
        String(entry.source === 'lab' ? (entry.amendmentReason ? 1 : 0) : entry.reportVersions.length),
        entry.verificationCode || ''
      ]);
    });
    downloadCsv(`report-logs-${currentTenant.code}-${new Date().toISOString().slice(0, 10)}.csv`, rows);
  };

  const pagination = useTablePagination(filtered, 10);

  const selectedPatient = selected ? patientName(selected.patientId) : '';
  const selectedNarrative = selected?.radiologyOrder
    ? splitLegacyCombinedFindings(
        selected.radiologyOrder.findings,
        selected.radiologyOrder.clinicalHistory,
        selected.radiologyOrder.technique
      )
    : { clinicalHistory: '', technique: '', findings: '' };
  const selectedAudit = selected
    ? auditLogs
        .filter(
          (log) =>
            log.tenantId === currentTenant.id &&
            (log.details.includes(selected.reference) ||
              (selected.verificationCode && log.details.includes(selected.verificationCode)))
        )
        .slice(0, 10)
    : [];

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
            <FileClock className="h-5 w-5 text-[#2589FF]" /> Report Logs
          </h2>
          <p className="text-xs text-slate-500">
            Immutable reporting history: drafts, verified signatures, amendments, verification codes and audit
            references.
          </p>
        </div>
        <button
          type="button"
          onClick={exportCsv}
          className="inline-flex items-center gap-1.5 self-start rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
        >
          <Download className="h-3.5 w-3.5" /> Export CSV
        </button>
      </div>

      {actionError && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] font-semibold text-rose-800">
          {actionError}
        </div>
      )}

      <TableSummaryCards
        cards={[
          {
            label: 'Total reports',
            value: reportEntries.length,
            hint: 'Draft, reported & verified',
            tone: 'brand'
          },
          {
            label: 'Verified',
            value: verified,
            hint: awaiting > 0 ? `${awaiting} awaiting sign-off` : 'Signed by a clinician',
            tone: 'success'
          },
          {
            label: 'Amended',
            value: amended,
            hint: 'Reports with amendments',
            tone: 'warning'
          },
          {
            label: 'Critical',
            value: critical,
            hint: 'Critical findings flagged',
            tone: 'danger'
          }
        ]}
      />

      <TableToolbar
        search={search}
        onSearchChange={setSearch}
        placeholder="Search reference, patient, examination or clinician..."
        filters={[
          {
            key: 'status',
            label: 'Report status',
            value: filter,
            onChange: (value) => setFilter(value as ReportFilter),
            options: [
              { value: 'all', label: 'All reports' },
              { value: 'verified', label: 'Verified' },
              { value: 'awaiting', label: 'Awaiting verification' },
              { value: 'critical', label: 'Critical findings' },
              { value: 'amended', label: 'Amended' }
            ]
          },
          {
            key: 'modality',
            label: 'Modality',
            value: modalityFilter,
            onChange: setModalityFilter,
            options: [
              { value: 'all', label: 'All modalities' },
              ...modalities.map((modality) => ({
                value: modality,
                label: modalityOptionLabel(modality)
              }))
            ]
          }
        ]}
        resultCount={filtered.length}
        resultLabel="report log"
        dateFrom={dateFrom}
        dateTo={dateTo}
        onDateFromChange={setDateFrom}
        onDateToChange={setDateTo}
        onClear={() => {
          setSearch('');
          setFilter('all');
          setModalityFilter('all');
          setDateFrom('');
          setDateTo('');
        }}
      />

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-100 bg-slate-50 text-slate-500">
              <tr>
                <th className="px-4 py-3 font-semibold">Study</th>
                <th className="px-4 py-3 font-semibold">Patient</th>
                <th className="px-4 py-3 font-semibold">Examination</th>
                <th className="px-4 py-3 font-semibold">Reporting clinician</th>
                <th className="px-4 py-3 text-center font-semibold">Status</th>
                <th className="px-4 py-3 text-right font-semibold">Verified</th>
                <th className="px-4 py-3 text-right font-semibold">Versions</th>
                <th className="px-4 py-3 text-right font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-slate-400">
                    No report logs match the current search or filter.
                  </td>
                </tr>
              ) : (
                pagination.paged.map((entry) => (
                  <tr key={entry.key} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        {entry.source === 'lab' ? (
                          <FlaskConical className="h-4 w-4 text-[#2589FF]" />
                        ) : (
                          <FileText className="h-4 w-4 text-slate-400" />
                        )}
                        <div>
                          <div className="font-mono font-bold text-slate-900">{entry.reference}</div>
                          <div className="text-[10px] text-slate-400">
                            {new Date(entry.createdAt).toLocaleDateString()}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 font-semibold text-slate-700">
                      {patientName(entry.patientId)}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-800">{entry.examName}</div>
                      <div className="text-[10px] font-bold uppercase text-slate-400">
                        {modalityDisplay(entry.modality)}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-700">
                        {entry.verifiedBy || entry.reportedBy || 'Unassigned'}
                      </div>
                      <div className="text-[10px] text-slate-400">
                        {entry.verifiedByLicense || entry.assignedRadiologist || '-'}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-center">
                      <span
                        className={`inline-flex rounded-lg px-2 py-1 text-[10px] font-bold uppercase ${
                          isEntryVerified(entry)
                            ? 'bg-emerald-50 text-emerald-700'
                            : entry.status === 'reported'
                            ? 'bg-amber-50 text-amber-700'
                            : 'bg-slate-100 text-slate-500'
                        }`}
                      >
                        {entry.status.replace(/_/g, ' ')}
                      </span>
                      {entry.isCriticalFinding && (
                        <span className="ml-1 rounded bg-rose-50 px-1.5 py-0.5 text-[9px] font-bold uppercase text-rose-600">
                          Critical
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-[11px] text-slate-500">
                      {entry.verifiedAt ? new Date(entry.verifiedAt).toLocaleString() : '-'}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-bold text-slate-700">
                      {entry.source === 'lab'
                        ? entry.amendmentReason
                          ? 1
                          : 0
                        : entry.reportVersions.length}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap items-center justify-end gap-1.5">
                        <RowAction
                          variant="secondary"
                          icon={<FileClock className="h-3 w-3" />}
                          onClick={() => setSelected(entry)}
                        >
                          Open
                        </RowAction>
                        <SuperAdminDeleteButton
                          confirmLocally
                          label="Remove"
                          title={`Remove ${entry.reference} result`}
                          onClick={() => void handleDeleteEntry(entry)}
                        />
                      </div>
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
          total={filtered.length}
          onPageChange={pagination.setPage}
          onPageSizeChange={pagination.setPageSize}
        />
      </div>

      {selected && (
        <RightDrawer
          open
          onClose={() => setSelected(null)}
          widthClassName="max-w-3xl"
          zClassName="z-[80]"
        >
          <div className="flex-1 space-y-4 overflow-y-auto p-5">
            <div className="rounded-2xl border border-slate-200 bg-white shadow-2xl">
              <div className="flex items-start justify-between gap-3 border-b border-slate-100 p-5">
                <div>
                  <h3 className="flex items-center gap-2 text-base font-bold text-slate-900">
                    {selected.source === 'lab' ? (
                      <FlaskConical className="h-4 w-4 text-[#2589FF]" />
                    ) : (
                      <FileText className="h-4 w-4 text-[#2589FF]" />
                    )}
                    {selected.reference}
                  </h3>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    {selected.examName} | {modalityDisplay(selected.modality)} | {selectedPatient}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setPrintOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#2589FF] px-3 py-2 text-xs font-bold text-white hover:bg-blue-600"
                  >
                    <Printer className="h-3.5 w-3.5" /> PDF / Print
                  </button>
                  <SuperAdminDeleteButton
                    confirmLocally
                    label="Remove result"
                    title={`Remove ${selected.reference} result`}
                    onClick={() => void handleDeleteEntry(selected)}
                  />
                  <button
                    type="button"
                    onClick={() => setSelected(null)}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                    aria-label="Close"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-1 gap-3 border-b border-slate-100 p-5 sm:grid-cols-3">
                <div className="rounded-xl bg-slate-50 p-3">
                  <div className="text-[10px] font-bold uppercase text-slate-400">
                    {selected.source === 'lab' ? 'Performed by' : 'Reported'}
                  </div>
                  <div className="mt-1 text-xs font-semibold text-slate-800">
                    {selected.reportedBy || '-'}
                  </div>
                  <div className="text-[10px] text-slate-500">
                    {selected.source === 'lab'
                      ? selected.labOrder?.collectedAt
                        ? `Collected ${new Date(selected.labOrder.collectedAt).toLocaleString()}`
                        : 'Collection time not recorded'
                      : selected.reportedAt
                      ? new Date(selected.reportedAt).toLocaleString()
                      : 'Not reported'}
                  </div>
                </div>
                <div className="rounded-xl bg-slate-50 p-3">
                  <div className="text-[10px] font-bold uppercase text-slate-400">Verified</div>
                  <div className="mt-1 flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                    <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                    {selected.verifiedBy || '-'}
                  </div>
                  <div className="text-[10px] text-slate-500">
                    {selected.verifiedAt
                      ? new Date(selected.verifiedAt).toLocaleString()
                      : 'Awaiting sign-off'}
                  </div>
                </div>
                <div className="rounded-xl bg-slate-50 p-3">
                  <div className="text-[10px] font-bold uppercase text-slate-400">Verification code</div>
                  <div className="mt-1 truncate font-mono text-xs font-bold text-slate-800">
                    {selected.verificationCode || '-'}
                  </div>
                  <div className="truncate text-[10px] text-slate-500">
                    {selected.securityHash
                      ? `Hash ${selected.securityHash.slice(0, 16)}...`
                      : isEntryVerified(selected)
                      ? 'Signing...'
                      : 'Unsigned'}
                  </div>
                </div>
              </div>
              <div className="space-y-4 p-5 text-xs">
                {selected.source === 'lab' && selected.labOrder ? (
                  <>
                    <div>
                      <div className="mb-1 text-[10px] font-bold uppercase tracking-wide text-slate-400">
                        Clinical indication
                      </div>
                      <RichText
                        value={selected.labOrder.clinicalIndication}
                        fallback="Not recorded."
                        className="rounded-xl border border-slate-200 bg-slate-50/60 p-3 text-slate-700 [&_b]:font-bold [&_u]:underline [&_i]:italic [&_ul]:list-disc [&_ol]:list-decimal [&_ul]:pl-4 [&_ol]:pl-4"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-slate-50/60 p-3 sm:grid-cols-3">
                      <div>
                        <div className="text-[9px] font-bold uppercase tracking-wide text-slate-400">
                          Specimen
                        </div>
                        <div className="mt-0.5 font-semibold text-slate-700">
                          {selected.labOrder.specimenType || '-'}
                        </div>
                      </div>
                      <div>
                        <div className="text-[9px] font-bold uppercase tracking-wide text-slate-400">
                          Barcode
                        </div>
                        <div className="mt-0.5 font-mono text-slate-700">
                          {selected.labOrder.sampleBarcode || '-'}
                        </div>
                      </div>
                      <div>
                        <div className="text-[9px] font-bold uppercase tracking-wide text-slate-400">
                          Priority
                        </div>
                        <div className="mt-0.5 font-semibold uppercase text-slate-700">
                          {selected.labOrder.priority || '-'}
                        </div>
                      </div>
                    </div>
                    {Object.entries(releasedLabResults(selected.labOrder)).map(
                      ([testId, paramList], tIdx) => (
                        <section key={testId} className="space-y-1.5">
                          <div className="text-[11px] font-bold uppercase tracking-wide text-slate-700">
                            {selected.labOrder?.testNames?.[tIdx] ||
                              testId.replace('test-', '').toUpperCase()}
                          </div>
                          <div className="overflow-x-auto rounded-xl border border-slate-200">
                            <table className="w-full text-left text-[11px]">
                              <thead className="bg-slate-50 text-[9px] uppercase tracking-wide text-slate-500">
                                <tr>
                                  <th className="px-2 py-1.5 font-bold">Parameter</th>
                                  <th className="px-2 py-1.5 text-right font-bold">Result</th>
                                  <th className="px-2 py-1.5 font-bold">Unit</th>
                                  <th className="px-2 py-1.5 font-bold">Reference</th>
                                  <th className="px-2 py-1.5 font-bold">Flag</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100">
                                {(paramList || []).map((param, pIdx) => (
                                  <tr key={pIdx}>
                                    <td className="px-2 py-1.5 text-slate-800">
                                      {param.parameterName}
                                    </td>
                                    <td className="px-2 py-1.5 text-right font-mono font-bold text-slate-900">
                                      {String(param.value ?? '')}
                                    </td>
                                    <td className="px-2 py-1.5 font-mono text-slate-600">
                                      {param.unit || '-'}
                                    </td>
                                    <td className="px-2 py-1.5 font-mono text-slate-600">
                                      {param.normalRangeText || '-'}
                                    </td>
                                    <td className="px-2 py-1.5 text-[9px] font-bold uppercase text-slate-600">
                                      {param.flag}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </section>
                      )
                    )}
                    {selected.labOrder.pathologistNotes && (
                      <div>
                        <div className="mb-1 text-[10px] font-bold uppercase tracking-wide text-slate-400">
                          Pathologist interpretation
                        </div>
                        <p className="whitespace-pre-wrap rounded-xl border border-slate-200 bg-slate-50/60 p-3 text-slate-700">
                          {selected.labOrder.pathologistNotes}
                        </p>
                      </div>
                    )}
                  </>
                ) : (
                  <>
                    <div>
                      <div className="mb-1 text-[10px] font-bold uppercase tracking-wide text-slate-400">
                        Clinical indication
                      </div>
                      <RichText
                        value={selectedNarrative.clinicalHistory}
                        fallback="Not recorded."
                        className="rounded-xl border border-slate-200 bg-slate-50/60 p-3 text-slate-700 [&_b]:font-bold [&_u]:underline [&_i]:italic [&_ul]:list-disc [&_ol]:list-decimal [&_ul]:pl-4 [&_ol]:pl-4"
                      />
                    </div>
                    {selectedNarrative.technique && (
                      <div>
                        <div className="mb-1 text-[10px] font-bold uppercase tracking-wide text-slate-400">
                          Technique
                        </div>
                        <RichText
                          value={selectedNarrative.technique}
                          className="rounded-xl border border-slate-200 bg-slate-50/60 p-3 text-slate-700 [&_b]:font-bold [&_u]:underline [&_i]:italic [&_ul]:list-disc [&_ol]:list-decimal [&_ul]:pl-4 [&_ol]:pl-4"
                        />
                      </div>
                    )}
                    <div>
                      <div className="mb-1 text-[10px] font-bold uppercase tracking-wide text-slate-400">
                        Findings
                      </div>
                      <RichText
                        value={selectedNarrative.findings}
                        fallback="No findings recorded."
                        className="rounded-xl border border-slate-200 bg-slate-50/60 p-3 text-slate-700 [&_b]:font-bold [&_u]:underline [&_i]:italic [&_ul]:list-disc [&_ol]:list-decimal [&_ul]:pl-4 [&_ol]:pl-4"
                      />
                    </div>
                    <div>
                      <div className="mb-1 text-[10px] font-bold uppercase tracking-wide text-slate-400">
                        Impression
                      </div>
                      <RichText
                        value={selected.radiologyOrder?.impression}
                        fallback="No impression recorded."
                        className="rounded-xl border border-slate-200 bg-slate-50/60 p-3 text-slate-700 [&_b]:font-bold [&_u]:underline [&_i]:italic [&_ul]:list-disc [&_ol]:list-decimal [&_ul]:pl-4 [&_ol]:pl-4"
                      />
                    </div>
                    {hasNarrativeContent(selected.radiologyOrder?.recommendations) && (
                      <div>
                        <div className="mb-1 text-[10px] font-bold uppercase tracking-wide text-slate-400">
                          Recommendations
                        </div>
                        <RichText
                          value={selected.radiologyOrder?.recommendations}
                          className="rounded-xl border border-slate-200 bg-slate-50/60 p-3 text-slate-700 [&_b]:font-bold [&_u]:underline [&_i]:italic [&_ul]:list-disc [&_ol]:list-decimal [&_ul]:pl-4 [&_ol]:pl-4"
                        />
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <div className="rounded-2xl border border-slate-200 bg-white p-5">
                <h4 className="text-sm font-bold text-slate-900">Version history</h4>
                <div className="mt-3 space-y-2">
                  {selected.reportVersions.length === 0 ? (
                    <div className="text-[11px] text-slate-500">No stored report versions.</div>
                  ) : (
                    [...selected.reportVersions]
                      .sort((a, b) => b.version - a.version)
                      .map((version) => (
                        <div key={`${version.version}-${version.timestamp}`} className="rounded-xl border border-slate-200 p-3">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-slate-800">Version {version.version}</span>
                            <span
                              className={`rounded px-1.5 py-0.5 text-[9px] font-bold uppercase ${
                                version.status === 'verified'
                                  ? 'bg-emerald-50 text-emerald-700'
                                  : version.status === 'amended'
                                  ? 'bg-amber-50 text-amber-700'
                                  : 'bg-slate-100 text-slate-500'
                              }`}
                            >
                              {version.status}
                            </span>
                          </div>
                          <div className="mt-1 text-[10px] text-slate-500">
                            {version.author} | {new Date(version.timestamp).toLocaleString()}
                          </div>
                          {version.amendmentReason && (
                            <div className="mt-1 rounded-lg bg-amber-50 p-2 text-[10px] text-amber-800">
                              {version.amendmentReason}
                            </div>
                          )}
                        </div>
                      ))
                  )}
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-5">
                <h4 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                  <FlaskConical className="h-4 w-4 text-[#2589FF]" /> Audit references
                </h4>
                <div className="mt-3 space-y-2">
                  {selectedAudit.length === 0 ? (
                    <div className="text-[11px] text-slate-500">No matching audit entries.</div>
                  ) : (
                    selectedAudit.map((log) => (
                      <div key={log.id} className="rounded-xl border border-slate-200 p-3">
                        <div className="text-[11px] font-bold text-slate-800">{log.action}</div>
                        <div className="text-[10px] text-slate-500">
                          {log.userName} | {new Date(log.timestamp).toLocaleString()}
                        </div>
                        <div className="mt-1 text-[10px] text-slate-600">{log.details}</div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-[11px] text-emerald-900">
              <div className="flex items-center gap-1.5 text-xs font-bold">
                <CheckCircle2 className="h-4 w-4" /> Integrity
              </div>
              Signed reports are immutable. Amendments create a new version and retain the original hash and
              verification code for audit.
            </div>
          </div>
        </RightDrawer>
      )}

      {printOpen && selected && (
        <MedicalReportPrintModal
          type={selected.source === 'lab' ? 'lab' : 'radiology'}
          tenant={currentTenant}
          patient={patients.find((patient) => patient.id === selected.patientId)}
          labOrder={selected.labOrder}
          radiologyOrder={selected.radiologyOrder}
          onClose={() => setPrintOpen(false)}
        />
      )}
    </div>
  );
};
