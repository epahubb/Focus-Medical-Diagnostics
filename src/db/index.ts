import fs from 'node:fs';
import path from 'node:path';
import { AsyncLocalStorage } from 'node:async_hooks';
import { PGlite } from '@electric-sql/pglite';
import { drizzle as drizzleNodePg, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { drizzle as drizzlePglite } from 'drizzle-orm/pglite';
import { Pool, type PoolClient } from 'pg';
import * as schema from './schema.ts';
import { config } from '../server/config.ts';
import { logEvent } from '../server/security.ts';
import { parseConnectionCredentials, stripSslQueryParams } from './connectionString.ts';

declare global {
  var _teapcarePgPool: Pool | undefined;
  var _teapcareAdminPgPool: Pool | undefined;
  var _teapcarePglite: PGlite | undefined;
  var _teapcareDrizzleDb: NodePgDatabase<typeof schema> | undefined;
  var _teapcareAdminDrizzleDb: NodePgDatabase<typeof schema> | undefined;
}

export type AppDatabase = NodePgDatabase<typeof schema>;

export interface RequestDbContext {
  client: PoolClient;
  db: AppDatabase;
}

/** Request-scoped database connection used for RLS tenant context. */
export const requestDbContext = new AsyncLocalStorage<RequestDbContext>();

export function bindRequestDb(client: PoolClient): RequestDbContext {
  return { client, db: drizzleNodePg(client, { schema }) };
}

function resolvePgDataDir(): string {
  const rawDir = (process.env.PG_DATA_DIR || '').trim();
  const effectiveDir = rawDir && !/^\d+$/.test(rawDir) ? rawDir : './data/teapcare-pg';
  return path.resolve(process.cwd(), effectiveDir);
}

function removeStalePidFile(dataDir: string): void {
  const pidFile = path.join(dataDir, 'postmaster.pid');
  if (fs.existsSync(pidFile)) {
    try {
      fs.unlinkSync(pidFile);
    } catch {
      // Ignore
    }
  }
}

export let isExternalPostgres = Boolean(config.database.url);

function buildSslConfig(hostIsLocal: boolean): false | { ca?: string; rejectUnauthorized: boolean } {
  if (!isExternalPostgres) return false;

  const mode = config.database.sslMode;
  if (mode === 'disable') {
    if (config.isProduction || config.env === 'staging') {
      throw new Error('PGSSL_MODE=disable is forbidden in production/staging.');
    }
    if (!hostIsLocal) {
      logEvent('warn', 'database.ssl_disabled_remote', {
        note: 'TLS disabled for a non-local database. Development only.'
      });
    }
    return false;
  }

  let ca: string | undefined;
  if (config.database.sslCaPath) {
    ca = fs.readFileSync(path.resolve(process.cwd(), config.database.sslCaPath), 'utf8');
  }

  const rejectUnauthorized = config.database.sslRejectUnauthorized;
  if (!rejectUnauthorized) {
    logEvent('warn', 'database.tls_verification_disabled', {
      note: 'PGSSL_REJECT_UNAUTHORIZED=false. The server certificate is NOT verified.'
    });
  }
  return { ...(ca ? { ca } : {}), rejectUnauthorized };
}

function hostIsLocal(url: string): boolean {
  try {
    const parsed = new URL(url);
    return ['localhost', '127.0.0.1', '::1'].includes(parsed.hostname);
  } catch {
    return false;
  }
}

function makePool(url: string, applicationName: string): Pool {
  const pool = new Pool({
    // Remove TLS query parameters so pg-connection-string cannot override the
    // explicit ssl policy below. Managed providers often use a private CA and
    // pg currently treats sslmode=require as verify-full.
    connectionString: stripSslQueryParams(url),
    max: config.database.poolMax,
    connectionTimeoutMillis: config.database.connectionTimeoutMs,
    idleTimeoutMillis: 30_000,
    statement_timeout: config.database.statementTimeoutMs,
    application_name: applicationName,
    ssl: buildSslConfig(hostIsLocal(url))
  });
  pool.on('error', (err) => {
    // Never log connection strings or query parameters.
    logEvent('error', 'database.pool_error', { applicationName, message: err.message });
  });
  return pool;
}

export function getRuntimePool(): Pool {
  if (!isExternalPostgres) throw new Error('No external PostgreSQL pool in embedded mode.');
  if (!global._teapcarePgPool) {
    global._teapcarePgPool = makePool(config.database.url, 'teapcare-runtime');
  }
  return global._teapcarePgPool;
}

export function getAdminPool(): Pool {
  if (!isExternalPostgres) throw new Error('No external PostgreSQL admin pool in embedded mode.');
  if (!global._teapcareAdminPgPool) {
    global._teapcareAdminPgPool = makePool(config.database.adminUrl, 'teapcare-admin');
  }
  return global._teapcareAdminPgPool;
}

const RUNTIME_ROLE_RE = /^[a-z][a-z0-9_]{1,62}$/;

/**
 * Creates or aligns the non-owner runtime role with the credentials in
 * DATABASE_URL. This removes the manual `CREATE ROLE` step on managed
 * platforms while preserving least privilege: the role is always
 * NOSUPERUSER/NOCREATEDB/NOCREATEROLE/NOBYPASSRLS and an existing privileged
 * role is never altered. Set AUTO_PROVISION_RUNTIME_ROLE=false to disable.
 */
async function ensureRuntimeRole(): Promise<void> {
  const role = config.database.runtimeRole;
  if (!role || !RUNTIME_ROLE_RE.test(role)) return;
  if (!config.database.adminUrl || config.database.adminUrl === config.database.url) return;

  const auto = (process.env.AUTO_PROVISION_RUNTIME_ROLE || '').trim().toLowerCase();
  if (['false', '0', 'no', 'off'].includes(auto)) return;

  const runtime = parseConnectionCredentials(config.database.url);
  const admin = parseConnectionCredentials(config.database.adminUrl);
  if (!runtime?.password || runtime.username !== role) return;
  // Never allow the runtime role to be the same account used for DDL/seeding.
  if (admin?.username && admin.username === role) return;

  const adminPool = getAdminPool();
  const existing = await adminPool.query<{ rolsuper: boolean; rolbypassrls: boolean }>(
    'SELECT rolsuper, rolbypassrls FROM pg_roles WHERE rolname = $1',
    [role]
  );
  const existingRole = existing.rows[0];
  if (existingRole && (existingRole.rolsuper || existingRole.rolbypassrls)) {
    logEvent('error', 'database.runtime_role_privileged', {
      role,
      note: 'Refusing to alter a superuser or BYPASSRLS role.'
    });
    return;
  }

  const action = existingRole ? 'ALTER' : 'CREATE';
  const statement = existingRole
    ? "SELECT format('ALTER ROLE %I WITH LOGIN PASSWORD %L NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS', $1, $2) AS sql"
    : "SELECT format('CREATE ROLE %I LOGIN PASSWORD %L NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS', $1, $2) AS sql";
  const generated = await adminPool.query<{ sql: string }>(statement, [role, runtime.password]);
  await adminPool.query(generated.rows[0].sql);

  const grantConnect = await adminPool.query<{ sql: string }>(
    "SELECT format('GRANT CONNECT ON DATABASE %I TO %I', current_database(), $1) AS sql",
    [role]
  );
  await adminPool.query(grantConnect.rows[0].sql);
  await adminPool.query(`GRANT USAGE ON SCHEMA public TO "${role}"`);

  logEvent('info', 'database.runtime_role_ready', {
    role,
    action,
    passwordAligned: Boolean(existingRole)
  });
}

/** Runs a callback with a dedicated runtime client (used for RLS context). */
export async function withRuntimeClient<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await getRuntimePool().connect();
  try {
    return await fn(client);
  } finally {
    client.release();
  }
}

function createPgliteDrizzleDb(): AppDatabase {
  if (!config.allowEmbeddedDb) {
    throw new Error(
      'Embedded PGlite is disabled in this environment. Configure DATABASE_URL with a production PostgreSQL instance.'
    );
  }
  const dataDir = resolvePgDataDir();
  fs.mkdirSync(dataDir, { recursive: true });

  if (!global._teapcarePglite) {
    removeStalePidFile(dataDir);
    global._teapcarePglite = new PGlite(dataDir);
  }

  global._teapcareDrizzleDb = drizzlePglite(global._teapcarePglite, {
    schema
  }) as unknown as AppDatabase;

  return global._teapcareDrizzleDb;
}

function createDrizzleDb(): AppDatabase {
  if (global._teapcareDrizzleDb) return global._teapcareDrizzleDb;
  if (isExternalPostgres) {
    global._teapcareDrizzleDb = drizzleNodePg(getRuntimePool(), { schema });
    return global._teapcareDrizzleDb;
  }
  if (config.isProduction || config.env === 'staging') {
    throw new Error(
      'Refusing to start without DATABASE_URL. The platform must not silently fall back to embedded storage in production.'
    );
  }
  return createPgliteDrizzleDb();
}

function createAdminDrizzleDb(): AppDatabase {
  if (global._teapcareAdminDrizzleDb) return global._teapcareAdminDrizzleDb;
  if (isExternalPostgres) {
    global._teapcareAdminDrizzleDb = drizzleNodePg(getAdminPool(), { schema });
    return global._teapcareAdminDrizzleDb;
  }
  return createPgliteDrizzleDb();
}

/**
 * Establishes database connectivity. Production fails closed: if PostgreSQL is
 * unreachable the process never degrades to a local embedded store.
 */
export async function verifyOrFallbackDb(): Promise<void> {
  createDrizzleDb();
  createAdminDrizzleDb();

  if (isExternalPostgres && global._teapcarePgPool) {
    try {
      // The admin connection is authoritative for provisioning the runtime
      // role. A provisioning failure is logged; the runtime connection test
      // below still fails closed with the underlying PostgreSQL error.
      try {
        await ensureRuntimeRole();
      } catch (err) {
        logEvent('warn', 'database.runtime_role_provision_failed', {
          message: err instanceof Error ? err.message : 'unknown'
        });
      }
      await getAdminPool().query('SELECT 1');
      await getRuntimePool().query('SELECT 1');
      logEvent('info', 'database.connected', {
        driver: 'postgres',
        poolMax: config.database.poolMax,
        runtimeRole: config.database.runtimeRole || 'unknown',
        separateAdminConnection: config.database.adminUrl !== config.database.url
      });
      return;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (config.isProduction || config.env === 'staging') {
        logEvent('error', 'database.unreachable_fatal', { message });
        throw new Error(`Primary PostgreSQL database is unreachable: ${message}`);
      }
      if (!config.allowEmbeddedDb) {
        throw new Error(`Primary PostgreSQL database is unreachable: ${message}`);
      }
      logEvent('warn', 'database.fallback_embedded', {
        message,
        note: 'Development fallback to embedded PGlite. This is impossible in production.'
      });
      try {
        await global._teapcarePgPool?.end();
        await global._teapcareAdminPgPool?.end();
      } catch {
        // Ignore cleanup errors
      }
      global._teapcarePgPool = undefined;
      global._teapcareAdminPgPool = undefined;
      global._teapcareDrizzleDb = undefined;
      global._teapcareAdminDrizzleDb = undefined;
      isExternalPostgres = false;
    }
  }

  if (isExternalPostgres && global._teapcareDrizzleDb) return;

  const dataDir = resolvePgDataDir();
  let lastErr: unknown;
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      createPgliteDrizzleDb();
      if (global._teapcarePglite) {
        await global._teapcarePglite.waitReady;
        await global._teapcarePglite.query('SELECT 1');
        logEvent('info', 'database.connected', { driver: 'pglite' });
        return;
      }
    } catch (err) {
      lastErr = err;
      try {
        await global._teapcarePglite?.close();
      } catch {
        // Ignore close errors
      }
      global._teapcarePglite = undefined;
      global._teapcareDrizzleDb = undefined;
      global._teapcareAdminDrizzleDb = undefined;
      removeStalePidFile(dataDir);
      await new Promise((r) => setTimeout(r, 250 * (attempt + 1)));
    }
  }
  throw lastErr;
}

export async function databaseHealthCheck(): Promise<{ ok: boolean; driver: string; latencyMs: number }> {
  const started = Date.now();
  try {
    if (global._teapcarePgPool) {
      await global._teapcarePgPool.query('SELECT 1');
      return { ok: true, driver: 'postgres', latencyMs: Date.now() - started };
    }
    if (global._teapcarePglite) {
      await global._teapcarePglite.query('SELECT 1');
      return { ok: true, driver: 'pglite', latencyMs: Date.now() - started };
    }
    return { ok: false, driver: 'none', latencyMs: Date.now() - started };
  } catch {
    return { ok: false, driver: isExternalPostgres ? 'postgres' : 'pglite', latencyMs: Date.now() - started };
  }
}

export async function closeDb(): Promise<void> {
  if (global._teapcarePglite) {
    try {
      await global._teapcarePglite.close();
    } catch {
      // Ignore
    }
    global._teapcarePglite = undefined;
  }
  for (const pool of [global._teapcarePgPool, global._teapcareAdminPgPool]) {
    if (pool) {
      try {
        await pool.end();
      } catch {
        // Ignore
      }
    }
  }
  global._teapcarePgPool = undefined;
  global._teapcareAdminPgPool = undefined;
  global._teapcareDrizzleDb = undefined;
  global._teapcareAdminDrizzleDb = undefined;
}

/** Runtime application database (RLS-enforced role in production). */
export const db: AppDatabase = new Proxy({} as AppDatabase, {
  get(_target, prop, receiver) {
    const scoped = requestDbContext.getStore()?.db;
    const active = scoped || createDrizzleDb();
    const val = Reflect.get(active, prop, receiver);
    return typeof val === 'function' ? val.bind(active) : val;
  }
});

/** Administrative database used for DDL, seeding and grants. */
export const adminDb: AppDatabase = new Proxy({} as AppDatabase, {
  get(_target, prop, receiver) {
    const active = createAdminDrizzleDb();
    const val = Reflect.get(active, prop, receiver);
    return typeof val === 'function' ? val.bind(active) : val;
  }
});
