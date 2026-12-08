import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  RotateCcw,
  Save,
  Search,
  ShieldCheck,
  UserCog
} from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { ACCESS_DENIED_MESSAGE } from '../../../config/accessControl';
import { roleHasPermission } from '../../../config/rbacCatalog';
import { useRadiology } from '../../../context/RadiologyContext';
import {
  FACILITY_ROLE_LABELS,
  PERMISSION_GROUPS,
  buildRolePermissionOverrides,
  samePermissionSet
} from '../../../config/rbacCatalog';

interface RolePermissionSet {
  role: string;
  defaultPermissions: string[];
}

function samePermissions(a: string[], b: string[]): boolean {
  return samePermissionSet(a, b);
}

export const RbacSettingsView: React.FC = () => {
  const {
    currentTenant,
    authenticatedUser,
    currentUser,
    fetchFacilityRolePermissions,
    saveFacilityRolePermissions
  } = useApp();
  const { pushToast } = useRadiology();
  const activeUser = authenticatedUser || currentUser;
  const canManage =
    ['super_admin', 'org_admin', 'branch_admin'].includes(activeUser.role) ||
    roleHasPermission(activeUser.role, 'facility.user.manage', currentTenant.rolePermissions);

  const [roles, setRoles] = useState<RolePermissionSet[]>([]);
  const [defaults, setDefaults] = useState<Record<string, string[]>>({});
  const [draft, setDraft] = useState<Record<string, string[]>>({});
  const [selectedRole, setSelectedRole] = useState('branch_admin');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    let active = true;
    void (async () => {
      setLoading(true);
      const result = await fetchFacilityRolePermissions();
      if (!active) return;
      setLoading(false);
      if (!result.ok || !result.roles) {
        setError(result.error || 'Could not load role permissions.');
        return;
      }
      const nextDefaults: Record<string, string[]> = {};
      const nextDraft: Record<string, string[]> = {};
      result.roles.forEach((role) => {
        nextDefaults[role.role] = role.defaultPermissions;
        nextDraft[role.role] = result.overrides?.[role.role] ?? role.defaultPermissions;
      });
      setRoles(result.roles);
      setDefaults(nextDefaults);
      setDraft(nextDraft);
      if (!result.roles.some((role) => role.role === 'branch_admin') && result.roles[0]) {
        setSelectedRole(result.roles[0].role);
      }
    })();
    return () => {
      active = false;
    };
    // Load once; the server is authoritative and edits stay local until saved.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const orderedRoles = useMemo(() => {
    const order = Object.keys(FACILITY_ROLE_LABELS);
    return [...roles].sort((a, b) => order.indexOf(a.role) - order.indexOf(b.role));
  }, [roles]);

  const selectedPermissions = draft[selectedRole] || [];
  const selectedDefaults = defaults[selectedRole] || [];
  const customizedRoles = orderedRoles.filter((role) => !samePermissions(draft[role.role] || [], defaults[role.role] || []));

  const filteredGroups = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return PERMISSION_GROUPS;
    return PERMISSION_GROUPS.map((group) => ({
      ...group,
      permissions: group.permissions.filter(
        (permission) =>
          permission.label.toLowerCase().includes(term) || permission.key.toLowerCase().includes(term)
      )
    })).filter((group) => group.permissions.length > 0);
  }, [search]);

  const togglePermission = (key: string) => {
    if (!canManage) return;
    setDraft((prev) => {
      const current = prev[selectedRole] || [];
      const next = current.includes(key)
        ? current.filter((permission) => permission !== key)
        : [...current, key];
      return { ...prev, [selectedRole]: next };
    });
    setSuccess('');
  };

  const setGroup = (groupPermissions: string[], enabled: boolean) => {
    if (!canManage) return;
    setDraft((prev) => {
      const current = new Set(prev[selectedRole] || []);
      groupPermissions.forEach((key) => {
        if (enabled) current.add(key);
        else current.delete(key);
      });
      return { ...prev, [selectedRole]: Array.from(current) };
    });
    setSuccess('');
  };

  const resetRole = () => {
    setDraft((prev) => ({ ...prev, [selectedRole]: [...selectedDefaults] }));
    setSuccess('');
  };

  const resetAll = () => {
    const next: Record<string, string[]> = {};
    Object.keys(defaults).forEach((role) => {
      next[role] = [...defaults[role]];
    });
    setDraft(next);
    setSuccess('');
  };

  const save = async () => {
    if (!canManage) return;
    setSaving(true);
    setError('');
    setSuccess('');
    const overrides = buildRolePermissionOverrides(
      orderedRoles.map((role) => role.role),
      draft,
      defaults,
      (role) => !FACILITY_ROLE_LABELS[role]
    );
    const result = await saveFacilityRolePermissions(overrides);
    setSaving(false);
    if (!result.ok) {
      setError(result.error || 'Role permissions could not be saved.');
      return;
    }
    setSuccess('Role permissions saved. Staff will see the new access on their next request.');
    pushToast('success', 'RBAC permissions saved');
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
            <UserCog className="h-5 w-5 text-[#2589FF]" /> Access Control (RBAC)
          </h2>
          <p className="text-xs text-slate-500">
            Grant only the capabilities each facility role needs. Super Administrator and Facility Administrator
            retain full access; these rules apply to every other facility role.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={resetAll}
            disabled={!canManage || customizedRoles.length === 0 || saving}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50 disabled:opacity-50"
          >
            <RotateCcw className="h-3.5 w-3.5" /> Reset all
          </button>
          <button
            type="button"
            onClick={() => void save()}
            disabled={!canManage || saving}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#2589FF] px-4 py-2 text-xs font-bold text-white hover:bg-blue-600 disabled:opacity-60"
          >
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
            {saving ? 'Saving…' : 'Save permissions'}
          </button>
        </div>
      </div>

      {!canManage && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs font-semibold text-amber-800">
          {ACCESS_DENIED_MESSAGE}
        </div>
      )}

      {error && (
        <div className="flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs font-semibold text-rose-800">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {success && (
        <div className="flex items-start gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-xs font-semibold text-emerald-800">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{success}</span>
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center rounded-2xl border border-slate-200 bg-white p-12 text-xs font-semibold text-slate-500">
          <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#2589FF]" /> Loading role matrix…
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-[300px_minmax(0,1fr)]">
          <div className="space-y-3">
            <div className="rounded-2xl border border-slate-200 bg-white p-3">
              <div className="mb-2 px-1 text-[11px] font-bold uppercase tracking-wide text-slate-400">
                Facility roles
              </div>
              <div className="space-y-1">
                {orderedRoles.map((role) => {
                  const active = role.role === selectedRole;
                  const customised = !samePermissions(draft[role.role] || [], defaults[role.role] || []);
                  return (
                    <button
                      key={role.role}
                      type="button"
                      onClick={() => setSelectedRole(role.role)}
                      className={`flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-left text-xs font-semibold transition-colors ${
                        active ? 'bg-[#2589FF] text-white' : 'text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <span className="truncate">{FACILITY_ROLE_LABELS[role.role] || role.role.replace(/_/g, ' ')}</span>
                      <span
                        className={`shrink-0 rounded-md px-1.5 py-0.5 text-[9px] font-bold uppercase ${
                          active
                            ? 'bg-white/20 text-white'
                            : customised
                            ? 'bg-amber-50 text-amber-700'
                            : 'bg-emerald-50 text-emerald-700'
                        }`}
                      >
                        {customised ? 'Custom' : 'Default'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-[11px] leading-relaxed text-emerald-900">
              <div className="mb-1 flex items-center gap-1.5 text-xs font-bold">
                <ShieldCheck className="h-4 w-4" /> Server-enforced
              </div>
              Role rules are enforced by the API on every request. Hiding a menu is only a convenience; the server
              rejects unauthorised actions even if someone calls the endpoint directly.
            </div>
          </div>

          <div className="space-y-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <div className="text-sm font-bold text-slate-900">
                    {FACILITY_ROLE_LABELS[selectedRole] || selectedRole.replace(/_/g, ' ')}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {selectedPermissions.length} of {PERMISSION_GROUPS.flatMap((group) => group.permissions).length}{' '}
                    permissions enabled
                  </div>
                </div>
                <button
                  type="button"
                  onClick={resetRole}
                  disabled={!canManage || samePermissions(selectedPermissions, selectedDefaults)}
                  className="inline-flex items-center gap-1.5 self-start rounded-xl border border-slate-200 px-3 py-1.5 text-[11px] font-bold text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                >
                  <RotateCcw className="h-3 w-3" /> Reset role to default
                </button>
              </div>
              <div className="relative mt-3">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search permissions…"
                  className="w-full rounded-xl border border-slate-200 pl-8 pr-3 py-2 text-xs font-semibold text-slate-900 focus:border-[#2589FF] focus:outline-none"
                />
              </div>
            </div>

            <div className="space-y-3">
              {filteredGroups.map((group) => {
                const keys = group.permissions.map((permission) => permission.key);
                const enabledCount = keys.filter((key) => selectedPermissions.includes(key)).length;
                const allEnabled = enabledCount === keys.length;
                return (
                  <div key={group.label} className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
                    <div className="flex items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/70 px-4 py-3">
                      <div>
                        <div className="text-xs font-bold text-slate-900">{group.label}</div>
                        <div className="text-[10px] text-slate-500">
                          {enabledCount}/{keys.length} enabled
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={!canManage}
                        onClick={() => setGroup(keys, !allEnabled)}
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[10px] font-bold text-slate-600 hover:border-[#2589FF] hover:text-[#2589FF] disabled:opacity-50"
                      >
                        {allEnabled ? 'Clear group' : 'Enable group'}
                      </button>
                    </div>
                    <div className="divide-y divide-slate-100">
                      {group.permissions.map((permission) => {
                        const checked = selectedPermissions.includes(permission.key);
                        return (
                          <label
                            key={permission.key}
                            className={`flex cursor-pointer items-start gap-3 px-4 py-3 text-xs ${
                              checked ? 'bg-white' : 'bg-slate-50/40'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={!canManage}
                              onChange={() => togglePermission(permission.key)}
                              className="mt-0.5 h-4 w-4 accent-[#2589FF]"
                            />
                            <span className="min-w-0">
                              <span className="block font-semibold text-slate-800">{permission.label}</span>
                              <span className="block font-mono text-[10px] text-slate-400">{permission.key}</span>
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
              {filteredGroups.length === 0 && (
                <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
                  No permissions match “{search}”.
                </div>
              )}
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 text-[11px] text-slate-500">
              <strong className="text-slate-800">Current facility:</strong> {currentTenant.name} ({currentTenant.code}).
              Changes apply to staff in this facility only and are written to the audit trail.
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
