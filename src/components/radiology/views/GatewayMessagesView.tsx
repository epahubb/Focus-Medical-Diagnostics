import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Inbox,
  Loader2,
  Mail,
  MessageCircle,
  MessageSquare,
  Send,
  Smartphone,
  X
} from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { useRadiology } from '../../../context/RadiologyContext';
import type { FacilityMessage, NotificationLog } from '../../../types';
import { TableToolbar } from '../../common/TableToolbar';
import { TableSummaryCards } from '../../common/TableSummaryCards';
import { TablePagination, useTablePagination } from '../../common/TablePagination';
import { NotificationTemplatesPanel } from './NotificationTemplatesPanel';
import { isWithinDateRange } from '../../../utils/dateRange';

type Tab = 'outbound' | 'inbox' | 'templates';
type ChannelFilter = 'all' | NotificationLog['type'];

const CHANNEL_LABELS: Record<NotificationLog['type'], string> = {
  sms: 'SMS',
  email: 'Email',
  whatsapp: 'WhatsApp',
  telegram: 'Telegram',
  system: 'System'
};

export const GatewayMessagesView: React.FC = () => {
  const {
    currentTenant,
    notifications,
    facilityMessages,
    patients,
    availableUsers,
    authenticatedUser,
    currentUser,
    sendFacilityMessage,
    markFacilityMessageRead
  } = useApp();
  const { pushToast } = useRadiology();
  const activeUser = authenticatedUser || currentUser;
  const canConfigureTemplates = activeUser.role === 'super_admin';

  const [tab, setTab] = useState<Tab>('outbound');
  const [channel, setChannel] = useState<ChannelFilter>('all');
  const [status, setStatus] = useState<'all' | NotificationLog['status']>('all');
  const [readFilter, setReadFilter] = useState<'all' | 'unread' | 'read'>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [search, setSearch] = useState('');
  const [composeOpen, setComposeOpen] = useState(false);
  const [recipientType, setRecipientType] = useState<'patient' | 'physician'>('patient');
  const [recipientId, setRecipientId] = useState('');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [selectedMessage, setSelectedMessage] = useState<FacilityMessage | null>(null);

  const tenantNotifications = useMemo(
    () =>
      notifications
        .filter((notification) => notification.tenantId === currentTenant.id)
        .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()),
    [notifications, currentTenant.id]
  );
  const tenantMessages = useMemo(
    () =>
      facilityMessages
        .filter((message) => message.tenantId === currentTenant.id)
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
    [facilityMessages, currentTenant.id]
  );

  const filteredNotifications = useMemo(() => {
    const term = search.trim().toLowerCase();
    return tenantNotifications.filter((notification) => {
      if (!isWithinDateRange(notification.timestamp, dateFrom, dateTo)) return false;
      if (channel !== 'all' && notification.type !== channel) return false;
      if (status !== 'all' && notification.status !== status) return false;
      if (!term) return true;
      return [
        notification.recipient,
        notification.title,
        notification.message,
        CHANNEL_LABELS[notification.type],
        notification.status
      ]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(term));
    });
  }, [tenantNotifications, channel, status, search, dateFrom, dateTo]);

  const notificationPagination = useTablePagination(filteredNotifications, 10);

  const filteredMessages = useMemo(() => {
    const term = search.trim().toLowerCase();
    return tenantMessages.filter((message) => {
      if (!isWithinDateRange(message.createdAt, dateFrom, dateTo)) return false;
      if (readFilter === 'unread' && message.read) return false;
      if (readFilter === 'read' && !message.read) return false;
      if (!term) return true;
      return [message.subject, message.body, message.senderName, message.senderRole]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(term));
    });
  }, [tenantMessages, search, readFilter, dateFrom, dateTo]);

  const unread = tenantMessages.filter((message) => !message.read).length;
  const delivered = tenantNotifications.filter((notification) =>
    ['delivered', 'sent'].includes(notification.status)
  ).length;
  const queued = tenantNotifications.filter((notification) => notification.status === 'queued').length;

  const physicianRecipients = availableUsers.filter(
    (user) => user.role === 'physician' && user.tenantId === currentTenant.id
  );

  const openCompose = () => {
    setComposeOpen(true);
    setError('');
    setSuccess('');
    setRecipientType('patient');
    setRecipientId(patients.find((patient) => patient.tenantId === currentTenant.id)?.id || '');
    setSubject('');
    setBody('');
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!currentTenant || !recipientId || !subject.trim() || !body.trim()) {
      setError('Choose a recipient and complete the subject and message.');
      return;
    }
    setBusy(true);
    setError('');
    const result = await sendFacilityMessage({
      tenantId: currentTenant.id,
      subject: subject.trim(),
      body: body.trim(),
      ...(recipientType === 'patient' ? { patientId: recipientId } : { physicianUserId: recipientId })
    });
    setBusy(false);
    if (!result.ok) {
      setError(result.error || 'The message could not be sent.');
      return;
    }
    setComposeOpen(false);
    setSuccess('Message delivered to the facility inbox.');
    setTab('inbox');
    pushToast('success', 'Message sent');
  };

  const openMessage = async (message: FacilityMessage) => {
    setSelectedMessage(message);
    if (!message.read) {
      await markFacilityMessageRead(message.id);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
            <MessageSquare className="h-5 w-5 text-[#2589FF]" /> Gateway Messages
          </h2>
          <p className="text-xs text-slate-500">
            Monitor outbound SMS, email, WhatsApp and Telegram delivery, and manage facility inbox conversations.
          </p>
        </div>
        {tab !== 'templates' && (
          <button
            type="button"
            onClick={openCompose}
            className="inline-flex items-center gap-1.5 self-start rounded-xl bg-[#2589FF] px-4 py-2 text-xs font-bold text-white hover:bg-blue-600"
          >
            <Send className="h-3.5 w-3.5" /> Compose message
          </button>
        )}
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

      <TableSummaryCards
        cards={[
          {
            label: 'Total messages',
            value: tenantNotifications.length,
            hint: 'All outbound channels',
            tone: 'brand'
          },
          {
            label: 'Delivered / sent',
            value: delivered,
            hint: 'Gateway accepted',
            tone: 'success'
          },
          {
            label: 'Queued',
            value: queued,
            hint: 'Awaiting gateway',
            tone: 'warning'
          },
          {
            label: 'Unread inbox',
            value: unread,
            hint: 'Facility conversations',
            tone: 'info'
          }
        ]}
      />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[
          {
            label: 'SMS gateway',
            status: currentTenant.mnotifyEnabled ? 'Enabled' : 'Not configured',
            detail: currentTenant.mnotifySenderId || 'mNotify',
            icon: Smartphone,
            on: Boolean(currentTenant.mnotifyEnabled)
          },
          {
            label: 'WhatsApp gateway',
            status: currentTenant.whatsappEnabled ? 'Enabled' : 'Not configured',
            detail: currentTenant.whatsappBusinessNumber || 'Meta Cloud API',
            icon: MessageCircle,
            on: Boolean(currentTenant.whatsappEnabled)
          },
          {
            label: 'Telegram gateway',
            status: currentTenant.telegramEnabled ? 'Enabled' : 'Not configured',
            detail: currentTenant.telegramChatId || 'Bot API',
            icon: Send,
            on: Boolean(currentTenant.telegramEnabled)
          },
          {
            label: 'Email gateway',
            status: 'Transactional',
            detail: 'SMTP via Integrations & PACS',
            icon: Mail,
            on: true
          }
        ].map((gateway) => {
          const Icon = gateway.icon;
          return (
            <div key={gateway.label} className="rounded-2xl border border-slate-200 bg-white p-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
                  <Icon className="h-4 w-4 text-[#2589FF]" /> {gateway.label}
                </div>
                <span
                  className={`rounded-lg px-2 py-1 text-[9px] font-bold uppercase ${
                    gateway.on ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'
                  }`}
                >
                  {gateway.status}
                </span>
              </div>
              <div className="mt-2 truncate text-[11px] text-slate-500">{gateway.detail}</div>
            </div>
          );
        })}
      </div>

      {tab === 'templates' ? (
        <NotificationTemplatesPanel />
      ) : (
        <>
      <TableToolbar
        search={search}
        onSearchChange={setSearch}
        placeholder={tab === 'outbound' ? 'Search recipient, subject or message…' : 'Search subject, sender or message…'}
        filters={
          tab === 'outbound'
            ? [
                {
                  key: 'channel',
                  label: 'Delivery channel',
                  value: channel,
                  onChange: (value) => setChannel(value as ChannelFilter),
                  options: [
                    { value: 'all', label: 'All channels' },
                    { value: 'sms', label: 'SMS' },
                    { value: 'email', label: 'Email' },
                    { value: 'whatsapp', label: 'WhatsApp' },
                    { value: 'telegram', label: 'Telegram' },
                    { value: 'system', label: 'System' }
                  ]
                },
                {
                  key: 'status',
                  label: 'Delivery status',
                  value: status,
                  onChange: (value) => setStatus(value as 'all' | NotificationLog['status']),
                  options: [
                    { value: 'all', label: 'All statuses' },
                    { value: 'delivered', label: 'Delivered' },
                    { value: 'sent', label: 'Sent' },
                    { value: 'queued', label: 'Queued' }
                  ]
                }
              ]
            : [
                {
                  key: 'read',
                  label: 'Read status',
                  value: readFilter,
                  onChange: (value) => setReadFilter(value as 'all' | 'unread' | 'read'),
                  options: [
                    { value: 'all', label: 'All conversations' },
                    { value: 'unread', label: 'Unread' },
                    { value: 'read', label: 'Read' }
                  ]
                }
              ]
        }
        resultCount={tab === 'outbound' ? filteredNotifications.length : filteredMessages.length}
        resultLabel={tab === 'outbound' ? 'message' : 'conversation'}
        dateFrom={dateFrom}
        dateTo={dateTo}
        onDateFromChange={setDateFrom}
        onDateToChange={setDateTo}
        onClear={() => {
          setSearch('');
          setChannel('all');
          setStatus('all');
          setReadFilter('all');
          setDateFrom('');
          setDateTo('');
        }}
      />

      <div className="rounded-2xl border border-slate-200 bg-white">
        <div className="flex flex-col gap-3 border-b border-slate-100 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-1 rounded-xl bg-slate-100 p-1">
            {([
              ['outbound', 'Outbound log'],
              ['inbox', `Inbox${unread > 0 ? ` (${unread})` : ''}`],
              ...(canConfigureTemplates
                ? [['templates', 'Message templates'] as const]
                : [])
            ] as const).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                className={`rounded-lg px-3 py-1.5 text-[11px] font-bold ${
                  tab === key ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {tab === 'outbound' ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-semibold">Channel</th>
                  <th className="px-4 py-3 font-semibold">Recipient</th>
                  <th className="px-4 py-3 font-semibold">Message</th>
                  <th className="px-4 py-3 text-center font-semibold">Status</th>
                  <th className="px-4 py-3 text-right font-semibold">Sent</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredNotifications.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-10 text-center text-slate-400">
                      No outbound gateway messages match the current search or filter.
                    </td>
                  </tr>
                ) : (
                  notificationPagination.paged.map((notification) => (
                    <tr key={notification.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <span className="rounded-lg bg-slate-100 px-2 py-1 text-[10px] font-bold uppercase text-slate-600">
                          {CHANNEL_LABELS[notification.type]}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px] text-slate-700">{notification.recipient}</td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-800">{notification.title}</div>
                        <div className="line-clamp-1 text-[11px] text-slate-500">{notification.message}</div>
                      </td>
                      <td className="px-4 py-3 text-center">
                        <span
                          className={`rounded-lg px-2 py-1 text-[10px] font-bold uppercase ${
                            notification.status === 'delivered'
                              ? 'bg-emerald-50 text-emerald-700'
                              : notification.status === 'sent'
                              ? 'bg-sky-50 text-sky-700'
                              : 'bg-amber-50 text-amber-700'
                          }`}
                        >
                          {notification.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-[11px] text-slate-500">
                        {new Date(notification.timestamp).toLocaleString()}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
            <TablePagination
              page={notificationPagination.page}
              pageSize={notificationPagination.pageSize}
              total={filteredNotifications.length}
              onPageChange={notificationPagination.setPage}
              onPageSizeChange={notificationPagination.setPageSize}
            />
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {filteredMessages.length === 0 ? (
              <div className="px-4 py-10 text-center text-xs text-slate-400">
                No facility inbox messages match the current search.
              </div>
            ) : (
              filteredMessages.map((message) => (
                <button
                  key={message.id}
                  type="button"
                  onClick={() => void openMessage(message)}
                  className="flex w-full items-start justify-between gap-3 px-4 py-3 text-left hover:bg-slate-50/70"
                >
                  <div className="flex min-w-0 items-start gap-3">
                    <div className={`mt-1 h-2 w-2 shrink-0 rounded-full ${message.read ? 'bg-slate-200' : 'bg-[#2589FF]'}`} />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`text-xs ${message.read ? 'font-semibold text-slate-700' : 'font-bold text-slate-900'}`}>
                          {message.subject}
                        </span>
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[9px] font-bold uppercase text-slate-500">
                          {message.senderRole}
                        </span>
                      </div>
                      <div className="line-clamp-1 text-[11px] text-slate-500">{message.body}</div>
                      <div className="text-[10px] text-slate-400">
                        {message.senderName} · {new Date(message.createdAt).toLocaleString()}
                      </div>
                    </div>
                  </div>
                  <Inbox className="h-4 w-4 shrink-0 text-slate-300" />
                </button>
              ))
            )}
          </div>
        )}
      </div>
        </>
      )}

      {composeOpen && (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-950/70 p-4 backdrop-blur-sm">
          <div className="my-8 w-full max-w-xl rounded-2xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 p-5">
              <div>
                <h3 className="text-base font-bold text-slate-900">Compose facility message</h3>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  Send a secure message to a patient or referring physician within this facility.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setComposeOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={submit} className="space-y-4 p-5">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Recipient type</label>
                  <select
                    value={recipientType}
                    onChange={(e) => {
                      const next = e.target.value as 'patient' | 'physician';
                      setRecipientType(next);
                      setRecipientId(
                        next === 'patient'
                          ? patients.find((patient) => patient.tenantId === currentTenant.id)?.id || ''
                          : physicianRecipients[0]?.id || ''
                      );
                    }}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900"
                  >
                    <option value="patient">Patient</option>
                    <option value="physician">Referring physician</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Recipient</label>
                  <select
                    value={recipientId}
                    onChange={(e) => setRecipientId(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900"
                  >
                    <option value="">Select recipient…</option>
                    {(recipientType === 'patient'
                      ? patients.filter((patient) => patient.tenantId === currentTenant.id)
                      : physicianRecipients
                    ).map((recipient) => (
                      <option key={recipient.id} value={recipient.id}>
                        {'firstName' in recipient
                          ? `${recipient.firstName} ${recipient.lastName} · ${recipient.mrn}`
                          : `${recipient.name}${recipient.publicId ? ` (ID ${recipient.publicId})` : ''} · ${recipient.email}`}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Subject</label>
                <input
                  required
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  maxLength={140}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900 focus:border-[#2589FF] focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Message</label>
                <textarea
                  required
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  rows={5}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900 focus:border-[#2589FF] focus:outline-none"
                />
              </div>
              <div className="rounded-xl bg-slate-50 p-3 text-[11px] text-slate-500">
                Sent by {activeUser.name}. Messages are stored against the facility and visible to authorised staff only.
              </div>
              <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={() => setComposeOpen(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#2589FF] px-4 py-2 text-xs font-bold text-white hover:bg-blue-600 disabled:opacity-60"
                >
                  {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                  {busy ? 'Sending…' : 'Send message'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {selectedMessage && (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-950/70 p-4 backdrop-blur-sm">
          <div className="my-8 w-full max-w-xl rounded-2xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 p-5">
              <div>
                <h3 className="text-base font-bold text-slate-900">{selectedMessage.subject}</h3>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  From {selectedMessage.senderName} ({selectedMessage.senderRole}) ·{' '}
                  {new Date(selectedMessage.createdAt).toLocaleString()}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedMessage(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                aria-label="Close message"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="whitespace-pre-wrap p-5 text-xs leading-relaxed text-slate-700">
              {selectedMessage.body}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
