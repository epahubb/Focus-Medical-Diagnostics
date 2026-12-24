import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  FlaskConical,
  Microscope,
  Save,
  Send
} from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { useLaboratory } from '../../../context/LaboratoryContext';
import { roleHasPermission } from '../../../config/rbacCatalog';
import { TableSummaryCards } from '../../common/TableSummaryCards';
import { TableToolbar } from '../../common/TableToolbar';
import type { LabResultValue } from '../../../types';
import type { LisTestParameter } from '../../../types/laboratory';
import { isWithinDateRange } from '../../../utils/dateRange';
import {
  APPROVAL_STAGE_LABELS,
  LAB_PRIORITY_LABELS,
  LAB_STATUS_LABELS,
  evaluateLabParameter,
  flagStyle,
  formatLabDate,
  fullPatientName,
  isLabTestReleased,
  labOrderReleasedTestIds,
  parameterRangeForPatient,
  testsForOrder
} from '../../../utils/laboratory';

interface Props {
  searchQuery?: string;
}

export const LaboratoryResultsView: React.FC<Props> = ({ searchQuery = '' }) => {
  const { currentTenant, currentUser, authenticatedUser, labOrders, patients } = useApp();
  const {
    testCatalogue,
    orderMetaMap,
    saveOrderResultsDraft,
    submitPreliminaryResults,
    criticalAlerts,
    specimens
  } = useLaboratory();
  const activeUser = authenticatedUser || currentUser;

  const [search, setSearch] = useState(searchQuery);
  const [statusFilter, setStatusFilter] = useState('all');
  const [departmentFilter, setDepartmentFilter] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [draftValues, setDraftValues] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    setSearch(searchQuery);
  }, [searchQuery]);

  const canEnter = roleHasPermission(activeUser.role, 'lab.result.enter', currentTenant.rolePermissions);

  const tenantOrders = useMemo(
    () => labOrders.filter((order) => order.tenantId === currentTenant.id),
    [labOrders, currentTenant.id]
  );

  const worklist = useMemo(() => {
    const term = search.trim().toLowerCase();
    return tenantOrders
      .filter((order) => {
        if (['verified', 'delivered', 'cancelled'].includes(order.status)) return false;
        if (!isWithinDateRange(order.createdAt, dateFrom, dateTo)) return false;
        const stage = orderMetaMap[order.id]?.approvalStage;
        if (stage === 'preliminary_submitted' || stage === 'technically_verified') return false;
        if (statusFilter !== 'all' && order.status !== statusFilter) return false;
        const tests = testsForOrder(order, testCatalogue);
        if (departmentFilter !== 'all' && !tests.some((test) => test.department === departmentFilter)) {
          return false;
        }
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
      .sort((a, b) => {
        const priorityWeight = { stat: 0, urgent: 1, routine: 2 };
        return priorityWeight[a.priority] - priorityWeight[b.priority] ||
          new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
      });
  }, [tenantOrders, search, statusFilter, departmentFilter, dateFrom, dateTo, testCatalogue, orderMetaMap, patients]);

  const selectedOrder = tenantOrders.find((order) => order.id === selectedOrderId) || null;
  const selectedPatient = selectedOrder
    ? patients.find((patient) => patient.id === selectedOrder.patientId) || null
    : null;
  const selectedTests = selectedOrder ? testsForOrder(selectedOrder, testCatalogue) : [];
  const selectedMeta = selectedOrder ? orderMetaMap[selectedOrder.id] : undefined;
  const selectedSpecimen = selectedOrder
    ? specimens.find((specimen) => specimen.orderId === selectedOrder.id)
    : undefined;
  const selectedReleasedTestIds = selectedOrder ? labOrderReleasedTestIds(selectedOrder) : [];
  const readOnly =
    !canEnter ||
    !selectedOrder ||
    ['verified', 'delivered', 'cancelled'].includes(selectedOrder.status) ||
    selectedMeta?.approvalStage === 'preliminary_submitted' ||
    selectedMeta?.approvalStage === 'technically_verified';

  useEffect(() => {
    if (!selectedOrder) {
      setDraftValues({});
      setNotes('');
      return;
    }
    const next: Record<string, string> = {};
    Object.entries(selectedOrder.results || {}).forEach(([testId, values]) => {
      values.forEach((value) => {
        next[`${testId}:${value.parameterId}`] = String(value.value ?? '');
      });
    });
    setDraftValues(next);
    setNotes(selectedOrder.pathologistNotes || '');
    setError('');
  }, [selectedOrderId, selectedOrder?.id]);

  const buildResults = (): Record<string, LabResultValue[]> => {
    if (!selectedOrder) return {};
    const output: Record<string, LabResultValue[]> = {};
    selectedOrder.testIds.forEach((testId) => {
      const test = testCatalogue.find((item) => item.id === testId);
      if (!test || test.parameters.length === 0) {
        const raw = draftValues[`${testId}:generic`] || '';
        if (raw.trim()) {
          output[testId] = [
            {
              parameterId: 'generic',
              parameterName: 'Result',
              value: raw,
              unit: '',
              normalRangeText: 'Clinical interpretation',
              flag: 'normal'
            }
          ];
        }
        return;
      }
      const values = test.parameters
        .map((parameter) => {
          const raw = draftValues[`${testId}:${parameter.id}`] || '';
          if (raw.trim() === '') return null;
          return evaluateLabParameter(parameter, raw, selectedPatient);
        })
        .filter((value): value is LabResultValue => Boolean(value));
      if (values.length > 0) output[testId] = values;
    });
    return output;
  };

  const saveDraft = () => {
    if (!selectedOrder) return;
    setError('');
    const results = buildResults();
    if (Object.keys(results).length === 0) {
      setError('Enter at least one result before saving.');
      return;
    }
    saveOrderResultsDraft(selectedOrder.id, results, notes);
  };

  const submit = () => {
    if (!selectedOrder) return;
    setError('');
    const results = buildResults();
    if (Object.keys(results).length === 0) {
      setError('Enter at least one result before submitting for validation.');
      return;
    }
    const released = new Set(labOrderReleasedTestIds(selectedOrder));
    const readyUnreleased = selectedOrder.testIds.filter(
      (testId) => !released.has(testId) && Array.isArray(results[testId]) && results[testId].length > 0
    );
    if (readyUnreleased.length === 0) {
      setError(
        released.size > 0
          ? 'Enter results for at least one pending test before submitting.'
          : 'Enter at least one test result before submitting for validation.'
      );
      return;
    }
    submitPreliminaryResults(selectedOrder.id, results, notes);
  };

  const criticalFlags = useMemo(() => {
    if (!selectedOrder) return 0;
    return Object.values(selectedOrder.results || {})
      .flat()
      .filter((value) => value.flag === 'critical').length;
  }, [selectedOrder]);

  const draftCount = tenantOrders.filter(
    (order) => orderMetaMap[order.id]?.approvalStage === 'draft'
  ).length;
  const awaitingValidation = tenantOrders.filter((order) => {
    const stage = orderMetaMap[order.id]?.approvalStage;
    return stage === 'preliminary_submitted' || stage === 'technically_verified';
  }).length;

  return (
    <div className="space-y-5">
      <div>
        <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
          <Microscope className="h-5 w-5 text-teal-700" /> Result Entry
        </h2>
        <p className="text-xs text-slate-500">
          Enter analytical results against configured reference ranges, save a worksheet and submit for clinical validation.
        </p>
      </div>

      <TableSummaryCards
        cards={[
          { label: 'Bench worklist', value: worklist.length, hint: 'Awaiting result entry', tone: 'brand' },
          { label: 'Draft worksheets', value: draftCount, hint: 'In progress', tone: 'info' },
          { label: 'Awaiting validation', value: awaitingValidation, hint: 'Supervisor queue', tone: 'warning' },
          { label: 'Critical flags', value: criticalAlerts.filter((alert) => !alert.acknowledged).length, hint: 'Open safety alerts', tone: 'danger' }
        ]}
      />

      <TableToolbar
        search={search}
        onSearchChange={setSearch}
        placeholder="Search order, patient, barcode or test…"
        resultCount={worklist.length}
        resultLabel="order"
        dateFrom={dateFrom}
        dateTo={dateTo}
        onDateFromChange={setDateFrom}
        onDateToChange={setDateTo}
        onClear={() => {
          setSearch('');
          setStatusFilter('all');
          setDepartmentFilter('all');
          setDateFrom('');
          setDateTo('');
        }}
        filters={[
          {
            key: 'status',
            label: 'Filter by order status',
            value: statusFilter,
            onChange: setStatusFilter,
            options: [
              { value: 'all', label: 'All statuses' },
              { value: 'ordered', label: 'Ordered' },
              { value: 'sample_collected', label: 'Sample collected' },
              { value: 'in_progress', label: 'In progress' }
            ]
          },
          {
            key: 'department',
            label: 'Filter by department',
            value: departmentFilter,
            onChange: setDepartmentFilter,
            options: [
              { value: 'all', label: 'All departments' },
              ...Array.from(new Set(testCatalogue.map((test) => test.department))).map((department) => ({
                value: department,
                label: department
              }))
            ]
          }
        ]}
      />

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[360px_1fr]">
        <div className="max-h-[720px] overflow-y-auto rounded-2xl border border-slate-200 bg-white">
          {worklist.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-400">
              No orders are waiting for result entry.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {worklist.map((order) => {
                const patient = patients.find((item) => item.id === order.patientId);
                const stage = orderMetaMap[order.id]?.approvalStage;
                return (
                  <button
                    key={order.id}
                    type="button"
                    onClick={() => setSelectedOrderId(order.id)}
                    className={`w-full p-3.5 text-left transition ${
                      selectedOrderId === order.id ? 'bg-teal-50' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="truncate text-xs font-bold text-slate-800">{order.orderNumber}</div>
                        <div className="truncate text-[11px] text-slate-600">{fullPatientName(patient)}</div>
                        <div className="truncate text-[10px] text-slate-400">
                          {order.testNames.join(', ')}
                        </div>
                      </div>
                      <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[9px] font-bold ${
                        order.priority === 'stat'
                          ? 'border-rose-200 bg-rose-50 text-rose-700'
                          : order.priority === 'urgent'
                          ? 'border-amber-200 bg-amber-50 text-amber-800'
                          : 'border-slate-200 bg-slate-50 text-slate-600'
                      }`}>
                        {LAB_PRIORITY_LABELS[order.priority]}
                      </span>
                    </div>
                    <div className="mt-1.5 flex items-center justify-between text-[9px] text-slate-400">
                      <span>{stage ? APPROVAL_STAGE_LABELS[stage] : LAB_STATUS_LABELS[order.status]}</span>
                      <span>{formatLabDate(order.createdAt)}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          {!selectedOrder ? (
            <div className="flex min-h-[320px] flex-col items-center justify-center text-center">
              <FlaskConical className="h-10 w-10 text-slate-300" />
              <h3 className="mt-3 text-sm font-bold text-slate-700">Select an order to begin</h3>
              <p className="mt-1 max-w-sm text-xs text-slate-400">
                Choose a request from the bench worklist. Results are checked against the configured
                reference ranges and critical limits as you type.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-3">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">{selectedOrder.orderNumber}</h3>
                  <p className="text-[11px] text-slate-500">
                    {fullPatientName(selectedPatient)} · {selectedPatient?.age} yrs · {selectedPatient?.gender} ·{' '}
                    {patients.find((item) => item.id === selectedOrder.patientId)?.mrn}
                  </p>
                  <p className="text-[10px] text-slate-400">
                    {selectedOrder.doctorName} · {selectedOrder.clinicalIndication}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[9px] font-bold text-slate-600">
                    {selectedSpecimen ? selectedSpecimen.accessionNumber || selectedSpecimen.barcode : 'No specimen'}
                  </span>
                  <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[9px] font-bold text-slate-600">
                    {selectedMeta ? APPROVAL_STAGE_LABELS[selectedMeta.approvalStage] : LAB_STATUS_LABELS[selectedOrder.status]}
                  </span>
                  {selectedReleasedTestIds.length > 0 && !['verified', 'delivered'].includes(selectedOrder.status) && (
                    <span className="rounded-full border border-teal-200 bg-teal-50 px-2 py-0.5 text-[9px] font-bold text-teal-800">
                      {selectedReleasedTestIds.length} of {selectedOrder.testIds.length} released
                    </span>
                  )}
                </div>
              </div>

              {readOnly && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-[11px] font-semibold text-amber-800">
                  This worksheet is read-only at its current workflow stage.
                </div>
              )}
              {error && (
                <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-[11px] font-semibold text-rose-800">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {error}
                </div>
              )}

              <div className="space-y-4">
                {selectedOrder.testIds.map((testId) => {
                  const test = testCatalogue.find((item) => item.id === testId);
                  const testReleased = isLabTestReleased(selectedOrder, testId);
                  const testLocked = readOnly || testReleased;
                  if (!test) {
                    return (
                      <div key={testId} className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-[11px] text-amber-800">
                        Test {testId} is not in the current catalogue. It cannot be reported until the catalogue is restored.
                      </div>
                    );
                  }
                  return (
                    <div key={test.id} className={`rounded-xl border ${testReleased ? 'border-teal-200' : 'border-slate-200'}`}>
                      <div className={`flex flex-wrap items-center justify-between gap-2 border-b px-3 py-2 ${testReleased ? 'border-teal-100 bg-teal-50/60' : 'border-slate-100 bg-slate-50'}`}>
                        <div>
                          <span className="text-xs font-bold text-slate-800">{test.name}</span>
                          <span className="ml-2 font-mono text-[10px] text-slate-400">{test.code}</span>
                          {testReleased && (
                            <span className="ml-2 rounded-full border border-teal-200 bg-white px-2 py-0.5 text-[9px] font-bold text-teal-700">
                              Released
                            </span>
                          )}
                        </div>
                        <span className="text-[10px] text-slate-500">
                          {test.specimenType} · {test.methodology || 'Standard method'}
                        </span>
                      </div>
                      <div className="divide-y divide-slate-100">
                        {test.parameters.length === 0 ? (
                          <div className="p-3">
                            <label className="space-y-1 text-[11px] font-semibold text-slate-600">
                              Result
                              <input
                                value={draftValues[`${test.id}:generic`] || ''}
                                onChange={(event) =>
                                  setDraftValues((current) => ({
                                    ...current,
                                    [`${test.id}:generic`]: event.target.value
                                  }))
                                }
                                disabled={testLocked}
                                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold disabled:bg-slate-50"
                              />
                            </label>
                          </div>
                        ) : (
                          test.parameters.map((parameter) => (
                            <ParameterInput
                              key={parameter.id}
                              parameter={parameter}
                              value={draftValues[`${test.id}:${parameter.id}`] || ''}
                              onChange={(value) =>
                                setDraftValues((current) => ({
                                  ...current,
                                  [`${test.id}:${parameter.id}`]: value
                                }))
                              }
                              patient={selectedPatient}
                              disabled={testLocked}
                            />
                          ))
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              <label className="block space-y-1 text-[11px] font-semibold text-slate-600">
                Laboratory comment / interpretation
                <textarea
                  rows={3}
                  value={notes}
                  onChange={(event) => setNotes(event.target.value)}
                  disabled={readOnly}
                  placeholder="Bench notes, dilution factors, quality comments or clinical interpretation…"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs disabled:bg-slate-50"
                />
              </label>

              {!readOnly && (
                <div className="space-y-2 border-t border-slate-100 pt-3">
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={saveDraft}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-[11px] font-bold text-slate-700 hover:border-teal-400"
                    >
                      <Save className="h-3.5 w-3.5" /> Save worksheet
                    </button>
                    <button
                      type="button"
                      onClick={submit}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-3 py-2 text-[11px] font-bold text-white hover:bg-teal-800"
                    >
                      <Send className="h-3.5 w-3.5" /> Submit available results for validation
                    </button>
                    {criticalFlags > 0 && (
                      <span className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-2.5 py-2 text-[10px] font-bold text-rose-700">
                        <AlertTriangle className="h-3.5 w-3.5" /> {criticalFlags} critical value(s)
                      </span>
                    )}
                  </div>
                  <p className="text-[10px] text-slate-400">
                    Tests with ready results can be released now. Missing tests stay pending and can be entered and released later.
                  </p>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

const ParameterInput: React.FC<{
  parameter: LisTestParameter;
  value: string;
  onChange: (value: string) => void;
  patient?: Parameters<typeof evaluateLabParameter>[2];
  disabled: boolean;
}> = ({ parameter, value, onChange, patient, disabled }) => {
  const preview = value.trim()
    ? evaluateLabParameter(parameter, value, patient)
    : null;
  const range = parameterRangeForPatient(parameter, patient);
  const criticalLabel =
    parameter.criticalLow !== undefined && parameter.criticalHigh !== undefined
      ? `${parameter.criticalLow}–${parameter.criticalHigh}`
      : parameter.criticalLow !== undefined
      ? `≤${parameter.criticalLow}`
      : parameter.criticalHigh !== undefined
      ? `≥${parameter.criticalHigh}`
      : '';

  return (
    <div className="grid grid-cols-1 items-center gap-2 px-3 py-2 sm:grid-cols-[1fr_140px_190px]">
      <div>
        <div className="text-[11px] font-semibold text-slate-700">{parameter.name}</div>
        <div className="text-[9px] text-slate-400">
          {range.label}
          {criticalLabel ? ` · critical ${criticalLabel}` : ''}
        </div>
      </div>
      <div>
        {parameter.inputType === 'numeric' ? (
          <div className="flex items-center gap-1">
            <input
              type="number"
              value={value}
              onChange={(event) => onChange(event.target.value)}
              disabled={disabled}
              className={`w-full rounded-lg border px-2.5 py-1.5 text-xs font-semibold disabled:bg-slate-50 ${preview ? flagStyle(preview.flag) : 'border-slate-200'}`}
            />
            <span className="w-14 shrink-0 text-[9px] text-slate-500">{parameter.unit}</span>
          </div>
        ) : parameter.inputType === 'dropdown' ? (
          <select
            value={value}
            onChange={(event) => onChange(event.target.value)}
            disabled={disabled}
            className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold disabled:bg-slate-50"
          >
            <option value="">Select…</option>
            {(parameter.dropdownOptions || []).map((option) => (
              <option key={option} value={option}>{option}</option>
            ))}
          </select>
        ) : parameter.inputType === 'qualitative' ? (
          <select
            value={value}
            onChange={(event) => onChange(event.target.value)}
            disabled={disabled}
            className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold disabled:bg-slate-50"
          >
            <option value="">Select…</option>
            {['Negative', 'Positive', 'Trace', '1+', '2+', '3+', 'Not detected', 'Detected'].map((option) => (
              <option key={option} value={option}>{option}</option>
            ))}
          </select>
        ) : (
          <input
            value={value}
            onChange={(event) => onChange(event.target.value)}
            disabled={disabled}
            className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold disabled:bg-slate-50"
          />
        )}
      </div>
      <div className="text-right">
        {preview ? (
          <span className={`inline-flex rounded-full border px-2 py-0.5 text-[9px] font-bold ${flagStyle(preview.flag)}`}>
            {preview.flag === 'normal' ? 'Within range' : preview.flag.toUpperCase()}
          </span>
        ) : (
          <span className="text-[9px] text-slate-400">Awaiting result</span>
        )}
      </div>
    </div>
  );
};
