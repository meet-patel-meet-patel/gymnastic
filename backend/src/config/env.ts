import { randomBytes } from 'node:crypto';
import { z } from 'zod';

const flag = (def: boolean) =>
  z
    .enum(['true', 'false'])
    .default(def ? 'true' : 'false')
    .transform((v) => v === 'true');

const list = z
  .string()
  .default('')
  .transform((s) =>
    s
      .split(',')
      .map((x) => x.trim())
      .filter(Boolean),
  );

/** A 32-byte secret, base64 encoded. `npm run gen-secrets` prints four. */
const secret = z.string().refine((v) => {
  try {
    return Buffer.from(v, 'base64').length === 32;
  } catch {
    return false;
  }
}, 'must be 32 random bytes encoded as base64 (run `npm run gen-secrets`)');

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(8080),
  HOST: z.string().default('0.0.0.0'),
  /** Number of reverse proxies in front of the app (0 = none). Never "true": that trusts client-supplied headers. */
  TRUST_PROXY: z.coerce.number().int().min(0).max(5).default(0),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),

  SITE_NAME: z.string().default('MEET'),
  /** The frontend's public origin. Used in email footers; never built from user input. */
  PUBLIC_BASE_URL: z.url().default('http://localhost:5173'),
  CORS_ORIGINS: list,

  DATA_STORE: z.enum(['memory', 'mongo']).default('memory'),
  MONGO_URI: z.string().optional(),
  REDIS_URL: z.string().optional(),
  ALLOW_MEMORY_LIMITER: flag(false),

  JWT_SECRET: secret.optional(),
  HMAC_KEY: secret.optional(),
  DATA_ENCRYPTION_KEY: secret.optional(),
  BLIND_INDEX_KEY: secret.optional(),

  MAIL_DRIVER: z.enum(['console', 'smtp']).default('console'),
  MAIL_FROM: z.string().default('MEET <hello@meet.example>'),
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().int().default(587),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  SMTP_SECURE: flag(false),
  STAFF_NOTIFY_EMAIL: z.string().optional(),

  SMS_DRIVER: z.enum(['console', 'twilio']).default('console'),
  TWILIO_ACCOUNT_SID: z.string().optional(),
  TWILIO_AUTH_TOKEN: z.string().optional(),
  TWILIO_FROM: z.string().optional(),
  /** ISO regions we are willing to text. Limits SMS-pumping fraud and cost. */
  ALLOWED_PHONE_REGIONS: list,
  DEFAULT_PHONE_REGION: z.string().length(2).default('IN'),
  REQUIRE_PHONE_VERIFICATION: flag(true),
  SMS_DAILY_BUDGET: z.coerce.number().int().min(1).default(500),

  CAPTCHA_PROVIDER: z.enum(['none', 'turnstile', 'hcaptcha']).default('none'),
  CAPTCHA_SECRET: z.string().optional(),
  EMAIL_DNS_CHECK: z.enum(['off', 'warn', 'enforce']).default('warn'),
  /** Optional path to a maintained list of disposable-mail domains, one per line. */
  DISPOSABLE_DOMAINS_FILE: z.string().optional(),

  MIN_FORM_AGE_MS: z.coerce.number().int().min(0).default(2500),
  FORM_TOKEN_MAX_AGE_MS: z.coerce.number().int().default(2 * 60 * 60 * 1000),
  OTP_TTL_SEC: z.coerce.number().int().min(60).max(1800).default(600),
  OTP_MAX_ATTEMPTS: z.coerce.number().int().min(3).max(10).default(5),
  OTP_RESEND_COOLDOWN_SEC: z.coerce.number().int().min(15).default(60),
  PENDING_TTL_HOURS: z.coerce.number().int().min(1).default(24),

  REQUIRE_ADMIN_MFA: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === 'true')),
  ACCESS_TOKEN_TTL_SEC: z.coerce.number().int().min(60).max(3600).default(900),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(60).default(14),
  HIBP_CHECK: flag(false),
  /**
   * Lets the owner make a staff account from the website (POST /auth/setup), or open one
   * again after a lost password or phone. At least 16 characters; each code works once.
   */
  STAFF_SETUP_CODE: z.string().trim().optional(),
});

export interface Env extends Omit<z.infer<typeof schema>, 'JWT_SECRET' | 'HMAC_KEY' | 'DATA_ENCRYPTION_KEY' | 'BLIND_INDEX_KEY' | 'REQUIRE_ADMIN_MFA'> {
  JWT_SECRET: string;
  HMAC_KEY: string;
  DATA_ENCRYPTION_KEY: string;
  BLIND_INDEX_KEY: string;
  REQUIRE_ADMIN_MFA: boolean;
  isProd: boolean;
  /** Names of secrets that were generated for this process because none were configured. */
  ephemeralSecrets: string[];
}

export class ConfigError extends Error {}

/**
 * Parse and validate configuration. Throws `ConfigError` listing every problem,
 * so a bad deployment fails at boot rather than running half-secured.
 */
export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const parsed = schema.safeParse(source);
  if (!parsed.success) {
    throw new ConfigError(parsed.error.issues.map((i) => `${i.path.join('.') || 'env'}: ${i.message}`).join('\n'));
  }
  const raw = parsed.data;
  const isProd = raw.NODE_ENV === 'production';
  const problems: string[] = [];
  const ephemeralSecrets: string[] = [];

  const need = (name: 'JWT_SECRET' | 'HMAC_KEY' | 'DATA_ENCRYPTION_KEY' | 'BLIND_INDEX_KEY'): string => {
    const v = raw[name];
    if (v) return v;
    if (isProd) {
      problems.push(`${name} is required in production`);
      return '';
    }
    ephemeralSecrets.push(name);
    return randomBytes(32).toString('base64');
  };
  const JWT_SECRET = need('JWT_SECRET');
  const HMAC_KEY = need('HMAC_KEY');
  const DATA_ENCRYPTION_KEY = need('DATA_ENCRYPTION_KEY');
  const BLIND_INDEX_KEY = need('BLIND_INDEX_KEY');
  if (isProd && JWT_SECRET && HMAC_KEY && DATA_ENCRYPTION_KEY && BLIND_INDEX_KEY && new Set([JWT_SECRET, HMAC_KEY, DATA_ENCRYPTION_KEY, BLIND_INDEX_KEY]).size !== 4) {
    problems.push('JWT_SECRET, HMAC_KEY, DATA_ENCRYPTION_KEY and BLIND_INDEX_KEY must all be different');
  }

  if (raw.DATA_STORE === 'mongo' && !raw.MONGO_URI) problems.push('MONGO_URI is required when DATA_STORE=mongo');
  if (raw.MAIL_DRIVER === 'smtp' && (!raw.SMTP_HOST || !raw.MAIL_FROM)) problems.push('SMTP_HOST is required when MAIL_DRIVER=smtp');
  if (raw.SMS_DRIVER === 'twilio' && (!raw.TWILIO_ACCOUNT_SID || !raw.TWILIO_AUTH_TOKEN || !raw.TWILIO_FROM)) {
    problems.push('TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN and TWILIO_FROM are required when SMS_DRIVER=twilio');
  }
  if (raw.CAPTCHA_PROVIDER !== 'none' && !raw.CAPTCHA_SECRET) problems.push('CAPTCHA_SECRET is required when CAPTCHA_PROVIDER is set');
  for (const o of raw.CORS_ORIGINS) {
    if (o === '*' || o === 'null') problems.push('CORS_ORIGINS may not contain "*" or "null"');
    else {
      try {
        const u = new URL(o);
        if (u.origin !== o) problems.push(`CORS_ORIGINS entry "${o}" must be a bare origin such as https://ossa.example`);
      } catch {
        problems.push(`CORS_ORIGINS entry "${o}" is not a valid origin`);
      }
    }
  }

  if (isProd) {
    if (raw.DATA_STORE !== 'mongo') problems.push('DATA_STORE must be "mongo" in production');
    if (raw.MAIL_DRIVER === 'console') problems.push('MAIL_DRIVER must be "smtp" in production');
    if (raw.REQUIRE_PHONE_VERIFICATION && raw.SMS_DRIVER === 'console') problems.push('SMS_DRIVER must be "twilio" in production while REQUIRE_PHONE_VERIFICATION=true');
    if (raw.CORS_ORIGINS.length === 0) problems.push('CORS_ORIGINS must list the frontend origin(s) in production');
    if (raw.CORS_ORIGINS.some((o) => !o.startsWith('https://'))) problems.push('CORS_ORIGINS must be https:// in production');
    if (!raw.PUBLIC_BASE_URL.startsWith('https://')) problems.push('PUBLIC_BASE_URL must be https:// in production');
    if (!raw.REDIS_URL && !raw.ALLOW_MEMORY_LIMITER) problems.push('REDIS_URL is required in production so rate limits are shared between instances (or set ALLOW_MEMORY_LIMITER=true for a single instance)');
    if (raw.TRUST_PROXY === 0) problems.push('TRUST_PROXY is 0: behind a load balancer every client would share one IP and one rate limit. Set the number of proxies in front of the app');
    if (raw.REQUIRE_ADMIN_MFA === false) problems.push('REQUIRE_ADMIN_MFA=false is not allowed in production');
    if (raw.EMAIL_DNS_CHECK === 'off') problems.push('EMAIL_DNS_CHECK=off is not recommended in production; use "warn" or "enforce"');
    if (!raw.STAFF_NOTIFY_EMAIL) problems.push('STAFF_NOTIFY_EMAIL is required in production');
  }

  if (problems.length) throw new ConfigError(problems.join('\n'));

  return {
    ...raw,
    JWT_SECRET,
    HMAC_KEY,
    DATA_ENCRYPTION_KEY,
    BLIND_INDEX_KEY,
    REQUIRE_ADMIN_MFA: raw.REQUIRE_ADMIN_MFA ?? isProd,
    isProd,
    ephemeralSecrets,
  };
}
