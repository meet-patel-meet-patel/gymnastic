import { cn } from '@/lib/cn';

/**
 * The OSSA mark: a calibrated plate seen end-on. Outer rim, a graduated
 * ring (24 divisions) and the bar passing through the centre.
 */
export function Mark({ className, size = 28 }: { className?: string; size?: number }) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} className={className} aria-hidden="true" fill="none">
      <circle cx="24" cy="24" r="21.25" stroke="currentColor" strokeWidth="1.5" />
      <circle cx="24" cy="24" r="14" stroke="currentColor" strokeWidth="4" strokeDasharray="0.9 2.765" opacity="0.8" />
      <circle cx="24" cy="24" r="3.4" fill="currentColor" />
    </svg>
  );
}

export function Wordmark({ className }: { className?: string }) {
  return (
    <span
      className={cn('font-display text-[1.65rem] font-semibold leading-none tracking-[0.34em] pl-[0.34em]', className)}
      style={{ fontOpticalSizing: 'auto' }}
    >
      OSSA
    </span>
  );
}

export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-3', className)}>
      <Mark size={26} />
      <Wordmark />
    </span>
  );
}
