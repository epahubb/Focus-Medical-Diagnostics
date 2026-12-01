export type LedgerAccountType = 'asset' | 'liability' | 'equity' | 'revenue' | 'expense';
export type NormalBalance = 'debit' | 'credit';

export interface LedgerAccount {
  id: string;
  tenantId: string;
  code: string;
  name: string;
  type: LedgerAccountType;
  normalBalance: NormalBalance;
  active: boolean;
  createdAt: string;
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
  createdBy: string;
  createdAt: string;
  reversalOf?: string | null;
  lines: JournalLine[];
}

export interface TrialBalanceRow {
  accountCode: string;
  accountName: string;
  type: LedgerAccountType;
  debit: number;
  credit: number;
  balance: number;
  normalBalance: NormalBalance;
}

export interface FinancialStatementLine {
  accountCode: string;
  accountName: string;
  amount: number;
}

export interface ProfitAndLoss {
  revenue: FinancialStatementLine[];
  expenses: FinancialStatementLine[];
  totalRevenue: number;
  totalExpenses: number;
  netProfit: number;
}

export interface BalanceSheet {
  assets: FinancialStatementLine[];
  liabilities: FinancialStatementLine[];
  equity: FinancialStatementLine[];
  totalAssets: number;
  totalLiabilities: number;
  totalEquity: number;
}

export interface AccountingOverview {
  accounts: LedgerAccount[];
  journal: JournalEntry[];
  trialBalance: TrialBalanceRow[];
  profitAndLoss: ProfitAndLoss;
  balanceSheet: BalanceSheet;
  from: string;
  to: string;
}
