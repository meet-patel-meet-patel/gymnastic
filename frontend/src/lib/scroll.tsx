import Lenis from 'lenis';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { useReducedMotion } from 'motion/react';

const LenisContext = createContext<Lenis | null>(null);

export const useLenis = (): Lenis | null => useContext(LenisContext);

/**
 * Inertial scrolling for wheel input only — touch keeps native momentum, and
 * the whole layer is skipped for people who ask for reduced motion.
 */
export function SmoothScroll({ children }: { children: ReactNode }) {
  const reduce = useReducedMotion();
  const [lenis, setLenis] = useState<Lenis | null>(null);

  useEffect(() => {
    if (reduce) return;
    const instance = new Lenis({
      duration: 1.15,
      easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
      wheelMultiplier: 0.95,
      touchMultiplier: 1.3,
    });
    let raf = 0;
    const loop = (time: number) => {
      instance.raf(time);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    setLenis(instance);
    return () => {
      cancelAnimationFrame(raf);
      instance.destroy();
      setLenis(null);
    };
  }, [reduce]);

  return <LenisContext.Provider value={lenis}>{children}</LenisContext.Provider>;
}

export function scrollToElement(lenis: Lenis | null, el: HTMLElement, immediate = false): void {
  if (lenis) {
    // On a page that has only just rendered, Lenis still has the old page's height and may be paused.
    lenis.resize();
    lenis.scrollTo(el, { duration: immediate ? 0 : 1.7, immediate, force: immediate, easing: (t) => 1 - Math.pow(1 - t, 4) });
  } else {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollIntoView({ behavior: immediate || reduce ? 'auto' : 'smooth' });
  }
}

export function resetScroll(lenis: Lenis | null): void {
  if (lenis) lenis.scrollTo(0, { immediate: true, force: true });
  window.scrollTo(0, 0);
}
