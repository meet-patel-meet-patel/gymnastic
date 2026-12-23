import { useEffect, useRef } from 'react';
import { useHref } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { nav, site } from '@/content/site';
import { EXPO, QUART, cn } from '@/lib/cn';
import { useLenis } from '@/lib/scroll';
import { TLink, useTransition } from '@/lib/transition';
import { Knurl } from '@/components/ui/Bits';
import { LineButton } from '@/components/ui/Buttons';

/** Full-screen index. A real dialog: focus is trapped, Esc closes, scroll is locked. */
export function Menu({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { toSection } = useTransition();
  const lenis = useLenis();
  const reduce = useReducedMotion();
  const panel = useRef<HTMLDivElement>(null);
  const home = useHref('/');

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    lenis?.stop();
    document.documentElement.style.overflow = 'hidden';
    const t = window.setTimeout(() => panel.current?.querySelector<HTMLElement>('a, button')?.focus(), 350);

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
        return;
      }
      if (e.key !== 'Tab' || !panel.current) return;
      const focusables = panel.current.querySelectorAll<HTMLElement>('a[href], button:not([disabled])');
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (!first || !last) return;
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(t);
      document.removeEventListener('keydown', onKey);
      document.documentElement.style.overflow = '';
      lenis?.start();
      previous?.focus?.();
    };
  }, [open, lenis, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          id="site-menu"
          ref={panel}
          role="dialog"
          aria-modal="true"
          aria-label="Site index"
          className="grain fixed inset-0 z-[60] overflow-y-auto bg-iron text-bone"
          initial={reduce ? { opacity: 0 } : { clipPath: 'inset(0 0 100% 0)' }}
          animate={reduce ? { opacity: 1 } : { clipPath: 'inset(0 0 0% 0)' }}
          exit={reduce ? { opacity: 0 } : { clipPath: 'inset(0 0 100% 0)' }}
          transition={{ duration: 0.9, ease: QUART }}
        >
          <div className="shell grid-12 min-h-full content-between gap-y-12 pb-10 pt-[calc(var(--nav-h)+2.5rem)]">
            <ul className="col-span-12 lg:col-span-7">
              {nav.map((item, i) => (
                <li key={item.id} className="group/item overflow-hidden border-t border-bone/15 first:border-t-0">
                  <motion.a
                    href={`${home}#${item.id}`}
                    onClick={(e) => {
                      e.preventDefault();
                      onClose();
                      window.setTimeout(() => toSection(item.id), 520);
                    }}
                    className="flex items-baseline gap-5 py-[0.35em] transition-[opacity,transform] duration-500 ease-[var(--ease-expo)] group-hover/item:translate-x-3 [ul:hover_&]:opacity-35 [ul:hover_li:hover_&]:opacity-100 sm:gap-8"
                    initial={reduce ? false : { y: '105%' }}
                    animate={{ y: 0 }}
                    transition={{ duration: 1, ease: EXPO, delay: 0.35 + i * 0.06 }}
                  >
                    <span className="label w-8 shrink-0 text-brass">{item.numeral}</span>
                    <span className="display whitespace-nowrap text-[clamp(2.4rem,min(8.4vw,8.4svh),7.2rem)] group-hover/item:italic">{item.label}</span>
                    <span className="label ml-auto hidden max-w-[14rem] text-right text-ash opacity-0 transition-opacity duration-500 group-hover/item:opacity-100 xl:block">
                      {item.blurb}
                    </span>
                  </motion.a>
                </li>
              ))}
            </ul>

            <div className="col-span-12 flex flex-col justify-between gap-10 lg:col-span-4 lg:col-start-9">
              <div className="grid grid-cols-2 gap-8 lg:grid-cols-1">
                <div>
                  <p className="label mb-3 text-brass">Visit</p>
                  <address className="not-italic leading-relaxed text-bone/80">
                    {site.address.map((l) => (
                      <span key={l} className="block">
                        {l}
                      </span>
                    ))}
                  </address>
                </div>
                <div>
                  <p className="label mb-3 text-brass">Hours</p>
                  <ul className="leading-relaxed text-bone/80">
                    {site.hours.map((h) => (
                      <li key={h.days}>
                        {h.days} <span className="text-bone">{h.time}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="col-span-2 lg:col-span-1">
                  <p className="label mb-3 text-brass">Write</p>
                  <a href={`mailto:${site.email}`} className="border-b border-bone/30 pb-0.5 text-bone/90 hover:border-brass">
                    {site.email}
                  </a>
                </div>
              </div>
              <LineButton to="/apply" variant="light" className="w-full sm:w-auto" data-cursor="">
                Apply for membership
              </LineButton>
            </div>

            <div className={cn('col-span-12 text-bone')}>
              <Knurl />
              <p className="label mt-4 flex justify-between text-ash">
                <span>{site.descriptor}</span>
                <TLink to="/" className="hover:text-bone" onNavigate={onClose}>
                  {site.tagline}
                </TLink>
              </p>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
