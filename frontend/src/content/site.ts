/**
 * Site-wide facts. Everything here is placeholder copy for the OSSA concept —
 * replace with the real venue's details before launch.
 */
export interface NavItem {
  id: string;
  numeral: string;
  label: string;
  blurb: string;
}

export const site = {
  name: 'OSSA',
  descriptor: 'Private Performance House',
  tagline: 'Built on bone.',
  motto: ['Train', 'Perform', 'Belong'],
  email: 'membership@ossa.example',
  address: ['14 Foundry Lane', 'Old Quarter'],
  hours: [
    { days: 'Monday – Friday', time: '05:00 – 23:00' },
    { days: 'Saturday – Sunday', time: '07:00 – 21:00' },
  ],
  /** Optional: POST target for the application form. Unset = prepared email. */
  applicationEndpoint: (import.meta.env.VITE_APPLICATION_ENDPOINT as string | undefined) ?? '',
} as const;

export const nav: NavItem[] = [
  { id: 'services', numeral: 'I', label: 'Services', blurb: 'Group classes, strength, personal training, events.' },
  { id: 'method', numeral: 'II', label: 'Method', blurb: 'Assess. Build. Coach. Progress.' },
  { id: 'journey', numeral: 'III', label: 'First 30 Days', blurb: 'From consultation to your first review.' },
  { id: 'schedule', numeral: 'IV', label: 'Weekly Plan', blurb: 'Six days of training, one of recovery.' },
  { id: 'membership', numeral: 'V', label: 'Membership', blurb: 'Essential, Performance, Private.' },
  { id: 'house', numeral: 'VI', label: 'The House', blurb: 'Come and see the floor.' },
];
