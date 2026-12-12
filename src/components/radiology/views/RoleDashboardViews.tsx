import React, { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Banknote,
  CalendarCheck2,
  ClipboardList,
  CreditCard,
  FileCheck2,
  FileText,
  MonitorPlay,
  Plus,
  Receipt,
  ScanLine,
  ShieldCheck,
  UserPlus,
  Users,
  Wallet
} from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { isStudyAssignedToClinician, useRadiology } from '../../../context/RadiologyContext';
import { invoiceCreatedByUser } from '../../../utils/invoiceOwnership';

const money = (currency: string, value: number) =>
  `${currency} ${Number(value || 0).toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })}`;

const dayKey = (value?: string | null) => (value ? value.slice(0, 10) : '');
const shortDate = (value: string) =>
  new Date(`${value}T00:00:00`).toLocaleDateString(undefined, {
    weekday: 'short'
  });

const lastDays = (count: number) => {
  const days: string[] = [];
  const base = new Date();
  for (let offset = count - 1; offset >= 0; offset -= 1) {
    const day = new Date(base);
    day.setDate(base.getDate() - offset);
    days.push(day.toISOString().slice(0, 10));
  }
  return days;
};

const greeting = () => {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
};

const StatusPill: React.FC<{ status: string }> = ({ status }) => {
  const tone =
    status === 'verified' || status === 'paid'
      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
      : status === 'reported' || status === 'partial' || status === 'acquired'
      ? 'bg-sky-50 text-sky-700 border-sky-200'
      : status === 'scheduled' || status === 'unpaid' || status === 'checked_in'
      ? 'bg-amber-50 text-amber-700 border-amber-200'
      : 'bg-slate-50 text-slate-600 border-slate-200';
  return (
    <span className={`inline-flex rounded-full border px-2 py-0.5 text-[9px] font-bold capitalize ${tone}`}>
      {status.replace(/_/g, ' ')}
    </span>
  );
};

const ActionButton: React.FC<{
  label: string;
  icon: React.ReactNode;
  onClick: () => void;
  tone?: 'orange' | 'indigo' | 'white';
}> = ({ label, icon, onClick, tone = 'white' }) => (
  <button
    type="button"
    onClick={onClick}
    className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition-colors ${
      tone === 'orange'
        ? 'bg-[#F97316] text-white hover:bg-[#EA580C]'
        : tone === 'indigo'
        ? 'bg-[#6366F1] text-white hover:bg-[#4F46E5]'
        : 'border border-slate-200 bg-white text-slate-700 hover:border-slate-300'
    }`}
  >
    {icon}
    {label}
  </button>
);

export const ReceptionDashboardView: React.FC = () => {
  const {
    currentTenant,
    authenticatedUser,
    currentUser,
    patients,
    invoices,
    radiologyOrders,
    labOrders
  } = useApp();
  const { setActiveMenu } = useRadiology();
  const activeUser = authenticatedUser || currentUser;
  const currency = currentTenant.currency || 'GHS';
  const today = new Date().toISOString().slice(0, 10);
  const firstName = (activeUser.name || 'there').split(' ')[0];

  const tenantPatients = useMemo(
    () => patients.filter((patient) => patient.tenantId === currentTenant.id),
    [patients, currentTenant.id]
  );
  const tenantInvoices = useMemo(
    () => invoices.filter((invoice) => invoice.tenantId === currentTenant.id),
    [invoices, currentTenant.id]
  );
  // Receptionists only work with the invoices they issued themselves.
  const ownInvoices = useMemo(
    () => tenantInvoices.filter((invoice) => invoiceCreatedByUser(invoice, activeUser.id)),
    [tenantInvoices, activeUser.id]
  );
  const [invoiceFrom, setInvoiceFrom] = useState('');
  const [invoiceTo, setInvoiceTo] = useState('');
  const filteredOwnInvoices = useMemo(() => {
    const fromMs = invoiceFrom ? new Date(`${invoiceFrom}T00:00:00`).getTime() : null;
    const toMs = invoiceTo ? new Date(`${invoiceTo}T23:59:59.999`).getTime() : null;
    return ownInvoices
      .filter((invoice) => {
        const createdMs = new Date(invoice.createdAt).getTime();
        return (
          (fromMs === null || createdMs >= fromMs) &&
          (toMs === null || createdMs <= toMs)
        );
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [ownInvoices, invoiceFrom, invoiceTo]);

  const applyInvoicePreset = (days: number) => {
    if (days < 0) {
      setInvoiceFrom('');
      setInvoiceTo('');
      return;
    }
    const end = new Date();
    const start = new Date();
    if (days > 0) start.setDate(start.getDate() - (days - 1));
    setInvoiceFrom(start.toISOString().slice(0, 10));
    setInvoiceTo(end.toISOString().slice(0, 10));
  };
  const tenantOrders = useMemo(
    () => radiologyOrders.filter((order) => order.tenantId === currentTenant.id),
    [radiologyOrders, currentTenant.id]
  );
  const tenantLabOrders = useMemo(
    () => labOrders.filter((order) => order.tenantId === currentTenant.id),
    [labOrders, currentTenant.id]
  );

  const todayPayments = ownInvoices.flatMap((invoice) =>
    (invoice.payments || [])
      .filter((payment) => dayKey(payment.paidAt) === today)
      .map((payment) => ({ ...payment, patientName: invoice.patientName, invoiceNumber: invoice.invoiceNumber }))
  );
  const collectedToday = todayPayments.reduce((sum, payment) => sum + Number(payment.amount || 0), 0);
  const billedToday = ownInvoices
    .filter((invoice) => dayKey(invoice.createdAt) === today)
    .reduce((sum, invoice) => sum + Number(invoice.total || 0), 0);
  const outstanding = ownInvoices
    .filter((invoice) => invoice.status !== 'paid')
    .reduce((sum, invoice) => sum + Number(invoice.balance || 0), 0);
  const invoicesToday = ownInvoices.filter((invoice) => dayKey(invoice.createdAt) === today);
  const unpaidInvoicesToday = invoicesToday.filter((invoice) => Number(invoice.balance || 0) > 0).length;
  const todayRegistrations = tenantPatients.filter((patient) => dayKey(patient.createdAt) === today).length;
  const openRequests =
    tenantOrders.filter((order) => order.status === 'scheduled' || order.status === 'checked_in').length +
    tenantLabOrders.filter((order) => order.status !== 'verified' && order.status !== 'delivered' && order.status !== 'cancelled').length;

  const methodTotals = useMemo(() => {
    const totals = new Map<string, number>();
    for (const payment of todayPayments) {
      totals.set(payment.method, (totals.get(payment.method) || 0) + Number(payment.amount || 0));
    }
    return Array.from(totals.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4);
  }, [todayPayments]);

  const days = useMemo(() => lastDays(7), []);
  const chart = days.map((day) => ({
    day,
    collected: ownInvoices
      .flatMap((invoice) => invoice.payments || [])
      .filter((payment) => dayKey(payment.paidAt) === day)
      .reduce((sum, payment) => sum + Number(payment.amount || 0), 0),
    billed: ownInvoices
      .filter((invoice) => dayKey(invoice.createdAt) === day)
      .reduce((sum, invoice) => sum + Number(invoice.total || 0), 0)
  }));
  const chartMax = Math.max(1, ...chart.flatMap((entry) => [entry.collected, entry.billed]));

  const recent = useMemo(() => {
    const rows: Array<{
      id: string;
      title: string;
      subtitle: string;
      meta: string;
      amount?: number;
      status: string;
      timestamp: string;
      icon: React.ReactNode;
    }> = [];
    for (const invoice of ownInvoices.slice(0, 6)) {
      rows.push({
        id: `inv-${invoice.id}`,
        title: invoice.invoiceNumber,
        subtitle: invoice.patientName,
        meta: `${invoice.items.length} item(s)`,
        amount: invoice.total,
        status: invoice.status,
        timestamp: invoice.createdAt,
        icon: <Receipt className="h-3.5 w-3.5" />
      });
    }
    for (const patient of tenantPatients.slice(0, 4)) {
      rows.push({
        id: `pat-${patient.id}`,
        title: `${patient.firstName} ${patient.lastName}`.trim(),
        subtitle: patient.mrn,
        meta: patient.phone,
        status: 'registered',
        timestamp: patient.createdAt,
        icon: <UserPlus className="h-3.5 w-3.5" />
      });
    }
    for (const order of tenantOrders.slice(0, 4)) {
      rows.push({
        id: `rad-${order.id}`,
        title: order.examName,
        subtitle: order.accessionNumber,
        meta: order.modality,
        status: order.status,
        timestamp: order.createdAt || order.scheduledDate,
        icon: <ScanLine className="h-3.5 w-3.5" />
      });
    }
    return rows.sort((a, b) => b.timestamp.localeCompare(a.timestamp)).slice(0, 8);
  }, [ownInvoices, tenantPatients, tenantOrders]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#F97316]">
            {new Date().toLocaleDateString(undefined, {
              weekday: 'long',
              day: 'numeric',
              month: 'long',
              year: 'numeric'
            })}
          </div>
          <h1 className="mt-1 text-2xl font-black tracking-tight text-slate-900 sm:text-3xl">
            {greeting()}, {firstName}
          </h1>
          <p className="mt-1 text-xs font-medium text-slate-500">
            Stay on top of registrations, billing and today&apos;s imaging requests.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <ActionButton
            label="New patient"
            icon={<UserPlus className="h-3.5 w-3.5" />}
            onClick={() => setActiveMenu('rec_register')}
            tone="orange"
          />
          <ActionButton
            label="New service request"
            icon={<Plus className="h-3.5 w-3.5" />}
            onClick={() => setActiveMenu('rec_requests')}
          />
          <ActionButton
            label="My invoices"
            icon={<Receipt className="h-3.5 w-3.5" />}
            onClick={() => setActiveMenu('rec_invoices')}
          />
        </div>
      </div>

      <div className="flex w-fit flex-wrap items-center gap-1 rounded-2xl border border-orange-100 bg-white p-1.5">
        {[
          { label: 'Overview', menu: 'rec_dashboard' as const, active: true },
          { label: 'Registration', menu: 'rec_register' as const },
          { label: 'Service requests', menu: 'rec_requests' as const },
          { label: 'Appointments', menu: 'rec_appointments' as const },
          { label: 'My invoices', menu: 'rec_invoices' as const }
        ].map((tab) => (
          <button
            key={tab.label}
            type="button"
            onClick={() => setActiveMenu(tab.menu)}
            className={`rounded-xl px-3 py-1.5 text-[11px] font-bold transition-colors ${
              tab.active
                ? 'bg-[#1F2937] text-white shadow-sm'
                : 'text-slate-600 hover:bg-orange-50 hover:text-[#EA580C]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[1.15fr_1fr]">
        <div className="rounded-3xl bg-gradient-to-br from-[#F97316] via-[#F97316] to-[#EA580C] p-5 text-white shadow-[0_18px_40px_-24px_rgba(249,115,22,0.8)]">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-[10px] font-bold uppercase tracking-[0.18em] text-orange-100">
                Collected today
              </div>
              <div className="mt-2 font-mono text-3xl font-black tracking-tight">
                {money(currency, collectedToday)}
              </div>
              <div className="mt-1 text-[11px] font-medium text-orange-100">
                {todayPayments.length} receipt(s) · billed {money(currency, billedToday)}
                {unpaidInvoicesToday > 0 ? ` · ${unpaidInvoicesToday} invoice(s) awaiting payment` : ''}
              </div>
            </div>
            <span className="rounded-2xl bg-white/15 p-2.5">
              <Wallet className="h-5 w-5" />
            </span>
          </div>
          <div className="mt-5 grid grid-cols-2 gap-2">
            {methodTotals.length === 0 ? (
              <div className="col-span-2 rounded-2xl border border-white/20 bg-white/10 px-3 py-2 text-[11px] text-orange-50">
                No payments collected yet today.
              </div>
            ) : (
              methodTotals.map(([method, amount]) => (
                <div key={method} className="rounded-2xl border border-white/20 bg-white/10 px-3 py-2">
                  <div className="text-[9px] font-bold uppercase tracking-wide text-orange-100">
                    {method.replace(/_/g, ' ')}
                  </div>
                  <div className="mt-0.5 font-mono text-xs font-bold">{money(currency, amount)}</div>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4">
          {[
            { label: 'Outstanding', value: money(currency, outstanding), hint: 'Unpaid balances', icon: CreditCard, tone: 'bg-rose-50 text-rose-600' },
            { label: 'Registered patients', value: tenantPatients.length.toLocaleString(), hint: `${todayRegistrations} today`, icon: Users, tone: 'bg-sky-50 text-sky-600' },
            { label: 'Open requests', value: openRequests, hint: 'Imaging + laboratory', icon: ClipboardList, tone: 'bg-amber-50 text-amber-600' },
            { label: 'Invoices today', value: invoicesToday.length, hint: `${invoicesToday.length - unpaidInvoicesToday} paid · ${unpaidInvoicesToday} awaiting payment`, icon: Receipt, tone: 'bg-orange-50 text-[#EA580C]' }
          ].map((card) => {
            const Icon = card.icon;
            return (
              <div key={card.label} className="rounded-2xl border border-orange-100 bg-white p-4 shadow-[0_2px_12px_-6px_rgba(15,23,42,0.8)]">
                <div className={`flex h-8 w-8 items-center justify-center rounded-xl ${card.tone}`}>
                  <Icon className="h-4 w-4" />
                </div>
                <div className="mt-3 text-[10px] font-bold uppercase tracking-wide text-slate-400">
                  {card.label}
                </div>
                <div className="mt-0.5 font-mono text-lg font-black text-slate-900">{card.value}</div>
                <div className="mt-0.5 text-[10px] font-medium text-slate-400">{card.hint}</div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[1.2fr_0.8fr]">
        <div className="rounded-2xl border border-orange-100 bg-white p-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Collections &amp; billing</h3>
              <p className="text-[10px] font-medium text-slate-400">Last 7 days</p>
            </div>
            <div className="flex items-center gap-3 text-[9px] font-bold uppercase tracking-wide text-slate-500">
              <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-[#F97316]" /> Collected</span>
              <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-slate-800" /> Billed</span>
            </div>
          </div>
          <div className="mt-5 flex h-44 items-end gap-3 border-b border-slate-100 pb-2">
            {chart.map((entry) => (
              <div key={entry.day} className="flex h-full flex-1 items-end justify-center gap-1">
                <div
                  className="w-2.5 rounded-t-md bg-[#F97316]"
                  style={{ height: `${Math.max(4, (entry.collected / chartMax) * 100)}%` }}
                  title={money(currency, entry.collected)}
                />
                <div
                  className="w-2.5 rounded-t-md bg-slate-800"
                  style={{ height: `${Math.max(4, (entry.billed / chartMax) * 100)}%` }}
                  title={money(currency, entry.billed)}
                />
              </div>
            ))}
          </div>
          <div className="mt-2 grid grid-cols-7 gap-2 text-center text-[9px] font-semibold text-slate-400">
            {chart.map((entry) => (
              <span key={entry.day}>{shortDate(entry.day)}</span>
            ))}
          </div>
        </div>

        <div className="rounded-2xl border border-orange-100 bg-white p-4">
          <h3 className="text-sm font-bold text-slate-900">Quick actions</h3>
          <p className="text-[10px] font-medium text-slate-400">Jump straight into today&apos;s work</p>
          <div className="mt-3 space-y-2">
            {[
              { label: 'Register a new patient', hint: 'Create the MRN and portal account', icon: UserPlus, menu: 'rec_register' as const },
              { label: 'Create service request', hint: 'Imaging or laboratory with eligibility', icon: ClipboardList, menu: 'rec_requests' as const },
              { label: 'Collect a payment', hint: 'Open your pending invoices and receipting', icon: Banknote, menu: 'cash_pending' as const },
              { label: 'Check in a patient', hint: 'Move arrivals to the modality queue', icon: CalendarCheck2, menu: 'rec_checkins' as const }
            ].map((action) => {
              const Icon = action.icon;
              return (
                <button
                  key={action.label}
                  type="button"
                  onClick={() => setActiveMenu(action.menu)}
                  className="flex w-full items-center gap-3 rounded-xl border border-slate-100 px-3 py-2 text-left hover:border-orange-200 hover:bg-orange-50/40"
                >
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-orange-50 text-[#EA580C]">
                    <Icon className="h-4 w-4" />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[11px] font-bold text-slate-800">{action.label}</span>
                    <span className="block truncate text-[10px] text-slate-400">{action.hint}</span>
                  </span>
                  <ArrowUpRight className="ml-auto h-3.5 w-3.5 shrink-0 text-slate-300" />
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-orange-100 bg-white">
        <div className="flex flex-col gap-3 border-b border-slate-100 px-4 py-3 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <h3 className="text-sm font-bold text-slate-900">My invoices</h3>
            <p className="text-[10px] font-medium text-slate-400">
              {filteredOwnInvoices.length} of {ownInvoices.length} invoice(s) you created
            </p>
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <label className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wide text-slate-500">
              From
              <input
                type="date"
                value={invoiceFrom}
                max={invoiceTo || undefined}
                onChange={(event) => setInvoiceFrom(event.target.value)}
                aria-label="My invoice date from"
                className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-[11px] font-semibold text-slate-700 focus:border-[#F97316] focus:outline-none"
              />
            </label>
            <label className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wide text-slate-500">
              To
              <input
                type="date"
                value={invoiceTo}
                min={invoiceFrom || undefined}
                onChange={(event) => setInvoiceTo(event.target.value)}
                aria-label="My invoice date to"
                className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-[11px] font-semibold text-slate-700 focus:border-[#F97316] focus:outline-none"
              />
            </label>
            <div className="flex items-center gap-1">
              {[
                { label: 'Today', days: 0 },
                { label: '7D', days: 7 },
                { label: '30D', days: 30 },
                { label: 'All', days: -1 }
              ].map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => applyInvoicePreset(preset.days)}
                  className="rounded-lg border border-slate-200 px-2 py-1.5 text-[10px] font-bold text-slate-600 hover:border-orange-200 hover:bg-orange-50 hover:text-[#EA580C]"
                >
                  {preset.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setActiveMenu('rec_invoices')}
              className="rounded-lg bg-[#F97316] px-2.5 py-1.5 text-[10px] font-bold text-white hover:bg-[#EA580C]"
            >
              Open all
            </button>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-xs">
            <thead className="bg-[#FFF8F1] text-[9px] font-bold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-2.5">Invoice</th>
                <th className="px-4 py-2.5">Patient</th>
                <th className="px-4 py-2.5">Invoice date</th>
                <th className="px-4 py-2.5 text-right">Total</th>
                <th className="px-4 py-2.5 text-right">Paid</th>
                <th className="px-4 py-2.5 text-right">Balance</th>
                <th className="px-4 py-2.5">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredOwnInvoices.slice(0, 8).map((invoice) => (
                <tr key={invoice.id} className="hover:bg-orange-50/30">
                  <td className="px-4 py-3 font-mono font-semibold text-slate-800">{invoice.invoiceNumber}</td>
                  <td className="px-4 py-3 font-semibold text-slate-900">{invoice.patientName}</td>
                  <td className="px-4 py-3 font-mono text-[10px] text-slate-500">
                    {new Date(invoice.createdAt).toLocaleDateString()}
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700">
                    {money(currency, invoice.total)}
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums text-emerald-700">
                    {money(currency, invoice.amountPaid)}
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums font-bold text-slate-900">
                    {money(currency, invoice.balance)}
                  </td>
                  <td className="px-4 py-3"><StatusPill status={invoice.status} /></td>
                </tr>
              ))}
              {filteredOwnInvoices.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-xs text-slate-400">
                    {ownInvoices.length === 0
                      ? 'Invoices you create will appear here.'
                      : 'No invoices match the selected dates.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-orange-100 bg-white">
        <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
          <h3 className="text-sm font-bold text-slate-900">Recent activity</h3>
          <button
            type="button"
            onClick={() => setActiveMenu('rec_requests')}
            className="text-[10px] font-bold text-[#EA580C] hover:underline"
          >
            View all
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-xs">
            <thead className="bg-[#FFF8F1] text-[9px] font-bold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-2.5">Activity</th>
                <th className="px-4 py-2.5">Amount / Detail</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5">Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {recent.map((row) => (
                <tr key={row.id} className="hover:bg-orange-50/30">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2.5">
                      <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-slate-50 text-slate-500">
                        {row.icon}
                      </span>
                      <div className="min-w-0">
                        <div className="truncate font-semibold text-slate-800">{row.title}</div>
                        <div className="truncate text-[10px] text-slate-400">{row.subtitle}</div>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3 font-mono text-[11px] text-slate-600">
                    {row.amount !== undefined ? money(currency, row.amount) : row.meta}
                  </td>
                  <td className="px-4 py-3"><StatusPill status={row.status} /></td>
                  <td className="px-4 py-3 font-mono text-[10px] text-slate-400">
                    {new Date(row.timestamp).toLocaleString()}
                  </td>
                </tr>
              ))}
              {recent.length === 0 && (
                <tr>
                  <td colSpan={4} className="px-4 py-10 text-center text-xs text-slate-400">
                    Activity will appear as patients are registered and invoices are created.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export const ClinicalWorkspaceDashboardView: React.FC = () => {
  const {
    currentTenant,
    authenticatedUser,
    currentUser,
    patients,
    radiologyOrders
  } = useApp();
  const { activeRole, setActiveMenu } = useRadiology();
  const activeUser = authenticatedUser || currentUser;
  const firstName = (activeUser.name || 'there').split(' ')[0];
  const today = new Date().toISOString().slice(0, 10);

  const orders = useMemo(
    () => {
      const canSeeAll = ['super_admin', 'org_admin'].includes(activeUser.role);
      // Radiology acquisition staff still need the shared acquisition queue.
      // Every other clinical workspace (radiologists, sonographers, cardiology
      // and custom reporting roles) sees only studies assigned to them.
      const restrictToAssigned = !canSeeAll && activeRole !== 'radiographer';
      return radiologyOrders.filter(
        (order) =>
          order.tenantId === currentTenant.id &&
          (!restrictToAssigned || isStudyAssignedToClinician(order, activeUser))
      );
    },
    [radiologyOrders, currentTenant.id, activeRole, activeUser]
  );
  const awaiting = orders.filter((order) => order.status === 'acquired' || order.status === 'reported').length;
  const verified = orders.filter((order) => order.status === 'verified').length;
  const statOpen = orders.filter((order) => order.priority === 'stat' && order.status !== 'verified').length;
  const scheduledToday = orders.filter(
    (order) =>
      dayKey(order.scheduledDate) === today &&
      (order.status === 'scheduled' || order.status === 'checked_in')
  ).length;

  const worklistMenu =
    activeRole === 'radiographer'
      ? ('tech_worklist' as const)
      : activeRole === 'sono_technician'
      ? ('sono_worklist' as const)
      : ('rad_worklist' as const);
  const viewerMenu =
    activeRole === 'radiographer'
      ? ('tech_acquisition' as const)
      : ('rad_viewer' as const);
  const reportingMenu =
    activeRole === 'radiographer'
      ? ('tech_acquisition' as const)
      : ('rad_reporting' as const);

  const days = useMemo(() => lastDays(7), []);
  const chart = days.map((day) => ({
    day,
    studies: orders.filter((order) => dayKey(order.scheduledDate) === day).length,
    completed: orders.filter(
      (order) => dayKey(order.verifiedAt || order.reportedAt) === day && order.status === 'verified'
    ).length
  }));
  const chartMax = Math.max(1, ...chart.flatMap((entry) => [entry.studies, entry.completed]));

  const modalityMix = useMemo(() => {
    const groups = [
      { label: 'CT / MRI', count: orders.filter((order) => order.modality === 'CT' || order.modality === 'MR').length, color: '#6366F1' },
      { label: 'X-Ray / DR', count: orders.filter((order) => ['DX', 'DR', 'CR'].includes(order.modality)).length, color: '#A5B4FC' },
      { label: 'Ultrasound', count: orders.filter((order) => order.modality === 'US').length, color: '#C4B5FD' },
      { label: 'Other', count: orders.filter((order) => !['CT', 'MR', 'DX', 'DR', 'CR', 'US'].includes(order.modality)).length, color: '#DDD6FE' }
    ].filter((group) => group.count > 0);
    return groups;
  }, [orders]);
  const modalityTotal = Math.max(1, modalityMix.reduce((sum, group) => sum + group.count, 0));
  const donut = useMemo(() => {
    let cursor = 0;
    return modalityMix.map((group) => {
      const start = (cursor / modalityTotal) * 360;
      cursor += group.count;
      const end = (cursor / modalityTotal) * 360;
      return `${group.color} ${start}deg ${end}deg`;
    }).join(', ');
  }, [modalityMix, modalityTotal]);

  const recent = useMemo(
    () =>
      [...orders]
        .sort((a, b) => (b.createdAt || b.scheduledDate).localeCompare(a.createdAt || a.scheduledDate))
        .slice(0, 7),
    [orders]
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#6366F1]">
            {new Date().toLocaleDateString(undefined, {
              weekday: 'long',
              day: 'numeric',
              month: 'long',
              year: 'numeric'
            })}
          </div>
          <h1 className="mt-1 text-2xl font-black tracking-tight text-slate-900 sm:text-3xl">
            Hello, {firstName}
          </h1>
          <p className="mt-1 text-xs font-medium text-slate-500">
            Here is your clinical worklist and study flow for today.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <ActionButton
            label="Open worklist"
            icon={<ClipboardList className="h-3.5 w-3.5" />}
            onClick={() => setActiveMenu(worklistMenu)}
            tone="indigo"
          />
          <ActionButton
            label="Viewer"
            icon={<MonitorPlay className="h-3.5 w-3.5" />}
            onClick={() => setActiveMenu(viewerMenu)}
          />
          <ActionButton
            label="Reporting"
            icon={<FileText className="h-3.5 w-3.5" />}
            onClick={() => setActiveMenu(reportingMenu)}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
        {[
          { label: 'Total studies', value: orders.length, hint: `${scheduledToday} scheduled today`, icon: ScanLine, tone: 'bg-indigo-50 text-[#4F46E5]' },
          { label: 'Awaiting report', value: awaiting, hint: 'Acquired or reported', icon: ClipboardList, tone: 'bg-amber-50 text-amber-600' },
          { label: 'Verified reports', value: verified, hint: 'Signed and released', icon: FileCheck2, tone: 'bg-emerald-50 text-emerald-600' },
          { label: 'STAT queue', value: statOpen, hint: statOpen > 0 ? 'Needs prioritisation' : 'No open STAT', icon: ShieldCheck, tone: statOpen > 0 ? 'bg-rose-50 text-rose-600' : 'bg-slate-50 text-slate-500' }
        ].map((card) => {
          const Icon = card.icon;
          return (
            <div key={card.label} className="rounded-2xl border border-indigo-100 bg-white p-4 shadow-[0_2px_12px_-6px_rgba(15,23,42,0.8)]">
              <div className="flex items-start justify-between">
                <div className={`flex h-9 w-9 items-center justify-center rounded-xl ${card.tone}`}>
                  <Icon className="h-4 w-4" />
                </div>
                <ArrowUpRight className="h-3.5 w-3.5 text-slate-300" />
              </div>
              <div className="mt-3 text-[10px] font-bold uppercase tracking-wide text-slate-400">
                {card.label}
              </div>
              <div className="mt-0.5 font-mono text-2xl font-black text-slate-900">{card.value}</div>
              <div className="mt-0.5 text-[10px] font-medium text-slate-400">{card.hint}</div>
            </div>
          );
        })}
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[1.35fr_0.65fr]">
        <div className="rounded-2xl border border-indigo-100 bg-white p-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Study volume</h3>
              <p className="text-[10px] font-medium text-slate-400">Last 7 days</p>
            </div>
            <div className="flex items-center gap-3 text-[9px] font-bold uppercase tracking-wide text-slate-500">
              <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-[#6366F1]" /> Scheduled</span>
              <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-[#C7D2FE]" /> Completed</span>
            </div>
          </div>
          <div className="mt-5 flex h-48 items-end gap-3 border-b border-slate-100 pb-2">
            {chart.map((entry) => (
              <div key={entry.day} className="flex h-full flex-1 items-end justify-center gap-1">
                <div
                  className="w-3 rounded-t-md bg-[#6366F1]"
                  style={{ height: `${Math.max(4, (entry.studies / chartMax) * 100)}%` }}
                  title={`${entry.studies} scheduled`}
                />
                <div
                  className="w-3 rounded-t-md bg-[#C7D2FE]"
                  style={{ height: `${Math.max(4, (entry.completed / chartMax) * 100)}%` }}
                  title={`${entry.completed} completed`}
                />
              </div>
            ))}
          </div>
          <div className="mt-2 grid grid-cols-7 gap-2 text-center text-[9px] font-semibold text-slate-400">
            {chart.map((entry) => (
              <span key={entry.day}>{shortDate(entry.day)}</span>
            ))}
          </div>
        </div>

        <div className="rounded-2xl border border-indigo-100 bg-white p-4">
          <h3 className="text-sm font-bold text-slate-900">Modality mix</h3>
          <p className="text-[10px] font-medium text-slate-400">All studies</p>
          <div className="mt-4 flex items-center justify-center">
            <div
              className="relative flex h-32 w-32 items-center justify-center rounded-full"
              style={{ background: `conic-gradient(${donut || '#E5E7EB 0deg 360deg'})` }}
            >
              <div className="flex h-20 w-20 flex-col items-center justify-center rounded-full bg-white">
                <span className="font-mono text-lg font-black text-slate-900">{orders.length}</span>
                <span className="text-[8px] font-bold uppercase tracking-wide text-slate-400">studies</span>
              </div>
            </div>
          </div>
          <div className="mt-4 space-y-1.5">
            {modalityMix.map((group) => (
              <div key={group.label} className="flex items-center justify-between text-[10px]">
                <span className="inline-flex items-center gap-1.5 font-semibold text-slate-600">
                  <span className="h-2 w-2 rounded-full" style={{ backgroundColor: group.color }} />
                  {group.label}
                </span>
                <span className="font-mono font-bold text-slate-800">{group.count}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-indigo-100 bg-white">
        <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
          <h3 className="text-sm font-bold text-slate-900">Recent activity</h3>
          <button
            type="button"
            onClick={() => setActiveMenu(worklistMenu)}
            className="text-[10px] font-bold text-[#4F46E5] hover:underline"
          >
            Open worklist
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-xs">
            <thead className="bg-[#F5F3FF] text-[9px] font-bold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-2.5">Patient / study</th>
                <th className="px-4 py-2.5">Modality</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5">Scheduled</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {recent.map((order) => {
                const patient = patients.find((item) => item.id === order.patientId);
                return (
                  <tr key={order.id} className="hover:bg-indigo-50/30">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-800">
                        {patient ? `${patient.firstName} ${patient.lastName}`.trim() : order.patientId}
                      </div>
                      <div className="text-[10px] text-slate-400">
                        {order.examName} · {order.accessionNumber}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <span className="rounded-lg bg-indigo-50 px-2 py-0.5 font-mono text-[10px] font-bold text-[#4F46E5]">
                        {order.modality}
                      </span>
                    </td>
                    <td className="px-4 py-3"><StatusPill status={order.status} /></td>
                    <td className="px-4 py-3 font-mono text-[10px] text-slate-400">
                      {new Date(order.scheduledDate).toLocaleString()}
                    </td>
                  </tr>
                );
              })}
              {recent.length === 0 && (
                <tr>
                  <td colSpan={4} className="px-4 py-10 text-center text-xs text-slate-400">
                    No studies are available yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
