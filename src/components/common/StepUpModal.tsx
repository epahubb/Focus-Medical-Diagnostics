import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, KeyRound, Loader2, ShieldCheck, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';

/**
 * In-app MFA step-up challenge. Sensitive operations call `requestStepUp()`
 * instead of forcing the operator to sign out and back in.
 */
export const StepUpModal: React.FC = () => {
  const {
    stepUpOpen,
    stepUpBusy,
    stepUpError,
    submitStepUp,
    cancelStepUp
  } = useApp();
  const [code, setCode] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!stepUpOpen) {
      setCode('');
      return;
    }
    const timer = window.setTimeout(() => inputRef.current?.focus(), 60);
    return () => window.clearTimeout(timer);
  }, [stepUpOpen]);

  if (!stepUpOpen) return null;

  return (
    <div className="fixed inset-0 z-[95] flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 bg-slate-50 px-5 py-4">
          <div className="flex items-start gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-700 ring-1 ring-teal-200">
              <KeyRound className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-extrabold text-slate-900">
                Confirm with your authenticator
              </h2>
              <p className="mt-0.5 text-[11px] leading-relaxed text-slate-500">
                This sensitive action needs a fresh second-factor confirmation. Your session stays
                signed in.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={cancelStepUp}
            disabled={stepUpBusy}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Cancel MFA verification"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form
          onSubmit={(event) => {
            event.preventDefault();
            void submitStepUp(code);
          }}
          className="space-y-3 p-5"
        >
          <label className="block">
            <span className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-slate-500">
              6-digit code
            </span>
            <input
              ref={inputRef}
              value={code}
              onChange={(event) =>
                setCode(event.target.value.replace(/\D/g, '').slice(0, 6))
              }
              inputMode="numeric"
              autoComplete="one-time-code"
              placeholder="000000"
              className="w-full rounded-xl border border-slate-300 px-3 py-3 text-center font-mono text-xl tracking-[0.45em] text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20"
            />
          </label>

          {stepUpError && (
            <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 p-2.5 text-[11px] text-rose-800">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{stepUpError}</span>
            </div>
          )}

          <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-[10px] leading-relaxed text-slate-500">
            Open your authenticator app and enter the current 6-digit code. Recovery codes are not
            accepted for step-up verification.
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={cancelStepUp}
              disabled={stepUpBusy}
              className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-60"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={stepUpBusy || code.length !== 6}
              className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2 text-xs font-bold text-white hover:bg-teal-800 disabled:opacity-50"
            >
              {stepUpBusy ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" /> Verifying…
                </>
              ) : (
                <>
                  <ShieldCheck className="h-3.5 w-3.5" /> Verify & continue
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
