import { useState } from 'react';
import { week } from '@/content/club';
import { Shot } from '@/components/ui/Shot';
import { LineButton } from '@/components/ui/Buttons';
import { FadeUp } from '@/components/ui/Reveal';
import { cn } from '@/lib/cn';
import { Eyebrow, Gold, Headline } from './Head';

/** Monday-first index of today (0 = Monday … 6 = Sunday). */
const today = (new Date().getDay() + 6) % 7;

/**
 * The training week as a board: seven columns, six of work and one of rest.
 * Today is marked in gold; hovering (or focusing) a day opens its session.
 * On mobile the board becomes a swipeable strip.
 */
export function Week() {
  const [open, setOpen] = useState<number>(today);

  return (
    <section id="schedule" data-theme="dark" data-section="schedule" className="relative bg-coal py-[clamp(5rem,10vw,9rem)] text-chalk">
      <div className="shell">
        <div className="grid gap-8 lg:grid-cols-[1fr_auto] lg:items-end">
          <div>
            <Eyebrow>The weekly plan</Eyebrow>
            <Headline className="mt-6 text-[clamp(2.6rem,5.2vw,5.4rem)]" lines={['Train smart.', <>Train <Gold>consistently.</Gold></>]} />
          </div>
          <FadeUp className="max-w-[36ch]">
            <p className="text-[1.0625rem] leading-relaxed text-chalk/70">Six days of coached training, balanced across strength, engine and skill. Sunday is for recovery — it is part of the plan.</p>
          </FadeUp>
        </div>

        <ol className="mt-[clamp(3rem,6vw,5rem)] -mx-[var(--shell)] flex snap-x snap-mandatory gap-2 overflow-x-auto px-[var(--shell)] pb-2 [scrollbar-width:none] lg:mx-0 lg:grid lg:grid-cols-7 lg:overflow-visible lg:px-0">
          {week.map((d, i) => {
            const isOpen = open === i;
            const isToday = today === i;
            return (
              <li
                key={d.day}
                tabIndex={0}
                onMouseEnter={() => setOpen(i)}
                onFocus={() => setOpen(i)}
                className={cn(
                  'group relative flex w-[62vw] max-w-[17rem] shrink-0 snap-start flex-col outline-offset-4 sm:w-[34vw] lg:w-auto lg:max-w-none',
                  d.rest ? 'border border-gold/60' : 'border border-chalk/10',
                )}
              >
                <div className={cn('flex items-baseline justify-between px-4 pb-3 pt-4 transition-colors duration-500', isOpen && !d.rest && 'bg-gold text-coal')}>
                  <span className="font-display text-[1.9rem] font-bold uppercase leading-none tracking-tight">{d.short}</span>
                  {isToday && <span className={cn('label', isOpen && !d.rest ? 'text-coal' : 'text-gold')}>Today</span>}
                </div>
                <p className={cn('label px-4 pb-4 pt-1', isOpen && !d.rest ? 'bg-gold text-coal' : 'text-chalk/70', d.rest && 'text-gold')}>{d.focus}</p>
                <div className="relative aspect-[3/4] overflow-hidden lg:aspect-[3/5]">
                  <Shot
                    id={d.shot}
                    sizes="(min-width: 1024px) 14vw, 62vw"
                    className="absolute inset-0"
                    imgClassName={cn('transition-transform duration-[1.2s] ease-[var(--ease-expo)]', isOpen ? 'scale-105' : 'scale-100', d.rest && 'opacity-70')}
                  />
                  <div className={cn('absolute inset-0 bg-gradient-to-t from-coal via-coal/50 to-transparent transition-opacity duration-500', isOpen ? 'opacity-100' : 'opacity-60')} />
                  <p className={cn('absolute inset-x-0 bottom-0 p-4 text-[0.95rem] leading-snug text-chalk transition-all duration-500', isOpen ? 'translate-y-0 opacity-100' : 'translate-y-3 opacity-0 max-lg:translate-y-0 max-lg:opacity-100')}>
                    {d.session}
                  </p>
                </div>
              </li>
            );
          })}
        </ol>

        <div className="mt-10 flex flex-wrap items-center justify-between gap-6 border-t border-chalk/15 pt-8">
          <p className="label text-chalk/60">Classes run every training day · Open floor for members outside class times</p>
          <LineButton to="/apply?intent=viewing" variant="light">
            Try a session
          </LineButton>
        </div>
      </div>
    </section>
  );
}
