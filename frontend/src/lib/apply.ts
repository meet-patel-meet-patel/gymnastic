import { site } from '@/content/site';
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
  | { kind: 'sent' }
  | { kind: 'prepared'; mailto: string; subject: string; body: string }
  | { kind: 'error'; message: string };

/**
 * Submit an application.
 *
 * There is deliberately no invented backend. If `VITE_APPLICATION_ENDPOINT`
 * is configured the application is POSTed there as JSON; otherwise it is
 * prepared as an email to the membership address and the visitor is told so.
 */
export async function submitApplication(d: ApplicationData): Promise<SubmitResult> {
  if (d.website) return { kind: 'sent' }; // honeypot: pretend success, send nothing
  const { subject, body } = compose(d);
  if (site.applicationEndpoint) {
    try {
      const res = await fetch(site.applicationEndpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ ...d, website: undefined, subject, summary: body }),
      });
      if (!res.ok) return { kind: 'error', message: `The server answered ${res.status}. Please try again, or write to ${site.email}.` };
      return { kind: 'sent' };
    } catch {
      return { kind: 'error', message: `We could not reach the server. Please try again, or write to ${site.email}.` };
    }
  }
  const mailto = `mailto:${site.email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  return { kind: 'prepared', mailto, subject, body };
}
