import React, { useMemo } from 'react';
import { ChevronRight } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  getVisibleSharedDiagnosticsNavigation,
  type SharedDiagnosticsNavItem
} from '../../config/sharedDiagnosticsNavigation';

interface Props {
  activeMenu?: string;
  radiologyRole?: string;
  counts?: Partial<Record<string, number>>;
  onOpen: (item: SharedDiagnosticsNavItem) => void;
}

const SECTION_LABELS: Record<SharedDiagnosticsNavItem['section'], string> = {
  clinical: 'Shared clinical',
  finance: 'Shared finance'
};

/**
 * Cross-cutting navigation shown in both workspaces. It keeps patients,
 * requests, reports and the cash desk in one consistent place while leaving
 * department-specific benches in their own workspace.
 */
export const SharedDiagnosticsNav: React.FC<Props> = ({
  activeMenu,
  radiologyRole,
  counts = {},
  onOpen
}) => {
  const { currentTenant, authenticatedUser, currentUser } = useApp();
  const activeUser = authenticatedUser || currentUser;

  const items = useMemo(
    () =>
      getVisibleSharedDiagnosticsNavigation(
        activeUser.role,
        currentTenant.rolePermissions,
        radiologyRole
      ),
    [activeUser.role, currentTenant.rolePermissions, radiologyRole]
  );

  if (items.length === 0) return null;

  return (
    <nav aria-label="Shared diagnostics navigation" className="space-y-1 pb-1">
      {(['clinical', 'finance'] as const).map((section) => {
        const sectionItems = items.filter((item) => item.section === section);
        if (sectionItems.length === 0) return null;
        return (
          <div key={section} className="space-y-0.5">
            <div className="px-3 pt-1.5 pb-0.5 text-[8px] font-black uppercase tracking-[0.16em] text-slate-400 dark:text-slate-500">
              {SECTION_LABELS[section]}
            </div>
            {sectionItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeMenu === item.menu;
              const count = counts[item.id] || 0;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onOpen(item)}
                  className={`group flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-[12px] font-semibold transition-colors ${
                    isActive
                      ? 'bg-slate-900 text-white dark:bg-slate-700'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white'
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-2.5">
                    <Icon
                      className={`h-4 w-4 shrink-0 ${
                        isActive ? 'text-white' : 'text-slate-400 group-hover:text-slate-600 dark:text-slate-500'
                      }`}
                    />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {count > 0 ? (
                    <span
                      className={`shrink-0 rounded-full px-1.5 py-0.5 text-[9px] font-black ${
                        isActive
                          ? 'bg-white/20 text-white'
                          : 'bg-amber-100 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300'
                      }`}
                    >
                      {count > 99 ? '99+' : count}
                    </span>
                  ) : (
                    <ChevronRight
                      className={`h-3.5 w-3.5 shrink-0 opacity-0 transition-opacity group-hover:opacity-100 ${
                        isActive ? 'text-white' : 'text-slate-400'
                      }`}
                    />
                  )}
                </button>
              );
            })}
          </div>
        );
      })}
    </nav>
  );
};
