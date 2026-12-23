import { useRef } from 'react';
import { motion, useMotionValue, useScroll, useTransform, useReducedMotion } from 'motion/react';
import { SectionLabel, Knurl } from '@/components/ui/Bits';
import { FadeUp, RevealText, ScrubText } from '@/components/ui/Reveal';

const TENETS = [
  {
    numeral: 'I',
    title: 'Measure',
    body: 'What is measured is improved. Every plate is calibrated to ±0.01 kg and every session is recorded, so progress is a fact rather than a feeling.',
  },
  {
    numeral: 'II',
    title: 'Repeat',
    body: 'Mastery is a quiet habit. Programmes run in twelve-week cycles, because the body adapts on its own schedule — not ours.',
  },
  {
    numeral: 'III',
    title: 'Restore',
    body: 'Recovery is part of the programme, not the reward after it. Heat, cold and stillness are booked with the same discipline as the session before.',
  },
] as const;

/** A plate in orthographic projection: front elevation, side elevation, dimensions. */
function PlateDrawing() {
  const ref = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  const done = useMotionValue(1);
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start 0.9', 'end 0.45'] });
  const draw = useTransform(scrollYProgress, [0, 1], [0, 1]);
  const style = { pathLength: reduce ? done : draw };
  const c = { stroke: 'currentColor', fill: 'none', strokeWidth: 1.1 } as const;
  const thin = { stroke: 'currentColor', fill: 'none', strokeWidth: 0.7 } as const;
  return (
    <div ref={ref}>
    <svg viewBox="0 0 340 330" className="w-full text-ink" role="img" aria-label="Technical drawing of a calibrated 20 kilogram plate, front and side elevation">
      <text x="0" y="12" className="label-svg" fontSize="9" fill="currentColor" style={{ letterSpacing: '0.14em' }}>
        FIG. 1 — CALIBRATED PLATE, 20.00 KG
      </text>
      {/* front elevation */}
      <motion.circle cx="116" cy="140" r="96" {...c} style={style} />
      <motion.circle cx="116" cy="140" r="86" {...thin} style={style} />
      <motion.circle cx="116" cy="140" r="58" {...thin} strokeDasharray="1.5 3" style={style} />
      <motion.circle cx="116" cy="140" r="11" {...c} style={style} />
      <motion.path d="M116 30v22M116 228v22M6 140h22M204 140h22" {...thin} style={style} />
      {/* side elevation */}
      <motion.rect x="256" y="44" width="22" height="192" {...c} style={style} />
      <motion.rect x="256" y="130" width="22" height="20" {...thin} style={style} />
      <motion.path d="M250 140h34" {...thin} style={style} />
      {/* dimensions */}
      <motion.path d="M10 262h212M10 256v12M222 256v12" {...thin} style={style} />
      <text x="116" y="280" textAnchor="middle" fontSize="9" fill="currentColor" className="label-svg" style={{ letterSpacing: '0.12em' }}>
        Ø 450
      </text>
      <motion.path d="M300 44v192M294 44h12M294 236h12" {...thin} style={style} />
      <text x="312" y="144" fontSize="9" fill="currentColor" className="label-svg" style={{ letterSpacing: '0.12em' }}>
        H
      </text>
      <motion.path d="M256 262h22M256 256v12M278 256v12" {...thin} style={style} />
      <text x="267" y="280" textAnchor="middle" fontSize="9" fill="currentColor" className="label-svg" style={{ letterSpacing: '0.12em' }}>
        t 26
      </text>
      <text x="0" y="318" fontSize="9" fill="currentColor" className="label-svg" opacity="0.7" style={{ letterSpacing: '0.14em' }}>
        BORE Ø 50 · TOLERANCE ±0.01 KG · mm
      </text>
    </svg>
    </div>
  );
}

export function Doctrine() {
  return (
    <section id="doctrine" data-theme="light" data-section="doctrine" className="relative bg-bone text-ink">
      <div className="shell pb-[clamp(5rem,10vw,10rem)] pt-[clamp(6rem,14vw,14rem)]">
        <div className="grid-12 gap-y-14">
          <aside className="col-span-12 lg:col-span-3">
            <div className="lg:sticky lg:top-28">
              <SectionLabel numeral="I">Doctrine</SectionLabel>

              <FadeUp className="mt-10 border-t border-ink/25 pt-5">
                <p className="display text-[clamp(3.4rem,6vw,5.4rem)] italic">ossa</p>
                <p className="label mt-3 text-stone">noun, plural · (OH-sa)</p>
                <p className="mt-4 max-w-[24ch] text-[0.95rem] leading-relaxed text-stone">
                  Latin. The bones — what stands beneath everything else, and what everything else depends on.
                </p>
              </FadeUp>

              <div className="mt-12 hidden lg:block">
                <PlateDrawing />
              </div>
            </div>
          </aside>

          <div className="col-span-12 lg:col-span-9">
            <ScrubText
              className="display text-[clamp(2.15rem,5.2vw,6.1rem)] leading-[1.04] tracking-[-0.03em]"
              text="Strength is not displayed. It is *built* — quietly, in the structure beneath. OSSA is a house for that work: unhurried rooms, calibrated iron, coaches who measure what matters, and a membership kept small enough that everyone is known by name."
            />
          </div>
        </div>

        <ol className="mt-[clamp(5rem,10vw,10rem)] border-t border-ink/80">
          {TENETS.map((t) => (
            <li key={t.numeral} className="group grid-12 items-baseline gap-y-4 border-b border-ink/25 py-[clamp(1.75rem,3.4vw,3.25rem)]">
              <span className="label col-span-2 text-bronze lg:col-span-1">{t.numeral}</span>
              <RevealText
                as="h3"
                text={t.title}
                className="display col-span-10 text-[clamp(2.8rem,7.4vw,8.4rem)] transition-[font-style] group-hover:italic lg:col-span-6"
              />
              <FadeUp className="col-span-12 max-w-[34ch] text-[1.0625rem] leading-relaxed text-stone lg:col-span-4 lg:col-start-9" delay={0.1}>
                <p>{t.body}</p>
              </FadeUp>
            </li>
          ))}
        </ol>
      </div>
      <Knurl className="text-ink" />
    </section>
  );
}
