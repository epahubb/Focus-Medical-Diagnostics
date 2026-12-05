import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, KeyRound, Loader2, Power, ShieldAlert, Trash2 } from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { ACCESS_DENIED_MESSAGE } from '../../../config/accessControl';
import { getAuthToken } from '../../../utils/authTokenStore';
import { fetchWithStepUp } from '../../../utils/stepUpBridge';
import type { SystemOperatingMode } from '../../../types';

const DEFAULT_STATUS: SystemOperatingMode = { mode: 'operational' };

async function request<T>(method: 'GET' | 'PUT', body?: unknown): Promise<
  { ok: true; data: T } | { ok: false; error: string }
> {
  try {
    const token = getAuthToken();
    const headers: Record<string, string> = { 'X-Requested-With': 'TeapCare-SPA' };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (token) headers.Authorization = `Bearer ${token}`;
    const response = await fetchWithStepUp('/api/system/operating-mode', {
      method,
      credentials: 'include',
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined
    });
    const json = await response.json().catch(() => ({}));
    if (!response.ok) {
      return { ok: false, error: (json as { error?: string }).error || `Request failed (${response.status})` };
    }
    return { ok: true, data: json as T };
  } catch {
    return { ok: false, error: 'Unable to reach the platform service.' };
  }
}

export const SystemMaintenanceView: React.FC = () => {
  const { authenticatedUser, currentUser, setSystemOperatingMode, logout } = useApp();
  const activeUser = authenticatedUser || currentUser;
  const [status, setStatus] = useState<SystemOperatingMode>(DEFAULT_STATUS);
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [resetConfirmation, setResetConfirmation] = useState('');
  const [resetPassword, setResetPassword] = useState('');
  const [resetMfaCode, setResetMfaCode] = useState('');
  const [resetAcknowledged, setResetAcknowledged] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [resetError, setResetError] = useState('');
  const [resetSuccess, setResetSuccess] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    const result = await request<{ operatingMode: SystemOperatingMode }>('GET');
    setLoading(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setStatus(result.data.operatingMode || DEFAULT_STATUS);
    setMessage(result.data.operatingMode?.message || '');
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (activeUser.role !== 'super_admin') {
    return (
      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-xs font-semibold text-amber-900">
        <ShieldAlert className="mb-2 h-5 w-5" />
        {ACCESS_DENIED_MESSAGE}
      </div>
    );
  }

  const isMaintenance = status.mode === 'maintenance';

  const save = async (nextMode: 'operational' | 'maintenance') => {
    setSaving(true);
    setError('');
    setSuccess('');
    const result = await setSystemOperatingMode(
      nextMode,
      nextMode === 'maintenance' ? message.trim() : ''
    );
    setSaving(false);
    if (!result.ok) {
      setError(result.error || 'System operating mode could not be changed.');
      return;
    }
    await load();
    setSuccess(
      nextMode === 'maintenance'
        ? 'Maintenance mode enabled. Non-administrator operations are paused and the notice is live on the login screen.'
        : 'Maintenance mode disabled. Normal operations have resumed.'
    );
  };

  const performFactoryReset = async () => {
    if (
      resetConfirmation !== 'DELETE ALL DATA' ||
      !resetPassword ||
      !resetMfaCode.trim() ||
      !resetAcknowledged
    ) {
      setResetError('Complete the confirmation phrase, password, MFA code and acknowledgement.');
      return;
    }
    if (
      !window.confirm(
        'This permanently deletes every clinical, financial, staff, configuration and audit record. The administrator account and facility are preserved. Continue?'
      )
    ) {
      return;
    }
    setResetting(true);
    setResetError('');
    setResetSuccess('');
    try {
      const token = getAuthToken();
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'X-Requested-With': 'TeapCare-SPA'
      };
      if (token) headers.Authorization = `Bearer ${token}`;
      const response = await fetch('/api/system/reset-data', {
        method: 'POST',
        credentials: 'include',
        headers,
        body: JSON.stringify({
          confirmation: resetConfirmation,
          password: resetPassword,
          mfaCode: resetMfaCode.trim()
        })
      });
      const json = await response.json().catch(() => ({}));
      if (!response.ok) {
        setResetError((json as { error?: string }).error || 'The database reset failed.');
        setResetting(false);
        return;
      }
      setResetSuccess('All database data has been deleted. You will be signed out.');
      setResetting(false);
      window.setTimeout(() => {
        void logout().finally(() => {
          window.location.assign('/login');
        });
      }, 1600);
    } catch {
      setResetError('Unable to reach the platform service.');
      setResetting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
          <ShieldAlert className="h-5 w-5 text-[#2589FF]" /> System Maintenance
        </h2>
        <p className="text-xs text-slate-500">
          Pause all non-administrator operations across every facility. The notice is shown on the login screen.
        </p>
      </div>

      {loading ? (
        <div className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-white p-4 text-xs font-semibold text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading system status…
        </div>
      ) : (
        <>
          <div
            className={`rounded-2xl border p-5 ${
              isMaintenance
                ? 'border-rose-200 bg-rose-50 text-rose-900'
                : 'border-emerald-200 bg-emerald-50 text-emerald-900'
            }`}
          >
            <div className="flex items-start gap-2">
              {isMaintenance ? (
                <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
              ) : (
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" />
              )}
              <div>
                <div className="text-sm font-bold">
                  {isMaintenance ? 'Maintenance mode is active' : 'System is operating normally'}
                </div>
                <div className="mt-1 text-[11px] leading-relaxed">
                  {isMaintenance
                    ? 'All non-administrator operations are paused.'
                    : 'All facilities and users can work normally.'}
                </div>
                {status.updatedAt && (
                  <div className="mt-2 text-[10px] opacity-80">
                    Last changed {new Date(status.updatedAt).toLocaleString()}
                    {status.updatedBy ? ` by ${status.updatedBy}` : ''}
                  </div>
                )}
              </div>
            </div>
          </div>

          {isMaintenance && status.message && (
            <div className="rounded-2xl border border-slate-200 bg-white p-4 text-xs text-slate-700">
              <div className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Login notice</div>
              <div className="mt-1">{status.message}</div>
            </div>
          )}

          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <label className="block text-xs font-semibold text-slate-700" htmlFor="maintenance-message">
              Notice shown on the login screen
            </label>
            <textarea
              id="maintenance-message"
              rows={3}
              maxLength={400}
              value={message}
              onChange={(event) => setMessage(event.target.value)}
              placeholder="For example: Planned maintenance is in progress. Please try again at 18:00 GMT."
              className="mt-2 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-medium text-slate-900 focus:border-[#2589FF] focus:outline-none"
            />
            <div className="mt-3 flex flex-wrap gap-2">
              {isMaintenance ? (
                <button
                  type="button"
                  onClick={() => void save('operational')}
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-60"
                >
                  {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Power className="h-3.5 w-3.5" />}
                  Resume normal operations
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void save('maintenance')}
                  disabled={saving || message.trim().length < 3}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-rose-700 px-4 py-2 text-xs font-bold text-white hover:bg-rose-800 disabled:opacity-60"
                >
                  {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ShieldAlert className="h-3.5 w-3.5" />}
                  Pause all operations
                </button>
              )}
              <button
                type="button"
                onClick={() => void load()}
                disabled={saving}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50 disabled:opacity-60"
              >
                Refresh
              </button>
            </div>
            {!isMaintenance && message.trim().length < 3 && (
              <p className="mt-2 text-[10px] font-semibold text-amber-700">
                Add a short notice before pausing operations.
              </p>
            )}
          </div>

          {error && (
            <div className="flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-800">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {error}
            </div>
          )}
          {success && (
            <div className="flex items-start gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-semibold text-emerald-800">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /> {success}
            </div>
          )}

          <div className="rounded-2xl border border-rose-300 bg-rose-50 p-5">
            <h3 className="flex items-center gap-2 text-sm font-bold text-rose-900">
              <Trash2 className="h-4 w-4" /> Delete all database data
            </h3>
            <div className="mt-3 space-y-2 rounded-xl border border-rose-200 bg-white/70 p-3 text-[11px] leading-relaxed text-rose-900">
              <p className="font-bold">This is a permanent factory reset.</p>
              <p>
                Every patient, order, report, invoice, payment, staff, compensation, ledger, configuration and audit
                record will be deleted. The signed-in super administrator account and the facility record are kept so
                you can sign in again.
              </p>
              <p>This action cannot be undone.</p>
            </div>
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-[11px] font-semibold text-rose-900 sm:col-span-2">
                Type <span className="font-mono">DELETE ALL DATA</span> to confirm
                <input
                  value={resetConfirmation}
                  onChange={(event) => setResetConfirmation(event.target.value)}
                  placeholder="DELETE ALL DATA"
                  autoComplete="off"
                  className="w-full rounded-xl border border-rose-300 bg-white px-3 py-2 font-mono text-xs font-bold text-rose-900 focus:border-rose-500 focus:outline-none"
                />
              </label>
              <label className="space-y-1 text-[11px] font-semibold text-rose-900">
                Administrator password
                <input
                  type="password"
                  value={resetPassword}
                  onChange={(event) => setResetPassword(event.target.value)}
                  autoComplete="current-password"
                  className="w-full rounded-xl border border-rose-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900 focus:border-rose-500 focus:outline-none"
                />
              </label>
              <label className="space-y-1 text-[11px] font-semibold text-rose-900">
                Authenticator or recovery code
                <div className="relative">
                  <KeyRound className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-rose-400" />
                  <input
                    value={resetMfaCode}
                    onChange={(event) => setResetMfaCode(event.target.value)}
                    placeholder="6-digit code or recovery code"
                    autoComplete="one-time-code"
                    className="w-full rounded-xl border border-rose-300 bg-white py-2 pl-9 pr-3 font-mono text-xs font-semibold text-slate-900 focus:border-rose-500 focus:outline-none"
                  />
                </div>
              </label>
              <label className="flex items-start gap-2 rounded-xl border border-rose-200 bg-white/70 p-3 text-[11px] font-semibold text-rose-900 sm:col-span-2">
                <input
                  type="checkbox"
                  checked={resetAcknowledged}
                  onChange={(event) => setResetAcknowledged(event.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-rose-400"
                />
                I understand that this permanently deletes all database records and cannot be undone.
              </label>
            </div>
            {resetError && (
              <div className="mt-3 flex items-start gap-2 rounded-xl border border-rose-300 bg-white p-3 text-[11px] font-semibold text-rose-800">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {resetError}
              </div>
            )}
            {resetSuccess && (
              <div className="mt-3 flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-[11px] font-semibold text-emerald-800">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /> {resetSuccess}
              </div>
            )}
            <button
              type="button"
              onClick={() => void performFactoryReset()}
              disabled={
                resetting ||
                resetConfirmation !== 'DELETE ALL DATA' ||
                !resetPassword ||
                !resetMfaCode.trim() ||
                !resetAcknowledged
              }
              className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-rose-700 px-4 py-2 text-xs font-bold text-white hover:bg-rose-800 disabled:cursor-not-allowed disabled:bg-rose-200 disabled:text-rose-500"
            >
              {resetting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
              Permanently delete all data
            </button>
          </div>
        </>
      )}
    </div>
  );
};
