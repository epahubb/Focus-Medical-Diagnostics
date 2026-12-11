import React, { useEffect, useMemo, useState } from 'react';
import { Bell, ChevronDown, Plus, Scan, ScanLine, Search, X } from 'lucide-react';
import type { RadiologyNavMenu } from '../../types/radiology';
import { LABORATORY_NAVIGATION } from '../../config/laboratoryNavigation';
import { roleHasPermission } from '../../config/rbacCatalog';
import { useApp } from '../../context/AppContext';
import { useRadiology } from '../../context/RadiologyContext';
import { useLaboratory } from '../../context/LaboratoryContext';
import { SidebarSessionControls } from '../navigation/SidebarSessionControls';
import { SharedDiagnosticsNav } from '../navigation/SharedDiagnosticsNav';
import {
  SHARED_DIAGNOSTICS_NAVIGATION,
  getVisibleSharedMenuAliases,
  resolveSharedDiagnosticsMenu
} from '../../config/sharedDiagnosticsNavigation';
import type { LabNavMenu } from '../../types/laboratory';

type MenuBadge = {
  badge?: number | string;
  badgeTone?: 'amber' | 'rose' | 'emerald' | 'slate';
};

interface RadiologySidebarProps {
  searchQuery: string;
  onSearchChange: (val: string) => void;
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
  onSwitchWorkspace?: (workspace: 'radiology' | 'laboratory') => void;
  onOpenRadiologyMenu?: () => void;
  theme?: 'reception' | 'clinical' | 'default';
}

export const RadiologySidebar: React.FC<RadiologySidebarProps> = ({
  searchQuery,
  onSearchChange,
  mobileOpen = false,
  onCloseMobile,
  onSwitchWorkspace,
  onOpenRadiologyMenu,
  theme = 'default'
}) => {
  const {
    currentTenant,
    systemBranding,
    authenticatedUser,
    currentUser,
    radiologyOrders,
    invoices
  } = useApp();
  const brandName = systemBranding.systemName?.trim() || 'Focus Medical Diagnostics';
  const {
    activeRole,
    activeMenu,
    setActiveMenu,
    modalities,
    isCustomRole,
    navigationItems
  } = useRadiology();
  const {
    activeRole: labRole,
    setActiveMenu: setLabMenu,
    allowedRoles: labAllowedRoles
  } = useLaboratory();

  const activeUser = authenticatedUser || currentUser;
  const sidebarBg =
    theme === 'reception'
      ? 'bg-[#FFFBF6] border-orange-100'
      : theme === 'clinical'
      ? 'bg-[#FBFAFF] border-indigo-100'
      : 'bg-white border-slate-200/80';
  const accentBg =
    theme === 'reception' ? 'bg-[#F97316]' : theme === 'clinical' ? 'bg-[#6366F1]' : 'bg-[#2589FF]';
  const accentText =
    theme === 'reception' ? 'text-[#EA580C]' : theme === 'clinical' ? 'text-[#4F46E5]' : 'text-[#2589FF]';
  const accentShadow =
    theme === 'reception'
      ? 'shadow-[0_6px_16px_-4px_rgba(249,115,22,0.45)]'
      : theme === 'clinical'
      ? 'shadow-[0_6px_16px_-4px_rgba(99,102,241,0.45)]'
      : 'shadow-[0_6px_16px_-4px_rgba(37,137,255,0.45)]';
  const accentButtonShadow =
    theme === 'reception'
      ? 'shadow-[0_6px_14px_-4px_rgba(249,115,22,0.5)] hover:bg-[#EA580C]'
      : theme === 'clinical'
      ? 'shadow-[0_6px_14px_-4px_rgba(99,102,241,0.5)] hover:bg-[#4F46E5]'
      : 'shadow-[0_6px_14px_-4px_rgba(37,137,255,0.5)] hover:bg-blue-600';
  const searchFocus =
    theme === 'reception'
      ? 'focus:border-[#F97316]'
      : theme === 'clinical'
      ? 'focus:border-[#6366F1]'
      : 'focus:border-[#2589FF]';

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

  const badgeFor = (id: RadiologyNavMenu): MenuBadge => {
    switch (id) {
      case 'admin_modalities':
        return modalities.length ? { badge: modalities.length, badgeTone: 'slate' } : {};
      case 'rad_worklist':
        return reportingQueueCount ? { badge: reportingQueueCount, badgeTone: 'amber' } : {};
      case 'rad_history':
        return verifiedCount ? { badge: verifiedCount, badgeTone: 'emerald' } : {};
      case 'tech_worklist':
        return scheduledCount ? { badge: scheduledCount, badgeTone: 'amber' } : {};
      case 'sono_worklist':
        return usQueueCount ? { badge: usQueueCount, badgeTone: 'amber' } : {};
      case 'rec_appointments':
        return scheduledCount ? { badge: scheduledCount, badgeTone: 'amber' } : {};
      case 'pacs_studies':
        return tenantOrders.length ? { badge: tenantOrders.length, badgeTone: 'slate' } : {};
      case 'pacs_devices':
        return offlineDevices ? { badge: offlineDevices, badgeTone: 'rose' } : {};
      case 'ref_reports':
        return verifiedCount ? { badge: verifiedCount, badgeTone: 'emerald' } : {};
      case 'fin_invoices':
      case 'cash_pending':
        return unpaidRadInvoices ? { badge: unpaidRadInvoices, badgeTone: 'amber' } : {};
      default:
        return {};
    }
  };

  const canManageBranding = ['super_admin', 'org_admin', 'branch_admin'].includes(activeUser.role);
  const visibleSharedMenuIds = useMemo(
    () => getVisibleSharedMenuAliases(activeUser.role, currentTenant.rolePermissions, activeRole),
    [activeUser.role, currentTenant.rolePermissions, activeRole]
  );
  const items = navigationItems
    .filter((item) => item.id !== 'admin_branding' || canManageBranding)
    .filter(
      (item) =>
        !item.permission ||
        roleHasPermission(activeUser.role, item.permission, currentTenant.rolePermissions) ||
        (item.id === 'admin_invite_physician' &&
          roleHasPermission(activeUser.role, 'referral.manage', currentTenant.rolePermissions))
    )
    // Cross-cutting items are rendered once in the shared group above.
    .filter((item) => !visibleSharedMenuIds.has(item.id))
    .map((item) => ({ ...item, ...badgeFor(item.id) }));

  const groupedItems = useMemo(() => {
    const groups: Array<{ label: string; items: typeof items }> = [];
    for (const item of items) {
      const label = item.group || 'General';
      const existing = groups.find((group) => group.label === label);
      if (existing) existing.items.push(item);
      else groups.push({ label, items: [item] });
    }
    return groups;
  }, [items]);

  const sharedActiveMenu = SHARED_DIAGNOSTICS_NAVIGATION.find(
    (item) =>
      item.workspace === 'radiology' &&
      resolveSharedDiagnosticsMenu(item, activeRole) === activeMenu
  )?.menu;

  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({});
  const [labNavOpen, setLabNavOpen] = useState(false);

  useEffect(() => {
    const activeGroup = items.find((item) => item.id === activeMenu)?.group;
    if (!activeGroup) return;
    setOpenGroups((prev) => (prev[activeGroup] ? prev : { ...prev, [activeGroup]: true }));
    // Only react to navigation changes; item arrays are rebuilt on each render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeMenu, activeRole]);

  const toggleGroup = (label: string) => {
    setOpenGroups((prev) => ({ ...prev, [label]: !prev[label] }));
  };

  const renderNavItem = (item: (typeof items)[number]) => {
    const Icon = item.icon;
    const isActive = activeMenu === item.id;
    return (
      <button
        key={item.id}
        type="button"
        aria-current={isActive ? 'page' : undefined}
        onClick={() => {
          onOpenRadiologyMenu?.();
          setActiveMenu(item.id);
          onCloseMobile?.();
        }}
        className={`group flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-[13px] font-semibold transition-all duration-150 cursor-pointer ${
          isActive
            ? `${accentBg} text-white ${accentShadow}`
            : 'text-slate-600 hover:bg-white/80 hover:text-slate-900'
        }`}
      >
        <span className="flex items-center gap-2.5 truncate">
          <Icon className={`h-4 w-4 shrink-0 ${isActive ? 'text-white' : 'text-slate-400'}`} />
          <span className="truncate">{item.label}</span>
        </span>
        {item.badge !== undefined && (
          <span
            className={`shrink-0 rounded-md px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums ${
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
  };

  const labItems =
    labAllowedRoles.length > 0 && currentTenant.subscribedModules.includes('lab')
      ? LABORATORY_NAVIGATION[labRole].filter(
          (item) =>
            !item.permission ||
            roleHasPermission(activeUser.role, item.permission, currentTenant.rolePermissions)
        )
      : [];
  const searchableMenus = [
    'rec_register',
    'rec_requests',
    'rec_assignment',
    'rec_uploaded_reports',
    'rad_worklist',
    'rad_history',
    'pacs_studies',
    'fin_invoices',
    'cash_received',
    'cash_pending',
    'admin_referrals',
    'admin_uploaded_reports'
  ];
  const supportsSearch = isCustomRole
    ? navigationItems.some((item) => searchableMenus.includes(item.id))
    : ['radiologist', 'rad_reception', 'pacs_admin', 'referring_clinician', 'rad_finance', 'rad_cashier'].includes(
        activeRole
      );
  const isReferringClinician = activeRole === 'referring_clinician';
  const isReception = activeRole === 'rad_reception';
  const canCreateQuickRequest =
    isReferringClinician ||
    isReception ||
    (isCustomRole &&
      roleHasPermission(activeUser.role, 'radiology.order.create', currentTenant.rolePermissions));
  const primaryAction = isReferringClinician
    ? () => setActiveMenu('ref_referrals')
    : () => {
        try {
          sessionStorage.setItem('teapcare:open-service-request', '1');
        } catch {
          // Storage can be unavailable in hardened browser modes.
        }
        setActiveMenu('rec_requests');
        window.setTimeout(() => window.dispatchEvent(new Event('teapcare:open-service-request')), 30);
      };
  const primaryLabel = isReferringClinician ? 'New Referral' : 'New Service Request';

  return (
    <aside
      className={`${
        mobileOpen ? 'flex' : 'hidden'
      } lg:flex flex-col justify-between w-full lg:w-64 shrink-0 lg:sticky lg:top-4 lg:max-h-[calc(100vh-2rem)] lg:overflow-y-auto ${sidebarBg} dark:bg-[#131924] border-b lg:border-b-0 lg:border-r dark:border-slate-800 p-5 gap-5`}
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
              <div className={`w-9 h-9 rounded-xl ${accentBg} text-white flex items-center justify-center shrink-0`}>
                <ScanLine className="w-4 h-4" />
              </div>
            )}
            <div className="min-w-0">
              <span className="block text-[13px] font-extrabold leading-tight tracking-tight text-slate-900 [display:-webkit-box] [-webkit-box-orient:vertical] [-webkit-line-clamp:2] overflow-hidden dark:text-white">
                {brandName} Diagnostics
              </span>
              <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 block truncate">
                {currentTenant.code} · LIS &amp; RIS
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

        {/* Sidebar search only appears on workspaces that actually support it. */}
        {supportsSearch && (
          <div className="relative">
            <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
            <input
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search patients, accessions or studies…"
              aria-label="Search the current workspace"
              className={`w-full rounded-xl border border-slate-200/80 bg-white/70 py-1.5 pl-8 pr-3 text-xs text-slate-800 placeholder-slate-400 ${searchFocus} focus:bg-white focus:outline-none`}
            />
          </div>
        )}

        {/* Shared cross-cutting menus */}
        <div className="border-t border-slate-100 pt-1 dark:border-slate-800">
          <SharedDiagnosticsNav
            activeMenu={sharedActiveMenu}
            radiologyRole={activeRole}
            counts={{
              shared_pending_payments: unpaidRadInvoices,
              shared_invoices: unpaidRadInvoices,
              shared_appointments: scheduledCount,
              shared_reports: verifiedCount
            }}
            onOpen={(item) => {
              if (item.workspace === 'laboratory') {
                setLabMenu(item.menu as LabNavMenu);
                onSwitchWorkspace?.('laboratory');
              } else {
                onOpenRadiologyMenu?.();
                setActiveMenu(resolveSharedDiagnosticsMenu(item, activeRole) as RadiologyNavMenu);
              }
              onCloseMobile?.();
            }}
          />
        </div>

        {/* Navigation Items */}
        <nav aria-label="Radiology Navigation" className="space-y-1.5 pt-2 border-t border-slate-100">
          {groupedItems.map((group) => {
            const isCollapsible = group.items.length > 1;
            const isOpen = isCollapsible ? openGroups[group.label] !== false : true;
            const groupHasActive = group.items.some((item) => item.id === activeMenu);
            return (
              <div key={group.label} className="space-y-0.5">
                {isCollapsible ? (
                  <button
                    type="button"
                    onClick={() => toggleGroup(group.label)}
                    aria-expanded={isOpen}
                    className={`flex w-full items-center justify-between rounded-lg px-3 py-1.5 text-[9px] font-bold uppercase tracking-[0.14em] transition-colors ${
                      groupHasActive
                        ? 'text-slate-700'
                        : 'text-slate-400 hover:text-slate-600'
                    }`}
                  >
                    <span>{group.label}</span>
                    <ChevronDown
                      className={`h-3.5 w-3.5 transition-transform ${isOpen ? 'rotate-180' : ''}`}
                    />
                  </button>
                ) : (
                  <div className="px-3 pb-0.5 pt-1 text-[9px] font-bold uppercase tracking-[0.14em] text-slate-400">
                    {group.label}
                  </div>
                )}
                {isOpen && (
                  <div className={`space-y-1 ${isCollapsible ? 'border-l border-slate-100 pl-1.5' : ''}`}>
                    {group.items.map(renderNavItem)}
                  </div>
                )}
              </div>
            );
          })}
        </nav>

        {labItems.length > 0 && (
          <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setLabNavOpen((prev) => !prev)}
              aria-expanded={labNavOpen}
              className="flex w-full items-center justify-between rounded-lg px-3 py-1.5 text-[9px] font-bold uppercase tracking-[0.14em] text-slate-400 transition-colors hover:text-slate-600"
            >
              <span>Laboratory Bench</span>
              <ChevronDown
                className={`h-3.5 w-3.5 transition-transform ${labNavOpen ? 'rotate-180' : ''}`}
              />
            </button>
            {labNavOpen && (
              <nav aria-label="Laboratory Navigation" className="space-y-1 border-l border-slate-100 pl-1.5">
                {labItems.map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={`lab-${item.id}`}
                      type="button"
                      onClick={() => {
                        setLabMenu(item.id as LabNavMenu);
                        onSwitchWorkspace?.('laboratory');
                        onCloseMobile?.();
                      }}
                      className="group w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-[13px] font-semibold transition-all duration-150 cursor-pointer text-slate-600 hover:bg-teal-50/70 hover:text-teal-900"
                    >
                      <span className="flex items-center gap-2.5 truncate">
                        <Icon className="w-4 h-4 shrink-0 text-teal-600/70" />
                        <span className="truncate">{item.label}</span>
                      </span>
                    </button>
                  );
                })}
              </nav>
            )}
          </div>
        )}

        {/* Compact RIS/PACS Operational Summary inside Sidebar */}
        {(statPending > 0 || reportingQueueCount > 0 || offlineDevices > 0) && activeUser.role !== 'patient' && (
          <div className="rounded-xl border border-slate-200/80 bg-[#F6F8FC] p-3 space-y-1.5 text-[11px]">
            <div className="flex items-center gap-1.5 font-bold text-slate-700">
              <Bell className={`w-3.5 h-3.5 ${accentText}`} />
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
          <div className={`border rounded-2xl p-4 text-center space-y-2.5 ${
            theme === 'reception'
              ? 'bg-gradient-to-b from-[#FFF7ED] to-[#FFEDD5] border-orange-100/80'
              : theme === 'clinical'
              ? 'bg-gradient-to-b from-[#F5F3FF] to-[#EDE9FE] border-indigo-100/80'
              : 'bg-gradient-to-b from-[#F4F9FF] to-[#EBF3FF] border-blue-100/80'
          }`}>
            <div className={`w-9 h-9 rounded-full bg-white ${accentText} shadow-xs flex items-center justify-center mx-auto`}>
              <Scan className="w-4 h-4" />
            </div>
            <div className="text-xs font-semibold text-slate-700 leading-snug">
              {isReferringClinician ? 'New Patient Referral' : isReception ? 'New Imaging Request' : 'New Imaging Request'}
              <br />
              {isReferringClinician ? 'Send to the facility' : isReception ? 'with eligibility check' : 'or modality schedule'}
            </div>
            <button
              type="button"
              onClick={primaryAction}
              className={`flex w-full items-center justify-center gap-1.5 rounded-xl ${accentBg} py-2 text-xs font-bold text-white ${accentButtonShadow} transition-colors`}
            >
              <Plus className="w-3.5 h-3.5" />
              {primaryLabel}
            </button>
          </div>
        )}

        <SidebarSessionControls accentColor="blue" showAccountControls={false} />
      </div>
    </aside>
  );
};
