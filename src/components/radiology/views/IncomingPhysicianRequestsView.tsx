import React, { useEffect, useMemo, useState } from 'react';
import { ClipboardList, Eye, FilePlus2 } from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { useRadiology } from '../../../context/RadiologyContext';
import { roleHasPermission } from '../../../config/rbacCatalog';
import { TableToolbar } from '../../common/TableToolbar';
import { TablePagination, useTablePagination } from '../../common/TablePagination';
import { TableSummaryCards } from '../../common/TableSummaryCards';
import { RowAction } from '../../common/RowAction';
import { LeftDrawer } from '../../common/LeftDrawer';
import type { Invoice, PhysicianReferral } from '../../../types';

type RequestStatus = 'new' | 'priced' | 'invoice_created' | 'paid_processing' | 'completed';

const STATUS_LABELS: Record<RequestStatus, string> = {
  new: 'New',
  priced: 'Priced',
  invoice_created: 'Invoice created',
  paid_processing: 'Paid / Processing',
  completed: 'Completed'
};

const STATUS_STYLES: Record<RequestStatus, string> = {
  new: 'border-sky-200 bg-sky-50 text-sky-700',
  priced: 'border-violet-200 bg-violet-50 text-violet-700',
  invoice_created: 'border-amber-200 bg-amber-50 text-amber-800',
  paid_processing: 'border-teal-200 bg-teal-50 text-teal-700',
  completed: 'border-emerald-200 bg-emerald-50 text-emerald-700'
};

const PRIORITY_STYLES: Record<string, string> = {
  stat: 'border-rose-200 bg-rose-50 text-rose-700',
  urgent: 'border-amber-200 bg-amber-50 text-amber-800',
  routine: 'border-slate-200 bg-slate-50 text-slate-600'
};

const PROCESS_STORAGE_KEY = 'teapcare:process-referral-id';

export const IncomingPhysicianRequestsView: React.FC = () => {
  const {
    currentTenant,
    authenticatedUser,
    currentUser,
    patients,
    physicianReferrals,
    invoices,
    radiologyOrders,
    labOrders,
    refreshBootstrap
  } = useApp();
  const { setActiveMenu } = useRadiology();
  const activeUser = authenticatedUser || currentUser;
  const currency = currentTenant.currency || 'GHS';
  const canProcess = roleHasPermission(
    activeUser.role,
    'radiology.order.create',
    currentTenant.rolePermissions
  ) || roleHasPermission(activeUser.role, 'lab.order.create', currentTenant.rolePermissions);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | RequestStatus>('all');
  const [priorityFilter, setPriorityFilter] = useState<'all' | 'routine' | 'urgent' | 'stat'>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);

  useEffect(() => {
    void refreshBootstrap();
    // Refresh once when the incoming requests page is opened.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const referralRows = useMemo(() => {
    return physicianReferrals
      .filter((referral) => referral.tenantId === currentTenant.id)
      .map((referral) => {
        const patient = patients.find((item) => item.id === referral.patientId);
        const invoice: Invoice | undefined = invoiceById(invoices, referral.invoiceId);
        const linkedRadOrders = radiologyOrders.filter(
          (order) =>
            order.tenantId === currentTenant.id &&
            (order.id === referral.radiologyOrderId || (referral.invoiceId && order.invoiceId === referral.invoiceId))
        );
        const linkedLabOrders = labOrders.filter(
          (order) =>
            order.tenantId === currentTenant.id &&
            (order.id === referral.labOrderId || (referral.invoiceId && order.invoiceId === referral.invoiceId))
        );
        const allLinkedOrders = [...linkedRadOrders, ...linkedLabOrders];
        const allVerified =
          allLinkedOrders.length > 0 &&
          allLinkedOrders.every((order) => order.status === 'verified' || order.status === 'delivered');
        let status: RequestStatus = 'new';
        if (referral.commissionStatus === 'paid' || (invoice?.status === 'paid' && allVerified)) {
          status = 'completed';
        } else if (invoice) {
          status = invoice.status === 'paid' || invoice.status === 'partial' ? 'paid_processing' : 'invoice_created';
        } else if (referral.quotationStatus && referral.quotationStatus !== 'pending_quotation') {
          status = 'priced';
        }
        return {
          referral,
          patient,
          invoice,
          linkedRadOrders,
          linkedLabOrders,
          allVerified,
          status
        };
      })
      .sort((a, b) => new Date(b.referral.createdAt).getTime() - new Date(a.referral.createdAt).getTime());
  }, [physicianReferrals, currentTenant.id, patients, invoices, radiologyOrders, labOrders]);

  const filteredRows = useMemo(() => {
    const term = search.trim().toLowerCase();
    return referralRows.filter((row) => {
      const { referral, patient, invoice } = row;
      if (!isWithinDateRange(referral.createdAt, dateFrom, dateTo)) return false;
      if (statusFilter !== 'all' && row.status !== statusFilter) return false;
      if (priorityFilter !== 'all' && referral.priority !== priorityFilter) return false;
      if (!term) return true;
      return [
        referral.referralNumber,
        referral.patientName,
        patient?.mrn || '',
        patient?.phone || '',
        referral.patientPhone || '',
        referral.physicianName,
        referral.physicianEmail || '',
        referral.licenseNumber || '',
        referral.serviceSummary,
        referral.clinicalIndication || '',
        invoice?.invoiceNumber || '',
        STATUS_LABELS[row.status],
        referral.priority
      ]
        .join(' ')
        .toLowerCase()
        .includes(term);
    });
  }, [referralRows, search, statusFilter, priorityFilter, dateFrom, dateTo]);

  const pagination = useTablePagination(filteredRows, 10);
  const selectedRow = selectedId ? referralRows.find((row) => row.referral.id === selectedId) || null : null;

  const processRequest = (referral: PhysicianReferral) => {
    if (!canProcess) return;
    try {
      sessionStorage.setItem(PROCESS_STORAGE_KEY, referral.id);
    } catch {
      // Storage can be unavailable; navigation will still open Service Requests.
    }
    setSelectedId(null);
    setActiveMenu('rec_requests');
  };

  const newCount = referralRows.filter((row) => row.status === 'new').length;
  const activeCount = referralRows.filter((row) =>
    ['priced', 'invoice_created', 'paid_processing'].includes(row.status)
  ).length;
  const completedCount = referralRows.filter((row) => row.status === 'completed').length;
  const urgentCount = referralRows.filter(
    (row) => ['urgent', 'stat'].includes(row.referral.priority) && row.status !== 'completed'
  ).length;

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-50 text-[#2589FF]">
            <ClipboardList className="h-4 w-4" />
          </span>
          <div>
            <h2 className="text-lg font-black tracking-tight text-slate-900">Incoming Physician Requests</h2>
            <p className="text-[11px] font-medium text-slate-500">
              Review referral requests from referring physicians and process them into invoices, orders and worklists.
            </p>
          </div>
        </div>
      </div>

      <TableSummaryCards
        cards={[
          { label: 'Total requests', value: referralRows.length, hint: 'All referring physicians', tone: 'brand' },
          { label: 'New requests', value: newCount, hint: 'Awaiting pricing/processing', tone: newCount > 0 ? 'warning' : 'neutral' },
          { label: 'In progress', value: activeCount, hint: 'Priced, invoiced or paid', tone: 'info' },
          { label: 'Completed', value: completedCount, hint: urgentCount > 0 ? `${urgentCount} urgent/STAT open` : 'Signed/paid requests', tone: urgentCount > 0 ? 'danger' : 'success' }
        ]}
      />

      <TableToolbar
        search={search}
        onSearchChange={setSearch}
        placeholder="Search request, patient, MRN, physician, service, invoice..."
        resultCount={filteredRows.length}
        resultLabel="request"
        dateFrom={dateFrom}
        dateTo={dateTo}
        onDateFromChange={setDateFrom}
        onDateToChange={setDateTo}
        onClear={() => {
          setSearch('');
          setStatusFilter('all');
          setPriorityFilter('all');
          setDateFrom('');
          setDateTo('');
        }}
        filters={[
          {
            key: 'status',
            label: 'Filter by status',
            value: statusFilter,
            onChange: (value) => setStatusFilter(value as 'all' | RequestStatus),
            options: [
              { value: 'all', label: 'All statuses' },
              ...Object.entries(STATUS_LABELS).map(([value, label]) => ({ value, label }))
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

      <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1120px] text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-[10px] font-bold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Request</th>
                <th className="px-4 py-3">Patient</th>
                <th className="px-4 py-3">Referring physician</th>
                <th className="px-4 py-3">Requested services</th>
                <th className="px-4 py-3">Clinical indication</th>
                <th className="px-4 py-3">Priority</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Invoice / Orders</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {pagination.paged.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-12 text-center text-xs text-slate-400">
                    {referralRows.length === 0
                      ? 'No physician requests have been received yet.'
                      : 'No physician requests match the current search or filters.'}
                  </td>
                </tr>
              ) : (
                pagination.paged.map((row) => {
                  const { referral, patient, invoice, linkedRadOrders, linkedLabOrders, status } = row;
                  return (
                    <tr key={referral.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <div className="font-mono font-bold text-slate-900">{referral.referralNumber}</div>
                        <div className="text-[10px] text-slate-400">
                          {new Date(referral.createdAt).toLocaleString()}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-bold text-slate-800">{referral.patientName}</div>
                        <div className="font-mono text-[10px] text-slate-400">
                          {patient?.mrn || 'No MRN'} · {patient?.phone || referral.patientPhone || 'No phone'}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-800">{referral.physicianName}</div>
                        <div className="text-[10px] text-slate-400">{referral.physicianEmail || referral.licenseNumber || ''}</div>
                      </td>
                      <td className="max-w-[240px] px-4 py-3">
                        <div className="line-clamp-3 font-medium text-slate-700">{referral.serviceSummary || '—'}</div>
                      </td>
                      <td className="max-w-[200px] px-4 py-3">
                        <div className="line-clamp-3 text-slate-600">{referral.clinicalIndication || '—'}</div>
                      </td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex rounded-full border px-2 py-0.5 text-[9px] font-bold uppercase ${PRIORITY_STYLES[referral.priority] || PRIORITY_STYLES.routine}`}>
                          {referral.priority}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex rounded-full border px-2 py-0.5 text-[9px] font-bold ${STATUS_STYLES[status]}`}>
                          {STATUS_LABELS[status]}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        {invoice ? (
                          <div>
                            <div className="font-mono text-[10px] font-semibold text-slate-700">{invoice.invoiceNumber}</div>
                            <div className="text-[10px] text-slate-400">
                              {linkedRadOrders.length} imaging · {linkedLabOrders.length} lab
                            </div>
                          </div>
                        ) : (
                          <span className="text-[10px] text-slate-400">Not created</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap justify-end gap-1.5">
                          <RowAction
                            variant="ghost"
                            icon={<Eye className="h-3 w-3" />}
                            onClick={() => setSelectedId(referral.id)}
                          >
                            View
                          </RowAction>
                          {!invoice && status !== 'completed' && (
                            <RowAction
                              variant="primary"
                              icon={<FilePlus2 className="h-3 w-3" />}
                              disabled={!canProcess}
                              onClick={() => processRequest(referral)}
                              title={canProcess ? 'Open Service Request form pre-filled from this request' : 'Your role cannot create service requests'}
                            >
                              Process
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
          page={pagination.page}
          pageSize={pagination.pageSize}
          total={filteredRows.length}
          onPageChange={pagination.setPage}
          onPageSizeChange={pagination.setPageSize}
        />
      </div>

      <LeftDrawer
        open={Boolean(selectedRow)}
        side="left"
        title="Physician request details"
        subtitle={selectedRow ? `${selectedRow.referral.referralNumber} · ${selectedRow.referral.patientName}` : undefined}
        widthClassName="max-w-lg"
        onClose={() => setSelectedId(null)}
      >
        {selectedRow && (
          <div className="flex min-h-0 flex-1 flex-col">
            <div className="flex-1 space-y-4 overflow-y-auto p-5 text-xs">
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[11px] font-bold text-[#2589FF]">{selectedRow.referral.referralNumber}</span>
                  <span className={`inline-flex rounded-full border px-2 py-0.5 text-[9px] font-bold ${STATUS_STYLES[selectedRow.status]}`}>
                    {STATUS_LABELS[selectedRow.status]}
                  </span>
                </div>
                <div className="mt-2 text-[11px] text-slate-500">
                  Received {new Date(selectedRow.referral.createdAt).toLocaleString()}
                </div>
              </div>

              <div>
                <div className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Patient</div>
                <div className="mt-0.5 font-bold text-slate-900">{selectedRow.referral.patientName}</div>
                <div className="text-slate-600">
                  {selectedRow.patient?.mrn || 'No MRN'} · {selectedRow.patient?.phone || selectedRow.referral.patientPhone || 'No phone'}
                </div>
              </div>

              <div>
                <div className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Referring physician</div>
                <div className="mt-0.5 font-bold text-slate-900">{selectedRow.referral.physicianName}</div>
                <div className="text-slate-600">
                  {selectedRow.referral.physicianEmail || 'No email'} · {selectedRow.referral.licenseNumber || 'License not provided'}
                </div>
              </div>

              <div>
                <div className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Requested services</div>
                <div className="mt-1 rounded-xl border border-slate-200 bg-white p-3 font-medium text-slate-800">
                  {selectedRow.referral.serviceSummary || 'No services listed.'}
                </div>
              </div>

              <div>
                <div className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Clinical indication / notes</div>
                <div className="mt-1 rounded-xl border border-slate-200 bg-white p-3 text-slate-700">
                  {selectedRow.referral.clinicalIndication || 'Not provided.'}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Priority</div>
                  <div className="mt-1 font-bold uppercase text-slate-800">{selectedRow.referral.priority}</div>
                </div>
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Quoted amount</div>
                  <div className="mt-1 font-mono font-bold text-slate-800">
                    {currency} {Number(selectedRow.referral.quotedAmount || selectedRow.referral.totalCost || 0).toFixed(2)}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Commission</div>
                  <div className="mt-1 font-mono font-bold text-slate-800">
                    {currency} {Number(selectedRow.referral.commissionAmount || 0).toFixed(2)} · {selectedRow.referral.commissionStatus || 'pending'}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Appointment</div>
                  <div className="mt-1 text-slate-700">
                    {selectedRow.referral.appointmentDate ? new Date(selectedRow.referral.appointmentDate).toLocaleString() : 'Not scheduled'}
                  </div>
                </div>
              </div>

              {selectedRow.invoice && (
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Linked invoice</div>
                  <div className="mt-1 rounded-xl border border-slate-200 bg-white p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-bold text-slate-800">{selectedRow.invoice.invoiceNumber}</span>
                      <span className="font-semibold capitalize text-slate-600">{selectedRow.invoice.status}</span>
                    </div>
                    <div className="mt-1 text-slate-600">
                      Total {currency} {Number(selectedRow.invoice.total || 0).toFixed(2)} · Balance {currency}{' '}
                      {Number(selectedRow.invoice.balance || 0).toFixed(2)}
                    </div>
                  </div>
                </div>
              )}
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-100 p-4">
              <button
                type="button"
                onClick={() => setSelectedId(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50"
              >
                Close
              </button>
              {!selectedRow.invoice && selectedRow.status !== 'completed' && (
                <button
                  type="button"
                  disabled={!canProcess}
                  onClick={() => processRequest(selectedRow.referral)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#2589FF] px-4 py-2 text-xs font-bold text-white hover:bg-blue-600 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <FilePlus2 className="h-3.5 w-3.5" /> Process Request
                </button>
              )}
            </div>
          </div>
        )}
      </LeftDrawer>
    </div>
  );
};

function invoiceById(invoices: Invoice[], invoiceId?: string): Invoice | undefined {
  if (!invoiceId) return undefined;
  return invoices.find((invoice) => invoice.id === invoiceId);
}

function isWithinDateRange(value: string, from: string, to: string): boolean {
  if (!from && !to) return true;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return false;
  const key = date.toISOString().slice(0, 10);
  if (from && key < from) return false;
  if (to && key > to) return false;
  return true;
}
