import type { Env } from './config/env.js';
import { FieldCipher, hmac, type Keys } from './lib/crypto.js';
import type { Log } from './lib/logger.js';
import type { MailDomainCheck } from './lib/mailDomain.js';
import type { Mailer, SmsSender } from './notify/channels.js';
import type { CaptchaVerifier } from './security/captcha.js';
import type { Limits } from './security/limits.js';
import type { Store } from './store/types.js';

/** Everything a service needs, passed explicitly so tests can swap any part. */
export interface Ctx {
  env: Env;
  log: Log;
  store: Store;
  keys: Keys;
  cipher: FieldCipher;
  mailer: Mailer;
  sms: SmsSender;
  limits: Limits;
  checkMailDomain: MailDomainCheck;
  verifyCaptcha: CaptchaVerifier;
  now: () => Date;
}

/** Client addresses are never stored or logged raw: only a keyed hash that cannot be reversed. */
export const hashIp = (ctx: Pick<Ctx, 'keys'>, ip: string): string => hmac(ctx.keys.hmac, 'ip', ip).slice(0, 22);
export const hashText = (ctx: Pick<Ctx, 'keys'>, text: string): string => hmac(ctx.keys.hmac, 'txt', text).slice(0, 22);

export const makeCipher = (keys: Keys): FieldCipher => new FieldCipher(keys.data);
