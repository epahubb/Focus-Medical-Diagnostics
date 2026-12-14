import React, { useState, useEffect } from 'react';
import {
  Receipt,
  CreditCard,
  Link2,
  RotateCcw,
  BarChart3,
  CheckCircle2,
  Pencil,
  Printer,
  Shield,
  Trash2,
  Plus
} from 'lucide-react';
import { RadiologyNavMenu } from '../../../types/radiology';
import { Invoice, PaymentMethod, PaymentReceipt } from '../../../types';
import { useApp } from '../../../context/AppContext';
import { useRadiology } from '../../../context/RadiologyContext';
import { FinancialDocumentPrintModal } from '../../common/FinancialDocumentPrintModal';
import { FinanceCorrectionModal } from '../../common/FinanceCorrectionModal';
import { StaffCompensationView } from '../../compensation/StaffCompensationView';
import { AccountingView } from '../../finance/AccountingView';
import { ExpenseRecordsView } from '../../finance/ExpenseRecordsView';
import { ReceiptsLedgerView } from './ReceiptsLedgerView';
import { FinanceOperationsViews } from './FinanceOperationsViews';
import { PaystackCheckoutModal } from '../../common/PaystackCheckoutModal';
import { InvoicePaymentLinkModal } from '../../common/InvoicePaymentLinkModal';
import { RowAction } from '../../common/RowAction';
import { TableSummaryCards } from '../../common/TableSummaryCards';
import { TablePagination } from '../../common/TablePagination';
import { TableToolbar } from '../../common/TableToolbar';
import { SearchableSelect } from '../../common/SearchableSelect';
import { roleHasPermission } from '../../../config/rbacCatalog';
import { invoiceCreatedByUser } from '../../../utils/invoiceOwnership';
import { roleCanViewReferredValue } from '../../../utils/referralCommission';

interface Props {
  menu: RadiologyNavMenu;
  searchQuery?: string;
  /** Limit the billing queue to invoices created by the signed-in receptionist. */
  scopeToCurrentUser?: boolean;
}

const PAYMENT_LABELS: Record<PaymentMethod, string> = {
  cash: 'Cash Counter',
  momo_mtn: 'MTN Mobile Money',
  momo_telecel: 'Telecel Cash',
  card: 'Visa / Mastercard POS',
  paystack: 'Paystack Online',
  hubtel: 'Hubtel Online Checkout',
  ussd: 'Paystack USSD',
  bank_transfer: 'Bank Transfer / Insurance Remittance',
  insurance: 'Insurance / HMO'
};

export const RadFinanceViews: React.FC<Props> = ({ menu, searchQuery = '', scopeToCurrentUser = false }) => {
  const { currentTenant, patients, radiologyOrders, labOrders, invoices, createCombinedInvoice, recordPayment, authenticatedUser, currentUser, physicianReferrals } = useApp();
  const { examCatalogue, refunds, processRadiologyRefund, pushToast, updateExamPrice, setActiveMenu } = useRadiology();
  const activeUser = authenticatedUser || currentUser;
  const canRecordPayment = roleHasPermission(
    activeUser.role,
    'finance.payment.record',
    currentTenant.rolePermissions
  );
  const canViewReceipts = roleHasPermission(
    activeUser.role,
    'finance.receipt.view',
    currentTenant.rolePermissions
  );
  const canPrintReceipt = roleHasPermission(
    activeUser.role,
    'finance.receipt.print',
    currentTenant.rolePermissions
  );
  const canAdministerFinance = ['super_admin', 'org_admin'].includes(activeUser.role);
  const canViewCommission = roleCanViewReferredValue(activeUser.role);

  const tenantPatients = patients.filter((p) => p.tenantId === currentTenant.id);
  const radOrders = radiologyOrders.filter((o) => o.tenantId === currentTenant.id);
  const radInvoices = invoices.filter(
    (inv) => inv.tenantId === currentTenant.id && inv.items.some((i) => i.module === 'radiology')
  );
  // Billing ledger is shared across laboratory, imaging and pharmacy. A
  // receptionist only receives their own desk's invoices from the API; the
  // ownership guard also keeps any legacy/unscoped records out of their view.
  const diagnosticInvoices = invoices.filter(
    (inv) =>
      inv.tenantId === currentTenant.id &&
      (!scopeToCurrentUser || invoiceCreatedByUser(inv, activeUser.id))
  );
  const currency = currentTenant.currency;

  const [selectedInvoiceId, setSelectedInvoiceId] = useState<string>(
    diagnosticInvoices.find((i) => i.status !== 'paid')?.id || diagnosticInvoices[0]?.id || ''
  );
  const [payAmount, setPayAmount] = useState<string>('');
  const [payMethod, setPayMethod] = useState<PaymentMethod>('momo_mtn');
  const [momoPhone, setMomoPhone] = useState('');
  const [receiptModal, setReceiptModal] = useState<{ invoice: Invoice; receipt: PaymentReceipt } | null>(null);
  const [printInvoice, setPrintInvoice] = useState<Invoice | null>(null);
  const [paymentLinkInvoice, setPaymentLinkInvoice] = useState<Invoice | null>(null);
  const [correction, setCorrection] = useState<{
    mode: 'invoice-edit' | 'invoice-delete' | 'receipt-edit' | 'receipt-delete';
    invoice: Invoice;
    receipt?: PaymentReceipt;
  } | null>(null);
  const [paystackInvoice, setPaystackInvoice] = useState<Invoice | null>(null);

  // Manual invoice generator
  const [newInvPatientId, setNewInvPatientId] = useState<string>(tenantPatients[0]?.id || '');
  const [newInvExamId, setNewInvExamId] = useState<string>(examCatalogue[0]?.id || '');

  // Refund form
  const [refInvNo, setRefInvNo] = useState(radInvoices[0]?.invoiceNumber || '');
  const [refAccNo, setRefAccNo] = useState(radOrders[0]?.accessionNumber || '');
  const [refPatName, setRefPatName] = useState(radInvoices[0]?.patientName || '');
  const [refAmount, setRefAmount] = useState('');
  const [refMethod, setRefMethod] = useState<PaymentMethod>('momo_mtn');
  const [refReason, setRefReason] = useState('Examination cancelled prior to acquisition');

  // Price edit inline
  const [editingExamId, setEditingExamId] = useState<string | null>(null);
  const [editingPrice, setEditingPrice] = useState<string>('');

  // Registry filters
  const [invoiceSearch, setInvoiceSearch] = useState('');
  const [invoiceStatusFilter, setInvoiceStatusFilter] = useState('all');
  const [invoiceDateFrom, setInvoiceDateFrom] = useState('');
  const [invoiceDateTo, setInvoiceDateTo] = useState('');
  const [invoiceCreatorFilter, setInvoiceCreatorFilter] = useState('all');
  const [receiptSearch, setReceiptSearch] = useState('');
  const [receiptChannelFilter, setReceiptChannelFilter] = useState('all');
  const [receiptDateFrom, setReceiptDateFrom] = useState('');
  const [receiptDateTo, setReceiptDateTo] = useState('');
  const [receiptPage, setReceiptPage] = useState(1);

  useEffect(() => {
    setReceiptPage(1);
  }, [receiptSearch, receiptChannelFilter, receiptDateFrom, receiptDateTo]);
  const [refundSearch, setRefundSearch] = useState('');
  const [refundStatusFilter, setRefundStatusFilter] = useState('all');
  const [refundChannelFilter, setRefundChannelFilter] = useState('all');
  const [tariffSearch, setTariffSearch] = useState('');
  const [tariffModalityFilter, setTariffModalityFilter] = useState('all');

  useEffect(() => {
    setSelectedInvoiceId((prev) =>
      diagnosticInvoices.some((i) => i.id === prev)
        ? prev
        : (diagnosticInvoices.find((i) => i.status !== 'paid')?.id || diagnosticInvoices[0]?.id || '')
    );
  }, [currentTenant.id, diagnosticInvoices.length]);

  useEffect(() => {
    setNewInvPatientId((prev) =>
      tenantPatients.some((p) => p.id === prev) ? prev : (tenantPatients[0]?.id || '')
    );
  }, [currentTenant.id, tenantPatients.length]);

  useEffect(() => {
    setNewInvExamId((prev) =>
      examCatalogue.some((e) => e.id === prev) ? prev : (examCatalogue[0]?.id || '')
    );
  }, [examCatalogue.length]);

  useEffect(() => {
    setRefInvNo(radInvoices[0]?.invoiceNumber || '');
    setRefAccNo(radOrders[0]?.accessionNumber || '');
    setRefPatName(radInvoices[0]?.patientName || '');
  }, [currentTenant.id]);

  const q = searchQuery.toLowerCase();
  const invoiceSearchText = invoiceSearch.trim().toLowerCase();
  const invoiceCreatorOptions = Array.from(
    diagnosticInvoices.reduce((map, invoice) => {
      if (invoice.createdByUserId) {
        map.set(invoice.createdByUserId, invoice.createdByName || invoice.createdByUserId);
      } else {
        map.set('__legacy__', 'Legacy / unassigned');
      }
      return map;
    }, new Map<string, string>())
  )
    .map(([value, label]) => ({ value, label }))
    .sort((a, b) => a.label.localeCompare(b.label));
  const filteredInvoices = diagnosticInvoices.filter((inv) => {
    const matchGlobal =
      !q ||
      inv.invoiceNumber.toLowerCase().includes(q) ||
      inv.patientName.toLowerCase().includes(q) ||
      (inv.createdByName || '').toLowerCase().includes(q) ||
      inv.items.some((i) => i.description.toLowerCase().includes(q));
    const haystack = [
      inv.invoiceNumber,
      inv.patientName,
      inv.status,
      inv.total.toFixed(2),
      inv.amountPaid.toFixed(2),
      inv.balance.toFixed(2),
      inv.createdByName || '',
      inv.createdByRole || '',
      ...inv.items.map((i) => i.description)
    ]
      .join(' ')
      .toLowerCase();
    const matchSearch = !invoiceSearchText || haystack.includes(invoiceSearchText);
    const matchStatus = invoiceStatusFilter === 'all' || inv.status === invoiceStatusFilter;
    const matchCreator =
      invoiceCreatorFilter === 'all' ||
      (invoiceCreatorFilter === '__legacy__'
        ? !inv.createdByUserId
        : inv.createdByUserId === invoiceCreatorFilter);
    const createdMs = new Date(inv.createdAt).getTime();
    const fromMs = invoiceDateFrom ? new Date(`${invoiceDateFrom}T00:00:00`).getTime() : null;
    const toMs = invoiceDateTo ? new Date(`${invoiceDateTo}T23:59:59.999`).getTime() : null;
    const matchDate =
      (fromMs === null || createdMs >= fromMs) && (toMs === null || createdMs <= toMs);
    return matchGlobal && matchSearch && matchStatus && matchCreator && matchDate;
  });

  const invoiceDateFilterActive = Boolean(invoiceDateFrom || invoiceDateTo);
  const filteredOutstanding = filteredInvoices.reduce(
    (sum, invoice) => sum + Number(invoice.balance || 0),
    0
  );
  const filteredPaidTotal = filteredInvoices.reduce(
    (sum, invoice) => sum + Number(invoice.amountPaid || 0),
    0
  );
  const filteredUnpaidCount = filteredInvoices.filter(
    (invoice) => invoice.status === 'unpaid'
  ).length;
  const filteredPartialCount = filteredInvoices.filter(
    (invoice) => invoice.status === 'partial'
  ).length;
  const todayKey = new Date().toISOString().slice(0, 10);
  const invoicesToday = diagnosticInvoices.filter(
    (invoice) => invoice.createdAt.slice(0, 10) === todayKey
  ).length;
  const filteredInvoiceIds = new Set(filteredInvoices.map((invoice) => invoice.id));
  const linkedReferrals = physicianReferrals.filter(
    (referral) =>
      referral.tenantId === currentTenant.id &&
      Boolean(referral.invoiceId) &&
      filteredInvoiceIds.has(referral.invoiceId as string)
  );
  const commissionInRange = linkedReferrals
    .filter(
      (referral) =>
        referral.commissionStatus === 'earned' || referral.commissionStatus === 'paid'
    )
    .reduce((sum, referral) => sum + (referral.commissionAmount || 0), 0);
  const pendingCommissionInRange = linkedReferrals
    .filter((referral) => (referral.commissionStatus || 'pending') === 'pending')
    .reduce((sum, referral) => sum + (referral.commissionAmount || 0), 0);

  const serviceDateForInvoice = (invoice: Invoice): Date => {
    const serviceTimes: number[] = [];
    labOrders
      .filter((order) => order.invoiceId === invoice.id)
      .forEach((order) => {
        const stamp = order.collectedAt || order.createdAt;
        const time = stamp ? new Date(stamp).getTime() : NaN;
        if (Number.isFinite(time)) serviceTimes.push(time);
      });
    radiologyOrders
      .filter((order) => order.invoiceId === invoice.id)
      .forEach((order) => {
        const stamp = order.acquiredAt || order.scheduledDate || order.createdAt;
        const time = stamp ? new Date(stamp).getTime() : NaN;
        if (Number.isFinite(time)) serviceTimes.push(time);
      });
    return new Date(
      serviceTimes.length ? Math.min(...serviceTimes) : new Date(invoice.createdAt).getTime()
    );
  };

  const paymentDateForInvoice = (invoice: Invoice): Date | null => {
    const paymentTimes = (invoice.payments || [])
      .map((payment) => new Date(payment.paidAt).getTime())
      .filter((time) => Number.isFinite(time));
    return paymentTimes.length ? new Date(Math.max(...paymentTimes)) : null;
  };

  const totalBilled = diagnosticInvoices.reduce((s, i) => s + i.total, 0);
  const totalCollected = diagnosticInvoices.reduce((s, i) => s + i.amountPaid, 0);
  const totalOutstanding = diagnosticInvoices.reduce((s, i) => s + i.balance, 0);
  const totalRefunded = refunds.reduce((s, r) => s + r.amount, 0);
  const insuranceOrders = radOrders.filter((o) => Boolean(o.insuranceProvider));

  const handleGenerateRadiologyInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    const exam = examCatalogue.find((x) => x.id === newInvExamId);
    if (!exam || !newInvPatientId) return;
    try {
      const inv = await createCombinedInvoice(newInvPatientId, [
        {
          module: 'radiology',
          serviceCode: exam.code,
          description: `${exam.name} (${exam.modality})`,
          quantity: 1,
          unitPrice: exam.price,
          referenceId: `rad-bill-${Date.now()}`
        }
      ]);
      setSelectedInvoiceId(inv.id);
      pushToast(
        'success',
        `Generated Radiology Invoice ${inv.invoiceNumber} (${currency} ${inv.total.toFixed(2)})`
      );
    } catch (error) {
      pushToast(
        'error',
        error instanceof Error ? error.message : 'The radiology invoice could not be saved.'
      );
    }
  };

  const handleCollectPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    const inv = diagnosticInvoices.find((i) => i.id === selectedInvoiceId);
    if (!inv) return;
    const amt = Number(payAmount) || inv.balance;
    if (amt <= 0) {
      pushToast('warning', 'Enter a valid payment amount greater than 0');
      return;
    }
    try {
      const receipt = await recordPayment(
        inv.id,
        amt,
        payMethod,
        payMethod === 'momo_mtn' || payMethod === 'momo_telecel' ? momoPhone : undefined,
        payMethod === 'momo_mtn' ? 'MTN MoMo' : payMethod === 'momo_telecel' ? 'Telecel Cash' : undefined
      );
      setPayAmount('');
      setReceiptModal({ invoice: inv, receipt });
      pushToast('success', `Payment ${receipt.receiptNumber} recorded for ${currency} ${amt.toFixed(2)}`);
    } catch (err) {
      pushToast(
        'error',
        err instanceof Error ? err.message : 'The payment could not be recorded.'
      );
    }
  };

  const handleCreateRefund = (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(refAmount);
    if (!refInvNo || !refPatName || amt <= 0) return;
    processRadiologyRefund({
      invoiceNumber: refInvNo,
      accessionNumber: refAccNo || undefined,
      patientName: refPatName,
      amount: amt,
      method: refMethod,
      reason: refReason
    });
  };

  const financeOpsMenus: RadiologyNavMenu[] = [
    'fin_revenue',
    'fin_expenses',
    'fin_referral_commissions',
    'fin_reconciliation',
    'fin_profile',
    'cash_dashboard',
    'cash_pending',
    'cash_received',
    'cash_history',
    'cash_receipts',
    'cash_drawer',
    'cash_profile'
  ];
  if (menu === 'fin_expenses') {
    return <ExpenseRecordsView />;
  }
  if (financeOpsMenus.includes(menu)) {
    return <FinanceOperationsViews menu={menu} />;
  }
  if (menu === 'fin_staff_compensation') {
    return <StaffCompensationView />;
  }
  if (menu === 'fin_accounting') {
    return <AccountingView />;
  }

  if (menu === 'fin_dashboard') {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">Diagnostics Finance &amp; Billing Overview</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Laboratory and imaging charges, MoMo &amp; card settlement, insurance billing, and refund reconciliation.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-[0_2px_14px_-3px_rgba(15,23,42,0.05)]">
            <div className="text-xs text-slate-500 font-medium">Total Diagnostic Billed</div>
            <div className="text-2xl font-extrabold text-slate-900 tabular-nums mt-1">{currency} {totalBilled.toLocaleString(undefined, { minimumFractionDigits: 2 })}</div>
            <div className="text-[11px] text-slate-400 mt-2">{diagnosticInvoices.length} active diagnostic invoices</div>
          </div>
          <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-[0_2px_14px_-3px_rgba(15,23,42,0.05)]">
            <div className="text-xs text-slate-500 font-medium">Collected Revenue</div>
            <div className="text-2xl font-extrabold text-emerald-700 tabular-nums mt-1">{currency} {totalCollected.toLocaleString(undefined, { minimumFractionDigits: 2 })}</div>
            <div className="text-[11px] text-slate-400 mt-2">
              {totalBilled > 0 ? Math.round((totalCollected / totalBilled) * 100) : 0}% collection rate
            </div>
          </div>
          <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-[0_2px_14px_-3px_rgba(15,23,42,0.05)]">
            <div className="text-xs text-slate-500 font-medium">Outstanding Receivable</div>
            <div className="text-2xl font-extrabold text-amber-600 tabular-nums mt-1">{currency} {totalOutstanding.toLocaleString(undefined, { minimumFractionDigits: 2 })}</div>
            <div className="text-[11px] text-slate-400 mt-2">{diagnosticInvoices.filter((i) => i.status !== 'paid').length} unpaid / partial bills</div>
          </div>
          <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-[0_2px_14px_-3px_rgba(15,23,42,0.05)]">
            <div className="text-xs text-slate-500 font-medium">Insurance &amp; Refunds</div>
            <div className="text-2xl font-extrabold text-[#2589FF] tabular-nums mt-1">{insuranceOrders.length} Claims</div>
            <div className="text-[11px] text-slate-400 mt-2">{currency} {totalRefunded.toFixed(2)} refunded</div>
          </div>
        </div>

        {/* Insurance-Tagged Imaging Claims */}
        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-[0_2px_14px_-3px_rgba(15,23,42,0.05)] space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Shield className="w-4 h-4 text-[#2589FF]" /> Insured Imaging Studies (NHIS &amp; Private HMOs)
            </h2>
            <span className="text-[11px] font-mono text-slate-400">{insuranceOrders.length} active policies</span>
          </div>
          {insuranceOrders.length === 0 ? (
            <div className="py-6 text-center text-xs text-slate-400">
              No insured imaging claims logged yet for {currentTenant.name}.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
              {insuranceOrders.map((o) => {
                const pat = patients.find((p) => p.id === o.patientId);
                return (
                  <div key={o.id} className="p-3.5 rounded-xl bg-[#F6F8FC] border border-slate-200/70 space-y-1">
                    <div className="font-bold text-slate-900">{o.insuranceProvider}</div>
                    <div className="text-[11px] font-mono text-[#2589FF]">Policy: {o.insurancePolicyNo || 'VERIFIED'}</div>
                    <div className="text-slate-700">{pat ? `${pat.firstName} ${pat.lastName}` : 'Patient'} · {o.examName}</div>
                    <div className="text-[11px] text-slate-500">Acc: {o.accessionNumber}</div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    );
  }

  if (menu === 'fin_invoices') {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">
            {scopeToCurrentUser ? 'My Invoices & Billing Queue' : 'Diagnostics Invoices & Billing Queue'}
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            {scopeToCurrentUser
              ? 'Only invoices you issued are shown here. Filter by invoice date to review a period.'
              : 'Laboratory, imaging and pharmacy invoices in one billing queue, with payment status and date filters.'}
          </p>
        </div>

        <form
          onSubmit={handleGenerateRadiologyInvoice}
          className="bg-white rounded-2xl border border-slate-200/80 p-4 flex flex-col md:flex-row items-end gap-3 text-xs"
        >
          <div className="flex-1 w-full">
            <label className="block font-semibold text-slate-700 mb-1">Patient</label>
            <SearchableSelect
              value={newInvPatientId}
              onChange={setNewInvPatientId}
              placeholder="Search and select a patient…"
              searchPlaceholder="Search by name, MRN or phone…"
              emptyMessage="No registered patient matches the search."
              ariaLabel="Invoice patient"
              options={tenantPatients.map((p) => ({
                value: p.id,
                label: `${p.firstName} ${p.lastName}`,
                meta: `${p.mrn} · ${p.phone}`
              }))}
            />
          </div>
          <div className="flex-1 w-full">
            <label className="block font-semibold text-slate-700 mb-1">Examination Tariff</label>
            <select
              value={newInvExamId}
              onChange={(e) => setNewInvExamId(e.target.value)}
              className="w-full bg-[#F6F8FC] border border-slate-200 rounded-xl px-3 py-2 font-semibold"
            >
              {examCatalogue.map((ex) => (
                <option key={ex.id} value={ex.id}>
                  {ex.code} — {ex.name} ({currency} {ex.price.toFixed(2)})
                </option>
              ))}
            </select>
          </div>
          <button
            type="submit"
            disabled={!newInvPatientId || !newInvExamId}
            className="px-4 py-2 bg-[#2589FF] hover:bg-blue-600 disabled:bg-slate-200 disabled:text-slate-500 text-white rounded-xl font-bold flex items-center gap-1.5 whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" /> Create Invoice
          </button>
        </form>

        <TableSummaryCards
          cards={[
            {
              label: 'Invoices',
              value: filteredInvoices.length,
              hint: `${invoicesToday} created today · ${filteredInvoices.length} of ${diagnosticInvoices.length} in view`,
              tone: 'neutral'
            },
            { label: 'Unpaid', value: filteredUnpaidCount, hint: `${filteredInvoices.length} invoice(s) in view`, tone: 'warning' },
            { label: 'Partially paid', value: filteredPartialCount, hint: `${filteredInvoices.length} invoice(s) in view`, tone: 'info' },
            { label: 'Total paid', value: `${currency} ${filteredPaidTotal.toFixed(2)}`, hint: 'Amount received on invoices in view', tone: 'success' },
            { label: 'Total unpaid', value: `${currency} ${filteredOutstanding.toFixed(2)}`, hint: 'Balance still due on invoices in view', tone: 'danger' },
            ...(invoiceDateFilterActive && canViewCommission
              ? [
                  {
                    label: 'Commission in range',
                    value: `${currency} ${commissionInRange.toFixed(2)}`,
                    hint: `${linkedReferrals.length} referral(s) linked to invoices in range · Pending ${currency} ${pendingCommissionInRange.toFixed(2)}`,
                    tone: 'success' as const
                  }
                ]
              : [])
          ]}
        />

        <TableToolbar
          search={invoiceSearch}
          onSearchChange={setInvoiceSearch}
          placeholder="Search invoice, patient, service or amount…"
          filters={[
            {
              key: 'status',
              label: 'Invoice status',
              value: invoiceStatusFilter,
              options: [
                { value: 'all', label: 'All statuses' },
                { value: 'unpaid', label: 'Unpaid' },
                { value: 'partial', label: 'Partially paid' },
                { value: 'paid', label: 'Paid' }
              ],
              onChange: setInvoiceStatusFilter
            },
            {
              key: 'creator',
              label: 'Recorded by',
              value: invoiceCreatorFilter,
              options: [
                { value: 'all', label: 'All recorders' },
                ...invoiceCreatorOptions
              ],
              onChange: setInvoiceCreatorFilter
            }
          ]}
          resultCount={filteredInvoices.length}
          resultLabel="invoice"
          extraActive={Boolean(
            invoiceDateFrom || invoiceDateTo || invoiceCreatorFilter !== 'all'
          )}
          onClear={() => {
            setInvoiceSearch('');
            setInvoiceStatusFilter('all');
            setInvoiceCreatorFilter('all');
            setInvoiceDateFrom('');
            setInvoiceDateTo('');
          }}
        >
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wide text-slate-500">
              From
              <input
                type="date"
                value={invoiceDateFrom}
                max={invoiceDateTo || undefined}
                onChange={(event) => setInvoiceDateFrom(event.target.value)}
                aria-label="Invoice date from"
                className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-[11px] font-semibold text-slate-700 focus:border-[#2589FF] focus:outline-none"
              />
            </label>
            <label className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wide text-slate-500">
              To
              <input
                type="date"
                value={invoiceDateTo}
                min={invoiceDateFrom || undefined}
                onChange={(event) => setInvoiceDateTo(event.target.value)}
                aria-label="Invoice date to"
                className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-[11px] font-semibold text-slate-700 focus:border-[#2589FF] focus:outline-none"
              />
            </label>
          </div>
        </TableToolbar>

        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-[0_2px_14px_-3px_rgba(15,23,42,0.05)] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50/70 text-slate-500 border-b border-slate-100">
                <tr>
                  <th className="py-2.5 px-4 font-semibold">Invoice #</th>
                  <th className="py-2.5 px-4 font-semibold">Patient</th>
                  <th className="py-2.5 px-4 font-semibold">Recorded by</th>
                  <th className="py-2.5 px-4 font-semibold">Invoice date</th>
                  <th className="py-2.5 px-4 font-semibold">Service date/time</th>
                  <th className="py-2.5 px-4 font-semibold">Payment date/time</th>
                  <th className="py-2.5 px-4 font-semibold">Services</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Total</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Paid</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Balance</th>
                  <th className="py-2.5 px-4 font-semibold">Status</th>
                  <th className="py-2.5 px-4 text-right font-semibold">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredInvoices.length === 0 ? (
                  <tr>
                    <td colSpan={12} className="py-10 text-center text-slate-400">
                      {diagnosticInvoices.length === 0
                        ? scopeToCurrentUser
                          ? 'You have not created any invoices yet.'
                          : 'No diagnostic invoices generated yet.'
                        : 'No diagnostic invoices match the current search or filters.'}
                    </td>
                  </tr>
                ) : (
                  filteredInvoices.map((inv) => (
                    <tr key={inv.id} className="hover:bg-slate-50/60">
                      <td className="py-3 px-4 font-mono font-semibold text-slate-800">{inv.invoiceNumber}</td>
                      <td className="py-3 px-4 font-semibold text-slate-900">{inv.patientName}</td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-700">
                          {inv.createdByName || 'Legacy record'}
                        </div>
                        {inv.createdByRole && (
                          <div className="text-[10px] capitalize text-slate-400">
                            {inv.createdByRole.replace(/_/g, ' ')}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 font-mono text-[11px] text-slate-600" title={new Date(inv.createdAt).toLocaleString()}>
                        {new Date(inv.createdAt).toLocaleDateString()}
                      </td>
                      <td className="py-3 px-4 font-mono text-[11px] text-slate-600">
                        {serviceDateForInvoice(inv).toLocaleString()}
                      </td>
                      <td className="py-3 px-4 font-mono text-[11px] text-slate-600">
                        {paymentDateForInvoice(inv)?.toLocaleString() || '—'}
                      </td>
                      <td className="py-3 px-4 text-slate-600">
                        {inv.items.map((i) => i.description).join(', ')}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">{currency} {inv.total.toFixed(2)}</td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-700">{currency} {inv.amountPaid.toFixed(2)}</td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-slate-900">{currency} {inv.balance.toFixed(2)}</td>
                      <td className="py-3 px-4">
                        <span
                          className={`font-semibold capitalize ${
                            inv.status === 'paid' ? 'text-emerald-700' : inv.status === 'partial' ? 'text-[#2589FF]' : 'text-amber-700'
                          }`}
                        >
                          {inv.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="flex flex-wrap items-center justify-end gap-1.5">
                          {inv.balance > 0 && canRecordPayment ? (
                            <RowAction
                              variant="primary"
                              icon={<CreditCard className="h-3 w-3" />}
                              onClick={() => {
                                setSelectedInvoiceId(inv.id);
                                setActiveMenu(scopeToCurrentUser ? 'cash_pending' : 'fin_payments');
                              }}
                            >
                              Collect
                            </RowAction>
                          ) : inv.balance > 0 ? (
                            <span className="text-[10px] font-semibold text-slate-400">Payment pending</span>
                          ) : (
                            <span className="text-[10px] font-semibold text-emerald-700">Settled</span>
                          )}
                          <RowAction
                            variant="ghost"
                            icon={<Printer className="h-3 w-3" />}
                            onClick={() => setPrintInvoice(inv)}
                          >
                            Print
                          </RowAction>
                          {inv.balance > 0 && (canRecordPayment || canAdministerFinance) && (
                            <RowAction
                              variant="secondary"
                              icon={<Link2 className="h-3 w-3" />}
                              onClick={() => setPaymentLinkInvoice(inv)}
                              title="Create a shareable Hubtel payment link"
                            >
                              Link
                            </RowAction>
                          )}
                          {canAdministerFinance && (
                            <>
                              <RowAction
                                variant="secondary"
                                icon={<Pencil className="h-3 w-3" />}
                                onClick={() => setCorrection({ mode: 'invoice-edit', invoice: inv })}
                              >
                                Edit
                              </RowAction>
                              <RowAction
                                variant="danger"
                                icon={<Trash2 className="h-3 w-3" />}
                                onClick={() => setCorrection({ mode: 'invoice-delete', invoice: inv })}
                              >
                                Delete
                              </RowAction>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
        {printInvoice && (
          <FinancialDocumentPrintModal
            type="invoice"
            tenant={currentTenant}
            invoice={printInvoice}
            patient={patients.find((patient) => patient.id === printInvoice.patientId)}
            onClose={() => setPrintInvoice(null)}
          />
        )}
        {paymentLinkInvoice && (
          <InvoicePaymentLinkModal
            open={Boolean(paymentLinkInvoice)}
            invoice={paymentLinkInvoice}
            onClose={() => setPaymentLinkInvoice(null)}
          />
        )}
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

  if (menu === 'fin_payments') {
    return <ReceiptsLedgerView variant="receipts" />;
  }
  if (menu === 'fin_refunds') {
    const refundSearchText = refundSearch.trim().toLowerCase();
    const filteredRefunds = refunds.filter((refund) => {
      const haystack = [
        refund.refundNumber,
        refund.invoiceNumber,
        refund.accessionNumber || '',
        refund.patientName,
        refund.reason,
        PAYMENT_LABELS[refund.method],
        refund.status,
        refund.amount.toFixed(2),
        new Date(refund.processedAt).toLocaleDateString()
      ]
        .join(' ')
        .toLowerCase();
      return (
        (!refundSearchText || haystack.includes(refundSearchText)) &&
        (refundStatusFilter === 'all' || refund.status === refundStatusFilter) &&
        (refundChannelFilter === 'all' || refund.method === refundChannelFilter)
      );
    });
    const refundChannelOptions = [
      { value: 'all', label: 'All channels' },
      ...Array.from(new Set(refunds.map((refund) => refund.method))).map((method) => ({
        value: method,
        label: PAYMENT_LABELS[method]
      }))
    ];
    const completedRefunds = refunds.filter((refund) => refund.status === 'completed').length;
    const pendingRefunds = refunds.filter((refund) => refund.status === 'pending_approval').length;
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">Radiology Refunds &amp; Adjustments</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Audit-logged cancellations, duplicate charge reversals, and MoMo/card refund settlements.
          </p>
        </div>

        <TableSummaryCards
          cards={[
            { label: 'Refunds', value: refunds.length, hint: `${filteredRefunds.length} in view`, tone: 'neutral' },
            { label: 'Completed', value: completedRefunds, hint: 'Settled reversals', tone: 'success' },
            { label: 'Pending approval', value: pendingRefunds, hint: 'Awaiting sign-off', tone: 'warning' },
            { label: 'Refunded amount', value: `${currency} ${totalRefunded.toFixed(2)}`, hint: 'Across all refund records', tone: 'danger' }
          ]}
        />

        <TableToolbar
          search={refundSearch}
          onSearchChange={setRefundSearch}
          placeholder="Search refund, patient, invoice, reason, amount…"
          filters={[
            {
              key: 'status',
              label: 'Refund status',
              value: refundStatusFilter,
              options: [
                { value: 'all', label: 'All statuses' },
                { value: 'completed', label: 'Completed' },
                { value: 'pending_approval', label: 'Pending approval' }
              ],
              onChange: setRefundStatusFilter
            },
            {
              key: 'channel',
              label: 'Refund channel',
              value: refundChannelFilter,
              options: refundChannelOptions,
              onChange: setRefundChannelFilter
            }
          ]}
          resultCount={filteredRefunds.length}
          resultLabel="refund"
          onClear={() => {
            setRefundSearch('');
            setRefundStatusFilter('all');
            setRefundChannelFilter('all');
          }}
        />

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <form onSubmit={handleCreateRefund} className="lg:col-span-5 bg-white rounded-2xl border border-slate-200/80 p-5 space-y-3 text-xs">
            <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
              <RotateCcw className="w-4 h-4 text-rose-600" />
              <h2 className="text-sm font-bold text-slate-900">Issue Radiology Refund</h2>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Invoice #</label>
                <input
                  value={refInvNo}
                  onChange={(e) => setRefInvNo(e.target.value)}
                  className="w-full bg-[#F6F8FC] border border-slate-200 rounded-xl px-3 py-2 font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Accession #</label>
                <input
                  value={refAccNo}
                  onChange={(e) => setRefAccNo(e.target.value)}
                  className="w-full bg-[#F6F8FC] border border-slate-200 rounded-xl px-3 py-2 font-mono"
                />
              </div>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Patient Name</label>
              <input
                value={refPatName}
                onChange={(e) => setRefPatName(e.target.value)}
                className="w-full bg-[#F6F8FC] border border-slate-200 rounded-xl px-3 py-2"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Refund Amount ({currency})</label>
                <input
                  type="number"
                  step="0.01"
                  value={refAmount}
                  onChange={(e) => setRefAmount(e.target.value)}
                  placeholder="0.00"
                  className="w-full bg-[#F6F8FC] border border-slate-200 rounded-xl px-3 py-2 font-mono font-bold"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Refund Channel</label>
                <select
                  value={refMethod}
                  onChange={(e) => setRefMethod(e.target.value as PaymentMethod)}
                  className="w-full bg-[#F6F8FC] border border-slate-200 rounded-xl px-3 py-2 font-semibold"
                >
                  {Object.entries(PAYMENT_LABELS).map(([k, lbl]) => (
                    <option key={k} value={k}>{lbl}</option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Reason for Reversal</label>
              <textarea
                rows={2}
                value={refReason}
                onChange={(e) => setRefReason(e.target.value)}
                className="w-full bg-[#F6F8FC] border border-slate-200 rounded-xl px-3 py-2"
              />
            </div>
            <button
              type="submit"
              className="w-full py-2.5 bg-rose-600 hover:bg-rose-700 text-white rounded-xl font-bold transition-colors"
            >
              Approve &amp; Process Refund
            </button>
          </form>

          <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200/80 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100">
              <h2 className="text-sm font-bold text-slate-900">Refund Ledger ({filteredRefunds.length})</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50/70 text-slate-500 border-b border-slate-100">
                  <tr>
                    <th className="py-2.5 px-4 font-semibold">Refund #</th>
                    <th className="py-2.5 px-4 font-semibold">Patient &amp; Invoice</th>
                    <th className="py-2.5 px-4 font-semibold">Reason</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredRefunds.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-10 text-center text-slate-400">
                        {refunds.length === 0
                          ? 'No radiology refunds recorded for this facility.'
                          : 'No refunds match the current search or filters.'}
                      </td>
                    </tr>
                  ) : (
                    filteredRefunds.map((rf) => (
                      <tr key={rf.id}>
                        <td className="py-3 px-4 font-mono font-semibold text-slate-800">{rf.refundNumber}</td>
                        <td className="py-3 px-4">
                          <div className="font-semibold text-slate-900">{rf.patientName}</div>
                          <div className="text-[11px] font-mono text-slate-400">{rf.invoiceNumber}</div>
                        </td>
                        <td className="py-3 px-4 text-slate-600 max-w-xs">{rf.reason}</td>
                        <td className="py-3 px-4 text-right font-mono font-bold text-rose-600 tabular-nums">
                          -{currency} {rf.amount.toFixed(2)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // fin_reports: Modality Revenue Breakdown & Editable Tariff Catalogue
  const modalitiesList = ['CT', 'MR', 'DX', 'US', 'MG', 'RF', 'DXA'];
  const revByModality = modalitiesList.map((mod) => {
    const modOrders = radOrders.filter((o) => o.modality === mod);
    const estValue = modOrders.reduce((s, o) => {
      const ex = examCatalogue.find((e) => e.id === o.examId);
      return s + (ex?.price || 0);
    }, 0);
    return { mod, count: modOrders.length, estValue };
  });
  const tariffSearchText = tariffSearch.trim().toLowerCase();
  const filteredExams = examCatalogue.filter((exam) => {
    const haystack = [exam.code, exam.name, exam.modality, exam.price.toFixed(2)].join(' ').toLowerCase();
    return (
      (!tariffSearchText || haystack.includes(tariffSearchText)) &&
      (tariffModalityFilter === 'all' || exam.modality === tariffModalityFilter)
    );
  });
  const tariffModalityOptions = [
    { value: 'all', label: 'All modalities' },
    ...Array.from(new Set(examCatalogue.map((exam) => exam.modality))).map((modality) => ({
      value: modality,
      label: modality
    }))
  ];
  const tariffModalityCount = new Set(examCatalogue.map((exam) => exam.modality)).size;
  const averageTariff =
    examCatalogue.length > 0
      ? examCatalogue.reduce((sum, exam) => sum + exam.price, 0) / examCatalogue.length
      : 0;
  const nhisCoveredCount = examCatalogue.filter((exam) => exam.nhisCovered).length;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900 tracking-tight">Radiology Revenue Reports &amp; Tariff Schedule</h1>
        <p className="text-xs text-slate-500 mt-0.5">
          Revenue performance by imaging modality and live examination tariff management.
        </p>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200/80 p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-[#2589FF]" /> Revenue &amp; Volume by Modality
          </h2>
          <span className="text-xs font-mono text-slate-500">Total Billed: {currency} {totalBilled.toFixed(2)}</span>
        </div>
        <div className="space-y-3">
          {revByModality.map((row) => {
            const maxVal = Math.max(1, ...revByModality.map((r) => r.estValue));
            const pct = Math.round((row.estValue / maxVal) * 100);
            return (
              <div key={row.mod} className="space-y-1 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-800">{row.mod} ({row.count} studies)</span>
                  <span className="font-mono font-bold text-slate-900 tabular-nums">{currency} {row.estValue.toFixed(2)}</span>
                </div>
                <div className="h-2.5 bg-slate-100 rounded-full overflow-hidden">
                  <div className="h-full bg-[#2589FF] rounded-full" style={{ width: `${Math.max(4, pct)}%` }} />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <TableSummaryCards
        cards={[
          { label: 'Procedures', value: examCatalogue.length, hint: `${filteredExams.length} in view`, tone: 'neutral' },
          { label: 'Modalities', value: tariffModalityCount, hint: 'Covered in the catalogue', tone: 'info' },
          { label: 'Average tariff', value: `${currency} ${averageTariff.toFixed(2)}`, hint: 'Mean examination price', tone: 'brand' },
          { label: 'NHIS covered', value: nhisCoveredCount, hint: 'NHIS-eligible procedures', tone: 'success' }
        ]}
      />

      <TableToolbar
        search={tariffSearch}
        onSearchChange={setTariffSearch}
        placeholder="Search examination code, name, modality, tariff…"
        filters={[
          {
            key: 'modality',
            label: 'Imaging modality',
            value: tariffModalityFilter,
            options: tariffModalityOptions,
            onChange: setTariffModalityFilter
          }
        ]}
        resultCount={filteredExams.length}
        resultLabel="examination"
        onClear={() => {
          setTariffSearch('');
          setTariffModalityFilter('all');
        }}
      />

      <div className="bg-white rounded-2xl border border-slate-200/80 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
          <h2 className="text-sm font-bold text-slate-900">Imaging Examination Tariff Schedule ({filteredExams.length})</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50/70 text-slate-500 border-b border-slate-100">
              <tr>
                <th className="py-2.5 px-4 font-semibold">Code</th>
                <th className="py-2.5 px-4 font-semibold">Examination</th>
                <th className="py-2.5 px-4 font-semibold">Modality</th>
                <th className="py-2.5 px-4 font-semibold text-right">Tariff ({currency})</th>
                <th className="py-2.5 px-4 font-semibold text-right">Edit</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredExams.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-slate-400">
                    {examCatalogue.length === 0
                      ? 'No examinations in the tariff catalogue.'
                      : 'No examinations match the current search or filters.'}
                  </td>
                </tr>
              ) : (
                filteredExams.map((ex) => (
                  <tr key={ex.id} className="hover:bg-slate-50/60">
                    <td className="py-2.5 px-4 font-mono font-semibold text-slate-800">{ex.code}</td>
                    <td className="py-2.5 px-4 font-medium text-slate-900">{ex.name}</td>
                    <td className="py-2.5 px-4 font-mono text-[#2589FF] font-semibold">{ex.modality}</td>
                    <td className="py-2.5 px-4 text-right font-mono font-bold tabular-nums">
                      {editingExamId === ex.id ? (
                        <input
                          type="number"
                          value={editingPrice}
                          onChange={(e) => setEditingPrice(e.target.value)}
                          className="w-24 text-right border border-[#2589FF] rounded-lg px-2 py-1 text-xs"
                        />
                      ) : (
                        `${currency} ${ex.price.toFixed(2)}`
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      {editingExamId === ex.id ? (
                        <RowAction
                          variant="success"
                          icon={<CheckCircle2 className="w-3 h-3" />}
                          onClick={() => {
                            const p = Number(editingPrice);
                            if (p > 0) updateExamPrice(ex.id, p);
                            setEditingExamId(null);
                          }}
                        >
                          Save
                        </RowAction>
                      ) : (
                        <RowAction
                          variant="secondary"
                          onClick={() => {
                            setEditingExamId(ex.id);
                            setEditingPrice(String(ex.price));
                          }}
                        >
                          Update Price
                        </RowAction>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
