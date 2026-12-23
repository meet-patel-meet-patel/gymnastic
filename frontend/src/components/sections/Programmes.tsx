import { useRef, useState } from 'react';
import { AnimatePresence, motion, useMotionValueEvent, useReducedMotion, useScroll } from 'motion/react';
import { programmes } from '@/content/programmes';
import { EXPO, cn } from '@/lib/cn';
import { useLenis } from '@/lib/scroll';
import { SectionLabel } from '@/components/ui/Bits';
import { ObjectStage } from '@/components/webgl/ObjectStage';

const N = programmes.length;

/**
 * Four disciplines, four instruments. The section pins; as the reader
 * scrolls, one object turns into the next on a single WebGL stage and the
 * programme details change with it. The index is also a set of real buttons.
 */
export function Programmes() {
  const ref = useRef<HTMLElement>(null);
  const lenis = useLenis();
  const reduce = useReducedMotion();
  const [active, setActive] = useState(0);
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start start', 'end end'] });

  useMotionValueEvent(scrollYProgress, 'change', (v) => {
    const i = Math.min(N - 1, Math.max(0, Math.floor(v * N * 0.9999)));
    setActive((cur) => (cur === i ? cur : i));
  });

  const jump = (i: number) => {
    const el = ref.current;
    if (!el) return;
    const top = el.getBoundingClientRect().top + window.scrollY;
    const travel = el.offsetHeight - window.innerHeight;
    const y = top + ((i + 0.5) / N) * travel;
    if (lenis) lenis.scrollTo(y, { duration: 1.4 });
    else window.scrollTo({ top: y, behavior: reduce ? 'auto' : 'smooth' });
  };

  const p = programmes[active]!;

  return (
    <section
      ref={ref}
      id="programmes"
      data-theme="dark"
      data-section="programmes"
      className="relative bg-bottle text-bone"
      style={{ height: `${N * 92 + 40}svh` }}
    >
      <div className="grain sticky top-0 h-svh overflow-hidden">
        <div aria-hidden="true" className="hairline-grid absolute inset-0 text-bone" />
        <div
          aria-hidden="true"
          className="absolute inset-0"
          style={{ background: 'radial-gradient(50% 60% at 30% 52%, rgba(191,160,106,0.12), transparent 70%)' }}
        />

        {/* ghost name */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-[8svh] z-0 overflow-hidden lg:bottom-[5svh]">
          <AnimatePresence mode="wait">
            <motion.p
              key={p.id}
              className="display text-outline whitespace-nowrap pl-[var(--shell)] [--stroke:rgba(230,224,209,0.07)]"
              style={{ fontSize: 'clamp(9rem, 30vw, 34rem)', letterSpacing: '-0.05em', lineHeight: 0.8 }}
              initial={reduce ? false : { y: '60%', opacity: 0 }}
              animate={{ y: '0%', opacity: 1 }}
              exit={reduce ? undefined : { y: '-30%', opacity: 0 }}
              transition={{ duration: 0.8, ease: EXPO }}
            >
              {p.name}
            </motion.p>
          </AnimatePresence>
        </div>

        {/* instrument */}
        <div className="absolute inset-x-0 top-[calc(var(--nav-h)+0.5rem)] h-[38svh] lg:inset-y-0 lg:left-0 lg:right-[38%] lg:h-auto" data-cursor="Drag">
          <ObjectStage kind={p.kind} variant="showcase" className="size-full" />
        </div>

        {/* copy */}
        <div className="shell relative z-10 flex h-full flex-col justify-end pb-6 pt-[calc(var(--nav-h)+38svh+0.75rem)] lg:justify-center lg:pb-0 lg:pt-[calc(var(--nav-h)+1rem)]">
          <div className="grid-12 lg:items-center">
            <div className="col-span-12 hidden lg:col-span-3 lg:col-start-1 lg:row-start-1 lg:block lg:self-start">
              <SectionLabel numeral="II">Programmes</SectionLabel>
              <h2 className="display mt-5 text-[clamp(1.5rem,2.2vw,2.5rem)] leading-[1.08]">
                Four disciplines.
                <span className="block italic text-brass">One standard.</span>
              </h2>
            </div>

            <div className="col-span-12 lg:col-span-4 lg:col-start-9 lg:row-start-1">
              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={p.id}
                  initial={reduce ? false : { opacity: 0, y: 24 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={reduce ? undefined : { opacity: 0, y: -16 }}
                  transition={{ duration: 0.6, ease: EXPO }}
                >
                  <p className="label flex items-center gap-3 text-brass">
                    <span>{p.numeral}</span>
                    <span className="h-px w-8 bg-current opacity-60" />
                    <span>{p.translation}</span>
                  </p>
                  <h3 className="display mt-2 text-[clamp(3.4rem,8.2vw,9rem)] leading-[0.9] lg:mt-4">{p.name}</h3>
                  <p className="display mt-2 text-[clamp(1.25rem,1.9vw,2rem)] italic leading-tight text-bone/90 lg:mt-4">{p.lede}</p>
                  <p className="mt-3 max-w-[40ch] text-[0.95rem] leading-relaxed text-bone/70 [@media(max-height:780px)]:hidden lg:mt-5 lg:text-base lg:[@media(max-height:780px)]:block">
                    {p.body}
                  </p>
                  <dl className="mt-4 grid grid-cols-2 gap-x-6 border-t border-bone/20 lg:mt-7 lg:grid-cols-1">
                    {p.facts.map((f) => (
                      <div key={f.label} className="flex flex-col gap-0.5 border-b border-bone/15 py-2 lg:flex-row lg:items-baseline lg:justify-between lg:gap-6 lg:py-2.5">
                        <dt className="label text-ash">{f.label}</dt>
                        <dd className="text-[0.85rem] text-bone lg:text-right lg:text-[0.9rem]">{f.value}</dd>
                      </div>
                    ))}
                  </dl>
                  <p className="label mt-3 hidden text-ash lg:block">{p.etymology}</p>
                </motion.div>
              </AnimatePresence>
            </div>
          </div>

          {/* index */}
          <nav aria-label="Programmes" className="mt-5 lg:absolute lg:bottom-[4.25rem] lg:left-[var(--shell)] lg:right-[var(--shell)] lg:mt-0">
            <ul className="flex items-stretch gap-1 lg:max-w-[min(46rem,52%)]">
              {programmes.map((pr, i) => (
                <li key={pr.id} className="flex-1">
                  <button
                    type="button"
                    onClick={() => jump(i)}
                    aria-current={i === active ? 'true' : undefined}
                    className={cn('group block w-full text-left transition-opacity duration-500', i === active ? 'opacity-100' : 'opacity-45 hover:opacity-80')}
                  >
                    <span className="knurl block !h-1.5" style={{ opacity: i === active ? 1 : 0.35 }} aria-hidden="true" />
                    <span className="label mt-2.5 flex items-baseline gap-2">
                      <span className="text-brass">{pr.numeral}</span>
                      <span>{pr.name}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </nav>
        </div>
      </div>
    </section>
  );
}
