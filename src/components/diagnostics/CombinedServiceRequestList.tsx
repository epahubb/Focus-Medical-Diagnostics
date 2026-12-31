import React, { useMemo, useState } from 'react';
import { Eye, Printer, ScanLine, FlaskConical, UserCheck, UserPlus } from 'lucide-react';
import { TableToolbar } from '../common/TableToolbar';
import { RowAction } from '../common/RowAction';
import { SuperAdminDeleteButton } from '../common/SuperAdminDeleteButton';
import { isWithinDateRange } from '../../utils/dateRange';
import { hasPendingLabTests, hasReleasedLabReport } from '../../utils/laboratory';
import type { Invoice, LabOrder, Patient, RadiologyOrder } from '../../types';
import type { LisSpecimenRecord } from '../../types/laboratory';

type ServiceType = 'imaging' | 'laboratory';
type StatusGroup = 'all' | 'active' | 'completed' | 'cancelled';

interface Props {
  initialSearch?: string;
  radiologyOrders: RadiologyOrder[];
  labOrders: LabOrder[];
  patients: Patient[];
  invoices: Invoice[];
  specimens: LisSpecimenRecord[];
  onViewImaging: (order: RadiologyOrder) => void;
  onCheckInImaging: (orderId: string) => void;
  onPrintImaging?: (order: RadiologyOrder) => void;
  onPrintLab: (order: LabOrder) => void;
  onDeleteImaging?: (order: RadiologyOrder) => void;
  onDeleteLab?: (order: LabOrder) => void;
  onPrintInvoice?: (invoice: Invoice) => void;
  canAssignPhysician?: boolean;
  onAssignPhysician?: (type: ServiceType, order: RadiologyOrder | LabOrder) => void;
}

const isMissingClinician = (value?: string) => {
  const cleaned = String(value || '').trim().toLowerCase();
  return !cleaned || ['not specified', 'unknown', 'n/a', '-'].includes(cleaned);
};

const PAGE_SIZE = 10;

const fullName = (patient?: Patient | null) =>
  patient
    ? [patient.firstName, patient.middleName, patient.lastName].filter(Boolean).join(' ')
    : 'Unknown patient';

const radiologyStatusLabel = (status: RadiologyOrder['status']) => {
  if (status === 'scheduled') return 'Scheduled';
  if (status === 'checked_in') return 'Checked in';
  if (status === 'acquired') return 'Acquired';
  if (status === 'reported') return 'Reported';
  return 'Verified';
};

const labStatusLabel = (status: LabOrder['status']) => {
  if (status === 'ordered') return 'Ordered';
  if (status === 'sample_collected') return 'Sample collected';
  if (status === 'in_progress') return 'In progress';
  if (status === 'partially_released') return 'Partially released';
  if (status === 'verified') return 'Verified';
  if (status === 'delivered') return 'Delivered';
  return 'Cancelled';
};

const statusGroup = (type: ServiceType, status: string): StatusGroup => {
  if (status === 'cancelled') return 'cancelled';
  if (status === 'verified' || status === 'delivered') return 'completed';
  if (type === 'imaging' && status === 'reported') return 'active';
  return 'active';
};

interface Row {
  key: string;
  type: ServiceType;
  requestNumber: string;
  barcode: string;
  patient: Patient | undefined;
  service: string;
  clinician: string;
  priority: string;
  status: string;
  statusGroup: StatusGroup;
  invoice: Invoice | undefined;
  date: string;
  imagingOrder?: RadiologyOrder;
  labOrder?: LabOrder;
  specimen?: LisSpecimenRecord;
}

export const CombinedServiceRequestList: React.FC<Props> = ({
  initialSearch = '',
  radiologyOrders,
  labOrders,
  patients,
  invoices,
  specimens,
  onViewImaging,
  onCheckInImaging,
  onPrintImaging,
  onPrintLab,
  onDeleteImaging,
  onDeleteLab,
  onPrintInvoice,
  canAssignPhysician = false,
  onAssignPhysician
}) => {
  const [search, setSearch] = useState(initialSearch);
  const [typeFilter, setTypeFilter] = useState<'all' | ServiceType>('all');
  const [statusFilter, setStatusFilter] = useState<StatusGroup>('all');
  const [priorityFilter, setPriorityFilter] = useState<'all' | 'routine' | 'urgent' | 'stat'>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [page, setPage] = useState(1);

  const rows = useMemo<Row[]>(() => {
    const imaging: Row[] = radiologyOrders.map((order) => ({
      key: `imaging:${order.id}`,
      type: 'imaging',
      requestNumber: order.accessionNumber,
      barcode: order.studyInstanceUid,
      patient: patients.find((patient) => patient.id === order.patientId),
      service: `${order.examName} · ${order.modality}`,
      clinician: order.referringDoctor,
      priority: order.priority,
      status: radiologyStatusLabel(order.status),
      statusGroup: statusGroup('imaging', order.status),
      invoice: invoices.find((invoice) => invoice.id === order.invoiceId),
      date: order.createdAt,
      imagingOrder: order
    }));
    const laboratory: Row[] = labOrders.map((order) => ({
      key: `laboratory:${order.id}`,
      type: 'laboratory',
      requestNumber: order.orderNumber,
      barcode: order.sampleBarcode,
      patient: patients.find((patient) => patient.id === order.patientId),
      service: order.testNames.join(', '),
      clinician: order.doctorName,
      priority: order.priority,
      status: labStatusLabel(order.status),
      statusGroup: statusGroup('laboratory', order.status),
      invoice: invoices.find((invoice) => invoice.id === order.invoiceId),
      date: order.createdAt,
      labOrder: order,
      specimen: specimens.find((specimen) => specimen.orderId === order.id)
    }));
    return [...imaging, ...laboratory];
  }, [radiologyOrders, labOrders, patients, invoices, specimens]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return rows
      .filter((row) => {
        if (!isWithinDateRange(row.date, dateFrom, dateTo)) return false;
        if (typeFilter !== 'all' && row.type !== typeFilter) return false;
        if (statusFilter !== 'all' && row.statusGroup !== statusFilter) return false;
        if (priorityFilter !== 'all' && row.priority !== priorityFilter) return false;
        if (!term) return true;
        return [
          row.requestNumber,
          row.barcode,
          row.service,
          row.clinician,
          row.patient ? fullName(row.patient) : '',
          row.patient?.mrn || '',
          row.patient?.phone || '',
          row.invoice?.invoiceNumber || ''
        ]
          .join(' ')
          .toLowerCase()
          .includes(term);
      })
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  }, [rows, search, typeFilter, statusFilter, priorityFilter, dateFrom, dateTo]);

  React.useEffect(() => {
    setPage(1);
  }, [search, typeFilter, statusFilter, priorityFilter, dateFrom, dateTo]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const paged = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  return (
    <div className="space-y-3">
      <TableToolbar
        search={search}
        onSearchChange={setSearch}
        placeholder="Search request, patient, procedure, clinician, barcode or invoice…"
        resultCount={filtered.length}
        resultLabel="request"
        dateFrom={dateFrom}
        dateTo={dateTo}
        onDateFromChange={setDateFrom}
        onDateToChange={setDateTo}
        onClear={() => {
          setSearch('');
          setTypeFilter('all');
          setStatusFilter('all');
          setPriorityFilter('all');
          setDateFrom('');
          setDateTo('');
        }}
        filters={[
          {
            key: 'type',
            label: 'Filter by service type',
            value: typeFilter,
            onChange: (value) => setTypeFilter(value as 'all' | ServiceType),
            options: [
              { value: 'all', label: 'All service types' },
              { value: 'imaging', label: 'Imaging' },
              { value: 'laboratory', label: 'Laboratory' }
            ]
          },
          {
            key: 'status',
            label: 'Filter by request status',
            value: statusFilter,
            onChange: (value) => setStatusFilter(value as StatusGroup),
            options: [
              { value: 'all', label: 'All statuses' },
              { value: 'active', label: 'Active' },
              { value: 'completed', label: 'Completed' },
              { value: 'cancelled', label: 'Cancelled' }
            ]
          },
          {
            key: 'priority',
            label: 'Filter by priority',
            value: priorityFilter,
            onChange: (value) => setPriorityFilter(value as typeof priorityFilter),
            options: [
              { value: 'all', label: 'All priorities' },
              { value: 'routine', label: 'Routine' },
              { value: 'urgent', label: 'Urgent' },
              { value: 'stat', label: 'STAT' }
            ]
          }
        ]}
      />

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1120px] text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-[10px] font-bold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Request</th>
                <th className="px-4 py-3">Patient</th>
                <th className="px-4 py-3">Procedure</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">Priority</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Invoice</th>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {paged.map((row) => (
                <tr key={row.key} className="hover:bg-slate-50/60">
                  <td className="px-4 py-3">
                    <div className="font-bold text-slate-800">{row.requestNumber}</div>
                    <div className="font-mono text-[9px] text-slate-400">{row.barcode}</div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-semibold text-slate-700">{fullName(row.patient)}</div>
                    <div className="text-[9px] text-slate-400">{row.patient?.mrn}</div>
                  </td>
                  <td className="max-w-[240px] px-4 py-3">
                    <div className="truncate text-slate-700">{row.service}</div>
                    <div className="truncate text-[9px] text-slate-400">
                      {row.clinician}
                      {row.specimen ? ` · ${row.specimen.accessionNumber || row.specimen.barcode}` : ''}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[9px] font-bold ${row.type === 'imaging' ? 'border-blue-200 bg-blue-50 text-blue-700' : 'border-teal-200 bg-teal-50 text-teal-700'}`}>
                      {row.type === 'imaging' ? <ScanLine className="h-3 w-3" /> : <FlaskConical className="h-3 w-3" />}
                      {row.type === 'imaging' ? 'Imaging' : 'Laboratory'}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <span className={`rounded-full border px-2 py-0.5 text-[9px] font-bold ${row.priority === 'stat' ? 'border-rose-200 bg-rose-50 text-rose-700' : row.priority === 'urgent' ? 'border-amber-200 bg-amber-50 text-amber-800' : 'border-slate-200 bg-slate-50 text-slate-600'}`}>
                      {row.priority.toUpperCase()}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <span className={`rounded-full border px-2 py-0.5 text-[9px] font-bold ${row.statusGroup === 'completed' ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : row.statusGroup === 'cancelled' ? 'border-slate-200 bg-slate-100 text-slate-500' : 'border-amber-200 bg-amber-50 text-amber-800'}`}>
                      {row.status}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    {row.invoice ? (
                      <div>
                        <div className="font-mono text-[10px] font-semibold text-slate-700">{row.invoice.invoiceNumber}</div>
                        <div className={`text-[9px] font-bold ${row.invoice.status === 'paid' ? 'text-emerald-600' : row.invoice.status === 'partial' ? 'text-amber-600' : 'text-rose-600'}`}>
                          {row.invoice.status === 'paid' ? 'Paid' : row.invoice.status === 'partial' ? 'Partial' : 'Unpaid'}
                        </div>
                      </div>
                    ) : (
                      <span className="text-[10px] text-slate-400">—</span>
                    )}
                  </td>
                  <td className="px-4 py-3 font-mono text-[10px] text-slate-500">
                    {new Date(row.date).toLocaleString()}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap justify-end gap-1.5">
                      {canAssignPhysician &&
                        onAssignPhysician &&
                        row.invoice &&
                        isMissingClinician(row.clinician) && (
                          <RowAction
                            variant="secondary"
                            icon={<UserPlus className="h-3 w-3" />}
                            onClick={() =>
                              onAssignPhysician(
                                row.type,
                                (row.imagingOrder || row.labOrder) as RadiologyOrder | LabOrder
                              )
                            }
                          >
                            Assign physician
                          </RowAction>
                        )}
                      {row.imagingOrder && (
                        <>
                          <RowAction variant="secondary" icon={<Eye className="h-3 w-3" />} onClick={() => onViewImaging(row.imagingOrder!)}>
                            View
                          </RowAction>
                          {row.imagingOrder.status === 'scheduled' && (
                            <RowAction variant="primary" icon={<UserCheck className="h-3 w-3" />} onClick={() => onCheckInImaging(row.imagingOrder!.id)}>
                              Check in
                            </RowAction>
                          )}
                          {row.imagingOrder.status === 'verified' && onPrintImaging && (
                            <RowAction
                              variant="success"
                              icon={<Printer className="h-3 w-3" />}
                              onClick={() => onPrintImaging(row.imagingOrder!)}
                            >
                              Print report
                            </RowAction>
                          )}
                        </>
                      )}
                      {row.labOrder && hasReleasedLabReport(row.labOrder) && (
                        <RowAction variant="success" icon={<Printer className="h-3 w-3" />} onClick={() => onPrintLab(row.labOrder!)}>
                          {row.labOrder.status === 'partially_released' ? 'Print partial report' : 'Print report'}
                        </RowAction>
                      )}
                      {row.labOrder && hasPendingLabTests(row.labOrder) && (
                        <span className="text-[9px] text-slate-400">In laboratory workflow</span>
                      )}
                      {row.invoice && onPrintInvoice && (
                        <RowAction
                          variant="ghost"
                          icon={<Printer className="h-3 w-3" />}
                          onClick={() => onPrintInvoice(row.invoice!)}
                        >
                          Bill
                        </RowAction>
                      )}
                      {row.imagingOrder && onDeleteImaging && (
                        <SuperAdminDeleteButton
                          title="Delete this imaging request permanently"
                          onClick={() => {
                            if (
                              window.confirm(
                                `Delete imaging request ${row.imagingOrder!.accessionNumber}? This cannot be undone.`
                              )
                            ) {
                              onDeleteImaging(row.imagingOrder!);
                            }
                          }}
                        />
                      )}
                      {row.labOrder && onDeleteLab && (
                        <SuperAdminDeleteButton
                          title="Delete this laboratory request permanently"
                          onClick={() => {
                            if (
                              window.confirm(
                                `Delete laboratory request ${row.labOrder!.orderNumber}? This cannot be undone.`
                              )
                            ) {
                              onDeleteLab(row.labOrder!);
                            }
                          }}
                        />
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {paged.length === 0 && (
                <tr>
                  <td colSpan={9} className="px-4 py-12 text-center text-xs text-slate-400">
                    No diagnostic requests match the current filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="flex flex-col gap-2 border-t border-slate-100 px-4 py-3 text-[11px] text-slate-500 sm:flex-row sm:items-center sm:justify-between">
          <span>Page {page} of {pageCount} · {filtered.length} request(s)</span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((current) => Math.max(1, current - 1))}
              className="rounded-lg border border-slate-200 px-2.5 py-1.5 font-bold text-slate-600 disabled:opacity-40"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={page >= pageCount}
              onClick={() => setPage((current) => Math.min(pageCount, current + 1))}
              className="rounded-lg border border-slate-200 px-2.5 py-1.5 font-bold text-slate-600 disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
