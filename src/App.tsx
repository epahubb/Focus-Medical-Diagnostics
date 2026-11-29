import React, { Suspense, useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { AppProvider, useApp } from './context/AppContext';
import { LoginPage } from './components/auth/LoginPage';
import { ReportVerificationModal } from './components/common/ReportVerificationModal';
import { CookieConsent } from './components/common/CookieConsent';
import { StepUpModal } from './components/common/StepUpModal';
import { FacilityInviteModal } from './components/common/FacilityInviteModal';

const RadiologyPortal = React.lazy(() =>
  import('./components/portals/RadiologyPortal').then((m) => ({ default: m.RadiologyPortal }))
);

const PortalLoading: React.FC = () => (
  <div className="flex min-h-[60vh] items-center justify-center text-sm font-semibold text-slate-300">
    <Loader2 className="mr-2 h-5 w-5 animate-spin text-teal-400" />
    Loading radiology workspace…
  </div>
);

const AppContent: React.FC = () => {
  const { authenticatedUser, authLoading, systemBranding, currentTenant } = useApp();
  const brandName = systemBranding.systemName?.trim() || 'Focus Medical Diagnostics';
  const [verifyCodeParam, setVerifyCodeParam] = useState<string | null>(null);
  const [inviteTokenParam, setInviteTokenParam] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const code = params.get('verify');
    if (code?.trim()) setVerifyCodeParam(code.trim());
    const invite = params.get('invite');
    if (invite?.trim()) setInviteTokenParam(invite.trim());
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

  const inviteModal = inviteTokenParam ? (
    <FacilityInviteModal token={inviteTokenParam} onClose={closeInviteModal} />
  ) : null;

  useEffect(() => {
    document.title = `${brandName} · Radiology Information System`;
  }, [brandName]);

  const handleCloseVerifyModal = () => {
    setVerifyCodeParam(null);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      if (url.searchParams.has('verify')) {
        url.searchParams.delete('verify');
        window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
      }
    }
  };

  if (authLoading) {
    return (
      <>
        <div className="flex min-h-screen items-center justify-center bg-[#0B0F17] font-sans text-slate-200">
          <div className="flex items-center gap-3 text-sm font-semibold">
            <Loader2 className="h-5 w-5 animate-spin text-teal-400" />
            <span>Restoring {brandName} session…</span>
          </div>
        </div>
        {inviteModal}
      </>
    );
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
      <main className="flex-1 w-full px-1.5 py-2 sm:px-3 lg:px-4">
        <Suspense fallback={<PortalLoading />}>
          <RadiologyPortal />
        </Suspense>
      </main>

      <footer className="no-print border-t border-slate-800 bg-black py-2 text-[10px] text-slate-500">
        <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-2 px-4">
          <span>
            <strong className="text-slate-300">{brandName}</strong> · Radiology Information System &
            PACS Workstation
          </span>
          <span className="font-mono">
            {currentTenant?.code || 'RADIOLOGY'} · Ghana Data Protection Act (Act 843) aligned
          </span>
        </div>
      </footer>

      {verifyCodeParam && (
        <ReportVerificationModal initialCode={verifyCodeParam} onClose={handleCloseVerifyModal} />
      )}
      {inviteModal}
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
