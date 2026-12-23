import { AppError, tooMany } from '../lib/errors.js';
import { hmac, randomDigits, safeEqual } from '../lib/crypto.js';
import type { Ctx } from '../context.js';
import { otpEmail, smsText } from '../notify/templates.js';
import type { Channel } from '../store/types.js';

export type CodeCheck = 'ok' | 'invalid' | 'expired' | 'locked';

/**
 * One-time codes for email and phone.
 *  - 6 digits from a CSPRNG; only an HMAC of the code is stored
 *  - valid for OTP_TTL_SEC, at most OTP_MAX_ATTEMPTS guesses (counted atomically)
 *  - a new code replaces the old; sends are throttled by cooldown and an hourly cap
 *  - comparison is constant-time
 */
export class OtpService {
  constructor(private readonly ctx: Ctx) {}

  private hash(appId: string, channel: Channel, code: string): string {
    return hmac(this.ctx.keys.hmac, 'otp', appId, channel, code);
  }

  /**
   * Create and store a code, then deliver it without making the caller wait on the mail server.
   * With `to === null` nothing is delivered: the same state (cooldown, hourly cap, attempt counter)
   * is kept for decoy applications so they cannot be told apart from real ones.
   */
  async issue(appId: string, channel: Channel, to: string | null, firstName: string, reference: string): Promise<void> {
    const { env, store } = this.ctx;
    const now = this.ctx.now();
    const code = randomDigits(6);
    const r = await store.challenges.issue(appId, channel, {
      codeHash: this.hash(appId, channel, code),
      expiresAt: new Date(now.getTime() + env.OTP_TTL_SEC * 1000),
      maxAttempts: env.OTP_MAX_ATTEMPTS,
      now,
      cooldownMs: env.OTP_RESEND_COOLDOWN_SEC * 1000,
      maxSendsPerHour: 3,
    });
    if (!r.ok) {
      throw r.reason === 'cooldown'
        ? new AppError(429, 'resend_too_soon', `Please wait ${r.retryAfterSec} seconds before asking for another code.`, { retryAfterSec: r.retryAfterSec })
        : tooMany(r.retryAfterSec, 'Too many codes have been requested. Please try again later.');
    }
    if (to !== null) void this.deliver(channel, to, firstName, code, reference);
  }

  private async deliver(channel: Channel, to: string, firstName: string, code: string, reference: string): Promise<void> {
    const { env, mailer, sms, log } = this.ctx;
    const minutes = Math.round(env.OTP_TTL_SEC / 60);
    try {
      if (channel === 'email') await mailer.send(to, otpEmail({ site: env.SITE_NAME, firstName, code, reference, minutes }));
      else await sms.send(to, smsText(env.SITE_NAME, code, minutes));
    } catch (err) {
      // The applicant can ask for another code; the failure is for operators.
      log.error({ err, channel }, 'code delivery failed');
    }
  }

  async check(appId: string, channel: Channel, code: string): Promise<CodeCheck> {
    const attempt = await this.ctx.store.challenges.beginAttempt(appId, channel, this.ctx.now());
    if (attempt.state === 'locked') return 'locked';
    if (attempt.state === 'expired') return 'expired';
    if (attempt.state !== 'ok') return 'invalid';
    if (!safeEqual(this.hash(appId, channel, code), attempt.codeHash)) return 'invalid';
    return (await this.ctx.store.challenges.consume(appId, channel, this.ctx.now())) ? 'ok' : 'invalid';
  }

  /** Same cost as a real check, used when the application does not exist, so timing says nothing. */
  fakeCheck(code: string): void {
    safeEqual(this.hash('none', 'email', code), this.hash('none', 'email', '000000'));
  }
}
