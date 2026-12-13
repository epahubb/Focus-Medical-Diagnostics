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
import type { RadiologyOrder } from '../../../types';
import { TableToolbar } from '../../common/TableToolbar';
import { RowAction } from '../../common/RowAction';
import { TableSummaryCards } from '../../common/TableSummaryCards';
import { TablePagination, useTablePagination } from '../../common/TablePagination';
import { RightDrawer } from '../../common/RightDrawer';
import { MedicalReportPrintModal } from '../../common/MedicalReportPrintModal';
import { RichText } from '../../common/RichText';
import { splitLegacyCombinedFindings } from '../../../utils/richText';

type ReportFilter = 'all' | 'verified' | 'awaiting' | 'critical' | 'amended';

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
  const { currentTenant, radiologyOrders, patients, auditLogs } = useApp();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<ReportFilter>('all');
  const [modalityFilter, setModalityFilter] = useState('all');
  const [selected, setSelected] = useState<RadiologyOrder | null>(null);
  const [printOpen, setPrintOpen] = useState(false);

  const tenantOrders = useMemo(
    () => radiologyOrders.filter((order) => order.tenantId === currentTenant.id),
    [radiologyOrders, currentTenant.id]
  );

  const reportOrders = useMemo(
    () =>
      tenantOrders.filter(
        (order) =>
          Boolean(order.findings || order.impression || order.reportedAt || order.verifiedAt) ||
          (order.reportVersions?.length || 0) > 0
      ),
    [tenantOrders]
  );

  const patientName = (patientId: string) => {
    const patient = patients.find((item) => item.id === patientId);
    return patient ? `${patient.firstName} ${patient.lastName}` : patientId;
  };

  const modalities = useMemo(
    () => Array.from(new Set(reportOrders.map((order) => order.modality))).sort(),
    [reportOrders]
  );

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return reportOrders
      .filter((order) => {
        if (filter === 'verified' && order.status !== 'verified') return false;
        if (filter === 'awaiting' && order.status === 'verified') return false;
        if (filter === 'critical' && !order.isCriticalFinding) return false;
        if (filter === 'amended' && !(order.reportVersions?.some((version) => version.status === 'amended'))) {
          return false;
        }
        if (modalityFilter !== 'all' && order.modality !== modalityFilter) return false;
        if (!term) return true;
        return [
          order.accessionNumber,
          order.examName,
          order.modality,
          order.status,
          order.reportedBy,
          order.verifiedBy,
          patientName(order.patientId)
        ]
          .filter(Boolean)
          .some((value) => String(value).toLowerCase().includes(term));
      })
      .sort((a, b) => {
        const aDate = new Date(a.verifiedAt || a.reportedAt || a.createdAt).getTime();
        const bDate = new Date(b.verifiedAt || b.reportedAt || b.createdAt).getTime();
        return bDate - aDate;
      });
  }, [reportOrders, filter, modalityFilter, search, patients]);

  const verified = reportOrders.filter((order) => order.status === 'verified').length;
  const awaiting = reportOrders.filter((order) => order.status !== 'verified').length;
  const amended = reportOrders.filter((order) =>
    order.reportVersions?.some((version) => version.status === 'amended')
  ).length;
  const critical = reportOrders.filter((order) => order.isCriticalFinding).length;

  const exportCsv = () => {
    const rows: string[][] = [
      ['Accession', 'Patient', 'Examination', 'Modality', 'Status', 'Reported by', 'Verified by', 'Reported at', 'Verified at', 'Versions', 'Verification code']
    ];
    filtered.forEach((order) => {
      rows.push([
        order.accessionNumber,
        patientName(order.patientId),
        order.examName,
        order.modality,
        order.status,
        order.reportedBy || '',
        order.verifiedBy || '',
        order.reportedAt || '',
        order.verifiedAt || '',
        String(order.reportVersions?.length || 0),
        order.verificationCode || ''
      ]);
    });
    downloadCsv(`report-logs-${currentTenant.code}-${new Date().toISOString().slice(0, 10)}.csv`, rows);
  };

  const pagination = useTablePagination(filtered, 10);

  const selectedPatient = selected ? patientName(selected.patientId) : '';
  const selectedNarrative = selected
    ? splitLegacyCombinedFindings(selected.findings, selected.clinicalHistory, selected.technique)
    : { clinicalHistory: '', technique: '', findings: '' };
  const selectedAudit = selected
    ? auditLogs
        .filter(
          (log) =>
            log.tenantId === currentTenant.id &&
            (log.details.includes(selected.accessionNumber) ||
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

      <TableSummaryCards
        cards={[
          {
            label: 'Total reports',
            value: reportOrders.length,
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
        placeholder="Search accession, patient, examination or radiologist…"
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
              ...modalities.map((modality) => ({ value: modality, label: modality }))
            ]
          }
        ]}
        resultCount={filtered.length}
        resultLabel="report log"
        onClear={() => {
          setSearch('');
          setFilter('all');
          setModalityFilter('all');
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
                <th className="px-4 py-3 text-right font-semibold">Log</th>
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
                pagination.paged.map((order) => (
                  <tr key={order.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <FileText className="h-4 w-4 text-slate-400" />
                        <div>
                          <div className="font-mono font-bold text-slate-900">{order.accessionNumber}</div>
                          <div className="text-[10px] text-slate-400">
                            {new Date(order.createdAt).toLocaleDateString()}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 font-semibold text-slate-700">{patientName(order.patientId)}</td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-800">{order.examName}</div>
                      <div className="text-[10px] font-bold uppercase text-slate-400">{order.modality}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-700">
                        {order.verifiedBy || order.reportedBy || 'Unassigned'}
                      </div>
                      <div className="text-[10px] text-slate-400">
                        {order.verifiedByLicense || order.assignedRadiologist || '—'}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-center">
                      <span
                        className={`inline-flex rounded-lg px-2 py-1 text-[10px] font-bold uppercase ${
                          order.status === 'verified'
                            ? 'bg-emerald-50 text-emerald-700'
                            : order.status === 'reported'
                            ? 'bg-amber-50 text-amber-700'
                            : 'bg-slate-100 text-slate-500'
                        }`}
                      >
                        {order.status}
                      </span>
                      {order.isCriticalFinding && (
                        <span className="ml-1 rounded bg-rose-50 px-1.5 py-0.5 text-[9px] font-bold uppercase text-rose-600">
                          Critical
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-[11px] text-slate-500">
                      {order.verifiedAt ? new Date(order.verifiedAt).toLocaleString() : '—'}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-bold text-slate-700">
                      {order.reportVersions?.length || 0}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <RowAction
                        variant="secondary"
                        icon={<FileClock className="h-3 w-3" />}
                        onClick={() => setSelected(order)}
                      >
                        Open
                      </RowAction>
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
                    <FileText className="h-4 w-4 text-[#2589FF]" /> {selected.accessionNumber}
                  </h3>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    {selected.examName} · {selected.modality} · {selectedPatient}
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
                  <div className="text-[10px] font-bold uppercase text-slate-400">Reported</div>
                  <div className="mt-1 text-xs font-semibold text-slate-800">
                    {selected.reportedBy || '—'}
                  </div>
                  <div className="text-[10px] text-slate-500">
                    {selected.reportedAt ? new Date(selected.reportedAt).toLocaleString() : 'Not reported'}
                  </div>
                </div>
                <div className="rounded-xl bg-slate-50 p-3">
                  <div className="text-[10px] font-bold uppercase text-slate-400">Verified</div>
                  <div className="mt-1 flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                    <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                    {selected.verifiedBy || '—'}
                  </div>
                  <div className="text-[10px] text-slate-500">
                    {selected.verifiedAt ? new Date(selected.verifiedAt).toLocaleString() : 'Awaiting sign-off'}
                  </div>
                </div>
                <div className="rounded-xl bg-slate-50 p-3">
                  <div className="text-[10px] font-bold uppercase text-slate-400">Verification code</div>
                  <div className="mt-1 truncate font-mono text-xs font-bold text-slate-800">
                    {selected.verificationCode || '—'}
                  </div>
                  <div className="truncate text-[10px] text-slate-500">
                    {selected.securityHash
                      ? `Hash ${selected.securityHash.slice(0, 16)}…`
                      : selected.status === 'verified'
                      ? 'Signing…'
                      : 'Unsigned'}
                  </div>
                </div>
              </div>
              <div className="space-y-4 p-5 text-xs">
                <div>
                  <div className="mb-1 text-[10px] font-bold uppercase tracking-wide text-slate-400">Clinical indication</div>
                  <RichText
                    value={selectedNarrative.clinicalHistory}
                    fallback="Not recorded."
                    className="rounded-xl border border-slate-200 bg-slate-50/60 p-3 text-slate-700 [&_b]:font-bold [&_u]:underline [&_i]:italic [&_ul]:list-disc [&_ol]:list-decimal [&_ul]:pl-4 [&_ol]:pl-4"
                  />
                </div>
                {selectedNarrative.technique && (
                  <div>
                    <div className="mb-1 text-[10px] font-bold uppercase tracking-wide text-slate-400">Technique</div>
                    <RichText
                      value={selectedNarrative.technique}
                      className="rounded-xl border border-slate-200 bg-slate-50/60 p-3 text-slate-700 [&_b]:font-bold [&_u]:underline [&_i]:italic [&_ul]:list-disc [&_ol]:list-decimal [&_ul]:pl-4 [&_ol]:pl-4"
                    />
                  </div>
                )}
                <div>
                  <div className="mb-1 text-[10px] font-bold uppercase tracking-wide text-slate-400">Findings</div>
                  <RichText
                    value={selectedNarrative.findings}
                    fallback="No findings recorded."
                    className="rounded-xl border border-slate-200 bg-slate-50/60 p-3 text-slate-700 [&_b]:font-bold [&_u]:underline [&_i]:italic [&_ul]:list-disc [&_ol]:list-decimal [&_ul]:pl-4 [&_ol]:pl-4"
                  />
                </div>
                <div>
                  <div className="mb-1 text-[10px] font-bold uppercase tracking-wide text-slate-400">Impression</div>
                  <RichText
                    value={selected.impression}
                    fallback="No impression recorded."
                    className="rounded-xl border border-slate-200 bg-slate-50/60 p-3 text-slate-700 [&_b]:font-bold [&_u]:underline [&_i]:italic [&_ul]:list-disc [&_ol]:list-decimal [&_ul]:pl-4 [&_ol]:pl-4"
                  />
                </div>
                <div>
                  <div className="mb-1 text-[10px] font-bold uppercase tracking-wide text-slate-400">Recommendations</div>
                  <RichText
                    value={selected.recommendations}
                    fallback="No recommendations recorded."
                    className="rounded-xl border border-slate-200 bg-slate-50/60 p-3 text-slate-700 [&_b]:font-bold [&_u]:underline [&_i]:italic [&_ul]:list-disc [&_ol]:list-decimal [&_ul]:pl-4 [&_ol]:pl-4"
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <div className="rounded-2xl border border-slate-200 bg-white p-5">
                <h4 className="text-sm font-bold text-slate-900">Version history</h4>
                <div className="mt-3 space-y-2">
                  {(selected.reportVersions || []).length === 0 ? (
                    <div className="text-[11px] text-slate-500">No stored report versions.</div>
                  ) : (
                    [...(selected.reportVersions || [])]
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
                            {version.author} · {new Date(version.timestamp).toLocaleString()}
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
                          {log.userName} · {new Date(log.timestamp).toLocaleString()}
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
          type="radiology"
          tenant={currentTenant}
          patient={patients.find((patient) => patient.id === selected.patientId)}
          radiologyOrder={selected}
          onClose={() => setPrintOpen(false)}
        />
      )}
    </div>
  );
};
