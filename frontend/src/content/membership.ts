export type TierId = 'entree' | 'residence' | 'patron';

export interface Tier {
  id: TierId;
  numeral: string;
  name: string;
  line: string;
  /** Indicative monthly rate, in `currency`. */
  monthly: number;
  features: ReadonlyArray<string>;
}

/** Indicative rates — membership is by application. Replace with real pricing. */
export const currency = 'EUR';
/** Annual terms bill ten months for twelve. */
export const annualMonths = 10;

export const tiers: ReadonlyArray<Tier> = [
  {
    id: 'entree',
    numeral: 'i',
    name: 'Essential',
    line: 'The house, in the quiet hours.',
    monthly: 190,
    features: [
      'Weekday access, 10:00 – 16:00',
      'Open floor and Cursus Lane',
      'Two coached sessions each month',
      'Thermal suite, once a week',
      'Baseline assessment on joining',
    ],
  },
  {
    id: 'residence',
    numeral: 'ii',
    name: 'Performance',
    line: 'The whole house, every day.',
    monthly: 360,
    features: [
      'Daily access, from opening to close',
      'All four programmes',
      'Quarterly measured assessments',
      'Thermal suite, unlimited',
      'Two guest passes each year',
    ],
  },
  {
    id: 'patron',
    numeral: 'iii',
    name: 'Private / Elite',
    line: 'The house, with a coach beside you.',
    monthly: 820,
    features: [
      'Everything in Residence',
      'Private coaching, twice a week',
      'The Atelier, reserved for you',
      'Priority booking in every room',
      'Annual performance review with the Head Coach',
    ],
  },
];
