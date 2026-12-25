import { useEffect, useRef, useSyncExternalStore, type RefObject } from 'react';

export function useMedia(query: string): boolean {
  return useSyncExternalStore(
    (changed) => {
      const m = window.matchMedia(query);
      m.addEventListener('change', changed);
      return () => m.removeEventListener('change', changed);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}
export const REDUCED = '(prefers-reduced-motion: reduce)';
export const PORTRAIT = '(max-aspect-ratio: 4/5)';
export const useReduced = () => useMedia(REDUCED);
export const usePortrait = () => useMedia(PORTRAIT);

export const cx = (...names: Array<string | false | null | undefined>) => names.filter(Boolean).join(' ');
export const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
/** 0 before `a`, 1 after `b`, straight in between. Pass a > b to run backwards. */
export const ramp = (v: number, a: number, b: number) => clamp((v - a) / (b - a));
/** ramp with soft ends */
export const smooth = (v: number, a: number, b: number) => {
  const t = ramp(v, a, b);
  return t * t * (3 - 2 * t);
};
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** The height of an element, kept up to date without asking the browser to lay out the page again. */
export function useHeight(ref: RefObject<HTMLElement | null>) {
  const height = useRef(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const o = new ResizeObserver(([e]) => void (height.current = e.borderBoxSize[0].blockSize));
    o.observe(el);
    return () => o.disconnect();
  }, [ref]);
  return height;
}
