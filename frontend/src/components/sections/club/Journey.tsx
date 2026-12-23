import { useRef } from 'react';
import { motion, useReducedMotion, useScroll, useTransform } from 'motion/react';
import { firstThirty } from '@/content/club';
import { Shot } from '@/components/ui/Shot';
import { FadeUp } from '@/components/ui/Reveal';
import { LineButton } from '@/components/ui/Buttons';
import { Eyebrow, Gold, Headline } from './Head';

/**
 * The first thirty days, on chalk: five milestones on a line that draws itself
 * as you scroll. Horizontal on desktop, a vertical track on mobile.
 */
export function Journey() {
  const ref = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start 0.85', 'end 0.6'] });
  const draw = useTransform(scrollYProgress, [0, 1], [reduce ? 1 : 0, 1]);

  return (
    <section id="journey" data-theme="light" data-section="journey" className="relative bg-chalk py-[clamp(5rem,10vw,9rem)] text-coal">
      <div className="shell">
        <div className="grid gap-8 lg:grid-cols-[1fr_auto] lg:items-end">
          <div>
            <Eyebrow className="text-gold-deep">Your journey</Eyebrow>
            <Headline className="mt-6 text-[clamp(2.6rem,5.2vw,5.4rem)]" lines={['Your first', <><Gold>30 days.</Gold></>]} />
          </div>
          <div className="max-w-[38ch]">
            <p className="text-[1.0625rem] leading-relaxed text-coal/70">No guessing, no wandering the floor alone. A clear, coached path from your first conversation to your first review.</p>
            <LineButton to="/apply" variant="dark" className="mt-6">
              Start yours
            </LineButton>
          </div>
        </div>

        <div ref={ref} className="relative mt-[clamp(3.5rem,7vw,6rem)]">
          {/* the track */}
          <div aria-hidden="true" className="absolute left-[2.75rem] top-0 h-full w-px bg-coal/15 lg:left-0 lg:top-[5.5rem] lg:h-px lg:w-full" />
          <motion.div
            aria-hidden="true"
            style={{ scaleY: draw }}
            className="absolute left-[2.75rem] top-0 h-full w-[2px] origin-top bg-gold lg:hidden"
          />
          <motion.div aria-hidden="true" style={{ scaleX: draw }} className="absolute left-0 top-[5.5rem] hidden h-[2px] w-full origin-left bg-gold lg:block" />

          <ol className="relative grid gap-10 lg:grid-cols-5 lg:gap-6">
            {firstThirty.map((m, i) => (
              <FadeUp key={m.day} as="li" delay={i * 0.08} className="grid grid-cols-[5.5rem_1fr] gap-5 lg:block">
                <div className="relative size-[5.5rem] lg:size-[11rem]">
                  <Shot id={m.shot} sizes="11rem" className="size-full rounded-full ring-4 ring-chalk" />
                  <span className="label absolute -bottom-1 left-1/2 -translate-x-1/2 whitespace-nowrap bg-coal px-2 py-0.5 text-gold">{m.day}</span>
                </div>
                <div className="lg:mt-7">
                  <h3 className="headline text-[1.45rem] lg:text-[1.6rem]">{m.title}</h3>
                  <p className="mt-2 max-w-[30ch] leading-relaxed text-coal/70">{m.line}</p>
                </div>
              </FadeUp>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}
