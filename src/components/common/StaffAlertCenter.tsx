import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Bell, BellRing, FileText, Receipt, UserPlus, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';

type AlertCategory = 'payment' | 'referral' | 'report' | 'request' | 'registration' | 'other';

interface StaffAlertEvent {
  id: string;
  userName: string;
  role: string;
  module: string;
  action: string;
  details: string;
  timestamp: string;
}

interface DisplayAlert {
  id: string;
  category: AlertCategory;
  title: string;
  message: string;
  timestamp: string;
}

const STYLE_BY_CATEGORY: Record<
  AlertCategory,
  { shell: string; icon: string; badge: string }
> = {
  payment: {
    shell: 'border-emerald-200 bg-white text-slate-900 dark:border-emerald-800 dark:bg-slate-900 dark:text-slate-100',
    icon: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300',
    badge: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
  },
  referral: {
    shell: 'border-sky-200 bg-white text-slate-900 dark:border-sky-800 dark:bg-slate-900 dark:text-slate-100',
    icon: 'bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300',
    badge: 'bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300'
  },
  report: {
    shell: 'border-violet-200 bg-white text-slate-900 dark:border-violet-800 dark:bg-slate-900 dark:text-slate-100',
    icon: 'bg-violet-50 text-violet-700 dark:bg-violet-950/60 dark:text-violet-300',
    badge: 'bg-violet-50 text-violet-700 dark:bg-violet-950/60 dark:text-violet-300'
  },
  request: {
    shell: 'border-amber-200 bg-white text-slate-900 dark:border-amber-800 dark:bg-slate-900 dark:text-slate-100',
    icon: 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300',
    badge: 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
  },
  registration: {
    shell: 'border-teal-200 bg-white text-slate-900 dark:border-teal-800 dark:bg-slate-900 dark:text-slate-100',
    icon: 'bg-teal-50 text-teal-700 dark:bg-teal-950/60 dark:text-teal-300',
    badge: 'bg-teal-50 text-teal-700 dark:bg-teal-950/60 dark:text-teal-300'
  },
  other: {
    shell: 'border-slate-200 bg-white text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100',
    icon: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
    badge: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
  }
};

function classifyStaffAlert(event: StaffAlertEvent): Omit<DisplayAlert, 'id' | 'timestamp'> | null {
  const action = String(event.action || '').trim();
  const actor = String(event.userName || '').trim() || 'Staff';
  const details = String(event.details || '').trim();
  const message = details ? `${actor}: ${details}` : `Recorded by ${actor}`;
  if (!action) return null;

  if (/^Payment Recorded$/i.test(action) || /refund/i.test(action)) {
    return {
      category: 'payment',
      title: /refund/i.test(action) ? 'Payment refund' : 'Payment received',
      message
    };
  }
  if (/referral/i.test(action)) {
    return {
      category: 'referral',
      title:
        action === 'Submitted Referral Request'
          ? 'New referral received'
          : action === 'Service Request Referral Recorded'
            ? 'Referral request recorded'
            : action === 'Assign Referring Physician'
              ? 'Referring physician assigned'
              : action,
      message
    };
  }
  if (
    /Radiologist Sign-Off|Radiology Report Released|Radiologist Report Amended|Verify Diagnostic Report|Release Partial Laboratory Report|External Report Uploaded/i.test(
      action
    )
  ) {
    return {
      category: 'report',
      title:
        action === 'Verify Diagnostic Report'
          ? 'Laboratory report verified'
          : action === 'Radiologist Sign-Off'
            ? 'Radiology report signed off'
            : action === 'Radiology Report Released'
              ? 'Radiology report released'
              : action,
      message
    };
  }
  if (/Critical/i.test(action)) {
    return { category: 'report', title: 'Critical finding alert', message };
  }
  if (action === 'Schedule Imaging Study' || action === 'Create Laboratory Requisition') {
    return {
      category: 'request',
      title: action === 'Schedule Imaging Study' ? 'New imaging request' : 'New laboratory request',
      message
    };
  }
  if (action === 'Patient Registration') {
    return { category: 'registration', title: 'New patient registered', message };
  }
  if (action === 'Procedure Assigned') {
    return { category: 'other', title: 'Procedure assigned', message };
  }
  return null;
}

function formatAlertTime(timestamp: string): string {
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export const StaffAlertCenter: React.FC = () => {
  const { authenticatedUser, currentUser, currentTenant } = useApp();
  const activeUser = authenticatedUser || currentUser;
  const canReceiveStaffAlerts =
    Boolean(authenticatedUser) &&
    activeUser.role !== 'patient' &&
    activeUser.role !== 'physician';
  const [alerts, setAlerts] = useState<DisplayAlert[]>([]);
  const [notificationPermission, setNotificationPermission] = useState<string>(() => {
    if (typeof window === 'undefined' || typeof Notification === 'undefined') return 'unsupported';
    return Notification.permission;
  });
  const audioContextRef = useRef<AudioContext | null>(null);
  const expiryTimersRef = useRef<number[]>([]);

  const ensureAudioContext = useCallback((): AudioContext | null => {
    if (typeof window === 'undefined') return null;
    if (!audioContextRef.current) {
      const Ctor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return null;
      try {
        audioContextRef.current = new Ctor();
      } catch {
        return null;
      }
    }
    return audioContextRef.current;
  }, []);

  const unlockAudio = useCallback(() => {
    const ctx = ensureAudioContext();
    if (ctx && ctx.state === 'suspended') {
      void ctx.resume().catch(() => undefined);
    }
  }, [ensureAudioContext]);

  const playAlertChime = useCallback(() => {
    const ctx = ensureAudioContext();
    if (!ctx) return;
    try {
      if (ctx.state === 'suspended') void ctx.resume().catch(() => undefined);
      const start = ctx.currentTime;
      [880, 1174.66].forEach((frequency, index) => {
        const oscillator = ctx.createOscillator();
        const gain = ctx.createGain();
        oscillator.type = 'sine';
        oscillator.frequency.value = frequency;
        const noteStart = start + index * 0.16;
        gain.gain.setValueAtTime(0.0001, noteStart);
        gain.gain.exponentialRampToValueAtTime(0.18, noteStart + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, noteStart + 0.24);
        oscillator.connect(gain);
        gain.connect(ctx.destination);
        oscillator.start(noteStart);
        oscillator.stop(noteStart + 0.25);
      });
    } catch {
      // Audio is best-effort; the visual in-app alert still appears.
    }
  }, [ensureAudioContext]);

  const showSystemNotification = useCallback((alert: DisplayAlert) => {
    if (typeof window === 'undefined' || typeof Notification === 'undefined') return;
    if (Notification.permission !== 'granted') return;
    if (!document.hidden) return;
    try {
      const notification = new Notification(alert.title, {
        body: alert.message.slice(0, 240),
        tag: alert.id
      });
      notification.onclick = () => {
        window.focus();
        notification.close();
      };
    } catch {
      // Some embedded/hardened browsers reject programmatic notifications.
    }
  }, []);

  const pushAlert = useCallback(
    (alert: DisplayAlert) => {
      setAlerts((prev) => [alert, ...prev].slice(0, 6));
      playAlertChime();
      showSystemNotification(alert);
      const timer = window.setTimeout(() => {
        setAlerts((prev) => prev.filter((item) => item.id !== alert.id));
      }, 14000);
      expiryTimersRef.current.push(timer);
    },
    [playAlertChime, showSystemNotification]
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const unlock = () => unlockAudio();
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock);
    window.addEventListener('touchstart', unlock, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
      window.removeEventListener('touchstart', unlock);
    };
  }, [unlockAudio]);

  useEffect(() => {
    return () => {
      for (const timer of expiryTimersRef.current) window.clearTimeout(timer);
      expiryTimersRef.current = [];
      if (audioContextRef.current) {
        void audioContextRef.current.close().catch(() => undefined);
        audioContextRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (!canReceiveStaffAlerts || !authenticatedUser) return;
    let cancelled = false;
    const seen = new Set<string>();
    let since = new Date().toISOString();
    const actorName = authenticatedUser.name;

    const poll = async () => {
      if (cancelled) return;
      try {
        const res = await fetch(`/api/staff-alerts?since=${encodeURIComponent(since)}`, {
          credentials: 'include',
          headers: { 'X-Requested-With': 'TeapCare-SPA' }
        });
        if (!res.ok) return;
        const data = (await res.json()) as { events?: StaffAlertEvent[]; serverTime?: string };
        if (cancelled) return;
        const events = Array.isArray(data.events) ? data.events : [];
        for (const event of events) {
          if (!event?.id || seen.has(event.id)) continue;
          seen.add(event.id);
          if (event.userName === actorName) continue;
          const classified = classifyStaffAlert(event);
          if (!classified) continue;
          pushAlert({
            ...classified,
            id: event.id,
            timestamp: event.timestamp
          });
        }
        const serverMs = data.serverTime ? Date.parse(data.serverTime) : Date.now();
        since = new Date(serverMs - 1500).toISOString();
      } catch {
        // Offline or transient errors are retried on the next interval.
      }
    };

    void poll();
    const timer = window.setInterval(() => void poll(), 8000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [canReceiveStaffAlerts, authenticatedUser?.id, authenticatedUser?.name, currentTenant.id, pushAlert]);

  if (!canReceiveStaffAlerts || !authenticatedUser) return null;

  const enableAlerts = async () => {
    unlockAudio();
    if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
      try {
        const result = await Notification.requestPermission();
        setNotificationPermission(result);
      } catch {
        // Keep the sound/in-app alert active even if browser permission fails.
      }
    } else if (typeof Notification !== 'undefined') {
      setNotificationPermission(Notification.permission);
    }
    playAlertChime();
  };

  return (
    <>
      <div className="no-print pointer-events-none fixed right-3 top-3 z-[120] flex w-[min(380px,calc(100vw-1.5rem))] flex-col gap-2 sm:right-5 sm:top-5">
        {alerts.map((alert) => {
          const style = STYLE_BY_CATEGORY[alert.category];
          const Icon =
            alert.category === 'payment'
              ? Receipt
              : alert.category === 'referral' || alert.category === 'registration'
                ? UserPlus
                : FileText;
          return (
            <div
              key={alert.id}
              role="alert"
              className={`pointer-events-auto flex items-start gap-2.5 rounded-2xl border p-3 shadow-xl ${style.shell}`}
            >
              <span className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${style.icon}`}>
                <Icon className="h-4 w-4" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className={`rounded-full px-2 py-0.5 text-[9px] font-black uppercase tracking-wide ${style.badge}`}>
                    {alert.category}
                  </span>
                  <span className="text-[10px] font-semibold text-slate-400">
                    {formatAlertTime(alert.timestamp)}
                  </span>
                </div>
                <div className="mt-1 text-xs font-bold leading-tight">{alert.title}</div>
                <div className="mt-0.5 line-clamp-3 text-[11px] font-medium opacity-75">
                  {alert.message}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setAlerts((prev) => prev.filter((item) => item.id !== alert.id))}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
                aria-label="Dismiss alert"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          );
        })}
      </div>
      <button
        type="button"
        onClick={() => void enableAlerts()}
        title={
          notificationPermission === 'granted'
            ? 'Alerts enabled — click to test sound'
            : 'Enable alert sound and desktop notifications'
        }
        aria-label="Enable alert sound and desktop notifications"
        className="no-print fixed bottom-4 right-4 z-[90] inline-flex h-10 w-10 items-center justify-center rounded-full border border-slate-300 bg-white text-slate-600 shadow-lg transition hover:bg-slate-50 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
      >
        {notificationPermission === 'granted' ? (
          <BellRing className="h-4 w-4 text-emerald-600" />
        ) : (
          <Bell className="h-4 w-4" />
        )}
      </button>
    </>
  );
};
