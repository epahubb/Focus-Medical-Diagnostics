import React, { useEffect, useState } from 'react';
import { Cookie, ShieldCheck, X } from 'lucide-react';

const CONSENT_KEY = 'teapcare_cookie_choice_v1';
type Choice = 'accepted' | 'essential_only';

interface StoredChoice {
  choice: Choice;
  at: string;
  version: number;
}

/**
 * Transparency banner for essential cookies. TeapCare does not load analytics,
 * advertising, session-replay or heatmap scripts, so choosing "Essential only"
 * and "Accept" result in the same runtime behaviour; both are recorded so the
 * visitor's decision is evidenced.
 */
export const CookieConsent: React.FC = () => {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const raw = window.localStorage.getItem(CONSENT_KEY);
      if (!raw) {
        setVisible(true);
        return;
      }
      const parsed = JSON.parse(raw) as Partial<StoredChoice>;
      if (!parsed?.choice || parsed.version !== 1) setVisible(true);
    } catch {
      setVisible(true);
    }
  }, []);

  const record = (choice: Choice) => {
    try {
      const payload: StoredChoice = {
        choice,
        at: new Date().toISOString(),
        version: 1
      };
      window.localStorage.setItem(CONSENT_KEY, JSON.stringify(payload));
    } catch {
      // Storage may be blocked by the browser; the notice can still be dismissed.
    }
    setVisible(false);
  };

  if (!visible) return null;

  return (
    <div
      role="dialog"
      aria-live="polite"
      aria-label="Cookie notice"
      className="fixed inset-x-0 bottom-0 z-[90] p-3 sm:p-4 pointer-events-none"
    >
      <div className="mx-auto max-w-4xl pointer-events-auto rounded-2xl border border-slate-200 bg-white/98 backdrop-blur-md shadow-2xl p-4 sm:p-5">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-teal-50 border border-teal-200 text-teal-700 flex items-center justify-center shrink-0">
            <Cookie className="w-4 h-4" />
          </div>
          <div className="min-w-0 flex-1 space-y-2">
            <div className="flex items-start justify-between gap-2">
              <h2 className="text-sm font-extrabold text-slate-900">Cookies and your privacy</h2>
              <button
                type="button"
                onClick={() => record('essential_only')}
                aria-label="Dismiss cookie notice"
                className="p-1 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-[11px] sm:text-xs text-slate-600 leading-relaxed">
              We use a strictly necessary session cookie to keep you signed in and protect your
              account. We do not use advertising, cross-site tracking, analytics, heatmaps or
              session-replay scripts. Read the{' '}
              <a href="/privacy" className="font-semibold text-teal-700 underline">
                Privacy Policy
              </a>
              .
            </p>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => record('accepted')}
                className="px-3.5 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-[11px] font-bold inline-flex items-center gap-1.5"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                Accept
              </button>
              <button
                type="button"
                onClick={() => record('essential_only')}
                className="px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-[11px] font-bold"
              >
                Essential only
              </button>
              <span className="text-[10px] text-slate-500">
                No marketing cookies are used, so both options are equivalent today.
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
