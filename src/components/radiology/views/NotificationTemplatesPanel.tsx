import React, { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Loader2, RotateCcw, Save } from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { useRadiology } from '../../../context/RadiologyContext';
import { roleHasPermission } from '../../../config/rbacCatalog';
import { ACCESS_DENIED_MESSAGE } from '../../../config/accessControl';
import {
  DEFAULT_NOTIFICATION_TEMPLATES,
  NOTIFICATION_TEMPLATE_KEYS,
  NOTIFICATION_TEMPLATE_LABELS,
  resolveNotificationTemplate
} from '../../../config/notificationTemplates';
import type {
  NotificationChannel,
  NotificationTemplate,
  NotificationTemplateKey,
  NotificationTemplates
} from '../../../types';

const CHANNELS: Array<{ id: NotificationChannel; label: string }> = [
  { id: 'email', label: 'Email' },
  { id: 'sms', label: 'SMS' },
  { id: 'whatsapp', label: 'WhatsApp' }
];

const PLACEHOLDERS = [
  'facilityName',
  'recipientName',
  'publicId',
  'email',
  'password',
  'portalUrl',
  'roleLabel',
  'serviceName',
  'when',
  'reference',
  'orderNumber',
  'verificationCode',
  'examName',
  'accessionNumber',
  'receiptNumber',
  'invoiceNumber',
  'amount',
  'referralNumber',
  'serviceSummary',
  'quotedAmount',
  'patientName',
  'testName'
];

function buildDraft(overrides: Partial<NotificationTemplates> | undefined): NotificationTemplates {
  const draft = {} as NotificationTemplates;
  for (const key of NOTIFICATION_TEMPLATE_KEYS) {
    draft[key] = resolveNotificationTemplate(key, overrides);
  }
  return draft;
}

export const NotificationTemplatesPanel: React.FC = () => {
  const {
    currentTenant,
    authenticatedUser,
    currentUser,
    saveNotificationTemplates
  } = useApp();
  const { pushToast } = useRadiology();
  const activeUser = authenticatedUser || currentUser;
  const canManage = roleHasPermission(
    activeUser.role,
    'facility.settings.manage',
    currentTenant.rolePermissions
  );
  const [draft, setDraft] = useState<NotificationTemplates>(() =>
    buildDraft(currentTenant.notificationTemplates)
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    setDraft(buildDraft(currentTenant.notificationTemplates));
  }, [currentTenant.id, currentTenant.notificationTemplates]);

  const update = (key: NotificationTemplateKey, patch: Partial<NotificationTemplate>) => {
    setDraft((prev) => ({ ...prev, [key]: { ...prev[key], ...patch } }));
    setSuccess('');
  };

  const toggleChannel = (key: NotificationTemplateKey, channel: NotificationChannel) => {
    const current = draft[key].channels;
    update(key, {
      channels: current.includes(channel)
        ? current.filter((item) => item !== channel)
        : [...current, channel]
    });
  };

  const resetOne = (key: NotificationTemplateKey) => {
    setDraft((prev) => ({ ...prev, [key]: { ...DEFAULT_NOTIFICATION_TEMPLATES[key] } }));
    setSuccess('');
  };

  const save = async () => {
    if (!canManage) {
      setError(ACCESS_DENIED_MESSAGE);
      return;
    }
    setSaving(true);
    setError('');
    setSuccess('');
    const result = await saveNotificationTemplates(draft);
    setSaving(false);
    if (!result.ok) {
      setError(result.error || 'Notification templates could not be saved.');
      return;
    }
    setSuccess('Notification templates saved. New messages will use these settings.');
    pushToast('success', 'Notification templates saved');
  };

  if (!canManage) {
    return (
      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs font-semibold text-amber-800">
        {ACCESS_DENIED_MESSAGE}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-slate-200 bg-white p-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h3 className="text-sm font-bold text-slate-900">Email, SMS and WhatsApp notifications</h3>
            <p className="mt-1 max-w-3xl text-[11px] leading-relaxed text-slate-500">
              Configure the messages sent for registration, appointments, results, receipts, referrals
              and critical alerts. Enable each channel per notification. Unknown placeholders are left
              blank, and channels without a configured gateway are logged as queued.
            </p>
            <p className="mt-2 text-[10px] font-mono text-slate-400">
              Placeholders: {PLACEHOLDERS.map((item) => `{{${item}}}`).join(' ')}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void save()}
            disabled={saving}
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#2589FF] px-4 py-2 text-xs font-bold text-white hover:bg-blue-600 disabled:opacity-60"
          >
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
            {saving ? 'Saving…' : 'Save templates'}
          </button>
        </div>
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

      {NOTIFICATION_TEMPLATE_KEYS.map((key) => {
        const template = draft[key];
        return (
          <div key={key} className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/70 px-4 py-3">
              <div>
                <h4 className="text-xs font-bold text-slate-900">{NOTIFICATION_TEMPLATE_LABELS[key]}</h4>
                <div className="font-mono text-[10px] text-slate-400">{key}</div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {CHANNELS.map((channel) => (
                  <label
                    key={channel.id}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[10px] font-bold text-slate-600"
                  >
                    <input
                      type="checkbox"
                      checked={template.channels.includes(channel.id)}
                      onChange={() => toggleChannel(key, channel.id)}
                      className="h-3.5 w-3.5 accent-[#2589FF]"
                    />
                    {channel.label}
                  </label>
                ))}
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[10px] font-bold text-emerald-700">
                  <input
                    type="checkbox"
                    checked={template.enabled}
                    onChange={(event) => update(key, { enabled: event.target.checked })}
                    className="h-3.5 w-3.5 accent-emerald-600"
                  />
                  Enabled
                </label>
                <button
                  type="button"
                  onClick={() => resetOne(key)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-[10px] font-bold text-slate-500 hover:bg-white"
                >
                  <RotateCcw className="h-3 w-3" /> Reset
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 p-4 xl:grid-cols-2">
              <div className="space-y-3">
                <div>
                  <label className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-slate-500">
                    Email subject
                  </label>
                  <input
                    value={template.emailSubject}
                    onChange={(event) => update(key, { emailSubject: event.target.value })}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900 focus:border-[#2589FF] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-slate-500">
                    Email body
                  </label>
                  <textarea
                    value={template.emailBody}
                    onChange={(event) => update(key, { emailBody: event.target.value })}
                    rows={6}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs leading-relaxed text-slate-800 focus:border-[#2589FF] focus:outline-none"
                  />
                </div>
              </div>
              <div className="space-y-3">
                <div>
                  <label className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-slate-500">
                    SMS body
                  </label>
                  <textarea
                    value={template.smsBody}
                    onChange={(event) => update(key, { smsBody: event.target.value })}
                    rows={4}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs leading-relaxed text-slate-800 focus:border-[#2589FF] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-slate-500">
                    WhatsApp body
                  </label>
                  <textarea
                    value={template.whatsappBody}
                    onChange={(event) => update(key, { whatsappBody: event.target.value })}
                    rows={4}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs leading-relaxed text-slate-800 focus:border-[#2589FF] focus:outline-none"
                  />
                </div>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
};
