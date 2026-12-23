import { z } from 'zod';
import type { Env } from '../config/env.js';
import { normalizeEmail, normalizeName, normalizePhone, ValueError, type NormalEmail, type NormalName, type NormalPhone } from '../lib/normalize.js';
import { cleanText } from '../lib/sanitize.js';

export const TIERS = ['entree', 'residence', 'patron'] as const;
export const PROGRAMMES = ['robur', 'cursus', 'anima', 'quies'] as const;
export const EXPERIENCE = ['new', 'steady', 'seasoned'] as const;

/** Run a normaliser inside zod so its message becomes a per-field error. */
function via<I, O>(fn: (v: I) => O) {
  return (value: I, ctx: z.RefinementCtx): O => {
    try {
      return fn(value);
    } catch (e) {
      if (e instanceof ValueError) {
        ctx.addIssue({ code: 'custom', message: e.message });
        return z.NEVER;
      }
      throw e;
    }
  };
}

export interface ParsedApplication {
  intent: 'apply' | 'viewing';
  name: NormalName;
  email: NormalEmail;
  phone?: NormalPhone;
  tier?: (typeof TIERS)[number];
  programmes: Array<(typeof PROGRAMMES)[number]>;
  experience?: (typeof EXPERIENCE)[number];
  message?: string;
  consent: true;
  website?: string;
  captchaToken?: string;
}

/**
 * The only shape the application endpoint accepts. `.strict()` rejects unknown
 * fields (no mass-assignment), every string has a length cap, and the values
 * that matter are normalised and validated rather than trusted.
 */
export function applicationSchema(env: Pick<Env, 'DEFAULT_PHONE_REGION' | 'ALLOWED_PHONE_REGIONS'>) {
  return z
    .object({
      intent: z.enum(['apply', 'viewing']),
      name: z.string().min(1).max(200).transform(via(normalizeName)),
      email: z.string().min(1).max(320).transform(via(normalizeEmail)),
      phone: z
        .string()
        .max(40)
        .optional()
        .transform(via((v: string | undefined) => (v && v.trim() ? normalizePhone(v, { defaultRegion: env.DEFAULT_PHONE_REGION, allowedRegions: env.ALLOWED_PHONE_REGIONS }) : undefined))),
      tier: z.enum(['', ...TIERS]).optional(),
      programmes: z.array(z.enum(PROGRAMMES)).max(PROGRAMMES.length).default([]),
      experience: z.enum(['', ...EXPERIENCE]).optional(),
      message: z
        .string()
        .max(1000)
        .optional()
        .transform((v) => (v ? cleanText(v, { max: 1000, multiline: true }) || undefined : undefined)),
      consent: z.literal(true, { error: 'We need your agreement to contact you about this request.' }),
      website: z.string().max(200).optional(),
      captchaToken: z.string().max(4096).optional(),
    })
    .strict()
    .superRefine((v, ctx) => {
      if (v.intent === 'apply' && !v.tier) ctx.addIssue({ code: 'custom', path: ['tier'], message: 'Choose the membership you would like to apply for.' });
    })
    .transform((v): ParsedApplication => ({
      intent: v.intent,
      name: v.name,
      email: v.email,
      phone: v.intent === 'apply' ? v.phone : undefined,
      tier: v.intent === 'apply' && v.tier ? (v.tier as ParsedApplication['tier']) : undefined,
      programmes: [...new Set(v.programmes)],
      experience: v.experience ? (v.experience as ParsedApplication['experience']) : undefined,
      message: v.message,
      consent: true,
      website: v.website,
      captchaToken: v.captchaToken,
    }));
}

export const VISIT_TIMES = ['morning', 'midday', 'evening'] as const;
export const VISIT_INTERESTS = ['strength', 'conditioning', 'recovery'] as const;
export const VISIT_MEMBERSHIPS = ['club', 'performance', 'private'] as const;

export interface ParsedVisit {
  name: NormalName;
  email: NormalEmail;
  phone?: NormalPhone;
  day: string;
  time: (typeof VISIT_TIMES)[number];
  interests: Array<(typeof VISIT_INTERESTS)[number]>;
  membership?: (typeof VISIT_MEMBERSHIPS)[number];
  note?: string;
  website?: string;
  captchaToken?: string;
}

/** The "book a visit" form. Same rules as applications: strict, capped and normalised. The booking window is checked by the service, which has the clock. */
export function visitSchema(env: Pick<Env, 'DEFAULT_PHONE_REGION' | 'ALLOWED_PHONE_REGIONS'>) {
  return z
    .object({
      name: z.string().min(1, 'Enter your name.').max(200).transform(via(normalizeName)),
      email: z.string().min(1, 'Enter your email address.').max(320).transform(via(normalizeEmail)),
      phone: z
        .string()
        .max(40)
        .optional()
        .transform(via((v: string | undefined) => (v && v.trim() ? normalizePhone(v, { defaultRegion: env.DEFAULT_PHONE_REGION, allowedRegions: env.ALLOWED_PHONE_REGIONS }) : undefined))),
      day: z.iso.date('Choose a day for your visit.').refine((d) => new Date(d).getUTCDay() !== 0, 'Sundays are for members. Choose another day.'),
      time: z.enum(VISIT_TIMES, { error: 'Choose a time of day.' }),
      interests: z.array(z.enum(VISIT_INTERESTS)).max(VISIT_INTERESTS.length).default([]),
      membership: z.enum(['', ...VISIT_MEMBERSHIPS]).optional(),
      note: z
        .string()
        .max(500)
        .optional()
        .transform((v) => (v ? cleanText(v, { max: 500, multiline: true }) || undefined : undefined)),
      website: z.string().max(200).optional(),
      captchaToken: z.string().max(4096).optional(),
    })
    .strict()
    .transform((v): ParsedVisit => ({ ...v, interests: [...new Set(v.interests)], membership: v.membership || undefined }));
}

export const verifySchema = z
  .object({
    channel: z.enum(['email', 'phone']),
    code: z.string().regex(/^\d{6}$/, 'The code is six digits.'),
    verificationToken: z.string().min(16).max(128),
  })
  .strict();

export const resendSchema = z.object({ channel: z.enum(['email', 'phone']), verificationToken: z.string().min(16).max(128) }).strict();

/** Flatten zod issues into `{ field: message }` for the client. */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.length ? issue.path.join('.') : '_';
    if (!(key in out)) out[key] = issue.code === 'unrecognized_keys' ? 'This field is not accepted.' : issue.message;
  }
  return out;
}
