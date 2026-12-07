import React, { useState, useEffect } from 'react';
import {
  Receipt,
  CreditCard,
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
import { FinanceOperationsViews } from './FinanceOperationsViews';
import { PaystackCheckoutModal } from '../../common/PaystackCheckoutModal';
import { RowAction } from '../../common/RowAction';
import { TableSummaryCards } from '../../common/TableSummaryCards';
import { TablePagination } from '../../common/TablePagination';
import { TableToolbar } from '../../common/TableToolbar';
import { SearchableSelect } from '../../common/SearchableSelect';
import { roleHasPermission } from '../../../config/rbacCatalog';

interface Props {
  menu: RadiologyNavMenu;
  searchQuery?: string;
}

const PAYMENT_LABELS: Record<PaymentMethod, string> = {
  cash: 'Cash Counter',
  momo_mtn: 'MTN Mobile Money',
  momo_telecel: 'Telecel Cash',
  card: 'Visa / Mastercard POS',
  paystack: 'Paystack Online',
  ussd: 'Paystack USSD',
  bank_transfer: 'Bank Transfer / Insurance Remittance',
  insurance: 'Insurance / HMO'
};

export const RadFinanceViews: React.FC<Props> = ({ menu, searchQuery = '' }) => {
  const { currentTenant, patients, radiologyOrders, invoices, createCombinedInvoice, recordPayment, authenticatedUser, currentUser } = useApp();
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

  const tenantPatients = patients.filter((p) => p.tenantId === currentTenant.id);
  const radOrders = radiologyOrders.filter((o) => o.tenantId === currentTenant.id);
  const radInvoices = invoices.filter(
    (inv) => inv.tenantId === currentTenant.id && inv.items.some((i) => i.module === 'radiology')
  );
  const currency = currentTenant.currency;

  const [selectedInvoiceId, setSelectedInvoiceId] = useState<string>(radInvoices.find((i) => i.status !== 'paid')?.id || radInvoices[0]?.id || '');
  const [payAmount, setPayAmount] = useState<string>('');
  const [payMethod, setPayMethod] = useState<PaymentMethod>('momo_mtn');
  const [momoPhone, setMomoPhone] = useState('');
  const [receiptModal, setReceiptModal] = useState<{ invoice: Invoice; receipt: PaymentReceipt } | null>(null);
  const [printInvoice, setPrintInvoice] = useState<Invoice | null>(null);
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
      radInvoices.some((i) => i.id === prev)
        ? prev
        : (radInvoices.find((i) => i.status !== 'paid')?.id || radInvoices[0]?.id || '')
    );
  }, [currentTenant.id, radInvoices.length]);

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
  const filteredInvoices = radInvoices.filter((inv) => {
    const matchGlobal =
      !q ||
      inv.invoiceNumber.toLowerCase().includes(q) ||
      inv.patientName.toLowerCase().includes(q) ||
      inv.items.some((i) => i.description.toLowerCase().includes(q));
    const haystack = [
      inv.invoiceNumber,
      inv.patientName,
      inv.status,
      inv.total.toFixed(2),
      inv.amountPaid.toFixed(2),
      inv.balance.toFixed(2),
      ...inv.items.map((i) => i.description)
    ]
      .join(' ')
      .toLowerCase();
    const matchSearch = !invoiceSearchText || haystack.includes(invoiceSearchText);
    const matchStatus = invoiceStatusFilter === 'all' || inv.status === invoiceStatusFilter;
    return matchGlobal && matchSearch && matchStatus;
  });

  const totalBilled = radInvoices.reduce((s, i) => s + i.total, 0);
  const totalCollected = radInvoices.reduce((s, i) => s + i.amountPaid, 0);
  const totalOutstanding = radInvoices.reduce((s, i) => s + i.balance, 0);
  const totalRefunded = refunds.reduce((s, r) => s + r.amount, 0);
  const insuranceOrders = radOrders.filter((o) => Boolean(o.insuranceProvider));

  const handleGenerateRadiologyInvoice = (e: React.FormEvent) => {
    e.preventDefault();
    const exam = examCatalogue.find((x) => x.id === newInvExamId);
    if (!exam || !newInvPatientId) return;
    const inv = createCombinedInvoice(newInvPatientId, [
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
    pushToast('success', `Generated Radiology Invoice ${inv.invoiceNumber} (${currency} ${inv.total.toFixed(2)})`);
  };

  const handleCollectPayment = (e: React.FormEvent) => {
    e.preventDefault();
    const inv = radInvoices.find((i) => i.id === selectedInvoiceId);
    if (!inv) return;
    const amt = Number(payAmount) || inv.balance;
    if (amt <= 0) {
      pushToast('warning', 'Enter a valid payment amount greater than 0');
      return;
    }
    const receipt = recordPayment(
      inv.id,
      amt,
      payMethod,
      payMethod === 'momo_mtn' || payMethod === 'momo_telecel' ? momoPhone : undefined,
      payMethod === 'momo_mtn' ? 'MTN MoMo' : payMethod === 'momo_telecel' ? 'Telecel Cash' : undefined
    );
    setPayAmount('');
    setReceiptModal({ invoice: inv, receipt });
    pushToast('success', `Payment ${receipt.receiptNumber} recorded for ${currency} ${amt.toFixed(2)}`);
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
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">Radiology Finance &amp; Billing Overview</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Imaging charges, MoMo &amp; card settlement, NHIS/private insurance billing, and refund reconciliation.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-[0_2px_14px_-3px_rgba(15,23,42,0.05)]">
            <div className="text-xs text-slate-500 font-medium">Total Radiology Billed</div>
            <div className="text-2xl font-extrabold text-slate-900 tabular-nums mt-1">{currency} {totalBilled.toLocaleString(undefined, { minimumFractionDigits: 2 })}</div>
            <div className="text-[11px] text-slate-400 mt-2">{radInvoices.length} active imaging invoices</div>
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
            <div className="text-[11px] text-slate-400 mt-2">{radInvoices.filter((i) => i.status !== 'paid').length} unpaid / partial bills</div>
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
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">Radiology Invoices &amp; Billing Queue</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Automatically linked with RIS imaging requests, with support for standalone imaging billing.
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
            { label: 'Invoices', value: radInvoices.length, hint: `${filteredInvoices.length} in view`, tone: 'neutral' },
            { label: 'Unpaid', value: radInvoices.filter((inv) => inv.status === 'unpaid').length, hint: 'No payment received', tone: 'warning' },
            { label: 'Partially paid', value: radInvoices.filter((inv) => inv.status === 'partial').length, hint: 'Balance remaining', tone: 'info' },
            { label: 'Outstanding', value: `${currency} ${totalOutstanding.toFixed(2)}`, hint: 'Across all radiology invoices', tone: 'danger' }
          ]}
        />

        <TableToolbar
          search={invoiceSearch}
          onSearchChange={setInvoiceSearch}
          placeholder="Search invoice, patient, imaging service, amount…"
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
            }
          ]}
          resultCount={filteredInvoices.length}
          resultLabel="invoice"
          onClear={() => {
            setInvoiceSearch('');
            setInvoiceStatusFilter('all');
          }}
        />

        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-[0_2px_14px_-3px_rgba(15,23,42,0.05)] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50/70 text-slate-500 border-b border-slate-100">
                <tr>
                  <th className="py-2.5 px-4 font-semibold">Invoice #</th>
                  <th className="py-2.5 px-4 font-semibold">Patient</th>
                  <th className="py-2.5 px-4 font-semibold">Imaging Services</th>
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
                    <td colSpan={8} className="py-10 text-center text-slate-400">
                      {radInvoices.length === 0
                        ? 'No radiology invoices generated yet.'
                        : 'No radiology invoices match the current search or filters.'}
                    </td>
                  </tr>
                ) : (
                  filteredInvoices.map((inv) => (
                    <tr key={inv.id} className="hover:bg-slate-50/60">
                      <td className="py-3 px-4 font-mono font-semibold text-slate-800">{inv.invoiceNumber}</td>
                      <td className="py-3 px-4 font-semibold text-slate-900">{inv.patientName}</td>
                      <td className="py-3 px-4 text-slate-600">
                        {inv.items.filter((i) => i.module === 'radiology').map((i) => i.description).join(', ')}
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
                                setActiveMenu('fin_payments');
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
    if (!canViewReceipts) {
      return (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-xs font-semibold text-rose-800">
          You do not have permission to view payments and receipts.
        </div>
      );
    }
    const activeInv = radInvoices.find((i) => i.id === selectedInvoiceId) || radInvoices[0];
    const allReceipts = radInvoices.flatMap((i) => i.payments.map((p) => ({ ...p, invoiceNumber: i.invoiceNumber, patientName: i.patientName })));
    const receiptSearchText = receiptSearch.trim().toLowerCase();
    const filteredReceipts = allReceipts.filter((receipt) => {
      const haystack = [
        receipt.receiptNumber,
        receipt.patientName,
        receipt.invoiceNumber,
        PAYMENT_LABELS[receipt.method],
        receipt.amount.toFixed(2),
        new Date(receipt.paidAt).toLocaleDateString()
      ]
        .join(' ')
        .toLowerCase();
      return (
        (!receiptSearchText || haystack.includes(receiptSearchText)) &&
        (receiptChannelFilter === 'all' || receipt.method === receiptChannelFilter) &&
        (!receiptDateFrom || receipt.paidAt.slice(0, 10) >= receiptDateFrom) &&
        (!receiptDateTo || receipt.paidAt.slice(0, 10) <= receiptDateTo)
      );
    });
    const receiptChannelOptions = [
      { value: 'all', label: 'All channels' },
      ...Array.from(new Set(allReceipts.map((receipt) => receipt.method))).map((method) => ({
        value: method,
        label: PAYMENT_LABELS[method]
      }))
    ];
    const receiptPageSize = 10;
    const receiptPageCount = Math.max(1, Math.ceil(filteredReceipts.length / receiptPageSize));
    const safeReceiptPage = Math.min(receiptPage, receiptPageCount);
    const pagedReceipts = filteredReceipts.slice(
      (safeReceiptPage - 1) * receiptPageSize,
      safeReceiptPage * receiptPageSize
    );
    const totalReceipted = allReceipts.reduce((sum, receipt) => sum + receipt.amount, 0);
    const todayKey = new Date().toISOString().slice(0, 10);
    const receiptsToday = allReceipts.filter((receipt) => receipt.paidAt.slice(0, 10) === todayKey);

    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">Payment Settlement &amp; Receipts</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Process Cash, MTN MoMo, Telecel Cash, Card POS, Paystack, and Bank/Insurance settlements.
          </p>
        </div>

        <div className="space-y-5">
          {canRecordPayment ? (
          <form
            onSubmit={handleCollectPayment}
            className="bg-white rounded-2xl border border-slate-200/80 p-5 space-y-4 text-xs"
          >
            <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
              <CreditCard className="w-4 h-4 text-[#2589FF]" />
              <h2 className="text-sm font-bold text-slate-900">Record Patient Payment</h2>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Select Radiology Invoice</label>
              <select
                value={selectedInvoiceId}
                onChange={(e) => setSelectedInvoiceId(e.target.value)}
                className="w-full bg-[#F6F8FC] border border-slate-200 rounded-xl px-3 py-2 font-semibold"
              >
                {radInvoices.length === 0 ? (
                  <option value="">No invoices available</option>
                ) : (
                  radInvoices.map((inv) => (
                    <option key={inv.id} value={inv.id}>
                      {inv.invoiceNumber} · {inv.patientName} (Bal: {currency} {inv.balance.toFixed(2)})
                    </option>
                  ))
                )}
              </select>
            </div>

            {activeInv && (
              <div className="p-3 rounded-xl bg-[#F6F8FC] flex items-center justify-between">
                <span className="text-slate-600">Outstanding Balance</span>
                <span className="font-mono font-extrabold text-slate-900 text-sm">{currency} {activeInv.balance.toFixed(2)}</span>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Amount ({currency})</label>
                <input
                  type="number"
                  step="0.01"
                  value={payAmount}
                  onChange={(e) => setPayAmount(e.target.value)}
                  placeholder={activeInv ? activeInv.balance.toFixed(2) : '0.00'}
                  className="w-full bg-[#F6F8FC] border border-slate-200 rounded-xl px-3 py-2 font-mono font-bold"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Payment Channel</label>
                <select
                  value={payMethod}
                  onChange={(e) => setPayMethod(e.target.value as PaymentMethod)}
                  className="w-full bg-[#F6F8FC] border border-slate-200 rounded-xl px-3 py-2 font-semibold"
                >
                  {Object.entries(PAYMENT_LABELS).map(([k, lbl]) => (
                    <option key={k} value={k}>
                      {lbl}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {(payMethod === 'momo_mtn' || payMethod === 'momo_telecel') && (
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Mobile Money Number</label>
                <input
                  value={momoPhone}
                  onChange={(e) => setMomoPhone(e.target.value)}
                  placeholder="024 555 0192"
                  className="w-full bg-[#F6F8FC] border border-slate-200 rounded-xl px-3 py-2 font-mono"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={!activeInv || activeInv.balance <= 0}
              className="w-full py-2.5 bg-[#2589FF] hover:bg-blue-600 disabled:bg-slate-200 disabled:text-slate-500 text-white rounded-xl font-bold transition-colors"
            >
              Record cash / counter payment
            </button>
            {activeInv && activeInv.balance > 0 && (
              <button
                type="button"
                onClick={() => setPaystackInvoice(activeInv)}
                className="w-full py-2.5 border border-sky-200 bg-sky-50 hover:bg-sky-100 text-sky-800 rounded-xl font-bold transition-colors"
              >
                Pay with Paystack (card, MoMo, bank, USSD)
              </button>
            )}
          </form>
          ) : (
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-xs leading-relaxed text-amber-900">
              You have view-only access to payment receipts. The “Record payments” permission is required to
              accept a new payment.
            </div>
          )}

          <div className="bg-white rounded-2xl border border-slate-200/80 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900">Recent Payment Receipts ({filteredReceipts.length})</h2>
            </div>
            <div className="border-b border-slate-100 p-3.5 space-y-3">
              <TableSummaryCards
                cards={[
                  { label: 'Receipts', value: allReceipts.length, hint: `${filteredReceipts.length} in view`, tone: 'neutral' },
                  { label: 'Collected', value: `${currency} ${totalReceipted.toFixed(2)}`, hint: 'All receipted payments', tone: 'success' },
                  { label: 'Channels', value: receiptChannelOptions.length - 1, hint: 'Distinct payment channels', tone: 'info' },
                  {
                    label: 'Today',
                    value: `${currency} ${receiptsToday.reduce((sum, receipt) => sum + receipt.amount, 0).toFixed(2)}`,
                    hint: `${receiptsToday.length} receipt(s) today`,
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
                  }
                ]}
                resultCount={filteredReceipts.length}
                resultLabel="receipt"
                onClear={() => {
                  setReceiptSearch('');
                  setReceiptChannelFilter('all');
                  setReceiptDateFrom('');
                  setReceiptDateTo('');
                }}
              />
              <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold text-slate-600">
                <span>Receipt date range</span>
                <label className="flex items-center gap-1.5">
                  <span className="text-slate-400">From</span>
                  <input
                    type="date"
                    value={receiptDateFrom}
                    max={receiptDateTo || undefined}
                    onChange={(event) => setReceiptDateFrom(event.target.value)}
                    className="rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono text-[11px] text-slate-800"
                  />
                </label>
                <label className="flex items-center gap-1.5">
                  <span className="text-slate-400">To</span>
                  <input
                    type="date"
                    value={receiptDateTo}
                    min={receiptDateFrom || undefined}
                    onChange={(event) => setReceiptDateTo(event.target.value)}
                    className="rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono text-[11px] text-slate-800"
                  />
                </label>
                {(receiptDateFrom || receiptDateTo) && (
                  <button
                    type="button"
                    onClick={() => {
                      setReceiptDateFrom('');
                      setReceiptDateTo('');
                    }}
                    className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-[10px] font-bold text-slate-600 hover:bg-slate-50"
                  >
                    Clear range
                  </button>
                )}
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50/70 text-slate-500 border-b border-slate-100">
                  <tr>
                    <th className="py-2.5 px-4 font-semibold">Receipt #</th>
                    <th className="py-2.5 px-4 font-semibold">Patient</th>
                    <th className="py-2.5 px-4 font-semibold">Channel</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Amount</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredReceipts.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-10 text-center text-slate-400">
                        {allReceipts.length === 0
                          ? 'No radiology payment receipts recorded yet.'
                          : 'No payment receipts match the current search or filters.'}
                      </td>
                    </tr>
                  ) : (
                    pagedReceipts.map((r) => {
                      const parentInv = radInvoices.find((i) => i.id === r.invoiceId);
                      return (
                        <tr key={r.id} className="hover:bg-slate-50/60">
                          <td className="py-3 px-4 font-mono font-semibold text-slate-800">{r.receiptNumber}</td>
                          <td className="py-3 px-4">
                            <div className="font-semibold text-slate-900">{r.patientName}</div>
                            <div className="text-[11px] font-mono text-slate-400">{r.invoiceNumber}</div>
                          </td>
                          <td className="py-3 px-4 text-slate-600">{PAYMENT_LABELS[r.method]}</td>
                          <td className="py-3 px-4 text-right font-mono font-bold text-emerald-700 tabular-nums">
                            {currency} {r.amount.toFixed(2)}
                          </td>
                          <td className="py-3 px-4 text-right">
                            <div className="flex flex-wrap items-center justify-end gap-1.5">
                              {parentInv && canPrintReceipt && (
                                <RowAction
                                  variant="ghost"
                                  icon={<Printer className="w-3.5 w-3.5" />}
                                  onClick={() => setReceiptModal({ invoice: parentInv, receipt: r })}
                                  aria-label={`Print receipt ${r.receiptNumber}`}
                                  title="Print Receipt"
                                />
                              )}
                              {parentInv && canAdministerFinance && (
                                <>
                                  <RowAction
                                    variant="secondary"
                                    icon={<Pencil className="h-3 w-3" />}
                                    onClick={() =>
                                      setCorrection({ mode: 'receipt-edit', invoice: parentInv, receipt: r })
                                    }
                                  >
                                    Edit
                                  </RowAction>
                                  <RowAction
                                    variant="danger"
                                    icon={<Trash2 className="h-3 w-3" />}
                                    onClick={() =>
                                      setCorrection({ mode: 'receipt-delete', invoice: parentInv, receipt: r })
                                    }
                                  >
                                    Delete
                                  </RowAction>
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
            <TablePagination
              page={safeReceiptPage}
              pageSize={receiptPageSize}
              total={filteredReceipts.length}
              onPageChange={setReceiptPage}
            />
          </div>
        </div>

        {receiptModal && (
          <FinancialDocumentPrintModal
            type="receipt"
            tenant={currentTenant}
            invoice={receiptModal.invoice}
            receipt={receiptModal.receipt}
            patient={patients.find((p) => p.id === receiptModal.invoice.patientId)}
            onClose={() => setReceiptModal(null)}
          />
        )}
        {printInvoice && (
          <FinancialDocumentPrintModal
            type="invoice"
            tenant={currentTenant}
            invoice={printInvoice}
            patient={patients.find((p) => p.id === printInvoice.patientId)}
            onClose={() => setPrintInvoice(null)}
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
              pushToast('success', `Paystack payment verified · ${updatedInvoice.invoiceNumber}`);
            }}
          />
        )}
      </div>
    );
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
