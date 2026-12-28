import crypto from 'node:crypto';
import { and, desc, eq, gte, ilike, inArray, lte, ne, or, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  auditLogs,
  deletedRecords,
  invoices,
  labOrders,
  notifications,
  patients,
  paymentEvents,
  physicianReferrals,
  radiologyOrders,
  users
} from '../db/schema.ts';
import { postInvoiceRestored, postPaymentRestored } from './accounting.ts';

export type DeletedRecordRow = typeof deletedRecords.$inferSelect;

export async function archiveDeletedRecord(params: {
  tenantId: string;
  recordType: string;
  recordId: string;
  label: string;
  reason?: string | null;
  deletedBy: string;
  payload: Record<string, unknown>;
  related?: Record<string, unknown> | null;
}): Promise<string> {
  const id = `del-${crypto.randomUUID()}`;
  await db.insert(deletedRecords).values({
    id,
    tenantId: params.tenantId,
    recordType: params.recordType,
    recordId: params.recordId,
    label: params.label,
    reason: params.reason?.trim() || null,
    deletedBy: params.deletedBy,
    deletedAt: new Date().toISOString(),
    payload: params.payload,
    related: params.related || null,
    restoredAt: null,
    restoredBy: null,
    restoreStatus: 'available'
  });
  return id;
}

export async function listDeletedRecords(params: {
  tenantId?: string;
  recordType?: string;
  search?: string;
  status?: string;
  dateFrom?: string;
  dateTo?: string;
  limit?: number;
  offset?: number;
}): Promise<{ records: DeletedRecordRow[]; total: number }> {
  const conditions = [];
  if (params.tenantId) conditions.push(eq(deletedRecords.tenantId, params.tenantId));
  if (params.recordType) conditions.push(eq(deletedRecords.recordType, params.recordType));
  if (params.status) conditions.push(eq(deletedRecords.restoreStatus, params.status));
  if (params.dateFrom) {
    conditions.push(gte(deletedRecords.deletedAt, `${params.dateFrom}T00:00:00.000Z`));
  }
  if (params.dateTo) {
    conditions.push(lte(deletedRecords.deletedAt, `${params.dateTo}T23:59:59.999Z`));
  }
  if (params.search) {
    const term = `%${params.search}%`;
    const clause = or(
      ilike(deletedRecords.label, term),
      ilike(deletedRecords.recordId, term),
      ilike(deletedRecords.deletedBy, term),
      ilike(deletedRecords.reason, term)
    );
    if (clause) conditions.push(clause);
  }
  const where = conditions.length ? and(...conditions) : sql`true`;
  const limit = Math.min(500, Math.max(1, params.limit || 100));
  const offset = Math.max(0, params.offset || 0);
  const [records, countRows] = await Promise.all([
    db
      .select()
      .from(deletedRecords)
      .where(where)
      .orderBy(desc(deletedRecords.deletedAt))
      .limit(limit)
      .offset(offset),
    db.select({ count: sql<number>`count(*)::int` }).from(deletedRecords).where(where)
  ]);
  return { records, total: Number(countRows[0]?.count || 0) };
}

export async function restoreDeletedRecord(params: {
  id: string;
  tenantId: string;
  restoredBy: string;
}): Promise<{ ok: boolean; message: string; recordType?: string; label?: string }> {
  const rows = await db
    .select()
    .from(deletedRecords)
    .where(
      and(
        eq(deletedRecords.id, params.id),
        eq(deletedRecords.tenantId, params.tenantId)
      )
    )
    .limit(1);
  const archived = rows[0];
  if (!archived) return { ok: false, message: 'Deleted record not found.' };
  if (archived.restoreStatus === 'restored') {
    return { ok: false, message: 'This record has already been restored.' };
  }

  const payload = archived.payload;
  const related = (archived.related || {}) as Record<string, unknown>;
  const now = new Date().toISOString();

  switch (archived.recordType) {
    case 'patient': {
      await db
        .insert(patients)
        .values(payload as typeof patients.$inferInsert)
        .onConflictDoNothing();
      const portalUser = related.portalUser as Record<string, unknown> | undefined;
      if (portalUser) {
        await db
          .insert(users)
          .values(portalUser as typeof users.$inferInsert)
          .onConflictDoNothing();
      }
      break;
    }
    case 'radiology_order': {
      await db
        .insert(radiologyOrders)
        .values(payload as typeof radiologyOrders.$inferInsert)
        .onConflictDoNothing();
      break;
    }
    case 'lab_order': {
      await db
        .insert(labOrders)
        .values(payload as typeof labOrders.$inferInsert)
        .onConflictDoNothing();
      break;
    }
    case 'invoice': {
      await db
        .insert(invoices)
        .values(payload as typeof invoices.$inferInsert)
        .onConflictDoNothing();
      const events = Array.isArray(related.paymentEvents)
        ? (related.paymentEvents as Array<Record<string, unknown>>)
        : [];
      for (const event of events) {
        const eventId = String(event.id || '');
        if (!eventId) continue;
        await db
          .update(paymentEvents)
          .set({
            status: String(event.status || 'succeeded'),
            metadata: (event.metadata || null) as never
          })
          .where(eq(paymentEvents.id, eventId));
      }
      const linkedLabOrders = Array.isArray(related.labOrders)
        ? (related.labOrders as Array<Record<string, unknown>>)
        : [];
      for (const order of linkedLabOrders) {
        await db
          .insert(labOrders)
          .values(order as typeof labOrders.$inferInsert)
          .onConflictDoNothing();
      }
      const linkedRadiologyOrders = Array.isArray(related.radiologyOrders)
        ? (related.radiologyOrders as Array<Record<string, unknown>>)
        : [];
      for (const order of linkedRadiologyOrders) {
        await db
          .insert(radiologyOrders)
          .values(order as typeof radiologyOrders.$inferInsert)
          .onConflictDoNothing();
      }
      const referralLinks = Array.isArray(related.referralLinks)
        ? (related.referralLinks as Array<Record<string, unknown>>)
        : [];
      for (const link of referralLinks) {
        const referralId = String(link.id || '');
        if (!referralId) continue;
        await db
          .update(physicianReferrals)
          .set({
            invoiceId: link.invoiceId ? String(link.invoiceId) : null,
            labOrderId: link.labOrderId ? String(link.labOrderId) : null,
            radiologyOrderId: link.radiologyOrderId ? String(link.radiologyOrderId) : null
          })
          .where(eq(physicianReferrals.id, referralId));
      }
      const invoiceRecord = payload as typeof invoices.$inferInsert;
      await postInvoiceRestored({
        tenantId: archived.tenantId,
        invoiceId: invoiceRecord.id,
        invoiceNumber: invoiceRecord.invoiceNumber,
        total: Number(invoiceRecord.total || 0),
        subtotal: Number(invoiceRecord.subtotal || 0),
        discount: Number(invoiceRecord.discount || 0),
        tax: Number(invoiceRecord.tax || 0),
        restoredBy: params.restoredBy,
        entryDate: now.slice(0, 10)
      });
      const receipts = Array.isArray(invoiceRecord.payments) ? invoiceRecord.payments : [];
      for (const receipt of receipts) {
        await postPaymentRestored({
          tenantId: archived.tenantId,
          receiptId: receipt.id,
          receiptNumber: receipt.receiptNumber,
          invoiceNumber: invoiceRecord.invoiceNumber,
          amount: Number(receipt.amount || 0),
          method: String(receipt.method || 'cash'),
          restoredBy: params.restoredBy,
          entryDate: now.slice(0, 10)
        });
      }
      break;
    }
    case 'receipt': {
      const invoiceId = String(related.invoiceId || '');
      const invoiceRows = invoiceId
        ? await db.select().from(invoices).where(eq(invoices.id, invoiceId)).limit(1)
        : [];
      const invoice = invoiceRows[0];
      if (!invoice) {
        return {
          ok: false,
          message: 'The invoice for this receipt no longer exists. Restore the invoice first.'
        };
      }
      const receipt = payload as {
        id: string;
        receiptNumber: string;
        amount: number;
        method: string;
        [key: string]: unknown;
      };
      const payments = invoice.payments || [];
      if (payments.some((payment) => payment.id === receipt.id)) {
        return { ok: false, message: 'This receipt is already present on the invoice.' };
      }
      const nextPayments = [...payments, receipt as unknown as (typeof payments)[number]];
      const amountPaid = Number(
        nextPayments.reduce((sum, payment) => sum + Number(payment.amount || 0), 0).toFixed(2)
      );
      const balance = Number(Math.max(0, invoice.total - amountPaid).toFixed(2));
      const status = balance <= 0.01 ? 'paid' : amountPaid > 0 ? 'partial' : 'unpaid';
      await db
        .update(invoices)
        .set({ payments: nextPayments, amountPaid, balance, status })
        .where(eq(invoices.id, invoice.id));
      const eventId = String(related.paymentEventId || '');
      if (eventId) {
        await db
          .update(paymentEvents)
          .set({ status: String(related.paymentEventStatus || 'succeeded') })
          .where(eq(paymentEvents.id, eventId));
      }
      await postPaymentRestored({
        tenantId: archived.tenantId,
        receiptId: receipt.id,
        receiptNumber: receipt.receiptNumber,
        invoiceNumber: invoice.invoiceNumber,
        amount: Number(receipt.amount || 0),
        method: String(receipt.method || 'cash'),
        restoredBy: params.restoredBy,
        entryDate: now.slice(0, 10)
      });
      break;
    }
    case 'referral': {
      await db
        .insert(physicianReferrals)
        .values(payload as typeof physicianReferrals.$inferInsert)
        .onConflictDoNothing();
      break;
    }
    default:
      return { ok: false, message: `Restore is not supported for ${archived.recordType}.` };
  }

  await db
    .update(deletedRecords)
    .set({
      restoredAt: now,
      restoredBy: params.restoredBy,
      restoreStatus: 'restored'
    })
    .where(eq(deletedRecords.id, archived.id));

  await db.insert(auditLogs).values({
    id: `log-restore-${crypto.randomUUID()}`,
    tenantId: archived.tenantId,
    userName: params.restoredBy,
    role: 'Platform Super Administrator',
    module: 'Recycle Bin',
    action: 'Deleted Record Restored',
    details: `${archived.recordType} ${archived.label} (${archived.recordId}) restored from the recycle bin.`,
    timestamp: now
  });

  return {
    ok: true,
    message:
      archived.recordType === 'invoice' || archived.recordType === 'referral'
        ? 'Record restored. Finance should review the ledger and commission state for this record.'
        : 'Record restored.',
    recordType: archived.recordType,
    label: archived.label
  };
}

export async function recordDeletionGuardrail(params: {
  tenantId: string;
  actorName: string;
  actorRole: string;
  recordLabel: string;
}): Promise<void> {
  const since = new Date(Date.now() - 10 * 60 * 1000).toISOString();
  const rows = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(auditLogs)
    .where(
      and(
        eq(auditLogs.tenantId, params.tenantId),
        eq(auditLogs.userName, params.actorName),
        gte(auditLogs.timestamp, since),
        or(
          ilike(auditLogs.action, '%delet%'),
          ilike(auditLogs.action, '%remove%'),
          ilike(auditLogs.action, '%purge%')
        )
      )
    );
  const count = Number(rows[0]?.count || 0);
  if (count < 5) return;

  const now = new Date().toISOString();
  const superAdmins = await db
    .select({ id: users.id, name: users.name })
    .from(users)
    .where(and(eq(users.role, 'super_admin'), eq(users.status, 'active')));
  for (const admin of superAdmins) {
    await db.insert(notifications).values({
      id: `notif-mass-delete-${crypto.randomUUID()}`,
      tenantId: params.tenantId,
      type: 'system',
      recipient: admin.name,
      title: 'Mass deletion alert',
      message: `${params.actorName} (${params.actorRole}) has performed ${count} destructive actions in 10 minutes. Latest: ${params.recordLabel}.`,
      timestamp: now,
      status: 'queued'
    });
  }
  await db.insert(auditLogs).values({
    id: `log-mass-delete-${crypto.randomUUID()}`,
    tenantId: params.tenantId,
    userName: 'Deletion guardrail',
    role: 'System',
    module: 'Security & Audit',
    action: 'Mass Deletion Alert',
    details: `${params.actorName} performed ${count} destructive actions within 10 minutes. Latest record: ${params.recordLabel}.`,
    timestamp: now
  });
}
