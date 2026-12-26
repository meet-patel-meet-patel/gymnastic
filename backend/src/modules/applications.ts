import { AppError, DuplicateError, badRequest, notFound } from '../lib/errors.js';
import { blindIndex, hmac, publicId, randomToken, referenceCode, safeEqual, sha256 } from '../lib/crypto.js';
import type { MailDomainStatus } from '../lib/mailDomain.js';
import { defangUrls, scanText } from '../lib/sanitize.js';
import { duplicateEmail, receivedEmail, staffEmail } from '../notify/templates.js';
import type { Ctx } from '../context.js';
import type { AppStatus, ApplicationRecord, Channel, Kind, Role } from '../store/types.js';
import type { OtpService } from './otp.js';
import type { ParsedApplication } from './schema.js';

export interface SubmitMeta {
  ip: string;
  ipHash: string;
  uaHash: string;
}

/** What the applicant's browser needs to continue. Identical in shape whether or not the details were new. */
export interface SubmitResponse {
  applicationId: string;
  reference: string;
  verificationToken: string;
  verify: { email: true; phone: boolean };
  expiresInSec: number;
  resendAfterSec: number;
}

export interface VerifyResponse {
  status: AppStatus;
  verified: { email: boolean; phone: boolean };
  remaining: Channel[];
  reference: string;
}

const CONSENT_VERSION = '2026-01';
export const ACTIVE: ReadonlySet<AppStatus> = new Set(['pending_verification', 'submitted', 'in_review', 'accepted', 'waitlisted']);

/** Every step staff take can be taken back. */
export const TRANSITIONS: Record<AppStatus, AppStatus[]> = {
  pending_verification: [],
  submitted: ['in_review', 'accepted', 'waitlisted', 'declined'],
  in_review: ['submitted', 'accepted', 'waitlisted', 'declined'],
  waitlisted: ['submitted', 'in_review', 'accepted', 'declined'],
  accepted: ['submitted', 'in_review', 'waitlisted', 'withdrawn'],
  declined: ['submitted', 'in_review', 'waitlisted'],
  withdrawn: ['accepted'],
  expired: [],
};

export function fieldError(field: string, message: string): AppError {
  return new AppError(422, 'validation_failed', 'Please check the highlighted fields.', { details: { fields: { [field]: message } } });
}

export class ApplicationService {
  private readonly mxCache = new Map<string, { status: MailDomainStatus; at: number }>();

  constructor(
    private readonly ctx: Ctx,
    private readonly otp: OtpService,
  ) {}

  private async mailDomain(domain: string): Promise<MailDomainStatus> {
    const hit = this.mxCache.get(domain);
    if (hit && Date.now() - hit.at < 3_600_000) return hit.status;
    const status = await this.ctx.checkMailDomain(domain);
    if (status !== 'unknown') this.mxCache.set(domain, { status, at: Date.now() });
    if (this.mxCache.size > 5000) this.mxCache.clear();
    return status;
  }

  /** Honeypot answer for bots: looks like success, remembers nothing. */
  fake(requiresPhone: boolean): SubmitResponse {
    return {
      applicationId: publicId('app'),
      reference: referenceCode(),
      verificationToken: randomToken(24),
      verify: { email: true, phone: requiresPhone },
      expiresInSec: this.ctx.env.OTP_TTL_SEC,
      resendAfterSec: this.ctx.env.OTP_RESEND_COOLDOWN_SEC,
    };
  }

  /** Secret a decoy hands out. Derivable from the id, so decoys need no stored record, only the code state below. */
  private decoyToken(id: string, phone: boolean): string {
    return hmac(this.ctx.keys.hmac, 'decoy', id, phone ? '1' : '0').slice(0, 32);
  }

  /**
   * The answer to "these details already belong to someone". It must be
   * indistinguishable from a real new application, including under follow-up
   * probing, so it gets real code state: attempts are counted and locked,
   * resends hit the same cooldown and hourly cap. No code is ever delivered
   * and none can ever match.
   */
  private async decoy(requiresPhone: boolean): Promise<SubmitResponse> {
    const out = this.fake(requiresPhone);
    out.verificationToken = this.decoyToken(out.applicationId, requiresPhone);
    await this.otp.issue(out.applicationId, 'email', null, '', '');
    if (requiresPhone) await this.otp.issue(out.applicationId, 'phone', null, '', '');
    return out;
  }

  /** Accept a submission. Returns the same shape for brand-new and already-known details so the form cannot be used to find out who has applied. */
  async submit(input: ParsedApplication, meta: SubmitMeta): Promise<SubmitResponse> {
    const { env, store, keys, limits, cipher } = this.ctx;
    const kind: Kind = input.intent === 'viewing' ? 'viewing' : 'application';
    const { email, name, phone } = input;
    const requiresPhone = !!phone && env.REQUIRE_PHONE_VERIFICATION;
    const emailKey = blindIndex(keys, 'email', email.canonical);
    const phoneKey = phone ? blindIndex(keys, 'phone', phone.e164) : undefined;
    const flags = [...email.flags, ...(phone?.flags ?? []), ...scanText(input.message ?? '')];

    // Rate limits first, and identical for new and known details.
    await limits.consume('submit_identity', emailKey);
    if (phoneKey) await limits.consume('submit_identity', phoneKey);
    await limits.consume('otp_dest_email', emailKey);
    if (requiresPhone && phoneKey) {
      await limits.consume('otp_dest_phone', phoneKey);
      await limits.consume('sms_ip', meta.ipHash);
      await limits.consume('sms_budget', 'all');
    }

    if (env.EMAIL_DNS_CHECK !== 'off') {
      const status = await this.mailDomain(email.domain);
      if (status === 'none') {
        if (env.EMAIL_DNS_CHECK === 'enforce') throw fieldError('email', 'That email domain does not appear to receive mail. Please check the address.');
        flags.push('mx_missing');
      }
    }

    const now = this.ctx.now();
    let existing = (await store.applications.findActiveByEmailKey(kind, emailKey)) ?? (phoneKey ? await store.applications.findActiveByPhoneKey(phoneKey) : null);
    if (existing && existing.status === 'pending_verification' && now.getTime() - existing.createdAt.getTime() > env.PENDING_TTL_HOURS * 3_600_000) {
      await store.applications.patch(existing.id, { status: 'expired', isActive: false, updatedAt: now }, 'pending_verification');
      existing = null;
    }

    // Someone who started but never confirmed (lost tab, mistyped phone) can simply start again: the
    // unconfirmed record is superseded and they get a brand new application and code. Nothing of the old
    // record is reused or returned, so a stranger typing their address learns nothing about it.
    if (existing && existing.status === 'pending_verification' && existing.emailKey === emailKey && existing.kind === kind) {
      await store.applications.patch(existing.id, { status: 'expired', isActive: false, updatedAt: now }, 'pending_verification');
      existing = null;
    }

    if (existing) {
      void this.noticeDuplicate(existing);
      return this.decoy(requiresPhone);
    }

    const similar = await store.applications.findSimilarByName(blindIndex(keys, 'name', name.exactKey), blindIndex(keys, 'namefz', name.fuzzyKey), '');
    if (similar.length) flags.push('possible_duplicate_name');

    const verificationToken = randomToken(24);
    let rec: ApplicationRecord | undefined;
    for (let tries = 0; tries < 3 && !rec; tries++) {
      const id = publicId('app');
      const candidate: ApplicationRecord = {
        id,
        reference: referenceCode(),
        kind,
        status: 'pending_verification',
        isActive: true,
        nameEnc: cipher.encrypt(name.display, `${id}:name`),
        emailEnc: cipher.encrypt(email.address, `${id}:email`),
        phoneEnc: phone ? cipher.encrypt(phone.e164, `${id}:phone`) : undefined,
        messageEnc: input.message ? cipher.encrypt(input.message, `${id}:message`) : undefined,
        emailKey,
        phoneKey,
        nameKey: blindIndex(keys, 'name', name.exactKey),
        nameFuzzyKey: blindIndex(keys, 'namefz', name.fuzzyKey),
        emailDomain: email.domain,
        tier: input.tier,
        programmes: input.programmes,
        experience: input.experience,
        verifyTokenHash: sha256(verificationToken),
        requiresPhone,
        flags,
        duplicateOf: similar.map((s) => s.id),
        consentAt: now,
        consentVersion: CONSENT_VERSION,
        ipHash: meta.ipHash,
        uaHash: meta.uaHash,
        createdAt: now,
        updatedAt: now,
      };
      try {
        await store.applications.insert(candidate);
        rec = candidate;
      } catch (e) {
        if (!(e instanceof DuplicateError)) throw e;
        if (e.field === 'email' || e.field === 'phone') return this.decoy(requiresPhone); // lost a race with an identical submission
      }
    }
    if (!rec) throw new AppError(503, 'try_again', 'Please try again in a moment.');

    await this.otp.issue(rec.id, 'email', email.address, name.first, rec.reference);
    if (requiresPhone && phone) await this.otp.issue(rec.id, 'phone', phone.e164, name.first, rec.reference);

    return {
      applicationId: rec.id,
      reference: rec.reference,
      verificationToken,
      verify: { email: true, phone: requiresPhone },
      expiresInSec: env.OTP_TTL_SEC,
      resendAfterSec: env.OTP_RESEND_COOLDOWN_SEC,
    };
  }

  /** Tell the *owner* of the existing application, never the person who just asked. */
  private async noticeDuplicate(existing: ApplicationRecord): Promise<void> {
    const { cipher, limits, mailer, env, log } = this.ctx;
    try {
      await limits.consume('dup_notice', existing.emailKey);
      const first = cipher.decrypt(existing.nameEnc, `${existing.id}:name`).split(' ')[0] ?? '';
      await mailer.send(cipher.decrypt(existing.emailEnc, `${existing.id}:email`), duplicateEmail({ site: env.SITE_NAME, firstName: first, reference: existing.reference }));
    } catch (err) {
      if (!(err instanceof AppError)) log.error({ err }, 'duplicate notice failed');
    }
  }

  /**
   * Check the applicant's secret. A wrong id, a wrong token and a finished application all give the
   * same answer (null). An id we minted as a decoy authorises as a decoy.
   */
  private async authorise(appId: string, token: string): Promise<{ kind: 'real'; app: ApplicationRecord } | { kind: 'decoy'; requiresPhone: boolean } | null> {
    const app = await this.ctx.store.applications.get(appId);
    if (app) return safeEqual(sha256(token), app.verifyTokenHash) && app.status === 'pending_verification' ? { kind: 'real', app } : null;
    for (const phone of [false, true]) if (safeEqual(token, this.decoyToken(appId, phone))) return { kind: 'decoy', requiresPhone: phone };
    safeEqual(sha256(token), sha256('no-such-application')); // keep the unknown-id path doing comparable work
    return null;
  }

  async verify(appId: string, channel: Channel, code: string, token: string, meta: { ipHash: string }): Promise<VerifyResponse> {
    const { limits, store } = this.ctx;
    await limits.consume('verify_ip', meta.ipHash);
    const who = await this.authorise(appId, token);
    const hasChannel = who && (channel === 'email' || (who.kind === 'real' ? who.app.requiresPhone : who.requiresPhone));
    if (!who || !hasChannel) {
      this.otp.fakeCheck(code);
      throw badRequest('invalid_code', 'That code is not right. Check it and try again.');
    }
    await limits.consume('verify_app', appId);

    const result = await this.otp.check(appId, channel, code);
    if (result === 'locked') throw new AppError(429, 'too_many_attempts', 'Too many wrong codes. Ask for a new code.');
    if (result === 'expired') throw badRequest('code_expired', 'That code has expired. Ask for a new one.');
    if (result !== 'ok' || who.kind === 'decoy') throw badRequest('invalid_code', 'That code is not right. Check it and try again.');

    const app = who.app;
    const now = this.ctx.now();
    const stamp = channel === 'email' ? { emailVerifiedAt: now } : { phoneVerifiedAt: now };
    const after = (await store.applications.patch(app.id, { ...stamp, updatedAt: now }, 'pending_verification')) ?? app;
    const emailDone = !!after.emailVerifiedAt;
    const phoneDone = !after.requiresPhone || !!after.phoneVerifiedAt;
    if (emailDone && phoneDone) {
      // Compare-and-set: only one of two racing verifications performs the hand-over.
      const submitted = await store.applications.patch(app.id, { status: 'submitted', submittedAt: now, updatedAt: now }, 'pending_verification');
      if (submitted) void this.afterSubmitted(submitted);
      return { status: 'submitted', verified: { email: true, phone: after.requiresPhone }, remaining: [], reference: app.reference };
    }
    return {
      status: 'pending_verification',
      verified: { email: emailDone, phone: !!after.phoneVerifiedAt },
      remaining: [...(emailDone ? [] : (['email'] as const)), ...(phoneDone ? [] : (['phone'] as const))],
      reference: app.reference,
    };
  }

  async resend(appId: string, channel: Channel, token: string, meta: { ipHash: string }): Promise<{ resendAfterSec: number }> {
    const { limits, cipher, env } = this.ctx;
    await limits.consume('verify_ip', meta.ipHash);
    const who = await this.authorise(appId, token);
    const done = who?.kind === 'real' && (channel === 'email' ? who.app.emailVerifiedAt : who.app.phoneVerifiedAt);
    const hasChannel = who && (channel === 'email' || (who.kind === 'real' ? who.app.requiresPhone : who.requiresPhone));
    if (!who || !hasChannel || done) throw badRequest('cannot_resend', 'We cannot send another code for this request.');
    await limits.consume('otp_app', appId);

    if (who.kind === 'decoy') {
      await this.otp.issue(appId, channel, null, '', ''); // same cooldown and hourly cap as a real one, nothing sent
      return { resendAfterSec: env.OTP_RESEND_COOLDOWN_SEC };
    }
    const app = who.app;
    const first = cipher.decrypt(app.nameEnc, `${app.id}:name`).split(' ')[0] ?? '';
    if (channel === 'email') {
      await limits.consume('otp_dest_email', app.emailKey);
      await this.otp.issue(app.id, 'email', cipher.decrypt(app.emailEnc, `${app.id}:email`), first, app.reference);
    } else {
      if (app.phoneKey) await limits.consume('otp_dest_phone', app.phoneKey);
      await limits.consume('sms_ip', meta.ipHash);
      await limits.consume('sms_budget', 'all');
      await this.otp.issue(app.id, 'phone', cipherPhone(this.ctx, app), first, app.reference);
    }
    return { resendAfterSec: env.OTP_RESEND_COOLDOWN_SEC };
  }

  private async afterSubmitted(app: ApplicationRecord): Promise<void> {
    const { cipher, mailer, env, log } = this.ctx;
    try {
      const first = cipher.decrypt(app.nameEnc, `${app.id}:name`).split(' ')[0] ?? '';
      await mailer.send(cipher.decrypt(app.emailEnc, `${app.id}:email`), receivedEmail({ site: env.SITE_NAME, firstName: first, reference: app.reference, kind: app.kind }));
      if (env.STAFF_NOTIFY_EMAIL) await mailer.send(env.STAFF_NOTIFY_EMAIL, staffEmail({ site: env.SITE_NAME, reference: app.reference, kind: app.kind, flags: app.flags }));
    } catch (err) {
      log.error({ err }, 'post-submission email failed');
    }
  }

  /** Housekeeping: free up the email/phone of applications nobody confirmed. */
  async expireStale(): Promise<number> {
    const now = this.ctx.now();
    return this.ctx.store.applications.expirePending(new Date(now.getTime() - this.ctx.env.PENDING_TTL_HOURS * 3_600_000), now);
  }
}

function cipherPhone(ctx: Ctx, app: ApplicationRecord): string {
  if (!app.phoneEnc) throw new AppError(500, 'internal', 'Internal error.');
  return ctx.cipher.decrypt(app.phoneEnc, `${app.id}:phone`);
}

/* ------------------------------------------------------------- staff side */

export interface AdminApplicationView {
  id: string;
  reference: string;
  kind: Kind;
  status: AppStatus;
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
  emailVerifiedAt?: string;
  phoneVerifiedAt?: string;
  createdAt: string;
  submittedAt?: string;
  reviewedAt?: string;
  reviewedBy?: string;
}

/** Decrypt for staff. Free text is defanged so a link in it cannot be clicked by accident. */
export function adminView(ctx: Ctx, a: ApplicationRecord): AdminApplicationView {
  const dec = (blob: string | undefined, field: string): string | undefined => (blob ? ctx.cipher.decrypt(blob, `${a.id}:${field}`) : undefined);
  const message = dec(a.messageEnc, 'message');
  const notes = dec(a.notesEnc, 'notes');
  return {
    id: a.id,
    reference: a.reference,
    kind: a.kind,
    status: a.status,
    name: a.nameEnc ? (dec(a.nameEnc, 'name') ?? '') : '[erased]',
    email: a.emailEnc ? (dec(a.emailEnc, 'email') ?? '') : '[erased]',
    phone: dec(a.phoneEnc, 'phone'),
    message: message ? defangUrls(message) : undefined,
    notes: notes ? defangUrls(notes) : undefined,
    tier: a.tier,
    programmes: a.programmes,
    experience: a.experience,
    flags: a.flags,
    possibleDuplicates: a.duplicateOf,
    emailVerifiedAt: a.emailVerifiedAt?.toISOString(),
    phoneVerifiedAt: a.phoneVerifiedAt?.toISOString(),
    createdAt: a.createdAt.toISOString(),
    submittedAt: a.submittedAt?.toISOString(),
    reviewedAt: a.reviewedAt?.toISOString(),
    reviewedBy: a.reviewedBy,
  };
}

export class AdminApplications {
  constructor(private readonly ctx: Ctx) {}

  async list(q: { status?: AppStatus; kind?: Kind; email?: string; reference?: string; limit: number; cursor?: string }) {
    const emailKey = q.email ? blindIndex(this.ctx.keys, 'email', q.email) : undefined;
    const page = await this.ctx.store.applications.list({ status: q.status, kind: q.kind, emailKey, reference: q.reference, limit: q.limit, cursor: q.cursor });
    return { items: page.items.map((a) => adminView(this.ctx, a)), nextCursor: page.nextCursor };
  }

  async get(id: string) {
    const a = await this.ctx.store.applications.get(id);
    if (!a) throw notFound('No such application.');
    return adminView(this.ctx, a);
  }

  /** A new status, a note for the team, or both. */
  async update(id: string, status: AppStatus | undefined, note: string | undefined, actor: { id: string; role: Role }) {
    const { store, cipher } = this.ctx;
    const a = await store.applications.get(id);
    if (!a) throw notFound('No such application.');
    if (status && !TRANSITIONS[a.status].includes(status)) throw new AppError(409, 'bad_transition', `An application that is ${a.status.replace('_', ' ')} cannot become ${status.replace('_', ' ')}.`);
    const now = this.ctx.now();
    const patch: Partial<ApplicationRecord> = { ...(status && { status, isActive: ACTIVE.has(status), reviewedAt: now, reviewedBy: actor.id }), updatedAt: now };
    if (note) {
      const prior = a.notesEnc ? cipher.decrypt(a.notesEnc, `${a.id}:notes`) + '\n' : '';
      patch.notesEnc = cipher.encrypt(`${prior}${now.toISOString().slice(0, 10)}: ${note}`.slice(-4000), `${a.id}:notes`);
    }
    const updated = await store.applications.patch(id, patch, a.status).catch((e: unknown) => {
      // One person holds one place: a declined application cannot come back next to a newer one.
      throw e instanceof DuplicateError ? new AppError(409, 'applied_again', 'This person has applied again since. Work with the newer application.') : e;
    });
    if (!updated) throw new AppError(409, 'changed_meanwhile', 'Someone else changed this application. Reload and try again.');
    return adminView(this.ctx, updated);
  }

  async erase(id: string): Promise<void> {
    if (!(await this.ctx.store.applications.anonymise(id, this.ctx.now()))) throw notFound('No such application.');
  }
}

