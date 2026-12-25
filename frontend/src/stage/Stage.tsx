import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import { REDUCED } from '../lib/media';
import { Stage, type Frame, type View } from './engine';

/**
 * A part of the page through which you see the stage. The stage is one fixed canvas
 * behind everything; the zone that fills most of the screen says what is on it.
 * `p` runs from 0 (the zone's top is at the top of the screen) to 1 (its end is).
 */
type Zone = { el: HTMLElement; draw: (f: Frame, p: number, height: number) => View | null; open: boolean };
/** `waiting` before we know, `off` when this device cannot or should not show it: then pages use still photographs. */
export type StageState = 'waiting' | 'on' | 'off';
const Ctx = createContext<{ stage: Stage | null; state: StageState; zones: Set<Zone> }>({ stage: null, state: 'waiting', zones: new Set() });
export const useStage = () => useContext(Ctx);

export function StageProvider({ children }: { children: ReactNode }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const zones = useRef(new Set<Zone>()).current;
  const [stage, setStage] = useState<Stage | null>(null);
  const [state, setState] = useState<StageState>('waiting');
  useEffect(() => {
    if (window.matchMedia(REDUCED).matches) return setState('off');
    let s: Stage;
    try {
      s = new Stage(canvas.current!);
    } catch (e) {
      console.info('The 3D stage is not available here, showing photographs.', e);
      return setState('off');
    }
    s.onDraw = (visible) => canvas.current?.setAttribute('data-on', String(visible));
    s.onLost = () => setState('off');
    s.play((f) => {
      let most = 0;
      let view: View | null = null;
      for (const z of zones) {
        const r = z.el.getBoundingClientRect();
        const seen = Math.min(z.open ? innerHeight : r.bottom, innerHeight) - Math.max(r.top, 0);
        if (seen > most) {
          const v = z.draw(f, -r.top / r.height, r.height);
          if (v) {
            most = seen;
            view = v;
          }
        }
      }
      return view;
    });
    setStage(s);
    setState('on');
    if (import.meta.env.DEV) (window as unknown as { stage: Stage }).stage = s;
    return () => {
      setStage(null);
      s.destroy();
    };
  }, [zones]);
  const value = useMemo(() => ({ stage, state, zones }), [stage, state, zones]);
  return (
    <Ctx.Provider value={value}>
      <canvas ref={canvas} className="stage" aria-hidden="true" />
      {children}
    </Ctx.Provider>
  );
}

/** Let the stage show through an element. `open`: also through everything after it, to the end of the page. */
export function useZone(ref: RefObject<HTMLElement | null>, draw: Zone['draw'], open = false) {
  const { stage, zones } = useStage();
  const now = useRef(draw);
  now.current = draw;
  useEffect(() => {
    const el = ref.current;
    if (!el || !stage) return;
    const zone: Zone = { el, open, draw: (f, p, height) => now.current(f, p, height) };
    zones.add(zone);
    stage.touch();
    return () => void zones.delete(zone);
  }, [ref, stage, zones, open]);
}
