import { useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { coaches, type Coach } from '@/content/coaches';
import { programmes } from '@/content/programmes';
import { EXPO, QUART, cn } from '@/lib/cn';
import { Photo } from '@/components/ui/Photo';
import { SectionLabel } from '@/components/ui/Bits';
import { FadeUp, RevealText } from '@/components/ui/Reveal';
import { useIsDesktop } from '@/lib/hooks';

function programmeName(id: Coach['programme']): string {
  return programmes.find((p) => p.id === id)?.name ?? '';
}

function Facts({ coach }: { coach: Coach }) {
  return (
    <>
      <dl className="grid grid-cols-2 gap-x-6 border-t border-bone/20">
        <div className="border-b border-bone/15 py-2.5">
          <dt className="label text-ash">Programme</dt>
          <dd className="mt-0.5">{programmeName(coach.programme)}</dd>
        </div>
        <div className="border-b border-bone/15 py-2.5">
          <dt className="label text-ash">Coaching</dt>
          <dd className="mt-0.5">{coach.years} years</dd>
        </div>
      </dl>
      <ul className="mt-5 flex flex-wrap gap-2" aria-label="Focus areas">
        {coach.focus.map((f) => (
          <li key={f} className="label border border-bone/25 px-3 py-1.5 text-bone/80">
            {f}
          </li>
        ))}
      </ul>
    </>
  );
}

/**
 * An index of names set at poster scale, each with its own line of belief.
 * On desktop the list stays still while the portrait beside it changes; on
 * small screens each name opens in place.
 */
export function Coaches() {
  const reduce = useReducedMotion();
  const desktop = useIsDesktop();
  const [active, setActive] = useState(0);
  const coach = coaches[active]!;

  return (
    <section id="coaches" data-theme="dark" data-section="coaches" className="grain relative bg-ink text-bone">
      <div className="shell pb-[clamp(5rem,10vw,10rem)] pt-[clamp(6rem,12vw,12rem)]">
        <div className="grid-12 items-end gap-y-8">
          <div className="col-span-12 lg:col-span-8">
            <SectionLabel numeral="IV">Coaches</SectionLabel>
            <RevealText as="h2" text="The standard has *names*." className="display mt-6 text-[clamp(3rem,8vw,9.2rem)] leading-[0.92]" />
          </div>
          <FadeUp className="col-span-12 max-w-[36ch] text-[1.0625rem] leading-relaxed text-bone/70 lg:col-span-3 lg:col-start-10">
            <p>Four coaches, one per discipline, each accountable for the people they train. No rotating roster; no stranger on your session.</p>
          </FadeUp>
        </div>

        <div className="grid-12 mt-[clamp(3.5rem,7vw,7rem)]">
          <ul className="col-span-12 border-t border-bone/80 lg:col-span-7">
            {coaches.map((c, i) => {
              const open = i === active;
              return (
                <li key={c.id} className="border-b border-bone/20">
                  <button
                    type="button"
                    onClick={() => setActive(i)}
                    onMouseEnter={() => desktop && setActive(i)}
                    onFocus={() => desktop && setActive(i)}
                    aria-expanded={open}
                    className="group grid w-full grid-cols-[2.2rem_1fr_auto] items-baseline gap-x-3 py-[clamp(1.4rem,2.6vw,2.6rem)] text-left sm:grid-cols-[3.5rem_1fr_auto]"
                  >
                    <span className={cn('label transition-colors duration-500', open ? 'text-brass' : 'text-ash')}>{String(i + 1).padStart(2, '0')}</span>
                    <span className="block">
                      <span
                        className={cn(
                          'display block text-[clamp(2.1rem,5.4vw,5.8rem)] leading-[1] transition-[opacity,transform] duration-500 ease-[var(--ease-expo)]',
                          open ? 'translate-x-2 italic opacity-100' : 'opacity-40 group-hover:opacity-80',
                        )}
                      >
                        {c.name}
                      </span>
                      <span
                        className={cn(
                          'mt-3 hidden max-w-[44ch] text-[1.0625rem] leading-snug transition-opacity duration-500 lg:block',
                          open ? 'text-bone/80 opacity-100' : 'opacity-0',
                        )}
                      >
                        <span className="display italic">“{c.philosophy}”</span>
                      </span>
                    </span>
                    <span className="label hidden text-right text-ash sm:block">{c.role}</span>
                  </button>

                  {/* small screens: open in place */}
                  <AnimatePresence initial={false}>
                    {open && !desktop && (
                      <motion.div
                        key="open"
                        className="overflow-hidden"
                        initial={reduce ? false : { height: 0, opacity: 0 }}
                        animate={{ height: 'auto', opacity: 1 }}
                        exit={reduce ? undefined : { height: 0, opacity: 0 }}
                        transition={{ duration: 0.7, ease: QUART }}
                      >
                        <div className="pb-8 pt-2">
                          <p className="label mb-4 text-ash sm:hidden">{c.role}</p>
                          <Photo slot={`coach-${c.id}`} initials={c.initials} caption={`${c.name} — portrait to be commissioned`} ratio="5 / 4" tone="bottle" className="mb-6 w-full" />
                          <p className="display mb-6 text-[1.6rem] italic leading-[1.15]">“{c.philosophy}”</p>
                          <Facts coach={c} />
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </li>
              );
            })}
          </ul>

          {/* desktop: portrait and particulars beside the list */}
          <div className="col-span-4 col-start-9 hidden lg:block">
            <div className="sticky top-28">
              <div className="relative">
                <AnimatePresence mode="popLayout" initial={false}>
                  <motion.div
                    key={coach.id}
                    initial={reduce ? false : { clipPath: 'inset(100% 0 0 0)' }}
                    animate={{ clipPath: 'inset(0% 0 0 0)' }}
                    exit={reduce ? undefined : { opacity: 0 }}
                    transition={{ duration: 0.9, ease: EXPO }}
                  >
                    <Photo slot={`coach-${coach.id}`} initials={coach.initials} caption={`${coach.name} — portrait to be commissioned`} tone="bottle" className="w-full" />
                  </motion.div>
                </AnimatePresence>
              </div>
              <div className="mt-6" aria-live="polite">
                <p className="label mb-4 text-brass">{coach.role}</p>
                <AnimatePresence mode="wait" initial={false}>
                  <motion.div
                    key={coach.id}
                    initial={reduce ? false : { opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={reduce ? undefined : { opacity: 0, y: -8 }}
                    transition={{ duration: 0.45, ease: EXPO }}
                  >
                    <Facts coach={coach} />
                  </motion.div>
                </AnimatePresence>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
