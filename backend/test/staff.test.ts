/** What the staff page of the website needs from the API, beyond signing in and reading (auth.test.ts, visits.test.ts). */
import { describe, expect, it } from 'vitest';
import { totpAt } from '../src/auth/totp.js';
import { ORIGIN, STRONG_PASSWORD, api, applyAndVerify, applicationBody, bearer, createStaff, harness, login, requestVisit, visitBody, type Harness } from './helpers.js';

const CSRF = { Origin: ORIGIN, 'X-OSSA-CSRF': '1' };
const CODE = 'a lamp behind every onyx slab';
const cookies = (res: { headers: Record<string, unknown> }) => ((res.headers['set-cookie'] as string[] | undefined) ?? []).join('\n');
const cookieOf = (res: { headers: Record<string, unknown> }) => /ossa_rt=[^;]{20,}/.exec(cookies(res))?.[0] ?? '';
const actions = async (h: Harness) => (await h.ctx.store.audit.list({ limit: 100 })).items.map((e) => `${e.action} ${e.outcome}`);

async function signIn(h: Harness, role: 'admin' | 'reviewer' = 'admin') {
  const staff = await createStaff(h, { role });
  const res = await login(h, staff.email, staff.password);
  return { staff, token: res.body.accessToken as string, cookie: cookieOf(res) };
}

/**
 * The website may live on another domain than the API. Browsers then refuse a cookie that
 * comes from here, so the page signs in directly and asks for the cookie through an address
 * on its own domain, which is passed on to POST /auth/session.
 */
describe('a website on another domain', () => {
  const keep = (h: Harness, token: string, headers: Record<string, string> = CSRF) => api(h).post('/api/v1/auth/session').set(headers).set(bearer(token));

  it('gets the session cookie once, right after signing in', async () => {
    const h = harness();
    const { token } = await signIn(h);
    const kept = await keep(h, token);
    expect(kept.status).toBe(204);
    expect(cookies(kept)).toMatch(/HttpOnly/i);
    expect(cookies(kept)).toMatch(/SameSite=Strict/i);
    const fresh = await api(h).post('/api/v1/auth/refresh').set(CSRF).set('Cookie', cookieOf(kept));
    expect(fresh.status).toBe(200);
    expect((await api(h).get('/api/v1/auth/me').set(bearer(fresh.body.accessToken))).status).toBe(200);

    // a copied access token cannot be turned into a second, long-lived session
    const again = await keep(h, token);
    expect(again.status).toBe(409);
    expect(cookies(again)).toBe('');
  });

  it('does not hand out the cookie later on', async () => {
    const h = harness();
    const { token } = await signIn(h);
    h.clock.now += 3 * 60_000;
    expect((await keep(h, token)).status).toBe(409);
  });

  it('needs a known origin, the header and a finished sign-in', async () => {
    const h = harness();
    const { token } = await signIn(h);
    expect((await keep(h, token, {})).status).toBe(403);
    expect((await keep(h, token, { Origin: ORIGIN })).status).toBe(403);
    expect((await keep(h, token, { Origin: 'https://evil.example', 'X-OSSA-CSRF': '1' })).status).toBe(403);
    expect((await keep(h, 'x'.repeat(40))).status).toBe(401);
    const strict = harness({ env: { REQUIRE_ADMIN_MFA: 'true' } });
    expect((await keep(strict, (await signIn(strict)).token)).status).toBe(403);
  });

  it('keeps real sessions going when someone else at the same address sends wrong tokens', async () => {
    const h = harness({ limits: { policies: { refresh_ip: { points: 2, duration: 60 } } } });
    const { cookie } = await signIn(h);
    const refresh = (c: string) => api(h).post('/api/v1/auth/refresh').set(CSRF).set('Cookie', c);
    const junk = `ossa_rt=${'a'.repeat(43)}`;
    expect([(await refresh(junk)).status, (await refresh(junk)).status, (await refresh(junk)).status]).toEqual([401, 401, 429]);
    expect((await refresh(cookie)).status).toBe(200);
  });

  it('limits how often one session can be refreshed', async () => {
    const h = harness({ limits: { policies: { refresh_session: { points: 2, duration: 60 } } } });
    let { cookie } = await signIn(h);
    const seen: number[] = [];
    for (let i = 0; i < 3; i++) {
      const res = await api(h).post('/api/v1/auth/refresh').set(CSRF).set('Cookie', cookie);
      seen.push(res.status);
      cookie = cookieOf(res) || cookie;
    }
    expect(seen).toEqual([200, 200, 429]);
  });

  it('marks the cookie Secure whenever the request came over https', async () => {
    const h = harness({ env: { TRUST_PROXY: '1' } });
    const staff = await createStaff(h);
    const over = (proto: string) => login(h, staff.email, staff.password).set('X-Forwarded-Proto', proto);
    expect(cookies(await over('https'))).toMatch(/; Secure/i);
    expect(cookies(await over('http'))).not.toMatch(/; Secure/i);
  });
});

/** The owner puts a code of their own on the server. It makes one account, or opens one again after a lost password or phone. */
describe('setting up an account with a code', () => {
  const setup = (h: Harness, over: Record<string, unknown> = {}) => api(h).post('/api/v1/auth/setup').set('Origin', ORIGIN).send({ code: CODE, email: 'Owner@Meet.example', password: STRONG_PASSWORD, ...over });
  const open = (o: Parameters<typeof harness>[0] = {}) => harness({ ...o, env: { STAFF_SETUP_CODE: CODE, ...o?.env } });

  it('is closed while the server has no code, or only a short one', async () => {
    expect((await setup(harness())).body.error.code).toBe('setup_closed');
    expect((await setup(harness({ env: { STAFF_SETUP_CODE: 'short-code' } }), { code: 'short-code' })).body.error.code).toBe('setup_closed');
  });

  it('makes an account that can sign in, once', async () => {
    const h = open();
    expect((await setup(h)).status).toBe(204);
    expect((await login(h, 'owner@meet.example', STRONG_PASSWORD)).body).toMatchObject({ status: 'ok', user: { email: 'owner@meet.example', role: 'admin' } });
    const second = await setup(h, { email: 'thief@meet.example' });
    expect(second.status).toBe(401);
    expect(second.body.error.code).toBe('invalid_code');
    expect(await h.ctx.store.admins.findByEmail('thief@meet.example')).toBeNull();
    expect(await actions(h)).toEqual(expect.arrayContaining(['auth.setup ok', 'auth.setup denied']));
  });

  it('can make an account that may not delete anything', async () => {
    const h = open();
    await setup(h, { role: 'reviewer' });
    expect((await h.ctx.store.admins.findByEmail('owner@meet.example'))!.role).toBe('reviewer');
  });

  it('says what is wrong with the email or the password, without using up the code', async () => {
    const h = open();
    expect((await setup(h, { email: 'owner' })).body.error.details.fields).toHaveProperty('email');
    expect((await setup(h, { password: 'short' })).body.error.details.fields).toHaveProperty('password');
    expect((await setup(h, { role: 'king' })).status).toBe(422);
    expect((await setup(h)).status).toBe(204);
  });

  it('refuses a wrong code and stops guessing', async () => {
    const h = open({ limits: { policies: { login_ip: { points: 2, duration: 60 } } } });
    const wrong = () => setup(h, { code: 'a lamp behind every onyx slap' });
    expect([(await wrong()).status, (await wrong()).status, (await wrong()).status]).toEqual([401, 401, 429]);
    expect((await setup(h)).status).toBe(429);
  });

  it('opens an existing account again: new password, second step off, everyone signed out', async () => {
    const h = open();
    const { staff, token } = await signIn(h, 'reviewer');
    const { secret } = (await api(h).post('/api/v1/auth/mfa/enroll').set(bearer(token)).send({ password: staff.password })).body;
    await api(h).post('/api/v1/auth/mfa/activate').set(bearer(token)).send({ code: totpAt(secret, h.clock.now) });
    const next = 'Copper-Lantern-8841?';
    expect((await setup(h, { email: staff.email, password: next })).status).toBe(204);
    expect((await api(h).get('/api/v1/auth/me').set(bearer(token))).status).toBe(401);
    expect((await login(h, staff.email, staff.password)).status).toBe(401);
    // a reviewer stays a reviewer
    expect((await login(h, staff.email, next)).body).toMatchObject({ status: 'ok', user: { role: 'reviewer', mfaEnabled: false } });
  });
});

describe('the overview', () => {
  it('gives numbers, never names, and leaves no trace in the audit log', async () => {
    const h = harness();
    await requestVisit(h, visitBody(h));
    await requestVisit(h, visitBody(h));
    await applyAndVerify(h, applicationBody());
    expect((await api(h).get('/api/v1/admin/overview')).status).toBe(401);
    const auth = bearer((await signIn(h)).token);
    const res = await api(h).get('/api/v1/admin/overview').set(auth);
    expect(res.body).toMatchObject({ visits: { requested: { count: 2 } }, applications: { submitted: { count: 1 } } });
    expect(Object.keys(res.body.visits.requested).sort()).toEqual(['changedAt', 'count']);
    expect((await actions(h)).filter((a) => !a.startsWith('auth.'))).toEqual([]);
    h.clock.now += 5000;
    const { id } = (await h.ctx.store.visits.list({ limit: 1 })).items[0]!;
    await api(h).patch(`/api/v1/admin/visits/${id}`).set(auth).send({ note: 'Called.' });
    expect((await api(h).get('/api/v1/admin/overview').set(auth)).body.visits.requested.changedAt).not.toBe(res.body.visits.requested.changedAt);
  });
});

describe('notes and second thoughts', () => {
  const firstVisit = async (h: Harness) => (await h.ctx.store.visits.list({ limit: 5 })).items[0]!.id;

  it('adds a note without changing the status', async () => {
    const h = harness();
    await requestVisit(h, visitBody(h));
    const { applicationId } = await applyAndVerify(h, applicationBody());
    const auth = bearer((await signIn(h, 'reviewer')).token);
    for (const [path, status] of [[`visits/${await firstVisit(h)}`, 'requested'], [`applications/${applicationId}`, 'submitted']]) {
      const patch = (body: object) => api(h).patch(`/api/v1/admin/${path}`).set(auth).send(body);
      const res = await patch({ note: 'Called, no answer.' });
      expect(res.body).toMatchObject({ status });
      expect(res.body.notes).toContain('Called, no answer.');
      expect(res.body.reviewedAt).toBeUndefined();
      expect((await patch({ note: 'Called again.' })).body.notes).toMatch(/no answer\.\n.*again\./);
      expect((await patch({})).status).toBe(422);
      expect((await patch({ note: ' ' })).status).toBe(422);
    }
    expect(await actions(h)).toEqual(expect.arrayContaining(['visit.note ok', 'application.note ok']));
  });

  it('lets staff take back every step', async () => {
    const h = harness();
    await requestVisit(h, visitBody(h));
    const { applicationId } = await applyAndVerify(h, applicationBody());
    const auth = bearer((await signIn(h)).token);
    const walk = async (path: string, steps: string[]) => {
      for (const status of steps) expect([status, (await api(h).patch(`/api/v1/admin/${path}`).set(auth).send({ status })).body.status]).toEqual([status, status]);
    };
    await walk(`visits/${await firstVisit(h)}`, ['confirmed', 'completed', 'confirmed', 'cancelled', 'confirmed', 'requested', 'declined', 'requested', 'cancelled', 'requested']);
    await walk(`applications/${applicationId}`, ['accepted', 'submitted', 'declined', 'submitted', 'waitlisted', 'submitted', 'waitlisted', 'accepted', 'waitlisted', 'declined', 'waitlisted', 'accepted', 'withdrawn', 'accepted']);
  });

  it('does not reopen an application when the person has applied again since', async () => {
    const h = harness();
    const body = applicationBody({ phone: undefined });
    const { applicationId } = await applyAndVerify(h, body);
    const auth = bearer((await signIn(h)).token);
    const patch = (status: string) => api(h).patch(`/api/v1/admin/applications/${applicationId}`).set(auth).send({ status });
    await patch('declined');
    h.clock.now += 3 * 60_000;
    expect((await applyAndVerify(h, body)).applicationId).not.toBe(applicationId);
    const res = await patch('in_review');
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('applied_again');
  });
});
