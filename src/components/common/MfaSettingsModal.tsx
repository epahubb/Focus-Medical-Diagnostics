import React, { useState } from 'react';
import { Check, Copy, Loader2, ShieldCheck, X } from 'lucide-react';

interface MfaSettingsModalProps {
  onClose: () => void;
  alreadyEnabled: boolean;
  onChanged?: () => void | Promise<void>;
}

export const MfaSettingsModal: React.FC<MfaSettingsModalProps> = ({
  onClose,
  alreadyEnabled,
  onChanged
}) => {
  const [stage, setStage] = useState<'start' | 'enrolling' | 'activated' | 'disabling'>(alreadyEnabled ? 'start' : 'start');
  const [secret, setSecret] = useState('');
  const [otpauthUrl, setOtpauthUrl] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  const request = async (path: string, body: unknown) => {
    const res = await fetch(path, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'TeapCare-SPA' },
      body: JSON.stringify(body)
    });
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok, data };
  };

  const beginEnrollment = async () => {
    setError('');
    setBusy(true);
    try {
      const { ok, data } = await request('/api/auth/mfa/enroll', { password });
      if (!ok) {
        setError(data.error || 'Unable to start MFA enrolment.');
        return;
      }
      setSecret(data.secret);
      setOtpauthUrl(data.otpauthUrl);
      setStage('enrolling');
    } finally {
      setBusy(false);
    }
  };

  const activate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const { ok, data } = await request('/api/auth/mfa/activate', { code: code.trim() });
      if (!ok) {
        setError(data.error || 'Invalid authenticator code.');
        return;
      }
      setRecoveryCodes(Array.isArray(data.recoveryCodes) ? data.recoveryCodes : []);
      setStage('activated');
      await onChanged?.();
    } finally {
      setBusy(false);
    }
  };

  const disable = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const { ok, data } = await request('/api/auth/mfa/disable', {
        password,
        code: code.trim()
      });
      if (!ok) {
        setError(data.error || 'Unable to disable MFA.');
        return;
      }
      await onChanged?.();
      onClose();
    } finally {
      setBusy(false);
    }
  };

  const copyRecovery = async () => {
    try {
      await navigator.clipboard.writeText(recoveryCodes.join('\n'));
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard may be blocked; the codes remain visible.
    }
  };

  return (
    <div className="fixed inset-0 z-[70] bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-lg rounded-2xl bg-white shadow-2xl border border-slate-200 overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
          <div className="flex items-center gap-2">
            <span className="w-8 h-8 rounded-lg bg-teal-50 border border-teal-200 flex items-center justify-center">
              <ShieldCheck className="w-4 h-4 text-teal-700" />
            </span>
            <div>
              <h2 className="text-sm font-bold text-slate-900">Multi-factor authentication</h2>
              <p className="text-[11px] text-slate-500">TOTP authenticator · verified by the server</p>
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="text-slate-400 hover:text-slate-700">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-sm text-slate-700">
          {error && (
            <div className="rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs px-3 py-2">{error}</div>
          )}

          {stage === 'start' && !alreadyEnabled && (
            <>
              <p>
                Add a second factor to protect administrative and clinical actions. You will need an authenticator
                app such as Google Authenticator, Microsoft Authenticator or 1Password.
              </p>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Confirm your current password"
                className="w-full h-10 px-3 rounded-xl border border-slate-200 text-sm"
              />
              <button
                type="button"
                onClick={beginEnrollment}
                disabled={busy}
                className="w-full h-10 rounded-xl bg-teal-700 hover:bg-teal-800 text-white font-semibold text-sm flex items-center justify-center gap-2 disabled:opacity-60"
              >
                {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
                Start enrolment
              </button>
            </>
          )}

          {stage === 'start' && alreadyEnabled && (
            <>
              <p>MFA is enabled on this account. To disable it you must provide your password and a current code.</p>
              <form onSubmit={disable} className="space-y-3">
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Current password"
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 text-sm"
                />
                <input
                  required
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="6-digit authenticator code"
                  inputMode="numeric"
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 text-sm font-mono tracking-widest"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full h-10 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-semibold text-sm disabled:opacity-60"
                >
                  Disable MFA
                </button>
                <p className="text-[11px] text-slate-500">
                  Your password and a current authenticator code are required. Deployment policy may lock MFA on for
                  privileged accounts.
                </p>
              </form>
            </>
          )}

          {stage === 'enrolling' && (
            <form onSubmit={activate} className="space-y-3">
              <p>Add this account to your authenticator app, then enter the current 6-digit code.</p>
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
                <div className="text-[11px] uppercase tracking-wide text-slate-500 font-semibold mb-1">Secret</div>
                <div className="font-mono text-xs break-all text-slate-900">{secret}</div>
                <div className="font-mono text-[10px] break-all text-slate-500 mt-1">{otpauthUrl}</div>
              </div>
              <input
                autoFocus
                required
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="000000"
                inputMode="numeric"
                className="w-full h-11 px-3 rounded-xl border border-slate-200 text-center text-lg font-mono tracking-[0.4em]"
              />
              <button
                type="submit"
                disabled={busy}
                className="w-full h-10 rounded-xl bg-teal-700 hover:bg-teal-800 text-white font-semibold text-sm disabled:opacity-60"
              >
                {busy ? 'Verifying…' : 'Activate MFA'}
              </button>
            </form>
          )}

          {stage === 'activated' && (
            <>
              <div className="rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs px-3 py-2 flex items-center gap-2">
                <Check className="w-4 h-4" /> MFA is now enabled.
              </div>
              <p className="text-xs text-slate-600">
                Store these one-time recovery codes securely. Each code can be used once if you lose your
                authenticator.
              </p>
              <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-50 border border-slate-200 p-3 font-mono text-xs">
                {recoveryCodes.map((rc) => (
                  <span key={rc}>{rc}</span>
                ))}
              </div>
              <button
                type="button"
                onClick={copyRecovery}
                className="w-full h-10 rounded-xl border border-slate-300 text-slate-700 font-semibold text-sm flex items-center justify-center gap-2"
              >
                {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                {copied ? 'Copied' : 'Copy recovery codes'}
              </button>
              <button
                type="button"
                onClick={onClose}
                className="w-full h-10 rounded-xl bg-slate-900 text-white font-semibold text-sm"
              >
                Done
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
