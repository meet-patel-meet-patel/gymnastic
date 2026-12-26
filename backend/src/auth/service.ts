import { AppError, badRequest, unauthorized } from '../lib/errors.js';
import { hmac, publicId, randomToken, safeEqual, sha256 } from '../lib/crypto.js';
import type { Ctx } from '../context.js';
import { audit, type RequestMeta } from '../modules/audit.js';
import type { AdminUserRecord, Role } from '../store/types.js';
import { burnPasswordCheck, checkPasswordPolicy, hashPassword, isBreached, verifyPassword } from './password.js';
import { signAccess, signMfaTicket, verifyMfaTicket, type Scope } from './tokens.js';
import { hashRecovery, looksLikeRecovery, newRecoveryCodes, newTotpSecret, otpauthUri, verifyTotp } from './totp.js';

export interface SessionUser {
  id: string;
  email: string;
  role: Role;
  mfaEnabled: boolean;
}
export interface Session {
  accessToken: string;
  /** Absent for the `setup` scope: finishing MFA setup ends in a fresh sign-in. */
  refreshToken?: string;
  expiresIn: number;
  scope: Scope;
  user: SessionUser;
}
export type LoginResult =
  | { status: 'ok'; session: Session }
  | { status: 'mfa_required'; mfaToken: string }
  | { status: 'mfa_setup_required'; session: Session };

const LOCK_AFTER = 10;
const LOCK_MINUTES = 15;
/** How soon after signing in a page may ask for the session cookie. */
const KEEP_WITHIN_MS = 2 * 60_000;
const SETUP_CODE_MIN = 16;
/** A used setup code stays used. */
const SETUP_CODE_SPENT_MS = 10 * 365 * 86_400_000;
const GENERIC_LOGIN = 'The email or password is incorrect, or the account is temporarily locked.';

const badPassword = (message: string, code = 'weak_password') => new AppError(422, code, message, { details: { fields: { password: message } } });

const publicUser = (u: AdminUserRecord): SessionUser => ({ id: u.id, email: u.email, role: u.role, mfaEnabled: u.mfaEnabled });

export class AuthService {
  constructor(private readonly ctx: Ctx) {}

  private acctKey(email: string): string {
    return hmac(this.ctx.keys.hmac, 'acct', email);
  }

  private invalidLogin(): AppError {
    return new AppError(401, 'invalid_credentials', GENERIC_LOGIN);
  }

  /* --------------------------------------------------------------- login */

  async login(emailRaw: string, password: string, meta: RequestMeta): Promise<LoginResult> {
    const { store, limits, env } = this.ctx;
    const email = emailRaw.trim().toLowerCase();
    const acct = this.acctKey(email);

    // Two independent brakes: per address, and per account. Only failures count.
    await limits.guard('login_ip', meta.ipHash);
    await limits.guard('login_account', acct);

    const user = await store.admins.findByEmail(email);
    const now = this.ctx.now();
    const locked = !!user?.lockedUntil && user.lockedUntil > now;

    if (!user || user.disabled || locked) {
      await burnPasswordCheck(password); // same cost as a real check
      await this.recordFailure(meta, acct, user ?? undefined, locked ? 'locked' : 'unknown_or_disabled');
      throw this.invalidLogin();
    }

    if (!(await verifyPassword(user.passwordHash, password))) {
      await this.recordFailure(meta, acct, user, 'bad_password');
      throw this.invalidLogin();
    }

    await limits.succeed('login_account', acct);
    await store.admins.patch(user.id, { failedLogins: 0, lockedUntil: undefined });

    if (user.mfaEnabled) {
      const ticket = await signMfaTicket(this.ctx.keys, user.id, now);
      await audit(this.ctx, meta, 'auth.password_ok', 'ok', { actor: { id: user.id, role: user.role } });
      return { status: 'mfa_required', mfaToken: ticket.token };
    }
    if (env.REQUIRE_ADMIN_MFA) {
      // Password alone gets a token that can do exactly one thing: set up MFA.
      const session = await this.setupSession(user, now);
      await audit(this.ctx, meta, 'auth.login_setup_scope', 'ok', { actor: { id: user.id, role: user.role } });
      return { status: 'mfa_setup_required', session };
    }
    const session = await this.fullSession(user, meta, now);
    await audit(this.ctx, meta, 'auth.login', 'ok', { actor: { id: user.id, role: user.role } });
    return { status: 'ok', session };
  }

  private async recordFailure(meta: RequestMeta, acct: string, user: AdminUserRecord | undefined, reason: string): Promise<void> {
    const { limits, store } = this.ctx;
    await limits.fail('login_ip', meta.ipHash);
    await limits.fail('login_account', acct);
    if (user) {
      const n = await store.admins.incFailedLogins(user.id);
      if (n >= LOCK_AFTER) {
        // Persisted lock: survives restarts and applies across instances even if Redis is cold.
        await store.admins.patch(user.id, { lockedUntil: new Date(this.ctx.now().getTime() + LOCK_MINUTES * 60_000), failedLogins: 0 });
        await audit(this.ctx, meta, 'auth.account_locked', 'denied', { actor: { id: user.id, role: user.role } });
      }
    }
    await audit(this.ctx, meta, 'auth.login', 'denied', { actor: user ? { id: user.id, role: user.role } : undefined, meta: { reason } });
  }

  /* ---------------------------------------------------------------- MFA */

  async verifyMfa(mfaToken: string, code: string, meta: RequestMeta): Promise<Session> {
    const { limits, store, keys, cipher } = this.ctx;
    const now = this.ctx.now();
    await limits.guard('mfa_ip', meta.ipHash);
    const ticket = await verifyMfaTicket(keys, mfaToken, now);
    if (!ticket) throw unauthorized('That sign-in has expired. Start again.');
    await limits.guard('mfa_token', ticket.jti);

    const user = await store.admins.findById(ticket.sub);
    if (!user || user.disabled || !user.mfaEnabled || !user.mfaSecretEnc) throw unauthorized('That sign-in has expired. Start again.');

    const fail = async (): Promise<never> => {
      await limits.fail('mfa_ip', meta.ipHash);
      await limits.fail('mfa_token', ticket.jti);
      await audit(this.ctx, meta, 'auth.mfa', 'denied', { actor: { id: user.id, role: user.role } });
      throw new AppError(401, 'invalid_code', 'That code is not right.');
    };

    const cleaned = code.trim();
    if (/^\d{6}$/.test(cleaned)) {
      const secret = cipher.decrypt(user.mfaSecretEnc, `${user.id}:mfa`);
      const step = verifyTotp(secret, cleaned, now.getTime(), user.mfaLastStep ?? -1);
      if (step === null) return fail();
      await store.admins.patch(user.id, { mfaLastStep: step }); // a code works once
    } else if (looksLikeRecovery(cleaned)) {
      const h = hashRecovery(cleaned);
      let hit = false;
      for (const stored of user.recoveryHashes) if (safeEqual(stored, h)) hit = true;
      if (!hit) return fail();
      await store.admins.patch(user.id, { recoveryHashes: user.recoveryHashes.filter((x) => !safeEqual(x, h)) });
      await audit(this.ctx, meta, 'auth.recovery_code_used', 'ok', { actor: { id: user.id, role: user.role }, meta: { remaining: user.recoveryHashes.length - 1 } });
    } else {
      return fail();
    }

    await limits.succeed('mfa_token', ticket.jti);
    await store.admins.patch(user.id, { lastLoginAt: now });
    await audit(this.ctx, meta, 'auth.login', 'ok', { actor: { id: user.id, role: user.role } });
    return this.fullSession(user, meta, now);
  }

  /** Step 1 of enrolment. Requires the password again, even with a valid session. */
  async startEnrol(userId: string, password: string, meta: RequestMeta): Promise<{ secret: string; otpauthUri: string }> {
    const { limits, store, cipher, env } = this.ctx;
    await limits.consume('password_change', userId);
    const user = await store.admins.findById(userId);
    if (!user) throw unauthorized();
    if (user.mfaEnabled) throw new AppError(409, 'mfa_already_enabled', 'Two-step sign-in is already on. Ask an administrator to reset it.');
    if (!(await verifyPassword(user.passwordHash, password))) {
      await audit(this.ctx, meta, 'auth.mfa_enrol', 'denied', { actor: { id: user.id, role: user.role } });
      throw new AppError(401, 'invalid_credentials', 'The password is incorrect.');
    }
    const secret = newTotpSecret();
    await store.admins.patch(user.id, { mfaPendingSecretEnc: cipher.encrypt(secret, `${user.id}:mfa_pending`) });
    return { secret, otpauthUri: otpauthUri(env.SITE_NAME, user.email, secret) };
  }

  /** Step 2: prove the app works, switch MFA on, hand out recovery codes once, end every session. */
  async activateMfa(userId: string, code: string, meta: RequestMeta): Promise<{ recoveryCodes: string[] }> {
    const { limits, store, cipher } = this.ctx;
    await limits.consume('mfa_token', `enrol:${userId}`);
    const user = await store.admins.findById(userId);
    if (!user || !user.mfaPendingSecretEnc) throw badRequest('no_enrolment', 'Start two-step setup first.');
    const secret = cipher.decrypt(user.mfaPendingSecretEnc, `${user.id}:mfa_pending`);
    const step = verifyTotp(secret, code.trim(), this.ctx.now().getTime());
    if (step === null) throw new AppError(401, 'invalid_code', 'That code is not right.');

    const recoveryCodes = newRecoveryCodes();
    await store.admins.patch(user.id, {
      mfaEnabled: true,
      mfaSecretEnc: cipher.encrypt(secret, `${user.id}:mfa`),
      mfaPendingSecretEnc: undefined,
      mfaLastStep: step,
      recoveryHashes: recoveryCodes.map(hashRecovery),
    });
    await store.sessions.revokeUserFamilies(user.id, this.ctx.now(), 'mfa_enabled');
    await audit(this.ctx, meta, 'auth.mfa_enabled', 'ok', { actor: { id: user.id, role: user.role } });
    return { recoveryCodes };
  }

  /* ------------------------------------------------------------ sessions */

  private async fullSession(user: AdminUserRecord, meta: RequestMeta, now: Date): Promise<Session> {
    const { store, env, keys } = this.ctx;
    const familyId = publicId('fam');
    await store.sessions.createFamily({
      id: familyId,
      userId: user.id,
      createdAt: now,
      absoluteExpiresAt: new Date(now.getTime() + env.REFRESH_TOKEN_TTL_DAYS * 86_400_000),
    });
    const refreshToken = await this.mintRefresh(user.id, familyId, meta, now);
    const accessToken = await signAccess(keys, env, { sub: user.id, role: user.role, sid: familyId, scope: 'full' }, now);
    await store.admins.patch(user.id, { lastLoginAt: now });
    return { accessToken, refreshToken, expiresIn: env.ACCESS_TOKEN_TTL_SEC, scope: 'full', user: publicUser(user) };
  }

  private async setupSession(user: AdminUserRecord, now: Date): Promise<Session> {
    const { store, env, keys } = this.ctx;
    const familyId = publicId('fam');
    await store.sessions.createFamily({ id: familyId, userId: user.id, createdAt: now, absoluteExpiresAt: new Date(now.getTime() + env.ACCESS_TOKEN_TTL_SEC * 1000) });
    const accessToken = await signAccess(keys, env, { sub: user.id, role: user.role, sid: familyId, scope: 'setup' }, now);
    return { accessToken, expiresIn: env.ACCESS_TOKEN_TTL_SEC, scope: 'setup', user: publicUser(user) };
  }

  private async mintRefresh(userId: string, familyId: string, meta: RequestMeta, now: Date): Promise<string> {
    const raw = randomToken(32);
    await this.ctx.store.sessions.insertToken({
      id: publicId('rt'),
      familyId,
      userId,
      tokenHash: sha256(raw),
      createdAt: now,
      expiresAt: new Date(now.getTime() + this.ctx.env.REFRESH_TOKEN_TTL_DAYS * 86_400_000),
      ipHash: meta.ipHash,
    });
    return raw;
  }

  /**
   * Rotate a refresh token. Each token works once; presenting an already-used
   * one means a copy was stolen (or replayed), so the whole family is revoked.
   */
  async refresh(raw: string, meta: RequestMeta): Promise<Session> {
    const { store, limits, env, keys } = this.ctx;
    const now = this.ctx.now();
    const deny = (): never => {
      throw unauthorized('Your session has ended. Please sign in again.');
    };

    // Only unknown tokens count against the address: a website that passes this route on under its
    // own domain makes everyone arrive from one address, and guesses must not sign real people out.
    const tok = await store.sessions.findToken(sha256(raw));
    if (!tok) {
      await limits.consume('refresh_ip', meta.ipHash);
      return deny();
    }
    await limits.consume('refresh_session', tok.familyId);
    const family = await store.sessions.getFamily(tok.familyId);
    if (!family || family.revokedAt || family.absoluteExpiresAt <= now || tok.expiresAt <= now) return deny();

    const first = await store.sessions.markTokenUsed(tok.id, now);
    if (!first || tok.usedAt) {
      await store.sessions.revokeFamily(family.id, now, 'refresh_reuse');
      await audit(this.ctx, meta, 'auth.refresh_reuse', 'denied', { actor: { id: tok.userId }, meta: { familyId: family.id } });
      return deny();
    }

    const user = await store.admins.findById(tok.userId);
    if (!user || user.disabled || user.passwordChangedAt > tok.createdAt) {
      await store.sessions.revokeFamily(family.id, now, 'user_changed');
      return deny();
    }
    const refreshToken = await this.mintRefresh(user.id, family.id, meta, now);
    const accessToken = await signAccess(keys, env, { sub: user.id, role: user.role, sid: family.id, scope: 'full' }, now);
    return { accessToken, refreshToken, expiresIn: env.ACCESS_TOKEN_TTL_SEC, scope: 'full', user: publicUser(user) };
  }

  /**
   * The refresh token for the cookie of a website on another domain. Browsers refuse a cookie
   * from this domain there, so the page signs in here and then asks through its own domain.
   * Once per session and only right after signing in: an access token that leaks later cannot
   * be turned into a session of two weeks.
   */
  async keepSession(sid: string, userId: string, meta: RequestMeta): Promise<string> {
    const { store } = this.ctx;
    const now = this.ctx.now();
    const family = await store.sessions.getFamily(sid);
    const fresh = !!family && now.getTime() - family.createdAt.getTime() < KEEP_WITHIN_MS;
    if (!fresh || !(await store.idempotency.claim(`keep:${sid}`, now, 5 * KEEP_WITHIN_MS))) throw new AppError(409, 'session_kept', 'Sign in again to stay signed in on this device.');
    return this.mintRefresh(userId, sid, meta, now);
  }

  async logout(sid: string, meta: RequestMeta, actor?: { id: string; role: Role }): Promise<void> {
    await this.ctx.store.sessions.revokeFamily(sid, this.ctx.now(), 'logout');
    await audit(this.ctx, meta, 'auth.logout', 'ok', { actor });
  }

  /** Logout from a refresh token alone (cookie only, expired access token). */
  async logoutByRefresh(raw: string, meta: RequestMeta): Promise<void> {
    const tok = await this.ctx.store.sessions.findToken(sha256(raw));
    if (tok) await this.logout(tok.familyId, meta, { id: tok.userId, role: 'reviewer' });
  }

  /* ------------------------------------------------------------ password */

  async changePassword(userId: string, current: string, next: string, meta: RequestMeta): Promise<void> {
    const { store, limits } = this.ctx;
    await limits.consume('password_change', userId);
    const user = await store.admins.findById(userId);
    if (!user) throw unauthorized();
    if (!(await verifyPassword(user.passwordHash, current))) {
      await audit(this.ctx, meta, 'auth.password_change', 'denied', { actor: { id: user.id, role: user.role } });
      throw new AppError(401, 'invalid_credentials', 'The current password is incorrect.');
    }
    if (safeEqual(current, next)) throw badPassword('Choose a password you have not used just now.');
    await this.checkNewPassword(next, user.email);

    const now = this.ctx.now();
    await store.admins.patch(user.id, { passwordHash: await hashPassword(next), passwordChangedAt: now, failedLogins: 0, lockedUntil: undefined });
    await store.sessions.revokeUserFamilies(user.id, now, 'password_changed');
    await audit(this.ctx, meta, 'auth.password_change', 'ok', { actor: { id: user.id, role: user.role } });
  }

  private async checkNewPassword(password: string, email: string): Promise<void> {
    const problem = checkPasswordPolicy(password, { email });
    if (problem) throw badPassword(problem);
    if (this.ctx.env.HIBP_CHECK && (await isBreached(password))) throw badPassword('That password appears in known data breaches. Choose another.', 'breached_password');
  }

  /* --------------------------------------------------------------- setup */

  /**
   * Make a staff account, or open an existing one again (new password, second step off, everyone
   * signed out), with the code that the owner put on the server. Whoever can set the server's
   * variables owns the data anyway; the code only saves them the command line. Each code works once.
   */
  async setup(code: string, emailRaw: string, password: string, role: Role, meta: RequestMeta): Promise<void> {
    const { env, keys, limits, store } = this.ctx;
    const secret = env.STAFF_SETUP_CODE ?? '';
    if (secret.length < SETUP_CODE_MIN) throw new AppError(409, 'setup_closed', `The server has no setup code. Its owner sets one as STAFF_SETUP_CODE, with at least ${SETUP_CODE_MIN} characters.`);
    await limits.guard('login_ip', meta.ipHash);
    const refuse = async (): Promise<never> => {
      await limits.fail('login_ip', meta.ipHash);
      await audit(this.ctx, meta, 'auth.setup', 'denied');
      throw new AppError(401, 'invalid_code', 'That setup code is wrong, or it was used before.');
    };
    if (!safeEqual(sha256(code.trim()), sha256(secret))) return refuse();

    const email = emailRaw.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new AppError(422, 'validation_failed', 'Please check the email address.', { details: { fields: { email: 'Enter an email address like name@example.com.' } } });
    await this.checkNewPassword(password, email);

    const now = this.ctx.now();
    if (!(await store.idempotency.claim(`setup:${hmac(keys.hmac, 'setup', secret)}`, now, SETUP_CODE_SPENT_MS))) return refuse();
    const passwordHash = await hashPassword(password);
    const known = await store.admins.findByEmail(email);
    const id = known?.id ?? publicId('adm');
    if (known) {
      await store.admins.patch(id, { passwordHash, passwordChangedAt: now, failedLogins: 0, lockedUntil: undefined, disabled: false, mfaEnabled: false, mfaSecretEnc: undefined, mfaPendingSecretEnc: undefined, mfaLastStep: undefined, recoveryHashes: [] });
      await store.sessions.revokeUserFamilies(id, now, 'setup_code');
    } else {
      await store.admins.create({ id, email, passwordHash, role, disabled: false, failedLogins: 0, mfaEnabled: false, recoveryHashes: [], passwordChangedAt: now, createdAt: now });
    }
    await audit(this.ctx, meta, 'auth.setup', 'ok', { actor: { id, role: known?.role ?? role }, meta: { existing: !!known } });
  }
}
