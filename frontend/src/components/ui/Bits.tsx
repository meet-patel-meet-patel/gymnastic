import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

/** "II — Programmes": numeral, a short rule, and the section's name. */
export function SectionLabel({ numeral, children, className }: { numeral: string; children: ReactNode; className?: string }) {
  return (
    <p className={cn('label flex items-center gap-4', className)}>
      <span>{numeral}</span>
      <span aria-hidden="true" className="h-px w-10 bg-current opacity-50" />
      <span>{children}</span>
    </p>
  );
}

/** The knurled divider — diamond cross-hatch cut into a grip. */
export function Knurl({ className }: { className?: string }) {
  return <div aria-hidden="true" className={cn('knurl', className)} />;
}

/** Endless line of instrument readings. Duplicated once so the loop is seamless. */
export function Marquee({ items, className }: { items: ReadonlyArray<string>; className?: string }) {
  const row = (
    <ul className="flex shrink-0 items-center" aria-hidden="true">
      {items.map((item) => (
        <li key={item} className="label flex items-center whitespace-nowrap">
          <span>{item}</span>
          <span className="mx-8 inline-block size-1 rotate-45 bg-current opacity-60" />
        </li>
      ))}
    </ul>
  );
  return (
    <div className={cn('flex overflow-hidden', className)}>
      <div className="flex w-max animate-[marquee_46s_linear_infinite]">
        {row}
        {row}
      </div>
    </div>
  );
}
