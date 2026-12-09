import React, { useEffect, useState } from 'react';
import {
  ScanLine,
  CheckCircle2,
  AlertTriangle,
  Info,
  X,
  Menu,
  MessageSquare,
  PanelLeftOpen,
  PanelLeftClose,
  UserCheck,
  LogOut
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { RadiologyProvider, useRadiology, RADIOLOGY_ROLE_TABS } from '../../context/RadiologyContext';
import { RadiologySidebar } from '../radiology/RadiologySidebar';
import { getRadiologyMenuLabel } from '../../config/radiologyNavigation';
import { RadiologyAdminViews } from '../radiology/views/RadiologyAdminViews';
import { RadiologistViews } from '../radiology/views/RadiologistViews';
import { RadiographerViews } from '../radiology/views/RadiographerViews';
import { SonographyTechnicianViews } from '../radiology/views/SonographerViews';
import { SonographerReportingViews } from '../radiology/views/SonographerReportingViews';
import { RadReceptionViews } from '../radiology/views/RadReceptionViews';
import { PacsAdminViews } from '../radiology/views/PacsAdminViews';
import { ReferringClinicianViews } from '../radiology/views/ReferringClinicianViews';
import { RadFinanceViews } from '../radiology/views/RadFinanceViews';
import { RadPatientViews } from '../radiology/views/RadPatientViews';
import { RadManagementViews } from '../radiology/views/RadManagementViews';
import { PacsConnectionAlert } from '../radiology/views/PacsConnectionAlert';

export const RadiologyWorkspace: React.FC<{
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
    setActiveMenu,
    setActiveRole,
    allowedRoles,
    isCustomRole,
    navigationItems,
    toasts,
    dismissToast
  } = useRadiology();

  const [globalSearch, setGlobalSearch] = useState('');
  const [impersonationBusy, setImpersonationBusy] = useState(false);
  const [impersonationError, setImpersonationError] = useState('');
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const isViewerMenu = activeMenu === 'rad_viewer' || activeMenu === 'ref_images' || activeMenu === 'pat_images';
  const [desktopSidebarHidden, setDesktopSidebarHidden] = useState(false);

  // Automatically collapse the desktop sidebar for full-width DICOM workstations.
  // Referring clinicians keep their navigation because they have no dedicated
  // diagnostic interpretation workspace.
  useEffect(() => {
    setDesktopSidebarHidden(isViewerMenu && activeRole !== 'referring_clinician');
  }, [isViewerMenu, activeRole]);

  const activeRoleLabel = isCustomRole
    ? activeUser.designation || activeUser.role.replace(/_/g, ' ')
    : RADIOLOGY_ROLE_TABS.find((r) => r.id === activeRole)?.label || 'Radiologist';
  const activeMenuLabel =
    navigationItems.find((item) => item.id === activeMenu)?.label ||
    getRadiologyMenuLabel(activeRole, activeMenu);

  const isReceptionWorkspace = activeRole === 'rad_reception';
  const isClinicalWorkspace = ['radiographer', 'radiologist', 'sonographer', 'sono_technician'].includes(
    activeRole
  );
  const portalTheme: 'reception' | 'clinical' | 'default' = isReceptionWorkspace
    ? 'reception'
    : isClinicalWorkspace
    ? 'clinical'
    : 'default';
  const portalShellClass =
    portalTheme === 'reception'
      ? 'bg-[#FFF8F1] border-orange-100'
      : portalTheme === 'clinical'
      ? 'bg-[#F5F3FF] border-indigo-100'
      : 'bg-white border-slate-200/80';
  const stageClass =
    portalTheme === 'reception'
      ? 'bg-[#FFF7ED]'
      : portalTheme === 'clinical'
      ? 'bg-[#F6F4FF]'
      : 'bg-[#F6F8FC]';

  if (allowedRoles.length === 0) {
    return (
      <div className="flex min-h-[70vh] items-center justify-center px-4">
        <div className="w-full max-w-lg rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-xl">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-amber-200 bg-amber-50 text-amber-700">
            <AlertTriangle className="h-6 w-6" />
          </div>
          <h2 className="mt-4 text-lg font-bold text-slate-900">Radiology workspace not enabled</h2>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">
            Your account role ({activeUser.designation || activeUser.role}) does not have access to the radiology
            information system. Ask your Facility Administrator to grant the appropriate role, or sign out and use an
            authorised account.
          </p>
          <button
            type="button"
            onClick={() => {
              void logout();
            }}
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
                Signed in as {activeUser.email}. Every action is recorded. Return to{' '}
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

      <div className={`tc-portal ${portalShellClass} dark:bg-[#131924] rounded-2xl border shadow-xs overflow-x-clip flex flex-col lg:flex-row min-h-[calc(100vh-110px)]`}>
      {!desktopSidebarHidden && (
        <RadiologySidebar

          searchQuery={globalSearch}
          onSearchChange={setGlobalSearch}
          mobileOpen={mobileSidebarOpen}
          onCloseMobile={() => setMobileSidebarOpen(false)}
          onSwitchWorkspace={onSwitchWorkspace}
          theme={portalTheme}
        />
      )}

      {/* Mobile-only sidebar drawer if desktopSidebarHidden is true */}
      {desktopSidebarHidden && mobileSidebarOpen && (
        <div className="lg:hidden">
          <RadiologySidebar

            searchQuery={globalSearch}
            onSearchChange={setGlobalSearch}
            mobileOpen={mobileSidebarOpen}
            onCloseMobile={() => setMobileSidebarOpen(false)}
            onSwitchWorkspace={onSwitchWorkspace}
            theme={portalTheme}
          />
        </div>
      )}

      {/* Main Content Stage (Zero Top Navigation Menus) */}
      <div
        className={`tc-stage flex-1 min-w-0 ${stageClass} dark:bg-[#0F141E] flex flex-col`}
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
        {/* Compact Mobile Drawer Trigger + DICOM Full-Width Sidebar Toggle */}
        <div className="px-4 sm:px-6 pt-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileSidebarOpen((v) => !v)}
              className="lg:hidden p-2 rounded-xl border border-slate-200 bg-white text-slate-600 cursor-pointer"
              aria-label="Toggle radiology sidebar"
            >
              <Menu className="w-4 h-4" />
            </button>
            {activeRole !== 'referring_clinician' && (
              <button
                type="button"
                onClick={() => setDesktopSidebarHidden((v) => !v)}
                className="hidden lg:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                {desktopSidebarHidden ? (
                  <>
                    <PanelLeftOpen className="w-3.5 h-3.5 text-[#2589FF]" /> Show Sidebar
                  </>
                ) : (
                  <>
                    <PanelLeftClose className="w-3.5 h-3.5 text-slate-500" />
                    {isViewerMenu ? 'Expand DICOM Workspace' : 'Hide Sidebar'}
                  </>
                )}
              </button>
            )}
            <div className="min-w-0 truncate text-xs text-slate-500">
              <span className="font-semibold text-slate-900">{activeRoleLabel}</span>
              <span className="mx-1.5" aria-hidden="true">·</span>
              <span className="font-semibold text-slate-700">{activeMenuLabel}</span>
              <span className="mx-1.5" aria-hidden="true">·</span>
              <span className="font-mono">{currentTenant.code}</span>
            </div>
            {activeUser.role === 'super_admin' && allowedRoles.length > 1 && (
              <select
                value={activeRole}
                onChange={(event) => setActiveRole(event.target.value as typeof activeRole)}
                aria-label="Switch radiology workspace"
                className="max-w-[190px] rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10px] font-bold text-slate-700 focus:border-[#2589FF] focus:outline-none"
              >
                {allowedRoles.map((role) => (
                  <option key={role} value={role}>
                    {RADIOLOGY_ROLE_TABS.find((tab) => tab.id === role)?.label || role}
                  </option>
                ))}
              </select>
            )}
          </div>
          <span className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-slate-500">
            Secure workspace
          </span>
        </div>

        <div className={`flex-1 ${isViewerMenu ? 'bg-[#070A0D] p-3 sm:p-4' : 'p-5 sm:p-7'}`}>
          {activeRole === 'pacs_admin' &&
            activeMenu !== 'pacs_connect_guide' && <PacsConnectionAlert />}
          {activeMenu === 'admin_security' ? (
            <RadiologyAdminViews menu={activeMenu} />
          ) : (
            <>
              {(activeRole === 'rad_admin' ||
                activeRole === 'platform_admin' ||
                activeRole === 'rad_marketing') && <RadiologyAdminViews menu={activeMenu} />}
              {activeRole === 'radiologist' && (
                <RadiologistViews menu={activeMenu} searchQuery={globalSearch} />
              )}
              {activeRole === 'radiographer' && <RadiographerViews menu={activeMenu} />}
              {activeRole === 'sonographer' && <SonographerReportingViews menu={activeMenu} />}
              {activeRole === 'sono_technician' && <SonographyTechnicianViews menu={activeMenu} />}
              {activeRole === 'rad_reception' && (
                <RadReceptionViews menu={activeMenu} searchQuery={globalSearch} />
              )}
              {activeRole === 'pacs_admin' && (
                <PacsAdminViews menu={activeMenu} searchQuery={globalSearch} />
              )}
              {activeRole === 'referring_clinician' && (
                <ReferringClinicianViews menu={activeMenu} searchQuery={globalSearch} />
              )}
              {(activeRole === 'rad_finance' || activeRole === 'rad_cashier') && (
                <RadFinanceViews menu={activeMenu} searchQuery={globalSearch} />
              )}
              {activeRole === 'rad_patient' && <RadPatientViews menu={activeMenu} />}
              {activeRole === 'rad_management' && <RadManagementViews menu={activeMenu} />}
            </>
          )}
        </div>
      </div>

      {/* Message box for system feedback */}
      {toasts.length > 0 && (
        <div
          role="status"
          aria-live="polite"
          className="no-print fixed bottom-4 right-4 z-50 w-full max-w-sm overflow-hidden border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-[#131924]"
        >
          <div className="flex items-center justify-between border-b border-slate-100 px-3 py-2 dark:border-slate-800">
            <span className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-[0.14em] text-slate-600 dark:text-slate-300">
              <MessageSquare className="h-3.5 w-3.5 text-blue-600" /> Messages
              <span className="border border-slate-200 px-1.5 py-0.5 text-[9px] font-bold text-slate-500 dark:border-slate-700 dark:text-slate-400">
                {toasts.length}
              </span>
            </span>
            <button
              type="button"
              onClick={() => toasts.forEach((toast) => dismissToast(toast.id))}
              className="text-[9px] font-bold uppercase tracking-wide text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
            >
              Clear all
            </button>
          </div>
          <div className="max-h-72 divide-y divide-slate-100 overflow-y-auto dark:divide-slate-800">
            {toasts.map((t) => (
              <div key={t.id} className="flex items-start gap-2.5 px-3 py-2.5">
                <span
                  className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center border ${
                    t.type === 'success'
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-600 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
                      : t.type === 'error'
                      ? 'border-rose-200 bg-rose-50 text-rose-600 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-300'
                      : t.type === 'warning'
                      ? 'border-amber-200 bg-amber-50 text-amber-600 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300'
                      : 'border-blue-200 bg-blue-50 text-blue-600 dark:border-blue-800 dark:bg-blue-950/40 dark:text-blue-300'
                  }`}
                >
                  {t.type === 'success' ? (
                    <CheckCircle2 className="h-3.5 w-3.5" />
                  ) : t.type === 'warning' || t.type === 'error' ? (
                    <AlertTriangle className="h-3.5 w-3.5" />
                  ) : (
                    <Info className="h-3.5 w-3.5" />
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  <div
                    className={`text-[9px] font-black uppercase tracking-wide ${
                      t.type === 'success'
                        ? 'text-emerald-600 dark:text-emerald-300'
                        : t.type === 'error'
                        ? 'text-rose-600 dark:text-rose-300'
                        : t.type === 'warning'
                        ? 'text-amber-600 dark:text-amber-300'
                        : 'text-blue-600 dark:text-blue-300'
                    }`}
                  >
                    {t.type}
                  </div>
                  <div className="text-[11px] font-semibold leading-snug text-slate-700 dark:text-slate-200">
                    {t.text}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => dismissToast(t.id)}
                  className="shrink-0 text-slate-300 hover:text-slate-600 dark:text-slate-600 dark:hover:text-slate-300"
                  aria-label="Dismiss message"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
      </div>
    </>
  );
};

export const RadiologyPortalContent: React.FC<{ onSwitchWorkspace?: (workspace: 'radiology' | 'laboratory') => void }> = ({
  onSwitchWorkspace
}) => {
  const { currentTenant, toggleTenantModule, authenticatedUser, currentUser } = useApp();
  const activeUser = authenticatedUser || currentUser;
  const isSubscribed = currentTenant.subscribedModules.includes('radiology');
  const canManageModules = activeUser.role === 'super_admin' || activeUser.role === 'org_admin';

  if (!isSubscribed) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-8 shadow-2xs text-center max-w-2xl mx-auto my-12">
        <div className="w-12 h-12 rounded-full bg-blue-50 text-[#2589FF] flex items-center justify-center mx-auto mb-4">
          <ScanLine className="w-6 h-6" />
        </div>
        <h2 className="text-xl font-bold text-slate-900 mb-2">
          Radiology Information System (RIS), PACS &amp; DICOM Viewer
        </h2>
        <p className="text-xs text-slate-600 leading-relaxed mb-6">
          The Radiology &amp; PACS module is currently disabled for <strong>{currentTenant.name}</strong>. Activate it to unlock RIS scheduling, DICOM Viewer, Radiologist reporting, Radiographer &amp; Sonographer acquisition, PACS management, and Billing.
        </p>
        {canManageModules ? (
          <button
            type="button"
            onClick={() => toggleTenantModule(currentTenant.id, 'radiology')}
            className="px-5 py-2.5 bg-[#2589FF] hover:bg-blue-600 text-white rounded-xl text-xs font-bold shadow-xs transition-colors cursor-pointer"
          >
            Activate RIS / PACS &amp; DICOM Module for this Facility
          </button>
        ) : (
          <div className="inline-block px-4 py-2 rounded-xl bg-slate-100 text-slate-600 text-xs font-semibold">
            Contact your Facility Administrator to enable the Radiology module.
          </div>
        )}
      </div>
    );
  }

  return <RadiologyWorkspace onSwitchWorkspace={onSwitchWorkspace} />;
};

export const RadiologyPortal: React.FC = () => (
  <RadiologyProvider>
    <RadiologyPortalContent />
  </RadiologyProvider>
);
