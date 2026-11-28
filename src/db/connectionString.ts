/**
 * Helpers for PostgreSQL connection strings.
 *
 * `pg-connection-string` (used by `pg`) now interprets `sslmode=require` as
 * `verify-full` and may override an explicit `ssl` option. That breaks managed
 * providers such as Railway, whose PostgreSQL server uses a private CA. We
 * remove TLS query parameters from the URL and let the application's explicit
 * `PGSSL_MODE` / `PGSSL_REJECT_UNAUTHORIZED` configuration decide how the
 * connection is protected. This keeps one consistent policy for both the
 * owner/admin pool and the non-owner runtime pool.
 */

const SSL_QUERY_KEYS = new Set(['sslmode', 'ssl', 'uselibpqcompat']);

export function stripSslQueryParams(rawUrl: string): string {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return rawUrl;
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return rawUrl;
  }
  let changed = false;
  for (const key of Array.from(parsed.searchParams.keys())) {
    if (SSL_QUERY_KEYS.has(key.toLowerCase())) {
      parsed.searchParams.delete(key);
      changed = true;
    }
  }
  if (!changed) return rawUrl;
  // URL normalises the query string and percent-encoding; that is safe for
  // PostgreSQL connection strings and keeps credentials intact.
  return parsed.toString();
}

export interface ConnectionCredentials {
  username: string;
  password: string;
  database: string;
  host: string;
}

export function parseConnectionCredentials(rawUrl: string): ConnectionCredentials | null {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return null;
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return null;
  }
  const decode = (value: string): string => {
    try {
      return decodeURIComponent(value);
    } catch {
      return value;
    }
  };
  return {
    username: decode(parsed.username),
    password: decode(parsed.password),
    database: decode(parsed.pathname.replace(/^\/+/, '')),
    host: parsed.hostname
  };
}
