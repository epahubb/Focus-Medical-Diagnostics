import React, { useMemo, useState } from 'react';
import { Download, Eye, FileText, Search, X } from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { downloadPrivateDocument } from '../../../utils/documentDownload';
import { ExternalDocumentPreview } from '../../common/ExternalDocumentPreview';
import { RightDrawer } from '../../common/RightDrawer';
import { TablePagination, useTablePagination } from '../../common/TablePagination';
import { DateRangeFilter } from '../../common/DateRangeFilter';
import { isWithinDateRange } from '../../../utils/dateRange';

interface Props {
  title?: string;
  description?: string;
}

/**
 * Register of externally uploaded, signed radiology reports. Available to
 * reception, facility administrators, radiologists and reporting sonographers.
 */
export const UploadedReportsView: React.FC<Props> = ({
  title = 'Uploaded Reports',
  description = 'Signed reports uploaded by reporting clinicians and linked to their radiology accession.'
}) => {
  const { currentTenant, radiologyOrders, patients } = useApp();
  const [search, setSearch] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [previewOrderId, setPreviewOrderId] = useState<string | null>(null);
  const [error, setError] = useState('');

  const rows = useMemo(() => {
    const term = search.trim().toLowerCase();
    return radiologyOrders
      .filter((order) => order.tenantId === currentTenant.id && Boolean(order.externalReport))
      .filter((order) => {
        if (!isWithinDateRange(order.externalReport?.uploadedAt, dateFrom, dateTo)) return false;
        if (!term) return true;
        const patient = patients.find((item) => item.id === order.patientId);
        return [
          order.accessionNumber,
          order.examName,
          order.modality,
          patient?.firstName,
          patient?.lastName,
          patient?.mrn,
          order.externalReport?.originalName,
          order.externalReport?.uploadedBy
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()
          .includes(term);
      })
      .sort(
        (a, b) =>
          new Date(b.externalReport?.uploadedAt || 0).getTime() -
          new Date(a.externalReport?.uploadedAt || 0).getTime()
      );
  }, [radiologyOrders, currentTenant.id, patients, search, dateFrom, dateTo]);

  const pagination = useTablePagination(rows, 10);
  const previewOrder = previewOrderId ? rows.find((order) => order.id === previewOrderId) : undefined;

  const download = async (orderId: string) => {
    const order = rows.find((item) => item.id === orderId);
    const report = order?.externalReport;
    if (!report) return;
    setDownloadingId(orderId);
    setError('');
    const result = await downloadPrivateDocument(report.fileId, report.originalName);
    setDownloadingId(null);
    if (!result.ok) setError(result.error || 'The report could not be downloaded.');
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
          <FileText className="h-5 w-5 text-[#2589FF]" /> {title}
        </h2>
        <p className="text-xs text-slate-500">{description}</p>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-800">
          {error}
        </div>
      )}

      <div className="rounded-2xl border border-slate-200 bg-white p-4">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search accession, patient, MRN, report file or uploader…"
            aria-label="Search uploaded reports"
            className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-8 pr-3 text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:border-[#2589FF] focus:outline-none"
          />
        </div>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
          <div className="text-[11px] text-slate-500">{rows.length} uploaded report(s)</div>
          <DateRangeFilter
            dateFrom={dateFrom}
            dateTo={dateTo}
            onDateFromChange={setDateFrom}
            onDateToChange={setDateTo}
            label="Filter uploaded reports by date"
          />
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1000px] text-left text-xs">
            <thead className="border-b border-slate-100 bg-slate-50 text-slate-500">
              <tr>
                <th className="px-4 py-3 font-semibold">Accession</th>
                <th className="px-4 py-3 font-semibold">Patient</th>
                <th className="px-4 py-3 font-semibold">Examination</th>
                <th className="px-4 py-3 font-semibold">Reporting Clinician</th>
                <th className="px-4 py-3 font-semibold">Uploaded</th>
                <th className="px-4 py-3 font-semibold">File</th>
                <th className="px-4 py-3 text-right font-semibold">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {pagination.paged.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-12 text-center text-slate-400">
                    No uploaded reports match the current search.
                  </td>
                </tr>
              ) : (
                pagination.paged.map((order) => {
                  const patient = patients.find((item) => item.id === order.patientId);
                  const report = order.externalReport!;
                  return (
                    <tr key={order.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <div className="font-mono font-bold text-slate-900">{order.accessionNumber}</div>
                        <div className="text-[10px] text-slate-500">
                          {new Date(order.scheduledDate).toLocaleDateString()}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-bold text-slate-900">
                          {patient ? `${patient.firstName} ${patient.lastName}` : 'Patient'}
                        </div>
                        <div className="text-[10px] font-mono text-slate-500">{patient?.mrn}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-800">{order.examName}</div>
                        <div className="text-[10px] font-mono text-slate-500">{order.modality}</div>
                      </td>
                      <td className="px-4 py-3 font-semibold text-slate-800">{report.uploadedBy}</td>
                      <td className="px-4 py-3 text-[11px] text-slate-600">
                        {new Date(report.uploadedAt).toLocaleString()}
                      </td>
                      <td className="max-w-[220px] px-4 py-3">
                        <div className="truncate font-medium text-slate-700">{report.originalName}</div>
                        <div className="text-[10px] text-slate-400">
                          {(report.sizeBytes / 1024).toFixed(0)} KB
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setPreviewOrderId(order.id)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-bold text-slate-700 hover:bg-slate-100"
                          >
                            <Eye className="h-3 w-3" />
                            View
                          </button>
                          <button
                            type="button"
                            onClick={() => void download(order.id)}
                            disabled={downloadingId === order.id}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50 px-3 py-1.5 text-[11px] font-bold text-sky-800 hover:bg-sky-100 disabled:opacity-50"
                          >
                            <Download className="h-3 w-3" />
                            {downloadingId === order.id ? 'Downloading…' : 'Download'}
                          </button>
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
          total={rows.length}
          pageSizeOptions={[10, 25, 50, 100]}
          onPageChange={pagination.setPage}
          onPageSizeChange={pagination.setPageSize}
        />
      </div>

      {previewOrder?.externalReport && (
        <RightDrawer
          open
          onClose={() => setPreviewOrderId(null)}
          widthClassName="max-w-4xl"
          zClassName="z-[80]"
        >
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 bg-slate-50 px-5 py-4">
              <div>
                <h2 className="text-sm font-extrabold text-slate-900">Uploaded signed report</h2>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  {previewOrder.accessionNumber} · {previewOrder.examName} ·{' '}
                  {patients.find((item) => item.id === previewOrder.patientId)
                    ? `${patients.find((item) => item.id === previewOrder.patientId)?.firstName} ${patients.find((item) => item.id === previewOrder.patientId)?.lastName}`
                    : 'Patient'}
                </p>
                <p className="mt-0.5 text-[10px] text-slate-500">
                  Uploaded by {previewOrder.externalReport.uploadedBy} ·{' '}
                  {new Date(previewOrder.externalReport.uploadedAt).toLocaleString()}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewOrderId(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                aria-label="Close uploaded report preview"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4 sm:p-5">
              <ExternalDocumentPreview
                fileId={previewOrder.externalReport.fileId}
                fileName={previewOrder.externalReport.originalName}
                mimeType={previewOrder.externalReport.mimeType}
                heightClass="h-[65vh]"
              />
            </div>
        </RightDrawer>
      )}
    </div>
  );
};
