import nodemailer from 'nodemailer';
import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { moduleState } from '../db/schema.ts';
import { decryptSecret, encryptSecret } from './mfa.ts';

export interface SmtpSettings {
  enabled: boolean;
  host: string;
  port: number;
  secure: boolean;
  username: string;
  fromName: string;
  fromEmail: string;
  replyTo: string;
}

interface StoredSmtpSettings extends SmtpSettings {
  passwordEncrypted?: string;
}

export interface SmtpSettingsInput extends SmtpSettings {
  password?: string;
}

const SMTP_KEY = 'global__smtp_settings';

function isEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

export function validateSmtpInput(input: SmtpSettingsInput): string | null {
  if (!input.host.trim()) return 'SMTP host is required.';
  if (!Number.isInteger(input.port) || input.port < 1 || input.port > 65535) {
    return 'SMTP port must be between 1 and 65535.';
  }
  if (!isEmail(input.fromEmail)) return 'A valid From email address is required.';
  if (input.replyTo && !isEmail(input.replyTo)) return 'Reply-To must be a valid email address.';
  if (input.username && !input.password) {
    // Existing password may be retained; this is checked in saveSmtpSettings.
  }
  return null;
}

async function readStored(): Promise<StoredSmtpSettings | null> {
  const rows = await db.select().from(moduleState).where(eq(moduleState.key, SMTP_KEY)).limit(1);
  const payload = rows[0]?.payload as Partial<StoredSmtpSettings> | undefined;
  if (!payload || typeof payload !== 'object') return null;
  return {
    enabled: Boolean(payload.enabled),
    host: typeof payload.host === 'string' ? payload.host : '',
    port: Number(payload.port) || 587,
    secure: Boolean(payload.secure),
    username: typeof payload.username === 'string' ? payload.username : '',
    fromName: typeof payload.fromName === 'string' ? payload.fromName : 'Focus Medical Diagnostics',
    fromEmail: typeof payload.fromEmail === 'string' ? payload.fromEmail : '',
    replyTo: typeof payload.replyTo === 'string' ? payload.replyTo : '',
    passwordEncrypted: typeof payload.passwordEncrypted === 'string' ? payload.passwordEncrypted : undefined
  };
}

export async function getSmtpSettings(): Promise<SmtpSettings & { hasPassword: boolean }> {
  const stored = await readStored();
  return {
    enabled: stored?.enabled ?? false,
    host: stored?.host ?? '',
    port: stored?.port ?? 587,
    secure: stored?.secure ?? false,
    username: stored?.username ?? '',
    fromName: stored?.fromName ?? 'Focus Medical Diagnostics',
    fromEmail: stored?.fromEmail ?? '',
    replyTo: stored?.replyTo ?? '',
    hasPassword: Boolean(stored?.passwordEncrypted)
  };
}

export async function saveSmtpSettings(input: SmtpSettingsInput): Promise<SmtpSettings> {
  const problem = validateSmtpInput(input);
  if (problem) throw new Error(problem);
  const existing = await readStored();
  const passwordEncrypted = input.password?.trim()
    ? encryptSecret(input.password.trim())
    : existing?.passwordEncrypted;
  if (input.username && !passwordEncrypted) {
    throw new Error('SMTP password is required when a username is configured.');
  }
  const next: StoredSmtpSettings = {
    enabled: Boolean(input.enabled),
    host: input.host.trim(),
    port: input.port,
    secure: Boolean(input.secure),
    username: input.username.trim(),
    fromName: input.fromName.trim() || 'Focus Medical Diagnostics',
    fromEmail: input.fromEmail.trim(),
    replyTo: input.replyTo.trim(),
    passwordEncrypted
  };
  await db
    .insert(moduleState)
    .values({ key: SMTP_KEY, payload: next, updatedAt: new Date() })
    .onConflictDoUpdate({
      target: moduleState.key,
      set: { payload: next, updatedAt: new Date() }
    });
  return {
    enabled: next.enabled,
    host: next.host,
    port: next.port,
    secure: next.secure,
    username: next.username,
    fromName: next.fromName,
    fromEmail: next.fromEmail,
    replyTo: next.replyTo
  };
}

function friendlySmtpError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err || 'SMTP send failed.');
  const lower = raw.toLowerCase();
  if (lower.includes('invalid login') || lower.includes('535') || lower.includes('authentication')) {
    return `${raw} Check the username and password. Gmail/Google Workspace requires an App Password (not the normal account password), and Microsoft 365 requires SMTP AUTH to be enabled for the mailbox.`;
  }
  if (lower.includes('self signed') || lower.includes('certificate')) {
    return `${raw} The SMTP server certificate could not be verified. Use a valid certificate or the provider's official hostname.`;
  }
  if (lower.includes('etimedout') || lower.includes('timeout') || lower.includes('econnrefused')) {
    return `${raw} The host/port did not accept the connection. Verify the SMTP host, port and whether your hosting provider blocks outbound SMTP.`;
  }
  if (lower.includes('enotfound') || lower.includes('getaddrinfo')) {
    return `${raw} The SMTP hostname could not be resolved. Check the host spelling.`;
  }
  if (lower.includes('wrong version number') || lower.includes('ssl')) {
    return `${raw} The TLS mode does not match the port. Use port 465 with Implicit TLS or port 587 with STARTTLS.`;
  }
  return raw;
}

function transporterFor(stored: StoredSmtpSettings) {
  let password = '';
  try {
    password = decryptSecret(stored.passwordEncrypted) || '';
  } catch {
    throw new Error(
      'The stored SMTP password cannot be decrypted. Re-enter the SMTP password and save the settings again.'
    );
  }
  return nodemailer.createTransport({
    host: stored.host,
    port: stored.port,
    secure: stored.secure,
    ...(stored.username
      ? { auth: { user: stored.username, pass: password } }
      : {}),
    connectionTimeout: 20_000,
    greetingTimeout: 20_000,
    socketTimeout: 30_000,
    requireTLS: !stored.secure && stored.port === 587,
    tls: {
      minVersion: 'TLSv1.2',
      servername: stored.host
    }
  });
}

export async function sendTransactionalEmail(input: {
  to: string;
  subject: string;
  text: string;
  html?: string;
}): Promise<{ ok: boolean; error?: string }> {
  const stored = await readStored();
  if (!stored || !stored.enabled || !stored.host || !stored.fromEmail) {
    return { ok: false, error: 'SMTP is not configured or is disabled.' };
  }
  if (!isEmail(input.to)) return { ok: false, error: 'Recipient email is invalid.' };
  try {
    const transporter = transporterFor(stored);
    await transporter.sendMail({
      from: `"${stored.fromName.replace(/"/g, '')}" <${stored.fromEmail}>`,
      to: input.to,
      ...(stored.replyTo ? { replyTo: stored.replyTo } : {}),
      subject: input.subject,
      text: input.text,
      ...(input.html ? { html: input.html } : {})
    });
    return { ok: true };
  } catch (err) {
    return { ok: false, error: friendlySmtpError(err) };
  }
}

export async function verifySmtp(): Promise<{ ok: boolean; error?: string }> {
  const stored = await readStored();
  if (!stored || !stored.host) return { ok: false, error: 'SMTP host is not configured.' };
  if (!stored.fromEmail) return { ok: false, error: 'A From email address is required.' };
  try {
    const transporter = transporterFor(stored);
    await transporter.verify();
    return { ok: true };
  } catch (err) {
    return { ok: false, error: friendlySmtpError(err) };
  }
}
