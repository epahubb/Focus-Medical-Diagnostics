import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  Loader2,
  Save,
  ShieldCheck
} from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import type { Tenant } from '../../../types';

export const FacilitySettingsView: React.FC = () => {
  const { currentTenant, authenticatedUser, currentUser, saveFacilityProfile } = useApp();
  const activeUser = authenticatedUser || currentUser;
  const canManage = ['super_admin', 'org_admin'].includes(activeUser.role);
  const isSuperAdmin = activeUser.role === 'super_admin';

  const [draft, setDraft] = useState<Tenant>(currentTenant);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    setDraft(currentTenant);
  }, [currentTenant]);

  const update = (patch: Partial<Tenant>) => setDraft((prev) => ({ ...prev, ...patch }));

  const save = async () => {
    setError('');
    setSuccess('');
    if (draft.name.trim().length < 3) {
      setError('Facility name must be at least three characters.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(draft.email.trim())) {
      setError('Enter a valid facility email address.');
      return;
    }
    setSaving(true);
    const result = await saveFacilityProfile({
      ...draft,
      name: draft.name.trim(),
      tagline: draft.tagline.trim(),
      email: draft.email.trim().toLowerCase(),
      phone: draft.phone.trim(),
      address: draft.address.trim()
    });
    setSaving(false);
    if (!result.ok) {
      setError(result.error || 'Facility settings could not be saved.');
      return;
    }
    setSuccess('Facility settings saved.');
  };

  const branches = draft.branches || [];

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
            <Building2 className="h-5 w-5 text-[#2589FF]" /> Facility Settings
          </h2>
          <p className="text-xs text-slate-500">
            Legal identity, contact details, regional information and operational limits for {currentTenant.name}.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void save()}
          disabled={!canManage || saving}
          className="inline-flex items-center gap-1.5 self-start rounded-xl bg-[#2589FF] px-4 py-2 text-xs font-bold text-white hover:bg-blue-600 disabled:opacity-50"
        >
          {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
          {saving ? 'Saving…' : 'Save facility settings'}
        </button>
      </div>

      {!canManage && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs font-semibold text-amber-800">
          Only a Platform Super Administrator or Facility Administrator can change facility settings.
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

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="space-y-4">
          <section className="rounded-2xl border border-slate-200 bg-white p-5">
            <h3 className="border-b border-slate-100 pb-3 text-sm font-bold text-slate-900">Identity</h3>
            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Facility name</label>
                <input
                  value={draft.name}
                  disabled={!canManage}
                  onChange={(e) => update({ name: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900 disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Facility code</label>
                <input
                  value={draft.code}
                  readOnly
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs font-semibold text-slate-500"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-slate-700">Tagline</label>
                <input
                  value={draft.tagline}
                  disabled={!canManage}
                  onChange={(e) => update({ tagline: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900 disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Facility type</label>
                <input
                  value={draft.facilityType || ''}
                  disabled={!canManage}
                  onChange={(e) => update({ facilityType: e.target.value })}
                  placeholder="Diagnostic Centre / Imaging & Radiology"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900 disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Ownership</label>
                <input
                  value={draft.ownershipType || ''}
                  disabled={!canManage}
                  onChange={(e) => update({ ownershipType: e.target.value })}
                  placeholder="Private Limited / Trust / Public"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900 disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Currency</label>
                <input
                  value={draft.currency}
                  disabled={!canManage}
                  onChange={(e) => update({ currency: e.target.value.toUpperCase().slice(0, 3) })}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs font-semibold text-slate-900 disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Licence valid until</label>
                <input
                  type="date"
                  value={draft.validUntil || ''}
                  disabled={!canManage || !isSuperAdmin}
                  onChange={(e) => update({ validUntil: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900 disabled:bg-slate-50"
                />
                {!isSuperAdmin && (
                  <p className="mt-1 text-[10px] text-slate-400">Licence validity is controlled by the platform administrator.</p>
                )}
              </div>
            </div>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-5">
            <h3 className="border-b border-slate-100 pb-3 text-sm font-bold text-slate-900">Contact & location</h3>
            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Official email</label>
                <input
                  type="email"
                  value={draft.email}
                  disabled={!canManage}
                  onChange={(e) => update({ email: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900 disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Phone</label>
                <input
                  value={draft.phone}
                  disabled={!canManage}
                  onChange={(e) => update({ phone: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900 disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Emergency phone</label>
                <input
                  value={draft.emergencyPhone || ''}
                  disabled={!canManage}
                  onChange={(e) => update({ emergencyPhone: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900 disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Website</label>
                <input
                  value={draft.websiteUrl || ''}
                  disabled={!canManage}
                  onChange={(e) => update({ websiteUrl: e.target.value })}
                  placeholder="https://…"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900 disabled:bg-slate-50"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-slate-700">Street address</label>
                <input
                  value={draft.address}
                  disabled={!canManage}
                  onChange={(e) => update({ address: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900 disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">City</label>
                <input
                  value={draft.city || ''}
                  disabled={!canManage}
                  onChange={(e) => update({ city: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900 disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Region</label>
                <input
                  value={draft.region || ''}
                  disabled={!canManage}
                  onChange={(e) => update({ region: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900 disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">GhanaPost GPS</label>
                <input
                  value={draft.ghanaPostGps || ''}
                  disabled={!canManage}
                  onChange={(e) => update({ ghanaPostGps: e.target.value.toUpperCase() })}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs font-semibold text-slate-900 disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">TIN</label>
                <input
                  value={draft.tinNumber || ''}
                  disabled={!canManage}
                  onChange={(e) => update({ tinNumber: e.target.value.toUpperCase() })}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs font-semibold text-slate-900 disabled:bg-slate-50"
                />
              </div>
            </div>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-5">
            <h3 className="border-b border-slate-100 pb-3 text-sm font-bold text-slate-900">
              Facility administrator contact
            </h3>
            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Administrator name</label>
                <input
                  value={draft.adminName || ''}
                  disabled={!canManage}
                  onChange={(e) => update({ adminName: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900 disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Administrator email</label>
                <input
                  type="email"
                  value={draft.adminEmail || ''}
                  disabled={!canManage}
                  onChange={(e) => update({ adminEmail: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900 disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Administrator phone</label>
                <input
                  value={draft.adminPhone || ''}
                  disabled={!canManage}
                  onChange={(e) => update({ adminPhone: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900 disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Administrator licence</label>
                <input
                  value={draft.adminLicenseNumber || ''}
                  disabled={!canManage}
                  onChange={(e) => update({ adminLicenseNumber: e.target.value.toUpperCase() })}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs font-semibold text-slate-900 disabled:bg-slate-50"
                />
              </div>
            </div>
          </section>
        </div>

        <div className="space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <h3 className="text-sm font-bold text-slate-900">Operational limits</h3>
            <div className="mt-3 space-y-3">
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-600">Storage limit (MB)</label>
                <input
                  type="number"
                  min={0}
                  value={draft.storageLimitMb || 0}
                  disabled={!canManage || !isSuperAdmin}
                  onChange={(e) => update({ storageLimitMb: Number(e.target.value) })}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs font-semibold text-slate-900 disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-600">User limit</label>
                <input
                  type="number"
                  min={1}
                  value={draft.userLimit || 1}
                  disabled={!canManage || !isSuperAdmin}
                  onChange={(e) => update({ userLimit: Number(e.target.value) })}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs font-semibold text-slate-900 disabled:bg-slate-50"
                />
              </div>
              <div className="rounded-xl bg-slate-50 p-3 text-[11px] text-slate-500">
                Storage used: {draft.storageUsedMb || 0} MB of {draft.storageLimitMb || 0} MB.
                {!isSuperAdmin && ' Storage and user limits are controlled by the platform administrator.'}
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <h3 className="text-sm font-bold text-slate-900">Branches</h3>
            <div className="mt-3 space-y-2">
              {branches.length === 0 ? (
                <div className="text-[11px] text-slate-500">No branches configured.</div>
              ) : (
                branches.map((branch) => (
                  <div key={branch.id} className="rounded-xl border border-slate-200 px-3 py-2">
                    <div className="text-xs font-bold text-slate-800">{branch.name}</div>
                    <div className="font-mono text-[10px] text-slate-400">
                      {branch.code} · {branch.type || (branch.isMain ? 'Main' : 'Branch')}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-[11px] leading-relaxed text-emerald-900">
            <div className="mb-1 flex items-center gap-1.5 text-xs font-bold">
              <ShieldCheck className="h-4 w-4" /> Governance
            </div>
            Changes are audited against your named account. Facility code and subscription modules are controlled by
            the platform to avoid breaking existing clinical records.
          </div>
        </div>
      </div>
    </div>
  );
};
