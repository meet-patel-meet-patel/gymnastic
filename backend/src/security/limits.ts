import type { Redis } from 'ioredis';
import { RateLimiterMemory, RateLimiterRedis, RateLimiterRes, type RateLimiterAbstract } from 'rate-limiter-flexible';
import { tooMany } from '../lib/errors.js';

export interface Policy {
  /** Allowed actions per window. */
  points: number;
  /** Window length in seconds. */
  duration: number;
}

/**
 * Every limit in one table, so what the service tolerates can be read, reviewed
 * and tuned in one place. Keys in parentheses are what each limit counts by.
 */
export const DEFAULT_POLICIES = {
  global: { points: 600, duration: 600 }, //                 (ip) every request
  form_token: { points: 30, duration: 600 }, //              (ip) fetching form tokens
  submit_ip: { points: 5, duration: 3600 }, //               (ip) application submissions
  visit_ip: { points: 5, duration: 3600 }, //                (ip) visit requests
  visit_identity: { points: 3, duration: 86_400 }, //        (email) visit requests about one person
  submit_burst: { points: 1, duration: 2 }, //               (ip) server-side debounce: one submission per 2 s
  submit_identity: { points: 3, duration: 86_400 }, //       (email or phone) submissions about one person
  otp_dest_email: { points: 5, duration: 86_400 }, //        (email) codes sent to one mailbox
  otp_dest_phone: { points: 3, duration: 86_400 }, //        (phone) codes sent to one number
  otp_app: { points: 6, duration: 3600 }, //                 (application) sends of any code
  sms_ip: { points: 10, duration: 86_400 }, //               (ip) texts triggered
  sms_budget: { points: 500, duration: 86_400 }, //          (everyone) hard daily ceiling on texts: caps SMS-pumping cost
  dup_notice: { points: 1, duration: 86_400 }, //            (email) "you already applied" notices
  verify_ip: { points: 30, duration: 900 }, //               (ip) code entry attempts
  verify_app: { points: 20, duration: 3600 }, //             (application) code entry attempts
  login_ip: { points: 20, duration: 900 }, //                (ip) failed staff logins
  login_account: { points: 5, duration: 900 }, //            (account) failed staff logins
  mfa_ip: { points: 20, duration: 900 }, //                  (ip) failed second-factor attempts
  mfa_token: { points: 5, duration: 300 }, //                (login attempt) failed second-factor attempts
  refresh_ip: { points: 60, duration: 900 }, //              (ip) session refreshes with a token we do not know
  refresh_session: { points: 60, duration: 900 }, //         (session) session refreshes
  password_change: { points: 5, duration: 3600 }, //         (user) password change attempts
  admin_user: { points: 300, duration: 900 }, //             (user) staff API calls
} as const satisfies Record<string, Policy>;

export type PolicyName = keyof typeof DEFAULT_POLICIES;

export interface ThrottleConfig {
  /** Requests per window that pass at full speed. */
  delayAfter: number;
  /** Extra delay added per request beyond that. */
  delayMs: number;
  maxDelayMs: number;
  windowSec: number;
}
export const DEFAULT_THROTTLE: ThrottleConfig = { delayAfter: 5, delayMs: 250, maxDelayMs: 3000, windowSec: 60 };

export interface LimitsOptions {
  redis?: Redis | null;
  policies?: Partial<Record<PolicyName, Policy>>;
  throttle?: Partial<ThrottleConfig>;
}

/**
 * Rate limiting and throttling.
 *  - `consume`   counts an action and rejects (429) once the window is full.
 *  - `guard/fail/succeed` limit only *failures* (logins), so a real user is never
 *    punished for signing in correctly.
 *  - `throttleDelay` slows a client down progressively instead of blocking it.
 *
 * Backed by Redis when available (shared across instances), with an in-process
 * limiter as insurance if Redis is down — degraded, but never unprotected.
 */
export class Limits {
  private readonly policies: Record<PolicyName, Policy>;
  private readonly throttleCfg: ThrottleConfig;
  private readonly limiters = new Map<string, RateLimiterAbstract>();
  private readonly redis: Redis | null;

  constructor(opts: LimitsOptions = {}) {
    this.policies = { ...DEFAULT_POLICIES, ...opts.policies };
    this.throttleCfg = { ...DEFAULT_THROTTLE, ...opts.throttle };
    this.redis = opts.redis ?? null;
  }

  private limiter(name: string, p: Policy): RateLimiterAbstract {
    let l = this.limiters.get(name);
    if (!l) {
      const memory = new RateLimiterMemory({ keyPrefix: `rl:${name}`, points: p.points, duration: p.duration });
      l = this.redis
        ? new RateLimiterRedis({ storeClient: this.redis, keyPrefix: `rl:${name}`, points: p.points, duration: p.duration, rejectIfRedisNotReady: true, insuranceLimiter: memory })
        : memory;
      this.limiters.set(name, l);
    }
    return l;
  }

  private get(name: PolicyName): { l: RateLimiterAbstract; p: Policy } {
    const p = this.policies[name];
    return { l: this.limiter(name, p), p };
  }

  async consume(name: PolicyName, key: string, points = 1): Promise<void> {
    const { l } = this.get(name);
    try {
      await l.consume(key, points);
    } catch (e) {
      if (e instanceof RateLimiterRes) throw tooMany(e.msBeforeNext / 1000);
      throw e;
    }
  }

  /** Reject if the key has already used up its failures, without counting this call. */
  async guard(name: PolicyName, key: string): Promise<void> {
    const { l, p } = this.get(name);
    const res = await l.get(key);
    if (res && res.consumedPoints >= p.points) throw tooMany(res.msBeforeNext / 1000);
  }

  async fail(name: PolicyName, key: string): Promise<void> {
    await this.get(name).l.penalty(key, 1);
  }

  async succeed(name: PolicyName, key: string): Promise<void> {
    await this.get(name).l.delete(key);
  }

  /** Milliseconds to hold this request back. 0 while the client is under the free allowance. */
  async throttleDelay(group: string, key: string): Promise<number> {
    const c = this.throttleCfg;
    const l = this.limiter(`throttle:${group}`, { points: Number.MAX_SAFE_INTEGER, duration: c.windowSec });
    const res = await l.consume(key, 1);
    const over = res.consumedPoints - c.delayAfter;
    return over > 0 ? Math.min(c.maxDelayMs, over * c.delayMs) : 0;
  }
}
