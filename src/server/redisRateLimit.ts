import { createClient, type RedisClientType } from 'redis';
import { config } from './config.ts';
import { RateLimiter, logEvent, sha256Hex } from './security.ts';

/**
 * Distributed fixed-window rate limiter with lockout.
 *
 * Redis is the authoritative store when configured. Keys are hashed so raw
 * emails/IP addresses are not retained in Redis. Sensitive scopes fail closed
 * if Redis is unavailable; low-risk scopes can use the local in-memory fallback.
 */

type FailMode = 'closed' | 'memory' | 'open';

interface LimiterOptions {
  scope: string;
  max: number;
  windowMs: number;
  lockoutMs: number;
  failMode: FailMode;
}

const CONSUME_SCRIPT = `
local lockKey = KEYS[1] .. ':lock'
local lockTtl = redis.call('PTTL', lockKey)
if lockTtl > 0 then
  return {0, lockTtl, 0}
end
local current = redis.call('INCR', KEYS[1])
if current == 1 then
  redis.call('PEXPIRE', KEYS[1], ARGV[1])
end
local ttl = redis.call('PTTL', KEYS[1])
if ttl < 0 then
  redis.call('PEXPIRE', KEYS[1], ARGV[1])
  ttl = tonumber(ARGV[1])
end
if current > tonumber(ARGV[2]) then
  redis.call('SET', lockKey, '1', 'PX', ARGV[3], 'NX')
  local lockRemaining = redis.call('PTTL', lockKey)
  return {0, ttl, 0}
end
return {1, ttl, tonumber(ARGV[2]) - current}
`;

let client: RedisClientType | null = null;
let connectPromise: Promise<RedisClientType | null> | null = null;

function redisEnabled(): boolean {
  return Boolean(config.redis.url);
}

async function getRedis(): Promise<RedisClientType | null> {
  if (!redisEnabled()) return null;
  if (client?.isReady) return client;
  if (connectPromise) return connectPromise;
  connectPromise = (async () => {
    try {
      client = createClient({
        url: config.redis.url,
        socket: {
          connectTimeout: 3000,
          reconnectStrategy: (retries) => Math.min(1000 * 2 ** retries, 10_000)
        }
      });
      client.on('error', (err) => {
        logEvent('error', 'redis.client_error', { message: err.message });
      });
      await client.connect();
      logEvent('info', 'redis.connected', {});
      return client;
    } catch (err) {
      logEvent('error', 'redis.connect_failed', {
        message: err instanceof Error ? err.message : 'unknown'
      });
      client = null;
      return null;
    } finally {
      connectPromise = null;
    }
  })();
  return connectPromise;
}

export async function redisHealth(): Promise<{ configured: boolean; ok: boolean; latencyMs: number }> {
  if (!redisEnabled()) return { configured: false, ok: false, latencyMs: 0 };
  const started = Date.now();
  try {
    const c = await getRedis();
    if (!c) return { configured: true, ok: false, latencyMs: Date.now() - started };
    const pong = await c.ping();
    return { configured: true, ok: pong === 'PONG', latencyMs: Date.now() - started };
  } catch {
    return { configured: true, ok: false, latencyMs: Date.now() - started };
  }
}

export interface RateLimitDecision {
  allowed: boolean;
  retryAfterSeconds: number;
  remaining?: number;
  backend: 'redis' | 'memory' | 'unavailable';
}

export class DistributedRateLimiter {
  private local: RateLimiter;

  constructor(private readonly options: LimiterOptions) {
    this.local = new RateLimiter({
      name: options.scope,
      windowMs: options.windowMs,
      max: options.max,
      lockoutMs: options.lockoutMs
    });
  }

  private key(rawKey: string): string {
    return `${config.redis.prefix}:ratelimit:${this.options.scope}:${sha256Hex(rawKey)}`;
  }

  async consume(rawKey: string): Promise<RateLimitDecision> {
    const c = await getRedis();
    if (!c) {
      if (redisEnabled() && this.options.failMode === 'closed') {
        return { allowed: false, retryAfterSeconds: 30, backend: 'unavailable' };
      }
      if (this.options.failMode === 'open') {
        return { allowed: true, retryAfterSeconds: 0, backend: 'unavailable' };
      }
      const blocked = this.local.check(rawKey);
      if (blocked) {
        return { allowed: false, retryAfterSeconds: blocked.retryAfterSeconds, backend: 'memory' };
      }
      const failure = this.local.registerFailure(rawKey);
      return {
        allowed: failure.remaining > 0 || failure.retryAfterSeconds > 0,
        retryAfterSeconds: failure.retryAfterSeconds,
        remaining: failure.remaining,
        backend: 'memory'
      };
    }

    try {
      const result = (await c.eval(CONSUME_SCRIPT, {
        keys: [this.key(rawKey)],
        arguments: [
          String(this.options.windowMs),
          String(this.options.max),
          String(this.options.lockoutMs)
        ]
      })) as [number, number, number];
      const [allowed, ttlMs, remaining] = result;
      return {
        allowed: allowed === 1,
        retryAfterSeconds: allowed === 1 ? 0 : Math.max(1, Math.ceil(Number(ttlMs) / 1000)),
        remaining: Number(remaining),
        backend: 'redis'
      };
    } catch (err) {
      logEvent('error', 'redis.ratelimit_failed', {
        scope: this.options.scope,
        message: err instanceof Error ? err.message : 'unknown'
      });
      if (this.options.failMode === 'closed') {
        return { allowed: false, retryAfterSeconds: 30, backend: 'unavailable' };
      }
      if (this.options.failMode === 'open') {
        return { allowed: true, retryAfterSeconds: 0, backend: 'unavailable' };
      }
      const blocked = this.local.check(rawKey);
      if (blocked) {
        return { allowed: false, retryAfterSeconds: blocked.retryAfterSeconds, backend: 'memory' };
      }
      this.local.registerFailure(rawKey);
      return { allowed: true, retryAfterSeconds: 0, backend: 'memory' };
    }
  }

  async reset(rawKey: string): Promise<void> {
    this.local.reset(rawKey);
    const c = await getRedis();
    if (!c) return;
    try {
      await c.del(this.key(rawKey));
      await c.del(`${this.key(rawKey)}:lock`);
    } catch {
      // Reset is best-effort; the TTL will expire.
    }
  }
}

const failModeFor = (sensitive: boolean): FailMode =>
  sensitive ? config.redis.failMode : config.redis.lowRiskFailMode;

export const limiterScopes = {
  login: new DistributedRateLimiter({
    scope: 'login',
    max: config.login.maxAttempts * 3,
    windowMs: config.login.windowMinutes * 60_000,
    lockoutMs: config.login.lockoutMinutes * 60_000,
    failMode: failModeFor(true)
  }),
  verification: new DistributedRateLimiter({
    scope: 'report-verify',
    max: 20,
    windowMs: 10 * 60_000,
    lockoutMs: 10 * 60_000,
    failMode: failModeFor(true)
  }),
  otpRequest: new DistributedRateLimiter({
    scope: 'otp-request',
    max: 5,
    windowMs: 15 * 60_000,
    lockoutMs: 15 * 60_000,
    failMode: failModeFor(true)
  }),
  otpVerify: new DistributedRateLimiter({
    scope: 'otp-verify',
    max: 10,
    windowMs: 10 * 60_000,
    lockoutMs: 10 * 60_000,
    failMode: failModeFor(true)
  }),
  publicForm: new DistributedRateLimiter({
    scope: 'public-form',
    max: 10,
    windowMs: 60 * 60_000,
    lockoutMs: 30 * 60_000,
    failMode: failModeFor(true)
  }),
  payment: new DistributedRateLimiter({
    scope: 'payment',
    max: 30,
    windowMs: 10 * 60_000,
    lockoutMs: 10 * 60_000,
    failMode: failModeFor(true)
  }),
  upload: new DistributedRateLimiter({
    scope: 'upload',
    max: 30,
    windowMs: 15 * 60_000,
    lockoutMs: 15 * 60_000,
    failMode: failModeFor(true)
  }),
  admin: new DistributedRateLimiter({
    scope: 'admin',
    max: 120,
    windowMs: 60_000,
    lockoutMs: 60_000,
    failMode: failModeFor(true)
  }),
  api: new DistributedRateLimiter({
    scope: 'api',
    max: 600,
    windowMs: 60_000,
    lockoutMs: 60_000,
    failMode: failModeFor(false)
  })
};

export async function closeRedis(): Promise<void> {
  if (client?.isOpen) {
    try {
      await client.quit();
    } catch {
      // ignore
    }
  }
  client = null;
}
