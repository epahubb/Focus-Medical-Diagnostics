#!/usr/bin/env node
/**
 * Verifies a fmdghana backup file and its recorded SHA-256 checksum.
 * Usage: npm run verify-backup -- ./data/backups/fmdghana-....dump
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const input = process.argv[2];
if (!input) {
  console.error('Usage: node scripts/verify-backup.mjs <backup-file>');
  process.exit(2);
}
const file = path.resolve(process.cwd(), input);
const backupRoot = path.resolve(process.cwd(), process.env.BACKUP_DIR || './data/backups');
if (!file.startsWith(backupRoot + path.sep)) {
  console.error('Refusing to read a file outside BACKUP_DIR.');
  process.exit(2);
}
if (!fs.existsSync(file)) {
  console.error('Backup file not found.');
  process.exit(2);
}
const stat = fs.statSync(file);
if (stat.size < 1024) {
  console.error('Backup file is implausibly small.');
  process.exit(1);
}
const actual = crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const checksumFile = `${file}.sha256`;
if (fs.existsSync(checksumFile)) {
  const expected = fs.readFileSync(checksumFile, 'utf8').trim().split(/\s+/)[0];
  if (expected !== actual) {
    console.error('Checksum mismatch. Do not restore this backup.');
    process.exit(1);
  }
}
console.log(JSON.stringify({ ok: true, file, bytes: stat.size, sha256: actual }, null, 2));
