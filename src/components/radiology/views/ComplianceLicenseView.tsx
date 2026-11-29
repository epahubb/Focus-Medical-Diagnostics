import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  BadgeCheck,
  CalendarClock,
  CheckCircle2,
  Download,
  Loader2,
  Save,
  ShieldCheck
} from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import type { Tenant } from '../../../types';

function licenseStatus(validUntil: string | undefined): {
  tone: 'emerald' | 'amber' | 'rose' | 'slate';
  label: string;
  detail: string;
} {
  if (!validUntil) return { tone: 'slate', label: 'Not recorded', detail: 'Add the licence expiry date.' };
  const expiry = new Date(validUntil).getTime();
  if (Number.isNaN(expiry)) return { tone: 'slate', label: 'Invalid date', detail: 'Check the licence date.' };
  const days = Math.ceil((expiry - Date.now()) / 86_400_000);
  if (days < 0) return { tone: 'rose', label: 'Expired', detail: `Expired ${Math.abs(days)} day(s) ago.` };
  if (days <= 60) return { tone: 'amber', label: 'Expiring soon', detail: `${days} day(s) remaining.` };
  return { tone: 'emerald', label: 'Valid', detail: `${days} day(s) remaining.` };
}

export const ComplianceLicenseView: React.FC = () => {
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
  const status = licenseStatus(draft.validUntil);

  const checklist = useMemo(
    () => [
      {
        label: 'Data Protection Act (Act 843) declaration',
        ok: Boolean(draft.dpaAct843Accepted),
        detail: 'Facility has accepted the Ghana data-protection declaration.'
      },
      {
        label: 'Multi-factor authentication enforced',
        ok: Boolean(draft.mfaEnforced),
        detail: 'Privileged and clinical accounts require a second factor.'
      },
      {
        label: 'Accreditation / licence number recorded',
        ok: Boolean(draft.accreditationNumber && draft.accreditationNumber.length >= 4),
        detail: 'Regulator-issued facility accreditation number.'
      },
      {
        label: 'Business registration recorded',
        ok: Boolean(draft.businessRegNumber),
        detail: 'Registrar-General business registration number.'
      },
      {
        label: 'Tax Identification Number recorded',
        ok: Boolean(draft.tinNumber),
        detail: 'Ghana Revenue Authority TIN.'
      },
      {
        label: 'Licence currently valid',
        ok: status.tone === 'emerald' || status.tone === 'amber',
        detail: status.detail
      }
    ],
    [draft, status]
  );

  const save = async () => {
    setSaving(true);
    setError('');
    setSuccess('');
    if (!draft.licensingBody?.trim() || !draft.accreditationNumber?.trim()) {
      setSaving(false);
      setError('Licensing body and accreditation number are required for a compliance record.');
      return;
    }
    const result = await saveFacilityProfile(draft);
    setSaving(false);
    if (!result.ok) {
      setError(result.error || 'Compliance details could not be saved.');
      return;
    }
    setSuccess('Compliance and licence details saved.');
  };

  const downloadSummary = () => {
    const lines = [
      `FACILITY COMPLIANCE SUMMARY`,
      `Facility: ${draft.name} (${draft.code})`,
      `Generated: ${new Date().toISOString()}`,
      ``,
      `Licensing body: ${draft.licensingBody || 'Not recorded'}`,
      `Accreditation number: ${draft.accreditationNumber || 'Not recorded'}`,
      `Business registration: ${draft.businessRegNumber || 'Not recorded'}`,
      `TIN: ${draft.tinNumber || 'Not recorded'}`,
      `Licence valid until: ${draft.validUntil || 'Not recorded'} (${status.label})`,
      `DPA Act 843 accepted: ${draft.dpaAct843Accepted ? 'Yes' : 'No'}`,
      `MFA enforced: ${draft.mfaEnforced ? 'Yes' : 'No'}`,
      `Facility type: ${draft.facilityType || 'Not recorded'}`,
      `Ownership: ${draft.ownershipType || 'Not recorded'}`,
      `Address: ${draft.address}`,
      ``,
      `Checklist:`,
      ...checklist.map((item) => `- [${item.ok ? 'x' : ' '}] ${item.label} — ${item.detail}`)
    ];
    const blob = new Blob([lines.join('\r\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `compliance-${draft.code}-${new Date().toISOString().slice(0, 10)}.txt`;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const toneClasses =
    status.tone === 'emerald'
      ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
      : status.tone === 'amber'
      ? 'border-amber-200 bg-amber-50 text-amber-800'
      : status.tone === 'rose'
      ? 'border-rose-200 bg-rose-50 text-rose-800'
      : 'border-slate-200 bg-slate-50 text-slate-700';

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
            <ShieldCheck className="h-5 w-5 text-[#2589FF]" /> Compliance &amp; License
          </h2>
          <p className="text-xs text-slate-500">
            Regulatory identity, licence validity, data-protection posture and audit-ready compliance evidence.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={downloadSummary}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-3.5 w-3.5" /> Download summary
          </button>
          <button
            type="button"
            onClick={() => void save()}
            disabled={!canManage || saving}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#2589FF] px-4 py-2 text-xs font-bold text-white hover:bg-blue-600 disabled:opacity-50"
          >
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
            {saving ? 'Saving…' : 'Save compliance record'}
          </button>
        </div>
      </div>

      {!canManage && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs font-semibold text-amber-800">
          Your role can view compliance information but cannot change it.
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

      <div className={`rounded-2xl border p-5 ${toneClasses}`}>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <div className="rounded-xl bg-white/70 p-2">
              {status.tone === 'rose' || status.tone === 'amber' ? (
                <AlertTriangle className="h-5 w-5" />
              ) : (
                <BadgeCheck className="h-5 w-5" />
              )}
            </div>
            <div>
              <div className="text-sm font-bold">Licence status: {status.label}</div>
              <div className="text-[11px] opacity-80">{status.detail}</div>
              <div className="mt-1 font-mono text-[11px] opacity-80">
                {draft.licensingBody || 'Licensing body not recorded'} ·{' '}
                {draft.accreditationNumber || 'Accreditation number not recorded'}
              </div>
            </div>
          </div>
          <div className="text-right text-[11px] opacity-80">
            <div>Valid until {draft.validUntil || 'not recorded'}</div>
            <div>Verification: {draft.verificationStatus || 'pending'}</div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="space-y-4">
          <section className="rounded-2xl border border-slate-200 bg-white p-5">
            <h3 className="border-b border-slate-100 pb-3 text-sm font-bold text-slate-900">Regulatory identity</h3>
            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Licensing body</label>
                <input
                  value={draft.licensingBody || ''}
                  disabled={!canManage}
                  onChange={(e) => update({ licensingBody: e.target.value })}
                  placeholder="HeFRA / Pharmacy Council / other"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900 disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Accreditation / licence number</label>
                <input
                  value={draft.accreditationNumber || ''}
                  disabled={!canManage}
                  onChange={(e) => update({ accreditationNumber: e.target.value.toUpperCase() })}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs font-semibold text-slate-900 disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Business registration number</label>
                <input
                  value={draft.businessRegNumber || ''}
                  disabled={!canManage}
                  onChange={(e) => update({ businessRegNumber: e.target.value.toUpperCase() })}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs font-semibold text-slate-900 disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Tax Identification Number</label>
                <input
                  value={draft.tinNumber || ''}
                  disabled={!canManage}
                  onChange={(e) => update({ tinNumber: e.target.value.toUpperCase() })}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs font-semibold text-slate-900 disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Facility type</label>
                <input
                  value={draft.facilityType || ''}
                  disabled={!canManage}
                  onChange={(e) => update({ facilityType: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900 disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Ownership type</label>
                <input
                  value={draft.ownershipType || ''}
                  disabled={!canManage}
                  onChange={(e) => update({ ownershipType: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900 disabled:bg-slate-50"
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
                  <p className="mt-1 text-[10px] text-slate-400">Controlled by the platform administrator.</p>
                )}
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Verification status</label>
                <select
                  value={draft.verificationStatus || 'pending_review'}
                  disabled={!canManage || !isSuperAdmin}
                  onChange={(e) =>
                    update({ verificationStatus: e.target.value as Tenant['verificationStatus'] })
                  }
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900 disabled:bg-slate-50"
                >
                  <option value="verified">Verified</option>
                  <option value="pending_review">Pending review</option>
                  <option value="unverified">Unverified</option>
                </select>
              </div>
            </div>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-5">
            <h3 className="border-b border-slate-100 pb-3 text-sm font-bold text-slate-900">Governance controls</h3>
            <div className="mt-4 space-y-3">
              <label className="flex cursor-pointer items-start justify-between gap-3 rounded-xl border border-slate-200 p-3">
                <div>
                  <div className="text-xs font-bold text-slate-900">Ghana Data Protection Act (Act 843)</div>
                  <div className="text-[11px] text-slate-500">
                    Facility accepts lawful processing, retention and data-subject request obligations.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={Boolean(draft.dpaAct843Accepted)}
                  disabled={!canManage}
                  onChange={(e) => update({ dpaAct843Accepted: e.target.checked })}
                  className="mt-1 h-4 w-4 accent-[#2589FF]"
                />
              </label>
              <label className="flex cursor-pointer items-start justify-between gap-3 rounded-xl border border-slate-200 p-3">
                <div>
                  <div className="text-xs font-bold text-slate-900">Enforce multi-factor authentication</div>
                  <div className="text-[11px] text-slate-500">
                    Privileged and clinical users must enrol an authenticator before sensitive actions.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={Boolean(draft.mfaEnforced)}
                  disabled={!canManage}
                  onChange={(e) => update({ mfaEnforced: e.target.checked })}
                  className="mt-1 h-4 w-4 accent-[#2589FF]"
                />
              </label>
            </div>
          </section>
        </div>

        <div className="space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <h3 className="text-sm font-bold text-slate-900">Compliance checklist</h3>
            <div className="mt-3 space-y-2">
              {checklist.map((item) => (
                <div key={item.label} className="flex items-start gap-2 rounded-xl border border-slate-200 p-3">
                  {item.ok ? (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                  ) : (
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                  )}
                  <div>
                    <div className="text-[11px] font-bold text-slate-800">{item.label}</div>
                    <div className="text-[10px] text-slate-500">{item.detail}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-sky-200 bg-sky-50 p-4 text-[11px] leading-relaxed text-sky-900">
            <div className="mb-1 flex items-center gap-1.5 text-xs font-bold">
              <CalendarClock className="h-4 w-4" /> Review cadence
            </div>
            Review licences, accreditation and the DPA declaration at least annually and before every regulator
            inspection. This record is evidence, not a substitute for the facility licence certificate.
          </div>
        </div>
      </div>
    </div>
  );
};
