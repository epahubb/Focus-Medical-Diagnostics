import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BarChart3,
  CheckCircle2,
  Clock,
  CreditCard,
  History,
  Link2,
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
import { HubtelCheckoutModal } from '../../common/HubtelCheckoutModal';
import { InvoicePaymentLinkModal } from '../../common/InvoicePaymentLinkModal';
import { FinanceCorrectionModal } from '../../common/FinanceCorrectionModal';
import { RowAction } from '../../common/RowAction';
import { SuperAdminDeleteButton } from '../../common/SuperAdminDeleteButton';
import { ACCESS_DENIED_MESSAGE } from '../../../config/accessControl';
import { TableSummaryCards } from '../../common/TableSummaryCards';
import { TableToolbar } from '../../common/TableToolbar';
import { LeftDrawer } from '../../common/LeftDrawer';
import { PortalProfileView } from './PortalAccountViews';
import { ReceiptsLedgerView } from './ReceiptsLedgerView';
import { ReferralCommissionDesk } from './ReferralCommissionDesk';
import type { Invoice, PaymentMethod, PaymentReceipt } from '../../../types';
import type { RadiologyNavMenu } from '../../../types/radiology';

const PAYMENT_LABELS: Record<PaymentMethod, string> = {
  cash: 'Cash counter',
  momo_mtn: 'MTN Mobile Money',
  momo_telecel: 'Telecel Cash',
  card: 'Visa / Mastercard POS',
  paystack: 'Paystack online',
  hubtel: 'Hubtel Online Checkout',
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
    (invoice) =>
      invoice.tenantId === currentTenant.id &&
      invoice.items.some(
        (item) => item.module === 'radiology' || item.module === 'lab' || item.module === 'pharmacy'
      )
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
  const [hubtelInvoice, setHubtelInvoice] = useState<Invoice | null>(null);
  const [paymentLinkInvoice, setPaymentLinkInvoice] = useState<Invoice | null>(null);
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
    if (
      menu === 'fin_referral_commissions' ||
      menu === 'cash_pending' ||
      menu === 'cash_dashboard' ||
      menu === 'cash_received'
    ) {
      // Pull the shared ledger so invoices raised at another desk appear here.
      void refreshBootstrap();
    }
    // Refresh once when a finance or cash ledger is opened.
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
      referral.physicianPublicId || '',
      referral.licenseNumber || '',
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

  const submitPayment = async (event: React.FormEvent) => {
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
      const { receipt, invoice: updatedInvoice } = await recordPayment(
        selectedInvoice.id,
        numeric,
        method,
        momoPhone || undefined,
        method === 'momo_mtn' ? 'MTN' : method === 'momo_telecel' ? 'Telecel' : undefined
      );
      setReceiptModal({ invoice: updatedInvoice, receipt });
      setSelectedInvoice(null);
      setSuccess(`Payment ${receipt.receiptNumber} recorded.`);
      pushToast('success', `Payment received | ${receipt.receiptNumber}`);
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
              placeholder="Search description, category, method, recorder..."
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
                        <div className="text-[11px] text-slate-500">{expense.category} | {expense.date} | {expense.method}</div>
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
    return <ReferralCommissionDesk />;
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
          placeholder="Search payment channel..."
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
          <p className="text-xs text-slate-500">Outstanding diagnostic balances awaiting collection, including laboratory and imaging invoices.</p>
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
          placeholder="Search invoice, patient, procedure, amount, status..."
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
                        {(canRecordPayment || canAdministerFinance) && (
                          <RowAction
                            variant="secondary"
                            icon={<Link2 className="h-3 w-3" />}
                            onClick={() => setPaymentLinkInvoice(invoice)}
                            title="Create a shareable Hubtel payment link"
                          >
                            Link
                          </RowAction>
                        )}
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
        <LeftDrawer
          open={Boolean(selectedInvoice)}
          title="Collect payment"
          subtitle={selectedInvoice ? `${selectedInvoice.invoiceNumber} - ${selectedInvoice.patientName}` : 'Record a patient payment.'}
          onClose={() => setSelectedInvoice(null)}
        >
          {selectedInvoice && (
            <form onSubmit={submitPayment} className="space-y-4">
              <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-900/50">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Outstanding balance</div>
                    <div className="mt-1 font-mono text-2xl font-black text-slate-900 dark:text-white">
                      {currency} {selectedInvoice.balance.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </div>
                  </div>
                  <span className={`rounded-full px-2.5 py-1 text-[10px] font-bold uppercase ${selectedInvoice.status === 'paid' ? 'bg-emerald-50 text-emerald-700' : selectedInvoice.status === 'partial' ? 'bg-amber-50 text-amber-700' : 'bg-rose-50 text-rose-700'}`}>
                    {selectedInvoice.status.replace('_', ' ')}
                  </span>
                </div>
                <div className="mt-3 grid grid-cols-3 gap-2 text-[10px]">
                  <div className="rounded-xl bg-white p-2 dark:bg-slate-800">
                    <div className="text-slate-400">Total</div>
                    <div className="font-mono font-bold text-slate-800 dark:text-slate-100">{currency} {selectedInvoice.total.toFixed(2)}</div>
                  </div>
                  <div className="rounded-xl bg-white p-2 dark:bg-slate-800">
                    <div className="text-slate-400">Paid</div>
                    <div className="font-mono font-bold text-emerald-700 dark:text-emerald-300">{currency} {selectedInvoice.amountPaid.toFixed(2)}</div>
                  </div>
                  <div className="rounded-xl bg-white p-2 dark:bg-slate-800">
                    <div className="text-slate-400">Balance</div>
                    <div className="font-mono font-bold text-amber-700 dark:text-amber-300">{currency} {selectedInvoice.balance.toFixed(2)}</div>
                  </div>
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-[11px] font-bold text-slate-700 dark:text-slate-200">Amount to collect</label>
                <div className="relative">
                  <span className="absolute left-3 top-2.5 text-[11px] font-bold text-slate-400">{currency}</span>
                  <input
                    required
                    type="number"
                    min={0}
                    step="0.01"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 py-2.5 pl-12 pr-3 font-mono text-base font-black text-slate-900 outline-none focus:border-[#2589FF] dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    placeholder="0.00"
                  />
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  <button type="button" onClick={() => setAmount(selectedInvoice.balance.toFixed(2))} className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[10px] font-bold text-slate-600 hover:border-[#2589FF] hover:text-[#2589FF] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">
                    Full balance
                  </button>
                  <button type="button" onClick={() => setAmount((selectedInvoice.balance / 2).toFixed(2))} className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[10px] font-bold text-slate-600 hover:border-[#2589FF] hover:text-[#2589FF] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">
                    Half balance
                  </button>
                  <button type="button" onClick={() => setAmount('')} className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[10px] font-bold text-slate-600 hover:border-slate-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">
                    Clear
                  </button>
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-[11px] font-bold text-slate-700 dark:text-slate-200">Payment channel</label>
                <div className="grid grid-cols-2 gap-1.5">
                  {PAYMENT_METHODS.map((paymentMethod) => (
                    <button
                      key={paymentMethod}
                      type="button"
                      onClick={() => setMethod(paymentMethod)}
                      className={`rounded-xl border px-2.5 py-2 text-left text-[10px] font-bold transition-colors ${
                        method === paymentMethod
                          ? 'border-[#2589FF] bg-blue-50 text-[#2589FF] dark:bg-blue-950/40 dark:text-blue-300'
                          : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                      }`}
                    >
                      {PAYMENT_LABELS[paymentMethod]}
                    </button>
                  ))}
                </div>
              </div>

              {method.startsWith('momo') && (
                <div>
                  <label className="mb-1.5 block text-[11px] font-bold text-slate-700 dark:text-slate-200">Mobile money number</label>
                  <input
                    value={momoPhone}
                    onChange={(e) => setMomoPhone(e.target.value)}
                    placeholder="e.g. 024 000 0000"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs font-semibold text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                </div>
              )}

              {error && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] font-semibold text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200">
                  {error}
                </div>
              )}

              <div className="space-y-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#2589FF] px-4 py-2.5 text-xs font-bold text-white hover:bg-blue-600 disabled:opacity-60"
                >
                  {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Receipt className="h-3.5 w-3.5" />}
                  Confirm payment
                </button>
                {currentTenant.paystackEnabled && (
                  <button
                    type="button"
                    onClick={() => {
                      setPaystackInvoice(selectedInvoice);
                      setSelectedInvoice(null);
                    }}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-sky-200 bg-sky-50 px-4 py-2.5 text-xs font-bold text-sky-800 hover:bg-sky-100"
                  >
                    <CreditCard className="h-3.5 w-3.5" /> Pay with Paystack
                  </button>
                )}
                {currentTenant.hubtelCollectionConfigured && (
                  <button
                    type="button"
                    onClick={() => {
                      setHubtelInvoice(selectedInvoice);
                      setSelectedInvoice(null);
                    }}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-bold text-emerald-800 hover:bg-emerald-100"
                  >
                    <CreditCard className="h-3.5 w-3.5" /> Pay with Hubtel
                  </button>
                )}
                {!currentTenant.paystackEnabled && !currentTenant.hubtelCollectionConfigured && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[10px] font-semibold text-amber-800">
                    Online payment is not configured. Record the payment manually or ask the administrator to
                    configure Hubtel Online Checkout.
                  </div>
                )}
                <p className="text-center text-[10px] font-medium text-slate-400">
                  Online payments are verified with the gateway before a receipt is issued.
                </p>
              </div>
            </form>
          )}
        </LeftDrawer>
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
              pushToast('success', `Paystack payment received | ${updatedInvoice.invoiceNumber}`);
            }}
          />
        )}
        {hubtelInvoice && (
          <HubtelCheckoutModal
            open={Boolean(hubtelInvoice)}
            invoice={hubtelInvoice}
            payerEmail={
              patients.find((patient) => patient.id === hubtelInvoice.patientId)?.email || currentTenant.email
            }
            onClose={() => setHubtelInvoice(null)}
          />
        )}
        {paymentLinkInvoice && (
          <InvoicePaymentLinkModal
            open={Boolean(paymentLinkInvoice)}
            invoice={paymentLinkInvoice}
            onClose={() => setPaymentLinkInvoice(null)}
          />
        )}
      </div>
    );
  }
  if (menu === 'cash_received' || menu === 'cash_history' || menu === 'cash_receipts') {
    return (
      <ReceiptsLedgerView
        variant={menu === 'cash_received' ? 'received' : menu === 'cash_history' ? 'history' : 'receipts'}
      />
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
            <div key={payment.id} className="flex items-center justify-between px-4 py-3 text-xs"><div><div className="font-bold text-slate-800">{invoice.patientName}</div><div className="font-mono text-[10px] text-slate-400">{payment.receiptNumber} | {PAYMENT_LABELS[payment.method]}</div></div><span className="font-mono font-bold text-emerald-700">{currency} {payment.amount.toFixed(2)}</span></div>
          ))}
          {tenantPayments.length === 0 && <div className="px-4 py-8 text-center text-xs text-slate-400">No payments recorded.</div>}
        </div>
      </div>
    </div>
  );
};

const SaveIcon = () => <CheckCircle2 className="h-3.5 w-3.5" />;
