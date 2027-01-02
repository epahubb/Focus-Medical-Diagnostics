import type { RadiologyOrder } from '../types';

/**
 * A combined report groups all radiology procedures billed on the same visit/invoice
 * for the same patient. Orders without an invoice stay single-study reports.
 */
export function getRadiologyReportGroupOrders(
  orders: RadiologyOrder[],
  root: RadiologyOrder | null | undefined
): RadiologyOrder[] {
  if (!root) return [];
  if (!root.invoiceId) return [root];
  return orders
    .filter(
      (order) =>
        order.tenantId === root.tenantId &&
        order.patientId === root.patientId &&
        order.invoiceId === root.invoiceId
    )
    .sort((a, b) => {
      const aTime = new Date(a.createdAt).getTime();
      const bTime = new Date(b.createdAt).getTime();
      if (Number.isFinite(aTime) && Number.isFinite(bTime) && aTime !== bTime) {
        return aTime - bTime;
      }
      return a.id.localeCompare(b.id);
    });
}

export function isCombinedRadiologyReport(
  orders: RadiologyOrder[],
  root: RadiologyOrder | null | undefined
): boolean {
  return getRadiologyReportGroupOrders(orders, root).length > 1;
}

export function getPrimaryReportOrder(group: RadiologyOrder[]): RadiologyOrder | null {
  return group[0] || null;
}
