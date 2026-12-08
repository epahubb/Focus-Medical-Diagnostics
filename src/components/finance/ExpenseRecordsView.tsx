import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Banknote,
  CheckCircle2,
  Download,
  Loader2,
  Plus,
  Receipt,
  RefreshCw,
  RotateCcw,
  Search,
  Wallet,
  X
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { roleHasPermission } from '../../config/rbacCatalog';
import { getAuthToken } from '../../utils/authTokenStore';
import { fetchWithStepUp } from '../../utils/stepUpBridge';
import { LeftDrawer } from '../common/LeftDrawer';
import type { ExpenseRecord, LedgerAccount } from '../../types/accounting';

const EXPENSE_CATEGORY_ACCOUNTS: Record<string, string> = {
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

const PAYMENT_METHODS = [
  { value: 'cash', label: 'Cash' },
  { value: 'momo_mtn', label: 'MTN Mobile Money' },
  { value: 'momo_telecel', label: 'Telecel Cash' },
  { value: 'card', label: 'Card / POS' },
  { value: 'bank_transfer', label: 'Bank transfer' },
  { value: 'accounts_payable', label: 'On credit / Accounts payable' },
  { value: 'non_cash', label: 'Non-cash (depreciation)' }
];

const money = (currency: string, value: number) =>
  `${currency} ${Number(value || 0).toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })}`;

const iso = (date: Date) => date.toISOString().slice(0, 10);

async function requestJson<T>(path: string): Promise<T> {
  const token = getAuthToken();
  const headers: Record<string, string> = { 'X-Requested-With': 'TeapCare-SPA' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await fetch(path, { credentials: 'include', headers });
  const json = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error((json as { error?: string }).error || 'The expense service could not be reached.');
  }
  return json as T;
}

async function sendJson<T>(path: string, method: 'POST', body: unknown): Promise<T> {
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
    throw new Error((json as { error?: string }).error || 'The expense could not be saved.');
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

export const ExpenseRecordsView: React.FC = () => {
  const { currentTenant, authenticatedUser, currentUser } = useApp();
  const activeUser = authenticatedUser || currentUser;
  const currency = currentTenant.currency || 'GHS';
  const canRecord = roleHasPermission(
    activeUser.role,
    'finance.expense.record',
    currentTenant.rolePermissions
  );
  const canReverse = roleHasPermission(
    activeUser.role,
    'finance.accounting.manage',
    currentTenant.rolePermissions
  );

  const now = new Date();
  const [from, setFrom] = useState(iso(new Date(now.getFullYear(), now.getMonth(), 1)));
  const [to, setTo] = useState(iso(new Date(now.getFullYear(), now.getMonth() + 1, 0)));
  const [records, setRecords] = useState<ExpenseRecord[]>([]);
  const [accounts, setAccounts] = useState<LedgerAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'posted' | 'reversed'>('all');

  const [formOpen, setFormOpen] = useState(false);
  const [expenseDate, setExpenseDate] = useState(iso(now));
  const [category, setCategory] = useState('Other Operating Expenses');
  const [accountCode, setAccountCode] = useState('5900');
  const [payee, setPayee] = useState('');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [taxAmount, setTaxAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('cash');
  const [reference, setReference] = useState('');
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');

  const [reverseTarget, setReverseTarget] = useState<ExpenseRecord | null>(null);
  const [reverseReason, setReverseReason] = useState('');
  const [reverseBusy, setReverseBusy] = useState(false);
  const [reverseError, setReverseError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [expenseData, accountData] = await Promise.all([
        requestJson<{ ok: boolean; records: ExpenseRecord[] }>(
          `/api/expenses?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`
        ),
        requestJson<{ ok: boolean; accounts: LedgerAccount[] }>('/api/accounting/accounts')
      ]);
      setRecords(expenseData.records);
      setAccounts(accountData.accounts.filter((account) => account.type === 'expense'));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Expenses could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, [from, to]);

  useEffect(() => {
    void load();
  }, [load]);

  const expenseAccounts = useMemo(
    () => accounts.filter((account) => account.active),
    [accounts]
  );

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return records.filter((record) => {
      if (categoryFilter !== 'all' && record.category !== categoryFilter) return false;
      if (statusFilter !== 'all' && record.status !== statusFilter) return false;
      if (!query) return true;
      return [
        record.expenseNumber,
        record.category,
        record.payee || '',
        record.description,
        record.accountCode,
        record.paymentMethod,
        record.amount.toFixed(2)
      ]
        .join(' ')
        .toLowerCase()
        .includes(query);
    });
  }, [records, search, categoryFilter, statusFilter]);

  const categories = useMemo(
    () => Array.from(new Set(records.map((record) => record.category))).sort(),
    [records]
  );

  const summary = useMemo(() => {
    const posted = records.filter((record) => record.status === 'posted');
    const total = posted.reduce((sum, record) => sum + record.amount, 0);
    const tax = posted.reduce((sum, record) => sum + record.taxAmount, 0);
    const payable = posted
      .filter((record) => record.paymentMethod === 'accounts_payable')
      .reduce((sum, record) => sum + record.amount, 0);
    const cash = total - payable;
    return { total, tax, payable, cash };
  }, [records]);

  const openForm = () => {
    setExpenseDate(to);
    setCategory('Other Operating Expenses');
    setAccountCode('5900');
    setPayee('');
    setDescription('');
    setAmount('');
    setTaxAmount('');
    setPaymentMethod('cash');
    setReference('');
    setFormError('');
    setFormOpen(true);
  };

  const selectCategory = (nextCategory: string) => {
    setCategory(nextCategory);
    const mapped = EXPENSE_CATEGORY_ACCOUNTS[nextCategory];
    if (mapped) setAccountCode(mapped);
  };

  const submitExpense = async (event: React.FormEvent) => {
    event.preventDefault();
    setFormError('');
    const numeric = Number(amount);
    if (!description.trim()) {
      setFormError('Enter a description for the expense.');
      return;
    }
    if (!Number.isFinite(numeric) || numeric <= 0) {
      setFormError('Enter a valid expense amount.');
      return;
    }
    setBusy(true);
    try {
      await sendJson('/api/expenses', 'POST', {
        branchId: currentTenant.activeBranchId,
        expenseDate,
        category,
        accountCode,
        payee: payee.trim() || undefined,
        description: description.trim(),
        amount: numeric,
        taxAmount: Number(taxAmount || 0),
        paymentMethod,
        reference: reference.trim() || undefined
      });
      setFormOpen(false);
      setNotice('Expense recorded and posted to the accounting ledger.');
      await load();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'The expense could not be recorded.');
    } finally {
      setBusy(false);
    }
  };

  const submitReverse = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!reverseTarget) return;
    if (!reverseReason.trim()) {
      setReverseError('Enter a reason for reversing this expense.');
      return;
    }
    setReverseBusy(true);
    setReverseError('');
    try {
      await sendJson(`/api/expenses/${reverseTarget.id}/reverse`, 'POST', {
        reason: reverseReason.trim()
      });
      setReverseTarget(null);
      setReverseReason('');
      setNotice('Expense reversed. The original entry remains in the audit trail.');
      await load();
    } catch (err) {
      setReverseError(err instanceof Error ? err.message : 'The expense could not be reversed.');
    } finally {
      setReverseBusy(false);
    }
  };

  const exportExpenses = () => {
    downloadCsv(`expenses-${from}-to-${to}.csv`, [
      ['Expense', 'Date', 'Category', 'Account', 'Payee', 'Description', 'Amount', 'Tax', 'Method', 'Status'],
      ...filtered.map((record) => [
        record.expenseNumber,
        record.expenseDate,
        record.category,
        record.accountCode,
        record.payee || '',
        record.description,
        record.amount.toFixed(2),
        record.taxAmount.toFixed(2),
        record.paymentMethod,
        record.status
      ])
    ]);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 xl:flex-row xl:items-start xl:justify-between">
        <div className="flex items-center gap-2.5">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300">
            <Receipt className="h-5 w-5" />
          </span>
          <div>
            <h2 className="text-lg font-black tracking-tight text-slate-900 dark:text-white">
              Expenses &amp; Payables
            </h2>
            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Record facility expenses, post them to the ledger and track supplier payables.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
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
            onClick={exportExpenses}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:border-[#2589FF] dark:border-slate-700 dark:bg-[#131924] dark:text-slate-200"
          >
            <Download className="h-3.5 w-3.5" /> Export
          </button>
          {canRecord && (
            <button
              type="button"
              onClick={openForm}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#2589FF] px-3.5 py-2 text-xs font-bold text-white hover:bg-blue-600"
            >
              <Plus className="h-3.5 w-3.5" /> Record expense
            </button>
          )}
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#131924]">
        <div className="flex flex-wrap items-end gap-3 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
          <label className="flex flex-col gap-1">
            From
            <input
              type="date"
              value={from}
              max={to}
              onChange={(event) => setFrom(event.target.value)}
              className="rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono text-[11px] text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            />
          </label>
          <label className="flex flex-col gap-1">
            To
            <input
              type="date"
              value={to}
              min={from}
              onChange={(event) => setTo(event.target.value)}
              className="rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono text-[11px] text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            />
          </label>
          <span className="ml-auto text-[10px] font-medium text-slate-400">
            Expenses post automatically to the accounting ledger and profit and loss.
          </span>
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

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { label: 'Recorded expenses', value: money(currency, summary.total), hint: `${records.length} record(s)` },
          { label: 'Cash / bank paid', value: money(currency, summary.cash), hint: 'Paid immediately' },
          { label: 'On credit / payable', value: money(currency, summary.payable), hint: 'Owed to suppliers' },
          { label: 'Input tax recoverable', value: money(currency, summary.tax), hint: 'Tax included on expenses' }
        ].map((card) => (
          <div
            key={card.label}
            className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#131924]"
          >
            <div className="text-[10px] font-bold uppercase tracking-wide text-slate-400">{card.label}</div>
            <div className="mt-1 font-mono text-lg font-black text-slate-900 dark:text-white">{card.value}</div>
            <div className="mt-1 text-[10px] font-medium text-slate-400">{card.hint}</div>
          </div>
        ))}
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-[#131924]">
        <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
          <div className="relative min-w-0 flex-1">
            <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search expense number, payee, description, category or amount…"
              className="w-full rounded-xl border border-slate-200 bg-slate-50/60 py-2 pl-8 pr-3 text-xs font-semibold text-slate-800 outline-none focus:border-[#2589FF] focus:bg-white dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            />
          </div>
          <select
            value={categoryFilter}
            onChange={(event) => setCategoryFilter(event.target.value)}
            className="rounded-xl border border-slate-200 px-2.5 py-2 text-[11px] font-bold text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <option value="all">All categories</option>
            {categories.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
          <select
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value as typeof statusFilter)}
            className="rounded-xl border border-slate-200 px-2.5 py-2 text-[11px] font-bold text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <option value="all">All statuses</option>
            <option value="posted">Posted</option>
            <option value="reversed">Reversed</option>
          </select>
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#131924]">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[980px] text-left text-xs">
            <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500 dark:bg-slate-900/60 dark:text-slate-400">
              <tr>
                <th className="px-4 py-3 font-bold">Expense</th>
                <th className="px-4 py-3 font-bold">Category / account</th>
                <th className="px-4 py-3 font-bold">Payee / description</th>
                <th className="px-4 py-3 text-right font-bold">Amount</th>
                <th className="px-4 py-3 text-right font-bold">Tax</th>
                <th className="px-4 py-3 font-bold">Payment</th>
                <th className="px-4 py-3 font-bold">Status</th>
                <th className="px-4 py-3 text-right font-bold">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filtered.map((record) => (
                <tr key={record.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-900/40">
                  <td className="px-4 py-3">
                    <div className="font-mono text-[11px] font-bold text-slate-900 dark:text-white">
                      {record.expenseNumber}
                    </div>
                    <div className="font-mono text-[10px] text-slate-400">{record.expenseDate}</div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-semibold text-slate-800 dark:text-slate-100">{record.category}</div>
                    <div className="font-mono text-[10px] text-slate-400">{record.accountCode}</div>
                  </td>
                  <td className="max-w-[280px] px-4 py-3">
                    <div className="truncate font-semibold text-slate-700 dark:text-slate-200">
                      {record.payee || '—'}
                    </div>
                    <div className="truncate text-[10px] text-slate-400">{record.description}</div>
                  </td>
                  <td className="px-4 py-3 text-right font-mono font-bold text-slate-900 dark:text-white">
                    {money(currency, record.amount)}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-slate-600 dark:text-slate-300">
                    {record.taxAmount ? money(currency, record.taxAmount) : '—'}
                  </td>
                  <td className="px-4 py-3 text-[10px] font-semibold capitalize text-slate-600 dark:text-slate-300">
                    {record.paymentMethod.replace(/_/g, ' ')}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[9px] font-bold uppercase ${
                        record.status === 'posted'
                          ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                          : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-300'
                      }`}
                    >
                      {record.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    {canReverse && record.status === 'posted' ? (
                      <button
                        type="button"
                        onClick={() => {
                          setReverseTarget(record);
                          setReverseReason('');
                          setReverseError('');
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2 py-1 text-[10px] font-bold text-amber-700 hover:bg-amber-100 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300"
                      >
                        <RotateCcw className="h-3 w-3" /> Reverse
                      </button>
                    ) : (
                      <span className="text-[10px] text-slate-400">—</span>
                    )}
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-4 py-12 text-center text-slate-400">
                    {records.length === 0
                      ? 'No expenses recorded in this period.'
                      : 'No expenses match the current filters.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 px-4 py-3 text-[11px] font-semibold text-slate-500 dark:border-slate-800">
          <span>
            {filtered.length} of {records.length} expense(s)
          </span>
          <span className="font-mono">{money(currency, summary.total)} total posted</span>
        </div>
      </div>

      <LeftDrawer
        open={formOpen}
        title="Record expense"
        subtitle="Post the expense to the ledger and update the supplier or cash position."
        onClose={() => setFormOpen(false)}
        widthClassName="max-w-3xl"
      >
        <form onSubmit={submitExpense} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-[11px] font-bold text-slate-700 dark:text-slate-200">
                Expense date
              </label>
              <input
                type="date"
                value={expenseDate}
                onChange={(event) => setExpenseDate(event.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-bold text-slate-700 dark:text-slate-200">
                Category
              </label>
              <select
                value={category}
                onChange={(event) => selectCategory(event.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              >
                {Object.keys(EXPENSE_CATEGORY_ACCOUNTS).map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-bold text-slate-700 dark:text-slate-200">
                Expense account
              </label>
              <select
                value={accountCode}
                onChange={(event) => setAccountCode(event.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              >
                {expenseAccounts.map((account) => (
                  <option key={account.code} value={account.code}>
                    {account.code} — {account.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-bold text-slate-700 dark:text-slate-200">
                Payee / vendor
              </label>
              <input
                value={payee}
                onChange={(event) => setPayee(event.target.value)}
                placeholder="e.g. Ghana Water Company"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-[11px] font-bold text-slate-700 dark:text-slate-200">
                Description
              </label>
              <input
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                placeholder="What was the expense for?"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-bold text-slate-700 dark:text-slate-200">
                Total amount ({currency})
              </label>
              <input
                type="number"
                min={0}
                step="0.01"
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
                placeholder="0.00"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs font-semibold text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-bold text-slate-700 dark:text-slate-200">
                Tax included (optional)
              </label>
              <input
                type="number"
                min={0}
                step="0.01"
                value={taxAmount}
                onChange={(event) => setTaxAmount(event.target.value)}
                placeholder="0.00"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs font-semibold text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-bold text-slate-700 dark:text-slate-200">
                Payment method
              </label>
              <select
                value={paymentMethod}
                onChange={(event) => setPaymentMethod(event.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              >
                {PAYMENT_METHODS.map((method) => (
                  <option key={method.value} value={method.value}>
                    {method.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-bold text-slate-700 dark:text-slate-200">
                Reference / voucher
              </label>
              <input
                value={reference}
                onChange={(event) => setReference(event.target.value)}
                placeholder="Invoice, receipt or voucher number"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3 text-[10px] font-medium leading-relaxed text-slate-600 dark:border-slate-800 dark:bg-slate-900/50 dark:text-slate-300">
            <div className="flex items-center gap-1.5 font-bold text-slate-800 dark:text-slate-100">
              <Banknote className="h-3.5 w-3.5 text-[#2589FF]" /> Posting preview
            </div>
            <p className="mt-1">
              Dr {accountCode} expense {money(currency, Math.max(0, Number(amount || 0) - Number(taxAmount || 0)))}
              {Number(taxAmount || 0) > 0
                ? ` · Dr 1310 input tax ${money(currency, Number(taxAmount || 0))}`
                : ''}{' '}
              · Cr {paymentMethod === 'accounts_payable' ? '2000 accounts payable' : paymentMethod === 'non_cash' ? '1510 accumulated depreciation' : 'cash / bank'} {money(currency, Number(amount || 0))}
            </p>
          </div>

          {formError && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] font-semibold text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200">
              {formError}
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#2589FF] px-4 py-2.5 text-xs font-bold text-white hover:bg-blue-600 disabled:opacity-60"
          >
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Wallet className="h-3.5 w-3.5" />}
            Record and post expense
          </button>
        </form>
      </LeftDrawer>

      <LeftDrawer
        open={Boolean(reverseTarget)}
        title="Reverse expense"
        subtitle={
          reverseTarget
            ? `${reverseTarget.expenseNumber} · ${reverseTarget.description}`
            : 'Create a reversing entry.'
        }
        onClose={() => setReverseTarget(null)}
      >
        <form onSubmit={submitReverse} className="space-y-4">
          <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-[11px] font-medium leading-relaxed text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
            The expense remains in the audit trail and its journal is reversed with an equal and
            opposite entry. The expense will show as reversed.
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-bold text-slate-700 dark:text-slate-200">
              Reason for reversal
            </label>
            <textarea
              value={reverseReason}
              onChange={(event) => setReverseReason(event.target.value)}
              rows={3}
              placeholder="Explain why this expense is being reversed"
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
            {reverseBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RotateCcw className="h-3.5 w-3.5" />}
            Post reversal
          </button>
        </form>
      </LeftDrawer>
    </div>
  );
};

export default ExpenseRecordsView;
