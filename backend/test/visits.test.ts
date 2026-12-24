import { describe, expect, it } from 'vitest';
import { dayInWindow } from '../src/modules/visits.js';
import { api, bearer, createStaff, formToken, harness, idemKey, login, requestVisit, visitBody, type Harness } from './helpers.js';

const stored = async (h: Harness) => (await h.ctx.store.visits.list({ limit: 100 })).items;
const day = (h: Harness, offset: number) => new Date(h.clock.now + offset * 86_400_000).toISOString().slice(0, 10);

async function staffToken(h: Harness, role: 'admin' | 'reviewer' = 'admin') {
  const s = await createStaff(h, { role });
  return (await login(h, s.email, s.password)).body.accessToken as string;
}

describe('POST /visits', () => {
  it('stores the request with personal data encrypted, and sends nothing to the unverified address', async () => {
    const h = harness({ env: { STAFF_NOTIFY_EMAIL: 'staff@ossa.test' } });
    const body = visitBody(h);
    const res = await requestVisit(h, body);
    expect(res.status).toBe(202);
    expect(res.body).toEqual({ status: 'received', reference: expect.stringMatching(/^VISIT-[A-Z0-9]{4}-[A-Z0-9]{4}$/) });
    const [v] = await stored(h);
    expect(v).toMatchObject({ status: 'requested', day: body.day, time: 'morning', interests: ['strength'], membership: 'club' });
    const raw = JSON.stringify(v);
    for (const secret of ['Test Visitor', body.email as string, '7400', 'knee']) expect(raw).not.toContain(secret);
    await new Promise((r) => setTimeout(r, 10));
    expect(h.outbox.mail.map((m) => m.to)).toEqual(['staff@ossa.test']);
    expect(JSON.stringify(h.outbox.mail)).not.toContain(body.email);
  });

  it('needs only name, email, day and time', async () => {
    const h = harness();
    const { name, email, day: d, time } = visitBody(h);
    expect((await requestVisit(h, { name, email, day: d, time })).status).toBe(202);
    expect((await requestVisit(h, visitBody(h, { phone: '', membership: '', note: '' }))).status).toBe(202);
  });

  it('answers with one message per bad field', async () => {
    const h = harness();
    const res = await requestVisit(h, visitBody(h, { name: '', email: 'nope', phone: '12', day: '', time: '' }));
    expect(res.status).toBe(422);
    expect(Object.keys(res.body.error.details.fields).sort()).toEqual(['day', 'email', 'name', 'phone', 'time']);
    expect(await stored(h)).toHaveLength(0);
  });

  it('refuses unknown fields, impossible dates, Sundays and days outside the window', async () => {
    const h = harness();
    expect((await requestVisit(h, visitBody(h, { status: 'confirmed' }))).status).toBe(422);
    const sunday = [1, 2, 3, 4, 5, 6, 7].map((i) => day(h, i)).find((d) => new Date(d).getUTCDay() === 0)!;
    for (const d of ['2027-02-30', 'tomorrow', sunday, day(h, -2), day(h, 30)]) {
      const res = await requestVisit(h, visitBody(h, { day: d }));
      expect([d, res.status, Object.keys(res.body.error.details.fields)]).toEqual([d, 422, ['day']]);
    }
  });

  it('accepts every day the website can offer, whatever the visitor’s time zone', () => {
    const now = new Date('2026-03-10T23:30:00Z');
    expect(dayInWindow('2026-03-10', now)).toBe(true); // tomorrow for someone still on the 9th
    expect(dayInWindow('2026-03-25', now)).toBe(true); // last day for someone already on the 11th
    expect(dayInWindow('2026-03-09', now)).toBe(false);
    expect(dayInWindow('2026-03-26', now)).toBe(false);
  });

  it('needs a form token, once', async () => {
    const h = harness();
    expect((await requestVisit(h, visitBody(h), { token: null })).body.error.code).toBe('form_invalid');
    const token = await formToken(h);
    expect((await requestVisit(h, visitBody(h), { token })).status).toBe(202);
    expect((await requestVisit(h, visitBody(h), { token })).body.error.code).toBe('form_used');
  });

  it('refuses a failed CAPTCHA and a foreign origin', async () => {
    const h = harness({ captcha: async () => false });
    expect((await requestVisit(h, visitBody(h))).body.error.code).toBe('captcha_failed');
    expect((await requestVisit(h, visitBody(h), { origin: 'https://evil.test' })).status).toBe(403);
  });

  it('replays a retry with the same key instead of saving twice', async () => {
    const h = harness();
    const key = idemKey();
    const body = visitBody(h);
    const first = await requestVisit(h, body, { key });
    const again = await requestVisit(h, body, { key });
    expect(again.headers['idempotent-replay']).toBe('true');
    expect(again.body).toEqual(first.body);
    expect(await stored(h)).toHaveLength(1);
    expect((await requestVisit(h, { ...body, time: 'evening' }, { key })).body.error.code).toBe('idempotency_key_reuse');
  });

  it('gives bots that fill the honeypot a fake success', async () => {
    const h = harness();
    const res = await requestVisit(h, visitBody(h, { website: 'http://spam.test' }), { token: null });
    expect(res.status).toBe(202);
    expect(await stored(h)).toHaveLength(0);
  });

  it('limits requests per client and per email address', async () => {
    const perIp = harness({ limits: { policies: { visit_ip: { points: 2, duration: 3600 } } } });
    for (const want of [202, 202, 429]) expect((await requestVisit(perIp, visitBody(perIp))).status).toBe(want);
    const perPerson = harness({ limits: { policies: { visit_identity: { points: 1, duration: 3600 } } } });
    const email = 'same@example.com';
    for (const want of [202, 429]) expect((await requestVisit(perPerson, visitBody(perPerson, { email, note: String(want) }))).status).toBe(want);
  });

  it('does not count a form that was sent too soon, or with a bad or expired token, against the hourly limit', async () => {
    const h = harness({ env: { MIN_FORM_AGE_MS: '2500' }, limits: { policies: { visit_ip: { points: 1, duration: 3600 } } } });
    const token = await formToken(h);
    const body = visitBody(h);
    expect((await requestVisit(h, body, { token })).body.error.code).toBe('too_fast');
    expect((await requestVisit(h, body, { token: 'not.a.token' })).body.error.code).toBe('form_invalid');
    h.clock.now += 3 * 3_600_000;
    expect((await requestVisit(h, body, { token })).body.error.code).toBe('form_expired');
    const fresh = await formToken(h);
    h.clock.now += 3000;
    expect((await requestVisit(h, body, { token: fresh })).status).toBe(202);
    const next = await formToken(h);
    h.clock.now += 3000;
    expect((await requestVisit(h, visitBody(h), { token: next })).status).toBe(429);
  });

  it('still counts a token that was already used, and a failed CAPTCHA', async () => {
    const h = harness({ limits: { policies: { visit_ip: { points: 2, duration: 3600 } } } });
    const token = await formToken(h);
    expect((await requestVisit(h, visitBody(h), { token })).status).toBe(202);
    expect((await requestVisit(h, visitBody(h), { token })).body.error.code).toBe('form_used');
    expect((await requestVisit(h, visitBody(h))).status).toBe(429);
    const bots = harness({ captcha: async () => false, limits: { policies: { visit_ip: { points: 1, duration: 3600 } } } });
    expect((await requestVisit(bots, visitBody(bots))).body.error.code).toBe('captcha_failed');
    expect((await requestVisit(bots, visitBody(bots))).status).toBe(429);
  });

  it('answers with the saved visit when only remembering the result fails, and a retry does not save it twice', async () => {
    const h = harness();
    const idem = h.ctx.store.idempotency;
    const complete = idem.complete.bind(idem);
    let broken = true;
    idem.complete = async (...a) => {
      if (broken) throw new Error('database hiccup');
      return complete(...a);
    };
    const key = idemKey();
    const body = visitBody(h);
    const first = await requestVisit(h, body, { key });
    expect(first.status).toBe(202);
    expect(first.body.reference).toBe((await stored(h))[0]!.reference);
    broken = false;
    await requestVisit(h, body, { key });
    expect(await stored(h)).toHaveLength(1);
  });

  it('rejects a domain without mail when that check is enforced', async () => {
    const h = harness({ env: { EMAIL_DNS_CHECK: 'enforce' }, mailDomain: async () => 'none' });
    expect(Object.keys((await requestVisit(h, visitBody(h))).body.error.details.fields)).toEqual(['email']);
  });
});

describe('staff visits', () => {
  it('needs a session', async () => {
    expect((await api(harness()).get('/api/v1/admin/visits')).status).toBe(401);
  });

  it('lists, filters, reads and audits, with links in notes made harmless', async () => {
    const h = harness();
    const body = visitBody(h, { note: 'See https://evil.example/x' });
    await requestVisit(h, body);
    await requestVisit(h, visitBody(h));
    const auth = bearer(await staffToken(h));
    const get = (q: string) => api(h).get(`/api/v1/admin/visits${q}`).set(auth);
    expect((await get('')).body.items).toHaveLength(2);
    const [v] = (await get(`?email=${encodeURIComponent(body.email as string)}`)).body.items;
    expect(v).toMatchObject({ name: 'Test Visitor', email: body.email, phone: '+447400123456', day: body.day, status: 'requested' });
    expect(v.note).not.toContain('https://evil.example');
    expect(v.flags.length).toBeGreaterThan(0);
    expect((await get(`?status=confirmed`)).body.items).toHaveLength(0);
    expect((await get(`?day=${body.day as string}`)).body.items).toHaveLength(2);
    expect((await get('?nope=1')).status).toBe(422);
    expect((await get(`/${v.id as string}`)).body.reference).toBe(v.reference);
    expect((await get('/vis_missing')).status).toBe(404);
    expect((await h.ctx.store.audit.list({ limit: 50, action: 'visit.view' })).items).toHaveLength(1);
  });

  it('moves a visit through its statuses, and only an admin can erase it', async () => {
    const h = harness();
    await requestVisit(h, visitBody(h));
    const id = (await stored(h))[0]!.id;
    const reviewer = bearer(await staffToken(h, 'reviewer'));
    const patch = (status: string, note?: string) => api(h).patch(`/api/v1/admin/visits/${id}`).set(reviewer).send({ status, note });
    expect((await patch('completed')).body.error.code).toBe('bad_transition');
    expect((await patch('confirmed', 'Called back')).body.notes).toContain('Called back');
    expect((await patch('completed')).status).toBe(200);
    expect((await api(h).delete(`/api/v1/admin/visits/${id}`).set(reviewer)).status).toBe(403);
    const admin = bearer(await staffToken(h));
    expect((await api(h).delete(`/api/v1/admin/visits/${id}`).set(admin)).status).toBe(204);
    const view = (await api(h).get(`/api/v1/admin/visits/${id}`).set(admin)).body;
    expect(view).toMatchObject({ name: '[erased]', email: '[erased]' });
    expect(view.note ?? view.phone ?? view.notes).toBeUndefined();
  });
});
