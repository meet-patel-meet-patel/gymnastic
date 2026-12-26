import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, type AnchorHTMLAttributes, type MouseEvent, type ReactNode } from 'react';
import { useHref, useLocation, useNavigate, useNavigationType } from 'react-router-dom';
import { findRoute } from '../routes';
import { REDUCED } from './media';
import { jumpTo, showElement, useLenis } from './scroll';
import './door.css';

/**
 * Moving between pages: two bronze doors close on a line of light and swing open into
 * the next page. About half a second each way, never shown for back and forward, and
 * skipped for people who ask for less motion.
 */
type Door = { go: (to: string) => void; arrived: () => void };
const Ctx = createContext<Door>({ go: () => undefined, arrived: () => undefined });
export const useDoor = () => useContext(Ctx);

const HEAVY = 'cubic-bezier(0.72, 0, 0.12, 1)';
// closing they slide in from the sides, far enough out that the glow between them is gone too; opening they swing away from you
const AWAY = 'translateX(calc(-100% - 6rem))';
const AWAY_RIGHT = 'translateX(calc(100% + 6rem))';
const swing = (side: 1 | -1) => [{ transform: 'none', visibility: 'visible' }, { transform: `translateZ(18vmax) rotateY(${side * 97}deg)`, visibility: 'visible' }];
/** The address of a page in this build (the live site keeps pages in the path). */
const hrefOf = (to: string) => (import.meta.env.VITE_ROUTER === 'hash' ? `#${to}` : to);
const frames = (n: number) => new Promise<void>((done) => {
  const step = () => (n-- > 0 ? requestAnimationFrame(step) : done());
  step();
});

export function DoorProvider({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const lenis = useLenis();
  const left = useRef<HTMLDivElement>(null);
  const right = useRef<HTMLDivElement>(null);
  const busy = useRef(false);
  const path = useRef(pathname);
  path.current = pathname;
  const waiting = useRef<(() => void) | null>(null);

  const arrived = useCallback(() => {
    waiting.current?.();
    waiting.current = null;
  }, []);

  const go = useCallback(
    async (to: string) => {
      const url = new URL(to, 'http://x');
      const samePage = url.pathname === path.current;
      if (samePage) {
        if (url.search) navigate(to);
        const target = url.hash && document.getElementById(url.hash.slice(1));
        if (target) showElement(lenis.current, target);
        else if (!url.search) {
          if (lenis.current) lenis.current.scrollTo(0, { duration: 0.9 });
          else window.scrollTo({ top: 0, behavior: 'smooth' });
        }
        return;
      }
      if (busy.current) return;
      if (window.matchMedia(REDUCED).matches || !left.current || !right.current) return navigate(to);
      busy.current = true;
      const [a, b] = [left.current, right.current];
      const loading = (findRoute(url.pathname)?.load() ?? Promise.resolve()).then(() => true, () => false);
      const shut = { duration: 420, easing: HEAVY, fill: 'both' } as const;
      lenis.current?.stop();
      try {
        a.animate([{ transform: AWAY, visibility: 'visible' }, { transform: 'none', visibility: 'visible' }], shut);
        await b.animate([{ transform: AWAY_RIGHT, visibility: 'visible' }, { transform: 'none', visibility: 'visible' }], shut).finished;
        // the page's code is gone after an update of the site, or the line dropped: load the page afresh
        if (!(await Promise.race([loading, new Promise<boolean>((r) => setTimeout(() => r(false), 12_000))]))) return window.location.assign(hrefOf(to));
        const mounted = new Promise<void>((done) => (waiting.current = done));
        navigate(to);
        await Promise.race([mounted, new Promise((r) => setTimeout(r, 1500))]);
        await frames(2);
        const open = { duration: 900, easing: 'cubic-bezier(0.6, 0, 0.16, 1)' } as const;
        lenis.current?.start();
        for (const x of [...a.getAnimations(), ...b.getAnimations()]) x.cancel();
        a.animate(swing(1), open);
        await b.animate(swing(-1), open).finished;
      } finally {
        for (const x of [...a.getAnimations(), ...b.getAnimations()]) x.cancel();
        busy.current = false;
        lenis.current?.start();
      }
    },
    [navigate, lenis],
  );

  const value = useMemo(() => ({ go, arrived }), [go, arrived]);
  return (
    <Ctx.Provider value={value}>
      {children}
      <div className="door" aria-hidden="true">
        <div ref={left} className="door-half door-left"><i /></div>
        <div ref={right} className="door-half door-right"><i /></div>
      </div>
    </Ctx.Provider>
  );
}

const KEY = 'meet:scroll';
const saved: Record<string, number> = (() => {
  try {
    return JSON.parse(sessionStorage.getItem(KEY) ?? '{}');
  } catch {
    return {};
  }
})();

/** The visit to a page (its key in the history) that is on the screen now. */
let here = '';

/**
 * Sits next to the page inside its Suspense boundary, so it runs when the page is
 * really there. Puts the scroll in the right place (where you left it for back and
 * reload, the named section for a #link, else the top), sets the title and moves
 * the focus, so a screen reader starts at the new page.
 */
export function Arrive() {
  const location = useLocation();
  const type = useNavigationType();
  const lenis = useLenis();
  const { arrived } = useDoor();
  const first = useRef(true);

  useLayoutEffect(() => {
    here = location.key; // first of all: the jump below must not be noted for the page that was left
    const route = findRoute(location.pathname);
    if (route) {
      document.title = route.title;
      document.querySelector('meta[name="description"]')?.setAttribute('content', route.description);
    }
    const target = location.hash ? document.getElementById(location.hash.slice(1)) : null;
    const back = type === 'POP' ? saved[location.key] : undefined;
    if (back !== undefined) jumpTo(lenis.current, back);
    else if (target) showElement(lenis.current, target, { immediate: true });
    else jumpTo(lenis.current, 0);
    if (!first.current) document.getElementById('main')?.focus({ preventScroll: true });
    first.current = false;
    arrived();
    // fonts and pictures can still move a section: settle once more
    if (target && back === undefined) {
      const again = () => showElement(lenis.current, target, { immediate: true });
      const id = setTimeout(again, 350);
      return () => clearTimeout(id);
    }
  }, [location.key, location.pathname]);

  useEffect(() => {
    const note = () => {
      saved[here] = Math.round(window.scrollY);
    };
    const store = () => {
      try {
        sessionStorage.setItem(KEY, JSON.stringify(saved));
      } catch {
        /* private mode: positions are kept for this visit only */
      }
    };
    window.addEventListener('scroll', note, { passive: true });
    window.addEventListener('pagehide', store);
    return () => {
      window.removeEventListener('scroll', note);
      window.removeEventListener('pagehide', store);
    };
  }, []);
  return null;
}

type GoProps = { to: string } & AnchorHTMLAttributes<HTMLAnchorElement>;

/** A link to another page of the site. Use this instead of <Link>. */
export function Go({ to, onClick, onPointerEnter, onFocus, children, ...rest }: GoProps) {
  const { go } = useDoor();
  const href = useHref(to);
  const preload = () => void findRoute(new URL(to, 'http://x').pathname)?.load().catch(() => undefined);
  return (
    <a
      {...rest}
      href={href}
      onPointerEnter={(e) => {
        preload();
        onPointerEnter?.(e);
      }}
      onFocus={(e) => {
        preload();
        onFocus?.(e);
      }}
      onClick={(e: MouseEvent<HTMLAnchorElement>) => {
        onClick?.(e);
        if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        go(to);
      }}
    >
      {children}
    </a>
  );
}
