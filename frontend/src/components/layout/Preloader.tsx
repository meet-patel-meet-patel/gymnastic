import { useEffect, useState } from 'react';
import { animate, motion, useReducedMotion } from 'motion/react';
import { QUART } from '@/lib/cn';
import { shouldPlayIntro, useIntro } from '@/lib/intro';
import { Wordmark } from '@/components/brand/Logo';

type Phase = 'run' | 'exit' | 'gone';

/**
 * The opening scene: a plate is drawn ring by ring while a reading counts
 * from 000 to 100, then the curtain lifts to reveal the hero. Plays once per
 * session; skipped entirely for reduced motion.
 */
export function Preloader() {
  const { finish } = useIntro();
  const reduce = useReducedMotion();
  const [phase, setPhase] = useState<Phase>(() => (shouldPlayIntro() ? 'run' : 'gone'));
  const [count, setCount] = useState(0);
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    if (phase !== 'run') return;
    if (reduce) {
      finish();
      setPhase('gone');
      return;
    }
    document.documentElement.style.overflow = 'hidden';
    const controls = animate(0, 1, {
      duration: 1.7,
      ease: [0.65, 0, 0.35, 1],
      onUpdate: (v) => {
        setProgress(v);
        setCount(Math.round(v * 100));
      },
      onComplete: () => {
        setPhase('exit');
        window.setTimeout(finish, 280);
      },
    });
    return () => {
      controls.stop();
      document.documentElement.style.overflow = '';
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (phase === 'gone') return null;

  return (
    <motion.div
      aria-hidden="true"
      className="grain fixed inset-0 z-[120] flex flex-col justify-between bg-ink px-[var(--shell)] py-8 text-bone"
      initial={false}
      animate={phase === 'exit' ? { y: '-100%' } : { y: 0 }}
      transition={{ duration: 1.05, ease: QUART }}
      onAnimationComplete={() => {
        if (phase === 'exit') {
          document.documentElement.style.overflow = '';
          setPhase('gone');
        }
      }}
    >
      <div className="flex items-start justify-between">
        <Wordmark className="!pl-0 !text-base" />
        <span className="label text-ash">Private performance house</span>
      </div>

      <div className="absolute inset-0 grid place-items-center">
        <svg viewBox="0 0 200 200" className="size-[min(62vw,22rem)]" fill="none">
          <circle cx="100" cy="100" r="92" stroke="currentColor" strokeWidth="1" opacity="0.18" />
          <circle
            cx="100"
            cy="100"
            r="92"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeDasharray="578"
            strokeDashoffset={578 * (1 - progress)}
            transform="rotate(-90 100 100)"
          />
          <circle
            cx="100"
            cy="100"
            r="62"
            stroke="#d8aa2f"
            strokeWidth="14"
            strokeDasharray="1.8 6.3"
            opacity={Math.min(1, progress * 2)}
          />
          <circle cx="100" cy="100" r="9" fill="currentColor" opacity={Math.min(1, progress * 3)} />
        </svg>
      </div>

      <div className="flex items-end justify-between">
        <span className="label text-ash">Calibrating</span>
        <span
          className="display italic tabular-nums leading-none"
          style={{ fontSize: 'clamp(4rem, 15vw, 11rem)', letterSpacing: '-0.05em' }}
        >
          {String(count).padStart(3, '0')}
        </span>
      </div>
    </motion.div>
  );
}
