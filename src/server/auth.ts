import crypto from 'node:crypto';
import type { Request, Response } from 'express';
import { eq, lt } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { sessions, tenants, users } from '../db/schema.ts';
import type { ImpersonatedByInfo, User, UserRole } from '../types/index.ts';
import { config } from './config.ts';
import { sha256Hex } from './security.ts';
import { updateRequestContext } from './requestContext.ts';
import { isProtectedFromImpersonation } from '../utils/impersonation.ts';

export const SESSION_COOKIE_NAME = config.cookie.name;

/* ------------------------------------------------------------------ */
/* Scrypt password hashing (memory-hard, versioned, upgradable)        */
/* ------------------------------------------------------------------ */

// OWASP-recommended scrypt parameters (minimum 2^15, r=8, p=1).
// Stored format: scrypt$1$N$r$p$saltBase64$hashBase64
const SCRYPT_N = 32768;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const SCRYPT_KEYLEN = 64;
const SCRYPT_MAXMEM = 128 * 1024 * 1024;

function scryptDerive(password: string, salt: Buffer, N: number, r: number, p: number): Buffer {
  return crypto.scryptSync(password.normalize('NFKC'), salt, SCRYPT_KEYLEN, {
    N,
    r,
    p,
    maxmem: SCRYPT_MAXMEM
  });
}

export function hashPassword(password: string): string {
  if (typeof password !== 'string' || password.length === 0) {
    throw new Error('Password must be a non-empty string.');
  }
  const salt = crypto.randomBytes(16);
  const derived = scryptDerive(password, salt, SCRYPT_N, SCRYPT_R, SCRYPT_P);
  return [
    'scrypt',
    '1',
    String(SCRYPT_N),
    String(SCRYPT_R),
    String(SCRYPT_P),
    salt.toString('base64'),
    derived.toString('base64')
  ].join('$');
}

interface ParsedHash {
  scheme: 'scrypt-v1' | 'legacy';
  N?: number;
  r?: number;
  p?: number;
  salt: Buffer | string;
  expected: Buffer;
}

function parseStoredHash(storedHash: string): ParsedHash | null {
  if (!storedHash || storedHash === '__UNCLAIMED_FIRST_RUN__') return null;

  if (storedHash.startsWith('scrypt$')) {
    const parts = storedHash.split('$');
    if (parts.length !== 7) return null;
    const [, version, nRaw, rRaw, pRaw, saltB64, hashB64] = parts;
    if (version !== '1') return null;
    const N = Number(nRaw);
    const r = Number(rRaw);
    const p = Number(pRaw);
    if (![N, r, p].every((v) => Number.isInteger(v) && v > 0)) return null;
    // Reject absurd parameters to avoid DoS through crafted hashes.
    if (N > 1 << 20 || r > 32 || p > 4) return null;
    try {
      return {
        scheme: 'scrypt-v1',
        N,
        r,
        p,
        salt: Buffer.from(saltB64, 'base64'),
        expected: Buffer.from(hashB64, 'base64')
      };
    } catch {
      return null;
    }
  }

  // Legacy format produced by the original implementation: saltHex:keyHex
  const parts = storedHash.split(':');
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
  try {
    return {
      scheme: 'legacy',
      // The legacy implementation passed the hex salt string directly to
      // scrypt (not its decoded bytes), so verification must do the same.
      salt: parts[0],
      expected: Buffer.from(parts[1], 'hex')
    };
  } catch {
    return null;
  }
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parsed = parseStoredHash(storedHash);
  if (!parsed || typeof password !== 'string' || password.length === 0) return false;
  try {
    const derived =
      parsed.scheme === 'scrypt-v1'
        ? scryptDerive(password, parsed.salt as Buffer, parsed.N!, parsed.r!, parsed.p!)
        : crypto.scryptSync(password.normalize('NFKC'), parsed.salt as string, 64, {
            N: 16384,
            r: 8,
            p: 1,
            maxmem: SCRYPT_MAXMEM
          });
    if (derived.length !== parsed.expected.length) return false;
    return crypto.timingSafeEqual(derived, parsed.expected);
  } catch {
    return false;
  }
}

/** True when the stored hash uses legacy/weaker parameters and should be upgraded. */
export function passwordHashNeedsUpgrade(storedHash: string): boolean {
  const parsed = parseStoredHash(storedHash);
  if (!parsed) return true;
  if (parsed.scheme === 'legacy') return true;
  return parsed.N !== SCRYPT_N || parsed.r !== SCRYPT_R || parsed.p !== SCRYPT_P;
}

/* ------------------------------------------------------------------ */
/* Session tokens                                                     */
/* ------------------------------------------------------------------ */

export function hashSessionToken(rawToken: string): string {
  return sha256Hex(rawToken);
}

export function extractClientIp(req: Request): string {
  const xff = req.headers['x-forwarded-for'];
  const firstHop = Array.isArray(xff)
    ? xff[0]
    : typeof xff === 'string'
      ? xff.split(',')[0]
      : '';
  const raw = (firstHop || req.ip || req.socket?.remoteAddress || '').trim();
  return raw.replace(/^::ffff:/i, '');
}

function ipv4ToInt(ip: string): number | null {
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  let num = 0;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const oct = Number(part);
    if (oct < 0 || oct > 255) return null;
    num = (num << 8) + oct;
  }
  return num >>> 0;
}

export function isClientIpAllowedForTenant(req: Request, ipAllowlist?: string | null): boolean {
  if (!ipAllowlist || !ipAllowlist.trim()) return true;
  const entries = ipAllowlist
    .split(/[\s,;]+/)
    .map((e) => e.trim())
    .filter(Boolean);
  if (entries.length === 0) return true;

  const clientIp = extractClientIp(req);
  if (!clientIp) return false;

  const clientInt = ipv4ToInt(clientIp);
  for (const entry of entries) {
    const cleanEntry = entry.replace(/^::ffff:/i, '');
    if (cleanEntry === '*' || cleanEntry === clientIp) return true;
    if (cleanEntry.includes('/') && clientInt !== null) {
      const [netStr, prefixStr] = cleanEntry.split('/');
      const netInt = ipv4ToInt(netStr);
      const prefix = Number(prefixStr);
      if (netInt !== null && Number.isInteger(prefix) && prefix >= 0 && prefix <= 32) {
        const mask = prefix === 0 ? 0 : (~((1 << (32 - prefix)) - 1)) >>> 0;
        if ((clientInt & mask) === (netInt & mask)) return true;
      }
    }
  }
  return false;
}

export interface AuthenticatedSessionContext {
  user: User;
  impersonatedBy: ImpersonatedByInfo | null;
  tokenHash: string;
  sessionIdleExpiresAt: string;
  sessionAbsoluteExpiresAt: string;
  mfaVerifiedAt: string | null;
}

type UserRow = typeof users.$inferSelect;

export function sanitizeUserRow(row: Partial<UserRow> & { id: string }): User {
  return {
    id: row.id,
    publicId: row.publicId ?? undefined,
    tenantId: row.tenantId as string,
    branchId: row.branchId as string,
    name: row.name as string,
    email: row.email as string,
    role: row.role as UserRole,
    designation: row.designation as string,
    licenseNumber: row.licenseNumber ?? undefined,
    avatarColor: row.avatarColor || 'bg-teal-600',
    status: (row.status as 'active' | 'suspended' | 'deleted') || 'active',
    patientId: row.patientId ?? undefined,
    lastLoginAt: row.lastLoginAt ?? undefined,
    phone: row.phone ?? undefined,
    dateOfBirth: row.dateOfBirth ?? undefined,
    age: row.age ?? undefined,
    ageVerifiedAt: row.ageVerifiedAt ?? undefined,
    specialty: row.specialty ?? undefined,
    institution: row.institution ?? undefined,
    payoutNetwork: row.payoutNetwork ?? undefined,
    payoutAccount: row.payoutAccount ?? undefined,
    bio: row.bio ?? undefined,
    signatureDataUrl: row.signatureDataUrl ?? undefined,
    invitedFacilityOnly: Boolean(row.invitedFacilityOnly),
    mfaEnabled: Boolean(row.mfaEnabled),
    emailVerified: Boolean(row.emailVerifiedAt),
    phoneVerified: Boolean(row.phoneVerifiedAt)
  };
}

export function parseCookies(req: Request): Record<string, string> {
  const raw = req.headers.cookie;
  if (!raw) return {};
  const map: Record<string, string> = {};
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        map[key] = decodeURIComponent(val);
      } catch {
        map[key] = val;
      }
    }
  }
  return map;
}

export function extractSessionToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.toLowerCase().startsWith('bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token.length >= 32) return token;
  }
  const cookies = parseCookies(req);
  const cookieToken = cookies[SESSION_COOKIE_NAME];
  if (cookieToken && cookieToken.length >= 32) return cookieToken;
  return null;
}

function cookieOptions() {
  return {
    httpOnly: true,
    secure: config.cookie.secure,
    sameSite: config.cookie.sameSite,
    ...(config.cookie.domain ? { domain: config.cookie.domain } : {}),
    ...(config.cookie.partition && config.cookie.sameSite === 'none' ? { partitioned: true } : {}),
    path: '/'
  } as const;
}

export function setSessionCookie(res: Response, rawToken: string) {
  // The browser cookie may live for the absolute session window; the server
  // enforces the shorter sliding idle timeout on every request.
  res.cookie(SESSION_COOKIE_NAME, rawToken, {
    ...cookieOptions(),
    maxAge: config.session.absoluteMinutes * 60 * 1000
  });
}

export function clearSessionCookie(res: Response) {
  res.clearCookie(SESSION_COOKIE_NAME, cookieOptions());
}

export interface CreateSessionOptions {
  impersonatorUserId?: string | null;
  mfaVerifiedAt?: string | null;
  ip?: string;
  userAgent?: string;
  /** Preserve the original absolute expiry when rotating a session. */
  absoluteExpiresAt?: string;
}

export async function createDbSession(
  userId: string,
  impersonatorUserIdOrOptions?: string | null | CreateSessionOptions,
  legacyOptions?: CreateSessionOptions
): Promise<string> {
  const options: CreateSessionOptions =
    typeof impersonatorUserIdOrOptions === 'object' && impersonatorUserIdOrOptions !== null
      ? impersonatorUserIdOrOptions
      : { ...(legacyOptions || {}), impersonatorUserId: impersonatorUserIdOrOptions ?? null };

  const rawToken = crypto.randomBytes(32).toString('base64url');
  const tokenHash = hashSessionToken(rawToken);
  const now = Date.now();
  const absoluteExpiresAt =
    options.absoluteExpiresAt && new Date(options.absoluteExpiresAt).getTime() > now
      ? options.absoluteExpiresAt
      : new Date(now + config.session.absoluteMinutes * 60_000).toISOString();
  const idleExpiresAt = new Date(now + config.session.idleMinutes * 60_000).toISOString();

  await db.insert(sessions).values({
    tokenHash,
    userId,
    impersonatorUserId: options.impersonatorUserId || null,
    expiresAt: idleExpiresAt,
    absoluteExpiresAt,
    lastSeenAt: new Date(now).toISOString(),
    mfaVerifiedAt: options.mfaVerifiedAt || null,
    ipHash: options.ip ? sha256Hex(options.ip) : null,
    userAgent: options.userAgent ? options.userAgent.slice(0, 300) : null,
    createdAt: new Date(now).toISOString()
  });

  return rawToken;
}

export async function revokeSession(tokenHash: string): Promise<void> {
  await db.delete(sessions).where(eq(sessions.tokenHash, tokenHash));
}

export async function revokeAllSessionsForUser(userId: string, exceptTokenHash?: string): Promise<number> {
  const rows = await db.select({ tokenHash: sessions.tokenHash }).from(sessions).where(eq(sessions.userId, userId));
  let revoked = 0;
  for (const row of rows) {
    if (exceptTokenHash && row.tokenHash === exceptTokenHash) continue;
    await db.delete(sessions).where(eq(sessions.tokenHash, row.tokenHash));
    revoked += 1;
  }
  return revoked;
}

export async function getAuthenticatedSessionContext(
  req: Request
): Promise<AuthenticatedSessionContext | null> {
  const rawToken = extractSessionToken(req);
  if (!rawToken) return null;

  const tokenHash = hashSessionToken(rawToken);
  const rows = await db
    .select({ session: sessions, user: users })
    .from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .where(eq(sessions.tokenHash, tokenHash))
    .limit(1);

  const match = rows[0];
  if (!match) return null;

  const now = Date.now();
  const idleExpires = new Date(match.session.expiresAt).getTime();
  const absoluteExpires = new Date(
    match.session.absoluteExpiresAt || match.session.expiresAt
  ).getTime();

  if (
    Number.isNaN(idleExpires) ||
    Number.isNaN(absoluteExpires) ||
    idleExpires <= now ||
    absoluteExpires <= now
  ) {
    await db.delete(sessions).where(eq(sessions.tokenHash, tokenHash));
    return null;
  }

  if (match.user.status === 'suspended' || match.user.status === 'deleted') {
    await db.delete(sessions).where(eq(sessions.tokenHash, tokenHash));
    return null;
  }

  // An impersonated session must never act as the Platform Super Administrator.
  // This also covers a target who is promoted after the impersonation began.
  if (match.session.impersonatorUserId && isProtectedFromImpersonation(match.user)) {
    await db.delete(sessions).where(eq(sessions.tokenHash, tokenHash));
    return null;
  }

  if (match.user.role !== 'super_admin') {
    const tRows = await db.select().from(tenants).where(eq(tenants.id, match.user.tenantId)).limit(1);
    const tenantRow = tRows[0];
    if (!tenantRow || tenantRow.status !== 'active') {
      return null;
    }
    if (!isClientIpAllowedForTenant(req, tenantRow.ipAllowlist)) {
      return null;
    }
  }

  // Sliding idle expiry, throttled to avoid a write on every request.
  const lastSeen = match.session.lastSeenAt ? new Date(match.session.lastSeenAt).getTime() : 0;
  if (now - lastSeen > 60_000) {
    const nextIdle = new Date(
      Math.min(now + config.session.idleMinutes * 60_000, absoluteExpires)
    ).toISOString();
    await db
      .update(sessions)
      .set({ lastSeenAt: new Date(now).toISOString(), expiresAt: nextIdle })
      .where(eq(sessions.tokenHash, tokenHash));
  }

  let impersonatedBy: ImpersonatedByInfo | null = null;
  if (match.session.impersonatorUserId) {
    const impRows = await db
      .select()
      .from(users)
      .where(eq(users.id, match.session.impersonatorUserId))
      .limit(1);
    const imp = impRows[0];
    if (imp && imp.status !== 'suspended') {
      impersonatedBy = {
        id: imp.id,
        name: imp.name,
        email: imp.email,
        role: imp.role as UserRole,
        tenantId: imp.tenantId
      };
    }
  }

  updateRequestContext({
    userId: match.user.id,
    tenantId: match.user.tenantId,
    ip: extractClientIp(req)
  });
  const { setAuthenticatedRlsContext } = await import('./rls.ts');
  await setAuthenticatedRlsContext({
    tenantId: match.user.tenantId,
    userId: match.user.id,
    role: match.user.role,
    branchId: match.user.branchId,
    patientId: match.user.patientId || undefined
  });

  return {
    user: sanitizeUserRow(match.user),
    impersonatedBy,
    tokenHash,
    sessionIdleExpiresAt: match.session.expiresAt,
    sessionAbsoluteExpiresAt: match.session.absoluteExpiresAt || match.session.expiresAt,
    mfaVerifiedAt: match.session.mfaVerifiedAt || null
  };
}

export async function getAuthenticatedUserFromRequest(req: Request): Promise<User | null> {
  const ctx = await getAuthenticatedSessionContext(req);
  return ctx ? ctx.user : null;
}

/**
 * Rotates the session token when it is older than the configured interval.
 * Returns true when a new cookie was issued.
 */
export async function rotateSessionIfDue(
  req: Request,
  res: Response,
  ctx: AuthenticatedSessionContext,
  force = false
): Promise<boolean> {
  const rows = await db
    .select()
    .from(sessions)
    .where(eq(sessions.tokenHash, ctx.tokenHash))
    .limit(1);
  const session = rows[0];
  if (!session) return false;
  const ageMs = Date.now() - new Date(session.createdAt).getTime();
  if (!force && ageMs < config.session.rotateAfterMinutes * 60_000) return false;

  const userRows = await db.select().from(users).where(eq(users.id, session.userId)).limit(1);
  if (!userRows[0]) return false;

  const newToken = await createDbSession(session.userId, {
    impersonatorUserId: session.impersonatorUserId,
    mfaVerifiedAt: session.mfaVerifiedAt,
    ip: extractClientIp(req),
    userAgent: req.header('user-agent') || undefined,
    absoluteExpiresAt: session.absoluteExpiresAt || session.expiresAt
  });
  await db.delete(sessions).where(eq(sessions.tokenHash, ctx.tokenHash));
  setSessionCookie(res, newToken);
  return true;
}

export async function markSessionMfaVerified(tokenHash: string): Promise<void> {
  await db
    .update(sessions)
    .set({ mfaVerifiedAt: new Date().toISOString() })
    .where(eq(sessions.tokenHash, tokenHash));
}

export async function purgeExpiredSessions(): Promise<void> {
  const nowIso = new Date().toISOString();
  await db.delete(sessions).where(lt(sessions.expiresAt, nowIso));
}

export async function countActiveSessionsForUser(userId: string): Promise<number> {
  const rows = await db.select({ tokenHash: sessions.tokenHash }).from(sessions).where(eq(sessions.userId, userId));
  return rows.length;
}
