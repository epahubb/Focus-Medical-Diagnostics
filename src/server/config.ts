/**
 * Centralised runtime configuration.
 *
 * Security principles:
 *  - Production fails closed: the process refuses to start when a required
 *    security control is missing or obviously placeholder.
 *  - No secret ever falls back to a predictable constant.
 *  - Development conveniences (embedded PGlite, demo seed data, sandbox
 *    payments) are impossible to enable in production without an explicit,
 *    audited opt-in that we deliberately do not provide for destructive items.
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export type AppEnvironment = 'development' | 'test' | 'staging' | 'production';

function env(name: string): string {
  return (process.env[name] ?? '').trim();
}

/**
 * Derive a purpose-specific secret from the session secret with HKDF-like
 * domain separation. This keeps keys independent without introducing a
 * predictable constant and allows existing deployments to start securely
 * before a dedicated environment variable is provisioned.
 */
function derivePurposeSecret(masterSecret: string, purpose: string): string {
  if (!masterSecret) return '';
  return crypto
    .createHmac('sha256', masterSecret)
    .update(`teapcare:${purpose}:v1`)
    .digest('base64');
}

/**
 * Development/test only: persist generated local secrets so restarts keep
 * sessions and signed documents verifiable. Never used in production.
 */
function loadDevSecrets(): { session: string; mfa: string; storage: string } {
  const file = path.resolve(process.cwd(), '.dev-secrets.json');
  try {
    if (fs.existsSync(file)) {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, string>;
      if (parsed.session && parsed.mfa && parsed.storage) {
        return { session: parsed.session, mfa: parsed.mfa, storage: parsed.storage };
      }
    }
  } catch {
    // Regenerate below.
  }
  const generated = {
    session: crypto.randomBytes(32).toString('base64'),
    mfa: crypto.randomBytes(32).toString('base64'),
    storage: crypto.randomBytes(32).toString('base64')
  };
  try {
    fs.writeFileSync(file, JSON.stringify(generated, null, 2), { mode: 0o600 });
  } catch {
    // Read-only filesystem: fall back to process-local secrets.
  }
  return generated;
}

function bool(name: string, fallback = false): boolean {
  const raw = env(name).toLowerCase();
  if (!raw) return fallback;
  return raw === '1' || raw === 'true' || raw === 'yes' || raw === 'on';
}

function int(name: string, fallback: number, min = 0, max = Number.MAX_SAFE_INTEGER): number {
  const raw = env(name);
  if (!raw) return fallback;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(parsed)));
}

function list(name: string): string[] {
  return env(name)
    .split(',')
    .map((v) => v.trim())
    .filter(Boolean);
}

const PLACEHOLDER_SECRET_PATTERNS = [
  /^changeme/i,
  /^change-me/i,
  /^secret/i,
  /^password/i,
  /^fmdghana$/i,
  /^test/i,
  /^dev/i,
  /^demo/i,
  /^example/i,
  /^your[_-]/i,
  /placeholder/i,
  /^123456/
];

export function isPlaceholderSecret(value: string | undefined): boolean {
  const v = (value ?? '').trim();
  if (!v) return true;
  if (v.length < 32) return true;
  return PLACEHOLDER_SECRET_PATTERNS.some((re) => re.test(v));
}

export interface DatabaseConfig {
  url: string;
  adminUrl: string;
  runtimeRole: string;
  sslMode: 'disable' | 'require' | 'verify-full';
  sslRejectUnauthorized: boolean;
  sslCaPath: string;
  poolMax: number;
  connectionTimeoutMs: number;
  statementTimeoutMs: number;
}

export interface AppConfig {
  env: AppEnvironment;
  isProduction: boolean;
  isTest: boolean;
  port: number;
  appUrl: string;
  /** Canonical URL used in outbound SMS, email, WhatsApp and invitation links. */
  publicUrl: string;
  trustProxy: number | boolean;
  cookie: {
    name: string;
    secure: boolean;
    sameSite: 'lax' | 'strict' | 'none';
    domain: string;
    partition: boolean;
  };
  session: {
    absoluteMinutes: number;
    idleMinutes: number;
    rotateAfterMinutes: number;
  };
  secrets: {
    session: string;
    reportSigningKey: string;
    reportSigningKeyId: string;
    mfaEncryptionKey: string;
    storageSigningKey: string;
  };
  database: DatabaseConfig;
  /** Serve prebuilt client assets instead of the Vite dev middleware. */
  serveStatic: boolean;
  allowEmbeddedDb: boolean;
  seedDemoData: boolean;
  destructiveResetEnabled: boolean;
  login: {
    maxAttempts: number;
    windowMinutes: number;
    lockoutMinutes: number;
    progressiveDelayMs: number;
  };
  mfa: {
    enforceForPrivileged: boolean;
    allowPrivilegedDisable: boolean;
    issuer: string;
    stepUpMinutes: number;
  };
  payments: {
    allowSandbox: boolean;
    webhookToleranceSeconds: number;
    apiBase: string;
  };
  redis: {
    url: string;
    prefix: string;
    failMode: 'closed' | 'memory' | 'open';
    lowRiskFailMode: 'closed' | 'memory' | 'open';
  };
  rls: {
    enforce: boolean;
  };
  siem: {
    httpUrl: string;
    authToken: string;
    otlpHttpEndpoint: string;
    serviceName: string;
    timeoutMs: number;
    enabled: boolean;
  };
  corsOrigins: string[];
  orthanc: {
    url: string;
    username: string;
    password: string;
    timeoutMs: number;
  };
  storage: {
    dir: string;
    maxFileBytes: number;
    signedUrlTtlSeconds: number;
  };
  objectStorage: {
    provider: 'local' | 'r2' | 's3';
    endpoint: string;
    region: string;
    bucket: string;
    accessKeyId: string;
    secretAccessKey: string;
    prefix: string;
    timeoutMs: number;
    configured: boolean;
    partial: boolean;
  };
  backupDir: string;
  logging: {
    level: 'debug' | 'info' | 'warn' | 'error';
  };
}

function parseDatabaseConfig(): DatabaseConfig {
  const rawUrl = env('DATABASE_URL');
  const sslModeRaw = env('PGSSL_MODE').toLowerCase();
  const sslMode: DatabaseConfig['sslMode'] =
    sslModeRaw === 'disable' || sslModeRaw === 'require' || sslModeRaw === 'verify-full'
      ? sslModeRaw
      : 'verify-full';
  let runtimeRole = env('DB_RUNTIME_ROLE');
  if (!runtimeRole && rawUrl) {
    try {
      runtimeRole = decodeURIComponent(new URL(rawUrl).username);
    } catch {
      runtimeRole = '';
    }
  }
  return {
    url: rawUrl,
    adminUrl: env('DATABASE_ADMIN_URL') || rawUrl,
    runtimeRole,
    sslMode,
    // Secure default: verify the server certificate. An operator may opt out
    // only with a loud warning for providers that cannot supply a CA chain.
    sslRejectUnauthorized: env('PGSSL_REJECT_UNAUTHORIZED').toLowerCase() !== 'false',
    sslCaPath: env('PGSSL_CA_PATH'),
    poolMax: int('PG_POOL_MAX', 20, 1, 200),
    connectionTimeoutMs: int('PG_CONNECT_TIMEOUT_MS', 5000, 1000, 60000),
    statementTimeoutMs: int('PG_STATEMENT_TIMEOUT_MS', 30000, 1000, 300000)
  };
}

function buildConfig(): AppConfig {
  const rawEnv = env('NODE_ENV').toLowerCase();
  const appEnv: AppEnvironment =
    rawEnv === 'production' || rawEnv === 'staging' || rawEnv === 'test' ? rawEnv : 'development';
  const isProduction = appEnv === 'production';
  const isTest = appEnv === 'test';
  const isStaging = appEnv === 'staging';

  const appUrl = env('APP_URL').replace(/\/+$/, '');
  const configuredPublicUrl = env('PUBLIC_APP_URL').replace(/\/+$/, '');
  const publicUrl =
    configuredPublicUrl ||
    (appUrl.includes('railway.app') ? 'https://fmdghana.com' : appUrl) ||
    'http://localhost:5173';
  const devSecrets = !isProduction && !isStaging ? loadDevSecrets() : null;
  const sessionSecret = env('SESSION_SECRET') || devSecrets?.session || '';
  // Report signing must use a dedicated key, never the session secret.
  const reportSigningKey = env('REPORT_SIGNING_KEY');
  const storageSigningKey =
    env('STORAGE_SIGNING_KEY') ||
    devSecrets?.storage ||
    derivePurposeSecret(sessionSecret, 'storage-signing-key');
  const mfaEncryptionKey =
    env('MFA_ENCRYPTION_KEY') ||
    devSecrets?.mfa ||
    derivePurposeSecret(sessionSecret, 'mfa-encryption-key');

  const corsOrigins = list('CORS_ORIGINS');
  if (appUrl && !corsOrigins.includes(appUrl)) corsOrigins.unshift(appUrl);

  const cookieSecure = bool('COOKIE_SECURE', isProduction || isStaging);
  const sameSiteRaw = env('COOKIE_SAME_SITE').toLowerCase();
  const sameSite: AppConfig['cookie']['sameSite'] =
    sameSiteRaw === 'strict' ? 'strict' : sameSiteRaw === 'none' ? 'none' : 'lax';

  const config: AppConfig = {
    env: appEnv,
    isProduction,
    isTest,
    port: int('PORT', 3000, 1, 65535),
    appUrl,
    publicUrl,
    trustProxy: env('TRUST_PROXY') === 'false' ? false : int('TRUST_PROXY', 1, 0, 10),
    cookie: {
      name: env('SESSION_COOKIE_NAME') || 'teapcare_session',
      secure: cookieSecure,
      sameSite,
      domain: env('COOKIE_DOMAIN'),
      // Partitioned cookies require SameSite=None + Secure and are only
      // needed for third-party embedding. Default off.
      partition: bool('COOKIE_PARTITIONED', false)
    },
    session: {
      absoluteMinutes: int('SESSION_ABSOLUTE_MINUTES', 12 * 60, 15, 7 * 24 * 60),
      idleMinutes: int('SESSION_IDLE_MINUTES', 30, 5, 24 * 60),
      rotateAfterMinutes: int('SESSION_ROTATE_AFTER_MINUTES', 60, 5, 24 * 60)
    },
    secrets: {
      session: sessionSecret,
      reportSigningKey,
      reportSigningKeyId: env('REPORT_SIGNING_KEY_ID') || 'k1',
      mfaEncryptionKey,
      storageSigningKey
    },
    database: parseDatabaseConfig(),
    serveStatic: isProduction || isStaging || bool('SERVE_STATIC', false),
    // Embedded PGlite is a development/test convenience only.
    allowEmbeddedDb: !isProduction && !isStaging && (isTest || bool('ALLOW_EMBEDDED_DB', true)),
    // Demo identities, clinical records and stock are never seeded unless an
    // operator explicitly opts in for an isolated non-production environment.
    seedDemoData: !isProduction && !isStaging && bool('SEED_DEMO_DATA', false),
    destructiveResetEnabled: !isProduction && !isStaging && bool('ENABLE_DESTRUCTIVE_RESET', false),
    login: {
      maxAttempts: int('LOGIN_MAX_ATTEMPTS', 5, 3, 20),
      windowMinutes: int('LOGIN_WINDOW_MINUTES', 15, 1, 1440),
      lockoutMinutes: int('LOGIN_LOCKOUT_MINUTES', 15, 1, 1440),
      progressiveDelayMs: int('LOGIN_PROGRESSIVE_DELAY_MS', 250, 0, 5000)
    },
    mfa: {
      enforceForPrivileged: bool('MFA_ENFORCE_PRIVILEGED', isProduction || isStaging),
      // Privileged administrators may remove their second factor only after
      // password + TOTP re-authentication. Set this to false to lock MFA on
      // for every privileged account regardless of user preference.
      allowPrivilegedDisable: bool('MFA_ALLOW_PRIVILEGED_DISABLE', true),
      issuer: env('MFA_ISSUER') || 'fmdghana',
      stepUpMinutes: int('MFA_STEP_UP_MINUTES', 5, 1, 30)
    },
    payments: {
      // Never allow self-approved sandbox settlement in production.
      allowSandbox: !isProduction && !isStaging && bool('PAYSTACK_ALLOW_SANDBOX', false),
      webhookToleranceSeconds: int('PAYSTACK_WEBHOOK_TOLERANCE_SECONDS', 300, 30, 3600),
      apiBase: env('PAYSTACK_API_BASE') || 'https://api.paystack.co'
    },
    redis: {
      url: env('REDIS_URL'),
      prefix: env('RATE_LIMIT_PREFIX') || 'fmdghana',
      failMode:
        env('RATE_LIMIT_FAIL_MODE').toLowerCase() === 'open'
          ? 'open'
          : env('RATE_LIMIT_FAIL_MODE').toLowerCase() === 'memory'
            ? 'memory'
            : 'closed',
      lowRiskFailMode:
        env('RATE_LIMIT_LOW_RISK_FAIL_MODE').toLowerCase() === 'closed'
          ? 'closed'
          : env('RATE_LIMIT_LOW_RISK_FAIL_MODE').toLowerCase() === 'open'
            ? 'open'
            : 'memory'
    },
    rls: {
      enforce: bool('RLS_ENFORCE', isProduction || isStaging)
    },
    siem: {
      httpUrl: env('SIEM_HTTP_URL'),
      authToken: env('SIEM_AUTH_TOKEN'),
      otlpHttpEndpoint: env('SIEM_OTLP_HTTP_ENDPOINT'),
      serviceName: env('SIEM_SERVICE_NAME') || 'fmdghana',
      timeoutMs: int('SIEM_TIMEOUT_MS', 5000, 500, 60000),
      enabled: bool('SIEM_ENABLED', Boolean(env('SIEM_HTTP_URL') || env('SIEM_OTLP_HTTP_ENDPOINT')))
    },
    corsOrigins,
    orthanc: {
      url: env('ORTHANC_URL').replace(/\/+$/, ''),
      username: env('ORTHANC_USERNAME'),
      password: env('ORTHANC_PASSWORD'),
      timeoutMs: int('ORTHANC_TIMEOUT_MS', 15000, 1000, 120000)
    },
    storage: {
      dir: env('PRIVATE_STORAGE_DIR') || './data/private-storage',
      maxFileBytes: int('MAX_UPLOAD_BYTES', 25 * 1024 * 1024, 1024, 200 * 1024 * 1024),
      signedUrlTtlSeconds: int('SIGNED_URL_TTL_SECONDS', 300, 30, 3600)
    },
    objectStorage: (() => {
      const r2AccountId = env('R2_ACCOUNT_ID');
      const r2Endpoint = env('R2_ENDPOINT') || (r2AccountId ? `https://${r2AccountId}.r2.cloudflarestorage.com` : '');
      const endpoint = (r2Endpoint || env('S3_ENDPOINT')).replace(/\/+$/, '');
      const bucket = env('R2_BUCKET') || env('S3_BUCKET');
      const accessKeyId = env('R2_ACCESS_KEY_ID') || env('S3_ACCESS_KEY_ID');
      const secretAccessKey = env('R2_SECRET_ACCESS_KEY') || env('S3_SECRET_ACCESS_KEY');
      const region = env('R2_REGION') || env('S3_REGION') || (r2Endpoint ? 'auto' : 'us-east-1');
      const prefix = (env('OBJECT_STORAGE_PREFIX') || 'fmdghana')
        .replace(/^\/+|\/+$/g, '')
        .slice(0, 80);
      const configured = Boolean(endpoint && bucket && accessKeyId && secretAccessKey);
      const partial = Boolean(endpoint || bucket || accessKeyId || secretAccessKey) && !configured;
      const provider: AppConfig['objectStorage']['provider'] = configured
        ? r2Endpoint || endpoint.includes('.r2.cloudflarestorage.com')
          ? 'r2'
          : 's3'
        : 'local';
      return {
        provider,
        endpoint,
        region,
        bucket,
        accessKeyId,
        secretAccessKey,
        prefix,
        timeoutMs: int('OBJECT_STORAGE_TIMEOUT_MS', 20_000, 1000, 120_000),
        configured,
        partial
      };
    })(),
    backupDir: env('BACKUP_DIR') || './data/backups',
    logging: {
      level: (env('LOG_LEVEL').toLowerCase() as AppConfig['logging']['level']) || 'info'
    }
  };

  return config;
}

export const config = buildConfig();

/** Configuration problems that make a production/staging deployment unsafe. */
export function configurationProblems(cfg: AppConfig = config): string[] {
  if (!cfg.isProduction && cfg.env !== 'staging') return [];

  const problems: string[] = [];

  if (!cfg.database.url) {
    problems.push('DATABASE_URL is required. Embedded PGlite is disabled outside development/test.');
  } else if (!/^postgres(ql)?:\/\//i.test(cfg.database.url)) {
    problems.push('DATABASE_URL must be a postgres:// or postgresql:// connection string.');
  }

  if (isPlaceholderSecret(cfg.secrets.session)) {
    problems.push('SESSION_SECRET must be a random value of at least 32 characters (no placeholders).');
  }
  if (isPlaceholderSecret(cfg.secrets.reportSigningKey)) {
    problems.push(
      'REPORT_SIGNING_KEY must be a dedicated random value of at least 32 characters; it must not reuse a placeholder or short value.'
    );
  }
  if (isPlaceholderSecret(cfg.secrets.mfaEncryptionKey)) {
    problems.push('MFA_ENCRYPTION_KEY must be a random value of at least 32 characters.');
  }
  if (
    isPlaceholderSecret(cfg.secrets.storageSigningKey) ||
    cfg.secrets.storageSigningKey === cfg.secrets.session ||
    cfg.secrets.storageSigningKey === cfg.secrets.reportSigningKey
  ) {
    problems.push(
      'STORAGE_SIGNING_KEY must be a dedicated random value of at least 32 characters and must not reuse the session or report signing key.'
    );
  }
  if (cfg.secrets.reportSigningKey === cfg.secrets.session) {
    problems.push('REPORT_SIGNING_KEY must not reuse SESSION_SECRET.');
  }
  if (cfg.secrets.mfaEncryptionKey === cfg.secrets.session) {
    problems.push('MFA_ENCRYPTION_KEY must not reuse SESSION_SECRET.');
  }
  if (!cfg.appUrl) {
    problems.push('APP_URL is required so canonical URLs, cookies and links are correct.');
  } else if (!/^https:\/\//i.test(cfg.appUrl)) {
    problems.push('APP_URL must use https:// in production/staging.');
  }
  if (!cfg.cookie.secure) {
    problems.push('COOKIE_SECURE must be enabled in production/staging.');
  }
  if (cfg.database.sslMode === 'disable') {
    problems.push('PGSSL_MODE=disable is not permitted in production/staging.');
  }
  if (!cfg.database.sslRejectUnauthorized && cfg.database.sslMode === 'verify-full') {
    problems.push(
      'PGSSL_REJECT_UNAUTHORIZED=false is incompatible with PGSSL_MODE=verify-full. Supply PGSSL_CA_PATH instead.'
    );
  }
  if (cfg.database.url && /[?&]sslmode=(disable|allow|prefer)(&|$)/i.test(cfg.database.url)) {
    problems.push('DATABASE_URL must not request sslmode=disable/allow/prefer in production.');
  }
  if (cfg.seedDemoData) {
    problems.push('SEED_DEMO_DATA must be disabled in production/staging.');
  }
  if (cfg.destructiveResetEnabled) {
    problems.push('ENABLE_DESTRUCTIVE_RESET must be disabled in production/staging.');
  }
  if (cfg.payments.allowSandbox) {
    problems.push('PAYSTACK_ALLOW_SANDBOX must be disabled in production/staging.');
  }
  if (!cfg.redis.url) {
    problems.push(
      'REDIS_URL is required in production so rate limiting is shared across instances. Set RATE_LIMIT_FAIL_MODE=closed (default).'
    );
  }
  if (cfg.redis.failMode !== 'closed') {
    problems.push('RATE_LIMIT_FAIL_MODE must be closed for authentication/payment endpoints in production.');
  }
  if (cfg.objectStorage?.partial) {
    problems.push(
      'Object storage configuration is incomplete. Set R2_ACCOUNT_ID (or R2_ENDPOINT), R2_BUCKET, R2_ACCESS_KEY_ID and R2_SECRET_ACCESS_KEY together, or leave all unset to use local storage.'
    );
  }
  if (process.env.CLAMAV_REQUIRED === 'true' && !process.env.CLAMAV_HOST?.trim()) {
    problems.push(
      'CLAMAV_HOST is required when CLAMAV_REQUIRED=true; uploaded files fail closed without malware scanning.'
    );
  }
  if (!cfg.database.adminUrl || cfg.database.adminUrl === cfg.database.url) {
    problems.push(
      'DATABASE_ADMIN_URL must use a separate owner/admin connection so the runtime role is not a table owner; this is required for effective RLS.'
    );
  }
  if (!cfg.rls.enforce) {
    problems.push('RLS_ENFORCE must be true in production/staging.');
  }
  if (!cfg.database.runtimeRole) {
    problems.push('DB_RUNTIME_ROLE (or a username in DATABASE_URL) is required for RLS grant management.');
  }
  if (cfg.orthanc.url && !/^https:\/\//i.test(cfg.orthanc.url)) {
    problems.push('ORTHANC_URL must use https:// in production/staging.');
  }
  return problems;
}

export function assertConfigurationSafe(cfg: AppConfig = config): void {
  const problems = configurationProblems(cfg);
  if (problems.length > 0) {
    throw new Error(
      `Refusing to start: insecure or incomplete configuration.\n - ${problems.join('\n - ')}`
    );
  }
}
