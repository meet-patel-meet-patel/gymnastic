/**
 * MEET: facts about the club, used on every page.
 *
 * SAMPLE marks a placeholder. Replace it with the club's real details before launch.
 */
export const club: Readonly<{ name: string; description: string; address: readonly string[]; mapUrl: string; email: string; phone: string; timeZone: string; replyTime: string }> = {
  name: 'MEET',
  description: 'A private performance club for strength, conditioning and recovery. Coached, and booked by appointment.',
  /** SAMPLE */
  address: ['Level 2, 14 Foundry Lane'],
  /** SAMPLE: a link to the club on a map. Shown as "Get directions" when set. */
  mapUrl: '',
  /** SAMPLE */
  email: 'hello@meet.example',
  /** SAMPLE: shown when set. */
  phone: '',
  /** The club's own clock, for "open now". */
  timeZone: 'Asia/Kolkata',
  replyTime: 'within one working day',
};

/** SAMPLE. Minutes are not needed: write times as HH:MM. Index 0 is Sunday, as in JavaScript. */
export const week = [
  { day: 'Sunday', opens: '08:00', closes: '14:00', note: 'Members only' },
  { day: 'Monday', opens: '05:30', closes: '22:00' },
  { day: 'Tuesday', opens: '05:30', closes: '22:00' },
  { day: 'Wednesday', opens: '05:30', closes: '22:00' },
  { day: 'Thursday', opens: '05:30', closes: '22:00' },
  { day: 'Friday', opens: '05:30', closes: '22:00' },
  { day: 'Saturday', opens: '07:00', closes: '20:00' },
] as const satisfies ReadonlyArray<{ day: string; opens: string; closes: string; note?: string }>;

export const hours = [
  { days: 'Monday to Friday', time: '05:30 to 22:00' },
  { days: 'Saturday', time: '07:00 to 20:00' },
  { days: 'Sunday', time: '08:00 to 14:00', note: 'Members only' },
] as const satisfies ReadonlyArray<{ days: string; time: string; note?: string }>;

const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));

/** Is the club open at this moment, and when does that change? Uses the club's clock, not the visitor's. */
export function openNow(now = new Date()): { open: boolean; text: string } {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', { timeZone: club.timeZone, weekday: 'long', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(now)
      .map((p) => [p.type, p.value]),
  );
  const today = week.findIndex((d) => d.day === parts.weekday);
  const t = Number(parts.hour) * 60 + Number(parts.minute);
  const d = week[today];
  if (t >= minutes(d.opens) && t < minutes(d.closes)) return { open: true, text: `Open now, until ${d.closes}` };
  if (t < minutes(d.opens)) return { open: false, text: `Closed now. Opens today at ${d.opens}` };
  const next = week[(today + 1) % 7];
  return { open: false, text: `Closed now. Opens tomorrow at ${next.opens}` };
}

export type PageLink = { to: string; label: string; children?: ReadonlyArray<{ to: string; label: string; room: 'hall' | 'track' | 'spa' }> };
export const pages: ReadonlyArray<PageLink> = [
  { to: '/club', label: 'The club' },
  {
    to: '/training',
    label: 'Training',
    children: [
      { to: '/training/strength', label: 'Strength', room: 'hall' },
      { to: '/training/conditioning', label: 'Conditioning', room: 'track' },
      { to: '/training/recovery', label: 'Recovery', room: 'spa' },
    ],
  },
  { to: '/coaching', label: 'Coaching' },
  { to: '/membership', label: 'Membership' },
  { to: '/contact', label: 'Contact' },
];

/** SAMPLE. What every member is asked to do. */
export const houseRules: ReadonlyArray<{ rule: string; text: string }> = [
  { rule: 'Keep your phone quiet.', text: 'Film your own lifts if you like. Nobody else’s.' },
  { rule: 'Come five minutes early.', text: 'Your session starts on time, and so does the one after it.' },
  { rule: 'Wipe down what you used.', text: 'There is a cloth and a spray at every platform.' },
  { rule: 'Ask for a spot.', text: 'A coach or another member will always say yes.' },
  { rule: 'Put the plates back.', text: 'On the pegs they came from, with the heavy ones lowest.' },
];
