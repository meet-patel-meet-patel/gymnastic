import { useState } from 'react';
import { services } from '@/content/club';
import { Shot } from '@/components/ui/Shot';
import { LineButton } from '@/components/ui/Buttons';
import { FadeUp } from '@/components/ui/Reveal';
import { cn } from '@/lib/cn';
import { Eyebrow, Gold, Headline } from './Head';

/**
 * Four services as tall photographic panels. On desktop the panel under the
 * pointer (or focus) opens wide and tells its story; on touch they become a
 * swipeable rail of full cards.
 */
export function Services() {
  const [open, setOpen] = useState(0);

  return (
    <section id="services" data-theme="dark" data-section="services" className="relative bg-coal py-[clamp(5rem,10vw,9rem)] text-chalk">
      <div className="shell grid gap-12 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,2fr)] lg:gap-[clamp(2rem,4vw,5rem)]">
        <div className="flex flex-col justify-between gap-10">
          <div>
            <Eyebrow>Our services</Eyebrow>
            <Headline className="mt-6 text-[clamp(2.4rem,3.9vw,4.4rem)]" lines={['Four ways', <>to get <Gold>stronger.</Gold></>]} />
            <FadeUp>
              <p className="mt-7 max-w-[34ch] text-[1.0625rem] leading-relaxed text-chalk/70">
                From loud, coached group classes to one-to-one sessions with your own coach — pick how you train. The standard stays the same.
              </p>
            </FadeUp>
          </div>
          <FadeUp delay={0.1}>
            <LineButton to="/apply?intent=viewing" variant="light">
              Book a free visit
            </LineButton>
          </FadeUp>
        </div>

        {/* desktop: expanding panels */}
        <ul className="hidden h-[min(78svh,46rem)] gap-3 lg:flex">
          {services.map((s, i) => {
            const active = open === i;
            return (
              <li
                key={s.id}
                tabIndex={0}
                onMouseEnter={() => setOpen(i)}
                onFocus={() => setOpen(i)}
                aria-label={s.title}
                className={cn(
                  'group relative min-w-0 cursor-default overflow-hidden outline-offset-4 transition-[flex-grow] duration-700 ease-[var(--ease-expo)]',
                  active ? 'grow-[3.2]' : 'grow',
                )}
                style={{ flexBasis: 0 }}
              >
                <Shot
                  id={s.shot}
                  sizes="(min-width: 1024px) 45vw, 90vw"
                  className="absolute inset-0"
                  imgClassName={cn('transition-transform duration-[1.4s] ease-[var(--ease-expo)]', active ? 'scale-100' : 'scale-110')}
                />
                <div className="absolute inset-0 bg-gradient-to-t from-coal via-coal/30 to-coal/10" />
                <span className={cn('absolute right-5 top-4 font-display text-[3.5rem] font-bold leading-none transition-colors duration-500', active ? 'text-gold' : 'text-chalk/40')}>
                  {String(i + 1).padStart(2, '0')}
                </span>
                <div className="absolute inset-x-0 bottom-0 p-6">
                  <h3 className={cn('headline text-[clamp(1.4rem,1.9vw,2.1rem)] transition-[max-width] duration-700', active ? 'max-w-[20ch]' : 'max-w-[9ch]')}>{s.title}</h3>
                  <div className={cn('grid transition-[grid-template-rows,opacity] duration-700 ease-[var(--ease-expo)]', active ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0')}>
                    <div className="overflow-hidden">
                      <p className="mt-4 max-w-[40ch] text-chalk/80">{s.line}</p>
                      <ul className="mt-5 flex flex-wrap gap-x-5 gap-y-2">
                        {s.detail.map((d) => (
                          <li key={d} className="label flex items-center gap-2 text-chalk/80">
                            <span aria-hidden="true" className="size-1.5 rotate-45 bg-gold" />
                            {d}
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </div>
                <span aria-hidden="true" className={cn('absolute inset-x-0 bottom-0 h-1 origin-left bg-gold transition-transform duration-700', active ? 'scale-x-100' : 'scale-x-0')} />
              </li>
            );
          })}
        </ul>

        {/* touch: swipeable rail */}
        <ul className="-mx-[var(--shell)] flex snap-x snap-mandatory gap-3 overflow-x-auto px-[var(--shell)] pb-2 [scrollbar-width:none] lg:hidden">
          {services.map((s, i) => (
            <li key={s.id} className="relative aspect-[4/5] w-[82vw] max-w-[24rem] shrink-0 snap-start overflow-hidden sm:w-[46vw]">
              <Shot id={s.shot} sizes="82vw" className="absolute inset-0" />
              <div className="absolute inset-0 bg-gradient-to-t from-coal via-coal/40 to-transparent" />
              <span className="absolute right-4 top-3 font-display text-[2.6rem] font-bold leading-none text-gold">{String(i + 1).padStart(2, '0')}</span>
              <div className="absolute inset-x-0 bottom-0 p-5">
                <h3 className="headline text-[1.7rem]">{s.title}</h3>
                <p className="mt-3 text-[0.95rem] leading-relaxed text-chalk/80">{s.line}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
