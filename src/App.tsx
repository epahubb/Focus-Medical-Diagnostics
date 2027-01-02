import React, { Suspense, useEffect, useState } from 'react';
import { AlertTriangle, Loader2, RefreshCw, ScanLine, WifiOff } from 'lucide-react';
import { AppProvider, useApp } from './context/AppContext';
import { LoginPage } from './components/auth/LoginPage';
import { ReportVerificationModal } from './components/common/ReportVerificationModal';
import { MessageBoxHost } from './components/common/MessageBoxHost';
import { CookieConsent } from './components/common/CookieConsent';
import { StepUpModal } from './components/common/StepUpModal';
import { GlobalActionGuard } from './components/common/GlobalActionGuard';
import { StaffAlertCenter } from './components/common/StaffAlertCenter';
import { GlobalTableExport } from './components/common/GlobalTableExport';
import { FacilityInviteModal } from './components/common/FacilityInviteModal';
import { HubtelPaymentReturnVerifier } from './components/common/HubtelPaymentReturnVerifier';
import { PublicInvoicePaymentPage } from './components/public/PublicInvoicePaymentPage';
import { MarketingSite } from './components/marketing/MarketingSite';

const DiagnosticsPortal = React.lazy(() =>
  import('./components/portals/DiagnosticsPortal').then((m) => ({ default: m.DiagnosticsPortal }))
);

const PortalLoading: React.FC<{ logoUrl?: string; brandName?: string }> = ({ logoUrl, brandName }) => (
  <div className="flex min-h-[60vh] items-center justify-center px-4">
    <div className="w-full max-w-sm rounded-3xl border border-slate-800 bg-[#111827] p-7 text-center shadow-2xl">
      {logoUrl ? (
        <img
          src={logoUrl}
          alt={`${brandName || 'Facility'} logo`}
          referrerPolicy="no-referrer"
          className="mx-auto h-14 w-auto max-w-[200px] rounded-xl bg-white object-contain p-1.5"
        />
      ) : (
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-teal-500/30 bg-teal-500/10 text-teal-300">
          <ScanLine className="h-6 w-6" />
        </div>
      )}
      <div className="mt-4 flex items-center justify-center gap-2 text-sm font-bold text-slate-200">
        <Loader2 className="h-4 w-4 animate-spin text-teal-400" />
        Preparing secure workspace
      </div>
      <p className="mt-1.5 text-[11px] leading-relaxed text-slate-500">
        Loading the laboratory, RIS, PACS and reporting workspaces for your facility.
      </p>
      <div className="mt-5 h-1 overflow-hidden rounded-full bg-slate-800">
        <div className="h-full w-1/2 animate-pulse rounded-full bg-teal-500/70" />
      </div>
    </div>
  </div>
);

const AppContent: React.FC = () => {
  const {
    authenticatedUser,
    authLoading,
    sessionExpired,
    startupError,
    retryStartup,
    systemBranding,
    currentTenant,
    currentPortal,
    setCurrentPortal
  } = useApp();
  const brandName = systemBranding.systemName?.trim() || 'Focus Medical Diagnostics';
  const [verifyCodeParam, setVerifyCodeParam] = useState<string | null>(null);
  const [inviteTokenParam, setInviteTokenParam] = useState<string | null>(null);
  const [payTokenParam, setPayTokenParam] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    return new URLSearchParams(window.location.search).get('pay')?.trim() || null;
  });
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine
  );

  useEffect(() => {
    const goOnline = () => setIsOnline(true);
    const goOffline = () => setIsOnline(false);
    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
    };
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const code = params.get('verify');
    if (code?.trim()) setVerifyCodeParam(code.trim());
    const invite = params.get('invite');
    if (invite?.trim()) setInviteTokenParam(invite.trim());
    const pay = params.get('pay');
    if (pay?.trim()) setPayTokenParam(pay.trim());
  }, []);

  const closeInviteModal = () => {
    setInviteTokenParam(null);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      if (url.searchParams.has('invite')) {
        url.searchParams.delete('invite');
        window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
      }
    }
  };

  const openStaffLogin = () => {
    if (typeof window !== 'undefined' && window.location.pathname !== '/login') {
      window.history.replaceState({}, '', '/login');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
    setCurrentPortal('login');
  };

  const hasPortalIntent =
    typeof window !== 'undefined' &&
    ['verify', 'invite', 'facility', 'pay'].some((key) =>
      new URLSearchParams(window.location.search).has(key)
    );

  const inviteModal = inviteTokenParam ? (
    <FacilityInviteModal token={inviteTokenParam} onClose={closeInviteModal} />
  ) : null;

  useEffect(() => {
    document.title =
      !authenticatedUser && currentPortal === 'website'
        ? `${brandName} | Laboratory, Imaging & Diagnostic Care`
        : `${brandName} · Integrated Diagnostic Services`;
  }, [brandName, authenticatedUser, currentPortal]);

  const handleCloseVerifyModal = () => {
    setVerifyCodeParam(null);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      if (url.searchParams.has('verify')) {
        url.searchParams.delete('verify');
        url.searchParams.delete('d');
        window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
      }
    }
  };

  if (authLoading) {
    return (
      <>
        <div className="flex min-h-screen items-center justify-center bg-[#0B0F17] px-4 font-sans text-slate-200">
          <div className="w-full max-w-sm rounded-3xl border border-slate-800 bg-[#111827] p-7 text-center shadow-2xl">
            {systemBranding.logoUrl ? (
              <img
                src={systemBranding.logoUrl}
                alt={`${brandName} logo`}
                referrerPolicy="no-referrer"
                className="mx-auto h-16 w-auto max-w-[220px] rounded-xl bg-white object-contain p-2"
              />
            ) : (
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-teal-500/30 bg-teal-500/10 text-teal-300">
                <ScanLine className="h-6 w-6" />
              </div>
            )}
            <div className="mt-4 text-sm font-bold text-white">{brandName}</div>
            <div className="mt-2 flex items-center justify-center gap-2 text-xs font-semibold text-slate-400">
              <Loader2 className="h-4 w-4 animate-spin text-teal-400" />
              Restoring your secure session…
            </div>
          </div>
        </div>
        {inviteModal}
      </>
    );
  }

  if (startupError) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0B0F17] p-4 font-sans text-slate-100">
        <div className="w-full max-w-md rounded-3xl border border-rose-500/25 bg-[#111827] p-7 text-center shadow-2xl">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-rose-500/30 bg-rose-500/10 text-rose-300">
            <AlertTriangle className="h-6 w-6" />
          </div>
          <h1 className="mt-4 text-lg font-bold text-white">{brandName} is temporarily unavailable</h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-400">{startupError}</p>
          <div className="mt-5 flex flex-col gap-2 sm:flex-row">
            <button
              type="button"
              onClick={retryStartup}
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 py-2.5 text-xs font-bold text-white hover:bg-teal-600"
            >
              <RefreshCw className="h-4 w-4" /> Retry connection
            </button>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center justify-center rounded-xl border border-slate-700 px-4 py-2.5 text-xs font-bold text-slate-300 hover:bg-slate-800"
            >
              Reload page
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (payTokenParam) {
    return <PublicInvoicePaymentPage token={payTokenParam} />;
  }

  if (!authenticatedUser && currentPortal === 'website' && !hasPortalIntent) {
    return <MarketingSite onStaffLogin={openStaffLogin} />;
  }

  if (!authenticatedUser) {
    return (
      <>
        <LoginPage />
        {verifyCodeParam && (
          <ReportVerificationModal initialCode={verifyCodeParam} onClose={handleCloseVerifyModal} />
        )}
        {inviteModal}
      </>
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-[#0B0F17] font-sans text-slate-100">
      <a href="#workspace-main" className="tc-skip-link">
        Skip to workspace
      </a>
      {!isOnline && (
        <div
          role="status"
          className="no-print flex items-center justify-center gap-2 border-b border-amber-400/30 bg-amber-500/15 px-4 py-2 text-[11px] font-semibold text-amber-100"
        >
          <WifiOff className="h-3.5 w-3.5" />
          You are offline. Review and save actions may fail until the connection returns.
        </div>
      )}
      <main id="workspace-main" tabIndex={-1} className="flex-1 w-full px-1.5 py-2 sm:px-3 lg:px-4 focus:outline-none">
        <Suspense
          fallback={<PortalLoading logoUrl={systemBranding.logoUrl} brandName={brandName} />}
        >
          <DiagnosticsPortal />
        </Suspense>
      </main>

      <footer className="no-print border-t border-slate-800 bg-black py-2 text-[10px] text-slate-400">
        <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-2 px-4">
          <span>
            <strong className="text-slate-300">{brandName}</strong> · Integrated Diagnostic Services · LIMS &amp;
            RIS/PACS
          </span>
          <span className="font-mono">
            System developed by Epahubb Consult · +233 570 364 383 · epahubb.com ·{' '}
            {currentTenant?.code || 'RADIOLOGY'}
          </span>
        </div>
      </footer>

      {verifyCodeParam && (
        <ReportVerificationModal initialCode={verifyCodeParam} onClose={handleCloseVerifyModal} />
      )}
      {inviteModal}
      <HubtelPaymentReturnVerifier />
      <GlobalActionGuard />
      <MessageBoxHost />
      <GlobalTableExport />
      <StaffAlertCenter />
      {sessionExpired && (
        <div
          className="fixed inset-0 z-[200] overflow-y-auto bg-[#0B0F17]"
          role="dialog"
          aria-modal="true"
          aria-label="Session expired — sign in again to continue"
        >
          <div className="sticky top-0 z-10 border-b border-amber-400/30 bg-amber-500/15 px-4 py-3 text-center text-xs font-semibold text-amber-100">
            Your session expired after inactivity. Sign in again to continue from where you left off — your
            current screen and unsaved form data will be kept.
          </div>
          <LoginPage />
        </div>
      )}
    </div>
  );
};

export default function App() {
  return (
    <AppProvider>
      <AppContent />
      <StepUpModal />
      <CookieConsent />
    </AppProvider>
  );
}
