import { club } from '../content/club';
import { tiers } from '../content/membership';
import { disciplines } from '../content/training';
import { EXPERIENCE_LABEL, programmes, type Experience } from '../lib/apply';
import type { AdminApplication, AdminVisit, ApplicationStatus, OssaAdminClient, VisitStatus } from '../lib/api/ossa-api';
import { visitTimes } from '../lib/dates';

/* ---------------------------------------------------------------- days, by the clock of the club */

const clubDay = new Intl.DateTimeFormat('en-CA', { timeZone: club.timeZone, year: 'numeric', month: '2-digit', day: '2-digit' });
/** The date at the club, YYYY-MM-DD. */
export const dayOf = (at: string | Date = new Date()) => clubDay.format(new Date(at));
/** Days from today to this date: 0 today, 1 tomorrow, -1 yesterday. */
export const daysTo = (day: string) => Math.round((Date.parse(day) - Date.parse(dayOf())) / 86_400_000);

const text = (options: Intl.DateTimeFormatOptions) => {
  const f = new Intl.DateTimeFormat('en-GB', { ...options, timeZone: 'UTC' });
  return (day: string) => f.format(Date.parse(day));
};
export const longDay = text({ weekday: 'long', day: 'numeric', month: 'long' });
export const near = (day: string) => ({ '-1': 'Yesterday', 0: 'Today', 1: 'Tomorrow' })[daysTo(day)];

export function ago(at: string): string {
  const min = Math.max(0, Math.round((Date.now() - Date.parse(at)) / 60_000));
  if (min < 2) return 'just now';
  if (min < 60) return `${min} minutes ago`;
  if (min < 120) return 'an hour ago';
  if (min < 24 * 60) return `${Math.floor(min / 60)} hours ago`;
  const days = -daysTo(dayOf(at));
  return days <= 1 ? 'yesterday' : `${days} days ago`;
}

/* ---------------------------------------------------------------- what both lists have in common */

export type Status = VisitStatus | ApplicationStatus;
/** A visit request or an application, put into words for the screen. */
export type Entry = {
  id: string;
  reference: string;
  status: Status;
  name: string;
  first: string;
  email: string;
  phone?: string;
  /** Where it stands in the list: the day of the visit, or the day of the application. */
  day: string;
  /** Place within the day: morning, midday, evening. */
  hour: number;
  /** The same in words, for a visit: "Morning", and "in the morning". */
  slot?: string;
  part?: string;
  /** What the list says below the name. */
  line: string;
  /** Goes on after the name: "wants to ..." */
  wish: string;
  facts: Array<readonly [label: string, value: string]>;
  /** In the person's own words. */
  words?: string;
  /** What the team wrote, oldest first. */
  notes: Array<{ day?: string; text: string }>;
  hints: string[];
  /** Other applications by somebody with a similar name. */
  others: string[];
  createdAt: string;
  subject: string;
  /** A message to the person that fits the status. Staff can change it before they send it. */
  message: string;
};

export type Tab = {
  id: string;
  label: string;
  statuses: Status[];
  empty: string;
  about?: string;
  /** Soonest first and complete, instead of newest first and in parts. */
  forward?: boolean;
};
export type Step = {
  to: Status;
  label: string;
  /** Said afterwards. */
  done: string;
  /** The person has to hear about it, and only staff can tell them. */
  tell?: boolean;
  /** main: the coloured button. back: a quiet one, for a way back. */
  kind?: 'main' | 'back';
};

export type Kind = {
  id: 'visits' | 'applications';
  label: string;
  one: string;
  asked: string;
  prefix: string;
  tabs: Tab[];
  /** The status in words. */
  states: Partial<Record<Status, string>>;
  /** What staff can do with it now. */
  steps: (e: Entry) => Step[];
  list: (c: OssaAdminClient, q: { status?: Status; email?: string; reference?: string; cursor?: string; limit?: number }) => Promise<{ items: Entry[]; nextCursor?: string }>;
  get: (c: OssaAdminClient, id: string) => Promise<Entry>;
  move: (c: OssaAdminClient, id: string, to: Status) => Promise<Entry>;
  note: (c: OssaAdminClient, id: string, text: string) => Promise<Entry>;
  erase: (c: OssaAdminClient, id: string) => Promise<void>;
};

const ERASED = '[erased]';
const HINTS: Record<string, string> = {
  mx_missing: 'This email address may not exist: its domain does not receive mail.',
  idn_domain: 'The email address uses unusual letters. Look at it closely before you answer.',
  contains_link: 'The text contains a link. We show it broken on purpose. Do not open it.',
};
/** These all mean the same to a reader. */
const FISHY = ['markup_in_text', 'punycode_link', 'ip_address_link', 'link_shortener', 'phishing_phrase'];
const hintsFor = (flags: string[]) => [...flags.flatMap((f) => HINTS[f] ?? []), ...(flags.some((f) => FISHY.includes(f)) ? ['The text looks like spam or fraud. Be careful with it.'] : [])];

const and = (list: string[]) => (list.length > 1 ? `${list.slice(0, -1).join(', ')} and ${list.at(-1)}` : (list[0] ?? ''));
const notesFrom = (s = '') =>
  s.split('\n').filter(Boolean).map((l) => {
    const m = /^(\d{4}-\d\d-\d\d): (.*)$/.exec(l);
    return m ? { day: m[1], text: m[2] } : { text: l };
  });
const shared = (v: AdminVisit | AdminApplication) => ({
  id: v.id,
  reference: v.reference,
  status: v.status,
  name: v.name,
  first: v.name.split(' ')[0],
  email: v.email,
  phone: v.phone,
  notes: notesFrom(v.notes),
  hints: hintsFor(v.flags),
  createdAt: v.createdAt,
});

/* ---------------------------------------------------------------- visits */

function visitEntry(v: AdminVisit): Entry {
  const time = visitTimes.find((t) => t.id === v.time);
  const interests = v.interests.map((i) => disciplines.find((d) => d.id === i)?.name ?? i);
  const tier = tiers.find((t) => t.id === v.membership)?.name;
  const s = shared(v);
  const when = `${longDay(v.day)}, ${time?.phrase ?? v.time}`;
  const hello = `Hello ${s.first}, this is ${club.name}.`;
  const late = daysTo(v.day) < 0;
  return {
    ...s,
    day: v.day,
    hour: visitTimes.findIndex((t) => t.id === v.time),
    slot: time?.label ?? v.time,
    part: time?.phrase ?? v.time,
    line: interests.join(', '),
    wish: `${v.status === 'requested' ? 'wants to visit' : v.status === 'confirmed' ? 'comes to visit' : v.status === 'completed' ? 'visited' : 'wanted to visit'} on ${when}.`,
    facts: [
      ...(time ? [['Time of day', `${time.label}, ${time.hours}`] as const] : []),
      ...(interests.length ? [['Interested in', and(interests)] as const] : []),
      ...(tier ? [['Membership', tier] as const] : []),
    ],
    words: v.note,
    others: [],
    subject: `Your visit to ${club.name}, ${v.reference}`,
    message: {
      requested: `${hello} You asked to visit us on ${when}.${late ? ' We are sorry that we did not answer in time. Which day would suit you now?' : ''}`,
      confirmed: `${hello} Your visit on ${when}, is confirmed. We look forward to seeing you.`,
      declined: `${hello} We are sorry, ${longDay(v.day)} does not work for us. Would another day suit you?`,
      cancelled: hello,
      completed: `${hello} Thank you for your visit.`,
    }[v.status],
  };
}

const reopenVisit: Step = { to: 'requested', label: 'Back to the open requests', kind: 'back', done: 'The visit is open again.' };
function visitSteps(e: Entry): Step[] {
  const days = daysTo(e.day);
  switch (e.status) {
    case 'requested':
      return [
        ...(days >= 0 ? [{ to: 'confirmed', label: 'Confirm the visit', kind: 'main', done: 'The visit is confirmed.', tell: true } as const] : []),
        { to: 'declined', label: 'Decline', done: 'The visit is declined.', tell: true },
        { to: 'cancelled', label: 'They cancelled', done: 'The visit is cancelled.' },
      ];
    case 'confirmed':
      return [
        ...(days <= 0 ? [{ to: 'completed', label: 'They came', kind: 'main', done: `${e.first} was here.` } as const] : []),
        { to: 'cancelled', label: days <= 0 ? 'They did not come' : 'They cancelled', done: 'The visit is cancelled.' },
        reopenVisit,
      ];
    case 'completed':
      return [{ to: 'confirmed', label: 'Back to the confirmed visits', kind: 'back', done: 'The visit counts as confirmed again.' }];
    default:
      return [reopenVisit];
  }
}

const visits: Kind = {
  id: 'visits',
  label: 'Visits',
  one: 'visit request',
  asked: 'Asked',
  prefix: 'VISIT',
  tabs: [
    { id: 'open', label: 'Open', statuses: ['requested'], forward: true, empty: 'Everyone has an answer. New requests appear here by themselves.' },
    { id: 'confirmed', label: 'Confirmed', statuses: ['confirmed'], forward: true, empty: 'No visits are planned.' },
    { id: 'past', label: 'Past', statuses: ['completed', 'declined', 'cancelled'], empty: 'No past visits yet.' },
  ],
  states: { requested: 'Waiting for an answer', confirmed: 'Confirmed', completed: 'Came', declined: 'Declined', cancelled: 'Cancelled' },
  steps: visitSteps,
  list: async (c, q) => {
    const page = await c.listVisits(q as Parameters<typeof c.listVisits>[0]);
    return { nextCursor: page.nextCursor, items: page.items.filter((v) => v.name !== ERASED).map(visitEntry) };
  },
  get: async (c, id) => visitEntry(await c.getVisit(id)),
  move: async (c, id, to) => visitEntry(await c.setVisitStatus(id, to as VisitStatus)),
  note: async (c, id, note) => visitEntry(await c.addVisitNote(id, note)),
  erase: (c, id) => c.eraseVisit(id),
};

/* ---------------------------------------------------------------- applications */

function applicationEntry(a: AdminApplication): Entry {
  const tier = tiers.find((t) => t.apply === a.tier)?.name;
  const wanted = a.programmes.map((id) => programmes.find((p) => p.id === id)?.name ?? id);
  const s = shared(a);
  const hello = `Hello ${s.first}, this is ${club.name}.`;
  const what = tier ? `the ${tier} membership` : 'a membership';
  return {
    ...s,
    day: dayOf(a.submittedAt ?? a.createdAt),
    hour: 0,
    line: a.kind === 'viewing' ? 'Wants to see the club' : [tier && `${tier} membership`, wanted.join(', ')].filter(Boolean).join('. '),
    wish: a.kind === 'viewing' ? 'would like to see the club.' : `applies for ${what}.`,
    facts: [
      ...(wanted.length ? [['Wants to train', and(wanted)] as const] : []),
      ...(a.experience ? [['Background', EXPERIENCE_LABEL[a.experience as Exclude<Experience, ''>] ?? a.experience] as const] : []),
    ],
    words: a.message,
    hints: [...s.hints, ...(a.possibleDuplicates.length ? ['Somebody with a similar name has applied too.'] : [])],
    others: a.possibleDuplicates,
    subject: `Your application to ${club.name}, ${a.reference}`,
    message:
      ({
        submitted: `${hello} Thank you for applying for ${what}.`,
        in_review: `${hello} Thank you for applying for ${what}.`,
        accepted: `${hello} We are happy to offer you ${what}.`,
        waitlisted: `${hello} You are on our waiting list for ${what}. We write to you as soon as there is a place.`,
        declined: `${hello} Thank you for applying. We are sorry that we cannot offer you a place at the moment.`,
      } as Partial<Record<Status, string>>)[a.status] ?? hello,
  };
}

const accept: Step = { to: 'accepted', label: 'Accept', kind: 'main', done: 'Accepted.', tell: true };
const wait: Step = { to: 'waitlisted', label: 'Waiting list', done: 'On the waiting list.', tell: true };
const decline: Step = { to: 'declined', label: 'Decline', done: 'Declined.', tell: true };
const reopen: Step = { to: 'submitted', label: 'Back to the open applications', kind: 'back', done: 'The application is open again.' };
const applicationSteps: Partial<Record<Status, Step[]>> = {
  submitted: [accept, wait, decline, { to: 'in_review', label: 'Mark as in review', kind: 'back', done: 'Marked as in review: the team sees that somebody is on it.' }],
  in_review: [accept, wait, decline, { to: 'submitted', label: 'Mark as new', kind: 'back', done: 'Marked as new.' }],
  waitlisted: [accept, decline, reopen],
  accepted: [{ to: 'withdrawn', label: 'They withdrew', done: 'Marked as withdrawn.' }, reopen],
  declined: [reopen],
  withdrawn: [{ to: 'accepted', label: 'Back to accepted', kind: 'back', done: 'Accepted again.' }],
};

const applications: Kind = {
  id: 'applications',
  label: 'Applications',
  one: 'application',
  asked: 'Applied',
  prefix: 'MEET',
  tabs: [
    { id: 'open', label: 'Open', statuses: ['submitted', 'in_review'], forward: true, empty: 'Everyone has an answer. New applications appear here by themselves.' },
    { id: 'waiting', label: 'Waiting list', statuses: ['waitlisted'], forward: true, empty: 'The waiting list is empty.' },
    { id: 'decided', label: 'Decided', statuses: ['accepted', 'declined', 'withdrawn'], empty: 'No decisions yet.' },
    {
      id: 'unfinished',
      label: 'Unfinished',
      statuses: ['pending_verification', 'expired'],
      about: 'These people filled in the form, but did not enter the code from our email. The email may not have reached them, or the address is not theirs.',
      empty: 'Everyone who applied has also confirmed their email address.',
    },
  ],
  states: { pending_verification: 'Email not confirmed', submitted: 'New', in_review: 'In review', waitlisted: 'On the waiting list', accepted: 'Accepted', declined: 'Declined', withdrawn: 'Withdrew', expired: 'Email never confirmed' },
  steps: (e) => applicationSteps[e.status] ?? [],
  list: async (c, q) => {
    const page = await c.listApplications(q as Parameters<typeof c.listApplications>[0]);
    return { nextCursor: page.nextCursor, items: page.items.filter((a) => a.name !== ERASED).map(applicationEntry) };
  },
  get: async (c, id) => applicationEntry(await c.getApplication(id)),
  move: async (c, id, to) => applicationEntry(await c.setStatus(id, to as ApplicationStatus)),
  note: async (c, id, note) => applicationEntry(await c.addNote(id, note)),
  erase: (c, id) => c.erase(id),
};

export const kinds: Record<string, Kind | undefined> = { visits, applications };
export const both = [visits, applications];

/** Indian numbers in the usual groups; others as they are. */
export const showPhone = (e164: string) => e164.replace(/^(\+91)(\d{5})(\d{5})$/, '$1 $2 $3');

/** What somebody typed into the search field: an address, a reference, or neither. */
export function searchFor(typed: string): { email: string } | { reference: string; kind: Kind } | null {
  const t = typed.trim();
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(t)) return { email: t };
  const m = /^(VISIT|MEET|OSSA)[\s-]*([A-Z0-9]{4})[\s-]*([A-Z0-9]{4})$/.exec(t.toUpperCase());
  return m && { reference: `${m[1]}-${m[2]}-${m[3]}`, kind: m[1] === 'VISIT' ? visits : applications };
}
