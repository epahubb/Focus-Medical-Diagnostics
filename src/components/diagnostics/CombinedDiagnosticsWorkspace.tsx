import React, { useMemo, useState } from 'react';
import {
  Activity,
  ArrowRight,
  CalendarClock,
  ClipboardList,
  CreditCard,
  FileCheck2,
  FlaskConical,
  LayoutDashboard,
  ScanLine,
  Wallet
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useLaboratory } from '../../context/LaboratoryContext';
import { useRadiology } from '../../context/RadiologyContext';
import { RADIOLOGY_NAVIGATION } from '../../config/radiologyNavigation';
import { LABORATORY_NAVIGATION } from '../../config/laboratoryNavigation';
import { CombinedServiceRequestList } from '../diagnostics/CombinedServiceRequestList';
import { DiagnosticImageReportModal } from '../dicom/DiagnosticImageReportModal';
import { MedicalReportPrintModal } from '../common/MedicalReportPrintModal';
import { FinancialDocumentPrintModal } from '../common/FinancialDocumentPrintModal';
import type { Invoice, LabOrder, RadiologyOrder } from '../../types';

interface Props {
  onSwitchWorkspace: (workspace: 'radiology' | 'laboratory') => void;
}

const money = (currency: string, value: number) =>
  `${currency} ${Number(value || 0).toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })}`;

const StatCard: React.FC<{
  label: string;
  value: string | number;
  hint: string;
  icon: React.ReactNode;
  tone: string;
}> = ({ label, value, hint, icon, tone }) => (
  <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-[0_2px_14px_-3px_rgba(15,23,42,0.05)] dark:border-slate-700 dark:bg-[#131924]">
    <div className="flex items-start justify-between gap-3">
      <div>
        <div className="text-[10px] font-black uppercase tracking-[0.12em] text-slate-400 dark:text-slate-500">
          {label}
        </div>
        <div className="mt-1 text-2xl font-extrabold tabular-nums text-slate-900 dark:text-white">
          {value}
        </div>
        <div className="mt-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">{hint}</div>
      </div>
      <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${tone}`}>
        {icon}
      </span>
    </div>
  </div>
);

/**
 * Unified diagnostics entry point. Reception, finance and administrators see
 * laboratory and imaging work in one place, while the department benches remain
 * available through their own workspaces.
 */
export const CombinedDiagnosticsWorkspace: React.FC<Props> = ({ onSwitchWorkspace }) => {
  const { currentTenant, authenticatedUser, currentUser, patients, labOrders, radiologyOrders, invoices } =
    useApp();
  const { specimens, setActiveMenu: setLabMenu, activeRole: labRole } = useLaboratory();
  const {
    setActiveMenu: setRadMenu,
    activeRole: radRole,
    checkInRadiologyPatient
  } = useRadiology();
  const activeUser = authenticatedUser || currentUser;

  const [viewingImaging, setViewingImaging] = useState<RadiologyOrder | null>(null);
  const [printingLab, setPrintingLab] = useState<LabOrder | null>(null);
  const [printingInvoice, setPrintingInvoice] = useState<Invoice | null>(null);

  const tenantPatients = useMemo(
    () => patients.filter((patient) => patient.tenantId === currentTenant.id),
    [patients, currentTenant.id]
  );
  const tenantLab = useMemo(
    () => labOrders.filter((order) => order.tenantId === currentTenant.id),
    [labOrders, currentTenant.id]
  );
  const tenantRadiology = useMemo(
    () => radiologyOrders.filter((order) => order.tenantId === currentTenant.id),
    [radiologyOrders, currentTenant.id]
  );
  const tenantInvoices = useMemo(
    () => invoices.filter((invoice) => invoice.tenantId === currentTenant.id),
    [invoices, currentTenant.id]
  );

  const activeLab = tenantLab.filter((order) =>
    ['ordered', 'sample_collected', 'in_progress'].includes(order.status)
  ).length;
  const activeImaging = tenantRadiology.filter((order) =>
    ['scheduled', 'checked_in', 'acquired', 'reported'].includes(order.status)
  ).length;
  const completedReports =
    tenantLab.filter((order) => ['verified', 'delivered'].includes(order.status)).length +
    tenantRadiology.filter((order) => order.status === 'verified').length;
  const unpaidInvoices = tenantInvoices
    .filter((invoice) => invoice.status !== 'paid' && invoice.balance > 0)
    .sort((a, b) => b.balance - a.balance);
  const outstanding = unpaidInvoices.reduce((sum, invoice) => sum + invoice.balance, 0);

  const pickRadiologyMenu = (preferred: Array<Parameters<typeof setRadMenu>[0]>) => {
    const available = new Set(
      (RADIOLOGY_NAVIGATION[radRole] || []).map((item) => item.id as Parameters<typeof setRadMenu>[0])
    );
    return (
      preferred.find((menu) => available.has(menu)) ||
      (RADIOLOGY_NAVIGATION[radRole]?.[0]?.id as Parameters<typeof setRadMenu>[0]) ||
      'rad_dashboard'
    );
  };
  const pickLaboratoryMenu = (preferred: Array<Parameters<typeof setLabMenu>[0]>) => {
    const available = new Set(
      (LABORATORY_NAVIGATION[labRole] || []).map((item) => item.id as Parameters<typeof setLabMenu>[0])
    );
    return (
      preferred.find((menu) => available.has(menu)) ||
      (LABORATORY_NAVIGATION[labRole]?.[0]?.id as Parameters<typeof setLabMenu>[0]) ||
      'dashboard'
    );
  };

  const openRadiology = (preferred: Array<Parameters<typeof setRadMenu>[0]>) => {
    setRadMenu(pickRadiologyMenu(preferred));
    onSwitchWorkspace('radiology');
  };
  const openLaboratory = (preferred: Array<Parameters<typeof setLabMenu>[0]>) => {
    setLabMenu(pickLaboratoryMenu(preferred));
    onSwitchWorkspace('laboratory');
  };

  return (
    <div className="space-y-5">
      <header className="rounded-2xl border border-slate-200 bg-white p-5 shadow-[0_2px_14px_-3px_rgba(15,23,42,0.05)] dark:border-slate-700 dark:bg-[#131924]">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-start gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#2589FF]/10 text-[#2589FF]">
              <LayoutDashboard className="h-5 w-5" />
            </span>
            <div>
              <div className="text-[10px] font-black uppercase tracking-[0.16em] text-[#2589FF]">
                Unified diagnostics
              </div>
              <h1 className="text-xl font-extrabold tracking-tight text-slate-900 dark:text-white">
                Diagnostics Overview
              </h1>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Combined laboratory and imaging workload for {currentTenant.name} ·{' '}
                {activeUser.designation || activeUser.name}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => openLaboratory(['dashboard'])}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <FlaskConical className="h-3.5 w-3.5 text-teal-600" /> Laboratory workspace
            </button>
            <button
              type="button"
              onClick={() => openRadiology(['rec_dashboard','admin_dashboard','rad_dashboard','tech_dashboard','sono_dashboard','fin_dashboard','cash_dashboard','pacs_dashboard','mgmt_dashboard'])}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <ScanLine className="h-3.5 w-3.5 text-[#2589FF]" /> Imaging workspace
            </button>
            <button
              type="button"
              onClick={() => openRadiology(['rec_requests','admin_dashboard','rec_dashboard'])}
              className="inline-flex items-center gap-2 rounded-xl bg-[#2589FF] px-3.5 py-2 text-xs font-bold text-white hover:bg-blue-600"
            >
              <ClipboardList className="h-3.5 w-3.5" /> New service request
            </button>
          </div>
        </div>
      </header>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Active lab requests"
          value={activeLab}
          hint="Awaiting collection, processing or results"
          icon={<FlaskConical className="h-4 w-4 text-teal-700" />}
          tone="bg-teal-50 text-teal-700 dark:bg-teal-950/40 dark:text-teal-300"
        />
        <StatCard
          label="Active imaging requests"
          value={activeImaging}
          hint="Scheduled, checked in or awaiting reporting"
          icon={<ScanLine className="h-4 w-4 text-[#2589FF]" />}
          tone="bg-blue-50 text-[#2589FF] dark:bg-blue-950/40 dark:text-blue-300"
        />
        <StatCard
          label="Completed reports"
          value={completedReports}
          hint="Verified laboratory and imaging reports"
          icon={<FileCheck2 className="h-4 w-4 text-emerald-700" />}
          tone="bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300"
        />
        <StatCard
          label="Outstanding balance"
          value={money(currentTenant.currency, outstanding)}
          hint={`${unpaidInvoices.length} invoice(s) awaiting payment`}
          icon={<Wallet className="h-4 w-4 text-amber-700" />}
          tone="bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300"
        />
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
        <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-[#131924]">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-2 text-sm font-extrabold text-slate-900 dark:text-white">
                <ClipboardList className="h-4 w-4 text-[#2589FF]" /> All service requests
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Laboratory and imaging requests in one queue. Filter by type, status, priority or search.
              </p>
            </div>
            <button
              type="button"
              onClick={() => openRadiology(['rec_requests','admin_dashboard','rec_dashboard'])}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[10px] font-bold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
            >
              Open request desk <ArrowRight className="h-3 w-3" />
            </button>
          </div>
          <CombinedServiceRequestList
            radiologyOrders={tenantRadiology}
            labOrders={tenantLab}
            patients={tenantPatients}
            invoices={tenantInvoices}
            specimens={specimens}
            onViewImaging={(order) => setViewingImaging(order)}
            onCheckInImaging={(orderId) => checkInRadiologyPatient(orderId)}
            onPrintLab={(order) => setPrintingLab(order)}
            onPrintInvoice={(invoice) => setPrintingInvoice(invoice)}
          />
        </section>

        <aside className="space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-[#131924]">
            <div className="flex items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-sm font-extrabold text-slate-900 dark:text-white">
                <CreditCard className="h-4 w-4 text-amber-600" /> Pending payments
              </h2>
              <span className="rounded-full border border-slate-200 px-2 py-0.5 text-[9px] font-bold text-slate-500 dark:border-slate-700 dark:text-slate-400">
                {unpaidInvoices.length}
              </span>
            </div>
            <div className="mt-3 space-y-2">
              {unpaidInvoices.length === 0 ? (
                <p className="rounded-lg bg-slate-50 px-3 py-4 text-center text-[11px] text-slate-500 dark:bg-slate-800/60 dark:text-slate-400">
                  No outstanding balances.
                </p>
              ) : (
                unpaidInvoices.slice(0, 5).map((invoice) => (
                  <button
                    key={invoice.id}
                    type="button"
                    onClick={() => setPrintingInvoice(invoice)}
                    className="flex w-full items-center justify-between gap-3 rounded-lg border border-slate-100 bg-slate-50/70 px-3 py-2 text-left hover:border-slate-200 hover:bg-white dark:border-slate-800 dark:bg-slate-800/40 dark:hover:bg-slate-800"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-mono text-[10px] font-bold text-slate-700 dark:text-slate-200">
                        {invoice.invoiceNumber}
                      </div>
                      <div className="truncate text-[10px] text-slate-500 dark:text-slate-400">
                        {invoice.patientName}
                      </div>
                    </div>
                    <div className="shrink-0 text-right">
                      <div className="font-mono text-[11px] font-bold text-amber-700 dark:text-amber-300">
                        {money(currentTenant.currency, invoice.balance)}
                      </div>
                      <div className="text-[9px] font-semibold uppercase tracking-wide text-slate-400">
                        {invoice.status}
                      </div>
                    </div>
                  </button>
                ))
              )}
            </div>
            <button
              type="button"
              onClick={() => openRadiology(['cash_pending','fin_invoices','admin_accounting','admin_dashboard','fin_dashboard','cash_dashboard'])}
              className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-[11px] font-bold text-white hover:bg-slate-800 dark:bg-slate-700 dark:hover:bg-slate-600"
            >
              Open pending payments <ArrowRight className="h-3 w-3" />
            </button>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-[#131924]">
            <h2 className="flex items-center gap-2 text-sm font-extrabold text-slate-900 dark:text-white">
              <Activity className="h-4 w-4 text-teal-600" /> Quick actions
            </h2>
            <div className="mt-3 grid grid-cols-1 gap-2">
              <button
                type="button"
                onClick={() => openRadiology(['rec_register','admin_users','rec_dashboard','admin_dashboard'])}
                className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-[11px] font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Patients & registration <ArrowRight className="h-3 w-3" />
              </button>
              <button
                type="button"
                onClick={() => openLaboratory(['requests_orders','service_requested','dashboard'])}
                className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-[11px] font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Laboratory worklist <ArrowRight className="h-3 w-3" />
              </button>
              <button
                type="button"
                onClick={() => openRadiology(['rad_worklist','tech_worklist','sono_worklist','rec_requests','admin_dashboard','rec_dashboard'])}
                className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-[11px] font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Imaging worklist <ArrowRight className="h-3 w-3" />
              </button>
              <button
                type="button"
                onClick={() => openRadiology(['rec_appointments','sono_appointments','admin_dashboard','rec_dashboard'])}
                className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-[11px] font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Appointments <CalendarClock className="h-3 w-3" />
              </button>
            </div>
          </div>
        </aside>
      </div>

      {viewingImaging && (
        <DiagnosticImageReportModal
          order={viewingImaging}
          patient={tenantPatients.find((patient) => patient.id === viewingImaging.patientId)}
          tenant={currentTenant}
          onClose={() => setViewingImaging(null)}
        />
      )}
      {printingLab && (
        <MedicalReportPrintModal
          type="lab"
          tenant={currentTenant}
          patient={tenantPatients.find((patient) => patient.id === printingLab.patientId)}
          labOrder={printingLab}
          onClose={() => setPrintingLab(null)}
        />
      )}
      {printingInvoice && (
        <FinancialDocumentPrintModal
          type="invoice"
          tenant={currentTenant}
          invoice={printingInvoice}
          patient={tenantPatients.find((patient) => patient.id === printingInvoice.patientId)}
          onClose={() => setPrintingInvoice(null)}
        />
      )}
    </div>
  );
};
