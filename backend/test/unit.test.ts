import { describe, expect, it } from 'vitest';
import { checkPasswordPolicy, hashPassword, isBreached, verifyPassword } from '../src/auth/password.js';
import { base32Decode, base32Encode, hashRecovery, newRecoveryCodes, normalizeRecovery, totpAt, verifyTotp } from '../src/auth/totp.js';
import { clientNetwork } from '../src/http/ip.js';
import { FieldCipher, blindIndex, hmac, keysFrom, randomDigits, referenceCode, safeEqual } from '../src/lib/crypto.js';
import { isDisposable } from '../src/lib/disposable.js';
import { ValueError, normalizeEmail, normalizeName, normalizePhone } from '../src/lib/normalize.js';
import { cleanText, defangUrls, esc, scanText } from '../src/lib/sanitize.js';
import { checkFormToken, issueFormToken } from '../src/security/formToken.js';
import { makeCaptchaVerifier } from '../src/security/captcha.js';
import { createHash } from 'node:crypto';
import { loadEnv } from '../src/config/env.js';
import { otpEmail, duplicateEmail, receivedEmail, staffEmail } from '../src/notify/templates.js';

const bad = (fn: () => unknown) => {
  try {
    fn();
  } catch (e) {
    expect(e).toBeInstanceOf(ValueError);
    return (e as ValueError).message;
  }
  throw new Error('expected a ValueError');
};

describe('email', () => {
  it('lowercases, trims and splits', () => {
    const e = normalizeEmail('  Amara.Okafor@Example.COM ');
    expect(e).toMatchObject({ address: 'amara.okafor@example.com', domain: 'example.com' });
  });

  it('canonicalises providers that ignore dots and +tags, and nothing else', () => {
    expect(normalizeEmail('J.a.n.e+gym@gmail.com').canonical).toBe('jane@gmail.com');
    expect(normalizeEmail('jane@googlemail.com').canonical).toBe('jane@gmail.com');
    expect(normalizeEmail('jane+x@example.com').canonical).toBe('jane+x@example.com'); // unknown providers may treat +tags as distinct mailboxes
    expect(normalizeEmail('jane+x@outlook.com').canonical).toBe('jane@outlook.com');
    expect(normalizeEmail('ja.ne@example.com').canonical).toBe('ja.ne@example.com'); // dots matter elsewhere
  });

  it.each([
    'plain', '@example.com', 'a@', 'a@b', 'a b@example.com', 'a@exa mple.com', 'a@@example.com', '"quoted"@example.com', 'a(comment)@example.com',
    'a@example.com\r\nBcc: x@y.z', 'a@example.com\nSubject: hi', 'a\u0000@example.com', '.a@example.com', 'a.@example.com', 'a..b@example.com',
    'a@-example.com', 'a@example-.com', 'a@exa_mple.com', 'a@[127.0.0.1]', 'a@127.0.0.1', `${'x'.repeat(65)}@example.com`, `a@${'x'.repeat(250)}.com`,
    '<a@example.com>', 'a@example.com>', "a'or'1'='1@example.com", 'a,b@example.com', 'a;b@example.com',
  ])('rejects %j', (raw) => {
    bad(() => normalizeEmail(raw));
  });

  it('rejects look-alike characters in the local part (Kelvin sign, Cyrillic)', () => {
    bad(() => normalizeEmail('Kevin@example.com'));
    bad(() => normalizeEmail('pаul@example.com'));
  });

  it('rejects mixed-script domains and accepts a single-script international one', () => {
    bad(() => normalizeEmail('a@exаmple.com'));
    expect(normalizeEmail('a@münchen.de').domain).toBe('xn--mnchen-3ya.de');
  });

  it('blocks disposable mailboxes and subdomains of them', () => {
    expect(isDisposable('mailinator.com')).toBe(true);
    expect(isDisposable('foo.mailinator.com')).toBe(true);
    expect(isDisposable('gmail.com')).toBe(false);
    bad(() => normalizeEmail('x@mailinator.com'));
  });

  it('catches a slip or swap in a major provider name (these are also what typosquatters register)', () => {
    expect(bad(() => normalizeEmail('amara@gmial.com'))).toMatch(/amara@gmail\.com/);
    expect(bad(() => normalizeEmail('amara@gmai.com'))).toMatch(/gmail\.com/);
    expect(bad(() => normalizeEmail('amara@hotmial.com'))).toMatch(/hotmail\.com/);
    expect(normalizeEmail('amara@gmail.com').domain).toBe('gmail.com');
    expect(normalizeEmail('amara@gym.com').domain).toBe('gym.com');
  });
});

describe('phone', () => {
  const opts = { defaultRegion: 'GB', allowedRegions: ['GB', 'IN', 'US'] };
  it('normalises to E.164 however it is written', () => {
    for (const raw of ['+44 7400 123456', '07400 123456', '07400123456', '+44(0)7400-123-456', '0044 7400 123456']) expect(normalizePhone(raw, opts).e164).toBe('+447400123456');
    expect(normalizePhone('+91 98765 43210', opts)).toMatchObject({ e164: '+919876543210', country: 'IN' });
  });
  it.each(['', '123', 'abcdefghij', '+44 7400 12345', '+44 7400 1234567', '+1 000 000 0000', '<script>', '+44 7400 123456; DROP TABLE'])('rejects %j', (raw) => {
    bad(() => normalizePhone(raw, opts));
  });
  it('enforces the regional allowlist', () => {
    expect(bad(() => normalizePhone('+81 90 1234 5678', opts))).toMatch(/country/);
    expect(normalizePhone('+81 90 1234 5678', { defaultRegion: 'GB', allowedRegions: [] }).e164).toBe('+819012345678'); // empty list = no restriction
  });
  it('refuses premium-rate and shared-cost numbers', () => {
    bad(() => normalizePhone('+44 9090 900 123', opts));
    bad(() => normalizePhone('+44 8700 123 456', opts));
  });
});

describe('name', () => {
  it.each([
    ['Amara Okafor', 'Amara Okafor'], ["Seán O'Brien", "Seán O'Brien"], ['Jean-Luc Picard', 'Jean-Luc Picard'], ['  Zoë   Chen  ', 'Zoë Chen'], ['Ana María de la Cruz', 'Ana María de la Cruz'],
    ['Yuki Tanaka', 'Yuki Tanaka'], ['田中 太郎', '田中 太郎'], ['Мария Иванова', 'Мария Иванова'], ['Ng', 'Ng'], ['St. John', 'St. John'],
    ['Meet Patel', 'Meet Patel'],
  ])('accepts %j', (raw, display) => {
    expect(normalizeName(raw).display).toBe(display);
  });
  it.each([
    '', 'A', '   ', '<script>alert(1)</script>', 'Amara 123', 'Amara_Okafor', 'Amara; DROP TABLE', 'Click http://x.co', 'a'.repeat(81), 'one two three four five six seven',
    '!!!', '....', '--', 'Pаypal', 'Marıa Lopez Garcа',
    'MEET Team',
  ])('rejects %j', (raw) => {
    bad(() => normalizeName(raw));
  });
  it('collapses any whitespace, including newlines and tabs, to single spaces', () => {
    expect(normalizeName('Robert\nTables').display).toBe('Robert Tables');
    expect(normalizeName('Amara\t Okafor').display).toBe('Amara Okafor');
  });
  it('gives near-identical names the same fuzzy key but different exact keys', () => {
    const a = normalizeName('Catherine Smith');
    const b = normalizeName('Catherine Smyth');
    expect(a.fuzzyKey).toBe(b.fuzzyKey);
    expect(a.exactKey).not.toBe(b.exactKey);
    expect(normalizeName('CATHERINE   smith').exactKey).toBe(a.exactKey);
  });
});

describe('text hygiene', () => {
  it('cleanText: normalises, strips invisible and control characters, neutralises angle brackets', () => {
    expect(cleanText('  a\u{200B}b\u{202E}c\u0007d  ', { max: 50 })).toBe('abcd');
    expect(cleanText('<b>hi</b>', { max: 50 })).not.toMatch(/[<>]/);
    expect(cleanText('x'.repeat(100), { max: 10 })).toHaveLength(10);
    expect(cleanText('line1\nline2', { max: 50, multiline: true })).toBe('line1\nline2');
    expect(cleanText('line1\nline2', { max: 50 })).toBe('line1 line2');
    expect(cleanText('é', { max: 5 })).toBe('é'); // NFC
  });
  it('esc: escapes everything that matters in HTML text and attributes', () => {
    const out = esc(`<img src=x onerror="alert('1')">&`);
    expect(out).not.toMatch(/[<>"']/);
    expect(out.replace(/&#\d+;/g, '')).not.toContain('&');
    expect(esc('plain text 123')).toBe('plain text 123');
    expect(esc(undefined as unknown as string)).toBe('');
  });
  it('defangUrls: makes links unclickable but still readable', () => {
    const out = defangUrls('go to https://evil.example/login?a=1 and www.phish.example now, or mail a@b.example');
    expect(out).not.toMatch(/https?:\/\//);
    expect(out).toContain('evil[.]example');
    expect(out).toContain('phish[.]example');
  });
  it('scanText: flags links, shorteners, punycode, IP links and phishing phrases', () => {
    expect(scanText('see https://bit.ly/abc')).toEqual(expect.arrayContaining(['contains_link', 'link_shortener']));
    expect(scanText('http://xn--pple-43d.com/')).toContain('punycode_link');
    expect(scanText('http://192.168.0.1/login')).toContain('ip_address_link');
    expect(scanText('Please verify your account now')).toContain('phishing_phrase');
    expect(scanText('<script>x</script>')).toContain('markup_in_text');
    expect(scanText('I train on weekday evenings')).toEqual([]);
  });
});

describe('crypto', () => {
  const env = loadEnv({ NODE_ENV: 'test' });
  const keys = keysFrom(env);
  const cipher = new FieldCipher(keys.data);

  it('round-trips and uses a fresh IV every time', () => {
    const a = cipher.encrypt('secret', 'id1:name');
    const b = cipher.encrypt('secret', 'id1:name');
    expect(a).not.toBe(b);
    expect(cipher.decrypt(a, 'id1:name')).toBe('secret');
    expect(a.startsWith('v1.')).toBe(true);
  });
  it('detects tampering with ciphertext, tag, iv and context', () => {
    const blob = cipher.encrypt('secret', 'id1:name');
    const [v, iv, tag, ct] = blob.split('.') as [string, string, string, string];
    const flip = (s: string) => (s[0] === 'A' ? 'B' : 'A') + s.slice(1);
    for (const t of [`${v}.${iv}.${tag}.${flip(ct)}`, `${v}.${iv}.${flip(tag)}.${ct}`, `${v}.${flip(iv)}.${tag}.${ct}`, `v2.${iv}.${tag}.${ct}`, 'junk', '']) expect(() => cipher.decrypt(t, 'id1:name')).toThrow();
    expect(() => cipher.decrypt(blob, 'id1:email')).toThrow();
    expect(() => new FieldCipher(keysFrom(loadEnv({ NODE_ENV: 'test' })).data).decrypt(blob, 'id1:name')).toThrow();
  });
  it('blind indexes are deterministic, keyed, and separated by purpose', () => {
    expect(blindIndex(keys, 'email', 'a@b.co')).toBe(blindIndex(keys, 'email', 'a@b.co'));
    expect(blindIndex(keys, 'email', 'a@b.co')).not.toBe(blindIndex(keys, 'phone', 'a@b.co'));
    expect(blindIndex(keys, 'email', 'a@b.co')).not.toBe(blindIndex(keysFrom(loadEnv({ NODE_ENV: 'test' })), 'email', 'a@b.co'));
  });
  it('hmac separates its parts (no concatenation ambiguity)', () => {
    expect(hmac(keys.hmac, 'ab', 'c')).not.toBe(hmac(keys.hmac, 'a', 'bc'));
  });
  it('safeEqual compares strings of any length without throwing', () => {
    expect(safeEqual('abc', 'abc')).toBe(true);
    expect(safeEqual('abc', 'abd')).toBe(false);
    expect(safeEqual('abc', 'abcd')).toBe(false);
    expect(safeEqual('', '')).toBe(true);
  });
  it('random codes are six digits, unbiased enough, and reference codes avoid look-alike characters', () => {
    const seen = new Set<string>();
    for (let i = 0; i < 2000; i++) {
      const c = randomDigits(6);
      expect(c).toMatch(/^\d{6}$/);
      seen.add(c[0]!);
    }
    expect(seen.size).toBe(10);
    for (let i = 0; i < 200; i++) expect(referenceCode()).toMatch(/^MEET-[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{4}-[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{4}$/);
  });
});

describe('form token', () => {
  const keys = keysFrom(loadEnv({ NODE_ENV: 'test' }));
  const lim = { minAgeMs: 2000, maxAgeMs: 60_000 };
  it('accepts a token in its window and rejects early, late, forged and malformed ones', () => {
    const t0 = new Date(1_000_000);
    const t = issueFormToken(keys, t0);
    expect(checkFormToken(keys, t, new Date(t0.getTime() + 5000), lim)).toMatchObject({ ok: true });
    expect(checkFormToken(keys, t, new Date(t0.getTime() + 500), lim)).toEqual({ ok: false, reason: 'too_fast' });
    expect(checkFormToken(keys, t, new Date(t0.getTime() + 61_000), lim)).toEqual({ ok: false, reason: 'expired' });
    expect(checkFormToken(keys, t, new Date(t0.getTime() - 5000), lim)).toEqual({ ok: false, reason: 'invalid' });
    const [ts, n, s] = t.split('.') as [string, string, string];
    expect(checkFormToken(keys, `${(parseInt(ts, 36) - 100000).toString(36)}.${n}.${s}`, new Date(t0.getTime() + 5000), lim).ok).toBe(false);
    for (const junk of [undefined, '', 'a.b', 'a.b.c.d', 'x'.repeat(500)]) expect(checkFormToken(keys, junk, t0, lim).ok).toBe(false);
  });
});

describe('captcha', () => {
  const env = { CAPTCHA_PROVIDER: 'turnstile' as const, CAPTCHA_SECRET: 's3cret' };
  it('passes when the provider says success, and sends the secret, token and address', async () => {
    let seen: URLSearchParams | undefined;
    const f = (async (_u: unknown, init: { body: URLSearchParams }) => {
      seen = init.body;
      return new Response(JSON.stringify({ success: true }), { status: 200 });
    }) as unknown as typeof fetch;
    expect(await makeCaptchaVerifier(env, f)('tok', '203.0.113.9')).toBe(true);
    expect(seen?.get('secret')).toBe('s3cret');
    expect(seen?.get('response')).toBe('tok');
    expect(seen?.get('remoteip')).toBe('203.0.113.9');
  });
  it('fails closed on failure, bad status, network error, timeout and missing token', async () => {
    const mk = (fn: () => Promise<Response>) => makeCaptchaVerifier(env, fn as unknown as typeof fetch);
    expect(await mk(async () => new Response(JSON.stringify({ success: false }), { status: 200 }))('t', 'ip')).toBe(false);
    expect(await mk(async () => new Response('{}', { status: 500 }))('t', 'ip')).toBe(false);
    expect(await mk(async () => { throw new Error('network'); })('t', 'ip')).toBe(false);
    expect(await mk(async () => new Response('not json', { status: 200 }))('t', 'ip')).toBe(false);
    expect(await mk(async () => new Response(JSON.stringify({ success: 'true' }), { status: 200 }))('t', 'ip')).toBe(false);
    expect(await makeCaptchaVerifier(env)(undefined, 'ip')).toBe(false);
    expect(await makeCaptchaVerifier(env)('x'.repeat(5000), 'ip')).toBe(false);
  });
  it('is a no-op only when explicitly disabled', async () => {
    expect(await makeCaptchaVerifier({ CAPTCHA_PROVIDER: 'none', CAPTCHA_SECRET: undefined })(undefined, 'ip')).toBe(true);
  });
});

describe('TOTP (RFC 6238 test vectors, SHA-1, 6 digits)', () => {
  const secret = base32Encode(Buffer.from('12345678901234567890'));
  it.each([
    [59, '287082'], [1111111109, '081804'], [1111111111, '050471'], [1234567890, '005924'], [2000000000, '279037'], [20000000000, '353130'],
  ])('at t=%i the code is %s', (t, code) => {
    expect(totpAt(secret, t * 1000)).toBe(code);
  });
  it('base32 round-trips', () => {
    for (let n = 1; n < 40; n++) {
      const buf = Buffer.from(Array.from({ length: n }, (_, i) => (i * 37 + n) & 255));
      expect(base32Decode(base32Encode(buf)).equals(buf)).toBe(true);
    }
    expect(() => base32Decode('not*base32')).toThrow();
  });
  it('accepts one step of drift either way, not two, and not a replayed step', () => {
    const now = 1_700_000_000_000;
    const cur = totpAt(secret, now);
    expect(verifyTotp(secret, cur, now)).not.toBeNull();
    expect(verifyTotp(secret, totpAt(secret, now - 30_000), now)).not.toBeNull();
    expect(verifyTotp(secret, totpAt(secret, now + 30_000), now)).not.toBeNull();
    expect(verifyTotp(secret, totpAt(secret, now - 90_000), now)).toBeNull();
    const step = verifyTotp(secret, cur, now)!;
    expect(verifyTotp(secret, cur, now, step)).toBeNull();
    for (const junk of ['', '12345', '1234567', 'abcdef', '12 3456']) expect(verifyTotp(secret, junk, now)).toBeNull();
  });
  it('recovery codes are unambiguous, formatted for humans, and stored only as hashes', () => {
    const codes = newRecoveryCodes();
    expect(new Set(codes).size).toBe(8);
    for (const c of codes) {
      expect(c).toMatch(/^[A-HJ-NP-Z2-9]{5}-[A-HJ-NP-Z2-9]{5}$/);
      expect(hashRecovery(c.toLowerCase().replace('-', ' '))).toBe(hashRecovery(c));
      expect(hashRecovery(c)).not.toContain(normalizeRecovery(c));
    }
  });
});

describe('passwords', () => {
  it('hashes with argon2id and verifies; wrong and malformed hashes fail closed', async () => {
    const h = await hashPassword('Granite-Harbour-2291!');
    expect(h).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
    expect(await verifyPassword(h, 'Granite-Harbour-2291!')).toBe(true);
    expect(await verifyPassword(h, 'Granite-Harbour-2291?')).toBe(false);
    expect(await verifyPassword('not-a-hash', 'x')).toBe(false);
    expect(await hashPassword('Granite-Harbour-2291!')).not.toBe(h); // salted
  });
  it('policy: length and blocklists, not composition rules', () => {
    expect(checkPasswordPolicy('short')).toMatch(/12/);
    expect(checkPasswordPolicy('a'.repeat(129))).toMatch(/128/);
    expect(checkPasswordPolicy('aaaaaaaaaaaaaa')).toBeTruthy();
    expect(checkPasswordPolicy('Password12345')).toBeTruthy();
    expect(checkPasswordPolicy('qwertyuiop')).toBeTruthy();
    expect(checkPasswordPolicy('correct horse battery staple')).toBeNull();
    expect(checkPasswordPolicy('jane.doe2024!!xx', { email: 'jane.doe@ossa.test' })).toMatch(/email/);
    expect(checkPasswordPolicy('Granite-Harbour-2291!')).toBeNull();
  });
  it('breach check sends only a 5-character hash prefix and fails open on outage', async () => {
    let url = '';
    const sha1 = createHash('sha1').update('qwertyuiop').digest('hex').toUpperCase();
    const ok = (async (u: string) => {
      url = u;
      return new Response(`${sha1.slice(5)}:3\r\n0000000000000000000000000000000000A:0`, { status: 200 });
    }) as unknown as typeof fetch;
    expect(await isBreached('qwertyuiop', ok)).toBe(true);
    expect(url.endsWith(sha1.slice(0, 5))).toBe(true);
    expect(url).not.toContain(sha1.slice(5));
    expect(await isBreached('definitely not in there', (async () => new Response('AAAAA:1', { status: 200 })) as unknown as typeof fetch)).toBe(false);
    expect(await isBreached('x', (async () => { throw new Error('down'); }) as unknown as typeof fetch)).toBe(false);
  });
});

describe('client network key', () => {
  it('uses IPv4 as is, maps IPv4-in-IPv6, and collapses IPv6 to its /64', () => {
    expect(clientNetwork('203.0.113.7')).toBe('203.0.113.7');
    expect(clientNetwork('::ffff:203.0.113.7')).toBe('203.0.113.7');
    expect(clientNetwork('2001:db8:1:2::1')).toBe(clientNetwork('2001:DB8:1:2:ffff:eeee:dddd:cccc'));
    expect(clientNetwork('2001:db8:1:2::1')).not.toBe(clientNetwork('2001:db8:1:3::1'));
    expect(clientNetwork('fe80::1%eth0')).toMatch(/\/64$/);
    expect(clientNetwork(undefined)).toBe('unknown');
  });
});

describe('message templates', () => {
  const base = { site: 'OSSA', firstName: 'A<b>ra', reference: 'OSSA-ABCD-EFGH' };
  it('escape every interpolated value and contain no links', () => {
    for (const m of [otpEmail({ ...base, code: '123456', minutes: 10 }), receivedEmail({ ...base, kind: 'application' }), duplicateEmail(base), staffEmail({ site: 'OSSA', reference: base.reference, kind: 'viewing', flags: ['<x>'] })]) {
      expect(m.html).not.toContain('<b>ra');
      expect(m.html).not.toMatch(/href=|<script|javascript:/i);
      expect(m.text).not.toMatch(/https?:\/\//);
      expect(m.subject).not.toMatch(/[\r\n]/);
    }
    expect(otpEmail({ ...base, code: '123456', minutes: 10 }).text).toContain('123456');
  });
});
