import React, { useEffect, useState } from 'react';
import {
  ScanLine,
  CheckCircle2,
  AlertTriangle,
  Info,
  X,
  FilePlus2,
  MonitorPlay,
  UploadCloud,
  CalendarClock,
  Menu,
  PanelLeftOpen,
  PanelLeftClose
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { RadiologyProvider, useRadiology, RADIOLOGY_ROLE_TABS } from '../../context/RadiologyContext';
import { RadiologySidebar } from '../radiology/RadiologySidebar';
import { RadiologyAdminViews } from '../radiology/views/RadiologyAdminViews';
import { RadiologistViews } from '../radiology/views/RadiologistViews';
import { RadiographerViews } from '../radiology/views/RadiographerViews';
import { SonographerViews } from '../radiology/views/SonographerViews';
import { RadReceptionViews } from '../radiology/views/RadReceptionViews';
import { PacsAdminViews } from '../radiology/views/PacsAdminViews';
import { ReferringClinicianViews } from '../radiology/views/ReferringClinicianViews';
import { RadFinanceViews } from '../radiology/views/RadFinanceViews';
import { RadPatientViews } from '../radiology/views/RadPatientViews';
import { RadManagementViews } from '../radiology/views/RadManagementViews';

const RadiologyWorkspace: React.FC = () => {
  const { currentTenant, authenticatedUser, currentUser, patients } = useApp();
  const activeUser = authenticatedUser || currentUser;
  const {
    activeRole,
    allowedRoles,
    setActiveRole,
    activeMenu,
    setActiveMenu,
    activeBranchId,
    examCatalogue,
    createIntegratedImagingRequest,
    toasts,
    dismissToast
  } = useRadiology();

  const [globalSearch, setGlobalSearch] = useState('');
  const [showQuickRequestModal, setShowQuickRequestModal] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const isViewerMenu = activeMenu === 'rad_viewer' || activeMenu === 'ref_images' || activeMenu === 'pat_images';
  const [desktopSidebarHidden, setDesktopSidebarHidden] = useState(false);

  // Automatically collapse desktop sidebar when viewing full DICOM workstation so diagnostic canvas has full width
  useEffect(() => {
    setDesktopSidebarHidden(isViewerMenu);
  }, [isViewerMenu]);

  // Quick Request Modal state
  const tenantPatients = patients.filter((p) => p.tenantId === currentTenant.id);
  const [qrPatientId, setQrPatientId] = useState(tenantPatients[0]?.id || '');
  const [qrExamId, setQrExamId] = useState(examCatalogue[0]?.id || '');
  const [qrPriority, setQrPriority] = useState<'routine' | 'urgent' | 'stat'>('routine');
  const [qrDoctor, setQrDoctor] = useState(activeUser.name || '');
  const [qrHistory, setQrHistory] = useState('');
  const [qrDate, setQrDate] = useState(() => new Date(Date.now() + 3600000).toISOString().slice(0, 16));
  const [qrInsurance, setQrInsurance] = useState('');

  useEffect(() => {
    if (!tenantPatients.some((p) => p.id === qrPatientId)) {
      setQrPatientId(tenantPatients[0]?.id || '');
    }
  }, [tenantPatients, qrPatientId]);

  useEffect(() => {
    if (!examCatalogue.some((ex) => ex.id === qrExamId)) {
      setQrExamId(examCatalogue[0]?.id || '');
    }
  }, [examCatalogue, qrExamId]);

  useEffect(() => {
    setQrDoctor(activeUser.name || '');
  }, [activeUser.name]);

  const activeRoleLabel = RADIOLOGY_ROLE_TABS.find((r) => r.id === activeRole)?.label || 'Radiologist';

  const handleQuickCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!qrPatientId || !qrExamId) return;
    const created = createIntegratedImagingRequest({
      patientId: qrPatientId,
      examId: qrExamId,
      referringDoctor: qrDoctor || activeUser.name,
      clinicalHistory: qrHistory || 'Diagnostic imaging requested via quick launcher.',
      priority: qrPriority,
      scheduledDate: new Date(qrDate).toISOString(),
      branchId: activeBranchId,
      insuranceProvider: qrInsurance.trim() || undefined
    });
    if (created) {
      setQrHistory('');
      setQrInsurance('');
      setShowQuickRequestModal(false);
    }
  };

  return (
    <div className="tc-portal bg-white dark:bg-[#131924] rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs overflow-x-clip flex flex-col lg:flex-row min-h-[calc(100vh-110px)]">
      {!desktopSidebarHidden && (
        <RadiologySidebar
          onQuickRequestClick={() => setShowQuickRequestModal(true)}
          searchQuery={globalSearch}
          onSearchChange={setGlobalSearch}
          mobileOpen={mobileSidebarOpen}
          onCloseMobile={() => setMobileSidebarOpen(false)}
        />
      )}

      {/* Mobile-only sidebar drawer if desktopSidebarHidden is true */}
      {desktopSidebarHidden && mobileSidebarOpen && (
        <div className="lg:hidden">
          <RadiologySidebar
            onQuickRequestClick={() => setShowQuickRequestModal(true)}
            searchQuery={globalSearch}
            onSearchChange={setGlobalSearch}
            mobileOpen={mobileSidebarOpen}
            onCloseMobile={() => setMobileSidebarOpen(false)}
          />
        </div>
      )}

      {/* Main Content Stage (Zero Top Navigation Menus) */}
      <div className="tc-stage flex-1 min-w-0 bg-[#F6F8FC] dark:bg-[#0F141E] flex flex-col">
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
            <button
              type="button"
              onClick={() => setDesktopSidebarHidden((v) => !v)}
              className="hidden lg:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
            >
              {desktopSidebarHidden ? (
                <>
                  <PanelLeftOpen className="w-3.5 h-3.5 text-[#2589FF]" /> Show RIS Sidebar
                </>
              ) : (
                <>
                  <PanelLeftClose className="w-3.5 h-3.5 text-slate-500" /> Expand DICOM Workspace
                </>
              )}
            </button>
            <div className="text-xs text-slate-500 truncate">
              <span className="font-semibold text-slate-900">{activeRoleLabel}</span>
              <span className="mx-1.5" aria-hidden="true">·</span>
              <span className="font-mono">{currentTenant.code}</span>
            </div>
          </div>
          {allowedRoles.length > 1 && (
            <label className="inline-flex items-center gap-2 text-[11px] font-semibold text-slate-500">
              <span className="hidden sm:inline">Workspace role</span>
              <select
                value={activeRole}
                onChange={(event) => setActiveRole(event.target.value as typeof activeRole)}
                className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-bold text-slate-800 focus:outline-none focus:border-teal-500"
              >
                {RADIOLOGY_ROLE_TABS.filter((role) => allowedRoles.includes(role.id)).map((role) => (
                  <option key={role.id} value={role.id}>
                    {role.label}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>

        <div className={`flex-1 ${isViewerMenu ? 'bg-[#070A0D] p-3 sm:p-4' : 'p-5 sm:p-7'}`}>
          {activeRole === 'rad_admin' && <RadiologyAdminViews menu={activeMenu} />}
          {activeRole === 'radiologist' && (
            <RadiologistViews menu={activeMenu} searchQuery={globalSearch} />
          )}
          {activeRole === 'radiographer' && <RadiographerViews menu={activeMenu} />}
          {activeRole === 'sonographer' && <SonographerViews menu={activeMenu} />}
          {activeRole === 'rad_reception' && (
            <RadReceptionViews menu={activeMenu} searchQuery={globalSearch} />
          )}
          {activeRole === 'pacs_admin' && (
            <PacsAdminViews menu={activeMenu} searchQuery={globalSearch} />
          )}
          {activeRole === 'referring_clinician' && (
            <ReferringClinicianViews menu={activeMenu} searchQuery={globalSearch} />
          )}
          {activeRole === 'rad_finance' && (
            <RadFinanceViews menu={activeMenu} searchQuery={globalSearch} />
          )}
          {activeRole === 'rad_patient' && <RadPatientViews menu={activeMenu} />}
          {activeRole === 'rad_management' && <RadManagementViews menu={activeMenu} />}
        </div>
      </div>

      {/* Quick "+ New Request" Modal from Sidebar */}
      {showQuickRequestModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-[2px] flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg p-6 space-y-5 my-8">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Integrated Imaging Request &amp; Worklist Dispatch</h3>
                <p className="text-[11px] text-slate-500">
                  Single entry creates the RIS booking, billing invoice, SMS notification, and DICOM MWL entry.
                </p>
              </div>
              <button type="button" onClick={() => setShowQuickRequestModal(false)}>
                <X className="w-4 h-4 text-slate-400" />
              </button>
            </div>

            {/* Quick Navigation Shortcuts (RBAC Scoped) */}
            <div className="grid grid-cols-3 gap-2 text-xs">
              {allowedRoles.includes('radiologist') && (
                <button
                  type="button"
                  onClick={() => {
                    setActiveRole('radiologist');
                    setActiveMenu('rad_viewer');
                    setShowQuickRequestModal(false);
                  }}
                  className="p-2.5 rounded-xl bg-[#F6F8FC] hover:bg-blue-50 text-left space-y-1 transition-colors"
                >
                  <MonitorPlay className="w-4 h-4 text-[#2589FF]" />
                  <div className="font-bold text-slate-800">DICOM Viewer</div>
                </button>
              )}
              {allowedRoles.includes('radiographer') && (
                <button
                  type="button"
                  onClick={() => {
                    setActiveRole('radiographer');
                    setActiveMenu('tech_uploads');
                    setShowQuickRequestModal(false);
                  }}
                  className="p-2.5 rounded-xl bg-[#F6F8FC] hover:bg-blue-50 text-left space-y-1 transition-colors"
                >
                  <UploadCloud className="w-4 h-4 text-cyan-600" />
                  <div className="font-bold text-slate-800">Upload Study</div>
                </button>
              )}
              {allowedRoles.includes('rad_reception') && (
                <button
                  type="button"
                  onClick={() => {
                    setActiveRole('rad_reception');
                    setActiveMenu('rec_checkins');
                    setShowQuickRequestModal(false);
                  }}
                  className="p-2.5 rounded-xl bg-[#F6F8FC] hover:bg-blue-50 text-left space-y-1 transition-colors"
                >
                  <CalendarClock className="w-4 h-4 text-amber-600" />
                  <div className="font-bold text-slate-800">Check-ins</div>
                </button>
              )}
            </div>

            {tenantPatients.length === 0 ? (
              <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-2">
                <div className="font-bold">No registered patients in {currentTenant.name} yet</div>
                <p>Register a patient in Reception &amp; Scheduling before creating an imaging request.</p>
                {allowedRoles.includes('rad_reception') && (
                  <button
                    type="button"
                    onClick={() => {
                      setActiveRole('rad_reception');
                      setActiveMenu('rec_patients');
                      setShowQuickRequestModal(false);
                    }}
                    className="px-3 py-1.5 rounded-lg bg-[#2589FF] text-white font-bold"
                  >
                    Go to Patient Registration
                  </button>
                )}
              </div>
            ) : (
              <form onSubmit={handleQuickCreateSubmit} className="space-y-3 text-xs border-t border-slate-100 pt-4">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Patient</label>
                  <select
                    value={qrPatientId}
                    onChange={(e) => setQrPatientId(e.target.value)}
                    className="w-full bg-[#F6F8FC] border border-slate-200 rounded-xl px-3 py-2 font-semibold text-slate-900"
                  >
                    {tenantPatients.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.firstName} {p.lastName} · {p.mrn} ({p.age}y/{p.gender})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Examination &amp; Modality</label>
                  <select
                    value={qrExamId}
                    onChange={(e) => setQrExamId(e.target.value)}
                    className="w-full bg-[#F6F8FC] border border-slate-200 rounded-xl px-3 py-2 font-semibold text-slate-900"
                  >
                    {examCatalogue.map((ex) => (
                      <option key={ex.id} value={ex.id}>
                        [{ex.modality}] {ex.code} — {ex.name} ({currentTenant.currency} {ex.price.toFixed(2)})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Priority</label>
                    <select
                      value={qrPriority}
                      onChange={(e) => setQrPriority(e.target.value as 'routine' | 'urgent' | 'stat')}
                      className="w-full bg-[#F6F8FC] border border-slate-200 rounded-xl px-3 py-2 font-semibold text-slate-900"
                    >
                      <option value="routine">Routine</option>
                      <option value="urgent">Urgent</option>
                      <option value="stat">STAT Emergency</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Appointment Date/Time</label>
                    <input
                      type="datetime-local"
                      value={qrDate}
                      onChange={(e) => setQrDate(e.target.value)}
                      className="w-full bg-[#F6F8FC] border border-slate-200 rounded-xl px-3 py-2 font-mono text-slate-900"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Referring Clinician</label>
                    <input
                      value={qrDoctor}
                      onChange={(e) => setQrDoctor(e.target.value)}
                      className="w-full bg-[#F6F8FC] border border-slate-200 rounded-xl px-3 py-2 text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Insurance / HMO (Optional)</label>
                    <input
                      value={qrInsurance}
                      onChange={(e) => setQrInsurance(e.target.value)}
                      placeholder="e.g. NHIS / Acacia Health"
                      className="w-full bg-[#F6F8FC] border border-slate-200 rounded-xl px-3 py-2 text-slate-900"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Clinical Indication</label>
                  <textarea
                    rows={2}
                    value={qrHistory}
                    onChange={(e) => setQrHistory(e.target.value)}
                    placeholder="Clinical suspicion, symptoms, or anatomical focus..."
                    className="w-full bg-[#F6F8FC] border border-slate-200 rounded-xl px-3 py-2 text-slate-900"
                  />
                </div>

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowQuickRequestModal(false)}
                    className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-semibold"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 bg-[#2589FF] hover:bg-blue-600 text-white rounded-xl font-bold flex items-center gap-1.5"
                  >
                    <FilePlus2 className="w-3.5 h-3.5" /> Create Request &amp; Push MWL
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Inline Toast Notifications */}
      {toasts.length > 0 && (
        <div className="fixed bottom-4 right-4 left-4 sm:left-auto z-50 space-y-2 sm:w-full sm:max-w-sm no-print">
          {toasts.map((t) => (
            <div
              key={t.id}
              className={`p-3.5 rounded-xl border shadow-lg flex items-start justify-between gap-2 text-xs font-semibold ${
                t.type === 'success'
                  ? 'bg-emerald-950 text-emerald-50 border-emerald-800'
                  : t.type === 'error'
                  ? 'bg-rose-950 text-rose-50 border-rose-800'
                  : t.type === 'warning'
                  ? 'bg-amber-950 text-amber-50 border-amber-800'
                  : 'bg-slate-900 text-white border-slate-700'
              }`}
            >
              <span className="flex items-center gap-2">
                {t.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                ) : t.type === 'warning' || t.type === 'error' ? (
                  <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                ) : (
                  <Info className="w-4 h-4 text-sky-400 shrink-0" />
                )}
                <span>{t.text}</span>
              </span>
              <button type="button" onClick={() => dismissToast(t.id)} className="opacity-70 hover:opacity-100">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export const RadiologyPortal: React.FC = () => {
  const { currentTenant, toggleTenantModule, authenticatedUser } = useApp();
  const isSubscribed = currentTenant.subscribedModules.includes('radiology');
  const canManageModules =
    authenticatedUser?.role === 'super_admin' || authenticatedUser?.role === 'org_admin';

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

  return (
    <RadiologyProvider>
      <RadiologyWorkspace />
    </RadiologyProvider>
  );
};
