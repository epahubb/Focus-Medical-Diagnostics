import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { config } from './config.ts';
import { stripSslQueryParams } from '../db/connectionString.ts';
import {
  buildObjectKey,
  isObjectStorageConfigured,
  objectStorageProvider,
  putObject
} from './objectStorage.ts';

export interface BackupResult {
  ok: boolean;
  file?: string;
  bytes?: number;
  sha256?: string;
  durationMs?: number;
  remoteKey?: string;
  storageBackend?: string;
  error?: string;
}

function timestamp(): string {
  return new Date().toISOString().replace(/[:.]/g, '-');
}

/**
 * Performs a real PostgreSQL logical backup with pg_dump, verifies the output
 * is non-trivial and records a SHA-256 checksum for integrity checks.
 * It never reports success based on a timestamp alone.
 */
export async function runDatabaseBackup(): Promise<BackupResult> {
  if (!config.database.url) {
    return { ok: false, error: 'DATABASE_URL is not configured; no PostgreSQL backup target exists.' };
  }
  if (!/^postgres(ql)?:\/\//i.test(config.database.url)) {
    return { ok: false, error: 'Unsupported database URL for pg_dump.' };
  }

  const dir = path.resolve(process.cwd(), config.backupDir);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const file = path.join(dir, `fmdghana-${timestamp()}.dump`);
  const started = Date.now();

  return new Promise<BackupResult>((resolve) => {
    const args = [
      '--format=custom',
      '--no-owner',
      '--no-password',
      '--dbname',
      stripSslQueryParams(config.database.adminUrl || config.database.url),
      '--file',
      file
    ];
    let pgPassword = process.env.PGPASSWORD || '';
    try {
      const parsed = new URL(config.database.adminUrl || config.database.url);
      if (parsed.password) pgPassword = decodeURIComponent(parsed.password);
    } catch {
      // keep env fallback
    }
    const pgDump =
      process.env.PG_DUMP_BIN ||
      (process.platform === 'win32' && fs.existsSync('C:/Program Files/PostgreSQL/18/bin/pg_dump.exe')
        ? 'C:/Program Files/PostgreSQL/18/bin/pg_dump.exe'
        : 'pg_dump');
    const child = spawn(pgDump, args, {
      env: { ...process.env, PGPASSWORD: pgPassword },
      stdio: ['ignore', 'ignore', 'pipe']
    });
    let stderr = '';
    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf8').slice(0, 4000);
    });
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
    }, 30 * 60 * 1000);

    child.on('error', (err) => {
      clearTimeout(timer);
      resolve({ ok: false, error: `pg_dump could not start: ${err.message}` });
    });

    child.on('close', (code) => {
      clearTimeout(timer);
      if (code !== 0) {
        try {
          if (fs.existsSync(file)) fs.unlinkSync(file);
        } catch {
          // ignore cleanup failure
        }
        resolve({ ok: false, error: `pg_dump failed with exit code ${code}. ${stderr.slice(0, 500)}` });
        return;
      }
      try {
        const stat = fs.statSync(file);
        if (stat.size < 1024) {
          try {
            fs.unlinkSync(file);
          } catch {
            // ignore cleanup failure
          }
          resolve({ ok: false, error: 'Backup output is implausibly small; treated as failed.' });
          return;
        }
        const hash = crypto.createHash('sha256');
        const dumpBytes = fs.readFileSync(file);
        hash.update(dumpBytes);
        const sha256 = hash.digest('hex');
        fs.writeFileSync(`${file}.sha256`, `${sha256}  ${path.basename(file)}\n`, { mode: 0o600 });
        if (isObjectStorageConfigured()) {
          const remoteKey = buildObjectKey('backups', 'database', path.basename(file));
          void putObject(remoteKey, dumpBytes, 'application/octet-stream')
            .then(() => {
              const checksumBytes = Buffer.from(
                `${sha256}  ${path.basename(file)}\n`,
                'utf8'
              );
              return putObject(`${remoteKey}.sha256`, checksumBytes, 'text/plain; charset=utf-8');
            })
            .then(() => {
              resolve({
                ok: true,
                file,
                bytes: stat.size,
                sha256,
                durationMs: Date.now() - started,
                remoteKey,
                storageBackend: objectStorageProvider()
              });
            })
            .catch((uploadErr) => {
              resolve({
                ok: false,
                error: `Local backup created but object storage upload failed: ${
                  uploadErr instanceof Error ? uploadErr.message : 'unknown error'
                }`
              });
            });
          return;
        }
        resolve({
          ok: true,
          file,
          bytes: stat.size,
          sha256,
          durationMs: Date.now() - started,
          storageBackend: 'local'
        });
      } catch (err) {
        resolve({ ok: false, error: err instanceof Error ? err.message : 'backup_verification_failed' });
      }
    });
  });
}

export async function verifyBackupFile(filePath: string): Promise<{ ok: boolean; error?: string }> {
  try {
    const absolute = path.resolve(process.cwd(), filePath);
    const dir = path.resolve(process.cwd(), config.backupDir);
    if (!absolute.startsWith(dir + path.sep)) return { ok: false, error: 'Backup path is outside BACKUP_DIR.' };
    const stat = fs.statSync(absolute);
    if (stat.size < 1024) return { ok: false, error: 'Backup file is too small.' };
    const checksumFile = `${absolute}.sha256`;
    if (fs.existsSync(checksumFile)) {
      const expected = fs.readFileSync(checksumFile, 'utf8').trim().split(/\s+/)[0];
      const actual = crypto.createHash('sha256').update(fs.readFileSync(absolute)).digest('hex');
      if (expected !== actual) return { ok: false, error: 'Backup checksum mismatch.' };
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'verify_failed' };
  }
}

export interface BackupFileInfo {
  name: string;
  bytes: number;
  modifiedAt: string;
  verified: boolean;
}

export function listBackupFiles(): BackupFileInfo[] {
  const dir = path.resolve(process.cwd(), config.backupDir);
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((name) => name.endsWith('.dump'))
    .map((name) => {
      const full = path.join(dir, name);
      const stat = fs.statSync(full);
      return {
        name,
        bytes: stat.size,
        modifiedAt: stat.mtime.toISOString(),
        verified: fs.existsSync(`${full}.sha256`)
      };
    })
    .sort((a, b) => b.modifiedAt.localeCompare(a.modifiedAt));
}

export const BACKUP_RETENTION_COUNT = 3;
export const BACKUP_STARTUP_MIN_AGE_MS = 6 * 60 * 60 * 1000;

/**
 * When off-site object storage is configured, all backups are uploaded there
 * and only the newest local copy is retained on the Railway volume. This keeps
 * the app volume small while preserving multiple off-site backup versions.
 */
export function effectiveBackupRetentionCount(): number {
  return isObjectStorageConfigured() ? 1 : BACKUP_RETENTION_COUNT;
}

export function shouldRunStartupBackup(
  minAgeMs = BACKUP_STARTUP_MIN_AGE_MS,
  now = Date.now()
): boolean {
  const latest = listBackupFiles()[0];
  if (!latest) return true;
  const modifiedAt = new Date(latest.modifiedAt).getTime();
  return !Number.isFinite(modifiedAt) || now - modifiedAt >= minAgeMs;
}

/** Keep the newest local dumps and remove older files plus their checksums. */
export function pruneBackupFiles(retain = BACKUP_RETENTION_COUNT): number {
  const dir = path.resolve(process.cwd(), config.backupDir);
  if (!fs.existsSync(dir)) return 0;
  const dumps = fs
    .readdirSync(dir)
    .filter((name) => name.endsWith('.dump'))
    .map((name) => {
      const full = path.join(dir, name);
      return { name, full, mtime: fs.statSync(full).mtimeMs };
    })
    .sort((a, b) => b.mtime - a.mtime);
  let removed = 0;
  for (const dump of dumps.slice(Math.max(1, retain))) {
    try {
      fs.unlinkSync(dump.full);
      if (fs.existsSync(`${dump.full}.sha256`)) fs.unlinkSync(`${dump.full}.sha256`);
      removed += 1;
    } catch {
      // A failed prune must never break the backup run.
    }
  }
  return removed;
}


