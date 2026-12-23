import type { Env } from '../config/env.js';

export type CaptchaVerifier = (token: string | undefined, ip: string) => Promise<boolean>;

const ENDPOINTS = {
  turnstile: 'https://challenges.cloudflare.com/turnstile/v0/siteverify',
  hcaptcha: 'https://api.hcaptcha.com/siteverify',
} as const;

/**
 * Server-side verification of a Turnstile or hCaptcha token. Fails closed: a
 * missing token, a network error or a timeout all count as "not human".
 * (Tested against a stubbed fetch; see docs/DEPLOY.md for a live smoke test.)
 */
export function makeCaptchaVerifier(env: Pick<Env, 'CAPTCHA_PROVIDER' | 'CAPTCHA_SECRET'>, fetchImpl: typeof fetch = fetch): CaptchaVerifier {
  if (env.CAPTCHA_PROVIDER === 'none') return async () => true;
  const url = ENDPOINTS[env.CAPTCHA_PROVIDER];
  return async (token, ip) => {
    if (!token || token.length > 4096) return false;
    try {
      const res = await fetchImpl(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ secret: env.CAPTCHA_SECRET ?? '', response: token, remoteip: ip }),
        signal: AbortSignal.timeout(4000),
      });
      if (!res.ok) return false;
      const body = (await res.json()) as { success?: unknown };
      return body.success === true;
    } catch {
      return false;
    }
  };
}
