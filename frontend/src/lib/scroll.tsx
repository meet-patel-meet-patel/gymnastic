import Lenis from 'lenis';
import { createContext, useContext, useEffect, useRef, type ReactNode, type RefObject } from 'react';
import { REDUCED } from './media';

/**
 * One frame loop for the whole site. Everything that follows the scroll subscribes
 * here, so all of it moves in the same frame and nothing runs when nothing moves.
 */
type Tick = () => void;
const ticks = new Set<Tick>();
let queued = false;
function run() {
  queued = false;
  for (const t of ticks) t();
}
/** Ask for one frame. Cheap to call often. */
export function wake() {
  if (!queued) {
    queued = true;
    requestAnimationFrame(run);
  }
}
/** Call `tick` in every frame in which the page scrolls or resizes, and once now. */
export function onFrame(tick: Tick): () => void {
  ticks.add(tick);
  wake();
  return () => void ticks.delete(tick);
}
if (typeof window !== 'undefined') {
  window.addEventListener('scroll', wake, { passive: true });
  window.addEventListener('resize', wake, { passive: true });
}

const Ctx = createContext<RefObject<Lenis | null>>({ current: null });
export const useLenis = () => useContext(Ctx);

/** Eased wheel scrolling on desktop. Touch screens keep their own scrolling, which nothing beats. */
export function SmoothScroll({ children }: { children: ReactNode }) {
  const ref = useRef<Lenis | null>(null);
  useEffect(() => {
    if (window.matchMedia(REDUCED).matches || !window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;
    const lenis = new Lenis({ lerp: 0.135, wheelMultiplier: 1, autoRaf: false, anchors: false });
    ref.current = lenis;
    let id = 0;
    const frame = (t: number) => {
      lenis.raf(t);
      id = requestAnimationFrame(frame);
    };
    id = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(id);
      lenis.destroy();
      ref.current = null;
    };
  }, []);
  return <Ctx.Provider value={ref}>{children}</Ctx.Provider>;
}

/** Jump at once. (Lenis never goes beyond the page length it knows, and learns about a new one only later. So it measures first, here and below.) */
export function jumpTo(lenis: Lenis | null, y: number) {
  lenis?.resize();
  if (lenis) lenis.scrollTo(y, { immediate: true, force: true });
  else window.scrollTo(0, y);
  wake();
}
const glide = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
/** A long, even ride for screens without Lenis. The visitor's own finger ends it at once. */
function drive(to: number, seconds: number) {
  const from = window.scrollY;
  const start = performance.now();
  let on = true;
  const stop = () => (on = false);
  window.addEventListener('touchstart', stop, { once: true, passive: true });
  window.addEventListener('wheel', stop, { once: true, passive: true });
  const step = (now: number) => {
    if (!on) return;
    const t = Math.min(1, (now - start) / (seconds * 1000));
    window.scrollTo({ top: from + (to - from) * glide(t), behavior: 'instant' });
    if (t < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
/** Bring an element to just below the navigation bar. */
export function showElement(lenis: Lenis | null, el: Element, { immediate = false, offset = 96, seconds = 0.9 } = {}) {
  const y = Math.max(0, el.getBoundingClientRect().top + window.scrollY - offset);
  if (immediate || window.matchMedia(REDUCED).matches) return jumpTo(lenis, y);
  lenis?.resize();
  if (lenis) lenis.scrollTo(y, { duration: seconds, force: true, ...(seconds > 2 && { easing: glide }) });
  else if (seconds > 2) drive(y, seconds);
  else window.scrollTo({ top: y, behavior: 'smooth' });
}
