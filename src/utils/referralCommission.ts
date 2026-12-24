import type { Invoice, PhysicianReferral } from '../types';

export type ReferralCommissionDisplayStatus = 'processing' | 'earned' | 'paid';

/**
 * Referred service value is commercially sensitive. It is limited to platform
 * owners, facility administrators and the finance/reception desk; referring
 * clinicians and clinical/technical staff must not see it.
 */
const REFERRED_VALUE_ROLES = new Set([
  'super_admin',
  'org_admin',
  'branch_admin',
  'finance_officer',
  'cashier',
  'receptionist'
]);

export function roleCanViewReferredValue(role: string | undefined | null): boolean {
  return !!role && REFERRED_VALUE_ROLES.has(role);
}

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

export type ReferralInvoiceSettlementView = {
  id: string;
  amountPaid?: number;
  balance?: number;
  payments?: unknown[];
};

/**
 * A referral invoice only counts as settled when it has at least one receipt,
 * a positive amount paid and no outstanding balance.
 */
export function isReferralInvoiceSettled(
  referral: Pick<PhysicianReferral, 'invoiceId'>,
  invoices: ReferralInvoiceSettlementView[]
): boolean {
  if (!referral.invoiceId) return false;
  const invoice = invoices.find((item) => item.id === referral.invoiceId);
  if (!invoice) return false;
  return (
    (invoice.payments?.length || 0) > 0 &&
    Number(invoice.amountPaid || 0) > 0 &&
    Number(invoice.balance || 0) <= 0.01
  );
}

export function resolveReferralCommissionStatus(
  referral: Pick<PhysicianReferral, 'invoiceId' | 'commissionStatus'>,
  invoices: ReferralInvoiceSettlementView[]
): ReferralCommissionDisplayStatus {
  if (referral.commissionStatus === 'paid') return 'paid';
  if (!isReferralInvoiceSettled(referral, invoices)) return 'processing';
  if (referral.commissionStatus === 'earned') return 'earned';
  return 'processing';
}

export interface CommissionSummaryLine {
  status: ReferralCommissionDisplayStatus;
  commission: number;
  createdAt: string;
}

/**
 * Summarises the cards above the physician commission ledger. The date range
 * must be applied here as well as to the table, otherwise the headline figures
 * and the filtered history disagree.
 */
export function summarizeCommissionLines(
  lines: CommissionSummaryLine[],
  dateFrom = '',
  dateTo = ''
): {
  earnedUnpaid: number;
  processingCount: number;
  paid: number;
  lifetimeEarned: number;
  inRange: CommissionSummaryLine[];
} {
  const inRange = lines.filter((line) => {
    const lineDate = line.createdAt.slice(0, 10);
    if (dateFrom && lineDate < dateFrom) return false;
    if (dateTo && lineDate > dateTo) return false;
    return true;
  });
  const earnedUnpaid = inRange
    .filter((line) => line.status === 'earned')
    .reduce((sum, line) => sum + line.commission, 0);
  const paid = inRange
    .filter((line) => line.status === 'paid')
    .reduce((sum, line) => sum + line.commission, 0);
  return {
    earnedUnpaid,
    processingCount: inRange.filter((line) => line.status === 'processing').length,
    paid,
    lifetimeEarned: earnedUnpaid + paid,
    inRange
  };
}

/**
 * Counts the billable procedure lines attached to a referral. Falls back to
 * the comma-separated service summary when no commission breakdown exists.
 */
export function countReferralProcedures(
  referral: Pick<PhysicianReferral, 'serviceSummary' | 'commissionBreakdown'>
): number {
  if (referral.commissionBreakdown?.length) {
    return referral.commissionBreakdown.reduce(
      (sum, line) => sum + Math.max(1, Math.floor(Number(line.quantity) || 1)),
      0
    );
  }
  const summaryParts = (referral.serviceSummary || '')
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
  return Math.max(1, summaryParts.length);
}
