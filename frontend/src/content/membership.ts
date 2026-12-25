/** Memberships. SAMPLE marks a placeholder to confirm with the club. */
export type TierId = 'club' | 'performance' | 'private';
/** The names the applications service uses for the same three memberships. */
export type ApplyTier = 'entree' | 'residence' | 'patron';

export type Tier = {
  id: TierId;
  apply: ApplyTier;
  name: string;
  line: string;
  text: string;
  rows: Readonly<Record<Row, string>>;
  /** SAMPLE: shown when set. */
  price?: string;
};
export const rows = ['Coaching', 'Programme', 'Tests', 'Recovery rooms', 'Booking', 'Guests'] as const;
export type Row = (typeof rows)[number];

export const tiers: ReadonlyArray<Tier> = [
  {
    id: 'club',
    apply: 'entree',
    name: 'Club',
    line: 'Your programme, your hours.',
    text: 'You train on your own from a written programme, and see your coach once a week.',
    rows: {
      Coaching: 'One coached session a week',
      Programme: 'Rewritten every 12 weeks',
      Tests: 'Every 12 weeks',
      'Recovery rooms': 'Twice a week',
      Booking: 'Up to 7 days ahead',
      Guests: 'None',
    },
  },
  {
    id: 'performance',
    apply: 'residence',
    name: 'Performance',
    line: 'Coached most days.',
    text: 'Three small-group sessions a week with the same coach, who adjusts your programme every month.',
    rows: {
      Coaching: 'Three small-group sessions a week',
      Programme: 'Adjusted every 4 weeks',
      Tests: 'Every 12 weeks, with check-ins at 4 and 8',
      'Recovery rooms': 'Unlimited',
      Booking: 'Up to 14 days ahead',
      Guests: 'Two passes a year',
    },
  },
  {
    id: 'private',
    apply: 'patron',
    name: 'Private',
    line: 'One coach, one athlete.',
    text: 'Every session is one to one. Your coach adjusts the programme every week.',
    rows: {
      Coaching: 'Three private sessions a week',
      Programme: 'Adjusted every week',
      Tests: 'Every 6 weeks',
      'Recovery rooms': 'Unlimited, with a host on request',
      Booking: 'Any time, before everyone else',
      Guests: 'Six passes a year',
    },
  },
];

export const questions = [
  { q: 'Do I need to be experienced?', a: 'No. Your coach starts from where you are, and the assessment sets your first loads and paces.' },
  { q: 'Can I choose an exact time for my visit?', a: 'Pick morning, midday or evening on the form and add a time in the note. We confirm the exact time by email.' },
  { q: 'Can I bring someone with me?', a: 'Yes. Add their name in the note on the form and we will plan the visit for two.' },
  { q: 'Can I change or cancel my visit?', a: 'Yes. Reply to your confirmation email and we will find another time.' },
  { q: 'Can non-members train here?', a: 'Only on a visit or with a member’s guest pass. That is how the floor stays uncrowded.' },
] as const;

/** SAMPLE: prices are not published. Confirm with the club. */
export const priceNote = 'There are no prices on this page. You get them at your visit, when a coach knows what you are training for.';
