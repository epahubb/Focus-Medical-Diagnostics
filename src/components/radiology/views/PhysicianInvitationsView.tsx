import React, { useMemo, useState } from 'react';
import { CheckCircle2, Copy, Link2, Loader2, Mail, Phone, Trash2, UserPlus } from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { useRadiology } from '../../../context/RadiologyContext';
import { roleHasPermission } from '../../../config/rbacCatalog';
import { ACCESS_DENIED_MESSAGE } from '../../../config/accessControl';

export const PhysicianInvitationsView: React.FC = () => {
  const {
    currentTenant,
    facilityInvitations,
    createFacilityInvitation,
    revokeFacilityInvitation,
    authenticatedUser,
    currentUser
  } = useApp();
  const { pushToast } = useRadiology();
  const activeUser = authenticatedUser || currentUser;

  const canInvite =
    roleHasPermission(activeUser.role, 'facility.invitation.create', currentTenant.rolePermissions) ||
    roleHasPermission(activeUser.role, 'referral.manage', currentTenant.rolePermissions);
  const canRevoke = roleHasPermission(
    activeUser.role,
    'facility.record.delete',
    currentTenant.rolePermissions
  );

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [latestUrl, setLatestUrl] = useState('');

  const physicianInvitations = useMemo(
    () =>
      facilityInvitations
        .filter(
          (invitation) =>
            invitation.tenantId === currentTenant.id && invitation.role === 'physician'
        )
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
    [facilityInvitations, currentTenant.id]
  );

  const copyLink = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setSuccess('Invitation link copied to the clipboard.');
      pushToast('success', 'Invitation link copied');
    } catch {
      setError('Copy failed. Select the link and copy it manually.');
    }
  };

  const generate = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!canInvite) {
      setError(ACCESS_DENIED_MESSAGE);
      return;
    }
    if (!name.trim()) {
      setError('Enter the referring physician’s full name.');
      return;
    }
    setBusy(true);
    setError('');
    setSuccess('');
    setLatestUrl('');
    const result = await createFacilityInvitation({
      role: 'physician',
      inviteeName: name.trim(),
      inviteeEmail: email.trim() || undefined,
      inviteePhone: phone.trim() || undefined,
      tenantId: currentTenant.id,
      branchId: currentTenant.activeBranchId
    });
    setBusy(false);
    if (!result.ok) {
      setError(result.error || 'The physician invitation could not be generated.');
      return;
    }
    const url =
      result.inviteUrl ||
      (result.invitation?.token
        ? `${window.location.origin}/?invite=${result.invitation.token}`
        : '');
    setLatestUrl(url);
    setSuccess(
      `Secure registration link created for ${name.trim()}. It expires automatically and can be revoked.`
    );
    setName('');
    setEmail('');
    setPhone('');
    pushToast('success', 'Physician invitation created');
  };

  const revoke = async (invitationId: string) => {
    if (!canRevoke) {
      setError(ACCESS_DENIED_MESSAGE);
      return;
    }
    await revokeFacilityInvitation(invitationId);
    setSuccess('Invitation revoked.');
  };

  if (!canInvite) {
    return (
      <div className="space-y-3">
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs font-semibold text-amber-800">
          {ACCESS_DENIED_MESSAGE}
        </div>
        <p className="text-[11px] leading-relaxed text-slate-500">
          Ask a Facility Administrator or Super Administrator to grant this role either{' '}
          <strong>Invite physicians and patients</strong> or{' '}
          <strong>Manage referral quotations</strong> in Access Control (RBAC). The marketer can
          then generate physician registration links from this workspace.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div>
        <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
          <UserPlus className="h-5 w-5 text-[#2589FF]" /> Invite a Referring Physician
        </h2>
        <p className="mt-1 max-w-3xl text-xs leading-relaxed text-slate-500">
          Generate a secure, facility-scoped registration link for a referring physician. The
          physician opens the link, verifies their details, sets their own password and joins{' '}
          {currentTenant.name}. The link expires automatically and can be revoked at any time.
        </p>
      </div>

      {error && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs font-semibold text-rose-800">
          {error}
        </div>
      )}
      {success && (
        <div className="flex items-start gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-xs font-semibold text-emerald-800">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{success}</span>
        </div>
      )}

      <form
        onSubmit={generate}
        className="grid grid-cols-1 gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:grid-cols-4"
      >
        <div>
          <label className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-slate-500">
            Physician name
          </label>
          <input
            required
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Dr. Kofi Boateng"
            className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900 focus:border-[#2589FF] focus:outline-none"
          />
        </div>
        <div>
          <label className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-slate-500">
            Email
          </label>
          <div className="relative">
            <Mail className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
            <input
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="doctor@clinic.com"
              className="w-full rounded-xl border border-slate-200 py-2 pl-8 pr-3 text-xs font-semibold text-slate-900 focus:border-[#2589FF] focus:outline-none"
            />
          </div>
        </div>
        <div>
          <label className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-slate-500">
            Phone
          </label>
          <div className="relative">
            <Phone className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
            <input
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              placeholder="+233 24 000 0000"
              className="w-full rounded-xl border border-slate-200 py-2 pl-8 pr-3 font-mono text-xs font-semibold text-slate-900 focus:border-[#2589FF] focus:outline-none"
            />
          </div>
        </div>
        <div className="flex items-end">
          <button
            type="submit"
            disabled={busy}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#2589FF] px-4 py-2 text-xs font-bold text-white hover:bg-blue-600 disabled:opacity-60"
          >
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Link2 className="h-3.5 w-3.5" />}
            {busy ? 'Generating…' : 'Generate link'}
          </button>
        </div>
      </form>

      {latestUrl && (
        <div className="flex flex-col gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 p-3 sm:flex-row sm:items-center">
          <input
            readOnly
            value={latestUrl}
            className="min-w-0 flex-1 rounded-lg border border-emerald-200 bg-white px-3 py-2 font-mono text-[11px] text-slate-700"
          />
          <button
            type="button"
            onClick={() => void copyLink(latestUrl)}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-2 text-[11px] font-bold text-white hover:bg-emerald-800"
          >
            <Copy className="h-3.5 w-3.5" /> Copy link
          </button>
        </div>
      )}

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <div className="border-b border-slate-100 bg-slate-50/70 px-4 py-3">
          <h3 className="text-xs font-bold text-slate-900">Referring physician invitations</h3>
          <p className="text-[10px] text-slate-500">
            Pending links, expiry times and revocation controls for this facility.
          </p>
        </div>
        {physicianInvitations.length === 0 ? (
          <div className="p-4 text-center text-[11px] text-slate-400">
            No physician invitations created yet.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {physicianInvitations.map((invitation) => {
              const url = `${window.location.origin}/?invite=${invitation.token}`;
              const expired = new Date(invitation.expiresAt).getTime() <= Date.now();
              return (
                <div
                  key={invitation.id}
                  className="flex flex-col gap-2 px-4 py-3 text-[11px] sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <div className="font-bold text-slate-900">{invitation.inviteeName}</div>
                    <div className="truncate text-[10px] text-slate-500">
                      {invitation.inviteeEmail || 'No email'} · {invitation.inviteePhone || 'No phone'}
                    </div>
                    <div className="text-[10px] text-slate-400">
                      {invitation.status} · expires {new Date(invitation.expiresAt).toLocaleString()}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      title="Copy invitation link"
                      aria-label="Copy invitation link"
                      onClick={() => void copyLink(url)}
                      className="inline-flex items-center justify-center rounded-lg border border-slate-200 p-2 text-slate-600 hover:border-[#2589FF] hover:text-[#2589FF]"
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </button>
                    {canRevoke && (
                      <button
                        type="button"
                        title="Revoke invitation"
                        aria-label="Revoke invitation"
                        onClick={() => void revoke(invitation.id)}
                        className="inline-flex items-center justify-center rounded-lg border border-rose-200 bg-rose-50 p-2 text-rose-700 hover:bg-rose-100"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                    {expired && (
                      <span className="rounded bg-amber-50 px-2 py-1 text-[9px] font-bold uppercase text-amber-700">
                        Expired
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
