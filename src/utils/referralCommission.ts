import type { Invoice, PhysicianReferral } from '../types';

export type ReferralCommissionDisplayStatus = 'processing' | 'earned' | 'paid';

/**
 * A referral commission is only earned once its invoice has been created.
 * Referrals without a linked invoice remain in processing, even if an older
 * record was stored with an "earned" status.
 */
export function hasReferralInvoice(
  referral: Pick<PhysicianReferral, 'invoiceId'>,
  invoices: Array<Pick<Invoice, 'id'>>
): boolean {
  if (!referral.invoiceId) return false;
  return invoices.some((invoice) => invoice.id === referral.invoiceId);
}

export function resolveReferralCommissionStatus(
  referral: Pick<PhysicianReferral, 'invoiceId' | 'commissionStatus'>,
  invoices: Array<Pick<Invoice, 'id'>>
): ReferralCommissionDisplayStatus {
  if (referral.commissionStatus === 'paid') return 'paid';
  if (!hasReferralInvoice(referral, invoices)) return 'processing';
  if (referral.commissionStatus === 'earned') return 'earned';
  return 'processing';
}

/**
 * Counts the billable procedure lines attached to a referral. Falls back to
 * the comma-separated service summary when no commission breakdown exists.
 */
export function countReferralProcedures(
  referral: Pick<PhysicianReferral, 'serviceSummary' | 'commissionBreakdown'>
): number {
  if (referral.commissionBreakdown?.length) return referral.commissionBreakdown.length;
  const summaryParts = (referral.serviceSummary || '')
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
  return Math.max(1, summaryParts.length);
}
