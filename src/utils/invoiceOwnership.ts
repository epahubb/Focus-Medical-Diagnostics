import type { Invoice } from '../types';

/**
 * Receptionists work in personal desks. A receptionist may only see invoices
 * they created themselves. Invoices issued before creator tracking was added
 * have no creator recorded; those are already scoped to the receptionist's
 * desk by the API, so they remain visible to avoid hiding historical work.
 */
export function invoiceCreatedByUser(
  invoice: Pick<Invoice, 'createdByUserId'>,
  userId?: string | null
): boolean {
  if (!userId) return false;
  if (!invoice.createdByUserId) return true;
  return invoice.createdByUserId === userId;
}
