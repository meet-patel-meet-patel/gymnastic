import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { requireAuth, requireRole } from '../../auth/middleware.js';
import type { Ctx } from '../../context.js';
import { AppError } from '../../lib/errors.js';
import { normalizeEmail } from '../../lib/normalize.js';
import { cleanText } from '../../lib/sanitize.js';
import { audit } from '../../modules/audit.js';
import type { AdminApplications } from '../../modules/applications.js';
import { visitStatusSchema, type AdminVisits } from '../../modules/visits.js';
import { fieldErrors } from '../../modules/schema.js';
import { handle, metaOf } from '../middleware.js';

const STATUSES = ['pending_verification', 'submitted', 'in_review', 'accepted', 'waitlisted', 'declined', 'withdrawn', 'expired'] as const;
const ID_RE = /^[A-Za-z0-9_-]{4,64}$/;

const listSchema = z
  .object({
    status: z.enum(STATUSES).optional(),
    kind: z.enum(['application', 'viewing']).optional(),
    email: z.string().max(254).optional(),
    reference: z.string().regex(/^(?:MEET|OSSA)-[A-Z0-9]{4}-[A-Z0-9]{4}$/).optional(), // OSSA: given out before the club was renamed
    limit: z.coerce.number().int().min(1).max(100).default(25),
    cursor: z.string().max(300).optional(),
  })
  .strict();

const visitListSchema = z
  .object({
    status: visitStatusSchema.optional(),
    day: z.iso.date().optional(),
    email: z.string().max(254).optional(),
    reference: z.string().regex(/^VISIT-[A-Z0-9]{4}-[A-Z0-9]{4}$/).optional(),
    limit: z.coerce.number().int().min(1).max(100).default(25),
    cursor: z.string().max(300).optional(),
  })
  .strict();

/** A new status, a note for the team, or both. */
const change = <T extends z.ZodType>(status: T) =>
  z
    .object({ status: status.optional(), note: z.string().max(500).transform((s) => cleanText(s, { max: 500 }) || undefined).optional() })
    .strict()
    .refine((b) => b.status || b.note, { path: ['note'], message: 'Write a note, or choose a status.' });
const visitPatchSchema = change(visitStatusSchema);
const patchSchema = change(z.enum(['in_review', 'submitted', 'accepted', 'waitlisted', 'declined', 'withdrawn']));

function parse<T extends z.ZodType>(schema: T, input: unknown): z.infer<T> {
  const r = schema.safeParse(input ?? {});
  if (!r.success) throw new AppError(422, 'validation_failed', 'Please check the request.', { details: { fields: fieldErrors(r.error) } });
  return r.data;
}

/** Staff API. Every route needs a live session; erasure and the audit trail are admin-only. Every read or change of personal data is audited. */
export function adminRoutes(ctx: Ctx, apps: AdminApplications, visits: AdminVisits): Router {
  const r = Router();
  r.use(requireAuth(ctx), requireRole('admin', 'reviewer'));
  const actor = (req: Express.Request) => ({ id: req.auth!.userId, role: req.auth!.role });
  /** Make a change, answer with the result, and record the attempt either way. */
  const audited = async (req: Request, targetType: 'application' | 'visit', targetId: string, to: string | undefined, res: Response, go: () => Promise<object>) => {
    const record = (outcome: 'ok' | 'denied') => audit(ctx, metaOf(req), `${targetType}.${to ? 'status' : 'note'}`, outcome, { actor: actor(req), targetType, targetId, ...(to && { meta: { to } }) });
    try {
      const view = await go();
      await record('ok');
      res.json(view);
    } catch (e) {
      await record('denied');
      throw e;
    }
  };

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
      const { status, note } = parse(patchSchema, req.body);
      await audited(req, 'application', id, status, res, () => apps.update(id, status, note, actor(req)));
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

  const visitId = (req: { params: Record<string, unknown> }): string => {
    const id = String(req.params.id);
    if (!ID_RE.test(id)) throw new AppError(404, 'not_found', 'No such visit request.');
    return id;
  };

  r.get(
    '/visits',
    handle(async (req, res) => {
      const q = parse(visitListSchema, req.query);
      let email: string | undefined;
      if (q.email) {
        try {
          email = normalizeEmail(q.email).canonical;
        } catch {
          res.json({ items: [] });
          return;
        }
      }
      const page = await visits.list({ ...q, email });
      await audit(ctx, metaOf(req), 'visit.list', 'ok', { actor: actor(req), meta: { count: page.items.length } });
      res.json(page);
    }),
  );

  r.get(
    '/visits/:id',
    handle(async (req, res) => {
      const id = visitId(req);
      const view = await visits.get(id);
      await audit(ctx, metaOf(req), 'visit.view', 'ok', { actor: actor(req), targetType: 'visit', targetId: id });
      res.json(view);
    }),
  );

  r.patch(
    '/visits/:id',
    handle(async (req, res) => {
      const id = visitId(req);
      const { status, note } = parse(visitPatchSchema, req.body);
      await audited(req, 'visit', id, status, res, () => visits.update(id, status, note, actor(req)));
    }),
  );

  r.delete(
    '/visits/:id',
    requireRole('admin'),
    handle(async (req, res) => {
      const id = visitId(req);
      await visits.erase(id);
      await audit(ctx, metaOf(req), 'visit.erase', 'ok', { actor: actor(req), targetType: 'visit', targetId: id });
      res.status(204).end();
    }),
  );

  /** Numbers only, no personal data, so it is not audited: the staff page asks every minute whether something is new. */
  r.get(
    '/overview',
    handle(async (_req, res) => {
      const [visits, applications] = await Promise.all([ctx.store.visits.tally(), ctx.store.applications.tally()]);
      res.json({ visits, applications });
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
