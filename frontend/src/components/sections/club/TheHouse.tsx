import { useRef } from 'react';
import { motion, useReducedMotion, useScroll, useTransform } from 'motion/react';
import { site } from '@/content/site';
import { Shot } from '@/components/ui/Shot';
import { LineButton } from '@/components/ui/Buttons';
import { FadeUp } from '@/components/ui/Reveal';
import { Eyebrow, Gold, Headline } from './Head';

/**
 * The facility, full-bleed: the training floor drifts behind a dark wash,
 * a huge OSSA slides across it, and the copy invites a visit.
 */
export function TheHouse() {
  const ref = useRef<HTMLElement>(null);
  const reduce = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start end', 'end start'] });
  const slide = useTransform(scrollYProgress, [0, 1], reduce ? ['0%', '0%'] : ['12%', '-12%']);

  return (
    <section ref={ref} id="house" data-theme="dark" data-section="house" className="relative isolate overflow-hidden bg-coal text-chalk">
      <Shot id="house" sizes="100vw" parallax={0.12} className="absolute inset-0 -z-20" />
      <div className="absolute inset-0 -z-10 bg-[linear-gradient(90deg,rgba(8,8,7,0.94)_0%,rgba(8,8,7,0.72)_42%,rgba(8,8,7,0.25)_100%)]" />
      <div className="absolute inset-x-0 bottom-0 -z-10 h-1/3 bg-gradient-to-t from-coal to-transparent" />

      <motion.p
        aria-hidden="true"
        style={{ x: slide, WebkitTextStroke: '1px rgba(216,170,47,0.55)' }}
        className="headline pointer-events-none absolute bottom-[8%] right-[-4%] -z-10 select-none text-[clamp(7rem,24vw,26rem)] leading-none text-transparent"
      >
        OSSA
      </motion.p>

      <div className="shell flex min-h-[min(100svh,64rem)] flex-col justify-center py-[clamp(6rem,12vw,10rem)]">
        <Eyebrow>The house</Eyebrow>
        <Headline className="mt-6 text-[clamp(2.8rem,6vw,6.2rem)]" lines={['More than', <>a <Gold>gym.</Gold></>]} />
        <FadeUp className="mt-7 max-w-[40ch]">
          <p className="text-[1.0625rem] leading-relaxed text-chalk/80">
            Competition racks, calibrated plates, a turf lane and a recovery suite — one floor, built for people who take their training seriously. Come and stand on it.
          </p>
        </FadeUp>
        <FadeUp delay={0.1} className="mt-9 flex flex-wrap items-center gap-6">
          <LineButton to="/apply?intent=viewing" variant="gold">
            Book a tour
          </LineButton>
          <ul className="label flex flex-wrap gap-x-8 gap-y-2 text-chalk/70">
            {site.hours.map((h) => (
              <li key={h.days}>
                {h.days} <span className="text-chalk">{h.time}</span>
              </li>
            ))}
          </ul>
        </FadeUp>
      </div>
    </section>
  );
}
