import React, { useMemo, useState } from 'react';
import type { LucideIcon } from 'lucide-react';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  CalendarClock,
  CheckCircle2,
  ChevronRight,
  Clock,
  CreditCard,
  FilePlus2,
  FileText,
  LayoutDashboard,
  Moon,
  Receipt,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Sun,
  TrendingUp,
  UserPlus,
  Users,
  Wallet
} from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { useRadiology } from '../../../context/RadiologyContext';
import { formatCurrency } from '../../../utils/currency';
import type { RadiologyNavMenu } from '../../../types/radiology';

type QuickAction = {
  label: string;
  hint: string;
  icon: LucideIcon;
  menu: RadiologyNavMenu;
  dark?: boolean;
};

type KpiTone = 'blue' | 'amber' | 'emerald' | 'violet';

const TONE_CLASSES: Record<KpiTone, string> = {
  blue: 'bg-blue-50 text-blue-600 dark:bg-blue-950/40 dark:text-blue-300',
  amber: 'bg-amber-50 text-amber-600 dark:bg-amber-950/40 dark:text-amber-300',
  emerald: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-300',
  violet: 'bg-violet-50 text-violet-600 dark:bg-violet-950/40 dark:text-violet-300'
};

const initials = (firstName: string, lastName: string) =>
  `${firstName.charAt(0)}${lastName.charAt(0)}`.toUpperCase();

export const FacilityAdminDashboard: React.FC = () => {
  const {
    currentTenant,
    authenticatedUser,
    currentUser,
    patients,
    invoices,
    radiologyOrders,
    physicianReferrals,
    auditLogs,
    patientAppointments,
    theme,
    toggleTheme,
    refreshBootstrap
  } = useApp();
  const { setActiveMenu, pushToast } = useRadiology();
  const activeUser = authenticatedUser || currentUser;
  const [refreshing, setRefreshing] = useState(false);

  const tenantPatients = useMemo(
    () => patients.filter((patient) => patient.tenantId === currentTenant.id),
    [patients, currentTenant.id]
  );
  const tenantInvoices = useMemo(
    () => invoices.filter((invoice) => invoice.tenantId === currentTenant.id),
    [invoices, currentTenant.id]
  );
  const tenantOrders = useMemo(
    () => radiologyOrders.filter((order) => order.tenantId === currentTenant.id),
    [radiologyOrders, currentTenant.id]
  );
  const tenantReferrals = useMemo(
    () => physicianReferrals.filter((referral) => referral.tenantId === currentTenant.id),
    [physicianReferrals, currentTenant.id]
  );
  const tenantAudit = useMemo(
    () =>
      auditLogs
        .filter((log) => log.tenantId === currentTenant.id)
        .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()),
    [auditLogs, currentTenant.id]
  );
  const tenantAppointments = useMemo(
    () => patientAppointments.filter((appointment) => appointment.tenantId === currentTenant.id),
    [patientAppointments, currentTenant.id]
  );

  const todayKey = new Date().toISOString().slice(0, 10);
  const monthKey = todayKey.slice(0, 7);
  const currency = currentTenant.currency;

  const payments = useMemo(
    () => tenantInvoices.flatMap((invoice) => invoice.payments || []),
    [tenantInvoices]
  );
  const todayCollected = payments
    .filter((payment) => payment.paidAt.slice(0, 10) === todayKey)
    .reduce((sum, payment) => sum + Number(payment.amount || 0), 0);
  const monthCollected = payments
    .filter((payment) => payment.paidAt.slice(0, 7) === monthKey)
    .reduce((sum, payment) => sum + Number(payment.amount || 0), 0);
  const totalCollected = payments.reduce((sum, payment) => sum + Number(payment.amount || 0), 0);

  const pendingInvoices = tenantInvoices.filter((invoice) => invoice.balance > 0.01);
  const outstanding = pendingInvoices.reduce((sum, invoice) => sum + invoice.balance, 0);
  const newPatientsThisMonth = tenantPatients.filter((patient) =>
    patient.createdAt.startsWith(monthKey)
  ).length;
  const awaitingReports = tenantOrders.filter(
    (order) => order.status === 'acquired' || order.status === 'reported'
  ).length;
  const scheduledToday = tenantOrders.filter(
    (order) => order.scheduledDate.slice(0, 10) === todayKey && order.status !== 'verified'
  ).length;
  const pendingReferrals = tenantReferrals.filter((referral) => !referral.invoiceId).length;
  const todayAppointments = tenantAppointments
    .filter(
      (appointment) =>
        appointment.scheduledDate.slice(0, 10) === todayKey &&
        appointment.status !== 'cancelled'
    )
    .sort((a, b) => new Date(a.scheduledDate).getTime() - new Date(b.scheduledDate).getTime());

  const recentPatients = [...tenantPatients]
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, 5);
  const recentActivity = tenantAudit.slice(0, 6);

  const paidInvoices = tenantInvoices.filter((invoice) => invoice.status === 'paid');
  const partialInvoices = tenantInvoices.filter((invoice) => invoice.status === 'partial');
  const unpaidInvoices = tenantInvoices.filter((invoice) => invoice.status === 'unpaid');
  const paymentBuckets = [
    {
      label: 'Paid',
      count: paidInvoices.length,
      amount: paidInvoices.reduce((sum, invoice) => sum + invoice.amountPaid, 0),
      bar: 'bg-emerald-500',
      text: 'text-emerald-600 dark:text-emerald-300'
    },
    {
      label: 'Part paid',
      count: partialInvoices.length,
      amount: partialInvoices.reduce((sum, invoice) => sum + invoice.balance, 0),
      bar: 'bg-amber-500',
      text: 'text-amber-600 dark:text-amber-300'
    },
    {
      label: 'Unpaid',
      count: unpaidInvoices.length,
      amount: unpaidInvoices.reduce((sum, invoice) => sum + invoice.balance, 0),
      bar: 'bg-rose-500',
      text: 'text-rose-600 dark:text-rose-300'
    }
  ];
  const maxPaymentCount = Math.max(...paymentBuckets.map((bucket) => bucket.count), 1);

  const lastSevenDays = Array.from({ length: 7 }, (_, index) => {
    const date = new Date();
    date.setDate(date.getDate() - (6 - index));
    const key = date.toISOString().slice(0, 10);
    const amount = payments
      .filter((payment) => payment.paidAt.slice(0, 10) === key)
      .reduce((sum, payment) => sum + Number(payment.amount || 0), 0);
    return {
      key,
      label: date.toLocaleDateString(undefined, { weekday: 'short' }),
      amount
    };
  });
  const maxDayAmount = Math.max(...lastSevenDays.map((day) => day.amount), 1);
  const chartPoints = lastSevenDays
    .map((day, index) => {
      const x = lastSevenDays.length === 1 ? 0 : (index / (lastSevenDays.length - 1)) * 100;
      const y = 90 - (day.amount / maxDayAmount) * 72;
      return `${x},${y}`;
    })
    .join(' ');
  const chartArea = `0,100 ${chartPoints} 100,100`;

  const quickActions: QuickAction[] = [
    {
      label: 'New Service Request',
      hint: 'Imaging or laboratory',
      icon: FilePlus2,
      menu: 'rec_requests',
      dark: true
    },
    {
      label: 'Register Patient',
      hint: 'Add to the facility registry',
      icon: UserPlus,
      menu: 'rec_register'
    },
    {
      label: 'Create Invoice',
      hint: 'Price and bill a request',
      icon: Receipt,
      menu: 'fin_invoices'
    },
    {
      label: 'Referrals',
      hint: 'Review physician requests',
      icon: TrendingUp,
      menu: 'admin_referrals'
    },
    {
      label: 'Manage Users',
      hint: 'Staff access and roles',
      icon: Users,
      menu: 'admin_users'
    }
  ];

  const navigate = (menu: RadiologyNavMenu) => {
    if (menu === 'rec_requests') {
      try {
        sessionStorage.setItem('teapcare:open-service-request', '1');
      } catch {
        // Storage can be unavailable in hardened browser modes.
      }
      setActiveMenu(menu);
      window.setTimeout(() => window.dispatchEvent(new Event('teapcare:open-service-request')), 30);
      return;
    }
    setActiveMenu(menu);
  };

  const refresh = async () => {
    setRefreshing(true);
    await refreshBootstrap();
    setRefreshing(false);
    pushToast('success', 'Dashboard refreshed');
  };

  const actionIcon = (action: string) => {
    if (/delete|void|reverse|fail/i.test(action)) return AlertTriangle;
    if (/payment|receipt|invoice|commission/i.test(action)) return Receipt;
    if (/patient|register/i.test(action)) return UserPlus;
    if (/report|study|examination/i.test(action)) return FileText;
    if (/user|role|access|security/i.test(action)) return ShieldCheck;
    return Activity;
  };

  return (
    <div className="space-y-5">
      {/* Hero and quick actions */}
      <section className="relative overflow-hidden rounded-3xl border border-slate-200 bg-gradient-to-br from-blue-50 via-indigo-50 to-white p-5 shadow-sm dark:border-slate-800 dark:from-[#101B2D] dark:via-[#0F172A] dark:to-[#0B1220] sm:p-6">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-20 -top-24 h-64 w-64 rounded-full bg-blue-300/25 blur-3xl dark:bg-blue-700/10"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 left-1/3 h-56 w-56 rounded-full bg-indigo-300/20 blur-3xl dark:bg-indigo-700/10"
        />

        <div className="relative flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-blue-200 bg-white/80 px-2.5 py-1 text-[10px] font-black uppercase tracking-[0.14em] text-blue-700 dark:border-blue-800 dark:bg-blue-950/40 dark:text-blue-200">
              <Sparkles className="h-3 w-3" /> Facility overview
            </span>
            <h1 className="mt-3 text-2xl font-black tracking-tight text-slate-900 dark:text-white sm:text-3xl">
              Welcome back, {activeUser.name}
            </h1>
            <p className="mt-1 max-w-2xl text-xs font-medium leading-relaxed text-slate-600 dark:text-slate-300">
              Here is today&apos;s operational picture for <strong>{currentTenant.name}</strong>. Register patients,
              raise service requests, collect payments and keep the clinical queue moving.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void refresh()}
              disabled={refreshing}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-[11px] font-bold text-slate-700 shadow-sm transition-colors hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:bg-[#131924] dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            <button
              type="button"
              onClick={toggleTheme}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-[11px] font-bold text-slate-700 shadow-sm transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-[#131924] dark:text-slate-200 dark:hover:bg-slate-800"
            >
              {theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
              {theme === 'dark' ? 'Light view' : 'Dark view'}
            </button>
            <button
              type="button"
              onClick={() => navigate('admin_users')}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3 py-2 text-[11px] font-bold text-white shadow-sm transition-colors hover:bg-blue-700"
            >
              <Users className="h-3.5 w-3.5" /> Manage users
            </button>
          </div>
        </div>

        <div className="relative mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {quickActions.map((action) => {
            const Icon = action.icon;
            return (
              <button
                key={action.label}
                type="button"
                onClick={() => navigate(action.menu)}
                className={`group relative overflow-hidden rounded-2xl border p-4 text-left transition-all duration-150 hover:-translate-y-0.5 hover:shadow-lg ${
                  action.dark
                    ? 'border-slate-800 bg-slate-900 text-white shadow-lg dark:border-slate-700 dark:bg-[#1E293B]'
                    : 'border-slate-200 bg-white text-slate-900 shadow-sm dark:border-slate-800 dark:bg-[#131924] dark:text-white'
                }`}
              >
                <span
                  className={`inline-flex rounded-xl p-2 ${
                    action.dark
                      ? 'bg-white/10 text-white'
                      : 'bg-blue-50 text-blue-600 dark:bg-blue-950/40 dark:text-blue-300'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                </span>
                <div className="mt-3 flex items-start justify-between gap-2">
                  <div>
                    <div className="text-xs font-black">{action.label}</div>
                    <div
                      className={`mt-0.5 text-[10px] font-semibold ${
                        action.dark ? 'text-slate-300' : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {action.hint}
                    </div>
                  </div>
                  <ArrowUpRight
                    className={`h-4 w-4 shrink-0 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 ${
                      action.dark ? 'text-slate-300' : 'text-slate-400'
                    }`}
                  />
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* KPI cards */}
      <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          {
            label: 'Registered patients',
            value: tenantPatients.length.toLocaleString(),
            hint: `${newPatientsThisMonth} new this month`,
            icon: Users,
            tone: 'blue' as KpiTone
          },
          {
            label: 'Outstanding balance',
            value: formatCurrency(outstanding, currency),
            hint: `${pendingInvoices.length} invoice${pendingInvoices.length === 1 ? '' : 's'} awaiting payment`,
            icon: Receipt,
            tone: 'amber' as KpiTone
          },
          {
            label: 'Collected this month',
            value: formatCurrency(monthCollected, currency),
            hint: `${formatCurrency(todayCollected, currency)} received today`,
            icon: Wallet,
            tone: 'emerald' as KpiTone
          },
          {
            label: 'Awaiting reports',
            value: awaitingReports.toLocaleString(),
            hint: `${scheduledToday} appointment${scheduledToday === 1 ? '' : 's'} today`,
            icon: Activity,
            tone: 'violet' as KpiTone
          }
        ].map((kpi) => {
          const Icon = kpi.icon;
          return (
            <div
              key={kpi.label}
              className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-[#131924]"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[10px] font-black uppercase tracking-[0.12em] text-slate-400">
                    {kpi.label}
                  </div>
                  <div className="mt-1 truncate font-mono text-xl font-black tracking-tight text-slate-900 dark:text-white">
                    {kpi.value}
                  </div>
                  <div className="mt-1 text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                    {kpi.hint}
                  </div>
                </div>
                <span className={`shrink-0 rounded-xl p-2 ${TONE_CLASSES[kpi.tone]}`}>
                  <Icon className="h-4 w-4" />
                </span>
              </div>
            </div>
          );
        })}
      </section>

      {/* Main dashboard grid */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-8">
          {/* Revenue chart */}
          <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-[#131924]">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <h2 className="flex items-center gap-2 text-sm font-black text-slate-900 dark:text-white">
                  <TrendingUp className="h-4 w-4 text-blue-600" /> Revenue collection
                </h2>
                <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                  Payments received across the last seven days.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[10px] font-bold text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                  Last 7 days
                </span>
                <button
                  type="button"
                  onClick={() => navigate('admin_accounting')}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[10px] font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#131924] dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  Ledger <ArrowRight className="h-3 w-3" />
                </button>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="rounded-2xl bg-slate-50 p-3 dark:bg-slate-800/60">
                <div className="text-[9px] font-black uppercase tracking-wide text-slate-400">Collected</div>
                <div className="mt-1 font-mono text-base font-black text-slate-900 dark:text-white">
                  {formatCurrency(totalCollected, currency)}
                </div>
              </div>
              <div className="rounded-2xl bg-blue-50 p-3 dark:bg-blue-950/30">
                <div className="text-[9px] font-black uppercase tracking-wide text-blue-500">Today</div>
                <div className="mt-1 font-mono text-base font-black text-blue-700 dark:text-blue-200">
                  {formatCurrency(todayCollected, currency)}
                </div>
              </div>
              <div className="rounded-2xl bg-emerald-50 p-3 dark:bg-emerald-950/30">
                <div className="text-[9px] font-black uppercase tracking-wide text-emerald-600">This month</div>
                <div className="mt-1 font-mono text-base font-black text-emerald-700 dark:text-emerald-200">
                  {formatCurrency(monthCollected, currency)}
                </div>
              </div>
            </div>

            <div className="mt-4">
              <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="h-32 w-full">
                <defs>
                  <linearGradient id="facilityRevenueFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#2563EB" stopOpacity="0.22" />
                    <stop offset="100%" stopColor="#2563EB" stopOpacity="0.02" />
                  </linearGradient>
                </defs>
                <polygon points={chartArea} fill="url(#facilityRevenueFill)" />
                <polyline
                  points={chartPoints}
                  fill="none"
                  stroke="#2563EB"
                  strokeWidth="2"
                  vectorEffect="non-scaling-stroke"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              <div className="mt-2 flex justify-between text-[9px] font-bold text-slate-400">
                {lastSevenDays.map((day) => (
                  <span key={day.key}>{day.label}</span>
                ))}
              </div>
            </div>
          </div>

          {/* Recent patients */}
          <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-[#131924]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="flex items-center gap-2 text-sm font-black text-slate-900 dark:text-white">
                  <Users className="h-4 w-4 text-blue-600" /> Recent patients
                </h2>
                <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                  Latest registrations in this facility.
                </p>
              </div>
              <button
                type="button"
                onClick={() => navigate('rec_register')}
                className="inline-flex items-center gap-1 rounded-xl bg-blue-600 px-3 py-2 text-[10px] font-bold text-white hover:bg-blue-700"
              >
                <UserPlus className="h-3.5 w-3.5" /> Register patient
              </button>
            </div>

            <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
              {recentPatients.length === 0 ? (
                <div className="py-8 text-center text-xs font-medium text-slate-400">
                  No patients registered yet.
                </div>
              ) : (
                recentPatients.map((patient) => (
                  <div key={patient.id} className="flex items-center justify-between gap-3 py-2.5">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-[10px] font-black text-blue-700 dark:bg-blue-950/40 dark:text-blue-200">
                        {initials(patient.firstName, patient.lastName)}
                      </div>
                      <div className="min-w-0">
                        <div className="truncate text-xs font-bold text-slate-900 dark:text-white">
                          {patient.firstName} {patient.lastName}
                        </div>
                        <div className="truncate text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                          {patient.mrn} · {patient.phone}
                        </div>
                      </div>
                    </div>
                    <div className="shrink-0 text-right">
                      <div className="text-[10px] font-bold text-slate-500 dark:text-slate-400">
                        {new Date(patient.createdAt).toLocaleDateString()}
                      </div>
                      <div className="text-[9px] font-bold uppercase text-emerald-600 dark:text-emerald-300">
                        {patient.identityVerificationStatus || 'registered'}
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Today's schedule */}
          <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-[#131924]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="flex items-center gap-2 text-sm font-black text-slate-900 dark:text-white">
                  <CalendarClock className="h-4 w-4 text-blue-600" /> Today&apos;s schedule
                </h2>
                <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                  Appointments and imaging slots for today.
                </p>
              </div>
              <button
                type="button"
                onClick={() => navigate('rec_appointments')}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-[10px] font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#131924] dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Open appointments <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
              {todayAppointments.length === 0 ? (
                <div className="py-8 text-center text-xs font-medium text-slate-400">
                  No appointments booked for today.
                </div>
              ) : (
                todayAppointments.slice(0, 5).map((appointment) => (
                  <div key={appointment.id} className="flex items-center justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <div className="truncate text-xs font-bold text-slate-900 dark:text-white">
                        {appointment.patientName}
                      </div>
                      <div className="truncate text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                        {appointment.serviceName}
                      </div>
                    </div>
                    <div className="shrink-0 text-right">
                      <div className="font-mono text-[10px] font-bold text-slate-700 dark:text-slate-200">
                        {new Date(appointment.scheduledDate).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit'
                        })}
                      </div>
                      <div className="text-[9px] font-bold uppercase text-blue-600 dark:text-blue-300">
                        {appointment.status}
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        <div className="space-y-4 lg:col-span-4">
          {/* Activity feed */}
          <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-[#131924]">
            <div className="flex items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-sm font-black text-slate-900 dark:text-white">
                <Activity className="h-4 w-4 text-blue-600" /> Activity
              </h2>
              <button
                type="button"
                onClick={() => navigate('admin_report_logs')}
                className="text-[10px] font-bold text-blue-600 hover:text-blue-700 dark:text-blue-300"
              >
                View all
              </button>
            </div>
            <div className="mt-3 space-y-3">
              {recentActivity.length === 0 ? (
                <div className="py-6 text-center text-xs font-medium text-slate-400">
                  No recent activity.
                </div>
              ) : (
                recentActivity.map((log) => {
                  const Icon = actionIcon(log.action);
                  return (
                    <div key={log.id} className="flex items-start gap-2.5">
                      <span className="mt-0.5 rounded-lg bg-slate-100 p-1.5 text-slate-500 dark:bg-slate-800 dark:text-slate-300">
                        <Icon className="h-3.5 w-3.5" />
                      </span>
                      <div className="min-w-0">
                        <div className="truncate text-[11px] font-bold text-slate-800 dark:text-slate-100">
                          {log.action}
                        </div>
                        <div className="line-clamp-2 text-[10px] font-medium text-slate-500 dark:text-slate-400">
                          {log.details}
                        </div>
                        <div className="mt-0.5 text-[9px] font-semibold text-slate-400">
                          {new Date(log.timestamp).toLocaleString(undefined, {
                            month: 'short',
                            day: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit'
                          })}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Payment status */}
          <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-[#131924]">
            <div className="flex items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-sm font-black text-slate-900 dark:text-white">
                <CreditCard className="h-4 w-4 text-blue-600" /> Payment status
              </h2>
              <button
                type="button"
                onClick={() => navigate('fin_invoices')}
                className="text-[10px] font-bold text-blue-600 hover:text-blue-700 dark:text-blue-300"
              >
                Invoices
              </button>
            </div>
            <div className="mt-4 space-y-3">
              {paymentBuckets.map((bucket) => (
                <div key={bucket.label}>
                  <div className="flex items-center justify-between text-[10px] font-bold">
                    <span className={bucket.text}>{bucket.label}</span>
                    <span className="text-slate-500 dark:text-slate-400">
                      {bucket.count} · {formatCurrency(bucket.amount, currency)}
                    </span>
                  </div>
                  <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                    <div
                      className={`h-full rounded-full ${bucket.bar}`}
                      style={{ width: `${Math.max(4, (bucket.count / maxPaymentCount) * 100)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
            <div className="mt-4 flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 dark:bg-slate-800/60">
              <span className="text-[10px] font-bold text-slate-500 dark:text-slate-300">Outstanding</span>
              <span className="font-mono text-xs font-black text-slate-900 dark:text-white">
                {formatCurrency(outstanding, currency)}
              </span>
            </div>
          </div>

          {/* Operations card */}
          <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-slate-900 via-[#13233D] to-blue-700 p-5 text-white shadow-xl">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -right-16 -top-16 h-40 w-40 rounded-full bg-white/10 blur-3xl"
            />
            <div className="relative">
              <div className="flex items-center justify-between gap-2">
                <div className="text-[9px] font-black uppercase tracking-[0.16em] text-blue-200">
                  Open operations
                </div>
                <ArrowUpRight className="h-4 w-4 text-blue-200" />
              </div>
              <div className="mt-1 text-lg font-black">Keep the day moving</div>
              <div className="mt-4 space-y-2">
                {[
                  {
                    label: 'Referral requests awaiting pricing',
                    value: pendingReferrals,
                    icon: TrendingUp,
                    menu: 'admin_referrals' as RadiologyNavMenu
                  },
                  {
                    label: 'Studies awaiting reports',
                    value: awaitingReports,
                    icon: FileText,
                    menu: 'admin_report_logs' as RadiologyNavMenu
                  },
                  {
                    label: 'Invoices awaiting payment',
                    value: pendingInvoices.length,
                    icon: Clock,
                    menu: 'fin_invoices' as RadiologyNavMenu
                  }
                ].map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.label}
                      type="button"
                      onClick={() => navigate(item.menu)}
                      className="flex w-full items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/10 px-3 py-2 text-left transition-colors hover:bg-white/15"
                    >
                      <span className="flex items-center gap-2 text-[10px] font-bold text-blue-50">
                        <Icon className="h-3.5 w-3.5" /> {item.label}
                      </span>
                      <span className="font-mono text-sm font-black">{item.value}</span>
                    </button>
                  );
                })}
              </div>
              <div className="mt-4 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => navigate('rec_requests')}
                  className="rounded-xl bg-white px-3 py-2 text-[10px] font-black text-slate-900 hover:bg-blue-50"
                >
                  New request
                </button>
                <button
                  type="button"
                  onClick={() => navigate('fin_payments')}
                  className="rounded-xl border border-white/25 bg-white/10 px-3 py-2 text-[10px] font-black text-white hover:bg-white/15"
                >
                  Payments
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};

export default FacilityAdminDashboard;
