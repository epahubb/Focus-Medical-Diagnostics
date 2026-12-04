import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FlaskConical,
  Info,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  UserCheck,
  X
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  LaboratoryProvider,
  LAB_ROLE_TABS,
  useLaboratory
} from '../../context/LaboratoryContext';
import { LaboratorySidebar } from '../laboratory/LaboratorySidebar';
import { getLaboratoryMenuLabel } from '../../config/laboratoryNavigation';
import { LaboratoryDashboardView } from '../laboratory/views/LaboratoryDashboardView';
import { UnifiedProceduresPricingView } from '../diagnostics/UnifiedProceduresPricingView';
import { LaboratoryOrdersView } from '../laboratory/views/LaboratoryOrdersView';
import { ReceptionServiceRequestsView } from '../radiology/views/ReceptionServiceRequestsView';
import { LaboratorySpecimenView } from '../laboratory/views/LaboratorySpecimenView';
import { LaboratoryResultsView } from '../laboratory/views/LaboratoryResultsView';
import { LaboratoryValidationView } from '../laboratory/views/LaboratoryValidationView';
import { LaboratoryCriticalView } from '../laboratory/views/LaboratoryCriticalView';
import { LaboratoryFinanceView } from '../laboratory/views/LaboratoryFinanceView';
import { LaboratoryAnalyticsView } from '../laboratory/views/LaboratoryAnalyticsView';
import { LaboratoryRecordsView } from '../laboratory/views/LaboratoryRecordsView';
import { StaffCompensationView } from '../compensation/StaffCompensationView';
import { WebsiteCallbackRequestsView } from '../radiology/views/WebsiteCallbackRequestsView';

export const LaboratoryWorkspace: React.FC<{
  onSwitchWorkspace?: (workspace: 'radiology' | 'laboratory') => void;
}> = ({ onSwitchWorkspace }) => {
  const {
    currentTenant,
    authenticatedUser,
    currentUser,
    systemBranding,
    impersonatedBy,
    stopImpersonation,
    logout
  } = useApp();
  const activeUser = authenticatedUser || currentUser;
  const {
    activeRole,
    activeMenu,
    setActiveRole,
    setActiveMenu,
    allowedRoles,
    toasts,
    dismissToast
  } = useLaboratory();

  const [globalSearch, setGlobalSearch] = useState('');
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [desktopSidebarHidden, setDesktopSidebarHidden] = useState(false);
  const [impersonationBusy, setImpersonationBusy] = useState(false);
  const [impersonationError, setImpersonationError] = useState('');

  useEffect(() => {
    setGlobalSearch('');
  }, [activeMenu]);

  const activeRoleLabel =
    LAB_ROLE_TABS.find((role) => role.id === activeRole)?.label || 'Laboratory';

  if (allowedRoles.length === 0) {
    return (
      <div className="flex min-h-[70vh] items-center justify-center px-4">
        <div className="w-full max-w-lg rounded-3xl border border-amber-200 bg-white p-8 text-center shadow-xl">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-amber-200 bg-amber-50 text-amber-700">
            <AlertTriangle className="h-6 w-6" />
          </div>
          <h2 className="mt-4 text-lg font-bold text-slate-900">Laboratory workspace not enabled</h2>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">
            Your account role ({activeUser.designation || activeUser.role}) does not have access to the
            laboratory information system. Ask your Facility Administrator to assign an authorised
            laboratory role.
          </p>
          <button
            type="button"
            onClick={() => void logout()}
            className="mt-5 inline-flex items-center justify-center rounded-xl bg-teal-700 px-4 py-2.5 text-xs font-bold text-white hover:bg-teal-600"
          >
            Sign out
          </button>
        </div>
      </div>
    );
  }

  return (
    <>
      {impersonatedBy && (
        <div className="mb-2 flex flex-col gap-2 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950 shadow-sm sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2">
            <UserCheck className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
            <div>
              <div className="font-bold">
                Audited impersonation active: {activeUser.name} ({activeRole})
              </div>
              <div className="text-[11px] text-amber-800">
                Signed in as {activeUser.email}. Every laboratory action is recorded. Return to{' '}
                <strong>{impersonatedBy.name}</strong> when finished.
              </div>
              {impersonationError && (
                <div className="mt-1 text-[11px] font-semibold text-rose-700">{impersonationError}</div>
              )}
            </div>
          </div>
          <button
            type="button"
            disabled={impersonationBusy}
            onClick={async () => {
              setImpersonationBusy(true);
              setImpersonationError('');
              const result = await stopImpersonation();
              setImpersonationBusy(false);
              if (!result.ok) {
                setImpersonationError(result.error || 'Could not return to the administrator account.');
              }
            }}
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-amber-700 px-3 py-2 text-[11px] font-bold text-white hover:bg-amber-800 disabled:opacity-60"
          >
            <LogOut className="h-3.5 w-3.5" />
            {impersonationBusy ? 'Returning…' : 'Return to my account'}
          </button>
        </div>
      )}

      <div className="tc-portal bg-white dark:bg-[#131924] rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs overflow-x-clip flex flex-col lg:flex-row min-h-[calc(100vh-110px)]">
        {!desktopSidebarHidden && (
          <LaboratorySidebar
            searchQuery={globalSearch}
            onSearchChange={setGlobalSearch}
            mobileOpen={mobileSidebarOpen}
            onCloseMobile={() => setMobileSidebarOpen(false)}
            onSwitchWorkspace={onSwitchWorkspace}
          />
        )}

        {desktopSidebarHidden && mobileSidebarOpen && (
          <div className="lg:hidden">
            <LaboratorySidebar
              searchQuery={globalSearch}
              onSearchChange={setGlobalSearch}
              mobileOpen={mobileSidebarOpen}
              onCloseMobile={() => setMobileSidebarOpen(false)}
              onSwitchWorkspace={onSwitchWorkspace}
            />
          </div>
        )}

        <div
          className="tc-stage flex-1 min-w-0 bg-[#F6F8FC] dark:bg-[#0F141E] flex flex-col"
          style={
            systemBranding.facilityPortalBgUrl
              ? {
                  backgroundImage: `linear-gradient(rgba(255,255,255,0.88), rgba(255,255,255,0.88)), url("${systemBranding.facilityPortalBgUrl}")`,
                  backgroundSize: 'cover',
                  backgroundPosition: 'center',
                  backgroundAttachment: 'fixed'
                }
              : undefined
          }
        >
          <div className="px-4 sm:px-6 pt-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                onClick={() => setMobileSidebarOpen((open) => !open)}
                className="lg:hidden p-2 rounded-xl border border-slate-200 bg-white text-slate-600"
                aria-label="Toggle laboratory sidebar"
              >
                <Menu className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setDesktopSidebarHidden((hidden) => !hidden)}
                className="hidden lg:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700"
              >
                {desktopSidebarHidden ? (
                  <>
                    <PanelLeftOpen className="w-3.5 h-3.5 text-[#2589FF]" /> Show Sidebar
                  </>
                ) : (
                  <>
                    <PanelLeftClose className="w-3.5 h-3.5 text-slate-500" /> Hide Sidebar
                  </>
                )}
              </button>
              <div className="min-w-0 truncate text-xs text-slate-500">
                <span className="font-semibold text-slate-900">{activeRoleLabel}</span>
                <span className="mx-1.5" aria-hidden="true">·</span>
                <span className="font-semibold text-slate-700">
                  {getLaboratoryMenuLabel(activeRole, activeMenu)}
                </span>
                <span className="mx-1.5" aria-hidden="true">·</span>
                <span className="font-mono">{currentTenant.code}</span>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {activeUser.role === 'super_admin' && allowedRoles.length > 1 && (
                <select
                  value={activeRole}
                  onChange={(event) => setActiveRole(event.target.value as typeof activeRole)}
                  aria-label="Switch laboratory workspace"
                  className="max-w-[210px] rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10px] font-bold text-slate-700 focus:border-[#2589FF] focus:outline-none"
                >
                  {allowedRoles.map((role) => (
                    <option key={role} value={role}>
                      {LAB_ROLE_TABS.find((tab) => tab.id === role)?.label || role}
                    </option>
                  ))}
                </select>
              )}
              <span className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-slate-500">
                Secure LIS
              </span>
            </div>
          </div>

          <div className="flex-1 p-5 sm:p-7">
            {activeMenu === 'dashboard' && <LaboratoryDashboardView />}
            {activeMenu === 'test_catalogue' && (
              <UnifiedProceduresPricingView />
            )}
            {(activeMenu === 'service_requested' || activeMenu === 'clin_request_new') && (
              <ReceptionServiceRequestsView initialSearch={globalSearch} />
            )}
            {activeMenu === 'requests_orders' && (
              <LaboratoryOrdersView searchQuery={globalSearch} worklistOnly />
            )}
            {activeMenu === 'sample_collection' && (
              <LaboratorySpecimenView mode="collection" searchQuery={globalSearch} />
            )}
            {activeMenu === 'specimen_reception' && (
              <LaboratorySpecimenView mode="reception" searchQuery={globalSearch} />
            )}
            {activeMenu === 'result_entry' && (
              <LaboratoryResultsView searchQuery={globalSearch} />
            )}
            {activeMenu === 'validation_queue' && (
              <LaboratoryValidationView searchQuery={globalSearch} />
            )}
            {(activeMenu === 'critical_results' || activeMenu === 'clin_critical') && (
              <LaboratoryCriticalView searchQuery={globalSearch} />
            )}
            {activeMenu === 'billing_finance' && (
              <LaboratoryFinanceView searchQuery={globalSearch} />
            )}
            {activeMenu === 'analytics_reports' && <LaboratoryAnalyticsView />}
            {activeMenu === 'staff_compensation' && <StaffCompensationView />}
            {activeMenu === 'website_requests' && <WebsiteCallbackRequestsView />}
            {[
              'clin_pending',
              'clin_reports',
              'pat_requests',
              'pat_tracking',
              'pat_reports'
            ].includes(activeMenu) && (
              <LaboratoryRecordsView menu={activeMenu} searchQuery={globalSearch} />
            )}
          </div>
        </div>

        {toasts.length > 0 && (
          <div
            role="status"
            aria-live="polite"
            className="no-print fixed bottom-4 left-4 right-4 z-50 space-y-2 sm:left-auto sm:w-full sm:max-w-sm"
          >
            {toasts.map((toast) => (
              <div
                key={toast.id}
                className={`p-3.5 rounded-xl border shadow-lg flex items-start justify-between gap-2 text-xs font-semibold ${
                  toast.type === 'success'
                    ? 'bg-emerald-950 text-emerald-50 border-emerald-800'
                    : toast.type === 'error'
                    ? 'bg-rose-950 text-rose-50 border-rose-800'
                    : toast.type === 'warning'
                    ? 'bg-amber-950 text-amber-50 border-amber-800'
                    : 'bg-slate-900 text-white border-slate-700'
                }`}
              >
                <span className="flex items-center gap-2">
                  {toast.type === 'success' ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  ) : toast.type === 'warning' || toast.type === 'error' ? (
                    <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                  ) : (
                    <Info className="w-4 h-4 text-sky-400 shrink-0" />
                  )}
                  <span>{toast.text}</span>
                </span>
                <button
                  type="button"
                  onClick={() => dismissToast(toast.id)}
                  className="opacity-70 hover:opacity-100"
                  aria-label="Dismiss notification"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </>
  );
};

export const LaboratoryPortalContent: React.FC<{
  onSwitchWorkspace?: (workspace: 'radiology' | 'laboratory') => void;
}> = ({ onSwitchWorkspace }) => {
  const { currentTenant, toggleTenantModule, authenticatedUser, currentUser } = useApp();
  const activeUser = authenticatedUser || currentUser;
  const isSubscribed = currentTenant.subscribedModules.includes('lab');
  const canManageModules = activeUser.role === 'super_admin' || activeUser.role === 'org_admin';

  if (!isSubscribed) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-8 shadow-2xs text-center max-w-2xl mx-auto my-12">
        <div className="w-12 h-12 rounded-full bg-teal-50 text-teal-700 flex items-center justify-center mx-auto mb-4">
          <FlaskConical className="w-6 h-6" />
        </div>
        <h2 className="text-xl font-bold text-slate-900 mb-2">
          Laboratory Information Management System (LIMS)
        </h2>
        <p className="text-xs text-slate-600 leading-relaxed mb-6">
          The Laboratory module is currently disabled for <strong>{currentTenant.name}</strong>. Activate it
          to unlock the test catalogue, requisitions, specimen chain of custody, result entry, clinical
          validation and signed laboratory reports.
        </p>
        {canManageModules ? (
          <button
            type="button"
            onClick={() => toggleTenantModule(currentTenant.id, 'lab')}
            className="px-5 py-2.5 bg-teal-700 hover:bg-teal-600 text-white rounded-xl text-xs font-bold shadow-xs transition-colors"
          >
            Activate Laboratory Module for this Facility
          </button>
        ) : (
          <div className="inline-block px-4 py-2 rounded-xl bg-slate-100 text-slate-600 text-xs font-semibold">
            Contact your Facility Administrator to enable the Laboratory module.
          </div>
        )}
      </div>
    );
  }

  return <LaboratoryWorkspace onSwitchWorkspace={onSwitchWorkspace} />;
};

export const LaboratoryPortal: React.FC = () => (
  <LaboratoryProvider>
    <LaboratoryPortalContent />
  </LaboratoryProvider>
);
