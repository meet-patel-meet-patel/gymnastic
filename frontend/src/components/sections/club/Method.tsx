import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { method } from '@/content/club';
import { Shot } from '@/components/ui/Shot';
import { EXPO, cn } from '@/lib/cn';
import { Eyebrow, Gold, Headline } from './Head';

/**
 * Assess → Build → Coach → Progress. On desktop a photograph holds still while
 * the steps scroll past it and it changes with each one; on mobile every step
 * carries its own image.
 */
export function Method() {
  const [active, setActive] = useState(0);
  const refs = useRef<Array<HTMLLIElement | null>>([]);
  const reduce = useReducedMotion();

  useEffect(() => {
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) => {
          if (e.isIntersecting) setActive(Number((e.target as HTMLElement).dataset.i));
        });
      },
      { rootMargin: '-45% 0px -45% 0px' },
    );
    refs.current.forEach((el) => el && io.observe(el));
    return () => io.disconnect();
  }, []);

  const step = method[active]!;

  return (
    <section id="method" data-theme="dark" data-section="method" className="relative bg-pit text-chalk">
      <div className="shell pt-[clamp(5rem,10vw,9rem)]">
        <div className="grid gap-8 lg:grid-cols-2 lg:items-end">
          <div>
            <Eyebrow>Our method</Eyebrow>
            <Headline className="mt-6 text-[clamp(2.6rem,5.2vw,5.4rem)]" lines={['A method,', <>not a <Gold>motivation.</Gold></>]} />
          </div>
          <p className="max-w-[44ch] text-[1.0625rem] leading-relaxed text-chalk/70 lg:justify-self-end">
            Motivation fades by February. A structured plan, built around you and coached every session, is what makes the change stick.
          </p>
        </div>
      </div>

      <div className="shell mt-[clamp(3rem,6vw,5rem)] grid pb-[clamp(5rem,10vw,9rem)] lg:grid-cols-2 lg:gap-[clamp(2rem,5vw,6rem)]">
        {/* desktop: the held photograph */}
        <div className="relative hidden lg:block">
          <div className="sticky top-[calc(var(--nav-h)+2rem)] h-[calc(100svh-var(--nav-h)-4rem)]">
            <AnimatePresence initial={false}>
              <motion.div
                key={step.shot}
                className="absolute inset-0"
                initial={reduce ? false : { opacity: 0, scale: 1.06 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.9, ease: EXPO }}
              >
                <Shot id={step.shot} sizes="50vw" className="size-full" reveal={false} />
              </motion.div>
            </AnimatePresence>
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-coal/80 via-transparent to-transparent" />
            <div className="absolute bottom-6 left-6 flex items-end gap-4">
              <span className="font-display text-[7rem] font-bold leading-[0.8] text-gold">{step.numeral}</span>
              <span className="label mb-2 text-chalk/80">{step.title}</span>
            </div>
            <div className="absolute right-6 top-6 flex gap-1.5" aria-hidden="true">
              {method.map((m, i) => (
                <span key={m.numeral} className={cn('h-1 w-8 transition-colors duration-500', i === active ? 'bg-gold' : 'bg-chalk/25')} />
              ))}
            </div>
          </div>
        </div>

        <ol className="relative">
          {method.map((m, i) => (
            <li
              key={m.numeral}
              ref={(el) => {
                refs.current[i] = el;
              }}
              data-i={i}
              className="flex flex-col justify-center border-t border-chalk/15 py-10 lg:min-h-[70svh] lg:py-0"
            >
              <Shot id={m.shot} sizes="100vw" className="mb-7 aspect-[4/3] lg:hidden" />
              <div className="flex items-baseline gap-5">
                <span className={cn('font-display text-[3.2rem] font-bold leading-none transition-colors duration-500 lg:text-[4.5rem]', i === active ? 'text-gold' : 'text-chalk/30')}>{m.numeral}</span>
                <h3 className="headline text-[clamp(2.2rem,4vw,4rem)]">{m.title}</h3>
              </div>
              <p className="mt-5 max-w-[40ch] text-[1.0625rem] leading-relaxed text-chalk/70 lg:text-[1.15rem]">{m.line}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
