import { useHref } from 'react-router-dom';
import { nav, site } from '@/content/site';
import { TLink, useTransition } from '@/lib/transition';
import { useLenis, resetScroll } from '@/lib/scroll';
import { Mark } from '@/components/brand/Logo';
import { LineButton } from '@/components/ui/Buttons';

/** Coal footer: a gold call to apply, the index, the visit details, and the motto. */
export function Footer() {
  const { toSection } = useTransition();
  const home = useHref('/');
  const lenis = useLenis();

  return (
    <footer data-theme="dark" className="relative overflow-hidden border-t border-chalk/10 bg-coal text-chalk">
      <div className="shell pt-[clamp(4rem,7vw,6rem)]">
        <div className="flex flex-col justify-between gap-8 border-b border-chalk/10 pb-12 lg:flex-row lg:items-end">
          <div className="flex items-center gap-5">
            <Mark size={44} />
            <p className="headline text-[clamp(3rem,6vw,5.5rem)] uppercase tracking-[0.08em]">{site.name}</p>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <LineButton to="/apply" variant="gold">
              Apply for membership
            </LineButton>
            <LineButton to="/apply?intent=viewing" variant="light">
              Book a tour
            </LineButton>
          </div>
        </div>

        <div className="grid gap-12 py-12 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <p className="label mb-4 text-gold">Explore</p>
            <ul className="space-y-2">
              {nav.map((n) => (
                <li key={n.id}>
                  <a
                    href={`${home}#${n.id}`}
                    onClick={(e) => {
                      e.preventDefault();
                      toSection(n.id);
                    }}
                    className="text-chalk/75 transition-colors hover:text-gold"
                  >
                    {n.label}
                  </a>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <p className="label mb-4 text-gold">Visit</p>
            <address className="not-italic leading-relaxed text-chalk/75">
              {site.address.map((l) => (
                <span key={l} className="block">
                  {l}
                </span>
              ))}
            </address>
          </div>

          <div>
            <p className="label mb-4 text-gold">Hours</p>
            <ul className="space-y-2 leading-relaxed text-chalk/75">
              {site.hours.map((h) => (
                <li key={h.days}>
                  {h.days}
                  <span className="block text-chalk">{h.time}</span>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <p className="label mb-4 text-gold">Write</p>
            <a href={`mailto:${site.email}`} className="border-b border-chalk/30 pb-0.5 transition-colors hover:border-gold hover:text-gold">
              {site.email}
            </a>
            <p className="mt-5 max-w-[28ch] leading-relaxed text-chalk/55">Membership is by application. We reply to every one, in person, within two working days.</p>
          </div>
        </div>
      </div>

      <div className="border-t border-chalk/10">
        <div className="shell flex flex-col items-center justify-between gap-5 py-7 lg:flex-row">
          <p className="label order-2 text-chalk/45 lg:order-1">
            © {new Date().getFullYear()} {site.name} · Photography via{' '}
            <a href="https://unsplash.com/license" target="_blank" rel="noreferrer" className="underline-offset-4 hover:text-gold hover:underline">
              Unsplash
            </a>
          </p>
          <p className="label order-1 flex items-center gap-4 text-[0.8rem] tracking-[0.32em] text-gold lg:order-2">
            {site.motto.map((m, i) => (
              <span key={m} className="flex items-center gap-4">
                {i > 0 && <span aria-hidden="true" className="size-1 rotate-45 bg-current" />}
                {m}
              </span>
            ))}
          </p>
          <div className="order-3 flex items-center gap-8">
            <TLink to="/apply" className="label text-chalk/70 hover:text-gold">
              Apply
            </TLink>
            <button type="button" onClick={() => resetScroll(lenis)} className="label inline-flex items-center gap-3 text-chalk/70 hover:text-gold">
              Top
              <Mark size={16} />
            </button>
          </div>
        </div>
      </div>
    </footer>
  );
}
