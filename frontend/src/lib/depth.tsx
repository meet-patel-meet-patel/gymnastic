import { createElement, useEffect, useLayoutEffect, useRef, type CSSProperties, type ElementType, type HTMLAttributes, type ReactNode, type Ref } from 'react';
import { clamp, cx, REDUCED, useReduced } from './media';
import { onFrame } from './scroll';
import './depth.css';

/**
 * Parallax for the parts of a page that are not on the stage:
 *   z below 0 moves slower than the page (pictures behind words),
 *   z above 0 moves faster (things in front of them).
 */

/** Browsers that can tie an animation to the scroll do this off the main thread: no jitter on phones. */
const native = typeof CSS !== 'undefined' && CSS.supports('animation-timeline: view()');

type DepthProps = {
  /** How far the element travels while it crosses the screen, in halves of the window height. -0.4 to 0.4 is plenty. */
  z?: number;
  /** Sideways travel, in halves of the window width: positive moves left as you scroll down. */
  x?: number;
  as?: ElementType;
  className?: string;
  style?: CSSProperties;
  children?: ReactNode;
} & Omit<HTMLAttributes<HTMLElement>, 'style' | 'className'>;

export function Depth({ z = 0, x = 0, as = 'div', className, style, children, ...rest }: DepthProps) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || native || window.matchMedia(REDUCED).matches) return;
    let last = '';
    return onFrame(() => {
      // measure without the shift that is applied now
      const r = el.getBoundingClientRect();
      const m = new DOMMatrixReadOnly(getComputedStyle(el).transform);
      const top = r.top - m.m42;
      const vh = window.innerHeight;
      if (top > vh * 1.4 || top + r.height < -vh * 0.4) return;
      const p = clamp((vh - top) / (vh + r.height));
      const t = `translate3d(${(x * (1 - 2 * p) * window.innerWidth) / 2}px, ${(z * (1 - 2 * p) * vh) / 2}px, 0)`;
      if (t !== last) el.style.transform = last = t;
    });
  }, [x, z]);
  return createElement(as, { ref, className: cx('depth', className), style: { '--z': z, '--x': x, ...style } as CSSProperties, ...rest }, children);
}

type PinnedProps = {
  /** How long the scene stays pinned, in window heights: 2 means one extra window of scrolling. */
  length?: number;
  /** Called in every scrolled frame with progress 0 to 1, and with the scene's element. */
  onProgress?: (p: number, el: HTMLElement) => void;
  /** Where the scene rests for people who ask for less motion. */
  rest?: number;
  as?: ElementType;
  className?: string;
  sceneClassName?: string;
  sceneRef?: Ref<HTMLDivElement>;
  children?: ReactNode;
  id?: string;
  'aria-labelledby'?: string;
  'aria-label'?: string;
};

/**
 * A scene that stays on screen while you scroll through it. Its progress is on the
 * scene as the CSS variable --p (0 to 1), so children can move with calc(var(--p) * …).
 */
export function Pinned({ length = 2, onProgress, rest = 0, as = 'section', className, sceneClassName, sceneRef, children, ...aria }: PinnedProps) {
  const outer = useRef<HTMLElement>(null);
  const scene = useRef<HTMLDivElement>(null);
  const reduced = useReduced();
  const cb = useRef(onProgress);
  useLayoutEffect(() => {
    cb.current = onProgress;
  });
  useLayoutEffect(() => {
    const el = outer.current;
    const s = scene.current;
    if (!el || !s) return;
    let last = -1;
    const set = (p: number) => {
      if (Math.abs(p - last) < 0.0002) return;
      last = p;
      s.style.setProperty('--p', p.toFixed(4));
      cb.current?.(p, s);
    };
    if (reduced) return set(rest);
    return onFrame(() => {
      const r = el.getBoundingClientRect();
      const run = r.height - window.innerHeight;
      if (r.top > window.innerHeight * 1.2 || r.bottom < -window.innerHeight * 0.2) return;
      set(run > 0 ? clamp(-r.top / run) : 0);
    });
  }, [reduced, rest]);
  return createElement(
    as,
    { ref: outer, className: cx('pinned', className), style: { '--length': reduced ? 1 : length } as CSSProperties, ...aria },
    <div
      ref={(node) => {
        scene.current = node;
        if (typeof sceneRef === 'function') sceneRef(node);
        else if (sceneRef) sceneRef.current = node;
      }}
      className={cx('pinned-scene', sceneClassName)}
    >
      {children}
    </div>,
  );
}
