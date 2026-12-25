import { useEffect, useRef } from 'react';
import { onFrame, useLenis } from '../lib/scroll';
import './extras.css';

/** A button back to the top. The ring around it shows how far down the page you are. */
export function Up() {
  const ref = useRef<HTMLButtonElement>(null);
  const lenis = useLenis();
  useEffect(
    () =>
      onFrame(() => {
        const el = ref.current;
        if (!el) return;
        const y = window.scrollY;
        el.style.setProperty('--read', (y / Math.max(1, document.documentElement.scrollHeight - innerHeight)).toFixed(4));
        el.toggleAttribute('data-on', y > innerHeight * 1.2);
      }),
    [],
  );
  const up = () => {
    if (lenis.current) lenis.current.scrollTo(0, { duration: 1.6 });
    else window.scrollTo({ top: 0, behavior: 'smooth' });
    document.getElementById('main')?.focus({ preventScroll: true });
  };
  return (
    <button ref={ref} type="button" className="up" onClick={up} aria-label="Back to the top">
      <svg viewBox="0 0 48 48" fill="none" aria-hidden="true">
        <circle cx="24" cy="24" r="22" className="up-track" />
        <circle cx="24" cy="24" r="22" className="up-ring" pathLength="1" />
        <path d="M17 27l7-7 7 7" className="up-arrow" />
      </svg>
    </button>
  );
}

/** With a mouse, the pointer carries a small light. It opens into a ring over things you can press. */
export function Pointer() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || !window.matchMedia('(hover: hover) and (pointer: fine)').matches || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let x = 0;
    let y = 0;
    let rx = 0;
    let ry = 0;
    let id = 0;
    let on = false;
    const [dot, ring] = el.children as unknown as [HTMLElement, HTMLElement];
    const word = ring.firstElementChild as HTMLElement;
    const step = () => {
      rx += (x - rx) * 0.2;
      ry += (y - ry) * 0.2;
      ring.style.transform = `translate3d(${rx}px, ${ry}px, 0)`;
      id = Math.abs(x - rx) + Math.abs(y - ry) > 0.1 ? requestAnimationFrame(step) : 0;
    };
    const move = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      x = e.clientX;
      y = e.clientY;
      if (!on) {
        on = true;
        rx = x;
        ry = y;
        el.setAttribute('data-on', '');
        document.documentElement.classList.add('own-pointer');
      }
      dot.style.transform = `translate3d(${x}px, ${y}px, 0)`;
      const over = (e.target as Element | null)?.closest?.('a, button, label, input, select, textarea, summary, [role="button"], [role="slider"]');
      el.setAttribute('data-over', !over ? '' : over.matches('input, textarea, select') ? 'field' : 'press');
      const say = over?.getAttribute('data-say') ?? '';
      if (say) word.textContent = say;
      el.toggleAttribute('data-says', !!say);
      id ||= requestAnimationFrame(step);
    };
    const leave = () => {
      on = false;
      el.removeAttribute('data-on');
    };
    window.addEventListener('pointermove', move, { passive: true });
    document.documentElement.addEventListener('pointerleave', leave);
    return () => {
      cancelAnimationFrame(id);
      window.removeEventListener('pointermove', move);
      document.documentElement.removeEventListener('pointerleave', leave);
      document.documentElement.classList.remove('own-pointer');
    };
  }, []);
  return (
    <div ref={ref} className="pointer" aria-hidden="true">
      <i />
      <b><em /></b>
    </div>
  );
}
