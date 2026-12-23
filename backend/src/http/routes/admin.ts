import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requireRole } from '../../auth/middleware.js';
import type { Ctx } from '../../context.js';
import { AppError } from '../../lib/errors.js';
import { normalizeEmail } from '../../lib/normalize.js';
import { cleanText } from '../../lib/sanitize.js';
import { audit } from '../../modules/audit.js';
import type { AdminApplications } from '../../modules/applications.js';
import { fieldErrors } from '../../modules/schema.js';
import { handle, metaOf } from '../middleware.js';

const STATUSES = ['pending_verification', 'submitted', 'in_review', 'accepted', 'waitlisted', 'declined', 'withdrawn', 'expired'] as const;
const ID_RE = /^[A-Za-z0-9_-]{4,64}$/;

const listSchema = z
  .object({
    status: z.enum(STATUSES).optional(),
    kind: z.enum(['application', 'viewing']).optional(),
    email: z.string().max(254).optional(),
    reference: z.string().regex(/^OSSA-[A-Z0-9]{4}-[A-Z0-9]{4}$/).optional(),
    limit: z.coerce.number().int().min(1).max(100).default(25),
    cursor: z.string().max(300).optional(),
  })
  .strict();

const patchSchema = z.object({ status: z.enum(['in_review', 'submitted', 'accepted', 'waitlisted', 'declined', 'withdrawn']), note: z.string().max(500).optional() }).strict();

function parse<T extends z.ZodType>(schema: T, input: unknown): z.infer<T> {
  const r = schema.safeParse(input ?? {});
  if (!r.success) throw new AppError(422, 'validation_failed', 'Please check the request.', { details: { fields: fieldErrors(r.error) } });
  return r.data;
}

/** Staff API. Every route needs a live session; erasure and the audit trail are admin-only. Every read or change of personal data is audited. */
export function adminRoutes(ctx: Ctx, apps: AdminApplications): Router {
  const r = Router();
  r.use(requireAuth(ctx), requireRole('admin', 'reviewer'));
  const actor = (req: Express.Request) => ({ id: req.auth!.userId, role: req.auth!.role });

  r.get(
    '/applications',
    handle(async (req, res) => {
      const q = parse(listSchema, req.query);
      let email: string | undefined;
      if (q.email) {
        try {
          email = normalizeEmail(q.email).canonical;
        } catch {
          res.json({ items: [] });
          return;
        }
      }
      const page = await apps.list({ ...q, email });
      await audit(ctx, metaOf(req), 'application.list', 'ok', { actor: actor(req), meta: { count: page.items.length } });
      res.json(page);
    }),
  );

  r.get(
    '/applications/:id',
    handle(async (req, res) => {
      const id = String(req.params.id);
      if (!ID_RE.test(id)) throw new AppError(404, 'not_found', 'No such application.');
      const view = await apps.get(id);
      await audit(ctx, metaOf(req), 'application.view', 'ok', { actor: actor(req), targetType: 'application', targetId: id });
      res.json(view);
    }),
  );

  r.patch(
    '/applications/:id',
    handle(async (req, res) => {
      const id = String(req.params.id);
      if (!ID_RE.test(id)) throw new AppError(404, 'not_found', 'No such application.');
      const body = parse(patchSchema, req.body);
      const note = body.note ? cleanText(body.note, { max: 500 }) || undefined : undefined;
      try {
        const view = await apps.setStatus(id, body.status, note, actor(req));
        await audit(ctx, metaOf(req), 'application.status', 'ok', { actor: actor(req), targetType: 'application', targetId: id, meta: { to: body.status } });
        res.json(view);
      } catch (e) {
        await audit(ctx, metaOf(req), 'application.status', 'denied', { actor: actor(req), targetType: 'application', targetId: id, meta: { to: body.status } });
        throw e;
      }
    }),
  );

  r.delete(
    '/applications/:id',
    requireRole('admin'),
    handle(async (req, res) => {
      const id = String(req.params.id);
      if (!ID_RE.test(id)) throw new AppError(404, 'not_found', 'No such application.');
      await apps.erase(id);
      await audit(ctx, metaOf(req), 'application.erase', 'ok', { actor: actor(req), targetType: 'application', targetId: id });
      res.status(204).end();
    }),
  );

  r.get(
    '/audit',
    requireRole('admin'),
    handle(async (req, res) => {
      const q = parse(z.object({ limit: z.coerce.number().int().min(1).max(200).default(50), cursor: z.string().max(300).optional(), action: z.string().max(60).regex(/^[a-z_.]+$/).optional() }).strict(), req.query);
      res.json(await ctx.store.audit.list(q));
    }),
  );

  return r;
}
