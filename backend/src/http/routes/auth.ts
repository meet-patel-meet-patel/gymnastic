import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import type { CookieOptions } from 'express';
import { requireAuth } from '../../auth/middleware.js';
import type { AuthService, Session } from '../../auth/service.js';
import type { Ctx } from '../../context.js';
import { AppError, unauthorized } from '../../lib/errors.js';
import { fieldErrors } from '../../modules/schema.js';
import { handle, metaOf, requireCsrf, throttle } from '../middleware.js';

const loginSchema = z.object({ email: z.string().min(3).max(254), password: z.string().min(1).max(128) }).strict();
const mfaSchema = z.object({ mfaToken: z.string().min(20).max(1024), code: z.string().min(6).max(16) }).strict();
const passwordSchema = z.object({ current: z.string().min(1).max(128), next: z.string().min(1).max(128) }).strict();
const enrolSchema = z.object({ password: z.string().min(1).max(128) }).strict();
const activateSchema = z.object({ code: z.string().regex(/^\d{6}$/) }).strict();
const setupSchema = z.object({ code: z.string().min(1).max(200), email: z.string().min(1).max(254), password: z.string().min(1).max(128), role: z.enum(['admin', 'reviewer']).default('admin') }).strict();

function parse<T extends z.ZodType>(schema: T, body: unknown): z.infer<T> {
  const r = schema.safeParse(body ?? {});
  if (!r.success) throw new AppError(422, 'validation_failed', 'Please check the details and try again.', { details: { fields: fieldErrors(r.error) } });
  return r.data;
}

export function authRoutes(ctx: Ctx, auth: AuthService): Router {
  const r = Router();
  const cookieName = ctx.env.isProd ? '__Host-ossa_rt' : 'ossa_rt';
  const base = (req: Request): CookieOptions => ({ httpOnly: true, secure: ctx.env.isProd || req.secure, sameSite: 'strict', path: '/' });

  /**
   * The refresh token lives only in an HttpOnly cookie, so a script injected
   * into the admin page cannot read it. The short-lived access token is
   * returned in the body and kept in memory by the client, never in storage.
   */
  const setCookie = (req: Request, res: Response, token: string) => res.cookie(cookieName, token, { ...base(req), maxAge: ctx.env.REFRESH_TOKEN_TTL_DAYS * 86_400_000 });
  const clearCookie = (req: Request, res: Response) => res.clearCookie(cookieName, base(req));
  const sessionBody = (s: Session) => ({ accessToken: s.accessToken, expiresIn: s.expiresIn, scope: s.scope, user: s.user });
  const sendSession = (req: Request, res: Response, s: Session) => {
    if (s.refreshToken) setCookie(req, res, s.refreshToken);
    res.json({ status: s.scope === 'full' ? 'ok' : 'mfa_setup_required', ...sessionBody(s) });
  };

  r.post(
    '/login',
    throttle(ctx, 'login'),
    handle(async (req, res) => {
      const { email, password } = parse(loginSchema, req.body);
      const result = await auth.login(email, password, metaOf(req));
      if (result.status === 'mfa_required') {
        res.json({ status: 'mfa_required', mfaToken: result.mfaToken });
        return;
      }
      sendSession(req, res, result.session);
    }),
  );

  r.post(
    '/mfa/verify',
    throttle(ctx, 'login'),
    handle(async (req, res) => {
      const { mfaToken, code } = parse(mfaSchema, req.body);
      sendSession(req, res, await auth.verifyMfa(mfaToken, code, metaOf(req)));
    }),
  );

  /** For a website on another domain, which reaches this route through an address of its own. */
  r.post(
    '/session',
    requireCsrf(ctx),
    requireAuth(ctx),
    handle(async (req, res) => {
      setCookie(req, res, await auth.keepSession(req.auth!.sid, req.auth!.userId, metaOf(req)));
      res.status(204).end();
    }),
  );

  r.post(
    '/setup',
    throttle(ctx, 'login'),
    handle(async (req, res) => {
      const { code, email, password, role } = parse(setupSchema, req.body);
      await auth.setup(code, email, password, role, metaOf(req));
      res.status(204).end();
    }),
  );

  r.post(
    '/refresh',
    requireCsrf(ctx),
    handle(async (req, res) => {
      const raw = (req.cookies as Record<string, unknown> | undefined)?.[cookieName];
      if (typeof raw !== 'string' || raw.length < 20 || raw.length > 200) throw unauthorized('Please sign in.');
      try {
        sendSession(req, res, await auth.refresh(raw, metaOf(req)));
      } catch (e) {
        if (e instanceof AppError && e.status === 401) clearCookie(req, res);
        throw e;
      }
    }),
  );

  r.post(
    '/logout',
    requireCsrf(ctx),
    handle(async (req, res) => {
      const raw = (req.cookies as Record<string, unknown> | undefined)?.[cookieName];
      if (typeof raw === 'string' && raw.length <= 200) await auth.logoutByRefresh(raw, metaOf(req));
      clearCookie(req, res);
      res.status(204).end();
    }),
  );

  r.get(
    '/me',
    requireAuth(ctx, { scope: 'setup' }),
    handle(async (req, res) => {
      const u = await ctx.store.admins.findById(req.auth!.userId);
      if (!u) throw unauthorized();
      res.json({ user: { id: u.id, email: u.email, role: u.role, mfaEnabled: u.mfaEnabled }, scope: req.auth!.scope });
    }),
  );

  r.post(
    '/password',
    requireAuth(ctx),
    handle(async (req, res) => {
      const { current, next } = parse(passwordSchema, req.body);
      await auth.changePassword(req.auth!.userId, current, next, metaOf(req));
      clearCookie(req, res); // every session, including this one, has ended
      res.status(204).end();
    }),
  );

  r.post(
    '/mfa/enroll',
    requireAuth(ctx, { scope: 'setup' }),
    handle(async (req, res) => {
      const { password } = parse(enrolSchema, req.body);
      res.json(await auth.startEnrol(req.auth!.userId, password, metaOf(req)));
    }),
  );

  r.post(
    '/mfa/activate',
    requireAuth(ctx, { scope: 'setup' }),
    handle(async (req, res) => {
      const { code } = parse(activateSchema, req.body);
      const out = await auth.activateMfa(req.auth!.userId, code, metaOf(req));
      clearCookie(req, res); // all sessions were ended; sign in again with the new code
      res.json(out);
    }),
  );

  return r;
}
