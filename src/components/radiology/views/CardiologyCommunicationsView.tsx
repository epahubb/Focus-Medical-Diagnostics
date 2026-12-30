import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Copy,
  Inbox,
  Link2,
  Mail,
  MessageSquare,
  Send,
  Share2,
  Users
} from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { useRadiology } from '../../../context/RadiologyContext';
import { isCardiacStudy } from '../../../utils/cardiology';
import type { FacilityMessage } from '../../../types';
import type { SharedDicomLink as SharedLinkType } from '../../../types/radiology';

type RecipientType = 'patient' | 'physician' | 'facility';

export const CardiologyCommunicationsView: React.FC = () => {
  const {
    currentTenant,
    facilityMessages,
    sendFacilityMessage,
    markFacilityMessageRead,
    patients,
    availableUsers,
    radiologyOrders,
    authenticatedUser,
    currentUser
  } = useApp();
  const { sharedLinks, createSharedLink, pushToast } = useRadiology();
  const activeUser = authenticatedUser || currentUser;

  const [tab, setTab] = useState<'messages' | 'sharing'>('messages');
  const [recipientType, setRecipientType] = useState<RecipientType>('physician');
  const [recipientUserId, setRecipientUserId] = useState('');
  const [recipientPatientId, setRecipientPatientId] = useState('');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [messageFilter, setMessageFilter] = useState<'all' | 'sent' | 'inbox'>('all');
  const [selectedMessage, setSelectedMessage] = useState<FacilityMessage | null>(null);

  const [shareOrderId, setShareOrderId] = useState('');
  const [shareRecipient, setShareRecipient] = useState('');
  const [shareScope, setShareScope] = useState<SharedLinkType['accessScope']>(
    'Clinician View + Report'
  );
  const [lastShare, setLastShare] = useState<SharedLinkType | null>(null);
  const [copiedToken, setCopiedToken] = useState('');

  const tenantPatients = useMemo(
    () =>
      patients
        .filter((patient) => patient.tenantId === currentTenant.id)
        .sort((a, b) =>
          `${a.firstName} ${a.lastName}`.localeCompare(`${b.firstName} ${b.lastName}`)
        ),
    [patients, currentTenant.id]
  );

  const tenantStaff = useMemo(
    () =>
      availableUsers
        .filter(
          (user) =>
            user.tenantId === currentTenant.id &&
            user.id !== activeUser.id &&
            user.status !== 'suspended' &&
            user.status !== 'deleted'
        )
        .sort((a, b) => a.name.localeCompare(b.name)),
    [availableUsers, currentTenant.id, activeUser.id]
  );

  const physicianUsers = useMemo(
    () => tenantStaff.filter((user) => user.role === 'physician'),
    [tenantStaff]
  );

  const facilityUsers = useMemo(
    () => tenantStaff.filter((user) => user.role !== 'patient' && user.role !== 'physician'),
    [tenantStaff]
  );

  const tenantMessages = useMemo(
    () =>
      facilityMessages
        .filter((message) => message.tenantId === currentTenant.id)
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
    [facilityMessages, currentTenant.id]
  );

  const visibleMessages = useMemo(() => {
    return tenantMessages.filter((message) => {
      if (messageFilter === 'sent') return message.senderUserId === activeUser.id;
      if (messageFilter === 'inbox') {
        return (
          message.recipientUserId === activeUser.id ||
          message.senderRole !== 'facility' ||
          message.recipientType === 'facility'
        );
      }
      return true;
    });
  }, [tenantMessages, messageFilter, activeUser.id]);

  const cardiacOrders = useMemo(
    () =>
      radiologyOrders
        .filter(
          (order) =>
            order.tenantId === currentTenant.id &&
            isCardiacStudy(order) &&
            (order.status === 'verified' || order.status === 'reported')
        )
        .sort(
          (a, b) =>
            new Date(b.verifiedAt || b.reportedAt || b.createdAt).getTime() -
            new Date(a.verifiedAt || a.reportedAt || a.createdAt).getTime()
        ),
    [radiologyOrders, currentTenant.id]
  );

  const recipientLabel = (message: FacilityMessage) => {
    if (message.recipientName) return message.recipientName;
    if (message.recipientUserId) {
      return (
        availableUsers.find((user) => user.id === message.recipientUserId)?.name ||
        'Facility recipient'
      );
    }
    if (message.patientId) {
      const patient = patients.find((item) => item.id === message.patientId);
      if (patient) return `${patient.firstName} ${patient.lastName}`.trim();
    }
    return message.recipientType === 'facility' ? 'Facility inbox' : 'Recipient';
  };

  const sendMessage = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    setNotice('');
    if (!subject.trim() || !body.trim()) {
      setError('Enter a subject and message.');
      return;
    }
    if (recipientType === 'patient' && !recipientPatientId) {
      setError('Select a patient recipient.');
      return;
    }
    if (recipientType !== 'patient' && !recipientUserId) {
      setError('Select a recipient.');
      return;
    }
    setSending(true);
    const result = await sendFacilityMessage({
      tenantId: currentTenant.id,
      subject: subject.trim(),
      body: body.trim(),
      recipientType,
      ...(recipientType === 'patient'
        ? { patientId: recipientPatientId, recipientUserId: undefined }
        : { recipientUserId })
    });
    setSending(false);
    if (!result.ok) {
      setError(result.error || 'The message could not be sent.');
      return;
    }
    setNotice('Secure message sent.');
    setSubject('');
    setBody('');
    pushToast('success', 'Message sent');
  };

  const openMessage = async (message: FacilityMessage) => {
    setSelectedMessage(message);
    if (!message.read) {
      await markFacilityMessageRead(message.id);
    }
  };

  const shareStudy = () => {
    setError('');
    const order = cardiacOrders.find((item) => item.id === shareOrderId);
    if (!order) {
      setError('Select a cardiac study to share.');
      return;
    }
    if (!shareRecipient.trim()) {
      setError('Enter the receiving clinician or recipient name.');
      return;
    }
    const link = createSharedLink(order, shareRecipient.trim(), shareScope);
    setLastShare(link);
    setNotice(`Share link created for ${order.accessionNumber}.`);
  };

  const copyShareLink = async (link: SharedLinkType) => {
    const url = `${window.location.origin}/?share=${encodeURIComponent(link.shareToken)}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedToken(link.shareToken);
      window.setTimeout(() => setCopiedToken(''), 1600);
    } catch {
      setError('Clipboard access was blocked. Copy the token manually.');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
            <MessageSquare className="h-5 w-5 text-[#2589FF]" /> Communications &amp; Sharing
          </h2>
          <p className="text-xs text-slate-500">
            Send secure clinical messages, escalate critical findings and share cardiac reports with
            authorised clinicians.
          </p>
        </div>
        <div className="flex w-fit items-center gap-1 rounded-xl border border-slate-200 bg-white p-1">
          {(
            [
              ['messages', 'Messages', MessageSquare],
              ['sharing', 'Study Sharing', Share2]
            ] as const
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setTab(id);
                setError('');
                setNotice('');
              }}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[11px] font-bold ${
                tab === id ? 'bg-[#2589FF] text-white' : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              <Icon className="h-3.5 w-3.5" /> {label}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-800">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> {error}
        </div>
      )}
      {notice && (
        <div className="flex items-start gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-semibold text-emerald-800">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /> {notice}
        </div>
      )}

      {tab === 'messages' ? (
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
          <form
            onSubmit={(e) => void sendMessage(e)}
            className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 xl:col-span-5"
          >
            <div>
              <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <Send className="h-4 w-4 text-[#2589FF]" /> New secure message
              </h3>
              <p className="mt-1 text-[11px] text-slate-500">
                Messages are recorded in the facility message audit trail.
              </p>
            </div>
            <label className="block text-[11px] font-semibold text-slate-600">
              Recipient type
              <select
                value={recipientType}
                onChange={(event) => {
                  setRecipientType(event.target.value as RecipientType);
                  setRecipientUserId('');
                  setRecipientPatientId('');
                }}
                className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold"
              >
                <option value="physician">Referring clinician</option>
                <option value="patient">Patient</option>
                <option value="facility">Facility staff / reception</option>
              </select>
            </label>
            {recipientType === 'patient' ? (
              <label className="block text-[11px] font-semibold text-slate-600">
                Patient
                <select
                  value={recipientPatientId}
                  onChange={(event) => setRecipientPatientId(event.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold"
                >
                  <option value="">Select patient…</option>
                  {tenantPatients.map((patient) => (
                    <option key={patient.id} value={patient.id}>
                      {patient.firstName} {patient.lastName} · {patient.mrn}
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <label className="block text-[11px] font-semibold text-slate-600">
                {recipientType === 'physician' ? 'Referring clinician' : 'Facility staff member'}
                <select
                  value={recipientUserId}
                  onChange={(event) => setRecipientUserId(event.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold"
                >
                  <option value="">Select recipient…</option>
                  {(recipientType === 'physician' ? physicianUsers : facilityUsers).map((user) => (
                    <option key={user.id} value={user.id}>
                      {user.name}{user.publicId ? ` (ID ${user.publicId})` : ''} · {user.role.replace(/_/g, ' ')}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label className="block text-[11px] font-semibold text-slate-600">
              Subject
              <input
                value={subject}
                onChange={(event) => setSubject(event.target.value)}
                maxLength={160}
                placeholder="e.g. Urgent echocardiogram result"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
              />
            </label>
            <label className="block text-[11px] font-semibold text-slate-600">
              Message
              <textarea
                rows={5}
                value={body}
                onChange={(event) => setBody(event.target.value)}
                maxLength={1500}
                placeholder="Clinical details, recommendation or request…"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-medium"
              />
            </label>
            <button
              type="submit"
              disabled={sending}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#2589FF] px-4 py-2.5 text-xs font-bold text-white hover:bg-blue-600 disabled:opacity-60"
            >
              <Send className="h-3.5 w-3.5" /> {sending ? 'Sending…' : 'Send secure message'}
            </button>
          </form>

          <div className="space-y-3 xl:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white p-3">
              <div className="flex items-center gap-1">
                {(
                  [
                    ['all', 'All'],
                    ['inbox', 'Inbox'],
                    ['sent', 'Sent']
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setMessageFilter(id)}
                    className={`rounded-lg px-3 py-1.5 text-[11px] font-bold ${
                      messageFilter === id
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <span className="text-[11px] font-semibold text-slate-500">
                {visibleMessages.length} message(s)
              </span>
            </div>

            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
              {visibleMessages.length === 0 ? (
                <div className="p-10 text-center text-xs text-slate-400">
                  No clinical messages match this view.
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {visibleMessages.slice(0, 40).map((message) => {
                    const sentByMe = message.senderUserId === activeUser.id;
                    return (
                      <button
                        key={message.id}
                        type="button"
                        onClick={() => void openMessage(message)}
                        className="block w-full px-4 py-3 text-left transition hover:bg-slate-50"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="truncate text-xs font-bold text-slate-800">
                                {message.subject}
                              </span>
                              {!message.read && (
                                <span className="rounded bg-sky-100 px-1.5 py-0.5 text-[8px] font-black uppercase text-sky-700">
                                  New
                                </span>
                              )}
                              <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[8px] font-bold uppercase text-slate-500">
                                {sentByMe ? 'Sent' : 'Inbox'}
                              </span>
                            </div>
                            <div className="mt-0.5 truncate text-[10px] text-slate-500">
                              From {message.senderName} → {recipientLabel(message)}
                            </div>
                            <div className="mt-1 line-clamp-2 text-[11px] text-slate-600">
                              {message.body}
                            </div>
                          </div>
                          <span className="shrink-0 font-mono text-[9px] text-slate-400">
                            {new Date(message.createdAt).toLocaleString()}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
          <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 xl:col-span-5">
            <div>
              <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <Share2 className="h-4 w-4 text-[#2589FF]" /> Share a cardiac study
              </h3>
              <p className="mt-1 text-[11px] text-slate-500">
                Creates a time-limited, audited share link for an external clinician.
              </p>
            </div>
            <label className="block text-[11px] font-semibold text-slate-600">
              Cardiac study
              <select
                value={shareOrderId}
                onChange={(event) => setShareOrderId(event.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold"
              >
                <option value="">Select study…</option>
                {cardiacOrders.map((order) => {
                  const patient = patients.find((item) => item.id === order.patientId);
                  return (
                    <option key={order.id} value={order.id}>
                      {order.accessionNumber} · {order.examName} ·{' '}
                      {patient ? `${patient.firstName} ${patient.lastName}` : 'Patient'}
                    </option>
                  );
                })}
              </select>
            </label>
            <label className="block text-[11px] font-semibold text-slate-600">
              Recipient clinician / hospital
              <input
                value={shareRecipient}
                onChange={(event) => setShareRecipient(event.target.value)}
                placeholder="e.g. Dr. K. Mensah — Korle Bu Cardiology"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
              />
            </label>
            <label className="block text-[11px] font-semibold text-slate-600">
              Access scope
              <select
                value={shareScope}
                onChange={(event) =>
                  setShareScope(event.target.value as SharedLinkType['accessScope'])
                }
                className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold"
              >
                <option value="Clinician View + Report">Clinician View + Report</option>
                <option value="Inter-Branch Consultation">Inter-Branch Consultation</option>
                <option value="Patient Download">Patient Download</option>
              </select>
            </label>
            <button
              type="button"
              onClick={shareStudy}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2.5 text-xs font-bold text-white hover:bg-teal-800"
            >
              <Link2 className="h-3.5 w-3.5" /> Create share link
            </button>
            {lastShare && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-[11px] text-emerald-900">
                <div className="font-bold">Share link ready</div>
                <div className="mt-1 break-all font-mono text-[10px]">
                  {window.location.origin}/?share={lastShare.shareToken}
                </div>
                <button
                  type="button"
                  onClick={() => void copyShareLink(lastShare)}
                  className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-white px-2.5 py-1.5 text-[10px] font-bold text-emerald-800"
                >
                  {copiedToken === lastShare.shareToken ? (
                    <CheckCircle2 className="h-3 w-3" />
                  ) : (
                    <Copy className="h-3 w-3" />
                  )}
                  {copiedToken === lastShare.shareToken ? 'Copied' : 'Copy link'}
                </button>
              </div>
            )}
          </div>

          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white xl:col-span-7">
            <div className="flex items-center justify-between border-b border-slate-100 p-4">
              <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <Users className="h-4 w-4 text-[#2589FF]" /> Active share links
              </h3>
              <span className="text-[10px] font-bold uppercase tracking-wide text-slate-400">
                {sharedLinks.length} link(s)
              </span>
            </div>
            {sharedLinks.length === 0 ? (
              <div className="p-10 text-center text-xs text-slate-400">
                No share links have been created yet.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {sharedLinks.map((link: SharedLinkType) => (
                  <div key={link.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-800">
                        {link.accessionNumber} · {link.patientName}
                      </div>
                      <div className="text-[10px] text-slate-500">
                        {link.examName} → {link.recipient} · {link.accessScope}
                      </div>
                      <div className="font-mono text-[10px] text-[#2589FF]">{link.shareToken}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void copyShareLink(link)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-[10px] font-bold text-slate-700 hover:bg-slate-50"
                    >
                      <Copy className="h-3 w-3" />
                      {copiedToken === link.shareToken ? 'Copied' : 'Copy link'}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {selectedMessage && (
        <div className="fixed inset-0 z-[85] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 bg-slate-50 px-5 py-4">
              <div>
                <h3 className="text-sm font-bold text-slate-900">{selectedMessage.subject}</h3>
                <p className="mt-0.5 text-[10px] text-slate-500">
                  From {selectedMessage.senderName} · {new Date(selectedMessage.createdAt).toLocaleString()}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedMessage(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                aria-label="Close message"
              >
                ×
              </button>
            </div>
            <div className="space-y-3 p-5">
              <div className="text-[11px] text-slate-500">
                To: <strong className="text-slate-700">{recipientLabel(selectedMessage)}</strong>
              </div>
              <div className="whitespace-pre-wrap rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs leading-relaxed text-slate-700">
                {selectedMessage.body}
              </div>
              <button
                type="button"
                onClick={() => setSelectedMessage(null)}
                className="w-full rounded-xl bg-slate-900 py-2.5 text-xs font-bold text-white hover:bg-slate-800"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
