import crypto from 'node:crypto';
import { config } from './config.ts';
import { logEvent } from './security.ts';

export type ObjectStorageProvider = 'local' | 'r2' | 's3';

export interface ObjectStorageHealth {
  configured: boolean;
  provider: ObjectStorageProvider;
  bucket?: string;
  ok: boolean;
  detail?: string;
}

export function isObjectStorageConfigured(): boolean {
  return Boolean(
    config.objectStorage.configured &&
      config.objectStorage.endpoint &&
      config.objectStorage.bucket &&
      config.objectStorage.accessKeyId &&
      config.objectStorage.secretAccessKey
  );
}

export function objectStorageProvider(): ObjectStorageProvider {
  return isObjectStorageConfigured() ? config.objectStorage.provider : 'local';
}

export function buildObjectKey(...parts: string[]): string {
  const prefix = config.objectStorage.prefix || 'fmdghana';
  const cleaned = parts
    .flatMap((part) => String(part || '').split('/'))
    .map((part) => part.trim().replace(/[^a-zA-Z0-9._-]/g, '_'))
    .filter(Boolean);
  return [prefix, ...cleaned].join('/');
}

function sha256Hex(data: Buffer | string): string {
  return crypto.createHash('sha256').update(data).digest('hex');
}

function hmac(key: Buffer | string, data: string): Buffer {
  return crypto.createHmac('sha256', key).update(data).digest();
}

/** RFC 3986 URI encoding used by AWS Signature Version 4. */
function uriEncode(value: string): string {
  return encodeURIComponent(value).replace(
    /[!'()*]/g,
    (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`
  );
}

function encodeKeyPath(key: string): string {
  return key
    .split('/')
    .map((segment) => uriEncode(segment))
    .join('/');
}

function utcDateParts(now = new Date()): { amzDate: string; dateStamp: string } {
  const iso = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  return { amzDate: iso, dateStamp: iso.slice(0, 8) };
}

export interface AwsSignParams {
  method: 'GET' | 'PUT' | 'DELETE' | 'HEAD';
  url: string;
  body?: Buffer | string;
  contentType?: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  now?: Date;
}

/**
 * Minimal AWS Signature Version 4 signer for S3-compatible services such as
 * Cloudflare R2 and Backblaze B2. Path-style requests are used so the same
 * client works against R2 and self-hosted S3-compatible endpoints.
 */
export function buildAwsSignedHeaders(params: AwsSignParams): {
  headers: Record<string, string>;
  canonicalRequest: string;
  stringToSign: string;
} {
  const url = new URL(params.url);
  const bodyBuffer = params.body === undefined ? Buffer.alloc(0) : Buffer.isBuffer(params.body) ? params.body : Buffer.from(params.body);
  const payloadHash = sha256Hex(bodyBuffer);
  const { amzDate, dateStamp } = utcDateParts(params.now);

  const headersForSigning: Record<string, string> = {
    host: url.host,
    'x-amz-content-sha256': payloadHash,
    'x-amz-date': amzDate
  };
  if (params.contentType) {
    headersForSigning['content-type'] = params.contentType;
  }
  const sortedHeaderNames = Object.keys(headersForSigning).sort();
  const canonicalHeaders = sortedHeaderNames
    .map((name) => `${name}:${headersForSigning[name].trim().replace(/\s+/g, ' ')}\n`)
    .join('');
  const signedHeaders = sortedHeaderNames.join(';');
  const canonicalQuery = Array.from(url.searchParams.entries())
    .sort(([aKey, aValue], [bKey, bValue]) => `${aKey}=${aValue}`.localeCompare(`${bKey}=${bValue}`))
    .map(([key, value]) => `${uriEncode(key)}=${uriEncode(value)}`)
    .join('&');
  const canonicalRequest = [
    params.method,
    url.pathname || '/',
    canonicalQuery,
    canonicalHeaders,
    signedHeaders,
    payloadHash
  ].join('\n');

  const scope = `${dateStamp}/${params.region}/s3/aws4_request`;
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    scope,
    sha256Hex(canonicalRequest)
  ].join('\n');

  const kDate = hmac(`AWS4${params.secretAccessKey}`, dateStamp);
  const kRegion = hmac(kDate, params.region);
  const kService = hmac(kRegion, 's3');
  const kSigning = hmac(kService, 'aws4_request');
  const signature = crypto.createHmac('sha256', kSigning).update(stringToSign).digest('hex');

  const headers: Record<string, string> = {
    Authorization: `AWS4-HMAC-SHA256 Credential=${params.accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
    'x-amz-content-sha256': payloadHash,
    'x-amz-date': amzDate
  };
  if (params.contentType) headers['Content-Type'] = params.contentType;
  return { headers, canonicalRequest, stringToSign };
}

function objectUrl(key: string): string {
  const base = new URL(config.objectStorage.endpoint);
  const basePath = base.pathname.replace(/\/+$/g, '');
  const bucket = uriEncode(config.objectStorage.bucket);
  const path = key ? `${basePath}/${bucket}/${encodeKeyPath(key)}` : `${basePath}/${bucket}`;
  return `${base.origin}${path}`;
}

async function objectFetch(
  method: 'GET' | 'PUT' | 'DELETE' | 'HEAD',
  key: string,
  body?: Buffer,
  contentType?: string
): Promise<Response> {
  const url = objectUrl(key);
  const signed = buildAwsSignedHeaders({
    method,
    url,
    body,
    contentType,
    region: config.objectStorage.region || 'auto',
    accessKeyId: config.objectStorage.accessKeyId,
    secretAccessKey: config.objectStorage.secretAccessKey
  });
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), config.objectStorage.timeoutMs);
  try {
    return await fetch(url, {
      method,
      headers: signed.headers,
      body: method === 'PUT' ? new Uint8Array(body || Buffer.alloc(0)) : undefined,
      signal: controller.signal
    });
  } finally {
    clearTimeout(timer);
  }
}

export async function putObject(
  key: string,
  data: Buffer,
  contentType = 'application/octet-stream'
): Promise<void> {
  if (!isObjectStorageConfigured()) throw new Error('Object storage is not configured.');
  const res = await objectFetch('PUT', key, data, contentType);
  if (!res.ok) {
    const detail = (await res.text().catch(() => '')).replace(/\s+/g, ' ').slice(0, 300);
    logEvent('error', 'object_storage.put_failed', {
      provider: config.objectStorage.provider,
      bucket: config.objectStorage.bucket,
      status: res.status,
      detail
    });
    throw new Error(`Object storage upload failed (HTTP ${res.status}).`);
  }
}

export async function getObject(key: string): Promise<Buffer | null> {
  if (!isObjectStorageConfigured()) throw new Error('Object storage is not configured.');
  const res = await objectFetch('GET', key);
  if (res.status === 404) return null;
  if (!res.ok) {
    const detail = (await res.text().catch(() => '')).replace(/\s+/g, ' ').slice(0, 300);
    logEvent('error', 'object_storage.get_failed', {
      provider: config.objectStorage.provider,
      bucket: config.objectStorage.bucket,
      status: res.status,
      detail
    });
    throw new Error(`Object storage download failed (HTTP ${res.status}).`);
  }
  return Buffer.from(await res.arrayBuffer());
}

export async function deleteObject(key: string): Promise<void> {
  if (!isObjectStorageConfigured()) throw new Error('Object storage is not configured.');
  const res = await objectFetch('DELETE', key);
  if (res.status === 404 || res.ok) return;
  const detail = (await res.text().catch(() => '')).replace(/\s+/g, ' ').slice(0, 300);
  logEvent('warn', 'object_storage.delete_failed', {
    provider: config.objectStorage.provider,
    bucket: config.objectStorage.bucket,
    status: res.status,
    detail
  });
  throw new Error(`Object storage delete failed (HTTP ${res.status}).`);
}

export async function objectStorageHealth(): Promise<ObjectStorageHealth> {
  if (!isObjectStorageConfigured()) {
    return {
      configured: false,
      provider: 'local',
      ok: false,
      detail: config.objectStorage.partial
        ? 'object_storage_configuration_incomplete'
        : 'local_private_storage'
    };
  }
  try {
    const res = await objectFetch('HEAD', '');
    if (res.ok) {
      return {
        configured: true,
        provider: config.objectStorage.provider,
        bucket: config.objectStorage.bucket,
        ok: true
      };
    }
    let detail = `http_${res.status}`;
    if (res.status === 403) detail = 'access_denied_check_credentials_and_bucket_permissions';
    else if (res.status === 404) detail = 'bucket_not_found';
    return {
      configured: true,
      provider: config.objectStorage.provider,
      bucket: config.objectStorage.bucket,
      ok: false,
      detail
    };
  } catch (err) {
    return {
      configured: true,
      provider: config.objectStorage.provider,
      bucket: config.objectStorage.bucket,
      ok: false,
      detail: err instanceof Error && err.name === 'AbortError' ? 'timeout' : 'unreachable'
    };
  }
}
