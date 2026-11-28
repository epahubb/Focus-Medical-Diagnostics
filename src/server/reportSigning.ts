import crypto from 'node:crypto';
import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { moduleState } from '../db/schema.ts';
import { config } from './config.ts';
import { timingSafeStringEqual } from './security.ts';

export type ReportKind = 'lab' | 'radiology' | 'prescription' | 'receipt' | 'delivery';

const DEV_KEY_STATE = 'global__report_signing_key_v2';
let cachedSecret: string | null = null;
let cachedKeyId = config.secrets.reportSigningKeyId;

/** Parses the optional keyring used for verification during key rotation. */
function parseKeyring(): Map<string, string> {
  const ring = new Map<string, string>();
  const raw = (process.env.REPORT_SIGNING_KEYS || '').trim();
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as Record<string, string>;
      for (const [id, key] of Object.entries(parsed)) {
        if (typeof key === 'string' && key.length >= 32) ring.set(id, key);
      }
    } catch {
      // Ignore malformed rotation configuration; the primary key is still used.
    }
  }
  if (config.secrets.reportSigningKey) {
    ring.set(config.secrets.reportSigningKeyId, config.secrets.reportSigningKey);
  }
  return ring;
}

/**
 * Loads the signing key. Production requires a dedicated, high-entropy key
 * from the environment (validated at startup). Development persists a random
 * key so restarts remain verifiable; it is never a predictable constant.
 */
export async function ensureReportSigningKey(): Promise<string> {
  if (cachedSecret) return cachedSecret;

  if (config.secrets.reportSigningKey) {
    cachedSecret = config.secrets.reportSigningKey;
    cachedKeyId = config.secrets.reportSigningKeyId;
    return cachedSecret;
  }

  if (config.isProduction || config.env === 'staging') {
    throw new Error('REPORT_SIGNING_KEY is required in production/staging.');
  }

  try {
    const existing = await db
      .select()
      .from(moduleState)
      .where(eq(moduleState.key, DEV_KEY_STATE))
      .limit(1);
    const saved = (existing[0]?.payload as { secret?: string; keyId?: string } | undefined)?.secret;
    if (typeof saved === 'string' && saved.length >= 32) {
      cachedSecret = saved;
      cachedKeyId = (existing[0]?.payload as { keyId?: string })?.keyId || 'dev';
      return cachedSecret;
    }
    const generated = crypto.randomBytes(32).toString('base64');
    await db
      .insert(moduleState)
      .values({
        key: DEV_KEY_STATE,
        payload: { secret: generated, keyId: 'dev' },
        updatedAt: new Date()
      })
      .onConflictDoNothing();
    const recheck = await db
      .select()
      .from(moduleState)
      .where(eq(moduleState.key, DEV_KEY_STATE))
      .limit(1);
    cachedSecret =
      (recheck[0]?.payload as { secret?: string } | undefined)?.secret || generated;
    cachedKeyId = 'dev';
  } catch {
    // Development only: an ephemeral key keeps the process running, but
    // previously issued signatures will fail verification after restart.
    cachedSecret = cachedSecret || crypto.randomBytes(32).toString('base64');
    cachedKeyId = 'ephemeral';
  }
  return cachedSecret;
}

export function currentSigningKeyId(): string {
  return cachedKeyId;
}

/** Deterministic, order-independent JSON serialisation. */
export function canonicalize(value: unknown): string {
  const seen = new WeakSet<object>();
  const walk = (v: unknown): unknown => {
    if (v === null || typeof v !== 'object') {
      if (typeof v === 'number' && !Number.isFinite(v)) return null;
      return v;
    }
    if (seen.has(v as object)) return '[circular]';
    seen.add(v as object);
    if (Array.isArray(v)) return v.map(walk);
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(v as Record<string, unknown>).sort()) {
      out[key] = walk((v as Record<string, unknown>)[key]);
    }
    return out;
  };
  return JSON.stringify(walk(value));
}

function hmac(secret: string, keyId: string, kind: ReportKind | 'document', payload: unknown): string {
  return crypto
    .createHmac('sha256', secret)
    .update(canonicalize({ v: 2, keyId, kind, payload }))
    .digest('hex')
    .toUpperCase();
}

export interface SignedReport {
  hash: string;
  keyId: string;
}

/**
 * Synchronous document signing for handlers that already awaited
 * ensureReportSigningKey(). Uses a fixed document kind and the canonical
 * representation of the supplied payload, so verification can rebuild it.
 */
export function signDocumentSync(payload: Record<string, unknown>): string {
  const secret = cachedSecret || config.secrets.reportSigningKey;
  const keyId = cachedSecret ? cachedKeyId : config.secrets.reportSigningKeyId;
  if (!secret) {
    throw new Error('Report signing key has not been loaded.');
  }
  return hmac(secret, keyId, 'document', payload);
}

export async function verifyDocumentSync(
  payload: Record<string, unknown>,
  storedHash: string | null | undefined
): Promise<{ valid: boolean; keyId: string | null }> {
  return verifyReportSignature('document', payload, storedHash);
}

export async function signReport(kind: ReportKind, payload: Record<string, unknown>): Promise<SignedReport> {
  const secret = await ensureReportSigningKey();
  return { hash: hmac(secret, cachedKeyId, kind, payload), keyId: cachedKeyId };
}

/**
 * Recomputes the document HMAC and compares it in constant time.
 * Tries every configured key so rotation does not invalidate old documents.
 */
export async function verifyReportSignature(
  kind: ReportKind | 'document',
  payload: Record<string, unknown>,
  storedHash: string | null | undefined
): Promise<{ valid: boolean; keyId: string | null }> {
  if (!storedHash || typeof storedHash !== 'string') return { valid: false, keyId: null };
  await ensureReportSigningKey();
  const ring = parseKeyring();
  if (!ring.has(cachedKeyId) && cachedSecret) ring.set(cachedKeyId, cachedSecret);

  for (const [keyId, secret] of ring) {
    const candidate = hmac(secret, keyId, kind, payload);
    if (timingSafeStringEqual(candidate, storedHash)) return { valid: true, keyId };
  }
  return { valid: false, keyId: null };
}

/** High-entropy public verification reference (100 bits, Crockford base32). */
export function buildVerificationCode(prefix: 'LAB' | 'RAD' | 'RX' | 'RCP' | 'ORD'): string {
  const alphabet = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
  const bytes = crypto.randomBytes(20);
  let out = '';
  for (const byte of bytes) out += alphabet[byte & 31];
  return `TCV-${prefix}-${out.slice(0, 20)}`;
}

export function maskPatientName(firstName?: string | null, lastName?: string | null): string {
  const maskPart = (val: string) => {
    const t = val.trim();
    if (!t) return '';
    if (t.length <= 2) return `${t[0]}*`;
    return `${t.slice(0, 2)}${'*'.repeat(Math.min(5, t.length - 2))}${t.slice(-1)}`;
  };
  return `${maskPart(firstName || 'Patient')} ${maskPart(lastName || '')}`.trim();
}
