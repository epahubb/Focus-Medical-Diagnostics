import React, { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Loader2, Mail, MessageCircle, Save, Send, Smartphone } from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { useRadiology } from '../../../context/RadiologyContext';
import { ACCESS_DENIED_MESSAGE } from '../../../config/accessControl';
import type { SmtpSettingsInput } from '../../../types';

interface SmtpDraft extends SmtpSettingsInput {
  password: string;
}

const EMPTY_SMTP: SmtpDraft = {
  enabled: false,
  host: '',
  port: 587,
  secure: false,
  username: '',
  password: '',
  fromName: 'Focus Medical Diagnostics',
  fromEmail: '',
  replyTo: ''
};

export const GatewayConfigurationPanel: React.FC = () => {
  const {
    currentTenant,
    authenticatedUser,
    currentUser,
    getSmtpSettings,
    saveSmtpSettings,
    testSmtpSettings,
    testMessagingChannel,
    saveMessagingSettings
  } = useApp();
  const { pushToast } = useRadiology();
  const activeUser = authenticatedUser || currentUser;
  const isSuperAdmin = activeUser.role === 'super_admin';

  const [smtp, setSmtp] = useState<SmtpDraft>(EMPTY_SMTP);
  const [smtpHasPassword, setSmtpHasPassword] = useState(false);
  const [smtpLoading, setSmtpLoading] = useState(false);
  const [smtpSaving, setSmtpSaving] = useState(false);
  const [testEmail, setTestEmail] = useState('');
  const [testing, setTesting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const [sms, setSms] = useState({
    enabled: Boolean(currentTenant.mnotifyEnabled),
    senderId: currentTenant.mnotifySenderId || '',
    apiKey: ''
  });
  const [whatsapp, setWhatsApp] = useState({
    enabled: Boolean(currentTenant.whatsappEnabled),
    phoneNumberId: currentTenant.whatsappPhoneNumberId || '',
    businessNumber: currentTenant.whatsappBusinessNumber || '',
    accessToken: ''
  });
  const [messagingSaving, setMessagingSaving] = useState(false);
  const [smsTestPhone, setSmsTestPhone] = useState('');
  const [whatsappTestPhone, setWhatsAppTestPhone] = useState('');
  const [smsTesting, setSmsTesting] = useState(false);
  const [whatsappTesting, setWhatsAppTesting] = useState(false);

  useEffect(() => {
    let active = true;
    setSmtpLoading(true);
    void getSmtpSettings().then((result) => {
      if (!active) return;
      setSmtpLoading(false);
      if (!result.ok || !result.settings) {
        setError(result.error || 'Could not load SMTP settings.');
        return;
      }
      setSmtp({
        enabled: result.settings.enabled,
        host: result.settings.host,
        port: result.settings.port,
        secure: result.settings.secure,
        username: result.settings.username,
        password: '',
        fromName: result.settings.fromName,
        fromEmail: result.settings.fromEmail,
        replyTo: result.settings.replyTo
      });
      setSmtpHasPassword(result.settings.hasPassword);
    });
    return () => {
      active = false;
    };
  }, [getSmtpSettings]);

  useEffect(() => {
    setSms({
      enabled: Boolean(currentTenant.mnotifyEnabled),
      senderId: currentTenant.mnotifySenderId || '',
      apiKey: ''
    });
    setWhatsApp({
      enabled: Boolean(currentTenant.whatsappEnabled),
      phoneNumberId: currentTenant.whatsappPhoneNumberId || '',
      businessNumber: currentTenant.whatsappBusinessNumber || '',
      accessToken: ''
    });
  }, [
    currentTenant.id,
    currentTenant.mnotifyEnabled,
    currentTenant.mnotifySenderId,
    currentTenant.whatsappEnabled,
    currentTenant.whatsappPhoneNumberId,
    currentTenant.whatsappBusinessNumber
  ]);

  if (!isSuperAdmin) {
    return (
      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs font-semibold text-amber-800">
        {ACCESS_DENIED_MESSAGE}
      </div>
    );
  }

  const saveEmail = async () => {
    setSmtpSaving(true);
    setError('');
    setSuccess('');
    const result = await saveSmtpSettings({
      ...smtp,
      password: smtp.password.trim() || undefined
    });
    setSmtpSaving(false);
    if (!result.ok) {
      setError(result.error || 'SMTP settings could not be saved.');
      return;
    }
    setSmtp((prev) => ({ ...prev, password: '' }));
    setSmtpHasPassword((prev) => prev || Boolean(smtp.password.trim()));
    setSuccess('Email gateway settings saved.');
    pushToast('success', 'Email gateway saved');
  };

  const runSmtpTest = async () => {
    if (!testEmail.trim()) {
      setError('Enter a recipient email for the SMTP test.');
      return;
    }
    setTesting(true);
    setError('');
    setSuccess('');
    const result = await testSmtpSettings(testEmail.trim());
    setTesting(false);
    if (!result.ok) {
      setError(result.error || 'SMTP test failed.');
      return;
    }
    setSuccess(result.message || 'SMTP test email accepted.');
    pushToast('success', 'SMTP test sent');
  };

  const runSmsTest = async () => {
    if (!smsTestPhone.trim()) {
      setError('Enter a phone number for the SMS test.');
      return;
    }
    setSmsTesting(true);
    setError('');
    setSuccess('');
    const result = await testMessagingChannel({
      channel: 'sms',
      to: smsTestPhone.trim(),
      message: `${currentTenant.name}: this is an SMS delivery test from your notification settings.`
    });
    setSmsTesting(false);
    if (!result.ok) {
      setError(result.error || 'SMS test failed.');
      return;
    }
    setSuccess(
      result.delivered
        ? `Test SMS accepted for ${smsTestPhone.trim()}.`
        : `SMS test was logged as queued: ${result.message || 'gateway did not confirm delivery'}`
    );
    pushToast(result.delivered ? 'success' : 'warning', result.delivered ? 'Test SMS sent' : 'Test SMS queued');
  };

  const runWhatsAppTest = async () => {
    if (!whatsappTestPhone.trim()) {
      setError('Enter a phone number for the WhatsApp test.');
      return;
    }
    setWhatsAppTesting(true);
    setError('');
    setSuccess('');
    const result = await testMessagingChannel({
      channel: 'whatsapp',
      to: whatsappTestPhone.trim(),
      message: `${currentTenant.name}: this is a WhatsApp delivery test from your notification settings.`
    });
    setWhatsAppTesting(false);
    if (!result.ok) {
      setError(result.error || 'WhatsApp test failed.');
      return;
    }
    setSuccess(
      result.delivered
        ? `Test WhatsApp message accepted for ${whatsappTestPhone.trim()}.`
        : `WhatsApp test was logged as queued: ${result.message || 'gateway did not confirm delivery'}`
    );
    pushToast(
      result.delivered ? 'success' : 'warning',
      result.delivered ? 'Test WhatsApp sent' : 'Test WhatsApp queued'
    );
  };

  const saveMessaging = async () => {
    setMessagingSaving(true);
    setError('');
    setSuccess('');
    const result = await saveMessagingSettings({
      mnotifyEnabled: sms.enabled,
      mnotifySenderId: sms.senderId,
      mnotifyApiKey: sms.apiKey.trim() || undefined,
      whatsappEnabled: whatsapp.enabled,
      whatsappPhoneNumberId: whatsapp.phoneNumberId,
      whatsappBusinessNumber: whatsapp.businessNumber,
      whatsappAccessToken: whatsapp.accessToken.trim() || undefined
    });
    setMessagingSaving(false);
    if (!result.ok) {
      setError(result.error || 'SMS and WhatsApp settings could not be saved.');
      return;
    }
    setSms((prev) => ({ ...prev, apiKey: '' }));
    setWhatsApp((prev) => ({ ...prev, accessToken: '' }));
    setSuccess('SMS and WhatsApp gateway settings saved.');
    pushToast('success', 'Messaging gateways saved');
  };

  const inputClass =
    'w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900 focus:border-[#2589FF] focus:outline-none';
  const labelClass = 'mb-1 block text-[10px] font-bold uppercase tracking-wide text-slate-500';

  return (
    <div className="space-y-4">
      {/* SMTP / Email */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <Mail className="h-4 w-4 text-[#2589FF]" /> Email (SMTP)
            </h3>
            <p className="mt-1 text-[11px] text-slate-500">
              Transactional email for registration, results, receipts and alerts. Port 587 uses
              STARTTLS; port 465 uses implicit TLS.
            </p>
          </div>
          <label className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[10px] font-bold text-emerald-700">
            <input
              type="checkbox"
              checked={smtp.enabled}
              onChange={(event) => setSmtp((prev) => ({ ...prev, enabled: event.target.checked }))}
              className="h-3.5 w-3.5 accent-emerald-600"
            />
            Enabled
          </label>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <div>
            <label className={labelClass}>SMTP host</label>
            <input
              value={smtp.host}
              onChange={(event) => setSmtp((prev) => ({ ...prev, host: event.target.value }))}
              placeholder="smtp.gmail.com"
              className={inputClass}
            />
          </div>
          <div>
            <label className={labelClass}>Port</label>
            <input
              type="number"
              value={smtp.port}
              onChange={(event) =>
                setSmtp((prev) => ({ ...prev, port: Number(event.target.value) || 587 }))
              }
              className={inputClass}
            />
          </div>
          <div>
            <label className={labelClass}>Username</label>
            <input
              value={smtp.username}
              onChange={(event) => setSmtp((prev) => ({ ...prev, username: event.target.value }))}
              placeholder="mailbox@facility.com"
              className={inputClass}
            />
          </div>
          <div>
            <label className={labelClass}>
              Password {smtpHasPassword ? '(saved — leave blank to keep)' : ''}
            </label>
            <input
              type="password"
              value={smtp.password}
              onChange={(event) => setSmtp((prev) => ({ ...prev, password: event.target.value }))}
              placeholder={smtpHasPassword ? '••••••••' : 'App password'}
              className={inputClass}
            />
          </div>
          <div>
            <label className={labelClass}>From name</label>
            <input
              value={smtp.fromName}
              onChange={(event) => setSmtp((prev) => ({ ...prev, fromName: event.target.value }))}
              className={inputClass}
            />
          </div>
          <div>
            <label className={labelClass}>From email</label>
            <input
              value={smtp.fromEmail}
              onChange={(event) => setSmtp((prev) => ({ ...prev, fromEmail: event.target.value }))}
              placeholder="notifications@facility.com"
              className={inputClass}
            />
          </div>
          <div>
            <label className={labelClass}>Reply-to</label>
            <input
              value={smtp.replyTo}
              onChange={(event) => setSmtp((prev) => ({ ...prev, replyTo: event.target.value }))}
              placeholder="support@facility.com"
              className={inputClass}
            />
          </div>
          <label className="flex items-end gap-2 pb-2 text-[11px] font-semibold text-slate-600">
            <input
              type="checkbox"
              checked={smtp.secure}
              onChange={(event) => setSmtp((prev) => ({ ...prev, secure: event.target.checked }))}
              className="h-3.5 w-3.5 accent-[#2589FF]"
            />
            Use implicit TLS (port 465)
          </label>
        </div>

        <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-1 gap-2">
            <input
              value={testEmail}
              onChange={(event) => setTestEmail(event.target.value)}
              placeholder="Send test email to…"
              className={inputClass}
            />
            <button
              type="button"
              onClick={() => void runSmtpTest()}
              disabled={testing}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50 disabled:opacity-60"
            >
              {testing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
              Test email
            </button>
          </div>
          <button
            type="button"
            onClick={() => void saveEmail()}
            disabled={smtpSaving || smtpLoading}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#2589FF] px-4 py-2 text-xs font-bold text-white hover:bg-blue-600 disabled:opacity-60"
          >
            {smtpSaving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
            {smtpSaving ? 'Saving…' : 'Save email gateway'}
          </button>
        </div>
      </div>

      {/* SMS + WhatsApp */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <Smartphone className="h-4 w-4 text-[#2589FF]" /> SMS (mNotify)
            </h3>
            <label className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[10px] font-bold text-emerald-700">
              <input
                type="checkbox"
                checked={sms.enabled}
                onChange={(event) => setSms((prev) => ({ ...prev, enabled: event.target.checked }))}
                className="h-3.5 w-3.5 accent-emerald-600"
              />
              Enabled
            </label>
          </div>
          <p className="mt-1 text-[11px] text-slate-500">
            Get the API key from your mNotify dashboard. The sender ID must be approved by mNotify.
          </p>
          <div className="mt-3 space-y-3">
            <div>
              <label className={labelClass}>
                API key {currentTenant.mnotifyEnabled ? '(saved — leave blank to keep)' : ''}
              </label>
              <input
                type="password"
                value={sms.apiKey}
                onChange={(event) => setSms((prev) => ({ ...prev, apiKey: event.target.value }))}
                placeholder="mNotify API key"
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Sender ID</label>
              <input
                value={sms.senderId}
                onChange={(event) => setSms((prev) => ({ ...prev, senderId: event.target.value }))}
                placeholder="FOCUS"
                maxLength={11}
                className={inputClass}
              />
            </div>
            <div className="border-t border-slate-100 pt-3">
              <label className={labelClass}>Test SMS after saving</label>
              <div className="flex gap-2">
                <input
                  value={smsTestPhone}
                  onChange={(event) => setSmsTestPhone(event.target.value)}
                  placeholder="+233 24 000 0000"
                  className={inputClass}
                />
                <button
                  type="button"
                  onClick={() => void runSmsTest()}
                  disabled={smsTesting}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-[11px] font-bold text-slate-600 hover:bg-slate-50 disabled:opacity-60"
                >
                  {smsTesting ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Send className="h-3.5 w-3.5" />
                  )}
                  Test SMS
                </button>
              </div>
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <MessageCircle className="h-4 w-4 text-emerald-600" /> WhatsApp (Meta Cloud API)
            </h3>
            <label className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[10px] font-bold text-emerald-700">
              <input
                type="checkbox"
                checked={whatsapp.enabled}
                onChange={(event) =>
                  setWhatsApp((prev) => ({ ...prev, enabled: event.target.checked }))
                }
                className="h-3.5 w-3.5 accent-emerald-600"
              />
              Enabled
            </label>
          </div>
          <p className="mt-1 text-[11px] text-slate-500">
            Use the Phone Number ID and permanent access token from Meta Business Manager.
          </p>
          <div className="mt-3 space-y-3">
            <div>
              <label className={labelClass}>Phone Number ID</label>
              <input
                value={whatsapp.phoneNumberId}
                onChange={(event) =>
                  setWhatsApp((prev) => ({ ...prev, phoneNumberId: event.target.value }))
                }
                placeholder="123456789012345"
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Business display number</label>
              <input
                value={whatsapp.businessNumber}
                onChange={(event) =>
                  setWhatsApp((prev) => ({ ...prev, businessNumber: event.target.value }))
                }
                placeholder="+233 55 000 0000"
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>
                Access token{' '}
                {currentTenant.whatsappConfigured ? '(saved - leave blank to keep)' : ''}
              </label>
              <input
                type="password"
                value={whatsapp.accessToken}
                onChange={(event) =>
                  setWhatsApp((prev) => ({ ...prev, accessToken: event.target.value }))
                }
                placeholder="Meta permanent access token"
                className={inputClass}
              />
            </div>
            <div className="border-t border-slate-100 pt-3">
              <label className={labelClass}>Test WhatsApp after saving</label>
              <div className="flex gap-2">
                <input
                  value={whatsappTestPhone}
                  onChange={(event) => setWhatsAppTestPhone(event.target.value)}
                  placeholder="+233 24 000 0000"
                  className={inputClass}
                />
                <button
                  type="button"
                  onClick={() => void runWhatsAppTest()}
                  disabled={whatsappTesting}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-[11px] font-bold text-slate-600 hover:bg-slate-50 disabled:opacity-60"
                >
                  {whatsappTesting ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Send className="h-3.5 w-3.5" />
                  )}
                  Test WhatsApp
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
        <button
          type="button"
          onClick={() => void saveMessaging()}
          disabled={messagingSaving}
          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-60"
        >
          {messagingSaving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
          {messagingSaving ? 'Saving…' : 'Save SMS & WhatsApp gateways'}
        </button>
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
    </div>
  );
};
