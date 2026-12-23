import { BufferAttribute, BufferGeometry, Group, Mesh, MeshPhysicalMaterial } from 'three';
import { jobs, type Job, type Part } from './jobs';

let cache: Promise<Part[]> | null = null;

/** Meshes the figure once per page load, across a small pool of workers. */
export function bodyParts(): Promise<Part[]> {
  cache ??= compute().catch((err: unknown) => {
    cache = null;
    throw err;
  });
  return cache;
}

async function compute(): Promise<Part[]> {
  const queue = jobs();
  if (typeof Worker === 'undefined') {
    const { runJob } = await import('./mesher');
    return queue.map(runJob);
  }
  const size = Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1));
  const out: Part[] = [];
  const pool = Array.from({ length: size }, () => new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }));
  try {
    await Promise.all(
      pool.map(async (w) => {
        for (let job = queue.shift(); job; job = queue.shift()) out.push(await run(w, job));
      }),
    );
  } finally {
    pool.forEach((w) => w.terminate());
  }
  return out;
}

function run(w: Worker, job: Job): Promise<Part> {
  return new Promise((resolve, reject) => {
    w.onmessage = (e: MessageEvent<Part>) => resolve(e.data);
    w.onerror = (e) => reject(new Error(e.message || 'body worker failed'));
    w.postMessage(job);
  });
}

/** Joins the slabs of one part into a single geometry, AO baked into vertex colour. */
function geometry(parts: Part[]): BufferGeometry {
  const verts = parts.reduce((n, p) => n + p.position.length / 3, 0);
  const tris = parts.reduce((n, p) => n + p.index.length, 0);
  const position = new Float32Array(verts * 3);
  const normal = new Float32Array(verts * 3);
  const color = new Float32Array(verts * 3);
  const index = new Uint32Array(tris);
  let v = 0;
  let t = 0;
  for (const p of parts) {
    position.set(p.position, v * 3);
    normal.set(p.normal, v * 3);
    for (let i = 0; i < p.ao.length; i++) {
      const c = 0.14 + 0.86 * Math.pow(p.ao[i]!, 1.6);
      color[(v + i) * 3] = c;
      color[(v + i) * 3 + 1] = c;
      color[(v + i) * 3 + 2] = c;
    }
    for (let i = 0; i < p.index.length; i++) index[t + i] = p.index[i]! + v;
    v += p.position.length / 3;
    t += p.index.length;
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(position, 3));
  g.setAttribute('normal', new BufferAttribute(normal, 3));
  g.setAttribute('color', new BufferAttribute(color, 3));
  g.setIndex(new BufferAttribute(index, 1));
  g.computeBoundingSphere();
  return g;
}

const MATERIALS = {
  skin: () =>
    new MeshPhysicalMaterial({
      color: 0x8a6650,
      roughness: 0.5,
      sheen: 0.3,
      sheenRoughness: 0.45,
      sheenColor: 0xb3876a,
      clearcoat: 0.22,
      clearcoatRoughness: 0.36,
      vertexColors: true,
    }),
  tank: () => new MeshPhysicalMaterial({ color: 0x151412, roughness: 0.8, sheen: 1, sheenRoughness: 0.55, sheenColor: 0x5a5146, vertexColors: true }),
  shorts: () => new MeshPhysicalMaterial({ color: 0x1b1a17, roughness: 0.85, sheen: 0.8, sheenRoughness: 0.6, sheenColor: 0x4a443b, vertexColors: true }),
  hair: () => new MeshPhysicalMaterial({ color: 0x120d09, roughness: 0.42, sheen: 0.7, sheenRoughness: 0.3, sheenColor: 0x5e4a38, vertexColors: true }),
} satisfies Record<Part['name'], () => MeshPhysicalMaterial>;

/** Model units per metre: the visible span (0.80 m … crown) reads 3.7 units, like the other instruments. */
export const BODY_SCALE = 3.7 / 1.02;
/** Height (m) the model is centred on. */
export const BODY_CENTRE = 1.31;

/** Fills `inner` with the figure once its meshes are ready. */
export async function fillBody(inner: Group): Promise<void> {
  const parts = await bodyParts();
  (Object.keys(MATERIALS) as Array<Part['name']>).forEach((name) => {
    const mine = parts.filter((p) => p.name === name);
    if (mine.length) inner.add(new Mesh(geometry(mine), MATERIALS[name]()));
  });
  inner.scale.setScalar(BODY_SCALE);
  inner.position.y = -BODY_CENTRE * BODY_SCALE;
}
