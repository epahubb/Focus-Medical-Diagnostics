import crypto from 'node:crypto';
import { and, desc, eq, gte, inArray, lte, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  accountingPeriods,
  accountingSequences,
  invoices,
  journalEntries,
  journalLines,
  ledgerAccounts,
  tenants
} from '../db/schema.ts';
import type {
  AccountCategory,
  AccountingChecks,
  AccountingOverview,
  AccountingPeriod,
  AgingBuckets,
  BalanceSheet,
  CashAccountBalance,
  CashFlowLine,
  CashFlowStatement,
  FinancialStatementLine,
  GeneralLedgerLine,
  GeneralLedgerReport,
  JournalEntry,
  JournalLine,
  LedgerAccount,
  LedgerAccountType,
  NormalBalance,
  PayableAgingRow,
  ProfitAndLoss,
  ReceivableAgingRow,
  TaxSummary,
  TrialBalanceRow
} from '../types/accounting.ts';

type AccountSeed = {
  code: string;
  name: string;
  type: LedgerAccountType;
  normalBalance: NormalBalance;
  category: AccountCategory;
  parentCode?: string;
  description?: string;
};

/**
 * A complete, healthcare-ready chart of accounts. Codes follow a conventional
 * numeric hierarchy so reports, drill-downs and external accountants can read
 * the ledger without a translation layer.
 */
export const DEFAULT_LEDGER_ACCOUNTS: AccountSeed[] = [
  // Current assets
  { code: '1000', name: 'Cash on Hand', type: 'asset', normalBalance: 'debit', category: 'current_asset', description: 'Physical cash held at the facility cashier.' },
  { code: '1010', name: 'Bank — Operating', type: 'asset', normalBalance: 'debit', category: 'current_asset', description: 'Main operating bank account and card settlements.' },
  { code: '1020', name: 'Mobile Money', type: 'asset', normalBalance: 'debit', category: 'current_asset', description: 'MTN, Telecel and other mobile-money wallets.' },
  { code: '1030', name: 'Card Settlement Clearing', type: 'asset', normalBalance: 'debit', category: 'current_asset', description: 'Card and gateway funds awaiting settlement.' },
  { code: '1100', name: 'Accounts Receivable — Patients', type: 'asset', normalBalance: 'debit', category: 'current_asset', description: 'Unpaid patient and self-pay invoices.' },
  { code: '1110', name: 'Accounts Receivable — Insurers', type: 'asset', normalBalance: 'debit', category: 'current_asset', description: 'Claims due from NHIS, HMOs and private insurers.' },
  { code: '1200', name: 'Inventory — Pharmaceuticals', type: 'asset', normalBalance: 'debit', category: 'current_asset', description: 'Medicines and consumables held for sale or use.' },
  { code: '1210', name: 'Inventory — Laboratory Supplies', type: 'asset', normalBalance: 'debit', category: 'current_asset', description: 'Reagents, tubes and laboratory consumables.' },
  { code: '1300', name: 'Prepaid Expenses', type: 'asset', normalBalance: 'debit', category: 'current_asset', description: 'Rent, insurance and subscriptions paid in advance.' },
  { code: '1310', name: 'Input Tax Recoverable', type: 'asset', normalBalance: 'debit', category: 'current_asset', description: 'Tax paid on purchases that can be recovered.' },
  { code: '1400', name: 'Deposits and Prepayments', type: 'asset', normalBalance: 'debit', category: 'current_asset', description: 'Supplier deposits and other prepayments.' },

  // Non-current assets
  { code: '1500', name: 'Medical Equipment', type: 'asset', normalBalance: 'debit', category: 'non_current_asset', description: 'CT, MRI, ultrasound, X-ray and laboratory analysers.' },
  { code: '1510', name: 'Accumulated Depreciation — Medical Equipment', type: 'asset', normalBalance: 'credit', category: 'non_current_asset', description: 'Contra-asset for accumulated equipment depreciation.' },
  { code: '1600', name: 'Furniture and Fittings', type: 'asset', normalBalance: 'debit', category: 'non_current_asset', description: 'Furniture, fixtures and facility improvements.' },
  { code: '1610', name: 'Accumulated Depreciation — Furniture', type: 'asset', normalBalance: 'credit', category: 'non_current_asset', description: 'Contra-asset for furniture depreciation.' },
  { code: '1700', name: 'Computers and IT Equipment', type: 'asset', normalBalance: 'debit', category: 'non_current_asset', description: 'Workstations, servers, network and PACS hardware.' },
  { code: '1710', name: 'Accumulated Depreciation — IT Equipment', type: 'asset', normalBalance: 'credit', category: 'non_current_asset', description: 'Contra-asset for IT equipment depreciation.' },
  { code: '1800', name: 'Right-of-Use Assets', type: 'asset', normalBalance: 'debit', category: 'non_current_asset', description: 'Leased premises and equipment recognised under a lease.' },

  // Current liabilities
  { code: '2000', name: 'Accounts Payable — Suppliers', type: 'liability', normalBalance: 'credit', category: 'current_liability', description: 'Amounts due to suppliers and service providers.' },
  { code: '2010', name: 'Accrued Expenses', type: 'liability', normalBalance: 'credit', category: 'current_liability', description: 'Expenses incurred but not yet invoiced.' },
  { code: '2100', name: 'Commission Payable', type: 'liability', normalBalance: 'credit', category: 'current_liability', description: 'Referral commissions earned but not yet paid.' },
  { code: '2110', name: 'Staff Earnings Payable', type: 'liability', normalBalance: 'credit', category: 'current_liability', description: 'Procedure earnings owed to clinical staff.' },
  { code: '2120', name: 'Salaries Payable', type: 'liability', normalBalance: 'credit', category: 'current_liability', description: 'Approved payroll not yet disbursed.' },
  { code: '2200', name: 'VAT / Tax Payable', type: 'liability', normalBalance: 'credit', category: 'current_liability', description: 'Output tax collected less tax paid.' },
  { code: '2300', name: 'Patient Refunds Payable', type: 'liability', normalBalance: 'credit', category: 'current_liability', description: 'Refunds approved but not yet paid.' },
  { code: '2400', name: 'Deferred Revenue', type: 'liability', normalBalance: 'credit', category: 'current_liability', description: 'Payments received for services not yet delivered.' },

  // Non-current liabilities
  { code: '2500', name: 'Bank Loans', type: 'liability', normalBalance: 'credit', category: 'non_current_liability', description: 'Long-term bank and equipment financing.' },
  { code: '2510', name: 'Lease Liabilities', type: 'liability', normalBalance: 'credit', category: 'non_current_liability', description: 'Present value of future lease payments.' },

  // Equity
  { code: '3000', name: 'Owner’s Capital', type: 'equity', normalBalance: 'credit', category: 'equity', description: 'Capital contributed by the facility owner.' },
  { code: '3100', name: 'Retained Earnings', type: 'equity', normalBalance: 'credit', category: 'equity', description: 'Accumulated profits retained in the facility.' },
  { code: '3200', name: 'Owner’s Drawings', type: 'equity', normalBalance: 'debit', category: 'equity', description: 'Distributions to the facility owner.' },

  // Revenue
  { code: '4000', name: 'Diagnostic Service Revenue', type: 'revenue', normalBalance: 'credit', category: 'operating_revenue', description: 'Radiology, imaging and diagnostic service income.' },
  { code: '4010', name: 'Pharmacy Revenue', type: 'revenue', normalBalance: 'credit', category: 'operating_revenue', description: 'Medicine and retail pharmacy sales.' },
  { code: '4020', name: 'Laboratory Service Revenue', type: 'revenue', normalBalance: 'credit', category: 'operating_revenue', description: 'Laboratory test and pathology income.' },
  { code: '4030', name: 'Procedure and Theatre Revenue', type: 'revenue', normalBalance: 'credit', category: 'operating_revenue', description: 'Minor procedures and theatre charges.' },
  { code: '4900', name: 'Other Income', type: 'revenue', normalBalance: 'credit', category: 'other_income', description: 'Non-operating income such as interest or scrap sales.' },

  // Cost of services
  { code: '5000', name: 'Physician Commission Expense', type: 'expense', normalBalance: 'debit', category: 'cost_of_services', description: 'Referral commissions earned by clinicians.' },
  { code: '5100', name: 'Staff Procedure Cost', type: 'expense', normalBalance: 'debit', category: 'cost_of_services', description: 'Procedure fees earned by clinical staff.' },
  { code: '5110', name: 'Medical and Surgical Supplies', type: 'expense', normalBalance: 'debit', category: 'cost_of_services', description: 'Consumables used directly in patient care.' },
  { code: '5120', name: 'Laboratory Reagents and Consumables', type: 'expense', normalBalance: 'debit', category: 'cost_of_services', description: 'Reagents, controls and consumables used in testing.' },

  // Operating expenses
  { code: '5200', name: 'Operating Expenses', type: 'expense', normalBalance: 'debit', category: 'operating_expense', description: 'General operating costs not classified elsewhere.' },
  { code: '5210', name: 'Salaries and Wages', type: 'expense', normalBalance: 'debit', category: 'operating_expense', description: 'Administrative and clinical payroll.' },
  { code: '5220', name: 'Rent and Utilities', type: 'expense', normalBalance: 'debit', category: 'operating_expense', description: 'Rent, electricity, water and internet.' },
  { code: '5230', name: 'Repairs and Maintenance', type: 'expense', normalBalance: 'debit', category: 'operating_expense', description: 'Equipment servicing and facility repairs.' },
  { code: '5240', name: 'Marketing and Business Development', type: 'expense', normalBalance: 'debit', category: 'operating_expense', description: 'Advertising, outreach and referral development.' },
  { code: '5250', name: 'Professional Fees', type: 'expense', normalBalance: 'debit', category: 'operating_expense', description: 'Legal, audit, accounting and consultancy fees.' },
  { code: '5260', name: 'Insurance', type: 'expense', normalBalance: 'debit', category: 'operating_expense', description: 'Professional indemnity and property insurance.' },
  { code: '5270', name: 'Training and Development', type: 'expense', normalBalance: 'debit', category: 'operating_expense', description: 'CPD, certification and staff training.' },
  { code: '5280', name: 'Travel and Transport', type: 'expense', normalBalance: 'debit', category: 'operating_expense', description: 'Staff travel, fuel and logistics.' },
  { code: '5290', name: 'Software and Subscriptions', type: 'expense', normalBalance: 'debit', category: 'operating_expense', description: 'RIS/PACS, accounting and productivity software.' },
  { code: '5300', name: 'Payment Gateway Fees', type: 'expense', normalBalance: 'debit', category: 'operating_expense', description: 'Paystack, card and mobile-money processing fees.' },
  { code: '5310', name: 'Bank Charges', type: 'expense', normalBalance: 'debit', category: 'operating_expense', description: 'Bank fees, transfer charges and SMS alerts.' },
  { code: '5320', name: 'Depreciation', type: 'expense', normalBalance: 'debit', category: 'operating_expense', description: 'Periodic depreciation of equipment and IT assets.' },
  { code: '5330', name: 'Bad Debt Expense', type: 'expense', normalBalance: 'debit', category: 'operating_expense', description: 'Receivables written off as uncollectible.' },
  { code: '5900', name: 'Other Operating Expenses', type: 'expense', normalBalance: 'debit', category: 'operating_expense', description: 'Miscellaneous operating costs.' },

  // Other expenses and finance costs
  { code: '6000', name: 'Interest and Finance Charges', type: 'expense', normalBalance: 'debit', category: 'finance_cost', description: 'Interest on loans and finance leases.' },
  { code: '6100', name: 'Loss on Disposal of Assets', type: 'expense', normalBalance: 'debit', category: 'other_expense', description: 'Loss recognised when assets are disposed.' }
];

const CODE_BY_ROLE: Record<string, string> = {
  cash: '1000',
  momo_mtn: '1020',
  momo_telecel: '1020',
  bank_transfer: '1010',
  paystack: '1010',
  hubtel: '1010',
  card: '1010',
  ussd: '1010',
  insurance: '1010',
  accounts_payable: '2000',
  payable: '2000'
};

const CASH_CODES = ['1000', '1010', '1020', '1030'];
const TAX_CODE = '2200';
const AR_CODE = '1100';
const REVENUE_CODE = '4000';
const DEPRECIATION_CODES = ['5320'];

const round = (value: number) => Number((Number(value) || 0).toFixed(2));

const todayIso = () => new Date().toISOString().slice(0, 10);

const daysBetween = (from: string, to: string) =>
  Math.floor((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

const addDays = (date: string, days: number) => {
  const next = new Date(`${date}T00:00:00Z`);
  next.setUTCDate(next.getUTCDate() + days);
  return next.toISOString().slice(0, 10);
};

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

function assertValidLines(lines: JournalLineInput[]) {
  if (lines.length < 2) throw new Error('A journal entry needs at least two lines.');
  for (const line of lines) {
    const debit = round(line.debit || 0);
    const credit = round(line.credit || 0);
    if (debit < 0 || credit < 0) throw new Error('Journal amounts cannot be negative.');
    if ((debit > 0 && credit > 0) || (debit === 0 && credit === 0)) {
      throw new Error('Each journal line must contain either a debit or a credit, not both.');
    }
  }
  assertBalanced(lines);
}

function categoryFor(account: Pick<LedgerAccount, 'type' | 'code' | 'category'>): AccountCategory {
  if (account.category && account.category !== 'general') return account.category;
  const numeric = Number(account.code);
  if (account.type === 'asset') return numeric >= 1500 ? 'non_current_asset' : 'current_asset';
  if (account.type === 'liability') return numeric >= 2500 ? 'non_current_liability' : 'current_liability';
  if (account.type === 'equity') return 'equity';
  if (account.type === 'revenue') return account.code === '4900' ? 'other_income' : 'operating_revenue';
  if (account.type === 'expense') {
    if (['5000', '5100', '5110', '5120'].includes(account.code)) return 'cost_of_services';
    if (account.code >= '6000') return 'other_expense';
    return 'operating_expense';
  }
  return 'general';
}

function signedBalance(account: LedgerAccount, debit: number, credit: number) {
  const net = account.normalBalance === 'debit' ? debit - credit : credit - debit;
  return round(net);
}

function accountModule(sourceType: string): string {
  if (sourceType.startsWith('invoice')) return 'billing';
  if (sourceType.startsWith('payment')) return 'collections';
  if (sourceType.startsWith('commission')) return 'referrals';
  if (sourceType.startsWith('staff') || sourceType.startsWith('salary')) return 'compensation';
  if (sourceType.startsWith('journal') || sourceType.startsWith('manual')) return 'manual';
  return 'general';
}

async function tenantCurrency(tenantId: string): Promise<string> {
  const rows = await db
    .select({ currency: tenants.currency })
    .from(tenants)
    .where(eq(tenants.id, tenantId))
    .limit(1);
  return rows[0]?.currency || 'GHS';
}

/**
 * Seeds and repairs the chart of accounts. Existing system accounts keep their
 * identity; missing classification metadata is backfilled for older tenants.
 */
export async function ensureLedgerAccounts(tenantId: string): Promise<Map<string, LedgerAccount>> {
  const existing = await db
    .select()
    .from(ledgerAccounts)
    .where(eq(ledgerAccounts.tenantId, tenantId));
  const byCode = new Map(existing.map((account) => [account.code, account as LedgerAccount]));
  const missing = DEFAULT_LEDGER_ACCOUNTS.filter((account) => !byCode.has(account.code));
  const now = new Date().toISOString();

  if (missing.length > 0) {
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
          category: account.category,
          parentCode: account.parentCode || null,
          description: account.description || null,
          isSystem: true,
          active: true,
          createdAt: now,
          updatedAt: now
        }))
      )
      .onConflictDoNothing();
  }

  // Backfill classification for tenants created under the older chart.
  const needsRepair = DEFAULT_LEDGER_ACCOUNTS.filter((seed) => {
    const account = byCode.get(seed.code);
    return account && (account.category === 'general' || !account.isSystem);
  });
  if (needsRepair.length > 0) {
    for (const seed of needsRepair) {
      await db
        .update(ledgerAccounts)
        .set({ category: seed.category, isSystem: true, updatedAt: now })
        .where(and(eq(ledgerAccounts.tenantId, tenantId), eq(ledgerAccounts.code, seed.code)));
    }
  }

  const refreshed = await db
    .select()
    .from(ledgerAccounts)
    .where(eq(ledgerAccounts.tenantId, tenantId));
  return new Map(refreshed.map((account) => [account.code, account as LedgerAccount]));
}

async function nextEntryNumber(tenantId: string, entryDate: string): Promise<string> {
  const year = Number(entryDate.slice(0, 4));
  const yearEntries = await db
    .select({ id: journalEntries.id })
    .from(journalEntries)
    .where(
      and(
        eq(journalEntries.tenantId, tenantId),
        gte(journalEntries.entryDate, `${year}-01-01`),
        lte(journalEntries.entryDate, `${year}-12-31`)
      )
    );
  const start = yearEntries.length + 1;
  const [sequence] = await db
    .insert(accountingSequences)
    .values({ tenantId, year, nextNumber: start })
    .onConflictDoUpdate({
      target: [accountingSequences.tenantId, accountingSequences.year],
      set: { nextNumber: sql`${accountingSequences.nextNumber} + 1` }
    })
    .returning({ nextNumber: accountingSequences.nextNumber });
  return `JE-${year}-${String(sequence?.nextNumber || start).padStart(6, '0')}`;
}

async function assertPeriodOpen(tenantId: string, entryDate: string) {
  const rows = await db
    .select()
    .from(accountingPeriods)
    .where(
      and(
        eq(accountingPeriods.tenantId, tenantId),
        lte(accountingPeriods.startDate, entryDate),
        gte(accountingPeriods.endDate, entryDate)
      )
    )
    .limit(1);
  const period = rows[0];
  if (period && period.status !== 'open') {
    throw new Error(
      `The accounting period ${period.name} is closed. Reopen it or post the entry in an open period.`
    );
  }
}

export async function postJournalEntry(params: {
  tenantId: string;
  description: string;
  sourceType: string;
  sourceId?: string | null;
  sourceModule?: string;
  createdBy: string;
  entryDate?: string;
  currency?: string;
  reversalOf?: string | null;
  metadata?: Record<string, unknown> | null;
  lines: JournalLineInput[];
}): Promise<JournalEntry | null> {
  const lines = params.lines.filter((line) => (line.debit || 0) !== 0 || (line.credit || 0) !== 0);
  assertValidLines(lines);

  const entryDate = (params.entryDate || todayIso()).slice(0, 10);
  await assertPeriodOpen(params.tenantId, entryDate);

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
  const entryNumber = await nextEntryNumber(params.tenantId, entryDate);
  const currency = params.currency || (await tenantCurrency(params.tenantId));
  const journalId = `je-${crypto.randomUUID()}`;
  const entry: JournalEntry = {
    id: journalId,
    tenantId: params.tenantId,
    entryNumber,
    entryDate,
    description: params.description,
    sourceType: params.sourceType,
    sourceId: params.sourceId || null,
    sourceModule: params.sourceModule || accountModule(params.sourceType),
    status: 'posted',
    currency,
    createdBy: params.createdBy,
    createdAt: now,
    postedBy: params.createdBy,
    postedAt: now,
    reversalOf: params.reversalOf || null,
    reversalReason: null,
    reversedBy: null,
    metadata: params.metadata || null,
    lines: []
  };

  const lineRows: JournalLine[] = lines.map((line, index) => {
    const account = accounts.get(line.accountCode);
    if (!account) throw new Error(`Unknown ledger account ${line.accountCode}.`);
    if (!account.active) throw new Error(`Ledger account ${line.accountCode} is inactive.`);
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
      sourceModule: entry.sourceModule,
      status: 'posted',
      currency: entry.currency,
      createdBy: entry.createdBy,
      createdAt: entry.createdAt,
      postedBy: entry.postedBy,
      postedAt: entry.postedAt,
      reversalOf: entry.reversalOf,
      metadata: entry.metadata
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

export function paymentAccount(method?: string | null): string {
  return CODE_BY_ROLE[String(method || '').toLowerCase()] || '1010';
}

export async function postInvoiceCreated(params: {
  tenantId: string;
  invoiceId: string;
  invoiceNumber: string;
  total: number;
  subtotal?: number;
  discount?: number;
  tax?: number;
  createdBy: string;
  entryDate?: string;
}) {
  const tax = round(Math.max(0, params.tax || 0));
  const revenue = round(Math.max(0, params.total - tax));
  return postJournalEntry({
    tenantId: params.tenantId,
    description: `Invoice ${params.invoiceNumber} issued`,
    sourceType: 'invoice_created',
    sourceId: params.invoiceId,
    createdBy: params.createdBy,
    entryDate: params.entryDate,
    metadata: {
      invoiceNumber: params.invoiceNumber,
      subtotal: params.subtotal,
      discount: params.discount,
      tax
    },
    lines: [
      { accountCode: AR_CODE, debit: params.total, memo: 'Accounts receivable' },
      { accountCode: REVENUE_CODE, credit: revenue, memo: 'Diagnostic service revenue' },
      ...(tax > 0
        ? [{ accountCode: TAX_CODE, credit: tax, memo: 'Output tax collected' }]
        : [])
    ]
  });
}

export async function postInvoiceAdjusted(params: {
  tenantId: string;
  invoiceId: string;
  invoiceNumber: string;
  amountDelta: number;
  previousTax?: number;
  nextTax?: number;
  reason: string;
  createdBy: string;
  entryDate?: string;
}) {
  const previousTax = round(Math.max(0, params.previousTax || 0));
  const nextTax = round(Math.max(0, params.nextTax || 0));
  const taxDelta = round(nextTax - previousTax);
  const revenueDelta = round(params.amountDelta - taxDelta);
  if (Math.abs(revenueDelta) < 0.005 && Math.abs(taxDelta) < 0.005) return null;

  const lines: JournalLineInput[] = [];
  if (revenueDelta > 0) {
    lines.push(
      { accountCode: AR_CODE, debit: revenueDelta, memo: 'Receivable increased' },
      { accountCode: REVENUE_CODE, credit: revenueDelta, memo: 'Service revenue adjusted' }
    );
  } else if (revenueDelta < 0) {
    const amount = Math.abs(revenueDelta);
    lines.push(
      { accountCode: REVENUE_CODE, debit: amount, memo: 'Service revenue reversed' },
      { accountCode: AR_CODE, credit: amount, memo: 'Receivable reduced' }
    );
  }
  if (taxDelta > 0) {
    lines.push(
      { accountCode: AR_CODE, debit: taxDelta, memo: 'Receivable tax increased' },
      { accountCode: TAX_CODE, credit: taxDelta, memo: 'Output tax adjusted' }
    );
  } else if (taxDelta < 0) {
    const amount = Math.abs(taxDelta);
    lines.push(
      { accountCode: TAX_CODE, debit: amount, memo: 'Output tax reversed' },
      { accountCode: AR_CODE, credit: amount, memo: 'Receivable tax reduced' }
    );
  }

  return postJournalEntry({
    tenantId: params.tenantId,
    description: `Invoice ${params.invoiceNumber} adjusted: ${params.reason}`,
    sourceType: 'invoice_adjusted',
    sourceId: `${params.invoiceId}:adjust:${crypto.randomUUID()}`,
    createdBy: params.createdBy,
    entryDate: params.entryDate,
    metadata: { invoiceNumber: params.invoiceNumber, revenueDelta, taxDelta },
    lines
  });
}

export async function postInvoiceReversed(params: {
  tenantId: string;
  invoiceId: string;
  invoiceNumber: string;
  total: number;
  tax?: number;
  reason: string;
  createdBy: string;
  entryDate?: string;
}) {
  if (params.total <= 0) return null;
  const tax = round(Math.max(0, params.tax || 0));
  const revenue = round(Math.max(0, params.total - tax));
  return postJournalEntry({
    tenantId: params.tenantId,
    description: `Invoice ${params.invoiceNumber} deleted: ${params.reason}`,
    sourceType: 'invoice_reversed',
    sourceId: `${params.invoiceId}:reverse:${crypto.randomUUID()}`,
    createdBy: params.createdBy,
    entryDate: params.entryDate,
    lines: [
      { accountCode: REVENUE_CODE, debit: revenue, memo: 'Service revenue reversed' },
      ...(tax > 0
        ? [{ accountCode: TAX_CODE, debit: tax, memo: 'Output tax reversed' }]
        : []),
      { accountCode: AR_CODE, credit: params.total, memo: 'Accounts receivable reversed' }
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
      { accountCode: AR_CODE, debit: oldAmount, memo: 'Receipt reversal - receivable restored' },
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
      { accountCode: AR_CODE, credit: newAmount, memo: 'Corrected receipt - receivable cleared' }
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
      { accountCode: AR_CODE, debit: amount, memo: 'Accounts receivable restored' },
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
  if (params.amount <= 0) return null;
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
      { accountCode: AR_CODE, credit: params.amount, memo: 'Accounts receivable cleared' }
    ]
  });
}

export async function postPaymentRestored(params: {
  tenantId: string;
  receiptId: string;
  receiptNumber: string;
  invoiceNumber: string;
  amount: number;
  method: string;
  restoredBy: string;
  entryDate?: string;
}) {
  if (params.amount <= 0) return null;
  return postJournalEntry({
    tenantId: params.tenantId,
    description: `Restored payment ${params.receiptNumber} for ${params.invoiceNumber}`,
    sourceType: 'payment_restored',
    sourceId: `${params.receiptId}:restore:${Date.now()}`,
    createdBy: params.restoredBy,
    entryDate: params.entryDate,
    lines: [
      {
        accountCode: paymentAccount(params.method),
        debit: params.amount,
        memo: `Restored payment received (${params.method})`
      },
      { accountCode: AR_CODE, credit: params.amount, memo: 'Accounts receivable restored' }
    ]
  });
}

export async function postInvoiceRestored(params: {
  tenantId: string;
  invoiceId: string;
  invoiceNumber: string;
  total: number;
  subtotal?: number;
  discount?: number;
  tax?: number;
  restoredBy: string;
  entryDate?: string;
}) {
  const tax = round(Math.max(0, params.tax || 0));
  const revenue = round(Math.max(0, params.total - tax));
  if (params.total <= 0) return null;
  return postJournalEntry({
    tenantId: params.tenantId,
    description: `Invoice ${params.invoiceNumber} restored from recycle bin`,
    sourceType: 'invoice_restored',
    sourceId: `${params.invoiceId}:restore:${Date.now()}`,
    createdBy: params.restoredBy,
    entryDate: params.entryDate,
    metadata: { invoiceNumber: params.invoiceNumber, restored: true },
    lines: [
      { accountCode: AR_CODE, debit: params.total, memo: 'Accounts receivable restored' },
      { accountCode: REVENUE_CODE, credit: revenue, memo: 'Diagnostic service revenue restored' },
      ...(tax > 0
        ? [{ accountCode: TAX_CODE, credit: tax, memo: 'Output tax restored' }]
        : [])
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
  payoutId?: string;
}) {
  if (params.amount <= 0) return null;
  return postJournalEntry({
    tenantId: params.tenantId,
    description: `Referral commission ${params.referralNumber} paid to ${params.physicianName}`,
    sourceType: 'commission_paid',
    sourceId: params.payoutId ? `${params.referralId}:${params.payoutId}` : params.referralId,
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

export async function postCommissionPayoutReversed(params: {
  tenantId: string;
  referralId: string;
  referralNumber: string;
  physicianName: string;
  payoutId: string;
  amount: number;
  method: string;
  createdBy: string;
  entryDate?: string;
}) {
  if (params.amount <= 0) return null;
  return postJournalEntry({
    tenantId: params.tenantId,
    description: `Referral commission ${params.referralNumber} payout reversed for ${params.physicianName}`,
    sourceType: 'commission_payout_reversed',
    sourceId: `${params.referralId}:${params.payoutId}:reversal`,
    createdBy: params.createdBy,
    entryDate: params.entryDate,
    lines: [
      {
        accountCode: paymentAccount(params.method),
        debit: params.amount,
        memo: 'Failed commission payout reversed'
      },
      { accountCode: '2100', credit: params.amount, memo: 'Commission payable restored' }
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

export async function postStaffEarningPaid(params: {
  tenantId: string;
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
    sourceId: `${params.earningId}:reverse:${crypto.randomUUID()}`,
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

export async function createManualJournal(params: {
  tenantId: string;
  entryDate: string;
  description: string;
  reference?: string;
  lines: JournalLineInput[];
  createdBy: string;
  metadata?: Record<string, unknown> | null;
}): Promise<JournalEntry> {
  const entry = await postJournalEntry({
    tenantId: params.tenantId,
    description: params.description,
    sourceType: 'manual_journal',
    sourceId: params.reference?.trim() || `manual-${crypto.randomUUID()}`,
    sourceModule: 'manual',
    createdBy: params.createdBy,
    entryDate: params.entryDate,
    metadata: params.metadata || null,
    lines: params.lines
  });
  if (!entry) throw new Error('The journal entry could not be posted.');
  return entry;
}

export async function reverseJournalEntry(params: {
  tenantId: string;
  entryId: string;
  reason: string;
  createdBy: string;
  entryDate?: string;
}): Promise<JournalEntry> {
  const rows = await db
    .select()
    .from(journalEntries)
    .where(and(eq(journalEntries.tenantId, params.tenantId), eq(journalEntries.id, params.entryId)))
    .limit(1);
  const original = rows[0];
  if (!original) throw new Error('Journal entry not found.');
  if (original.reversedBy) throw new Error('This journal entry has already been reversed.');
  if (original.status === 'void') throw new Error('A void journal entry cannot be reversed.');

  const lines = await db
    .select()
    .from(journalLines)
    .where(eq(journalLines.journalId, original.id));
  if (lines.length === 0) throw new Error('The journal entry has no lines.');

  const accounts = await ensureLedgerAccounts(params.tenantId);
  const reversalLines: JournalLineInput[] = lines.map((line) => {
    const account = accounts.get(
      Array.from(accounts.values()).find((item) => item.id === line.accountId)?.code || ''
    );
    if (!account) throw new Error('A ledger account on the original entry is missing.');
    return {
      accountCode: account.code,
      debit: line.credit,
      credit: line.debit,
      memo: `Reversal: ${line.memo || original.description}`
    };
  });

  const reversal = await postJournalEntry({
    tenantId: params.tenantId,
    description: `Reversal of ${original.entryNumber}: ${params.reason}`,
    sourceType: 'journal_reversal',
    sourceId: `${original.id}:reversal:${crypto.randomUUID()}`,
    sourceModule: 'manual',
    createdBy: params.createdBy,
    entryDate: params.entryDate || todayIso(),
    reversalOf: original.id,
    metadata: { reversedEntryId: original.id, reason: params.reason },
    lines: reversalLines
  });
  if (!reversal) throw new Error('The reversal could not be posted.');

  await db
    .update(journalEntries)
    .set({ reversedBy: reversal.id, reversalReason: params.reason })
    .where(and(eq(journalEntries.tenantId, params.tenantId), eq(journalEntries.id, original.id)));
  return reversal;
}

export async function listLedgerAccounts(tenantId: string): Promise<LedgerAccount[]> {
  return Array.from((await ensureLedgerAccounts(tenantId)).values()).sort((a, b) =>
    a.code.localeCompare(b.code)
  );
}

export async function createLedgerAccount(params: {
  tenantId: string;
  code: string;
  name: string;
  type: LedgerAccountType;
  normalBalance: NormalBalance;
  category?: AccountCategory;
  parentCode?: string | null;
  description?: string | null;
}): Promise<LedgerAccount> {
  const code = params.code.trim();
  const name = params.name.trim();
  if (!/^\d{3,6}$/.test(code)) throw new Error('Account code must contain 3 to 6 digits.');
  if (!name) throw new Error('Account name is required.');
  const accounts = await ensureLedgerAccounts(params.tenantId);
  if (accounts.has(code)) throw new Error(`Account code ${code} already exists.`);
  if (params.parentCode && !accounts.has(params.parentCode)) {
    throw new Error(`Parent account ${params.parentCode} does not exist.`);
  }
  const now = new Date().toISOString();
  const account: LedgerAccount = {
    id: `acct-${crypto.randomUUID()}`,
    tenantId: params.tenantId,
    code,
    name,
    type: params.type,
    normalBalance: params.normalBalance,
    category: params.category || categoryFor({ type: params.type, code, category: undefined }),
    parentCode: params.parentCode || null,
    description: params.description || null,
    isSystem: false,
    active: true,
    createdAt: now,
    updatedAt: now
  };
  await db.insert(ledgerAccounts).values(account);
  return account;
}

export async function updateLedgerAccount(params: {
  tenantId: string;
  id: string;
  name?: string;
  category?: AccountCategory;
  parentCode?: string | null;
  description?: string | null;
  active?: boolean;
}): Promise<LedgerAccount> {
  const rows = await db
    .select()
    .from(ledgerAccounts)
    .where(and(eq(ledgerAccounts.tenantId, params.tenantId), eq(ledgerAccounts.id, params.id)))
    .limit(1);
  const account = rows[0];
  if (!account) throw new Error('Ledger account not found.');
  if (account.isSystem && params.active === false) {
    throw new Error('System ledger accounts cannot be deactivated.');
  }
  if (account.isSystem && params.category && params.category !== account.category) {
    throw new Error('The classification of a system account cannot be changed.');
  }
  if (params.parentCode) {
    if (params.parentCode === account.code) {
      throw new Error('An account cannot be its own parent.');
    }
    const parent = await db
      .select({ id: ledgerAccounts.id })
      .from(ledgerAccounts)
      .where(and(eq(ledgerAccounts.tenantId, params.tenantId), eq(ledgerAccounts.code, params.parentCode)))
      .limit(1);
    if (!parent[0]) throw new Error(`Parent account ${params.parentCode} does not exist.`);
  }
  await db
    .update(ledgerAccounts)
    .set({
      name: params.name?.trim() || account.name,
      category: params.category || (account.category as AccountCategory),
      parentCode: params.parentCode === undefined ? account.parentCode : params.parentCode,
      description: params.description === undefined ? account.description : params.description,
      active: params.active === undefined ? account.active : params.active,
      updatedAt: new Date().toISOString()
    })
    .where(and(eq(ledgerAccounts.tenantId, params.tenantId), eq(ledgerAccounts.id, params.id)));
  return {
    ...(account as LedgerAccount),
    name: params.name?.trim() || account.name,
    category: params.category || (account.category as AccountCategory),
    parentCode: params.parentCode === undefined ? account.parentCode : params.parentCode,
    description: params.description === undefined ? account.description : params.description,
    active: params.active === undefined ? account.active : params.active,
    updatedAt: new Date().toISOString()
  };
}

export async function ensureMonthlyPeriods(tenantId: string, year: number): Promise<AccountingPeriod[]> {
  const now = new Date().toISOString();
  const monthNames = [
    'January',
    'February',
    'March',
    'April',
    'May',
    'June',
    'July',
    'August',
    'September',
    'October',
    'November',
    'December'
  ];
  const values = monthNames.map((month, index) => {
    const start = new Date(Date.UTC(year, index, 1)).toISOString().slice(0, 10);
    const end = new Date(Date.UTC(year, index + 1, 0)).toISOString().slice(0, 10);
    return {
      id: `period-${tenantId}-${year}-${String(index + 1).padStart(2, '0')}`,
      tenantId,
      name: `${month} ${year}`,
      startDate: start,
      endDate: end,
      status: 'open',
      closedBy: null,
      closedAt: null,
      reopenedBy: null,
      reopenedAt: null,
      createdAt: now
    };
  });
  await db.insert(accountingPeriods).values(values).onConflictDoNothing();
  return listAccountingPeriods(tenantId, year);
}

export async function listAccountingPeriods(
  tenantId: string,
  year?: number
): Promise<AccountingPeriod[]> {
  const all = await db
    .select()
    .from(accountingPeriods)
    .where(eq(accountingPeriods.tenantId, tenantId))
    .orderBy(desc(accountingPeriods.startDate));
  return (all as AccountingPeriod[]).filter((period) =>
    year ? period.startDate.startsWith(String(year)) : true
  );
}

export async function closeAccountingPeriod(params: {
  tenantId: string;
  periodId: string;
  closedBy: string;
}): Promise<AccountingPeriod> {
  const rows = await db
    .select()
    .from(accountingPeriods)
    .where(
      and(eq(accountingPeriods.tenantId, params.tenantId), eq(accountingPeriods.id, params.periodId))
    )
    .limit(1);
  if (!rows[0]) throw new Error('Accounting period not found.');
  if (rows[0].status === 'closed') return rows[0] as AccountingPeriod;

  const entries = await db
    .select({ id: journalEntries.id })
    .from(journalEntries)
    .where(
      and(
        eq(journalEntries.tenantId, params.tenantId),
        eq(journalEntries.status, 'posted'),
        gte(journalEntries.entryDate, rows[0].startDate),
        lte(journalEntries.entryDate, rows[0].endDate)
      )
    );
  if (entries.length > 0) {
    const lines = await db
      .select()
      .from(journalLines)
      .where(
        and(
          eq(journalLines.tenantId, params.tenantId),
          inArray(
            journalLines.journalId,
            entries.map((entry) => entry.id)
          )
        )
      );
    const totals = new Map<string, { debit: number; credit: number }>();
    for (const line of lines) {
      const current = totals.get(line.journalId) || { debit: 0, credit: 0 };
      current.debit = round(current.debit + line.debit);
      current.credit = round(current.credit + line.credit);
      totals.set(line.journalId, current);
    }
    const unbalanced = Array.from(totals.entries()).find(
      ([, total]) => Math.abs(total.debit - total.credit) > 0.01
    );
    if (unbalanced) {
      throw new Error(
        'The period contains an unbalanced journal entry. Correct it before closing the period.'
      );
    }
  }

  const now = new Date().toISOString();
  await db
    .update(accountingPeriods)
    .set({ status: 'closed', closedBy: params.closedBy, closedAt: now })
    .where(
      and(eq(accountingPeriods.tenantId, params.tenantId), eq(accountingPeriods.id, params.periodId))
    );
  return {
    ...(rows[0] as AccountingPeriod),
    status: 'closed',
    closedBy: params.closedBy,
    closedAt: now
  };
}

export async function reopenAccountingPeriod(params: {
  tenantId: string;
  periodId: string;
  reopenedBy: string;
}): Promise<AccountingPeriod> {
  const rows = await db
    .select()
    .from(accountingPeriods)
    .where(
      and(eq(accountingPeriods.tenantId, params.tenantId), eq(accountingPeriods.id, params.periodId))
    )
    .limit(1);
  if (!rows[0]) throw new Error('Accounting period not found.');
  const now = new Date().toISOString();
  await db
    .update(accountingPeriods)
    .set({ status: 'open', reopenedBy: params.reopenedBy, reopenedAt: now })
    .where(
      and(eq(accountingPeriods.tenantId, params.tenantId), eq(accountingPeriods.id, params.periodId))
    );
  return {
    ...(rows[0] as AccountingPeriod),
    status: 'open',
    reopenedBy: params.reopenedBy,
    reopenedAt: now
  };
}

function aggregate(accounts: LedgerAccount[], lines: JournalLine[]) {
  const accountById = new Map(accounts.map((account) => [account.id, account]));
  const totals = new Map<string, { debit: number; credit: number }>();
  for (const line of lines) {
    const current = totals.get(line.accountId) || { debit: 0, credit: 0 };
    current.debit = round(current.debit + line.debit);
    current.credit = round(current.credit + line.credit);
    totals.set(line.accountId, current);
  }
  return { accountById, totals };
}

function buildStatement(
  accounts: LedgerAccount[],
  lines: JournalLine[],
  type: LedgerAccountType,
  category?: AccountCategory
): FinancialStatementLine[] {
  const { accountById, totals } = aggregate(accounts, lines);
  const rows: FinancialStatementLine[] = [];
  for (const [accountId, total] of totals.entries()) {
    const account = accountById.get(accountId);
    if (!account || account.type !== type) continue;
    const accountCategory = categoryFor(account);
    if (category && accountCategory !== category) continue;
    const rawAmount =
      account.normalBalance === 'debit' ? total.debit - total.credit : total.credit - total.debit;
    const amount =
      (account.type === 'asset' && account.normalBalance === 'credit') ||
      (account.type === 'equity' && account.normalBalance === 'debit')
        ? -rawAmount
        : rawAmount;
    if (Math.abs(amount) < 0.005) continue;
    rows.push({
      accountCode: account.code,
      accountName: account.name,
      category: accountCategory,
      amount: round(amount)
    });
  }
  return rows.sort((a, b) => a.accountCode.localeCompare(b.accountCode));
}

function netProfitFromLines(accounts: LedgerAccount[], lines: JournalLine[]) {
  const revenue = buildStatement(accounts, lines, 'revenue');
  const expenses = buildStatement(accounts, lines, 'expense');
  return round(
    revenue.reduce((sum, line) => sum + line.amount, 0) -
      expenses.reduce((sum, line) => sum + line.amount, 0)
  );
}

function cashBalance(accounts: LedgerAccount[], lines: JournalLine[]) {
  const byCode = new Map(accounts.map((account) => [account.code, account]));
  const cashAccounts = CASH_CODES.map((code) => byCode.get(code)).filter(
    (account): account is LedgerAccount => Boolean(account)
  );
  const totals = aggregate(accounts, lines).totals;
  return round(
    cashAccounts.reduce((sum, account) => {
      const total = totals.get(account.id) || { debit: 0, credit: 0 };
      return sum + signedBalance(account, total.debit, total.credit);
    }, 0)
  );
}

function buildProfitAndLoss(accounts: LedgerAccount[], lines: JournalLine[]): ProfitAndLoss {
  const revenue = buildStatement(accounts, lines, 'revenue', 'operating_revenue');
  const otherIncome = buildStatement(accounts, lines, 'revenue', 'other_income');
  const costOfServices = buildStatement(accounts, lines, 'expense', 'cost_of_services');
  const operatingExpenses = buildStatement(accounts, lines, 'expense', 'operating_expense');
  const otherExpenses = [
    ...buildStatement(accounts, lines, 'expense', 'other_expense'),
    ...buildStatement(accounts, lines, 'expense', 'finance_cost')
  ];
  const totalRevenue = round(revenue.reduce((sum, line) => sum + line.amount, 0));
  const totalOtherIncome = round(otherIncome.reduce((sum, line) => sum + line.amount, 0));
  const totalCostOfServices = round(costOfServices.reduce((sum, line) => sum + line.amount, 0));
  const totalOperatingExpenses = round(
    operatingExpenses.reduce((sum, line) => sum + line.amount, 0)
  );
  const totalOtherExpenses = round(otherExpenses.reduce((sum, line) => sum + line.amount, 0));
  const grossProfit = round(totalRevenue - totalCostOfServices);
  const operatingProfit = round(grossProfit - totalOperatingExpenses);
  const totalExpenses = round(totalCostOfServices + totalOperatingExpenses + totalOtherExpenses);
  const netProfit = round(totalRevenue + totalOtherIncome - totalExpenses);
  return {
    revenue,
    costOfServices,
    operatingExpenses,
    otherIncome,
    otherExpenses,
    expenses: [...costOfServices, ...operatingExpenses, ...otherExpenses],
    totalRevenue,
    totalCostOfServices,
    grossProfit,
    grossMargin: totalRevenue > 0 ? round((grossProfit / totalRevenue) * 100) : 0,
    totalOperatingExpenses,
    operatingProfit,
    totalOtherIncome,
    totalOtherExpenses,
    totalExpenses,
    netProfit,
    netMargin: totalRevenue > 0 ? round((netProfit / totalRevenue) * 100) : 0
  };
}

function buildBalanceSheet(
  accounts: LedgerAccount[],
  allLines: JournalLine[],
  beforeLines: JournalLine[],
  periodLines: JournalLine[]
): BalanceSheet {
  const currentAssets = buildStatement(accounts, allLines, 'asset', 'current_asset');
  const nonCurrentAssets = buildStatement(accounts, allLines, 'asset', 'non_current_asset');
  const currentLiabilities = buildStatement(accounts, allLines, 'liability', 'current_liability');
  const nonCurrentLiabilities = buildStatement(
    accounts,
    allLines,
    'liability',
    'non_current_liability'
  );
  const equityAccounts = buildStatement(accounts, allLines, 'equity');
  const retainedEarnings = netProfitFromLines(accounts, beforeLines);
  const currentEarnings = netProfitFromLines(accounts, periodLines);
  const equity = [...equityAccounts];
  if (Math.abs(retainedEarnings) > 0.005) {
    equity.push({
      accountCode: '3998',
      accountName: 'Retained earnings brought forward',
      amount: retainedEarnings
    });
  }
  if (Math.abs(currentEarnings) > 0.005) {
    equity.push({
      accountCode: '3999',
      accountName: 'Current period earnings',
      amount: currentEarnings
    });
  }
  const totalCurrentAssets = round(currentAssets.reduce((sum, line) => sum + line.amount, 0));
  const totalNonCurrentAssets = round(nonCurrentAssets.reduce((sum, line) => sum + line.amount, 0));
  const totalAssets = round(totalCurrentAssets + totalNonCurrentAssets);
  const totalCurrentLiabilities = round(
    currentLiabilities.reduce((sum, line) => sum + line.amount, 0)
  );
  const totalNonCurrentLiabilities = round(
    nonCurrentLiabilities.reduce((sum, line) => sum + line.amount, 0)
  );
  const totalLiabilities = round(totalCurrentLiabilities + totalNonCurrentLiabilities);
  const totalEquity = round(equity.reduce((sum, line) => sum + line.amount, 0));
  const totalLiabilitiesAndEquity = round(totalLiabilities + totalEquity);
  return {
    currentAssets,
    nonCurrentAssets,
    assets: [...currentAssets, ...nonCurrentAssets],
    currentLiabilities,
    nonCurrentLiabilities,
    liabilities: [...currentLiabilities, ...nonCurrentLiabilities],
    equity,
    retainedEarnings,
    currentEarnings,
    totalCurrentAssets,
    totalNonCurrentAssets,
    totalAssets,
    totalCurrentLiabilities,
    totalNonCurrentLiabilities,
    totalLiabilities,
    totalEquity,
    totalLiabilitiesAndEquity,
    difference: round(totalAssets - totalLiabilitiesAndEquity)
  };
}

function buildCashFlow(
  accounts: LedgerAccount[],
  allLines: JournalLine[],
  beforeLines: JournalLine[],
  periodLines: JournalLine[],
  netProfit: number
): CashFlowStatement {
  const cashCodes = new Set(CASH_CODES);
  const aggregatePeriod = aggregate(accounts, periodLines).totals;
  const openingCash = cashBalance(accounts, beforeLines);
  const closingCash = cashBalance(accounts, allLines);
  const operatingActivities: CashFlowLine[] = [
    { label: 'Net profit for the period', amount: netProfit }
  ];
  const investingActivities: CashFlowLine[] = [];
  const financingActivities: CashFlowLine[] = [];

  for (const account of accounts) {
    if (cashCodes.has(account.code)) continue;
    const total = aggregatePeriod.get(account.id);
    if (!total) continue;
    const movement = signedBalance(account, total.debit, total.credit);
    if (Math.abs(movement) < 0.005) continue;
    const category = categoryFor(account);

    if (
      DEPRECIATION_CODES.includes(account.code) &&
      account.type === 'expense'
    ) {
      operatingActivities.push({ label: `Add back ${account.name}`, amount: movement });
      continue;
    }
    if (category === 'current_asset') {
      operatingActivities.push({ label: `Movement in ${account.name}`, amount: round(-movement) });
      continue;
    }
    if (category === 'current_liability') {
      operatingActivities.push({ label: `Movement in ${account.name}`, amount: movement });
      continue;
    }
    if (category === 'non_current_asset' && account.normalBalance === 'debit') {
      investingActivities.push({ label: `Movement in ${account.name}`, amount: round(-movement) });
      continue;
    }
    if (category === 'non_current_liability' || category === 'equity') {
      const financingAmount =
        category === 'equity' && account.normalBalance === 'debit' ? -movement : movement;
      financingActivities.push({ label: `Movement in ${account.name}`, amount: financingAmount });
    }
  }

  const netOperating = round(operatingActivities.reduce((sum, line) => sum + line.amount, 0));
  const netInvesting = round(investingActivities.reduce((sum, line) => sum + line.amount, 0));
  const netFinancing = round(financingActivities.reduce((sum, line) => sum + line.amount, 0));
  const netChange = round(netOperating + netInvesting + netFinancing);
  return {
    operatingActivities,
    investingActivities,
    financingActivities,
    netOperating,
    netInvesting,
    netFinancing,
    netChange,
    openingCash,
    closingCash,
    difference: round(openingCash + netChange - closingCash)
  };
}

function emptyBuckets(): AgingBuckets {
  return { current: 0, days1To30: 0, days31To60: 0, days61To90: 0, over90: 0, total: 0 };
}

async function buildReceivableAging(tenantId: string, to: string): Promise<ReceivableAgingRow[]> {
  const invoiceRows = await db
    .select()
    .from(invoices)
    .where(eq(invoices.tenantId, tenantId));
  const rows = new Map<string, ReceivableAgingRow>();
  for (const invoice of invoiceRows) {
    if (invoice.createdAt.slice(0, 10) > to) continue;
    const paidAsOf = (invoice.payments || [])
      .filter((payment) => payment.paidAt.slice(0, 10) <= to)
      .reduce((sum, payment) => sum + Number(payment.amount || 0), 0);
    const balance = round(Number(invoice.total || 0) - paidAsOf);
    if (balance <= 0.005) continue;
    const dueDate = addDays(invoice.createdAt.slice(0, 10), 30);
    const daysLate = daysBetween(dueDate, to);
    const key = invoice.patientId || invoice.patientName;
    const row =
      rows.get(key) ||
      ({
        patientId: invoice.patientId,
        patientName: invoice.patientName,
        invoiceCount: 0,
        ...emptyBuckets()
      } as ReceivableAgingRow);
    row.invoiceCount += 1;
    row.total = round(row.total + balance);
    if (daysLate <= 0) row.current = round(row.current + balance);
    else if (daysLate <= 30) row.days1To30 = round(row.days1To30 + balance);
    else if (daysLate <= 60) row.days31To60 = round(row.days31To60 + balance);
    else if (daysLate <= 90) row.days61To90 = round(row.days61To90 + balance);
    else row.over90 = round(row.over90 + balance);
    rows.set(key, row);
  }
  return Array.from(rows.values()).sort((a, b) => b.total - a.total);
}

function buildPayableAging(
  accounts: LedgerAccount[],
  entries: Array<{ id: string; entryDate: string }>,
  allLines: JournalLine[],
  to: string
): PayableAgingRow[] {
  const entryDate = new Map(entries.map((entry) => [entry.id, entry.entryDate]));
  const accountById = new Map(accounts.map((account) => [account.id, account]));
  const linesByAccount = new Map<string, JournalLine[]>();
  for (const line of allLines) {
    if (!entryDate.has(line.journalId)) continue;
    const list = linesByAccount.get(line.accountId) || [];
    list.push(line);
    linesByAccount.set(line.accountId, list);
  }
  const rows: PayableAgingRow[] = [];
  for (const [accountId, lines] of linesByAccount) {
    const account = accountById.get(accountId);
    if (!account || account.type !== 'liability' || categoryFor(account) !== 'current_liability') continue;
    const sorted = [...lines].sort((a, b) => {
      const dateA = entryDate.get(a.journalId) || '';
      const dateB = entryDate.get(b.journalId) || '';
      if (dateA !== dateB) return dateA.localeCompare(dateB);
      return a.id.localeCompare(b.id);
    });
    const lots: Array<{ date: string; amount: number }> = [];
    for (const line of sorted) {
      if (line.credit > 0) lots.push({ date: entryDate.get(line.journalId) || to, amount: line.credit });
      let debit = line.debit;
      while (debit > 0.005 && lots.length > 0) {
        const lot = lots[0];
        const applied = Math.min(lot.amount, debit);
        lot.amount = round(lot.amount - applied);
        debit = round(debit - applied);
        if (lot.amount <= 0.005) lots.shift();
      }
    }
    const buckets = emptyBuckets();
    for (const lot of lots) {
      const due = addDays(lot.date, 30);
      const daysLate = daysBetween(due, to);
      buckets.total = round(buckets.total + lot.amount);
      if (daysLate <= 0) buckets.current = round(buckets.current + lot.amount);
      else if (daysLate <= 30) buckets.days1To30 = round(buckets.days1To30 + lot.amount);
      else if (daysLate <= 60) buckets.days31To60 = round(buckets.days31To60 + lot.amount);
      else if (daysLate <= 90) buckets.days61To90 = round(buckets.days61To90 + lot.amount);
      else buckets.over90 = round(buckets.over90 + lot.amount);
    }
    if (buckets.total > 0.005) {
      rows.push({
        accountCode: account.code,
        accountName: account.name,
        ...buckets
      });
    }
  }
  return rows.sort((a, b) => b.total - a.total);
}

function buildTaxSummary(accounts: LedgerAccount[], periodLines: JournalLine[], allLines: JournalLine[], revenue: number): TaxSummary {
  const taxAccount = accounts.find((account) => account.code === TAX_CODE);
  const periodTotals = taxAccount ? aggregate(accounts, periodLines).totals.get(taxAccount.id) : undefined;
  const allTotals = taxAccount ? aggregate(accounts, allLines).totals.get(taxAccount.id) : undefined;
  const outputTax = round(periodTotals?.credit || 0);
  const taxPaid = round(periodTotals?.debit || 0);
  const taxPayableBalance = taxAccount
    ? signedBalance(taxAccount, allTotals?.debit || 0, allTotals?.credit || 0)
    : 0;
  return {
    outputTax,
    taxPaid,
    netTax: round(outputTax - taxPaid),
    taxPayableBalance,
    taxableRevenue: revenue,
    effectiveRate: revenue > 0 ? round((outputTax / revenue) * 100) : 0
  };
}

function buildCashAccounts(accounts: LedgerAccount[], allLines: JournalLine[]): CashAccountBalance[] {
  const totals = aggregate(accounts, allLines).totals;
  return CASH_CODES.map((code) => {
    const account = accounts.find((item) => item.code === code);
    if (!account) return null;
    const total = totals.get(account.id) || { debit: 0, credit: 0 };
    return {
      code: account.code,
      name: account.name,
      balance: signedBalance(account, total.debit, total.credit)
    };
  }).filter((row): row is CashAccountBalance => Boolean(row));
}

function buildTrialBalance(
  accounts: LedgerAccount[],
  beforeLines: JournalLine[],
  periodLines: JournalLine[],
  allLines: JournalLine[]
): TrialBalanceRow[] {
  const accountById = new Map(accounts.map((account) => [account.id, account]));
  const opening = aggregate(accounts, beforeLines).totals;
  const period = aggregate(accounts, periodLines).totals;
  const closing = aggregate(accounts, allLines).totals;
  const ids = new Set<string>([...opening.keys(), ...period.keys(), ...closing.keys()]);
  const rows: TrialBalanceRow[] = [];
  for (const accountId of ids) {
    const account = accountById.get(accountId);
    if (!account) continue;
    const openTotal = opening.get(accountId) || { debit: 0, credit: 0 };
    const periodTotal = period.get(accountId) || { debit: 0, credit: 0 };
    const closeTotal = closing.get(accountId) || { debit: 0, credit: 0 };
    rows.push({
      accountCode: account.code,
      accountName: account.name,
      type: account.type,
      category: categoryFor(account),
      normalBalance: account.normalBalance,
      openingBalance: signedBalance(account, openTotal.debit, openTotal.credit),
      periodDebit: periodTotal.debit,
      periodCredit: periodTotal.credit,
      debit: closeTotal.debit,
      credit: closeTotal.credit,
      balance: signedBalance(account, closeTotal.debit, closeTotal.credit),
      closingBalance: signedBalance(account, closeTotal.debit, closeTotal.credit)
    });
  }
  return rows.sort((a, b) => a.accountCode.localeCompare(b.accountCode));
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
    .limit(500);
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
    status: (entry.status || 'posted') as JournalEntry['status'],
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
  })) as JournalEntry[];
}

export async function getGeneralLedger(
  tenantId: string,
  accountCode: string,
  from: string,
  to: string
): Promise<GeneralLedgerReport> {
  const accounts = await ensureLedgerAccounts(tenantId);
  const account = accounts.get(accountCode);
  if (!account) throw new Error(`Ledger account ${accountCode} not found.`);

  const entries = await db
    .select()
    .from(journalEntries)
    .where(
      and(
        eq(journalEntries.tenantId, tenantId),
        lte(journalEntries.entryDate, to),
        eq(journalEntries.status, 'posted')
      )
    )
    .orderBy(journalEntries.entryDate, journalEntries.createdAt);
  const entryById = new Map(entries.map((entry) => [entry.id, entry]));
  const lines = entries.length
    ? await db
        .select()
        .from(journalLines)
        .where(
          and(
            eq(journalLines.tenantId, tenantId),
            eq(journalLines.accountId, account.id),
            inArray(
              journalLines.journalId,
              entries.map((entry) => entry.id)
            )
          )
        )
    : [];

  const ordered = [...lines].sort((a, b) => {
    const entryA = entryById.get(a.journalId);
    const entryB = entryById.get(b.journalId);
    if (!entryA || !entryB) return 0;
    if (entryA.entryDate !== entryB.entryDate) return entryA.entryDate.localeCompare(entryB.entryDate);
    return entryA.createdAt.localeCompare(entryB.createdAt);
  });

  let openingBalance = 0;
  let totalDebit = 0;
  let totalCredit = 0;
  let runningBalance = 0;
  const reportLines: GeneralLedgerLine[] = [];
  for (const line of ordered) {
    const entry = entryById.get(line.journalId);
    if (!entry) continue;
    if (entry.entryDate < from) {
      openingBalance = round(openingBalance + signedBalance(account, line.debit, line.credit));
      continue;
    }
    totalDebit = round(totalDebit + line.debit);
    totalCredit = round(totalCredit + line.credit);
    runningBalance = round(runningBalance + signedBalance(account, line.debit, line.credit));
    reportLines.push({
      id: line.id,
      entryId: entry.id,
      entryNumber: entry.entryNumber,
      entryDate: entry.entryDate,
      description: entry.description,
      sourceType: entry.sourceType,
      memo: line.memo,
      debit: line.debit,
      credit: line.credit,
      runningBalance: round(openingBalance + runningBalance)
    });
  }
  runningBalance = round(openingBalance + runningBalance);
  return {
    account,
    from,
    to,
    openingBalance: round(openingBalance),
    closingBalance: runningBalance,
    totalDebit,
    totalCredit,
    lines: reportLines
  };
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
        lte(journalEntries.entryDate, to),
        eq(journalEntries.status, 'posted')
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
  const entryDateById = new Map(allEntries.map((entry) => [entry.id, entry.entryDate]));
  const beforeLines = allLines.filter(
    (line) => (entryDateById.get(line.journalId) || '') < from
  );
  const periodLines = allLines.filter((line) => {
    const date = entryDateById.get(line.journalId) || '';
    return date >= from && date <= to;
  });

  const trialBalance = buildTrialBalance(accounts, beforeLines, periodLines, allLines);
  const profitAndLoss = buildProfitAndLoss(accounts, periodLines);
  const balanceSheet = buildBalanceSheet(accounts, allLines, beforeLines, periodLines);
  const cashFlow = buildCashFlow(
    accounts,
    allLines,
    beforeLines,
    periodLines,
    profitAndLoss.netProfit
  );
  const receivableAging = await buildReceivableAging(tenantId, to);
  const payableAging = buildPayableAging(accounts, allEntries, allLines, to);
  const taxSummary = buildTaxSummary(
    accounts,
    periodLines,
    allLines,
    profitAndLoss.totalRevenue
  );
  const cashAccounts = buildCashAccounts(accounts, allLines);

  const totalDebit = round(allLines.reduce((sum, line) => sum + line.debit, 0));
  const totalCredit = round(allLines.reduce((sum, line) => sum + line.credit, 0));
  const unbalancedJournals = allEntries.filter((entry) => {
    const lines = allLines.filter((line) => line.journalId === entry.id);
    const debit = round(lines.reduce((sum, line) => sum + line.debit, 0));
    const credit = round(lines.reduce((sum, line) => sum + line.credit, 0));
    return Math.abs(debit - credit) > 0.01;
  }).length;

  const year = Number(to.slice(0, 4));
  const periods = await listAccountingPeriods(tenantId, year);
  const checks: AccountingChecks = {
    trialBalanceDifference: round(Math.abs(totalDebit - totalCredit)),
    equationDifference: balanceSheet.difference,
    cashFlowDifference: cashFlow.difference,
    unbalancedJournals,
    postedJournals: allEntries.length,
    openPeriods: periods.filter((period) => period.status === 'open').length,
    closedPeriods: periods.filter((period) => period.status === 'closed').length
  };

  return {
    accounts,
    journal,
    trialBalance,
    profitAndLoss,
    balanceSheet,
    cashFlow,
    receivableAging,
    payableAging,
    taxSummary,
    cashAccounts,
    checks,
    from,
    to
  };
}
