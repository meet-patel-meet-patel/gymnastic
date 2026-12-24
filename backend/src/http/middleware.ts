import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import cors from 'cors';
import type { NextFunction, Request, RequestHandler, Response } from 'express';
import helmet from 'helmet';
import { hashIp, hashText, type Ctx } from '../context.js';
import { AppError, forbidden } from '../lib/errors.js';
import { clientNetwork } from './ip.js';
import type { PolicyName } from '../security/limits.js';
import type { RequestMeta } from '../modules/audit.js';

/** Request id, hashed client network and user agent. Raw addresses never go past this point. */
export const requestContext =
  (ctx: Ctx): RequestHandler =>
  (req, res, next) => {
    const incoming = req.get('x-request-id');
    req.id = incoming && /^[A-Za-z0-9_-]{8,64}$/.test(incoming) ? incoming : randomUUID();
    req.ipHash = hashIp(ctx, clientNetwork(req.ip));
    req.uaHash = hashText(ctx, (req.get('user-agent') ?? '').slice(0, 300));
    res.setHeader('X-Request-Id', req.id);
    next();
  };

/** One line per request. Path only: query strings can carry search terms such as an email address. */
export const accessLog =
  (ctx: Ctx): RequestHandler =>
  (req, res, next) => {
    const started = process.hrtime.bigint();
    res.on('finish', () => {
      const ms = Number(process.hrtime.bigint() - started) / 1e6;
      const level = res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info';
      // How many addresses X-Forwarded-For held. For an ordinary browser that is the right value for TRUST_PROXY.
      const hops = (req.get('x-forwarded-for') ?? '').split(',').filter(Boolean).length;
      ctx.log[level]({ requestId: req.id, method: req.method, path: req.originalUrl.split('?')[0], status: res.statusCode, ms: Math.round(ms), ip: req.ipHash, hops, userId: req.auth?.userId }, 'request');
    });
    next();
  };

export const securityHeaders = (ctx: Ctx): RequestHandler[] => [
  helmet({
    // This is a JSON API, not a page: nothing it returns should ever be rendered, framed or scripted.
    contentSecurityPolicy: { useDefaults: false, directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"], baseUri: ["'none'"], formAction: ["'none'"] } },
    referrerPolicy: { policy: 'no-referrer' },
    strictTransportSecurity: ctx.env.isProd ? { maxAge: 63_072_000, includeSubDomains: true, preload: true } : false,
    crossOriginResourcePolicy: { policy: 'same-site' },
    xFrameOptions: { action: 'deny' },
  }),
  (_req, res, next) => {
    res.setHeader('Permissions-Policy', 'geolocation=(), camera=(), microphone=(), payment=(), usb=()');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    next();
  },
];

/** Responses carry personal data and tokens: nothing is cached by browsers or proxies. */
export const noStore: RequestHandler = (_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.setHeader('Pragma', 'no-cache');
  next();
};

/** Exact-match allowlist. An origin that is not listed gets no CORS headers at all. */
export function corsPolicy(ctx: Ctx): RequestHandler {
  const allowed = new Set(ctx.env.CORS_ORIGINS);
  return cors({
    origin: (origin, cb) => cb(null, !origin || allowed.has(origin)),
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'Idempotency-Key', 'X-Form-Token', 'X-OSSA-CSRF', 'X-Request-Id'],
    exposedHeaders: ['Retry-After', 'X-Request-Id', 'Idempotent-Replay'],
    maxAge: 600,
    optionsSuccessStatus: 204,
  });
}

const SAFE = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Browsers always attach `Origin` to cross-site writes. If one is present and
 * not on the allowlist, refuse before any handler runs. (Requests without
 * `Origin` come from servers and tools, not from a victim's browser.)
 */
export const originGuard =
  (ctx: Ctx): RequestHandler =>
  (req, _res, next) => {
    const allowed = new Set(ctx.env.CORS_ORIGINS);
    const origin = req.get('origin');
    if (!SAFE.has(req.method) && origin && !allowed.has(origin)) return next(forbidden('This origin is not allowed.'));
    next();
  };

/**
 * For the routes that act on a cookie (refresh, logout). Two independent checks:
 * the Origin must be a known frontend, and a custom header must be present,
 * which a cross-site form or image tag cannot add and a cross-site script
 * cannot add without passing CORS preflight.
 */
export const requireCsrf =
  (ctx: Ctx): RequestHandler =>
  (req, _res, next) => {
    const origin = req.get('origin');
    if (!origin || !ctx.env.CORS_ORIGINS.includes(origin) || req.get('x-ossa-csrf') !== '1') return next(forbidden('Request blocked.'));
    next();
  };

/** JSON only. Anything else with a body is refused before parsing (blocks form-encoded CSRF and parser confusion). */
export const jsonOnly: RequestHandler = (req, _res, next) => {
  const hasBody = Number(req.get('content-length') ?? 0) > 0 || req.get('transfer-encoding') !== undefined;
  if (!SAFE.has(req.method) && hasBody && !req.is('application/json')) return next(new AppError(415, 'unsupported_media_type', 'Send the request as application/json.'));
  next();
};

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
function dangerous(value: unknown, depth = 0): string | null {
  if (depth > 8) return '(too deep)';
  if (Array.isArray(value)) {
    for (const v of value) {
      const hit = dangerous(v, depth + 1);
      if (hit) return hit;
    }
    return null;
  }
  if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      // `$ne`, `$where`: operator injection. Dots: nested-path injection. The rest: prototype pollution.
      if (k.startsWith('$') || k.includes('.') || FORBIDDEN_KEYS.has(k)) return k;
      const hit = dangerous(v, depth + 1);
      if (hit) return hit;
    }
  }
  return null;
}

/** Reject, not strip: a request containing these keys is an attack, and silently "fixing" it would hide that. */
export const rejectDangerousKeys: RequestHandler = (req, _res, next) => {
  if (dangerous(req.body)) return next(new AppError(400, 'invalid_request', 'The request contains fields that are not allowed.'));
  next();
};

/** Hard ceiling per client address, applied to everything. */
export const globalLimit =
  (ctx: Ctx): RequestHandler =>
  async (req, _res, next) => {
    try {
      await ctx.limits.consume('global', req.ipHash);
      next();
    } catch (e) {
      next(e);
    }
  };

/** Count a request against a named policy for this client. */
export const limitBy =
  (ctx: Ctx, policy: PolicyName): RequestHandler =>
  async (req, _res, next) => {
    try {
      await ctx.limits.consume(policy, req.ipHash);
      next();
    } catch (e) {
      next(e);
    }
  };

/**
 * Throttling, as opposed to rate limiting: past a small free allowance each
 * request is *slowed*, a little more each time, instead of refused. Scripts
 * lose their speed advantage; a person who clicks twice barely notices.
 */
export const throttle =
  (ctx: Ctx, group: string): RequestHandler =>
  async (req: Request, _res: Response, next: NextFunction) => {
    try {
      const ms = await ctx.limits.throttleDelay(group, req.ipHash);
      if (ms > 0) await sleep(ms);
      next();
    } catch (e) {
      next(e);
    }
  };

/** Wrap an async handler so a rejection reaches the error handler (Express 5 does this natively; this keeps intent explicit). */
export const handle =
  (fn: (req: Request, res: Response) => Promise<void>): RequestHandler =>
  (req, res, next) => {
    fn(req, res).catch(next);
  };

/** The bits of a request that audit records and services need. */
export const metaOf = (req: Request): RequestMeta => ({ ipHash: req.ipHash, requestId: req.id });
