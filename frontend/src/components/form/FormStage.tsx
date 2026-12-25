import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import { smooth, useHeight } from '../../lib/media';
import type { Frame, View } from '../../stage/engine';
import { ROOMS, type RoomId } from '../../stage/rooms';
import { above, sway } from '../../stage/scenes';
import { useStage, useZone } from '../../stage/Stage';
import { Still } from '../../stage/Still';
import './formstage.css';

/** Screens on which the picture stands beside the form instead of above it. */
export const BESIDE = '(min-width: 1000px) and (min-height: 30rem)';

/**
 * A form next to a room of the club. The letters in the room spell what you answer: the
 * day of your visit, or the membership you apply for.
 */
export function FormStage({ room, text, words, children, label }: { room: RoomId; text: string; words: ReactNode; children: ReactNode; label?: string }) {
  const ref = useRef<HTMLElement>(null);
  const view = useRef<HTMLDivElement>(null);
  const said = useRef<HTMLDivElement>(null);
  const frame = useHeight(view);
  const below = useHeight(said);
  const { stage, state } = useStage();
  const now = useRef({ text, since: 0, all: 0 });
  useEffect(() => void (stage && Promise.all([stage.load(room), stage.load('onyx')])), [stage, room]);
  useEffect(() => stage?.touch(), [stage, text]);

  useZone(ref, (f: Frame, p: number, height: number): View | null => {
    const n = now.current;
    const scrolled = Math.max(0, p * height);
    const beside = window.matchMedia(BESIDE).matches;
    if (!beside && scrolled > f.h * 0.8) return null;
    if (n.text !== text) {
      n.text = text;
      n.since = 0;
    }
    if (f.ready(room) && f.ready('onyx')) {
      n.since += f.dt;
      n.all += f.dt;
    }
    const s = sway(f);
    const z = room === 'door' ? 5.6 : 6.4;
    const floor = -ROOMS[room].eye;
    const free = f.reach(z) * 2 * (beside ? 0.44 : 0.9);
    const tall = beside ? (room === 'door' ? 2.6 : 2) : 1.35;
    const wide = Math.min(free, tall * text.length * 0.5);
    return {
      room,
      z: (1 - smooth(n.all, 0, 2)) * -0.8,
      x: s.x,
      yaw: s.yaw,
      pitch: s.pitch + Math.sin(f.time * 0.35) * 0.01,
      left: beside ? f.w * 0.25 : 0,
      // beside the form the picture stays, and leaves together with the page at its end; above the form it scrolls away
      rise: beside ? f.h * 0.13 + Math.max(0, scrolled - (height - f.h)) : above(f, room, z, frame.current || f.h, below.current) + scrolled,
      word: { text, width: wide, height: Math.min(tall, wide / (text.length * 0.3)), base: floor, z, light: smooth(n.since, 0.05, 0.95), thick: 0.3 },
      exposure: 1.08 * smooth(n.all, 0, 0.9),
      vignette: 0.3,
    };
  });

  return (
    <section ref={ref} className="formstage" data-stage={state} data-room={room} aria-label={label}>
      <div ref={view} className="formstage-view">
        {state === 'off' && <Still name={room} />}
        {state === 'off' && <p className="formstage-letters" style={{ '--n': text.length } as CSSProperties} aria-hidden="true">{text}</p>}
        <div ref={said} className="formstage-words">{words}</div>
      </div>
      <div className="formstage-form">{children}</div>
    </section>
  );
}
