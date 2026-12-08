import crypto from 'node:crypto';
import { and, desc, eq, gte, lte } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { expenseRecords } from '../db/schema.ts';
import {
  ensureLedgerAccounts,
  paymentAccount,
  postJournalEntry,
  reverseJournalEntry
} from './accounting.ts';
import { createSignedDownloadToken } from './storage.ts';
import type {
  ExpenseBreakdown,
  ExpenseBreakdownRow,
  ExpenseRecord,
  JournalLineInput
} from '../types/accounting.ts';

export const EXPENSE_CATEGORY_ACCOUNTS: Record<string, string> = {
  'Rent and Utilities': '5220',
  'Medical and Surgical Supplies': '5110',
  'Laboratory Reagents and Consumables': '5120',
  'Repairs and Maintenance': '5230',
  'Marketing and Business Development': '5240',
  'Professional Fees': '5250',
  Insurance: '5260',
  'Training and Development': '5270',
  'Travel and Transport': '5280',
  'Software and Subscriptions': '5290',
  'Payment Gateway Fees': '5300',
  'Bank Charges': '5310',
  Depreciation: '5320',
  'Bad Debt': '5330',
  Payroll: '5210',
  'Other Operating Expenses': '5900',
  'Interest and Finance Charges': '6000'
};

const round = (value: number) => Number((Number(value) || 0).toFixed(2));

function expenseNumberFor(year: number, count: number) {
  return `EXP-${year}-${String(count + 1).padStart(6, '0')}`;
}

function attachmentUrlFor(record: ExpenseRecord): string | null {
  if (!record.attachmentId) return null;
  const token = createSignedDownloadToken(record.attachmentId, record.tenantId);
  return `/api/documents/${encodeURIComponent(record.attachmentId)}?token=${encodeURIComponent(token)}`;
}

function withAttachment(record: ExpenseRecord): ExpenseRecord {
  return { ...record, attachmentUrl: attachmentUrlFor(record) };
}

async function resolveExpenseAccount(tenantId: string, category: string, accountCode?: string) {
  const resolvedCode = accountCode?.trim() || EXPENSE_CATEGORY_ACCOUNTS[category] || '5900';
  const accounts = await ensureLedgerAccounts(tenantId);
  const account = accounts.get(resolvedCode);
  if (!account) throw new Error(`Expense account ${resolvedCode} does not exist.`);
  if (account.type !== 'expense') {
    throw new Error(`Account ${resolvedCode} is not an expense account.`);
  }
  if (!account.active) throw new Error(`Expense account ${resolvedCode} is inactive.`);
  return resolvedCode;
}

function buildExpenseLines(params: {
  category: string;
  accountCode: string;
  amount: number;
  taxAmount: number;
  paymentMethod: string;
}): JournalLineInput[] {
  const netAmount = round(params.amount - params.taxAmount);
  const creditAccount =
    params.paymentMethod === 'non_cash' ? '1510' : paymentAccount(params.paymentMethod);
  return [
    { accountCode: params.accountCode, debit: netAmount, memo: `${params.category} expense` },
    ...(params.taxAmount > 0
      ? [{ accountCode: '1310', debit: params.taxAmount, memo: 'Input tax recoverable' }]
      : []),
    {
      accountCode: creditAccount,
      credit: params.amount,
      memo: `Expense paid via ${params.paymentMethod.replace(/_/g, ' ')}`
    }
  ].filter((line) => (line.debit || 0) !== 0 || (line.credit || 0) !== 0);
}

export async function postExpenseRecord(params: {
  tenantId: string;
  branchId: string;
  expenseDate: string;
  category: string;
  accountCode?: string;
  payee?: string;
  description: string;
  amount: number;
  taxAmount?: number;
  paymentMethod: string;
  reference?: string;
  attachmentId?: string;
  attachmentName?: string;
  createdBy: string;
}): Promise<ExpenseRecord> {
  const amount = round(params.amount);
  const taxAmount = round(Math.max(0, params.taxAmount || 0));
  if (amount <= 0) throw new Error('Expense amount must be greater than zero.');
  if (taxAmount < 0 || taxAmount > amount) {
    throw new Error('Tax included cannot be negative or greater than the total amount.');
  }
  const description = params.description.trim();
  if (!description) throw new Error('Expense description is required.');
  const category = params.category.trim() || 'Other Operating Expenses';
  const accountCode = await resolveExpenseAccount(params.tenantId, category, params.accountCode);
  const method = params.paymentMethod.trim() || 'cash';
  const expenseId = `expense-${crypto.randomUUID()}`;
  const year = Number(params.expenseDate.slice(0, 4));
  const yearRows = await db
    .select({ id: expenseRecords.id })
    .from(expenseRecords)
    .where(
      and(
        eq(expenseRecords.tenantId, params.tenantId),
        gte(expenseRecords.expenseDate, `${year}-01-01`),
        lte(expenseRecords.expenseDate, `${year}-12-31`)
      )
    );
  const expenseNumber = expenseNumberFor(year, yearRows.length);

  const journal = await postJournalEntry({
    tenantId: params.tenantId,
    description: `${expenseNumber} — ${description}`,
    sourceType: 'expense_record',
    sourceId: expenseId,
    sourceModule: 'expenses',
    createdBy: params.createdBy,
    entryDate: params.expenseDate,
    metadata: {
      expenseNumber,
      category,
      payee: params.payee || null,
      paymentMethod: method,
      attachmentId: params.attachmentId || null
    },
    lines: buildExpenseLines({ category, accountCode, amount, taxAmount, paymentMethod: method })
  });
  if (!journal) throw new Error('The expense journal could not be posted.');

  const now = new Date().toISOString();
  const record: ExpenseRecord = {
    id: expenseId,
    tenantId: params.tenantId,
    branchId: params.branchId,
    expenseNumber,
    expenseDate: params.expenseDate,
    category,
    accountCode,
    payee: params.payee?.trim() || null,
    description,
    amount,
    taxAmount,
    paymentMethod: method,
    reference: params.reference?.trim() || null,
    attachmentId: params.attachmentId?.trim() || null,
    attachmentName: params.attachmentName?.trim() || null,
    status: 'posted',
    journalEntryId: journal.id,
    reversalJournalEntryId: null,
    createdBy: params.createdBy,
    createdAt: now,
    updatedAt: now
  };
  const { attachmentUrl: _attachmentUrl, ...storedRecord } = record;
  await db.insert(expenseRecords).values(storedRecord);
  return withAttachment(record);
}

export async function updateExpenseRecord(params: {
  tenantId: string;
  expenseId: string;
  expenseDate: string;
  category: string;
  accountCode?: string;
  payee?: string;
  description: string;
  amount: number;
  taxAmount?: number;
  paymentMethod: string;
  reference?: string;
  attachmentId?: string;
  attachmentName?: string;
  reason: string;
  updatedBy: string;
}): Promise<ExpenseRecord> {
  const rows = await db
    .select()
    .from(expenseRecords)
    .where(
      and(eq(expenseRecords.tenantId, params.tenantId), eq(expenseRecords.id, params.expenseId))
    )
    .limit(1);
  const existing = rows[0] as ExpenseRecord | undefined;
  if (!existing) throw new Error('Expense record not found.');
  if (existing.status === 'reversed') throw new Error('A reversed expense cannot be edited.');
  if (!existing.journalEntryId) throw new Error('The expense has no posted journal to amend.');
  const reason = params.reason.trim();
  if (!reason) throw new Error('Enter a reason for editing this expense.');

  const amount = round(params.amount);
  const taxAmount = round(Math.max(0, params.taxAmount || 0));
  if (amount <= 0) throw new Error('Expense amount must be greater than zero.');
  if (taxAmount < 0 || taxAmount > amount) {
    throw new Error('Tax included cannot be negative or greater than the total amount.');
  }
  const description = params.description.trim();
  if (!description) throw new Error('Expense description is required.');
  const category = params.category.trim() || existing.category;
  const accountCode = await resolveExpenseAccount(params.tenantId, category, params.accountCode);
  const method = params.paymentMethod.trim() || existing.paymentMethod;

  const reversal = await reverseJournalEntry({
    tenantId: params.tenantId,
    entryId: existing.journalEntryId,
    reason: `Expense edited: ${reason}`,
    createdBy: params.updatedBy
  });
  const nextJournal = await postJournalEntry({
    tenantId: params.tenantId,
    description: `${existing.expenseNumber} — ${description} (amended)`,
    sourceType: 'expense_record',
    sourceId: `${existing.id}:edit:${crypto.randomUUID()}`,
    sourceModule: 'expenses',
    createdBy: params.updatedBy,
    entryDate: params.expenseDate,
    metadata: {
      expenseNumber: existing.expenseNumber,
      category,
      amendmentReason: reason,
      originalJournalId: existing.journalEntryId,
      paymentMethod: method
    },
    lines: buildExpenseLines({ category, accountCode, amount, taxAmount, paymentMethod: method })
  });
  if (!nextJournal) throw new Error('The amended expense could not be posted.');

  const now = new Date().toISOString();
  const attachmentId =
    params.attachmentId?.trim() || existing.attachmentId || null;
  const attachmentName =
    params.attachmentName?.trim() || (attachmentId ? existing.attachmentName : null);
  await db
    .update(expenseRecords)
    .set({
      expenseDate: params.expenseDate,
      category,
      accountCode,
      payee: params.payee?.trim() || null,
      description,
      amount,
      taxAmount,
      paymentMethod: method,
      reference: params.reference?.trim() || null,
      attachmentId,
      attachmentName,
      journalEntryId: nextJournal.id,
      reversalJournalEntryId: reversal.id,
      updatedAt: now
    })
    .where(
      and(eq(expenseRecords.tenantId, params.tenantId), eq(expenseRecords.id, params.expenseId))
    );
  return withAttachment({
    ...existing,
    expenseDate: params.expenseDate,
    category,
    accountCode,
    payee: params.payee?.trim() || null,
    description,
    amount,
    taxAmount,
    paymentMethod: method,
    reference: params.reference?.trim() || null,
    attachmentId,
    attachmentName,
    journalEntryId: nextJournal.id,
    reversalJournalEntryId: reversal.id,
    updatedAt: now
  });
}

export async function reverseExpenseRecord(params: {
  tenantId: string;
  expenseId: string;
  reason: string;
  createdBy: string;
}): Promise<ExpenseRecord> {
  const rows = await db
    .select()
    .from(expenseRecords)
    .where(
      and(eq(expenseRecords.tenantId, params.tenantId), eq(expenseRecords.id, params.expenseId))
    )
    .limit(1);
  const record = rows[0] as ExpenseRecord | undefined;
  if (!record) throw new Error('Expense record not found.');
  if (record.status === 'reversed') throw new Error('This expense has already been reversed.');
  if (!record.journalEntryId) throw new Error('The expense has no posted journal to reverse.');
  const reason = params.reason.trim();
  if (!reason) throw new Error('Enter a reason for reversing this expense.');

  const reversal = await reverseJournalEntry({
    tenantId: params.tenantId,
    entryId: record.journalEntryId,
    reason,
    createdBy: params.createdBy
  });
  const now = new Date().toISOString();
  await db
    .update(expenseRecords)
    .set({ status: 'reversed', reversalJournalEntryId: reversal.id, updatedAt: now })
    .where(
      and(eq(expenseRecords.tenantId, params.tenantId), eq(expenseRecords.id, params.expenseId))
    );
  return withAttachment({
    ...record,
    status: 'reversed',
    reversalJournalEntryId: reversal.id,
    updatedAt: now
  });
}

export async function listExpenseRecords(
  tenantId: string,
  from: string,
  to: string
): Promise<ExpenseRecord[]> {
  const rows = (await db
    .select()
    .from(expenseRecords)
    .where(
      and(
        eq(expenseRecords.tenantId, tenantId),
        gte(expenseRecords.expenseDate, from),
        lte(expenseRecords.expenseDate, to)
      )
    )
    .orderBy(desc(expenseRecords.expenseDate), desc(expenseRecords.createdAt))) as ExpenseRecord[];
  return rows.map(withAttachment);
}

export async function getExpenseBreakdown(
  tenantId: string,
  from: string,
  to: string
): Promise<ExpenseBreakdown> {
  const periodRecords = (await listExpenseRecords(tenantId, from, to)).filter(
    (record) => record.status === 'posted'
  );
  const cumulativeRecords = (
    await listExpenseRecords(tenantId, '2000-01-01', to)
  ).filter((record) => record.status === 'posted');
  const periodByCategory = new Map<string, { accountCode: string; amount: number; count: number }>();
  for (const record of periodRecords) {
    const current = periodByCategory.get(record.category) || {
      accountCode: record.accountCode,
      amount: 0,
      count: 0
    };
    current.amount = round(current.amount + record.amount);
    current.count += 1;
    periodByCategory.set(record.category, current);
  }
  const cumulativeByCategory = new Map<string, number>();
  for (const record of cumulativeRecords) {
    cumulativeByCategory.set(
      record.category,
      round((cumulativeByCategory.get(record.category) || 0) + record.amount)
    );
  }
  const total = round(periodRecords.reduce((sum, record) => sum + record.amount, 0));
  const categories: ExpenseBreakdownRow[] = Array.from(periodByCategory.entries())
    .map(([category, value]) => ({
      category,
      accountCode: value.accountCode,
      amount: value.amount,
      count: value.count,
      share: total > 0 ? round((value.amount / total) * 100) : 0,
      cumulative: cumulativeByCategory.get(category) || value.amount
    }))
    .sort((a, b) => b.amount - a.amount);
  return { from, to, total, count: periodRecords.length, categories };
}
