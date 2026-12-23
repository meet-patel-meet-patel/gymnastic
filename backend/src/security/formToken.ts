import { randomToken, hmac, safeEqual, type Keys } from '../lib/crypto.js';

/**
 * A signed, time-stamped ticket the page fetches when the form opens and sends
 * back with the submission. A script that posts straight to the API has none,
 * and one that fetches a ticket and posts instantly is rejected as too fast.
 * It stops lazy bots; it does not replace the CAPTCHA for determined ones.
 */
export function issueFormToken(keys: Keys, now: Date): string {
  const ts = now.getTime().toString(36);
  const nonce = randomToken(12);
  return `${ts}.${nonce}.${hmac(keys.hmac, 'form', ts, nonce)}`;
}

export type FormTokenCheck = { ok: true; nonce: string } | { ok: false; reason: 'invalid' | 'too_fast' | 'expired' };

export function checkFormToken(keys: Keys, token: string | undefined, now: Date, o: { minAgeMs: number; maxAgeMs: number }): FormTokenCheck {
  const parts = (token ?? '').split('.');
  if (parts.length !== 3 || token!.length > 200) return { ok: false, reason: 'invalid' };
  const [ts, nonce, sig] = parts as [string, string, string];
  if (!safeEqual(hmac(keys.hmac, 'form', ts, nonce), sig)) return { ok: false, reason: 'invalid' };
  const age = now.getTime() - parseInt(ts, 36);
  if (!Number.isFinite(age) || age < 0) return { ok: false, reason: 'invalid' };
  if (age < o.minAgeMs) return { ok: false, reason: 'too_fast' };
  if (age > o.maxAgeMs) return { ok: false, reason: 'expired' };
  return { ok: true, nonce };
}
