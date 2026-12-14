import React, { useMemo, useState } from 'react';
import {
  ArrowDownToLine,
  BadgeCheck,
  Banknote,
  CreditCard,
  Receipt,
  Search,
  Smartphone,
  Wallet
} from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { roleHasPermission } from '../../../config/rbacCatalog';
import { FinancialDocumentPrintModal } from '../../common/FinancialDocumentPrintModal';
import { FinanceCorrectionModal } from '../../common/FinanceCorrectionModal';
import { RowAction } from '../../common/RowAction';
import { TablePagination, useTablePagination } from '../../common/TablePagination';
import type { Invoice, PaymentMethod, PaymentReceipt } from '../../../types';

type ReceiptVariant = 'received' | 'history' | 'receipts';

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

const channelIcon = (method: PaymentMethod) => {
  if (method.startsWith('momo')) return Smartphone;
  if (method === 'cash') return Banknote;
  if (method === 'paystack' || method === 'hubtel' || method === 'ussd' || method === 'card') return CreditCard;
  return Wallet;
};

const money = (currency: string, value: number) =>
  `${currency} ${Number(value || 0).toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })}`;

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

export const ReceiptsLedgerView: React.FC<{ variant: ReceiptVariant }> = ({ variant }) => {
  const { currentTenant, invoices, patients, authenticatedUser, currentUser } = useApp();
  const activeUser = authenticatedUser || currentUser;
  const currency = currentTenant.currency || 'GHS';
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

  const tenantPayments = useMemo(
    () =>
      invoices
        .filter((invoice) => invoice.tenantId === currentTenant.id)
        .flatMap((invoice) =>
          (invoice.payments || []).map((payment) => ({ payment, invoice, patientName: invoice.patientName }))
        )
        .sort(
          (a, b) => new Date(b.payment.paidAt).getTime() - new Date(a.payment.paidAt).getTime()
        ),
    [invoices, currentTenant.id]
  );

  const [search, setSearch] = useState('');
  const [channel, setChannel] = useState('all');
  const [cashierFilter, setCashierFilter] = useState('all');
  const [dateFilter, setDateFilter] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [receiptModal, setReceiptModal] = useState<{ invoice: Invoice; receipt: PaymentReceipt } | null>(
    null
  );
  const [correction, setCorrection] = useState<{
    mode: 'receipt-edit' | 'receipt-delete';
    invoice: Invoice;
    receipt: PaymentReceipt;
  } | null>(null);

  const today = new Date().toISOString().slice(0, 10);
  const byChannel = useMemo(() => {
    const map = new Map<PaymentMethod, { value: number; count: number }>();
    tenantPayments.forEach(({ payment }) => {
      const current = map.get(payment.method) || { value: 0, count: 0 };
      current.value += payment.amount;
      current.count += 1;
      map.set(payment.method, current);
    });
    return Array.from(map.entries()).sort((a, b) => b[1].value - a[1].value);
  }, [tenantPayments]);

  const channelOptions = [
    { value: 'all', label: 'All channels' },
    ...Array.from(new Set(tenantPayments.map(({ payment }) => payment.method))).map((method) => ({
      value: method,
      label: PAYMENT_LABELS[method]
    }))
  ];

  const query = search.trim().toLowerCase();
  const cashierOptions = Array.from(
    new Set(tenantPayments.map(({ payment }) => payment.cashierName || 'Unassigned'))
  ).sort((a, b) => a.localeCompare(b));
  const filtered = tenantPayments.filter(({ payment, invoice }) => {
    const haystack = [
      payment.receiptNumber,
      invoice.patientName,
      invoice.invoiceNumber,
      PAYMENT_LABELS[payment.method],
      payment.amount.toFixed(2),
      payment.cashierName || '',
      new Date(payment.paidAt).toLocaleDateString()
    ]
      .join(' ')
      .toLowerCase();
    const paymentDate = payment.paidAt.slice(0, 10);
    const matchDateRange =
      !dateFrom && !dateTo
        ? matchesDateFilter(payment.paidAt, dateFilter)
        : (!dateFrom || paymentDate >= dateFrom) && (!dateTo || paymentDate <= dateTo);
    return (
      (!query || haystack.includes(query)) &&
      (channel === 'all' || payment.method === channel) &&
      (cashierFilter === 'all' ||
        (payment.cashierName || 'Unassigned') === cashierFilter) &&
      matchDateRange
    );
  });

  const filteredCollected = filtered.reduce((sum, { payment }) => sum + payment.amount, 0);
  const filteredToday = filtered.filter(({ payment }) => payment.paidAt.slice(0, 10) === today);
  const filteredAverage = filtered.length ? filteredCollected / filtered.length : 0;
  const filteredInvoiceMap = new Map(
    filtered.map(({ invoice }) => [invoice.id, invoice] as const)
  );
  const filteredOutstanding = Array.from(filteredInvoiceMap.values()).reduce(
    (sum, invoice) => sum + Number(invoice.balance || 0),
    0
  );

  const pagination = useTablePagination(filtered, 10);
  const maxChannel = byChannel[0]?.[1].value || 1;
  const title =
    variant === 'received' ? 'Received Payments' : variant === 'history' ? 'Payment History' : 'Receipts';

  if (!canViewReceipts) {
    return (
      <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-xs font-semibold text-rose-800">
        You do not have permission to view payments and receipts.
      </div>
    );
  }

  const exportReceipts = () => {
    downloadCsv(`receipts-${today}.csv`, [
      ['Receipt', 'Invoice', 'Patient', 'Recorded by', 'Channel', 'Amount', 'Paid at'],
      ...filtered.map(({ payment, invoice }) => [
        payment.receiptNumber,
        invoice.invoiceNumber,
        invoice.patientName,
        payment.cashierName || 'Unassigned',
        PAYMENT_LABELS[payment.method],
        payment.amount.toFixed(2),
        new Date(payment.paidAt).toISOString()
      ])
    ]);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 xl:flex-row xl:items-start xl:justify-between">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-[#2589FF] dark:bg-blue-950/50 dark:text-blue-300">
            <Receipt className="h-4 w-4" />
          </span>
          <div>
            <h2 className="text-lg font-black tracking-tight text-slate-900 dark:text-white">{title}</h2>
            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Verified receipts issued against laboratory, imaging and pharmacy invoices, with channel and audit detail.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={exportReceipts}
          className="inline-flex items-center gap-1.5 self-start rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:border-[#2589FF] dark:border-slate-700 dark:bg-[#131924] dark:text-slate-200"
        >
          <ArrowDownToLine className="h-3.5 w-3.5" /> Export CSV
        </button>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5">
        {[
          {
            label: 'Receipts issued',
            value: String(filtered.length),
            hint: `${tenantPayments.length} total · click to show all`,
            icon: Receipt,
            iconClass: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200',
            onClick: () => {
              setSearch('');
              setChannel('all');
              setCashierFilter('all');
              setDateFilter('all');
              setDateFrom('');
              setDateTo('');
            }
          },
          {
            label: 'Total paid',
            value: money(currency, filteredCollected),
            hint: `${filtered.length} filtered receipt${filtered.length === 1 ? '' : 's'} · click to show all`,
            icon: Banknote,
            iconClass: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300',
            onClick: () => {
              setSearch('');
              setChannel('all');
              setCashierFilter('all');
              setDateFilter('all');
              setDateFrom('');
              setDateTo('');
            }
          },
          {
            label: 'Total unpaid',
            value: money(currency, filteredOutstanding),
            hint: `Balance on ${filteredInvoiceMap.size} invoice(s) in view`,
            icon: Wallet,
            iconClass: 'bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300',
            onClick: () => {
              setSearch('');
              setChannel('all');
              setCashierFilter('all');
              setDateFilter('all');
              setDateFrom('');
              setDateTo('');
            }
          },
          {
            label: 'Collected today',
            value: money(currency, filteredToday.reduce((sum, { payment }) => sum + payment.amount, 0)),
            hint: `${filteredToday.length} shown today · click for today`,
            icon: BadgeCheck,
            iconClass: 'bg-blue-50 text-[#2589FF] dark:bg-blue-950/50 dark:text-blue-300',
            onClick: () => {
              setSearch('');
              setChannel('all');
              setCashierFilter('all');
              setDateFilter('all');
              setDateFrom(today);
              setDateTo(today);
            }
          },
          {
            label: 'Average receipt',
            value: money(currency, filteredAverage),
            hint: 'Average of filtered receipts · click for this month',
            icon: Receipt,
            iconClass: 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300',
            onClick: () => {
              setSearch('');
              setChannel('all');
              setCashierFilter('all');
              setDateFilter('month');
              setDateFrom('');
              setDateTo('');
            }
          }
        ].map((card) => {
          const Icon = card.icon;
          return (
            <button
              key={card.label}
              type="button"
              onClick={card.onClick}
              className="rounded-2xl border border-slate-200 bg-white p-4 text-left transition-colors hover:border-[#2589FF] dark:border-slate-800 dark:bg-[#131924]"
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-[10px] font-bold uppercase tracking-wide text-slate-400">
                  {card.label}
                </span>
                <span className={`flex h-7 w-7 items-center justify-center rounded-lg ${card.iconClass}`}>
                  <Icon className="h-3.5 w-3.5" />
                </span>
              </div>
              <div className="mt-2 font-mono text-base font-extrabold tracking-tight text-slate-900 dark:text-white">
                {card.value}
              </div>
              <div className="mt-1 text-[10px] font-medium text-slate-400">{card.hint}</div>
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-1 gap-4 2xl:grid-cols-[minmax(0,1fr)_300px]">
        <div className="space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-[#131924]">
            <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
              <div className="relative min-w-0 flex-1">
                <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
                <input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search receipt, patient, invoice, channel or amount…"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/60 py-2 pl-8 pr-3 text-xs font-semibold text-slate-800 outline-none focus:border-[#2589FF] focus:bg-white dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
              </div>
              <select
                value={channel}
                onChange={(event) => setChannel(event.target.value)}
                className="rounded-xl border border-slate-200 px-2.5 py-2 text-[11px] font-bold text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                {channelOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
              <select
                value={cashierFilter}
                onChange={(event) => setCashierFilter(event.target.value)}
                aria-label="Filter receipts by recorder"
                className="rounded-xl border border-slate-200 px-2.5 py-2 text-[11px] font-bold text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                <option value="all">All recorders</option>
                {cashierOptions.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
              <select
                value={dateFilter}
                onChange={(event) => {
                  setDateFilter(event.target.value);
                  setDateFrom('');
                  setDateTo('');
                }}
                className="rounded-xl border border-slate-200 px-2.5 py-2 text-[11px] font-bold text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                <option value="all">All dates</option>
                <option value="today">Today</option>
                <option value="week">Last 7 days</option>
                <option value="month">This month</option>
              </select>
              <div className="flex flex-wrap items-center gap-1.5">
                <label className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide text-slate-500">
                  From
                  <input
                    type="date"
                    value={dateFrom}
                    max={dateTo || undefined}
                    onChange={(event) => {
                      setDateFilter('all');
                      setDateFrom(event.target.value);
                    }}
                    aria-label="Receipt date from"
                    className="rounded-lg border border-slate-200 px-2 py-1.5 font-mono text-[11px] font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                  />
                </label>
                <label className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide text-slate-500">
                  To
                  <input
                    type="date"
                    value={dateTo}
                    min={dateFrom || undefined}
                    onChange={(event) => {
                      setDateFilter('all');
                      setDateTo(event.target.value);
                    }}
                    aria-label="Receipt date to"
                    className="rounded-lg border border-slate-200 px-2 py-1.5 font-mono text-[11px] font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                  />
                </label>
                {(dateFrom || dateTo) && (
                  <button
                    type="button"
                    onClick={() => {
                      setDateFrom('');
                      setDateTo('');
                    }}
                    className="rounded-lg border border-slate-200 px-2 py-1.5 text-[10px] font-bold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
                  >
                    Clear range
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#131924]">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[920px] text-left text-xs">
                <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500 dark:bg-slate-900/60 dark:text-slate-400">
                  <tr>
                    <th className="px-4 py-3 font-bold">Receipt</th>
                    <th className="px-4 py-3 font-bold">Patient</th>
                    <th className="px-4 py-3 font-bold">Recorded by</th>
                    <th className="px-4 py-3 font-bold">Channel</th>
                    <th className="px-4 py-3 text-right font-bold">Amount</th>
                    <th className="px-4 py-3 text-right font-bold">Paid</th>
                    <th className="px-4 py-3 text-right font-bold">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {pagination.paged.map(({ payment, invoice }) => {
                    const Icon = channelIcon(payment.method);
                    return (
                      <tr
                        key={payment.id}
                        className="hover:bg-slate-50/70 dark:hover:bg-slate-900/40"
                      >
                        <td className="px-4 py-3">
                          <div className="font-mono text-[11px] font-bold text-slate-900 dark:text-white">
                            {payment.receiptNumber}
                          </div>
                          <div className="font-mono text-[10px] text-slate-400">{invoice.invoiceNumber}</div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-semibold text-slate-800 dark:text-slate-100">
                            {invoice.patientName}
                          </div>
                          <div className="text-[10px] text-slate-400">
                            {invoice.items.length} service line{invoice.items.length === 1 ? '' : 's'}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-semibold text-slate-800 dark:text-slate-100">
                            {payment.cashierName || 'Unassigned'}
                          </div>
                          <div className="font-mono text-[10px] text-slate-400">
                            {payment.transactionRef || '—'}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-2 py-1 text-[10px] font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                            <Icon className="h-3 w-3" />
                            {PAYMENT_LABELS[payment.method]}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-bold text-emerald-700 dark:text-emerald-300">
                          {money(currency, payment.amount)}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="font-mono text-[11px] text-slate-600 dark:text-slate-300">
                            {new Date(payment.paidAt).toLocaleDateString()}
                          </div>
                          <div className="font-mono text-[10px] text-slate-400">
                            {new Date(payment.paidAt).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit'
                            })}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap items-center justify-end gap-1.5">
                            {canPrintReceipt && (
                              <RowAction
                                variant="ghost"
                                icon={<Receipt className="h-3.5 w-3.5" />}
                                onClick={() => setReceiptModal({ invoice, receipt: payment })}
                                aria-label={`View receipt ${payment.receiptNumber}`}
                                title="View / print receipt"
                              >
                                View
                              </RowAction>
                            )}
                            {canAdministerFinance && (
                              <>
                                <RowAction
                                  variant="secondary"
                                  icon={<ArrowDownToLine className="h-3 w-3" />}
                                  onClick={() =>
                                    setCorrection({ mode: 'receipt-edit', invoice, receipt: payment })
                                  }
                                >
                                  Edit
                                </RowAction>
                                <RowAction
                                  variant="danger"
                                  icon={<RejectIcon />}
                                  onClick={() =>
                                    setCorrection({ mode: 'receipt-delete', invoice, receipt: payment })
                                  }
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
                    );
                  })}
                  {filtered.length === 0 && (
                    <tr>
                      <td colSpan={7} className="px-4 py-12 text-center text-slate-400">
                        {tenantPayments.length === 0
                          ? 'No receipts recorded yet.'
                          : 'No receipts match the current search or filters.'}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <TablePagination
              page={pagination.page}
              pageSize={pagination.pageSize}
              total={filtered.length}
              onPageChange={pagination.setPage}
              onPageSizeChange={pagination.setPageSize}
            />
          </div>
        </div>

        <aside className="space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#131924]">
            <h3 className="flex items-center gap-1.5 text-xs font-black uppercase tracking-wide text-slate-500 dark:text-slate-400">
              <CreditCard className="h-3.5 w-3.5 text-[#2589FF]" /> Channel mix
            </h3>
            <div className="mt-3 space-y-3">
              {byChannel.map(([method, stats]) => (
                <div key={method}>
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="truncate font-bold text-slate-700 dark:text-slate-200">
                      {PAYMENT_LABELS[method]}
                    </span>
                    <span className="shrink-0 font-mono text-[10px] font-bold text-slate-500 dark:text-slate-400">
                      {money(currency, stats.value)}
                    </span>
                  </div>
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                    <div
                      className="h-full rounded-full bg-[#2589FF]"
                      style={{ width: `${Math.max(6, (stats.value / maxChannel) * 100)}%` }}
                    />
                  </div>
                  <div className="mt-0.5 text-[9px] text-slate-400">
                    {stats.count} receipt{stats.count === 1 ? '' : 's'}
                  </div>
                </div>
              ))}
              {byChannel.length === 0 && (
                <p className="text-[11px] text-slate-400">Channel mix appears after the first receipt.</p>
              )}
            </div>
          </div>

          <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4 dark:border-emerald-900 dark:bg-emerald-950/30">
            <div className="flex items-start gap-2">
              <BadgeCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-300" />
              <div>
                <div className="text-[11px] font-black text-emerald-900 dark:text-emerald-100">
                  Every receipt is verifiable
                </div>
                <p className="mt-0.5 text-[10px] font-medium leading-relaxed text-emerald-800/80 dark:text-emerald-200/80">
                  Receipts carry a secure QR code that resolves to the facility verification page. Amount,
                  status and document number are confirmed against the posted ledger.
                </p>
              </div>
            </div>
          </div>
        </aside>
      </div>

      {receiptModal && (
        <FinancialDocumentPrintModal
          type="receipt"
          tenant={currentTenant}
          invoice={receiptModal.invoice}
          receipt={receiptModal.receipt}
          patient={patients.find((patient) => patient.id === receiptModal.invoice.patientId)}
          onClose={() => setReceiptModal(null)}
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
};

const RejectIcon = () => (
  <svg
    viewBox="0 0 24 24"
    className="h-3 w-3"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
  >
    <path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6" />
    <path d="M10 11v6M14 11v6" />
  </svg>
);

export default ReceiptsLedgerView;
