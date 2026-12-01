import React, { useEffect, useState } from 'react';
import { FlaskConical, ScanLine } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { getAllowedLabRoles, LaboratoryProvider } from '../../context/LaboratoryContext';
import { RadiologyProvider } from '../../context/RadiologyContext';
import { RadiologyPortalContent } from './RadiologyPortal';
import { LaboratoryPortalContent } from './LaboratoryPortal';

type Workspace = 'radiology' | 'laboratory';

const LAB_ONLY_ROLES = new Set(['lab_scientist', 'lab_manager', 'lab_quality_officer']);
const STORAGE_KEY = 'teapcare:diagnostics-workspace';

/**
 * Top-level diagnostics shell.
 *
 * The patient, billing, audit and identity spine is shared. Radiology and
 * laboratory keep their own departmental workspaces and navigation, while
 * authorised users can move between them without a second account.
 */
export const DiagnosticsPortal: React.FC = () => {
  const { currentTenant, authenticatedUser, currentUser } = useApp();
  const activeUser = authenticatedUser || currentUser;
  const hasLab = currentTenant.subscribedModules.includes('lab');
  const hasRadiology = currentTenant.subscribedModules.includes('radiology');
  const labAllowed = getAllowedLabRoles(activeUser.role).length > 0;
  const isAdmin = activeUser.role === 'super_admin' || activeUser.role === 'org_admin';
  const canSwitch = isAdmin || (hasLab && hasRadiology && labAllowed);

  const [workspace, setWorkspace] = useState<Workspace>(() => {
    if (LAB_ONLY_ROLES.has(activeUser.role)) return 'laboratory';
    if (!hasRadiology && hasLab && labAllowed) return 'laboratory';
    try {
      const stored = sessionStorage.getItem(STORAGE_KEY);
      if (stored === 'laboratory' && (hasLab || isAdmin) && labAllowed) return 'laboratory';
    } catch {
      // Storage can be unavailable in hardened browser modes.
    }
    return 'radiology';
  });

  useEffect(() => {
    if (LAB_ONLY_ROLES.has(activeUser.role)) {
      setWorkspace('laboratory');
      return;
    }
    if (workspace === 'radiology' && !hasRadiology && hasLab && labAllowed && !isAdmin) {
      setWorkspace('laboratory');
    }
    if (workspace === 'laboratory' && (!labAllowed || (!hasLab && !isAdmin))) {
      setWorkspace('radiology');
    }
  }, [activeUser.role, workspace, hasRadiology, hasLab, labAllowed, isAdmin]);

  const chooseWorkspace = (next: Workspace) => {
    setWorkspace(next);
    try {
      sessionStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Storage can be unavailable in hardened browser modes.
    }
  };

  const effectiveWorkspace: Workspace = LAB_ONLY_ROLES.has(activeUser.role)
    ? 'laboratory'
    : workspace === 'laboratory' && !labAllowed
    ? 'radiology'
    : workspace === 'radiology' && !hasRadiology && hasLab && labAllowed && !isAdmin
    ? 'laboratory'
    : workspace;

  if (!canSwitch) {
    return (
      <DiagnosticsProviders>
        {effectiveWorkspace === 'laboratory' ? <LaboratoryPortalContent /> : <RadiologyPortalContent />}
      </DiagnosticsProviders>
    );
  }

  return (
    <DiagnosticsProviders>
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-700/70 bg-[#111827] px-3 py-2">
          <div className="flex items-center gap-1.5 rounded-xl bg-black/25 p-1">
            <button
              type="button"
              onClick={() => chooseWorkspace('radiology')}
              aria-pressed={effectiveWorkspace === 'radiology'}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[11px] font-bold transition ${
                effectiveWorkspace === 'radiology'
                  ? 'bg-[#2589FF] text-white shadow-sm'
                  : 'text-slate-300 hover:bg-white/10 hover:text-white'
              }`}
            >
              <ScanLine className="h-3.5 w-3.5" /> Radiology &amp; PACS
            </button>
            <button
              type="button"
              onClick={() => chooseWorkspace('laboratory')}
              aria-pressed={effectiveWorkspace === 'laboratory'}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[11px] font-bold transition ${
                effectiveWorkspace === 'laboratory'
                  ? 'bg-teal-600 text-white shadow-sm'
                  : 'text-slate-300 hover:bg-white/10 hover:text-white'
              }`}
            >
              <FlaskConical className="h-3.5 w-3.5" /> Laboratory
            </button>
          </div>
          <div className="text-[10px] font-semibold text-slate-400">
            Integrated diagnostics · shared patient, billing and audit spine
          </div>
        </div>

        {effectiveWorkspace === 'laboratory' ? <LaboratoryPortalContent /> : <RadiologyPortalContent />}
      </div>
    </DiagnosticsProviders>
  );
};

const DiagnosticsProviders: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <RadiologyProvider>
    <LaboratoryProvider>{children}</LaboratoryProvider>
  </RadiologyProvider>
);
