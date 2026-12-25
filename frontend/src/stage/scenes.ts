import { clamp, mix, smooth } from '../lib/media';
import type { Frame, View, Word } from './engine';
import type { FigureId } from './figures';
import { ROOMS, type RoomId } from './rooms';

/** The camera follows the pointer (or the tilt of the phone) a little, so the room has depth even when nothing scrolls. */
export const sway = (f: Frame) => ({ yaw: f.px * 0.028, pitch: -f.py * 0.014, x: f.px * 0.1 });

/** MEET in front of the door. The letters fill the screen from side to side; on a phone they hang above the door like a sign. */
export function sign(f: Frame, light: number, z = 6.2, gap = 0, text = 'MEET'): Word {
  const width = f.reach(z) * (f.tall ? 1.8 : 1.87);
  const height = f.tall ? width / 1.72 : Math.min(3.05, width / 2.45);
  return { text, width, height, base: f.tall ? f.top(z, 'door') - height - 0.56 : -ROOMS.door.eye, z, light, thick: 0.5, gap: f.tall ? 0 : gap };
}

export type Letters = { text: string; z: number; /** Widest the letters may get, in metres: the room has walls. */ most: number; gap?: number; /** Somebody stands in front of them. */ behind?: boolean };
/** Letters that stand on the floor of a room. On a phone somebody would hide half of the word: there it hangs above them, like the sign outside. */
export function standing(f: Frame, room: RoomId, { text, z, most, gap, behind }: Letters, light: number): Word {
  const width = Math.min(most, f.reach(z) * (f.tall ? 1.9 : 1.56));
  const height = Math.min(1.75, width / (text.length * (f.tall ? 0.3 : 0.36)));
  return { text, width, height, base: f.tall && behind ? 0.22 : -ROOMS[room].eye, z, light, thick: 0.26, gap: f.tall ? 0 : gap };
}

export type Opening = {
  room: RoomId;
  letters?: Letters;
  who?: FigureId;
  /** How far in the person stands: on wide screens, and on upright ones. */
  at?: readonly [wide: number, tall: number];
  /** To the side of the middle, on wide screens. */
  side?: number;
  /** Metres you walk while you scroll through the opening. */
  walk?: number;
};
/** Pixels the picture moves up so that letters on the floor, z metres away, stand above the lowest `words` pixels of a frame that is `height` pixels tall. */
export const above = (f: Frame, room: RoomId, z: number, height: number, words: number) => Math.max(0, f.floor(z, room) - (height - words - 12));

/**
 * The first screen of a page: its name in lit stone, standing in its room. `since` is the
 * time since the pictures arrived, `p` how far the opening has been scrolled (0 to 1).
 */
export function opening(f: Frame, o: Opening, p: number, since: number, words = 0): View {
  const s = sway(f);
  const go = clamp(p, 0, 1.3);
  const dust = Math.max((1 - smooth(since, 0.5, 2.3)) * 1.46, smooth(go, 0.3, 0.95) * 1.46);
  return {
    room: o.room,
    z: mix(-1.3, 0, smooth(since, 0, 2.2)) + go * go * (o.walk ?? 3.4),
    x: s.x * 2,
    yaw: s.yaw,
    pitch: s.pitch + Math.sin(f.time * 0.35) * 0.012,
    word: o.letters && { ...standing(f, o.room, o.letters, smooth(since, 0.25, 1.6)), show: 1 },
    figure: o.who && o.at && dust < 1.45 ? { who: o.who, z: f.tall ? o.at[1] : o.at[0], x: f.tall ? 0 : o.side, dust, light: 1, wind: go > 0.2 ? 0.5 : 0 } : undefined,
    // upright screens: nobody stands in front of these letters, so they make room for the words below them
    rise: f.tall && o.letters && !o.who ? above(f, o.room, o.letters.z, f.h, words) : 0,
    exposure: 1.1 * smooth(since, 0, 0.9) * (1 - smooth(go, 0.45, 1.2) * 0.75),
    vignette: 0.36,
  };
}

/**
 * The last screen of every page: outside again, at night. You look down at the wet
 * ground, the letters rise out of the way of the words, and go out one after the other.
 */
export function goodnight(f: Frame, p: number, height: number): View {
  const s = sway(f);
  const down = smooth(p, -0.6, 0.1);
  // the words stay for a while, then leave with the page: the picture goes with them
  const gone = p * height - (height - f.h);
  return {
    room: 'door',
    z: mix(0.4, f.tall ? -0.4 : -1.7, down),
    x: s.x,
    yaw: s.yaw,
    pitch: s.pitch + down * (f.tall ? 0.1 : 0.19) + Math.sin(f.time * 0.35) * 0.006,
    open: 0.56,
    rise: Math.max(0, gone),
    word: sign(f, 1 - smooth(gone / f.h, 0.12, 0.72)),
    exposure: 1.12 * (1 - smooth(gone / f.h, 0.1, 1) * 0.5),
    vignette: 0.42,
  };
}
