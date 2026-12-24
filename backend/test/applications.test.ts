import { describe, expect, it } from 'vitest';
import { ORIGIN, api, apply, applicationBody, applyAndVerify, formToken, harness, idemKey } from './helpers.js';

describe('application flow', () => {
  it('accepts a valid application, sends codes to the applicant, and completes after both are confirmed', async () => {
    const h = harness();
    const body = applicationBody();
    const res = await apply(h, body);
    expect(res.status).toBe(202);
    expect(res.body).toMatchObject({ verify: { email: true, phone: true }, expiresInSec: 600, resendAfterSec: 60 });
    expect(res.body.reference).toMatch(/^MEET-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    expect(h.outbox.mail).toHaveLength(1);
    expect(h.outbox.sms).toHaveLength(1);
    expect(h.outbox.mail[0]!.to).toBe((body.email as string).toLowerCase());
    expect(h.outbox.sms[0]!.to).toBe('+447400123456');

    const { applicationId, verificationToken } = res.body;
    const v1 = await api(h).post(`/api/v1/applications/${applicationId}/verify`).send({ channel: 'email', code: h.outbox.lastCode(body.email as string), verificationToken });
    expect(v1.status).toBe(200);
    expect(v1.body).toMatchObject({ status: 'pending_verification', remaining: ['phone'] });

    const v2 = await api(h).post(`/api/v1/applications/${applicationId}/verify`).send({ channel: 'phone', code: h.outbox.lastCode('+447400123456'), verificationToken });
    expect(v2.status).toBe(200);
    expect(v2.body).toMatchObject({ status: 'submitted', remaining: [] });

    await new Promise((r) => setTimeout(r, 20));
    const confirmations = h.outbox.mail.filter((m) => m.msg.subject.toLowerCase().includes('received') || m.to === (body.email as string).toLowerCase());
    expect(confirmations.length).toBeGreaterThanOrEqual(2);
  });

  it('stores personal data encrypted and never in the clear', async () => {
    const h = harness();
    const body = applicationBody({ name: 'Zainab Rahimi', email: 'zainab.rahimi@example.com', phone: '+91 98765 43210' });
    const { applicationId } = (await apply(h, body)).body;
    const rec = (await h.ctx.store.applications.get(applicationId))!;
    const dump = JSON.stringify(rec);
    for (const secret of ['Zainab', 'Rahimi', 'zainab.rahimi', '98765', 'quieter floor']) expect(dump).not.toContain(secret);
    expect(h.ctx.cipher.decrypt(rec.nameEnc, `${rec.id}:name`)).toBe('Zainab Rahimi');
  });

  it('refuses a ciphertext moved to another record (AAD binding)', async () => {
    const h = harness();
    const a = (await apply(h, applicationBody())).body.applicationId as string;
    const b = (await apply(h, applicationBody())).body.applicationId as string;
    const recA = (await h.ctx.store.applications.get(a))!;
    expect(() => h.ctx.cipher.decrypt(recA.nameEnc, `${b}:name`)).toThrow();
  });

  describe('input validation', () => {
    const cases: Array<[string, Record<string, unknown>, string]> = [
      ['missing consent', { consent: false }, 'consent'],
      ['no tier on an application', { tier: '' }, 'tier'],
      ['bad email', { email: 'not-an-email' }, 'email'],
      ['email with CRLF header injection', { email: 'a@example.com\r\nBcc: victim@example.com' }, 'email'],
      ['disposable email', { email: 'x@mailinator.com' }, 'email'],
      ['name with markup', { name: '<script>alert(1)</script>' }, 'name'],
      ['name with a link', { name: 'Visit http://evil.example now' }, 'name'],
      ['name with digits', { name: 'Free Gift 1000' }, 'name'],
      ['phone number that is not valid', { phone: '123' }, 'phone'],
      ['phone in a region we do not text', { phone: '+81 90 1234 5678' }, 'phone'],
      ['premium-rate phone', { phone: '+44 9090 900 123' }, 'phone'],
      ['unknown extra field (mass assignment)', { status: 'accepted' }, '_'],
      ['unknown tier', { tier: 'platinum' }, 'tier'],
    ];
    it.each(cases)('rejects %s with 422 and a field message', async (_name, over, field) => {
      const h = harness();
      const res = await apply(h, applicationBody(over));
      expect(res.status).toBe(422);
      expect(res.body.error.code).toBe('validation_failed');
      expect(Object.keys(res.body.error.details.fields)).toContain(field === '_' ? Object.keys(res.body.error.details.fields)[0] : field);
      expect(h.outbox.mail).toHaveLength(0);
      expect(h.outbox.sms).toHaveLength(0);
    });

    it('rejects over-long fields and oversize bodies', async () => {
      const h = harness();
      expect((await apply(h, applicationBody({ message: 'x'.repeat(1001) }))).status).toBe(422);
      const big = await apply(h, applicationBody({ message: 'x'.repeat(20_000) }));
      expect(big.status).toBe(413);
      expect(big.body.error.code).toBe('payload_too_large');
    });

    it('neutralises markup in the free-text message before it is stored', async () => {
      const h = harness();
      const res = await apply(h, applicationBody({ message: 'Hi <img src=x onerror=alert(1)> there \u{202E}evil\u{200B}' }));
      expect(res.status).toBe(202);
      const rec = (await h.ctx.store.applications.get(res.body.applicationId))!;
      const stored = h.ctx.cipher.decrypt(rec.messageEnc!, `${rec.id}:message`);
      expect(stored).not.toMatch(/[<>]/);
      expect(stored).not.toMatch(/[\u{202E}\u{200B}]/u);
      expect(rec.flags).toContain('markup_in_text');
    });

    it('a viewing request needs no phone or tier', async () => {
      const h = harness();
      const res = await apply(h, applicationBody({ intent: 'viewing', tier: undefined, phone: undefined }));
      expect(res.status).toBe(202);
      expect(res.body.verify).toEqual({ email: true, phone: false });
      expect(h.outbox.sms).toHaveLength(0);
    });

    it('can skip phone verification by configuration', async () => {
      const h = harness({ env: { REQUIRE_PHONE_VERIFICATION: 'false' } });
      const res = await apply(h, applicationBody());
      expect(res.body.verify).toEqual({ email: true, phone: false });
      expect(h.outbox.sms).toHaveLength(0);
    });
  });

  describe('verification codes', () => {
    it('locks a code after five wrong guesses, even if the next guess is right', async () => {
      const h = harness();
      const body = applicationBody({ phone: undefined });
      const { applicationId, verificationToken } = (await apply(h, body)).body;
      const real = h.outbox.lastCode(body.email as string)!;
      const wrong = real === '000000' ? '111111' : '000000';
      for (let i = 0; i < 5; i++) {
        const r = await api(h).post(`/api/v1/applications/${applicationId}/verify`).send({ channel: 'email', code: wrong, verificationToken });
        expect(r.status).toBe(400);
        expect(r.body.error.code).toBe('invalid_code');
      }
      const late = await api(h).post(`/api/v1/applications/${applicationId}/verify`).send({ channel: 'email', code: real, verificationToken });
      expect(late.status).toBe(429);
      expect(late.body.error.code).toBe('too_many_attempts');
    });

    it('expires a code after the TTL', async () => {
      const h = harness();
      const body = applicationBody({ phone: undefined });
      const { applicationId, verificationToken } = (await apply(h, body)).body;
      const code = h.outbox.lastCode(body.email as string);
      h.clock.now += 11 * 60_000;
      const r = await api(h).post(`/api/v1/applications/${applicationId}/verify`).send({ channel: 'email', code, verificationToken });
      expect(r.status).toBe(400);
      expect(r.body.error.code).toBe('code_expired');
    });

    it('a code works exactly once', async () => {
      const h = harness();
      const body = applicationBody({ phone: undefined, intent: 'viewing', tier: undefined });
      const { applicationId, verificationToken } = (await apply(h, body)).body;
      const code = h.outbox.lastCode(body.email as string);
      expect((await api(h).post(`/api/v1/applications/${applicationId}/verify`).send({ channel: 'email', code, verificationToken })).status).toBe(200);
      const again = await api(h).post(`/api/v1/applications/${applicationId}/verify`).send({ channel: 'email', code, verificationToken });
      expect(again.status).toBe(400);
    });

    it('needs the verification token as well as the id: a guessed or leaked id alone is useless', async () => {
      const h = harness();
      const body = applicationBody({ phone: undefined });
      const { applicationId } = (await apply(h, body)).body;
      const code = h.outbox.lastCode(body.email as string);
      const r = await api(h).post(`/api/v1/applications/${applicationId}/verify`).send({ channel: 'email', code, verificationToken: 'x'.repeat(32) });
      expect(r.status).toBe(400);
      expect(r.body.error.code).toBe('invalid_code');
    });

    it('answers identically for an unknown application and a wrong code (no enumeration)', async () => {
      const h = harness();
      const body = applicationBody({ phone: undefined });
      const { applicationId, verificationToken } = (await apply(h, body)).body;
      const wrong = await api(h).post(`/api/v1/applications/${applicationId}/verify`).send({ channel: 'email', code: '999999', verificationToken });
      const unknown = await api(h).post('/api/v1/applications/app_doesNotExistAtAll123/verify').send({ channel: 'email', code: '999999', verificationToken });
      expect(unknown.status).toBe(wrong.status);
      expect(unknown.body.error.code).toBe(wrong.body.error.code);
      expect(unknown.body.error.message).toBe(wrong.body.error.message);
    });

    it('rejects malformed codes before doing any work', async () => {
      const h = harness();
      const { applicationId, verificationToken } = (await apply(h, applicationBody({ phone: undefined }))).body;
      for (const code of ['12345', '1234567', 'abcdef', '12 345', "' OR 1=1", '']) {
        const r = await api(h).post(`/api/v1/applications/${applicationId}/verify`).send({ channel: 'email', code, verificationToken });
        expect(r.status).toBe(422);
      }
      const op = await api(h).post(`/api/v1/applications/${applicationId}/verify`).send({ channel: 'email', code: { $ne: '' }, verificationToken });
      expect(op.status).toBe(400);
    });

    it('enforces the resend cooldown and an hourly cap', async () => {
      const h = harness();
      const body = applicationBody({ phone: undefined });
      const { applicationId, verificationToken } = (await apply(h, body)).body;
      const resend = () => api(h).post(`/api/v1/applications/${applicationId}/resend`).send({ channel: 'email', verificationToken });

      const tooSoon = await resend();
      expect(tooSoon.status).toBe(429);
      expect(tooSoon.body.error.code).toBe('resend_too_soon');
      expect(Number(tooSoon.headers['retry-after'])).toBeGreaterThan(0);

      h.clock.now += 61_000;
      expect((await resend()).status).toBe(202);
      h.clock.now += 61_000;
      expect((await resend()).status).toBe(202);
      h.clock.now += 61_000;
      const capped = await resend();
      expect(capped.status).toBe(429);
      expect(capped.body.error.code).toBe('rate_limited');
      expect(h.outbox.mail.filter((m) => m.to === (body.email as string).toLowerCase())).toHaveLength(3);
    });

    it('an old code stops working when a new one is issued', async () => {
      const h = harness();
      const body = applicationBody({ phone: undefined });
      const { applicationId, verificationToken } = (await apply(h, body)).body;
      const first = h.outbox.lastCode(body.email as string)!;
      h.clock.now += 61_000;
      await api(h).post(`/api/v1/applications/${applicationId}/resend`).send({ channel: 'email', verificationToken });
      const second = h.outbox.lastCode(body.email as string)!;
      if (first !== second) {
        const r = await api(h).post(`/api/v1/applications/${applicationId}/verify`).send({ channel: 'email', code: first, verificationToken });
        expect(r.status).toBe(400);
      }
      expect((await api(h).post(`/api/v1/applications/${applicationId}/verify`).send({ channel: 'email', code: second, verificationToken })).status).toBe(200);
    });

    it('two simultaneous correct submissions of the same code succeed once', async () => {
      const h = harness();
      const body = applicationBody({ phone: undefined });
      const { applicationId, verificationToken } = (await apply(h, body)).body;
      const code = h.outbox.lastCode(body.email as string);
      const results = await Promise.all(Array.from({ length: 6 }, () => api(h).post(`/api/v1/applications/${applicationId}/verify`).send({ channel: 'email', code, verificationToken })));
      expect(results.filter((r) => r.status === 200)).toHaveLength(1);
    });
  });

  describe('duplicate protection', () => {
    it('returns the same response shape for a duplicate and tells only the real owner', async () => {
      const h = harness();
      const body = applicationBody({ phone: undefined });
      const first = await applyAndVerify(h, body);
      expect(first.result.body.status).toBe('submitted');
      const mailBefore = h.outbox.mail.length;

      const dup = await apply(h, { ...body, name: 'Someone Else' });
      expect(dup.status).toBe(202);
      const fresh = await apply(h, applicationBody({ phone: undefined }));
      expect(Object.keys(dup.body).sort()).toEqual(Object.keys(fresh.body).sort());
      expect(dup.body.applicationId).not.toBe(first.applicationId);

      await new Promise((r) => setTimeout(r, 30));
      const toOwner = h.outbox.mail.slice(mailBefore).filter((m) => m.to === (body.email as string).toLowerCase());
      expect(toOwner.length).toBeGreaterThanOrEqual(1);
      expect(toOwner.some((m) => m.msg.text.includes('already'))).toBe(true);
      // The decoy cannot be used to confirm anything.
      const probe = await api(h).post(`/api/v1/applications/${dup.body.applicationId}/verify`).send({ channel: 'email', code: '123456', verificationToken: dup.body.verificationToken });
      expect(probe.status).toBe(400);
    });

    it('treats gmail dots, +tags and case as the same mailbox', async () => {
      const h = harness();
      const first = await applyAndVerify(h, applicationBody({ email: 'jane.doe@gmail.com', phone: undefined }));
      expect(first.result.body.status).toBe('submitted');
      const mailBefore = h.outbox.mail.length;
      const variants = ['JaneDoe@gmail.com', 'jane.doe+gym@gmail.com', 'j.a.n.e.d.o.e@googlemail.com'];
      for (const email of variants) {
        const res = await apply(h, applicationBody({ email, phone: undefined }));
        expect(res.status).toBe(202);
      }
      await new Promise((r) => setTimeout(r, 30));
      // none of them produced a code for a new application; the owner was told instead
      const sent = h.outbox.mail.slice(mailBefore);
      expect(sent.every((m) => m.to === 'janedoe@gmail.com' || m.to === 'jane.doe@gmail.com')).toBe(true);
      expect(sent.some((m) => /\b\d{6}\b/.test(m.msg.text) && !m.msg.text.includes('already'))).toBe(false);
    });

    it('treats the same phone number written differently as a duplicate', async () => {
      const h = harness();
      await applyAndVerify(h, applicationBody({ phone: '+44 7400 123456' }));
      const smsBefore = h.outbox.sms.length;
      const res = await apply(h, applicationBody({ phone: '07400 123456' }));
      expect(res.status).toBe(202);
      expect(h.outbox.sms.length).toBe(smsBefore);
    });

    it('flags (but does not block) a similar name for staff to judge', async () => {
      const h = harness();
      await apply(h, applicationBody({ name: 'Catherine Smith', phone: undefined }));
      const unrelated = await apply(h, applicationBody({ name: 'Wei Zhang', phone: undefined }));
      expect((await h.ctx.store.applications.get(unrelated.body.applicationId))!.flags).not.toContain('possible_duplicate_name');
      const second = await apply(h, applicationBody({ name: 'Catherine Smyth', phone: undefined }));
      const rec = (await h.ctx.store.applications.get(second.body.applicationId))!;
      expect(rec.flags).toContain('possible_duplicate_name');
      expect(rec.duplicateOf.length).toBe(1);
    });

    it('lets someone who never confirmed simply start again: a new application and a new code, nothing of the old one reused', async () => {
      const h = harness();
      const body = applicationBody({ phone: undefined });
      const first = (await apply(h, body)).body;
      h.clock.now += 3 * 60_000;
      const again = await apply(h, body);
      expect(again.status).toBe(202);
      expect(again.body.applicationId).not.toBe(first.applicationId);
      expect(again.body.reference).not.toBe(first.reference);
      expect(again.body.verificationToken).not.toBe(first.verificationToken);
      expect((await h.ctx.store.applications.get(first.applicationId))).toMatchObject({ status: 'expired', isActive: false });
      // the old secret and the old code no longer authorise anything...
      const old = await api(h).post(`/api/v1/applications/${first.applicationId}/verify`).send({ channel: 'email', code: h.outbox.lastCode(body.email as string), verificationToken: first.verificationToken });
      expect(old.status).toBe(400);
      // ...and the new ones do.
      const ok = await api(h).post(`/api/v1/applications/${again.body.applicationId}/verify`).send({ channel: 'email', code: h.outbox.lastCode(body.email as string), verificationToken: again.body.verificationToken });
      expect(ok.status).toBe(200);
      expect(ok.body.status).toBe('submitted');
    });

    it('a decoy cannot be told apart from a real application by probing it', async () => {
      const h = harness();
      // A real, unconfirmed application...
      const real = (await apply(h, applicationBody({ phone: undefined }))).body;
      // ...and a decoy: someone submits details that already belong to a confirmed applicant.
      const owner = applicationBody({ phone: undefined });
      await applyAndVerify(h, owner);
      const decoy = (await apply(h, { ...owner, name: 'Another Person' })).body;
      expect(Object.keys(decoy).sort()).toEqual(Object.keys(real).sort());

      const script = async (app: { applicationId: string; verificationToken: string }) => {
        const seen: string[] = [];
        const note = (r: { status: number; body: { error?: { code?: string } } }) => seen.push(`${r.status}:${r.body.error?.code ?? 'ok'}`);
        const post = (path: string, payload: object) => api(h).post(`/api/v1/applications/${app.applicationId}/${path}`).send({ ...payload, verificationToken: app.verificationToken });
        for (let i = 0; i < 6; i++) note(await post('verify', { channel: 'email', code: '000000' }));
        note(await post('resend', { channel: 'email' }));
        for (let i = 0; i < 4; i++) {
          h.clock.now += 61_000;
          note(await post('resend', { channel: 'email' }));
        }
        note(await post('resend', { channel: 'phone' }));
        return seen;
      };
      const mailBefore = h.outbox.mail.length;
      const t0 = h.clock.now; // both were created at t0: replay the same timeline for each
      const decoySeq = await script(decoy);
      await new Promise((r) => setTimeout(r, 20));
      h.clock.now = t0;
      const realSeq = await script(real);
      expect(decoySeq).toEqual(realSeq);
      // sanity: the script exercised every outcome (wrong code, lock-out, cooldown, success, hourly cap, no such channel)
      expect(new Set(realSeq).size).toBeGreaterThanOrEqual(5);
      // and the decoy sent nothing to the owner except the one "already applied" notice
      const toOwner = h.outbox.mail.slice(mailBefore).filter((m) => m.to === (owner.email as string).toLowerCase());
      expect(toOwner.every((m) => !/\b\d{6}\b/.test(m.msg.text) || m.msg.text.includes('already'))).toBe(true);
    });

    it('a decoy can never be verified, whatever code is tried', async () => {
      const h = harness();
      const owner = applicationBody({ phone: undefined });
      await applyAndVerify(h, owner);
      const decoy = (await apply(h, { ...owner, name: 'Another Person' })).body;
      for (const code of ['000000', '123456', h.outbox.lastCode(owner.email as string) ?? '999999']) {
        const r = await api(h).post(`/api/v1/applications/${decoy.applicationId}/verify`).send({ channel: 'email', code, verificationToken: decoy.verificationToken });
        expect(r.status).toBeGreaterThanOrEqual(400);
      }
      expect((await h.ctx.store.applications.get(decoy.applicationId))).toBeNull();
    });

    it('a forged decoy token does not work', async () => {
      const h = harness();
      const r = await api(h).post('/api/v1/applications/app_forgedForgedForged1/verify').send({ channel: 'email', code: '123456', verificationToken: 'f'.repeat(32) });
      expect(r.status).toBe(400);
      const s = await api(h).post('/api/v1/applications/app_forgedForgedForged1/resend').send({ channel: 'email', verificationToken: 'f'.repeat(32) });
      expect(s.status).toBe(400);
    });

    it('frees the address when an unconfirmed application expires', async () => {
      const h = harness({ env: { PENDING_TTL_HOURS: '1' } });
      const body = applicationBody({ phone: undefined });
      const first = (await apply(h, body)).body;
      h.clock.now += 2 * 3_600_000;
      expect(await h.services.applications.expireStale()).toBe(1);
      const second = await apply(h, body);
      expect(second.status).toBe(202);
      expect(second.body.applicationId).not.toBe(first.applicationId);
    });

    it('concurrent identical submissions create exactly one application', async () => {
      const h = harness();
      const body = applicationBody({ phone: undefined });
      const tokens = await Promise.all(Array.from({ length: 6 }, () => formToken(h)));
      const results = await Promise.all(tokens.map((t) => apply(h, body, { token: t })));
      expect(results.every((r) => r.status === 202)).toBe(true);
      const codesSent = h.outbox.mail.filter((m) => m.to === (body.email as string).toLowerCase() && /\b\d{6}\b/.test(m.msg.text));
      const ids = new Set(results.map((r) => r.body.applicationId));
      expect(ids.size).toBeGreaterThanOrEqual(1);
      const page = await h.ctx.store.applications.list({ limit: 50 });
      expect(page.items.filter((a) => a.isActive)).toHaveLength(1);
      expect(codesSent.length).toBeGreaterThanOrEqual(1);
    });
  });

  describe('bots, forms and replays', () => {
    it('needs a valid form token', async () => {
      const h = harness();
      expect((await apply(h, applicationBody(), { token: null })).body.error.code).toBe('form_invalid');
      expect((await apply(h, applicationBody(), { token: 'a.b.c' })).body.error.code).toBe('form_invalid');
      const t = await formToken(h);
      const [ts, nonce, sig] = t.split('.');
      expect((await apply(h, applicationBody(), { token: `${ts}.${nonce}x.${sig}` })).status).toBe(400);
    });

    it('rejects a form token that is too fresh and one that is too old', async () => {
      const h = harness({ env: { MIN_FORM_AGE_MS: '2500' } });
      const t = await formToken(h);
      const fast = await apply(h, applicationBody(), { token: t });
      expect(fast.status).toBe(429);
      expect(fast.body.error.code).toBe('too_fast');
      h.clock.now += 3 * 3_600_000;
      const old = await apply(h, applicationBody(), { token: t });
      expect(old.body.error.code).toBe('form_expired');
    });

    it('does not count a form that was sent too soon, or with an expired token, against the hourly limit', async () => {
      const h = harness({ env: { MIN_FORM_AGE_MS: '2500' }, limits: { policies: { submit_ip: { points: 1, duration: 3600 } } } });
      const token = await formToken(h);
      const body = applicationBody();
      expect((await apply(h, body, { token })).body.error.code).toBe('too_fast');
      h.clock.now += 3 * 3_600_000;
      expect((await apply(h, body, { token })).body.error.code).toBe('form_expired');
      const fresh = await formToken(h);
      h.clock.now += 3000;
      expect((await apply(h, body, { token: fresh })).status).toBe(202);
      const next = await formToken(h);
      h.clock.now += 3000;
      expect((await apply(h, applicationBody(), { token: next })).status).toBe(429);
    });

    it('a form token is good for one successful submission', async () => {
      const h = harness();
      const t = await formToken(h);
      expect((await apply(h, applicationBody(), { token: t })).status).toBe(202);
      const reuse = await apply(h, applicationBody(), { token: t });
      expect(reuse.status).toBe(400);
      expect(reuse.body.error.code).toBe('form_used');
    });

    it('a filled honeypot looks like success but stores and sends nothing', async () => {
      const h = harness();
      const res = await apply(h, applicationBody({ website: 'http://spam.example' }));
      expect(res.status).toBe(202);
      expect(res.body.applicationId).toBeTruthy();
      expect(h.outbox.mail).toHaveLength(0);
      expect((await h.ctx.store.applications.list({ limit: 10 })).items).toHaveLength(0);
    });

    it('fails closed when the captcha does not verify', async () => {
      const h = harness({ captcha: async (token) => token === 'good' });
      const bad = await apply(h, applicationBody({ captchaToken: 'bad' }));
      expect(bad.status).toBe(400);
      expect(bad.body.error.code).toBe('captcha_failed');
      expect(h.outbox.mail).toHaveLength(0);
      expect((await apply(h, applicationBody({ captchaToken: 'good' }))).status).toBe(202);
    });

    it('replays the first response for a repeated Idempotency-Key and does the work once', async () => {
      const h = harness();
      const body = applicationBody({ phone: undefined });
      const key = idemKey();
      const a = await apply(h, body, { key });
      const b = await apply(h, body, { key });
      expect(b.status).toBe(202);
      expect(b.headers['idempotent-replay']).toBe('true');
      expect(b.body).toEqual(a.body);
      expect(h.outbox.mail.filter((m) => m.to === (body.email as string).toLowerCase())).toHaveLength(1);
    });

    it('rejects the same Idempotency-Key with different content', async () => {
      const h = harness();
      const key = idemKey();
      await apply(h, applicationBody({ phone: undefined }), { key });
      const other = await apply(h, applicationBody({ phone: undefined }), { key });
      expect(other.status).toBe(422);
      expect(other.body.error.code).toBe('idempotency_key_reuse');
    });

    it('a failed attempt does not burn the key: the corrected retry goes through', async () => {
      const h = harness();
      const key = idemKey();
      const body = applicationBody({ phone: undefined });
      expect((await apply(h, body, { key, token: null })).status).toBe(400);
      expect((await apply(h, body, { key })).status).toBe(202);
    });

    it('rejects a malformed Idempotency-Key', async () => {
      const h = harness();
      const res = await apply(h, applicationBody(), { key: 'short' });
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('invalid_idempotency_key');
    });
  });

  describe('rate limiting and debounce', () => {
    it('debounces: a second different submission within the burst window is refused', async () => {
      const h = harness({ limits: { policies: { submit_burst: { points: 1, duration: 2 } } } });
      expect((await apply(h, applicationBody({ phone: undefined }))).status).toBe(202);
      const second = await apply(h, applicationBody({ phone: undefined }));
      expect(second.status).toBe(429);
      expect(Number(second.headers['retry-after'])).toBeGreaterThanOrEqual(1);
      expect(second.body.error.code).toBe('rate_limited');
    });

    it('caps submissions per client per hour', async () => {
      const h = harness({ limits: { policies: { submit_ip: { points: 3, duration: 3600 } } } });
      const codes: number[] = [];
      for (let i = 0; i < 5; i++) codes.push((await apply(h, applicationBody({ phone: undefined }))).status);
      expect(codes).toEqual([202, 202, 202, 429, 429]);
    });

    it('caps how many times one person (email) can be submitted', async () => {
      const h = harness({ limits: { policies: { submit_identity: { points: 2, duration: 3600 } } } });
      const body = applicationBody({ phone: undefined });
      const statuses: number[] = [];
      for (let i = 0; i < 3; i++) {
        statuses.push((await apply(h, { ...body, name: ['Amara Okafor', 'Amara O Okafor', 'Amara Okafor Jr'][i] })).status);
        h.clock.now += 61_000; // clear the resend cooldown so the identity limit is what we hit
      }
      expect(statuses.slice(0, 2)).toEqual([202, 202]);
      expect(statuses[2]).toBe(429);
    });

    it('stops SMS pumping: one phone number gets at most three codes a day', async () => {
      const h = harness({ limits: { policies: { otp_dest_phone: { points: 3, duration: 86_400 } } } });
      const phone = '+44 7400 123456';
      const statuses: number[] = [];
      for (let i = 0; i < 5; i++) statuses.push((await apply(h, applicationBody({ phone }))).status);
      expect(statuses.filter((s) => s === 429).length).toBeGreaterThanOrEqual(1);
      expect(h.outbox.sms.length).toBeLessThanOrEqual(3);
    });

    it('has a hard daily ceiling on texts across everyone', async () => {
      const h = harness({ limits: { policies: { sms_budget: { points: 2, duration: 86_400 } } } });
      const phones = ['+44 7400 123456', '+91 98765 43210', '+44 7400 654321', '+1 415 555 2671'];
      for (const phone of phones) await apply(h, applicationBody({ phone }));
      expect(h.outbox.sms.length).toBeLessThanOrEqual(2);
    });

    it('limits code-entry attempts per client', async () => {
      const h = harness({ limits: { policies: { verify_ip: { points: 4, duration: 900 } } } });
      const { applicationId, verificationToken } = (await apply(h, applicationBody({ phone: undefined }))).body;
      const out: number[] = [];
      for (let i = 0; i < 6; i++) out.push((await api(h).post(`/api/v1/applications/${applicationId}/verify`).send({ channel: 'email', code: '000000', verificationToken })).status);
      expect(out.at(-1)).toBe(429);
    });

    it('throttles progressively before refusing (requests slow down)', async () => {
      const h = harness({ limits: { throttle: { delayAfter: 2, delayMs: 120, maxDelayMs: 500, windowSec: 60 } } });
      const times: number[] = [];
      for (let i = 0; i < 5; i++) {
        const t = Date.now();
        await api(h).get('/api/v1/forms/token');
        await apply(h, applicationBody({ phone: undefined, email: `t${i}@example.com` }));
        times.push(Date.now() - t);
      }
      expect(times[4]!).toBeGreaterThan(times[0]! + 100);
    });
  });

  describe('email domain checks', () => {
    it('can refuse domains that cannot receive mail', async () => {
      const h = harness({ env: { EMAIL_DNS_CHECK: 'enforce' }, mailDomain: async () => 'none' });
      const res = await apply(h, applicationBody({ email: 'a@no-such-domain-ossa.example', phone: undefined }));
      expect(res.status).toBe(422);
      expect(res.body.error.details.fields.email).toMatch(/does not appear to receive mail/);
    });

    it('in warn mode only flags the record', async () => {
      const h = harness({ env: { EMAIL_DNS_CHECK: 'warn' }, mailDomain: async () => 'none' });
      const res = await apply(h, applicationBody({ phone: undefined }));
      expect(res.status).toBe(202);
      expect((await h.ctx.store.applications.get(res.body.applicationId))!.flags).toContain('mx_missing');
    });

    it('does not let a DNS outage block applications', async () => {
      const h = harness({ env: { EMAIL_DNS_CHECK: 'enforce' }, mailDomain: async () => 'unknown' });
      expect((await apply(h, applicationBody({ phone: undefined }))).status).toBe(202);
    });
  });

  it('sets the application origin check: a wrong Origin is refused before any work', async () => {
    const h = harness();
    const res = await apply(h, applicationBody(), { origin: 'https://evil.example' });
    expect(res.status).toBe(403);
    expect(h.outbox.mail).toHaveLength(0);
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
    expect(ORIGIN).toBe('https://ossa.test');
  });
});
