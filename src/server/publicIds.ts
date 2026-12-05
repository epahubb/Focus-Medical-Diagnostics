import crypto from 'node:crypto';
import { eq, isNull } from 'drizzle-orm';
import { adminDb as db } from '../db/index.ts';
import { patients, users } from '../db/schema.ts';

export type PublicIdOwner = 'user' | 'patient';
export type PublicIdLength = 3 | 4 | 6;

/**
 * Referring clinicians receive 3-digit IDs, other staff 4-digit IDs, and
 * patients 6-digit IDs. The different lengths also make login-by-ID
 * unambiguous.
 */
export function requiredPublicIdLength(role: string): PublicIdLength {
  if (role === 'patient') return 6;
  if (role === 'physician') return 3;
  return 4;
}

export function generateNumericCode(length: PublicIdLength): string {
  const min = 10 ** (length - 1);
  const max = 10 ** length;
  return String(crypto.randomInt(min, max));
}

export function isPublicIdForRole(value: unknown, role: string): value is string {
  if (typeof value !== 'string') return false;
  return new RegExp(`^\\d{${requiredPublicIdLength(role)}}$`).test(value);
}

async function isUserIdFree(candidate: string): Promise<boolean> {
  const existing = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.publicId, candidate))
    .limit(1);
  return !existing[0];
}

async function isPatientIdFree(candidate: string): Promise<boolean> {
  const [userHit, patientHit] = await Promise.all([
    db.select({ id: users.id }).from(users).where(eq(users.publicId, candidate)).limit(1),
    db.select({ id: patients.id }).from(patients).where(eq(patients.publicId, candidate)).limit(1)
  ]);
  return !userHit[0] && !patientHit[0];
}

export async function allocateUserPublicId(role: string): Promise<string> {
  const length = requiredPublicIdLength(role);
  for (let attempt = 0; attempt < 200; attempt += 1) {
    const candidate = generateNumericCode(length);
    if (await isUserIdFree(candidate)) return candidate;
  }
  throw new Error(`Unable to allocate a unique ${length}-digit staff ID.`);
}

/** Reuses a valid role-length code when free, otherwise allocates one. */
export async function resolveUserPublicId(
  role: string,
  requested?: unknown
): Promise<string> {
  if (isPublicIdForRole(requested, role) && (await isUserIdFree(requested))) {
    return requested;
  }
  return allocateUserPublicId(role);
}

/** Backwards-compatible helper for callers that only have an owner kind. */
export async function allocateUniquePublicId(owner: PublicIdOwner): Promise<string> {
  return allocateUserPublicId(owner === 'patient' ? 'patient' : 'receptionist');
}

/** Reuses a valid client-supplied code when free, otherwise allocates one. */
export async function resolvePublicId(
  owner: PublicIdOwner,
  requested?: unknown
): Promise<string> {
  return resolveUserPublicId(owner === 'patient' ? 'patient' : 'receptionist', requested);
}

/**
 * Allocates a six-digit code shared by a patient record and its portal login,
 * checking both tables so the same digits never identify two different people.
 */
export async function resolvePatientPortalId(requested?: unknown): Promise<string> {
  if (
    typeof requested === 'string' &&
    /^\d{6}$/.test(requested) &&
    (await isPatientIdFree(requested))
  ) {
    return requested;
  }
  for (let attempt = 0; attempt < 200; attempt += 1) {
    const candidate = generateNumericCode(6);
    if (await isPatientIdFree(candidate)) return candidate;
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

/**
 * Idempotently assigns role-appropriate IDs to records created before this
 * feature. Patient portal accounts always share their patient's six-digit ID.
 */
export async function backfillPublicIds(): Promise<void> {
  const patientRows = await db.select().from(patients);
  const userRows = await db.select().from(users);
  const takenPatientIds = new Set<string>();
  const patientPublicIdById = new Map<string, string>();

  for (const patient of patientRows) {
    let publicId = patient.publicId;
    if (!publicId || !/^\d{6}$/.test(publicId) || takenPatientIds.has(publicId)) {
      publicId = await resolvePatientPortalId();
    }
    takenPatientIds.add(publicId);
    patientPublicIdById.set(patient.id, publicId);
    if (patient.publicId !== publicId) {
      await db.update(patients).set({ publicId }).where(eq(patients.id, patient.id));
    }
  }

  const takenUserIds = new Set<string>();
  for (const user of userRows) {
    const linkedPatientPublicId = user.patientId
      ? patientPublicIdById.get(user.patientId)
      : undefined;
    if (linkedPatientPublicId) {
      takenUserIds.add(linkedPatientPublicId);
      if (user.publicId !== linkedPatientPublicId) {
        await db.update(users).set({ publicId: linkedPatientPublicId }).where(eq(users.id, user.id));
      }
      continue;
    }

    const length = requiredPublicIdLength(user.role);
    const valid =
      typeof user.publicId === 'string' &&
      new RegExp(`^\\d{${length}}$`).test(user.publicId) &&
      !takenUserIds.has(user.publicId) &&
      !takenPatientIds.has(user.publicId);
    let publicId = valid ? (user.publicId as string) : generateNumericCode(length);

    if (!valid) {
      let attempts = 0;
      while (
        (takenUserIds.has(publicId) || takenPatientIds.has(publicId)) &&
        attempts < 200
      ) {
        publicId = generateNumericCode(length);
        attempts += 1;
      }
    }

    takenUserIds.add(publicId);
    if (user.publicId !== publicId) {
      await db.update(users).set({ publicId }).where(eq(users.id, user.id));
    }
  }
}
