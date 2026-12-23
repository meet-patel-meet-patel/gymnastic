/**
 * MEET — home page content.
 *
 * Every word and number the sections render lives here, so copy changes never
 * touch layout code. Items marked SAMPLE are placeholders: replace them with the
 * club's real details before launch (see README → "Placeholders to replace").
 */

/* ------------------------------------------------------------------ N° 02 · The club */

export const promises = [
  {
    title: 'By appointment.',
    text: 'Every session is booked ahead, so the floor is never crowded and your rack is ready when you arrive.',
  },
  {
    title: 'Coached, by name.',
    text: 'One coach writes your programme and stays with you. No rotating roster, no starting over with a stranger.',
  },
  {
    title: 'Measured.',
    text: 'We test on day one and every twelve weeks after, so progress is something you can read rather than guess.',
  },
] as const

/* ------------------------------------------------------------------ N° 03 · Training */

/** How one block of a session is drawn: main work, supporting work, rest, or cold. */
export type Tone = 'main' | 'support' | 'rest' | 'cold'

export type Block = { from: number; to: number; value: number; tone: Tone }
/** A bracket over part of the session; `short` replaces the label on narrow screens. */
export type Span = { from: number; to: number; label: string; short?: string; align?: 'start' | 'end' }

export type SessionShape = {
  /** Session length in minutes; the x axis runs 0 → minutes. */
  minutes: number
  tickEvery: number
  /** Value range of the y axis and the line blocks grow from (0, or 37 °C for heat and cold). */
  domain: [number, number]
  baseline: number
  axisLabel: string
  /** One reference line across the plot; `short` replaces the label on narrow screens. */
  reference: { value: number; label: string; short?: string }
  blocks: Block[]
  spans: Span[]
  /** Short labels written into the plot: the text starts at minute `at`, centred on `value`. */
  notes?: { at: number; value: number; label: string }[]
  /** Read aloud in place of the drawing, and printed under it. */
  summary: string
}

const range = (n: number) => Array.from({ length: n }, (_, i) => i)

/** Sets on a barbell: one narrow bar per set. */
const sets = (starts: number[], value: number | number[], tone: Tone, width = 1.25): Block[] =>
  starts.map((from, i) => ({ from, to: from + width, value: Array.isArray(value) ? value[i] : value, tone }))

const strengthSession: SessionShape = {
  minutes: 60,
  tickEvery: 10,
  domain: [0, 100],
  baseline: 0,
  axisLabel: 'Load, % of one-rep max',
  reference: { value: 80, label: '80%' },
  blocks: [
    ...sets([1.5, 4, 6.5, 9], [40, 52, 63, 72], 'support'),
    ...sets([12.5, 16, 19.5, 23, 26.5], 80, 'main', 1.4),
    ...sets([32, 35, 38, 41.5, 44.5, 47.5], [62, 62, 62, 55, 55, 55], 'support'),
    { from: 51, to: 60, value: 12, tone: 'rest' },
  ],
  spans: [
    { from: 0, to: 10.5, label: 'Warm-up' },
    { from: 12, to: 28.5, label: '5 × 5 at 80%' },
    { from: 31.5, to: 49, label: 'Accessory work', short: 'Accessory' },
    { from: 51, to: 60, label: 'Mobility', align: 'end' },
  ],
  summary:
    'A typical session: four warm-up sets, five working sets of five at about 80% of your one-rep max, then accessory work and mobility.',
}

const conditioningSession: SessionShape = {
  minutes: 45,
  tickEvery: 5,
  domain: [0, 10],
  baseline: 0,
  axisLabel: 'Effort, 1 to 10',
  reference: { value: 8, label: 'Hard' },
  blocks: [
    { from: 0, to: 8, value: 3.5, tone: 'rest' },
    ...range(8).flatMap((i): Block[] => [
      { from: 9 + i, to: 9 + i + 2 / 3, value: 9, tone: 'main' },
      { from: 9 + i + 2 / 3, to: 10 + i, value: 2.5, tone: 'rest' },
    ]),
    { from: 17, to: 20, value: 2, tone: 'rest' },
    ...range(4).flatMap((i): Block[] => [
      { from: 20 + i * 3, to: 22 + i * 3, value: 8, tone: 'main' },
      { from: 22 + i * 3, to: 23 + i * 3, value: 4, tone: 'support' },
    ]),
    { from: 32, to: 45, value: 2.5, tone: 'rest' },
  ],
  spans: [
    { from: 0, to: 8, label: 'Warm-up' },
    { from: 9, to: 17, label: '8 × 40 s on, 20 s off', short: '8 × 40/20 s' },
    { from: 20, to: 32, label: '4 × 2 min hard', short: '4 × 2 min' },
    { from: 33, to: 45, label: 'Cool-down', align: 'end' },
  ],
  summary:
    'A typical session: a warm-up, eight rounds of 40 seconds hard and 20 seconds easy, four two-minute efforts, then a long cool-down.',
}

const recoverySession: SessionShape = {
  minutes: 60,
  tickEvery: 10,
  domain: [0, 100],
  baseline: 37,
  axisLabel: 'Temperature, °C',
  reference: { value: 37, label: 'Body, 37 °C', short: '37 °C' },
  blocks: range(3).flatMap((i): Block[] => {
    const t = i * 20
    return [
      { from: t, to: t + 12, value: 85, tone: 'main' },
      { from: t + 12, to: t + 14, value: 4, tone: 'cold' },
      { from: t + 14, to: t + 20, value: 22, tone: 'rest' },
    ]
  }),
  spans: [
    { from: 0, to: 20, label: 'Round one' },
    { from: 20, to: 40, label: 'Round two' },
    { from: 40, to: 60, label: 'Round three', align: 'end' },
  ],
  notes: [
    { at: 12.8, value: 88, label: 'Sauna, 85 °C' },
    { at: 14.8, value: 8, label: 'Plunge, 4 °C' },
  ],
  summary:
    'A typical session: three rounds of twelve minutes in the sauna, two in the cold plunge and six at rest.',
}

export const disciplines = [
  {
    id: 'strength',
    name: 'Strength',
    text: 'Barbell and dumbbell work on platforms that are never shared mid-session. Technique comes before load, and the load rises only when the technique holds.',
    facts: [
      ['Session', '60 minutes'],
      ['Coaching', 'Up to six per coach'],
      ['On the floor', 'Platforms, racks, calibrated plates'],
    ],
    photo: { name: 'strength', alt: 'Close-up of a shoulder and upper arm, slick with sweat, under a single warm light' },
    session: strengthSession,
  },
  {
    id: 'conditioning',
    name: 'Conditioning',
    text: 'Intervals, sled pushes, carries and rowing, paced to a target rather than to exhaustion. Your engine is retested every twelve weeks, the same way each time.',
    facts: [
      ['Session', '45 minutes'],
      ['Coaching', 'Small groups, up to eight'],
      ['On the floor', 'Turf lane, sleds, rowers, bikes'],
    ],
    photo: { name: 'conditioning', alt: 'A forearm in close-up, veins raised after hard work' },
    session: conditioningSession,
  },
  {
    id: 'recovery',
    name: 'Recovery',
    text: 'Sauna, cold plunge and a quiet room, booked like a training session and planned around your heaviest days. Recovery is part of the programme, not an extra.',
    facts: [
      ['Session', '60 minutes'],
      ['Format', 'Self-guided or hosted'],
      ['In the suite', 'Sauna, steam, cold plunge'],
    ],
    photo: { name: 'recovery', alt: 'The athlete with his head bowed, curls falling forward, resting between rounds' },
    session: recoverySession,
  },
] as const

/* ------------------------------------------------------------------ How to join */

/** The steps from a first click to a first training cycle, in order. */
export const joinSteps = [
  {
    title: 'Book a visit',
    when: 'Today, two minutes',
    text: 'Choose a day and a time of day on the form below. We confirm by email within one working day.',
  },
  {
    title: 'Visit the club',
    when: 'About 45 minutes',
    text: 'Walk the floor and the recovery suite, talk to a coach about what you are training for, and try a session if you like.',
  },
  {
    title: 'Choose your membership',
    when: 'After your visit',
    text: 'Club, Performance or Private. Your coach recommends one, and nobody asks you to decide on the day.',
  },
  {
    title: 'Your assessment',
    when: 'Week 0, 90 minutes',
    text: 'A movement screen, strength and conditioning baselines and a recovery profile, with the coach who will write your programme.',
  },
  {
    title: 'Your first cycle',
    when: 'Weeks 1 to 12',
    text: 'Three or four sessions a week from a written plan, check-ins at weeks 4 and 8, and the same tests again at week 12.',
  },
] as const

/** The last step is a twelve-week cycle; these weeks get a mark on its band. */
export const cycleWeeks = { length: 12, checkIns: [4, 8] } as const

/* ------------------------------------------------------------------ N° 04 · Membership */

export type TierId = 'club' | 'performance' | 'private'

export const tierRows = ['Coaching', 'Programme', 'Assessment', 'Recovery suite', 'Booking', 'Guests'] as const

export const tiers: ReadonlyArray<{
  id: TierId
  name: string
  line: string
  /** Coached sessions a week, drawn as dots. */
  sessions: number
  rows: Readonly<Record<(typeof tierRows)[number], string>>
  /** SAMPLE: optional; when set, the price is printed under the tier name. */
  price?: string
  /** SAMPLE: optional; marks one tier as the house's main membership, set in ink on the paper. */
  featured?: string
}> = [
  {
    id: 'club',
    name: 'Club',
    line: 'Your programme, your hours.',
    sessions: 1,
    rows: {
      Coaching: 'One coached session a week',
      Programme: 'Written, reviewed every 12 weeks',
      Assessment: 'Every 12 weeks',
      'Recovery suite': 'Twice a week',
      Booking: 'Up to 7 days ahead',
      Guests: 'None',
    },
  },
  {
    id: 'performance',
    name: 'Performance',
    line: 'Coached most days.',
    featured: 'The full programme',
    sessions: 3,
    rows: {
      Coaching: 'Three small-group sessions a week',
      Programme: 'Written, adjusted every 4 weeks',
      Assessment: 'Every 12 weeks, check-ins at 4 and 8',
      'Recovery suite': 'Unlimited',
      Booking: 'Up to 14 days ahead',
      Guests: 'Two passes a year',
    },
  },
  {
    id: 'private',
    name: 'Private',
    line: 'One coach, one athlete.',
    sessions: 3,
    rows: {
      Coaching: 'Three private sessions a week',
      Programme: 'Written, adjusted every week',
      Assessment: 'Every 6 weeks',
      'Recovery suite': 'Unlimited, with hosted sessions',
      Booking: 'Priority, any time',
      Guests: 'Six passes a year',
    },
  },
]

/* ------------------------------------------------------------------ N° 05 · Contact */

/** What to know before booking, shown beside the form. */
export const visitFacts = [
  ['Length', 'About 45 minutes, or an hour if you train'],
  ['Days', 'Monday to Saturday'],
  ['Bring', 'Kit and shoes if you would like to train; towels and lockers are here'],
] as const

/** Days a visit can be booked: 1 = Monday … 6 = Saturday (Sundays are members only). */
export const visitDays = [1, 2, 3, 4, 5, 6] as const
export const visitWindowDays = 14

export const visitTimes = [
  { id: 'morning', label: 'Morning', hours: '07:00–11:00', phrase: 'in the morning' },
  { id: 'midday', label: 'Midday', hours: '11:00–15:00', phrase: 'around midday' },
  { id: 'evening', label: 'Evening', hours: '17:00–20:00', phrase: 'in the evening' },
] as const

type Club = {
  name: string
  address: readonly string[]
  mapUrl: string
  email: string
  phone: string
  hours: ReadonlyArray<{ days: string; time: string; note?: string }>
  visitHours: string
  replyTime: string
}

/** SAMPLE: the club's real details go here. Empty mapUrl / phone are simply not shown. */
export const club: Club = {
  name: 'MEET Performance Club',
  address: ['Level 2, 14 Foundry Lane', 'By appointment'],
  /** Optional link to the club on a map; rendered as "Get directions" when set. */
  mapUrl: '',
  email: 'hello@meet.example',
  phone: '',
  hours: [
    { days: 'Monday to Friday', time: '05:30–22:00' },
    { days: 'Saturday', time: '07:00–20:00' },
    { days: 'Sunday', time: '08:00–14:00', note: 'Members only' },
  ],
  visitHours: 'Visits run Monday to Saturday.',
  replyTime: 'within one working day',
}

export const questions = [
  {
    q: 'Do I need to be experienced?',
    a: 'No. Your coach starts from where you are, and the assessment sets your first loads and paces.',
  },
  {
    q: 'Can I choose an exact time?',
    a: 'Pick morning, midday or evening on the form and add a time in the note. We confirm the exact time by email.',
  },
  {
    q: 'Can I bring someone with me?',
    a: 'Yes. Add their name in the note on the form and we will plan the visit for two.',
  },
  {
    q: 'Can I change or cancel my visit?',
    a: 'Yes. Reply to your confirmation email and we will find another time, or free the slot for someone else.',
  },
  {
    q: 'Can non-members train here?',
    a: 'Only on a visit or a member’s guest pass. It is how the floor stays uncrowded.',
  },
] as const

/** Every chapter of the page, in order; each N° matches its section's kicker. */
export const sections = [
  { n: '02', label: 'About', href: '#about' },
  { n: '03', label: 'Training', href: '#training' },
  { n: '04', label: 'Method', href: '#method' },
  { n: '05', label: 'Membership', href: '#membership' },
  { n: '06', label: 'Joining', href: '#join' },
  { n: '07', label: 'Contact', href: '#contact' },
] as const
