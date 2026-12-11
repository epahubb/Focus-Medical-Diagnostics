import crypto from 'node:crypto';
import { and, desc, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { otpChallenges } from '../db/schema.ts';
import { config } from './config.ts';
import { randomBase32, sha256Hex, signPurposeToken, timingSafeStringEqual, verifyPurposeToken } from './security.ts';

export const OTP_TTL_SECONDS = 10 * 60;
export const OTP_MAX_ATTEMPTS = 5;

export type OtpPurpose = 'patient_link' | 'email_verify' | 'phone_verify';

export interface OtpChallengeInput {
  purpose: OtpPurpose;
  tenantId: string;
  target: string;
  patientId?: string | null;
}

export interface OtpChallengeResult {
  id: string;
  code: string;
  expiresAt: string;
}

function hashCode(id: string, code: string): string {
  const secret = config.secrets.session || 'fmdghana-development-otp-key-not-for-production';
  return crypto.createHmac('sha256', secret).update(`${id}|${code}`).digest('hex');
}

export async function createOtpChallenge(input: OtpChallengeInput): Promise<OtpChallengeResult> {
  const id = `otp-${randomBase32(12)}`;
  // 6-digit numeric code is standard for SMS/email OTP; the HMAC storage and
  // strict attempt cap prevent offline brute force and online guessing.
  const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
  const now = Date.now();
  const expiresAt = new Date(now + OTP_TTL_SECONDS * 1000).toISOString();
  await db.insert(otpChallenges).values({
    id,
    purpose: input.purpose,
    tenantId: input.tenantId,
    target: input.target.trim().toLowerCase(),
    codeHash: hashCode(id, code),
    patientId: input.patientId || null,
    attempts: 0,
    expiresAt,
    createdAt: new Date(now).toISOString()
  });
  return { id, code, expiresAt };
}

export interface VerifiedOtp {
  id: string;
  purpose: OtpPurpose;
  patientId: string | null;
  tenantId: string | null;
  target: string;
}

export async function verifyOtpChallenge(
  challengeId: string,
  code: string
): Promise<{ ok: true; challenge: VerifiedOtp } | { ok: false; reason: string }> {
  const rows = await db.select().from(otpChallenges).where(eq(otpChallenges.id, challengeId)).limit(1);
  const row = rows[0];
  if (!row) return { ok: false, reason: 'invalid' };
  if (row.consumedAt) return { ok: false, reason: 'consumed' };
  if (new Date(row.expiresAt).getTime() <= Date.now()) return { ok: false, reason: 'expired' };
  if (row.attempts >= OTP_MAX_ATTEMPTS) return { ok: false, reason: 'locked' };

  const expected = hashCode(row.id, (code || '').replace(/\s+/g, ''));
  if (!timingSafeStringEqual(expected, row.codeHash)) {
    await db
      .update(otpChallenges)
      .set({ attempts: row.attempts + 1 })
      .where(eq(otpChallenges.id, row.id));
    return { ok: false, reason: 'incorrect' };
  }

  await db
    .update(otpChallenges)
    .set({ consumedAt: new Date().toISOString() })
    .where(eq(otpChallenges.id, row.id));

  return {
    ok: true,
    challenge: {
      id: row.id,
      purpose: row.purpose as OtpPurpose,
      patientId: row.patientId,
      tenantId: row.tenantId,
      target: row.target
    }
  };
}

/** Issues a short-lived proof that the caller controls a patient's contact channel. */
export function issuePatientLinkToken(patientId: string, tenantId: string, target: string): string {
  return signPurposeToken(
    { purpose: 'patient_link', subject: patientId, tenantId, target: target.trim().toLowerCase() },
    config.secrets.session,
    15 * 60
  );
}

export function verifyPatientLinkToken(
  token: string,
  expected: { patientId: string; tenantId: string }
): { ok: boolean; target?: string } {
  const payload = verifyPurposeToken<{
    purpose: string;
    subject: string;
    tenantId: string;
    target: string;
  }>(token, config.secrets.session, 'patient_link');
  if (!payload) return { ok: false };
  if (payload.subject !== expected.patientId || payload.tenantId !== expected.tenantId) {
    return { ok: false };
  }
  return { ok: true, target: payload.target };
}

export function normalizeContact(value: string): string {
  const trimmed = (value || '').trim();
  if (trimmed.includes('@')) return trimmed.toLowerCase();
  return trimmed.replace(/[^\d+]/g, '');
}

export async function consumeOtpForTarget(
  target: string,
  code: string,
  purpose: OtpPurpose,
  tenantId: string
): Promise<{ ok: true; challenge: VerifiedOtp } | { ok: false; reason: string }> {
  const normalized = normalizeContact(target);
  const rows = await db
    .select()
    .from(otpChallenges)
    .where(
      and(
        eq(otpChallenges.target, normalized),
        eq(otpChallenges.purpose, purpose),
        eq(otpChallenges.tenantId, tenantId)
      )
    )
    .orderBy(desc(otpChallenges.createdAt))
    .limit(1);
  const row = rows[0];
  if (!row) return { ok: false, reason: 'invalid' };
  return verifyOtpChallenge(row.id, code);
}

export function otpAttemptFingerprint(target: string): string {
  return sha256Hex(normalizeContact(target));
}
