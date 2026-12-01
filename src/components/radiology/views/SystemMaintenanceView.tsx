import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Loader2, Power, ShieldAlert } from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { getAuthToken } from '../../../utils/authTokenStore';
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
    const response = await fetch('/api/system/operating-mode', {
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
  const { authenticatedUser, currentUser, setSystemOperatingMode } = useApp();
  const activeUser = authenticatedUser || currentUser;
  const [status, setStatus] = useState<SystemOperatingMode>(DEFAULT_STATUS);
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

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
        Only the platform super administrator can pause or resume the system.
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
                    ? 'All non-administrator operations are paused. Platform super administrators can still sign in and restore service.'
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
        </>
      )}
    </div>
  );
};
