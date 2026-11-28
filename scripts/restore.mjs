#!/usr/bin/env node
/**
 * Restores a verified backup into a PostgreSQL database.
 *
 * Safety:
 *  - CONFIRM_RESTORE=YES is mandatory.
 *  - Restores into RESTORE_DATABASE_URL, never DATABASE_URL, unless the operator
 *    explicitly sets ALLOW_RESTORE_INTO_DATABASE_URL=true.
 *  - The target must be an empty/new database; this script does not drop data.
 *
 * Usage:
 *   CONFIRM_RESTORE=YES RESTORE_DATABASE_URL=postgresql://... \
 *     node scripts/restore.mjs ./data/backups/teapcare-....dump
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

if (process.env.CONFIRM_RESTORE !== 'YES') {
  console.error('Set CONFIRM_RESTORE=YES to proceed.');
  process.exit(2);
}

const input = process.argv[2];
if (!input) {
  console.error('Usage: node scripts/restore.mjs <backup-file>');
  process.exit(2);
}
const file = path.resolve(process.cwd(), input);
if (!fs.existsSync(file)) {
  console.error('Backup file not found.');
  process.exit(2);
}

const target = (process.env.RESTORE_DATABASE_URL || '').trim();
if (!/^postgres(ql)?:\/\//i.test(target)) {
  console.error('RESTORE_DATABASE_URL must be a postgres:// connection string.');
  process.exit(2);
}
if (target === (process.env.DATABASE_URL || '').trim() && process.env.ALLOW_RESTORE_INTO_DATABASE_URL !== 'true') {
  console.error('Refusing to restore into the live DATABASE_URL. Use a separate target database.');
  process.exit(2);
}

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

const parsedUrl = new URL(target);
const childEnv = { ...process.env };
if (parsedUrl.password) childEnv.PGPASSWORD = decodeURIComponent(parsedUrl.password);

const migrate = spawnSync(
  resolvePgBin('pg_restore'),
  ['--format=custom', '--no-owner', '--no-password', '--single-transaction', '--dbname', target, file],
  { stdio: 'inherit', env: childEnv }
);

if (migrate.error) {
  console.error(`pg_restore could not start: ${migrate.error.message}`);
  process.exit(1);
}
if (migrate.status !== 0) {
  console.error(`pg_restore failed with exit code ${migrate.status}`);
  process.exit(1);
}

console.log(JSON.stringify({ ok: true, restoredInto: target.replace(/:[^:@/]+@/, ':***@'), file }, null, 2));

