import crypto from 'node:crypto';
import { and, desc, eq, gte, inArray, lte } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  journalEntries,
  journalLines,
  ledgerAccounts
} from '../db/schema.ts';
import type {
  AccountingOverview,
  BalanceSheet,
  FinancialStatementLine,
  JournalEntry,
  JournalLine,
  LedgerAccount,
  LedgerAccountType,
  NormalBalance,
  ProfitAndLoss,
  TrialBalanceRow
} from '../types/accounting.ts';

type AccountSeed = {
  code: string;
  name: string;
  type: LedgerAccountType;
  normalBalance: NormalBalance;
};

export const DEFAULT_LEDGER_ACCOUNTS: AccountSeed[] = [
  { code: '1000', name: 'Cash on Hand', type: 'asset', normalBalance: 'debit' },
  { code: '1010', name: 'Bank / Card / Gateway', type: 'asset', normalBalance: 'debit' },
  { code: '1020', name: 'Mobile Money', type: 'asset', normalBalance: 'debit' },
  { code: '1100', name: 'Accounts Receivable', type: 'asset', normalBalance: 'debit' },
  { code: '1200', name: 'Inventory', type: 'asset', normalBalance: 'debit' },
  { code: '2000', name: 'Accounts Payable', type: 'liability', normalBalance: 'credit' },
  { code: '2100', name: 'Commission Payable', type: 'liability', normalBalance: 'credit' },
  { code: '2110', name: 'Staff Earnings Payable', type: 'liability', normalBalance: 'credit' },
  { code: '2120', name: 'Salaries Payable', type: 'liability', normalBalance: 'credit' },
  { code: '2200', name: 'Tax Payable', type: 'liability', normalBalance: 'credit' },
  { code: '3000', name: 'Owner\'s Equity', type: 'equity', normalBalance: 'credit' },
  { code: '3100', name: 'Retained Earnings', type: 'equity', normalBalance: 'credit' },
  { code: '4000', name: 'Diagnostic Service Revenue', type: 'revenue', normalBalance: 'credit' },
  { code: '4010', name: 'Pharmacy Revenue', type: 'revenue', normalBalance: 'credit' },
  { code: '4900', name: 'Other Income', type: 'revenue', normalBalance: 'credit' },
  { code: '5000', name: 'Physician Commission Expense', type: 'expense', normalBalance: 'debit' },
  { code: '5100', name: 'Staff Procedure Cost', type: 'expense', normalBalance: 'debit' },
  { code: '5200', name: 'Operating Expenses', type: 'expense', normalBalance: 'debit' },
  { code: '5210', name: 'Salaries & Wages Expense', type: 'expense', normalBalance: 'debit' },
  { code: '5300', name: 'Payment Gateway Fees', type: 'expense', normalBalance: 'debit' }
];

const CODE_BY_ROLE: Record<string, string> = {
  cash: '1000',
  momo_mtn: '1020',
  momo_telecel: '1020',
  bank_transfer: '1010',
  paystack: '1010',
  card: '1010',
  ussd: '1010',
  insurance: '1010'
};

const round = (value: number) => Number(value.toFixed(2));

export type JournalLineInput = {
  accountCode: string;
  debit?: number;
  credit?: number;
  memo?: string;
};

function assertBalanced(lines: JournalLineInput[]) {
  const debit = round(lines.reduce((sum, line) => sum + (line.debit || 0), 0));
  const credit = round(lines.reduce((sum, line) => sum + (line.credit || 0), 0));
  if (Math.abs(debit - credit) > 0.01) {
    throw new Error(`Journal entry is not balanced (debit ${debit}, credit ${credit}).`);
  }
}

export async function ensureLedgerAccounts(tenantId: string): Promise<Map<string, LedgerAccount>> {
  const existing = await db
    .select()
    .from(ledgerAccounts)
    .where(eq(ledgerAccounts.tenantId, tenantId));
  const byCode = new Map(existing.map((account) => [account.code, account as LedgerAccount]));
  const missing = DEFAULT_LEDGER_ACCOUNTS.filter((account) => !byCode.has(account.code));
  if (missing.length === 0) return byCode;

  const now = new Date().toISOString();
  await db
    .insert(ledgerAccounts)
    .values(
      missing.map((account) => ({
        id: `acct-${crypto.randomUUID()}`,
        tenantId,
        code: account.code,
        name: account.name,
        type: account.type,
        normalBalance: account.normalBalance,
        active: true,
        createdAt: now
      }))
    )
    .onConflictDoNothing();

  const refreshed = await db
    .select()
    .from(ledgerAccounts)
    .where(eq(ledgerAccounts.tenantId, tenantId));
  return new Map(refreshed.map((account) => [account.code, account as LedgerAccount]));
}

export async function postJournalEntry(params: {
  tenantId: string;
  description: string;
  sourceType: string;
  sourceId?: string | null;
  createdBy: string;
  entryDate?: string;
  lines: JournalLineInput[];
}): Promise<JournalEntry | null> {
  const lines = params.lines.filter((line) => (line.debit || 0) !== 0 || (line.credit || 0) !== 0);
  if (lines.length < 2) return null;
  assertBalanced(lines);

  if (params.sourceId) {
    const existing = await db
      .select({ id: journalEntries.id })
      .from(journalEntries)
      .where(
        and(
          eq(journalEntries.tenantId, params.tenantId),
          eq(journalEntries.sourceType, params.sourceType),
          eq(journalEntries.sourceId, params.sourceId)
        )
      )
      .limit(1);
    if (existing[0]) return null;
  }

  const accounts = await ensureLedgerAccounts(params.tenantId);
  const now = new Date().toISOString();
  const entryDate = (params.entryDate || now).slice(0, 10);
  const journalId = `je-${crypto.randomUUID()}`;
  const entry: JournalEntry = {
    id: journalId,
    tenantId: params.tenantId,
    entryNumber: `JE-${new Date().getFullYear()}-${crypto.randomInt(100000, 999999)}`,
    entryDate,
    description: params.description,
    sourceType: params.sourceType,
    sourceId: params.sourceId || null,
    createdBy: params.createdBy,
    createdAt: now,
    lines: []
  };

  const lineRows: JournalLine[] = lines.map((line, index) => {
    const account = accounts.get(line.accountCode);
    if (!account) throw new Error(`Unknown ledger account ${line.accountCode}.`);
    return {
      id: `jl-${crypto.randomUUID()}-${index}`,
      tenantId: params.tenantId,
      journalId,
      accountId: account.id,
      accountCode: account.code,
      accountName: account.name,
      debit: round(line.debit || 0),
      credit: round(line.credit || 0),
      memo: line.memo || null
    };
  });

  await db.transaction(async (tx) => {
    await tx.insert(journalEntries).values({
      id: entry.id,
      tenantId: entry.tenantId,
      entryNumber: entry.entryNumber,
      entryDate: entry.entryDate,
      description: entry.description,
      sourceType: entry.sourceType,
      sourceId: entry.sourceId,
      createdBy: entry.createdBy,
      createdAt: entry.createdAt,
      reversalOf: entry.reversalOf || null
    });
    await tx.insert(journalLines).values(
      lineRows.map((line) => ({
        id: line.id,
        tenantId: line.tenantId,
        journalId: line.journalId,
        accountId: line.accountId,
        debit: line.debit,
        credit: line.credit,
        memo: line.memo
      }))
    );
  });

  return { ...entry, lines: lineRows };
}

function paymentAccount(method?: string | null): string {
  return CODE_BY_ROLE[String(method || '').toLowerCase()] || '1010';
}

export async function postInvoiceCreated(params: {
  tenantId: string;
  invoiceId: string;
  invoiceNumber: string;
  total: number;
  createdBy: string;
  entryDate?: string;
}) {
  return postJournalEntry({
    tenantId: params.tenantId,
    description: `Invoice ${params.invoiceNumber} issued`,
    sourceType: 'invoice_created',
    sourceId: params.invoiceId,
    createdBy: params.createdBy,
    entryDate: params.entryDate,
    lines: [
      { accountCode: '1100', debit: params.total, memo: 'Accounts receivable' },
      { accountCode: '4000', credit: params.total, memo: 'Diagnostic service revenue' }
    ]
  });
}

export async function postInvoiceAdjusted(params: {
  tenantId: string;
  invoiceId: string;
  invoiceNumber: string;
  amountDelta: number;
  reason: string;
  createdBy: string;
  entryDate?: string;
}) {
  if (Math.abs(params.amountDelta) < 0.005) return null;
  const amount = Math.abs(params.amountDelta);
  return postJournalEntry({
    tenantId: params.tenantId,
    description: `Invoice ${params.invoiceNumber} adjusted: ${params.reason}`,
    sourceType: 'invoice_adjusted',
    sourceId: `${params.invoiceId}:adjust:${crypto.randomUUID()}`,
    createdBy: params.createdBy,
    entryDate: params.entryDate,
    lines:
      params.amountDelta > 0
        ? [
            { accountCode: '1100', debit: amount, memo: 'Accounts receivable increased' },
            { accountCode: '4000', credit: amount, memo: 'Diagnostic service revenue adjusted' }
          ]
        : [
            { accountCode: '4000', debit: amount, memo: 'Diagnostic service revenue reversed' },
            { accountCode: '1100', credit: amount, memo: 'Accounts receivable reduced' }
          ]
  });
}

export async function postInvoiceReversed(params: {
  tenantId: string;
  invoiceId: string;
  invoiceNumber: string;
  total: number;
  reason: string;
  createdBy: string;
  entryDate?: string;
}) {
  if (params.total <= 0) return null;
  return postJournalEntry({
    tenantId: params.tenantId,
    description: `Invoice ${params.invoiceNumber} deleted: ${params.reason}`,
    sourceType: 'invoice_reversed',
    sourceId: `${params.invoiceId}:reverse:${crypto.randomUUID()}`,
    createdBy: params.createdBy,
    entryDate: params.entryDate,
    lines: [
      { accountCode: '4000', debit: params.total, memo: 'Diagnostic service revenue reversed' },
      { accountCode: '1100', credit: params.total, memo: 'Accounts receivable reversed' }
    ]
  });
}

export async function postPaymentAdjusted(params: {
  tenantId: string;
  receiptId: string;
  receiptNumber: string;
  invoiceNumber: string;
  previousAmount: number;
  nextAmount: number;
  previousMethod: string;
  nextMethod: string;
  reason: string;
  createdBy: string;
  entryDate?: string;
}) {
  const oldAmount = round(Math.max(0, params.previousAmount));
  const newAmount = round(Math.max(0, params.nextAmount));
  if (oldAmount === newAmount && params.previousMethod === params.nextMethod) return null;
  const lines: JournalLineInput[] = [];
  if (oldAmount > 0) {
    lines.push(
      { accountCode: '1100', debit: oldAmount, memo: 'Receipt reversal - receivable restored' },
      {
        accountCode: paymentAccount(params.previousMethod),
        credit: oldAmount,
        memo: 'Receipt reversal - previous payment account'
      }
    );
  }
  if (newAmount > 0) {
    lines.push(
      {
        accountCode: paymentAccount(params.nextMethod),
        debit: newAmount,
        memo: 'Corrected receipt - payment account'
      },
      { accountCode: '1100', credit: newAmount, memo: 'Corrected receipt - receivable cleared' }
    );
  }
  return postJournalEntry({
    tenantId: params.tenantId,
    description: `Receipt ${params.receiptNumber} for ${params.invoiceNumber} corrected: ${params.reason}`,
    sourceType: 'payment_adjusted',
    sourceId: `${params.receiptId}:adjust:${crypto.randomUUID()}`,
    createdBy: params.createdBy,
    entryDate: params.entryDate,
    lines
  });
}

export async function postPaymentReversed(params: {
  tenantId: string;
  receiptId: string;
  receiptNumber: string;
  invoiceNumber: string;
  amount: number;
  method: string;
  reason: string;
  createdBy: string;
  entryDate?: string;
}) {
  const amount = round(Math.max(0, params.amount));
  if (amount <= 0) return null;
  return postJournalEntry({
    tenantId: params.tenantId,
    description: `Receipt ${params.receiptNumber} for ${params.invoiceNumber} deleted: ${params.reason}`,
    sourceType: 'payment_reversed',
    sourceId: `${params.receiptId}:reverse:${crypto.randomUUID()}`,
    createdBy: params.createdBy,
    entryDate: params.entryDate,
    lines: [
      { accountCode: '1100', debit: amount, memo: 'Accounts receivable restored' },
      {
        accountCode: paymentAccount(params.method),
        credit: amount,
        memo: 'Payment reversed from payment account'
      }
    ]
  });
}

export async function postPaymentReceived(params: {
  tenantId: string;
  receiptId: string;
  receiptNumber: string;
  invoiceNumber: string;
  amount: number;
  method: string;
  receivedBy: string;
  entryDate?: string;
}) {
  return postJournalEntry({
    tenantId: params.tenantId,
    description: `Payment ${params.receiptNumber} for ${params.invoiceNumber}`,
    sourceType: 'payment_received',
    sourceId: params.receiptId,
    createdBy: params.receivedBy,
    entryDate: params.entryDate,
    lines: [
      {
        accountCode: paymentAccount(params.method),
        debit: params.amount,
        memo: `Payment received (${params.method})`
      },
      { accountCode: '1100', credit: params.amount, memo: 'Accounts receivable cleared' }
    ]
  });
}

export async function postCommissionEarned(params: {
  tenantId: string;
  referralId: string;
  referralNumber: string;
  physicianName: string;
  amount: number;
  createdBy: string;
  entryDate?: string;
  /** 1 for the first earning cycle; higher values after a reversal. */
  cycle?: number;
}) {
  if (params.amount <= 0) return null;
  const cycle = params.cycle && params.cycle > 1 ? params.cycle : 1;
  return postJournalEntry({
    tenantId: params.tenantId,
    description: `Referral commission ${params.referralNumber} earned by ${params.physicianName}`,
    sourceType: 'commission_earned',
    sourceId: cycle > 1 ? `${params.referralId}:earned:${cycle}` : params.referralId,
    createdBy: params.createdBy,
    entryDate: params.entryDate,
    lines: [
      { accountCode: '5000', debit: params.amount, memo: 'Physician commission expense' },
      { accountCode: '2100', credit: params.amount, memo: 'Commission payable' }
    ]
  });
}

/**
 * Reverse a previously earned commission when the invoice is no longer fully
 * paid (for example after a receipt is deleted or reduced). The amount is moved
 * back out of commission payable and expense until the invoice settles again.
 */
export async function postCommissionReversed(params: {
  tenantId: string;
  referralId: string;
  referralNumber: string;
  physicianName: string;
  amount: number;
  createdBy: string;
  entryDate?: string;
}) {
  if (params.amount <= 0) return null;
  return postJournalEntry({
    tenantId: params.tenantId,
    description: `Referral commission ${params.referralNumber} reversed for ${params.physicianName} because the invoice is no longer fully paid`,
    sourceType: 'commission_reversed',
    sourceId: `${params.referralId}:reverse:${crypto.randomUUID()}`,
    createdBy: params.createdBy,
    entryDate: params.entryDate,
    lines: [
      { accountCode: '2100', debit: params.amount, memo: 'Commission payable reversed' },
      { accountCode: '5000', credit: params.amount, memo: 'Physician commission expense reversed' }
    ]
  });
}

export async function postCommissionPaid(params: {
  tenantId: string;
  referralId: string;
  referralNumber: string;
  physicianName: string;
  amount: number;
  method: string;
  paidBy: string;
  entryDate?: string;
}) {
  if (params.amount <= 0) return null;
  return postJournalEntry({
    tenantId: params.tenantId,
    description: `Referral commission ${params.referralNumber} paid to ${params.physicianName}`,
    sourceType: 'commission_paid',
    sourceId: params.referralId,
    createdBy: params.paidBy,
    entryDate: params.entryDate,
    lines: [
      { accountCode: '2100', debit: params.amount, memo: 'Commission payable settled' },
      {
        accountCode: paymentAccount(params.method),
        credit: params.amount,
        memo: `Commission paid (${params.method})`
      }
    ]
  });
}

export async function postStaffEarningEarned(params: {
  tenantId: string;
  earningId: string;
  staffName: string;
  serviceName: string;
  amount: number;
  createdBy: string;
  entryDate?: string;
}) {
  if (params.amount <= 0) return null;
  return postJournalEntry({
    tenantId: params.tenantId,
    description: `Staff procedure earning ${params.earningId} for ${params.staffName} (${params.serviceName})`,
    sourceType: 'staff_earning_earned',
    sourceId: params.earningId,
    createdBy: params.createdBy,
    entryDate: params.entryDate,
    lines: [
      { accountCode: '5100', debit: params.amount, memo: 'Staff procedure cost' },
      { accountCode: '2110', credit: params.amount, memo: 'Staff earnings payable' }
    ]
  });
}

export async function postStaffEarningPaid(params: {  tenantId: string;
  earningId: string;
  staffName: string;
  amount: number;
  method: string;
  paidBy: string;
  entryDate?: string;
}) {
  if (params.amount <= 0) return null;
  return postJournalEntry({
    tenantId: params.tenantId,
    description: `Staff earning ${params.earningId} paid to ${params.staffName}`,
    sourceType: 'staff_earning_paid',
    sourceId: params.earningId,
    createdBy: params.paidBy,
    entryDate: params.entryDate,
    lines: [
      { accountCode: '2110', debit: params.amount, memo: 'Staff earnings payable settled' },
      {
        accountCode: paymentAccount(params.method),
        credit: params.amount,
        memo: `Staff earning paid (${params.method})`
      }
    ]
  });
}

export async function postStaffEarningReversed(params: {
  tenantId: string;
  earningId: string;
  staffName: string;
  amount: number;
  createdBy: string;
  entryDate?: string;
}) {
  if (params.amount <= 0) return null;
  return postJournalEntry({
    tenantId: params.tenantId,
    description: `Staff earning ${params.earningId} reversed for ${params.staffName}`,
    sourceType: 'staff_earning_reversed',
    sourceId: params.earningId,
    createdBy: params.createdBy,
    entryDate: params.entryDate,
    lines: [
      { accountCode: '2110', debit: params.amount, memo: 'Staff earnings payable reversed' },
      { accountCode: '5100', credit: params.amount, memo: 'Staff procedure cost reversed' }
    ]
  });
}

export async function postSalaryPaymentAccrued(params: {
  tenantId: string;
  salaryPaymentId: string;
  staffName: string;
  amount: number;
  kind: 'salary' | 'bonus' | 'deduction';
  createdBy: string;
  entryDate?: string;
}) {
  if (params.amount <= 0) return null;
  const isDeduction = params.kind === 'deduction';
  return postJournalEntry({
    tenantId: params.tenantId,
    description: `Salary ${params.kind} ${params.salaryPaymentId} for ${params.staffName}`,
    sourceType: `salary_${params.kind}`,
    sourceId: params.salaryPaymentId,
    createdBy: params.createdBy,
    entryDate: params.entryDate,
    lines: isDeduction
      ? [
          { accountCode: '2120', debit: params.amount, memo: 'Salary deduction applied' },
          { accountCode: '5210', credit: params.amount, memo: 'Salary deduction' }
        ]
      : [
          { accountCode: '5210', debit: params.amount, memo: 'Salaries and wages' },
          { accountCode: '2120', credit: params.amount, memo: 'Salaries payable' }
        ]
  });
}

export async function postSalaryPaymentPaid(params: {
  tenantId: string;
  salaryPaymentId: string;
  staffName: string;
  amount: number;
  method: string;
  paidBy: string;
  entryDate?: string;
}) {
  if (params.amount <= 0) return null;
  return postJournalEntry({
    tenantId: params.tenantId,
    description: `Salary payment ${params.salaryPaymentId} paid to ${params.staffName}`,
    sourceType: 'salary_paid',
    sourceId: params.salaryPaymentId,
    createdBy: params.paidBy,
    entryDate: params.entryDate,
    lines: [
      { accountCode: '2120', debit: params.amount, memo: 'Salaries payable settled' },
      {
        accountCode: paymentAccount(params.method),
        credit: params.amount,
        memo: `Salary payment (${params.method})`
      }
    ]
  });
}

export async function postSalaryPaymentReversed(params: {
  tenantId: string;
  salaryPaymentId: string;
  staffName: string;
  amount: number;
  kind: 'salary' | 'bonus' | 'deduction';
  createdBy: string;
  entryDate?: string;
}) {
  if (params.amount <= 0) return null;
  const isDeduction = params.kind === 'deduction';
  return postJournalEntry({
    tenantId: params.tenantId,
    description: `Salary ${params.kind} ${params.salaryPaymentId} reversed for ${params.staffName}`,
    sourceType: 'salary_reversed',
    sourceId: params.salaryPaymentId,
    createdBy: params.createdBy,
    entryDate: params.entryDate,
    lines: isDeduction
      ? [
          { accountCode: '5210', debit: params.amount, memo: 'Salary deduction reversed' },
          { accountCode: '2120', credit: params.amount, memo: 'Salary deduction reversed' }
        ]
      : [
          { accountCode: '2120', debit: params.amount, memo: 'Salaries payable reversed' },
          { accountCode: '5210', credit: params.amount, memo: 'Salaries and wages reversed' }
        ]
  });
}

function aggregate(
  accounts: LedgerAccount[],
  lines: JournalLine[],
  from?: string,
  to?: string
) {
  const accountById = new Map(accounts.map((account) => [account.id, account]));
  const totals = new Map<string, { debit: number; credit: number }>();
  for (const line of lines) {
    const current = totals.get(line.accountId) || { debit: 0, credit: 0 };
    current.debit = round(current.debit + line.debit);
    current.credit = round(current.credit + line.credit);
    totals.set(line.accountId, current);
  }
  return { accountById, totals, from, to };
}

function signedBalance(account: LedgerAccount, debit: number, credit: number) {
  const net = account.normalBalance === 'debit' ? debit - credit : credit - debit;
  return round(net);
}

function buildTrialBalance(accounts: LedgerAccount[], lines: JournalLine[]): TrialBalanceRow[] {
  const { accountById, totals } = aggregate(accounts, lines);
  return Array.from(totals.entries())
    .map(([accountId, total]) => {
      const account = accountById.get(accountId);
      if (!account) return null;
      return {
        accountCode: account.code,
        accountName: account.name,
        type: account.type,
        debit: total.debit,
        credit: total.credit,
        balance: signedBalance(account, total.debit, total.credit),
        normalBalance: account.normalBalance
      };
    })
    .filter((row): row is TrialBalanceRow => Boolean(row))
    .sort((a, b) => a.accountCode.localeCompare(b.accountCode));
}

function buildStatement(
  accounts: LedgerAccount[],
  lines: JournalLine[],
  type: LedgerAccountType
): FinancialStatementLine[] {
  const { accountById, totals } = aggregate(accounts, lines);
  return Array.from(totals.entries())
    .map(([accountId, total]) => {
      const account = accountById.get(accountId);
      if (!account || account.type !== type) return null;
      const amount =
        account.normalBalance === 'debit'
          ? total.debit - total.credit
          : total.credit - total.debit;
      if (Math.abs(amount) < 0.005) return null;
      return {
        accountCode: account.code,
        accountName: account.name,
        amount: round(amount)
      };
    })
    .filter((row): row is FinancialStatementLine => Boolean(row))
    .sort((a, b) => a.accountCode.localeCompare(b.accountCode));
}

export async function getAccountingJournal(
  tenantId: string,
  from: string,
  to: string
): Promise<JournalEntry[]> {
  const entries = await db
    .select()
    .from(journalEntries)
    .where(
      and(
        eq(journalEntries.tenantId, tenantId),
        gte(journalEntries.entryDate, from),
        lte(journalEntries.entryDate, to)
      )
    )
    .orderBy(desc(journalEntries.entryDate), desc(journalEntries.createdAt))
    .limit(300);
  if (entries.length === 0) return [];

  const lines = await db
    .select()
    .from(journalLines)
    .where(
      and(
        eq(journalLines.tenantId, tenantId),
        inArray(
          journalLines.journalId,
          entries.map((entry) => entry.id)
        )
      )
    );
  const accounts = await db
    .select()
    .from(ledgerAccounts)
    .where(eq(ledgerAccounts.tenantId, tenantId));
  const accountById = new Map(accounts.map((account) => [account.id, account]));

  return entries.map((entry) => ({
    ...entry,
    lines: lines
      .filter((line) => line.journalId === entry.id)
      .map((line) => {
        const account = accountById.get(line.accountId);
        return {
          ...line,
          accountCode: account?.code,
          accountName: account?.name
        };
      })
  }));
}

export async function getAccountingOverview(
  tenantId: string,
  from: string,
  to: string
): Promise<AccountingOverview> {
  const accounts = Array.from((await ensureLedgerAccounts(tenantId)).values()).sort((a, b) =>
    a.code.localeCompare(b.code)
  );
  const journal = await getAccountingJournal(tenantId, from, to);
  const allEntries = await db
    .select()
    .from(journalEntries)
    .where(
      and(
        eq(journalEntries.tenantId, tenantId),
        lte(journalEntries.entryDate, to)
      )
    );
  const allEntryIds = allEntries.map((entry) => entry.id);
  const allLines = allEntryIds.length
    ? await db
        .select()
        .from(journalLines)
        .where(
          and(
            eq(journalLines.tenantId, tenantId),
            inArray(journalLines.journalId, allEntryIds)
          )
        )
    : [];

  const periodEntryRows = await db
    .select({ id: journalEntries.id })
    .from(journalEntries)
    .where(
      and(
        eq(journalEntries.tenantId, tenantId),
        gte(journalEntries.entryDate, from),
        lte(journalEntries.entryDate, to)
      )
    );
  const periodEntryIds = periodEntryRows.map((entry) => entry.id);
  const periodLines = periodEntryIds.length
    ? await db
        .select()
        .from(journalLines)
        .where(
          and(
            eq(journalLines.tenantId, tenantId),
            inArray(journalLines.journalId, periodEntryIds)
          )
        )
    : [];

  const trialBalance = buildTrialBalance(accounts, allLines);
  const revenue = buildStatement(accounts, periodLines, 'revenue');
  const expenses = buildStatement(accounts, periodLines, 'expense');
  const profitAndLoss: ProfitAndLoss = {
    revenue,
    expenses,
    totalRevenue: round(revenue.reduce((sum, line) => sum + line.amount, 0)),
    totalExpenses: round(expenses.reduce((sum, line) => sum + line.amount, 0)),
    netProfit: 0
  };
  profitAndLoss.netProfit = round(profitAndLoss.totalRevenue - profitAndLoss.totalExpenses);

  const balanceSheet: BalanceSheet = {
    assets: buildStatement(accounts, allLines, 'asset'),
    liabilities: buildStatement(accounts, allLines, 'liability'),
    equity: buildStatement(accounts, allLines, 'equity'),
    totalAssets: 0,
    totalLiabilities: 0,
    totalEquity: 0
  };
  const cumulativeRevenue = buildStatement(accounts, allLines, 'revenue').reduce(
    (sum, line) => sum + line.amount,
    0
  );
  const cumulativeExpenses = buildStatement(accounts, allLines, 'expense').reduce(
    (sum, line) => sum + line.amount,
    0
  );
  const cumulativeProfit = round(cumulativeRevenue - cumulativeExpenses);
  if (Math.abs(cumulativeProfit) > 0.005) {
    balanceSheet.equity.push({
      accountCode: '3999',
      accountName: 'Current Period Earnings',
      amount: cumulativeProfit
    });
  }
  balanceSheet.totalAssets = round(
    balanceSheet.assets.reduce((sum, line) => sum + line.amount, 0)
  );
  balanceSheet.totalLiabilities = round(
    balanceSheet.liabilities.reduce((sum, line) => sum + line.amount, 0)
  );
  balanceSheet.totalEquity = round(
    balanceSheet.equity.reduce((sum, line) => sum + line.amount, 0)
  );

  return {
    accounts,
    journal,
    trialBalance,
    profitAndLoss,
    balanceSheet,
    from,
    to
  };
}
