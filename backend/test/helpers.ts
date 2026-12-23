import request from 'supertest';
import type { Express } from 'express';
import { buildServices, createApp, type Services } from '../src/app.js';
import { hashPassword } from '../src/auth/password.js';
import { loadEnv, type Env } from '../src/config/env.js';
import { makeCipher, type Ctx } from '../src/context.js';
import { keysFrom, publicId } from '../src/lib/crypto.js';
import { createLogger } from '../src/lib/logger.js';
import { MemoryOutbox } from '../src/notify/channels.js';
import { Limits, type LimitsOptions } from '../src/security/limits.js';
import { createMemoryStore } from '../src/store/memory.js';
import type { Role } from '../src/store/types.js';

export const ORIGIN = 'https://ossa.test';
export const STRONG_PASSWORD = 'Granite-Harbour-2291!';

export interface Harness {
  ctx: Ctx;
  env: Env;
  app: Express;
  services: Services;
  outbox: MemoryOutbox;
  clock: { now: number };
}

export interface HarnessOptions {
  env?: Record<string, string>;
  limits?: LimitsOptions;
  captcha?: Ctx['verifyCaptcha'];
  mailDomain?: Ctx['checkMailDomain'];
}

/** A complete app on the in-memory store, a recording outbox and a controllable clock. Limits are generous unless a test narrows them. */
export function harness(o: HarnessOptions = {}): Harness {
  const env = loadEnv({
    NODE_ENV: 'test',
    LOG_LEVEL: 'silent',
    CORS_ORIGINS: ORIGIN,
    ALLOWED_PHONE_REGIONS: 'GB,IN,US',
    DEFAULT_PHONE_REGION: 'GB',
    EMAIL_DNS_CHECK: 'off',
    MIN_FORM_AGE_MS: '0',
    REQUIRE_ADMIN_MFA: 'false',
    ...o.env,
  });
  const keys = keysFrom(env);
  const outbox = new MemoryOutbox();
  const clock = { now: Date.now() };
  const ctx: Ctx = {
    env,
    log: createLogger(env),
    store: createMemoryStore(),
    keys,
    cipher: makeCipher(keys),
    mailer: outbox,
    sms: outbox,
    limits: new Limits({
      throttle: { delayAfter: 10_000, ...o.limits?.throttle },
      policies: {
        global: { points: 100_000, duration: 60 },
        submit_burst: { points: 100_000, duration: 1 },
        submit_ip: { points: 100_000, duration: 60 },
        visit_ip: { points: 100_000, duration: 60 },
        visit_identity: { points: 100_000, duration: 60 },
        submit_identity: { points: 100_000, duration: 60 },
        otp_dest_email: { points: 100_000, duration: 60 },
        otp_dest_phone: { points: 100_000, duration: 60 },
        otp_app: { points: 100_000, duration: 60 },
        sms_ip: { points: 100_000, duration: 60 },
        sms_budget: { points: 100_000, duration: 60 },
        form_token: { points: 100_000, duration: 60 },
        verify_ip: { points: 100_000, duration: 60 },
        verify_app: { points: 100_000, duration: 60 },
        refresh_ip: { points: 100_000, duration: 60 },
        password_change: { points: 100_000, duration: 60 },
        admin_user: { points: 100_000, duration: 60 },
        ...o.limits?.policies,
      },
      ...(o.limits?.redis ? { redis: o.limits.redis } : {}),
    }),
    checkMailDomain: o.mailDomain ?? (async () => 'ok'),
    verifyCaptcha: o.captcha ?? (async () => true),
    now: () => new Date(clock.now),
  };
  const services = buildServices(ctx);
  return { ctx, env, app: createApp(ctx, services), services, outbox, clock };
}

export const api = (h: Harness) => request(h.app);

export async function formToken(h: Harness): Promise<string> {
  const res = await api(h).get('/api/v1/forms/token');
  return res.body.token as string;
}

let seq = 0;
export function applicationBody(over: Record<string, unknown> = {}): Record<string, unknown> {
  seq += 1;
  return {
    intent: 'apply',
    name: 'Amara Okafor',
    email: `amara.${seq}@example.com`,
    phone: '+44 7400 123456',
    tier: 'residence',
    programmes: ['robur'],
    experience: 'steady',
    message: 'I train four days a week and would like a quieter floor.',
    consent: true,
    ...over,
  };
}

export interface ApplyOptions {
  token?: string | null;
  key?: string;
  origin?: string | null;
  ip?: string;
}

/** POST /applications the way the real form does: fresh form token, Origin header, idempotency key. */
export async function apply(h: Harness, body: Record<string, unknown>, o: ApplyOptions = {}) {
  const token = o.token === undefined ? await formToken(h) : o.token;
  let req = api(h).post('/api/v1/applications').set('Content-Type', 'application/json');
  if (o.origin !== null) req = req.set('Origin', o.origin ?? ORIGIN);
  if (token) req = req.set('X-Form-Token', token);
  if (o.key) req = req.set('Idempotency-Key', o.key);
  if (o.ip) req = req.set('X-Forwarded-For', o.ip);
  return req.send(body);
}

export const idemKey = (): string => `k_${publicId('x')}`.slice(0, 40);

/** Submit, then read the codes the applicant would have received and confirm them. */
export async function applyAndVerify(h: Harness, body: Record<string, unknown>) {
  const res = await apply(h, body);
  if (res.status !== 202) throw new Error(`apply failed: ${res.status} ${JSON.stringify(res.body)}`);
  const { applicationId, verificationToken } = res.body as { applicationId: string; verificationToken: string };
  const email = (body.email as string).toLowerCase();
  const code = h.outbox.lastCode(email);
  const ok1 = await api(h).post(`/api/v1/applications/${applicationId}/verify`).send({ channel: 'email', code, verificationToken });
  let last = ok1;
  if (body.phone && h.env.REQUIRE_PHONE_VERIFICATION) {
    const phoneTo = h.outbox.sms.at(-1)!.to;
    last = await api(h).post(`/api/v1/applications/${applicationId}/verify`).send({ channel: 'phone', code: h.outbox.lastCode(phoneTo), verificationToken });
  }
  return { applicationId, verificationToken, result: last };
}

export async function createStaff(h: Harness, o: { email?: string; password?: string; role?: Role; mfa?: boolean } = {}) {
  const email = o.email ?? `staff${++seq}@ossa.test`;
  const password = o.password ?? STRONG_PASSWORD;
  const now = new Date(h.clock.now);
  const id = publicId('adm');
  await h.ctx.store.admins.create({ id, email, passwordHash: await hashPassword(password), role: o.role ?? 'admin', disabled: false, failedLogins: 0, mfaEnabled: false, recoveryHashes: [], passwordChangedAt: new Date(now.getTime() - 60_000), createdAt: now });
  return { id, email, password };
}

export function login(h: Harness, email: string, password: string) {
  return api(h).post('/api/v1/auth/login').set('Origin', ORIGIN).send({ email, password });
}

export const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

/** The first open (non-Sunday) day at least two days out, by the harness clock. */
export function visitDay(h: Harness, from = 2): string {
  for (let i = from; ; i++) {
    const d = new Date(h.clock.now + i * 86_400_000);
    if (d.getUTCDay() !== 0) return d.toISOString().slice(0, 10);
  }
}

export function visitBody(h: Harness, over: Record<string, unknown> = {}): Record<string, unknown> {
  seq += 1;
  return {
    name: 'Test Visitor',
    email: `visitor.${seq}@example.com`,
    phone: '+44 7400 123456',
    day: visitDay(h),
    time: 'morning',
    interests: ['strength'],
    membership: 'club',
    note: 'An old knee injury.',
    ...over,
  };
}

export async function requestVisit(h: Harness, body: Record<string, unknown>, o: ApplyOptions = {}) {
  const token = o.token === undefined ? await formToken(h) : o.token;
  let req = api(h).post('/api/v1/visits').set('Origin', o.origin ?? ORIGIN);
  if (token) req = req.set('X-Form-Token', token);
  if (o.key) req = req.set('Idempotency-Key', o.key);
  return req.send(body);
}
