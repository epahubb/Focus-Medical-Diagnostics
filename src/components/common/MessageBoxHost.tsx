import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, ShieldCheck, X } from 'lucide-react';
import {
  registerConfirmHandler,
  type ConfirmOptions
} from '../../utils/confirmDialog';

interface PendingConfirmation {
  options: ConfirmOptions;
  resolve: (value: boolean) => void;
}

/**
 * App-wide message box used for add/edit/delete confirmations instead of
 * native browser alerts. It renders once at the application root.
 */
export const MessageBoxHost: React.FC = () => {
  const [pending, setPending] = useState<PendingConfirmation | null>(null);
  const pendingRef = useRef<PendingConfirmation | null>(null);

  useEffect(() => {
    pendingRef.current = pending;
  }, [pending]);

  useEffect(() => {
    return registerConfirmHandler(
      (options) =>
        new Promise<boolean>((resolve) => {
          setPending({ options, resolve });
        })
    );
  }, []);

  const close = (value: boolean) => {
    const current = pendingRef.current;
    if (current) current.resolve(value);
    setPending(null);
  };

  if (!pending) return null;

  const tone = pending.options.tone || 'default';
  const confirmLabel =
    pending.options.confirmLabel ||
    (tone === 'danger' ? 'Delete' : tone === 'warning' ? 'Continue' : 'Continue');
  const cancelLabel = pending.options.cancelLabel || 'Cancel';
  const title =
    pending.options.title ||
    (tone === 'danger' ? 'Confirm deletion' : 'Confirm action');

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-[#131924]">
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div className="flex items-start gap-3">
            <span
              className={`flex h-9 w-9 shrink-0 items-center justify-center border ${
                tone === 'danger'
                  ? 'border-rose-200 bg-rose-50 text-rose-600 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-300'
                  : tone === 'warning'
                  ? 'border-amber-200 bg-amber-50 text-amber-600 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300'
                  : 'border-blue-200 bg-blue-50 text-blue-600 dark:border-blue-800 dark:bg-blue-950/40 dark:text-blue-300'
              }`}
            >
              {tone === 'danger' ? (
                <AlertTriangle className="h-4 w-4" />
              ) : tone === 'warning' ? (
                <ShieldCheck className="h-4 w-4" />
              ) : (
                <CheckCircle2 className="h-4 w-4" />
              )}
            </span>
            <div>
              <h3 className="text-sm font-black text-slate-900 dark:text-white">{title}</h3>
              <p className="mt-1 text-xs font-medium leading-relaxed text-slate-600 dark:text-slate-300">
                {pending.options.message}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => close(false)}
            aria-label="Close message box"
            className="border border-slate-200 p-1 text-slate-400 hover:bg-slate-50 hover:text-slate-700 dark:border-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
        <div className="flex justify-end gap-2 px-5 py-3">
          <button
            type="button"
            onClick={() => close(false)}
            className="border border-slate-200 bg-white px-4 py-2 text-[11px] font-bold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#131924] dark:text-slate-300 dark:hover:bg-slate-800"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            data-no-confirm
            onClick={() => close(true)}
            className={`px-4 py-2 text-[11px] font-bold text-white ${
              tone === 'danger'
                ? 'bg-rose-600 hover:bg-rose-700'
                : tone === 'warning'
                ? 'bg-amber-600 hover:bg-amber-700'
                : 'bg-blue-600 hover:bg-blue-700'
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};

export default MessageBoxHost;
