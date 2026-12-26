import { z } from 'zod';
import type { Ctx } from '../context.js';
import { blindIndex, publicId, referenceCode } from '../lib/crypto.js';
import { AppError, DuplicateError, notFound } from '../lib/errors.js';
import { defangUrls, scanText } from '../lib/sanitize.js';
import { staffEmail } from '../notify/templates.js';
import type { Role, VisitRecord, VisitStatus } from '../store/types.js';
import { fieldError, type SubmitMeta } from './applications.js';
import type { ParsedVisit } from './schema.js';

/** The site offers tomorrow plus 13 days. */
const WINDOW_DAYS = 14;
const DAY_MS = 86_400_000;

export interface VisitResponse {
  status: 'received';
  reference: string;
}

/** Every step can be taken back: a wrong tap at the front desk must not be final. */
export const VISIT_TRANSITIONS: Record<VisitStatus, VisitStatus[]> = {
  requested: ['confirmed', 'declined', 'cancelled'],
  confirmed: ['requested', 'completed', 'cancelled'],
  declined: ['requested'],
  completed: ['confirmed'],
  cancelled: ['requested', 'confirmed'],
};

/**
 * "Tomorrow" depends on where the visitor is, and we only know UTC. Their date
 * can be a day either side of ours, so the window is widened by that much.
 */
export function dayInWindow(day: string, now: Date): boolean {
  const today = Date.parse(now.toISOString().slice(0, 10));
  const offset = (Date.parse(day) - today) / DAY_MS;
  return offset >= 0 && offset <= WINDOW_DAYS + 1;
}

/**
 * Visit requests. The email address is not verified, so nothing is ever sent to
 * it from here (the form must not become a way to mail strangers): staff
 * confirm in person.
 */
export class VisitService {
  constructor(private readonly ctx: Ctx) {}

  /** Honeypot answer for bots: looks like success, stores nothing. */
  fake(): VisitResponse {
    return { status: 'received', reference: referenceCode('VISIT') };
  }

  async submit(input: ParsedVisit, meta: SubmitMeta): Promise<VisitResponse> {
    const { env, store, keys, limits, cipher } = this.ctx;
    const { name, email, phone } = input;
    const now = this.ctx.now();
    if (!dayInWindow(input.day, now)) throw fieldError('day', 'Choose a day in the next two weeks.');

    const emailKey = blindIndex(keys, 'email', email.canonical);
    await limits.consume('visit_identity', emailKey);

    const flags = [...email.flags, ...(phone?.flags ?? []), ...scanText(input.note ?? '')];
    if (env.EMAIL_DNS_CHECK !== 'off' && (await this.ctx.checkMailDomain(email.domain)) === 'none') {
      if (env.EMAIL_DNS_CHECK === 'enforce') throw fieldError('email', 'That email domain does not appear to receive mail. Please check the address.');
      flags.push('mx_missing');
    }

    for (let tries = 0; tries < 3; tries++) {
      const id = publicId('vis');
      const rec: VisitRecord = {
        id,
        reference: referenceCode('VISIT'),
        status: 'requested',
        nameEnc: cipher.encrypt(name.display, `${id}:name`),
        emailEnc: cipher.encrypt(email.address, `${id}:email`),
        phoneEnc: phone ? cipher.encrypt(phone.e164, `${id}:phone`) : undefined,
        noteEnc: input.note ? cipher.encrypt(input.note, `${id}:note`) : undefined,
        emailKey,
        day: input.day,
        time: input.time,
        interests: input.interests,
        membership: input.membership,
        flags,
        ipHash: meta.ipHash,
        uaHash: meta.uaHash,
        createdAt: now,
        updatedAt: now,
      };
      try {
        await store.visits.insert(rec);
      } catch (e) {
        if (e instanceof DuplicateError) continue; // reference collision: draw again
        throw e;
      }
      void this.notifyStaff(rec);
      return { status: 'received', reference: rec.reference };
    }
    throw new AppError(503, 'try_again', 'Please try again in a moment.');
  }

  private async notifyStaff(v: VisitRecord): Promise<void> {
    const { env, mailer, log } = this.ctx;
    if (!env.STAFF_NOTIFY_EMAIL) return;
    try {
      await mailer.send(env.STAFF_NOTIFY_EMAIL, staffEmail({ site: env.SITE_NAME, reference: v.reference, kind: 'visit request', flags: v.flags }));
    } catch (err) {
      log.error({ err }, 'visit staff alert failed');
    }
  }
}

/* ------------------------------------------------------------- staff side */

export interface AdminVisitView {
  id: string;
  reference: string;
  status: VisitStatus;
  name: string;
  email: string;
  phone?: string;
  day: string;
  time: string;
  interests: string[];
  membership?: string;
  note?: string;
  notes?: string;
  flags: string[];
  createdAt: string;
  reviewedAt?: string;
  reviewedBy?: string;
}

/** Decrypt for staff. Free text is defanged so a link in it cannot be clicked by accident. */
function visitView(ctx: Ctx, v: VisitRecord): AdminVisitView {
  const dec = (blob: string | undefined, field: string) => (blob ? ctx.cipher.decrypt(blob, `${v.id}:${field}`) : undefined);
  const note = dec(v.noteEnc, 'note');
  const notes = dec(v.notesEnc, 'notes');
  return {
    id: v.id,
    reference: v.reference,
    status: v.status,
    name: dec(v.nameEnc, 'name') ?? '[erased]',
    email: dec(v.emailEnc, 'email') ?? '[erased]',
    phone: dec(v.phoneEnc, 'phone'),
    day: v.day,
    time: v.time,
    interests: v.interests,
    membership: v.membership,
    note: note ? defangUrls(note) : undefined,
    notes: notes ? defangUrls(notes) : undefined,
    flags: v.flags,
    createdAt: v.createdAt.toISOString(),
    reviewedAt: v.reviewedAt?.toISOString(),
    reviewedBy: v.reviewedBy,
  };
}

export class AdminVisits {
  constructor(private readonly ctx: Ctx) {}

  async list(q: { status?: VisitStatus; day?: string; email?: string; reference?: string; limit: number; cursor?: string }) {
    const { email, ...rest } = q;
    const emailKey = email ? blindIndex(this.ctx.keys, 'email', email) : undefined;
    const page = await this.ctx.store.visits.list({ ...rest, emailKey });
    return { items: page.items.map((v) => visitView(this.ctx, v)), nextCursor: page.nextCursor };
  }

  async get(id: string) {
    const v = await this.ctx.store.visits.get(id);
    if (!v) throw notFound('No such visit request.');
    return visitView(this.ctx, v);
  }

  /** A new status, a note for the team, or both. */
  async update(id: string, status: VisitStatus | undefined, note: string | undefined, actor: { id: string; role: Role }) {
    const { store, cipher } = this.ctx;
    const v = await store.visits.get(id);
    if (!v) throw notFound('No such visit request.');
    if (status && !VISIT_TRANSITIONS[v.status].includes(status)) throw new AppError(409, 'bad_transition', `A visit that is ${v.status} cannot become ${status}.`);
    const now = this.ctx.now();
    const patch: Partial<VisitRecord> = { ...(status && { status, reviewedAt: now, reviewedBy: actor.id }), updatedAt: now };
    if (note) {
      const prior = v.notesEnc ? cipher.decrypt(v.notesEnc, `${id}:notes`) + '\n' : '';
      patch.notesEnc = cipher.encrypt(`${prior}${now.toISOString().slice(0, 10)}: ${note}`.slice(-4000), `${id}:notes`);
    }
    const updated = await store.visits.patch(id, patch, v.status);
    if (!updated) throw new AppError(409, 'changed_meanwhile', 'Someone else changed this visit. Reload and try again.');
    return visitView(this.ctx, updated);
  }

  async erase(id: string): Promise<void> {
    if (!(await this.ctx.store.visits.anonymise(id, this.ctx.now()))) throw notFound('No such visit request.');
  }
}

export const visitStatusSchema = z.enum(['requested', 'confirmed', 'declined', 'completed', 'cancelled']);
