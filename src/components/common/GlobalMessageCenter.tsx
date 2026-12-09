import React, { useMemo } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Info,
  MessageSquare,
  X
} from 'lucide-react';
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

const toneClass: Record<MessageType, string> = {
  success: 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300',
  error: 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-300',
  warning: 'border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300',
  info: 'border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-800 dark:bg-blue-950/40 dark:text-blue-300'
};

const MessageIcon: React.FC<{ type: MessageType }> = ({ type }) =>
  type === 'success' ? (
    <CheckCircle2 className="h-3.5 w-3.5" />
  ) : type === 'warning' || type === 'error' ? (
    <AlertTriangle className="h-3.5 w-3.5" />
  ) : (
    <Info className="h-3.5 w-3.5" />
  );

/**
 * Always-visible message centre shared by every diagnostics workspace.
 * Messages stay on screen until staff dismiss them, and the panel sits above
 * all modals so payment, registration and clinical confirmations are never
 * hidden.
 */
export const GlobalMessageCenter: React.FC = () => {
  const { toasts: radiologyToasts, dismissToast: dismissRadiology } = useRadiology();
  const { toasts: laboratoryToasts, dismissToast: dismissLaboratory } = useLaboratory();
  const [minimised, setMinimised] = React.useState(false);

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

  const dismiss = (message: PortalMessage) => {
    if (message.source === 'radiology') dismissRadiology(message.id);
    else dismissLaboratory(message.id);
  };

  const clearAll = () => {
    radiologyToasts.forEach((toast) => dismissRadiology(toast.id));
    laboratoryToasts.forEach((toast) => dismissLaboratory(toast.id));
  };

  return (
    <div
      className="no-print pointer-events-none fixed left-1/2 top-20 z-[200] w-[calc(100%-1.5rem)] max-w-lg -translate-x-1/2 sm:top-24"
      aria-live="polite"
      role="status"
    >
      <div className="pointer-events-auto overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-[#0f172a]">
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-3 py-2 dark:border-slate-800">
          <button
            type="button"
            onClick={() => setMinimised((value) => !value)}
            className="flex min-w-0 items-center gap-2 text-[10px] font-black uppercase tracking-[0.14em] text-slate-600 dark:text-slate-300"
            aria-expanded={!minimised}
          >
            <MessageSquare className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
            <span>Messages</span>
            <span className="rounded-full border border-slate-200 px-1.5 py-0.5 text-[9px] font-bold text-slate-500 dark:border-slate-700 dark:text-slate-400">
              {messages.length}
            </span>
          </button>
          <div className="flex items-center gap-2">
            {messages.length > 0 && (
              <button
                type="button"
                onClick={clearAll}
                className="text-[9px] font-bold uppercase tracking-wide text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                Clear all
              </button>
            )}
            <button
              type="button"
              onClick={() => setMinimised((value) => !value)}
              aria-label={minimised ? 'Show messages' : 'Minimise messages'}
              className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
            >
              {minimised ? <ChevronDown className="h-4 w-4" /> : <ChevronUp className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {!minimised && (
          <div className="max-h-[55vh] divide-y divide-slate-100 overflow-y-auto dark:divide-slate-800">
            {messages.length === 0 ? (
              <div className="px-4 py-3 text-center text-[11px] font-medium text-slate-500 dark:text-slate-400">
                No new messages. Completed actions will appear here until you dismiss them.
              </div>
            ) : (
              messages.map((message) => (
                <div key={`${message.source}-${message.id}`} className="flex items-start gap-2.5 px-3 py-2.5">
                  <span
                    className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border ${toneClass[message.type]}`}
                  >
                    <MessageIcon type={message.type} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`text-[9px] font-black uppercase tracking-wide ${
                          message.type === 'success'
                            ? 'text-emerald-600 dark:text-emerald-300'
                            : message.type === 'error'
                            ? 'text-rose-600 dark:text-rose-300'
                            : message.type === 'warning'
                            ? 'text-amber-600 dark:text-amber-300'
                            : 'text-blue-600 dark:text-blue-300'
                        }`}
                      >
                        {message.type}
                      </span>
                      <span className="shrink-0 font-mono text-[9px] text-slate-400 dark:text-slate-500">
                        {new Date(message.createdAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit'
                        })}
                      </span>
                    </div>
                    <div className="text-[11px] font-semibold leading-snug text-slate-700 dark:text-slate-200">
                      {message.text}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => dismiss(message)}
                    className="shrink-0 text-slate-300 hover:text-slate-600 dark:text-slate-600 dark:hover:text-slate-300"
                    aria-label="Dismiss message"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  );
};
