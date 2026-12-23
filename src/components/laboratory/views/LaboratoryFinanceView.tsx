import React, { useMemo, useState } from 'react';
import { Pencil, Receipt, Trash2, Wallet } from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { TableSummaryCards } from '../../common/TableSummaryCards';
import { TablePagination, useTablePagination } from '../../common/TablePagination';
import { TableToolbar } from '../../common/TableToolbar';
import { RowAction } from '../../common/RowAction';
import { FinanceCorrectionModal } from '../../common/FinanceCorrectionModal';
import { isWithinDateRange } from '../../../utils/dateRange';
import { formatLabDate } from '../../../utils/laboratory';

interface Props {
  searchQuery?: string;
}

export const LaboratoryFinanceView: React.FC<Props> = ({ searchQuery = '' }) => {
  const { currentTenant, invoices, patients, authenticatedUser, currentUser, refreshBootstrap } =
    useApp();
  const activeUser = authenticatedUser || currentUser;
  const canAdministerFinance = ['super_admin', 'org_admin'].includes(activeUser.role);
  const [search, setSearch] = useState(searchQuery);
  const [statusFilter, setStatusFilter] = useState<'all' | 'unpaid' | 'partial' | 'paid'>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [correction, setCorrection] = useState<{
    mode: 'invoice-edit' | 'invoice-delete' | 'receipt-edit' | 'receipt-delete';
    invoice: (typeof invoices)[number];
    receipt?: (typeof invoices)[number]['payments'][number];
  } | null>(null);

  React.useEffect(() => {
    // Finance and laboratory are separate portals but share the same invoice
    // ledger. Refresh invoices on entry so cross-portal payments are visible.
    void refreshBootstrap();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  React.useEffect(() => {
    setSearch(searchQuery);
  }, [searchQuery]);

  const diagnosticInvoices = useMemo(() => {
    const term = search.trim().toLowerCase();
    return invoices
      .filter((invoice) => invoice.tenantId === currentTenant.id)
      .filter((invoice) => {
        if (!isWithinDateRange(invoice.createdAt, dateFrom, dateTo)) return false;
        if (statusFilter !== 'all' && invoice.status !== statusFilter) return false;
        if (!term) return true;
        const patient = patients.find((item) => item.id === invoice.patientId);
        return [
          invoice.invoiceNumber,
          invoice.patientName,
          patient?.mrn || '',
          ...invoice.items.map((item) => item.description)
        ]
          .join(' ')
          .toLowerCase()
          .includes(term);
      })
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }, [invoices, currentTenant.id, patients, search, statusFilter, dateFrom, dateTo]);

  const stats = useMemo(() => {
    const total = diagnosticInvoices.reduce((sum, invoice) => sum + invoice.total, 0);
    const paid = diagnosticInvoices.reduce((sum, invoice) => sum + invoice.amountPaid, 0);
    const outstanding = diagnosticInvoices.reduce((sum, invoice) => sum + invoice.balance, 0);
    return { total, paid, outstanding, unpaid: diagnosticInvoices.filter((invoice) => invoice.status !== 'paid').length };
  }, [diagnosticInvoices]);

  const diagnosticPayments = useMemo(
    () =>
      diagnosticInvoices
        .flatMap((invoice) =>
          (invoice.payments || []).map((payment) => ({
            payment,
            invoice
          }))
        )
        .sort((a, b) => new Date(b.payment.paidAt).getTime() - new Date(a.payment.paidAt).getTime()),
    [diagnosticInvoices]
  );

  const invoicePagination = useTablePagination(diagnosticInvoices, 10);
  const paymentPagination = useTablePagination(diagnosticPayments, 10);

  const currency = currentTenant.currency;

  return (
    <div className="space-y-5">
      <div>
        <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
          <Receipt className="h-5 w-5 text-teal-700" /> Billing &amp; Payments
        </h2>
        <p className="text-xs text-slate-500">
          Laboratory, imaging and pharmacy invoices share one facility ledger. Collect outstanding
          balances from the pending payments queue.
        </p>
      </div>

      <TableSummaryCards
        cards={[
          { label: 'Total billed', value: `${currency} ${stats.total.toFixed(2)}`, hint: 'All diagnostic and pharmacy invoices', tone: 'brand' },
          { label: 'Collected', value: `${currency} ${stats.paid.toFixed(2)}`, hint: 'Payments received', tone: 'success' },
          { label: 'Outstanding', value: `${currency} ${stats.outstanding.toFixed(2)}`, hint: 'Balance due', tone: stats.outstanding ? 'warning' : 'neutral' },
          { label: 'Unsettled invoices', value: stats.unpaid, hint: 'Unpaid or partially paid', tone: stats.unpaid ? 'danger' : 'success' }
        ]}
      />

      <TableToolbar
        search={search}
        onSearchChange={setSearch}
        placeholder="Search invoice, patient, MRN or service…"
        resultCount={diagnosticInvoices.length}
        resultLabel="invoice"
        dateFrom={dateFrom}
        dateTo={dateTo}
        dateLabel="Filter invoices by date"
        onDateFromChange={setDateFrom}
        onDateToChange={setDateTo}
        onClear={() => {
          setSearch('');
          setStatusFilter('all');
          setDateFrom('');
          setDateTo('');
        }}
        filters={[
          {
            key: 'status',
            label: 'Filter by payment status',
            value: statusFilter,
            onChange: (value) => setStatusFilter(value as typeof statusFilter),
            options: [
              { value: 'all', label: 'All statuses' },
              { value: 'unpaid', label: 'Unpaid' },
              { value: 'partial', label: 'Partially paid' },
              { value: 'paid', label: 'Paid' }
            ]
          }
        ]}
      />

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-[10px] font-bold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Invoice</th>
                <th className="px-4 py-3">Patient</th>
                <th className="px-4 py-3">Services</th>
                <th className="px-4 py-3">Total</th>
                <th className="px-4 py-3">Paid</th>
                <th className="px-4 py-3">Balance</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Created</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {invoicePagination.paged.map((invoice) => {
                const services = invoice.items;
                return (
                  <tr key={invoice.id} className="hover:bg-slate-50/60">
                    <td className="px-4 py-3 font-mono text-[11px] font-bold text-slate-800">{invoice.invoiceNumber}</td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-700">{invoice.patientName}</div>
                      <div className="text-[10px] text-slate-400">{patients.find((item) => item.id === invoice.patientId)?.mrn}</div>
                    </td>
                    <td className="max-w-[300px] px-4 py-3">
                      {services.map((item) => (
                        <div key={item.id} className="truncate text-slate-600">
                          {item.description}
                        </div>
                      ))}
                    </td>
                    <td className="px-4 py-3 font-mono font-semibold text-slate-800">{currency} {invoice.total.toFixed(2)}</td>
                    <td className="px-4 py-3 font-mono text-emerald-700">{currency} {invoice.amountPaid.toFixed(2)}</td>
                    <td className="px-4 py-3 font-mono text-amber-700">{currency} {invoice.balance.toFixed(2)}</td>
                    <td className="px-4 py-3">
                      <span className={`inline-flex rounded-full border px-2 py-0.5 text-[9px] font-bold ${invoice.status === 'paid' ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : invoice.status === 'partial' ? 'border-amber-200 bg-amber-50 text-amber-800' : 'border-rose-200 bg-rose-50 text-rose-700'}`}>
                        {invoice.status === 'paid' ? 'Paid' : invoice.status === 'partial' ? 'Partial' : 'Unpaid'}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-mono text-[10px] text-slate-500">{formatLabDate(invoice.createdAt)}</td>
                    <td className="px-4 py-3 text-right">
                      {canAdministerFinance ? (
                        <div className="flex flex-wrap items-center justify-end gap-1.5">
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
                        </div>
                      ) : (
                        <span className="text-[10px] font-semibold text-slate-400">View only</span>
                      )}
                    </td>
                  </tr>
                );
              })}
              {diagnosticInvoices.length === 0 && (
                <tr>
                  <td colSpan={9} className="px-4 py-12 text-center text-xs text-slate-400">
                    No invoices match the current filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <TablePagination
          page={invoicePagination.page}
          pageSize={invoicePagination.pageSize}
          total={diagnosticInvoices.length}
          onPageChange={invoicePagination.setPage}
          onPageSizeChange={invoicePagination.setPageSize}
        />
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <div className="border-b border-slate-100 px-4 py-3">
          <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <Receipt className="h-4 w-4 text-teal-700" /> Payment receipts
          </h3>
          <p className="mt-0.5 text-[11px] text-slate-500">
            Receipts attached to facility invoices. Administrators may correct or delete a receipt with a
            documented reason.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-[10px] font-bold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Receipt</th>
                <th className="px-4 py-3">Patient / Invoice</th>
                <th className="px-4 py-3">Method</th>
                <th className="px-4 py-3 text-right">Amount</th>
                <th className="px-4 py-3">Paid</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {paymentPagination.paged.map(({ payment, invoice }) => (
                <tr key={payment.id} className="hover:bg-slate-50/60">
                  <td className="px-4 py-3 font-mono text-[11px] font-bold text-slate-800">
                    {payment.receiptNumber}
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-semibold text-slate-700">{invoice.patientName}</div>
                    <div className="font-mono text-[10px] text-slate-400">{invoice.invoiceNumber}</div>
                  </td>
                  <td className="px-4 py-3 capitalize text-slate-600">
                    {payment.method.replace(/_/g, ' ')}
                  </td>
                  <td className="px-4 py-3 text-right font-mono font-semibold text-emerald-700">
                    {currency} {payment.amount.toFixed(2)}
                  </td>
                  <td className="px-4 py-3 font-mono text-[10px] text-slate-500">
                    {formatLabDate(payment.paidAt)}
                  </td>
                  <td className="px-4 py-3 text-right">
                    {canAdministerFinance ? (
                      <div className="flex flex-wrap items-center justify-end gap-1.5">
                        <RowAction
                          variant="secondary"
                          icon={<Pencil className="h-3 w-3" />}
                          onClick={() =>
                            setCorrection({ mode: 'receipt-edit', invoice, receipt: payment })
                          }
                        >
                          Edit
                        </RowAction>
                        <RowAction
                          variant="danger"
                          icon={<Trash2 className="h-3 w-3" />}
                          onClick={() =>
                            setCorrection({ mode: 'receipt-delete', invoice, receipt: payment })
                          }
                        >
                          Delete
                        </RowAction>
                      </div>
                    ) : (
                      <span className="text-[10px] font-semibold text-slate-400">View only</span>
                    )}
                  </td>
                </tr>
              ))}
              {diagnosticPayments.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-xs text-slate-400">
                    No receipts recorded yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <TablePagination
          page={paymentPagination.page}
          pageSize={paymentPagination.pageSize}
          total={diagnosticPayments.length}
          onPageChange={paymentPagination.setPage}
          onPageSizeChange={paymentPagination.setPageSize}
        />
      </div>

      <div className="flex items-start gap-2 rounded-2xl border border-sky-200 bg-sky-50 p-3 text-[11px] font-semibold text-sky-800">
        <Wallet className="mt-0.5 h-4 w-4 shrink-0" />
        Payment collection and receipts are handled through the facility finance ledger so laboratory and imaging
        revenue remain reconciled in one place.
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
};
