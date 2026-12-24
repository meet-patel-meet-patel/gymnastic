import { club } from '@/meet/content/site';

/**
 * Facts shown around /apply and the not-found page. The address, hours and
 * email are the home page's (src/meet/content/site.ts): change them there.
 */
export interface NavItem {
  /** The section's id on the home page. */
  id: string;
  numeral: string;
  label: string;
  blurb: string;
}

export const site = {
  name: 'MEET',
  descriptor: 'Private Performance Club',
  tagline: 'Coached, by name.',
  motto: ['Train', 'Perform', 'Belong'],
  email: club.email,
  address: club.address,
  hours: club.hours,
} as const;

export const nav: NavItem[] = [
  { id: 'about', numeral: 'I', label: 'About', blurb: 'By appointment. Coached, by name. Measured.' },
  { id: 'training', numeral: 'II', label: 'Training', blurb: 'Strength, conditioning and recovery.' },
  { id: 'method', numeral: 'III', label: 'Method', blurb: 'Assess. Build. Coach. Progress.' },
  { id: 'membership', numeral: 'IV', label: 'Membership', blurb: 'Club, Performance or Private.' },
  { id: 'join', numeral: 'V', label: 'Joining', blurb: 'From a first visit to your first cycle.' },
  { id: 'contact', numeral: 'VI', label: 'Contact', blurb: 'Book a visit and see the floor.' },
];
