import React from 'react';
import {
  LayoutDashboard,
  Building2,
  Cpu,
  Users,
  GitBranch,
  Settings,
  ClipboardList,
  FolderCheck,
  MonitorPlay,
  FileText,
  ShieldCheck,
  CalendarClock,
  UploadCloud,
  ScanLine,
  Calendar,
  Camera,
  Ruler,
  UserCheck,
  UserPlus,
  FilePlus2,
  Database,
  HardDrive,
  Archive,
  Minimize,
  Network,
  ScrollText,
  Receipt,
  CreditCard,
  RotateCcw,
  BarChart3,
  TrendingUp,
  Clock,
  Activity,
  History,
  Plus,
  Scan,
  Search,
  Bell,
  Server,
  Palette,
  MessageSquare,
  UserCog,
  X
} from 'lucide-react';
import { RadiologyPortalRole, RadiologyNavMenu } from '../../types/radiology';
import { useApp } from '../../context/AppContext';
import { useRadiology } from '../../context/RadiologyContext';
import { SidebarSessionControls } from '../navigation/SidebarSessionControls';

interface MenuConfig {
  id: RadiologyNavMenu;
  label: string;
  icon: React.FC<{ className?: string }>;
  badge?: number | string;
  badgeTone?: 'amber' | 'rose' | 'emerald' | 'slate';
}

interface RadiologySidebarProps {
  onQuickRequestClick: () => void;
  searchQuery: string;
  onSearchChange: (val: string) => void;
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
}

export const RadiologySidebar: React.FC<RadiologySidebarProps> = ({
  onQuickRequestClick,
  searchQuery,
  onSearchChange,
  mobileOpen = false,
  onCloseMobile
}) => {
  const { currentTenant, systemBranding, authenticatedUser, currentUser, radiologyOrders, invoices } = useApp();
  const brandName = systemBranding.systemName?.trim() || 'Focus Medical Diagnostics';
  const {
    activeRole,
    activeMenu,
    setActiveMenu,
    activeBranchId,
    setActiveBranchId,
    modalities
  } = useRadiology();

  const activeUser = authenticatedUser || currentUser;

  const tenantOrders = radiologyOrders.filter((o) => o.tenantId === currentTenant.id);
  const scheduledCount = tenantOrders.filter((o) => o.status === 'scheduled' || o.status === 'checked_in').length;
  const reportingQueueCount = tenantOrders.filter((o) => o.status === 'acquired' || o.status === 'reported').length;
  const statPending = tenantOrders.filter((o) => o.priority === 'stat' && o.status !== 'verified').length;
  const usQueueCount = tenantOrders.filter(
    (o) => o.modality === 'US' && (o.status === 'scheduled' || o.status === 'checked_in')
  ).length;
  const verifiedCount = tenantOrders.filter((o) => o.status === 'verified').length;
  const unpaidRadInvoices = invoices.filter(
    (inv) => inv.tenantId === currentTenant.id && inv.status !== 'paid' && inv.items.some((i) => i.module === 'radiology')
  ).length;
  const offlineDevices = modalities.filter((m) => m.status !== 'online' && m.status !== 'busy').length;

  const menusByRole: Record<RadiologyPortalRole, MenuConfig[]> = {
    rad_admin: [
      { id: 'admin_dashboard', label: 'Dashboard', icon: LayoutDashboard },
      { id: 'admin_departments', label: 'Departments', icon: Building2 },
      { id: 'admin_modalities', label: 'Modalities', icon: Cpu, badge: modalities.length || undefined, badgeTone: 'slate' },
      { id: 'admin_users', label: 'Users & Impersonation', icon: Users },
      { id: 'admin_rbac', label: 'Access Control (RBAC)', icon: UserCog },
      { id: 'admin_procedures', label: 'Procedures & Pricing', icon: Receipt },
      { id: 'admin_referrals', label: 'Referrals & Commissions', icon: TrendingUp },
      { id: 'admin_messages', label: 'Gateway Messages', icon: MessageSquare },
      { id: 'admin_report_logs', label: 'Report Logs', icon: ScrollText },
      { id: 'admin_facility', label: 'Facility Settings', icon: Building2 },
      { id: 'admin_compliance', label: 'Compliance & License', icon: ShieldCheck },
      { id: 'admin_workflows', label: 'Workflows', icon: GitBranch },
      { id: 'admin_branding', label: 'Branding & Appearance', icon: Palette },
      { id: 'admin_settings', label: 'Integrations & PACS', icon: Settings }
    ],
    radiologist: [
      { id: 'rad_dashboard', label: 'Dashboard', icon: LayoutDashboard },
      { id: 'rad_worklist', label: 'Worklist', icon: ClipboardList, badge: reportingQueueCount || undefined, badgeTone: 'amber' },
      { id: 'rad_viewer', label: 'DICOM Viewer', icon: MonitorPlay },
      { id: 'rad_reporting', label: 'Reporting', icon: FileText },
      { id: 'rad_history', label: 'Report History', icon: History, badge: verifiedCount || undefined, badgeTone: 'emerald' },
      { id: 'rad_notifications', label: 'Notifications', icon: Bell },
      { id: 'rad_profile', label: 'Profile', icon: Users }
    ],
    radiographer: [
      { id: 'tech_dashboard', label: 'Dashboard', icon: LayoutDashboard },
      { id: 'tech_worklist', label: 'Worklist', icon: ClipboardList, badge: scheduledCount || undefined, badgeTone: 'amber' },
      { id: 'tech_scheduled', label: 'Patient Queue', icon: CalendarClock },
      { id: 'tech_acquisition', label: 'Examination Workspace', icon: ScanLine },
      { id: 'tech_uploads', label: 'DICOM Upload', icon: UploadCloud },
      { id: 'tech_notifications', label: 'Notifications', icon: Bell },
      { id: 'tech_profile', label: 'My Profile', icon: Users }
    ],
    sonographer: [
      { id: 'sono_dashboard', label: 'Dashboard', icon: LayoutDashboard },
      { id: 'sono_worklist', label: 'Worklist', icon: ClipboardList, badge: usQueueCount || undefined, badgeTone: 'amber' },
      { id: 'sono_appointments', label: 'Patient Queue', icon: Calendar },
      { id: 'sono_capture', label: 'Examination Workspace', icon: Camera },
      { id: 'sono_images', label: 'Image Management', icon: MonitorPlay },
      { id: 'sono_measurements', label: 'Draft Findings', icon: Ruler },
      { id: 'sono_notifications', label: 'Notifications', icon: Bell },
      { id: 'sono_profile', label: 'My Profile', icon: Users }
    ],
    rad_reception: [
      { id: 'rec_dashboard', label: 'Dashboard', icon: LayoutDashboard },
      { id: 'rec_register', label: 'Patient Registration', icon: UserPlus },
      { id: 'rec_patients', label: 'Patient Directory', icon: Users },
      { id: 'rec_appointments', label: 'Appointments', icon: CalendarClock, badge: scheduledCount || undefined, badgeTone: 'amber' },
      { id: 'rec_requests', label: 'Service Requested', icon: FilePlus2 },
      { id: 'rec_checkins', label: 'Patient Check-in', icon: UserCheck },
      { id: 'rec_notifications', label: 'Notifications', icon: Bell },
      { id: 'rec_profile', label: 'My Profile', icon: Users }
    ],
    pacs_admin: [
      { id: 'pacs_dashboard', label: 'Dashboard', icon: LayoutDashboard },
      { id: 'pacs_studies', label: 'Studies', icon: Database, badge: tenantOrders.length || undefined, badgeTone: 'slate' },
      { id: 'pacs_storage', label: 'Storage', icon: HardDrive },
      { id: 'pacs_local_server', label: 'Local Server & Sync', icon: Server },
      { id: 'pacs_archives', label: 'Archives', icon: Archive },
      { id: 'pacs_compression', label: 'Compression', icon: Minimize },
      { id: 'pacs_devices', label: 'DICOM Devices', icon: Network, badge: offlineDevices || undefined, badgeTone: 'rose' },
      { id: 'pacs_logs', label: 'System Logs', icon: ScrollText }
    ],
    referring_clinician: [
      { id: 'ref_dashboard', label: 'Dashboard', icon: LayoutDashboard },
      { id: 'ref_new_referral', label: 'New Referrals', icon: FilePlus2 },
      { id: 'ref_referrals', label: 'My Referrals', icon: ClipboardList },
      { id: 'ref_reports', label: 'Diagnostic Report', icon: FileText, badge: verifiedCount || undefined, badgeTone: 'emerald' },
      { id: 'ref_appointments', label: 'Appointments', icon: CalendarClock },
      { id: 'ref_analytics', label: 'Referral Analytics', icon: BarChart3 },
      { id: 'ref_notifications', label: 'Notifications', icon: Bell },
      { id: 'ref_profile', label: 'Physician Profile', icon: Users }
    ],
    rad_finance: [
      { id: 'fin_dashboard', label: 'Dashboard', icon: LayoutDashboard },
      { id: 'fin_revenue', label: 'Revenue', icon: TrendingUp },
      { id: 'fin_expenses', label: 'Expenses', icon: RotateCcw },
      { id: 'fin_invoices', label: 'Invoices', icon: Receipt, badge: unpaidRadInvoices || undefined, badgeTone: 'amber' },
      { id: 'fin_referral_commissions', label: 'Referral Commissions', icon: Users },
      { id: 'fin_reconciliation', label: 'Reconciliation', icon: ShieldCheck },
      { id: 'fin_reports', label: 'Financial Reports', icon: BarChart3 },
      { id: 'fin_profile', label: 'My Profile', icon: Users }
    ],
    rad_cashier: [
      { id: 'cash_dashboard', label: 'Dashboard', icon: LayoutDashboard },
      { id: 'cash_pending', label: 'Pending Payments', icon: Clock, badge: unpaidRadInvoices || undefined, badgeTone: 'amber' },
      { id: 'cash_received', label: 'Received Payments', icon: CreditCard },
      { id: 'cash_history', label: 'Payment History', icon: History },
      { id: 'cash_receipts', label: 'Receipts', icon: Receipt },
      { id: 'cash_drawer', label: 'Cash Drawer', icon: CreditCard },
      { id: 'cash_profile', label: 'My Profile', icon: Users }
    ],
    rad_patient: [
      { id: 'pat_dashboard', label: 'Dashboard', icon: LayoutDashboard },
      { id: 'pat_appointments', label: 'Appointments', icon: CalendarClock },
      { id: 'pat_tests', label: 'My Tests', icon: ClipboardList },
      { id: 'pat_reports', label: 'Diagnostic Reports', icon: FileText },
      { id: 'pat_payments', label: 'Payment & Invoices', icon: CreditCard },
      { id: 'pat_profile', label: 'My Profile', icon: Users },
      { id: 'pat_notifications', label: 'Notifications', icon: Bell }
    ],
    rad_management: [
      { id: 'mgmt_dashboard', label: 'Dashboard', icon: LayoutDashboard },
      { id: 'mgmt_exam_analytics', label: 'Examination Analytics', icon: BarChart3 },
      { id: 'mgmt_revenue', label: 'Revenue', icon: TrendingUp },
      { id: 'mgmt_tat', label: 'Turnaround Time', icon: Clock },
      { id: 'mgmt_equipment', label: 'Equipment Performance', icon: Activity }
    ]
  };

  const canManageBranding = ['super_admin', 'org_admin', 'branch_admin'].includes(activeUser.role);
  const items = menusByRole[activeRole].filter(
    (item) => item.id !== 'admin_branding' || canManageBranding
  );
  const isReferringClinician = activeRole === 'referring_clinician';
  const canCreateQuickRequest =
    isReferringClinician || (activeUser.role !== 'patient' && activeUser.role !== 'cashier');
  const primaryAction = isReferringClinician
    ? () => setActiveMenu('ref_new_referral')
    : onQuickRequestClick;

  return (
    <aside
      className={`${
        mobileOpen ? 'flex' : 'hidden'
      } lg:flex flex-col justify-between w-full lg:w-64 shrink-0 lg:sticky lg:top-4 lg:max-h-[calc(100vh-2rem)] lg:overflow-y-auto bg-white dark:bg-[#131924] border-b lg:border-b-0 lg:border-r border-slate-200/80 dark:border-slate-800 p-5 gap-5`}
    >
      <div className="space-y-4">
        {/* Sidebar Brand Header (Replaces Top Navbar) */}
        <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2.5 min-w-0">
            {systemBranding.logoUrl ? (
              <img
                src={systemBranding.logoUrl}
                alt={brandName}
                className="w-9 h-9 rounded-xl object-contain bg-white border border-slate-200 p-1 shrink-0"
              />
            ) : (
              <div className="w-9 h-9 rounded-xl bg-[#2589FF] text-white flex items-center justify-center shrink-0">
                <ScanLine className="w-4 h-4" />
              </div>
            )}
            <div className="min-w-0">
              <span className="text-sm font-extrabold tracking-tight text-slate-900 dark:text-white block leading-tight truncate">
                {brandName} RIS
              </span>
              <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 block truncate">
                {currentTenant.code} · PACS &amp; DICOM
              </span>
            </div>
          </div>
          {onCloseMobile && (
            <button
              type="button"
              onClick={onCloseMobile}
              className="lg:hidden p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
              aria-label="Close sidebar"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Sidebar Study Search */}
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
          <input
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Filter Accession, Patient, Modality..."
            className="w-full pl-8 pr-3 py-1.5 bg-[#F6F8FC] border border-slate-200/80 rounded-xl text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:bg-white focus:border-[#2589FF]"
          />
        </div>

        {/* Branch selector. Portal switching is intentionally absent; use the
            audited Users → Impersonate flow instead. */}
        <div className="space-y-2.5">
          <div>
            <span className="text-[11px] font-semibold text-slate-500 px-1 block mb-1">
              Imaging Centre / Branch
            </span>
            <select
              value={activeBranchId}
              onChange={(e) => setActiveBranchId(e.target.value)}
              className="w-full bg-white border border-slate-200/80 rounded-xl px-3 py-2 text-xs font-semibold text-slate-700 focus:outline-[#2589FF] cursor-pointer"
            >
              {currentTenant.branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name} ({b.code})
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Navigation Items */}
        <nav aria-label="Radiology Navigation" className="space-y-1 pt-2 border-t border-slate-100">
          {items.map((item) => {
            const Icon = item.icon;
            const isActive = activeMenu === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveMenu(item.id);
                  onCloseMobile?.();
                }}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-[13px] font-semibold transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-[#2589FF] text-white shadow-[0_6px_16px_-4px_rgba(37,137,255,0.45)]'
                    : 'text-slate-600 hover:bg-slate-50/90 hover:text-slate-900'
                }`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-white' : 'text-slate-400'}`} />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.badge !== undefined && (
                  <span
                    className={`text-[10px] font-mono font-bold px-1.5 py-0.5 rounded-md shrink-0 tabular-nums ${
                      isActive
                        ? 'bg-white/20 text-white'
                        : item.badgeTone === 'rose'
                        ? 'bg-rose-50 text-rose-600'
                        : item.badgeTone === 'emerald'
                        ? 'bg-emerald-50 text-emerald-700'
                        : item.badgeTone === 'amber'
                        ? 'bg-amber-50 text-amber-700'
                        : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Compact RIS/PACS Operational Summary inside Sidebar */}
        {(statPending > 0 || reportingQueueCount > 0 || offlineDevices > 0) && activeUser.role !== 'patient' && (
          <div className="rounded-xl border border-slate-200/80 bg-[#F6F8FC] p-3 space-y-1.5 text-[11px]">
            <div className="flex items-center gap-1.5 font-bold text-slate-700">
              <Bell className="w-3.5 h-3.5 text-[#2589FF]" />
              <span>Operational Queue</span>
            </div>
            <div className="flex items-center justify-between text-slate-600">
              <span>Awaiting Read</span>
              <span className="font-mono font-bold text-slate-900 tabular-nums">
                {reportingQueueCount} ({statPending} STAT)
              </span>
            </div>
            {offlineDevices > 0 && (
              <div className="flex items-center justify-between text-amber-700">
                <span>Modalities Offline</span>
                <span className="font-mono font-bold tabular-nums">{offlineDevices}</span>
              </div>
            )}
          </div>
        )}
      </div>

      <div className="space-y-4">
        {canCreateQuickRequest && (
          <div className="bg-gradient-to-b from-[#F4F9FF] to-[#EBF3FF] border border-blue-100/80 rounded-2xl p-4 text-center space-y-2.5">
            <div className="w-9 h-9 rounded-full bg-white text-[#2589FF] shadow-xs flex items-center justify-center mx-auto">
              <Scan className="w-4 h-4" />
            </div>
            <div className="text-xs font-semibold text-slate-700 leading-snug">
              {isReferringClinician ? 'New Patient Referral' : 'New Imaging Request'}
              <br />
              {isReferringClinician ? 'Send to the facility' : 'or Modality Schedule'}
            </div>
            <button
              type="button"
              onClick={primaryAction}
              className="w-full py-2 bg-[#2589FF] hover:bg-blue-600 text-white rounded-xl text-xs font-bold shadow-[0_6px_14px_-4px_rgba(37,137,255,0.5)] transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              {isReferringClinician ? 'New Referral' : 'New Request'}
            </button>
          </div>
        )}

        <SidebarSessionControls accentColor="blue" />
      </div>
    </aside>
  );
};
