import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { and, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { fileObjects } from '../db/schema.ts';
import { config } from './config.ts';
import { randomBase32, signPurposeToken, verifyPurposeToken } from './security.ts';
import {
  buildObjectKey,
  deleteObject,
  getObject,
  isObjectStorageConfigured,
  objectStorageProvider,
  putObject,
  type ObjectStorageProvider
} from './objectStorage.ts';

const ALLOWED_MIME = new Map<string, Buffer[]>([
  ['image/png', [Buffer.from([0x89, 0x50, 0x4e, 0x47])]],
  ['image/jpeg', [Buffer.from([0xff, 0xd8, 0xff])]],
  ['image/webp', [Buffer.from('RIFF')]],
  ['application/pdf', [Buffer.from('%PDF-')]],
  ['application/zip', [Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.from([0x50, 0x4b, 0x05, 0x06])]]
]);

const BLOCKED_EXTENSIONS = new Set([
  '.exe', '.dll', '.bat', '.cmd', '.ps1', '.sh', '.js', '.mjs', '.cjs', '.vbs', '.scr', '.com',
  '.msi', '.jar', '.php', '.phtml', '.asp', '.aspx', '.jsp', '.hta', '.reg', '.lnk', '.iso'
]);

export interface StoredFileInput {
  tenantId: string;
  ownerUserId?: string | null;
  category: string;
  originalName: string;
  mimeType: string;
  data: Buffer;
  /** Keep a durable database copy in addition to the private filesystem copy. */
  retainInline?: boolean;
}

export interface StoredFileRecord {
  id: string;
  tenantId: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
  scanVerdict: string;
  storageBackend?: ObjectStorageProvider;
}

function storageRoot(): string {
  const dir = path.resolve(process.cwd(), config.storage.dir);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  return dir;
}

export function validateUpload(input: { originalName: string; mimeType: string; size: number; data: Buffer }): string | null {
  if (!input.data || input.data.length === 0) return 'The uploaded file is empty.';
  if (input.data.length > config.storage.maxFileBytes) {
    return `File exceeds the ${Math.round(config.storage.maxFileBytes / (1024 * 1024))} MB limit.`;
  }
  const ext = path.extname(input.originalName || '').toLowerCase();
  if (BLOCKED_EXTENSIONS.has(ext)) return 'This file type is not permitted.';

  const signatures = ALLOWED_MIME.get(input.mimeType);
  if (!signatures) {
    return 'Unsupported file type. Only PNG, JPEG, WebP, PDF and ZIP archives are accepted.';
  }
  const matches = signatures.some((sig) => input.data.subarray(0, sig.length).equals(sig));
  if (!matches) return 'File content does not match the declared file type.';

  // Reject common script/executable payload signatures even inside accepted types.
  const head = input.data.subarray(0, 8).toString('latin1').toLowerCase();
  if (head.startsWith('mz') || head.startsWith('\x7felf') || head.startsWith('#!')) {
    return 'Executable content is not permitted.';
  }
  return null;
}

function clamavTarget(): { host: string; port: number } | null {
  const raw = (process.env.CLAMAV_HOST || '').trim();
  if (!raw) return null;
  const [hostPart, portPart] = raw.split(':');
  const port = Number(portPart || process.env.CLAMAV_PORT || 3310);
  if (!hostPart || !Number.isInteger(port) || port <= 0 || port > 65535) return null;
  return { host: hostPart, port };
}

function clamdCommand(command: string, payload?: Buffer, timeoutMs = 15_000): Promise<string> {
  const target = clamavTarget();
  if (!target) return Promise.reject(new Error('clamav_not_configured'));
  return new Promise((resolve, reject) => {
    const socket = net.createConnection({ host: target.host, port: target.port });
    let response = '';
    let settled = false;
    const finish = (err: Error | null, value?: string) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      if (err) reject(err);
      else resolve(value || '');
    };
    const timer = setTimeout(() => finish(new Error('clamav_timeout')), timeoutMs);
    socket.on('connect', () => {
      socket.write(`z${command}\0`);
      if (payload && payload.length > 0) {
        // INSTREAM framing: 4-byte big-endian length + chunk, terminated by 0.
        const chunkSize = 64 * 1024;
        for (let offset = 0; offset < payload.length; offset += chunkSize) {
          const chunk = payload.subarray(offset, offset + chunkSize);
          const length = Buffer.alloc(4);
          length.writeUInt32BE(chunk.length, 0);
          socket.write(length);
          socket.write(chunk);
        }
        socket.write(Buffer.from([0, 0, 0, 0]));
      }
    });
    socket.on('data', (chunk) => {
      response += chunk.toString('utf8');
      if (response.includes('\0') || response.includes('\n')) {
        clearTimeout(timer);
        finish(null, response.trim());
      }
    });
    socket.on('error', (err) => {
      clearTimeout(timer);
      finish(err);
    });
    socket.on('close', () => {
      clearTimeout(timer);
      if (!settled) finish(null, response.trim());
    });
  });
}

export async function clamavHealth(): Promise<{ configured: boolean; ok: boolean; detail?: string }> {
  if (!clamavTarget()) {
    return {
      configured: false,
      ok: false,
      detail: process.env.CLAMAV_REQUIRED === 'true' ? 'clamav_not_configured' : 'clamav_disabled'
    };
  }
  try {
    const response = await clamdCommand('PING', undefined, 3000);
    return { configured: true, ok: /PONG/i.test(response), detail: response.slice(0, 80) };
  } catch (err) {
    return {
      configured: true,
      ok: false,
      detail: err instanceof Error ? err.message : 'clamav_unreachable'
    };
  }
}

/**
 * Real ClamAV clamd INSTREAM scanning. Files are scanned before they are
 * written to the private store, so infected content is never released.
 */
export async function scanBuffer(data: Buffer): Promise<{ verdict: 'clean' | 'unscanned' | 'infected'; detail?: string }> {
  // Fast local detection of the standard harmless EICAR test signature. This
  // does not replace the scanner; it prevents a test file being stored if the
  // daemon is misconfigured.
  if (data.toString('latin1').includes('EICAR-STANDARD-ANTIVIRUS-TEST-FILE')) {
    return { verdict: 'infected', detail: 'eicar' };
  }

  if (!clamavTarget()) {
    return {
      verdict: 'unscanned',
      detail: process.env.CLAMAV_REQUIRED === 'true' ? 'clamav_not_configured' : 'clamav_disabled'
    };
  }

  try {
    const response = await clamdCommand('INSTREAM', data, 20_000);
    if (/FOUND/i.test(response)) return { verdict: 'infected', detail: response.slice(0, 160) };
    if (/OK/i.test(response)) return { verdict: 'clean' };
    return { verdict: 'unscanned', detail: `unexpected_response:${response.slice(0, 120)}` };
  } catch (err) {
    return {
      verdict: 'unscanned',
      detail: err instanceof Error ? err.message : 'clamav_unreachable'
    };
  }
}

function quarantineFile(data: Buffer, reason: string): string {
  const dir = path.resolve(process.cwd(), config.storage.dir, '..', 'quarantine');
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const id = `quarantine-${randomBase32(12)}`;
  const target = path.join(dir, `${id}.bin`);
  fs.writeFileSync(target, data, { mode: 0o600 });
  fs.writeFileSync(
    `${target}.json`,
    JSON.stringify({ id, reason, quarantinedAt: new Date().toISOString(), size: data.length }, null, 2),
    { mode: 0o600 }
  );
  return id;
}

export async function storeFile(input: StoredFileInput): Promise<StoredFileRecord> {
  const problem = validateUpload({
    originalName: input.originalName,
    mimeType: input.mimeType,
    size: input.data.length,
    data: input.data
  });
  if (problem) throw new Error(problem);

  const scan = await scanBuffer(input.data);
  if (scan.verdict === 'infected') {
    const quarantineId = quarantineFile(input.data, scan.detail || 'malware_detected');
    throw new Error(
      `The uploaded file failed malware scanning and was quarantined (${quarantineId}). It has not been stored or released.`
    );
  }
  const failClosed = process.env.CLAMAV_REQUIRED === 'true';
  if (failClosed && scan.verdict !== 'clean') {
    throw new Error(
      `Uploads are temporarily unavailable because malware scanning could not be completed (${scan.detail || 'scanner_unavailable'}). The file was not stored.`
    );
  }

  const id = `file-${randomBase32(16)}`;
  const ext = path.extname(input.originalName || '').toLowerCase().replace(/[^.a-z0-9]/g, '').slice(0, 8);
  const storedName = `${id}${ext}`;
  const tenantSlug = input.tenantId.replace(/[^a-zA-Z0-9_-]/g, '');
  const objectKey = buildObjectKey('tenants', tenantSlug, storedName);
  const useObjectStorage = isObjectStorageConfigured();
  const tenantDir = path.join(storageRoot(), tenantSlug);
  const target = path.join(tenantDir, storedName);
  if (!target.startsWith(tenantDir + path.sep)) throw new Error('Invalid storage path.');

  if (useObjectStorage) {
    await putObject(objectKey, input.data, input.mimeType);
  } else {
    fs.mkdirSync(tenantDir, { recursive: true, mode: 0o700 });
    fs.writeFileSync(target, input.data, { mode: 0o600 });
  }
  const digest = crypto.createHash('sha256').update(input.data).digest('hex');
  const now = new Date().toISOString();

  try {
    await db.insert(fileObjects).values({
      id,
      tenantId: input.tenantId,
      ownerUserId: input.ownerUserId || null,
      category: input.category,
      originalName: input.originalName.slice(0, 200),
      storedName,
      mimeType: input.mimeType,
      sizeBytes: input.data.length,
      sha256: digest,
      scannedAt: now,
      scanVerdict: scan.verdict,
      inlineData: input.retainInline && !useObjectStorage ? input.data.toString('base64') : null,
      createdAt: now
    });
  } catch (err) {
    if (useObjectStorage) {
      await deleteObject(objectKey).catch(() => undefined);
    } else {
      try {
        fs.unlinkSync(target);
      } catch {
        // ignore cleanup failure
      }
    }
    throw err;
  }

  return {
    id,
    tenantId: input.tenantId,
    originalName: input.originalName,
    mimeType: input.mimeType,
    sizeBytes: input.data.length,
    sha256: digest,
    scanVerdict: scan.verdict,
    storageBackend: objectStorageProvider()
  };
}

export async function getFileRecord(id: string): Promise<typeof fileObjects.$inferSelect | null> {
  const rows = await db.select().from(fileObjects).where(eq(fileObjects.id, id)).limit(1);
  return rows[0] || null;
}

export function resolveStoredPath(record: { tenantId: string; storedName: string }): string {
  const root = storageRoot();
  const tenantDir = path.join(root, record.tenantId.replace(/[^a-zA-Z0-9_-]/g, ''));
  const target = path.join(tenantDir, path.basename(record.storedName));
  if (!target.startsWith(root + path.sep) || !target.startsWith(tenantDir + path.sep)) {
    throw new Error('Invalid storage path.');
  }
  return target;
}

export function createSignedDownloadToken(fileId: string, tenantId: string): string {
  return signPurposeToken(
    { purpose: 'file_download', subject: fileId, tenantId },
    config.secrets.storageSigningKey,
    config.storage.signedUrlTtlSeconds
  );
}

export function verifySignedDownloadToken(token: string, fileId: string): { ok: boolean; tenantId?: string } {
  const payload = verifyPurposeToken<{ purpose: string; subject: string; tenantId: string }>(
    token,
    config.secrets.storageSigningKey,
    'file_download'
  );
  if (!payload || payload.subject !== fileId) return { ok: false };
  return { ok: true, tenantId: payload.tenantId };
}

export async function readFileForTenant(
  id: string,
  tenantId: string
): Promise<{ record: typeof fileObjects.$inferSelect; data: Buffer } | null> {
  const rows = await db
    .select()
    .from(fileObjects)
    .where(and(eq(fileObjects.id, id), eq(fileObjects.tenantId, tenantId)))
    .limit(1);
  const record = rows[0];
  if (!record) return null;

  let data: Buffer | null = null;
  let objectStorageError: Error | null = null;
  if (isObjectStorageConfigured()) {
    const objectKey = buildObjectKey(
      'tenants',
      record.tenantId.replace(/[^a-zA-Z0-9_-]/g, ''),
      record.storedName
    );
    try {
      data = await getObject(objectKey);
    } catch (err) {
      objectStorageError = err instanceof Error ? err : new Error('Object storage download failed.');
    }
  }

  // Legacy files remain readable from local/inline storage after R2 is enabled.
  if (!data) {
    try {
      data = fs.readFileSync(resolveStoredPath(record));
    } catch {
      data = null;
    }
  }

  // Durable fallback for clinical reports when container-local private storage
  // has been replaced or the request landed on another application instance.
  if (!data && record.inlineData) {
    data = Buffer.from(record.inlineData, 'base64');
  }
  if (!data) {
    if (objectStorageError) throw objectStorageError;
    throw new Error('Stored file is missing from private storage.');
  }

  let digest = crypto.createHash('sha256').update(data).digest('hex');
  if (digest !== record.sha256 && record.inlineData) {
    const inline = Buffer.from(record.inlineData, 'base64');
    const inlineDigest = crypto.createHash('sha256').update(inline).digest('hex');
    if (inlineDigest === record.sha256) {
      data = inline;
      digest = inlineDigest;
    }
  }
  if (digest !== record.sha256) {
    throw new Error('Stored file integrity verification failed.');
  }
  return { record, data };
}

export async function deleteFileForTenant(id: string, tenantId: string): Promise<boolean> {
  const rows = await db
    .select()
    .from(fileObjects)
    .where(and(eq(fileObjects.id, id), eq(fileObjects.tenantId, tenantId)))
    .limit(1);
  const record = rows[0];
  if (!record) return false;
  if (isObjectStorageConfigured()) {
    const objectKey = buildObjectKey(
      'tenants',
      record.tenantId.replace(/[^a-zA-Z0-9_-]/g, ''),
      record.storedName
    );
    await deleteObject(objectKey).catch(() => undefined);
  }
  try {
    fs.unlinkSync(resolveStoredPath(record));
  } catch {
    // Already removed from disk
  }
  await db
    .delete(fileObjects)
    .where(and(eq(fileObjects.id, id), eq(fileObjects.tenantId, tenantId)));
  return true;
}
