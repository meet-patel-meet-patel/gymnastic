import type { Request } from 'express';
import type { Ctx } from '../context.js';
import { hmac } from '../lib/crypto.js';
import { AppError } from '../lib/errors.js';

export interface Outcome {
  status: number;
  body: unknown;
  replayed: boolean;
}

const KEY_RE = /^[A-Za-z0-9_-]{16,128}$/;
/** An explicit key is remembered for a day (safe for retries after a crash). A header-less repeat only counts as a double-click for two minutes. */
const TTL_EXPLICIT_MS = 24 * 3_600_000;
const TTL_AUTO_MS = 2 * 60_000;
const LOCK_MS = 30_000;

/** Stable JSON: object keys sorted so `{a,b}` and `{b,a}` fingerprint identically. */
function canonical(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonical).join(',')}]`;
  if (v && typeof v === 'object') {
    return `{${Object.entries(v as Record<string, unknown>)
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([k, x]) => `${JSON.stringify(k)}:${canonical(x)}`)
      .join(',')}}`;
  }
  return JSON.stringify(v) ?? 'null';
}

/**
 * Debounce at the server. The same logical request is executed once:
 *  - a repeat with the same `Idempotency-Key` (a retry, a double click, a flaky
 *    network) gets the first response back and does no new work;
 *  - a repeat while the first is still running gets 409;
 *  - the same key with a different body is rejected as a client bug;
 *  - without a header, an identical body from the same client within two
 *    minutes counts as the same request.
 * Failures are not remembered, so a corrected retry is allowed.
 */
export async function runIdempotent(ctx: Ctx, req: Request, scope: string, body: unknown, fn: () => Promise<{ status: number; body: unknown }>): Promise<Outcome> {
  const header = req.get('idempotency-key');
  if (header !== undefined && !KEY_RE.test(header)) throw new AppError(400, 'invalid_idempotency_key', 'Idempotency-Key must be 16 to 128 URL-safe characters.');
  const fingerprint = hmac(ctx.keys.hmac, 'idem-fp', scope, canonical(body));
  const key = header ? hmac(ctx.keys.hmac, 'idem', scope, header) : hmac(ctx.keys.hmac, 'idem-auto', scope, req.ipHash, fingerprint);
  const now = ctx.now();
  const ttl = header ? TTL_EXPLICIT_MS : TTL_AUTO_MS;

  const begin = await ctx.store.idempotency.begin(key, fingerprint, now, LOCK_MS, ttl);
  if (begin.kind === 'replay') return { status: begin.status, body: JSON.parse(begin.body) as unknown, replayed: true };
  if (begin.kind === 'in_flight') throw new AppError(409, 'request_in_progress', 'This request is already being processed.', { retryAfterSec: 1 });
  if (begin.kind === 'mismatch') throw new AppError(422, 'idempotency_key_reuse', 'That Idempotency-Key was already used with different content.');

  let out: { status: number; body: unknown };
  try {
    out = await fn();
  } catch (e) {
    await ctx.store.idempotency.abort(key).catch(() => undefined);
    throw e;
  }
  if (out.status < 200 || out.status >= 300) {
    await ctx.store.idempotency.abort(key);
    return { ...out, replayed: false };
  }
  // The work is done and saved. If only remembering the answer fails, give the answer anyway: an error
  // here would make the client send again and save a second copy. The claim stays in place, so a repeat
  // is told to wait rather than run again.
  try {
    await ctx.store.idempotency.complete(key, out.status, JSON.stringify(out.body), ctx.now(), ttl);
  } catch (err) {
    ctx.log.error({ err, requestId: req.id }, 'could not remember the result of a finished request');
  }
  return { ...out, replayed: false };
}
