/**
 * Rate limits backed by a real Redis, so they hold across several API instances.
 * Opt in with:  REDIS_TEST_URL=redis://127.0.0.1:6379 npm test
 */
import { Redis } from 'ioredis';
import { afterAll, describe, expect, it } from 'vitest';
import { AppError } from '../src/lib/errors.js';
import { Limits } from '../src/security/limits.js';
import { api, apply, applicationBody, harness } from './helpers.js';

const URL = process.env.REDIS_TEST_URL;
const rand = () => Math.random().toString(36).slice(2);

describe.skipIf(!URL)('limits on redis', () => {
  const clients: Redis[] = [];
  /** Resolves once the connection is ready: before that, the limiter deliberately falls back to its per-instance insurance. */
  const connect = async () => {
    const r = new Redis(URL!, { enableOfflineQueue: false, maxRetriesPerRequest: 1 });
    clients.push(r);
    if (r.status !== 'ready') await new Promise<void>((resolve, reject) => void (r.once('ready', resolve), r.once('error', reject)));
    return r;
  };
  afterAll(async () => {
    for (const c of clients) c.disconnect();
  });

  it('is shared between instances: one instance spends the budget, the other sees it gone', async () => {
    const policies = { submit_ip: { points: 3, duration: 60 } };
    const a = new Limits({ redis: await connect(), policies });
    const b = new Limits({ redis: await connect(), policies });
    const key = rand();
    await a.consume('submit_ip', key);
    await b.consume('submit_ip', key);
    await a.consume('submit_ip', key);
    await expect(b.consume('submit_ip', key)).rejects.toMatchObject({ status: 429 });
    await expect(a.consume('submit_ip', key)).rejects.toBeInstanceOf(AppError);
    await b.consume('submit_ip', rand()); // other clients unaffected
  });

  it('counts only failures for guarded limits, and clears them on success', async () => {
    const l = new Limits({ redis: await connect(), policies: { login_account: { points: 3, duration: 60 } } });
    const key = rand();
    for (let i = 0; i < 3; i++) {
      await l.guard('login_account', key);
      await l.fail('login_account', key);
    }
    await expect(l.guard('login_account', key)).rejects.toMatchObject({ status: 429 });
    await l.succeed('login_account', key);
    await l.guard('login_account', key);
  });

  it('reports a sensible Retry-After', async () => {
    const l = new Limits({ redis: await connect(), policies: { submit_burst: { points: 1, duration: 5 } } });
    const key = rand();
    await l.consume('submit_burst', key);
    const err = (await l.consume('submit_burst', key).catch((e: unknown) => e)) as AppError;
    expect(err.retryAfterSec).toBeGreaterThanOrEqual(1);
    expect(err.retryAfterSec).toBeLessThanOrEqual(5);
  });

  it('keeps limiting (per instance) when Redis is unreachable instead of failing open', async () => {
    const dead = new Redis('redis://127.0.0.1:1', { enableOfflineQueue: false, maxRetriesPerRequest: 0, retryStrategy: () => null, lazyConnect: true });
    dead.on('error', () => undefined);
    clients.push(dead);
    const l = new Limits({ redis: dead, policies: { submit_ip: { points: 2, duration: 60 } } });
    const key = rand();
    await l.consume('submit_ip', key);
    await l.consume('submit_ip', key);
    await expect(l.consume('submit_ip', key)).rejects.toMatchObject({ status: 429 });
  });

  it('applies end to end: two app instances on one Redis share a client\'s submission budget', async () => {
    const redis = await connect();
    const limits = { redis, policies: { submit_ip: { points: 2, duration: 60 } } };
    const one = harness({ limits });
    // A second instance with the SAME secrets, so it derives the same client key.
    const two = harness({ limits, env: Object.fromEntries(['JWT_SECRET', 'HMAC_KEY', 'DATA_ENCRYPTION_KEY', 'BLIND_INDEX_KEY'].map((k) => [k, one.env[k as 'JWT_SECRET']!])) });
    two.ctx.keys.hmac.set(one.ctx.keys.hmac);
    expect((await apply(one, applicationBody({ phone: undefined }))).status).toBe(202);
    expect((await apply(two, applicationBody({ phone: undefined }))).status).toBe(202);
    const third = await apply(one, applicationBody({ phone: undefined }));
    expect(third.status).toBe(429);
    expect(third.headers['retry-after']).toBeTruthy();
    void api;
  });
});
