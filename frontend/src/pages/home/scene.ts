import { curve } from '../../lib/curve';
import { clamp, mix, ramp, smooth } from '../../lib/media';
import type { Frame, View } from '../../stage/engine';
import type { FigureId } from '../../stage/figures';
import { depthOf, PICTURE, ROOMS, type RoomId } from '../../stage/rooms';
import { sign, standing, sway as swayOf, type Letters } from '../../stage/scenes';

/** The rooms in the order you walk through them, and how many screens of scrolling each one takes. */
export const PARTS = [
  { id: 'door', room: 'door', screens: 2.7 },
  { id: 'strength', room: 'hall', screens: 2.8 },
  { id: 'conditioning', room: 'track', screens: 2.5 },
  { id: 'recovery', room: 'spa', screens: 2.8 },
  { id: 'lounge', room: 'lounge', screens: 2.1 },
] as const satisfies ReadonlyArray<{ id: string; room: RoomId; screens: number }>;
export type PartId = (typeof PARTS)[number]['id'];

const D = (r: RoomId) => depthOf(ROOMS[r]);
const walk: Record<RoomId, (p: number) => number> = {
  door: curve([[0, 0], [0.1, 0.22], [0.3, 2.6], [0.55, 9.4], [0.82, 15.6], [1, D('door')]]),
  hall: curve([[0, 0], [0.16, 1.7], [0.36, 7.4], [0.52, 16.5], [0.66, 21], [0.84, 26], [1, D('hall')]]),
  track: curve([[0, 0], [0.18, 1.3], [0.4, 9], [0.55, 24], [0.7, 32], [0.86, 39.5], [1, D('track')]]),
  spa: curve([[0, 0], [0.16, 1.2], [0.38, 7.6], [0.55, 14], [0.72, 19.5], [0.88, 26], [1, D('spa')]]),
  lounge: curve([[0, 0], [0.3, 1.3], [1, 2.5]]),
  private: () => 0,
};
const doors = curve([[0.24, 0.56], [0.42, 0.68], [0.72, 1.24], [0.9, 1.46]]);
/** The doors between the rooms begin to open while you read, and stand wide open when you reach them. */
const between = curve([[0.45, 0], [0.56, 0.34], [0.74, 1.16], [0.88, 1.46]]);

const WORDS: Partial<Record<RoomId, Letters>> = {
  hall: { text: 'STRENGTH', z: 7.6, most: 6.3, gap: 0.14, behind: true },
  track: { text: 'CONDITIONING', z: 7.9, most: 7.3, gap: 0.1, behind: true },
  spa: { text: 'RECOVERY', z: 7.6, most: 7.2, gap: 0.13, behind: true },
};
/** Who is in a room, how far in, and in which part of the scroll they turn to dust. */
const PEOPLE: Partial<Record<RoomId, { who: FigureId; z: number; tall: number; leaves: [from: number, to: number]; side?: number }>> = {
  hall: { who: 'strong', z: 4.4, tall: 5, leaves: [0.15, 0.33] },
  track: { who: 'woman', z: 4.5, tall: 5.2, leaves: [0.17, 0.35] },
  spa: { who: 'calm', z: 4.4, tall: 5, leaves: [0.15, 0.33] },
  // the coach waits for you at the end, and stays
  lounge: { who: 'coach', z: 5.6, tall: 5.4, leaves: [8, 9], side: 1.25 },
};
const person = (f: Frame, room: RoomId | undefined, p = 0) => {
  const who = room && PEOPLE[room];
  if (!who) return undefined;
  const dust = smooth(p, ...who.leaves) * 1.46;
  return dust < 1.45 ? { who: who.who, z: f.tall ? who.tall : who.z, x: (who.side ?? 0) * (f.tall ? 0.24 : 1), dust, light: 1, wind: 0.4 } : undefined;
};

export type Moment = { part: number; p: number; time: number; intro: number; /** Somebody reaches for the door (0 to 1). */ reach?: number };

export function view(f: Frame, m: Moment): View {
  const part = PARTS[m.part];
  const room = part.room;
  const next = PARTS[m.part + 1]?.room;
  const p = clamp(m.p);
  const z = walk[room](p);
  const sway = swayOf(f);
  const breathe = Math.sin(m.time * 0.35) * 0.012;

  if (room === 'door') {
    const i = m.intro;
    const zw = 6.2;
    const zm = f.tall ? 3.05 : 2.62;
    const gone = smooth(p, 0.035, 0.34) * 1.46;
    const formed = (1 - smooth(i, 1.0, 3.0)) * 1.46;
    const pass = smooth(p, 0.86, 1);
    return {
      room, next, z,
      x: sway.x * (1 - ramp(z, 0, 14)), yaw: sway.yaw, pitch: sway.pitch + breathe * 0.4,
      open: doors(p),
      word: { ...sign(f, smooth(i, 0.55, 1.9), zw, 0.17), show: 1 - smooth(z, zw - 1.1, zw - 0.25) },
      nextWord: next && WORDS[next] ? standing(f, next, WORDS[next], smooth(p, 0.72, 0.95)) : undefined,
      nextFigure: person(f, next),
      figure: gone < 1.45 ? { who: 'man', z: zm, x: f.tall ? 0.03 : 0.02, dust: Math.max(gone, formed), light: smooth(i, 0.9, 2.2), wind: gone > formed ? 0.6 : 0 } : undefined,
      exposure: mix(0, 1.12, smooth(i, 0, 1.4)) * (1 + pass * 0.15),
      air: smooth(i, 0.8, 2.4),
      vignette: 0.42 * (1 - pass * 0.5),
    };
  }

  const w = WORDS[room];
  const leaving = next ? smooth(p, 0.9, 1) : 0;
  return {
    room, next, z,
    x: sway.x * 2 * (1 - leaving), yaw: sway.yaw * (1 - leaving * 0.8), pitch: sway.pitch + breathe,
    open: next ? Math.max(between(p), (m.reach ?? 0) * 0.3) : 0,
    pass: next ? smooth(p, 0.7, 0.95) : 0,
    word: w ? { ...standing(f, room, w, 1), show: 1 - smooth(z, w.z - 1.3, w.z - 0.35) } : undefined,
    nextWord: next && WORDS[next] ? standing(f, next, WORDS[next], smooth(p, 0.62, 0.95)) : undefined,
    figure: person(f, room, p),
    nextFigure: person(f, next),
    exposure: 1.1,
    vignette: 0.36,
  };
}

/** Where the doors at the end of the room are on the screen, in pixels: so that you can point at them. */
export function doorway(f: Frame, v: View) {
  const room = ROOMS[v.room];
  const depth = depthOf(room);
  const [x0, x1] = room.doors?.x ?? room.gate;
  const k = Math.max(f.w / PICTURE.w, f.h / PICTURE.h);
  const focal = room.lens * k;
  const away = Math.max(0.3, depth - v.z);
  // the same gliding horizon as on the stage
  const t = v.next ? smooth(v.z / depth, 0.25, 1) : 0;
  const vp = v.next ? ROOMS[v.next].vp : room.vp;
  const cx = f.w / 2 + (f.tall ? 0 : (mix(room.vp[0], vp[0], t) - PICTURE.w / 2) * k);
  const cy = f.h / 2 + (mix(room.vp[1], vp[1], t) - PICTURE.h / 2) * k;
  const metres = (points: number) => (points * depth) / room.lens;
  const at = (x: number, y: number) => [cx + focal * ((metres(x - room.vp[0]) - (v.x ?? 0)) / away - (v.yaw ?? 0)), cy + focal * (metres(y - room.vp[1]) / away - (v.pitch ?? 0))] as const;
  const [left, top] = at(x0, room.gate[2]);
  const [right, bottom] = at(x1, room.gate[3]);
  const l = clamp(left, 0, f.w);
  const o = clamp(top, 0, f.h);
  return { x: l, y: o, w: clamp(right, 0, f.w) - l, h: clamp(bottom, 0, f.h) - o };
}
