import crypto from 'node:crypto';
import { eq, isNull } from 'drizzle-orm';
import { adminDb as db } from '../db/index.ts';
import { patients, users } from '../db/schema.ts';

export type PublicIdOwner = 'user' | 'patient';

export function generateSixDigitCode(): string {
  return String(crypto.randomInt(100000, 1000000));
}

export function isSixDigitCode(value: unknown): value is string {
  return typeof value === 'string' && /^\d{6}$/.test(value);
}

async function isPublicIdFree(candidate: string): Promise<boolean> {
  const [userHit, patientHit] = await Promise.all([
    db.select({ id: users.id }).from(users).where(eq(users.publicId, candidate)).limit(1),
    db.select({ id: patients.id }).from(patients).where(eq(patients.publicId, candidate)).limit(1)
  ]);
  return !userHit[0] && !patientHit[0];
}

/** Allocates a globally unique six-digit code across users and patients. */
export async function allocateUniquePublicId(_owner: PublicIdOwner): Promise<string> {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const candidate = generateSixDigitCode();
    if (await isPublicIdFree(candidate)) return candidate;
  }
  throw new Error('Unable to allocate a unique six-digit public ID.');
}

/** Reuses a valid client-supplied code when free, otherwise allocates one. */
export async function resolvePublicId(
  owner: PublicIdOwner,
  requested?: unknown
): Promise<string> {
  if (isSixDigitCode(requested) && (await isPublicIdFree(requested))) return requested;
  return allocateUniquePublicId(owner);
}

/**
 * Allocates a code shared by a patient record and its portal login, checking
 * both tables so the same six digits never identify two different people.
 */
export async function resolvePatientPortalId(requested?: unknown): Promise<string> {
  const isFree = async (candidate: string): Promise<boolean> => {
    const [userHit, patientHit] = await Promise.all([
      db.select({ id: users.id }).from(users).where(eq(users.publicId, candidate)).limit(1),
      db.select({ id: patients.id }).from(patients).where(eq(patients.publicId, candidate)).limit(1)
    ]);
    return !userHit[0] && !patientHit[0];
  };

  if (isSixDigitCode(requested) && (await isFree(requested))) return requested;
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const candidate = generateSixDigitCode();
    if (await isFree(candidate)) return candidate;
  }
  throw new Error('Unable to allocate a unique patient portal ID.');
}

export function generateTemporaryPassword(): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const digits = '23456789';
  const symbols = '!@#$%&*';
  const pick = (chars: string, count: number) =>
    Array.from({ length: count }, () => chars[crypto.randomInt(0, chars.length)]).join('');
  return `Fmd${pick(symbols, 1)}${pick(upper, 2)}${pick(lower, 4)}${pick(digits, 3)}${pick(lower, 2)}`;
}

/** Idempotently assigns six-digit IDs to records created before this feature. */
export async function backfillPublicIds(): Promise<void> {
  const missingUsers = await db
    .select({ id: users.id })
    .from(users)
    .where(isNull(users.publicId));
  for (const row of missingUsers) {
    const publicId = await allocateUniquePublicId('user');
    await db.update(users).set({ publicId }).where(eq(users.id, row.id));
  }

  const missingPatients = await db
    .select({ id: patients.id })
    .from(patients)
    .where(isNull(patients.publicId));
  for (const row of missingPatients) {
    const publicId = await allocateUniquePublicId('patient');
    await db.update(patients).set({ publicId }).where(eq(patients.id, row.id));
  }
}
