import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Building2,
  CheckCircle2,
  FlaskConical,
  Loader2,
  Lock,
  LogOut,
  MapPin,
  Moon,
  Phone,
  Pill,
  ScanLine,
  ShieldCheck,
  Stethoscope,
  Sun,
  User as UserIcon
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import loginAtriumImg from '../../assets/images/login_clinical_atrium_1794810017162.jpg';
import { applyPageSeo } from '../../utils/seo';

export const FacilityDirectPortalModal: React.FC = () => {
  const {
    facilityTarget,
    clearFacilityTarget,
    authenticatedUser,
    systemBranding,
    theme,
    toggleTheme,
    setIntendedPortal,
    setCurrentPortal,
    setCurrentTenantId,
    login,
    logout,
    registerPatientAccount,
    publicRegisterPhysician
  } = useApp();

  const [audience, setAudience] = useState<'patient' | 'physician'>(
    facilityTarget?.portalMode === 'physician' ? 'physician' : 'patient'
  );
  const [authTab, setAuthTab] = useState<'signin' | 'register'>('register');

  // Sign-In Form
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  // Client Quick Registration Form
  const [clientName, setClientName] = useState('');
  const [clientEmail, setClientEmail] = useState('');
  const [clientPhone, setClientPhone] = useState('');
  const [clientGender, setClientGender] = useState<'Female' | 'Male' | 'Other'>('Female');
  const [clientDob, setClientDob] = useState('');
  const [clientAgeInput, setClientAgeInput] = useState('');
  const [clientPassword, setClientPassword] = useState('');
  const [clientAcceptPolicies, setClientAcceptPolicies] = useState(false);
  const [clientGuardianName, setClientGuardianName] = useState('');
  const [clientGuardianPhone, setClientGuardianPhone] = useState('');
  const clientAge = (() => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(clientDob)) return null;
    const [year, month, day] = clientDob.split('-').map(Number);
    const birth = new Date(Date.UTC(year, month - 1, day));
    if (Number.isNaN(birth.getTime()) || birth.getTime() > Date.now()) return null;
    const today = new Date();
    let age = today.getUTCFullYear() - year;
    const monthDelta = today.getUTCMonth() + 1 - month;
    if (monthDelta < 0 || (monthDelta === 0 && today.getUTCDate() < day)) age -= 1;
    return age;
  })();
  const clientManualAge =
    clientAge === null && /^\d{1,3}$/.test(clientAgeInput.trim())
      ? Number(clientAgeInput)
      : null;
  const clientEffectiveAge = clientAge !== null ? clientAge : clientManualAge;
  const clientIsMinor = clientEffectiveAge !== null && clientEffectiveAge < 18;

  // Physician Quick Onboarding Form
  const [physName, setPhysName] = useState('');
  const [physEmail, setPhysEmail] = useState('');
  const [physPhone, setPhysPhone] = useState('');
  const [physLicense, setPhysLicense] = useState('');
  const [physSpecialty, setPhysSpecialty] = useState('General Practice');
  const [physPassword, setPhysPassword] = useState('');
  const [physDob, setPhysDob] = useState('');
  const [physAcceptPolicies, setPhysAcceptPolicies] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (facilityTarget?.portalMode === 'physician') {
      setAudience('physician');
    } else if (facilityTarget?.portalMode === 'patient') {
      setAudience('patient');
    }
    setErrorMsg(null);
  }, [facilityTarget?.identifier, facilityTarget?.portalMode]);

  useEffect(() => {
    if (!facilityTarget?.modalOpen) return;
    const facName = facilityTarget.tenant?.name || 'Facility Portal';
    applyPageSeo({
      title: `${facName} — Direct Client & Physician Portal`,
      description: `Secured facility-isolated portal for ${facName}.`,
      canonicalPath: '/',
      robots: 'noindex, nofollow'
    });
  }, [facilityTarget?.modalOpen, facilityTarget?.tenant?.name]);

  if (!facilityTarget || !facilityTarget.modalOpen) return null;

  const facility = facilityTarget.tenant;
  const hasLab = facility?.subscribedModules.includes('lab') ?? false;
  const hasRad = facility?.subscribedModules.includes('radiology') ?? false;
  const hasPharm = facility?.subscribedModules.includes('pharmacy') ?? false;
  const backdropUrl =
    systemBranding.facilityPortalBgUrl?.trim() ||
    systemBranding.loginBgUrl?.trim() ||
    loginAtriumImg;

  const isInvitedLockedElsewhere = Boolean(
    authenticatedUser?.invitedFacilityOnly &&
      facility &&
      authenticatedUser.tenantId !== facility.id
  );

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!facility) return;
    setErrorMsg(null);
    setSubmitting(true);
    try {
      setIntendedPortal(audience);
      const res = await login(loginEmail.trim(), loginPassword);
      if (!res.ok) {
        setErrorMsg(res.error || 'Unable to sign in. Please verify your email and password.');
        return;
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleClientRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!facility) return;
    setErrorMsg(null);
    if (clientDob && clientAge === null) {
      setErrorMsg('Enter a valid date of birth.');
      return;
    }
    if (!clientDob && clientEffectiveAge === null) {
      setErrorMsg('Enter a date of birth or your age.');
      return;
    }
    if (!clientDob && (clientManualAge === null || clientManualAge < 0 || clientManualAge > 120)) {
      setErrorMsg('Age must be a whole number between 0 and 120.');
      return;
    }
    if (!clientAcceptPolicies) {
      setErrorMsg('Accept the Privacy Policy and Terms of Service to continue.');
      return;
    }
    if (clientIsMinor && (clientGuardianName.trim().length < 3 || clientGuardianPhone.trim().length < 7)) {
      setErrorMsg('A parent or guardian name and phone number are required for a patient under 18.');
      return;
    }
    setSubmitting(true);
    try {
      setIntendedPortal('patient');
      const res = await registerPatientAccount({
        fullName: clientName.trim(),
        email: clientEmail.trim(),
        phone: clientPhone.trim(),
        password: clientPassword,
        gender: clientGender,
        dateOfBirth: clientDob || undefined,
        age: clientDob ? undefined : clientManualAge ?? undefined,
        guardianName: clientIsMinor ? clientGuardianName.trim() : undefined,
        guardianPhone: clientIsMinor ? clientGuardianPhone.trim() : undefined,
        acceptTerms: clientAcceptPolicies,
        tenantId: facility.id,
        facilityScoped: true
      });
      if (!res.ok) {
        setErrorMsg(res.error || 'Could not create client account for this facility.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handlePhysicianRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!facility) return;
    setErrorMsg(null);
    if (!hasLab && !hasRad) {
      setErrorMsg(
        `${facility.name} does not currently have Laboratory or Radiology referral modules active.`
      );
      return;
    }
    if (!physDob || new Date(physDob).getTime() > Date.now()) {
      setErrorMsg('Enter a valid date of birth (you must be at least 18).');
      return;
    }
    if (!physAcceptPolicies) {
      setErrorMsg('Accept the Privacy Policy and Terms of Service to continue.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await publicRegisterPhysician({
        name: physName.trim(),
        email: physEmail.trim(),
        phone: physPhone.trim(),
        licenseNumber: physLicense.trim().toUpperCase(),
        specialty: physSpecialty.trim() || 'General Practice',
        password: physPassword,
        dateOfBirth: physDob,
        acceptTerms: physAcceptPolicies,
        facilityIds: [facility.id],
        facilityScoped: true
      });
      if (!res.ok) {
        setErrorMsg(res.error || 'Could not complete physician referral registration.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen relative flex flex-col justify-between overflow-x-hidden bg-slate-950 text-white">
      {/* Super Admin Chosen Full-Bleed Portal Background */}
      <div className="fixed inset-0 z-0 pointer-events-none">
        <img
          src={backdropUrl}
          alt={facility ? `${facility.name} portal background` : 'Facility portal background'}
          className="w-full h-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-br from-[#022759]/85 via-slate-950/75 to-slate-950/90" />
      </div>

      {/* Facility-Scoped Minimal Top Bar (Zero TeapCare Website Links) */}
      <header className="relative z-10 w-full border-b border-white/10 bg-slate-950/35 backdrop-blur-md">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            {facility?.logoUrl ? (
              <img
                src={facility.logoUrl}
                alt={facility.name}
                className="w-9 h-9 rounded-xl object-contain bg-white p-1 shrink-0"
              />
            ) : (
              <div className="w-9 h-9 rounded-xl bg-teal-600 text-white font-extrabold text-xs flex items-center justify-center shrink-0">
                {(facility?.logoText || facility?.code || 'FC').slice(0, 2).toUpperCase()}
              </div>
            )}
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-bold text-sm sm:text-base text-white truncate">
                  {facility ? facility.name : 'Direct Facility Portal'}
                </span>
                {facility?.code && (
                  <span className="px-2 py-0.5 rounded bg-white/15 border border-white/20 text-teal-200 font-mono text-[10px] font-bold shrink-0">
                    {facility.code}
                  </span>
                )}
              </div>
              <div className="text-[11px] text-slate-300 truncate flex items-center gap-1.5">
                <Lock className="w-3 h-3 text-teal-300 shrink-0" />
                <span>
                  {facility
                    ? `${[facility.city, facility.region].filter(Boolean).join(', ')} · Secured Direct Portal`
                    : 'Verifying Facility Portal Link'}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {authenticatedUser?.role === 'super_admin' && (
              <button
                type="button"
                onClick={clearFacilityTarget}
                className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 border border-white/20 text-xs font-semibold text-white cursor-pointer"
              >
                Return to Super Admin
              </button>
            )}
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Switch to White View' : 'Switch to Dark View'}
              title={theme === 'dark' ? 'Switch to White View' : 'Switch to Dark View'}
              className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 border border-white/20 flex items-center justify-center text-white cursor-pointer"
            >
              {theme === 'dark' ? (
                <Sun className="w-3.5 h-3.5 text-amber-300" />
              ) : (
                <Moon className="w-3.5 h-3.5 text-slate-200" />
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Main Centered Facility Portal Entry Card */}
      <main className="relative z-10 flex-1 flex items-center justify-center p-4 sm:p-6">
        <div
          className={`w-full max-w-lg rounded-2xl border shadow-2xl p-5 sm:p-7 space-y-5 ${
            theme === 'dark'
              ? 'bg-slate-900/95 border-slate-700 text-slate-100'
              : 'bg-white/95 backdrop-blur-md border-white/60 text-slate-900'
          }`}
        >
          {/* Facility Identity Strip */}
          <div className="flex items-start gap-3.5 pb-4 border-b border-slate-200/80 dark:border-slate-700/80">
            {facility?.logoUrl ? (
              <img
                src={facility.logoUrl}
                alt={facility.name}
                className="w-12 h-12 rounded-xl object-contain border border-slate-200 bg-white p-1 shrink-0"
              />
            ) : (
              <div className="w-12 h-12 rounded-xl bg-[#022759] text-teal-300 font-extrabold text-sm flex items-center justify-center shrink-0">
                {(facility?.logoText || facility?.code || 'FC').slice(0, 2).toUpperCase()}
              </div>
            )}
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-lg font-extrabold text-[#022759] dark:text-white leading-snug">
                  {facility ? facility.name : 'Facility Portal Access'}
                </h1>
              </div>
              {facility ? (
                <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-600 dark:text-slate-300">
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="w-3 h-3 text-teal-600 shrink-0" />
                    <span>
                      {[facility.address, facility.city, facility.region].filter(Boolean).join(', ')}
                    </span>
                  </span>
                  {facility.phone && (
                    <span className="inline-flex items-center gap-1 font-mono">
                      <Phone className="w-3 h-3 text-slate-400 shrink-0" />
                      <span>{facility.phone}</span>
                    </span>
                  )}
                </div>
              ) : (
                <p className="text-xs text-slate-500 mt-1">
                  Connecting securely to your assigned diagnostic facility
                </p>
              )}
            </div>
          </div>

          {/* Loading State */}
          {facilityTarget.loading && (
            <div className="py-10 flex items-center justify-center gap-2.5 text-xs font-semibold text-slate-600 dark:text-slate-300">
              <Loader2 className="w-4 h-4 animate-spin text-teal-600" />
              <span>Loading {facilityTarget.identifier} secured portal...</span>
            </div>
          )}

          {/* Error State */}
          {!facilityTarget.loading && (facilityTarget.error || !facility) && (
            <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <div className="font-bold">Facility Portal Unavailable</div>
                <p>{facilityTarget.error || 'The requested facility portal link could not be verified.'}</p>
              </div>
            </div>
          )}

          {/* Resolved Facility Portal Workflows */}
          {!facilityTarget.loading && facility && (
            <div className="space-y-4">
              {/* Active Services */}
              <div className="flex flex-wrap items-center gap-2 text-[11px]">
                <span className="text-slate-500 dark:text-slate-400 font-medium inline-flex items-center gap-1">
                  <Building2 className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                  <span>Available Services:</span>
                </span>
                {hasLab && (
                  <span className="px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 font-semibold inline-flex items-center gap-1">
                    <FlaskConical className="w-3 h-3" />
                    Laboratory
                  </span>
                )}
                {hasRad && (
                  <span className="px-2 py-0.5 rounded bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-800 font-semibold inline-flex items-center gap-1">
                    <ScanLine className="w-3 h-3" />
                    Radiology &amp; Scans
                  </span>
                )}
                {hasPharm && (
                  <span className="px-2 py-0.5 rounded bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800 font-semibold inline-flex items-center gap-1">
                    <Pill className="w-3 h-3" />
                    Pharmacy
                  </span>
                )}
              </div>

              {/* Active Non-Target Authenticated Session Notice */}
              {authenticatedUser && (
                <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800/70 text-amber-950 dark:text-amber-100 text-xs space-y-3">
                  <div className="font-bold">
                    Currently signed in as {authenticatedUser.name} ({authenticatedUser.role.replace('_', ' ')})
                  </div>
                  {authenticatedUser.role === 'super_admin' ? (
                    <div className="space-y-2.5">
                      <p className="text-[11px] text-amber-900 dark:text-amber-200">
                        Super Admin Preview: Enter <strong>{facility.name}</strong> directly as:
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setCurrentTenantId(facility.id);
                            setCurrentPortal('patient');
                          }}
                          className="py-2 px-3 rounded-lg bg-[#0d9488] hover:bg-teal-700 text-white font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <UserIcon className="w-3.5 h-3.5" />
                          <span>Client Order Portal</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setCurrentTenantId(facility.id);
                            setCurrentPortal('physician');
                          }}
                          className="py-2 px-3 rounded-lg bg-[#022759] hover:bg-slate-800 text-white font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Stethoscope className="w-3.5 h-3.5" />
                          <span>Physician Referral Portal</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      <p className="text-[11px] text-amber-900 dark:text-amber-200">
                        {isInvitedLockedElsewhere
                          ? `Your current session is locked to another facility. Sign out to authenticate strictly with ${facility.name}.`
                          : `Sign out of your current ${authenticatedUser.role.replace('_', ' ')} session to authenticate as a Client or Referring Physician for ${facility.name}.`}
                      </p>
                      <button
                        type="button"
                        onClick={() => void logout()}
                        className="px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <LogOut className="w-3.5 h-3.5" />
                        <span>Sign Out &amp; Continue to {facility.code || facility.name}</span>
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Unauthenticated Visitor Forms */}
              {!authenticatedUser && (
                <>
                  <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        setAudience('patient');
                        setErrorMsg(null);
                      }}
                      className={`py-2 px-3 rounded-lg font-bold transition-all inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                        audience === 'patient'
                          ? 'bg-white dark:bg-slate-900 text-[#022759] dark:text-white shadow-xs border border-slate-200 dark:border-slate-700'
                          : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
                      }`}
                    >
                      <UserIcon className="w-3.5 h-3.5 text-teal-600 shrink-0" />
                      <span>Client / Patient Order</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAudience('physician');
                        setErrorMsg(null);
                      }}
                      className={`py-2 px-3 rounded-lg font-bold transition-all inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                        audience === 'physician'
                          ? 'bg-white dark:bg-slate-900 text-[#022759] dark:text-white shadow-xs border border-slate-200 dark:border-slate-700'
                          : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
                      }`}
                    >
                      <Stethoscope className="w-3.5 h-3.5 text-teal-600 shrink-0" />
                      <span>Physician Request</span>
                    </button>
                  </div>

                  <div className="p-3 rounded-xl bg-[#F6F9FD] dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-[11px] text-slate-600 dark:text-slate-300 flex items-start gap-2">
                    <Lock className="w-3.5 h-3.5 text-teal-600 shrink-0 mt-0.5" />
                    <span>
                      {audience === 'physician' ? (
                        <>
                          Strictly isolated to <strong className="text-[#022759] dark:text-white">{facility.name}</strong>. Sign in or register to submit lab and imaging requests directly to this facility.
                        </>
                      ) : (
                        <>
                          Strictly isolated to <strong className="text-[#022759] dark:text-white">{facility.name}</strong>. Sign in or register to place diagnostic test, scan, or order requests directly at this facility.
                        </>
                      )}
                    </span>
                  </div>

                  <div className="flex items-center border-b border-slate-200 dark:border-slate-700 text-xs font-semibold">
                    <button
                      type="button"
                      onClick={() => {
                        setAuthTab('register');
                        setErrorMsg(null);
                      }}
                      className={`px-4 py-2 border-b-2 transition-colors cursor-pointer ${
                        authTab === 'register'
                          ? 'border-teal-600 text-teal-700 dark:text-teal-400'
                          : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400'
                      }`}
                    >
                      {audience === 'physician' ? 'New Physician Registration' : 'New Client Account'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAuthTab('signin');
                        setErrorMsg(null);
                      }}
                      className={`px-4 py-2 border-b-2 transition-colors cursor-pointer ${
                        authTab === 'signin'
                          ? 'border-teal-600 text-teal-700 dark:text-teal-400'
                          : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400'
                      }`}
                    >
                      Existing Account Sign In
                    </button>
                  </div>

                  {errorMsg && (
                    <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-2 font-medium">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{errorMsg}</span>
                    </div>
                  )}

                  {authTab === 'signin' && (
                    <form onSubmit={handleSignIn} className="space-y-3 text-xs">
                      <div>
                        <label className="block font-semibold text-slate-700 dark:text-slate-200 mb-1">
                          Email Address
                        </label>
                        <input
                          type="email"
                          required
                          value={loginEmail}
                          onChange={(e) => setLoginEmail(e.target.value)}
                          placeholder={audience === 'physician' ? 'doctor@clinic.org' : 'client@example.com'}
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:border-teal-600"
                        />
                      </div>
                      <div>
                        <label className="block font-semibold text-slate-700 dark:text-slate-200 mb-1">
                          Password
                        </label>
                        <input
                          type="password"
                          required
                          value={loginPassword}
                          onChange={(e) => setLoginPassword(e.target.value)}
                          placeholder="Enter password"
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:border-teal-600"
                        />
                      </div>
                      <button
                        type="submit"
                        disabled={submitting}
                        className="w-full py-2.5 rounded-xl bg-[#0d9488] hover:bg-teal-700 disabled:opacity-60 text-white font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <span>
                          {submitting
                            ? 'Connecting...'
                            : audience === 'physician'
                            ? `Sign In to ${facility.code || facility.name} Physician Portal`
                            : `Sign In to ${facility.code || facility.name} Client Portal`}
                        </span>
                        <ArrowRight className="w-4 h-4" />
                      </button>
                    </form>
                  )}

                  {authTab === 'register' && audience === 'patient' && (
                    <form onSubmit={handleClientRegister} className="space-y-3 text-xs">
                      <div>
                        <label className="block font-semibold text-slate-700 dark:text-slate-200 mb-1">
                          Full Name *
                        </label>
                        <input
                          type="text"
                          required
                          value={clientName}
                          onChange={(e) => setClientName(e.target.value)}
                          placeholder="Enter full name"
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:border-teal-600"
                        />
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block font-semibold text-slate-700 dark:text-slate-200 mb-1">
                            Email *
                          </label>
                          <input
                            type="email"
                            required
                            value={clientEmail}
                            onChange={(e) => setClientEmail(e.target.value)}
                            placeholder="client@example.com"
                            className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:border-teal-600"
                          />
                        </div>
                        <div>
                          <label className="block font-semibold text-slate-700 dark:text-slate-200 mb-1">
                            Phone *
                          </label>
                          <input
                            type="tel"
                            required
                            value={clientPhone}
                            onChange={(e) => setClientPhone(e.target.value)}
                            placeholder="+233 24 000 0000"
                            className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:border-teal-600"
                          />
                        </div>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block font-semibold text-slate-700 dark:text-slate-200 mb-1">
                            Gender
                          </label>
                          <select
                            value={clientGender}
                            onChange={(e) => setClientGender(e.target.value as 'Female' | 'Male' | 'Other')}
                            className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                          >
                            <option value="Female">Female</option>
                            <option value="Male">Male</option>
                            <option value="Other">Other</option>
                          </select>
                        </div>
                        <div>
                          <label className="block font-semibold text-slate-700 dark:text-slate-200 mb-1">
                            Date of Birth (optional)
                          </label>
                          <input
                            type="date"
                            max={new Date().toISOString().slice(0, 10)}
                            value={clientDob}
                            onChange={(e) => setClientDob(e.target.value)}
                            className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                          />
                          <label className="mt-2 block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                            Or enter age
                            <input
                              type="number"
                              min={0}
                              max={120}
                              value={clientAge !== null ? String(clientAge) : clientAgeInput}
                              readOnly={clientAge !== null}
                              onChange={(e) => setClientAgeInput(e.target.value)}
                              placeholder="e.g. 28"
                              className={`mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white ${
                                clientAge !== null
                                  ? 'bg-slate-50 dark:bg-slate-700'
                                  : 'bg-white dark:bg-slate-800'
                              }`}
                            />
                          </label>
                          <label className="mt-2 flex items-start gap-2 text-[10px] text-slate-600 dark:text-slate-300 leading-snug">
                            <input
                              type="checkbox"
                              required
                              checked={clientAcceptPolicies}
                              onChange={(e) => setClientAcceptPolicies(e.target.checked)}
                              className="mt-0.5 rounded border-slate-300"
                            />
                            <span>
                              I accept the{' '}
                              <a href="/privacy" className="font-semibold underline">
                                Privacy Policy
                              </a>{' '}
                              and Terms.
                            </span>
                          </label>
                          {clientIsMinor && (
                            <div className="mt-2 space-y-2">
                              <input
                                type="text"
                                required
                                value={clientGuardianName}
                                onChange={(e) => setClientGuardianName(e.target.value)}
                                placeholder="Parent / guardian full name"
                                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                              />
                              <input
                                type="tel"
                                required
                                value={clientGuardianPhone}
                                onChange={(e) => setClientGuardianPhone(e.target.value)}
                                placeholder="Parent / guardian phone"
                                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                              />
                            </div>
                          )}
                        </div>
                      </div>
                      <div>
                        <label className="block font-semibold text-slate-700 dark:text-slate-200 mb-1">
                          Create Password *
                        </label>
                        <input
                          type="password"
                          required
                          minLength={8}
                          value={clientPassword}
                          onChange={(e) => setClientPassword(e.target.value)}
                          placeholder="Minimum 8 characters"
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:border-teal-600"
                        />
                      </div>
                      <button
                        type="submit"
                        disabled={submitting}
                        className="w-full py-2.5 rounded-xl bg-[#0d9488] hover:bg-teal-700 disabled:opacity-60 text-white font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        <span>
                          {submitting
                            ? 'Preparing Order Portal...'
                            : `Enter ${facility.code || facility.name} Ordering Portal`}
                        </span>
                      </button>
                    </form>
                  )}

                  {authTab === 'register' && audience === 'physician' && (
                    <form onSubmit={handlePhysicianRegister} className="space-y-3 text-xs">
                      <div>
                        <label className="block font-semibold text-slate-700 dark:text-slate-200 mb-1">
                          Physician Full Name *
                        </label>
                        <input
                          type="text"
                          required
                          minLength={3}
                          value={physName}
                          onChange={(e) => setPhysName(e.target.value)}
                          placeholder="Dr. Kwesi Boateng"
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:border-teal-600"
                        />
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block font-semibold text-slate-700 dark:text-slate-200 mb-1">
                            Professional Email *
                          </label>
                          <input
                            type="email"
                            required
                            value={physEmail}
                            onChange={(e) => setPhysEmail(e.target.value)}
                            placeholder="dr.boateng@clinic.org"
                            className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:border-teal-600"
                          />
                        </div>
                        <div>
                          <label className="block font-semibold text-slate-700 dark:text-slate-200 mb-1">
                            Phone Number *
                          </label>
                          <input
                            type="tel"
                            required
                            minLength={7}
                            value={physPhone}
                            onChange={(e) => setPhysPhone(e.target.value)}
                            placeholder="+233 24 000 0000"
                            className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:border-teal-600"
                          />
                        </div>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block font-semibold text-slate-700 dark:text-slate-200 mb-1">
                            MDC / License No. *
                          </label>
                          <input
                            type="text"
                            required
                            minLength={3}
                            value={physLicense}
                            onChange={(e) => setPhysLicense(e.target.value)}
                            placeholder="MDC/RN/4412"
                            className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-mono focus:outline-none focus:border-teal-600"
                          />
                        </div>
                        <div>
                          <label className="block font-semibold text-slate-700 dark:text-slate-200 mb-1">
                            Specialty
                          </label>
                          <input
                            type="text"
                            value={physSpecialty}
                            onChange={(e) => setPhysSpecialty(e.target.value)}
                            placeholder="Internal Medicine"
                            className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:border-teal-600"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block font-semibold text-slate-700 dark:text-slate-200 mb-1">
                          Password *
                        </label>
                        <input
                          type="password"
                          required
                          minLength={8}
                          value={physPassword}
                          onChange={(e) => setPhysPassword(e.target.value)}
                          placeholder="Minimum 8 characters"
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:border-teal-600"
                        />
                      </div>
                      <div>
                        <label className="block font-semibold text-slate-700 dark:text-slate-200 mb-1">
                          Date of Birth *
                        </label>
                        <input
                          type="date"
                          required
                          max={new Date().toISOString().slice(0, 10)}
                          value={physDob}
                          onChange={(e) => setPhysDob(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                        />
                        <label className="mt-2 flex items-start gap-2 text-[10px] text-slate-600 dark:text-slate-300 leading-snug">
                          <input
                            type="checkbox"
                            required
                            checked={physAcceptPolicies}
                            onChange={(e) => setPhysAcceptPolicies(e.target.checked)}
                            className="mt-0.5 rounded border-slate-300"
                          />
                          <span>
                            I accept the{' '}
                            <a href="/privacy" className="font-semibold underline">
                              Privacy Policy
                            </a>{' '}
                            and Terms, and confirm I am a licensed practitioner aged 18 or over.
                          </span>
                        </label>
                      </div>
                      <button
                        type="submit"
                        disabled={submitting}
                        className="w-full py-2.5 rounded-xl bg-[#022759] hover:bg-slate-800 disabled:opacity-60 text-white font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <CheckCircle2 className="w-4 h-4 text-teal-300" />
                        <span>
                          {submitting
                            ? 'Connecting to Referral Desk...'
                            : `Register & Refer to ${facility.code || facility.name}`}
                        </span>
                      </button>
                    </form>
                  )}
                </>
              )}
            </div>
          )}

          <div className="pt-3 border-t border-slate-200/80 dark:border-slate-700/80 flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-teal-600 shrink-0" />
              <span>Single-Facility Locked Session · Act 843 Secured</span>
            </span>
          </div>
        </div>
      </main>

      {/* Bottom Background Footer with Epahubb Consult Attribution */}
      <footer className="relative z-10 w-full border-t border-white/10 bg-slate-950/45 backdrop-blur-md">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-3.5 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-200">
          <div className="flex items-center gap-2 font-semibold">
            <span>{facility ? facility.name : 'Diagnostic Facility Portal'}</span>
            {facility?.code && <span className="text-slate-400 font-mono">({facility.code})</span>}
          </div>
          <div className="text-slate-300 text-[11px] sm:text-xs font-medium">
            System developed by <strong className="text-teal-300">Epahubb Consult</strong> ·{' '}
            <a href="https://epahubb.com" className="underline-offset-2 hover:underline">
              epahubb.com
            </a>{' '}
            · <a href="tel:+233570364383" className="font-mono hover:underline">+233570364383</a>
          </div>
        </div>
      </footer>
    </div>
  );
};
