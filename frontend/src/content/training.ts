/** What MEET trains. SAMPLE marks a placeholder to confirm with the club. */
export type DisciplineId = 'strength' | 'conditioning' | 'recovery';

/** How one block of a session is drawn: hard work, lighter work, rest, or cold. */
export type Tone = 'main' | 'support' | 'rest' | 'cold';
export type Block = { from: number; to: number; value: number; tone: Tone };
export type Phase = { from: number; to: number; label: string; text: string };

export type Session = {
  minutes: number;
  /** What the height of a block means, and the value at full height. */
  unit: string;
  max: number;
  blocks: Block[];
  phases: Phase[];
  /** The whole session in one sentence, for people who cannot see the drawing. */
  summary: string;
};

const range = (n: number) => Array.from({ length: n }, (_, i) => i);
const sets = (starts: number[], value: number | number[], tone: Tone, width = 1.25): Block[] =>
  starts.map((from, i) => ({ from, to: from + width, value: Array.isArray(value) ? value[i] : value, tone }));

export type Discipline = {
  id: DisciplineId;
  name: string;
  /** One line, used in lists and on the home page. */
  line: string;
  text: string;
  facts: ReadonlyArray<readonly [label: string, value: string]>;
  session: Session;
};

export const disciplines: ReadonlyArray<Discipline> = [
  {
    id: 'strength',
    name: 'Strength',
    line: 'Squat, press, pull. Technique first, then load.',
    text: 'Barbell and dumbbell work on a platform that is yours for the whole session. Technique comes before load, and the load rises only when the technique holds.',
    facts: [
      ['Session', '60 minutes'],
      ['Group', 'Up to six per coach'],
      ['Equipment', 'Platforms, racks, calibrated plates'],
    ],
    session: {
      minutes: 60,
      unit: '% of your best single lift',
      max: 100,
      blocks: [
        ...sets([1.5, 4, 6.5, 9], [40, 52, 63, 72], 'support'),
        ...sets([12.5, 16, 19.5, 23, 26.5], 80, 'main', 1.4),
        ...sets([32, 35, 38, 41.5, 44.5, 47.5], [62, 62, 62, 55, 55, 55], 'support'),
        { from: 51, to: 60, value: 12, tone: 'rest' },
      ],
      phases: [
        { from: 0, to: 12, label: 'Warm-up sets', text: 'Four sets, each a little heavier, until the bar feels light.' },
        { from: 12, to: 31, label: 'Five sets of five', text: 'The main lift at about 80% of your best single. Three minutes between sets.' },
        { from: 31, to: 50, label: 'Second lift', text: 'Two lighter exercises that repair whatever the main lift showed.' },
        { from: 50, to: 60, label: 'Mobility', text: 'Hips, shoulders and ankles, while they are warm.' },
      ],
      summary: 'A typical session: four warm-up sets, five sets of five at about 80% of your best single lift, then lighter work and mobility.',
    },
  },
  {
    id: 'conditioning',
    name: 'Conditioning',
    line: 'Intervals, sleds, carries and rowing, paced to a target.',
    text: 'Intervals, sled pushes, carries and rowing, paced to a target instead of to exhaustion. Your engine is retested every twelve weeks, the same way each time.',
    facts: [
      ['Session', '45 minutes'],
      ['Group', 'Up to eight per coach'],
      ['Equipment', 'Turf lane, sleds, rowers, bikes'],
    ],
    session: {
      minutes: 45,
      unit: 'effort, out of 10',
      max: 10,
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
      phases: [
        { from: 0, to: 9, label: 'Warm-up', text: 'Easy rowing and drills. You could hold a conversation.' },
        { from: 9, to: 20, label: 'Eight short rounds', text: '40 seconds hard, 20 seconds easy, eight times.' },
        { from: 20, to: 32, label: 'Four long rounds', text: 'Two minutes at a pace you can only just repeat.' },
        { from: 32, to: 45, label: 'Cool-down', text: 'Walk, breathe and write the numbers down.' },
      ],
      summary: 'A typical session: a warm-up, eight rounds of 40 seconds hard and 20 seconds easy, four two-minute efforts, then a long cool-down.',
    },
  },
  {
    id: 'recovery',
    name: 'Recovery',
    line: 'Sauna, cold plunge and a quiet room.',
    text: 'Sauna, cold plunge and a quiet room, booked like a training session and planned around your heaviest days. Recovery is part of the programme.',
    facts: [
      ['Session', '60 minutes'],
      ['Format', 'On your own, or guided by a host'],
      ['Rooms', 'Sauna, steam, cold plunge'],
    ],
    session: {
      minutes: 60,
      unit: '°C',
      max: 90,
      blocks: range(3).flatMap((i): Block[] => {
        const t = i * 20;
        return [
          { from: t, to: t + 12, value: 85, tone: 'main' },
          { from: t + 12, to: t + 14, value: 4, tone: 'cold' },
          { from: t + 14, to: t + 20, value: 22, tone: 'rest' },
        ];
      }),
      phases: [
        { from: 0, to: 12, label: 'Heat', text: 'Twelve minutes in the sauna at 85 °C.' },
        { from: 12, to: 14, label: 'Cold', text: 'Up to two minutes in the plunge at 4 °C. Get out whenever you like.' },
        { from: 14, to: 20, label: 'Rest', text: 'Six minutes lying down in the quiet room.' },
        { from: 20, to: 60, label: 'Twice more', text: 'The same round again, and once more.' },
      ],
      summary: 'A typical session: three rounds of twelve minutes in the sauna, up to two in the cold plunge and six at rest.',
    },
  },
];
export const discipline = (id: DisciplineId) => disciplines.find((d) => d.id === id)!;

/** One day of an example week. `do: null` is a rest day. */
export type Day = { day: string; do: DisciplineId | null; text: string };
export type Week = { id: 'stronger' | 'fitter' | 'back'; goal: string; text: string; days: ReadonlyArray<Day> };

/**
 * Three example weeks, one for each goal. SAMPLE: realistic for a coached gym, to
 * confirm with the club, and labelled as examples wherever they are shown.
 */
export const weeks: ReadonlyArray<Week> = [
  {
    id: 'stronger',
    goal: 'Get stronger',
    text: 'Three heavy days, never two in a row. One easy conditioning session keeps your engine running, and recovery follows the hardest days.',
    days: [
      { day: 'Monday', do: 'strength', text: 'Squat, five sets of five.' },
      { day: 'Tuesday', do: 'recovery', text: 'Sauna and cold plunge for tired legs.' },
      { day: 'Wednesday', do: 'strength', text: 'Press and row.' },
      { day: 'Thursday', do: 'conditioning', text: 'Easy intervals. Save your legs for tomorrow.' },
      { day: 'Friday', do: 'strength', text: 'Deadlift and pull-ups.' },
      { day: 'Saturday', do: 'recovery', text: 'Three slow rounds, then the quiet room.' },
      { day: 'Sunday', do: null, text: 'Nothing booked.' },
    ],
  },
  {
    id: 'fitter',
    goal: 'Get fitter',
    text: 'Three conditioning sessions: short and fast, long and steady, then a mix. One strength session keeps the muscle you have.',
    days: [
      { day: 'Monday', do: 'conditioning', text: 'Short rounds, 40 seconds hard and 20 easy.' },
      { day: 'Tuesday', do: 'strength', text: 'Full body, moderate loads.' },
      { day: 'Wednesday', do: 'conditioning', text: 'Long efforts on the rower.' },
      { day: 'Thursday', do: 'recovery', text: 'Sauna, plunge and an hour of quiet.' },
      { day: 'Friday', do: null, text: 'Nothing booked.' },
      { day: 'Saturday', do: 'conditioning', text: 'Sleds, carries and the bike.' },
      { day: 'Sunday', do: null, text: 'Nothing booked.' },
    ],
  },
  {
    id: 'back',
    goal: 'Come back after a break',
    text: 'Two light strength sessions and one easy conditioning session, with a quiet day after each. Loads go up when the week feels easy, not before.',
    days: [
      { day: 'Monday', do: 'strength', text: 'Technique with light loads.' },
      { day: 'Tuesday', do: null, text: 'A walk is enough.' },
      { day: 'Wednesday', do: 'conditioning', text: 'A pace at which you can still talk.' },
      { day: 'Thursday', do: null, text: 'Nothing booked.' },
      { day: 'Friday', do: 'strength', text: 'The same lifts as Monday. See how they feel.' },
      { day: 'Saturday', do: 'recovery', text: 'Sauna, a short plunge, a long rest.' },
      { day: 'Sunday', do: null, text: 'Nothing booked.' },
    ],
  },
];
