/**
 * A lean male figure described as a signed distance field, in metres:
 * y up, floor at 0, facing +z. Muscle masses are ellipsoids and tapered
 * cones joined with polynomial smooth-min; the blend radius of each one sets
 * how crisp its separation reads. Everything is mirror-symmetric (evaluated on
 * |x|) except the hair noise. Plain functions only — this runs in a worker.
 */

type V3 = [number, number, number];
export type Tag = 'torso' | 'hip' | 'neck' | 'head' | 'arm' | 'leg';

interface Prim {
  d: (x: number, y: number, z: number) => number;
  k: number;
  sub: boolean;
  tag: Tag;
  lo: V3;
  hi: V3;
}

/* ------------------------------------------------------------------ maths */
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a: V3, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s];
const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
const norm = (a: V3): V3 => mul(a, 1 / len(a));
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

export function smin(a: number, b: number, k: number): number {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}
const smax = (a: number, b: number, k: number) => -smin(-a, -b, k);

/** Orthonormal frame whose local y is `axis`. */
function frame(axis: V3): [V3, V3, V3] {
  const y = norm(axis);
  let x = cross(y, [0, 0, 1]);
  if (len(x) < 1e-4) x = [1, 0, 0];
  x = norm(x);
  return [x, y, cross(x, y)];
}

/* ------------------------------------------------------------- primitives */
function ellipsoid(c: V3, r: V3, axis: V3, tag: Tag, k: number, sub = false): Prim {
  const [ux, uy, uz] = frame(axis);
  const ext = [0, 1, 2].map((i) => Math.hypot(r[0] * ux[i]!, r[1] * uy[i]!, r[2] * uz[i]!));
  return {
    tag,
    k,
    sub,
    lo: [c[0] - ext[0]!, c[1] - ext[1]!, c[2] - ext[2]!],
    hi: [c[0] + ext[0]!, c[1] + ext[1]!, c[2] + ext[2]!],
    d: (x, y, z) => {
      const px = x - c[0];
      const py = y - c[1];
      const pz = z - c[2];
      const lx = (px * ux[0] + py * ux[1] + pz * ux[2]) / r[0];
      const ly = (px * uy[0] + py * uy[1] + pz * uy[2]) / r[1];
      const lz = (px * uz[0] + py * uz[1] + pz * uz[2]) / r[2];
      const k0 = Math.hypot(lx, ly, lz);
      const k1 = Math.hypot(lx / r[0], ly / r[1], lz / r[2]);
      return k1 < 1e-9 ? -Math.min(r[0], r[1], r[2]) : (k0 * (k0 - 1)) / k1;
    },
  };
}

const ell = (c: V3, r: V3, tag: Tag, k: number, axis: V3 = [0, 1, 0]) => ellipsoid(c, r, axis, tag, k);

/** A muscle belly stretched between two points. */
function muscle(a: V3, b: V3, rx: number, rz: number, tag: Tag, k: number): Prim {
  const ab: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  return ellipsoid(mul(add(a, b), 0.5), [rx, len(ab) / 2, rz], ab, tag, k);
}

/** Tapered capsule (Quilez' round cone). */
function cone(a: V3, b: V3, r1: number, r2: number, tag: Tag, k: number, sub = false): Prim {
  const ba: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const l2 = ba[0] * ba[0] + ba[1] * ba[1] + ba[2] * ba[2];
  const rr = r1 - r2;
  const a2 = l2 - rr * rr;
  const il2 = 1 / l2;
  const m = Math.max(r1, r2);
  return {
    tag,
    k,
    sub,
    lo: [Math.min(a[0], b[0]) - m, Math.min(a[1], b[1]) - m, Math.min(a[2], b[2]) - m],
    hi: [Math.max(a[0], b[0]) + m, Math.max(a[1], b[1]) + m, Math.max(a[2], b[2]) + m],
    d: (x, y, z) => {
      const pax = x - a[0];
      const pay = y - a[1];
      const paz = z - a[2];
      const yy = pax * ba[0] + pay * ba[1] + paz * ba[2];
      const zz = yy - l2;
      const xvx = pax * l2 - ba[0] * yy;
      const xvy = pay * l2 - ba[1] * yy;
      const xvz = paz * l2 - ba[2] * yy;
      const x2 = xvx * xvx + xvy * xvy + xvz * xvz;
      const y2 = yy * yy * l2;
      const z2 = zz * zz * l2;
      const kk = Math.sign(rr) * rr * rr * x2;
      if (Math.sign(zz) * a2 * z2 > kk) return Math.sqrt(x2 + z2) * il2 - r2;
      if (Math.sign(yy) * a2 * y2 < kk) return Math.sqrt(x2 + y2) * il2 - r1;
      return (Math.sqrt(x2 * a2 * il2) + yy * rr) * il2 - r1;
    },
  };
}

const sphere = (c: V3, r: number, tag: Tag, k: number, sub = false) => cone(c, [c[0], c[1] + 1e-4, c[2]], r, r, tag, k, sub);

/* ---------------------------------------------------------------- anatomy */
/** Head pitches forward around this pivot: the bowed, inward look of the reference. */
const HEAD_PIVOT: V3 = [0, 1.6, -0.015]; // atlas: where a nod turns
const HEAD_PITCH = 0.3;
/** Seats the head lower on the neck. */
const HEAD_DROP = 0.005;
const HC = Math.cos(HEAD_PITCH);
const HS = Math.sin(HEAD_PITCH);

function anatomy(): Prim[] {
  const P: Prim[] = [];

  /* torso */
  P.push(ell([0, 1.285, -0.01], [0.148, 0.175, 0.104], 'torso', 0.06));
  P.push(ell([0, 1.385, -0.006], [0.16, 0.075, 0.094], 'torso', 0.05));
  P.push(ell([0, 1.12, -0.006], [0.126, 0.1, 0.088], 'torso', 0.06));
  P.push(ell([0, 1.02, -0.002], [0.134, 0.085, 0.09], 'torso', 0.05));
  P.push(ell([0.07, 1.33, 0.071], [0.08, 0.058, 0.042], 'torso', 0.024, [-0.296, 0.955, 0])); // pectoral
  P.push(ell([0.122, 1.26, -0.045], [0.048, 0.13, 0.062], 'torso', 0.04, [0.28, 0.96, 0])); // latissimus
  P.push(ell([0.118, 1.05, 0.014], [0.04, 0.075, 0.06], 'torso', 0.04)); // oblique
  P.push(ell([0, 1.14, 0.061], [0.07, 0.16, 0.035], 'torso', 0.035)); // rectus abdominis
  P.push(muscle([0.025, 1.565, -0.035], [0.175, 1.478, -0.03], 0.036, 0.042, 'torso', 0.03)); // upper trapezius
  P.push(ell([0, 1.38, -0.074], [0.085, 0.09, 0.035], 'torso', 0.04)); // mid trapezius
  P.push(ell([0.085, 1.355, -0.087], [0.055, 0.065, 0.028], 'torso', 0.03, [0.15, 1, 0])); // infraspinatus
  P.push(ell([0.03, 1.1, -0.074], [0.028, 0.14, 0.03], 'torso', 0.025)); // erector spinae
  P.push(ell([0, 0.94, -0.01], [0.155, 0.095, 0.1], 'hip', 0.05)); // pelvis
  P.push(ell([0.07, 0.9, -0.064], [0.08, 0.085, 0.065], 'hip', 0.04)); // gluteus
  // tendinous lines of the abdomen and the sternal groove
  P.push(cone([0, 1.36, 0.098], [0, 1.0, 0.095], 0.0045, 0.0045, 'torso', 0.012, true));
  for (const y of [1.19, 1.12, 1.05]) P.push(cone([0, y, 0.098], [0.062, y + 0.008, 0.088], 0.004, 0.003, 'torso', 0.012, true));

  /* neck */
  P.push(cone([0, 1.44, -0.02], [0, 1.585, 0.0], 0.068, 0.056, 'neck', 0.04));
  P.push(cone([0.04, 1.585, 0.0], [0.012, 1.455, 0.055], 0.015, 0.013, 'neck', 0.02)); // sternocleidomastoid
  P.push(sphere([0, 1.53, 0.05], 0.012, 'neck', 0.02)); // larynx

  /* head (evaluated in the pitched head frame) */
  P.push(ell([0, 1.705, -0.012], [0.073, 0.088, 0.097], 'head', 0.03));
  P.push(ell([0, 1.65, 0.026], [0.062, 0.078, 0.074], 'head', 0.03));
  P.push(cone([0.058, 1.628, -0.01], [0.026, 1.576, 0.058], 0.019, 0.017, 'head', 0.022)); // jaw
  P.push(ell([0, 1.576, 0.07], [0.024, 0.017, 0.017], 'head', 0.018)); // chin
  P.push(ell([0.047, 1.656, 0.058], [0.025, 0.014, 0.022], 'head', 0.02)); // cheekbone
  P.push(cone([0, 1.692, 0.094], [0.042, 1.692, 0.084], 0.01, 0.009, 'head', 0.018)); // brow
  P.push(sphere([0.031, 1.666, 0.103], 0.016, 'head', 0.012, true)); // orbit
  P.push(ell([0.031, 1.666, 0.08], [0.0125, 0.0125, 0.0125], 'head', 0.006)); // eye
  P.push(cone([0, 1.684, 0.094], [0, 1.632, 0.114], 0.0075, 0.011, 'head', 0.012)); // nose
  P.push(ell([0.011, 1.631, 0.104], [0.009, 0.007, 0.008], 'head', 0.008)); // ala
  P.push(ell([0, 1.606, 0.098], [0.021, 0.006, 0.009], 'head', 0.008)); // upper lip
  P.push(ell([0, 1.595, 0.096], [0.018, 0.007, 0.009], 'head', 0.008)); // lower lip
  P.push(cone([0, 1.6005, 0.106], [0.02, 1.6005, 0.098], 0.0016, 0.0016, 'head', 0.003, true)); // mouth
  P.push(ell([0.073, 1.656, -0.004], [0.011, 0.03, 0.019], 'head', 0.01)); // ear

  /* arm: hangs slightly away from the body, elbow soft */
  const S: V3 = [0.193, 1.425, -0.012];
  const th = 0.17;
  const u = norm([Math.sin(th), -Math.cos(th), -0.03]);
  const at = (t: number, o: V3 = [0, 0, 0]) => add(add(S, mul(u, t)), o);
  const E = at(0.295);
  P.push(ell([0.214, 1.402, -0.008], [0.046, 0.082, 0.052], 'arm', 0.022, [-0.3, 0.95, 0])); // deltoid
  P.push(ell([0.205, 1.39, 0.032], [0.032, 0.064, 0.03], 'arm', 0.016, [-0.25, 0.97, 0.15])); // anterior delt
  P.push(ell([0.203, 1.39, -0.054], [0.032, 0.064, 0.03], 'arm', 0.016, [-0.25, 0.97, -0.15])); // posterior delt
  P.push(cone(S, E, 0.033, 0.027, 'arm', 0.03));
  P.push(muscle(at(0.09, [0, 0, 0.017]), at(0.255, [0, 0, 0.02]), 0.036, 0.04, 'arm', 0.016)); // biceps
  P.push(muscle(at(0.05, [0, 0, -0.03]), at(0.225, [0, 0, -0.022]), 0.038, 0.036, 'arm', 0.016)); // triceps long
  P.push(muscle(at(0.07, [0.026, 0, -0.014]), at(0.19, [0.022, 0, -0.01]), 0.022, 0.024, 'arm', 0.012)); // triceps lateral

  const f = norm([0.1, -0.97, 0.22]);
  const W = add(E, mul(f, 0.255));
  const fa = (t: number, o: V3 = [0, 0, 0]) => add(add(E, mul(f, t)), o);
  P.push(cone(E, W, 0.03, 0.021, 'arm', 0.03));
  P.push(muscle(fa(0.01, [0.014, 0, 0.014]), fa(0.15), 0.036, 0.032, 'arm', 0.016)); // brachioradialis
  P.push(muscle(fa(0.05, [0.01, 0, -0.015]), fa(0.15), 0.026, 0.026, 'arm', 0.02)); // extensors
  P.push(sphere(add(E, [0, 0, -0.03]), 0.02, 'arm', 0.02)); // olecranon

  /* hand: palm toward the thigh, fingers loosely curled */
  const h = norm(add(f, [-0.05, 0, 0.05]));
  const [hx, , hz] = frame(h);
  const hp = (t: number, x: number, z: number): V3 => add(add(add(W, mul(h, t)), mul(hx, x)), mul(hz, z));
  P.push(ellipsoid(hp(0.045, 0, 0), [0.016, 0.048, 0.043], h, 'arm', 0.02));
  [
    [-0.027, 0.85],
    [-0.009, 1],
    [0.009, 0.95],
    [0.027, 0.78],
  ].forEach(([z, s]) => {
    const K = hp(0.088, 0, z!);
    const M = add(add(K, mul(h, 0.045 * s!)), mul(hx, -0.008));
    const T = add(add(M, mul(h, 0.034 * s!)), mul(hx, -0.018));
    P.push(cone(K, M, 0.0095, 0.0085, 'arm', 0.008));
    P.push(cone(M, T, 0.0085, 0.007, 'arm', 0.006));
  });
  const tb = hp(0.025, -0.012, 0.03);
  P.push(cone(tb, add(tb, mul(norm(add(add(mul(h, 0.7), mul(hx, -0.4)), mul(hz, 0.3))), 0.05)), 0.012, 0.008, 'arm', 0.012));

  /* leg (only to mid-shin: it never enters frame below that) */
  const H: V3 = [0.088, 0.92, 0];
  const Kn: V3 = [0.1, 0.5, 0.012];
  P.push(cone(H, Kn, 0.088, 0.05, 'leg', 0.05));
  P.push(muscle([0.095, 0.84, 0.045], [0.098, 0.55, 0.035], 0.055, 0.045, 'leg', 0.03)); // quadriceps
  P.push(ell([0.075, 0.58, 0.035], [0.038, 0.055, 0.035], 'leg', 0.025)); // vastus medialis
  P.push(muscle([0.09, 0.84, -0.04], [0.1, 0.56, -0.03], 0.05, 0.045, 'leg', 0.03)); // hamstrings
  P.push(sphere(Kn, 0.045, 'leg', 0.03));
  P.push(cone(Kn, [0.105, 0.3, 0], 0.045, 0.035, 'leg', 0.03));
  P.push(muscle([0.105, 0.47, -0.03], [0.105, 0.33, -0.02], 0.045, 0.04, 'leg', 0.03)); // calf

  return P;
}

const PRIMS = anatomy();

function aabbDist(p: Prim, x: number, y: number, z: number): number {
  const dx = Math.max(p.lo[0] - x, 0, x - p.hi[0]);
  const dy = Math.max(p.lo[1] - y, 0, y - p.hi[1]);
  const dz = Math.max(p.lo[2] - z, 0, z - p.hi[2]);
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

/** Undo the head pitch: world (y, z) → head-frame (y, z). */
function headFrame(y: number, z: number): [number, number] {
  const dy = y - HEAD_PIVOT[1];
  const dz = z - HEAD_PIVOT[2];
  return [HEAD_PIVOT[1] + HC * dy + HS * dz + HEAD_DROP, HEAD_PIVOT[2] - HS * dy + HC * dz];
}

/**
 * Spatial buckets: each lists the primitives that can influence it. A point
 * outside every listed primitive is outside the body, so skipping the rest
 * keeps the sign exact and the value exact near the surface.
 */
const B = { x0: 0, y0: 0.2, z0: -0.25, size: 0.025, nx: 16, ny: 68, nz: 20 };
function buckets(kScale: number): Prim[][] {
  const out: Prim[][] = [];
  const margin = 0.04;
  const boxes = PRIMS.map((p) => {
    if (p.tag !== 'head') return { lo: p.lo, hi: p.hi };
    // head primitives live in the pitched frame: bound their world corners
    const lo: V3 = [p.lo[0], 1e9, 1e9];
    const hi: V3 = [p.hi[0], -1e9, -1e9];
    for (const y of [p.lo[1], p.hi[1]])
      for (const z of [p.lo[2], p.hi[2]]) {
        const dy = y - HEAD_PIVOT[1];
        const dz = z - HEAD_PIVOT[2];
        const wy = HEAD_PIVOT[1] + HC * (dy - HEAD_DROP) - HS * dz;
        const wz = HEAD_PIVOT[2] + HS * (dy - HEAD_DROP) + HC * dz;
        lo[1] = Math.min(lo[1], wy);
        hi[1] = Math.max(hi[1], wy);
        lo[2] = Math.min(lo[2], wz);
        hi[2] = Math.max(hi[2], wz);
      }
    return { lo, hi };
  });
  for (let k = 0; k < B.nz; k++)
    for (let j = 0; j < B.ny; j++)
      for (let i = 0; i < B.nx; i++) {
        const bx = B.x0 + i * B.size;
        const by = B.y0 + j * B.size;
        const bz = B.z0 + k * B.size;
        out.push(
          PRIMS.filter((p, n) => {
            const { lo, hi } = boxes[n]!;
            const m = margin + p.k * kScale;
            return lo[0] - m < bx + B.size && hi[0] + m > bx && lo[1] - m < by + B.size && hi[1] + m > by && lo[2] - m < bz + B.size && hi[2] + m > bz;
          }),
        );
      }
  return out;
}
const TIGHT = buckets(1.6);
const SOFT = buckets(2.4);

function bucket(set: Prim[][], x: number, y: number, z: number): Prim[] | null {
  const i = Math.floor((x - B.x0) / B.size);
  const j = Math.floor((y - B.y0) / B.size);
  const k = Math.floor((z - B.z0) / B.size);
  if (i < 0 || j < 0 || k < 0 || i >= B.nx || j >= B.ny || k >= B.nz) return null;
  return set[i + B.nx * (j + B.ny * k)]!;
}

/** Smooth union / subtraction of the primitives whose tag passes `only`. */
function field(x: number, y: number, z: number, only: ((t: Tag) => boolean) | null, kScale: number, subs: boolean): number {
  x = Math.abs(x);
  const list = bucket(kScale > 1.6 ? SOFT : TIGHT, x, y, z);
  if (list && list.length === 0) return B.size;
  const [hy, hz] = headFrame(y, z);
  let d = 1e9;
  for (const p of list ?? PRIMS) {
    if (only && !only(p.tag)) continue;
    if (p.sub && !subs) continue;
    const head = p.tag === 'head';
    const py = head ? hy : y;
    const pz = head ? hz : z;
    const k = p.k * kScale;
    const box = aabbDist(p, x, py, pz);
    if (p.sub) {
      if (box > k - d) continue;
      d = smax(d, -p.d(x, py, pz), k);
    } else {
      if (box > d + k) continue;
      d = smin(d, p.d(x, py, pz), k);
    }
  }
  return d;
}

/* ------------------------------------------------------------------ noise */
const PERM = (() => {
  const p = Array.from({ length: 256 }, (_, i) => i);
  let s = 1337;
  for (let i = 255; i > 0; i--) {
    s = (s * 16807) % 2147483647;
    const j = s % (i + 1);
    [p[i], p[j]] = [p[j]!, p[i]!];
  }
  return Uint8Array.from([...p, ...p]);
})();
const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
function grad(h: number, x: number, y: number, z: number) {
  const g = h & 15;
  const u = g < 8 ? x : y;
  const v = g < 4 ? y : g === 12 || g === 14 ? x : z;
  return ((g & 1) === 0 ? u : -u) + ((g & 2) === 0 ? v : -v);
}
/** Perlin noise, roughly −1…1. */
export function noise(x: number, y: number, z: number): number {
  const X = Math.floor(x) & 255;
  const Y = Math.floor(y) & 255;
  const Z = Math.floor(z) & 255;
  x -= Math.floor(x);
  y -= Math.floor(y);
  z -= Math.floor(z);
  const u = fade(x);
  const v = fade(y);
  const w = fade(z);
  const A = PERM[X]! + Y;
  const AA = PERM[A]! + Z;
  const AB = PERM[A + 1]! + Z;
  const B = PERM[X + 1]! + Y;
  const BA = PERM[B]! + Z;
  const BB = PERM[B + 1]! + Z;
  const l = (a: number, b: number, t: number) => a + t * (b - a);
  return l(
    l(l(grad(PERM[AA]!, x, y, z), grad(PERM[BA]!, x - 1, y, z), u), l(grad(PERM[AB]!, x, y - 1, z), grad(PERM[BB]!, x - 1, y - 1, z), u), v),
    l(
      l(grad(PERM[AA + 1]!, x, y, z - 1), grad(PERM[BA + 1]!, x - 1, y, z - 1), u),
      l(grad(PERM[AB + 1]!, x, y - 1, z - 1), grad(PERM[BB + 1]!, x - 1, y - 1, z - 1), u),
      v,
    ),
    w,
  );
}

/* ----------------------------------------------------------------- fields */
const isTorso = (t: Tag) => t === 'torso' || t === 'hip';
const isLower = (t: Tag) => t === 'hip' || t === 'leg';
const isHead = (t: Tag) => t === 'head';

const ARMHOLE = ell([0.205, 1.36, -0.005], [0.085, 0.15, 0.13], 'torso', 0);
const FRONT_NECK = ell([0, 1.475, 0.11], [0.085, 0.1, 0.12], 'torso', 0);
const BACK_NECK = ell([0, 1.53, -0.09], [0.085, 0.065, 0.09], 'torso', 0);

export type FieldFn = (x: number, y: number, z: number) => number;

export const skin: FieldFn = (x, y, z) => field(x, y, z, null, 1, true);

/** Fitted tank: the torso with its definition softened, pushed out, and cut. */
export const tank: FieldFn = (x, y, z) => {
  const ease = clamp01((1.12 - y) / 0.22);
  const ax = Math.abs(x);
  const cut = Math.max(y - 1.555, 0.9 - y, -ARMHOLE.d(ax, y, z), -FRONT_NECK.d(ax, y, z), -BACK_NECK.d(ax, y, z));
  if (cut > 0.02) return cut;
  const shell = field(x, y, z, isTorso, 2.4, false) - (0.006 + 0.026 * ease * ease);
  return Math.max(shell, cut);
};

export const shorts: FieldFn = (x, y, z) => {
  const cut = Math.max(y - 1.02, 0.64 - y);
  if (cut > 0.02) return cut;
  const flare = clamp01((0.9 - y) / 0.22);
  return Math.max(field(x, y, z, isLower, 1.6, false) - (0.011 + 0.012 * flare), cut);
};

/** Short, dense curls: the head pushed out by layered noise, above a hairline. */
export const hair: FieldFn = (x, y, z) => {
  const [hy, hz] = headFrame(y, z);
  const line = hz > 0 ? 1.668 + 0.48 * hz : 1.668 + 0.62 * hz;
  const above = hy - line;
  if (above < -0.03) return -above;
  const crown = clamp01((hy - 1.66) / 0.14);
  const fadeIn = clamp01(above / 0.05);
  // ridged noise reads as packed curls rather than lumps
  const c1 = 1 - Math.abs(noise(x * 58, y * 58, z * 58));
  const c2 = 1 - Math.abs(noise(x * 130 + 7, y * 130, z * 130));
  const t = 0.0015 + (0.003 + 0.011 * crown + 0.009 * c1 * c1 + 0.004 * c2) * (fadeIn * fadeIn * (3 - 2 * fadeIn));
  return Math.max(field(x, y, z, isHead, 1, false) - t, -above);
};

export const scene: FieldFn = (x, y, z) => Math.min(skin(x, y, z), tank(x, y, z), shorts(x, y, z), hair(x, y, z));
