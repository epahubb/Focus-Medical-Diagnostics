import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Banknote,
  CheckCircle2,
  FileSpreadsheet,
  Loader2,
  Paperclip,
  Pencil,
  Plus,
  Printer,
  Receipt,
  RefreshCw,
  RotateCcw,
  Search,
  Upload,
  Wallet,
  X
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { roleHasPermission } from '../../config/rbacCatalog';
import { getAuthToken } from '../../utils/authTokenStore';
import { fetchWithStepUp } from '../../utils/stepUpBridge';
import { LeftDrawer } from '../common/LeftDrawer';
import { PaginatedTableRows } from '../common/TablePagination';
import type { ExpenseBreakdown, ExpenseRecord, LedgerAccount } from '../../types/accounting';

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
    throw new Error((json as { error?: string }).error || 'The expense could not be saved.');
  }
  return json as T;
}

const downloadExcel = (filename: string, title: string, rows: (string | number)[][]) => {
  const escape = (value: string | number) =>
    String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const html = `<html><head><meta charset="utf-8" /></head><body><table border="1"><tr><th colspan="${Math.max(
    1,
    rows[0]?.length || 1
  )}">${escape(title)}</th></tr>${rows
    .map(
      (row) =>
        `<tr>${row.map((cell) => `<td>${escape(cell)}</td>`).join('')}</tr>`
    )
    .join('')}</table></body></html>`;
  const blob = new Blob([html], { type: 'application/vnd.ms-excel;charset=utf-8;' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(link.href);
};

const escapeHtml = (value: unknown) =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const periodRange = (preset: 'today' | 'week' | 'month' | 'quarter' | 'year') => {
  const base = new Date();
  if (preset === 'today') {
    const value = iso(base);
    return { from: value, to: value };
  }
  if (preset === 'week') {
    const day = base.getDay();
    const mondayOffset = day === 0 ? -6 : 1 - day;
    const start = new Date(base);
    start.setDate(base.getDate() + mondayOffset);
    return { from: iso(start), to: iso(base) };
  }
  if (preset === 'month') {
    return {
      from: iso(new Date(base.getFullYear(), base.getMonth(), 1)),
      to: iso(new Date(base.getFullYear(), base.getMonth() + 1, 0))
    };
  }
  if (preset === 'quarter') {
    const quarterStart = Math.floor(base.getMonth() / 3) * 3;
    return {
      from: iso(new Date(base.getFullYear(), quarterStart, 1)),
      to: iso(new Date(base.getFullYear(), quarterStart + 3, 0))
    };
  }
  return {
    from: iso(new Date(base.getFullYear(), 0, 1)),
    to: iso(new Date(base.getFullYear(), 11, 31))
  };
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
  const [breakdown, setBreakdown] = useState<ExpenseBreakdown | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'posted' | 'reversed'>('all');

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [expenseDate, setExpenseDate] = useState(iso(now));
  const [category, setCategory] = useState('Other Operating Expenses');
  const [accountCode, setAccountCode] = useState('5900');
  const [payee, setPayee] = useState('');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [taxAmount, setTaxAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('cash');
  const [reference, setReference] = useState('');
  const [attachmentFile, setAttachmentFile] = useState<File | null>(null);
  const [attachmentId, setAttachmentId] = useState('');
  const [attachmentName, setAttachmentName] = useState('');
  const [attachmentUrl, setAttachmentUrl] = useState('');
  const [changeReason, setChangeReason] = useState('');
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
      const [expenseData, accountData, breakdownData] = await Promise.all([
        requestJson<{ ok: boolean; records: ExpenseRecord[] }>(
          `/api/expenses?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`
        ),
        requestJson<{ ok: boolean; accounts: LedgerAccount[] }>('/api/accounting/accounts'),
        requestJson<ExpenseBreakdown & { ok: boolean }>(
          `/api/expenses/breakdown?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`
        )
      ]);
      setRecords(expenseData.records);
      setAccounts(accountData.accounts.filter((account) => account.type === 'expense'));
      setBreakdown(breakdownData);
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
    setEditingId(null);
    setExpenseDate(to);
    setCategory('Other Operating Expenses');
    setAccountCode('5900');
    setPayee('');
    setDescription('');
    setAmount('');
    setTaxAmount('');
    setPaymentMethod('cash');
    setReference('');
    setAttachmentFile(null);
    setAttachmentId('');
    setAttachmentName('');
    setAttachmentUrl('');
    setChangeReason('');
    setFormError('');
    setFormOpen(true);
  };

  const openEdit = (record: ExpenseRecord) => {
    setEditingId(record.id);
    setExpenseDate(record.expenseDate);
    setCategory(record.category);
    setAccountCode(record.accountCode);
    setPayee(record.payee || '');
    setDescription(record.description);
    setAmount(String(record.amount));
    setTaxAmount(String(record.taxAmount || 0));
    setPaymentMethod(record.paymentMethod);
    setReference(record.reference || '');
    setAttachmentFile(null);
    setAttachmentId(record.attachmentId || '');
    setAttachmentName(record.attachmentName || '');
    setAttachmentUrl(record.attachmentUrl || '');
    setChangeReason('');
    setFormError('');
    setFormOpen(true);
  };

  const uploadAttachment = async (file: File): Promise<{ id: string; name: string }> => {
    if (file.size > 10 * 1024 * 1024) {
      throw new Error('Supporting document must be 10MB or smaller.');
    }
    const base64 = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const result = String(reader.result || '');
        resolve(result.includes(',') ? result.split(',')[1] : result);
      };
      reader.onerror = () => reject(new Error('The attachment could not be read.'));
      reader.readAsDataURL(file);
    });
    const uploaded = await sendJson<{ ok: boolean; document: { id: string } }>(
      '/api/documents',
      'POST',
      {
        category: 'expense-receipt',
        originalName: file.name,
        mimeType: file.type || 'application/octet-stream',
        base64
      }
    );
    return { id: uploaded.document.id, name: file.name };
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
    if (editingId && !changeReason.trim()) {
      setFormError('Enter a reason for editing this expense.');
      return;
    }
    setBusy(true);
    try {
      let nextAttachmentId = attachmentId;
      let nextAttachmentName = attachmentName;
      if (attachmentFile) {
        const uploaded = await uploadAttachment(attachmentFile);
        nextAttachmentId = uploaded.id;
        nextAttachmentName = uploaded.name;
      }
      const payload = {
        branchId: currentTenant.activeBranchId,
        expenseDate,
        category,
        accountCode,
        payee: payee.trim() || undefined,
        description: description.trim(),
        amount: numeric,
        taxAmount: Number(taxAmount || 0),
        paymentMethod,
        reference: reference.trim() || undefined,
        attachmentId: nextAttachmentId || undefined,
        attachmentName: nextAttachmentName || undefined
      };
      if (editingId) {
        await sendJson(`/api/expenses/${editingId}`, 'PATCH', {
          ...payload,
          reason: changeReason.trim()
        });
        setNotice('Expense edited. The original posting and the correction remain in the audit trail.');
      } else {
        await sendJson('/api/expenses', 'POST', payload);
        setNotice('Expense recorded and posted to the accounting ledger.');
      }
      setFormOpen(false);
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

  const reportRecords = useMemo(
    () => records.filter((record) => record.status === 'posted'),
    [records]
  );

  const exportExpenses = () => {
    const rows: (string | number)[][] = [
      ['Expenditure Breakdown', `${from} to ${to}`],
      ['Total expenditure', reportRecords.reduce((sum, record) => sum + record.amount, 0).toFixed(2)],
      ['Transactions', reportRecords.length],
      [],
      ['Category', 'Account', 'Transactions', 'Amount', 'Share %', 'Cumulative'],
      ...(breakdown?.categories || []).map((row) => [
        row.category,
        row.accountCode,
        row.count,
        row.amount.toFixed(2),
        row.share.toFixed(1),
        row.cumulative.toFixed(2)
      ]),
      [],
      ['Expense', 'Date', 'Category', 'Payee', 'Description', 'Amount', 'Tax', 'Method', 'Status'],
      ...reportRecords.map((record) => [
        record.expenseNumber,
        record.expenseDate,
        record.category,
        record.payee || '',
        record.description,
        record.amount.toFixed(2),
        record.taxAmount.toFixed(2),
        record.paymentMethod,
        record.status
      ])
    ];
    downloadExcel(
      `expenditure-breakdown-${from}-to-${to}.xls`,
      `${currentTenant.name} — Expenditure Breakdown ${from} to ${to}`,
      rows
    );
  };

  const printExpenseReport = () => {
    const categoryRows = (breakdown?.categories || [])
      .map(
        (row) => `<tr>
          <td>${escapeHtml(row.category)}</td>
          <td>${escapeHtml(row.accountCode)}</td>
          <td class="num">${row.count}</td>
          <td class="num">${escapeHtml(money(currency, row.amount))}</td>
          <td class="num">${row.share.toFixed(1)}%</td>
          <td class="num">${escapeHtml(money(currency, row.cumulative))}</td>
        </tr>`
      )
      .join('');
    const transactionRows = reportRecords
      .map(
        (record) => `<tr>
          <td>${escapeHtml(record.expenseNumber)}</td>
          <td>${escapeHtml(record.expenseDate)}</td>
          <td>${escapeHtml(record.category)}</td>
          <td>${escapeHtml(record.payee || '—')}</td>
          <td>${escapeHtml(record.description)}</td>
          <td>${escapeHtml(record.paymentMethod.replace(/_/g, ' '))}</td>
          <td class="num">${escapeHtml(money(currency, record.amount))}</td>
        </tr>`
      )
      .join('');
    const total = reportRecords.reduce((sum, record) => sum + record.amount, 0);
    const html = `<!doctype html><html><head><meta charset="utf-8" /><title>Expenditure Breakdown ${escapeHtml(
      from
    )} to ${escapeHtml(to)}</title><style>
      @page { size: A4 portrait; margin: 12mm; }
      * { box-sizing: border-box; }
      body { font-family: Arial, Helvetica, sans-serif; color: #0f172a; font-size: 10px; }
      h1 { font-size: 18px; margin: 0; }
      h2 { font-size: 12px; margin: 16px 0 6px; }
      .muted { color: #64748b; font-size: 10px; }
      .brand { border-bottom: 3px solid #1b6fd1; padding-bottom: 8px; margin-bottom: 12px; }
      .summary { display: flex; gap: 8px; margin: 10px 0 14px; }
      .card { flex: 1; border: 1px solid #cbd5e1; padding: 8px; }
      .card span { display: block; color: #64748b; font-size: 9px; text-transform: uppercase; }
      .card strong { display: block; margin-top: 4px; font-size: 13px; }
      table { width: 100%; border-collapse: collapse; margin-top: 4px; }
      th { background: #e8f1fd; color: #0f172a; text-align: left; padding: 5px; font-size: 9px; }
      td { border-bottom: 1px solid #e2e8f0; padding: 5px; vertical-align: top; }
      .num { text-align: right; white-space: nowrap; }
      tr:nth-child(even) td { background: #f8fafc; }
      .footer { margin-top: 16px; border-top: 1px solid #cbd5e1; padding-top: 6px; color: #64748b; font-size: 8px; }
    </style></head><body>
      <div class="brand">
        <h1>${escapeHtml(currentTenant.name)}</h1>
        <div class="muted">Expenditure Breakdown Report · ${escapeHtml(from)} to ${escapeHtml(to)}</div>
      </div>
      <div class="summary">
        <div class="card"><span>Total expenditure</span><strong>${escapeHtml(money(currency, total))}</strong></div>
        <div class="card"><span>Expense entries</span><strong>${reportRecords.length}</strong></div>
        <div class="card"><span>Categories used</span><strong>${breakdown?.categories.length || 0}</strong></div>
      </div>
      <h2>Expenditure by category</h2>
      <table><thead><tr><th>Category</th><th>Account</th><th class="num">Entries</th><th class="num">Amount</th><th class="num">Share</th><th class="num">Cumulative</th></tr></thead><tbody>${categoryRows}</tbody></table>
      <h2>Expense transactions</h2>
      <table><thead><tr><th>Expense</th><th>Date</th><th>Category</th><th>Payee</th><th>Description</th><th>Method</th><th class="num">Amount</th></tr></thead><tbody>${transactionRows}</tbody></table>
      <div class="footer">Generated ${escapeHtml(new Date().toLocaleString())} · Reversed entries are excluded from this report.</div>
    </body></html>`;
    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);
    const doc = iframe.contentDocument;
    if (!doc) {
      iframe.remove();
      return;
    }
    doc.open();
    doc.write(html);
    doc.close();
    window.setTimeout(() => {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
      window.setTimeout(() => iframe.remove(), 1500);
    }, 150);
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
              Expense Management
            </h2>
            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Record expenditure, review category totals and export the expenditure breakdown report.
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
            <FileSpreadsheet className="h-3.5 w-3.5" /> Excel
          </button>
          <button
            type="button"
            onClick={printExpenseReport}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:border-[#2589FF] dark:border-slate-700 dark:bg-[#131924] dark:text-slate-200"
          >
            <Printer className="h-3.5 w-3.5" /> Print / PDF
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
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: 'today', label: 'Daily' },
              { id: 'week', label: 'Weekly' },
              { id: 'month', label: 'Monthly' },
              { id: 'quarter', label: 'Quarterly' },
              { id: 'year', label: 'Yearly' }
            ].map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => {
                  const range = periodRange(
                    preset.id as 'today' | 'week' | 'month' | 'quarter' | 'year'
                  );
                  setFrom(range.from);
                  setTo(range.to);
                }}
                className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-[10px] font-bold text-slate-600 hover:border-[#2589FF] hover:text-[#2589FF] dark:border-slate-700 dark:text-slate-300"
              >
                {preset.label}
              </button>
            ))}
            <span className="text-[10px] font-semibold text-slate-400">Custom range</span>
          </div>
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

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#131924]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3 dark:border-slate-800">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Expenditure Breakdown
              </h3>
              <p className="text-[10px] font-medium text-slate-400">
                {from} to {to} · figures update automatically from expense transactions
              </p>
            </div>
            <span className="rounded-full bg-amber-50 px-2.5 py-1 text-[10px] font-bold text-amber-700 dark:bg-amber-950/50 dark:text-amber-300">
              {money(currency, breakdown?.total || 0)}
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-left text-xs">
              <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500 dark:bg-slate-900/60 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-2 font-bold">Category</th>
                  <th className="px-4 py-2 font-bold">Account</th>
                  <th className="px-4 py-2 text-right font-bold">Entries</th>
                  <th className="px-4 py-2 text-right font-bold">Amount</th>
                  <th className="px-4 py-2 text-right font-bold">Share</th>
                  <th className="px-4 py-2 text-right font-bold">Cumulative</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                <PaginatedTableRows
                  items={breakdown?.categories || []}
                  colSpan={6}
                  renderRow={(row) => (
                  <tr key={row.category} className="hover:bg-slate-50/70 dark:hover:bg-slate-900/40">
                    <td className="px-4 py-2.5 font-semibold text-slate-800 dark:text-slate-100">
                      {row.category}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-[10px] text-slate-400">{row.accountCode}</td>
                    <td className="px-4 py-2.5 text-right font-mono text-slate-500">{row.count}</td>
                    <td className="px-4 py-2.5 text-right font-mono font-bold text-slate-900 dark:text-white">
                      {money(currency, row.amount)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-slate-500">
                      {row.share.toFixed(1)}%
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-slate-700 dark:text-slate-300">
                      {money(currency, row.cumulative)}
                    </td>
                  </tr>
                  )}
                />
                {(breakdown?.categories || []).length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center text-slate-400">
                      No expenditure recorded for this period.
                    </td>
                  </tr>
                )}
              </tbody>
              <tfoot className="bg-slate-50 text-xs font-black dark:bg-slate-900/60">
                <tr>
                  <td colSpan={3} className="px-4 py-3 text-slate-900 dark:text-white">
                    Total expenditure
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-slate-900 dark:text-white">
                    {money(currency, breakdown?.total || 0)}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-slate-400">100%</td>
                  <td className="px-4 py-3 text-right font-mono text-slate-400">—</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#131924]">
          <h3 className="text-xs font-black uppercase tracking-wide text-slate-500 dark:text-slate-400">
            Category share
          </h3>
          <div className="mt-3 space-y-3">
            {(breakdown?.categories || []).slice(0, 8).map((row) => (
              <div key={row.category}>
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="truncate font-bold text-slate-700 dark:text-slate-200">
                    {row.category}
                  </span>
                  <span className="shrink-0 font-mono text-[10px] font-bold text-slate-500">
                    {row.share.toFixed(1)}%
                  </span>
                </div>
                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                  <div
                    className="h-full rounded-full bg-amber-500"
                    style={{ width: `${Math.max(2, Math.min(100, row.share))}%` }}
                  />
                </div>
              </div>
            ))}
            {(breakdown?.categories || []).length === 0 && (
              <p className="text-[11px] text-slate-400">
                Category analysis appears after expenses are recorded.
              </p>
            )}
          </div>
          <p className="mt-4 rounded-xl bg-slate-50 px-3 py-2 text-[10px] font-medium leading-relaxed text-slate-500 dark:bg-slate-900/60 dark:text-slate-400">
            Reversed entries are excluded from the breakdown and remain available in the audit trail.
          </p>
        </div>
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
              <PaginatedTableRows
                items={filtered}
                colSpan={8}
                renderRow={(record) => (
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
                    {record.attachmentUrl && (
                      <a
                        href={record.attachmentUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="mt-1 inline-flex items-center gap-1 text-[10px] font-bold text-[#2589FF] hover:underline"
                      >
                        <Paperclip className="h-3 w-3" />
                        {record.attachmentName || 'Supporting document'}
                      </a>
                    )}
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
                    <div className="flex flex-wrap items-center justify-end gap-1.5">
                      {canRecord && record.status === 'posted' && (
                        <button
                          type="button"
                          onClick={() => openEdit(record)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10px] font-bold text-slate-600 hover:border-[#2589FF] hover:text-[#2589FF] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                        >
                          <Pencil className="h-3 w-3" /> Edit
                        </button>
                      )}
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
                        !canRecord && <span className="text-[10px] text-slate-400">—</span>
                      )}
                    </div>
                  </td>
                </tr>
                )}
              />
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
        title={editingId ? 'Edit expense' : 'Record expense'}
        subtitle={
          editingId
            ? 'Correct the expense. The original posting is reversed and the amendment is recorded in the audit trail.'
            : 'Post the expense to the ledger and update the supplier or cash position.'
        }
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
            <div className="sm:col-span-2">
              <label className="mb-1 block text-[11px] font-bold text-slate-700 dark:text-slate-200">
                Supporting document / receipt
              </label>
              <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-dashed border-slate-300 bg-slate-50/60 px-3 py-2 text-[11px] font-semibold text-slate-600 hover:border-[#2589FF] dark:border-slate-700 dark:bg-slate-900/50 dark:text-slate-300">
                <span className="inline-flex min-w-0 items-center gap-1.5">
                  <Upload className="h-3.5 w-3.5 shrink-0 text-[#2589FF]" />
                  <span className="truncate">
                    {attachmentFile
                      ? attachmentFile.name
                      : attachmentName || 'Attach a PDF or image (max 10MB)'}
                  </span>
                </span>
                <span className="shrink-0 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10px] font-bold text-slate-600 dark:border-slate-700 dark:bg-slate-900">
                  Browse
                </span>
                <input
                  type="file"
                  accept="application/pdf,image/*"
                  className="hidden"
                  onChange={(event) => {
                    const file = event.target.files?.[0] || null;
                    setAttachmentFile(file);
                  }}
                />
              </label>
              {attachmentId && !attachmentFile && (
                <a
                  href={attachmentUrl || '#'}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-1 inline-flex items-center gap-1 text-[10px] font-bold text-[#2589FF] hover:underline"
                >
                  <Paperclip className="h-3 w-3" /> View existing attachment
                </a>
              )}
            </div>
            {editingId && (
              <div className="sm:col-span-2">
                <label className="mb-1 block text-[11px] font-bold text-slate-700 dark:text-slate-200">
                  Reason for editing
                </label>
                <textarea
                  value={changeReason}
                  onChange={(event) => setChangeReason(event.target.value)}
                  rows={2}
                  placeholder="Explain why this expense is being corrected"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
              </div>
            )}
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
            {editingId ? 'Save expense changes' : 'Record and post expense'}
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
