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
  const pathRef = useRef(location.pathname);

  useEffect(() => {
    pathRef.current = location.pathname;
  }, [location.pathname]);

  // Browser back / forward lands at the top of the new page.
  useEffect(() => {
    if (!busyRef.current) resetScroll(lenis);
  }, [location.pathname, lenis]);

  const jumpToSection = useCallback(
    (id: string, immediate: boolean) => {
      const el = document.getElementById(id);
      if (el) scrollToElement(lenis, el, immediate);
    },
    [lenis],
  );

  const go = useCallback(
    async (to: string, options?: GoOptions) => {
      if (busyRef.current) return;
      const path = to.split('?')[0] ?? to;
      if (path === pathRef.current && !options?.section) {
        resetScroll(lenis);
        return;
      }
      if (reduce) {
        navigate(to);
        window.setTimeout(() => (options?.section ? jumpToSection(options.section, true) : resetScroll(lenis)), 30);
        return;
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
      if (options?.section) jumpToSection(options.section, true);
      else resetScroll(lenis);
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
    [animate, jumpToSection, lenis, navigate, reduce],
  );

  const toSection = useCallback(
    (id: string) => {
      if (pathRef.current === '/') jumpToSection(id, false);
      else void go('/', { section: id });
    },
    [go, jumpToSection],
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
