import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  Copy,
  CreditCard,
  Loader2,
  Save,
  ShieldCheck
} from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { ACCESS_DENIED_MESSAGE } from '../../../config/accessControl';
import type { Tenant } from '../../../types';

export const FacilitySettingsView: React.FC = () => {
  const {
    currentTenant,
    tenants,
    setCurrentTenantId,
    authenticatedUser,
    currentUser,
    saveFacilityProfile,
    savePaystackSettings,
    testPaymentGateway,
    impersonatedBy,
    stopImpersonation
  } = useApp();
  const activeUser = authenticatedUser || currentUser;
  const canManage = ['super_admin', 'org_admin'].includes(activeUser.role);
  const isSuperAdmin = activeUser.role === 'super_admin';
  const paymentGatewayAdmin = isSuperAdmin && !impersonatedBy;

  const [draft, setDraft] = useState<Tenant>(currentTenant);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [paystackPublicKey, setPaystackPublicKey] = useState(currentTenant.paystackPublicKey || '');
  const [paystackSecretKey, setPaystackSecretKey] = useState('');
  const [paystackEnabled, setPaystackEnabled] = useState(Boolean(currentTenant.paystackEnabled));
  const [paystackSaving, setPaystackSaving] = useState(false);
  const [paystackTesting, setPaystackTesting] = useState(false);
  const [paystackMessage, setPaystackMessage] = useState('');
  const [paystackError, setPaystackError] = useState('');
  const [hubtelApiId, setHubtelApiId] = useState(currentTenant.hubtelApiId || '');
  const [hubtelApiKey, setHubtelApiKey] = useState('');
  const [hubtelDisbursementAccount, setHubtelDisbursementAccount] = useState(
    currentTenant.hubtelDisbursementAccount || ''
  );
  const [hubtelCollectionAccount, setHubtelCollectionAccount] = useState(
    currentTenant.hubtelCollectionAccount || ''
  );
  const [hubtelEnabled, setHubtelEnabled] = useState(Boolean(currentTenant.hubtelEnabled));
  const [hubtelTesting, setHubtelTesting] = useState(false);
  const [hubtelMessage, setHubtelMessage] = useState('');
  const [hubtelError, setHubtelError] = useState('');

  useEffect(() => {
    setDraft(currentTenant);
    setPaystackPublicKey(currentTenant.paystackPublicKey || '');
    setPaystackEnabled(Boolean(currentTenant.paystackEnabled));
    setHubtelApiId(currentTenant.hubtelApiId || '');
    setHubtelDisbursementAccount(currentTenant.hubtelDisbursementAccount || '');
    setHubtelCollectionAccount(currentTenant.hubtelCollectionAccount || '');
    setHubtelEnabled(Boolean(currentTenant.hubtelEnabled));
  }, [currentTenant]);

  const saveGatewaySettings = async (target: 'paystack' | 'hubtel') => {
    setPaystackSaving(true);
    if (target === 'hubtel') {
      setHubtelError('');
      setHubtelMessage('');
    } else {
      setPaystackError('');
      setPaystackMessage('');
    }

    const hubtelHasKey = Boolean(
      hubtelApiKey.trim() || currentTenant.hubtelKeyOnFile || currentTenant.hubtelConfigured
    );
    const hubtelReady = Boolean(
      hubtelApiId.trim() && hubtelDisbursementAccount.trim() && hubtelHasKey
    );
    const hadHubtelCredentials = Boolean(
      currentTenant.hubtelApiId &&
        currentTenant.hubtelDisbursementAccount &&
        currentTenant.hubtelKeyOnFile
    );
    // Complete credentials enable Hubtel on first setup. This prevents a saved
    // configuration from still blocking settlements because the enable box was
    // overlooked. Once credentials exist, the checkbox remains authoritative.
    const effectiveHubtelEnabled =
      hubtelEnabled || (hubtelReady && !hadHubtelCredentials);

    const result = await savePaystackSettings(
      target === 'hubtel'
        ? {
            hubtelApiId,
            ...(hubtelApiKey.trim() ? { hubtelApiKey: hubtelApiKey.trim() } : {}),
            hubtelDisbursementAccount,
            hubtelCollectionAccount,
            hubtelEnabled: effectiveHubtelEnabled
          }
        : {
            paystackPublicKey,
            ...(paystackSecretKey.trim() ? { paystackSecretKey: paystackSecretKey.trim() } : {}),
            paystackEnabled
          }
    );
    setPaystackSaving(false);
    if (!result.ok) {
      if (target === 'hubtel') {
        setHubtelError(result.error || 'Hubtel settings could not be saved.');
      } else {
        setPaystackError(result.error || 'Paystack settings could not be saved.');
      }
      return;
    }
    setPaystackSecretKey('');
    setHubtelApiKey('');
    if (target === 'hubtel') {
      setHubtelMessage(
        'Hubtel settings saved. Secret keys are stored server-side and never returned to the browser.'
      );
    } else {
      setPaystackMessage(
        'Paystack settings saved. Secret keys are stored server-side and never returned to the browser.'
      );
    }
  };

  const testPaystack = async () => {
    setPaystackTesting(true);
    setPaystackError('');
    setPaystackMessage('');
    const result = await testPaymentGateway({
      provider: 'paystack',
      paystackPublicKey,
      ...(paystackSecretKey.trim() ? { paystackSecretKey: paystackSecretKey.trim() } : {})
    });
    setPaystackTesting(false);
    if (!result.ok) {
      setPaystackError(result.error || 'Paystack key test failed.');
      return;
    }
    setPaystackMessage(result.message || 'Paystack keys accepted.');
  };

  const testHubtel = async () => {
    setHubtelTesting(true);
    setHubtelError('');
    setHubtelMessage('');
    const result = await testPaymentGateway({
      provider: 'hubtel',
      hubtelApiId,
      ...(hubtelApiKey.trim() ? { hubtelApiKey: hubtelApiKey.trim() } : {}),
      hubtelDisbursementAccount
    });
    setHubtelTesting(false);
    if (!result.ok) {
      setHubtelError(result.error || 'Hubtel connection test failed.');
      return;
    }
    setHubtelMessage(result.message || 'Hubtel credentials accepted.');
  };

  const webhookUrl = typeof window !== 'undefined'
    ? `${window.location.origin}/api/payments/paystack/webhook`
    : '/api/payments/paystack/webhook';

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
          {ACCESS_DENIED_MESSAGE}
        </div>
      )}

      {impersonatedBy && (
        <div className="rounded-2xl border border-indigo-200 bg-indigo-50 p-4 text-xs font-semibold text-indigo-900">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>
              You are impersonating {impersonatedBy.name}. Payment gateway API keys can only be
              saved by the super admin account directly. Exit impersonation before configuring
              Paystack or Hubtel.
            </span>
            <button
              type="button"
              onClick={() => void stopImpersonation()}
              className="rounded-lg bg-indigo-700 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-indigo-800"
            >
              Exit impersonation
            </button>
          </div>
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
                  disabled={!isSuperAdmin}
                  onChange={(e) => update({ name: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900 disabled:bg-slate-50 disabled:text-slate-500"
                />
                <p className="mt-1 text-[10px] text-slate-400">
                  {isSuperAdmin
                    ? ACCESS_DENIED_MESSAGE
                    : 'Facility name is locked. Contact the Platform Super Administrator to change it.'}
                </p>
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

          {paymentGatewayAdmin && (
          <div className="space-y-3 rounded-2xl border border-indigo-200 bg-indigo-50/60 p-5">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Payment gateway facility</h3>
              <p className="mt-0.5 text-[11px] text-slate-500">
                API keys and Hubtel payout credentials are saved for the facility selected here.
              </p>
            </div>
            <select
              value={currentTenant.id}
              onChange={(event) => setCurrentTenantId(event.target.value)}
              className="w-full rounded-xl border border-indigo-200 bg-white px-3 py-2 text-xs font-semibold text-slate-900"
            >
              {tenants.map((tenant) => (
                <option key={tenant.id} value={tenant.id}>
                  {tenant.name} ({tenant.code})
                </option>
              ))}
            </select>
          </div>
          )}

          {paymentGatewayAdmin && (
          <div className="space-y-3 rounded-2xl border border-sky-200 bg-white p-5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                  <CreditCard className="h-4 w-4 text-[#2589FF]" /> Paystack payments
                </h3>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  Enable secure online card, mobile money, bank and USSD payments.
                </p>
              </div>
              <span
                className={`rounded-lg px-2 py-1 text-[9px] font-bold uppercase ${
                  paystackEnabled ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'
                }`}
              >
                {paystackEnabled ? 'Enabled' : 'Not enabled'}
              </span>
            </div>

            {paystackError && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-[11px] font-semibold text-rose-800">
                {paystackError}
              </div>
            )}
            {paystackMessage && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-[11px] font-semibold text-emerald-800">
                {paystackMessage}
              </div>
            )}

            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-600">Public key</label>
              <input
                value={paystackPublicKey}
                disabled={!canManage}
                onChange={(e) => setPaystackPublicKey(e.target.value)}
                placeholder="pk_live_... or pk_test_..."
                className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-[11px] font-semibold text-slate-900 disabled:bg-slate-50"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-600">Secret key</label>
              <input
                type="password"
                value={paystackSecretKey}
                disabled={!canManage}
                onChange={(e) => setPaystackSecretKey(e.target.value)}
                placeholder={currentTenant.paystackEnabled ? 'Leave blank to keep existing secret' : 'sk_live_... or sk_test_...'}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-[11px] font-semibold text-slate-900 disabled:bg-slate-50"
              />
              <p className="mt-1 text-[10px] text-slate-400">
                Stored server-side only. The secret key is never returned to the browser.
              </p>
            </div>
            <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-700">
              <input
                type="checkbox"
                checked={paystackEnabled}
                disabled={!canManage}
                onChange={(e) => setPaystackEnabled(e.target.checked)}
                className="h-4 w-4 accent-[#2589FF]"
              />
              Enable Paystack online payments
            </label>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-600">Webhook URL</label>
              <div className="flex items-center gap-1.5">
                <input
                  readOnly
                  value={webhookUrl}
                  className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-[10px] text-slate-600"
                />
                <button
                  type="button"
                  onClick={() => void navigator.clipboard.writeText(webhookUrl)}
                  className="rounded-lg border border-slate-200 p-2 text-slate-500 hover:border-[#2589FF] hover:text-[#2589FF]"
                  aria-label="Copy Paystack webhook URL"
                >
                  <Copy className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
            <div className="flex flex-col gap-2 sm:flex-row">
              <button
                type="button"
                onClick={() => void testPaystack()}
                disabled={!canManage || paystackTesting || paystackSaving}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:border-[#2589FF] disabled:opacity-50"
              >
                {paystackTesting ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <ShieldCheck className="h-3.5 w-3.5" />
                )}
                {paystackTesting ? 'Testing…' : 'Test Paystack keys'}
              </button>
              <button
                type="button"
                onClick={() => void saveGatewaySettings('paystack')}
                disabled={!canManage || paystackSaving || paystackTesting}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#2589FF] px-4 py-2 text-xs font-bold text-white hover:bg-blue-600 disabled:opacity-50"
              >
                {paystackSaving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                {paystackSaving ? 'Saving…' : 'Save Paystack settings'}
              </button>
            </div>
            <p className="text-[10px] leading-relaxed text-slate-400">
              Get keys from Paystack Dashboard → Settings → API Keys &amp; Webhooks, then paste the webhook URL into
              Paystack so settlement confirmations are delivered automatically.
            </p>
          </div>
          )}

          {paymentGatewayAdmin && (
          <div className="space-y-3 rounded-2xl border border-amber-200 bg-white p-5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                  <CreditCard className="h-4 w-4 text-amber-600" /> Hubtel payouts &amp; Online Checkout
                </h3>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  Receive client payments via Hubtel Online Checkout and disburse staff commissions to mobile money
                  wallets or Ghanaian bank accounts.
                </p>
              </div>
              <span
                className={`rounded-lg px-2 py-1 text-[9px] font-bold uppercase ${
                  hubtelEnabled ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'
                }`}
              >
                {hubtelEnabled ? 'Enabled' : 'Not enabled'}
              </span>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-600">API ID</label>
              <input
                value={hubtelApiId}
                disabled={!canManage}
                onChange={(e) => setHubtelApiId(e.target.value)}
                placeholder="Hubtel Payments API ID"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-[11px] font-semibold text-slate-900 disabled:bg-slate-50"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-600">API key</label>
              <input
                type="password"
                value={hubtelApiKey}
                disabled={!canManage}
                onChange={(e) => setHubtelApiKey(e.target.value)}
                placeholder={
                  currentTenant.hubtelKeyOnFile || currentTenant.hubtelConfigured
                    ? 'Leave blank to keep existing key'
                    : 'Hubtel Payments API key'
                }
                className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-[11px] font-semibold text-slate-900 disabled:bg-slate-50"
              />
              <p className="mt-1 text-[10px] text-slate-400">
                Stored server-side only and never returned to the browser.
              </p>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-600">Disbursement account</label>
              <input
                value={hubtelDisbursementAccount}
                disabled={!canManage}
                onChange={(e) => setHubtelDisbursementAccount(e.target.value)}
                placeholder="Hubtel disbursement account number"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-[11px] font-semibold text-slate-900 disabled:bg-slate-50"
              />
              <p className="mt-1 text-[10px] text-slate-400">
                Prepaid account used to fund staff payouts. It cannot receive customer payments.
              </p>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                Collection account (POS sales)
              </label>
              <input
                value={hubtelCollectionAccount}
                disabled={!canManage}
                onChange={(e) => setHubtelCollectionAccount(e.target.value)}
                placeholder="Hubtel collection account number"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-[11px] font-semibold text-slate-900 disabled:bg-slate-50"
              />
              <p className="mt-1 text-[10px] text-slate-400">
                Used by Hubtel Online Checkout to receive client payments into your facility. Find it in Hubtel
                Dashboard → Account IDs.
              </p>
            </div>
            <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-700">
              <input
                type="checkbox"
                checked={hubtelEnabled}
                disabled={!canManage}
                onChange={(e) => setHubtelEnabled(e.target.checked)}
                className="h-4 w-4 accent-[#2589FF]"
              />
              Enable Hubtel staff payouts
            </label>
            {!hubtelEnabled &&
              hubtelApiId.trim() &&
              hubtelDisbursementAccount.trim() &&
              (hubtelApiKey.trim() || currentTenant.hubtelKeyOnFile || currentTenant.hubtelConfigured) && (
                <p className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[10px] font-semibold text-amber-800">
                  Complete Hubtel credentials detected. Saving will enable payouts automatically.
                </p>
              )}
            {hubtelError && (
              <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] font-semibold text-rose-700">
                {hubtelError}
              </div>
            )}
            {hubtelMessage && (
              <div className="flex items-start gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-[11px] font-semibold text-emerald-700">
                <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {hubtelMessage}
              </div>
            )}
            <div className="flex flex-col gap-2 sm:flex-row">
              <button
                type="button"
                onClick={() => void testHubtel()}
                disabled={!canManage || hubtelTesting || paystackSaving}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-amber-300 bg-white px-4 py-2 text-xs font-bold text-amber-800 hover:bg-amber-50 disabled:opacity-50"
              >
                {hubtelTesting ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <ShieldCheck className="h-3.5 w-3.5" />
                )}
                {hubtelTesting ? 'Testing…' : 'Test Hubtel connection'}
              </button>
              <button
                type="button"
                onClick={() => void saveGatewaySettings('hubtel')}
                disabled={!canManage || paystackSaving || hubtelTesting}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-amber-700 px-4 py-2 text-xs font-bold text-white hover:bg-amber-800 disabled:opacity-50"
              >
                {paystackSaving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                {paystackSaving ? 'Saving…' : 'Save Hubtel settings'}
              </button>
            </div>
            <p className="text-[10px] leading-relaxed text-slate-400">
              Use Hubtel Payments API keys, the collection account for incoming client payments and the disbursement
              account for staff payouts. Payouts must be funded in your Hubtel disbursement wallet.
            </p>
            <p className="text-[10px] leading-relaxed text-slate-400">
              Hubtel Online Checkout initiation does not require IP whitelisting, but the Transaction Status Check
              API (<span className="font-mono">api-txnstatus.hubtel.com</span>) does. Ask Hubtel to allowlist your
              server IP for status checks and payouts.
            </p>
          </div>
          )}

          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <h3 className="text-sm font-bold text-slate-900">Facility location</h3>
            <p className="mt-0.5 text-[11px] text-slate-500">
              Focus Medical Diagnostics operates as a single facility. Branch management is not used.
            </p>
            <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 px-3 py-3">
              <div className="text-xs font-bold text-slate-800">
                {branches[0]?.name || draft.name}
              </div>
              <div className="font-mono text-[10px] text-slate-500">
                {branches[0]?.code || draft.code}
              </div>
              <div className="mt-1 text-[11px] text-slate-500">
                {branches[0]?.address || draft.address || 'Address not set'}
              </div>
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
