import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { getRequestContext } from './requestContext.ts';

/* ------------------------------------------------------------------ */
/* Identifiers & constant-time helpers                                 */
/* ------------------------------------------------------------------ */

export function timingSafeStringEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a, 'utf8');
  const bb = Buffer.from(b, 'utf8');
  if (ab.length !== bb.length) {
    // Still perform a comparison to reduce timing signal.
    crypto.timingSafeEqual(ab, ab);
    return false;
  }
  return crypto.timingSafeEqual(ab, bb);
}

export function randomToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString('base64url');
}

/** Crockford base32, unambiguous, high entropy, human transcribable. */
const BASE32_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
export function randomBase32(bytes = 16): string {
  const buf = crypto.randomBytes(bytes);
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  return out;
}

export function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

/* ------------------------------------------------------------------ */
/* Password policy                                                    */
/* ------------------------------------------------------------------ */

const COMMON_PASSWORDS = new Set(
  [
    'password', 'password1', 'password123', 'passw0rd', 'p@ssw0rd', 'qwerty123',
    '12345678', '123456789', '1234567890', 'letmein', 'welcome', 'welcome1',
    'admin123', 'administrator', 'teapcare', 'teapcare123', 'changeme', 'iloveyou',
    'football', 'monkey123', 'dragon123', 'abc12345', 'qwertyuiop', 'superadmin'
  ].map((p) => p.toLowerCase())
);

export interface PasswordPolicyContext {
  email?: string;
  name?: string;
}

/**
 * Returns a human-readable problem, or null when the password is acceptable.
 * Policy: >=12 chars, upper, lower, digit, symbol, not a common password, and
 * not trivially derived from the account identifier.
 */
export function passwordPolicyError(password: string, ctx: PasswordPolicyContext = {}): string | null {
  if (typeof password !== 'string' || password.length < 12) {
    return 'Password must be at least 12 characters long.';
  }
  if (password.length > 256) return 'Password is too long (maximum 256 characters).';
  if (!/[a-z]/.test(password)) return 'Password must include a lowercase letter.';
  if (!/[A-Z]/.test(password)) return 'Password must include an uppercase letter.';
  if (!/[0-9]/.test(password)) return 'Password must include a number.';
  if (!/[^A-Za-z0-9]/.test(password)) return 'Password must include a symbol.';
  const simplified = password.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (COMMON_PASSWORDS.has(password.toLowerCase()) || COMMON_PASSWORDS.has(simplified)) {
    return 'This password is too common. Choose another.';
  }
  if (/(.)\1{3,}/.test(password)) return 'Password must not repeat the same character four or more times.';

  const email = (ctx.email || '').toLowerCase();
  if (email) {
    const localPart = email.split('@')[0] || '';
    if (localPart.length >= 4 && password.toLowerCase().includes(localPart)) {
      return 'Password must not contain your email address.';
    }
  }
  const name = (ctx.name || '').toLowerCase().replace(/[^a-z]/g, '');
  if (name.length >= 5 && password.toLowerCase().replace(/[^a-z]/g, '').includes(name)) {
    return 'Password must not contain your name.';
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* Fixed-window rate limiting                                         */
/* ------------------------------------------------------------------ */

interface Bucket {
  count: number;
  resetAt: number;
  lockedUntil?: number;
}

export class RateLimiter {
  private buckets = new Map<string, Bucket>();
  private lastSweep = Date.now();

  constructor(
    private readonly options: {
      windowMs: number;
      max: number;
      lockoutMs?: number;
      name: string;
    }
  ) {}

  private sweep(now: number) {
    if (now - this.lastSweep < 60_000) return;
    this.lastSweep = now;
    for (const [key, bucket] of this.buckets) {
      if (bucket.resetAt < now && (!bucket.lockedUntil || bucket.lockedUntil < now)) {
        this.buckets.delete(key);
      }
    }
  }

  /** Returns null when allowed, or a retry-after in seconds when blocked. */
  check(key: string): { retryAfterSeconds: number } | null {
    const now = Date.now();
    this.sweep(now);
    const bucket = this.buckets.get(key);
    if (!bucket) return null;
    if (bucket.lockedUntil && bucket.lockedUntil > now) {
      return { retryAfterSeconds: Math.max(1, Math.ceil((bucket.lockedUntil - now) / 1000)) };
    }
    if (bucket.resetAt > now && bucket.count >= this.options.max) {
      return { retryAfterSeconds: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)) };
    }
    return null;
  }

  /** Records a failure. Returns retry-after when the identifier is now locked. */
  registerFailure(key: string): { retryAfterSeconds: number; remaining: number } {
    const now = Date.now();
    let bucket = this.buckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      bucket = { count: 0, resetAt: now + this.options.windowMs };
      this.buckets.set(key, bucket);
    }
    bucket.count += 1;
    if (bucket.count >= this.options.max) {
      bucket.lockedUntil = now + (this.options.lockoutMs ?? this.options.windowMs);
      return { retryAfterSeconds: Math.ceil((bucket.lockedUntil - now) / 1000), remaining: 0 };
    }
    return {
      retryAfterSeconds: Math.ceil((bucket.resetAt - now) / 1000),
      remaining: Math.max(0, this.options.max - bucket.count)
    };
  }

  reset(key: string): void {
    this.buckets.delete(key);
  }

  get name(): string {
    return this.options.name;
  }
}

export function clientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  const first = Array.isArray(forwarded) ? forwarded[0] : typeof forwarded === 'string' ? forwarded.split(',')[0] : '';
  const raw = (first || req.ip || req.socket?.remoteAddress || '').trim();
  return raw.replace(/^::ffff:/i, '') || 'unknown';
}

/** Express middleware factory. */
export function rateLimitMiddleware(limiter: RateLimiter, keyPrefix = '') {
  return (req: Request, res: Response, next: NextFunction) => {
    const key = `${keyPrefix}:${clientIp(req)}:${req.path}`;
    const blocked = limiter.check(key);
    if (blocked) {
      res.setHeader('Retry-After', String(blocked.retryAfterSeconds));
      res.status(429).json({
        error: 'Too many requests. Please wait before trying again.',
        code: 'rate_limited',
        retryAfterSeconds: blocked.retryAfterSeconds
      });
      return;
    }
    limiter.registerFailure(key);
    next();
  };
}

/* ------------------------------------------------------------------ */
/* Signed, purpose-scoped short-lived tokens (OTP challenges, step-up) */
/* ------------------------------------------------------------------ */

export interface SignedTokenPayload {
  purpose: string;
  subject: string;
  [key: string]: unknown;
}

export function signPurposeToken(
  payload: SignedTokenPayload,
  secret: string,
  ttlSeconds: number
): string {
  const body = {
    ...payload,
    iat: Math.floor(Date.now() / 1000),
    exp: Math.floor(Date.now() / 1000) + Math.max(30, ttlSeconds),
    jti: randomBase32(10)
  };
  const encoded = Buffer.from(JSON.stringify(body), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyPurposeToken<T extends SignedTokenPayload>(
  token: string,
  secret: string,
  expectedPurpose: string
): T | null {
  if (typeof token !== 'string' || !token.includes('.')) return null;
  const [encoded, sig] = token.split('.');
  if (!encoded || !sig) return null;
  const expected = crypto.createHmac('sha256', secret).update(encoded).digest('base64url');
  if (!timingSafeStringEqual(sig, expected)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as T & {
      exp?: number;
      purpose?: string;
    };
    if (!parsed || parsed.purpose !== expectedPurpose) return null;
    if (typeof parsed.exp !== 'number' || parsed.exp * 1000 < Date.now()) return null;
    return parsed as T;
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------------ */
/* Structured logging with redaction                                  */
/* ------------------------------------------------------------------ */

const SENSITIVE_KEYS =
  /password|secret|token|authorization|cookie|apikey|api_key|otp|mfa_secret|mfa_recovery|mfa_code|signature|national|diagnosis|result/i;
const IP_KEYS = /^(ip|clientip|remoteaddress|sourceip|x-forwarded-for)$/i;

/**
 * Diagnostic logs must never contain a complete client or physician IP
 * address. IPv4 is reduced to its /24 network; IPv6 keeps only the /48 prefix.
 */
export function maskIpForLog(value: unknown): string {
  const raw = typeof value === 'string' ? value.trim().replace(/^::ffff:/i, '') : '';
  if (!raw) return 'unknown';
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(raw)) {
    const parts = raw.split('.');
    if (parts.every((part) => Number(part) >= 0 && Number(part) <= 255)) {
      return `${parts[0]}.${parts[1]}.${parts[2]}.0/24`;
    }
  }
  if (raw.includes(':')) {
    const groups = raw.split(':').filter(Boolean);
    if (groups.length >= 3) return `${groups.slice(0, 3).join(':')}::/48`;
    return 'ipv6-hidden';
  }
  return 'unknown';
}

export function redactForLog(value: unknown, depth = 0): unknown {
  if (depth > 4) return '[truncated]';
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') {
    return value.length > 240 ? `${value.slice(0, 240)}…` : value;
  }
  if (typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.slice(0, 20).map((v) => redactForLog(v, depth + 1));
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (SENSITIVE_KEYS.test(k)) {
      out[k] = '[redacted]';
    } else if (IP_KEYS.test(k)) {
      out[k] = maskIpForLog(v);
    } else {
      out[k] = redactForLog(v, depth + 1);
    }
  }
  return out;
}

export function logEvent(
  level: 'debug' | 'info' | 'warn' | 'error',
  event: string,
  fields: Record<string, unknown> = {}
): void {
  const ctx = getRequestContext();
  const line = JSON.stringify({
    ts: new Date().toISOString(),
    level,
    event,
    requestId: ctx?.requestId,
    userId: ctx?.userId,
    tenantId: ctx?.tenantId,
    ...(redactForLog(fields) as Record<string, unknown>)
  });
  if (level === 'error') console.error(line);
  else if (level === 'warn') console.warn(line);
  else console.log(line);
}

/* ------------------------------------------------------------------ */
/* Response helpers                                                   */
/* ------------------------------------------------------------------ */

export function sendError(
  res: Response,
  status: number,
  message: string,
  code?: string,
  extra: Record<string, unknown> = {}
): void {
  res.status(status).json({ error: message, ...(code ? { code } : {}), ...extra });
}
