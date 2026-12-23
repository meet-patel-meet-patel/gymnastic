import cookieParser from 'cookie-parser';
import express, { type Express } from 'express';
import { AuthService } from './auth/service.js';
import type { Ctx } from './context.js';
import { AdminApplications, ApplicationService } from './modules/applications.js';
import { OtpService } from './modules/otp.js';
import { AdminVisits, VisitService } from './modules/visits.js';
import './http/augment.js';
import { errorHandler, notFoundHandler } from './http/errors.js';
import { accessLog, corsPolicy, globalLimit, jsonOnly, noStore, originGuard, rejectDangerousKeys, requestContext, securityHeaders } from './http/middleware.js';
import { adminRoutes } from './http/routes/admin.js';
import { authRoutes } from './http/routes/auth.js';
import { publicRoutes } from './http/routes/public.js';

export interface Services {
  otp: OtpService;
  applications: ApplicationService;
  adminApplications: AdminApplications;
  visits: VisitService;
  adminVisits: AdminVisits;
  auth: AuthService;
}

export function buildServices(ctx: Ctx): Services {
  const otp = new OtpService(ctx);
  return { otp, applications: new ApplicationService(ctx, otp), adminApplications: new AdminApplications(ctx), visits: new VisitService(ctx), adminVisits: new AdminVisits(ctx), auth: new AuthService(ctx) };
}

/**
 * Order matters and is the security posture in miniature:
 * identify the request → log → headers → CORS → no-store → health (cheap, unlimited)
 * → global rate limit → origin check → body size/type/shape → routes → errors.
 */
export function createApp(ctx: Ctx, services: Services = buildServices(ctx)): Express {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', ctx.env.TRUST_PROXY); // a count of proxies, never `true`
  app.set('query parser', 'simple'); // no nested objects from ?a[b]=c
  app.set('etag', false);

  app.use(requestContext(ctx));
  app.use(accessLog(ctx));
  app.use(securityHeaders(ctx));
  app.use(corsPolicy(ctx));
  app.use(noStore);

  app.get('/healthz', (_req, res) => void res.json({ status: 'ok' }));
  app.get('/readyz', async (_req, res) => {
    try {
      await ctx.store.ping();
      res.json({ status: 'ready' });
    } catch (err) {
      ctx.log.error({ err }, 'readiness check failed');
      res.status(503).json({ status: 'unavailable' });
    }
  });

  app.use(globalLimit(ctx));
  app.use(originGuard(ctx));
  app.use(jsonOnly);
  app.use(express.json({ limit: '16kb', strict: true, type: 'application/json' }));
  app.use(cookieParser());
  app.use(rejectDangerousKeys);

  app.use('/api/v1', publicRoutes(ctx, services.applications, services.visits));
  app.use('/api/v1/auth', authRoutes(ctx, services.auth));
  app.use('/api/v1/admin', adminRoutes(ctx, services.adminApplications, services.adminVisits));

  app.use(notFoundHandler);
  app.use(errorHandler(ctx));
  return app;
}
