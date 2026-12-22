import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Bell,
  CheckCircle2,
  Inbox,
  KeyRound,
  Loader2,
  Mail,
  Moon,
  PenTool,
  Save,
  ShieldCheck,
  Sun,
  UserCircle
} from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { DigitalSignaturePadModal } from '../../common/DigitalSignaturePadModal';
import { MfaSettingsModal } from '../../common/MfaSettingsModal';
import { TypographySettingsCard } from '../../common/TypographySettingsCard';
import type { FacilityMessage, NotificationLog } from '../../../types';

export const PortalNotificationsView: React.FC<{ title?: string; subtitle?: string }> = ({
  title = 'Notifications',
  subtitle = 'Clinical alerts, facility messages and system notices for your account.'
}) => {
  const {
    currentTenant,
    notifications,
    facilityMessages,
    authenticatedUser,
    currentUser,
    markFacilityMessageRead
  } = useApp();
  const activeUser = authenticatedUser || currentUser;
  const [filter, setFilter] = useState<'all' | 'alerts' | 'messages'>('all');
  const [selected, setSelected] = useState<FacilityMessage | null>(null);

  const tenantNotifications = useMemo(
    () =>
      notifications
        .filter((notification) => notification.tenantId === currentTenant.id)
        .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()),
    [notifications, currentTenant.id]
  );

  const relevantMessages = useMemo(
    () =>
      facilityMessages
        .filter(
          (message) =>
            message.tenantId === currentTenant.id &&
            (message.senderUserId === activeUser.id ||
              message.recipientUserId === activeUser.id ||
              message.patientId === activeUser.patientId ||
              message.senderRole === 'facility')
        )
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
    [facilityMessages, currentTenant.id, activeUser.id, activeUser.patientId]
  );

  const unread = relevantMessages.filter((message) => !message.read).length;

  const openMessage = async (message: FacilityMessage) => {
    setSelected(message);
    if (!message.read) await markFacilityMessageRead(message.id);
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
          <Bell className="h-5 w-5 text-[#2589FF]" /> {title}
        </h2>
        <p className="text-xs text-slate-500">{subtitle}</p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1 rounded-xl border border-slate-200 bg-white p-1">
          {([
            ['all', 'All'],
            ['alerts', `Alerts${tenantNotifications.length ? ` (${tenantNotifications.length})` : ''}`],
            ['messages', `Messages${unread ? ` (${unread})` : ''}`]
          ] as const).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              className={`rounded-lg px-3 py-1.5 text-[11px] font-bold ${
                filter === key ? 'bg-[#2589FF] text-white' : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <span className="text-[11px] font-semibold text-slate-500">
          {tenantNotifications.length + relevantMessages.length} item(s)
        </span>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        {(filter === 'all' || filter === 'alerts') && (
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
            <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
              <div className="text-sm font-bold text-slate-900">System &amp; clinical alerts</div>
              <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-500">
                {tenantNotifications.length}
              </span>
            </div>
            <div className="divide-y divide-slate-100">
              {tenantNotifications.length === 0 ? (
                <div className="px-4 py-8 text-center text-xs text-slate-400">No alerts recorded.</div>
              ) : (
                tenantNotifications.map((notification: NotificationLog) => (
                  <div key={notification.id} className="px-4 py-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-800">{notification.title}</span>
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[9px] font-bold uppercase text-slate-500">
                        {notification.type}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-slate-600">{notification.message}</p>
                    <div className="mt-1 text-[10px] text-slate-400">
                      {notification.recipient} · {new Date(notification.timestamp).toLocaleString()} · {notification.status}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {(filter === 'all' || filter === 'messages') && (
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
            <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
              <div className="text-sm font-bold text-slate-900">Secure messages</div>
              <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-500">
                {relevantMessages.length}
              </span>
            </div>
            <div className="divide-y divide-slate-100">
              {relevantMessages.length === 0 ? (
                <div className="px-4 py-8 text-center text-xs text-slate-400">No messages.</div>
              ) : (
                relevantMessages.map((message) => (
                  <button
                    key={message.id}
                    type="button"
                    onClick={() => void openMessage(message)}
                    className="flex w-full items-start justify-between gap-2 px-4 py-3 text-left hover:bg-slate-50/70"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        {!message.read && <span className="h-1.5 w-1.5 rounded-full bg-[#2589FF]" />}
                        <span className="text-xs font-bold text-slate-800">{message.subject}</span>
                      </div>
                      <div className="line-clamp-1 text-[11px] text-slate-500">{message.body}</div>
                      <div className="text-[10px] text-slate-400">
                        {message.senderName} · {new Date(message.createdAt).toLocaleString()}
                      </div>
                    </div>
                    <Inbox className="h-4 w-4 shrink-0 text-slate-300" />
                  </button>
                ))
              )}
            </div>
          </div>
        )}
      </div>

      {selected && (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-950/70 p-4 backdrop-blur-sm">
          <div className="my-8 w-full max-w-xl rounded-2xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 p-5">
              <div>
                <h3 className="text-base font-bold text-slate-900">{selected.subject}</h3>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  From {selected.senderName} · {new Date(selected.createdAt).toLocaleString()}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="rounded-lg px-2 py-1 text-xs font-bold text-slate-500 hover:bg-slate-100"
              >
                Close
              </button>
            </div>
            <div className="whitespace-pre-wrap p-5 text-xs leading-relaxed text-slate-700">{selected.body}</div>
          </div>
        </div>
      )}
    </div>
  );
};

export const PortalProfileView: React.FC<{ title?: string }> = ({ title = 'My Profile' }) => {
  const {
    currentTenant,
    patients,
    authenticatedUser,
    currentUser,
    updateOwnProfile,
    updatePhysicianProfile,
    updatePatientSelfProfile,
    changeAccountPassword,
    refreshSession,
    saveUserSignature,
    theme,
    toggleTheme
  } = useApp();
  const activeUser = authenticatedUser || currentUser;
  const isPhysician = activeUser.role === 'physician';
  const isPatient = activeUser.role === 'patient';
  const patient = isPatient
    ? patients.find(
        (item) =>
          item.id === activeUser.patientId ||
          (activeUser.email && item.email.toLowerCase() === activeUser.email.toLowerCase())
      )
    : undefined;

  const [name, setName] = useState(activeUser.name);
  const [phone, setPhone] = useState(activeUser.phone || '');
  const [licenseNumber, setLicenseNumber] = useState(activeUser.licenseNumber || '');
  const [designation, setDesignation] = useState(activeUser.designation || '');
  const [specialty, setSpecialty] = useState(activeUser.specialty || '');
  const [institution, setInstitution] = useState(activeUser.institution || '');
  const [bio, setBio] = useState(activeUser.bio || '');
  const [patientFirstName, setPatientFirstName] = useState(patient?.firstName || '');
  const [patientLastName, setPatientLastName] = useState(patient?.lastName || '');
  const [patientPhone, setPatientPhone] = useState(patient?.phone || phone);
  const [patientEmail, setPatientEmail] = useState(patient?.email || activeUser.email);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [showMfa, setShowMfa] = useState(false);
  const [showSignature, setShowSignature] = useState(false);

  const saveProfile = async () => {
    setBusy(true);
    setError('');
    setSuccess('');
    const result = isPhysician
      ? await updatePhysicianProfile({
          name,
          phone,
          licenseNumber,
          specialty,
          institution,
          bio
        })
      : isPatient
      ? await updatePatientSelfProfile({
          firstName: patientFirstName,
          lastName: patientLastName,
          phone: patientPhone,
          email: patientEmail
        })
      : await updateOwnProfile({
          name,
          phone,
          licenseNumber,
          designation
        });
    setBusy(false);
    if (!result.ok) {
      setError(result.error || 'Profile could not be saved.');
      return;
    }
    setSuccess('Profile updated.');
  };

  const savePassword = async (event: React.FormEvent) => {
    event.preventDefault();
    if (newPassword !== confirmPassword) {
      setError('The new password confirmation does not match.');
      return;
    }
    setPasswordBusy(true);
    setError('');
    setSuccess('');
    const result = await changeAccountPassword(currentPassword, newPassword);
    setPasswordBusy(false);
    if (!result.ok) {
      setError(result.error || 'Password could not be changed.');
      return;
    }
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setSuccess('Password changed successfully.');
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
          <UserCircle className="h-5 w-5 text-[#2589FF]" /> {title}
        </h2>
        <p className="text-xs text-slate-500">
          Your account identity, professional details, security and password.
        </p>
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs font-semibold text-rose-800">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {success && (
        <div className="flex items-start gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-xs font-semibold text-emerald-800">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{success}</span>
        </div>
      )}

      <TypographySettingsCard />

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <h3 className="border-b border-slate-100 pb-3 text-sm font-bold text-slate-900">Account details</h3>
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
            {!isPatient && (
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">6-digit ID</label>
                <input
                  readOnly
                  value={activeUser.publicId || '-'}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs font-bold tabular-nums text-slate-700"
                />
              </div>
            )}
            {isPatient ? (
              <>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">First name</label>
                  <input
                    value={patientFirstName}
                    onChange={(e) => setPatientFirstName(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Last name</label>
                  <input
                    value={patientLastName}
                    onChange={(e) => setPatientLastName(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Phone</label>
                  <input
                    value={patientPhone}
                    onChange={(e) => setPatientPhone(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Email</label>
                  <input
                    type="email"
                    value={patientEmail}
                    onChange={(e) => setPatientEmail(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900"
                  />
                </div>
              </>
            ) : (
              <>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Full name</label>
                  <input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Phone</label>
                  <input
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Licence / registration</label>
                  <input
                    value={licenseNumber}
                    onChange={(e) => setLicenseNumber(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs font-semibold text-slate-900"
                  />
                </div>
                {isPhysician ? (
                  <>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">Specialty</label>
                      <input
                        value={specialty}
                        onChange={(e) => setSpecialty(e.target.value)}
                        className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">Institution</label>
                      <input
                        value={institution}
                        onChange={(e) => setInstitution(e.target.value)}
                        className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="mb-1 block text-xs font-semibold text-slate-700">Professional bio</label>
                      <textarea
                        value={bio}
                        onChange={(e) => setBio(e.target.value)}
                        rows={3}
                        className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900"
                      />
                    </div>
                  </>
                ) : (
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">Designation</label>
                    <input
                      value={designation}
                      onChange={(e) => setDesignation(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900"
                    />
                  </div>
                )}
              </>
            )}
          </div>
          <div className="mt-4 flex justify-end">
            <button
              type="button"
              onClick={() => void saveProfile()}
              disabled={busy}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#2589FF] px-4 py-2 text-xs font-bold text-white hover:bg-blue-600 disabled:opacity-60"
            >
              {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
              Save profile
            </button>
          </div>
        </div>

        <div className="space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <h3 className="text-sm font-bold text-slate-900">Account</h3>
            <div className="mt-3 space-y-2 text-[11px] text-slate-600">
              <div className="flex justify-between gap-2">
                <span>Role</span>
                <span className="font-bold text-slate-900">{activeUser.role.replace(/_/g, ' ')}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span>Facility</span>
                <span className="font-bold text-slate-900">{currentTenant.name}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span>Email</span>
                <span className="truncate font-mono text-slate-900">{activeUser.email}</span>
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
              <ShieldCheck className="h-4 w-4 text-[#2589FF]" /> Security &amp; access
            </h3>
            <div className="mt-3 space-y-2">
              <button
                type="button"
                onClick={() => setShowMfa(true)}
                className="flex w-full items-center justify-between gap-2 rounded-xl border border-slate-200 px-3 py-2.5 text-left transition-colors hover:border-blue-400"
              >
                <span className="flex items-center gap-2 text-xs font-bold text-slate-800">
                  <ShieldCheck className="h-3.5 w-3.5 text-[#2589FF]" />
                  Two-factor authentication
                </span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                    activeUser.mfaEnabled
                      ? 'bg-emerald-50 text-emerald-700'
                      : 'bg-amber-50 text-amber-700'
                  }`}
                >
                  {activeUser.mfaEnabled ? 'Enabled' : 'Set up'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setShowSignature(true)}
                className="flex w-full items-center justify-between gap-2 rounded-xl border border-slate-200 px-3 py-2.5 text-left transition-colors hover:border-blue-400"
              >
                <span className="flex items-center gap-2 text-xs font-bold text-slate-800">
                  <PenTool className="h-3.5 w-3.5 text-[#2589FF]" />
                  Digital signature
                </span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                    activeUser.signatureDataUrl
                      ? 'bg-emerald-50 text-emerald-700'
                      : 'bg-amber-50 text-amber-700'
                  }`}
                >
                  {activeUser.signatureDataUrl ? 'On file' : 'Setup'}
                </span>
              </button>
              <button
                type="button"
                onClick={toggleTheme}
                className="flex w-full items-center justify-between gap-2 rounded-xl border border-slate-200 px-3 py-2.5 text-left transition-colors hover:border-blue-400"
              >
                <span className="flex items-center gap-2 text-xs font-bold text-slate-800">
                  {theme === 'dark' ? (
                    <Sun className="h-3.5 w-3.5 text-[#2589FF]" />
                  ) : (
                    <Moon className="h-3.5 w-3.5 text-[#2589FF]" />
                  )}
                  Appearance
                </span>
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600">
                  {theme === 'dark' ? 'Dark' : 'Light'}
                </span>
              </button>
            </div>
          </div>

          <form onSubmit={savePassword} className="rounded-2xl border border-slate-200 bg-white p-5">
            <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
              <KeyRound className="h-4 w-4 text-[#2589FF]" /> Change password
            </h3>
            <div className="mt-3 space-y-2">
              <input
                required
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="Current password"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900"
              />
              <input
                required
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="New password (min 12 characters)"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900"
              />
              <input
                required
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Confirm new password"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900"
              />
            </div>
            <button
              type="submit"
              disabled={passwordBusy}
              className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
            >
              {passwordBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Mail className="h-3.5 w-3.5" />}
              Update password
            </button>
          </form>
        </div>
      </div>

      {showMfa && (
        <MfaSettingsModal
          alreadyEnabled={Boolean(activeUser.mfaEnabled)}
          onClose={() => setShowMfa(false)}
          onChanged={refreshSession}
        />
      )}
      {showSignature && (
        <DigitalSignaturePadModal
          signerName={activeUser.name}
          signerDesignation={activeUser.designation}
          licenseNumber={activeUser.licenseNumber}
          existingSignatureUrl={activeUser.signatureDataUrl}
          onSave={async (dataUrl) => {
            await saveUserSignature(dataUrl);
          }}
          onClose={() => setShowSignature(false)}
        />
      )}
    </div>
  );
};
