import { useEffect, useMemo, useState } from 'react';
import { clamp } from '../../lib/media';
import type { Frame, Stage } from '../../stage/engine';

const KEY = 'meet:seen';
const seenBefore = () => {
  try {
    return sessionStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
};

/**
 * The first seconds. While the pictures load, two lines of light grow in the dark:
 * they are the lamps beside the door, in the place where the door will appear. Then the
 * letters light up one by one and the lifter gathers out of dust.
 */
class Clock {
  private from = -1;
  private at = 0;
  ready = false;
  onLit: (() => void) | null = null;
  onDone: (() => void) | null = null;
  constructor(private speed: number) {}
  tick(f: Frame, y: number) {
    if (!this.ready) return 0;
    if (this.from < 0) {
      this.from = f.time;
      this.onLit?.();
    }
    const before = this.at;
    this.at = Math.min(4, this.at + f.dt * (y > 40 ? 4 : this.speed));
    if (before < 2.1 && this.at >= 2.1) this.onDone?.();
    return this.at;
  }
}

export function useOpening(stage: Stage | null) {
  const clock = useMemo(() => new Clock(seenBefore() ? 2.2 : 1), []);
  const [progress, setProgress] = useState(0);
  const [lit, setLit] = useState(false);
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (!stage) return;
    let live = true;
    let n = 0;
    clock.onLit = () => live && setLit(true);
    clock.onDone = () => {
      if (!live) return;
      setDone(true);
      try {
        sessionStorage.setItem(KEY, '1');
      } catch {
        /* private mode */
      }
    };
    const jobs = [
      stage.load('door'),
      stage.load('man'),
      stage.load('onyx'),
      stage.load('leaves'),
      document.fonts.load('700 100px "Antonio Variable"', 'MEET').then(() => undefined),
    ];
    const step = () => {
      n++;
      if (live) setProgress(n / jobs.length);
    };
    for (const j of jobs) j.then(step, step);
    void Promise.allSettled(jobs).then(() => {
      if (!live) return;
      // let the lines reach the top before the lights go on
      setTimeout(() => {
        if (!live) return;
        stage.tune({ room: 'door', z: 0, open: 0.56, word: { text: 'MEET', width: 8, height: 3, base: -0.87, z: 6.2, light: 1, thick: 0.5, gap: 0.17 }, figure: { who: 'man', z: 2.62 } });
        clock.ready = true;
      }, 420);
void (['hall', 'strong', 'track', 'woman', 'spa', 'calm', 'lounge', 'coach'] as const).reduce((before, name) => before.then(() => stage.load(name)), Promise.resolve());
    });
    return () => {
      live = false;
    };
  }, [stage, clock]);
  return { clock, progress, lit, done };
}

export function Opening({ progress, done }: { progress: number; done: boolean }) {
  return (
    <div className="opening" data-done={done} aria-hidden="true">
      <i className="lamp lamp-left" style={{ scale: `1 ${clamp(0.04 + progress * 0.96)}` }} />
      <i className="lamp lamp-right" style={{ scale: `1 ${clamp(0.04 + progress * 0.96)}` }} />
    </div>
  );
}
