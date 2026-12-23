import type { NextFunction, Request, RequestHandler, Response } from 'express';
import type { Ctx } from '../context.js';
import { forbidden, unauthorized } from '../lib/errors.js';
import type { Role } from '../store/types.js';
import { verifyAccess, type Scope } from './tokens.js';

export interface AuthInfo {
  userId: string;
  email: string;
  role: Role;
  sid: string;
  scope: Scope;
}

/**
 * Bearer-token authentication. A valid signature is not enough: the session
 * family must still be live, the account enabled, and the password unchanged
 * since the token was issued, so logout, lock-out and password change take
 * effect immediately instead of when the token happens to expire. The role is
 * read from the database, never trusted from the token.
 */
export function requireAuth(ctx: Ctx, opts: { scope?: Scope } = {}): RequestHandler {
  const needed: Scope = opts.scope ?? 'full';
  return async (req: Request, _res: Response, next: NextFunction) => {
    try {
      const header = req.headers.authorization;
      const m = typeof header === 'string' ? /^Bearer ([A-Za-z0-9._-]{20,2048})$/.exec(header) : null;
      if (!m) throw unauthorized();
      const now = ctx.now();
      const claims = await verifyAccess(ctx.keys, m[1]!, now);
      if (!claims) throw unauthorized('Your session has expired. Please sign in again.');
      if (needed === 'full' && claims.scope !== 'full') throw forbidden('Finish setting up two-step sign-in first.');

      const [family, user] = await Promise.all([ctx.store.sessions.getFamily(claims.sid), ctx.store.admins.findById(claims.sub)]);
      const alive = family && !family.revokedAt && family.absoluteExpiresAt > now && family.userId === claims.sub;
      if (!alive || !user || user.disabled || user.passwordChangedAt.getTime() > claims.iat * 1000 + 1000) throw unauthorized('Your session has ended. Please sign in again.');

      await ctx.limits.consume('admin_user', user.id);
      req.auth = { userId: user.id, email: user.email, role: user.role, sid: claims.sid, scope: claims.scope };
      next();
    } catch (e) {
      next(e);
    }
  };
}

export const requireRole =
  (...roles: Role[]): RequestHandler =>
  (req, _res, next) => {
    if (!req.auth || !roles.includes(req.auth.role)) return next(forbidden());
    next();
  };
