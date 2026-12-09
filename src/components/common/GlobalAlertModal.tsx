import React, { useMemo } from 'react';
import { AlertTriangle, CheckCircle2, Info, XCircle } from 'lucide-react';
import { useRadiology } from '../../context/RadiologyContext';
import { useLaboratory } from '../../context/LaboratoryContext';

type MessageType = 'success' | 'error' | 'warning' | 'info';

interface PortalMessage {
  id: string;
  type: MessageType;
  text: string;
  createdAt: number;
  source: 'radiology' | 'laboratory';
}

const ALERT_TITLES: Record<MessageType, string> = {
  success: 'Action completed',
  error: 'Action failed',
  warning: 'Attention needed',
  info: 'Information'
};

const ALERT_STYLES: Record<
  MessageType,
  { icon: React.ReactNode; badge: string; button: string }
> = {
  success: {
    icon: <CheckCircle2 className="h-5 w-5" />,
    badge: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300',
    button: 'bg-emerald-600 hover:bg-emerald-700'
  },
  error: {
    icon: <XCircle className="h-5 w-5" />,
    badge: 'bg-rose-100 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300',
    button: 'bg-rose-600 hover:bg-rose-700'
  },
  warning: {
    icon: <AlertTriangle className="h-5 w-5" />,
    badge: 'bg-amber-100 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300',
    button: 'bg-amber-600 hover:bg-amber-700'
  },
  info: {
    icon: <Info className="h-5 w-5" />,
    badge: 'bg-blue-100 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300',
    button: 'bg-blue-600 hover:bg-blue-700'
  }
};

/**
 * Shows diagnostic alerts as a centred modal. Alerts remain queued until
 * staff acknowledge them, so a success or failure message can never disappear
 * before it has been read.
 */
export const GlobalAlertModal: React.FC = () => {
  const { toasts: radiologyToasts, dismissToast: dismissRadiology } = useRadiology();
  const { toasts: laboratoryToasts, dismissToast: dismissLaboratory } = useLaboratory();

  const messages = useMemo<PortalMessage[]>(
    () =>
      [
        ...radiologyToasts.map((toast) => ({
          ...toast,
          source: 'radiology' as const
        })),
        ...laboratoryToasts.map((toast) => ({
          ...toast,
          source: 'laboratory' as const
        }))
      ].sort((a, b) => a.createdAt - b.createdAt),
    [radiologyToasts, laboratoryToasts]
  );

  if (messages.length === 0) return null;

  const message = messages[0];
  const style = ALERT_STYLES[message.type];

  const dismiss = (target: PortalMessage) => {
    if (target.source === 'radiology') dismissRadiology(target.id);
    else dismissLaboratory(target.id);
  };

  const dismissAll = () => {
    radiologyToasts.forEach((toast) => dismissRadiology(toast.id));
    laboratoryToasts.forEach((toast) => dismissLaboratory(toast.id));
  };

  return (
    <div
      className="fixed inset-0 z-[300] flex items-center justify-center overflow-y-auto bg-slate-950/65 p-4 backdrop-blur-sm"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="global-alert-title"
      aria-describedby="global-alert-message"
    >
      <div className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-[#0f172a]">
        <div className="flex items-start gap-3 px-5 pt-5">
          <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full ${style.badge}`}>
            {style.icon}
          </span>
          <div className="min-w-0 flex-1">
            <div className="text-[9px] font-black uppercase tracking-[0.16em] text-slate-400 dark:text-slate-500">
              {message.type}
            </div>
            <h2
              id="global-alert-title"
              className="mt-0.5 text-base font-extrabold tracking-tight text-slate-900 dark:text-white"
            >
              {ALERT_TITLES[message.type]}
            </h2>
          </div>
        </div>

        <p
          id="global-alert-message"
          className="mt-3 whitespace-pre-wrap px-5 text-sm font-medium leading-relaxed text-slate-700 dark:text-slate-200"
        >
          {message.text}
        </p>

        <div className="mt-5 flex items-center justify-between gap-3 border-t border-slate-100 bg-slate-50 px-5 py-3 dark:border-slate-800 dark:bg-slate-900/60">
          <span className="text-[10px] font-semibold text-slate-400 dark:text-slate-500">
            {messages.length > 1 ? `${messages.length} alerts pending` : '1 alert'}
          </span>
          <div className="flex items-center gap-2">
            {messages.length > 1 && (
              <button
                type="button"
                onClick={dismissAll}
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-[11px] font-bold text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
              >
                Dismiss all
              </button>
            )}
            <button
              type="button"
              autoFocus
              onClick={() => dismiss(message)}
              className={`rounded-lg px-4 py-2 text-[11px] font-bold text-white ${style.button}`}
            >
              {messages.length > 1 ? 'Next' : 'OK'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
