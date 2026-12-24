import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useHref, useLocation, useNavigate } from 'react-router-dom';
import { stagger, useAnimate, useReducedMotion } from 'motion/react';
import { QUART } from '@/lib/cn';
import { resetScroll, scrollToElement, useLenis } from '@/lib/scroll';
import { Mark } from '@/components/brand/Logo';

interface GoOptions {
  /** After arriving, jump to this section id. */
  section?: string;
}

interface TransitionApi {
  go: (to: string, options?: GoOptions) => void;
  /** Scroll to a home-page section, travelling there first if needed. */
  toSection: (id: string) => void;
  busy: boolean;
}

const TransitionContext = createContext<TransitionApi | null>(null);

export function useTransition(): TransitionApi {
  const ctx = useContext(TransitionContext);
  if (!ctx) throw new Error('useTransition must be used inside <TransitionProvider>');
  return ctx;
}

const STRIPS = 5;
const wait = (ms: number) => new Promise<void>((r) => window.setTimeout(r, ms));

/** The section, as soon as the page it is on has rendered; null if that takes over three seconds. */
async function section(id: string): Promise<HTMLElement | null> {
  const end = performance.now() + 3000;
  for (;;) {
    const el = document.getElementById(id);
    if (el || performance.now() > end) return el;
    await new Promise(requestAnimationFrame);
  }
}

/**
 * Page transitions: five vertical shutters close over the page, the route
 * changes beneath them, and they open from the top. Skipped entirely under
 * `prefers-reduced-motion`.
 */
export function TransitionProvider({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const location = useLocation();
  const lenis = useLenis();
  const reduce = useReducedMotion();
  const [scope, animate] = useAnimate<HTMLDivElement>();
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const here = useRef(location);

  useEffect(() => {
    here.current = location;
  }, [location]);

  // A page opened by its address, or by back / forward, starts at the section named after the "#", else at the top.
  useEffect(() => {
    if (busyRef.current) return;
    const el = document.getElementById(here.current.hash.slice(1));
    if (el) scrollToElement(lenis, el, true);
    else resetScroll(lenis);
  }, [location.pathname, lenis]);

  const go = useCallback(
    async (to: string, options?: GoOptions) => {
      if (busyRef.current) return;
      if (to === here.current.pathname + here.current.search && !options?.section) {
        resetScroll(lenis);
        return;
      }
      const arrive = async () => {
        const el = options?.section ? await section(options.section) : null;
        if (el) scrollToElement(lenis, el, true);
        else resetScroll(lenis);
      };
      if (reduce) {
        navigate(to);
        await wait(30);
        return arrive();
      }
      busyRef.current = true;
      setBusy(true);
      lenis?.stop();
      await animate('[data-strip]', { transformOrigin: 'bottom' }, { duration: 0 });
      await Promise.all([
        animate('[data-strip]', { scaleY: [0, 1] }, { duration: 0.7, ease: QUART, delay: stagger(0.05) }),
        animate('[data-mark]', { opacity: [0, 1], y: [16, 0] }, { duration: 0.6, delay: 0.35 }),
      ]);
      navigate(to);
      await wait(120);
      await arrive();
      await wait(380);
      await animate('[data-strip]', { transformOrigin: 'top' }, { duration: 0 });
      await Promise.all([
        animate('[data-mark]', { opacity: [1, 0] }, { duration: 0.25 }),
        animate('[data-strip]', { scaleY: [1, 0] }, { duration: 0.8, ease: QUART, delay: stagger(0.05, { from: 'last' }) }),
      ]);
      lenis?.start();
      busyRef.current = false;
      setBusy(false);
    },
    [animate, lenis, navigate, reduce],
  );

  const toSection = useCallback(
    (id: string) => {
      if (here.current.pathname !== '/') return void go('/', { section: id });
      const el = document.getElementById(id);
      if (el) scrollToElement(lenis, el);
    },
    [go, lenis],
  );

  const api = useMemo<TransitionApi>(() => ({ go, toSection, busy }), [go, toSection, busy]);

  return (
    <TransitionContext.Provider value={api}>
      {children}
      <div
        ref={scope}
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-[110] flex"
        style={{ pointerEvents: busy ? 'auto' : 'none' }}
      >
        {Array.from({ length: STRIPS }, (_, i) => (
          <div
            key={i}
            data-strip
            className="h-full flex-1 scale-y-0 border-r border-bone/5 last:border-r-0"
            style={{ background: i % 2 ? '#080807' : '#111110', transformOrigin: 'bottom' }}
          />
        ))}
        <div
          data-mark
          className="absolute inset-0 grid place-items-center text-bone opacity-0"
          style={{ pointerEvents: 'none' }}
        >
          <Mark size={64} />
        </div>
      </div>
    </TransitionContext.Provider>
  );
}

/** Anchor that routes through the shutter transition. Honours modified clicks. */
export function TLink({
  to,
  children,
  className,
  onNavigate,
  ...rest
}: {
  to: string;
  children: ReactNode;
  className?: string;
  onNavigate?: () => void;
} & Omit<React.AnchorHTMLAttributes<HTMLAnchorElement>, 'href' | 'onClick'>) {
  const { go } = useTransition();
  const href = useHref(to);
  return (
    <a
      {...rest}
      href={href}
      className={className}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
        e.preventDefault();
        onNavigate?.();
        void go(to);
      }}
    >
      {children}
    </a>
  );
}
