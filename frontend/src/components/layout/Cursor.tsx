import { useEffect, useState } from 'react';
import { motion, useMotionValue, useSpring } from 'motion/react';
import { useFinePointer } from '@/lib/hooks';

type Mode = 'idle' | 'link' | 'label';

/**
 * A two-part cursor: an exact dot and a trailing ring. Over anything marked
 * `data-cursor="Drag"` the ring becomes a labelled disc; over links it swells.
 * Only mounted for precise pointers, and never replaces the system cursor.
 */
export function Cursor() {
  const fine = useFinePointer();
  const x = useMotionValue(-100);
  const y = useMotionValue(-100);
  const rx = useSpring(x, { stiffness: 380, damping: 34, mass: 0.5 });
  const ry = useSpring(y, { stiffness: 380, damping: 34, mass: 0.5 });
  const [mode, setMode] = useState<Mode>('idle');
  const [label, setLabel] = useState('');
  const [down, setDown] = useState(false);

  useEffect(() => {
    if (!fine) return;
    const move = (e: PointerEvent) => {
      x.set(e.clientX);
      y.set(e.clientY);
    };
    const over = (e: PointerEvent) => {
      const t = e.target as HTMLElement | null;
      const tagged = t?.closest<HTMLElement>('[data-cursor]');
      if (tagged && tagged.dataset.cursor) {
        setMode('label');
        setLabel(tagged.dataset.cursor);
      } else if (t?.closest('a, button, [role="button"], input, textarea, select, label, summary')) {
        setMode('link');
      } else {
        setMode('idle');
      }
    };
    const dn = () => setDown(true);
    const up = () => setDown(false);
    window.addEventListener('pointermove', move, { passive: true });
    window.addEventListener('pointerover', over, { passive: true });
    window.addEventListener('pointerdown', dn);
    window.addEventListener('pointerup', up);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerover', over);
      window.removeEventListener('pointerdown', dn);
      window.removeEventListener('pointerup', up);
    };
  }, [fine, x, y]);

  if (!fine) return null;

  const size = mode === 'label' ? 92 : mode === 'link' ? 54 : 34;
  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-[130]">
      <motion.div className="absolute left-0 top-0 mix-blend-difference" style={{ x: rx, y: ry }}>
        <motion.div
          className="grid -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border border-white"
          animate={{
            width: size,
            height: size,
            scale: down ? 0.85 : 1,
            backgroundColor: mode === 'label' ? 'rgba(255,255,255,1)' : 'rgba(255,255,255,0)',
          }}
          transition={{ type: 'spring', stiffness: 320, damping: 26 }}
        >
          <span className="label text-[0.6rem] text-black" style={{ opacity: mode === 'label' ? 1 : 0 }}>
            {label}
          </span>
        </motion.div>
      </motion.div>
      <motion.div className="absolute left-0 top-0 size-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-brass" style={{ x, y }} />
    </div>
  );
}
