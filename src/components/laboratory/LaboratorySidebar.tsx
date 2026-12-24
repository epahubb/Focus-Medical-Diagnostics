import React from 'react';
import { FlaskConical, Plus, Search, X } from 'lucide-react';
import type { LabNavMenu } from '../../types/laboratory';
import { LABORATORY_NAVIGATION } from '../../config/laboratoryNavigation';
import { RADIOLOGY_NAVIGATION } from '../../config/radiologyNavigation';
import { roleHasPermission } from '../../config/rbacCatalog';
import { useApp } from '../../context/AppContext';
import { useLaboratory } from '../../context/LaboratoryContext';
import { useRadiology } from '../../context/RadiologyContext';
import { SidebarSessionControls } from '../navigation/SidebarSessionControls';
import { SharedDiagnosticsNav } from '../navigation/SharedDiagnosticsNav';
import {
  getVisibleSharedMenuAliases,
  resolveSharedDiagnosticsMenu
} from '../../config/sharedDiagnosticsNavigation';
import type { RadiologyNavMenu } from '../../types/radiology';

type MenuBadge = {
  badge?: number | string;
  badgeTone?: 'amber' | 'rose' | 'emerald' | 'slate';
};

interface LaboratorySidebarProps {
  searchQuery: string;
  onSearchChange: (value: string) => void;
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
  onSwitchWorkspace?: (workspace: 'radiology' | 'laboratory') => void;
}

export const LaboratorySidebar: React.FC<LaboratorySidebarProps> = ({
  searchQuery,
  onSearchChange,
  mobileOpen = false,
  onCloseMobile,
  onSwitchWorkspace
}) => {
  const { currentTenant, systemBranding, authenticatedUser, currentUser, labOrders } = useApp();
  const {
    activeRole,
    activeMenu,
    setActiveMenu,
    specimens,
    criticalAlerts,
    orderMetaMap
  } = useLaboratory();
  const {
    activeRole: radRole,
    setActiveMenu: setRadMenu,
    allowedRoles: radAllowedRoles
  } = useRadiology();
  const activeUser = authenticatedUser || currentUser;
  const brandName = systemBranding.systemName?.trim() || 'Focus Medical Diagnostics';

  const tenantOrders = labOrders.filter((order) => order.tenantId === currentTenant.id);
  const awaitingCollection = specimens.filter(
    (specimen) => specimen.status === 'awaiting_collection'
  ).length;
  const awaitingReception = specimens.filter(
    (specimen) => specimen.status === 'collected' || specimen.status === 'in_transit'
  ).length;
  const resultQueue = tenantOrders.filter(
    (order) =>
      order.status === 'sample_collected' ||
      order.status === 'in_progress' ||
      order.status === 'partially_released' ||
      orderMetaMap[order.id]?.approvalStage === 'returned_for_correction'
  ).length;
  const validationQueue = tenantOrders.filter((order) => {
    const stage = orderMetaMap[order.id]?.approvalStage;
    return stage === 'preliminary_submitted' || stage === 'technically_verified';
  }).length;
  const criticalCount = criticalAlerts.filter((alert) => !alert.acknowledged).length;

  const badgeFor = (id: LabNavMenu): MenuBadge => {
    switch (id) {
      case 'requests_orders':
      case 'service_requested':
        return tenantOrders.length ? { badge: tenantOrders.length, badgeTone: 'slate' } : {};
      case 'sample_collection':
        return awaitingCollection ? { badge: awaitingCollection, badgeTone: 'amber' } : {};
      case 'specimen_reception':
        return awaitingReception ? { badge: awaitingReception, badgeTone: 'amber' } : {};
      case 'result_entry':
        return resultQueue ? { badge: resultQueue, badgeTone: 'amber' } : {};
      case 'validation_queue':
        return validationQueue ? { badge: validationQueue, badgeTone: 'rose' } : {};
      case 'critical_results':
      case 'clin_critical':
        return criticalCount ? { badge: criticalCount, badgeTone: 'rose' } : {};
      default:
        return {};
    }
  };

  const items = LABORATORY_NAVIGATION[activeRole]
    .filter(
      (item) =>
        !item.permission ||
        roleHasPermission(activeUser.role, item.permission, currentTenant.rolePermissions)
    )
    .map((item) => ({ ...item, ...badgeFor(item.id) }));

  const visibleSharedMenuIds = getVisibleSharedMenuAliases(
    activeUser.role,
    currentTenant.rolePermissions,
    radRole
  );
  const radItems =
    radAllowedRoles.length > 0
      ? RADIOLOGY_NAVIGATION[radRole]
          .filter(
            (item) =>
              !item.permission ||
              roleHasPermission(activeUser.role, item.permission, currentTenant.rolePermissions)
          )
          .filter((item) => !visibleSharedMenuIds.has(item.id))
      : [];

  const supportsSearch = [
    'requests_orders',
    'service_requested',
    'result_entry',
    'validation_queue',
    'critical_results',
    'clin_pending',
    'clin_reports',
    'pat_requests',
    'pat_reports'
  ].includes(activeMenu);

  const canCreate = roleHasPermission(
    activeUser.role,
    'lab.order.create',
    currentTenant.rolePermissions
  );
  const canCreateHere = canCreate && ['lab_admin', 'lab_reception', 'lab_clinician'].includes(activeRole);

  return (
    <aside
      className={`${
        mobileOpen ? 'flex' : 'hidden'
      } lg:flex flex-col justify-between w-full lg:w-64 shrink-0 lg:sticky lg:top-4 lg:max-h-[calc(100vh-2rem)] lg:overflow-y-auto bg-white dark:bg-[#131924] border-b lg:border-b-0 lg:border-r border-slate-200/80 dark:border-slate-800 p-5 gap-5`}
    >
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2.5 min-w-0">
            {systemBranding.logoUrl ? (
              <img
                src={systemBranding.logoUrl}
                alt={brandName}
                className="w-9 h-9 rounded-xl object-contain bg-white border border-slate-200 p-1 shrink-0"
              />
            ) : (
              <div className="w-9 h-9 rounded-xl bg-teal-700 text-white flex items-center justify-center shrink-0">
                <FlaskConical className="w-4 h-4" />
              </div>
            )}
            <div className="min-w-0">
              <span className="block text-[13px] font-extrabold leading-tight tracking-tight text-slate-900 dark:text-white">
                {brandName} LIS
              </span>
              <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 block truncate">
                {currentTenant.code} · LIMS &amp; Pathology
              </span>
            </div>
          </div>
          {onCloseMobile && (
            <button
              type="button"
              onClick={onCloseMobile}
              className="lg:hidden p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
              aria-label="Close laboratory sidebar"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {supportsSearch && (
          <div className="relative">
            <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
            <input
              value={searchQuery}
              onChange={(event) => onSearchChange(event.target.value)}
              placeholder="Search patients, orders or tests…"
              aria-label="Search the laboratory workspace"
              className="w-full rounded-xl border border-slate-200/80 bg-[#F6F8FC] py-1.5 pl-8 pr-3 text-xs text-slate-800 placeholder-slate-400 focus:border-[#2589FF] focus:bg-white focus:outline-none"
            />
          </div>
        )}

        <div>
          <span className="text-[11px] font-semibold text-slate-500 px-1 block mb-1">
            Facility
          </span>
          <div className="rounded-xl border border-slate-200/80 bg-white px-3 py-2 text-xs font-semibold text-slate-700">
            {currentTenant.name}
          </div>
        </div>

        {canCreateHere && (
          <button
            type="button"
            onClick={() => {
              setActiveMenu(activeRole === 'lab_clinician' ? 'clin_request_new' : 'service_requested');
              window.setTimeout(() => window.dispatchEvent(new Event('teapcare:open-service-request')), 30);
            }}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-teal-700 px-3 py-2 text-xs font-bold text-white hover:bg-teal-800"
          >
            <Plus className="h-3.5 w-3.5" /> New Service Request
          </button>
        )}

        {/* Shared cross-cutting menus, available when the user also has a radiology workspace */}
        {radAllowedRoles.length > 0 && (
          <div className="border-t border-slate-100 pt-1 dark:border-slate-800">
            <SharedDiagnosticsNav
              radiologyRole={radRole}
              onOpen={(item) => {
                setRadMenu(resolveSharedDiagnosticsMenu(item, radRole) as RadiologyNavMenu);
                onSwitchWorkspace?.('radiology');
                onCloseMobile?.();
              }}
            />
          </div>
        )}

        <nav aria-label="Laboratory Navigation" className="space-y-1 pt-2 border-t border-slate-100 dark:border-slate-800">
          {items.map((item) => {
            const Icon = item.icon;
            const active = activeMenu === item.id;
            const badgeTone =
              item.badgeTone === 'rose'
                ? 'bg-rose-100 text-rose-700'
                : item.badgeTone === 'amber'
                ? 'bg-amber-100 text-amber-800'
                : item.badgeTone === 'emerald'
                ? 'bg-emerald-100 text-emerald-700'
                : 'bg-slate-100 text-slate-600';
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveMenu(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`group w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-[13px] font-semibold transition-colors ${
                  active
                    ? 'bg-teal-50 text-teal-900 dark:bg-teal-950/50 dark:text-teal-100'
                    : 'text-slate-600 hover:bg-slate-50/90 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/50 dark:hover:text-white'
                }`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-teal-700 dark:text-teal-300' : 'text-slate-400'}`} />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.badge !== undefined && item.badge !== 0 && (
                  <span className={`rounded-full px-1.5 py-0.5 text-[9px] font-bold ${badgeTone}`}>
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {radItems.length > 0 && (
          <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
            <div className="px-1 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Radiology &amp; PACS
            </div>
            <nav aria-label="Radiology Navigation" className="space-y-1">
              {radItems.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={`rad-${item.id}`}
                    type="button"
                    onClick={() => {
                      setRadMenu(item.id as RadiologyNavMenu);
                      onSwitchWorkspace?.('radiology');
                      onCloseMobile?.();
                    }}
                    className="group w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-[13px] font-semibold transition-all duration-150 cursor-pointer text-slate-600 hover:bg-blue-50/70 hover:text-blue-900"
                  >
                    <span className="flex items-center gap-2.5 truncate">
                      <Icon className="w-4 h-4 shrink-0 text-[#2589FF]/70" />
                      <span className="truncate">{item.label}</span>
                    </span>
                  </button>
                );
              })}
            </nav>
          </div>
        )}
      </div>

      <SidebarSessionControls accentColor="teal" facilityLabel="Laboratory Facility" />
    </aside>
  );
};
