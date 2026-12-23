import { createHmac, randomBytes, randomInt } from 'node:crypto';
import { sha256 } from '../lib/crypto.js';

/** RFC 4648 base32, no padding: the alphabet authenticator apps expect. */
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function base32Encode(buf: Buffer): string {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += ALPHABET[(value << (5 - bits)) & 31];
  return out;
}

export function base32Decode(s: string): Buffer {
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const ch of s.toUpperCase().replace(/=+$/, '')) {
    const idx = ALPHABET.indexOf(ch);
    if (idx < 0) throw new Error('invalid base32');
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

export const newTotpSecret = (): string => base32Encode(randomBytes(20));

/** RFC 4226 HOTP with SHA-1, 6 digits. */
function hotp(secret: Buffer, counter: number): string {
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(counter));
  const h = createHmac('sha1', secret).update(msg).digest();
  const offset = h[h.length - 1]! & 0xf;
  const bin = ((h[offset]! & 0x7f) << 24) | (h[offset + 1]! << 16) | (h[offset + 2]! << 8) | h[offset + 3]!;
  return (bin % 1_000_000).toString().padStart(6, '0');
}

export const STEP_SECONDS = 30;
export const stepAt = (nowMs: number): number => Math.floor(nowMs / 1000 / STEP_SECONDS);

/**
 * Check a 6-digit code against the current step and one step either side (clock
 * drift). Returns the matched step so the caller can refuse to accept it again
 * (replay), or null.
 */
export function verifyTotp(secretB32: string, code: string, nowMs: number, lastUsedStep = -1): number | null {
  if (!/^\d{6}$/.test(code)) return null;
  const secret = base32Decode(secretB32);
  const current = stepAt(nowMs);
  let match: number | null = null;
  // Check every candidate (no early exit) so timing does not reveal which step matched.
  for (const step of [current - 1, current, current + 1]) {
    if (hotp(secret, step) === code && step > lastUsedStep) match = step;
  }
  return match;
}

export const totpAt = (secretB32: string, nowMs: number): string => hotp(base32Decode(secretB32), stepAt(nowMs));

export const otpauthUri = (issuer: string, account: string, secretB32: string): string =>
  `otpauth://totp/${encodeURIComponent(issuer)}:${encodeURIComponent(account)}?secret=${secretB32}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=${STEP_SECONDS}`;

/* ---- single-use recovery codes: 10 characters of base32, shown once, stored hashed ---- */

const RECOVERY_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export function newRecoveryCodes(n = 8): string[] {
  return Array.from({ length: n }, () => {
    const raw = Array.from({ length: 10 }, () => RECOVERY_CHARS[randomInt(0, RECOVERY_CHARS.length)]).join('');
    return `${raw.slice(0, 5)}-${raw.slice(5)}`;
  });
}
export const normalizeRecovery = (code: string): string => code.toUpperCase().replace(/[^A-Z0-9]/g, '');
export const looksLikeRecovery = (code: string): boolean => normalizeRecovery(code).length === 10;
export const hashRecovery = (code: string): string => sha256(`recovery:${normalizeRecovery(code)}`);
