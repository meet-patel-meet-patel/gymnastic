import {
  Box3,
  BoxGeometry,
  CatmullRomCurve3,
  CircleGeometry,
  CylinderGeometry,
  DoubleSide,
  Group,
  LatheGeometry,
  Mesh,
  MeshStandardMaterial,
  RingGeometry,
  SphereGeometry,
  TorusGeometry,
  TubeGeometry,
  Vector2,
  Vector3,
  type BufferGeometry,
  type Material,
  type Object3D,
  type Texture,
} from 'three';
import type { ObjectKind } from '@/content/programmes';
import { fillBody } from './body/build';
import { contactShadow, knurl, medallion, plateFace, stoneNoise, woodGrain } from './textures';

/** A built instrument, normalised so every kind sits at the origin at a comparable size. */
export interface Built {
  group: Group;
  /** Lowest point after normalisation (for the contact shadow). */
  floor: number;
  /** Rough footprint radius. */
  radius: number;
  /** Whether it stands on a surface or hangs free. */
  grounded: boolean;
  /** Home rotation (x, y) before any interaction. */
  home: { x: number; y: number };
  /** Per-frame motion that belongs to the object itself. */
  update?: (t: number) => void;
  /** Resolves once geometry built off the main thread has been added. */
  ready?: Promise<void>;
}

const TAU = Math.PI * 2;

/* ---------------------------------------------------------------- materials */
const iron = () => new MeshStandardMaterial({ color: 0x23231f, metalness: 0.92, roughness: 0.4 });
const steel = () => new MeshStandardMaterial({ color: 0xd2d2cd, metalness: 1, roughness: 0.2 });
const brass = () => new MeshStandardMaterial({ color: 0xc2a15f, metalness: 1, roughness: 0.28 });

/** Scale to `size` (largest dimension of `focus` or the whole group) and centre. */
function normalise(group: Group, size: number, focus?: Box3): { floor: number; radius: number } {
  const box = focus ?? new Box3().setFromObject(group);
  const dims = box.getSize(new Vector3());
  const centre = box.getCenter(new Vector3());
  const k = size / Math.max(dims.x, dims.y, dims.z);
  group.children.forEach((c) => c.position.sub(centre));
  group.scale.setScalar(k);
  return { floor: (box.min.y - centre.y) * k, radius: (Math.max(dims.x, dims.z) / 2) * k };
}

function wrap(group: Group): Group {
  const outer = new Group();
  outer.add(group);
  return outer;
}

/* -------------------------------------------------------------------- plate */
function plate(radius: number, thickness: number, weight: string): Group {
  const g = new Group();
  const bevel = Math.min(thickness * 0.34, 0.04);
  const hole = 0.112;
  const profile = [
    new Vector2(hole, -thickness / 2),
    new Vector2(radius - bevel, -thickness / 2),
    new Vector2(radius, -thickness / 2 + bevel),
    new Vector2(radius, thickness / 2 - bevel),
    new Vector2(radius - bevel, thickness / 2),
    new Vector2(hole, thickness / 2),
  ];
  const body = new Mesh(new LatheGeometry(profile, 128), Object.assign(iron(), { side: DoubleSide }));
  body.rotation.x = Math.PI / 2;
  g.add(body);

  const face = plateFace(weight);
  const faceMat = new MeshStandardMaterial({
    map: face.map,
    bumpMap: face.bump,
    bumpScale: 2.2,
    metalness: 0.85,
    roughness: 0.46,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const geo = new RingGeometry(hole + 0.004, radius - bevel, 128, 1);
  const front = new Mesh(geo, faceMat);
  front.position.z = thickness / 2 + 0.0006;
  const back = new Mesh(geo, faceMat);
  back.rotation.y = Math.PI;
  back.position.z = -(thickness / 2 + 0.0006);
  g.add(front, back);
  return g;
}

/** One loaded end of the bar: plates run outward along +z from the shoulder. */
function plateEnd(): Group {
  const g = new Group();
  const stack: Array<{ r: number; t: number; w: string }> = [
    { r: 1, t: 0.22, w: '20.00' },
    { r: 1, t: 0.22, w: '20.00' },
    { r: 0.74, t: 0.13, w: '10.00' },
    { r: 0.54, t: 0.1, w: '5.00' },
  ];
  let z = 0;
  stack.forEach((p, i) => {
    z += i === 0 ? 0 : stack[i - 1]!.t / 2 + p.t / 2;
    const m = plate(p.r, p.t, p.w);
    m.position.z = z;
    g.add(m);
  });
  const end = z + stack[stack.length - 1]!.t / 2;
  const start = -stack[0]!.t / 2;

  const shoulder = new Mesh(new CylinderGeometry(0.165, 0.165, 0.06, 56), steel());
  shoulder.rotation.x = Math.PI / 2;
  shoulder.position.z = start - 0.03;
  const sleeveLen = end + 0.45 - (start - 0.06);
  const sleeve = new Mesh(new CylinderGeometry(0.108, 0.108, sleeveLen, 48), steel());
  sleeve.rotation.x = Math.PI / 2;
  sleeve.position.z = start - 0.06 + sleeveLen / 2;
  const collar = new Mesh(new CylinderGeometry(0.19, 0.19, 0.22, 56), brass());
  collar.rotation.x = Math.PI / 2;
  collar.position.z = end + 0.11;
  const collarRing = new Mesh(new TorusGeometry(0.19, 0.012, 12, 56), brass());
  collarRing.position.z = end + 0.22;
  g.add(shoulder, sleeve, collar, collarRing);
  return g;
}

function buildPlate(): Built {
  const g = new Group();
  const gap = 2.1; // shoulder-to-centre distance, in plate radii
  const right = plateEnd();
  right.position.z = gap;
  const left = plateEnd();
  left.rotation.y = Math.PI;
  left.position.z = -gap;
  const shaft = new Mesh(
    new CylinderGeometry(0.052, 0.052, gap * 2, 32),
    new MeshStandardMaterial({ color: 0xcfcfca, metalness: 1, roughness: 0.34, bumpMap: knurl(), bumpScale: 2.5 }),
  );
  shaft.rotation.x = Math.PI / 2;
  g.add(left, right, shaft);

  const root = wrap(g);
  const n = normalise(g, 3.7);
  // bar runs mostly across the frame, outer plate faces turned toward camera
  return { group: root, ...n, grounded: false, home: { x: 0.16, y: 1.15 } };
}

/* --------------------------------------------------------------- kettlebell */
function buildKettlebell(): Built {
  const g = new Group();
  const body: Vector2[] = [new Vector2(0, -0.85)];
  const from = -Math.asin(0.85);
  const steps = 40;
  for (let i = 0; i <= steps; i++) {
    const a = from + (i / steps) * (Math.PI / 2 - from);
    body.push(new Vector2(Math.max(0.0001, Math.cos(a)), Math.sin(a)));
  }
  const mat = new MeshStandardMaterial({ color: 0x131311, metalness: 0.78, roughness: 0.36 });
  const ball = new Mesh(new LatheGeometry(body, 96), Object.assign(mat, { side: DoubleSide }));
  g.add(ball);

  const curve = new CatmullRomCurve3([
    new Vector3(-0.5, 0.74, 0),
    new Vector3(-0.62, 1.2, 0),
    new Vector3(-0.42, 1.66, 0),
    new Vector3(0, 1.8, 0),
    new Vector3(0.42, 1.66, 0),
    new Vector3(0.62, 1.2, 0),
    new Vector3(0.5, 0.74, 0),
  ]);
  const handle = new Mesh(new TubeGeometry(curve, 120, 0.135, 28, false), mat);
  g.add(handle);

  const disc = new Mesh(
    new CircleGeometry(0.34, 64),
    new MeshStandardMaterial({ map: medallion('24'), metalness: 0.9, roughness: 0.32, polygonOffset: true, polygonOffsetFactor: -2 }),
  );
  disc.position.set(0, 0.12, 0.985);
  disc.lookAt(0, 0.12, 3);
  // Sit the medallion on the sphere's surface.
  disc.position.z = Math.sqrt(1 - 0.12 * 0.12) + 0.004;
  g.add(disc);

  const root = wrap(g);
  const n = normalise(g, 3.5);
  return { group: root, ...n, grounded: true, home: { x: 0.04, y: 0.5 } };
}

/* -------------------------------------------------------------------- rings */
function buildRings(): Built {
  const g = new Group();
  const w = woodGrain();
  const wood = new MeshStandardMaterial({ map: w.map, bumpMap: w.bump, bumpScale: 1.2, color: 0xc9a06a, roughness: 0.58, metalness: 0 });
  const strap = new MeshStandardMaterial({ color: 0xd9d1bd, roughness: 0.92, metalness: 0 });
  const brassM = brass();

  const pair = new Group();
  [-1, 1].forEach((side) => {
    const hang = new Group();
    hang.position.set(side * 1.12, 0, 0);
    const ring = new Mesh(new TorusGeometry(1, 0.11, 40, 120), wood);
    hang.add(ring);

    const anchor = new Group();
    anchor.position.set(0, 1.1, 0);
    anchor.rotation.z = -side * 0.05;
    const band = new Mesh(new BoxGeometry(0.17, 4.6, 0.018), strap);
    band.position.y = 2.3;
    const buckle = new Mesh(new BoxGeometry(0.3, 0.42, 0.07), brassM);
    buckle.position.y = 1.15;
    const slot = new Mesh(new BoxGeometry(0.17, 0.2, 0.09), new MeshStandardMaterial({ color: 0x1a1812, roughness: 0.8 }));
    slot.position.y = 1.15;
    anchor.add(band, buckle, slot);
    hang.add(anchor);
    pair.add(hang);
  });
  g.add(pair);

  const root = wrap(g);
  // Frame the rings only; straps leave the top of the canvas.
  const focus = new Box3(new Vector3(-2.3, -1.15, -0.2), new Vector3(2.3, 1.15, 0.2));
  const n = normalise(g, 3.9, focus);
  // Hang the whole assembly from a point above the frame so it can sway.
  return {
    group: root,
    ...n,
    grounded: false,
    home: { x: 0.1, y: 0.0 },
    update: (t) => {
      g.rotation.z = Math.sin(t * 0.7) * 0.035;
      pair.children.forEach((c, i) => {
        c.rotation.y = Math.sin(t * 0.5 + i * 1.4) * 0.28;
      });
    },
  };
}

/* ------------------------------------------------------------------- stones */
function hash(x: number, y: number, z: number): number {
  const h = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return h - Math.floor(h);
}
function noise3(x: number, y: number, z: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const zi = Math.floor(z);
  const s = (t: number) => t * t * (3 - 2 * t);
  const xf = s(x - xi);
  const yf = s(y - yi);
  const zf = s(z - zi);
  const l = (a: number, b: number, t: number) => a + (b - a) * t;
  const c = (dx: number, dy: number, dz: number) => hash(xi + dx, yi + dy, zi + dz);
  return l(
    l(l(c(0, 0, 0), c(1, 0, 0), xf), l(c(0, 1, 0), c(1, 1, 0), xf), yf),
    l(l(c(0, 0, 1), c(1, 0, 1), xf), l(c(0, 1, 1), c(1, 1, 1), xf), yf),
    zf,
  );
}

function stone(rx: number, ry: number, rz: number, seed: number, material: Material): Mesh {
  const geo = new SphereGeometry(1, 72, 52);
  const p = geo.attributes.position!;
  const v = new Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const n = (noise3(v.x * 1.6 + seed, v.y * 1.6, v.z * 1.6 + seed) - 0.5) * 0.18 + (noise3(v.x * 4.4, v.y * 4.4 + seed, v.z * 4.4) - 0.5) * 0.05;
    v.multiplyScalar(1 + n);
    v.x *= rx;
    v.y *= ry;
    v.z *= rz;
    p.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  return new Mesh(geo, material);
}

function buildStones(): Built {
  const g = new Group();
  const relief = stoneNoise();
  const dark = new MeshStandardMaterial({ color: 0x24241f, roughness: 0.52, metalness: 0.08, bumpMap: relief, bumpScale: 2 });
  const warm = new MeshStandardMaterial({ color: 0x8c8473, roughness: 0.82, metalness: 0, bumpMap: relief, bumpScale: 2.6 });
  const spec: Array<[number, number, number, number, number, number, Material]> = [
    [1.3, 0.44, 1.08, 0, 0.3, 11, dark],
    [1.02, 0.37, 0.88, 0.1, 1.4, 23, dark],
    [0.8, 0.31, 0.68, -0.08, 2.4, 37, warm],
    [0.5, 0.27, 0.44, 0.05, 0.6, 51, dark],
  ];
  let y = 0;
  spec.forEach(([rx, ry, rz, ox, rot, seed, m], i) => {
    const s = stone(rx, ry, rz, seed, m);
    y += i === 0 ? ry : spec[i - 1]![1] * 0.78 + ry * 0.86;
    s.position.set(ox, y, 0);
    s.rotation.y = rot;
    s.rotation.z = (i % 2 ? 1 : -1) * 0.035;
    g.add(s);
  });
  const root = wrap(g);
  const n = normalise(g, 3.6);
  return { group: root, ...n, grounded: true, home: { x: 0.05, y: 0.4 } };
}

/* ------------------------------------------------------------------- public */
/* --------------------------------------------------------------------- body */
function buildBody(): Built {
  const inner = new Group();
  return { group: wrap(inner), floor: 0, radius: 1, grounded: false, home: { x: 0, y: 0 }, ready: fillBody(inner) };
}

export function buildObject(kind: ObjectKind): Built {
  switch (kind) {
    case 'body':
      return buildBody();
    case 'plate':
      return buildPlate();
    case 'kettlebell':
      return buildKettlebell();
    case 'rings':
      return buildRings();
    case 'stones':
      return buildStones();
  }
}

export { contactShadow };

/** Dispose geometries, materials and any textures they hold. */
export function disposeObject(root: Object3D): void {
  root.traverse((o) => {
    const mesh = o as Mesh<BufferGeometry, Material | Material[]>;
    if (!mesh.isMesh) return;
    mesh.geometry.dispose();
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    mats.forEach((m) => {
      Object.values(m).forEach((val) => {
        if (val && (val as Texture).isTexture) (val as Texture).dispose();
      });
      m.dispose();
    });
  });
}

/** Apply anisotropic filtering to every texture under a root. */
export function setAnisotropy(root: Object3D, level: number): void {
  root.traverse((o) => {
    const mesh = o as Mesh<BufferGeometry, Material | Material[]>;
    if (!mesh.isMesh) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    mats.forEach((m) => {
      Object.values(m).forEach((val) => {
        if (val && (val as Texture).isTexture) (val as Texture).anisotropy = level;
      });
    });
  });
}

export { TAU };
