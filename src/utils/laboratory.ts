import type { LabOrder, LabOrderStatus, LabPriority, LabResultValue, Patient } from '../types';
import type {
  LisTestDefinition,
  LisTestParameter,
  SpecimenLifecycleStatus,
  ValidationWorkflowStage
} from '../types/laboratory';

export const LAB_STATUS_LABELS: Record<LabOrderStatus, string> = {
  ordered: 'Ordered',
  sample_collected: 'Sample collected',
  in_progress: 'In progress',
  partially_released: 'Partially released',
  verified: 'Verified',
  delivered: 'Delivered',
  cancelled: 'Cancelled'
};

export const LAB_STATUS_STYLES: Record<LabOrderStatus, string> = {
  ordered: 'border-amber-200 bg-amber-50 text-amber-800',
  sample_collected: 'border-sky-200 bg-sky-50 text-sky-800',
  in_progress: 'border-indigo-200 bg-indigo-50 text-indigo-800',
  partially_released: 'border-teal-200 bg-teal-50 text-teal-800',
  verified: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  delivered: 'border-teal-200 bg-teal-50 text-teal-800',
  cancelled: 'border-slate-200 bg-slate-100 text-slate-500'
};

export const LAB_PRIORITY_LABELS: Record<LabPriority, string> = {
  routine: 'Routine',
  urgent: 'Urgent',
  stat: 'STAT'
};

export const LAB_PRIORITY_STYLES: Record<LabPriority, string> = {
  routine: 'border-slate-200 bg-slate-50 text-slate-600',
  urgent: 'border-amber-200 bg-amber-50 text-amber-800',
  stat: 'border-rose-200 bg-rose-50 text-rose-700'
};

export const SPECIMEN_STATUS_LABELS: Record<SpecimenLifecycleStatus, string> = {
  awaiting_collection: 'Awaiting collection',
  collected: 'Collected',
  in_transit: 'In transit',
  received: 'Received',
  accepted: 'Accepted',
  rejected: 'Rejected',
  processing: 'Processing',
  completed: 'Completed',
  stored: 'Stored',
  disposed: 'Disposed'
};

export const SPECIMEN_STATUS_STYLES: Record<SpecimenLifecycleStatus, string> = {
  awaiting_collection: 'border-amber-200 bg-amber-50 text-amber-800',
  collected: 'border-sky-200 bg-sky-50 text-sky-800',
  in_transit: 'border-blue-200 bg-blue-50 text-blue-800',
  received: 'border-indigo-200 bg-indigo-50 text-indigo-800',
  accepted: 'border-teal-200 bg-teal-50 text-teal-800',
  rejected: 'border-rose-200 bg-rose-50 text-rose-700',
  processing: 'border-violet-200 bg-violet-50 text-violet-800',
  completed: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  stored: 'border-slate-200 bg-slate-50 text-slate-600',
  disposed: 'border-slate-200 bg-slate-100 text-slate-500'
};

export const APPROVAL_STAGE_LABELS: Record<ValidationWorkflowStage, string> = {
  draft: 'Draft',
  preliminary_submitted: 'Awaiting validation',
  technically_verified: 'Technically verified',
  partially_released: 'Partially released',
  pathologist_approved: 'Released',
  returned_for_correction: 'Returned for correction',
  amended: 'Amended'
};

export const APPROVAL_STAGE_STYLES: Record<ValidationWorkflowStage, string> = {
  draft: 'border-slate-200 bg-slate-50 text-slate-600',
  preliminary_submitted: 'border-amber-200 bg-amber-50 text-amber-800',
  technically_verified: 'border-sky-200 bg-sky-50 text-sky-800',
  partially_released: 'border-teal-200 bg-teal-50 text-teal-800',
  pathologist_approved: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  returned_for_correction: 'border-rose-200 bg-rose-50 text-rose-700',
  amended: 'border-indigo-200 bg-indigo-50 text-indigo-800'
};

type LabReleaseShape = Pick<LabOrder, 'status' | 'testIds'> & {
  releasedTestIds?: string[] | null;
  results?: Record<string, LabResultValue[]> | null;
};

export const labOrderReleasedTestIds = (order: LabReleaseShape): string[] => {
  const requested = Array.isArray(order.testIds) ? order.testIds.map(String) : [];
  const stored = Array.isArray(order.releasedTestIds)
    ? order.releasedTestIds.map(String).filter((id) => requested.includes(id))
    : [];
  if (stored.length > 0) return stored;
  if (order.status === 'verified' || order.status === 'delivered') return requested;
  return [];
};

export const labOrderPendingTestIds = (order: LabReleaseShape): string[] => {
  const released = new Set(labOrderReleasedTestIds(order));
  return (Array.isArray(order.testIds) ? order.testIds : []).filter((id) => !released.has(id));
};

export const hasReleasedLabReport = (order: LabReleaseShape): boolean =>
  order.status === 'verified' ||
  order.status === 'delivered' ||
  labOrderReleasedTestIds(order).length > 0;

export const hasPendingLabTests = (order: LabReleaseShape): boolean =>
  order.status !== 'cancelled' &&
  order.status !== 'verified' &&
  order.status !== 'delivered' &&
  labOrderPendingTestIds(order).length > 0;

export const isLabTestReleased = (order: LabReleaseShape, testId: string): boolean =>
  labOrderReleasedTestIds(order).includes(testId);

export const hasLabTestResults = (order: LabReleaseShape, testId: string): boolean => {
  const values = order.results?.[testId];
  return Array.isArray(values) && values.length > 0;
};

export const releasedLabResults = (
  order: LabReleaseShape
): Record<string, LabResultValue[]> => {
  const results = order.results || {};
  if (order.status === 'verified' || order.status === 'delivered') return results;
  const released = new Set(labOrderReleasedTestIds(order));
  if (released.size === 0) return results;
  return Object.fromEntries(Object.entries(results).filter(([testId]) => released.has(testId)));
};

export const releasedLabTestNames = (order: LabReleaseShape & { testNames?: string[] }): string[] => {
  const released = new Set(labOrderReleasedTestIds(order));
  return (order.testNames || []).filter((_, index) => released.has(order.testIds[index]));
};

export const pendingLabTestNames = (order: LabReleaseShape & { testNames?: string[] }): string[] => {
  const released = new Set(labOrderReleasedTestIds(order));
  return (order.testNames || []).filter((_, index) => !released.has(order.testIds[index]));
};

export const fullPatientName = (patient?: Patient | null): string =>
  patient ? [patient.firstName, patient.middleName, patient.lastName].filter(Boolean).join(' ') : 'Unknown patient';

export const formatLabDate = (value?: string | null): string =>
  value ? new Date(value).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : '—';

export const formatLabShortDate = (value?: string | null): string =>
  value ? new Date(value).toLocaleDateString([], { dateStyle: 'medium' }) : '—';

export const testsForOrder = (
  order: LabOrder,
  catalogue: LisTestDefinition[]
): LisTestDefinition[] => {
  const resolved: LisTestDefinition[] = [];
  const visited = new Set<string>();
  const visit = (testId: string) => {
    if (visited.has(testId)) return;
    visited.add(testId);
    const test = catalogue.find((item) => item.id === testId);
    if (!test) return;
    if (test.isPanel && test.includedTestIds?.length) {
      test.includedTestIds.forEach(visit);
      return;
    }
    resolved.push(test);
  };
  order.testIds.forEach(visit);
  return resolved;
};

export const parameterRangeForPatient = (
  parameter: LisTestParameter,
  patient?: Patient | null
): { min: number; max: number; criticalLow?: number; criticalHigh?: number; label: string } => {
  const age = Number(patient?.age ?? 0);
  const sex = patient?.gender === 'Male' || patient?.gender === 'Female' ? patient.gender : 'Any';
  const range = parameter.ageSexRanges?.find(
    (item) =>
      age >= item.minAgeYears &&
      age <= item.maxAgeYears &&
      (item.sex === 'Any' || item.sex === sex)
  );
  if (range) {
    return {
      min: range.normalMin,
      max: range.normalMax,
      criticalLow: range.criticalLow ?? parameter.criticalLow,
      criticalHigh: range.criticalHigh ?? parameter.criticalHigh,
      label: `${range.label}: ${range.normalMin}–${range.normalMax} ${parameter.unit}`.trim()
    };
  }
  return {
    min: parameter.normalMin,
    max: parameter.normalMax,
    criticalLow: parameter.criticalLow,
    criticalHigh: parameter.criticalHigh,
    label:
      parameter.normalText ||
      `${parameter.normalMin}–${parameter.normalMax}${parameter.unit ? ` ${parameter.unit}` : ''}`.trim()
  };
};

export const evaluateLabParameter = (
  parameter: LisTestParameter,
  rawValue: string,
  patient?: Patient | null
): LabResultValue => {
  const range = parameterRangeForPatient(parameter, patient);
  const numericValue = parameter.inputType === 'numeric' ? Number(rawValue) : NaN;
  let flag: LabResultValue['flag'] = 'normal';

  if (parameter.inputType === 'numeric' && rawValue.trim() !== '' && Number.isFinite(numericValue)) {
    if (range.criticalLow !== undefined && numericValue <= range.criticalLow) {
      flag = 'critical';
    } else if (range.criticalHigh !== undefined && numericValue >= range.criticalHigh) {
      flag = 'critical';
    } else if (numericValue < range.min) {
      flag = 'low';
    } else if (numericValue > range.max) {
      flag = 'high';
    }
  }

  return {
    parameterId: parameter.id,
    parameterName: parameter.name,
    value:
      parameter.inputType === 'numeric' && rawValue.trim() !== '' && Number.isFinite(numericValue)
        ? numericValue
        : rawValue,
    unit: parameter.unit,
    normalRangeText: range.label,
    flag
  };
};

export const flagStyle = (flag: LabResultValue['flag']): string => {
  if (flag === 'critical') return 'border-rose-300 bg-rose-50 text-rose-800';
  if (flag === 'high') return 'border-amber-200 bg-amber-50 text-amber-800';
  if (flag === 'low') return 'border-sky-200 bg-sky-50 text-sky-800';
  return 'border-slate-200 bg-white text-slate-700';
};
