import { useEffect, useState, useSyncExternalStore } from 'react';

/** Subscribe to a CSS media query. SSR-safe (defaults to false). */
export function useMedia(query: string): boolean {
  return useSyncExternalStore(
    (notify) => {
      const mql = window.matchMedia(query);
      mql.addEventListener('change', notify);
      return () => mql.removeEventListener('change', notify);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}

export const useIsDesktop = () => useMedia('(min-width: 1024px)');
export const useFinePointer = () => useMedia('(hover: hover) and (pointer: fine)');

export type Theme = 'dark' | 'light';

/**
 * Which themed surface sits under a horizontal probe line at `probeY`.
 * Sections declare `data-theme="dark|light"`; the nav reads it to stay legible.
 */
export function useThemeAtProbe(probeY: number, deps: unknown[]): Theme {
  const [theme, setTheme] = useState<Theme>('dark');
  useEffect(() => {
    let raf = 0;
    const read = () => {
      raf = 0;
      const nodes = document.querySelectorAll<HTMLElement>('[data-theme]');
      for (const node of nodes) {
        const r = node.getBoundingClientRect();
        if (r.top <= probeY && r.bottom > probeY) {
          setTheme(node.dataset.theme === 'light' ? 'light' : 'dark');
          return;
        }
      }
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(read);
    };
    const t = window.setTimeout(read, 60);
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [probeY, ...deps]);
  return theme;
}

/** Index of the `[data-section]` element currently crossing the viewport's reading line. */
export function useActiveSection(deps: unknown[]): { id: string; index: number; total: number } {
  const [state, setState] = useState({ id: '', index: -1, total: 0 });
  useEffect(() => {
    let raf = 0;
    const read = () => {
      raf = 0;
      const nodes = Array.from(document.querySelectorAll<HTMLElement>('[data-section]'));
      const line = window.innerHeight * 0.45;
      let found = -1;
      nodes.forEach((n, i) => {
        const r = n.getBoundingClientRect();
        if (r.top <= line && r.bottom > line) found = i;
      });
      const id = found >= 0 ? (nodes[found]?.dataset.section ?? '') : '';
      setState((s) => (s.index === found && s.total === nodes.length ? s : { id, index: found, total: nodes.length }));
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(read);
    };
    const t = window.setTimeout(read, 80);
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return state;
}
