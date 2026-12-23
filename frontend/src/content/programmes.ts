export type ObjectKind = 'plate' | 'kettlebell' | 'rings' | 'stones' | 'body';
export type ProgrammeId = 'robur' | 'cursus' | 'anima' | 'quies';

export interface Programme {
  id: ProgrammeId;
  numeral: string;
  name: string;
  translation: string;
  etymology: string;
  kind: ObjectKind;
  lede: string;
  body: string;
  facts: ReadonlyArray<{ label: string; value: string }>;
}

export const programmes: ReadonlyArray<Programme> = [
  {
    id: 'robur',
    numeral: '01',
    name: 'Robur',
    translation: 'Strength',
    etymology: 'Latin — oak; force; the hard heart of a tree.',
    kind: 'plate',
    lede: 'Heavy, patient, exact.',
    body: 'Olympic lifting and strength foundations on calibrated iron. Technique is taught before load is added — and load is added only when technique has earned it.',
    facts: [
      { label: 'Format', value: 'Coached, six athletes at most' },
      { label: 'Session', value: '60 minutes' },
      { label: 'Instrument', value: 'Calibrated iron, 0.5 – 25 kg' },
      { label: 'Rhythm', value: 'Twelve-week cycles' },
    ],
  },
  {
    id: 'cursus',
    numeral: '02',
    name: 'Cursus',
    translation: 'Conditioning',
    etymology: 'Latin — the course; a running; a path taken.',
    kind: 'kettlebell',
    lede: 'An engine built to last.',
    body: 'Intervals, carries, sled work and the thirty-metre lane. Capacity is trained on purpose, tested every quarter, and never confused with exhaustion.',
    facts: [
      { label: 'Format', value: 'Coached, eight athletes at most' },
      { label: 'Session', value: '45 minutes' },
      { label: 'Instrument', value: 'Kettlebells, sleds, rowers' },
      { label: 'Rhythm', value: 'Quarterly capacity tests' },
    ],
  },
  {
    id: 'anima',
    numeral: '03',
    name: 'Anima',
    translation: 'Mobility & breath',
    etymology: 'Latin — breath; the animating spirit.',
    kind: 'rings',
    lede: 'Range, and the breath that governs it.',
    body: 'Gymnastic rings, floor work and paced breathing. Anima restores the range that heavy training borrows, and teaches the control to keep it.',
    facts: [
      { label: 'Format', value: 'Small group or private' },
      { label: 'Session', value: '50 minutes' },
      { label: 'Instrument', value: 'Rings, bands, the Sanctum floor' },
      { label: 'Rhythm', value: 'Pairs with Robur' },
    ],
  },
  {
    id: 'quies',
    numeral: '04',
    name: 'Quies',
    translation: 'Recovery',
    etymology: 'Latin — rest; stillness; the quiet after.',
    kind: 'stones',
    lede: 'Heat, cold, and quiet.',
    body: 'Thermal rooms, a cold plunge and a silent lounge — scheduled with the same discipline as the session before. Recovery is part of the programme, not the reward after it.',
    facts: [
      { label: 'Format', value: 'Self-guided or hosted' },
      { label: 'Session', value: 'Open access' },
      { label: 'Instrument', value: 'Heat, cold, stillness' },
      { label: 'Rhythm', value: 'Booked like training' },
    ],
  },
];
