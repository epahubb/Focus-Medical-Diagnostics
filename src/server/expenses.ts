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
import type { ExpenseRecord, JournalLineInput } from '../types/accounting.ts';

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
  const accountCode =
    params.accountCode?.trim() || EXPENSE_CATEGORY_ACCOUNTS[category] || '5900';

  const accounts = await ensureLedgerAccounts(params.tenantId);
  const account = accounts.get(accountCode);
  if (!account) throw new Error(`Expense account ${accountCode} does not exist.`);
  if (account.type !== 'expense') {
    throw new Error(`Account ${accountCode} is not an expense account.`);
  }
  if (!account.active) throw new Error(`Expense account ${accountCode} is inactive.`);

  const method = params.paymentMethod.trim() || 'cash';
  const creditAccount = method === 'non_cash' ? '1510' : paymentAccount(method);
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
  const netAmount = round(amount - taxAmount);
  const lines: JournalLineInput[] = [
    {
      accountCode,
      debit: netAmount,
      memo: `${category} expense`
    },
    ...(taxAmount > 0
      ? [{ accountCode: '1310', debit: taxAmount, memo: 'Input tax recoverable' }]
      : []),
    {
      accountCode: creditAccount,
      credit: amount,
      memo: `Expense paid via ${method.replace(/_/g, ' ')}`
    }
  ].filter((line) => (line.debit || 0) !== 0 || (line.credit || 0) !== 0);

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
      paymentMethod: method
    },
    lines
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
    status: 'posted',
    journalEntryId: journal.id,
    reversalJournalEntryId: null,
    createdBy: params.createdBy,
    createdAt: now,
    updatedAt: now
  };
  await db.insert(expenseRecords).values(record);
  return record;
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
  return {
    ...record,
    status: 'reversed',
    reversalJournalEntryId: reversal.id,
    updatedAt: now
  };
}

export async function listExpenseRecords(
  tenantId: string,
  from: string,
  to: string
): Promise<ExpenseRecord[]> {
  return (await db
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
}
