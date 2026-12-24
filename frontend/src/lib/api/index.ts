import { useEffect, useState } from 'react';
import { OssaApiError, OssaClient } from './ossa-api';

/**
 * The backend, or null when VITE_API_URL is not set (the forms then fall back to
 * an email or a preview and say so). The API sleeps when idle and can take a
 * minute to wake, so requests keep trying for longer than that.
 *
 * ossa-api.ts and debounce.ts are copies of backend/client: change them there
 * and copy them here. A backend test fails if they differ.
 */
const baseUrl = import.meta.env.VITE_API_URL?.trim();
export const api = baseUrl ? new OssaClient({ baseUrl, wakeMs: 75_000 }) : null;

/** Fetch the form token early. This also wakes the server while the visitor types. Failure is harmless: sending tries again. */
export function prepareForm(): void {
  api?.prepare().catch(() => undefined);
}

/**
 * Send with one idempotency key per set of answers. Pressing send again after a
 * failure reuses the key, so a request the server did receive is never saved
 * twice. Once a request has gone through, its key is spent: sending the same
 * answers again is a new request.
 */
export function onceEach(): <P, T>(payload: P, send: (key: string) => Promise<T>) => Promise<T> {
  let last: string | undefined;
  let key = '';
  return async (payload, send) => {
    const now = JSON.stringify(payload);
    if (now !== last) {
      last = now;
      key = crypto.randomUUID();
    }
    const result = await send(key);
    if (last === now) last = undefined;
    return result;
  };
}

function wait(sec: number): string {
  if (sec < 90) return `${Math.ceil(sec)} seconds`;
  const min = Math.ceil(sec / 60);
  return min < 90 ? `${min} minutes` : `${Math.ceil(min / 60)} hours`;
}

/** What went wrong, in words for the visitor. */
export function errorText(e: unknown): string {
  if (!(e instanceof OssaApiError)) return 'Something went wrong. Please try again.';
  if (e.code === 'rate_limited' && e.retryAfterSec) return `Too many requests for now. Please try again in ${wait(e.retryAfterSec)}.`;
  return e.message;
}

/** True once `busy` has lasted long enough that the server is probably waking up. */
export function useSlow(busy: boolean, afterMs = 5000): boolean {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!busy) return;
    const t = setTimeout(() => setSlow(true), afterMs);
    return () => {
      clearTimeout(t);
      setSlow(false);
    };
  }, [busy, afterMs]);
  return slow;
}
