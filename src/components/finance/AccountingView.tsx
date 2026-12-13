import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  BadgeCheck,
  Banknote,
  BookOpen,
  Building2,
  CalendarDays,
  CheckCircle2,
  CreditCard,
  Download,
  FileSpreadsheet,
  Landmark,
  Loader2,
  Lock,
  LockOpen,
  Pencil,
  Percent,
  Plus,
  Printer,
  RefreshCw,
  Scale,
  ShieldCheck,
  TrendingUp,
  Undo2,
  Wallet,
  X,
  XCircle
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { roleHasPermission } from '../../config/rbacCatalog';
import { getAuthToken } from '../../utils/authTokenStore';
import { fetchWithStepUp } from '../../utils/stepUpBridge';
import { confirmMessage } from '../../utils/confirmDialog';
import { LeftDrawer } from '../common/LeftDrawer';
import { PaginatedTableRows } from '../common/TablePagination';
import type {
  AccountCategory,
  AccountingOverview,
  AccountingPeriod,
  FinancialStatementLine,
  GeneralLedgerReport,
  JournalEntry,
  LedgerAccount,
  LedgerAccountType,
  NormalBalance
} from '../../types/accounting';

type Tab =
  | 'overview'
  | 'trial'
  | 'pnl'
  | 'balance'
  | 'cashflow'
  | 'ledger'
  | 'aging'
  | 'tax'
  | 'journal'
  | 'accounts'
  | 'periods';

const TABS: Array<{ id: Tab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'overview', label: 'Overview', icon: Landmark },
  { id: 'trial', label: 'Trial balance', icon: Scale },
  { id: 'pnl', label: 'Profit & loss', icon: TrendingUp },
  { id: 'balance', label: 'Balance sheet', icon: Building2 },
  { id: 'cashflow', label: 'Cash flow', icon: Banknote },
  { id: 'ledger', label: 'General ledger', icon: BookOpen },
  { id: 'aging', label: 'Aging', icon: CalendarDays },
  { id: 'tax', label: 'Tax', icon: Percent },
  { id: 'journal', label: 'Journal', icon: FileSpreadsheet },
  { id: 'accounts', label: 'Chart of accounts', icon: ShieldCheck },
  { id: 'periods', label: 'Period close', icon: Lock }
];

const ACCOUNT_TYPES: Array<{ value: LedgerAccountType; label: string }> = [
  { value: 'asset', label: 'Asset' },
  { value: 'liability', label: 'Liability' },
  { value: 'equity', label: 'Equity' },
  { value: 'revenue', label: 'Revenue' },
  { value: 'expense', label: 'Expense' }
];

const CATEGORY_OPTIONS: Array<{ value: AccountCategory; label: string }> = [
  { value: 'current_asset', label: 'Current asset' },
  { value: 'non_current_asset', label: 'Non-current asset' },
  { value: 'current_liability', label: 'Current liability' },
  { value: 'non_current_liability', label: 'Non-current liability' },
  { value: 'equity', label: 'Equity' },
  { value: 'operating_revenue', label: 'Operating revenue' },
  { value: 'other_income', label: 'Other income' },
  { value: 'cost_of_services', label: 'Cost of services' },
  { value: 'operating_expense', label: 'Operating expense' },
  { value: 'other_expense', label: 'Other expense' },
  { value: 'finance_cost', label: 'Finance cost' },
  { value: 'general', label: 'General' }
];

const CATEGORY_LABELS: Record<AccountCategory, string> = Object.fromEntries(
  CATEGORY_OPTIONS.map((option) => [option.value, option.label])
) as Record<AccountCategory, string>;

const money = (currency: string, value: number) =>
  `${currency} ${Number(value || 0).toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })}`;

const moneySigned = (currency: string, value: number) =>
  Number(value || 0) < -0.005
    ? `(${money(currency, Math.abs(value))})`
    : money(currency, value);

const iso = (date: Date) => date.toISOString().slice(0, 10);
const firstDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), 1);
const lastDay = (date: Date) => new Date(date.getFullYear(), date.getMonth() + 1, 0);
const defaultCategory = (type: LedgerAccountType): AccountCategory => {
  if (type === 'asset') return 'current_asset';
  if (type === 'liability') return 'current_liability';
  if (type === 'equity') return 'equity';
  if (type === 'revenue') return 'operating_revenue';
  return 'operating_expense';
};
const normalBalanceFor = (type: LedgerAccountType): NormalBalance =>
  type === 'asset' || type === 'expense' ? 'debit' : 'credit';

async function requestJson<T>(path: string): Promise<T> {
  const token = getAuthToken();
  const headers: Record<string, string> = { 'X-Requested-With': 'TeapCare-SPA' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await fetch(path, { credentials: 'include', headers });
  const json = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error((json as { error?: string }).error || 'The accounting service could not be reached.');
  }
  return json as T;
}

async function sendJson<T>(path: string, method: 'POST' | 'PATCH', body: unknown): Promise<T> {
  const token = getAuthToken();
  const response = await fetchWithStepUp(path, {
    method,
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'TeapCare-SPA',
      ...(token ? { Authorization: `Bearer ${token}` } : {})
    },
    body: JSON.stringify(body)
  });
  const json = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error((json as { error?: string }).error || 'The request could not be completed.');
  }
  return json as T;
}

const downloadCsv = (filename: string, rows: (string | number)[][]) => {
  const escape = (value: string | number) => `"${String(value).replace(/"/g, '""')}"`;
  const csv = rows.map((row) => row.map(escape).join(',')).join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(link.href);
};

const SectionCard: React.FC<{
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}> = ({ title, subtitle, action, children, className = '' }) => (
  <section
    className={`overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#131924] ${className}`}
  >
    <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 px-4 py-3 dark:border-slate-800">
      <div>
        <h3 className="text-sm font-bold text-slate-900 dark:text-white">{title}</h3>
        {subtitle && <p className="text-[10px] font-medium text-slate-400">{subtitle}</p>}
      </div>
      {action}
    </div>
    {children}
  </section>
);

const StatementRows: React.FC<{
  lines: FinancialStatementLine[];
  currency: string;
  emptyLabel?: string;
}> = ({ lines, currency, emptyLabel = 'No activity in this period.' }) => (
  <div className="divide-y divide-slate-100 dark:divide-slate-800">
    {lines.map((line) => (
      <div key={line.accountCode} className="flex items-center justify-between gap-3 px-4 py-2.5 text-xs">
        <div className="flex min-w-0 items-center gap-2">
          <span className="font-mono text-[10px] text-slate-400">{line.accountCode}</span>
          <span className="truncate text-slate-600 dark:text-slate-300">{line.accountName}</span>
        </div>
        <span className="shrink-0 font-mono font-semibold text-slate-800 dark:text-slate-100">
          {moneySigned(currency, line.amount)}
        </span>
      </div>
    ))}
    {lines.length === 0 && (
      <div className="px-4 py-6 text-center text-[11px] text-slate-400">{emptyLabel}</div>
    )}
  </div>
);

const SubtotalRow: React.FC<{ label: string; value: string; strong?: boolean }> = ({
  label,
  value,
  strong
}) => (
  <div
    className={`flex items-center justify-between gap-3 border-t border-slate-200 px-4 py-3 text-xs dark:border-slate-800 ${
      strong
        ? 'bg-slate-900 font-black text-white dark:bg-slate-100 dark:text-slate-900'
        : 'bg-slate-50 font-bold text-slate-800 dark:bg-slate-900/60 dark:text-slate-100'
    }`}
  >
    <span>{label}</span>
    <span className="font-mono">{value}</span>
  </div>
);

const HealthBadge: React.FC<{ ok: boolean; label: string; detail: string }> = ({
  ok,
  label,
  detail
}) => (
  <div
    className={`flex items-start gap-2.5 rounded-xl border p-3 ${
      ok
        ? 'border-emerald-200 bg-emerald-50/70 dark:border-emerald-900 dark:bg-emerald-950/30'
        : 'border-rose-200 bg-rose-50/70 dark:border-rose-900 dark:bg-rose-950/30'
    }`}
  >
    {ok ? (
      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-300" />
    ) : (
      <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-700 dark:text-rose-300" />
    )}
    <div className="min-w-0">
      <div className="text-[11px] font-black text-slate-900 dark:text-white">{label}</div>
      <div className="text-[10px] font-medium text-slate-500 dark:text-slate-400">{detail}</div>
    </div>
  </div>
);

export const AccountingView: React.FC = () => {
  const { currentTenant, authenticatedUser, currentUser } = useApp();
  const activeUser = authenticatedUser || currentUser;
  const canManage = roleHasPermission(
    activeUser.role,
    'finance.accounting.manage',
    currentTenant.rolePermissions
  );
  const currency = currentTenant.currency || 'GHS';
  const now = new Date();
  const [from, setFrom] = useState(iso(firstDay(now)));
  const [to, setTo] = useState(iso(lastDay(now)));
  const [tab, setTab] = useState<Tab>('overview');
  const [overview, setOverview] = useState<AccountingOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [ledgerCode, setLedgerCode] = useState('1100');
  const [ledger, setLedger] = useState<GeneralLedgerReport | null>(null);
  const [ledgerLoading, setLedgerLoading] = useState(false);
  const [ledgerError, setLedgerError] = useState('');

  const [periodYear, setPeriodYear] = useState(Number(iso(now).slice(0, 4)));
  const [periods, setPeriods] = useState<AccountingPeriod[]>([]);
  const [periodsLoading, setPeriodsLoading] = useState(false);

  const [journalOpen, setJournalOpen] = useState(false);
  const [journalDate, setJournalDate] = useState(iso(now));
  const [journalDescription, setJournalDescription] = useState('');
  const [journalReference, setJournalReference] = useState('');
  const [journalLines, setJournalLines] = useState<
    Array<{ accountCode: string; debit: string; credit: string; memo: string }>
  >([
    { accountCode: '', debit: '', credit: '', memo: '' },
    { accountCode: '', debit: '', credit: '', memo: '' }
  ]);
  const [journalBusy, setJournalBusy] = useState(false);
  const [journalError, setJournalError] = useState('');

  const [accountOpen, setAccountOpen] = useState(false);
  const [editingAccount, setEditingAccount] = useState<LedgerAccount | null>(null);
  const [accountForm, setAccountForm] = useState({
    code: '',
    name: '',
    type: 'asset' as LedgerAccountType,
    normalBalance: 'debit' as NormalBalance,
    category: 'current_asset' as AccountCategory,
    parentCode: '',
    description: '',
    active: true
  });
  const [accountBusy, setAccountBusy] = useState(false);
  const [accountError, setAccountError] = useState('');

  const [reverseTarget, setReverseTarget] = useState<JournalEntry | null>(null);
  const [reverseReason, setReverseReason] = useState('');
  const [reverseBusy, setReverseBusy] = useState(false);
  const [reverseError, setReverseError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await requestJson<AccountingOverview & { ok: boolean }>(
        `/api/accounting/overview?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`
      );
      setOverview(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Accounting data could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, [from, to]);

  useEffect(() => {
    void load();
  }, [load]);

  const loadLedger = useCallback(async () => {
    if (!ledgerCode) return;
    setLedgerLoading(true);
    setLedgerError('');
    try {
      const data = await requestJson<GeneralLedgerReport & { ok: boolean }>(
        `/api/accounting/ledger?accountCode=${encodeURIComponent(ledgerCode)}&from=${encodeURIComponent(
          from
        )}&to=${encodeURIComponent(to)}`
      );
      setLedger(data);
    } catch (err) {
      setLedgerError(err instanceof Error ? err.message : 'General ledger could not be loaded.');
    } finally {
      setLedgerLoading(false);
    }
  }, [ledgerCode, from, to]);

  useEffect(() => {
    if (tab === 'ledger') void loadLedger();
  }, [tab, loadLedger]);

  const loadPeriods = useCallback(async () => {
    setPeriodsLoading(true);
    try {
      const data = await requestJson<{ ok: boolean; periods: AccountingPeriod[] }>(
        `/api/accounting/periods?year=${periodYear}`
      );
      setPeriods(data.periods);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Accounting periods could not be loaded.');
    } finally {
      setPeriodsLoading(false);
    }
  }, [periodYear]);

  useEffect(() => {
    if (tab === 'periods') void loadPeriods();
  }, [tab, loadPeriods]);

  const applyPreset = (preset: 'this-month' | 'last-month' | 'quarter' | 'ytd') => {
    const base = new Date();
    if (preset === 'this-month') {
      setFrom(iso(firstDay(base)));
      setTo(iso(lastDay(base)));
      return;
    }
    if (preset === 'last-month') {
      const previous = new Date(base.getFullYear(), base.getMonth() - 1, 1);
      setFrom(iso(firstDay(previous)));
      setTo(iso(lastDay(previous)));
      return;
    }
    if (preset === 'quarter') {
      const quarterStart = Math.floor(base.getMonth() / 3) * 3;
      setFrom(iso(new Date(base.getFullYear(), quarterStart, 1)));
      setTo(iso(base));
      return;
    }
    setFrom(iso(new Date(base.getFullYear(), 0, 1)));
    setTo(iso(base));
  };

  const trialByCode = useMemo(
    () => new Map((overview?.trialBalance || []).map((row) => [row.accountCode, row])),
    [overview]
  );
  const activeAccounts = useMemo(
    () => (overview?.accounts || []).filter((account) => account.active),
    [overview]
  );
  const arTotal = overview?.receivableAging.reduce((sum, row) => sum + row.total, 0) || 0;
  const apTotal = overview?.payableAging.reduce((sum, row) => sum + row.total, 0) || 0;
  const cashTotal = overview?.cashAccounts.reduce((sum, row) => sum + row.balance, 0) || 0;

  const reportRows = useMemo(() => {
    if (!overview) return [] as (string | number)[][];
    if (tab === 'pnl') {
      const p = overview.profitAndLoss;
      return [
        ['Profit and loss', `${from} to ${to}`],
        ['Revenue', ''],
        ...p.revenue.map((line) => [line.accountName, line.amount]),
        ['Total revenue', p.totalRevenue],
        ['Cost of services', ''],
        ...p.costOfServices.map((line) => [line.accountName, line.amount]),
        ['Gross profit', p.grossProfit],
        ['Operating expenses', ''],
        ...p.operatingExpenses.map((line) => [line.accountName, line.amount]),
        ['Operating profit', p.operatingProfit],
        ['Other income', ''],
        ...p.otherIncome.map((line) => [line.accountName, line.amount]),
        ['Other expenses', ''],
        ...p.otherExpenses.map((line) => [line.accountName, line.amount]),
        ['Net profit', p.netProfit]
      ];
    }
    if (tab === 'balance') {
      const b = overview.balanceSheet;
      return [
        ['Balance sheet', `As at ${to}`],
        ['Assets', ''],
        ...b.assets.map((line) => [line.accountName, line.amount]),
        ['Total assets', b.totalAssets],
        ['Liabilities', ''],
        ...b.liabilities.map((line) => [line.accountName, line.amount]),
        ['Total liabilities', b.totalLiabilities],
        ['Equity', ''],
        ...b.equity.map((line) => [line.accountName, line.amount]),
        ['Total equity', b.totalEquity],
        ['Total liabilities and equity', b.totalLiabilitiesAndEquity]
      ];
    }
    if (tab === 'aging') {
      return [
        ['Receivable aging', ''],
        ['Patient', 'Current', '1-30', '31-60', '61-90', '90+', 'Total'],
        ...overview.receivableAging.map((row) => [
          row.patientName,
          row.current,
          row.days1To30,
          row.days31To60,
          row.days61To90,
          row.over90,
          row.total
        ]),
        ['Payable aging', ''],
        ['Account', 'Current', '1-30', '31-60', '61-90', '90+', 'Total'],
        ...overview.payableAging.map((row) => [
          row.accountName,
          row.current,
          row.days1To30,
          row.days31To60,
          row.days61To90,
          row.over90,
          row.total
        ])
      ];
    }
    if (tab === 'journal') {
      return [
        ['Journal', `${from} to ${to}`],
        ['Entry', 'Date', 'Description', 'Account', 'Debit', 'Credit'],
        ...overview.journal.flatMap((entry) =>
          entry.lines.map((line) => [
            entry.entryNumber,
            entry.entryDate,
            entry.description,
            `${line.accountCode || ''} ${line.accountName || ''}`,
            line.debit,
            line.credit
          ])
        )
      ];
    }
    if (tab === 'accounts') {
      return [
        ['Chart of accounts', ''],
        ['Code', 'Name', 'Type', 'Category', 'Parent', 'Active', 'Balance'],
        ...overview.accounts.map((account) => [
          account.code,
          account.name,
          account.type,
          account.category || '',
          account.parentCode || '',
          account.active ? 'Yes' : 'No',
          trialByCode.get(account.code)?.closingBalance || 0
        ])
      ];
    }
    return [
      ['Trial balance', `Cumulative to ${to}`],
      ['Code', 'Account', 'Type', 'Opening', 'Debit', 'Credit', 'Closing'],
      ...overview.trialBalance.map((row) => [
        row.accountCode,
        row.accountName,
        row.type,
        row.openingBalance,
        row.periodDebit,
        row.periodCredit,
        row.closingBalance
      ])
    ];
  }, [overview, tab, from, to, trialByCode]);

  const exportCurrent = () => {
    downloadCsv(`accounting-${tab}-${from}-to-${to}.csv`, reportRows);
  };

  const openNewJournal = () => {
    setJournalDate(to);
    setJournalDescription('');
    setJournalReference('');
    setJournalLines([
      { accountCode: activeAccounts[0]?.code || '', debit: '', credit: '', memo: '' },
      { accountCode: activeAccounts[1]?.code || activeAccounts[0]?.code || '', debit: '', credit: '', memo: '' }
    ]);
    setJournalError('');
    setJournalOpen(true);
  };

  const journalTotals = useMemo(() => {
    const debit = journalLines.reduce((sum, line) => sum + Number(line.debit || 0), 0);
    const credit = journalLines.reduce((sum, line) => sum + Number(line.credit || 0), 0);
    return { debit, credit, balanced: Math.abs(debit - credit) < 0.005 && debit > 0 };
  }, [journalLines]);

  const submitJournal = async (event: React.FormEvent) => {
    event.preventDefault();
    setJournalError('');
    if (!journalDescription.trim()) {
      setJournalError('Enter a description for the journal entry.');
      return;
    }
    if (!journalTotals.balanced) {
      setJournalError('The entry must balance with equal debits and credits.');
      return;
    }
    setJournalBusy(true);
    try {
      await sendJson('/api/accounting/journal-entries', 'POST', {
        entryDate: journalDate,
        description: journalDescription.trim(),
        reference: journalReference.trim() || undefined,
        lines: journalLines.map((line) => ({
          accountCode: line.accountCode,
          debit: Number(line.debit || 0),
          credit: Number(line.credit || 0),
          memo: line.memo
        }))
      });
      setJournalOpen(false);
      setNotice('Manual journal posted successfully.');
      setTab('journal');
      await load();
    } catch (err) {
      setJournalError(err instanceof Error ? err.message : 'The journal could not be posted.');
    } finally {
      setJournalBusy(false);
    }
  };

  const openAccountForm = (account?: LedgerAccount) => {
    if (account) {
      setEditingAccount(account);
      setAccountForm({
        code: account.code,
        name: account.name,
        type: account.type,
        normalBalance: account.normalBalance,
        category: (account.category as AccountCategory) || defaultCategory(account.type),
        parentCode: account.parentCode || '',
        description: account.description || '',
        active: account.active
      });
    } else {
      setEditingAccount(null);
      setAccountForm({
        code: '',
        name: '',
        type: 'asset',
        normalBalance: 'debit',
        category: 'current_asset',
        parentCode: '',
        description: '',
        active: true
      });
    }
    setAccountError('');
    setAccountOpen(true);
  };

  const submitAccount = async (event: React.FormEvent) => {
    event.preventDefault();
    setAccountError('');
    setAccountBusy(true);
    try {
      if (editingAccount) {
        await sendJson(`/api/accounting/accounts/${editingAccount.id}`, 'PATCH', {
          name: accountForm.name.trim(),
          category: accountForm.category,
          parentCode: accountForm.parentCode.trim() || null,
          description: accountForm.description.trim() || null,
          active: accountForm.active
        });
        setNotice(`Account ${editingAccount.code} updated.`);
      } else {
        await sendJson('/api/accounting/accounts', 'POST', {
          code: accountForm.code.trim(),
          name: accountForm.name.trim(),
          type: accountForm.type,
          normalBalance: accountForm.normalBalance,
          category: accountForm.category,
          parentCode: accountForm.parentCode.trim() || null,
          description: accountForm.description.trim() || null
        });
        setNotice(`Account ${accountForm.code} created.`);
      }
      setAccountOpen(false);
      await load();
    } catch (err) {
      setAccountError(err instanceof Error ? err.message : 'The account could not be saved.');
    } finally {
      setAccountBusy(false);
    }
  };

  const submitReverse = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!reverseTarget) return;
    if (!reverseReason.trim()) {
      setReverseError('Enter a reason for the reversal.');
      return;
    }
    setReverseBusy(true);
    setReverseError('');
    try {
      await sendJson(`/api/accounting/journal-entries/${reverseTarget.id}/reverse`, 'POST', {
        reason: reverseReason.trim()
      });
      setReverseTarget(null);
      setReverseReason('');
      setNotice('Reversal posted. The original entry remains in the audit trail.');
      await load();
    } catch (err) {
      setReverseError(err instanceof Error ? err.message : 'The entry could not be reversed.');
    } finally {
      setReverseBusy(false);
    }
  };

  const togglePeriod = async (period: AccountingPeriod) => {
    const closing = period.status === 'open';
    const confirmed = await confirmMessage({
      title: closing ? 'Close accounting period?' : 'Reopen accounting period?',
      message: closing
        ? `Closing ${period.name} prevents new postings in this period. The ledger remains intact and the period can be reopened by an administrator.`
        : `Reopening ${period.name} allows new journal postings in this period. Continue?`,
      tone: closing ? 'warning' : 'default',
      confirmLabel: closing ? 'Close period' : 'Reopen period'
    });
    if (!confirmed) return;
    try {
      await sendJson(
        `/api/accounting/periods/${period.id}/${closing ? 'close' : 'reopen'}`,
        'POST',
        {}
      );
      setNotice(`${period.name} ${closing ? 'closed' : 'reopened'}.`);
      await loadPeriods();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The accounting period could not be updated.');
    }
  };

  const kpis = overview
    ? [
        {
          label: 'Revenue',
          value: overview.profitAndLoss.totalRevenue,
          hint: `${overview.profitAndLoss.revenue.length} operating accounts`,
          icon: ArrowUpRight,
          iconClass: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300',
          tone: 'text-emerald-700 dark:text-emerald-300'
        },
        {
          label: 'Total expenses',
          value: overview.profitAndLoss.totalExpenses,
          hint: `${overview.profitAndLoss.netMargin.toFixed(1)}% net margin`,
          icon: ArrowDownRight,
          iconClass: 'bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300',
          tone: 'text-rose-700 dark:text-rose-300'
        },
        {
          label: 'Net profit',
          value: overview.profitAndLoss.netProfit,
          hint: `${overview.profitAndLoss.grossMargin.toFixed(1)}% gross margin`,
          icon: Percent,
          iconClass: 'bg-blue-50 text-[#2589FF] dark:bg-blue-950/50 dark:text-blue-300',
          tone:
            overview.profitAndLoss.netProfit >= 0
              ? 'text-emerald-700 dark:text-emerald-300'
              : 'text-rose-700 dark:text-rose-300'
        },
        {
          label: 'Cash and bank',
          value: cashTotal,
          hint: `${overview.cashAccounts.length} cash accounts`,
          icon: Wallet,
          iconClass: 'bg-teal-50 text-teal-700 dark:bg-teal-950/50 dark:text-teal-300',
          tone: 'text-slate-900 dark:text-white'
        },
        {
          label: 'Receivables',
          value: arTotal,
          hint: `${overview.receivableAging.length} patients with balances`,
          icon: CreditCard,
          iconClass: 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300',
          tone: 'text-amber-700 dark:text-amber-300'
        },
        {
          label: 'Payables',
          value: apTotal,
          hint: 'Ledger accruals and payables',
          icon: Building2,
          iconClass: 'bg-violet-50 text-violet-700 dark:bg-violet-950/50 dark:text-violet-300',
          tone: 'text-violet-700 dark:text-violet-300'
        }
      ]
    : [];

  return (
    <div className="space-y-5 print:space-y-3">
      <div className="flex flex-col gap-3 xl:flex-row xl:items-start xl:justify-between">
        <div className="flex items-center gap-2.5">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-[#2589FF] dark:bg-blue-950/50 dark:text-blue-300">
            <Landmark className="h-5 w-5" />
          </span>
          <div>
            <h2 className="text-lg font-black tracking-tight text-slate-900 dark:text-white">
              Accounting &amp; Financial Control
            </h2>
            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Double-entry ledger, IFRS-style statements, tax, aging and period controls for{' '}
              {currentTenant.name}.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <button
            type="button"
            onClick={() => void load()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:border-[#2589FF] disabled:opacity-60 dark:border-slate-700 dark:bg-[#131924] dark:text-slate-200"
          >
            {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
            Refresh
          </button>
          <button
            type="button"
            onClick={exportCurrent}
            disabled={!overview}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:border-[#2589FF] disabled:opacity-60 dark:border-slate-700 dark:bg-[#131924] dark:text-slate-200"
          >
            <Download className="h-3.5 w-3.5" /> Export
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:border-[#2589FF] dark:border-slate-700 dark:bg-[#131924] dark:text-slate-200"
          >
            <Printer className="h-3.5 w-3.5" /> Print
          </button>
          {canManage && (
            <button
              type="button"
              onClick={openNewJournal}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#2589FF] px-3.5 py-2 text-xs font-bold text-white hover:bg-blue-600"
            >
              <Plus className="h-3.5 w-3.5" /> Manual journal
            </button>
          )}
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#131924] print:hidden">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
          <div className="flex flex-wrap items-end gap-3 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
            <label className="flex flex-col gap-1">
              Period start
              <input
                type="date"
                value={from}
                max={to}
                onChange={(event) => setFrom(event.target.value)}
                className="rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono text-[11px] text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            </label>
            <label className="flex flex-col gap-1">
              Period end
              <input
                type="date"
                value={to}
                min={from}
                onChange={(event) => setTo(event.target.value)}
                className="rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono text-[11px] text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            </label>
            <div className="flex flex-wrap items-center gap-1.5">
              {[
                { id: 'this-month', label: 'This month' },
                { id: 'last-month', label: 'Last month' },
                { id: 'quarter', label: 'This quarter' },
                { id: 'ytd', label: 'Year to date' }
              ].map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => applyPreset(preset.id as 'this-month' | 'last-month' | 'quarter' | 'ytd')}
                  className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-[10px] font-bold text-slate-600 hover:border-[#2589FF] hover:text-[#2589FF] dark:border-slate-700 dark:text-slate-300"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>
          <p className="max-w-md text-[10px] font-medium leading-relaxed text-slate-400">
            Trial balance, balance sheet and cash flow are cumulative to the period end. Profit and
            loss and movement reports cover the selected range. All figures come from posted journal
            entries only.
          </p>
        </div>
      </div>

      {notice && (
        <div className="flex items-start justify-between gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-semibold text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">
          <span className="flex items-start gap-2">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /> {notice}
          </span>
          <button type="button" onClick={() => setNotice('')} aria-label="Dismiss message">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
      {error && (
        <div className="flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {error}
        </div>
      )}

      {loading && !overview && (
        <div className="flex items-center justify-center rounded-2xl border border-slate-200 bg-white p-12 text-xs font-semibold text-slate-500 dark:border-slate-800 dark:bg-[#131924]">
          <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Loading ledger…
        </div>
      )}

      {overview && (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">
            {kpis.map((card) => {
              const Icon = card.icon;
              return (
                <div
                  key={card.label}
                  className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#131924]"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-[10px] font-bold uppercase tracking-wide text-slate-400">
                      {card.label}
                    </span>
                    <span className={`flex h-7 w-7 items-center justify-center rounded-lg ${card.iconClass}`}>
                      <Icon className="h-3.5 w-3.5" />
                    </span>
                  </div>
                  <div className={`mt-2 font-mono text-lg font-extrabold tracking-tight ${card.tone}`}>
                    {moneySigned(currency, card.value)}
                  </div>
                  <div className="mt-1 text-[10px] font-medium text-slate-400">{card.hint}</div>
                </div>
              );
            })}
          </div>

          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2 xl:grid-cols-4">
            <HealthBadge
              ok={overview.checks.trialBalanceDifference < 0.01}
              label="Journals balanced"
              detail={`Debits equal credits · Δ ${money(currency, overview.checks.trialBalanceDifference)}`}
            />
            <HealthBadge
              ok={overview.checks.equationDifference < 0.01}
              label="Accounting equation"
              detail={`Assets = liabilities + equity · Δ ${money(
                currency,
                overview.checks.equationDifference
              )}`}
            />
            <HealthBadge
              ok={overview.checks.cashFlowDifference < 0.01}
              label="Cash flow reconciles"
              detail={`Opening + movement = closing · Δ ${money(
                currency,
                overview.checks.cashFlowDifference
              )}`}
            />
            <HealthBadge
              ok={overview.checks.unbalancedJournals === 0}
              label="No unbalanced journals"
              detail={`${overview.checks.postedJournals} posted · ${overview.checks.closedPeriods} closed periods`}
            />
          </div>

          <div className="flex gap-1.5 overflow-x-auto pb-1 print:hidden">
            {TABS.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl border px-3 py-2 text-[11px] font-bold transition-colors ${
                    active
                      ? 'border-[#2589FF] bg-blue-50 text-[#2589FF] dark:bg-blue-950/40 dark:text-blue-300'
                      : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 dark:border-slate-800 dark:bg-[#131924] dark:text-slate-300'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {item.label}
                </button>
              );
            })}
          </div>

          {tab === 'overview' && (
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
              <SectionCard title="Profitability" subtitle="Margins from the posted ledger">
                <div className="space-y-4 p-4">
                  {[
                    { label: 'Gross margin', value: overview.profitAndLoss.grossMargin, tone: 'bg-emerald-500' },
                    { label: 'Net margin', value: overview.profitAndLoss.netMargin, tone: 'bg-blue-500' }
                  ].map((metric) => (
                    <div key={metric.label}>
                      <div className="flex items-center justify-between gap-2 text-[11px] font-bold text-slate-700 dark:text-slate-200">
                        <span>{metric.label}</span>
                        <span className="font-mono">{metric.value.toFixed(1)}%</span>
                      </div>
                      <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                        <div
                          className={`h-full rounded-full ${metric.tone}`}
                          style={{ width: `${Math.max(0, Math.min(100, metric.value))}%` }}
                        />
                      </div>
                    </div>
                  ))}
                  <div className="grid grid-cols-3 gap-2 text-center text-[10px]">
                    <div className="rounded-xl bg-slate-50 p-2 dark:bg-slate-900/60">
                      <div className="font-bold uppercase text-slate-400">Revenue</div>
                      <div className="mt-1 font-mono font-black text-slate-900 dark:text-white">
                        {money(currency, overview.profitAndLoss.totalRevenue)}
                      </div>
                    </div>
                    <div className="rounded-xl bg-slate-50 p-2 dark:bg-slate-900/60">
                      <div className="font-bold uppercase text-slate-400">Gross profit</div>
                      <div className="mt-1 font-mono font-black text-slate-900 dark:text-white">
                        {money(currency, overview.profitAndLoss.grossProfit)}
                      </div>
                    </div>
                    <div className="rounded-xl bg-slate-50 p-2 dark:bg-slate-900/60">
                      <div className="font-bold uppercase text-slate-400">Net profit</div>
                      <div className="mt-1 font-mono font-black text-slate-900 dark:text-white">
                        {money(currency, overview.profitAndLoss.netProfit)}
                      </div>
                    </div>
                  </div>
                </div>
              </SectionCard>

              <SectionCard title="Cash and bank" subtitle="Balances held in cash, bank and mobile money">
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {overview.cashAccounts.map((account) => (
                    <div key={account.code} className="flex items-center justify-between gap-3 px-4 py-3 text-xs">
                      <span className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
                        <Wallet className="h-3.5 w-3.5 text-[#2589FF]" />
                        {account.name}
                      </span>
                      <span className="font-mono font-bold text-slate-900 dark:text-white">
                        {money(currency, account.balance)}
                      </span>
                    </div>
                  ))}
                  <div className="flex items-center justify-between bg-slate-900 px-4 py-3 text-xs font-black text-white dark:bg-slate-100 dark:text-slate-900">
                    <span>Total cash and bank</span>
                    <span className="font-mono">{money(currency, cashTotal)}</span>
                  </div>
                </div>
              </SectionCard>

              <SectionCard title="Receivables" subtitle="Outstanding patient balances by age">
                <div className="grid grid-cols-3 gap-2 p-4 text-center text-[10px]">
                  {[
                    ['Current', overview.receivableAging.reduce((sum, row) => sum + row.current, 0)],
                    ['1–30 days', overview.receivableAging.reduce((sum, row) => sum + row.days1To30, 0)],
                    ['31–60 days', overview.receivableAging.reduce((sum, row) => sum + row.days31To60, 0)],
                    ['61–90 days', overview.receivableAging.reduce((sum, row) => sum + row.days61To90, 0)],
                    ['90+ days', overview.receivableAging.reduce((sum, row) => sum + row.over90, 0)],
                    ['Total', arTotal]
                  ].map(([label, value]) => (
                    <div key={String(label)} className="rounded-xl bg-slate-50 p-2 dark:bg-slate-900/60">
                      <div className="font-bold uppercase text-slate-400">{label}</div>
                      <div className="mt-1 font-mono font-black text-slate-900 dark:text-white">
                        {money(currency, Number(value))}
                      </div>
                    </div>
                  ))}
                </div>
              </SectionCard>

              <SectionCard title="Tax position" subtitle="Output tax less tax paid in the period">
                <div className="grid grid-cols-2 gap-2 p-4 text-[10px]">
                  <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-900/60">
                    <div className="font-bold uppercase text-slate-400">Output tax</div>
                    <div className="mt-1 font-mono text-sm font-black text-slate-900 dark:text-white">
                      {money(currency, overview.taxSummary.outputTax)}
                    </div>
                  </div>
                  <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-900/60">
                    <div className="font-bold uppercase text-slate-400">Net tax</div>
                    <div className="mt-1 font-mono text-sm font-black text-slate-900 dark:text-white">
                      {money(currency, overview.taxSummary.netTax)}
                    </div>
                  </div>
                  <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-900/60">
                    <div className="font-bold uppercase text-slate-400">Tax payable</div>
                    <div className="mt-1 font-mono text-sm font-black text-slate-900 dark:text-white">
                      {money(currency, overview.taxSummary.taxPayableBalance)}
                    </div>
                  </div>
                  <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-900/60">
                    <div className="font-bold uppercase text-slate-400">Effective rate</div>
                    <div className="mt-1 font-mono text-sm font-black text-slate-900 dark:text-white">
                      {overview.taxSummary.effectiveRate.toFixed(1)}%
                    </div>
                  </div>
                </div>
              </SectionCard>
            </div>
          )}

          {tab === 'trial' && (
            <SectionCard
              title="Trial balance"
              subtitle={`Cumulative to ${to} with opening and period movement`}
              action={
                <span
                  className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${
                    overview.checks.trialBalanceDifference < 0.01
                      ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                      : 'bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300'
                  }`}
                >
                  {overview.checks.trialBalanceDifference < 0.01 ? 'Balanced' : 'Out of balance'}
                </span>
              }
            >
              <div className="overflow-x-auto">
                <table className="w-full min-w-[920px] text-left text-xs">
                  <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500 dark:bg-slate-900/60 dark:text-slate-400">
                    <tr>
                      <th className="px-4 py-2.5 font-bold">Code</th>
                      <th className="px-4 py-2.5 font-bold">Account</th>
                      <th className="px-4 py-2.5 font-bold">Category</th>
                      <th className="px-4 py-2.5 text-right font-bold">Opening</th>
                      <th className="px-4 py-2.5 text-right font-bold">Debit</th>
                      <th className="px-4 py-2.5 text-right font-bold">Credit</th>
                      <th className="px-4 py-2.5 text-right font-bold">Closing</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    <PaginatedTableRows
                      items={overview.trialBalance}
                      colSpan={7}
                      renderRow={(row) => (
                      <tr key={row.accountCode} className="hover:bg-slate-50/70 dark:hover:bg-slate-900/40">
                        <td className="px-4 py-2.5 font-mono text-[11px] text-slate-500">{row.accountCode}</td>
                        <td className="px-4 py-2.5 font-semibold text-slate-800 dark:text-slate-100">
                          {row.accountName}
                        </td>
                        <td className="px-4 py-2.5 text-[10px] font-bold uppercase text-slate-400">
                          {row.category ? CATEGORY_LABELS[row.category] : row.type}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono text-slate-600 dark:text-slate-300">
                          {moneySigned(currency, row.openingBalance)}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono text-slate-600 dark:text-slate-300">
                          {row.periodDebit ? money(currency, row.periodDebit) : '—'}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono text-slate-600 dark:text-slate-300">
                          {row.periodCredit ? money(currency, row.periodCredit) : '—'}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono font-bold text-slate-900 dark:text-white">
                          {moneySigned(currency, row.closingBalance)}
                        </td>
                      </tr>
                      )}
                    />
                    {overview.trialBalance.length === 0 && (
                      <tr>
                        <td colSpan={7} className="px-4 py-10 text-center text-slate-400">
                          No ledger activity in this period.
                        </td>
                      </tr>
                    )}
                  </tbody>
                  <tfoot className="bg-slate-50 text-xs font-black dark:bg-slate-900/60">
                    <tr>
                      <td colSpan={3} className="px-4 py-3 text-slate-900 dark:text-white">
                        Totals
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-slate-900 dark:text-white">
                        {money(currency, overview.trialBalance.reduce((sum, row) => sum + row.periodDebit, 0))}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-slate-900 dark:text-white">
                        {money(currency, overview.trialBalance.reduce((sum, row) => sum + row.periodCredit, 0))}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-slate-400">—</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </SectionCard>
          )}

          {tab === 'pnl' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
                <SectionCard title="Revenue" subtitle="Operating income">
                  <StatementRows lines={overview.profitAndLoss.revenue} currency={currency} />
                  <SubtotalRow
                    label="Total revenue"
                    value={money(currency, overview.profitAndLoss.totalRevenue)}
                  />
                </SectionCard>
                <SectionCard title="Cost of services" subtitle="Direct clinical delivery costs">
                  <StatementRows lines={overview.profitAndLoss.costOfServices} currency={currency} />
                  <SubtotalRow
                    label="Total cost of services"
                    value={money(currency, overview.profitAndLoss.totalCostOfServices)}
                  />
                </SectionCard>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-sm font-black text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-100">
                <span>Gross profit</span>
                <span className="font-mono">
                  {money(currency, overview.profitAndLoss.grossProfit)} ·{' '}
                  {overview.profitAndLoss.grossMargin.toFixed(1)}% margin
                </span>
              </div>
              <SectionCard title="Operating expenses" subtitle="Overheads and administration">
                <StatementRows lines={overview.profitAndLoss.operatingExpenses} currency={currency} />
                <SubtotalRow
                  label="Operating profit"
                  value={money(currency, overview.profitAndLoss.operatingProfit)}
                />
              </SectionCard>
              <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
                <SectionCard title="Other income" subtitle="Non-operating gains">
                  <StatementRows lines={overview.profitAndLoss.otherIncome} currency={currency} />
                  <SubtotalRow
                    label="Total other income"
                    value={money(currency, overview.profitAndLoss.totalOtherIncome)}
                  />
                </SectionCard>
                <SectionCard title="Other expenses and finance costs" subtitle="Non-operating costs">
                  <StatementRows lines={overview.profitAndLoss.otherExpenses} currency={currency} />
                  <SubtotalRow
                    label="Total other expenses"
                    value={money(currency, overview.profitAndLoss.totalOtherExpenses)}
                  />
                </SectionCard>
              </div>
              <SubtotalRow
                label="Net profit for the period"
                value={`${money(currency, overview.profitAndLoss.netProfit)} · ${overview.profitAndLoss.netMargin.toFixed(
                  1
                )}% net margin`}
                strong
              />
            </div>
          )}

          {tab === 'balance' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
                <SectionCard title="Assets" subtitle="Resources controlled by the facility">
                  <div className="border-b border-slate-100 px-4 py-2 text-[10px] font-black uppercase tracking-wide text-slate-400 dark:border-slate-800">
                    Current assets
                  </div>
                  <StatementRows lines={overview.balanceSheet.currentAssets} currency={currency} />
                  <SubtotalRow
                    label="Total current assets"
                    value={money(currency, overview.balanceSheet.totalCurrentAssets)}
                  />
                  <div className="border-y border-slate-100 px-4 py-2 text-[10px] font-black uppercase tracking-wide text-slate-400 dark:border-slate-800">
                    Non-current assets
                  </div>
                  <StatementRows lines={overview.balanceSheet.nonCurrentAssets} currency={currency} />
                  <SubtotalRow
                    label="Total assets"
                    value={money(currency, overview.balanceSheet.totalAssets)}
                    strong
                  />
                </SectionCard>
                <SectionCard title="Liabilities and equity" subtitle="Claims against the facility">
                  <div className="border-b border-slate-100 px-4 py-2 text-[10px] font-black uppercase tracking-wide text-slate-400 dark:border-slate-800">
                    Current liabilities
                  </div>
                  <StatementRows lines={overview.balanceSheet.currentLiabilities} currency={currency} />
                  <SubtotalRow
                    label="Total current liabilities"
                    value={money(currency, overview.balanceSheet.totalCurrentLiabilities)}
                  />
                  <div className="border-y border-slate-100 px-4 py-2 text-[10px] font-black uppercase tracking-wide text-slate-400 dark:border-slate-800">
                    Non-current liabilities
                  </div>
                  <StatementRows lines={overview.balanceSheet.nonCurrentLiabilities} currency={currency} />
                  <SubtotalRow
                    label="Total liabilities"
                    value={money(currency, overview.balanceSheet.totalLiabilities)}
                  />
                  <div className="border-y border-slate-100 px-4 py-2 text-[10px] font-black uppercase tracking-wide text-slate-400 dark:border-slate-800">
                    Equity
                  </div>
                  <StatementRows lines={overview.balanceSheet.equity} currency={currency} />
                  <SubtotalRow
                    label="Total liabilities and equity"
                    value={money(currency, overview.balanceSheet.totalLiabilitiesAndEquity)}
                    strong
                  />
                </SectionCard>
              </div>
              <div
                className={`rounded-2xl border px-4 py-3 text-xs font-bold ${
                  overview.balanceSheet.difference < 0.01
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200'
                    : 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-200'
                }`}
              >
                <span className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5">
                    <Scale className="h-3.5 w-3.5" /> Accounting equation
                  </span>
                  <span className="font-mono">
                    Assets {money(currency, overview.balanceSheet.totalAssets)} = Liabilities{' '}
                    {money(currency, overview.balanceSheet.totalLiabilities)} + Equity{' '}
                    {money(currency, overview.balanceSheet.totalEquity)} · Δ{' '}
                    {money(currency, overview.balanceSheet.difference)}
                  </span>
                </span>
              </div>
            </div>
          )}

          {tab === 'cashflow' && (
            <div className="space-y-4">
              {[
                {
                  title: 'Operating activities',
                  subtitle: 'Cash generated from patient care and working capital',
                  lines: overview.cashFlow.operatingActivities,
                  total: overview.cashFlow.netOperating
                },
                {
                  title: 'Investing activities',
                  subtitle: 'Equipment and non-current asset movements',
                  lines: overview.cashFlow.investingActivities,
                  total: overview.cashFlow.netInvesting
                },
                {
                  title: 'Financing activities',
                  subtitle: 'Capital, drawings and long-term financing',
                  lines: overview.cashFlow.financingActivities,
                  total: overview.cashFlow.netFinancing
                }
              ].map((block) => (
                <SectionCard key={block.title} title={block.title} subtitle={block.subtitle}>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {block.lines.map((line) => (
                      <div key={line.label} className="flex items-center justify-between gap-3 px-4 py-2.5 text-xs">
                        <span className="text-slate-600 dark:text-slate-300">{line.label}</span>
                        <span className="font-mono font-semibold text-slate-800 dark:text-slate-100">
                          {moneySigned(currency, line.amount)}
                        </span>
                      </div>
                    ))}
                    {block.lines.length === 0 && (
                      <div className="px-4 py-5 text-center text-[11px] text-slate-400">
                        No movement in this section.
                      </div>
                    )}
                  </div>
                  <SubtotalRow label={`Net ${block.title.toLowerCase()}`} value={moneySigned(currency, block.total)} />
                </SectionCard>
              ))}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#131924]">
                  <div className="text-[10px] font-bold uppercase text-slate-400">Opening cash</div>
                  <div className="mt-1 font-mono text-lg font-black text-slate-900 dark:text-white">
                    {money(currency, overview.cashFlow.openingCash)}
                  </div>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#131924]">
                  <div className="text-[10px] font-bold uppercase text-slate-400">Net movement</div>
                  <div className="mt-1 font-mono text-lg font-black text-slate-900 dark:text-white">
                    {moneySigned(currency, overview.cashFlow.netChange)}
                  </div>
                </div>
                <div
                  className={`rounded-2xl border p-4 ${
                    overview.cashFlow.difference < 0.01
                      ? 'border-emerald-200 bg-emerald-50 dark:border-emerald-900 dark:bg-emerald-950/30'
                      : 'border-rose-200 bg-rose-50 dark:border-rose-900 dark:bg-rose-950/30'
                  }`}
                >
                  <div className="text-[10px] font-bold uppercase text-slate-500">Closing cash</div>
                  <div className="mt-1 font-mono text-lg font-black text-slate-900 dark:text-white">
                    {money(currency, overview.cashFlow.closingCash)}
                  </div>
                  <div className="mt-0.5 text-[10px] font-semibold text-slate-500">
                    Difference {money(currency, overview.cashFlow.difference)}
                  </div>
                </div>
              </div>
            </div>
          )}

          {tab === 'ledger' && (
            <SectionCard
              title="General ledger"
              subtitle="Account-level drill-down with opening and running balance"
              action={
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={ledgerCode}
                    onChange={(event) => setLedgerCode(event.target.value)}
                    className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] font-bold text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                  >
                    {overview.accounts.map((account) => (
                      <option key={account.code} value={account.code}>
                        {account.code} — {account.name}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => void loadLedger()}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-[10px] font-bold text-slate-600 hover:border-[#2589FF] dark:border-slate-700 dark:text-slate-300"
                  >
                    <RefreshCw className="h-3 w-3" /> Load
                  </button>
                </div>
              }
            >
              {ledgerError && (
                <div className="border-b border-rose-200 bg-rose-50 px-4 py-2 text-[11px] font-semibold text-rose-700">
                  {ledgerError}
                </div>
              )}
              {ledgerLoading && (
                <div className="flex items-center justify-center p-8 text-xs font-semibold text-slate-500">
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Loading ledger…
                </div>
              )}
              {!ledgerLoading && ledger && (
                <>
                  <div className="grid grid-cols-2 gap-2 border-b border-slate-100 p-3 text-[10px] dark:border-slate-800 sm:grid-cols-4">
                    {[
                      ['Opening', ledger.openingBalance],
                      ['Debits', ledger.totalDebit],
                      ['Credits', ledger.totalCredit],
                      ['Closing', ledger.closingBalance]
                    ].map(([label, value]) => (
                      <div key={String(label)} className="rounded-xl bg-slate-50 p-2 dark:bg-slate-900/60">
                        <div className="font-bold uppercase text-slate-400">{label}</div>
                        <div className="mt-0.5 font-mono font-bold text-slate-900 dark:text-white">
                          {moneySigned(currency, Number(value))}
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[760px] text-left text-xs">
                      <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500 dark:bg-slate-900/60 dark:text-slate-400">
                        <tr>
                          <th className="px-4 py-2 font-bold">Date</th>
                          <th className="px-4 py-2 font-bold">Entry</th>
                          <th className="px-4 py-2 font-bold">Description</th>
                          <th className="px-4 py-2 text-right font-bold">Debit</th>
                          <th className="px-4 py-2 text-right font-bold">Credit</th>
                          <th className="px-4 py-2 text-right font-bold">Running</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        <PaginatedTableRows
                          items={ledger.lines}
                          colSpan={6}
                          renderRow={(line) => (
                          <tr key={line.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-900/40">
                            <td className="px-4 py-2 font-mono text-[10px] text-slate-500">{line.entryDate}</td>
                            <td className="px-4 py-2 font-mono text-[10px] font-bold text-slate-700 dark:text-slate-200">
                              {line.entryNumber}
                            </td>
                            <td className="max-w-[280px] px-4 py-2">
                              <div className="truncate text-slate-700 dark:text-slate-200">{line.description}</div>
                              {line.memo && <div className="truncate text-[9px] text-slate-400">{line.memo}</div>}
                            </td>
                            <td className="px-4 py-2 text-right font-mono text-slate-600 dark:text-slate-300">
                              {line.debit ? money(currency, line.debit) : '—'}
                            </td>
                            <td className="px-4 py-2 text-right font-mono text-slate-600 dark:text-slate-300">
                              {line.credit ? money(currency, line.credit) : '—'}
                            </td>
                            <td className="px-4 py-2 text-right font-mono font-bold text-slate-900 dark:text-white">
                              {moneySigned(currency, line.runningBalance)}
                            </td>
                          </tr>
                          )}
                        />
                        {ledger.lines.length === 0 && (
                          <tr>
                            <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                              No movement for this account in the selected period.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </SectionCard>
          )}

          {tab === 'aging' && (
            <div className="space-y-4">
              <SectionCard
                title="Receivable aging"
                subtitle="Patient balances reconstructed as at the period end"
                action={
                  <span className="rounded-full bg-amber-50 px-2.5 py-1 text-[10px] font-bold text-amber-700 dark:bg-amber-950/50 dark:text-amber-300">
                    {money(currency, arTotal)}
                  </span>
                }
              >
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[820px] text-left text-xs">
                    <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500 dark:bg-slate-900/60 dark:text-slate-400">
                      <tr>
                        <th className="px-4 py-2 font-bold">Patient</th>
                        <th className="px-4 py-2 text-right font-bold">Current</th>
                        <th className="px-4 py-2 text-right font-bold">1–30</th>
                        <th className="px-4 py-2 text-right font-bold">31–60</th>
                        <th className="px-4 py-2 text-right font-bold">61–90</th>
                        <th className="px-4 py-2 text-right font-bold">90+</th>
                        <th className="px-4 py-2 text-right font-bold">Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {overview.receivableAging.map((row) => (
                        <tr key={row.patientId} className="hover:bg-slate-50/70 dark:hover:bg-slate-900/40">
                          <td className="px-4 py-2.5">
                            <div className="font-semibold text-slate-800 dark:text-slate-100">{row.patientName}</div>
                            <div className="text-[9px] text-slate-400">{row.invoiceCount} invoice(s)</div>
                          </td>
                          {[row.current, row.days1To30, row.days31To60, row.days61To90, row.over90].map(
                            (value, index) => (
                              <td key={index} className="px-4 py-2.5 text-right font-mono text-slate-600 dark:text-slate-300">
                                {value ? money(currency, value) : '—'}
                              </td>
                            )
                          )}
                          <td className="px-4 py-2.5 text-right font-mono font-bold text-slate-900 dark:text-white">
                            {money(currency, row.total)}
                          </td>
                        </tr>
                      ))}
                      {overview.receivableAging.length === 0 && (
                        <tr>
                          <td colSpan={7} className="px-4 py-10 text-center text-slate-400">
                            No outstanding patient balances.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </SectionCard>

              <SectionCard
                title="Payable aging"
                subtitle="Ledger accruals and payables aged from posting date"
                action={
                  <span className="rounded-full bg-violet-50 px-2.5 py-1 text-[10px] font-bold text-violet-700 dark:bg-violet-950/50 dark:text-violet-300">
                    {money(currency, apTotal)}
                  </span>
                }
              >
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[820px] text-left text-xs">
                    <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500 dark:bg-slate-900/60 dark:text-slate-400">
                      <tr>
                        <th className="px-4 py-2 font-bold">Account</th>
                        <th className="px-4 py-2 text-right font-bold">Current</th>
                        <th className="px-4 py-2 text-right font-bold">1–30</th>
                        <th className="px-4 py-2 text-right font-bold">31–60</th>
                        <th className="px-4 py-2 text-right font-bold">61–90</th>
                        <th className="px-4 py-2 text-right font-bold">90+</th>
                        <th className="px-4 py-2 text-right font-bold">Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {overview.payableAging.map((row) => (
                        <tr key={row.accountCode} className="hover:bg-slate-50/70 dark:hover:bg-slate-900/40">
                          <td className="px-4 py-2.5">
                            <div className="font-semibold text-slate-800 dark:text-slate-100">{row.accountName}</div>
                            <div className="font-mono text-[9px] text-slate-400">{row.accountCode}</div>
                          </td>
                          {[row.current, row.days1To30, row.days31To60, row.days61To90, row.over90].map(
                            (value, index) => (
                              <td key={index} className="px-4 py-2.5 text-right font-mono text-slate-600 dark:text-slate-300">
                                {value ? money(currency, value) : '—'}
                              </td>
                            )
                          )}
                          <td className="px-4 py-2.5 text-right font-mono font-bold text-slate-900 dark:text-white">
                            {money(currency, row.total)}
                          </td>
                        </tr>
                      ))}
                      {overview.payableAging.length === 0 && (
                        <tr>
                          <td colSpan={7} className="px-4 py-10 text-center text-slate-400">
                            No payable balances.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </SectionCard>
            </div>
          )}

          {tab === 'tax' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
                {[
                  ['Output tax', overview.taxSummary.outputTax],
                  ['Tax paid / credits', overview.taxSummary.taxPaid],
                  ['Net tax for period', overview.taxSummary.netTax],
                  ['Tax payable balance', overview.taxSummary.taxPayableBalance]
                ].map(([label, value]) => (
                  <div
                    key={String(label)}
                    className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#131924]"
                  >
                    <div className="text-[10px] font-bold uppercase tracking-wide text-slate-400">{label}</div>
                    <div className="mt-1 font-mono text-lg font-black text-slate-900 dark:text-white">
                      {money(currency, Number(value))}
                    </div>
                  </div>
                ))}
              </div>
              <SectionCard title="Tax reconciliation" subtitle="Derived from the tax payable ledger account">
                <div className="space-y-2 p-4 text-xs">
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500">Taxable operating revenue</span>
                    <span className="font-mono font-bold text-slate-900 dark:text-white">
                      {money(currency, overview.taxSummary.taxableRevenue)}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500">Output tax collected</span>
                    <span className="font-mono font-bold text-slate-900 dark:text-white">
                      {money(currency, overview.taxSummary.outputTax)}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500">Tax paid / adjusted</span>
                    <span className="font-mono font-bold text-slate-900 dark:text-white">
                      {money(currency, overview.taxSummary.taxPaid)}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500">Effective tax rate</span>
                    <span className="font-mono font-bold text-slate-900 dark:text-white">
                      {overview.taxSummary.effectiveRate.toFixed(1)}%
                    </span>
                  </div>
                  <div className="mt-2 rounded-xl bg-blue-50 p-3 text-[10px] font-medium leading-relaxed text-blue-900 dark:bg-blue-950/30 dark:text-blue-200">
                    Invoice tax is posted to <span className="font-mono font-bold">2200 VAT / Tax Payable</span>{' '}
                    at issue time. Tax payments and credits are posted against the same account, so the
                    closing balance is the amount still payable.
                  </div>
                </div>
              </SectionCard>
            </div>
          )}

          {tab === 'journal' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Showing the {overview.journal.length} most recent entries in the selected range.
                </p>
                {canManage && (
                  <button
                    type="button"
                    onClick={openNewJournal}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#2589FF] px-3 py-2 text-[11px] font-bold text-white hover:bg-blue-600"
                  >
                    <Plus className="h-3.5 w-3.5" /> New journal
                  </button>
                )}
              </div>
              {overview.journal.map((entry) => {
                const debit = entry.lines.reduce((sum, line) => sum + line.debit, 0);
                const credit = entry.lines.reduce((sum, line) => sum + line.credit, 0);
                const balanced = Math.abs(debit - credit) < 0.01;
                const reversed = Boolean(entry.reversedBy);
                return (
                  <div
                    key={entry.id}
                    className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#131924]"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 px-4 py-3 dark:border-slate-800">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-black text-slate-900 dark:text-white">
                            {entry.entryNumber}
                          </span>
                          <span
                            className={`rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase ${
                              balanced
                                ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                                : 'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                            }`}
                          >
                            {balanced ? 'Balanced' : 'Unbalanced'}
                          </span>
                          {reversed && (
                            <span className="rounded-full bg-amber-50 px-1.5 py-0.5 text-[9px] font-bold uppercase text-amber-700 dark:bg-amber-950/60 dark:text-amber-300">
                              Reversed
                            </span>
                          )}
                          <span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[9px] font-bold uppercase text-slate-500 dark:bg-slate-800 dark:text-slate-300">
                            {entry.sourceModule || entry.sourceType}
                          </span>
                        </div>
                        <div className="mt-0.5 truncate text-[11px] text-slate-600 dark:text-slate-300">
                          {entry.description}
                        </div>
                        <div className="text-[9px] text-slate-400">
                          {entry.entryDate} · {entry.createdBy} · {entry.sourceType}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[10px] font-bold text-slate-500">
                          Dr {money(currency, debit)} · Cr {money(currency, credit)}
                        </span>
                        {canManage && entry.sourceType === 'manual_journal' && !reversed && (
                          <button
                            type="button"
                            onClick={() => {
                              setReverseTarget(entry);
                              setReverseReason('');
                              setReverseError('');
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2 py-1 text-[10px] font-bold text-amber-700 hover:bg-amber-100 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300"
                          >
                            <Undo2 className="h-3 w-3" /> Reverse
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {entry.lines.map((line) => (
                            <tr key={line.id}>
                              <td className="w-24 px-4 py-1.5 font-mono text-[10px] text-slate-400">
                                {line.accountCode}
                              </td>
                              <td className="px-4 py-1.5 text-slate-600 dark:text-slate-300">
                                {line.accountName}
                              </td>
                              <td className="px-4 py-1.5 text-right font-mono text-slate-600 dark:text-slate-300">
                                {line.debit ? money(currency, line.debit) : '—'}
                              </td>
                              <td className="px-4 py-1.5 text-right font-mono text-slate-600 dark:text-slate-300">
                                {line.credit ? money(currency, line.credit) : '—'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                );
              })}
              {overview.journal.length === 0 && (
                <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-xs text-slate-400 dark:border-slate-800 dark:bg-[#131924]">
                  No journal entries in this period.
                </div>
              )}
            </div>
          )}

          {tab === 'accounts' && (
            <SectionCard
              title="Chart of accounts"
              subtitle="A structured, balanced chart of accounts for the facility"
              action={
                canManage ? (
                  <button
                    type="button"
                    onClick={() => openAccountForm()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#2589FF] px-3 py-1.5 text-[10px] font-bold text-white hover:bg-blue-600"
                  >
                    <Plus className="h-3 w-3" /> New account
                  </button>
                ) : undefined
              }
            >
              <div className="overflow-x-auto">
                <table className="w-full min-w-[900px] text-left text-xs">
                  <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500 dark:bg-slate-900/60 dark:text-slate-400">
                    <tr>
                      <th className="px-4 py-2 font-bold">Code</th>
                      <th className="px-4 py-2 font-bold">Account</th>
                      <th className="px-4 py-2 font-bold">Type</th>
                      <th className="px-4 py-2 font-bold">Category</th>
                      <th className="px-4 py-2 font-bold">Parent</th>
                      <th className="px-4 py-2 text-right font-bold">Balance</th>
                      <th className="px-4 py-2 text-center font-bold">Status</th>
                      <th className="px-4 py-2 text-right font-bold">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    <PaginatedTableRows
                      items={overview.accounts}
                      colSpan={8}
                      renderRow={(account) => (
                      <tr key={account.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-900/40">
                        <td className="px-4 py-2.5 font-mono text-[11px] text-slate-500">{account.code}</td>
                        <td className="px-4 py-2.5">
                          <div className="font-semibold text-slate-800 dark:text-slate-100">{account.name}</div>
                          {account.description && (
                            <div className="max-w-[280px] truncate text-[9px] text-slate-400">
                              {account.description}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-2.5 capitalize text-slate-500 dark:text-slate-400">{account.type}</td>
                        <td className="px-4 py-2.5">
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[9px] font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                            {account.category ? CATEGORY_LABELS[account.category] : 'General'}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 font-mono text-[10px] text-slate-400">
                          {account.parentCode || '—'}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono font-bold text-slate-900 dark:text-white">
                          {moneySigned(currency, trialByCode.get(account.code)?.closingBalance || 0)}
                        </td>
                        <td className="px-4 py-2.5 text-center">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[9px] font-bold ${
                              account.active
                                ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                                : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-300'
                            }`}
                          >
                            {account.active ? 'Active' : 'Inactive'}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          {canManage && (
                            <button
                              type="button"
                              onClick={() => openAccountForm(account)}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-[10px] font-bold text-slate-600 hover:border-[#2589FF] hover:text-[#2589FF] dark:border-slate-700 dark:text-slate-300"
                            >
                              <Pencil className="h-3 w-3" /> Edit
                            </button>
                          )}
                        </td>
                      </tr>
                      )}
                    />
                  </tbody>
                </table>
              </div>
            </SectionCard>
          )}

          {tab === 'periods' && (
            <SectionCard
              title="Period close"
              subtitle="Lock accounting periods after review. Closed periods cannot receive new postings."
              action={
                <div className="flex items-center gap-2">
                  <select
                    value={periodYear}
                    onChange={(event) => setPeriodYear(Number(event.target.value))}
                    className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] font-bold text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                  >
                    {[0, 1, 2].map((offset) => {
                      const year = new Date().getFullYear() - offset;
                      return (
                        <option key={year} value={year}>
                          {year}
                        </option>
                      );
                    })}
                  </select>
                  <button
                    type="button"
                    onClick={() => void loadPeriods()}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-[10px] font-bold text-slate-600 hover:border-[#2589FF] dark:border-slate-700 dark:text-slate-300"
                  >
                    <RefreshCw className="h-3 w-3" /> Refresh
                  </button>
                </div>
              }
            >
              {periodsLoading ? (
                <div className="flex items-center justify-center p-10 text-xs font-semibold text-slate-500">
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Loading periods…
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[720px] text-left text-xs">
                    <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500 dark:bg-slate-900/60 dark:text-slate-400">
                      <tr>
                        <th className="px-4 py-2 font-bold">Period</th>
                        <th className="px-4 py-2 font-bold">Range</th>
                        <th className="px-4 py-2 font-bold">Status</th>
                        <th className="px-4 py-2 font-bold">Closed by</th>
                        <th className="px-4 py-2 text-right font-bold">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {periods.map((period) => (
                        <tr key={period.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-900/40">
                          <td className="px-4 py-2.5 font-semibold text-slate-800 dark:text-slate-100">
                            {period.name}
                          </td>
                          <td className="px-4 py-2.5 font-mono text-[10px] text-slate-500">
                            {period.startDate} → {period.endDate}
                          </td>
                          <td className="px-4 py-2.5">
                            <span
                              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[9px] font-bold uppercase ${
                                period.status === 'open'
                                  ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                                  : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                              }`}
                            >
                              {period.status === 'open' ? (
                                <LockOpen className="h-3 w-3" />
                              ) : (
                                <Lock className="h-3 w-3" />
                              )}
                              {period.status}
                            </span>
                          </td>
                          <td className="px-4 py-2.5 text-[10px] text-slate-500">
                            {period.closedBy || '—'}
                            {period.closedAt ? ` · ${new Date(period.closedAt).toLocaleDateString()}` : ''}
                          </td>
                          <td className="px-4 py-2.5 text-right">
                            {canManage && (
                              <button
                                type="button"
                                onClick={() => void togglePeriod(period)}
                                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[10px] font-bold ${
                                  period.status === 'open'
                                    ? 'border-amber-200 bg-amber-50 text-amber-700 hover:bg-amber-100 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300'
                                    : 'border-slate-200 bg-white text-slate-600 hover:border-[#2589FF] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                                }`}
                              >
                                {period.status === 'open' ? (
                                  <>
                                    <Lock className="h-3 w-3" /> Close
                                  </>
                                ) : (
                                  <>
                                    <LockOpen className="h-3 w-3" /> Reopen
                                  </>
                                )}
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </SectionCard>
          )}
        </>
      )}

      <LeftDrawer
        open={journalOpen}
        title="Manual journal entry"
        subtitle="Post a balanced, auditable journal entry into an open accounting period."
        onClose={() => setJournalOpen(false)}
        widthClassName="max-w-3xl"
      >
        <form onSubmit={submitJournal} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-[11px] font-bold text-slate-700 dark:text-slate-200">
                Entry date
              </label>
              <input
                type="date"
                value={journalDate}
                onChange={(event) => setJournalDate(event.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-[11px] font-bold text-slate-700 dark:text-slate-200">
                Description
              </label>
              <input
                value={journalDescription}
                onChange={(event) => setJournalDescription(event.target.value)}
                placeholder="e.g. Reclassify equipment repair cost"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            </div>
            <div className="sm:col-span-3">
              <label className="mb-1 block text-[11px] font-bold text-slate-700 dark:text-slate-200">
                Reference (optional)
              </label>
              <input
                value={journalReference}
                onChange={(event) => setJournalReference(event.target.value)}
                placeholder="Source document, voucher or approval reference"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            </div>
          </div>

          <div className="overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800">
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 bg-slate-50 px-3 py-2 dark:border-slate-800 dark:bg-slate-900/60">
              <span className="text-[10px] font-black uppercase tracking-wide text-slate-500">
                Journal lines
              </span>
              <button
                type="button"
                onClick={() =>
                  setJournalLines((previous) => [
                    ...previous,
                    { accountCode: '', debit: '', credit: '', memo: '' }
                  ])
                }
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10px] font-bold text-slate-600 hover:border-[#2589FF] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
              >
                <Plus className="h-3 w-3" /> Add line
              </button>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {journalLines.map((line, index) => (
                <div key={index} className="grid grid-cols-1 gap-2 p-3 sm:grid-cols-12">
                  <select
                    value={line.accountCode}
                    onChange={(event) =>
                      setJournalLines((previous) =>
                        previous.map((item, itemIndex) =>
                          itemIndex === index ? { ...item, accountCode: event.target.value } : item
                        )
                      )
                    }
                    className="rounded-lg border border-slate-200 px-2 py-2 text-[11px] font-semibold text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white sm:col-span-5"
                  >
                    <option value="">Select account…</option>
                    {activeAccounts.map((account) => (
                      <option key={account.code} value={account.code}>
                        {account.code} — {account.name}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={line.debit}
                    onChange={(event) =>
                      setJournalLines((previous) =>
                        previous.map((item, itemIndex) =>
                          itemIndex === index ? { ...item, debit: event.target.value } : item
                        )
                      )
                    }
                    placeholder="Debit"
                    className="rounded-lg border border-slate-200 px-2 py-2 font-mono text-[11px] font-semibold text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white sm:col-span-2"
                  />
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={line.credit}
                    onChange={(event) =>
                      setJournalLines((previous) =>
                        previous.map((item, itemIndex) =>
                          itemIndex === index ? { ...item, credit: event.target.value } : item
                        )
                      )
                    }
                    placeholder="Credit"
                    className="rounded-lg border border-slate-200 px-2 py-2 font-mono text-[11px] font-semibold text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white sm:col-span-2"
                  />
                  <input
                    value={line.memo}
                    onChange={(event) =>
                      setJournalLines((previous) =>
                        previous.map((item, itemIndex) =>
                          itemIndex === index ? { ...item, memo: event.target.value } : item
                        )
                      )
                    }
                    placeholder="Line memo"
                    className="rounded-lg border border-slate-200 px-2 py-2 text-[11px] font-semibold text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white sm:col-span-2"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setJournalLines((previous) =>
                        previous.length <= 2 ? previous : previous.filter((_, itemIndex) => itemIndex !== index)
                      )
                    }
                    disabled={journalLines.length <= 2}
                    className="inline-flex items-center justify-center rounded-lg border border-slate-200 px-2 py-2 text-slate-400 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-30 dark:border-slate-700"
                    aria-label="Remove journal line"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-slate-50 px-3 py-2 text-[11px] font-bold dark:border-slate-800 dark:bg-slate-900/60">
              <span className="text-slate-600 dark:text-slate-300">
                Debits {money(currency, journalTotals.debit)} · Credits{' '}
                {money(currency, journalTotals.credit)}
              </span>
              <span
                className={`rounded-full px-2 py-0.5 text-[9px] font-black uppercase ${
                  journalTotals.balanced
                    ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                    : 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300'
                }`}
              >
                {journalTotals.balanced ? 'Balanced' : 'Not balanced'}
              </span>
            </div>
          </div>

          {journalError && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] font-semibold text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200">
              {journalError}
            </div>
          )}

          <button
            type="submit"
            disabled={journalBusy || !journalTotals.balanced}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#2589FF] px-4 py-2.5 text-xs font-bold text-white hover:bg-blue-600 disabled:opacity-60"
          >
            {journalBusy ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <FileSpreadsheet className="h-3.5 w-3.5" />
            )}
            Post journal entry
          </button>
          <p className="text-[10px] font-medium leading-relaxed text-slate-400">
            Posted entries are immutable. Corrections must be made with a reversing entry so the audit
            trail remains complete.
          </p>
        </form>
      </LeftDrawer>

      <LeftDrawer
        open={accountOpen}
        title={editingAccount ? 'Edit ledger account' : 'New ledger account'}
        subtitle={
          editingAccount
            ? `Update the classification for ${editingAccount.code} — ${editingAccount.name}.`
            : 'Add a new account to the facility chart of accounts.'
        }
        onClose={() => setAccountOpen(false)}
      >
        <form onSubmit={submitAccount} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-[11px] font-bold text-slate-700 dark:text-slate-200">
                Account code
              </label>
              <input
                value={accountForm.code}
                disabled={Boolean(editingAccount)}
                onChange={(event) =>
                  setAccountForm((previous) => ({ ...previous, code: event.target.value }))
                }
                placeholder="e.g. 5350"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs font-semibold text-slate-900 disabled:bg-slate-100 disabled:text-slate-500 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-bold text-slate-700 dark:text-slate-200">
                Account name
              </label>
              <input
                value={accountForm.name}
                onChange={(event) =>
                  setAccountForm((previous) => ({ ...previous, name: event.target.value }))
                }
                placeholder="e.g. Waste disposal"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-bold text-slate-700 dark:text-slate-200">
                Account type
              </label>
              <select
                value={accountForm.type}
                disabled={Boolean(editingAccount)}
                onChange={(event) => {
                  const type = event.target.value as LedgerAccountType;
                  setAccountForm((previous) => ({
                    ...previous,
                    type,
                    normalBalance: normalBalanceFor(type),
                    category: defaultCategory(type)
                  }));
                }}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900 disabled:bg-slate-100 disabled:text-slate-500 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              >
                {ACCOUNT_TYPES.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-bold text-slate-700 dark:text-slate-200">
                Category
              </label>
              <select
                value={accountForm.category}
                disabled={Boolean(editingAccount?.isSystem)}
                onChange={(event) =>
                  setAccountForm((previous) => ({
                    ...previous,
                    category: event.target.value as AccountCategory
                  }))
                }
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900 disabled:bg-slate-100 disabled:text-slate-500 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              >
                {CATEGORY_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-bold text-slate-700 dark:text-slate-200">
                Parent account (optional)
              </label>
              <select
                value={accountForm.parentCode}
                onChange={(event) =>
                  setAccountForm((previous) => ({ ...previous, parentCode: event.target.value }))
                }
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              >
                <option value="">No parent</option>
                {overview?.accounts
                  .filter((account) => account.code !== accountForm.code)
                  .map((account) => (
                    <option key={account.code} value={account.code}>
                      {account.code} — {account.name}
                    </option>
                  ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-bold text-slate-700 dark:text-slate-200">
                Normal balance
              </label>
              <select
                value={accountForm.normalBalance}
                disabled={Boolean(editingAccount)}
                onChange={(event) =>
                  setAccountForm((previous) => ({
                    ...previous,
                    normalBalance: event.target.value as NormalBalance
                  }))
                }
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900 disabled:bg-slate-100 disabled:text-slate-500 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              >
                <option value="debit">Debit</option>
                <option value="credit">Credit</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-[11px] font-bold text-slate-700 dark:text-slate-200">
                Description
              </label>
              <textarea
                value={accountForm.description}
                onChange={(event) =>
                  setAccountForm((previous) => ({ ...previous, description: event.target.value }))
                }
                rows={3}
                placeholder="What this account is used for"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            </div>
            {editingAccount && (
              <label className="flex items-center gap-2 text-[11px] font-bold text-slate-700 dark:text-slate-200 sm:col-span-2">
                <input
                  type="checkbox"
                  checked={accountForm.active}
                  disabled={Boolean(editingAccount.isSystem)}
                  onChange={(event) =>
                    setAccountForm((previous) => ({ ...previous, active: event.target.checked }))
                  }
                  className="accent-[#2589FF]"
                />
                Account is active
                {editingAccount.isSystem && (
                  <span className="text-[10px] font-medium text-slate-400">
                    System accounts cannot be deactivated.
                  </span>
                )}
              </label>
            )}
          </div>

          {accountError && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] font-semibold text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200">
              {accountError}
            </div>
          )}

          <button
            type="submit"
            disabled={accountBusy}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#2589FF] px-4 py-2.5 text-xs font-bold text-white hover:bg-blue-600 disabled:opacity-60"
          >
            {accountBusy ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <BadgeCheck className="h-3.5 w-3.5" />
            )}
            {editingAccount ? 'Save account' : 'Create account'}
          </button>
        </form>
      </LeftDrawer>

      <LeftDrawer
        open={Boolean(reverseTarget)}
        title="Reverse journal entry"
        subtitle={
          reverseTarget
            ? `${reverseTarget.entryNumber} · ${reverseTarget.description}`
            : 'Create a reversing entry.'
        }
        onClose={() => setReverseTarget(null)}
      >
        <form onSubmit={submitReverse} className="space-y-4">
          <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-[11px] font-medium leading-relaxed text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
            A reversal posts an equal and opposite entry. The original entry is retained and marked as
            reversed for a complete audit trail.
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-bold text-slate-700 dark:text-slate-200">
              Reason for reversal
            </label>
            <textarea
              value={reverseReason}
              onChange={(event) => setReverseReason(event.target.value)}
              rows={3}
              placeholder="Explain why this journal entry is being reversed"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            />
          </div>
          {reverseError && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] font-semibold text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200">
              {reverseError}
            </div>
          )}
          <button
            type="submit"
            disabled={reverseBusy}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-amber-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-amber-700 disabled:opacity-60"
          >
            {reverseBusy ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Undo2 className="h-3.5 w-3.5" />
            )}
            Post reversal
          </button>
        </form>
      </LeftDrawer>
    </div>
  );
};

export default AccountingView;
