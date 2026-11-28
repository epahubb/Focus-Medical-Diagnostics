import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  Loader2,
  Lock,
  ShieldCheck,
  Stethoscope,
  User as UserIcon,
  X
} from 'lucide-react';
import { useApp } from '../../context/AppContext';

interface InvitationLookupData {
  id: string;
  tenantId: string;
  facilityName: string;
  facilityCode?: string;
  facilityCity?: string;
  facilityRegion?: string;
  facilityLogoUrl?: string;
  role: 'patient' | 'physician';
  inviteeName: string;
  inviteeEmail?: string;
  inviteePhone?: string;
  status: 'pending' | 'accepted' | 'revoked';
  expiresAt: string;
}

interface FacilityInviteModalProps {
  token: string;
  onClose: () => void;
}

export const FacilityInviteModal: React.FC<FacilityInviteModalProps> = ({ token, onClose }) => {
  const { acceptFacilityInvitation } = useApp();

  const [loading, setLoading] = useState(true);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [invite, setInvite] = useState<InvitationLookupData | null>(null);

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [licenseNumber, setLicenseNumber] = useState('');
  const [specialty, setSpecialty] = useState('General Practice');
  const [gender, setGender] = useState<'Female' | 'Male' | 'Other'>('Female');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [acceptPolicies, setAcceptPolicies] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLookupError(null);

    fetch(`/api/public/invitation/${encodeURIComponent(token)}`)
      .then(async (res) => {
        const data = await res.json();
        if (!active) return;
        if (!res.ok || !data?.invitation) {
          setLookupError(data?.error || 'This facility invitation link is invalid or has expired.');
          return;
        }
        const inv = data.invitation as InvitationLookupData;
        setInvite(inv);
        setFullName(inv.inviteeName || '');
        setEmail(inv.inviteeEmail || '');
        setPhone(inv.inviteePhone || '');
      })
      .catch(() => {
        if (active) setLookupError('Unable to verify invitation link.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [token]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!invite) return;
    setSubmitError(null);
    if (!dateOfBirth || new Date(dateOfBirth).getTime() > Date.now()) {
      setSubmitError('Enter a valid date of birth.');
      return;
    }
    if (!acceptPolicies) {
      setSubmitError('Accept the Privacy Policy and Terms of Service to continue.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await acceptFacilityInvitation({
        token,
        fullName: fullName.trim() || invite.inviteeName,
        email: email.trim(),
        phone: phone.trim(),
        password,
        licenseNumber: invite.role === 'physician' ? licenseNumber.trim() : undefined,
        specialty: invite.role === 'physician' ? specialty.trim() : undefined,
        gender: invite.role === 'patient' ? gender : undefined,
        dateOfBirth,
        acceptTerms: acceptPolicies
      });
      if (!res.ok) {
        setSubmitError(res.error || 'Could not accept invitation.');
        return;
      }
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[70] bg-slate-900/75 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white text-slate-900 rounded-2xl border border-slate-200 shadow-2xl max-w-md w-full p-6 space-y-5 my-auto">
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#022759] text-teal-300 flex items-center justify-center shrink-0">
              {invite?.role === 'physician' ? (
                <Stethoscope className="w-4 h-4" />
              ) : (
                <UserIcon className="w-4 h-4" />
              )}
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-extrabold text-[#022759] truncate">
                Facility Portal Invitation
              </h2>
              <p className="text-[11px] text-slate-500 truncate">
                {invite?.facilityName || 'Verifying diagnostic facility link...'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
            aria-label="Close invitation modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {loading && (
          <div className="py-8 flex items-center justify-center gap-2.5 text-xs font-semibold text-slate-600">
            <Loader2 className="w-4 h-4 animate-spin text-teal-600" />
            <span>Validating facility invitation token...</span>
          </div>
        )}

        {!loading && lookupError && (
          <div className="space-y-4">
            <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{lookupError}</span>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="w-full py-2.5 rounded-xl bg-slate-900 text-white text-xs font-semibold cursor-pointer"
            >
              Return to Platform
            </button>
          </div>
        )}

        {!loading && invite && (
          <form onSubmit={handleSubmit} className="space-y-3.5 text-xs">
            <div className="p-3.5 rounded-xl bg-[#F6F9FD] border border-slate-200 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-bold text-[#022759]">
                  <Building2 className="w-3.5 h-3.5 text-teal-600" />
                  <span>{invite.facilityName}</span>
                </span>
                {invite.facilityCode && (
                  <span className="font-mono text-[10px] font-bold text-slate-500">
                    {invite.facilityCode}
                  </span>
                )}
              </div>
              {(invite.facilityCity || invite.facilityRegion) && (
                <div className="text-[11px] text-slate-500">
                  {[invite.facilityCity, invite.facilityRegion].filter(Boolean).join(', ')}
                </div>
              )}
              <div className="pt-1 flex items-center gap-1.5 text-[11px] font-semibold text-teal-800">
                <Lock className="w-3 h-3 shrink-0" />
                <span>
                  Scoped exclusively to {invite.facilityName} as{' '}
                  {invite.role === 'physician' ? 'Referring Clinician' : 'Patient'}
                </span>
              </div>
            </div>

            {submitError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 flex items-center gap-2 font-medium">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{submitError}</span>
              </div>
            )}

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Full Name *</label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:border-teal-600"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Email Address *</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:border-teal-600"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Phone Number *</label>
                <input
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+233 24 000 0000"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:border-teal-600"
                />
              </div>
            </div>

            {invite.role === 'physician' ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">MDC / Practicing License</label>
                  <input
                    type="text"
                    value={licenseNumber}
                    onChange={(e) => setLicenseNumber(e.target.value)}
                    placeholder="MDC/RN/..."
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Specialty</label>
                  <input
                    type="text"
                    value={specialty}
                    onChange={(e) => setSpecialty(e.target.value)}
                    placeholder="e.g. Internal Medicine"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">Date of Birth *</label>
                  <input
                    type="date"
                    required
                    max={new Date().toISOString().slice(0, 10)}
                    value={dateOfBirth}
                    onChange={(e) => setDateOfBirth(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200"
                  />
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Gender</label>
                  <select
                    value={gender}
                    onChange={(e) => setGender(e.target.value as 'Female' | 'Male' | 'Other')}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"
                  >
                    <option value="Female">Female</option>
                    <option value="Male">Male</option>
                    <option value="Other">Other</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Date of Birth</label>
                  <input
                    type="date"
                    required
                    max={new Date().toISOString().slice(0, 10)}
                    value={dateOfBirth}
                    onChange={(e) => setDateOfBirth(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Create Account Password *</label>
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimum 6 characters"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:border-teal-600"
              />
            </div>

            <label className="flex items-start gap-2 text-[11px] text-slate-600 leading-snug">
              <input
                type="checkbox"
                required
                checked={acceptPolicies}
                onChange={(e) => setAcceptPolicies(e.target.checked)}
                className="mt-0.5 rounded border-slate-300"
              />
              <span>
                I accept the{' '}
                <a href="/privacy" className="font-semibold underline">
                  Privacy Policy
                </a>{' '}
                and Terms of Service.
              </span>
            </label>

            <div className="pt-2 flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                <ShieldCheck className="w-3.5 h-3.5 text-teal-600" />
                <span>Encrypted Portal Onboarding</span>
              </span>
              <button
                type="submit"
                disabled={submitting}
                className="px-5 py-2.5 rounded-xl bg-[#0d9488] hover:bg-teal-700 disabled:opacity-60 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>{submitting ? 'Activating...' : 'Accept & Open Portal'}</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
