#!/usr/bin/env node
/**
 * Real PostgreSQL logical backup with pg_dump and SHA-256 verification.
 * Usage: npm run backup
 * Requires: pg_dump on PATH and DATABASE_URL.
 * Never reports success without a non-trivial output file.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import 'dotenv/config';

const databaseUrl = (process.env.DATABASE_URL || '').trim();
if (!/^postgres(ql)?:\/\//i.test(databaseUrl)) {
  console.error('DATABASE_URL must be a postgres:// connection string.');
  process.exit(1);
}

const backupDir = path.resolve(process.cwd(), process.env.BACKUP_DIR || './data/backups');
fs.mkdirSync(backupDir, { recursive: true, mode: 0o700 });
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const file = path.join(backupDir, `teapcare-${stamp}.dump`);

function resolvePgBin(name) {
  if (process.env.PG_BIN_DIR) return path.join(process.env.PG_BIN_DIR, name);
  if (process.platform === 'win32') {
    for (const dir of [
      'C:/Program Files/PostgreSQL/18/bin',
      'C:/Program Files/PostgreSQL/17/bin',
      'C:/Program Files/PostgreSQL/16/bin'
    ]) {
      const candidate = path.join(dir, `${name}.exe`);
      if (fs.existsSync(candidate)) return candidate;
    }
  }
  return name;
}

const parsedUrl = new URL(databaseUrl);
const childEnv = { ...process.env };
if (parsedUrl.password) childEnv.PGPASSWORD = decodeURIComponent(parsedUrl.password);

const result = spawnSync(
  resolvePgBin('pg_dump'),
  ['--format=custom', '--no-owner', '--no-password', '--dbname', databaseUrl, '--file', file],
  { stdio: 'inherit', env: childEnv }
);

if (result.error) {
  console.error(`pg_dump could not start: ${result.error.message}`);
  process.exit(1);
}
if (result.status !== 0) {
  console.error(`pg_dump failed with exit code ${result.status}`);
  process.exit(1);
}

const stat = fs.statSync(file);
if (stat.size < 1024) {
  console.error('Backup output is implausibly small; treating as failure.');
  fs.unlinkSync(file);
  process.exit(1);
}

const hash = crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
fs.writeFileSync(`${file}.sha256`, `${hash}  ${path.basename(file)}\n`, { mode: 0o600 });
console.log(JSON.stringify({ ok: true, file, bytes: stat.size, sha256: hash }, null, 2));

