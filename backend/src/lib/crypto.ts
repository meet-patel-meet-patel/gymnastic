import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import type { Env } from '../config/env.js';

export interface Keys {
  /** Signs form tokens, hashes one-time codes and idempotency keys. */
  hmac: Buffer;
  /** AES-256-GCM key for personal data at rest. */
  data: Buffer;
  /** Keys the deterministic "blind indexes" used for duplicate lookups. */
  blind: Buffer;
  /** HS256 signing key for access tokens. */
  jwt: Uint8Array;
}

export function keysFrom(env: Pick<Env, 'HMAC_KEY' | 'DATA_ENCRYPTION_KEY' | 'BLIND_INDEX_KEY' | 'JWT_SECRET'>): Keys {
  return {
    hmac: Buffer.from(env.HMAC_KEY, 'base64'),
    data: Buffer.from(env.DATA_ENCRYPTION_KEY, 'base64'),
    blind: Buffer.from(env.BLIND_INDEX_KEY, 'base64'),
    jwt: new Uint8Array(Buffer.from(env.JWT_SECRET, 'base64')),
  };
}

export const sha256 = (v: string | Buffer): string => createHash('sha256').update(v).digest('hex');

export const randomToken = (bytes = 32): string => randomBytes(bytes).toString('base64url');

/** A uniformly random numeric code (no modulo bias), e.g. "042917". */
export const randomDigits = (n = 6): string => randomInt(0, 10 ** n).toString().padStart(n, '0');

/** Opaque, unguessable public identifier (128 bits). */
export const publicId = (prefix: string): string => `${prefix}_${randomToken(16)}`;

const REF_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no I, L, O, 0, 1
/** Short code the applicant can read back to us and compare with genuine emails: OSSA-7K4Q-X2MR. */
export function referenceCode(prefix = 'OSSA'): string {
  const pick = (n: number) => Array.from({ length: n }, () => REF_ALPHABET[randomInt(0, REF_ALPHABET.length)]).join('');
  return `${prefix}-${pick(4)}-${pick(4)}`;
}

export const hmac = (key: Buffer, ...parts: string[]): string => createHmac('sha256', key).update(parts.join('\u0000')).digest('base64url');

/**
 * Constant-time string comparison that does not leak length. Both sides are
 * hashed first so `timingSafeEqual` always sees equal-length buffers.
 */
export function safeEqual(a: string, b: string): boolean {
  const ha = createHash('sha256').update(a).digest();
  const hb = createHash('sha256').update(b).digest();
  return timingSafeEqual(ha, hb);
}

/**
 * Deterministic keyed hash of a normalised value. Lets us find duplicates with
 * an indexed equality lookup while the database holds no readable email, phone
 * or name. Without BLIND_INDEX_KEY the values cannot be recovered or guessed.
 */
export const blindIndex = (keys: Keys, kind: string, value: string): string => hmac(keys.blind, 'bi', kind, value);

/**
 * Authenticated encryption for personal data at rest (AES-256-GCM).
 * `aad` binds a ciphertext to its record and field, so copying an encrypted
 * value from one row to another makes decryption fail instead of succeeding.
 */
export class FieldCipher {
  constructor(
    private readonly key: Buffer,
    private readonly keyId = 'v1',
  ) {
    if (key.length !== 32) throw new Error('FieldCipher needs a 32-byte key');
  }

  encrypt(plain: string, aad: string): string {
    const iv = randomBytes(12);
    const c = createCipheriv('aes-256-gcm', this.key, iv);
    c.setAAD(Buffer.from(aad, 'utf8'));
    const ct = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
    return [this.keyId, iv.toString('base64url'), c.getAuthTag().toString('base64url'), ct.toString('base64url')].join('.');
  }

  decrypt(blob: string, aad: string): string {
    const [id, iv, tag, ct] = blob.split('.');
    if (id !== this.keyId || !iv || !tag || ct === undefined) throw new Error('unrecognised ciphertext');
    const d = createDecipheriv('aes-256-gcm', this.key, Buffer.from(iv, 'base64url'));
    d.setAAD(Buffer.from(aad, 'utf8'));
    d.setAuthTag(Buffer.from(tag, 'base64url'));
    return Buffer.concat([d.update(Buffer.from(ct, 'base64url')), d.final()]).toString('utf8');
  }
}
