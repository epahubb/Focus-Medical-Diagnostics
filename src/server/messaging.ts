import { db } from '../db/index.ts';
import { notifications } from '../db/schema.ts';
import { sendTransactionalEmail } from './mailer.ts';

export type MessagingChannel = 'sms' | 'whatsapp' | 'telegram' | 'email';

export interface MessagingTenant {
  id: string;
  name: string;
  code?: string | null;
  whatsappEnabled?: boolean | null;
  whatsappPhoneNumberId?: string | null;
  whatsappBusinessNumber?: string | null;
  whatsappAccessToken?: string | null;
  telegramEnabled?: boolean | null;
  telegramBotToken?: string | null;
  telegramChatId?: string | null;
}

async function logDelivery(input: {
  tenantId: string;
  type: MessagingChannel;
  recipient: string;
  title: string;
  message: string;
  delivered: boolean;
}): Promise<void> {
  try {
    await db
      .insert(notifications)
      .values({
        id: `notif-${input.type}-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        tenantId: input.tenantId,
        type: input.type,
        recipient: input.recipient.slice(0, 200),
        title: input.title.slice(0, 200),
        message: input.message.slice(0, 1000),
        timestamp: new Date().toISOString(),
        status: input.delivered ? 'delivered' : 'queued'
      })
      .onConflictDoNothing();
  } catch {
    // Notification logging must never break the delivery path.
  }
}

async function postJson(
  url: string,
  body: unknown,
  headers: Record<string, string> = {}
): Promise<{ ok: boolean; status: number; data: Record<string, unknown> }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body),
      signal: controller.signal
    });
    const data = (await response.json().catch(() => ({}))) as Record<string, unknown>;
    return { ok: response.ok, status: response.status, data };
  } finally {
    clearTimeout(timer);
  }
}

/** Meta WhatsApp Cloud API text message. */
export async function sendFacilityWhatsApp(
  tenant: MessagingTenant | undefined,
  recipient: string,
  title: string,
  message: string,
  options: { skipDbInsert?: boolean } = {}
): Promise<{ deliveredLive: boolean; gatewayMessage: string }> {
  const to = recipient.replace(/\D/g, '');
  let deliveredLive = false;
  let gatewayMessage = 'Recorded in the facility WhatsApp outbox (WhatsApp is disabled or not configured).';

  if (tenant?.whatsappEnabled && tenant.whatsappAccessToken && tenant.whatsappPhoneNumberId && to) {
    try {
      const result = await postJson(
        `https://graph.facebook.com/v22.0/${encodeURIComponent(tenant.whatsappPhoneNumberId)}/messages`,
        {
          messaging_product: 'whatsapp',
          recipient_type: 'individual',
          to,
          type: 'text',
          text: { preview_url: false, body: message }
        },
        { Authorization: `Bearer ${tenant.whatsappAccessToken}` }
      );
      if (result.ok) {
        deliveredLive = true;
        gatewayMessage = 'WhatsApp message accepted by Meta Cloud API.';
      } else {
        const error = result.data?.error as { message?: string } | undefined;
        gatewayMessage =
          error?.message || `Meta WhatsApp API returned HTTP ${result.status}; logged locally.`;
      }
    } catch {
      gatewayMessage = 'Meta WhatsApp API was unreachable; message logged in the facility outbox.';
    }
  }

  if (!options.skipDbInsert && tenant?.id && to) {
    await logDelivery({
      tenantId: tenant.id,
      type: 'whatsapp',
      recipient: to,
      title,
      message,
      delivered: deliveredLive
    });
  }
  return { deliveredLive, gatewayMessage };
}

/** Telegram Bot API text message. */
export async function sendFacilityTelegram(
  tenant: MessagingTenant | undefined,
  message: string,
  options: { chatId?: string; title?: string; skipDbInsert?: boolean } = {}
): Promise<{ deliveredLive: boolean; gatewayMessage: string }> {
  const chatId = (options.chatId || tenant?.telegramChatId || '').trim();
  let deliveredLive = false;
  let gatewayMessage = 'Recorded in the facility Telegram outbox (Telegram is disabled or not configured).';

  if (tenant?.telegramEnabled && tenant.telegramBotToken && chatId) {
    try {
      const result = await postJson(
        `https://api.telegram.org/bot${encodeURIComponent(tenant.telegramBotToken)}/sendMessage`,
        {
          chat_id: chatId,
          text: message,
          disable_web_page_preview: true
        }
      );
      if (result.ok && result.data?.ok !== false) {
        deliveredLive = true;
        gatewayMessage = 'Telegram message accepted by the Bot API.';
      } else {
        const description = String(result.data?.description || '');
        gatewayMessage =
          description || `Telegram Bot API returned HTTP ${result.status}; logged locally.`;
      }
    } catch {
      gatewayMessage = 'Telegram Bot API was unreachable; message logged in the facility outbox.';
    }
  }

  if (!options.skipDbInsert && tenant?.id && chatId) {
    await logDelivery({
      tenantId: tenant.id,
      type: 'telegram',
      recipient: chatId,
      title: options.title || 'Telegram notification',
      message,
      delivered: deliveredLive
    });
  }
  return { deliveredLive, gatewayMessage };
}

/** mNotify SMS delivery for facility notifications. */
export async function sendFacilitySms(
  tenant:
    | (MessagingTenant & {
        mnotifyEnabled?: boolean | null;
        mnotifyApiKey?: string | null;
        mnotifySenderId?: string | null;
      })
    | undefined,
  recipientPhone: string,
  title: string,
  message: string,
  options?: { skipDbInsert?: boolean }
): Promise<{ deliveredLive: boolean; gatewayMessage: string }> {
  const phone = recipientPhone.trim().slice(0, 40).replace(/\s+/g, '');
  const nowIso = new Date().toISOString();
  let deliveredLive = false;
  let gatewayMessage =
    'Recorded in facility notification log (mNotify gateway disabled or key not configured).';

  if (tenant?.mnotifyEnabled && tenant.mnotifyApiKey && phone) {
    try {
      const sender = (tenant.mnotifySenderId || tenant.code || 'TeapCare').trim().slice(0, 11) || 'TeapCare';
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      const apiRes = await fetch(
        `https://api.mnotify.com/api/sms/quick?key=${encodeURIComponent(tenant.mnotifyApiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            recipient: [phone],
            sender,
            message,
            is_schedule: 'false',
            schedule_date: ''
          }),
          signal: controller.signal
        }
      );
      clearTimeout(timer);
      const bodyJson = (await apiRes.json().catch(() => ({}))) as {
        status?: string;
        message?: string;
      };
      if (apiRes.ok && (bodyJson.status === 'success' || !bodyJson.status)) {
        deliveredLive = true;
        gatewayMessage = bodyJson.message || `SMS dispatched live via mNotify (Sender: ${sender}).`;
      } else {
        gatewayMessage = bodyJson.message || `mNotify returned HTTP ${apiRes.status}; logged locally.`;
      }
    } catch {
      gatewayMessage = 'mNotify live endpoint unreachable from sandbox; logged in facility SMS outbox.';
    }
  }

  if (!options?.skipDbInsert && tenant?.id && phone) {
    await db
      .insert(notifications)
      .values({
        id: `notif-sms-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        tenantId: tenant.id,
        type: 'sms',
        recipient: phone,
        title: title.slice(0, 200),
        message: message.slice(0, 1000),
        timestamp: nowIso,
        status: deliveredLive ? 'delivered' : 'queued'
      })
      .onConflictDoNothing();
  }

  return { deliveredLive, gatewayMessage };
}

/** Transactional email, using the platform SMTP relay. */
export async function sendFacilityEmail(
  tenant: MessagingTenant | undefined,
  to: string,
  subject: string,
  text: string,
  options: { html?: string; skipDbInsert?: boolean } = {}
): Promise<{ deliveredLive: boolean; gatewayMessage: string }> {
  const sent = await sendTransactionalEmail({ to, subject, text, html: options.html });
  if (!options.skipDbInsert && tenant?.id) {
    await logDelivery({
      tenantId: tenant.id,
      type: 'email',
      recipient: to,
      title: subject,
      message: text,
      delivered: sent.ok
    });
  }
  return {
    deliveredLive: sent.ok,
    gatewayMessage: sent.ok ? 'Transactional email accepted by the SMTP relay.' : sent.error || 'Email not sent.'
  };
}
