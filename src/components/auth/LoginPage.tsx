import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Building2,
  Eye,
  EyeOff,
  HeartPulse,
  Loader2,
  Lock,
  Mail,
  Moon,
  Phone,
  QrCode,
  ShieldCheck,
  Sun,
  User as UserIcon,
  UserPlus
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { PortalType } from '../../types';
import loginAtriumImg from '../../assets/images/login_clinical_atrium_1794810017162.jpg';
import { ReportVerificationModal } from '../common/ReportVerificationModal';
import { applyPageSeo } from '../../utils/seo';
import { setAuthToken } from '../../utils/authTokenStore';

function ageFromDob(dob: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dob)) return null;
  const [year, month, day] = dob.split('-').map(Number);
  const birth = new Date(Date.UTC(year, month - 1, day));
  if (
    birth.getUTCFullYear() !== year ||
    birth.getUTCMonth() + 1 !== month ||
    birth.getUTCDate() !== day ||
    birth.getTime() > Date.now()
  ) {
    return null;
  }
  const today = new Date();
  let age = today.getUTCFullYear() - year;
  const monthDelta = today.getUTCMonth() + 1 - month;
  if (monthDelta < 0 || (monthDelta === 0 && today.getUTCDate() < day)) age -= 1;
  return age;
}

const PORTAL_LABELS: Record<PortalType, string> = {
  website: 'Platform Home',
  login: 'Sign In',
  super_admin: 'Super Admin Governance',
  org_admin: 'Facility Administration',
  reception: 'Reception & Triage Desk',
  laboratory: 'Laboratory (LIMS)',
  radiology: 'Radiology (RIS / PACS)',
  pharmacy: 'Pharmacy Suite & POS',
  finance: 'Finance & Billing Ledger',
  patient: 'Patient Health Portal',
  physician: 'Physician Referral Portal'
};

export const LoginPage: React.FC = () => {
  const {
    tenants,
    intendedPortal,
    setIntendedPortal,
    setCurrentPortal,
    login,
    completeMfaLogin,
    registerPatientAccount,
    systemBranding,
    currentTenant,
    theme,
    toggleTheme
  } = useApp();

  const brandName = currentTenant?.name?.trim() || systemBranding.systemName?.trim() || 'Focus Medical Diagnostics';
  const brandTagline =
    currentTenant?.tagline?.trim() ||
    systemBranding.systemTagline?.trim() ||
    'Integrated Laboratory, RIS & PACS';
  const loginBgSrc = systemBranding.loginBgUrl?.trim() || loginAtriumImg;
  const loginBgOpacity = Math.min(100, Math.max(0, systemBranding.loginBgOpacity ?? 55));
  const loginBgBlur = Math.min(24, Math.max(0, systemBranding.loginBgBlur ?? 0));
  const loginBgOverlayOpacity = Math.min(
    100,
    Math.max(0, systemBranding.loginBgOverlayOpacity ?? 60)
  );

  const [mode, setMode] = useState<'signin' | 'register'>('signin');
  const [imgFailed, setImgFailed] = useState(false);
  const [showVerifyModal, setShowVerifyModal] = useState(false);
  const [maintenance, setMaintenance] = useState<{ mode: string; message?: string } | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/system-status', { credentials: 'include' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data?.operatingMode) {
          setMaintenance(data.operatingMode);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  // A new background must be allowed to load even if an earlier URL failed.
  useEffect(() => {
    setImgFailed(false);
  }, [loginBgSrc]);

  // First-Run Super Admin Setup State
  const [needsAdminSetup, setNeedsAdminSetup] = useState(false);
  const [setupName, setSetupName] = useState('Platform Super Admin');
  const [setupEmail, setSetupEmail] = useState('superadmin@focusmedicaldiagnostics.com');
  const [setupPassword, setSetupPassword] = useState('');
  const [setupDob, setSetupDob] = useState('');
  const [setupSubmitting, setSetupSubmitting] = useState(false);

  useEffect(() => {
    applyPageSeo({
      title: `Sign In & Portal Access | ${brandName}`,
      description: `Secure sign-in for diagnostic staff, patients, referring physicians, and facility administrators on ${brandName}.`,
      canonicalPath: '/login',
      robots: 'noindex, nofollow, noarchive'
    });
  }, [brandName]);

  useEffect(() => {
    let active = true;
    fetch('/api/auth/setup-status', { credentials: 'include' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data && typeof data.needsAdminSetup === 'boolean') {
          setNeedsAdminSetup(data.needsAdminSetup);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  // Sign In state
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [mfaChallenge, setMfaChallenge] = useState<string | null>(null);
  const [mfaCode, setMfaCode] = useState('');
  const [mfaRecoveryCode, setMfaRecoveryCode] = useState('');
  const [useRecoveryCode, setUseRecoveryCode] = useState(false);
  const [resetMode, setResetMode] = useState(false);
  const [resetEmail, setResetEmail] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [resetPassword, setResetPassword] = useState('');
  const [resetNotice, setResetNotice] = useState('');

  React.useEffect(() => {
    if (typeof window === 'undefined') return;
    const token = new URLSearchParams(window.location.search).get('resetToken');
    if (token) {
      setResetToken(token);
      setResetMode(true);
    }
  }, []);

  const handleRequestReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setResetNotice('');
    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/password-reset/request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'TeapCare-SPA' },
        body: JSON.stringify({ email: resetEmail.trim() })
      });
      const data = await res.json().catch(() => ({}));
      setResetNotice(
        data.devResetToken
          ? `Development reset token: ${data.devResetToken}`
          : data.message || 'If an account matches, reset instructions have been sent.'
      );
      if (data.devResetToken) setResetToken(data.devResetToken);
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setResetNotice('');
    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/password-reset/confirm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'TeapCare-SPA' },
        body: JSON.stringify({ token: resetToken.trim(), newPassword: resetPassword })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(data.error || 'Password reset failed.');
        return;
      }
      setResetNotice('Password updated. You can now sign in with your new password.');
      setResetPassword('');
      setResetToken('');
      setResetMode(false);
    } finally {
      setSubmitting(false);
    }
  };

  // Patient Registration state
  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regGender, setRegGender] = useState<'Female' | 'Male' | 'Other' | 'Not Recorded'>('Not Recorded');
  const [regDob, setRegDob] = useState('');
  const [regAge, setRegAge] = useState('');
  const [regGuardianName, setRegGuardianName] = useState('');
  const [regGuardianPhone, setRegGuardianPhone] = useState('');
  const [regAcceptPolicies, setRegAcceptPolicies] = useState(false);
  const [regTenantId, setRegTenantId] = useState(tenants[0]?.id || 'tenant-epahubb');
  const [regPassword, setRegPassword] = useState('');
  const [showRegPassword, setShowRegPassword] = useState(false);
  const regIsMinor =
    (regDob ? ageFromDob(regDob) : regAge.trim() ? Number(regAge) : null) !== null &&
    ((regDob ? ageFromDob(regDob) : Number(regAge)) as number) < 18;

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (!email.trim() || !password) {
      setErrorMsg('Please enter your email or 6-digit ID and your password.');
      return;
    }
    setSubmitting(true);
    try {
      const result = await login(email.trim(), password);
      if (result.mfaRequired && result.mfaChallenge) {
        setMfaChallenge(result.mfaChallenge);
        setErrorMsg('');
        return;
      }
      if (!result.ok) {
        setErrorMsg(result.error || 'Invalid credentials. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleMfaVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mfaChallenge) return;
    setErrorMsg('');
    setSubmitting(true);
    try {
      const result = await completeMfaLogin(
        mfaChallenge,
        useRecoveryCode ? '' : mfaCode.trim(),
        useRecoveryCode ? mfaRecoveryCode.trim() : undefined
      );
      if (!result.ok) {
        setErrorMsg(result.error || 'Multi-factor verification failed.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleClaimAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(setupEmail.trim())) {
      setErrorMsg('Please enter a valid Super Admin email address.');
      return;
    }
    if (!setupDob || !/^\d{4}-\d{2}-\d{2}$/.test(setupDob) || new Date(setupDob).getTime() > Date.now()) {
      setErrorMsg('Enter a valid administrator date of birth (must be 18 or older).');
      return;
    }
    if (setupPassword.length < 12) {
      setErrorMsg('Super Admin password must be at least 12 characters with upper, lower, number and symbol.');
      return;
    }
    setSetupSubmitting(true);
    try {
      const res = await fetch('/api/auth/claim-admin', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'TeapCare-SPA'
        },
        body: JSON.stringify({
          name: setupName.trim() || 'Platform Super Admin',
          email: setupEmail.trim().toLowerCase(),
          password: setupPassword,
          dateOfBirth: setupDob
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(data.error || 'Unable to complete initial administrator setup.');
        return;
      }
      if (data.token) {
        setAuthToken(data.token);
      }
      setNeedsAdminSetup(false);
      await login(setupEmail.trim().toLowerCase(), setupPassword);
    } catch {
      setErrorMsg('Network error completing initial administrator setup.');
    } finally {
      setSetupSubmitting(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    if (regName.trim().length < 3) {
      setErrorMsg('Please enter your full name.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(regEmail.trim())) {
      setErrorMsg('Please enter a valid email address.');
      return;
    }
    if (regPhone.trim().length < 7) {
      setErrorMsg('Please enter a valid contact phone number.');
      return;
    }
    if (!regDob && !regAge.trim()) {
      setErrorMsg('Enter your date of birth (or your age if the date is unknown).');
      return;
    }
    if (regDob && ageFromDob(regDob) === null) {
      setErrorMsg('Enter a valid date of birth that is not in the future.');
      return;
    }
    if (regAge.trim() && (!Number.isInteger(Number(regAge)) || Number(regAge) < 0 || Number(regAge) > 120)) {
      setErrorMsg('Age must be a whole number between 0 and 120.');
      return;
    }
    if (regIsMinor && (regGuardianName.trim().length < 3 || regGuardianPhone.trim().length < 7)) {
      setErrorMsg('A parent or guardian name and phone number are required for a patient under 18.');
      return;
    }
    if (!regAcceptPolicies) {
      setErrorMsg('Please accept the Privacy Policy and Terms of Service.');
      return;
    }
    if (regPassword.length < 12) {
      setErrorMsg('Password must be at least 12 characters and include upper case, lower case, a number and a symbol.');
      return;
    }

    setSubmitting(true);
    try {
      const result = await registerPatientAccount({
        fullName: regName.trim(),
        email: regEmail.trim(),
        phone: regPhone.trim(),
        password: regPassword,
        gender: regGender,
        dateOfBirth: regDob || undefined,
        age: regDob ? undefined : Number(regAge) || undefined,
        guardianName: regIsMinor ? regGuardianName.trim() : undefined,
        guardianPhone: regIsMinor ? regGuardianPhone.trim() : undefined,
        acceptTerms: regAcceptPolicies,
        tenantId: regTenantId
      });
      if (!result.ok) {
        setErrorMsg(result.error || 'Unable to register account.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleBackToWebsite = () => {
    setIntendedPortal(null);
    if (typeof window !== 'undefined' && window.location.pathname === '/login') {
      window.history.replaceState({}, '', '/');
    }
    setCurrentPortal('website');
  };

  const isDark = theme === 'dark';

  return (
    <div
      className={`relative min-h-screen w-full font-sans antialiased flex flex-col justify-between overflow-x-hidden transition-colors duration-200 ${
        isDark ? 'bg-[#021734] text-slate-100' : 'bg-[#F4F7FC] text-slate-900'
      }`}
    >
      {/* Full-Bleed Architectural Clinical Backdrop */}
      {!imgFailed && (
        <img
          key={loginBgSrc}
          src={loginBgSrc}
          alt={`${brandName} clinical atrium background`}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="fixed inset-0 w-full h-full object-cover object-center pointer-events-none select-none"
          style={{
            opacity: loginBgOpacity / 100,
            filter: loginBgBlur > 0 ? `blur(${loginBgBlur}px)` : undefined,
            transform: loginBgBlur > 0 ? 'scale(1.08)' : undefined
          }}
        />
      )}
      <div
        aria-hidden="true"
        className={`fixed inset-0 pointer-events-none bg-gradient-to-br ${
          isDark
            ? 'from-[#02152E] via-[#022759] to-[#063B4C]'
            : 'from-[#F4F7FC] via-white to-[#EAF2F4]'
        }`}
        style={{ opacity: loginBgOverlayOpacity / 100 }}
      />
      <div
        aria-hidden="true"
        className="fixed inset-0 pointer-events-none"
        style={{
          backgroundImage: isDark
            ? 'radial-gradient(circle at 50% 42%, rgba(13, 148, 136, 0.18) 0%, rgba(2, 39, 89, 0) 58%)'
            : 'radial-gradient(circle at 50% 42%, rgba(15, 118, 110, 0.08) 0%, rgba(244, 247, 252, 0) 60%)'
        }}
      />

      {/* Top Minimal Navigation Strip */}
      <header className="relative z-10 w-full max-w-[1290px] mx-auto px-5 sm:px-8 pt-5 pb-2 flex items-center justify-between gap-4">
        <div className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border text-xs font-semibold ${isDark ? 'bg-white/10 border-white/15 text-white' : 'bg-white/95 border-slate-200 text-[#022759] shadow-2xs'}`}>
          <span>{brandName} · Radiology</span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={toggleTheme}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              isDark
                ? 'bg-white/10 hover:bg-white/15 border-white/15 text-white'
                : 'bg-white/95 hover:bg-white border-slate-200 text-[#022759] shadow-2xs'
            }`}
            title={isDark ? 'Switch to White View' : 'Switch to Dark View'}
          >
            {isDark ? (
              <>
                <Sun className="w-3.5 h-3.5 text-amber-300" />
                <span>White View</span>
              </>
            ) : (
              <>
                <Moon className="w-3.5 h-3.5 text-[#0F766E]" />
                <span>Dark View</span>
              </>
            )}
          </button>
          <button
            type="button"
            onClick={() => setShowVerifyModal(true)}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              isDark
                ? 'bg-white/10 hover:bg-white/15 border-white/15 text-white'
                : 'bg-white/95 hover:bg-white border-slate-200 text-[#022759] shadow-2xs'
            }`}
          >
            <QrCode className={`w-3.5 h-3.5 ${isDark ? 'text-teal-300' : 'text-[#0F766E]'}`} />
            <span>Verify Report / QR</span>
          </button>
        </div>
      </header>

      {/* Dead-Center Focused Authentication Card */}
      <main className="relative z-10 flex-1 flex flex-col items-center justify-center px-4 sm:px-6 py-6 sm:py-10">
        {maintenance?.mode === 'maintenance' && (
          <div
            role="status"
            className={`mb-4 w-full max-w-[520px] rounded-2xl border p-4 text-xs font-semibold ${
              isDark
                ? 'border-amber-500/40 bg-amber-950/70 text-amber-100'
                : 'border-amber-300 bg-amber-50 text-amber-950'
            }`}
          >
            <div className="flex items-start gap-2">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <div>
                <div className="font-bold">System maintenance in progress</div>
                <div className="mt-1 font-medium leading-relaxed">
                  {maintenance.message ||
                    'All operations are paused while maintenance is completed. Please try again shortly.'}
                </div>
              </div>
            </div>
          </div>
        )}
        <div
          className={`w-full transition-all duration-200 ${
            mode === 'signin' ? 'max-w-[448px]' : 'max-w-[500px]'
          }`}
        >
          <div
            className={`rounded-3xl border p-7 sm:p-9 space-y-6 ${
              isDark
                ? 'bg-[#131924] border-slate-800 shadow-[0_30px_90px_-20px_rgba(2,15,38,0.85)]'
                : 'bg-white border-slate-200/90 shadow-[0_24px_60px_-20px_rgba(15,23,42,0.14)]'
            }`}
          >
            {/* Centered System Identity Header */}
            <div className="text-center space-y-2.5">
              <div className="inline-flex items-center justify-center">
                {systemBranding.logoUrl ? (
                  <img
                    src={systemBranding.logoUrl}
                    alt={brandName}
                    referrerPolicy="no-referrer"
                    className="w-12 h-12 rounded-2xl object-contain bg-white border border-slate-200 dark:border-slate-700 p-1 shadow-xs"
                  />
                ) : (
                  <span className="w-12 h-12 rounded-2xl bg-[#022759] text-teal-400 flex items-center justify-center shadow-xs">
                    <HeartPulse className="w-6 h-6" />
                  </span>
                )}
              </div>
              <div>
                <h1 className="text-xl font-extrabold tracking-tight text-[#022759] dark:text-white">
                  {brandName}
                </h1>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                  {brandTagline}
                </p>
              </div>
            </div>

            {/* Intended Portal Redirect Notice */}
            {intendedPortal && intendedPortal !== 'website' && intendedPortal !== 'login' && (
              <div className="px-3.5 py-2.5 rounded-xl bg-[#F0F7F7] dark:bg-slate-800/80 border border-teal-200/80 dark:border-teal-800 flex items-center justify-between gap-3 text-xs">
                <span className="text-[#022759] dark:text-slate-200">
                  Sign in to continue to{' '}
                  <strong className="font-bold">{PORTAL_LABELS[intendedPortal]}</strong>
                </span>
                <button
                  type="button"
                  onClick={() => setIntendedPortal(null)}
                  className="text-teal-800 dark:text-teal-300 hover:text-[#022759] dark:hover:text-white font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Dismiss
                </button>
              </div>
            )}

            <div className="rounded-xl border border-slate-200/70 bg-[#F1F5F9] px-3 py-2.5 text-center text-xs font-semibold text-[#022759] dark:border-slate-700 dark:bg-slate-800 dark:text-white">
              Secure laboratory &amp; radiology staff sign-in
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-2.5"
              >
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            {mode === 'signin' ? (
              <div className="space-y-5">
                {needsAdminSetup && (
                  <form
                    onSubmit={handleClaimAdmin}
                    className="p-4 rounded-2xl bg-[#F0F7F7] border border-teal-200 space-y-3"
                  >
                    <div className="flex items-start gap-2.5">
                      <ShieldCheck className="w-4 h-4 text-teal-700 shrink-0 mt-0.5" />
                      <div>
                        <div className="text-xs font-bold text-[#022759]">
                          First-time Radiology Setup
                        </div>
                        <p className="text-[11px] text-slate-600 mt-0.5">
                          Create the initial radiology administrator account for this facility.
                        </p>
                      </div>
                    </div>
                    <div className="space-y-2">
                      <input
                        type="text"
                        required
                        value={setupName}
                        onChange={(e) => setSetupName(e.target.value)}
                        placeholder="Administrator Name"
                        className="w-full h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs text-slate-900 focus:outline-none focus:border-teal-600"
                      />
                      <input
                        type="email"
                        required
                        value={setupEmail}
                        onChange={(e) => setSetupEmail(e.target.value)}
                        placeholder="radiology.admin@facility.com"
                        className="w-full h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs text-slate-900 focus:outline-none focus:border-teal-600"
                      />
                      <input
                        type="date"
                        required
                        max={new Date().toISOString().slice(0, 10)}
                        value={setupDob}
                        onChange={(e) => setSetupDob(e.target.value)}
                        className="w-full h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs text-slate-900 focus:outline-none focus:border-teal-600"
                      />
                      <input
                        type="password"
                        required
                        minLength={12}
                        value={setupPassword}
                        onChange={(e) => setSetupPassword(e.target.value)}
                        placeholder="Create Super Admin password (min 12 chars)"
                        className="w-full h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs text-slate-900 focus:outline-none focus:border-teal-600"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={setupSubmitting}
                      className="w-full h-9 px-3 rounded-lg bg-teal-700 hover:bg-teal-800 disabled:opacity-60 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      {setupSubmitting ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          <span>Activating Admin...</span>
                        </>
                      ) : (
                        <span>Claim Radiology Administrator &amp; Sign In</span>
                      )}
                    </button>
                  </form>
                )}

                {mfaChallenge ? (
                  <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-900/70 p-4 backdrop-blur-sm">
                    <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
                  <form onSubmit={handleMfaVerify} className="space-y-4">
                    <div className="text-center space-y-1 pb-1">
                      <h2 className="text-base font-bold tracking-tight text-[#022759]">
                        Two-factor verification
                      </h2>
                      <p className="text-xs text-slate-500">
                        Enter the 6-digit code from your authenticator app. This step is verified by the server.
                      </p>
                    </div>
                    {useRecoveryCode ? (
                      <div>
                        <label htmlFor="mfa-recovery" className="block text-xs font-semibold text-[#022759] mb-1.5">
                          Recovery code
                        </label>
                        <input
                          id="mfa-recovery"
                          type="text"
                          autoComplete="one-time-code"
                          required
                          value={mfaRecoveryCode}
                          onChange={(e) => setMfaRecoveryCode(e.target.value)}
                          placeholder="XXXXX-XXXXX"
                          className="w-full h-11 px-3.5 rounded-xl border border-slate-200 bg-slate-50/70 text-sm font-mono tracking-wider text-slate-900 focus:bg-white focus:outline-none focus:border-teal-600 focus:ring-3 focus:ring-teal-600/15"
                        />
                      </div>
                    ) : (
                      <div>
                        <label htmlFor="mfa-code" className="block text-xs font-semibold text-[#022759] mb-1.5">
                          Authenticator code
                        </label>
                        <input
                          id="mfa-code"
                          type="text"
                          inputMode="numeric"
                          autoComplete="one-time-code"
                          pattern="[0-9]{6}"
                          maxLength={6}
                          required
                          value={mfaCode}
                          onChange={(e) => setMfaCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                          placeholder="000000"
                          className="w-full h-11 px-3.5 rounded-xl border border-slate-200 bg-slate-50/70 text-center text-lg font-mono tracking-[0.4em] text-slate-900 focus:bg-white focus:outline-none focus:border-teal-600 focus:ring-3 focus:ring-teal-600/15"
                        />
                      </div>
                    )}
                    <button
                      type="submit"
                      disabled={submitting}
                      className="w-full h-11 px-4 rounded-xl bg-[#022759] hover:bg-[#03367A] disabled:opacity-60 text-white text-sm font-semibold transition-colors flex items-center justify-center gap-2"
                    >
                      {submitting ? 'Verifying…' : 'Verify and continue'}
                    </button>
                    <div className="flex items-center justify-between text-xs">
                      <button
                        type="button"
                        onClick={() => setUseRecoveryCode((v) => !v)}
                        className="text-teal-700 font-semibold hover:underline"
                      >
                        {useRecoveryCode ? 'Use authenticator code' : 'Use a recovery code'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setMfaChallenge(null);
                          setMfaCode('');
                          setMfaRecoveryCode('');
                          setUseRecoveryCode(false);
                        }}
                        className="text-slate-500 hover:text-slate-800"
                      >
                        Start over
                      </button>
                    </div>
                  </form>
                    </div>
                  </div>
                ) : (
                <form onSubmit={handleSignIn} className="space-y-4">
                  <div>
                    <label
                      htmlFor="login-email"
                      className="block text-xs font-semibold text-[#022759] mb-1.5"
                    >
                      Email or 6-digit ID
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="login-email"
                        type="text"
                        autoComplete="username"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="name@facility.com or 123456"
                        className="w-full h-11 pl-10 pr-3.5 rounded-xl border border-slate-200 bg-slate-50/70 text-sm text-slate-900 placeholder-slate-400 focus:bg-white focus:outline-none focus:border-teal-600 focus:ring-3 focus:ring-teal-600/15 transition-all"
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label
                        htmlFor="login-password"
                        className="block text-xs font-semibold text-[#022759]"
                      >
                        Password
                      </label>
                    </div>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="login-password"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="current-password"
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Enter your password"
                        className="w-full h-11 pl-10 pr-11 rounded-xl border border-slate-200 bg-slate-50/70 text-sm text-slate-900 placeholder-slate-400 focus:bg-white focus:outline-none focus:border-teal-600 focus:ring-3 focus:ring-teal-600/15 transition-all"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-[#022759] cursor-pointer"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <div className="flex justify-end -mt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setResetMode(true);
                        setResetEmail(email);
                      }}
                      className="text-[11px] font-semibold text-teal-700 hover:underline"
                    >
                      Forgot password?
                    </button>
                  </div>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full h-11 px-4 rounded-xl bg-[#022759] hover:bg-[#03367A] disabled:opacity-60 text-white text-sm font-semibold transition-colors flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer shadow-xs"
                  >
                    {submitting ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Signing In...</span>
                      </>
                    ) : (
                      <>
                        <span>Sign In to Workspace</span>
                        <ArrowRight className="w-4 h-4 text-teal-300" />
                      </>
                    )}
                  </button>
                </form>
                )}

                {resetMode && (
                  <div className="mt-4 pt-4 border-t border-slate-200 space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="text-xs font-bold text-[#022759] uppercase tracking-wide">Reset password</h3>
                      <button
                        type="button"
                        onClick={() => {
                          setResetMode(false);
                          setResetNotice('');
                          setErrorMsg('');
                        }}
                        className="text-[11px] text-slate-500 hover:text-slate-800"
                      >
                        Back to sign in
                      </button>
                    </div>

                    {resetNotice && (
                      <div className="rounded-lg bg-teal-50 border border-teal-200 text-teal-900 text-[11px] px-3 py-2 break-all">
                        {resetNotice}
                      </div>
                    )}

                    {!resetToken ? (
                      <form onSubmit={handleRequestReset} className="space-y-2">
                        <input
                          type="email"
                          required
                          value={resetEmail}
                          onChange={(e) => setResetEmail(e.target.value)}
                          placeholder="Account email address"
                          className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-slate-50/70 text-sm"
                        />
                        <button
                          type="submit"
                          disabled={submitting}
                          className="w-full h-10 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold disabled:opacity-60"
                        >
                          {submitting ? 'Sending…' : 'Send reset instructions'}
                        </button>
                        <p className="text-[10px] text-slate-500">
                          Delivery requires the facility’s SMS or email provider. For privacy, the response is the
                          same whether or not an account exists.
                        </p>
                      </form>
                    ) : (
                      <form onSubmit={handleConfirmReset} className="space-y-2">
                        <input
                          type="password"
                          required
                          value={resetPassword}
                          onChange={(e) => setResetPassword(e.target.value)}
                          placeholder="New password (12+ chars, mixed case, number, symbol)"
                          className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-slate-50/70 text-sm"
                        />
                        <button
                          type="submit"
                          disabled={submitting}
                          className="w-full h-10 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold disabled:opacity-60"
                        >
                          {submitting ? 'Updating…' : 'Set new password'}
                        </button>
                      </form>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <form onSubmit={handleRegister} className="space-y-4">
                <div className="text-center space-y-0.5 pb-1">
                  <h2 className="text-base font-bold tracking-tight text-[#022759]">
                    Create Patient Health Account
                  </h2>
                  <p className="text-xs text-slate-500">
                    Generates a verified Medical Record Number (MRN) for test results &amp; prescriptions.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div className="sm:col-span-2">
                    <label
                      htmlFor="reg-name"
                      className="block text-xs font-semibold text-[#022759] mb-1"
                    >
                      Full Name
                    </label>
                    <div className="relative">
                      <UserIcon className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="reg-name"
                        type="text"
                        required
                        value={regName}
                        onChange={(e) => setRegName(e.target.value)}
                        placeholder="e.g. Efua Mensah-Bonsu"
                        className="w-full h-10 pl-10 pr-3 rounded-xl border border-slate-200 bg-slate-50/70 text-sm text-slate-900 focus:bg-white focus:outline-none focus:border-teal-600 focus:ring-3 focus:ring-teal-600/15"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="reg-email"
                      className="block text-xs font-semibold text-[#022759] mb-1"
                    >
                      Email Address
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="reg-email"
                        type="email"
                        required
                        value={regEmail}
                        onChange={(e) => setRegEmail(e.target.value)}
                        placeholder="efua@example.com"
                        className="w-full h-10 pl-10 pr-3 rounded-xl border border-slate-200 bg-slate-50/70 text-sm text-slate-900 focus:bg-white focus:outline-none focus:border-teal-600 focus:ring-3 focus:ring-teal-600/15"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="reg-phone"
                      className="block text-xs font-semibold text-[#022759] mb-1"
                    >
                      Mobile Number
                    </label>
                    <div className="relative">
                      <Phone className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="reg-phone"
                        type="tel"
                        required
                        value={regPhone}
                        onChange={(e) => setRegPhone(e.target.value)}
                        placeholder="+233 24 000 0000"
                        className="w-full h-10 pl-10 pr-3 rounded-xl border border-slate-200 bg-slate-50/70 text-sm text-slate-900 focus:bg-white focus:outline-none focus:border-teal-600 focus:ring-3 focus:ring-teal-600/15"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="reg-gender"
                      className="block text-xs font-semibold text-[#022759] mb-1"
                    >
                      Gender
                    </label>
                    <select
                      id="reg-gender"
                      value={regGender}
                      onChange={(e) =>
                        setRegGender(e.target.value as 'Female' | 'Male' | 'Other' | 'Not Recorded')
                      }
                      className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-slate-50/70 text-sm text-slate-900 focus:bg-white focus:outline-none focus:border-teal-600 focus:ring-3 focus:ring-teal-600/15"
                    >
                      <option value="Female">Female</option>
                      <option value="Male">Male</option>
                      <option value="Other">Other</option>
                      <option value="Not Recorded">Prefer not to say / Not recorded</option>
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="reg-dob"
                      className="block text-xs font-semibold text-[#022759] mb-1"
                    >
                      Date of Birth *
                    </label>
                    <input
                      id="reg-dob"
                      type="date"
                      required={!regAge.trim()}
                      max={new Date().toISOString().slice(0, 10)}
                      value={regDob}
                      onChange={(e) => setRegDob(e.target.value)}
                      className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-slate-50/70 text-sm text-slate-900 focus:bg-white focus:outline-none focus:border-teal-600 focus:ring-3 focus:ring-teal-600/15"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="reg-age"
                      className="block text-xs font-semibold text-[#022759] mb-1"
                    >
                      Age (if date of birth is unknown)
                    </label>
                    <input
                      id="reg-age"
                      type="number"
                      min={0}
                      max={120}
                      value={regAge}
                      onChange={(e) => setRegAge(e.target.value)}
                      placeholder="e.g. 34"
                      className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-slate-50/70 text-sm text-slate-900 focus:bg-white focus:outline-none focus:border-teal-600 focus:ring-3 focus:ring-teal-600/15"
                    />
                  </div>

                  {regIsMinor && (
                    <>
                      <div>
                        <label className="block text-xs font-semibold text-[#022759] mb-1">
                          Parent / Guardian Full Name *
                        </label>
                        <input
                          type="text"
                          required
                          value={regGuardianName}
                          onChange={(e) => setRegGuardianName(e.target.value)}
                          placeholder="Guardian full name"
                          className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-slate-50/70 text-sm text-slate-900 focus:bg-white focus:outline-none focus:border-teal-600 focus:ring-3 focus:ring-teal-600/15"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-[#022759] mb-1">
                          Parent / Guardian Phone *
                        </label>
                        <input
                          type="tel"
                          required
                          value={regGuardianPhone}
                          onChange={(e) => setRegGuardianPhone(e.target.value)}
                          placeholder="+233 24 000 0000"
                          className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-slate-50/70 text-sm text-slate-900 focus:bg-white focus:outline-none focus:border-teal-600 focus:ring-3 focus:ring-teal-600/15"
                        />
                      </div>
                    </>
                  )}

                  <div className="sm:col-span-2">
                    <label
                      htmlFor="reg-tenant"
                      className="block text-xs font-semibold text-[#022759] mb-1"
                    >
                      Primary Healthcare Facility
                    </label>
                    <div className="relative">
                      <Building2 className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <select
                        id="reg-tenant"
                        value={regTenantId}
                        onChange={(e) => setRegTenantId(e.target.value)}
                        className="w-full h-10 pl-10 pr-3 rounded-xl border border-slate-200 bg-slate-50/70 text-sm text-slate-900 focus:bg-white focus:outline-none focus:border-teal-600 focus:ring-3 focus:ring-teal-600/15"
                      >
                        {tenants.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.name} ({t.code})
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="sm:col-span-2">
                    <label
                      htmlFor="reg-password"
                      className="block text-xs font-semibold text-[#022759] mb-1"
                    >
                      Password (minimum 8 characters)
                    </label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="reg-password"
                        type={showRegPassword ? 'text' : 'password'}
                        required
                        minLength={8}
                        value={regPassword}
                        onChange={(e) => setRegPassword(e.target.value)}
                        placeholder="Create a secure password"
                        className="w-full h-10 pl-10 pr-11 rounded-xl border border-slate-200 bg-slate-50/70 text-sm text-slate-900 focus:bg-white focus:outline-none focus:border-teal-600 focus:ring-3 focus:ring-teal-600/15"
                      />
                      <button
                        type="button"
                        onClick={() => setShowRegPassword((v) => !v)}
                        aria-label={showRegPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-[#022759] cursor-pointer"
                      >
                        {showRegPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                </div>

                <label className="flex items-start gap-2 text-[11px] text-slate-600 leading-snug">
                  <input
                    type="checkbox"
                    required
                    checked={regAcceptPolicies}
                    onChange={(e) => setRegAcceptPolicies(e.target.checked)}
                    className="mt-0.5 rounded border-slate-300"
                  />
                  <span>
                    I accept the{' '}
                    <a href="/privacy" className="font-semibold text-teal-700 underline">
                      Privacy Policy
                    </a>{' '}
                    and Terms of Service, and I confirm the information I provide is accurate.
                  </span>
                </label>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full h-11 px-4 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-60 text-white text-sm font-semibold transition-colors flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer shadow-xs"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Creating Patient Record...</span>
                    </>
                  ) : (
                    <>
                      <span>Create Account &amp; Enter Portal</span>
                      <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </button>
              </form>
            )}
          </div>
        </div>
      </main>

      {/* Quiet Bottom Trust Strip */}
      <footer
        className={`relative z-10 w-full px-5 pb-5 text-center text-[11px] ${
          isDark ? 'text-white/60' : 'text-slate-500'
        }`}
      >
        <span>{brandName}</span>
        <span aria-hidden="true"> · </span>
        <span>Encrypted PostgreSQL Session</span>
        <span aria-hidden="true"> · </span>
        <span>Ghana Data Protection Act (Act 843)</span>
        <span aria-hidden="true"> · </span>
        <span className="font-semibold">System developed by Epahubb Consult</span>
        <span aria-hidden="true"> · </span>
        <a href="https://epahubb.com" className="font-semibold underline-offset-2 hover:underline">
          epahubb.com
        </a>
        <span aria-hidden="true"> · </span>
        <a href="tel:+233570364383" className="font-mono hover:underline">
          +233 57 036 4383
        </a>
      </footer>

      {showVerifyModal && (
        <ReportVerificationModal onClose={() => setShowVerifyModal(false)} />
      )}
    </div>
  );
};
