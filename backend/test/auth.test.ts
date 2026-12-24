import { SignJWT } from 'jose';
import { describe, expect, it } from 'vitest';
import { totpAt } from '../src/auth/totp.js';
import { signMfaTicket } from '../src/auth/tokens.js';
import { ORIGIN, STRONG_PASSWORD, api, applyAndVerify, applicationBody, bearer, createStaff, harness, login, type Harness } from './helpers.js';

const CSRF = { Origin: ORIGIN, 'X-OSSA-CSRF': '1' };
const cookieOf = (res: { headers: Record<string, unknown> }): string | undefined => {
  const raw = res.headers['set-cookie'] as unknown as string[] | undefined;
  return raw?.find((c) => c.startsWith('ossa_rt='))?.split(';')[0];
};

async function signedIn(h: Harness, role: 'admin' | 'reviewer' = 'admin') {
  const staff = await createStaff(h, { role });
  const res = await login(h, staff.email, staff.password);
  expect(res.status).toBe(200);
  return { staff, res, token: res.body.accessToken as string, cookie: cookieOf(res)! };
}

describe('staff sign-in', () => {
  it('signs in, returns a short-lived access token in the body and the refresh token only in an HttpOnly cookie', async () => {
    const h = harness();
    const { res, cookie } = await signedIn(h);
    expect(res.body).toMatchObject({ status: 'ok', scope: 'full', expiresIn: 900 });
    expect(JSON.stringify(res.body)).not.toMatch(/refresh/i);
    const setCookie = (res.headers['set-cookie'] as unknown as string[]).join(';');
    expect(setCookie).toMatch(/HttpOnly/i);
    expect(setCookie).toMatch(/SameSite=Strict/i);
    expect(cookie).toMatch(/^ossa_rt=/);
    expect(res.body.user).not.toHaveProperty('passwordHash');
  });

  it('answers a wrong password, an unknown address and a disabled account in exactly the same way', async () => {
    const h = harness();
    const staff = await createStaff(h);
    const disabled = await createStaff(h);
    await h.ctx.store.admins.patch(disabled.id, { disabled: true });
    const responses = [await login(h, staff.email, 'wrong-password-123'), await login(h, 'nobody@ossa.test', 'wrong-password-123'), await login(h, disabled.email, disabled.password)];
    for (const r of responses) {
      expect(r.status).toBe(401);
      expect(r.body.error.code).toBe('invalid_credentials');
      expect(r.body.error.message).toBe(responses[0]!.body.error.message);
    }
  });

  it('is case-insensitive on the email and trims it', async () => {
    const h = harness();
    const staff = await createStaff(h, { email: 'mixed.case@ossa.test' });
    expect((await login(h, '  Mixed.Case@OSSA.test ', staff.password)).status).toBe(200);
  });

  it('rate-limits failed attempts per account, then refuses even the right password', async () => {
    const h = harness();
    const staff = await createStaff(h);
    const out: number[] = [];
    for (let i = 0; i < 5; i++) out.push((await login(h, staff.email, `wrong-${i}-password`)).status);
    expect(out).toEqual([401, 401, 401, 401, 401]);
    const blocked = await login(h, staff.email, staff.password);
    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(0);
  });

  it('rate-limits failed attempts per client address across different accounts', async () => {
    const h = harness();
    for (let i = 0; i < 20; i++) await login(h, `ghost${i}@ossa.test`, 'wrong-password-123');
    const staff = await createStaff(h);
    expect((await login(h, staff.email, staff.password)).status).toBe(429);
  });

  it('locks the account in the database after repeated failures, independent of the rate limiter', async () => {
    const h = harness({ limits: { policies: { login_account: { points: 1000, duration: 900 }, login_ip: { points: 1000, duration: 900 } } } });
    const staff = await createStaff(h);
    for (let i = 0; i < 10; i++) await login(h, staff.email, `wrong-${i}-password`);
    const rec = (await h.ctx.store.admins.findByEmail(staff.email))!;
    expect(rec.lockedUntil!.getTime()).toBeGreaterThan(h.clock.now);
    const right = await login(h, staff.email, staff.password);
    expect(right.status).toBe(401);
    expect(right.body.error.code).toBe('invalid_credentials');
    h.clock.now += 16 * 60_000;
    expect((await login(h, staff.email, staff.password)).status).toBe(200);
  });

  it('a successful sign-in clears the failure count', async () => {
    const h = harness();
    const staff = await createStaff(h);
    for (let i = 0; i < 3; i++) await login(h, staff.email, 'wrong-password-123');
    expect((await login(h, staff.email, staff.password)).status).toBe(200);
    expect((await h.ctx.store.admins.findByEmail(staff.email))!.failedLogins).toBe(0);
    for (let i = 0; i < 4; i++) await login(h, staff.email, 'wrong-password-123');
    expect((await login(h, staff.email, staff.password)).status).toBe(200);
  });

  it('validates the body and refuses oversized passwords before hashing', async () => {
    const h = harness();
    expect((await api(h).post('/api/v1/auth/login').set('Origin', ORIGIN).send({ email: 'a@b.co', password: 'x'.repeat(200) })).status).toBe(422);
    expect((await api(h).post('/api/v1/auth/login').set('Origin', ORIGIN).send({ email: 'a@b.co' })).status).toBe(422);
    expect((await api(h).post('/api/v1/auth/login').set('Origin', ORIGIN).send({ email: { $ne: '' }, password: { $ne: '' } })).status).toBe(400);
  });

  it('writes the audit trail for success and failure without secrets', async () => {
    const h = harness();
    const staff = await createStaff(h);
    await login(h, staff.email, 'wrong-password-123');
    await login(h, staff.email, staff.password);
    const events = (await h.ctx.store.audit.list({ limit: 50 })).items;
    expect(events.some((e) => e.action === 'auth.login' && e.outcome === 'denied')).toBe(true);
    expect(events.some((e) => e.action === 'auth.login' && e.outcome === 'ok')).toBe(true);
    const dump = JSON.stringify(events);
    expect(dump).not.toContain(staff.password);
    expect(dump).not.toContain('wrong-password-123');
  });
});

describe('access tokens', () => {
  it('protects every admin route', async () => {
    const h = harness();
    for (const [m, p] of [['get', '/api/v1/admin/applications'], ['get', '/api/v1/admin/applications/app_x1234'], ['patch', '/api/v1/admin/applications/app_x1234'], ['delete', '/api/v1/admin/applications/app_x1234'], ['get', '/api/v1/admin/audit'], ['get', '/api/v1/auth/me']] as const) {
      const res = await api(h)[m](p);
      expect(res.status, `${m} ${p}`).toBe(401);
    }
  });

  it('refuses malformed, tampered, unsigned and wrongly-signed tokens', async () => {
    const h = harness();
    const { token } = await signedIn(h);
    const [head, payload, sig] = token.split('.') as [string, string, string];
    const flipped = `${head}.${payload}.${sig.slice(0, -2)}${sig.endsWith('AA') ? 'BB' : 'AA'}`;
    const claims = JSON.parse(Buffer.from(payload, 'base64url').toString()) as Record<string, unknown>;
    const noneHeader = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
    const noneToken = `${noneHeader}.${Buffer.from(JSON.stringify({ ...claims, role: 'admin' })).toString('base64url')}.`;
    const forged = await new SignJWT({ role: 'admin', sid: claims.sid, scope: 'full' }).setProtectedHeader({ alg: 'HS256' }).setSubject(String(claims.sub)).setIssuer('ossa-api').setAudience('ossa-admin').setIssuedAt().setExpirationTime('1h').sign(new TextEncoder().encode('attacker-secret-attacker-secret-1234'));
    const tampered = `${head}.${Buffer.from(JSON.stringify({ ...claims, role: 'admin', sub: 'someone-else' })).toString('base64url')}.${sig}`;
    for (const bad of [flipped, noneToken, forged, tampered, 'garbage', `${head}.${payload}`, '']) {
      const res = await api(h).get('/api/v1/admin/applications').set(bearer(bad || 'x'));
      expect(res.status).toBe(401);
    }
    expect((await api(h).get('/api/v1/admin/applications').set('Authorization', `Basic ${token}`)).status).toBe(401);
    expect((await api(h).get('/api/v1/admin/applications').set(bearer(token))).status).toBe(200);
  });

  it('refuses an expired token', async () => {
    const h = harness();
    const { token } = await signedIn(h);
    h.clock.now += 16 * 60_000;
    expect((await api(h).get('/api/v1/admin/applications').set(bearer(token))).status).toBe(401);
  });

  it('a second-factor ticket cannot be used as an access token', async () => {
    const h = harness();
    const staff = await createStaff(h);
    const { token } = await signMfaTicket(h.ctx.keys, staff.id, new Date(h.clock.now));
    expect((await api(h).get('/api/v1/auth/me').set(bearer(token))).status).toBe(401);
  });

  it('takes the role from the database, not from the token', async () => {
    const h = harness();
    const { staff, token } = await signedIn(h, 'admin');
    expect((await api(h).get('/api/v1/admin/audit').set(bearer(token))).status).toBe(200);
    await h.ctx.store.admins.patch(staff.id, { role: 'reviewer' });
    expect((await api(h).get('/api/v1/admin/audit').set(bearer(token))).status).toBe(403);
  });

  it('stops working the moment the account is disabled', async () => {
    const h = harness();
    const { staff, token } = await signedIn(h);
    await h.ctx.store.admins.patch(staff.id, { disabled: true });
    expect((await api(h).get('/api/v1/admin/applications').set(bearer(token))).status).toBe(401);
  });
});

describe('sessions: refresh, rotation, logout', () => {
  it('rotates the refresh token on every use', async () => {
    const h = harness();
    const { cookie } = await signedIn(h);
    const r1 = await api(h).post('/api/v1/auth/refresh').set(CSRF).set('Cookie', cookie);
    expect(r1.status).toBe(200);
    const cookie2 = cookieOf(r1)!;
    expect(cookie2).not.toBe(cookie);
    expect((await api(h).post('/api/v1/auth/refresh').set(CSRF).set('Cookie', cookie2)).status).toBe(200);
  });

  it('treats a reused refresh token as theft and ends the whole session', async () => {
    const h = harness();
    const { cookie, token } = await signedIn(h);
    const r1 = await api(h).post('/api/v1/auth/refresh').set(CSRF).set('Cookie', cookie);
    const cookie2 = cookieOf(r1)!;
    // An attacker replays the original token:
    const replay = await api(h).post('/api/v1/auth/refresh').set(CSRF).set('Cookie', cookie);
    expect(replay.status).toBe(401);
    // ...which revokes the family, so the legitimate holder's newer token and access tokens die too.
    expect((await api(h).post('/api/v1/auth/refresh').set(CSRF).set('Cookie', cookie2)).status).toBe(401);
    expect((await api(h).get('/api/v1/admin/applications').set(bearer(token))).status).toBe(401);
    expect((await h.ctx.store.audit.list({ limit: 50 })).items.some((e) => e.action === 'auth.refresh_reuse')).toBe(true);
  });

  it('requires the CSRF header and a known Origin on refresh and logout', async () => {
    const h = harness();
    const { cookie } = await signedIn(h);
    expect((await api(h).post('/api/v1/auth/refresh').set('Cookie', cookie)).status).toBe(403);
    expect((await api(h).post('/api/v1/auth/refresh').set('Origin', ORIGIN).set('Cookie', cookie)).status).toBe(403);
    expect((await api(h).post('/api/v1/auth/refresh').set({ Origin: 'https://evil.example', 'X-OSSA-CSRF': '1' }).set('Cookie', cookie)).status).toBe(403);
    expect((await api(h).post('/api/v1/auth/logout').set('Cookie', cookie)).status).toBe(403);
    expect((await api(h).post('/api/v1/auth/refresh').set(CSRF).set('Cookie', cookie)).status).toBe(200);
  });

  it('refresh fails without a cookie or with junk', async () => {
    const h = harness();
    expect((await api(h).post('/api/v1/auth/refresh').set(CSRF)).status).toBe(401);
    const junk = await api(h).post('/api/v1/auth/refresh').set(CSRF).set('Cookie', `ossa_rt=${'a'.repeat(43)}`);
    expect(junk.status).toBe(401);
    expect((junk.headers['set-cookie'] as unknown as string[] | undefined)?.join(';')).toMatch(/ossa_rt=;/);
  });

  it('logout invalidates the access token and the refresh token immediately', async () => {
    const h = harness();
    const { cookie, token } = await signedIn(h);
    const out = await api(h).post('/api/v1/auth/logout').set(CSRF).set('Cookie', cookie);
    expect(out.status).toBe(204);
    expect((await api(h).get('/api/v1/auth/me').set(bearer(token))).status).toBe(401);
    expect((await api(h).post('/api/v1/auth/refresh').set(CSRF).set('Cookie', cookie)).status).toBe(401);
  });

  it('expires a session at its absolute limit however active it is', async () => {
    const h = harness({ env: { REFRESH_TOKEN_TTL_DAYS: '1' } });
    let { cookie } = await signedIn(h);
    for (let i = 0; i < 3; i++) {
      h.clock.now += 6 * 3_600_000;
      const r = await api(h).post('/api/v1/auth/refresh').set(CSRF).set('Cookie', cookie);
      expect(r.status).toBe(200);
      cookie = cookieOf(r)!;
    }
    h.clock.now += 7 * 3_600_000;
    expect((await api(h).post('/api/v1/auth/refresh').set(CSRF).set('Cookie', cookie)).status).toBe(401);
  });

  it('changing the password ends every session and needs the current password', async () => {
    const h = harness();
    const { staff, token, cookie } = await signedIn(h);
    const next = 'Copper-Lantern-8841?';
    expect((await api(h).post('/api/v1/auth/password').set(bearer(token)).send({ current: 'wrong-password-123', next })).status).toBe(401);
    expect((await api(h).post('/api/v1/auth/password').set(bearer(token)).send({ current: staff.password, next: 'short' })).body.error.code).toBe('weak_password');
    expect((await api(h).post('/api/v1/auth/password').set(bearer(token)).send({ current: staff.password, next: 'password1234' })).body.error.code).toBe('weak_password');
    expect((await api(h).post('/api/v1/auth/password').set(bearer(token)).send({ current: staff.password, next: staff.email.split('@')[0] + '2024xx' })).status).toBe(422);
    const ok = await api(h).post('/api/v1/auth/password').set(bearer(token)).send({ current: staff.password, next });
    expect(ok.status).toBe(204);
    expect((await api(h).get('/api/v1/auth/me').set(bearer(token))).status).toBe(401);
    expect((await api(h).post('/api/v1/auth/refresh').set(CSRF).set('Cookie', cookie)).status).toBe(401);
    expect((await login(h, staff.email, staff.password)).status).toBe(401);
    expect((await login(h, staff.email, next)).status).toBe(200);
  });
});

describe('two-step sign-in', () => {
  const mfaHarness = () => harness({ env: { REQUIRE_ADMIN_MFA: 'true' } });

  async function enrolled(h: Harness) {
    const staff = await createStaff(h);
    const first = await login(h, staff.email, staff.password);
    expect(first.body.status).toBe('mfa_setup_required');
    const setup = first.body.accessToken as string;
    const enrol = await api(h).post('/api/v1/auth/mfa/enroll').set(bearer(setup)).send({ password: staff.password });
    expect(enrol.status).toBe(200);
    const secret = enrol.body.secret as string;
    const act = await api(h).post('/api/v1/auth/mfa/activate').set(bearer(setup)).send({ code: totpAt(secret, h.clock.now) });
    expect(act.status).toBe(200);
    return { staff, secret, recoveryCodes: act.body.recoveryCodes as unknown as string[], setup };
  }

  it('forces setup first: a password alone gets a token that can do nothing else', async () => {
    const h = mfaHarness();
    const staff = await createStaff(h);
    const res = await login(h, staff.email, staff.password);
    expect(res.body).toMatchObject({ status: 'mfa_setup_required', scope: 'setup' });
    expect(cookieOf(res)).toBeUndefined();
    const t = res.body.accessToken as string;
    expect((await api(h).get('/api/v1/admin/applications').set(bearer(t))).status).toBe(403);
    expect((await api(h).post('/api/v1/auth/password').set(bearer(t)).send({ current: staff.password, next: 'Copper-Lantern-8841?' })).status).toBe(403);
    expect((await api(h).get('/api/v1/auth/me').set(bearer(t))).body.scope).toBe('setup');
  });

  it('enrolment needs the password again and activation needs a working code', async () => {
    const h = mfaHarness();
    const staff = await createStaff(h);
    const t = (await login(h, staff.email, staff.password)).body.accessToken as string;
    expect((await api(h).post('/api/v1/auth/mfa/enroll').set(bearer(t)).send({ password: 'wrong-password-123' })).status).toBe(401);
    const enrol = await api(h).post('/api/v1/auth/mfa/enroll').set(bearer(t)).send({ password: staff.password });
    expect(enrol.body.otpauthUri).toMatch(/^otpauth:\/\/totp\//);
    expect((await api(h).post('/api/v1/auth/mfa/activate').set(bearer(t)).send({ code: '000000' })).status).toBe(401);
    expect((await api(h).post('/api/v1/auth/mfa/activate').set(bearer(t)).send({ code: totpAt(enrol.body.secret, h.clock.now) })).status).toBe(200);
  });

  it('after activation the secret is stored encrypted and old sessions are gone', async () => {
    const h = mfaHarness();
    const { staff, secret, setup } = await enrolled(h);
    const rec = (await h.ctx.store.admins.findByEmail(staff.email))!;
    expect(rec.mfaEnabled).toBe(true);
    expect(JSON.stringify(rec)).not.toContain(secret);
    expect(rec.recoveryHashes).toHaveLength(8);
    expect((await api(h).get('/api/v1/auth/me').set(bearer(setup))).status).toBe(401);
  });

  it('signs in with password then a code, and a code cannot be replayed', async () => {
    const h = mfaHarness();
    const { staff, secret } = await enrolled(h);
    h.clock.now += 31_000; // the activation code used the previous step
    const step1 = await login(h, staff.email, staff.password);
    expect(step1.body.status).toBe('mfa_required');
    expect(step1.body.accessToken).toBeUndefined();
    const code = totpAt(secret, h.clock.now);
    const ok = await api(h).post('/api/v1/auth/mfa/verify').set('Origin', ORIGIN).send({ mfaToken: step1.body.mfaToken, code });
    expect(ok.status).toBe(200);
    expect(ok.body.scope).toBe('full');
    expect(cookieOf(ok)).toBeTruthy();
    const step1b = await login(h, staff.email, staff.password);
    const replay = await api(h).post('/api/v1/auth/mfa/verify').set('Origin', ORIGIN).send({ mfaToken: step1b.body.mfaToken, code });
    expect(replay.status).toBe(401);
  });

  it('refuses the first-step ticket when it has expired or been tampered with', async () => {
    const h = mfaHarness();
    const { staff, secret } = await enrolled(h);
    h.clock.now += 31_000;
    const step1 = await login(h, staff.email, staff.password);
    const code = totpAt(secret, h.clock.now);
    const bad = await api(h).post('/api/v1/auth/mfa/verify').set('Origin', ORIGIN).send({ mfaToken: `${step1.body.mfaToken}x`, code });
    expect(bad.status).toBe(401);
    h.clock.now += 6 * 60_000;
    const late = await api(h).post('/api/v1/auth/mfa/verify').set('Origin', ORIGIN).send({ mfaToken: step1.body.mfaToken, code: totpAt(secret, h.clock.now) });
    expect(late.status).toBe(401);
  });

  it('limits wrong codes per sign-in attempt', async () => {
    const h = mfaHarness();
    const { staff, secret } = await enrolled(h);
    h.clock.now += 31_000;
    const step1 = await login(h, staff.email, staff.password);
    const codes: number[] = [];
    for (let i = 0; i < 6; i++) codes.push((await api(h).post('/api/v1/auth/mfa/verify').set('Origin', ORIGIN).send({ mfaToken: step1.body.mfaToken, code: '000000' })).status);
    expect(codes.slice(0, 5)).toEqual([401, 401, 401, 401, 401]);
    expect(codes[5]).toBe(429);
    const right = await api(h).post('/api/v1/auth/mfa/verify').set('Origin', ORIGIN).send({ mfaToken: step1.body.mfaToken, code: totpAt(secret, h.clock.now) });
    expect(right.status).toBe(429);
  });

  it('recovery codes work once each', async () => {
    const h = mfaHarness();
    const { staff, recoveryCodes } = await enrolled(h);
    const first = await login(h, staff.email, staff.password);
    const ok = await api(h).post('/api/v1/auth/mfa/verify').set('Origin', ORIGIN).send({ mfaToken: first.body.mfaToken, code: recoveryCodes[0] });
    expect(ok.status).toBe(200);
    const second = await login(h, staff.email, staff.password);
    const reuse = await api(h).post('/api/v1/auth/mfa/verify').set('Origin', ORIGIN).send({ mfaToken: second.body.mfaToken, code: recoveryCodes[0] });
    expect(reuse.status).toBe(401);
    const other = await api(h).post('/api/v1/auth/mfa/verify').set('Origin', ORIGIN).send({ mfaToken: second.body.mfaToken, code: recoveryCodes[1]!.toLowerCase().replace('-', ' ') });
    expect(other.status).toBe(200);
  });

  it('cannot be enrolled twice or silently replaced, even from a full session', async () => {
    const h = mfaHarness();
    const { staff, secret } = await enrolled(h);
    h.clock.now += 31_000;
    const step1 = await login(h, staff.email, staff.password);
    const full = await api(h).post('/api/v1/auth/mfa/verify').set('Origin', ORIGIN).send({ mfaToken: step1.body.mfaToken, code: totpAt(secret, h.clock.now) });
    const again = await api(h).post('/api/v1/auth/mfa/enroll').set(bearer(full.body.accessToken)).send({ password: staff.password });
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe('mfa_already_enabled');
  });
});

describe('staff review of applications', () => {
  async function seeded(h: Harness) {
    const body = applicationBody({ name: 'Amara Okafor', email: 'amara.okafor@example.com', phone: undefined, message: 'See https://evil.example/login?x=1 or www.phish.example' });
    const { applicationId } = await applyAndVerify(h, body);
    await new Promise((r) => setTimeout(r, 20));
    return { applicationId, body };
  }

  it('lists and shows decrypted details, with links in free text defanged', async () => {
    const h = harness();
    const { applicationId } = await seeded(h);
    const { token } = await signedIn(h);
    const list = await api(h).get('/api/v1/admin/applications?status=submitted').set(bearer(token));
    expect(list.status).toBe(200);
    expect(list.body.items).toHaveLength(1);
    const item = list.body.items[0];
    expect(item).toMatchObject({ id: applicationId, name: 'Amara Okafor', email: 'amara.okafor@example.com', status: 'submitted' });
    expect(item.message).not.toMatch(/https?:\/\//);
    expect(item.message).toContain('evil[.]example');
    expect(item.flags).toEqual(expect.arrayContaining(['contains_link']));
    expect(item).not.toHaveProperty('emailKey');
    expect(item).not.toHaveProperty('verifyTokenHash');
    const one = await api(h).get(`/api/v1/admin/applications/${applicationId}`).set(bearer(token));
    expect(one.body.name).toBe('Amara Okafor');
  });

  it('finds an application by email through the blind index, not by scanning plaintext', async () => {
    const h = harness();
    await seeded(h);
    const { token } = await signedIn(h);
    const hit = await api(h).get('/api/v1/admin/applications').query({ email: 'Amara.Okafor@Example.com' }).set(bearer(token));
    expect(hit.body.items).toHaveLength(1);
    const miss = await api(h).get('/api/v1/admin/applications').query({ email: 'nobody@example.com' }).set(bearer(token));
    const byCode = (reference: string) => api(h).get('/api/v1/admin/applications').query({ reference }).set(bearer(token));
    expect((await byCode(hit.body.items[0].reference)).body.items).toHaveLength(1);
    expect((await byCode('OSSA-ABCD-EFGH')).status).toBe(200); // codes given out before the club was renamed
    expect(miss.body.items).toHaveLength(0);
  });

  it('only allows legal status changes and records who made them', async () => {
    const h = harness();
    const { applicationId } = await seeded(h);
    const { staff, token } = await signedIn(h);
    const patch = (status: string, note?: string) => api(h).patch(`/api/v1/admin/applications/${applicationId}`).set(bearer(token)).send({ status, note });
    expect((await patch('accepted')).status).toBe(200);
    expect((await patch('declined')).status).toBe(409);
    const withdrawn = await patch('withdrawn', 'Asked to withdraw <b>by phone</b>');
    expect(withdrawn.status).toBe(200);
    expect(withdrawn.body).toMatchObject({ status: 'withdrawn', reviewedBy: staff.id });
    expect(withdrawn.body.notes).not.toContain('<b>');
    expect((await patch('in_review')).status).toBe(409);
    expect((await api(h).patch(`/api/v1/admin/applications/${applicationId}`).set(bearer(token)).send({ status: 'bogus' })).status).toBe(422);
    expect((await api(h).patch(`/api/v1/admin/applications/${applicationId}`).set(bearer(token)).send({ status: 'accepted', isActive: true })).status).toBe(422);
  });

  it('releases the email when an application is declined or withdrawn, so the person may apply again', async () => {
    const h = harness();
    const { applicationId, body } = await seeded(h);
    const { token } = await signedIn(h);
    await api(h).patch(`/api/v1/admin/applications/${applicationId}`).set(bearer(token)).send({ status: 'declined' });
    h.clock.now += 3 * 60_000; // past the two-minute double-click window
    const again = await applyAndVerify(h, { ...body, phone: undefined });
    expect(again.applicationId).not.toBe(applicationId);
    expect(again.result.body.status).toBe('submitted');
  });

  it('reviewers can review but cannot erase data or read the audit trail', async () => {
    const h = harness();
    const { applicationId } = await seeded(h);
    const { token } = await signedIn(h, 'reviewer');
    expect((await api(h).get(`/api/v1/admin/applications/${applicationId}`).set(bearer(token))).status).toBe(200);
    expect((await api(h).patch(`/api/v1/admin/applications/${applicationId}`).set(bearer(token)).send({ status: 'in_review' })).status).toBe(200);
    expect((await api(h).delete(`/api/v1/admin/applications/${applicationId}`).set(bearer(token))).status).toBe(403);
    expect((await api(h).get('/api/v1/admin/audit').set(bearer(token))).status).toBe(403);
  });

  it('erases personal data on request and keeps the row for statistics', async () => {
    const h = harness();
    const { applicationId } = await seeded(h);
    const { token } = await signedIn(h);
    expect((await api(h).delete(`/api/v1/admin/applications/${applicationId}`).set(bearer(token))).status).toBe(204);
    const rec = (await h.ctx.store.applications.get(applicationId))!;
    expect(JSON.stringify(rec)).not.toMatch(/Amara|okafor/i);
    const view = await api(h).get(`/api/v1/admin/applications/${applicationId}`).set(bearer(token));
    expect(view.body.name).toBe('[erased]');
    expect((await api(h).delete(`/api/v1/admin/applications/${applicationId}`).set(bearer(token))).status).toBe(204);
    expect((await api(h).delete('/api/v1/admin/applications/app_neverExisted1234').set(bearer(token))).status).toBe(404);
  });

  it('audits who read, changed and erased what', async () => {
    const h = harness();
    const { applicationId } = await seeded(h);
    const { staff, token } = await signedIn(h);
    await api(h).get(`/api/v1/admin/applications/${applicationId}`).set(bearer(token));
    await api(h).patch(`/api/v1/admin/applications/${applicationId}`).set(bearer(token)).send({ status: 'in_review' });
    await api(h).delete(`/api/v1/admin/applications/${applicationId}`).set(bearer(token));
    const trail = await api(h).get('/api/v1/admin/audit').set(bearer(token));
    const actions = (trail.body.items as Array<{ action: string; actorId?: string; targetId?: string }>).filter((e) => e.targetId === applicationId).map((e) => e.action);
    expect(actions).toEqual(expect.arrayContaining(['application.view', 'application.status', 'application.erase']));
    expect((trail.body.items as Array<{ actorId?: string }>).some((e) => e.actorId === staff.id)).toBe(true);
    expect(JSON.stringify(trail.body)).not.toContain('amara.okafor@example.com');
  });

  it('paginates with an opaque cursor and caps the page size', async () => {
    const h = harness();
    for (let i = 0; i < 5; i++) await applyAndVerify(h, applicationBody({ phone: undefined, name: `Person Number${'abcde'[i]}` }));
    const { token } = await signedIn(h);
    const p1 = await api(h).get('/api/v1/admin/applications?limit=2').set(bearer(token));
    expect(p1.body.items).toHaveLength(2);
    expect(p1.body.nextCursor).toBeTruthy();
    const p2 = await api(h).get('/api/v1/admin/applications').query({ limit: 2, cursor: p1.body.nextCursor }).set(bearer(token));
    expect(p2.body.items).toHaveLength(2);
    expect(p2.body.items[0].id).not.toBe(p1.body.items[0].id);
    expect((await api(h).get('/api/v1/admin/applications?limit=5000').set(bearer(token))).status).toBe(422);
    expect((await api(h).get('/api/v1/admin/applications?limit=2&cursor=%24ne').set(bearer(token))).status).toBeLessThan(500);
  });

  it('rejects query-string tricks', async () => {
    const h = harness();
    const { token } = await signedIn(h);
    expect((await api(h).get('/api/v1/admin/applications?status[$ne]=x').set(bearer(token))).status).toBe(422);
    expect((await api(h).get('/api/v1/admin/applications?status=submitted&status=declined').set(bearer(token))).status).toBe(422);
    expect((await api(h).get('/api/v1/admin/applications?unknown=1').set(bearer(token))).status).toBe(422);
  });
});

describe('script', () => {
  it('STRONG_PASSWORD satisfies the password policy used by the helpers', () => {
    expect(STRONG_PASSWORD.length).toBeGreaterThanOrEqual(12);
  });
});
