import React, { useMemo, useState } from 'react';
import { Activity, Clock3, FileText } from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { useLaboratory } from '../../../context/LaboratoryContext';
import { TableSummaryCards } from '../../common/TableSummaryCards';
import { TablePagination, useTablePagination } from '../../common/TablePagination';
import { TableToolbar } from '../../common/TableToolbar';
import { RowAction } from '../../common/RowAction';
import { SuperAdminDeleteButton } from '../../common/SuperAdminDeleteButton';
import { MedicalReportPrintModal } from '../../common/MedicalReportPrintModal';
import type { LabNavMenu } from '../../../types/laboratory';
import type { LabOrder } from '../../../types';
import { isWithinDateRange } from '../../../utils/dateRange';
import { confirmMessage } from '../../../utils/confirmDialog';
import {
  APPROVAL_STAGE_LABELS,
  LAB_PRIORITY_LABELS,
  LAB_STATUS_LABELS,
  SPECIMEN_STATUS_LABELS,
  formatLabDate,
  fullPatientName,
  hasPendingLabTests,
  hasReleasedLabReport,
  labOrderReleasedTestIds
} from '../../../utils/laboratory';

interface Props {
  menu: LabNavMenu;
  searchQuery?: string;
}

export const LaboratoryRecordsView: React.FC<Props> = ({ menu, searchQuery = '' }) => {
  const { currentTenant, currentUser, authenticatedUser, labOrders, patients, deleteLabOrder } = useApp();
  const { specimens, orderMetaMap, criticalAlerts } = useLaboratory();
  const activeUser = authenticatedUser || currentUser;
  const isPatient = activeUser.role === 'patient';
  const isReceptionist = activeUser.role === 'receptionist';
  const [search, setSearch] = useState(searchQuery);
  const [statusFilter, setStatusFilter] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [printOrder, setPrintOrder] = useState<LabOrder | null>(null);
  const [expandedSpecimen, setExpandedSpecimen] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState('');

  const handleDeleteOrder = async (order: LabOrder) => {
    const patient = patients.find((item) => item.id === order.patientId);
    const patientName = patient ? fullPatientName(patient) : order.patientId;
    const confirmed = await confirmMessage({
      title: 'Remove laboratory result',
      message: `Remove laboratory record ${order.orderNumber} (${order.testNames.join(', ') || 'Laboratory tests'}) for ${patientName}? It will disappear from report sections immediately. Any invoice remains unchanged.`,
      confirmLabel: 'Remove result',
      tone: 'danger'
    });
    if (!confirmed) return;
    const result = await deleteLabOrder(
      order.id,
      `Administrator removed ${order.orderNumber} for ${patientName}.`
    );
    if (!result.ok) {
      setDeleteError(result.error || 'The laboratory result could not be removed.');
      return;
    }
    setDeleteError('');
    setPrintOrder((current) => (current?.id === order.id ? null : current));
  };

  React.useEffect(() => {
    setSearch(searchQuery);
  }, [searchQuery]);

  const baseOrders = useMemo(() => {
    return labOrders
      .filter((order) => order.tenantId === currentTenant.id)
      .filter((order) => {
        if (isPatient) return order.patientId === activeUser.patientId;
        // Receptionists receive only their desk's patients from the API, so
        // they can review reports for those patients without a clinician match.
        if (isReceptionist) return true;
        return order.doctorName.toLowerCase() === activeUser.name.toLowerCase();
      });
  }, [labOrders, currentTenant.id, isPatient, isReceptionist, activeUser.patientId, activeUser.name]);

  const records = useMemo(() => {
    const term = search.trim().toLowerCase();
    return baseOrders
      .filter((order) => {
        if (!isWithinDateRange(order.createdAt, dateFrom, dateTo)) return false;
        if (menu === 'clin_pending' && !hasPendingLabTests(order)) return false;
        if ((menu === 'clin_reports' || menu === 'pat_reports') && !hasReleasedLabReport(order)) return false;
        if (menu === 'pat_tracking' && !specimens.some((specimen) => specimen.orderId === order.id)) return false;
        if (statusFilter !== 'all' && order.status !== statusFilter) return false;
        if (!term) return true;
        const patient = patients.find((item) => item.id === order.patientId);
        return [
          order.orderNumber,
          order.sampleBarcode,
          order.doctorName,
          ...order.testNames,
          patient ? fullPatientName(patient) : '',
          patient?.mrn || ''
        ]
          .join(' ')
          .toLowerCase()
          .includes(term);
      })
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }, [baseOrders, menu, search, statusFilter, dateFrom, dateTo, specimens, patients]);

  const pagination = useTablePagination(records, 10);

  const pending = baseOrders.filter((order) => hasPendingLabTests(order));
  const released = baseOrders.filter((order) => hasReleasedLabReport(order));
  const patientCriticals = criticalAlerts.filter(
    (alert) => !alert.acknowledged && baseOrders.some((order) => order.id === alert.orderId)
  );

  const heading =
    menu === 'clin_pending'
      ? 'Pending Results'
      : menu === 'clin_reports'
      ? isReceptionist
        ? 'Lab Reports'
        : 'Released Reports'
      : menu === 'pat_requests'
      ? 'My Laboratory Requests'
      : menu === 'pat_tracking'
      ? 'Sample Tracking'
      : 'My Laboratory Reports';

  const description = isPatient
    ? menu === 'pat_tracking'
      ? 'Follow your specimen through collection, reception and analysis.'
      : 'View your laboratory requests and download signed reports when released.'
    : isReceptionist
    ? 'View and print signed laboratory reports for patients in your reception desk.'
    : 'Review laboratory requests you referred and the reports released back to you.';

  return (
    <div className="space-y-5">
      <div>
        <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
          {menu === 'pat_tracking' ? (
            <Activity className="h-5 w-5 text-teal-700" />
          ) : menu === 'clin_pending' ? (
            <Clock3 className="h-5 w-5 text-teal-700" />
          ) : (
            <FileText className="h-5 w-5 text-teal-700" />
          )}
          {heading}
        </h2>
        <p className="text-xs text-slate-500">{description}</p>
      </div>

      {deleteError && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] font-semibold text-rose-800">
          {deleteError}
        </div>
      )}

      <TableSummaryCards
        cards={[
          { label: 'Total requests', value: baseOrders.length, hint: isPatient ? 'Your laboratory history' : isReceptionist ? 'Desk patient requests' : 'Referred requests', tone: 'brand' },
          { label: 'Pending', value: pending.length, hint: 'Not yet released', tone: 'warning' },
          { label: 'Released reports', value: released.length, hint: 'Signed and verified', tone: 'success' },
          { label: 'Critical alerts', value: patientCriticals.length, hint: 'Open safety alerts', tone: patientCriticals.length ? 'danger' : 'neutral' }
        ]}
      />

      <TableToolbar
        search={search}
        onSearchChange={setSearch}
        placeholder="Search patient, order, test, clinician or barcode…"
        resultCount={records.length}
        resultLabel="record"
        dateFrom={dateFrom}
        dateTo={dateTo}
        onDateFromChange={setDateFrom}
        onDateToChange={setDateTo}
        onClear={() => {
          setSearch('');
          setStatusFilter('all');
          setDateFrom('');
          setDateTo('');
        }}
        filters={[
          {
            key: 'status',
            label: 'Filter by status',
            value: statusFilter,
            onChange: setStatusFilter,
            options: [
              { value: 'all', label: 'All statuses' },
              { value: 'ordered', label: 'Ordered' },
              { value: 'sample_collected', label: 'Sample collected' },
              { value: 'in_progress', label: 'In progress' },
              { value: 'partially_released', label: 'Partially released' },
              { value: 'verified', label: 'Verified' },
              { value: 'delivered', label: 'Delivered' }
            ]
          }
        ]}
      />

      {menu === 'pat_tracking' ? (
        <div className="space-y-3">
          {records.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-200 bg-white p-8 text-center text-xs text-slate-400">
              No specimen tracking records found.
            </div>
          ) : (
            records.map((order) => {
              const specimen = specimens.find((item) => item.orderId === order.id);
              if (!specimen) return null;
              const expanded = expandedSpecimen === specimen.id;
              return (
                <div key={order.id} className="rounded-2xl border border-slate-200 bg-white p-4">
                  <button
                    type="button"
                    onClick={() => setExpandedSpecimen(expanded ? null : specimen.id)}
                    className="flex w-full flex-wrap items-center justify-between gap-2 text-left"
                  >
                    <div>
                      <div className="text-xs font-bold text-slate-800">
                        {order.orderNumber} · {order.testNames.join(', ')}
                      </div>
                      <div className="font-mono text-[10px] text-slate-400">{specimen.barcode}</div>
                    </div>
                    <span className="rounded-full border border-sky-200 bg-sky-50 px-2 py-0.5 text-[9px] font-bold text-sky-700">
                      {SPECIMEN_STATUS_LABELS[specimen.status]}
                    </span>
                  </button>
                  {expanded && (
                    <div className="mt-3 space-y-3 border-t border-slate-100 pt-3">
                      {specimen.chainOfCustody.map((event) => (
                        <div key={event.id} className="flex gap-2">
                          <div className="mt-1 h-2 w-2 shrink-0 rounded-full bg-teal-600" />
                          <div>
                            <div className="text-[11px] font-semibold text-slate-800">
                              {SPECIMEN_STATUS_LABELS[event.status]}
                            </div>
                            <div className="text-[10px] text-slate-500">{event.note}</div>
                            <div className="font-mono text-[9px] text-slate-400">
                              {formatLabDate(event.timestamp)} · {event.location}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1080px] text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-[10px] font-bold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">Request</th>
                  <th className="px-4 py-3">Patient</th>
                  <th className="px-4 py-3">Tests</th>
                  <th className="px-4 py-3">Clinician</th>
                  <th className="px-4 py-3">Priority</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Requested</th>
                  <th className="px-4 py-3 text-right">Report</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pagination.paged.map((order) => {
                  const stage = orderMetaMap[order.id]?.approvalStage;
                  const patient = patients.find((item) => item.id === order.patientId);
                  const releasedTests = labOrderReleasedTestIds(order);
                  const partial =
                    order.status === 'partially_released' ||
                    (releasedTests.length > 0 &&
                      order.status !== 'verified' &&
                      order.status !== 'delivered');
                  return (
                    <tr key={order.id} className="hover:bg-slate-50/60">
                      <td className="px-4 py-3">
                        <div className="font-bold text-slate-800">{order.orderNumber}</div>
                        <div className="font-mono text-[10px] text-slate-400">{order.sampleBarcode}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-800">
                          {patient ? fullPatientName(patient) : 'Unknown patient'}
                        </div>
                        {patient?.mrn && (
                          <div className="font-mono text-[10px] text-slate-400">{patient.mrn}</div>
                        )}
                      </td>
                      <td className="max-w-[260px] px-4 py-3 text-slate-700">
                        <div className="truncate">{order.testNames.join(', ')}</div>
                        {partial && (
                          <div className="mt-0.5 text-[10px] font-semibold text-teal-700">
                            {releasedTests.length} of {order.testIds.length} test(s) released
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-600">{order.doctorName}</td>
                      <td className="px-4 py-3">
                        <span className={`rounded-full border px-2 py-0.5 text-[9px] font-bold ${order.priority === 'stat' ? 'border-rose-200 bg-rose-50 text-rose-700' : order.priority === 'urgent' ? 'border-amber-200 bg-amber-50 text-amber-800' : 'border-slate-200 bg-slate-50 text-slate-600'}`}>
                          {LAB_PRIORITY_LABELS[order.priority]}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <span className={`rounded-full border px-2 py-0.5 text-[9px] font-bold ${hasReleasedLabReport(order) ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-amber-200 bg-amber-50 text-amber-800'}`}>
                          {partial
                            ? 'Partially released'
                            : stage
                            ? APPROVAL_STAGE_LABELS[stage]
                            : LAB_STATUS_LABELS[order.status]}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-mono text-[10px] text-slate-500">{formatLabDate(order.createdAt)}</td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap items-center justify-end gap-1.5">
                          {hasReleasedLabReport(order) ? (
                            <RowAction variant="success" icon={<FileText className="h-3 w-3" />} onClick={() => setPrintOrder(order)}>
                              {partial ? 'View released report' : 'View Report'}
                            </RowAction>
                          ) : (
                            <span className="text-[10px] text-slate-400">Pending</span>
                          )}
                          <SuperAdminDeleteButton
                            confirmLocally
                            label="Remove"
                            title={`Remove laboratory record ${order.orderNumber}`}
                            onClick={() => void handleDeleteOrder(order)}
                          />
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {records.length === 0 && (
                  <tr>
                    <td colSpan={8} className="px-4 py-12 text-center text-xs text-slate-400">
                      No laboratory records match the current filters.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <TablePagination
            page={pagination.page}
            pageSize={pagination.pageSize}
            total={records.length}
            onPageChange={pagination.setPage}
            onPageSizeChange={pagination.setPageSize}
          />
        </div>
      )}

      {printOrder && (
        <MedicalReportPrintModal
          type="lab"
          tenant={currentTenant}
          patient={patients.find((item) => item.id === printOrder.patientId)}
          labOrder={printOrder}
          onClose={() => setPrintOrder(null)}
        />
      )}
    </div>
  );
};
