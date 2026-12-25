/**
 * Pictures in public/photos, each as AVIF and WebP, 800 and 1600 pixels wide, some also 2400. Those with
 * a `source` are free-licence Unsplash photographs (https://unsplash.com/license), graded
 * into the light of the club; the others were made for this site with an image generator.
 */
export const photos = {
  pull: { w: 1600, h: 1067, alt: 'Athlete pulling himself up to a bar, seen from behind', source: 'photo-1605296867424-35fc25c9212a' },
  bar: { w: 2400, h: 1350, alt: 'Knurled grip of a barbell with chalk dust in front of lit onyx' },
  sled: { w: 2400, h: 1350, alt: 'Loaded sled on black turf in red light' },
  plunge: { w: 2400, h: 1350, alt: 'Edge of the cold plunge, lit blue from below' },
  notebook: { w: 2400, h: 1350, alt: 'Open training notebook, a pen and a stopwatch on a bar of lit onyx' },
  lockers: { w: 2400, h: 1350, alt: 'Changing room with walnut lockers and a wall of lit onyx' },
  team: { w: 2400, h: 1350, alt: 'Three athletes in the strength hall, and a coach with an open notebook' },
  trainer: { w: 1600, h: 2000, alt: 'Coach writing in a notebook in front of a wall of lit onyx' },
  weights: { w: 1600, h: 2000, alt: 'Athlete with a dumbbell in each hand, ready for the first test' },
  lifter: { w: 1600, h: 2000, alt: 'Athlete holding a heavy barbell at the top of a lift' },
  squat: { w: 1600, h: 1600, alt: 'Athlete at the bottom of a heavy squat, lit amber from behind' },
  carry: { w: 1600, h: 2000, alt: 'Athlete walking with a heavy kettlebell in each hand, lit red from behind' },
  breathe: { w: 1600, h: 2000, alt: 'Athlete after the cold plunge, eyes closed, a towel round his neck' },
} as const satisfies Record<string, { w: number; h: number; alt: string; source?: string }>;
export type PhotoId = keyof typeof photos;
