import { OssaAdminClient } from '../lib/api/ossa-api';

const baseUrl = import.meta.env.VITE_API_URL?.trim();

/**
 * The API for staff, or null when VITE_API_URL is not set. The site and the API live on two
 * domains, and browsers refuse a cookie from the other one. So the three routes that deal with
 * the cookie go through our own domain: see `rewrites` in vercel.json, and vite.config.ts.
 */
export const client = baseUrl ? new OssaAdminClient({ baseUrl, sessionUrl: '', wakeMs: 75_000 }) : null;

const KEY = 'meet:admin';
/** Was somebody signed in here before? Only decides whether to show the form at once or to ask the server first. */
export function wasHere(): boolean {
  try {
    return localStorage.getItem(KEY) !== null;
  } catch {
    return true;
  }
}
export function remember(here: boolean) {
  try {
    if (here) localStorage.setItem(KEY, '1');
    else localStorage.removeItem(KEY);
  } catch {
    /* no storage: we ask the server every time */
  }
}
