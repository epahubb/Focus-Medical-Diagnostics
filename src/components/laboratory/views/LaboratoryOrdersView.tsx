import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardList,
  Eye,
  FilePlus2,
  Printer,
  Search,
  TestTubes,
  X,
  XCircle
} from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { useLaboratory } from '../../../context/LaboratoryContext';
import { roleHasPermission } from '../../../config/rbacCatalog';
import { TableSummaryCards } from '../../common/TableSummaryCards';
import { TableToolbar } from '../../common/TableToolbar';
import { TablePagination, useTablePagination } from '../../common/TablePagination';
import { RowAction } from '../../common/RowAction';
import { MedicalReportPrintModal } from '../../common/MedicalReportPrintModal';
import type { LabOrder, LabOrderStatus } from '../../../types';
import { isWithinDateRange } from '../../../utils/dateRange';
import {
  APPROVAL_STAGE_LABELS,
  LAB_PRIORITY_LABELS,
  LAB_STATUS_LABELS,
  SPECIMEN_STATUS_LABELS,
  formatLabDate,
  fullPatientName,
  hasReleasedLabReport,
  labOrderReleasedTestIds
} from '../../../utils/laboratory';

interface Props {
  searchQuery?: string;
  worklistOnly?: boolean;
  initialOpenForm?: boolean;
  onOpenFormHandled?: () => void;
}

const emptyForm = () => ({
  patientQuery: '',
  patientId: '',
  doctorName: '',
  clinicalIndication: '',
  priority: 'routine' as LabOrder['priority'],
  fastingStatus: 'Random / Non-Fasting' as const,
  billingMode: 'cash' as 'cash' | 'insurance' | 'corporate',
  insuranceAccount: '',
  pricingScheme: 'Standard',
  testIds: [] as string[]
});

export const LaboratoryOrdersView: React.FC<Props> = ({
  searchQuery = '',
  worklistOnly = false,
  initialOpenForm = false,
  onOpenFormHandled
}) => {
  const {
    currentTenant,
    currentUser,
    authenticatedUser,
    patients,
    labOrders,
    invoices,
    availableUsers,
    logAudit,
    refreshBootstrap
  } = useApp();
  const {
    testCatalogue,
    specimens,
    orderMetaMap,
    createLabRequisition,
    cancelLabOrder,
    pushToast
  } = useLaboratory();

  useEffect(() => {
    // Invoices are shared with the finance desk. Pull the latest payment state
    // when the laboratory workspace opens so a payment taken at reception is
    // reflected here immediately.
    void refreshBootstrap();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const activeUser = authenticatedUser || currentUser;

  const [search, setSearch] = useState(searchQuery);
  const [statusFilter, setStatusFilter] = useState<'all' | LabOrderStatus>('all');
  const [priorityFilter, setPriorityFilter] = useState<'all' | LabOrder['priority']>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [testSearch, setTestSearch] = useState('');
  const [formError, setFormError] = useState('');
  const [success, setSuccess] = useState('');
  const [selectedOrder, setSelectedOrder] = useState<LabOrder | null>(null);
  const [printOrder, setPrintOrder] = useState<LabOrder | null>(null);
  const [cancelTarget, setCancelTarget] = useState<LabOrder | null>(null);
  const [cancelReason, setCancelReason] = useState('');

  const canCreate = !worklistOnly && roleHasPermission(activeUser.role, 'lab.order.create', currentTenant.rolePermissions);
  const canCancel = roleHasPermission(activeUser.role, 'lab.order.cancel', currentTenant.rolePermissions);

  useEffect(() => {
    setSearch(searchQuery);
  }, [searchQuery]);

  useEffect(() => {
    const open = () => {
      if (!canCreate) return;
      setFormError('');
      setSuccess('');
      setShowForm(true);
    };
    window.addEventListener('teapcare:open-lab-request', open);
    if (initialOpenForm && canCreate) {
      open();
      onOpenFormHandled?.();
    }
    return () => window.removeEventListener('teapcare:open-lab-request', open);
  }, [canCreate, initialOpenForm, onOpenFormHandled]);

  const tenantOrders = useMemo(
    () => labOrders.filter((order) => order.tenantId === currentTenant.id),
    [labOrders, currentTenant.id]
  );

  const filteredOrders = useMemo(() => {
    const term = search.trim().toLowerCase();
    return tenantOrders
      .filter((order) => {
        if (!isWithinDateRange(order.createdAt, dateFrom, dateTo)) return false;
        if (statusFilter !== 'all' && order.status !== statusFilter) return false;
        if (priorityFilter !== 'all' && order.priority !== priorityFilter) return false;
        if (!term) return true;
        const patient = patients.find((item) => item.id === order.patientId);
        return [
          order.orderNumber,
          order.sampleBarcode,
          order.doctorName,
          order.clinicalIndication,
          ...order.testNames,
          patient ? fullPatientName(patient) : '',
          patient?.mrn || '',
          patient?.phone || ''
        ]
          .join(' ')
          .toLowerCase()
          .includes(term);
      })
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }, [tenantOrders, search, statusFilter, priorityFilter, dateFrom, dateTo, patients]);

  const orderPagination = useTablePagination(filteredOrders, 10);

  const stats = useMemo(() => {
    const active = tenantOrders.filter((order) => order.status !== 'cancelled');
    return {
      total: active.length,
      ordered: active.filter((order) => order.status === 'ordered').length,
      inProgress: active.filter(
        (order) => order.status === 'in_progress' || order.status === 'partially_released'
      ).length,
      verified: active.filter((order) => order.status === 'verified' || order.status === 'delivered').length
    };
  }, [tenantOrders]);

  const tenantPatients = useMemo(
    () =>
      patients
        .filter((patient) => patient.tenantId === currentTenant.id)
        .sort((a, b) => fullPatientName(a).localeCompare(fullPatientName(b))),
    [patients, currentTenant.id]
  );

  const visiblePatients = useMemo(() => {
    const term = form.patientQuery.trim().toLowerCase();
    if (!term) return tenantPatients;
    return tenantPatients.filter((patient) =>
      [fullPatientName(patient), patient.mrn, patient.phone, patient.nationalId || '']
        .join(' ')
        .toLowerCase()
        .includes(term)
    );
  }, [tenantPatients, form.patientQuery]);

  const selectedPatient = tenantPatients.find((patient) => patient.id === form.patientId) || null;

  const activeTests = useMemo(
    () => testCatalogue.filter((test) => test.enabled),
    [testCatalogue]
  );

  const groupedTests = useMemo(() => {
    const term = testSearch.trim().toLowerCase();
    const filtered = term
      ? activeTests.filter((test) =>
          [test.name, test.code, test.department, test.abbreviation]
            .join(' ')
            .toLowerCase()
            .includes(term)
        )
      : activeTests;
    return filtered.reduce<Record<string, typeof activeTests>>((groups, test) => {
      (groups[test.department] ||= []).push(test);
      return groups;
    }, {});
  }, [activeTests, testSearch]);

  const selectedTests = activeTests.filter((test) => form.testIds.includes(test.id));
  const availableSchemes = Array.from(
    new Set([
      'Standard',
      ...selectedTests.flatMap((test) => (test.pricingSchemes || []).map((scheme) => scheme.name))
    ])
  ).sort((a, b) => (a === 'Standard' ? -1 : b === 'Standard' ? 1 : a.localeCompare(b)));
  const priceForSelectedTest = (test: (typeof selectedTests)[number]) => {
    if (form.pricingScheme === 'Standard') return test.price;
    const scheme = (test.pricingSchemes || []).find(
      (item) => item.name.trim().toLowerCase() === form.pricingScheme.trim().toLowerCase()
    );
    return scheme ? scheme.price : test.price;
  };
  const selectedTotal = selectedTests.reduce((sum, test) => sum + priceForSelectedTest(test), 0);

  const clinicianOptions = useMemo(() => {
    const physicians = availableUsers
      .filter((user) => user.role === 'physician' && user.status !== 'suspended')
      .map((user) => user.name);
    return Array.from(new Set([activeUser.name, ...physicians].filter(Boolean)));
  }, [availableUsers, activeUser.name]);

  const updateForm = (patch: Partial<ReturnType<typeof emptyForm>>) =>
    setForm((current) => ({ ...current, ...patch }));

  const toggleTest = (testId: string) =>
    setForm((current) => ({
      ...current,
      testIds: current.testIds.includes(testId)
        ? current.testIds.filter((id) => id !== testId)
        : [...current.testIds, testId]
    }));

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setFormError('');
    setSuccess('');
    if (!selectedPatient) {
      setFormError('Select a patient before creating the laboratory request.');
      return;
    }
    if (selectedTests.length === 0) {
      setFormError('Select at least one laboratory test.');
      return;
    }
    if ((form.billingMode === 'insurance' || form.billingMode === 'corporate') && !form.insuranceAccount.trim()) {
      setFormError('Enter the insurance or corporate account reference.');
      return;
    }

    try {
      const created = await createLabRequisition({
        patientId: selectedPatient.id,
        testIds: selectedTests.map((test) => test.id),
        doctorName: form.doctorName.trim() || activeUser.name,
        clinicalIndication: form.clinicalIndication.trim(),
        priority: form.priority,
        fastingStatus: form.fastingStatus,
        billingMode: form.billingMode,
        insuranceOrCorporateAccount: form.insuranceAccount.trim() || undefined,
        pricingScheme: form.pricingScheme
      });

      if (!created) {
        setFormError('The laboratory request could not be created. Confirm the test catalogue is active.');
        return;
      }

      logAudit(
        'Create Laboratory Request',
        'Laboratory',
        `Created ${created.orderNumber} for ${fullPatientName(selectedPatient)} (${selectedTests.length} test(s)).`
      );
      setSuccess(
        `${created.orderNumber} created, invoiced and barcoded (${created.sampleBarcode}). The specimen is now in the collection queue.`
      );
      setForm(emptyForm());
      setTestSearch('');
      setShowForm(false);
      pushToast('success', `Laboratory request ${created.orderNumber} created`);
    } catch (error) {
      setFormError(
        error instanceof Error
          ? error.message
          : 'The laboratory request could not be saved. No invoice was issued.'
      );
    }
  };

  const confirmCancel = () => {
    if (!cancelTarget) return;
    if (cancelReason.trim().length < 3) {
      setFormError('Enter a cancellation reason of at least 3 characters.');
      return;
    }
    cancelLabOrder(cancelTarget.id, cancelReason.trim());
    setCancelTarget(null);
    setCancelReason('');
  };

  const updateOrderStatusLocally = (order: LabOrder) => {
    setSelectedOrder(order);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
            <ClipboardList className="h-5 w-5 text-teal-700" /> Lab Worklist
          </h2>
          <p className="text-xs text-slate-500">
            Track laboratory requests, specimen progress and result status across the bench.
          </p>
        </div>
        {canCreate && (
          <button
            type="button"
            onClick={() => {
              setFormError('');
              setSuccess('');
              setShowForm((open) => !open);
            }}
            className="inline-flex items-center gap-1.5 self-start rounded-xl bg-teal-700 px-4 py-2 text-xs font-bold text-white hover:bg-teal-800"
          >
            <FilePlus2 className="h-3.5 w-3.5" /> {showForm ? 'Close Request Form' : 'New Lab Request'}
          </button>
        )}
      </div>

      {success && (
        <div className="flex items-start gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-xs font-semibold text-emerald-800">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /> {success}
        </div>
      )}

      <TableSummaryCards
        cards={[
          { label: 'Laboratory requests', value: stats.total, hint: 'Excluding cancelled orders', tone: 'brand' },
          { label: 'Awaiting collection', value: stats.ordered, hint: 'Phlebotomy queue', tone: 'warning' },
          { label: 'In progress', value: stats.inProgress, hint: 'On the bench', tone: 'info' },
          { label: 'Verified', value: stats.verified, hint: 'Signed reports', tone: 'success' }
        ]}
      />

      {showForm && canCreate && (
        <form onSubmit={submit} className="space-y-4 rounded-2xl border border-teal-200 bg-white p-5">
          <div className="flex items-start justify-between border-b border-slate-100 pb-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900">New laboratory request</h3>
              <p className="text-[11px] text-slate-500">
                One request creates the specimen record, barcode, invoice and laboratory worklist entry.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              aria-label="Close laboratory request form"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {formError && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-800">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {formError}
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Patient *</label>
              <input
                value={form.patientQuery}
                onChange={(event) => updateForm({ patientQuery: event.target.value })}
                placeholder="Search name, MRN, phone or Ghana Card…"
                className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none"
              />
              <select
                value={form.patientId}
                onChange={(event) => updateForm({ patientId: event.target.value })}
                className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-medium text-slate-900 focus:border-teal-600 focus:outline-none"
              >
                <option value="">Select patient…</option>
                {visiblePatients.map((patient) => (
                  <option key={patient.id} value={patient.id}>
                    {fullPatientName(patient)} - {patient.mrn} - {patient.phone}
                  </option>
                ))}
              </select>
              {selectedPatient && (
                <div className="mt-1 text-[11px] font-medium text-slate-500">
                  {selectedPatient.age} yrs - {selectedPatient.gender} - {selectedPatient.mrn}
                </div>
              )}
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Referring clinician *</label>
              <input
                list="lab-clinician-options"
                value={form.doctorName}
                onChange={(event) => updateForm({ doctorName: event.target.value })}
                placeholder="Clinician name"
                className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none"
              />
              <datalist id="lab-clinician-options">
                {clinicianOptions.map((name) => (
                  <option key={name} value={name} />
                ))}
              </datalist>
              <div className="mt-2 grid grid-cols-2 gap-2">
                <label className="space-y-1 text-[11px] font-semibold text-slate-600">
                  Priority
                  <select
                    value={form.priority}
                    onChange={(event) => updateForm({ priority: event.target.value as LabOrder['priority'] })}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-900"
                  >
                    <option value="routine">Routine</option>
                    <option value="urgent">Urgent</option>
                    <option value="stat">STAT</option>
                  </select>
                </label>
                <label className="space-y-1 text-[11px] font-semibold text-slate-600">
                  Fasting status
                  <select
                    value={form.fastingStatus}
                    onChange={(event) => updateForm({ fastingStatus: event.target.value as typeof form.fastingStatus })}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-900"
                  >
                    <option value="Random / Non-Fasting">Random / Non-Fasting</option>
                    <option value="Fasting (8-12h)">Fasting (8–12h)</option>
                    <option value="Post-Prandial">Post-Prandial</option>
                    <option value="Timed Collection">Timed Collection</option>
                  </select>
                </label>
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-semibold text-slate-700">Laboratory tests *</label>
              <div className="relative">
                <Search className="absolute left-2.5 top-2 h-3 w-3 text-slate-400" />
                <input
                  value={testSearch}
                  onChange={(event) => setTestSearch(event.target.value)}
                  placeholder="Filter tests…"
                  className="w-52 rounded-lg border border-slate-200 py-1.5 pl-7 pr-2 text-[11px] font-medium focus:border-teal-600 focus:outline-none"
                />
              </div>
            </div>
            <div className="max-h-72 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50 p-2">
              {Object.entries(groupedTests).length === 0 ? (
                <div className="p-4 text-center text-xs text-slate-400">
                  No active tests match the filter. Configure the test catalogue first.
                </div>
              ) : (
                Object.entries(groupedTests).map(([department, tests]) => (
                  <div key={department} className="mb-2">
                    <div className="px-1 py-1 text-[10px] font-bold uppercase tracking-wide text-slate-500">
                      {department}
                    </div>
                    <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
                      {tests.map((test) => {
                        const selected = form.testIds.includes(test.id);
                        return (
                          <label
                            key={test.id}
                            className={`flex cursor-pointer items-start gap-2 rounded-lg border px-2.5 py-2 text-[11px] ${
                              selected
                                ? 'border-teal-300 bg-teal-50 text-teal-900'
                                : 'border-slate-200 bg-white text-slate-700 hover:border-teal-200'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={selected}
                              onChange={() => toggleTest(test.id)}
                              className="mt-0.5"
                            />
                            <span className="min-w-0 flex-1">
                              <span className="block truncate font-bold">{test.name}</span>
                              <span className="block truncate text-[10px] text-slate-500">
                                {test.code} · {test.specimenType} · {currentTenant.currency} {test.price.toFixed(2)}
                              </span>
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                ))
              )}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold text-slate-600">
              <span>{selectedTests.length} test(s) selected</span>
              <span className="font-mono text-slate-900">
                Total: {currentTenant.currency} {selectedTotal.toFixed(2)}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            <label className="space-y-1 text-[11px] font-semibold text-slate-600">
              Billing route
              <select
                value={form.billingMode}
                onChange={(event) => updateForm({ billingMode: event.target.value as typeof form.billingMode })}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-900"
              >
                <option value="cash">Self-pay / Cash</option>
                <option value="insurance">Insurance / NHIS</option>
                <option value="corporate">Corporate account</option>
              </select>
            </label>
            <label className="space-y-1 text-[11px] font-semibold text-slate-600">
              Price scheme
              <select
                value={form.pricingScheme}
                onChange={(event) => updateForm({ pricingScheme: event.target.value })}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-900"
              >
                {!availableSchemes.includes(form.pricingScheme) && (
                  <option value={form.pricingScheme}>{form.pricingScheme}</option>
                )}
                {availableSchemes.map((scheme) => (
                  <option key={scheme} value={scheme}>
                    {scheme}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1 text-[11px] font-semibold text-slate-600">
              Insurance / corporate account
              <input
                value={form.insuranceAccount}
                onChange={(event) => updateForm({ insuranceAccount: event.target.value })}
                disabled={form.billingMode === 'cash'}
                placeholder={form.billingMode === 'cash' ? 'Not required for self-pay' : 'Member or account reference'}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900 disabled:bg-slate-50 disabled:text-slate-400"
              />
            </label>
          </div>

          <label className="block space-y-1 text-[11px] font-semibold text-slate-600">
            Clinical indication
            <textarea
              rows={3}
              value={form.clinicalIndication}
              onChange={(event) => updateForm({ clinicalIndication: event.target.value })}
              placeholder="Symptoms, suspected diagnosis and relevant history…"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-medium text-slate-900 placeholder:text-slate-400"
            />
          </label>

          <div className="flex flex-wrap gap-2">
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2 text-xs font-bold text-white hover:bg-teal-800"
            >
              <TestTubes className="h-3.5 w-3.5" /> Create Request, Invoice & Barcode
            </button>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      <TableToolbar
        search={search}
        onSearchChange={setSearch}
        placeholder="Search order, barcode, patient, test or clinician…"
        resultCount={filteredOrders.length}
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
            label: 'Filter by order status',
            value: statusFilter,
            onChange: (value) => setStatusFilter(value as typeof statusFilter),
            options: [
              { value: 'all', label: 'All statuses' },
              { value: 'ordered', label: 'Ordered' },
              { value: 'sample_collected', label: 'Sample collected' },
              { value: 'in_progress', label: 'In progress' },
              { value: 'partially_released', label: 'Partially released' },
              { value: 'verified', label: 'Verified' },
              { value: 'delivered', label: 'Delivered' },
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
          <table className="w-full min-w-[1050px] text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-[10px] font-bold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Request</th>
                <th className="px-4 py-3">Patient</th>
                <th className="px-4 py-3">Tests</th>
                <th className="px-4 py-3">Priority</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Specimen</th>
                <th className="px-4 py-3">Invoice</th>
                <th className="px-4 py-3">Created</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {orderPagination.paged.map((order) => {
                const patient = patients.find((item) => item.id === order.patientId);
                const specimen = specimens.find((item) => item.orderId === order.id);
                const invoice = invoices.find((item) => item.id === order.invoiceId);
                const stage = orderMetaMap[order.id]?.approvalStage;
                const displayStage = stage && stage !== 'draft' ? stage : null;
                return (
                  <tr key={order.id} className="hover:bg-slate-50/60">
                    <td className="px-4 py-3">
                      <div className="font-bold text-slate-800">{order.orderNumber}</div>
                      <div className="font-mono text-[10px] text-slate-400">{order.sampleBarcode}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-700">{fullPatientName(patient)}</div>
                      <div className="text-[10px] text-slate-400">
                        {patient?.mrn || '-'}
                      </div>
                    </td>
                    <td className="max-w-[220px] px-4 py-3">
                      <div className="truncate text-slate-700">{order.testNames.join(', ')}</div>
                      <div className="text-[10px] text-slate-400">{order.doctorName}</div>
                    </td>
                    <td className="px-4 py-3">
                      <span className={`rounded-full border px-2 py-0.5 text-[9px] font-bold ${order.priority === 'stat' ? 'border-rose-200 bg-rose-50 text-rose-700' : order.priority === 'urgent' ? 'border-amber-200 bg-amber-50 text-amber-800' : 'border-slate-200 bg-slate-50 text-slate-600'}`}>
                        {LAB_PRIORITY_LABELS[order.priority]}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <div className={`inline-flex rounded-full border px-2 py-0.5 text-[9px] font-bold ${['verified', 'delivered'].includes(order.status) ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : order.status === 'partially_released' ? 'border-teal-200 bg-teal-50 text-teal-700' : order.status === 'cancelled' ? 'border-slate-200 bg-slate-100 text-slate-500' : order.status === 'in_progress' ? 'border-indigo-200 bg-indigo-50 text-indigo-700' : 'border-amber-200 bg-amber-50 text-amber-800'}`}>
                        {order.status === 'partially_released'
                          ? LAB_STATUS_LABELS.partially_released
                          : displayStage
                          ? APPROVAL_STAGE_LABELS[displayStage]
                          : LAB_STATUS_LABELS[order.status]}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      {specimen ? (
                        <div>
                          <div className="text-[10px] font-semibold text-slate-700">{SPECIMEN_STATUS_LABELS[specimen.status]}</div>
                          <div className="font-mono text-[9px] text-slate-400">{specimen.accessionNumber || specimen.barcode}</div>
                        </div>
                      ) : (
                        <span className="text-[10px] text-slate-400">Not logged</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {invoice ? (
                        <div>
                          <div className="font-mono text-[10px] font-semibold text-slate-700">{invoice.invoiceNumber}</div>
                          <div className={`text-[9px] font-bold ${invoice.status === 'paid' ? 'text-emerald-600' : invoice.status === 'partial' ? 'text-amber-600' : 'text-rose-600'}`}>
                            {invoice.status === 'paid' ? 'Paid' : invoice.status === 'partial' ? 'Partial' : 'Unpaid'}
                          </div>
                        </div>
                      ) : (
                        <span className="text-[10px] text-slate-400">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono text-[10px] text-slate-500">
                      {formatLabDate(order.createdAt)}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap justify-end gap-1.5">
                        <RowAction variant="secondary" icon={<Eye className="h-3 w-3" />} onClick={() => updateOrderStatusLocally(order)}>
                          View
                        </RowAction>
                        {hasReleasedLabReport(order) && (
                          <RowAction variant="success" icon={<Printer className="h-3 w-3" />} onClick={() => setPrintOrder(order)}>
                            {order.status === 'partially_released' ? 'Print partial' : 'Print'}
                          </RowAction>
                        )}
                        {canCancel && order.status !== 'verified' && order.status !== 'delivered' && order.status !== 'partially_released' && order.status !== 'cancelled' && (
                          <RowAction variant="danger" icon={<XCircle className="h-3 w-3" />} onClick={() => setCancelTarget(order)}>
                            Cancel
                          </RowAction>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filteredOrders.length === 0 && (
                <tr>
                  <td colSpan={9} className="px-4 py-12 text-center text-xs text-slate-400">
                    No laboratory requests match the current filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <TablePagination
          page={orderPagination.page}
          pageSize={orderPagination.pageSize}
          total={filteredOrders.length}
          onPageChange={orderPagination.setPage}
          onPageSizeChange={orderPagination.setPageSize}
        />
      </div>

      {selectedOrder && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 p-3 sm:items-center">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl">
            <div className="flex items-start justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">{selectedOrder.orderNumber}</h3>
                <p className="text-[11px] text-slate-500">
                  {fullPatientName(patients.find((item) => item.id === selectedOrder.patientId))} ·{' '}
                  {LAB_PRIORITY_LABELS[selectedOrder.priority]} · {formatLabDate(selectedOrder.createdAt)}
                </p>
              </div>
              <button type="button" onClick={() => setSelectedOrder(null)} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100" aria-label="Close order details">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-3 text-[11px]">
              <div className="rounded-xl bg-slate-50 p-3">
                <div className="font-bold uppercase tracking-wide text-slate-400">Clinical indication</div>
                <p className="mt-1 text-slate-700">{selectedOrder.clinicalIndication}</p>
              </div>
              <div className="rounded-xl bg-slate-50 p-3">
                <div className="font-bold uppercase tracking-wide text-slate-400">Barcode / specimen</div>
                <p className="mt-1 font-mono text-slate-700">{selectedOrder.sampleBarcode}</p>
                <p className="text-slate-500">{selectedOrder.specimenType}</p>
              </div>
            </div>
            <div className="mt-3 rounded-xl border border-slate-200 p-3">
              <div className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Tests requested</div>
              <div className="mt-2 space-y-1">
                {selectedOrder.testNames.map((name, index) => {
                  const testId = selectedOrder.testIds[index];
                  const released = labOrderReleasedTestIds(selectedOrder).includes(testId);
                  return (
                    <div key={`${name}-${index}`} className="flex items-center justify-between text-xs">
                      <span className="text-slate-700">{name}</span>
                      <span className="flex items-center gap-1.5">
                        {selectedOrder.status === 'partially_released' && (
                          <span className={`rounded-full border px-1.5 py-0.5 text-[8px] font-bold ${released ? 'border-teal-200 bg-teal-50 text-teal-700' : 'border-amber-200 bg-amber-50 text-amber-800'}`}>
                            {released ? 'Released' : 'Pending'}
                          </span>
                        )}
                        <span className="font-mono text-[10px] text-slate-400">{testId}</span>
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
            <div className="mt-3 rounded-xl border border-slate-200 p-3">
              <div className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Audit trail</div>
              <div className="mt-2 max-h-44 space-y-2 overflow-y-auto">
                {(orderMetaMap[selectedOrder.id]?.auditTrail || []).length === 0 ? (
                  <div className="text-[11px] text-slate-400">No audit events recorded yet.</div>
                ) : (
                  orderMetaMap[selectedOrder.id].auditTrail.map((event) => (
                    <div key={event.id} className="text-[11px]">
                      <div className="font-semibold text-slate-700">{event.action} · {event.actor}</div>
                      <div className="text-slate-500">{event.details}</div>
                      <div className="font-mono text-[9px] text-slate-400">{formatLabDate(event.timestamp)}</div>
                    </div>
                  ))
                )}
              </div>
            </div>
            <div className="mt-4 flex flex-wrap justify-end gap-2">
              {(hasReleasedLabReport(selectedOrder)) && (
                <button type="button" onClick={() => setPrintOrder(selectedOrder)} className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-3 py-2 text-[11px] font-bold text-white hover:bg-teal-800">
                  <Printer className="h-3.5 w-3.5" /> {selectedOrder.status === 'partially_released' ? 'Print partial report' : 'Print report'}
                </button>
              )}
              <button type="button" onClick={() => setSelectedOrder(null)} className="rounded-xl border border-slate-200 px-3 py-2 text-[11px] font-bold text-slate-600">
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {cancelTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl">
            <h3 className="text-sm font-bold text-slate-900">Cancel laboratory request?</h3>
            <p className="mt-1 text-xs text-slate-500">
              {cancelTarget.orderNumber} will be cancelled. The specimen record is retained for audit.
            </p>
            <textarea
              rows={3}
              value={cancelReason}
              onChange={(event) => setCancelReason(event.target.value)}
              placeholder="Reason for cancellation (required)"
              className="mt-3 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
            />
            {formError && <div className="mt-2 text-[11px] font-semibold text-rose-700">{formError}</div>}
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={() => setCancelTarget(null)} className="rounded-xl border border-slate-200 px-3 py-2 text-[11px] font-bold text-slate-600">
                Keep request
              </button>
              <button type="button" onClick={confirmCancel} className="rounded-xl bg-rose-600 px-3 py-2 text-[11px] font-bold text-white hover:bg-rose-700">
                Cancel request
              </button>
            </div>
          </div>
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
