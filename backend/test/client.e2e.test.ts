/** The browser SDK against the real API over real HTTP (no supertest), including cookies and retries. */
import { readFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { OssaAdminClient, OssaApiError, OssaClient, type VisitInput } from '../client/ossa-api.js';
import { cooldown, debounce, singleFlight } from '../client/debounce.js';
import { ORIGIN, STRONG_PASSWORD, applicationBody, applyAndVerify, createStaff, harness, requestVisit, visitBody, type HarnessOptions } from './helpers.js';

let server: Server;
let base: string;
const h = harness({ env: { REQUIRE_PHONE_VERIFICATION: 'false' } });

beforeAll(async () => {
  server = createServer(h.app);
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise<void>((r) => server.close(() => r())));

/** A fetch that behaves like a browser on the site's origin: sends Origin and keeps the cookie. */
function browserFetch(onCall?: (url: string) => void) {
  let cookie = '';
  const f = (async (url: string | URL | Request, init?: RequestInit) => {
    onCall?.(String(url));
    const headers = new Headers(init?.headers);
    headers.set('Origin', ORIGIN);
    if (cookie) headers.set('Cookie', cookie);
    const res = await fetch(url, { ...init, headers });
    for (const c of res.headers.getSetCookie()) {
      const pair = c.split(';')[0]!;
      cookie = pair.endsWith('=') ? '' : pair;
    }
    return res;
  }) as typeof fetch;
  return f;
}

const input = (over: Record<string, unknown> = {}) => {
  const b = applicationBody(over) as Record<string, unknown>;
  return b as unknown as Parameters<OssaClient['submitApplication']>[0];
};

describe('OssaClient', () => {
  it('submits, then verifies with the emailed code', async () => {
    const api = new OssaClient({ baseUrl: base, fetch: browserFetch() });
    const body = input({ phone: undefined });
    await api.prepare();
    const started = await api.submitApplication(body);
    expect(started.reference).toMatch(/^MEET-/);
    const code = h.outbox.lastCode(body.email)!;
    const done = await api.verify(started, 'email', `${code.slice(0, 3)} ${code.slice(3)}`); // spaces are tolerated
    expect(done.status).toBe('submitted');
  });

  it('survives a lost response: the retry carries the same key and nothing is duplicated', async () => {
    let drop = true;
    const real = browserFetch();
    const flaky = (async (url: string | URL | Request, init?: RequestInit) => {
      const res = await real(url, init);
      if (drop && String(url).endsWith('/api/v1/applications') && init?.method === 'POST') {
        drop = false;
        throw new TypeError('network lost after the server answered');
      }
      return res;
    }) as typeof fetch;
    const api = new OssaClient({ baseUrl: base, fetch: flaky });
    const body = input({ phone: undefined });
    const before = h.outbox.mail.length;
    const started = await api.submitApplication(body);
    expect(started.applicationId).toBeTruthy();
    expect(h.outbox.mail.slice(before).filter((m) => m.to === (body.email as string).toLowerCase())).toHaveLength(1);
    const all = await h.ctx.store.applications.list({ limit: 200 });
    expect(all.items.filter((a) => a.id === started.applicationId)).toHaveLength(1);
  });

  it('fetches a fresh form token on its own when the first has expired', async () => {
    const api = new OssaClient({ baseUrl: base, fetch: browserFetch() });
    await api.prepare();
    h.clock.now += 3 * 3_600_000;
    const started = await api.submitApplication(input({ phone: undefined }));
    expect(started.applicationId).toBeTruthy();
  });

  it('turns validation failures into per-field errors', async () => {
    const api = new OssaClient({ baseUrl: base, fetch: browserFetch() });
    const err = (await api.submitApplication(input({ email: 'nope', name: '<b>x</b>', phone: undefined })).catch((e: unknown) => e)) as OssaApiError;
    expect(err).toBeInstanceOf(OssaApiError);
    expect(err.isValidation).toBe(true);
    expect(Object.keys(err.fields)).toEqual(expect.arrayContaining(['email', 'name']));
  });

  it('reports a wrong code without retrying it', async () => {
    let calls = 0;
    const api = new OssaClient({ baseUrl: base, fetch: browserFetch((u) => u.includes('/verify') && calls++) });
    const started = await api.submitApplication(input({ phone: undefined }));
    const err = (await api.verify(started, 'email', '000000').catch((e: unknown) => e)) as OssaApiError;
    expect(err.code === 'invalid_code' || err.code === 'too_many_attempts').toBe(true);
    expect(calls).toBe(1);
  });

  it('recovers when the first form-token fetch fails', async () => {
    let fail = true;
    const real = browserFetch();
    const api = new OssaClient({
      baseUrl: base,
      retries: 0,
      fetch: (async (url: string | URL | Request, init?: RequestInit) => {
        if (fail) throw new TypeError('server asleep');
        return real(url, init);
      }) as typeof fetch,
    });
    await expect(api.prepare()).rejects.toMatchObject({ code: 'network' });
    fail = false;
    expect((await api.submitApplication(input({ phone: undefined }))).applicationId).toBeTruthy();
  });

  it('waits out a server that is still waking up (502, then an answer)', async () => {
    let bad = 3;
    const real = browserFetch();
    const api = new OssaClient({ baseUrl: base, retries: 4, fetch: (async (url: string | URL | Request, init?: RequestInit) => (bad-- > 0 ? new Response('Bad gateway', { status: 502 }) : real(url, init))) as typeof fetch });
    await api.prepare();
    expect(bad).toBeLessThan(0);
  });

  it('sends a visit request, and staff can read, confirm and erase it', async () => {
    const api = new OssaClient({ baseUrl: base, fetch: browserFetch() });
    const receipt = await api.submitVisit(visitBody(h) as unknown as VisitInput);
    expect(receipt.reference).toMatch(/^VISIT-/);
    const staff = await createStaff(h);
    const admin = new OssaAdminClient({ baseUrl: base, fetch: browserFetch() });
    await admin.signIn(staff.email, staff.password);
    const [found] = (await admin.listVisits({ reference: receipt.reference })).items;
    expect(found!.name).toBe('Test Visitor');
    expect((await admin.setVisitStatus(found!.id, 'confirmed')).status).toBe('confirmed');
    await admin.eraseVisit(found!.id);
    expect((await admin.getVisit(found!.id)).name).toBe('[erased]');
  });

  it('reports network failure in plain words', async () => {
    const api = new OssaClient({ baseUrl: 'http://127.0.0.1:1', retries: 0 });
    const err = (await api.prepare().catch((e: unknown) => e)) as OssaApiError;
    expect(err.code).toBe('network');
    expect(err.message).toMatch(/connection/i);
  });
});

/** Timing between the client and the server's own limits, so this app runs on the real clock. */
describe('OssaClient and the hourly limit', () => {
  const servers: Server[] = [];
  afterAll(() => Promise.all(servers.map((x) => new Promise<void>((r) => x.close(() => r())))));

  async function live(o: HarnessOptions) {
    const app = harness(o);
    const server = { ahead: 0 };
    app.ctx.now = () => new Date(Date.now() + server.ahead);
    const s = createServer(app.app);
    servers.push(s);
    await new Promise<void>((r) => s.listen(0, '127.0.0.1', r));
    const calls: { method: string; at: number }[] = [];
    const real = browserFetch();
    const client = new OssaClient({
      baseUrl: `http://127.0.0.1:${(s.address() as AddressInfo).port}`,
      fetch: (async (url: string | URL | Request, init?: RequestInit) => {
        calls.push({ method: init?.method ?? 'GET', at: Date.now() });
        return real(url, init);
      }) as typeof fetch,
    });
    const visit = () => client.submitVisit(visitBody(app) as unknown as VisitInput);
    return { app, server, client, visit, calls, posts: () => calls.filter((c) => c.method === 'POST').length };
  }

  it('waits until its form token is old enough, so a quick send uses one attempt', async () => {
    const t = await live({ env: { MIN_FORM_AGE_MS: '400' } });
    expect((await t.visit()).reference).toMatch(/^VISIT-/);
    expect(t.posts()).toBe(1);
  }, 15_000);

  it('replaces an expired token at once and waits after that, so the second attempt is the last', async () => {
    const t = await live({ env: { MIN_FORM_AGE_MS: '400' } });
    await t.client.prepare();
    t.server.ahead = 3 * 3_600_000; // the page was left open for three hours
    expect((await t.visit()).reference).toMatch(/^VISIT-/);
    expect(t.calls.map((c) => c.method)).toEqual(['GET', 'POST', 'GET', 'POST']);
    expect(t.calls[2]!.at - t.calls[1]!.at).toBeLessThan(500);
  }, 15_000);

  it('retries after a server error without running into the one-submission-per-two-seconds limit', async () => {
    const t = await live({ limits: { policies: { submit_burst: { points: 1, duration: 2 } } } });
    const visits = t.app.ctx.store.visits;
    const insert = visits.insert.bind(visits);
    let fail = true;
    visits.insert = async (rec) => {
      if (fail) {
        fail = false;
        throw new Error('database hiccup');
      }
      return insert(rec);
    };
    expect((await t.visit()).reference).toMatch(/^VISIT-/);
    expect((await visits.list({ limit: 10 })).items).toHaveLength(1);
  }, 20_000);
});

/**
 * Render's free plan may turn requests away while a sleeping service wakes. Its
 * answer has no CORS headers, so the page only sees a failed fetch.
 */
describe('OssaClient and a host that sleeps when idle', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  function asleepFor(ms: number) {
    vi.useFakeTimers();
    const start = Date.now();
    const tries: number[] = [];
    const client = new OssaClient({
      baseUrl: 'https://api.example',
      wakeMs: 75_000,
      fetch: (async () => {
        const at = Date.now() - start;
        tries.push(at);
        if (at < ms) throw new TypeError('Failed to fetch');
        return Response.json({ token: 'a-token' });
      }) as typeof fetch,
    });
    const outcome = client.prepare().then(() => 'ready', (e: OssaApiError) => e.code);
    return { tries, outcome };
  }

  it('keeps trying through a wake-up of a minute, without flooding it', async () => {
    const { tries, outcome } = asleepFor(60_000);
    await vi.advanceTimersByTimeAsync(70_000);
    expect(await outcome).toBe('ready');
    expect(tries.length).toBeLessThan(15);
  });

  it('gives up once that time has passed', async () => {
    const { tries, outcome } = asleepFor(Infinity);
    await vi.advanceTimersByTimeAsync(90_000);
    expect(await outcome).toBe('network');
    expect(tries.at(-1)).toBeGreaterThanOrEqual(75_000);
  });

  it('does not keep a visitor waiting whose own connection is down', async () => {
    vi.stubGlobal('navigator', { onLine: false });
    const { tries, outcome } = asleepFor(Infinity);
    await vi.advanceTimersByTimeAsync(90_000);
    expect(await outcome).toBe('network');
    expect(tries.at(-1)).toBeLessThan(5000);
  });
});

describe('OssaAdminClient', () => {
  it('signs in, reads applications, and silently refreshes an expired access token using the cookie', async () => {
    const staff = await createStaff(h);
    let refreshes = 0;
    const admin = new OssaAdminClient({ baseUrl: base, fetch: browserFetch((u) => u.endsWith('/auth/refresh') && refreshes++) });
    expect((await admin.signIn(staff.email, staff.password)).status).toBe('ok');
    expect((await admin.listApplications({ limit: 5 })).items.length).toBeGreaterThan(0);

    h.clock.now += 16 * 60_000; // access token expires
    expect((await admin.listApplications({ limit: 5 })).items.length).toBeGreaterThan(0);
    expect(refreshes).toBe(1);
  });

  it('concurrent calls after expiry share one refresh', async () => {
    const staff = await createStaff(h);
    let refreshes = 0;
    const admin = new OssaAdminClient({ baseUrl: base, fetch: browserFetch((u) => u.endsWith('/auth/refresh') && refreshes++) });
    await admin.signIn(staff.email, staff.password);
    h.clock.now += 16 * 60_000;
    const results = await Promise.all([admin.listApplications(), admin.listApplications(), admin.me()]);
    expect(results).toHaveLength(3);
    expect(refreshes).toBe(1);
  });

  it('resumes from the cookie on page load, and ends the session on sign-out', async () => {
    const staff = await createStaff(h);
    const f = browserFetch();
    const first = new OssaAdminClient({ baseUrl: base, fetch: f });
    await first.signIn(staff.email, staff.password);
    const reloaded = new OssaAdminClient({ baseUrl: base, fetch: f }); // same browser, new page: cookie only
    expect(await reloaded.resume()).toBe(true);
    expect((await reloaded.me()).user.email).toBe(staff.email);
    await reloaded.signOut();
    expect(await new OssaAdminClient({ baseUrl: base, fetch: f }).resume()).toBe(false);
  });

  it('does not take a wrong password for an ended session', async () => {
    const staff = await createStaff(h);
    const calls: string[] = [];
    const admin = new OssaAdminClient({ baseUrl: base, fetch: browserFetch((u) => void calls.push(new URL(u).pathname)) });
    await admin.signIn(staff.email, staff.password);
    const err = (await admin.changePassword('wrong-password-123', 'Copper-Lantern-8841?').catch((e: unknown) => e)) as OssaApiError;
    expect(err.code).toBe('invalid_credentials');
    expect(calls.filter((c) => c.endsWith('/password'))).toHaveLength(1);
    expect(calls.some((c) => c.endsWith('/refresh'))).toBe(false);
  });

  it('makes an account with the code of the owner, and adds notes', async () => {
    const own = harness({ env: { STAFF_SETUP_CODE: 'a lamp behind every onyx slab', REQUIRE_PHONE_VERIFICATION: 'false' } });
    const at = createServer(own.app);
    await new Promise<void>((r) => at.listen(0, '127.0.0.1', r));
    const admin = new OssaAdminClient({ baseUrl: `http://127.0.0.1:${(at.address() as AddressInfo).port}`, fetch: browserFetch() });
    await admin.setUp({ code: 'a lamp behind every onyx slab', email: 'owner@meet.example', password: STRONG_PASSWORD });
    expect((await admin.signIn('owner@meet.example', STRONG_PASSWORD)).status).toBe('ok');
    await requestVisit(own, visitBody(own));
    const [visit] = (await admin.listVisits()).items;
    expect((await admin.addVisitNote(visit!.id, 'Brings a friend')).notes).toContain('Brings a friend');
    const { applicationId } = await applyAndVerify(own, applicationBody({ phone: undefined }));
    expect((await admin.addNote(applicationId, 'Called back')).notes).toContain('Called back');
    await new Promise<void>((r) => at.close(() => r()));
  });

  it('shows a plain error for wrong credentials', async () => {
    const staff = await createStaff(h);
    const admin = new OssaAdminClient({ baseUrl: base, fetch: browserFetch() });
    const err = (await admin.signIn(staff.email, 'wrong-password-123').catch((e: unknown) => e)) as OssaApiError;
    expect(err.status).toBe(401);
    expect(err.code).toBe('invalid_credentials');
  });
});

/**
 * The live site: the page is on one domain, the API on another, and the page's own domain passes
 * three addresses on. This stand-in for a browser keeps cookies per host, and refuses the ones
 * that a foreign host sends along with its answers.
 */
describe('OssaAdminClient on another domain than the API', () => {
  let down: false | 'network' | 429 = false;
  /** So many requests are turned away before the server is up. */
  let asleep = 0;
  function browser() {
    const jar = new Map<string, string>();
    const calls: string[] = [];
    const f = (async (url: string, init?: RequestInit) => {
      const { hostname, pathname } = new URL(url);
      calls.push(`${hostname} ${pathname.split('/').pop()}`);
      if (asleep > 0 && asleep--) throw new TypeError('Failed to fetch');
      if (pathname.endsWith('/refresh') && down === 'network') throw new TypeError('Failed to fetch');
      if (pathname.endsWith('/refresh') && down) return Response.json({ error: { code: 'rate_limited', message: 'Too many requests.' } }, { status: 429 });
      const headers = new Headers(init?.headers);
      headers.set('Origin', ORIGIN);
      const own = hostname === 'localhost';
      if (own && init?.credentials === 'include' && jar.has(hostname)) headers.set('Cookie', jar.get(hostname)!);
      const res = await fetch(url, { ...init, headers });
      if (own) for (const c of res.headers.getSetCookie()) (/=;/.test(c) ? jar.delete(hostname) : jar.set(hostname, c.split(';')[0]!));
      return res;
    }) as typeof fetch;
    return { calls, jar, page: () => new OssaAdminClient({ baseUrl: base, sessionUrl: base.replace('127.0.0.1', 'localhost'), fetch: f }) };
  }
  afterEach(() => {
    down = false;
    asleep = 0;
    vi.unstubAllGlobals();
  });

  it('signs in at the API itself, and stays signed in through its own domain', async () => {
    const staff = await createStaff(h);
    const b = browser();
    const first = b.page();
    await first.signIn(staff.email, staff.password);
    expect(b.calls).toEqual(['127.0.0.1 healthz', '127.0.0.1 login', 'localhost session']);
    const reloaded = b.page();
    expect(await reloaded.resume()).toBe(true);
    expect((await reloaded.me()).user.email).toBe(staff.email);
    h.clock.now += 16 * 60_000;
    expect((await reloaded.me()).user.email).toBe(staff.email);
    expect(b.calls.filter((c) => /refresh|logout/.test(c)).every((c) => c.startsWith('localhost'))).toBe(true);
    await reloaded.signOut();
    expect(b.jar.size).toBe(0);
    expect(await b.page().resume()).toBe(false);
  });

  it('waits for a sleeping server before it signs in or out, and sends each of them once', async () => {
    const staff = await createStaff(h);
    const b = browser();
    const page = b.page();
    asleep = 2;
    await page.signIn(staff.email, staff.password);
    asleep = 2;
    await page.signOut();
    expect(b.calls.filter((c) => !c.endsWith('healthz'))).toEqual(['127.0.0.1 login', 'localhost session', 'localhost logout']);
    expect(b.jar.size).toBe(0);
  });

  it('does not take a server that cannot answer for the end of the session', async () => {
    const staff = await createStaff(h);
    const b = browser();
    const page = b.page();
    await page.signIn(staff.email, staff.password);
    h.clock.now += 16 * 60_000;
    for (const trouble of ['network', 429] as const) {
      down = trouble;
      expect(((await b.page().resume().catch((e: unknown) => e)) as OssaApiError).code).toBe(trouble === 429 ? 'rate_limited' : 'network');
      expect(((await page.me().catch((e: unknown) => e)) as OssaApiError).code).toBe(trouble === 429 ? 'rate_limited' : 'network');
    }
    down = false;
    expect((await page.me()).user.email).toBe(staff.email);
  });

  it('two tabs that open at the same moment do not sign each other out', async () => {
    let turn: Promise<unknown> = Promise.resolve(); // the browser's lock, which Node does not have yet
    vi.stubGlobal('navigator', { onLine: true, locks: { request: (_: string, run: () => Promise<unknown>) => (turn = turn.then(run, run)) } });
    const staff = await createStaff(h);
    const b = browser();
    await b.page().signIn(staff.email, staff.password);
    const tabs = [b.page(), b.page(), b.page()];
    expect(await Promise.all(tabs.map((t) => t.resume()))).toEqual([true, true, true]);
    for (const t of tabs) expect((await t.me()).user.email).toBe(staff.email);
  });

  it('says so when signing out did not reach the server', async () => {
    const page = new OssaAdminClient({ baseUrl: base, sessionUrl: 'http://localhost:9', fetch: (() => Promise.reject(new TypeError('Failed to fetch'))) as typeof fetch });
    await expect(page.signOut()).rejects.toMatchObject({ code: 'network' });
  });
});

/** The website is deployed from frontend/ alone, so it carries its own copy of the client. */
describe('website copy of the client', () => {
  it.each(['ossa-api.ts', 'debounce.ts'])('%s is identical', (file) => {
    const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
    expect(read(`../../frontend/src/lib/api/${file}`)).toBe(read(`../client/${file}`));
  });
});

describe('debounce helpers', () => {
  it('debounce waits for quiet and can be cancelled', async () => {
    const seen: number[] = [];
    const d = debounce((n: number) => seen.push(n), 30);
    d(1);
    d(2);
    d(3);
    await new Promise((r) => setTimeout(r, 60));
    expect(seen).toEqual([3]);
    d(4);
    d.cancel();
    await new Promise((r) => setTimeout(r, 60));
    expect(seen).toEqual([3]);
  });

  it('singleFlight shares one in-flight call between double clicks', async () => {
    let runs = 0;
    const submit = singleFlight(async (x: number) => {
      runs++;
      await new Promise((r) => setTimeout(r, 30));
      return x * 2;
    });
    const [a, b] = await Promise.all([submit(2), submit(2)]);
    expect([a, b, runs]).toEqual([4, 4, 1]);
    expect(submit.busy).toBe(false);
    await submit(3);
    expect(runs).toBe(2);
  });

  it('cooldown counts down to zero and can be stopped', async () => {
    const ticks: number[] = [];
    const stop = cooldown(2, (n) => ticks.push(n));
    await new Promise((r) => setTimeout(r, 2200));
    stop();
    expect(ticks).toEqual([2, 1, 0]);
  });

  it('cooldown follows the clock, not its own ticks: phones pause timers in background tabs', () => {
    vi.useFakeTimers();
    try {
      const ticks: number[] = [];
      cooldown(60, (n) => ticks.push(n));
      vi.setSystemTime(Date.now() + 45_000); // the tab slept: time passed, the timer did not run
      vi.advanceTimersByTime(1000);
      expect(ticks).toEqual([60, 14]);
      vi.setSystemTime(Date.now() + 60_000);
      vi.advanceTimersByTime(1000);
      expect(ticks).toEqual([60, 14, 0]);
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });
});
