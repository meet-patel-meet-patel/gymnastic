/** Shared shapes and the work list: kept free of the field code so the main thread stays light. */
export interface Part {
  name: 'skin' | 'tank' | 'shorts' | 'hair';
  position: Float32Array;
  normal: Float32Array;
  /** Baked ambient occlusion, 0 (closed) … 1 (open). */
  ao: Float32Array;
  index: Uint32Array;
}

export type Box = [number, number, number, number, number, number];

export interface Job {
  name: Part['name'];
  box: Box;
  cell: number;
}

/**
 * The work, cut into independent jobs. Large parts are split into y-slabs that
 * overlap by two samples: surface nets only emits quads on interior lattice
 * edges, so each edge belongs to exactly one slab and the seams close.
 */
export function jobs(): Job[] {
  const slab = (name: Part['name'], box: Box, cell: number, n: number): Job[] => {
    const steps = Math.ceil((box[4] - box[1]) / cell);
    return Array.from({ length: n }, (_, s) => {
      const a = Math.max(0, Math.round((steps * s) / n) - 2);
      const b = Math.round((steps * (s + 1)) / n);
      return { name, box: [box[0], box[1] + a * cell, box[2], box[3], box[1] + b * cell, box[5]] as Box, cell };
    });
  };
  return [
    ...slab('skin', [-0.34, 0.36, -0.17, 0.34, 1.84, 0.2], 0.005, 3),
    ...slab('tank', [-0.23, 0.86, -0.17, 0.23, 1.58, 0.17], 0.0055, 2),
    ...slab('shorts', [-0.25, 0.6, -0.19, 0.25, 1.05, 0.17], 0.006, 1),
    ...slab('hair', [-0.12, 1.55, -0.16, 0.12, 1.87, 0.17], 0.0035, 1),
  ];
}

