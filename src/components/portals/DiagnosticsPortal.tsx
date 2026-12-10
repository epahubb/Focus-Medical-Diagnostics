import React, { useEffect, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { getAllowedLabRoles, LaboratoryProvider } from '../../context/LaboratoryContext';
import { RadiologyProvider } from '../../context/RadiologyContext';
import { StaffCompensationProvider } from '../../context/StaffCompensationContext';
import { RadiologyPortalContent } from './RadiologyPortal';
import { LaboratoryPortalContent } from './LaboratoryPortal';
import { CombinedDiagnosticsWorkspace } from '../diagnostics/CombinedDiagnosticsWorkspace';
import { GlobalAlertModal } from '../common/GlobalAlertModal';

type Workspace = 'radiology' | 'laboratory' | 'combined';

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
  const labAllowed = getAllowedLabRoles(activeUser.role, currentTenant.rolePermissions).length > 0;
  const isAdmin = activeUser.role === 'super_admin' || activeUser.role === 'org_admin';
  const canSwitch = isAdmin || (hasLab && hasRadiology && labAllowed);

  const [workspace, setWorkspace] = useState<Workspace>(() => {
    if (LAB_ONLY_ROLES.has(activeUser.role)) return 'laboratory';
    if (!hasRadiology && hasLab && labAllowed) return 'laboratory';
    try {
      const stored = sessionStorage.getItem(STORAGE_KEY);
      if (stored === 'combined' && canSwitch) return 'combined';
      if (stored === 'laboratory' && (hasLab || isAdmin) && labAllowed) return 'laboratory';
      if (stored === 'radiology') return 'radiology';
    } catch {
      // Storage can be unavailable in hardened browser modes.
    }
    // Phase 1: multi-service roles start in the unified diagnostics view.
    return canSwitch ? 'combined' : 'radiology';
  });

  useEffect(() => {
    if (LAB_ONLY_ROLES.has(activeUser.role)) {
      setWorkspace('laboratory');
      return;
    }
    if (workspace === 'combined' && !canSwitch) {
      setWorkspace('radiology');
      return;
    }
    if (workspace === 'radiology' && !hasRadiology && hasLab && labAllowed && !isAdmin) {
      setWorkspace('laboratory');
    }
    if (workspace === 'laboratory' && (!labAllowed || (!hasLab && !isAdmin))) {
      setWorkspace('radiology');
    }
  }, [activeUser.role, workspace, hasRadiology, hasLab, labAllowed, isAdmin, canSwitch]);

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
    : workspace === 'combined' && !canSwitch
    ? 'radiology'
    : workspace === 'laboratory' && !labAllowed
    ? 'radiology'
    : workspace === 'radiology' && !hasRadiology && hasLab && labAllowed && !isAdmin
    ? 'laboratory'
    : workspace;

  return (
    <DiagnosticsProviders>
      {effectiveWorkspace === 'combined' ? (
        <CombinedDiagnosticsWorkspace onSwitchWorkspace={chooseWorkspace} />
      ) : effectiveWorkspace === 'laboratory' ? (
        <LaboratoryPortalContent onSwitchWorkspace={chooseWorkspace} />
      ) : (
        <RadiologyPortalContent onSwitchWorkspace={chooseWorkspace} />
      )}
    </DiagnosticsProviders>
  );
};

const DiagnosticsProviders: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <RadiologyProvider>
    <LaboratoryProvider>
      <StaffCompensationProvider>
        {children}
        <GlobalAlertModal />
      </StaffCompensationProvider>
    </LaboratoryProvider>
  </RadiologyProvider>
);
