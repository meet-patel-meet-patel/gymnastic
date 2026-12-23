import { hair, shorts, skin, tank, type FieldFn } from './anatomy';
import type { Box, Job, Part } from './jobs';

export type { Job, Part };

/**
 * Naive surface nets over a regular grid. A coarse pass (every 4th sample)
 * skips exact evaluation far from the surface, where only the sign matters.
 */
function surfaceNets(f: FieldFn, box: Box, cell: number) {
  const [x0, y0, z0, x1, y1, z1] = box;
  const nx = Math.ceil((x1 - x0) / cell) + 1;
  const ny = Math.ceil((y1 - y0) / cell) + 1;
  const nz = Math.ceil((z1 - z0) / cell) + 1;
  const S = 4;
  const cx = Math.ceil((nx - 1) / S) + 1;
  const cy = Math.ceil((ny - 1) / S) + 1;
  const cz = Math.ceil((nz - 1) / S) + 1;
  const coarse = new Float32Array(cx * cy * cz);
  for (let k = 0; k < cz; k++)
    for (let j = 0; j < cy; j++)
      for (let i = 0; i < cx; i++) coarse[i + cx * (j + cy * k)] = f(x0 + i * S * cell, y0 + j * S * cell, z0 + k * S * cell);

  const band = S * cell * 1.8;
  const v = new Float32Array(nx * ny * nz);
  for (let k = 0; k < nz; k++)
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        const c = coarse[Math.min(cx - 1, Math.round(i / S)) + cx * (Math.min(cy - 1, Math.round(j / S)) + cy * Math.min(cz - 1, Math.round(k / S)))]!;
        v[i + nx * (j + ny * k)] = Math.abs(c) > band ? c : f(x0 + i * cell, y0 + j * cell, z0 + k * cell);
      }

  const at = (i: number, j: number, k: number) => v[i + nx * (j + ny * k)]!;
  const cellIdx = new Int32Array((nx - 1) * (ny - 1) * (nz - 1)).fill(-1);
  const pos: number[] = [];
  const CORNERS = [
    [0, 0, 0],
    [1, 0, 0],
    [0, 1, 0],
    [1, 1, 0],
    [0, 0, 1],
    [1, 0, 1],
    [0, 1, 1],
    [1, 1, 1],
  ] as const;
  const EDGES = [
    [0, 1], [2, 3], [4, 5], [6, 7],
    [0, 2], [1, 3], [4, 6], [5, 7],
    [0, 4], [1, 5], [2, 6], [3, 7],
  ] as const;
  const g = new Float32Array(8);
  for (let k = 0; k < nz - 1; k++)
    for (let j = 0; j < ny - 1; j++)
      for (let i = 0; i < nx - 1; i++) {
        let mask = 0;
        for (let c = 0; c < 8; c++) {
          const o = CORNERS[c]!;
          g[c] = at(i + o[0], j + o[1], k + o[2]);
          if (g[c]! < 0) mask |= 1 << c;
        }
        if (mask === 0 || mask === 255) continue;
        let sx = 0;
        let sy = 0;
        let sz = 0;
        let n = 0;
        for (const [a, b] of EDGES) {
          const ga = g[a]!;
          const gb = g[b]!;
          if (ga < 0 === gb < 0) continue;
          const t = ga / (ga - gb);
          const oa = CORNERS[a]!;
          const ob = CORNERS[b]!;
          sx += oa[0] + t * (ob[0] - oa[0]);
          sy += oa[1] + t * (ob[1] - oa[1]);
          sz += oa[2] + t * (ob[2] - oa[2]);
          n++;
        }
        cellIdx[i + (nx - 1) * (j + (ny - 1) * k)] = pos.length / 3;
        pos.push(x0 + (i + sx / n) * cell, y0 + (j + sy / n) * cell, z0 + (k + sz / n) * cell);
      }

  const ci = (i: number, j: number, k: number) => cellIdx[i + (nx - 1) * (j + (ny - 1) * k)]!;
  const idx: number[] = [];
  const quad = (a: number, b: number, c: number, d: number, flip: boolean) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    if (flip) idx.push(a, c, b, a, d, c);
    else idx.push(a, b, c, a, c, d);
  };
  for (let k = 1; k < nz - 1; k++)
    for (let j = 1; j < ny - 1; j++)
      for (let i = 1; i < nx - 1; i++) {
        const inside = at(i, j, k) < 0;
        if (i < nx - 1 && inside !== at(i + 1, j, k) < 0) quad(ci(i, j - 1, k - 1), ci(i, j, k - 1), ci(i, j, k), ci(i, j - 1, k), !inside);
        if (j < ny - 1 && inside !== at(i, j + 1, k) < 0) quad(ci(i - 1, j, k - 1), ci(i - 1, j, k), ci(i, j, k), ci(i, j, k - 1), !inside);
        if (k < nz - 1 && inside !== at(i, j, k + 1) < 0) quad(ci(i - 1, j - 1, k), ci(i, j - 1, k), ci(i, j, k), ci(i - 1, j, k), !inside);
      }
  return { position: new Float32Array(pos), index: new Uint32Array(idx) };
}

function shade(f: FieldFn, occluder: FieldFn, position: Float32Array, hidden?: Uint8Array) {
  const n = position.length / 3;
  const normal = new Float32Array(n * 3);
  const ao = new Float32Array(n);
  const e = 0.0012;
  for (let v = 0; v < n; v++) {
    const x = position[v * 3]!;
    const y = position[v * 3 + 1]!;
    const z = position[v * 3 + 2]!;
    if (hidden?.[v]) continue;
    // tetrahedral gradient: four samples instead of six
    const a = f(x + e, y - e, z - e);
    const b = f(x - e, y - e, z + e);
    const c = f(x - e, y + e, z - e);
    const d = f(x + e, y + e, z + e);
    let gx = a - b - c + d;
    let gy = -a - b + c + d;
    let gz = -a + b - c + d;
    const l = Math.hypot(gx, gy, gz) || 1;
    gx /= l;
    gy /= l;
    gz /= l;
    normal.set([gx, gy, gz], v * 3);
    // occlusion: how much of the whole figure crowds the normal ray
    let occ = 0;
    let w = 1;
    for (let s = 1; s <= 4; s++) {
      const hd = 0.014 * s;
      occ += Math.max(0, hd - occluder(x + gx * hd, y + gy * hd, z + gz * hd)) * w;
      w *= 0.6;
    }
    ao[v] = Math.max(0, Math.min(1, 1 - occ * 9));
  }
  return { normal, ao };
}

const FIELDS: Record<Part['name'], { f: FieldFn; occluder: FieldFn }> = {
  skin: { f: skin, occluder: (x, y, z) => Math.min(skin(x, y, z), tank(x, y, z), shorts(x, y, z)) },
  tank: { f: tank, occluder: (x, y, z) => Math.min(tank(x, y, z), skin(x, y, z)) },
  shorts: { f: shorts, occluder: (x, y, z) => Math.min(shorts(x, y, z), skin(x, y, z), tank(x, y, z)) },
  hair: { f: hair, occluder: hair },
};

export function runJob({ name, box, cell }: Job): Part {
  const { f, occluder } = FIELDS[name];
  const { position, index } = surfaceNets(f, box, cell);
  if (name !== 'skin') return { name, position, index, ...shade(f, occluder, position) };
  // skin buried under the clothing is never seen: skip its shading and drop it
  const n = position.length / 3;
  const hidden = new Uint8Array(n);
  for (let v = 0; v < n; v++) {
    const x = position[v * 3]!;
    const y = position[v * 3 + 1]!;
    const z = position[v * 3 + 2]!;
    hidden[v] = Math.min(tank(x, y, z), shorts(x, y, z)) < -0.003 ? 1 : 0;
  }
  const kept: number[] = [];
  for (let t = 0; t < index.length; t += 3) {
    if (hidden[index[t]!] && hidden[index[t + 1]!] && hidden[index[t + 2]!]) continue;
    kept.push(index[t]!, index[t + 1]!, index[t + 2]!);
  }
  return { name, position, index: new Uint32Array(kept), ...shade(f, occluder, position, hidden) };
}
