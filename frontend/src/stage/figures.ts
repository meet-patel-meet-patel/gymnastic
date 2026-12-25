/**
 * The people on the stage: photographs cut out of a black studio. `metres` is the
 * height of the whole picture, `middle` where the body stands in it (0 left, 1 right)
 * and `foot` how far the soles sit above the lower edge, in metres.
 */
export const FIGURES = {
  man: { w: 1510, h: 1470, metres: 1.94, foot: 0.02, middle: 0.448 },
  strong: { w: 721, h: 1700, metres: 1.86, foot: 0.012, middle: 0.5 },
  woman: { w: 694, h: 1700, metres: 1.74, foot: 0.012, middle: 0.5 },
  coach: { w: 497, h: 1700, metres: 1.72, foot: 0.012, middle: 0.52 },
  calm: { w: 516, h: 1700, metres: 1.86, foot: 0.012, middle: 0.52 },
} as const satisfies Record<string, { w: number; h: number; metres: number; foot: number; middle: number }>;
export type FigureId = keyof typeof FIGURES;
