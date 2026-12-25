import { club } from '../content/club';
import { tiers, type ApplyTier } from '../content/membership';
import { api, errorText, onceEach } from './api';
import { OssaApiError, type ApplicationInput, type StartedApplication } from './api/ossa-api';

/** What an applicant wants to train. The ids are the ones the applications service knows. */
export const programmes = [
  { id: 'robur', name: 'Strength' },
  { id: 'cursus', name: 'Conditioning' },
  { id: 'anima', name: 'Mobility' },
  { id: 'quies', name: 'Recovery' },
] as const;
export type ProgrammeId = (typeof programmes)[number]['id'];

export type Experience = '' | 'new' | 'steady' | 'seasoned';

export interface ApplicationData {
  name: string;
  email: string;
  phone: string;
  tier: ApplyTier | '';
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
  new: 'New to training with a plan',
  steady: 'Training regularly for a few years',
  seasoned: 'Training for ten years or more',
};

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function validate(d: ApplicationData): FieldErrors {
  const e: FieldErrors = {};
  if (d.name.trim().length < 2) e.name = 'Enter your full name.';
  if (!EMAIL.test(d.email.trim())) e.email = 'Enter an email address like name@example.com.';
  if (d.phone.trim() && !/^[+()\d\s.-]{6,}$/.test(d.phone.trim())) e.phone = 'Enter a phone number of 7 to 15 digits, or leave it empty.';
  if (d.intent === 'apply' && !d.tier) e.tier = 'Choose a membership.';
  if (!d.consent) e.consent = 'Tick this box so that we may contact you about your application.';
  return e;
}

/** A plain-text rendering of the application — used for the email body and the copy fallback. */
export function compose(d: ApplicationData): { subject: string; body: string } {
  const tier = tiers.find((t) => t.apply === d.tier)?.name;
  const wanted = d.programmes.map((id) => programmes.find((p) => p.id === id)?.name).filter(Boolean);
  const lines = [
    d.intent === 'viewing' ? 'I would like to see the club.' : 'I would like to apply for membership.',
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
    subject: d.intent === 'viewing' ? `Visit request: ${d.name.trim()}` : `Membership application: ${d.name.trim()}`,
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
    const mailto = `mailto:${club.email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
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
