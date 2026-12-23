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
const GENERIC_LOGIN = 'The email or password is incorrect, or the account is temporarily locked.';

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
    await limits.consume('refresh_ip', meta.ipHash);
    const deny = (): never => {
      throw unauthorized('Your session has ended. Please sign in again.');
    };

    const tok = await store.sessions.findToken(sha256(raw));
    if (!tok) return deny();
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
    const { store, limits, env } = this.ctx;
    await limits.consume('password_change', userId);
    const user = await store.admins.findById(userId);
    if (!user) throw unauthorized();
    if (!(await verifyPassword(user.passwordHash, current))) {
      await audit(this.ctx, meta, 'auth.password_change', 'denied', { actor: { id: user.id, role: user.role } });
      throw new AppError(401, 'invalid_credentials', 'The current password is incorrect.');
    }
    const problem = checkPasswordPolicy(next, { email: user.email });
    if (problem) throw new AppError(422, 'weak_password', problem);
    if (safeEqual(current, next)) throw new AppError(422, 'weak_password', 'Choose a password you have not used just now.');
    if (env.HIBP_CHECK && (await isBreached(next))) throw new AppError(422, 'breached_password', 'That password appears in known data breaches. Choose another.');

    const now = this.ctx.now();
    await store.admins.patch(user.id, { passwordHash: await hashPassword(next), passwordChangedAt: now, failedLogins: 0, lockedUntil: undefined });
    await store.sessions.revokeUserFamilies(user.id, now, 'password_changed');
    await audit(this.ctx, meta, 'auth.password_change', 'ok', { actor: { id: user.id, role: user.role } });
  }
}
