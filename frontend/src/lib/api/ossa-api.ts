/**
 * Typed browser client for the OSSA API. No dependencies; works anywhere `fetch` does.
 *
 *   const api = new OssaClient({ baseUrl: 'https://api.ossa.example' });
 *   const started = await api.submitApplication({ intent: 'apply', name, email, phone, tier, consent: true });
 *   // show the code-entry step, then:
 *   await api.verify(started, 'email', code);
 *
 * What it does for you:
 *  - fetches a one-use form token, refreshes it if it expired, and waits until
 *    the server will accept it, so one send costs one of the visitor's attempts
 *  - sends one Idempotency-Key per logical submission and reuses it on retry,
 *    so a flaky network or a double click can never create two applications
 *  - retries network errors and 5xx (not 4xx) with backoff, honours Retry-After
 *  - turns error responses into OssaApiError with per-field messages
 *
 * It deliberately offers NO "is this email already registered?" call: such an
 * endpoint would let anyone find out who is a member.
 */
import { sleep } from './debounce.js';

export type Tier = 'entree' | 'residence' | 'patron';
export type Programme = 'robur' | 'cursus' | 'anima' | 'quies';
export type Channel = 'email' | 'phone';

export interface ApplicationInput {
  intent: 'apply' | 'viewing';
  name: string;
  email: string;
  phone?: string;
  tier?: Tier;
  programmes?: Programme[];
  experience?: 'new' | 'steady' | 'seasoned';
  message?: string;
  consent: true;
  /** Honeypot: render a visually hidden input named "website" and send its value. Leave empty for people. */
  website?: string;
  /** Token from your Turnstile / hCaptcha widget, when the API has CAPTCHA enabled. */
  captchaToken?: string;
}

export interface StartedApplication {
  applicationId: string;
  reference: string;
  /** Secret that authorises verify/resend for this application. Keep it in memory only. */
  verificationToken: string;
  verify: { email: true; phone: boolean };
  expiresInSec: number;
  resendAfterSec: number;
}

export type VisitTime = 'morning' | 'midday' | 'evening';
export type VisitInterest = 'strength' | 'conditioning' | 'recovery';
export type VisitMembership = 'club' | 'performance' | 'private';

export interface VisitInput {
  name: string;
  email: string;
  phone?: string;
  /** Calendar date, YYYY-MM-DD: tomorrow onward, two weeks, not a Sunday. */
  day: string;
  time: VisitTime;
  interests?: VisitInterest[];
  membership?: VisitMembership | '';
  note?: string;
  /** Honeypot, as for applications. */
  website?: string;
  captchaToken?: string;
}

export interface VisitReceipt {
  status: 'received';
  reference: string;
}

export interface VerifyResult {
  status: 'pending_verification' | 'submitted';
  verified: { email: boolean; phone: boolean };
  remaining: Channel[];
  reference: string;
}

export class OssaApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly fields: Record<string, string> = {},
    readonly retryAfterSec?: number,
    readonly requestId?: string,
  ) {
    super(message);
    this.name = 'OssaApiError';
  }
  /** True when the person should fix something and try again (as opposed to waiting or reloading). */
  get isValidation(): boolean {
    return this.status === 422 || Object.keys(this.fields).length > 0;
  }
  get isRateLimited(): boolean {
    return this.status === 429;
  }
}

export interface OssaClientOptions {
  baseUrl: string;
  fetch?: typeof fetch;
  /** Extra attempts after a network error or 5xx, waiting 0.4 s, 0.8 s, 1.6 s … up to 8 s between them. Default 2. */
  retries?: number;
  /** For a host that sleeps when idle and turns requests away until it is up: keep trying for this long, however many attempts it takes. Default 0. */
  wakeMs?: number;
}

const backoff = (attempt: number): number => Math.min(8000, 400 * 2 ** attempt);
/** The server takes one submission per client every two seconds, and counts the ones that failed. */
const BETWEEN_POSTS_MS = 2100;
/** True only when the browser knows that it has no connection. */
const offline = (): boolean => (globalThis.navigator as { onLine?: boolean } | undefined)?.onLine === false;

interface FormTicket {
  token: string;
  /** When the server will accept it (it refuses a form sent moments after it was opened). */
  readyAt: number;
}

interface ErrorBody {
  error?: { code?: string; message?: string; details?: { fields?: Record<string, string> }; requestId?: string };
}

export class OssaClient {
  private readonly base: string;
  private readonly f: typeof fetch;
  private readonly retries: number;
  private readonly wakeMs: number;
  private formTicket?: Promise<FormTicket>;

  constructor(o: OssaClientOptions) {
    this.base = o.baseUrl.replace(/\/+$/, '');
    this.f = o.fetch ?? ((...a) => fetch(...a));
    this.retries = o.retries ?? 2;
    this.wakeMs = o.wakeMs ?? 0;
  }

  /** Call when the form opens so the token is ready (and old enough) by the time the person finishes typing. */
  prepare(): Promise<void> {
    return this.ticket().then(() => undefined);
  }

  /** The current ticket, fetched once and shared. A failed fetch is forgotten, so the next call tries again. */
  private ticket(): Promise<FormTicket> {
    if (this.formTicket) return this.formTicket;
    const pending = this.fetchTicket();
    this.formTicket = pending;
    pending.catch(() => {
      if (this.formTicket === pending) this.formTicket = undefined;
    });
    return pending;
  }

  private async fetchTicket(): Promise<FormTicket> {
    const res = await this.request<{ token: string; minAgeMs?: number }>('GET', '/api/v1/forms/token');
    return { token: res.token, readyAt: Date.now() + (res.minAgeMs ?? 0) };
  }

  submitApplication(input: ApplicationInput, o: { signal?: AbortSignal; idempotencyKey?: string } = {}): Promise<StartedApplication> {
    return this.submitForm<StartedApplication>('/api/v1/applications', input, o);
  }

  /** Ask for a visit. There is no code to confirm: staff reply by email. */
  submitVisit(input: VisitInput, o: { signal?: AbortSignal; idempotencyKey?: string } = {}): Promise<VisitReceipt> {
    return this.submitForm<VisitReceipt>('/api/v1/visits', input, o);
  }

  private async submitForm<T>(path: string, input: unknown, o: { signal?: AbortSignal; idempotencyKey?: string }): Promise<T> {
    // One key for the whole logical attempt: every retry below carries it, so the server does the work once.
    const key = o.idempotencyKey ?? globalThis.crypto.randomUUID();
    let refreshedToken = false;
    let waits = 0;
    let notBefore = 0;
    for (;;) {
      const { token, readyAt } = await this.ticket();
      const early = Math.max(readyAt, notBefore) - Date.now();
      if (early > 0) await sleep(early, o.signal);
      try {
        const accepted = await this.request<T>('POST', path, { body: input, headers: { 'X-Form-Token': token, 'Idempotency-Key': key }, signal: o.signal, minRetryMs: BETWEEN_POSTS_MS });
        this.formTicket = undefined; // spent: the next submission needs its own
        return accepted;
      } catch (e) {
        if (!(e instanceof OssaApiError)) throw e;
        // The ticket is single-use and time-limited. Fetch a fresh one now, so it ages while we wait, and try once more with the same key.
        if (['form_expired', 'form_invalid', 'form_used'].includes(e.code) && !refreshedToken) {
          refreshedToken = true;
          this.formTicket = undefined;
          notBefore = Date.now() + BETWEEN_POSTS_MS;
          continue;
        }
        // The form was sent a moment too quickly after it opened.
        if (e.code === 'too_fast' && waits++ < 2) {
          await sleep((e.retryAfterSec ?? 3) * 1000, o.signal);
          continue;
        }
        // An identical request is still being processed (a double click): wait for its answer.
        if (e.code === 'request_in_progress' && waits++ < 4) {
          await sleep(1000, o.signal);
          continue;
        }
        throw e;
      }
    }
  }

  verify(app: Pick<StartedApplication, 'applicationId' | 'verificationToken'>, channel: Channel, code: string, o: { signal?: AbortSignal } = {}): Promise<VerifyResult> {
    return this.request<VerifyResult>('POST', `/api/v1/applications/${encodeURIComponent(app.applicationId)}/verify`, {
      body: { channel, code: code.replace(/\s+/g, ''), verificationToken: app.verificationToken },
      signal: o.signal,
      retry: false, // never auto-retry a code: each attempt counts against the limit
    });
  }

  resend(app: Pick<StartedApplication, 'applicationId' | 'verificationToken'>, channel: Channel, o: { signal?: AbortSignal } = {}): Promise<{ resendAfterSec: number }> {
    return this.request('POST', `/api/v1/applications/${encodeURIComponent(app.applicationId)}/resend`, { body: { channel, verificationToken: app.verificationToken }, signal: o.signal, retry: false });
  }

  /** Resolves once the API answers. Worth calling early: a host that sleeps when idle can need a minute. */
  wake(): Promise<void> {
    return this.request('GET', '/healthz').then(() => undefined);
  }

  /* ---------------------------------------------------------------- plumbing */

  protected async request<T>(method: string, path: string, o: { base?: string; body?: unknown; headers?: Record<string, string>; signal?: AbortSignal; retry?: boolean; minRetryMs?: number; credentials?: 'omit' | 'same-origin' | 'include' } = {}): Promise<T> {
    const max = o.retry === false ? 0 : this.retries;
    const wakeBy = o.retry === false ? 0 : Date.now() + this.wakeMs;
    // Waiting for the host makes no sense when the visitor's own connection is down.
    const tryAgain = (attempt: number) => attempt < max || (Date.now() < wakeBy && !offline());
    const pause = (attempt: number) => sleep(Math.max(o.minRetryMs ?? 0, backoff(attempt)), o.signal);
    for (let attempt = 0; ; attempt++) {
      let res: Response;
      try {
        res = await this.f((o.base ?? this.base) + path, {
          method,
          headers: { Accept: 'application/json', ...(o.body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...o.headers },
          body: o.body !== undefined ? JSON.stringify(o.body) : undefined,
          signal: o.signal,
          credentials: o.credentials ?? 'omit',
        });
      } catch (e) {
        if (o.signal?.aborted || !tryAgain(attempt)) throw new OssaApiError(0, 'network', 'We could not reach the server. Check your connection and try again.');
        await pause(attempt);
        continue;
      }
      if (res.ok) return res.status === 204 ? (undefined as T) : ((await res.json()) as T);

      const retryAfter = Number(res.headers.get('retry-after')) || undefined;
      const body = (await res.json().catch(() => ({}))) as ErrorBody;
      const err = new OssaApiError(res.status, body.error?.code ?? 'error', body.error?.message ?? 'Something went wrong. Please try again.', body.error?.details?.fields ?? {}, retryAfter, body.error?.requestId);
      // A plain 500 is a fault that waiting will not cure; 502 to 504 usually mean the server is still starting.
      if (res.status === 500 ? attempt < Math.min(max, 2) : res.status > 500 && tryAgain(attempt)) {
        await pause(attempt);
        continue;
      }
      throw err;
    }
  }
}

/* ======================================================================== */
/* Staff client                                                              */
/* ======================================================================== */

export interface StaffUser {
  id: string;
  email: string;
  role: 'admin' | 'reviewer';
  mfaEnabled: boolean;
}
export type SignInResult =
  | { status: 'ok'; user: StaffUser }
  | { status: 'mfa_required'; mfaToken: string }
  | { status: 'mfa_setup_required'; user: StaffUser };

export type ApplicationStatus = 'pending_verification' | 'submitted' | 'in_review' | 'accepted' | 'waitlisted' | 'declined' | 'withdrawn' | 'expired';

export interface AdminApplication {
  id: string;
  reference: string;
  kind: 'application' | 'viewing';
  status: ApplicationStatus;
  name: string;
  email: string;
  phone?: string;
  message?: string;
  notes?: string;
  tier?: string;
  programmes: string[];
  experience?: string;
  flags: string[];
  possibleDuplicates: string[];
  createdAt: string;
  submittedAt?: string;
  reviewedAt?: string;
  reviewedBy?: string;
}

export type VisitStatus = 'requested' | 'confirmed' | 'declined' | 'completed' | 'cancelled';

export interface AdminVisit {
  id: string;
  reference: string;
  status: VisitStatus;
  name: string;
  email: string;
  phone?: string;
  day: string;
  time: VisitTime;
  interests: VisitInterest[];
  membership?: VisitMembership;
  note?: string;
  notes?: string;
  flags: string[];
  createdAt: string;
  reviewedAt?: string;
  reviewedBy?: string;
}

type Tally<S extends string> = Partial<Record<S, { count: number; changedAt: string }>>;
/** How many requests stand at each status, and when one of them last changed. */
export interface Overview {
  visits: Tally<VisitStatus>;
  applications: Tally<ApplicationStatus>;
}

const query = (q: object): string => {
  const qs = new URLSearchParams(Object.entries(q).filter(([, v]) => v !== undefined && v !== '').map(([k, v]) => [k, String(v)])).toString();
  return qs ? `?${qs}` : '';
};

export interface OssaAdminClientOptions extends OssaClientOptions {
  /**
   * For a page on another domain than the API, where browsers refuse the API's cookie: the start of
   * the addresses on the page's own domain ('' for the domain itself) that are passed on to the API's
   * /api/v1/auth/session, /refresh and /logout. Everything else still goes straight to `baseUrl`, so
   * the API sees who is calling.
   */
  sessionUrl?: string;
}

/** The refresh token works once: two tabs that send the same one look like a thief. So tabs take turns. */
const takingTurns = <T>(run: () => Promise<T>): Promise<T> => {
  const locks = (globalThis.navigator as { locks?: { request<R>(name: string, run: () => Promise<R>): Promise<R> } } | undefined)?.locks;
  return locks ? locks.request('ossa-refresh', run) : run();
};

/**
 * Staff sign-in for the admin screens.
 *  - the access token lives in memory only (never localStorage: a script injected
 *    into the page could read it)
 *  - the refresh token is an HttpOnly cookie the browser sends by itself, so the API
 *    must be on the same site (e.g. app.ossa.example and api.ossa.example), or
 *    `sessionUrl` must be set
 *  - an expired access token is refreshed once, transparently, with concurrent
 *    callers sharing a single refresh
 */
export class OssaAdminClient extends OssaClient {
  private access?: string;
  private refreshing?: Promise<boolean>;
  private readonly sessionUrl?: string;

  constructor(o: OssaAdminClientOptions) {
    super(o);
    this.sessionUrl = o.sessionUrl?.replace(/\/+$/, '');
  }

  private get cookies(): 'include' | 'omit' {
    return this.sessionUrl === undefined ? 'include' : 'omit';
  }
  private get bearer() {
    return { Authorization: `Bearer ${this.access ?? ''}` };
  }

  /** The routes that set, use or clear the cookie. Never repeated by itself: a refresh token works once. */
  private session<T>(route: 'session' | 'refresh' | 'logout', headers?: Record<string, string>): Promise<T> {
    return this.request<T>('POST', `/api/v1/auth/${route}`, { base: this.sessionUrl, headers: { 'X-OSSA-CSRF': '1', ...headers }, credentials: 'include', retry: false });
  }

  /** Waits first until the server is up, like everything here that must not be sent twice. */
  async signIn(email: string, password: string): Promise<SignInResult> {
    await this.wake();
    const r = await this.request<{ status: SignInResult['status']; accessToken?: string; mfaToken?: string; user?: StaffUser }>('POST', '/api/v1/auth/login', { body: { email, password }, credentials: this.cookies, retry: false });
    return this.adopt(r);
  }

  async submitSecondFactor(mfaToken: string, code: string): Promise<SignInResult> {
    const r = await this.request<{ status: 'ok'; accessToken: string; user: StaffUser }>('POST', '/api/v1/auth/mfa/verify', { body: { mfaToken, code }, credentials: this.cookies, retry: false });
    return this.adopt(r);
  }

  private async adopt(r: { status: SignInResult['status']; accessToken?: string; mfaToken?: string; user?: StaffUser }): Promise<SignInResult> {
    if (r.status === 'mfa_required') return { status: 'mfa_required', mfaToken: r.mfaToken! };
    this.access = r.accessToken;
    // Without the cookie the person is signed in all the same, only not beyond this page.
    if (r.status === 'ok' && this.sessionUrl !== undefined) await this.session('session', this.bearer).catch(() => undefined);
    return { status: r.status as 'ok' | 'mfa_setup_required', user: r.user! } as SignInResult;
  }

  /** Make an account with the code that the owner put on the server, or give an existing one a new password. Sign in afterwards. */
  async setUp(input: { code: string; email: string; password: string; role?: StaffUser['role'] }): Promise<void> {
    await this.wake();
    await this.request<void>('POST', '/api/v1/auth/setup', { body: input, retry: false });
  }

  /** Go on with the session of this browser (call on page load). False: nobody is signed in. Rejects when the server cannot be asked. */
  async resume(): Promise<boolean> {
    await this.wake();
    return this.refresh();
  }

  /** False only when the server says that the session is over. Trouble on the way there rejects, and leaves the session alone. */
  private refresh(): Promise<boolean> {
    this.refreshing ??= takingTurns(() => this.session<{ accessToken: string }>('refresh')).then(
      (r) => {
        this.access = r.accessToken;
        return true;
      },
      (e: unknown) => {
        if (!(e instanceof OssaApiError) || e.status !== 401) throw e;
        this.access = undefined;
        return false;
      },
    ).finally(() => {
      this.refreshing = undefined;
    });
    return this.refreshing;
  }

  /** Rejects when the server was not reached: this browser is then still signed in. */
  async signOut(): Promise<void> {
    await this.wake();
    await this.session('logout');
    this.access = undefined;
  }

  private async authed<T>(method: string, path: string, body?: unknown): Promise<T> {
    const go = () => this.request<T>(method, path, { body, headers: this.bearer, credentials: this.cookies });
    try {
      return await go();
    } catch (e) {
      // `unauthenticated` only: a wrong password or code is a 401 too
      if (e instanceof OssaApiError && e.code === 'unauthenticated' && (await this.refresh())) return go();
      throw e;
    }
  }

  me = () => this.authed<{ user: StaffUser; scope: 'full' | 'setup' }>('GET', '/api/v1/auth/me');
  startMfaSetup = (password: string) => this.authed<{ secret: string; otpauthUri: string }>('POST', '/api/v1/auth/mfa/enroll', { password });
  activateMfa = (code: string) => this.authed<{ recoveryCodes: string[] }>('POST', '/api/v1/auth/mfa/activate', { code });
  changePassword = (current: string, next: string) => this.authed<void>('POST', '/api/v1/auth/password', { current, next });

  overview = () => this.authed<Overview>('GET', '/api/v1/admin/overview');

  listApplications = (q: { status?: ApplicationStatus; kind?: AdminApplication['kind']; email?: string; reference?: string; limit?: number; cursor?: string } = {}) =>
    this.authed<{ items: AdminApplication[]; nextCursor?: string }>('GET', `/api/v1/admin/applications${query(q)}`);
  getApplication = (id: string) => this.authed<AdminApplication>('GET', `/api/v1/admin/applications/${encodeURIComponent(id)}`);
  setStatus = (id: string, status: ApplicationStatus, note?: string) => this.authed<AdminApplication>('PATCH', `/api/v1/admin/applications/${encodeURIComponent(id)}`, { status, note });
  addNote = (id: string, note: string) => this.authed<AdminApplication>('PATCH', `/api/v1/admin/applications/${encodeURIComponent(id)}`, { note });
  erase = (id: string) => this.authed<void>('DELETE', `/api/v1/admin/applications/${encodeURIComponent(id)}`);

  listVisits = (q: { status?: VisitStatus; day?: string; email?: string; reference?: string; limit?: number; cursor?: string } = {}) =>
    this.authed<{ items: AdminVisit[]; nextCursor?: string }>('GET', `/api/v1/admin/visits${query(q)}`);
  getVisit = (id: string) => this.authed<AdminVisit>('GET', `/api/v1/admin/visits/${encodeURIComponent(id)}`);
  setVisitStatus = (id: string, status: VisitStatus, note?: string) => this.authed<AdminVisit>('PATCH', `/api/v1/admin/visits/${encodeURIComponent(id)}`, { status, note });
  addVisitNote = (id: string, note: string) => this.authed<AdminVisit>('PATCH', `/api/v1/admin/visits/${encodeURIComponent(id)}`, { note });
  eraseVisit = (id: string) => this.authed<void>('DELETE', `/api/v1/admin/visits/${encodeURIComponent(id)}`);
}
