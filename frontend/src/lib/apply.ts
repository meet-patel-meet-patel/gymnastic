import { site } from '@/content/site';
import { api, errorText, onceEach } from '@/lib/api';
import { OssaApiError, type ApplicationInput, type StartedApplication } from '@/lib/api/ossa-api';
import { tiers, type TierId } from '@/content/membership';
import { programmes, type ProgrammeId } from '@/content/programmes';

export type Experience = '' | 'new' | 'steady' | 'seasoned';

export interface ApplicationData {
  name: string;
  email: string;
  phone: string;
  tier: TierId | '';
  programmes: ProgrammeId[];
  experience: Experience;
  message: string;
  intent: 'apply' | 'viewing';
  consent: boolean;
  /** Honeypot. Humans never see it; bots fill it. */
  website: string;
}

export type FieldErrors = Partial<Record<keyof ApplicationData, string>>;

export const EXPERIENCE_LABEL: Record<Exclude<Experience, ''>, string> = {
  new: 'New to structured training',
  steady: 'Training steadily for a few years',
  seasoned: 'Seasoned — a decade or more',
};

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function validate(d: ApplicationData): FieldErrors {
  const e: FieldErrors = {};
  if (d.name.trim().length < 2) e.name = 'Please tell us your name.';
  if (!EMAIL.test(d.email.trim())) e.email = 'Please enter a valid email address.';
  if (d.phone.trim() && !/^[+()\d\s.-]{6,}$/.test(d.phone.trim())) e.phone = 'Please check this phone number.';
  if (d.intent === 'apply' && !d.tier) e.tier = 'Choose the membership you would like to apply for.';
  if (!d.consent) e.consent = 'We need your agreement to contact you about this application.';
  return e;
}

/** A plain-text rendering of the application — used for the email body and the copy fallback. */
export function compose(d: ApplicationData): { subject: string; body: string } {
  const tier = tiers.find((t) => t.id === d.tier)?.name;
  const wanted = d.programmes.map((id) => programmes.find((p) => p.id === id)?.name).filter(Boolean);
  const lines = [
    d.intent === 'viewing' ? 'I would like to request a private viewing.' : 'I would like to apply for membership.',
    '',
    `Name: ${d.name.trim()}`,
    `Email: ${d.email.trim()}`,
    d.phone.trim() ? `Phone: ${d.phone.trim()}` : null,
    tier ? `Membership: ${tier}` : null,
    wanted.length ? `Programmes: ${wanted.join(', ')}` : null,
    d.experience ? `Training background: ${EXPERIENCE_LABEL[d.experience]}` : null,
    d.message.trim() ? `\nHow I train:\n${d.message.trim()}` : null,
  ].filter((l): l is string => l !== null);
  return {
    subject: d.intent === 'viewing' ? `Viewing request — ${d.name.trim()}` : `Membership application — ${d.name.trim()}`,
    body: lines.join('\n'),
  };
}

export type SubmitResult =
  | { kind: 'started'; started: StartedApplication }
  | { kind: 'prepared'; mailto: string; subject: string; body: string }
  | { kind: 'error'; message: string; fields: FieldErrors };

const once = onceEach();

/**
 * Submit an application. The backend answers with a ticket for the code step;
 * the application reaches staff once the emailed code is confirmed. Without a
 * configured backend it is prepared as an email and the visitor is told so.
 */
export async function submitApplication(d: ApplicationData): Promise<SubmitResult> {
  const client = api;
  if (!client) {
    const { subject, body } = compose(d);
    const mailto = `mailto:${site.email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    return { kind: 'prepared', mailto, subject, body };
  }
  const input: ApplicationInput = {
    ...d,
    tier: d.tier || undefined,
    experience: d.experience || undefined,
    consent: true, // validate() has checked the box
  };
  try {
    return { kind: 'started', started: await once(input, (idempotencyKey) => client.submitApplication(input, { idempotencyKey })) };
  } catch (e) {
    const fields: FieldErrors = {};
    if (e instanceof OssaApiError) for (const [k, v] of Object.entries(e.fields)) if (k in d) fields[k as keyof ApplicationData] = v;
    return { kind: 'error', message: errorText(e), fields };
  }
}
