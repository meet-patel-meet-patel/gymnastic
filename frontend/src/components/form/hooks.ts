import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import { jumpTo, showElement, useLenis } from '../../lib/scroll';

/**
 * Ask before the tab is closed or reloaded, only while there are answers that were
 * not sent. Moving to another page of the site never asks. Call the returned
 * function just before the answers are handed to another program, such as an email app.
 */
export function useUnsent(unsent: boolean): () => void {
  const now = useRef(unsent);
  useLayoutEffect(() => {
    now.current = unsent;
  });
  useEffect(() => {
    if (!unsent) return;
    const ask = (e: BeforeUnloadEvent) => {
      if (now.current) e.preventDefault();
    };
    window.addEventListener('beforeunload', ask);
    return () => window.removeEventListener('beforeunload', ask);
  }, [unsent]);
  return useCallback(() => {
    now.current = false;
  }, []);
}

/** Focus an element and bring it (or what surrounds it) into view below the bar at the top. */
export function useShow() {
  const lenis = useLenis();
  return useCallback(
    (el: HTMLElement | null | undefined, { around = el, offset = 104 }: { around?: Element | null; offset?: number } = {}) => {
      if (!el) return;
      lenis.current?.resize(); // the page may have changed its height a moment ago
      el.focus({ preventScroll: true });
      showElement(lenis.current, around ?? el, { offset });
    },
    [lenis],
  );
}

/** For a step that replaces the whole page: start at the top, with the focus on its heading. */
export function useTakeOver() {
  const lenis = useLenis();
  const show = useShow();
  return useCallback(
    (heading: HTMLElement | null) => {
      if (!heading) return;
      lenis.current?.resize();
      jumpTo(lenis.current, 0);
      heading.focus({ preventScroll: true });
      // on a very low screen the heading can still be further down
      requestAnimationFrame(() => {
        if (heading.getBoundingClientRect().bottom > window.innerHeight - 8) show(heading);
      });
    },
    [lenis, show],
  );
}
