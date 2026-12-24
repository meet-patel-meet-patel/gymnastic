import { describe, expect, it } from 'vitest';
import { ConfigError, loadEnv } from '../src/config/env.js';
import { ORIGIN, api, apply, applicationBody, formToken, harness } from './helpers.js';

describe('response headers', () => {
  it('sends hardened headers on every response and no cache or server fingerprint', async () => {
    const h = harness();
    const res = await api(h).get('/api/v1/forms/token');
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['content-security-policy']).toBe("default-src 'none';frame-ancestors 'none';base-uri 'none';form-action 'none'");
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBe('DENY');
    expect(res.headers['referrer-policy']).toBe('no-referrer');
    expect(res.headers['cache-control']).toContain('no-store');
    expect(res.headers['permissions-policy']).toContain('camera=()');
    expect(res.headers['strict-transport-security']).toBeUndefined(); // only over HTTPS in production
    expect(res.headers['x-request-id']).toBeTruthy();
  });

  it('adds HSTS in production', async () => {
    const h = harness({
      env: { NODE_ENV: 'production', ...prodEnv(), REQUIRE_ADMIN_MFA: 'true', EMAIL_DNS_CHECK: 'warn' },
    });
    const res = await api(h).get('/healthz');
    expect(res.headers['strict-transport-security']).toMatch(/max-age=\d+; includeSubDomains; preload/);
  });

  it('puts the same hardening on errors and unknown routes', async () => {
    const h = harness();
    const res = await api(h).get('/api/v1/nope');
    expect(res.status).toBe(404);
    expect(res.body.error).toMatchObject({ code: 'not_found' });
    expect(res.headers['content-type']).toMatch(/application\/json/);
    expect(res.headers['content-security-policy']).toBeTruthy();
  });
});

describe('access log', () => {
  it('records the full path, never the query string (which can carry an email address)', async () => {
    const lines: Array<Record<string, unknown>> = [];
    const h = harness();
    for (const level of ['info', 'warn', 'error'] as const) h.ctx.log[level] = ((o: Record<string, unknown>) => void lines.push(o)) as never;
    await api(h).get('/api/v1/forms/token?email=secret%40example.com');
    const line = lines.find((l) => l.method === 'GET')!;
    expect(line.path).toBe('/api/v1/forms/token');
    expect(JSON.stringify(lines)).not.toContain('secret');
    expect(line.ip).toBeTruthy();
    expect(JSON.stringify(line)).not.toContain('127.0.0.1');
  });

  it('counts the X-Forwarded-For entries (the value TRUST_PROXY needs), never the addresses', async () => {
    const lines: Array<Record<string, unknown>> = [];
    const h = harness();
    h.ctx.log.info = ((o: Record<string, unknown>) => void lines.push(o)) as never;
    await api(h).get('/healthz');
    await api(h).get('/healthz').set('X-Forwarded-For', '203.0.113.7, 198.51.100.2, 10.0.0.1');
    expect(lines.map((l) => l.hops)).toEqual([0, 3]);
    expect(JSON.stringify(lines)).not.toMatch(/203\.0\.113|198\.51\.100|10\.0\.0/);
  });
});

describe('CORS', () => {
  it('echoes an allowed origin exactly, with credentials', async () => {
    const h = harness();
    const res = await api(h).get('/api/v1/forms/token').set('Origin', ORIGIN);
    expect(res.headers['access-control-allow-origin']).toBe(ORIGIN);
    expect(res.headers['access-control-allow-credentials']).toBe('true');
    expect(res.headers.vary).toMatch(/Origin/i);
  });

  it.each(['https://evil.example', 'null', 'https://ossa.test.evil.example', 'http://ossa.test', 'https://sub.ossa.test'])('gives %s no CORS headers', async (origin) => {
    const h = harness();
    const res = await api(h).get('/api/v1/forms/token').set('Origin', origin);
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
    expect(res.headers['access-control-allow-credentials']).toBeUndefined();
  });

  it('answers preflight for the real origin only', async () => {
    const h = harness();
    const ok = await api(h).options('/api/v1/applications').set('Origin', ORIGIN).set('Access-Control-Request-Method', 'POST').set('Access-Control-Request-Headers', 'content-type,x-form-token,idempotency-key');
    expect(ok.status).toBe(204);
    expect(ok.headers['access-control-allow-headers']).toMatch(/x-form-token/i);
    expect(ok.headers['access-control-allow-methods']).not.toMatch(/PUT/);
    const evil = await api(h).options('/api/v1/applications').set('Origin', 'https://evil.example').set('Access-Control-Request-Method', 'POST');
    expect(evil.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('refuses state-changing requests from unknown origins before they reach a handler', async () => {
    const h = harness();
    const res = await api(h).post('/api/v1/auth/login').set('Origin', 'https://evil.example').send({ email: 'a@b.co', password: 'x' });
    expect(res.status).toBe(403);
  });
});

describe('request parsing', () => {
  const post = (h: ReturnType<typeof harness>) => api(h).post('/api/v1/applications').set('Origin', ORIGIN);

  it('accepts only application/json', async () => {
    const h = harness();
    expect((await post(h).set('Content-Type', 'text/plain').send('{"a":1}')).status).toBe(415);
    expect((await post(h).type('form').send('email=a%40b.co&consent=true')).status).toBe(415);
    expect((await post(h).set('Content-Type', 'multipart/form-data; boundary=x').send('--x--')).status).toBe(415);
  });

  it('reports malformed JSON without echoing it', async () => {
    const h = harness();
    const res = await post(h).set('Content-Type', 'application/json').send('{"name": "x", ');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('invalid_json');
    expect(JSON.stringify(res.body)).not.toContain('"name"');
  });

  it('refuses non-object JSON', async () => {
    const h = harness();
    expect((await post(h).set('Content-Type', 'application/json').send('"just a string"')).status).toBe(400);
    expect((await post(h).set('Content-Type', 'application/json').send('[1,2,3]')).status).toBe(422);
    expect((await post(h).set('Content-Type', 'application/json').send('null')).status).toBeGreaterThanOrEqual(400);
  });

  it.each([
    ['operator injection at top level', '{"$where":"sleep(1000)"}'],
    ['operator injection nested', '{"name":{"$ne":null}}'],
    ['dotted path', '{"a.b":1}'],
    ['__proto__', '{"__proto__":{"isAdmin":true}}'],
    ['constructor', '{"constructor":{"prototype":{"x":1}}}'],
    ['deeply nested', '{"a":{"b":{"c":{"d":{"e":{"f":{"g":{"h":{"i":{"j":1}}}}}}}}}}'],
    ['inside an array', '{"programmes":[{"$gt":""}]}'],
  ])('blocks %s', async (_n, raw) => {
    const h = harness();
    const res = await post(h).set('Content-Type', 'application/json').send(raw);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('invalid_request');
    expect(({} as Record<string, unknown>).isAdmin).toBeUndefined();
    expect(({} as Record<string, unknown>).x).toBeUndefined();
  });

  it('rejects operator objects where strings are expected (validation, not coercion)', async () => {
    const h = harness();
    const res = await apply(h, applicationBody({ email: ['a@b.co'], name: 12345, programmes: 'robur' }));
    expect(res.status).toBe(422);
  });

  it('ignores nested query objects', async () => {
    const h = harness();
    const res = await api(h).get('/api/v1/forms/token?a[b]=c&__proto__[x]=1');
    expect(res.status).toBe(200);
    expect(({} as Record<string, unknown>).x).toBeUndefined();
  });
});

describe('errors', () => {
  it('turns an unexpected failure into an opaque 500 with a request id', async () => {
    const h = harness();
    h.ctx.store.applications.findActiveByEmailKey = async () => {
      throw new Error('mongo exploded at mongodb://user:secret@db.internal:27017');
    };
    const res = await apply(h, applicationBody({ phone: undefined }));
    expect(res.status).toBe(500);
    expect(res.body.error.code).toBe('internal');
    const text = JSON.stringify(res.body);
    expect(text).not.toMatch(/mongo|secret|db\.internal|stack|at /i);
    expect(res.body.error.requestId).toBe(res.headers['x-request-id']);
  });

  it('keeps a well-formed caller request id and replaces a hostile one', async () => {
    const h = harness();
    expect((await api(h).get('/healthz').set('X-Request-Id', 'client-req-123456')).headers['x-request-id']).toBe('client-req-123456');
    const hostile = await api(h).get('/healthz').set('X-Request-Id', 'bad id with spaces <script>alert(1)</script>');
    expect(hostile.headers['x-request-id']).not.toContain('script');
  });

  it('reports readiness from the store', async () => {
    const h = harness();
    expect((await api(h).get('/readyz')).status).toBe(200);
    h.ctx.store.ping = async () => {
      throw new Error('db down');
    };
    const res = await api(h).get('/readyz');
    expect(res.status).toBe(503);
    expect(JSON.stringify(res.body)).not.toContain('db down');
  });
});

describe('global limits and client identity', () => {
  it('stops a client that floods the API', async () => {
    const h = harness({ limits: { policies: { global: { points: 5, duration: 60 } } } });
    const out: number[] = [];
    for (let i = 0; i < 7; i++) out.push((await api(h).get('/api/v1/forms/token')).status);
    expect(out).toEqual([200, 200, 200, 200, 200, 429, 429]);
    expect((await api(h).get('/api/v1/forms/token')).headers['retry-after']).toBeTruthy();
    expect((await api(h).get('/healthz')).status).toBe(200); // liveness is never rate limited
  });

  it('limits form-token requests separately', async () => {
    const h = harness({ limits: { policies: { form_token: { points: 3, duration: 600 } } } });
    const out: number[] = [];
    for (let i = 0; i < 5; i++) out.push((await api(h).get('/api/v1/forms/token')).status);
    expect(out).toEqual([200, 200, 200, 429, 429]);
  });

  it('ignores X-Forwarded-For when no proxy is trusted (cannot dodge limits by spoofing)', async () => {
    const h = harness({ limits: { policies: { global: { points: 3, duration: 60 } } } });
    const out: number[] = [];
    for (let i = 0; i < 5; i++) out.push((await api(h).get('/api/v1/forms/token').set('X-Forwarded-For', `203.0.113.${i + 1}`)).status);
    expect(out.slice(3)).toEqual([429, 429]);
  });

  it('with one trusted proxy, counts clients separately by their forwarded address', async () => {
    const h = harness({ env: { TRUST_PROXY: '1' }, limits: { policies: { global: { points: 2, duration: 60 } } } });
    const get = (ip: string) => api(h).get('/api/v1/forms/token').set('X-Forwarded-For', ip);
    expect([(await get('203.0.113.1')).status, (await get('203.0.113.1')).status, (await get('203.0.113.1')).status]).toEqual([200, 200, 429]);
    expect((await get('203.0.113.2')).status).toBe(200);
  });

  it('counts a whole IPv6 /64 as one client', async () => {
    const h = harness({ env: { TRUST_PROXY: '1' }, limits: { policies: { global: { points: 2, duration: 60 } } } });
    const get = (ip: string) => api(h).get('/api/v1/forms/token').set('X-Forwarded-For', ip);
    expect((await get('2001:db8:1:2::1')).status).toBe(200);
    expect((await get('2001:db8:1:2:aaaa:bbbb:cccc:dddd')).status).toBe(200);
    expect((await get('2001:db8:1:2::ffff')).status).toBe(429);
    expect((await get('2001:db8:1:3::1')).status).toBe(200);
  });
});

describe('outgoing messages (XSS and phishing)', () => {
  it('escapes applicant-controlled text in HTML mail and includes no links', async () => {
    const h = harness();
    const body = applicationBody({ name: "D'Arcy O'Neil", phone: undefined });
    await apply(h, body);
    await new Promise((r) => setTimeout(r, 20));
    expect(h.outbox.mail.length).toBeGreaterThan(0);
    for (const { msg } of h.outbox.mail) {
      expect(msg.html).not.toContain("D'Arcy");
      expect(msg.html).toContain('D&#39;Arcy');
      expect(msg.html).not.toMatch(/<script|onerror=|javascript:/i);
      expect(msg.html).not.toMatch(/href=/i);
      expect(msg.text).not.toMatch(/https?:\/\//i);
    }
  });

  it('puts the reference code and an anti-phishing notice in every message', async () => {
    const h = harness();
    const { body } = await apply(h, applicationBody({ phone: undefined }));
    await new Promise((r) => setTimeout(r, 20));
    for (const { msg } of h.outbox.mail) {
      expect(msg.text).toContain(body.reference);
      expect(msg.text.toLowerCase()).toMatch(/never ask|will never|do not share/);
    }
    expect(h.outbox.sms[0]?.text ?? '').not.toMatch(/https?:\/\//);
  });

  it('refuses names that impersonate staff or carry links, and names that mix scripts to fake a familiar word', async () => {
    const h = harness();
    for (const name of ['Security Team', 'Admin Support', 'P\u{0430}ypal Support', 'Amara www.evil.example', 'Amara@evil.example', 'P\u{0430}ul Okafor']) {
      const res = await apply(h, applicationBody({ name, phone: undefined }));
      expect(res.status, name).toBe(422);
    }
  });

  it('strips invisible and bidirectional-control characters from names instead of storing them', async () => {
    const h = harness();
    const res = await apply(h, applicationBody({ name: '\u{202E}Amara\u{200B} Okafor\u{2066}', phone: undefined }));
    expect(res.status).toBe(202);
    const rec = (await h.ctx.store.applications.get(res.body.applicationId))!;
    expect(h.ctx.cipher.decrypt(rec.nameEnc, `${rec.id}:name`)).toBe('Amara Okafor');
  });
});

describe('configuration', () => {
  it('refuses to start in production with unsafe settings and lists every problem', () => {
    try {
      loadEnv({ NODE_ENV: 'production' });
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(ConfigError);
      const msg = (e as Error).message;
      for (const needle of ['JWT_SECRET', 'DATA_STORE', 'MAIL_DRIVER', 'CORS_ORIGINS', 'TRUST_PROXY', 'REDIS_URL', 'STAFF_NOTIFY_EMAIL']) expect(msg).toContain(needle);
    }
  });

  it('is MEET, in India, unless told otherwise', () => {
    const env = loadEnv({});
    expect(env).toMatchObject({ SITE_NAME: 'MEET', DEFAULT_PHONE_REGION: 'IN' });
    expect(env.MAIL_FROM).toMatch(/^MEET </);
  });

  it('accepts a complete production configuration', () => {
    const env = loadEnv({ NODE_ENV: 'production', ...prodEnv() });
    expect(env.isProd).toBe(true);
    expect(env.REQUIRE_ADMIN_MFA).toBe(true);
    expect(env.ephemeralSecrets).toEqual([]);
  });

  it('rejects reused secrets, wildcard or plain-http origins, and MFA switched off', () => {
    const base = prodEnv();
    expect(() => loadEnv({ NODE_ENV: 'production', ...base, HMAC_KEY: base.JWT_SECRET })).toThrow(/must all be different/);
    expect(() => loadEnv({ NODE_ENV: 'production', ...base, CORS_ORIGINS: '*' })).toThrow(/CORS_ORIGINS/);
    expect(() => loadEnv({ NODE_ENV: 'production', ...base, CORS_ORIGINS: 'http://ossa.example' })).toThrow(/https/);
    expect(() => loadEnv({ NODE_ENV: 'production', ...base, REQUIRE_ADMIN_MFA: 'false' })).toThrow(/REQUIRE_ADMIN_MFA/);
    expect(() => loadEnv({ NODE_ENV: 'production', ...base, JWT_SECRET: 'short' })).toThrow(/32 random bytes/);
    expect(() => loadEnv({ NODE_ENV: 'production', ...base, CORS_ORIGINS: 'https://ossa.example/path' })).toThrow(/bare origin/);
  });

  it('generates throwaway secrets outside production and says so', () => {
    const env = loadEnv({ NODE_ENV: 'development' });
    expect(env.ephemeralSecrets.sort()).toEqual(['BLIND_INDEX_KEY', 'DATA_ENCRYPTION_KEY', 'HMAC_KEY', 'JWT_SECRET']);
  });
});

/** A production environment that passes validation. */
function prodEnv(): Record<string, string> {
  const k = (n: number) => Buffer.alloc(32, n).toString('base64');
  return {
    JWT_SECRET: k(1),
    HMAC_KEY: k(2),
    DATA_ENCRYPTION_KEY: k(3),
    BLIND_INDEX_KEY: k(4),
    DATA_STORE: 'mongo',
    MONGO_URI: 'mongodb://localhost:27017/ossa',
    MAIL_DRIVER: 'smtp',
    SMTP_HOST: 'smtp.example',
    SMS_DRIVER: 'twilio',
    TWILIO_ACCOUNT_SID: 'AC1',
    TWILIO_AUTH_TOKEN: 't',
    TWILIO_FROM: '+15555550100',
    CORS_ORIGINS: 'https://ossa.example',
    PUBLIC_BASE_URL: 'https://ossa.example',
    REDIS_URL: 'redis://localhost:6379',
    TRUST_PROXY: '1',
    STAFF_NOTIFY_EMAIL: 'membership@ossa.example',
    ALLOWED_PHONE_REGIONS: 'GB',
  };
}

void formToken;
