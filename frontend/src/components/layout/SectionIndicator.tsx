import { useLocation } from 'react-router-dom';
import { nav } from '@/content/site';
import { useActiveSection, useThemeAtProbe } from '@/lib/hooks';
import { cn } from '@/lib/cn';

/**
 * Bottom-left reading: "03 / 06 — The House". Orientation without a sidebar.
 * Desktop only; colour follows the surface beneath it.
 */
export function SectionIndicator() {
  const { pathname } = useLocation();
  const theme = useThemeAtProbe(typeof window === 'undefined' ? 450 : window.innerHeight / 2, [pathname]);
  const active = useActiveSection([pathname]);
  if (pathname !== '/') return null;

  const idx = nav.findIndex((n) => n.id === active.id);
  const item = idx >= 0 ? nav[idx] : undefined;

  return (
    <div
      aria-hidden="true"
      className={cn(
        'label pointer-events-none fixed right-[calc(var(--shell)/2-0.4rem)] top-1/2 z-40 hidden -translate-y-1/2 rotate-180 items-center gap-3 [writing-mode:vertical-rl] transition-[color,opacity] duration-500 lg:flex',
        theme === 'dark' ? 'text-bone/80' : 'text-ink/80',
        item ? 'opacity-100' : 'opacity-0',
      )}
    >
      <span className="tabular-nums">{item ? String(idx + 1).padStart(2, '0') : '00'}</span>
      <span className="h-8 w-px bg-current opacity-50" />
      <span>{item?.label ?? ''}</span>
    </div>
  );
}
