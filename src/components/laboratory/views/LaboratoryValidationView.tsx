import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BadgeCheck,
  CheckCircle2,
  Printer,
  RotateCcw,
  ShieldCheck
} from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { useLaboratory } from '../../../context/LaboratoryContext';
import { roleHasPermission } from '../../../config/rbacCatalog';
import { TableSummaryCards } from '../../common/TableSummaryCards';
import { TableToolbar } from '../../common/TableToolbar';
import { MedicalReportPrintModal } from '../../common/MedicalReportPrintModal';
import type { LabOrder } from '../../../types';
import { isWithinDateRange } from '../../../utils/dateRange';
import {
  APPROVAL_STAGE_LABELS,
  APPROVAL_STAGE_STYLES,
  LAB_PRIORITY_LABELS,
  evaluateLabParameter,
  flagStyle,
  formatLabDate,
  fullPatientName,
  hasLabTestResults,
  hasReleasedLabReport,
  isLabTestReleased,
  labOrderReleasedTestIds,
  testsForOrder
} from '../../../utils/laboratory';

interface Props {
  searchQuery?: string;
}

export const LaboratoryValidationView: React.FC<Props> = ({ searchQuery = '' }) => {
  const { currentTenant, currentUser, authenticatedUser, labOrders, patients } = useApp();
  const {
    testCatalogue,
    orderMetaMap,
    technicallyVerifyOrder,
    pathologistApproveOrder,
    returnOrderForCorrection,
    criticalAlerts
  } = useLaboratory();
  const activeUser = authenticatedUser || currentUser;

  const [search, setSearch] = useState(searchQuery);
  const [stageFilter, setStageFilter] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [approvalNotes, setApprovalNotes] = useState('');
  const [returnReason, setReturnReason] = useState('');
  const [actionError, setActionError] = useState('');
  const [printOrder, setPrintOrder] = useState<LabOrder | null>(null);

  React.useEffect(() => {
    setSearch(searchQuery);
  }, [searchQuery]);

  const canTechnicalVerify = roleHasPermission(
    activeUser.role,
    'lab.result.enter',
    currentTenant.rolePermissions
  ) || roleHasPermission(activeUser.role, 'lab.result.verify', currentTenant.rolePermissions);
  const canApprove = roleHasPermission(
    activeUser.role,
    'lab.result.verify',
    currentTenant.rolePermissions
  );

  const tenantOrders = useMemo(
    () => labOrders.filter((order) => order.tenantId === currentTenant.id),
    [labOrders, currentTenant.id]
  );

  const queue = useMemo(() => {
    const term = search.trim().toLowerCase();
    return tenantOrders
      .filter((order) => {
        if (!isWithinDateRange(order.createdAt, dateFrom, dateTo)) return false;
        const stage = orderMetaMap[order.id]?.approvalStage;
        if (!stage || !['preliminary_submitted', 'technically_verified', 'returned_for_correction'].includes(stage)) {
          return false;
        }
        if (stageFilter !== 'all' && stage !== stageFilter) return false;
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
  }, [tenantOrders, orderMetaMap, stageFilter, search, dateFrom, dateTo, patients]);

  const selectedOrder = tenantOrders.find((order) => order.id === selectedOrderId) || null;
  const selectedPatient = selectedOrder
    ? patients.find((patient) => patient.id === selectedOrder.patientId) || null
    : null;
  const selectedMeta = selectedOrder ? orderMetaMap[selectedOrder.id] : undefined;
  const selectedTests = selectedOrder ? testsForOrder(selectedOrder, testCatalogue) : [];
  const selectedReleasedTestIds = selectedOrder ? labOrderReleasedTestIds(selectedOrder) : [];
  const unreportedPendingTests = selectedOrder
    ? selectedOrder.testIds
        .map((testId, index) => ({ testId, name: selectedOrder.testNames[index] || testId }))
        .filter(
          ({ testId }) =>
            !selectedReleasedTestIds.includes(testId) && !hasLabTestResults(selectedOrder, testId)
        )
    : [];
  const selectedCriticals = selectedOrder
    ? criticalAlerts.filter((alert) => alert.orderId === selectedOrder.id && !alert.acknowledged)
    : [];

  const counts = useMemo(() => {
    const stages = tenantOrders.map((order) => orderMetaMap[order.id]?.approvalStage);
    return {
      technical: stages.filter((stage) => stage === 'preliminary_submitted').length,
      pathologist: stages.filter((stage) => stage === 'technically_verified').length,
      returned: stages.filter((stage) => stage === 'returned_for_correction').length,
      releasedToday: tenantOrders.filter(
        (order) =>
          order.verifiedAt &&
          new Date(order.verifiedAt).toDateString() === new Date().toDateString()
      ).length
    };
  }, [tenantOrders, orderMetaMap]);

  const technicalVerify = () => {
    if (!selectedOrder) return;
    setActionError('');
    technicallyVerifyOrder(selectedOrder.id);
  };

  const approve = () => {
    if (!selectedOrder) return;
    setActionError('');
    pathologistApproveOrder(selectedOrder.id, approvalNotes.trim());
    setApprovalNotes('');
  };

  const returnForCorrection = () => {
    if (!selectedOrder) return;
    if (returnReason.trim().length < 3) {
      setActionError('Enter a correction reason of at least 3 characters.');
      return;
    }
    setActionError('');
    returnOrderForCorrection(selectedOrder.id, returnReason.trim());
    setReturnReason('');
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
          <BadgeCheck className="h-5 w-5 text-teal-700" /> Validation Queue
        </h2>
        <p className="text-xs text-slate-500">
          Technical verification, clinical approval, electronic signature and release of laboratory reports.
        </p>
      </div>

      <TableSummaryCards
        cards={[
          { label: 'Awaiting technical', value: counts.technical, hint: 'Scientist review', tone: 'warning' },
          { label: 'Awaiting pathologist', value: counts.pathologist, hint: 'Clinical approval', tone: 'info' },
          { label: 'Returned for correction', value: counts.returned, hint: 'Bench follow-up', tone: counts.returned ? 'danger' : 'neutral' },
          { label: 'Released today', value: counts.releasedToday, hint: 'Signed reports', tone: 'success' }
        ]}
      />

      <TableToolbar
        search={search}
        onSearchChange={setSearch}
        placeholder="Search order, patient, barcode or test…"
        resultCount={queue.length}
        resultLabel="report"
        dateFrom={dateFrom}
        dateTo={dateTo}
        onDateFromChange={setDateFrom}
        onDateToChange={setDateTo}
        onClear={() => {
          setSearch('');
          setStageFilter('all');
          setDateFrom('');
          setDateTo('');
        }}
        filters={[
          {
            key: 'stage',
            label: 'Filter by validation stage',
            value: stageFilter,
            onChange: setStageFilter,
            options: [
              { value: 'all', label: 'All stages' },
              { value: 'preliminary_submitted', label: 'Technical verification' },
              { value: 'technically_verified', label: 'Pathologist approval' },
              { value: 'returned_for_correction', label: 'Returned for correction' }
            ]
          }
        ]}
      />

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[360px_1fr]">
        <div className="max-h-[720px] overflow-y-auto rounded-2xl border border-slate-200 bg-white">
          {queue.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-400">
              No reports are waiting for validation.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {queue.map((order) => {
                const patient = patients.find((item) => item.id === order.patientId);
                const stage = orderMetaMap[order.id]?.approvalStage;
                const criticalCount = criticalAlerts.filter(
                  (alert) => alert.orderId === order.id && !alert.acknowledged
                ).length;
                return (
                  <button
                    key={order.id}
                    type="button"
                    onClick={() => {
                      setSelectedOrderId(order.id);
                      setActionError('');
                      setReturnReason('');
                    }}
                    className={`w-full p-3.5 text-left transition ${
                      selectedOrderId === order.id ? 'bg-teal-50' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="truncate text-xs font-bold text-slate-800">{order.orderNumber}</div>
                        <div className="truncate text-[11px] text-slate-600">{fullPatientName(patient)}</div>
                        <div className="truncate text-[10px] text-slate-400">{order.testNames.join(', ')}</div>
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-1">
                        <span className={`rounded-full border px-2 py-0.5 text-[9px] font-bold ${stage ? APPROVAL_STAGE_STYLES[stage] : 'border-slate-200 bg-slate-50 text-slate-600'}`}>
                          {stage ? APPROVAL_STAGE_LABELS[stage] : 'Pending'}
                        </span>
                        {criticalCount > 0 && (
                          <span className="rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-[9px] font-bold text-rose-700">
                            {criticalCount} critical
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="mt-1.5 flex items-center justify-between text-[9px] text-slate-400">
                      <span>{LAB_PRIORITY_LABELS[order.priority]}</span>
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
              <ShieldCheck className="h-10 w-10 text-slate-300" />
              <h3 className="mt-3 text-sm font-bold text-slate-700">Select a report for validation</h3>
              <p className="mt-1 max-w-sm text-xs text-slate-400">
                Review flagged results, critical values and the audit trail before applying an electronic signature.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-3">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">{selectedOrder.orderNumber}</h3>
                  <p className="text-[11px] text-slate-500">
                    {fullPatientName(selectedPatient)} · {selectedPatient?.age} yrs · {selectedPatient?.gender} ·{' '}
                    {selectedPatient?.mrn}
                  </p>
                  <p className="text-[10px] text-slate-400">
                    {selectedOrder.doctorName} · {selectedOrder.clinicalIndication}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {selectedMeta && (
                    <span className={`rounded-full border px-2 py-0.5 text-[9px] font-bold ${APPROVAL_STAGE_STYLES[selectedMeta.approvalStage]}`}>
                      {APPROVAL_STAGE_LABELS[selectedMeta.approvalStage]}
                    </span>
                  )}
                  {selectedOrder.priority === 'stat' && (
                    <span className="rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-[9px] font-bold text-rose-700">
                      STAT
                    </span>
                  )}
                </div>
              </div>

              {selectedCriticals.length > 0 && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 p-3">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-rose-800">
                    <AlertTriangle className="h-4 w-4" /> Critical results require documented read-back
                  </div>
                  <div className="mt-2 space-y-1">
                    {selectedCriticals.map((alert) => (
                      <div key={alert.id} className="text-[11px] text-rose-800">
                        {alert.parameterName}: {alert.observedValue} {alert.unit} · {alert.testName}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="space-y-3">
                {selectedTests.map((test) => (
                  <div key={test.id} className="rounded-xl border border-slate-200">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50 px-3 py-2">
                      <span className="text-xs font-bold text-slate-800">
                        {test.name}
                        {selectedOrder && isLabTestReleased(selectedOrder, test.id) && (
                          <span className="ml-2 rounded-full border border-teal-200 bg-teal-50 px-2 py-0.5 text-[9px] font-bold text-teal-700">
                            Released
                          </span>
                        )}
                      </span>
                      <span className="font-mono text-[10px] text-slate-400">{test.code}</span>
                    </div>
                    <div className="divide-y divide-slate-100">
                      {(selectedOrder.results[test.id] || []).length === 0 ? (
                        <div className="px-3 py-2 text-[11px] text-slate-400">
                          Result not yet available. This test can be released later when its result is ready.
                        </div>
                      ) : (
                        selectedOrder.results[test.id].map((value) => {
                          const parameter = test.parameters.find((item) => item.id === value.parameterId);
                          const preview = parameter
                            ? evaluateLabParameter(parameter, String(value.value), selectedPatient)
                            : value;
                          return (
                            <div key={`${test.id}-${value.parameterId}`} className="grid grid-cols-[1fr_130px_180px] items-center gap-2 px-3 py-2">
                              <div>
                                <div className="text-[11px] font-semibold text-slate-700">{value.parameterName}</div>
                                <div className="text-[9px] text-slate-400">{value.normalRangeText}</div>
                              </div>
                              <div className={`rounded-lg border px-2.5 py-1.5 text-xs font-bold ${flagStyle(preview.flag)}`}>
                                {String(value.value)} <span className="text-[9px] font-semibold">{value.unit}</span>
                              </div>
                              <div className="text-right">
                                <span className={`inline-flex rounded-full border px-2 py-0.5 text-[9px] font-bold ${flagStyle(preview.flag)}`}>
                                  {preview.flag === 'normal' ? 'Within range' : preview.flag.toUpperCase()}
                                </span>
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                ))}
              </div>

              {selectedOrder.pathologistNotes && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-[11px] text-slate-700">
                  <div className="font-bold uppercase tracking-wide text-slate-400">Laboratory comment</div>
                  <p className="mt-1">{selectedOrder.pathologistNotes}</p>
                </div>
              )}

              <div className="rounded-xl border border-slate-200 p-3">
                <div className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Validation audit trail</div>
                <div className="mt-2 max-h-40 space-y-2 overflow-y-auto">
                  {(selectedMeta?.auditTrail || []).length === 0 ? (
                    <div className="text-[11px] text-slate-400">No audit events recorded.</div>
                  ) : (
                    selectedMeta?.auditTrail.map((event) => (
                      <div key={event.id} className="text-[11px]">
                        <div className="font-semibold text-slate-700">{event.action} · {event.actor}</div>
                        <div className="text-slate-500">{event.details}</div>
                        <div className="font-mono text-[9px] text-slate-400">{formatLabDate(event.timestamp)}</div>
                      </div>
                    ))
                  )}
                </div>
              </div>

              {actionError && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-[11px] font-semibold text-rose-800">
                  {actionError}
                </div>
              )}

              <div className="space-y-3 border-t border-slate-100 pt-3">
                {selectedMeta?.approvalStage === 'preliminary_submitted' && canTechnicalVerify && (
                  <button
                    type="button"
                    onClick={technicalVerify}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-sky-700 px-3 py-2.5 text-xs font-bold text-white hover:bg-sky-800"
                  >
                    <BadgeCheck className="h-4 w-4" /> Technical verification complete
                  </button>
                )}

                {selectedMeta?.approvalStage === 'technically_verified' && canApprove && (
                  <div className="space-y-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3">
                    {unreportedPendingTests.length > 0 && (
                      <div className="rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-[10px] font-semibold text-amber-900">
                        Only tests with ready results will be signed and released now. Pending:{' '}
                        {unreportedPendingTests.map((test) => test.name).join(', ')}. The pending tests remain open and can be released later.
                      </div>
                    )}
                    <label className="block text-[11px] font-semibold text-emerald-900">
                      Approval comment
                      <textarea
                        rows={2}
                        value={approvalNotes}
                        onChange={(event) => setApprovalNotes(event.target.value)}
                        placeholder="Optional clinical comment for the final report…"
                        className="mt-1 w-full rounded-lg border border-emerald-200 bg-white px-3 py-2 text-xs"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={approve}
                      className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-3 py-2.5 text-xs font-bold text-white hover:bg-emerald-800"
                    >
                      <CheckCircle2 className="h-4 w-4" />{' '}
                      {unreportedPendingTests.length > 0
                        ? 'Approve, sign and release ready tests'
                        : 'Approve, sign and release report'}
                    </button>
                  </div>
                )}

                {canApprove && selectedMeta?.approvalStage !== 'returned_for_correction' && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 p-3">
                    <label className="block text-[11px] font-semibold text-amber-900">
                      Return for correction
                      <textarea
                        rows={2}
                        value={returnReason}
                        onChange={(event) => setReturnReason(event.target.value)}
                        placeholder="Reason for returning to the bench…"
                        className="mt-1 w-full rounded-lg border border-amber-200 bg-white px-3 py-2 text-xs"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={returnForCorrection}
                      className="mt-2 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-amber-300 bg-white px-3 py-2 text-[11px] font-bold text-amber-900 hover:bg-amber-100"
                    >
                      <RotateCcw className="h-3.5 w-3.5" /> Return to scientist
                    </button>
                  </div>
                )}

                {hasReleasedLabReport(selectedOrder) && (
                  <button
                    type="button"
                    onClick={() => setPrintOrder(selectedOrder)}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-teal-700 px-3 py-2.5 text-xs font-bold text-white hover:bg-teal-800"
                  >
                    <Printer className="h-4 w-4" /> Print released report
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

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
