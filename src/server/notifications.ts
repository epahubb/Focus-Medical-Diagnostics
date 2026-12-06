import { config } from './config.ts';
import {
  sendFacilityEmail,
  sendFacilitySms,
  sendFacilityWhatsApp,
  type MessagingTenant
} from './messaging.ts';
import {
  normalizeNotificationChannels,
  renderNotificationTemplate,
  resolveNotificationTemplate
} from '../config/notificationTemplates.ts';
import type {
  NotificationChannel,
  NotificationTemplateKey,
  NotificationTemplates
} from '../types/index.ts';

export type NotificationTenant = MessagingTenant & {
  notificationTemplates?: Partial<NotificationTemplates> | null;
};

export interface NotificationDispatchResult {
  channel: NotificationChannel;
  delivered: boolean;
  message: string;
}

export function publicAppUrl(): string {
  return (config.publicUrl || config.appUrl || 'http://localhost:5173').replace(/\/+$/, '');
}

export function patientPortalUrl(): string {
  return `${publicAppUrl()}/?portal=patient`;
}

export function staffPortalUrl(): string {
  return `${publicAppUrl()}/login`;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Sends a facility notification through every configured channel using the
 * tenant's editable template. Missing contact details simply skip that channel;
 * delivery outcomes are logged in the notification outbox by the gateways.
 */
export async function dispatchTenantNotification(params: {
  tenant: NotificationTenant | undefined;
  key: NotificationTemplateKey;
  phone?: string | null;
  email?: string | null;
  variables?: Record<string, string | number | undefined | null>;
  channels?: NotificationChannel[];
}): Promise<{ skipped: boolean; results: NotificationDispatchResult[] }> {
  const { tenant } = params;
  if (!tenant) return { skipped: true, results: [] };

  const template = resolveNotificationTemplate(params.key, tenant.notificationTemplates);
  if (!template.enabled) return { skipped: true, results: [] };

  const channels = normalizeNotificationChannels(
    params.channels && params.channels.length > 0 ? params.channels : template.channels
  );
  const variables = {
    facilityName: tenant.name,
    portalUrl: staffPortalUrl(),
    ...params.variables
  };
  const subject = renderNotificationTemplate(template.emailSubject, variables);
  const results: NotificationDispatchResult[] = [];

  for (const channel of channels) {
    try {
      if (channel === 'email') {
        if (!params.email || !EMAIL_RE.test(params.email)) continue;
        const body = renderNotificationTemplate(template.emailBody, variables);
        const sent = await sendFacilityEmail(tenant, params.email, subject, body);
        results.push({
          channel,
          delivered: sent.deliveredLive,
          message: sent.gatewayMessage
        });
      } else if (channel === 'sms') {
        if (!params.phone) continue;
        const body = renderNotificationTemplate(template.smsBody, variables);
        const sent = await sendFacilitySms(tenant, params.phone, subject, body);
        results.push({
          channel,
          delivered: sent.deliveredLive,
          message: sent.gatewayMessage
        });
      } else if (channel === 'whatsapp') {
        if (!params.phone) continue;
        const body = renderNotificationTemplate(template.whatsappBody, variables);
        const sent = await sendFacilityWhatsApp(tenant, params.phone, subject, body);
        results.push({
          channel,
          delivered: sent.deliveredLive,
          message: sent.gatewayMessage
        });
      }
    } catch (err) {
      results.push({
        channel,
        delivered: false,
        message: err instanceof Error ? err.message : 'Channel delivery failed.'
      });
    }
  }

  return { skipped: false, results };
}

export async function sendRegistrationMessage(params: {
  tenant: NotificationTenant;
  kind: 'patient' | 'staff' | 'physician';
  recipientName: string;
  email: string;
  phone?: string | null;
  publicId: string;
  password?: string;
  roleLabel?: string;
  /** What the person should type in the login field (email or six-digit ID). */
  loginLabel?: string;
  portalUrl?: string;
}): Promise<{ skipped: boolean; results: NotificationDispatchResult[] }> {
  const key: NotificationTemplateKey =
    params.kind === 'patient'
      ? 'registration.patient'
      : params.kind === 'physician'
        ? 'registration.physician'
        : 'registration.staff';
  return dispatchTenantNotification({
    tenant: params.tenant,
    key,
    email: params.email,
    phone: params.phone,
    variables: {
      recipientName: params.recipientName,
      publicId: params.publicId,
      email: params.loginLabel || params.email || params.publicId,
      password: params.password || 'the password you chose during registration',
      roleLabel:
        params.roleLabel ||
        (params.kind === 'patient'
          ? 'patient'
          : params.kind === 'physician'
            ? 'referring physician'
            : 'staff'),
      portalUrl:
        params.portalUrl ||
        (params.kind === 'patient' ? patientPortalUrl() : staffPortalUrl())
    }
  });
}
