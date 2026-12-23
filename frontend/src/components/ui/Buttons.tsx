import { useId, useRef, type ReactNode } from 'react';
import { motion, useMotionValue, useReducedMotion, useSpring } from 'motion/react';
import { cn } from '@/lib/cn';
import { TLink } from '@/lib/transition';

export function Arrow({ className }: { className?: string }) {
  return (
    <svg className={className} width="22" height="10" viewBox="0 0 22 10" fill="none" aria-hidden="true">
      <path d="M0 5h20M16 1l4 4-4 4" stroke="currentColor" strokeWidth="1" />
    </svg>
  );
}

type Variant = 'light' | 'dark' | 'brass' | 'gold';

const VARIANT: Record<Variant, string> = {
  light: 'text-bone border-bone/55 before:bg-bone hover:text-ink focus-visible:text-ink',
  dark: 'text-ink border-ink/60 before:bg-ink hover:text-bone focus-visible:text-bone',
  brass: 'bg-brass text-ink border-brass before:bg-bone hover:text-ink',
  gold: 'bg-gold text-coal border-gold before:bg-chalk hover:text-coal focus-visible:text-coal',
};

interface LineButtonProps {
  children: ReactNode;
  variant?: Variant;
  className?: string;
  to?: string;
  href?: string;
  onClick?: () => void;
  type?: 'button' | 'submit';
  disabled?: boolean;
  'data-cursor'?: string;
}

/**
 * Square-cornered hairline button. The fill rises from below on hover —
 * a quiet echo of the plate being loaded onto the bar.
 */
export function LineButton({ children, variant = 'light', className, to, href, onClick, type = 'button', disabled, ...rest }: LineButtonProps) {
  const cls = cn(
    'group/btn relative inline-flex items-center justify-between gap-6 overflow-hidden border px-6 py-[1.05rem] label',
    'transition-colors duration-500 ease-[var(--ease-expo)]',
    'before:absolute before:inset-0 before:translate-y-[101%] before:transition-transform before:duration-500 before:ease-[var(--ease-expo)] hover:before:translate-y-0 focus-visible:before:translate-y-0',
    'disabled:pointer-events-none disabled:opacity-40',
    VARIANT[variant],
    className,
  );
  const inner = (
    <>
      <span className="relative z-10">{children}</span>
      <Arrow className="relative z-10 transition-transform duration-500 ease-[var(--ease-expo)] group-hover/btn:translate-x-1.5" />
    </>
  );
  if (to) {
    return (
      <TLink to={to} className={cls} {...rest}>
        {inner}
      </TLink>
    );
  }
  if (href) {
    return (
      <a href={href} className={cls} {...rest}>
        {inner}
      </a>
    );
  }
  return (
    <button type={type} onClick={onClick} disabled={disabled} className={cls} {...rest}>
      {inner}
    </button>
  );
}

/**
 * The plate: a circular call to action ringed with a slowly turning legend,
 * and drawn toward the pointer. Used where the brand speaks loudest.
 */
export function PlateButton({
  children,
  to,
  onClick,
  type = 'button',
  ring = 'Membership by application',
  tone = 'brass',
  className,
}: {
  children: ReactNode;
  to?: string;
  onClick?: () => void;
  type?: 'button' | 'submit';
  ring?: string;
  tone?: 'brass' | 'bone';
  className?: string;
}) {
  const id = useId().replace(/:/g, '');
  const reduce = useReducedMotion();
  const ref = useRef<HTMLDivElement>(null);
  const mx = useMotionValue(0);
  const my = useMotionValue(0);
  const sx = useSpring(mx, { stiffness: 180, damping: 18, mass: 0.6 });
  const sy = useSpring(my, { stiffness: 180, damping: 18, mass: 0.6 });

  const onMove = (e: React.PointerEvent) => {
    if (reduce || !ref.current || e.pointerType !== 'mouse') return;
    const r = ref.current.getBoundingClientRect();
    mx.set((e.clientX - (r.left + r.width / 2)) * 0.22);
    my.set((e.clientY - (r.top + r.height / 2)) * 0.22);
  };
  const onLeave = () => {
    mx.set(0);
    my.set(0);
  };

  const legend = `${ring.toUpperCase()} · `.repeat(2);
  const cls = cn(
    'group/plate relative grid size-[9.5rem] place-items-center rounded-full sm:size-[11.5rem]',
    tone === 'brass' ? 'text-brass' : 'text-bone',
    className,
  );
  const content = (
    <>
      <svg
        viewBox="0 0 200 200"
        className="absolute inset-0 size-full animate-[spin-slow_28s_linear_infinite] group-hover/plate:[animation-duration:9s]"
        aria-hidden="true"
      >
        <defs>
          <path id={`ring-${id}`} d="M100,100 m-86,0 a86,86 0 1,1 172,0 a86,86 0 1,1 -172,0" />
        </defs>
        <text className="label-svg" fill="currentColor" style={{ fontSize: 9.5 }}>
          <textPath href={`#ring-${id}`} textLength={536} lengthAdjust="spacing">
            {legend}
          </textPath>
        </text>
      </svg>
      <span
        className={cn(
          'relative grid size-[66%] place-items-center overflow-hidden rounded-full transition-colors duration-500',
          tone === 'brass' ? 'bg-brass text-ink' : 'bg-bone text-ink',
          'before:absolute before:inset-0 before:scale-0 before:rounded-full before:bg-ink before:transition-transform before:duration-700 before:ease-[var(--ease-expo)] group-hover/plate:before:scale-110',
          tone === 'brass' ? 'group-hover/plate:text-brass' : 'group-hover/plate:text-bone',
        )}
      >
        <span className="relative z-10 flex flex-col items-center gap-1 label text-center leading-tight">
          {children}
          <Arrow className="mt-1" />
        </span>
      </span>
    </>
  );

  return (
    <motion.div ref={ref} style={{ x: sx, y: sy }} onPointerMove={onMove} onPointerLeave={onLeave} className="inline-block" data-cursor="">
      {to ? (
        <TLink to={to} className={cls}>
          {content}
        </TLink>
      ) : (
        <button type={type} onClick={onClick} className={cls}>
          {content}
        </button>
      )}
    </motion.div>
  );
}
