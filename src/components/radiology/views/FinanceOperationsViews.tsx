import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BarChart3,
  CheckCircle2,
  Clock,
  CreditCard,
  History,
  Loader2,
  Pencil,
  Plus,
  Printer,
  Receipt,
  RotateCcw,
  ShieldCheck,
  Trash2,
  TrendingUp,
  Users,
  Wallet,
  X
} from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { useRadiology } from '../../../context/RadiologyContext';
import { roleHasPermission } from '../../../config/rbacCatalog';
import { FinancialDocumentPrintModal } from '../../common/FinancialDocumentPrintModal';
import { TablePagination, useTablePagination } from '../../common/TablePagination';
import { PaystackCheckoutModal } from '../../common/PaystackCheckoutModal';
import { FinanceCorrectionModal } from '../../common/FinanceCorrectionModal';
import { RowAction } from '../../common/RowAction';
import { SuperAdminDeleteButton } from '../../common/SuperAdminDeleteButton';
import { ACCESS_DENIED_MESSAGE } from '../../../config/accessControl';
import { TableSummaryCards } from '../../common/TableSummaryCards';
import { TableToolbar } from '../../common/TableToolbar';
import { PortalProfileView } from './PortalAccountViews';
import type { Invoice, PaymentMethod, PaymentReceipt } from '../../../types';
import type { RadiologyNavMenu } from '../../../types/radiology';

const PAYMENT_LABELS: Record<PaymentMethod, string> = {
  cash: 'Cash counter',
  momo_mtn: 'MTN Mobile Money',
  momo_telecel: 'Telecel Cash',
  card: 'Visa / Mastercard POS',
  paystack: 'Paystack online',
  ussd: 'Paystack USSD',
  bank_transfer: 'Bank transfer / Insurance',
  insurance: 'Insurance / HMO'
};

const PAYMENT_METHODS: PaymentMethod[] = ['cash', 'momo_mtn', 'momo_telecel', 'card', 'bank_transfer', 'insurance'];

const DATE_FILTER_OPTIONS = [
  { value: 'all', label: 'All dates' },
  { value: 'today', label: 'Today' },
  { value: 'week', label: 'Last 7 days' },
  { value: 'month', label: 'This month' }
];

const matchesDateFilter = (value: string | undefined, filter: string) => {
  if (filter === 'all') return true;
  if (!value) return false;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return false;
  const now = new Date();
  if (filter === 'today') return date.toDateString() === now.toDateString();
  if (filter === 'week') {
    const start = new Date(now);
    start.setDate(now.getDate() - 7);
    return date >= start;
  }
  if (filter === 'month') {
    return date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth();
  }
  return true;
};

interface ExpenseRecord {
  id: string;
  date: string;
  category: string;
  description: string;
  amount: number;
  method: string;
  recordedBy: string;
}

export const FinanceOperationsViews: React.FC<{ menu: RadiologyNavMenu }> = ({ menu }) => {
  const {
    currentTenant,
    patients,
    invoices,
    recordPayment,
    physicianReferrals,
    settleReferralCommission,
    moduleState,
    saveModuleState,
    refreshBootstrap,
    authenticatedUser,
    currentUser
  } = useApp();
  const { pushToast } = useRadiology();
  const activeUser = authenticatedUser || currentUser;
  const canRecordPayment = roleHasPermission(
    activeUser.role,
    'finance.payment.record',
    currentTenant.rolePermissions
  );
  const canViewPendingPayments = roleHasPermission(
    activeUser.role,
    'finance.payment.pending.view',
    currentTenant.rolePermissions
  );
  const canPrintReceipt = roleHasPermission(
    activeUser.role,
    'finance.receipt.print',
    currentTenant.rolePermissions
  );
  const canViewReceipts = roleHasPermission(
    activeUser.role,
    'finance.receipt.view',
    currentTenant.rolePermissions
  );
  const canAdministerFinance = ['super_admin', 'org_admin'].includes(activeUser.role);
  const currency = currentTenant.currency;
  const tenantInvoices = invoices.filter(
    (invoice) => invoice.tenantId === currentTenant.id && invoice.items.some((item) => item.module === 'radiology')
  );
  const tenantPayments = useMemo(
    () =>
      tenantInvoices
        .flatMap((invoice) =>
          (invoice.payments || []).map((payment) => ({
            payment,
            invoice,
            patientName: invoice.patientName
          }))
        )
        .sort((a, b) => new Date(b.payment.paidAt).getTime() - new Date(a.payment.paidAt).getTime()),
    [tenantInvoices]
  );
  const pendingInvoices = tenantInvoices.filter((invoice) => invoice.status !== 'paid' && invoice.balance > 0);

  const [selectedInvoice, setSelectedInvoice] = useState<Invoice | null>(null);
  const [paystackInvoice, setPaystackInvoice] = useState<Invoice | null>(null);
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<PaymentMethod>('cash');
  const [momoPhone, setMomoPhone] = useState('');
  const [network, setNetwork] = useState('MTN');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [receiptModal, setReceiptModal] = useState<{ invoice: Invoice; receipt: PaymentReceipt } | null>(null);
  const [printInvoice, setPrintInvoice] = useState<Invoice | null>(null);
  const [correction, setCorrection] = useState<{
    mode: 'invoice-edit' | 'invoice-delete' | 'receipt-edit' | 'receipt-delete';
    invoice: Invoice;
    receipt?: PaymentReceipt;
  } | null>(null);
  const [settleReferralId, setSettleReferralId] = useState<string | null>(null);
  const [settleMethod, setSettleMethod] = useState<'paystack' | 'bank_transfer' | 'cash' | 'momo_mtn' | 'momo_telecel'>('paystack');
  const [settleReference, setSettleReference] = useState('');
  const [settling, setSettling] = useState(false);

  const [expenses, setExpenses] = useState<ExpenseRecord[]>(() => {
    const raw = moduleState['rad_expenses'];
    return Array.isArray(raw) ? (raw as ExpenseRecord[]) : [];
  });
  const [expenseDate, setExpenseDate] = useState(new Date().toISOString().slice(0, 10));
  const [expenseCategory, setExpenseCategory] = useState('Operations');
  const [expenseDescription, setExpenseDescription] = useState('');
  const [expenseAmount, setExpenseAmount] = useState('');
  const [expenseMethod, setExpenseMethod] = useState('Bank transfer');

  const [openingFloat, setOpeningFloat] = useState('0');
  const [closingCash, setClosingCash] = useState('');
  const [drawerNotes, setDrawerNotes] = useState('');

  const [referralSearch, setReferralSearch] = useState('');
  const [referralStatusFilter, setReferralStatusFilter] = useState('all');
  const [referralDateFrom, setReferralDateFrom] = useState('');
  const [referralDateTo, setReferralDateTo] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    if (menu === 'fin_referral_commissions') {
      void refreshBootstrap();
    }
    // Refresh once when the commission ledger is opened.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [menu]);

  const refreshCommissions = async () => {
    setRefreshing(true);
    await refreshBootstrap();
    setRefreshing(false);
  };
  const [pendingSearch, setPendingSearch] = useState('');
  const [pendingDateFilter, setPendingDateFilter] = useState('all');
  const [receiptSearch, setReceiptSearch] = useState('');
  const [receiptChannelFilter, setReceiptChannelFilter] = useState('all');
  const [receiptDateFilter, setReceiptDateFilter] = useState('all');
  const [reconciliationSearch, setReconciliationSearch] = useState('');
  const [reconciliationChannel, setReconciliationChannel] = useState('all');
  const [expenseSearch, setExpenseSearch] = useState('');
  const [expenseCategoryFilter, setExpenseCategoryFilter] = useState('all');

  useEffect(() => {
    const raw = moduleState['rad_expenses'];
    if (Array.isArray(raw)) setExpenses(raw as ExpenseRecord[]);
  }, [moduleState]);

  const totalCollected = tenantPayments.reduce((sum, item) => sum + item.payment.amount, 0);
  const totalPending = pendingInvoices.reduce((sum, invoice) => sum + invoice.balance, 0);
  const totalInvoiced = tenantInvoices.reduce((sum, invoice) => sum + invoice.total, 0);
  const today = new Date().toISOString().slice(0, 10);
  const todaysPayments = tenantPayments.filter((item) => item.payment.paidAt.slice(0, 10) === today);
  const cashPayments = tenantPayments.filter((item) => item.payment.method === 'cash');
  const cashToday = todaysPayments
    .filter((item) => item.payment.method === 'cash')
    .reduce((sum, item) => sum + item.payment.amount, 0);
  const cashCollected = cashPayments.reduce((sum, item) => sum + item.payment.amount, 0);

  const byMethod = useMemo(() => {
    const map = new Map<PaymentMethod, number>();
    tenantPayments.forEach((item) => {
      map.set(item.payment.method, (map.get(item.payment.method) || 0) + item.payment.amount);
    });
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
  }, [tenantPayments]);

  const referralCommissions = physicianReferrals.filter((referral) => referral.tenantId === currentTenant.id);
  const commissionAwaiting = referralCommissions
    .filter((referral) => (referral.commissionStatus || 'pending') === 'pending')
    .reduce((sum, referral) => sum + (referral.commissionAmount || 0), 0);
  const commissionEarned = referralCommissions
    .filter((referral) => referral.commissionStatus === 'earned')
    .reduce((sum, referral) => sum + (referral.commissionAmount || 0), 0);
  const commissionPaid = referralCommissions
    .filter((referral) => referral.commissionStatus === 'paid')
    .reduce((sum, referral) => sum + (referral.commissionAmount || 0), 0);

  const referralSearchText = referralSearch.trim().toLowerCase();
  const filteredReferrals = referralCommissions.filter((referral) => {
    const status = referral.commissionStatus || 'pending';
    const referralDate = referral.createdAt.slice(0, 10);
    if (referralDateFrom && referralDate < referralDateFrom) return false;
    if (referralDateTo && referralDate > referralDateTo) return false;
    const haystack = [
      referral.referralNumber,
      referral.patientName,
      referral.physicianName,
      referral.serviceSummary,
      status,
      (referral.totalCost || 0).toFixed(2),
      (referral.commissionAmount || 0).toFixed(2)
    ]
      .join(' ')
      .toLowerCase();
    return (
      (!referralSearchText || haystack.includes(referralSearchText)) &&
      (referralStatusFilter === 'all' || status === referralStatusFilter)
    );
  });

  const referralPagination = useTablePagination(filteredReferrals, 10);
  const pendingSearchText = pendingSearch.trim().toLowerCase();
  const filteredPendingInvoices = pendingInvoices.filter((invoice) => {
    const haystack = [
      invoice.invoiceNumber,
      invoice.patientName,
      ...invoice.items.map((item) => item.description),
      invoice.status,
      invoice.total.toFixed(2),
      invoice.balance.toFixed(2)
    ]
      .join(' ')
      .toLowerCase();
    return (
      (!pendingSearchText || haystack.includes(pendingSearchText)) &&
      matchesDateFilter(invoice.createdAt, pendingDateFilter)
    );
  });
  const pendingPagination = useTablePagination(filteredPendingInvoices, 10);

  const receiptSearchText = receiptSearch.trim().toLowerCase();
  const filteredTenantPayments = tenantPayments.filter(({ payment, invoice }) => {
    const haystack = [
      payment.receiptNumber,
      invoice.patientName,
      invoice.invoiceNumber,
      PAYMENT_LABELS[payment.method],
      payment.amount.toFixed(2),
      new Date(payment.paidAt).toLocaleDateString()
    ]
      .join(' ')
      .toLowerCase();
    return (
      (!receiptSearchText || haystack.includes(receiptSearchText)) &&
      (receiptChannelFilter === 'all' || payment.method === receiptChannelFilter) &&
      matchesDateFilter(payment.paidAt, receiptDateFilter)
    );
  });
  const receiptPagination = useTablePagination(filteredTenantPayments, 10);
  const receiptChannelOptions = [
    { value: 'all', label: 'All channels' },
    ...Array.from(new Set(tenantPayments.map((item) => item.payment.method))).map((paymentMethod) => ({
      value: paymentMethod,
      label: PAYMENT_LABELS[paymentMethod]
    }))
  ];

  const reconciliationSearchText = reconciliationSearch.trim().toLowerCase();
  const filteredByMethod = byMethod.filter(
    ([paymentMethod]) =>
      (reconciliationChannel === 'all' || paymentMethod === reconciliationChannel) &&
      (!reconciliationSearchText || PAYMENT_LABELS[paymentMethod].toLowerCase().includes(reconciliationSearchText))
  );
  const reconciliationChannelOptions = [
    { value: 'all', label: 'All channels' },
    ...Array.from(new Set(byMethod.map(([paymentMethod]) => paymentMethod))).map((paymentMethod) => ({
      value: paymentMethod,
      label: PAYMENT_LABELS[paymentMethod]
    }))
  ];

  const expenseSearchText = expenseSearch.trim().toLowerCase();
  const filteredExpenses = expenses.filter((expense) => {
    const haystack = [
      expense.description,
      expense.category,
      expense.method,
      expense.recordedBy,
      expense.date,
      expense.amount.toFixed(2)
    ]
      .join(' ')
      .toLowerCase();
    return (
      (!expenseSearchText || haystack.includes(expenseSearchText)) &&
      (expenseCategoryFilter === 'all' || expense.category === expenseCategoryFilter)
    );
  });
  const expenseCategoryOptions = [
    { value: 'all', label: 'All categories' },
    ...Array.from(new Set(expenses.map((expense) => expense.category))).map((category) => ({
      value: category,
      label: category
    }))
  ];

  const openPayment = (invoice: Invoice) => {
    setSelectedInvoice(invoice);
    setAmount(invoice.balance.toFixed(2));
    setMethod('cash');
    setMomoPhone('');
    setError('');
  };

  const submitPayment = (event: React.FormEvent) => {
    event.preventDefault();
    if (!selectedInvoice) return;
    const numeric = Number(amount);
    if (!Number.isFinite(numeric) || numeric <= 0) {
      setError('Enter a valid payment amount.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const receipt = recordPayment(
        selectedInvoice.id,
        numeric,
        method,
        momoPhone || undefined,
        method === 'momo_mtn' ? 'MTN' : method === 'momo_telecel' ? 'Telecel' : undefined
      );
      setReceiptModal({ invoice: selectedInvoice, receipt });
      setSelectedInvoice(null);
      setSuccess(`Payment ${receipt.receiptNumber} recorded.`);
      pushToast('success', `Payment received · ${receipt.receiptNumber}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Payment could not be recorded.');
    } finally {
      setBusy(false);
    }
  };

  const addExpense = async (event: React.FormEvent) => {
    event.preventDefault();
    const numeric = Number(expenseAmount);
    if (!expenseDescription.trim() || !Number.isFinite(numeric) || numeric <= 0) {
      setError('Enter an expense description and a valid amount.');
      return;
    }
    const record: ExpenseRecord = {
      id: `exp-${Date.now()}`,
      date: expenseDate,
      category: expenseCategory,
      description: expenseDescription.trim(),
      amount: numeric,
      method: expenseMethod,
      recordedBy: activeUser.name
    };
    const next = [record, ...expenses];
    setExpenses(next);
    await saveModuleState('rad_expenses', next);
    setExpenseDescription('');
    setExpenseAmount('');
    setSuccess('Expense recorded.');
    pushToast('success', 'Expense recorded');
  };

  const removeExpense = async (id: string) => {
    if (!canAdministerFinance) {
      pushToast('error', ACCESS_DENIED_MESSAGE);
      return;
    }
    const next = expenses.filter((expense) => expense.id !== id);
    setExpenses(next);
    await saveModuleState('rad_expenses', next);
  };

  const saveDrawer = async () => {
    const expected = Number(openingFloat || 0) + cashToday;
    const counted = Number(closingCash || 0);
    await saveModuleState('rad_cash_drawer', {
      date: today,
      openingFloat: Number(openingFloat || 0),
      cashCollected: cashToday,
      expectedClosing: expected,
      countedClosing: counted,
      variance: counted - expected,
      notes: drawerNotes,
      closedBy: activeUser.name,
      closedAt: new Date().toISOString()
    });
    setSuccess('Cash drawer reconciliation saved.');
    pushToast('success', 'Cash drawer reconciled');
  };

  const settleReferral = physicianReferrals.find((referral) => referral.id === settleReferralId) || null;

  const submitCommissionSettlement = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!settleReferral) return;
    if (settleMethod !== 'cash' && settleReference.trim().length < 3) {
      setError('Enter the Paystack, mobile-money or bank transfer reference.');
      return;
    }
    setSettling(true);
    setError('');
    const result = await settleReferralCommission(settleReferral.id, {
      method: settleMethod,
      reference: settleReference.trim() || undefined
    });
    setSettling(false);
    if (!result.ok) {
      setError(result.error || 'Commission settlement could not be recorded.');
      return;
    }
    setSettleReferralId(null);
    setSettleReference('');
    setSuccess('Commission settlement recorded.');
    pushToast('success', 'Commission settled');
  };

  if (menu === 'fin_profile' || menu === 'cash_profile') {
    return <PortalProfileView title="My Finance Profile" />;
  }

  if (menu === 'fin_revenue') {
    return (
      <div className="space-y-5">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
            <TrendingUp className="h-5 w-5 text-[#2589FF]" /> Revenue
          </h2>
          <p className="text-xs text-slate-500">Collected revenue, outstanding balances and payment-channel mix.</p>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[
            { label: 'Invoiced', value: `${currency} ${totalInvoiced.toFixed(2)}`, hint: 'Radiology services' },
            { label: 'Collected', value: `${currency} ${totalCollected.toFixed(2)}`, hint: 'All receipts' },
            { label: 'Outstanding', value: `${currency} ${totalPending.toFixed(2)}`, hint: 'Pending balances' },
            { label: 'Today', value: `${currency} ${todaysPayments.reduce((s, i) => s + i.payment.amount, 0).toFixed(2)}`, hint: 'Received today' }
          ].map((stat) => (
            <div key={stat.label} className="rounded-2xl border border-slate-200 bg-white p-5">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">{stat.label}</div>
              <div className="mt-1 text-xl font-extrabold tabular-nums text-slate-900">{stat.value}</div>
              <div className="mt-1 text-[11px] text-slate-500">{stat.hint}</div>
            </div>
          ))}
        </div>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <h3 className="text-sm font-bold text-slate-900">Revenue by payment channel</h3>
            <div className="mt-3 space-y-2">
              {byMethod.length === 0 ? (
                <div className="text-xs text-slate-500">No payments recorded.</div>
              ) : (
                byMethod.map(([paymentMethod, value]) => (
                  <div key={paymentMethod} className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-xs">
                    <span className="font-semibold text-slate-700">{PAYMENT_LABELS[paymentMethod]}</span>
                    <span className="font-mono font-bold text-slate-900">{currency} {value.toFixed(2)}</span>
                  </div>
                ))
              )}
            </div>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <h3 className="text-sm font-bold text-slate-900">Recent receipts</h3>
            <div className="mt-3 space-y-2">
              {tenantPayments.slice(0, 6).map(({ payment, invoice }) => (
                <div key={payment.id} className="flex items-center justify-between rounded-xl border border-slate-200 px-3 py-2 text-xs">
                  <div>
                    <div className="font-bold text-slate-800">{invoice.patientName}</div>
                    <div className="font-mono text-[10px] text-slate-400">{payment.receiptNumber}</div>
                  </div>
                  <span className="font-mono font-bold text-emerald-700">{currency} {payment.amount.toFixed(2)}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (menu === 'fin_expenses') {
    const totalExpenses = expenses.reduce((sum, expense) => sum + expense.amount, 0);
    const expenseCategoryCount = new Set(expenses.map((expense) => expense.category)).size;
    const currentMonth = new Date().toISOString().slice(0, 7);
    const monthExpenseTotal = expenses
      .filter((expense) => expense.date.slice(0, 7) === currentMonth)
      .reduce((sum, expense) => sum + expense.amount, 0);
    return (
      <div className="space-y-5">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
            <Wallet className="h-5 w-5 text-[#2589FF]" /> Expenses
          </h2>
          <p className="text-xs text-slate-500">Facility operating expenses and payment records.</p>
        </div>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[360px_minmax(0,1fr)]">
          <form onSubmit={addExpense} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5">
            <h3 className="text-sm font-bold text-slate-900">Record expense</h3>
            <input type="date" value={expenseDate} onChange={(e) => setExpenseDate(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900" />
            <select value={expenseCategory} onChange={(e) => setExpenseCategory(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900">
              {['Operations', 'Utilities', 'Maintenance', 'Supplies', 'Transport', 'Professional fees', 'Other'].map((category) => (
                <option key={category}>{category}</option>
              ))}
            </select>
            <input required value={expenseDescription} onChange={(e) => setExpenseDescription(e.target.value)} placeholder="Description" className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900" />
            <input required type="number" min={0} step="0.01" value={expenseAmount} onChange={(e) => setExpenseAmount(e.target.value)} placeholder={`Amount (${currency})`} className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs font-semibold text-slate-900" />
            <select value={expenseMethod} onChange={(e) => setExpenseMethod(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900">
              {['Bank transfer', 'Cash', 'Cheque', 'Mobile money', 'Card'].map((option) => <option key={option}>{option}</option>)}
            </select>
            <button type="submit" className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#2589FF] px-4 py-2 text-xs font-bold text-white hover:bg-blue-600">
              <Plus className="h-3.5 w-3.5" /> Record expense
            </button>
          </form>
          <div className="space-y-3">
            <TableSummaryCards
              cards={[
                { label: 'Expense entries', value: expenses.length, hint: `${filteredExpenses.length} in view`, tone: 'neutral' },
                { label: 'Categories', value: expenseCategoryCount, hint: 'Distinct expense categories', tone: 'info' },
                { label: 'Total recorded', value: `${currency} ${totalExpenses.toFixed(2)}`, hint: 'All recorded expenses', tone: 'brand' },
                { label: 'This month', value: `${currency} ${monthExpenseTotal.toFixed(2)}`, hint: 'Current calendar month', tone: 'warning' }
              ]}
            />
            <TableToolbar
              search={expenseSearch}
              onSearchChange={setExpenseSearch}
              placeholder="Search description, category, method, recorder…"
              filters={[
                {
                  key: 'category',
                  label: 'Expense category',
                  value: expenseCategoryFilter,
                  options: expenseCategoryOptions,
                  onChange: setExpenseCategoryFilter
                }
              ]}
              resultCount={filteredExpenses.length}
              resultLabel="expense"
              onClear={() => {
                setExpenseSearch('');
                setExpenseCategoryFilter('all');
              }}
            />
            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
              <div className="border-b border-slate-100 px-4 py-3 text-sm font-bold text-slate-900">Expense ledger ({filteredExpenses.length})</div>
              <div className="max-h-[520px] overflow-y-auto divide-y divide-slate-100">
                {filteredExpenses.length === 0 ? (
                  <div className="p-8 text-center text-xs text-slate-400">
                    {expenses.length === 0 ? 'No expenses recorded.' : 'No expenses match the current search or filters.'}
                  </div>
                ) : (
                  filteredExpenses.map((expense) => (
                    <div key={expense.id} className="flex items-start justify-between gap-3 px-4 py-3 text-xs">
                      <div>
                        <div className="font-bold text-slate-800">{expense.description}</div>
                        <div className="text-[11px] text-slate-500">{expense.category} · {expense.date} · {expense.method}</div>
                        <div className="text-[10px] text-slate-400">Recorded by {expense.recordedBy}</div>
                      </div>
                      <div className="text-right">
                        <div className="font-mono font-bold text-slate-900">{currency} {expense.amount.toFixed(2)}</div>
                        <SuperAdminDeleteButton
                          label="Remove"
                          className="mt-1"
                          onClick={() => void removeExpense(expense.id)}
                          title="Remove this expense (administrator only)"
                        />
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (menu === 'fin_referral_commissions') {
    const pendingCommissionCount = referralCommissions.filter(
      (referral) => (referral.commissionStatus || 'pending') === 'pending'
    ).length;
    const earnedCommissionCount = referralCommissions.filter(
      (referral) => referral.commissionStatus === 'earned'
    ).length;
    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
              <Users className="h-5 w-5 text-[#2589FF]" /> Referral Commissions
            </h2>
            <p className="text-xs text-slate-500">Commission earned by referring clinicians, linked to each procedure.</p>
          </div>
          <button
            type="button"
            onClick={() => void refreshCommissions()}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:border-[#2589FF] disabled:opacity-60"
          >
            {refreshing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <History className="h-3.5 w-3.5" />}
            Refresh
          </button>
        </div>
        <TableSummaryCards
          cards={[
            { label: 'Commission lines', value: referralCommissions.length, hint: `${filteredReferrals.length} in view`, tone: 'neutral' },
            { label: 'Awaiting payment', value: pendingCommissionCount, hint: `${currency} ${commissionAwaiting.toFixed(2)} awaiting`, tone: 'warning' },
            { label: 'Earned', value: earnedCommissionCount, hint: `${currency} ${commissionEarned.toFixed(2)} ready to settle`, tone: 'info' },
            { label: 'Paid', value: `${currency} ${commissionPaid.toFixed(2)}`, hint: 'Settled to date', tone: 'success' }
          ]}
        />
        <TableToolbar
          search={referralSearch}
          onSearchChange={setReferralSearch}
          placeholder="Search referral, patient, clinician, procedure, amount…"
          filters={[
            {
              key: 'status',
              label: 'Commission status',
              value: referralStatusFilter,
              options: [
                { value: 'all', label: 'All statuses' },
                { value: 'pending', label: 'Awaiting payment' },
                { value: 'earned', label: 'Earned' },
                { value: 'paid', label: 'Paid' }
              ],
              onChange: setReferralStatusFilter
            }
          ]}
          resultCount={filteredReferrals.length}
          resultLabel="referral commission"
          onClear={() => {
            setReferralSearch('');
            setReferralStatusFilter('all');
            setReferralDateFrom('');
            setReferralDateTo('');
          }}
        />
        <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold text-slate-600">
          <span>Referral date range</span>
          <label className="flex items-center gap-1.5">
            <span className="text-slate-400">From</span>
            <input
              type="date"
              value={referralDateFrom}
              max={referralDateTo || undefined}
              onChange={(event) => setReferralDateFrom(event.target.value)}
              className="rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono text-[11px] text-slate-800"
            />
          </label>
          <label className="flex items-center gap-1.5">
            <span className="text-slate-400">To</span>
            <input
              type="date"
              value={referralDateTo}
              min={referralDateFrom || undefined}
              onChange={(event) => setReferralDateTo(event.target.value)}
              className="rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono text-[11px] text-slate-800"
            />
          </label>
          <button
            type="button"
            onClick={() => {
              const today = new Date().toISOString().slice(0, 10);
              setReferralDateFrom(today);
              setReferralDateTo(today);
            }}
            className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-[10px] font-bold text-slate-600 hover:bg-slate-50"
          >
            Today
          </button>
          <button
            type="button"
            onClick={() => {
              const now = new Date();
              const start = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().slice(0, 10);
              const end = new Date(now.getFullYear(), now.getMonth() + 1, 0).toISOString().slice(0, 10);
              setReferralDateFrom(start);
              setReferralDateTo(end);
            }}
            className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-[10px] font-bold text-slate-600 hover:bg-slate-50"
          >
            This month
          </button>
          {(referralDateFrom || referralDateTo) && (
            <button
              type="button"
              onClick={() => {
                setReferralDateFrom('');
                setReferralDateTo('');
              }}
              className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-[10px] font-bold text-slate-600 hover:bg-slate-50"
            >
              Clear range
            </button>
          )}
        </div>
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-semibold">Referral</th>
                  <th className="px-4 py-3 font-semibold">Clinician</th>
                  <th className="px-4 py-3 font-semibold">Procedure</th>
                  <th className="px-4 py-3 text-right font-semibold">Service value</th>
                  <th className="px-4 py-3 text-right font-semibold">Commission</th>
                  <th className="px-4 py-3 text-center font-semibold">Status</th>
                  <th className="px-4 py-3 text-right font-semibold">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredReferrals.length === 0 ? (
                  <tr><td colSpan={7} className="px-4 py-10 text-center text-slate-400">{referralCommissions.length === 0 ? 'No referral commissions.' : 'No referral commissions match the current search or filters.'}</td></tr>
                ) : (
                  referralPagination.paged.map((referral) => {
                    const status = referral.commissionStatus || 'pending';
                    return (
                      <tr key={referral.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3"><div className="font-mono font-bold text-slate-900">{referral.referralNumber}</div><div className="text-[10px] text-slate-400">{referral.patientName}</div></td>
                        <td className="px-4 py-3 font-semibold text-slate-700">{referral.physicianName}</td>
                        <td className="px-4 py-3 text-slate-600">{referral.serviceSummary}</td>
                        <td className="px-4 py-3 text-right font-mono text-slate-700">{currency} {(referral.totalCost || 0).toFixed(2)}</td>
                        <td className="px-4 py-3 text-right font-mono font-bold text-emerald-700">{currency} {(referral.commissionAmount || 0).toFixed(2)}</td>
                        <td className="px-4 py-3 text-center">
                          <span className={`rounded-lg px-2 py-1 text-[10px] font-bold uppercase ${status === 'paid' ? 'bg-emerald-50 text-emerald-700' : status === 'earned' ? 'bg-amber-50 text-amber-700' : 'bg-slate-100 text-slate-500'}`}>{status === 'pending' ? 'Awaiting payment' : status}</span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          {status === 'earned' ? (
                            <RowAction
                              variant="success"
                              icon={<CheckCircle2 className="h-3 w-3" />}
                              onClick={() => { setSettleReferralId(referral.id); setSettleMethod('paystack'); setSettleReference(''); setError(''); }}
                            >
                              Settle
                            </RowAction>
                          ) : status === 'paid' ? (
                            <span className="text-[10px] text-slate-400">Settled</span>
                          ) : (
                            <span className="text-[10px] font-semibold text-amber-700">Awaiting invoice</span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
          <TablePagination
            page={referralPagination.page}
            pageSize={referralPagination.pageSize}
            total={filteredReferrals.length}
            onPageChange={referralPagination.setPage}
            onPageSizeChange={referralPagination.setPageSize}
          />
        </div>

        {settleReferral && (
          <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-950/70 p-4 backdrop-blur-sm">
            <form onSubmit={submitCommissionSettlement} className="my-8 w-full max-w-md space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl">
              <div className="flex items-start justify-between">
                <div>
                  <h3 className="text-base font-bold text-slate-900">Settle commission</h3>
                  <p className="text-[11px] text-slate-500">{settleReferral.referralNumber} · {settleReferral.physicianName}</p>
                </div>
                <button type="button" onClick={() => setSettleReferralId(null)} className="text-slate-400 hover:text-slate-700"><X className="h-4 w-4" /></button>
              </div>
              <div className="rounded-xl bg-emerald-50 p-3 text-xs">
                <div className="flex justify-between"><span>Commission amount</span><strong className="font-mono text-emerald-800">{currency} {(settleReferral.commissionAmount || 0).toFixed(2)}</strong></div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Settlement method</label>
                <select value={settleMethod} onChange={(e) => setSettleMethod(e.target.value as typeof settleMethod)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold">
                  <option value="paystack">Paystack transfer</option>
                  <option value="bank_transfer">Bank transfer</option>
                  <option value="momo_mtn">MTN Mobile Money</option>
                  <option value="momo_telecel">Telecel Cash</option>
                  <option value="cash">Cash</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  {settleMethod === 'cash' ? 'Reference (optional)' : 'Paystack / bank / mobile-money reference'}
                </label>
                <input value={settleReference} onChange={(e) => setSettleReference(e.target.value)} placeholder="e.g. PSK-TRF-..." className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs font-semibold" />
                {settleMethod === 'paystack' && (
                  <p className="mt-1 text-[10px] text-slate-500">Initiate the transfer in Paystack, then record the transfer reference here for audit.</p>
                )}
              </div>
              {error && <div className="text-[11px] font-semibold text-rose-700">{error}</div>}
              <button type="submit" disabled={settling} className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-60">
                {settling ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />} Record settlement
              </button>
            </form>
          </div>
        )}
      </div>
    );
  }

  if (menu === 'fin_reconciliation') {
    return (
      <div className="space-y-5">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
            <ShieldCheck className="h-5 w-5 text-[#2589FF]" /> Reconciliation
          </h2>
          <p className="text-xs text-slate-500">Match receipts by payment channel against invoiced value and outstanding balances.</p>
        </div>
        <TableSummaryCards
          cards={[
            { label: 'Receipts', value: tenantPayments.length, hint: `${byMethod.length} payment channel(s)`, tone: 'neutral' },
            { label: 'Invoiced', value: `${currency} ${totalInvoiced.toFixed(2)}`, hint: 'Radiology services', tone: 'brand' },
            { label: 'Collected', value: `${currency} ${totalCollected.toFixed(2)}`, hint: 'Matched receipts', tone: 'success' },
            {
              label: 'Variance',
              value: `${currency} ${(totalInvoiced - totalCollected).toFixed(2)}`,
              hint: 'Invoiced less collected',
              tone: totalInvoiced - totalCollected > 0 ? 'warning' : 'success'
            }
          ]}
        />
        <TableToolbar
          search={reconciliationSearch}
          onSearchChange={setReconciliationSearch}
          placeholder="Search payment channel…"
          filters={[
            {
              key: 'channel',
              label: 'Payment channel',
              value: reconciliationChannel,
              options: reconciliationChannelOptions,
              onChange: setReconciliationChannel
            }
          ]}
          resultCount={filteredByMethod.length}
          resultLabel="payment channel"
          onClear={() => {
            setReconciliationSearch('');
            setReconciliationChannel('all');
          }}
        />
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500">
              <tr><th className="px-4 py-3 font-semibold">Channel</th><th className="px-4 py-3 text-right font-semibold">Receipts</th><th className="px-4 py-3 text-right font-semibold">Amount</th><th className="px-4 py-3 text-right font-semibold">Share</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredByMethod.length === 0 ? (
                <tr><td colSpan={4} className="px-4 py-10 text-center text-slate-400">{byMethod.length === 0 ? 'No payments recorded.' : 'No payment channels match the current search or filters.'}</td></tr>
              ) : (
                filteredByMethod.map(([paymentMethod, value]) => (
                  <tr key={paymentMethod}>
                    <td className="px-4 py-3 font-semibold text-slate-700">{PAYMENT_LABELS[paymentMethod]}</td>
                    <td className="px-4 py-3 text-right font-mono text-slate-600">{tenantPayments.filter((item) => item.payment.method === paymentMethod).length}</td>
                    <td className="px-4 py-3 text-right font-mono font-bold text-slate-900">{currency} {value.toFixed(2)}</td>
                    <td className="px-4 py-3 text-right font-mono text-slate-500">{totalCollected > 0 ? ((value / totalCollected) * 100).toFixed(1) : '0.0'}%</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  if (menu === 'cash_pending') {
    if (!canViewPendingPayments) {
      return (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-xs font-semibold text-rose-800">
          You do not have permission to view pending payments.
        </div>
      );
    }
    return (
      <div className="space-y-5">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900"><Clock className="h-5 w-5 text-[#2589FF]" /> Pending Payments</h2>
          <p className="text-xs text-slate-500">Outstanding radiology balances awaiting collection.</p>
        </div>
        <TableSummaryCards
          cards={[
            { label: 'Pending invoices', value: pendingInvoices.length, hint: `${filteredPendingInvoices.length} in view`, tone: 'warning' },
            { label: 'Outstanding', value: `${currency} ${totalPending.toFixed(2)}`, hint: 'Balance awaiting collection', tone: 'danger' },
            { label: 'Partially paid', value: pendingInvoices.filter((invoice) => invoice.status === 'partial').length, hint: 'Part-payment received', tone: 'info' },
            { label: 'Patients', value: new Set(pendingInvoices.map((invoice) => invoice.patientId)).size, hint: 'With open balances', tone: 'neutral' }
          ]}
        />
        <TableToolbar
          search={pendingSearch}
          onSearchChange={setPendingSearch}
          placeholder="Search invoice, patient, procedure, amount, status…"
          filters={[
            {
              key: 'date',
              label: 'Invoice date',
              value: pendingDateFilter,
              options: DATE_FILTER_OPTIONS,
              onChange: setPendingDateFilter
            }
          ]}
          resultCount={filteredPendingInvoices.length}
          resultLabel="pending invoice"
          onClear={() => {
            setPendingSearch('');
            setPendingDateFilter('all');
          }}
        />
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] text-left text-xs">
              <thead className="bg-slate-50 text-slate-500"><tr><th className="px-4 py-3 font-semibold">Invoice</th><th className="px-4 py-3 font-semibold">Patient</th><th className="px-4 py-3 font-semibold">Procedure</th><th className="px-4 py-3 text-right font-semibold">Total</th><th className="px-4 py-3 text-right font-semibold">Balance</th><th className="px-4 py-3 text-right font-semibold">Actions</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {filteredPendingInvoices.length === 0 ? <tr><td colSpan={6} className="px-4 py-10 text-center text-slate-400">{pendingInvoices.length === 0 ? 'No pending payments.' : 'No pending payments match the current search or filters.'}</td></tr> : pendingPagination.paged.map((invoice) => (
                  <tr key={invoice.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3"><div className="font-mono font-bold text-slate-900">{invoice.invoiceNumber}</div><div className="text-[10px] text-slate-400">{new Date(invoice.createdAt).toLocaleDateString()}</div></td>
                    <td className="px-4 py-3 font-semibold text-slate-700">{invoice.patientName}</td>
                    <td className="max-w-[260px] px-4 py-3">
                      {invoice.items.slice(0, 3).map((item) => (
                        <div key={item.id} className="truncate font-semibold text-slate-700" title={item.description}>{item.description}</div>
                      ))}
                      {invoice.items.length > 3 && <div className="text-[10px] font-semibold text-slate-400">+{invoice.items.length - 3} more procedure(s)</div>}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-slate-600">{currency} {invoice.total.toFixed(2)}</td>
                    <td className="px-4 py-3 text-right font-mono font-bold text-amber-700">{currency} {invoice.balance.toFixed(2)}</td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap items-center justify-end gap-1.5">
                        <RowAction
                          variant="ghost"
                          icon={<Printer className="h-3 w-3" />}
                          onClick={() => setPrintInvoice(invoice)}
                          aria-label={`Print invoice ${invoice.invoiceNumber}`}
                          title="Print invoice / bill"
                        />
                        {canRecordPayment ? (
                          <RowAction variant="primary" icon={<CreditCard className="h-3 w-3" />} onClick={() => openPayment(invoice)}>Collect</RowAction>
                        ) : null}
                        {canAdministerFinance ? (
                          <>
                            <RowAction
                              variant="secondary"
                              icon={<Pencil className="h-3 w-3" />}
                              onClick={() => setCorrection({ mode: 'invoice-edit', invoice })}
                            >
                              Edit
                            </RowAction>
                            <RowAction
                              variant="danger"
                              icon={<Trash2 className="h-3 w-3" />}
                              onClick={() => setCorrection({ mode: 'invoice-delete', invoice })}
                            >
                              Delete
                            </RowAction>
                          </>
                        ) : null}
                        {!canRecordPayment && !canAdministerFinance && (
                          <span className="text-[10px] font-semibold text-slate-400">View only</span>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <TablePagination
            page={pendingPagination.page}
            pageSize={pendingPagination.pageSize}
            total={filteredPendingInvoices.length}
            onPageChange={pendingPagination.setPage}
            onPageSizeChange={pendingPagination.setPageSize}
          />
        </div>
        {selectedInvoice && (
          <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-950/70 p-4 backdrop-blur-sm">
            <form onSubmit={submitPayment} className="my-8 w-full max-w-md space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl">
              <div className="flex items-start justify-between"><div><h3 className="text-base font-bold text-slate-900">Collect payment</h3><p className="text-[11px] text-slate-500">{selectedInvoice.invoiceNumber} · {selectedInvoice.patientName}</p></div><button type="button" onClick={() => setSelectedInvoice(null)} className="text-slate-400 hover:text-slate-700"><X className="h-4 w-4" /></button></div>
              <div className="rounded-xl bg-slate-50 p-3 text-xs"><div className="flex justify-between"><span>Balance</span><strong className="font-mono">{currency} {selectedInvoice.balance.toFixed(2)}</strong></div></div>
              <input required type="number" min={0} step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs font-semibold text-slate-900" placeholder={`Amount (${currency})`} />
              <select value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900">{PAYMENT_METHODS.map((paymentMethod) => <option key={paymentMethod} value={paymentMethod}>{PAYMENT_LABELS[paymentMethod]}</option>)}</select>
              {method.startsWith('momo') && <input value={momoPhone} onChange={(e) => setMomoPhone(e.target.value)} placeholder="Mobile money phone number" className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs font-semibold text-slate-900" />}
              {error && <div className="text-[11px] font-semibold text-rose-700">{error}</div>}
              <button type="submit" disabled={busy} className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#2589FF] px-4 py-2 text-xs font-bold text-white hover:bg-blue-600 disabled:opacity-60">{busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Receipt className="h-3.5 w-3.5" />} Confirm cash / counter payment</button>
              <button type="button" onClick={() => { setPaystackInvoice(selectedInvoice); setSelectedInvoice(null); }} className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-sky-200 bg-sky-50 px-4 py-2 text-xs font-bold text-sky-800 hover:bg-sky-100">
                <CreditCard className="h-3.5 w-3.5" /> Pay with Paystack
              </button>
              <p className="text-center text-[10px] text-slate-400">Card, mobile money, bank transfer or USSD via Paystack.</p>
            </form>
          </div>
        )}
        {receiptModal && <FinancialDocumentPrintModal type="receipt" tenant={currentTenant} invoice={receiptModal.invoice} receipt={receiptModal.receipt} patient={patients.find((p) => p.id === receiptModal.invoice.patientId)} onClose={() => setReceiptModal(null)} />}
        {printInvoice && <FinancialDocumentPrintModal type="invoice" tenant={currentTenant} invoice={printInvoice} patient={patients.find((p) => p.id === printInvoice.patientId)} onClose={() => setPrintInvoice(null)} />}
        {correction && (
          <FinanceCorrectionModal
            mode={correction.mode}
            invoice={correction.invoice}
            receipt={correction.receipt}
            onClose={() => setCorrection(null)}
          />
        )}
        {paystackInvoice && (
          <PaystackCheckoutModal
            open={Boolean(paystackInvoice)}
            invoice={paystackInvoice}
            payerEmail={
              patients.find((patient) => patient.id === paystackInvoice.patientId)?.email || currentTenant.email
            }
            onClose={() => setPaystackInvoice(null)}
            onSuccess={(_receipt, updatedInvoice) => {
              setPaystackInvoice(null);
              setSuccess(`Paystack payment verified for ${updatedInvoice.invoiceNumber}.`);
              pushToast('success', `Paystack payment received · ${updatedInvoice.invoiceNumber}`);
            }}
          />
        )}
      </div>
    );
  }

  if (menu === 'cash_received' || menu === 'cash_history' || menu === 'cash_receipts') {
    if (!canViewReceipts) {
      return (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-xs font-semibold text-rose-800">
          You do not have permission to view payments and receipts.
        </div>
      );
    }
    const showTitle = menu === 'cash_received' ? 'Received Payments' : menu === 'cash_history' ? 'Payment History' : 'Receipts';
    return (
      <div className="space-y-5">
        <div><h2 className="flex items-center gap-2 text-lg font-bold text-slate-900"><Receipt className="h-5 w-5 text-[#2589FF]" /> {showTitle}</h2><p className="text-xs text-slate-500">Receipts issued against radiology invoices.</p></div>
        <TableSummaryCards
          cards={[
            { label: 'Receipts', value: tenantPayments.length, hint: `${filteredTenantPayments.length} in view`, tone: 'neutral' },
            { label: 'Total collected', value: `${currency} ${totalCollected.toFixed(2)}`, hint: 'All receipted payments', tone: 'success' },
            { label: 'Channels', value: receiptChannelOptions.length - 1, hint: 'Distinct payment channels', tone: 'info' },
            {
              label: 'Today',
              value: `${currency} ${todaysPayments.reduce((sum, item) => sum + item.payment.amount, 0).toFixed(2)}`,
              hint: `${todaysPayments.length} receipt(s) today`,
              tone: 'brand'
            }
          ]}
        />
        <TableToolbar
          search={receiptSearch}
          onSearchChange={setReceiptSearch}
          placeholder="Search receipt, patient, invoice, channel, amount…"
          filters={[
            {
              key: 'channel',
              label: 'Payment channel',
              value: receiptChannelFilter,
              options: receiptChannelOptions,
              onChange: setReceiptChannelFilter
            },
            {
              key: 'date',
              label: 'Payment date',
              value: receiptDateFilter,
              options: DATE_FILTER_OPTIONS,
              onChange: setReceiptDateFilter
            }
          ]}
          resultCount={filteredTenantPayments.length}
          resultLabel="receipt"
          onClear={() => {
            setReceiptSearch('');
            setReceiptChannelFilter('all');
            setReceiptDateFilter('all');
          }}
        />
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500"><tr><th className="px-4 py-3 font-semibold">Receipt</th><th className="px-4 py-3 font-semibold">Patient</th><th className="px-4 py-3 font-semibold">Channel</th><th className="px-4 py-3 text-right font-semibold">Amount</th><th className="px-4 py-3 text-right font-semibold">Paid</th><th className="px-4 py-3 text-right font-semibold">Actions</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {filteredTenantPayments.length === 0 ? <tr><td colSpan={6} className="px-4 py-10 text-center text-slate-400">{tenantPayments.length === 0 ? 'No receipts recorded.' : 'No receipts match the current search or filters.'}</td></tr> : receiptPagination.paged.map(({ payment, invoice }) => (
                  <tr key={payment.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-mono font-bold text-slate-900">{payment.receiptNumber}</td>
                    <td className="px-4 py-3"><div className="font-semibold text-slate-800">{invoice.patientName}</div><div className="font-mono text-[10px] text-slate-400">{invoice.invoiceNumber}</div></td>
                    <td className="px-4 py-3 text-slate-600">{PAYMENT_LABELS[payment.method]}</td>
                    <td className="px-4 py-3 text-right font-mono font-bold text-emerald-700">{currency} {payment.amount.toFixed(2)}</td>
                    <td className="px-4 py-3 text-right font-mono text-[11px] text-slate-500">{new Date(payment.paidAt).toLocaleString()}</td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap items-center justify-end gap-1.5">
                        {canPrintReceipt && (
                          <RowAction variant="ghost" icon={<Printer className="h-3.5 w-3.5" />} onClick={() => setReceiptModal({ invoice, receipt: payment })} aria-label={`Print receipt ${payment.receiptNumber}`} title="Print receipt" />
                        )}
                        {canAdministerFinance && (
                          <>
                            <RowAction
                              variant="secondary"
                              icon={<Pencil className="h-3 w-3" />}
                              onClick={() => setCorrection({ mode: 'receipt-edit', invoice, receipt: payment })}
                            >
                              Edit
                            </RowAction>
                            <RowAction
                              variant="danger"
                              icon={<Trash2 className="h-3 w-3" />}
                              onClick={() => setCorrection({ mode: 'receipt-delete', invoice, receipt: payment })}
                            >
                              Delete
                            </RowAction>
                          </>
                        )}
                        {!canPrintReceipt && !canAdministerFinance && (
                          <span className="text-[10px] text-slate-400">View only</span>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <TablePagination
            page={receiptPagination.page}
            pageSize={receiptPagination.pageSize}
            total={filteredTenantPayments.length}
            onPageChange={receiptPagination.setPage}
            onPageSizeChange={receiptPagination.setPageSize}
          />
        </div>
        {receiptModal && <FinancialDocumentPrintModal type="receipt" tenant={currentTenant} invoice={receiptModal.invoice} receipt={receiptModal.receipt} patient={patients.find((p) => p.id === receiptModal.invoice.patientId)} onClose={() => setReceiptModal(null)} />}
        {printInvoice && <FinancialDocumentPrintModal type="invoice" tenant={currentTenant} invoice={printInvoice} patient={patients.find((p) => p.id === printInvoice.patientId)} onClose={() => setPrintInvoice(null)} />}
        {correction && (
          <FinanceCorrectionModal
            mode={correction.mode}
            invoice={correction.invoice}
            receipt={correction.receipt}
            onClose={() => setCorrection(null)}
          />
        )}
      </div>
    );
  }

  if (menu === 'cash_drawer') {
    const expected = Number(openingFloat || 0) + cashToday;
    const counted = Number(closingCash || 0);
    const variance = counted - expected;
    return (
      <div className="space-y-5">
        <div><h2 className="flex items-center gap-2 text-lg font-bold text-slate-900"><Wallet className="h-5 w-5 text-[#2589FF]" /> Cash Drawer</h2><p className="text-xs text-slate-500">Daily cash position and end-of-shift reconciliation.</p></div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[{ label: 'Opening float', value: Number(openingFloat || 0) }, { label: 'Cash collected today', value: cashToday }, { label: 'Expected closing', value: expected }, { label: 'Total cash collected', value: cashCollected }].map((stat) => (
            <div key={stat.label} className="rounded-2xl border border-slate-200 bg-white p-5"><div className="text-[11px] font-semibold uppercase text-slate-400">{stat.label}</div><div className="mt-1 text-xl font-extrabold font-mono">{currency} {stat.value.toFixed(2)}</div></div>
          ))}
        </div>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5">
            <h3 className="text-sm font-bold text-slate-900">Close cash drawer</h3>
            <div><label className="mb-1 block text-xs font-semibold text-slate-700">Opening float</label><input type="number" min={0} step="0.01" value={openingFloat} onChange={(e) => setOpeningFloat(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs font-semibold" /></div>
            <div><label className="mb-1 block text-xs font-semibold text-slate-700">Counted closing cash</label><input type="number" min={0} step="0.01" value={closingCash} onChange={(e) => setClosingCash(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs font-semibold" /></div>
            <div className="rounded-xl bg-slate-50 p-3 text-xs"><div className="flex justify-between"><span>Variance</span><strong className={`font-mono ${variance < 0 ? 'text-rose-700' : 'text-emerald-700'}`}>{currency} {variance.toFixed(2)}</strong></div></div>
            <textarea value={drawerNotes} onChange={(e) => setDrawerNotes(e.target.value)} rows={2} placeholder="Notes (optional)" className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs" />
            <button type="button" onClick={() => void saveDrawer()} className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#2589FF] px-4 py-2 text-xs font-bold text-white hover:bg-blue-600"><SaveIcon /> Save reconciliation</button>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <h3 className="text-sm font-bold text-slate-900">Today's cash receipts</h3>
            <div className="mt-3 space-y-2">
              {todaysPayments.filter((item) => item.payment.method === 'cash').length === 0 ? <div className="text-xs text-slate-500">No cash receipts today.</div> : todaysPayments.filter((item) => item.payment.method === 'cash').map(({ payment, invoice }) => (
                <div key={payment.id} className="flex items-center justify-between rounded-xl border border-slate-200 px-3 py-2 text-xs"><div><div className="font-bold text-slate-800">{invoice.patientName}</div><div className="font-mono text-[10px] text-slate-400">{payment.receiptNumber}</div></div><span className="font-mono font-bold">{currency} {payment.amount.toFixed(2)}</span></div>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // cash_dashboard
  return (
    <div className="space-y-5">
      <div><h2 className="flex items-center gap-2 text-lg font-bold text-slate-900"><Receipt className="h-5 w-5 text-[#2589FF]" /> Cashier Dashboard</h2><p className="text-xs text-slate-500">Collections, outstanding balances and the cash drawer at a glance.</p></div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[{ label: 'Pending payments', value: `${currency} ${totalPending.toFixed(2)}`, hint: `${pendingInvoices.length} invoice(s)` }, { label: 'Collected today', value: `${currency} ${todaysPayments.reduce((s, i) => s + i.payment.amount, 0).toFixed(2)}`, hint: `${todaysPayments.length} receipt(s)` }, { label: 'Cash today', value: `${currency} ${cashToday.toFixed(2)}`, hint: 'Cash counter' }, { label: 'Total receipts', value: tenantPayments.length, hint: 'All time' }].map((stat) => (
          <div key={stat.label} className="rounded-2xl border border-slate-200 bg-white p-5"><div className="text-[11px] font-semibold uppercase text-slate-400">{stat.label}</div><div className="mt-1 text-xl font-extrabold tabular-nums">{stat.value}</div><div className="mt-1 text-[11px] text-slate-500">{stat.hint}</div></div>
        ))}
      </div>
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <div className="border-b border-slate-100 px-4 py-3 text-sm font-bold text-slate-900">Latest receipts</div>
        <div className="divide-y divide-slate-100">
          {tenantPayments.slice(0, 8).map(({ payment, invoice }) => (
            <div key={payment.id} className="flex items-center justify-between px-4 py-3 text-xs"><div><div className="font-bold text-slate-800">{invoice.patientName}</div><div className="font-mono text-[10px] text-slate-400">{payment.receiptNumber} · {PAYMENT_LABELS[payment.method]}</div></div><span className="font-mono font-bold text-emerald-700">{currency} {payment.amount.toFixed(2)}</span></div>
          ))}
          {tenantPayments.length === 0 && <div className="px-4 py-8 text-center text-xs text-slate-400">No payments recorded.</div>}
        </div>
      </div>
    </div>
  );
};

const SaveIcon = () => <CheckCircle2 className="h-3.5 w-3.5" />;
