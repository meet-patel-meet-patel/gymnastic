import type { ProgrammeId } from './programmes';

export interface Coach {
  id: string;
  name: string;
  initials: string;
  role: string;
  programme: ProgrammeId;
  years: number;
  philosophy: string;
  focus: ReadonlyArray<string>;
}

/**
 * Placeholder staff for the OSSA concept. Replace with real coaches and add
 * their portraits in `content/photography.ts` (slot: `coach-<id>`).
 */
export const coaches: ReadonlyArray<Coach> = [
  {
    id: 'lindqvist',
    name: 'Mara Lindqvist',
    initials: 'ML',
    role: 'Head of Strength',
    programme: 'robur',
    years: 14,
    philosophy: 'Load is a conversation. Listen first, then add weight.',
    focus: ['Olympic lifting', 'Strength foundations', 'Return to training'],
  },
  {
    id: 'okonkwo',
    name: 'Idris Okonkwo',
    initials: 'IO',
    role: 'Conditioning Lead',
    programme: 'cursus',
    years: 11,
    philosophy: 'Fitness is what you do not notice until you need it.',
    focus: ['Interval design', 'Carries and sled work', 'Capacity testing'],
  },
  {
    id: 'verhoeven',
    name: 'Sana Verhoeven',
    initials: 'SV',
    role: 'Mobility & Breath',
    programme: 'anima',
    years: 12,
    philosophy: 'Range without control is only risk with better manners.',
    focus: ['Ring work', 'Breath pacing', 'Joint preparation'],
  },
  {
    id: 'marchetti',
    name: 'Elio Marchetti',
    initials: 'EM',
    role: 'Performance & Recovery',
    programme: 'quies',
    years: 9,
    philosophy: 'The adaptation happens in the quiet.',
    focus: ['Recovery planning', 'Thermal protocols', 'Load monitoring'],
  },
];
