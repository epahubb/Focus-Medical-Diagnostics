import type { RadiologyOrder, RadiologyReportingStatus } from '../types';

export const REPORTING_STATUS_LABELS: Record<RadiologyReportingStatus, string> = {
  awaiting_images: 'Awaiting Images',
  ready_to_report: 'Ready to Report',
  draft: 'Draft',
  pending_verification: 'Pending Verification',
  signed: 'Signed',
  released: 'Released',
  addendum: 'Addendum'
};

export const REPORTING_STATUS_STYLES: Record<RadiologyReportingStatus, string> = {
  awaiting_images: 'border-slate-200 bg-slate-100 text-slate-600',
  ready_to_report: 'border-sky-200 bg-sky-50 text-sky-700',
  draft: 'border-amber-200 bg-amber-50 text-amber-800',
  pending_verification: 'border-violet-200 bg-violet-50 text-violet-700',
  signed: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  released: 'border-teal-200 bg-teal-50 text-teal-700',
  addendum: 'border-orange-200 bg-orange-50 text-orange-800'
};

/**
 * Resolve the reporting state from the persisted workflow fields. Older
 * records have no reportStatus, so the same rules are derived from acquisition,
 * verification and version history.
 */
export function getReportingStatus(order: RadiologyOrder): RadiologyReportingStatus {
  if (order.reportStatus) return order.reportStatus;
  const versions = order.reportVersions || [];
  const lastVersion = versions.length > 0 ? versions[versions.length - 1] : undefined;
  if (order.status === 'verified') {
    if (order.releasedAt) return 'released';
    if (lastVersion?.status === 'amended' || order.lastAmendedAt) return 'addendum';
    return 'signed';
  }
  if (order.status === 'reported') {
    if (lastVersion?.status === 'pending_verification') return 'pending_verification';
    return 'draft';
  }
  const hasImages =
    Boolean(order.acquiredAt) ||
    order.status === 'acquired' ||
    (Array.isArray(order.dicomSeries) && order.dicomSeries.length > 0);
  return hasImages ? 'ready_to_report' : 'awaiting_images';
}

export function isReportFinal(status: RadiologyReportingStatus): boolean {
  return status === 'signed' || status === 'released' || status === 'addendum';
}

/** Actual readiness timestamp used for the interpretation waiting time. */
export function studyReadyAt(order: RadiologyOrder): string | null {
  return order.acquiredAt || (order.status === 'acquired' ? order.scheduledDate : null);
}

export function waitingSince(order: RadiologyOrder, now = Date.now()): number | null {
  const readyAt = studyReadyAt(order);
  if (!readyAt) return null;
  const started = new Date(readyAt).getTime();
  if (!Number.isFinite(started)) return null;
  return Math.max(0, now - started);
}

export function formatElapsed(ms: number | null): string {
  if (ms === null) return '—';
  const minutes = Math.floor(ms / 60_000);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  const remainingMinutes = minutes % 60;
  if (hours < 24) return `${hours}h ${remainingMinutes}m`;
  const days = Math.floor(hours / 24);
  return `${days}d ${hours % 24}h`;
}

export const PRIORITY_ORDER: Record<RadiologyOrder['priority'], number> = {
  stat: 0,
  urgent: 1,
  routine: 2
};

export function reportActionLabel(status: RadiologyReportingStatus): string {
  switch (status) {
    case 'awaiting_images':
      return 'Awaiting Images';
    case 'ready_to_report':
      return 'Start Report';
    case 'draft':
      return 'Continue Draft';
    case 'pending_verification':
      return 'Verify Report';
    case 'signed':
      return 'View Signed Report';
    case 'released':
      return 'View Released Report';
    case 'addendum':
      return 'View Addendum';
  }
}

export function reportActionEnabled(status: RadiologyReportingStatus): boolean {
  return status !== 'awaiting_images';
}
