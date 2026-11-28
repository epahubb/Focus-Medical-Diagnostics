import crypto from 'node:crypto';
import { config } from './config.ts';
import { sha256Hex, timingSafeStringEqual } from './security.ts';

const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function base32Encode(buffer: Buffer): string {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of buffer) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += BASE32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += BASE32[(value << (5 - bits)) & 31];
  return out;
}

export function base32Decode(input: string): Buffer {
  const cleaned = input.toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const char of cleaned) {
    const idx = BASE32.indexOf(char);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

/** RFC 6238 TOTP (SHA-1, 30s step, 6 digits) using Node's crypto. */
export function generateTotp(secretBase32: string, timestampMs = Date.now(), stepSeconds = 30): string {
  const key = base32Decode(secretBase32);
  const counter = Math.floor(timestampMs / 1000 / stepSeconds);
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64BE(BigInt(counter));
  const digest = crypto.createHmac('sha1', key).update(buf).digest();
  const offset = digest[digest.length - 1] & 0x0f;
  const binary =
    ((digest[offset] & 0x7f) << 24) |
    ((digest[offset + 1] & 0xff) << 16) |
    ((digest[offset + 2] & 0xff) << 8) |
    (digest[offset + 3] & 0xff);
  return String(binary % 1_000_000).padStart(6, '0');
}

export function verifyTotp(secretBase32: string, code: string, window = 1): boolean {
  const normalized = (code || '').replace(/\s+/g, '');
  if (!/^\d{6}$/.test(normalized)) return false;
  const now = Date.now();
  for (let offset = -window; offset <= window; offset += 1) {
    const candidate = generateTotp(secretBase32, now + offset * 30_000);
    if (timingSafeStringEqual(candidate, normalized)) return true;
  }
  return false;
}

export function generateMfaSecret(): string {
  return base32Encode(crypto.randomBytes(20));
}

export function buildOtpAuthUrl(email: string, secret: string): string {
  const issuer = encodeURIComponent(config.mfa.issuer);
  const label = encodeURIComponent(`${config.mfa.issuer}:${email}`);
  return `otpauth://totp/${label}?secret=${secret}&issuer=${issuer}&algorithm=SHA1&digits=6&period=30`;
}

/* --------------------------- secret encryption --------------------------- */

function encryptionKey(): Buffer {
  const material = config.secrets.mfaEncryptionKey;
  if (!material || material.length < 32) {
    throw new Error('MFA_ENCRYPTION_KEY is not configured.');
  }
  return crypto.createHash('sha256').update(material, 'utf8').digest();
}

export function encryptSecret(plaintext: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', encryptionKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1.${iv.toString('base64url')}.${ciphertext.toString('base64url')}.${tag.toString('base64url')}`;
}

export function decryptSecret(encrypted: string | null | undefined): string | null {
  if (!encrypted) return null;
  try {
    const [version, ivB64, cipherB64, tagB64] = encrypted.split('.');
    if (version !== 'v1') return null;
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      encryptionKey(),
      Buffer.from(ivB64, 'base64url')
    );
    decipher.setAuthTag(Buffer.from(tagB64, 'base64url'));
    return Buffer.concat([
      decipher.update(Buffer.from(cipherB64, 'base64url')),
      decipher.final()
    ]).toString('utf8');
  } catch {
    return null;
  }
}

/* ------------------------------ recovery codes --------------------------- */

export function generateRecoveryCodes(count = 10): { plain: string[]; hashes: string[] } {
  const plain: string[] = [];
  for (let i = 0; i < count; i += 1) {
    const raw = crypto.randomBytes(5).toString('hex').toUpperCase();
    plain.push(`${raw.slice(0, 5)}-${raw.slice(5)}`);
  }
  return { plain, hashes: plain.map((code) => sha256Hex(normalizeRecoveryCode(code))) };
}

export function normalizeRecoveryCode(code: string): string {
  return (code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function consumeRecoveryCode(
  code: string,
  storedHashes: string[] | null | undefined
): { ok: boolean; remainingHashes: string[] } {
  const hashes = Array.isArray(storedHashes) ? storedHashes : [];
  const target = sha256Hex(normalizeRecoveryCode(code));
  const idx = hashes.findIndex((h) => timingSafeStringEqual(h, target));
  if (idx === -1) return { ok: false, remainingHashes: hashes };
  return { ok: true, remainingHashes: hashes.filter((_, i) => i !== idx) };
}
