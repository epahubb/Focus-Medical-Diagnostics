export type LedgerAccountType = 'asset' | 'liability' | 'equity' | 'revenue' | 'expense';
export type NormalBalance = 'debit' | 'credit';

export type AccountCategory =
  | 'current_asset'
  | 'non_current_asset'
  | 'current_liability'
  | 'non_current_liability'
  | 'equity'
  | 'operating_revenue'
  | 'other_income'
  | 'cost_of_services'
  | 'operating_expense'
  | 'other_expense'
  | 'finance_cost'
  | 'general';

export type JournalEntryStatus = 'posted' | 'draft' | 'void';

export interface LedgerAccount {
  id: string;
  tenantId: string;
  code: string;
  name: string;
  type: LedgerAccountType;
  normalBalance: NormalBalance;
  category?: AccountCategory;
  parentCode?: string | null;
  description?: string | null;
  isSystem?: boolean;
  active: boolean;
  createdAt: string;
  updatedAt?: string | null;
}

export interface JournalLine {
  id: string;
  tenantId: string;
  journalId: string;
  accountId: string;
  accountCode?: string;
  accountName?: string;
  debit: number;
  credit: number;
  memo?: string | null;
}

export interface JournalEntry {
  id: string;
  tenantId: string;
  entryNumber: string;
  entryDate: string;
  description: string;
  sourceType: string;
  sourceId?: string | null;
  sourceModule?: string | null;
  status?: JournalEntryStatus;
  currency?: string;
  createdBy: string;
  createdAt: string;
  postedBy?: string | null;
  postedAt?: string | null;
  reversalOf?: string | null;
  reversalReason?: string | null;
  reversedBy?: string | null;
  metadata?: Record<string, unknown> | null;
  lines: JournalLine[];
}

export interface TrialBalanceRow {
  accountCode: string;
  accountName: string;
  type: LedgerAccountType;
  category?: AccountCategory;
  normalBalance: NormalBalance;
  openingBalance: number;
  periodDebit: number;
  periodCredit: number;
  debit: number;
  credit: number;
  balance: number;
  closingBalance: number;
}

export interface FinancialStatementLine {
  accountCode: string;
  accountName: string;
  amount: number;
  category?: AccountCategory;
}

export interface ProfitAndLoss {
  revenue: FinancialStatementLine[];
  costOfServices: FinancialStatementLine[];
  operatingExpenses: FinancialStatementLine[];
  otherIncome: FinancialStatementLine[];
  otherExpenses: FinancialStatementLine[];
  expenses: FinancialStatementLine[];
  totalRevenue: number;
  totalCostOfServices: number;
  grossProfit: number;
  grossMargin: number;
  totalOperatingExpenses: number;
  operatingProfit: number;
  totalOtherIncome: number;
  totalOtherExpenses: number;
  totalExpenses: number;
  netProfit: number;
  netMargin: number;
}

export interface BalanceSheet {
  currentAssets: FinancialStatementLine[];
  nonCurrentAssets: FinancialStatementLine[];
  assets: FinancialStatementLine[];
  currentLiabilities: FinancialStatementLine[];
  nonCurrentLiabilities: FinancialStatementLine[];
  liabilities: FinancialStatementLine[];
  equity: FinancialStatementLine[];
  retainedEarnings: number;
  currentEarnings: number;
  totalCurrentAssets: number;
  totalNonCurrentAssets: number;
  totalAssets: number;
  totalCurrentLiabilities: number;
  totalNonCurrentLiabilities: number;
  totalLiabilities: number;
  totalEquity: number;
  totalLiabilitiesAndEquity: number;
  difference: number;
}

export interface CashFlowLine {
  label: string;
  amount: number;
}

export interface CashFlowStatement {
  operatingActivities: CashFlowLine[];
  investingActivities: CashFlowLine[];
  financingActivities: CashFlowLine[];
  netOperating: number;
  netInvesting: number;
  netFinancing: number;
  netChange: number;
  openingCash: number;
  closingCash: number;
  difference: number;
}

export interface AgingBuckets {
  current: number;
  days1To30: number;
  days31To60: number;
  days61To90: number;
  over90: number;
  total: number;
}

export interface ReceivableAgingRow extends AgingBuckets {
  patientId: string;
  patientName: string;
  invoiceCount: number;
}

export interface PayableAgingRow extends AgingBuckets {
  accountCode: string;
  accountName: string;
}

export interface TaxSummary {
  outputTax: number;
  taxPaid: number;
  netTax: number;
  taxPayableBalance: number;
  taxableRevenue: number;
  effectiveRate: number;
}

export interface CashAccountBalance {
  code: string;
  name: string;
  balance: number;
}

export interface AccountingChecks {
  trialBalanceDifference: number;
  equationDifference: number;
  cashFlowDifference: number;
  unbalancedJournals: number;
  postedJournals: number;
  openPeriods: number;
  closedPeriods: number;
}

export interface AccountingPeriod {
  id: string;
  tenantId: string;
  name: string;
  startDate: string;
  endDate: string;
  status: 'open' | 'closed';
  closedBy?: string | null;
  closedAt?: string | null;
  reopenedBy?: string | null;
  reopenedAt?: string | null;
  createdAt: string;
}

export interface AccountingOverview {
  accounts: LedgerAccount[];
  journal: JournalEntry[];
  trialBalance: TrialBalanceRow[];
  profitAndLoss: ProfitAndLoss;
  balanceSheet: BalanceSheet;
  cashFlow: CashFlowStatement;
  receivableAging: ReceivableAgingRow[];
  payableAging: PayableAgingRow[];
  taxSummary: TaxSummary;
  cashAccounts: CashAccountBalance[];
  checks: AccountingChecks;
  from: string;
  to: string;
}

export interface GeneralLedgerLine {
  id: string;
  entryId: string;
  entryNumber: string;
  entryDate: string;
  description: string;
  sourceType: string;
  memo?: string | null;
  debit: number;
  credit: number;
  runningBalance: number;
}

export interface GeneralLedgerReport {
  account: LedgerAccount;
  from: string;
  to: string;
  openingBalance: number;
  closingBalance: number;
  totalDebit: number;
  totalCredit: number;
  lines: GeneralLedgerLine[];
}

export interface JournalLineInput {
  accountCode: string;
  debit?: number;
  credit?: number;
  memo?: string;
}

export type ExpenseStatus = 'posted' | 'reversed';

export interface ExpenseRecord {
  id: string;
  tenantId: string;
  branchId: string;
  expenseNumber: string;
  expenseDate: string;
  category: string;
  accountCode: string;
  payee?: string | null;
  description: string;
  amount: number;
  taxAmount: number;
  paymentMethod: string;
  reference?: string | null;
  attachmentId?: string | null;
  attachmentName?: string | null;
  attachmentUrl?: string | null;
  status: ExpenseStatus;
  journalEntryId?: string | null;
  reversalJournalEntryId?: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt?: string | null;
}

export interface ExpenseBreakdownRow {
  category: string;
  accountCode: string;
  amount: number;
  count: number;
  share: number;
  cumulative: number;
}

export interface ExpenseBreakdown {
  from: string;
  to: string;
  total: number;
  count: number;
  categories: ExpenseBreakdownRow[];
}
