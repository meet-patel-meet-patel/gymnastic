import { Router, type Request } from 'express';
import type { Ctx } from '../../context.js';
import { AppError, badRequest } from '../../lib/errors.js';
import { sha256 } from '../../lib/crypto.js';
import type { ApplicationService } from '../../modules/applications.js';
import type { VisitService } from '../../modules/visits.js';
import { applicationSchema, fieldErrors, resendSchema, verifySchema, visitSchema } from '../../modules/schema.js';
import { checkFormToken, issueFormToken } from '../../security/formToken.js';
import { handle, limitBy, throttle } from '../middleware.js';
import { runIdempotent } from '../idempotency.js';

const ID_RE = /^[A-Za-z0-9_-]{4,64}$/;

/**
 * Is the ticket genuine and the right age? Checked before anything is counted
 * against the hourly limit: a page that was a moment early, or left open too
 * long, should not cost the visitor one of their attempts. Returns its nonce.
 */
function checkTicket(ctx: Ctx, req: Request): string {
  const ticket = checkFormToken(ctx.keys, req.get('x-form-token'), ctx.now(), { minAgeMs: ctx.env.MIN_FORM_AGE_MS, maxAgeMs: ctx.env.FORM_TOKEN_MAX_AGE_MS });
  if (ticket.ok) return ticket.nonce;
  if (ticket.reason === 'too_fast') throw new AppError(429, 'too_fast', 'Please take a moment to check your details, then send again.', { retryAfterSec: 3 });
  throw new AppError(400, ticket.reason === 'expired' ? 'form_expired' : 'form_invalid', 'This form needs refreshing. Reload the page and try again.');
}

/** Is this a person who opened the form? Spends the ticket (once only) and checks the CAPTCHA. */
async function admitForm(ctx: Ctx, req: Request, nonce: string, captchaToken: string | undefined): Promise<void> {
  // A ticket is good for one successful submission.
  const fresh = await ctx.store.idempotency.claim(`ft:${sha256(nonce)}`, ctx.now(), ctx.env.FORM_TOKEN_MAX_AGE_MS);
  if (!fresh) throw new AppError(400, 'form_used', 'This form was already sent. Reload the page to send another.');

  if (!(await ctx.verifyCaptcha(captchaToken, req.ip ?? ''))) throw new AppError(400, 'captcha_failed', 'We could not confirm you are a person. Please try again.');
}

/** The website's forms: get a ticket, apply and confirm the codes, or ask for a visit. */
export function publicRoutes(ctx: Ctx, applications: ApplicationService, visits: VisitService): Router {
  const r = Router();
  const parseApplication = applicationSchema(ctx.env);
  const parseVisit = visitSchema(ctx.env);

  r.get(
    '/forms/token',
    limitBy(ctx, 'form_token'),
    handle(async (_req, res) => {
      res.json({ token: issueFormToken(ctx.keys, ctx.now()), minAgeMs: ctx.env.MIN_FORM_AGE_MS });
    }),
  );

  r.post(
    '/applications',
    throttle(ctx, 'submit'),
    handle(async (req, res) => {
      const parsed = parseApplication.safeParse(req.body ?? {});
      if (!parsed.success) throw new AppError(422, 'validation_failed', 'Please check the highlighted fields.', { details: { fields: fieldErrors(parsed.error) } });
      const input = parsed.data;

      // Honeypot: a field no person can see. Bots fill it; they get a convincing "success" and nothing is stored.
      if (input.website && input.website.trim() !== '') {
        res.status(202).json(applications.fake(!!input.phone && ctx.env.REQUIRE_PHONE_VERIFICATION));
        return;
      }

      const outcome = await runIdempotent(ctx, req, 'apply', req.body ?? {}, async () => {
        await ctx.limits.consume('submit_burst', req.ipHash); // debounce: one fresh submission per 2 s per client
        const nonce = checkTicket(ctx, req);
        await ctx.limits.consume('submit_ip', req.ipHash);
        await admitForm(ctx, req, nonce, input.captchaToken);

        const body = await applications.submit(input, { ip: req.ip ?? '', ipHash: req.ipHash, uaHash: req.uaHash });
        return { status: 202, body };
      });
      if (outcome.replayed) res.setHeader('Idempotent-Replay', 'true');
      res.status(outcome.status).json(outcome.body);
    }),
  );

  r.post(
    '/applications/:id/verify',
    throttle(ctx, 'verify'),
    handle(async (req, res) => {
      const parsed = verifySchema.safeParse(req.body ?? {});
      if (!parsed.success) throw new AppError(422, 'validation_failed', 'Enter the six-digit code.', { details: { fields: fieldErrors(parsed.error) } });
      const id = String(req.params.id);
      if (!ID_RE.test(id)) throw badRequest('invalid_code', 'That code is not right. Check it and try again.');
      res.json(await applications.verify(id, parsed.data.channel, parsed.data.code, parsed.data.verificationToken, { ipHash: req.ipHash }));
    }),
  );

  r.post(
    '/applications/:id/resend',
    throttle(ctx, 'verify'),
    handle(async (req, res) => {
      const parsed = resendSchema.safeParse(req.body ?? {});
      if (!parsed.success) throw new AppError(422, 'validation_failed', 'Something is missing from that request.', { details: { fields: fieldErrors(parsed.error) } });
      const id = String(req.params.id);
      if (!ID_RE.test(id)) throw badRequest('cannot_resend', 'We cannot send another code for this request.');
      res.status(202).json(await applications.resend(id, parsed.data.channel, parsed.data.verificationToken, { ipHash: req.ipHash }));
    }),
  );

  r.post(
    '/visits',
    throttle(ctx, 'submit'),
    handle(async (req, res) => {
      const parsed = parseVisit.safeParse(req.body ?? {});
      if (!parsed.success) throw new AppError(422, 'validation_failed', 'Please check the highlighted fields.', { details: { fields: fieldErrors(parsed.error) } });
      const input = parsed.data;
      if (input.website && input.website.trim() !== '') {
        res.status(202).json(visits.fake());
        return;
      }
      const outcome = await runIdempotent(ctx, req, 'visit', req.body ?? {}, async () => {
        await ctx.limits.consume('submit_burst', req.ipHash);
        const nonce = checkTicket(ctx, req);
        await ctx.limits.consume('visit_ip', req.ipHash);
        await admitForm(ctx, req, nonce, input.captchaToken);
        const body = await visits.submit(input, { ip: req.ip ?? '', ipHash: req.ipHash, uaHash: req.uaHash });
        return { status: 202, body };
      });
      if (outcome.replayed) res.setHeader('Idempotent-Replay', 'true');
      res.status(outcome.status).json(outcome.body);
    }),
  );

  return r;
}
