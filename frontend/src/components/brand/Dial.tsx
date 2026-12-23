import { cn } from '@/lib/cn';

/**
 * A graduated dial — the plate's scale lifted out and enlarged. Used as a
 * quiet architectural backdrop behind the hero and the finale.
 */
export function Dial({ className, spin = true }: { className?: string; spin?: boolean }) {
  const ticks = Array.from({ length: 120 }, (_, i) => {
    const a = (i / 120) * Math.PI * 2;
    const long = i % 5 === 0;
    const r1 = long ? 172 : 184;
    const r2 = 196;
    return { x1: 200 + Math.cos(a) * r1, y1: 200 + Math.sin(a) * r1, x2: 200 + Math.cos(a) * r2, y2: 200 + Math.sin(a) * r2, key: i, long };
  });
  return (
    <svg viewBox="0 0 400 400" fill="none" className={cn('text-bone', className)} aria-hidden="true">
      <g className={spin ? 'origin-center animate-[spin-slow_240s_linear_infinite]' : undefined}>
        {ticks.map((t) => (
          <line key={t.key} x1={t.x1} y1={t.y1} x2={t.x2} y2={t.y2} stroke="currentColor" strokeWidth={t.long ? 1 : 0.6} />
        ))}
      </g>
      <circle cx="200" cy="200" r="199" stroke="currentColor" strokeWidth="0.8" />
      <circle cx="200" cy="200" r="150" stroke="currentColor" strokeWidth="0.6" strokeDasharray="1.5 5" />
      <circle cx="200" cy="200" r="104" stroke="currentColor" strokeWidth="0.8" />
      <circle cx="200" cy="200" r="22" stroke="currentColor" strokeWidth="0.8" />
      <path d="M200 0v42M200 358v42M0 200h42M358 200h42" stroke="currentColor" strokeWidth="0.8" />
    </svg>
  );
}
