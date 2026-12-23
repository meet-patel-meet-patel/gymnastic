import { useLocation } from 'react-router-dom';
import { Logo } from '@/components/brand/Logo';
import { LineButton } from '@/components/ui/Buttons';
import { TLink } from '@/lib/transition';
import { useThemeAtProbe } from '@/lib/hooks';
import { cn } from '@/lib/cn';

interface NavProps {
  menuOpen: boolean;
  onToggleMenu: () => void;
}

/**
 * Fixed bar: index (left), wordmark (centre), apply (right). It reads the
 * `data-theme` of whatever surface sits beneath it and flips between bone and
 * ink so it is never lost against a section change.
 */
export function Nav({ menuOpen, onToggleMenu }: NavProps) {
  const { pathname } = useLocation();
  const under = useThemeAtProbe(36, [pathname]);
  const theme = menuOpen ? 'dark' : under;

  return (
    <header
      className={cn(
        'fixed inset-x-0 top-0 z-[70] transition-colors duration-500',
        theme === 'dark' ? 'text-bone' : 'text-ink',
      )}
    >
      <nav
        aria-label="Primary"
        className="grid h-[var(--nav-h)] grid-cols-[1fr_auto_1fr] items-center px-[var(--shell)]"
      >
        <button
          type="button"
          onClick={onToggleMenu}
          aria-expanded={menuOpen}
          aria-controls="site-menu"
          className="group flex w-max items-center gap-3"
          data-cursor=""
        >
          <span className="relative block h-3 w-7" aria-hidden="true">
            <span
              className={cn(
                'absolute left-0 h-px w-full bg-current transition-all duration-500 ease-[var(--ease-expo)]',
                menuOpen ? 'top-1/2 rotate-45' : 'top-0 group-hover:w-5',
              )}
            />
            <span
              className={cn(
                'absolute left-0 h-px w-full bg-current transition-all duration-500 ease-[var(--ease-expo)]',
                menuOpen ? 'top-1/2 -rotate-45' : 'bottom-0',
              )}
            />
          </span>
          <span className="label">{menuOpen ? 'Close' : 'Index'}</span>
        </button>

        <TLink to="/" aria-label="OSSA — home" className="justify-self-center" onNavigate={menuOpen ? onToggleMenu : undefined}>
          <Logo className="[&>svg]:hidden sm:[&>svg]:block" />
        </TLink>

        <div className="justify-self-end">
          <LineButton
            to="/apply"
            variant={theme === 'dark' ? 'light' : 'dark'}
            className="!px-4 !py-2.5 sm:!px-5 sm:!py-3 [&_svg]:hidden sm:[&_svg]:block"
          >
            Apply
          </LineButton>
        </div>
      </nav>
    </header>
  );
}
