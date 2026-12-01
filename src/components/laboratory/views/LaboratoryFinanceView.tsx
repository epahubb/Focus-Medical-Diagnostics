import React, { useMemo, useState } from 'react';
import { Receipt, Wallet } from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { TableSummaryCards } from '../../common/TableSummaryCards';
import { TableToolbar } from '../../common/TableToolbar';
import { formatLabDate } from '../../../utils/laboratory';

interface Props {
  searchQuery?: string;
}

export const LaboratoryFinanceView: React.FC<Props> = ({ searchQuery = '' }) => {
  const { currentTenant, invoices, patients } = useApp();
  const [search, setSearch] = useState(searchQuery);
  const [statusFilter, setStatusFilter] = useState<'all' | 'unpaid' | 'partial' | 'paid'>('all');

  React.useEffect(() => {
    setSearch(searchQuery);
  }, [searchQuery]);

  const labInvoices = useMemo(() => {
    const term = search.trim().toLowerCase();
    return invoices
      .filter((invoice) => invoice.tenantId === currentTenant.id)
      .filter((invoice) => invoice.items.some((item) => item.module === 'lab'))
      .filter((invoice) => {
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
  }, [invoices, currentTenant.id, patients, search, statusFilter]);

  const stats = useMemo(() => {
    const total = labInvoices.reduce((sum, invoice) => sum + invoice.total, 0);
    const paid = labInvoices.reduce((sum, invoice) => sum + invoice.amountPaid, 0);
    const outstanding = labInvoices.reduce((sum, invoice) => sum + invoice.balance, 0);
    return { total, paid, outstanding, unpaid: labInvoices.filter((invoice) => invoice.status !== 'paid').length };
  }, [labInvoices]);

  const currency = currentTenant.currency;

  return (
    <div className="space-y-5">
      <div>
        <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
          <Receipt className="h-5 w-5 text-teal-700" /> Laboratory Billing
        </h2>
        <p className="text-xs text-slate-500">
          Laboratory invoices are generated automatically with each requisition and share the facility payment ledger.
        </p>
      </div>

      <TableSummaryCards
        cards={[
          { label: 'Laboratory billed', value: `${currency} ${stats.total.toFixed(2)}`, hint: 'All matching invoices', tone: 'brand' },
          { label: 'Collected', value: `${currency} ${stats.paid.toFixed(2)}`, hint: 'Payments received', tone: 'success' },
          { label: 'Outstanding', value: `${currency} ${stats.outstanding.toFixed(2)}`, hint: 'Balance due', tone: stats.outstanding ? 'warning' : 'neutral' },
          { label: 'Unpaid invoices', value: stats.unpaid, hint: 'Awaiting settlement', tone: stats.unpaid ? 'danger' : 'success' }
        ]}
      />

      <TableToolbar
        search={search}
        onSearchChange={setSearch}
        placeholder="Search invoice, patient, MRN or test…"
        resultCount={labInvoices.length}
        resultLabel="invoice"
        onClear={() => {
          setSearch('');
          setStatusFilter('all');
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
                <th className="px-4 py-3">Laboratory items</th>
                <th className="px-4 py-3">Total</th>
                <th className="px-4 py-3">Paid</th>
                <th className="px-4 py-3">Balance</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Created</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {labInvoices.map((invoice) => {
                const labItems = invoice.items.filter((item) => item.module === 'lab');
                return (
                  <tr key={invoice.id} className="hover:bg-slate-50/60">
                    <td className="px-4 py-3 font-mono text-[11px] font-bold text-slate-800">{invoice.invoiceNumber}</td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-700">{invoice.patientName}</div>
                      <div className="text-[10px] text-slate-400">{patients.find((item) => item.id === invoice.patientId)?.mrn}</div>
                    </td>
                    <td className="max-w-[300px] px-4 py-3">
                      {labItems.map((item) => (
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
                  </tr>
                );
              })}
              {labInvoices.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-4 py-12 text-center text-xs text-slate-400">
                    No laboratory invoices match the current filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="flex items-start gap-2 rounded-2xl border border-sky-200 bg-sky-50 p-3 text-[11px] font-semibold text-sky-800">
        <Wallet className="mt-0.5 h-4 w-4 shrink-0" />
        Payment collection and receipts are handled through the facility finance ledger so laboratory and imaging
        revenue remain reconciled in one place.
      </div>
    </div>
  );
};
