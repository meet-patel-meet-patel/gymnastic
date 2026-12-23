import type { ProgrammeId } from './programmes';

/**
 * Member stories are published ONLY from real, consented content.
 * `consent: true` is a deliberate type-level reminder — a story cannot be added
 * to these arrays without asserting that the member agreed in writing.
 *
 * Both arrays ship empty. While they are empty the site shows The Register
 * (see `components/sections/Register.tsx`) instead of invented results.
 */
export interface MemberJourney {
  id: string;
  name: string;
  programme: ProgrammeId;
  /** e.g. "Twelve weeks" */
  duration: string;
  summary: string;
  measures: ReadonlyArray<{ label: string; before: string; after: string }>;
  /** Photography slots, see `content/photography.ts`. */
  photoBefore?: string;
  photoAfter?: string;
  consent: true;
}

export interface MemberVoice {
  id: string;
  quote: string;
  name: string;
  context: string;
  consent: true;
}

export const journeys: ReadonlyArray<MemberJourney> = [];
export const voices: ReadonlyArray<MemberVoice> = [];
