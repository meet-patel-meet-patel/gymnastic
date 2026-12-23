import { useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { journeys as realJourneys, voices as realVoices, type MemberJourney, type MemberVoice } from '@/content/stories';
import { programmes } from '@/content/programmes';
import { EXPO, cn } from '@/lib/cn';
import { Photo } from '@/components/ui/Photo';
import { SectionLabel } from '@/components/ui/Bits';
import { LineButton } from '@/components/ui/Buttons';
import { FadeUp, RevealText } from '@/components/ui/Reveal';

interface RegisterProps {
  /** Overridable for tests and previews; production reads `content/stories.ts`. */
  journeys?: ReadonlyArray<MemberJourney>;
  voices?: ReadonlyArray<MemberVoice>;
}

const MEASURES = [
  { numeral: 'I', name: 'Load', line: 'What you can move — recorded in kilograms, on calibrated iron.' },
  { numeral: 'II', name: 'Capacity', line: 'How long you can sustain it — timed against the same lane, the same test.' },
  { numeral: 'III', name: 'Consistency', line: 'How often you arrive. The measure that predicts all the others.' },
] as const;

/* ------------------------------------------------------------ real content */
/** Before / after with a native range input as the handle — keyboard and screen-reader friendly. */
function Compare({ journey }: { journey: MemberJourney }) {
  const [pos, setPos] = useState(50);
  return (
    <div className="relative">
      <div className="relative">
        <Photo slot={journey.photoBefore ?? `journey-${journey.id}-before`} caption="Before" initials="B" ratio="4 / 5" tone="bone" className="w-full" />
        <div className="absolute inset-0" style={{ clipPath: `inset(0 0 0 ${pos}%)` }}>
          <Photo slot={journey.photoAfter ?? `journey-${journey.id}-after`} caption="After" initials="A" ratio="4 / 5" tone="ink" className="size-full" />
        </div>
        <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 w-px bg-brass" style={{ left: `${pos}%` }} />
      </div>
      <input
        type="range"
        min={0}
        max={100}
        value={pos}
        onChange={(e) => setPos(Number(e.target.value))}
        aria-label={`Compare ${journey.name}'s before and after photographs`}
        className="absolute inset-0 size-full cursor-ew-resize opacity-0"
        data-cursor="Drag"
      />
      <p className="label mt-3 flex justify-between text-stone">
        <span>Before</span>
        <span>After</span>
      </p>
    </div>
  );
}

function Journeys({ items }: { items: ReadonlyArray<MemberJourney> }) {
  return (
    <ol className="mt-16 border-t border-ink">
      {items.map((j, i) => (
        <li key={j.id} className="grid-12 gap-y-8 border-b border-ink/25 py-12 lg:py-16">
          <div className="col-span-12 lg:col-span-4">
            <Compare journey={j} />
          </div>
          <div className="col-span-12 lg:col-span-7 lg:col-start-6">
            <p className="label text-bronze">
              {String(i + 1).padStart(2, '0')} · {programmes.find((p) => p.id === j.programme)?.name} · {j.duration}
            </p>
            <h3 className="display mt-3 text-[clamp(2.4rem,5vw,5rem)] leading-none">{j.name}</h3>
            <p className="mt-5 max-w-[48ch] text-[1.0625rem] leading-relaxed text-stone">{j.summary}</p>
            <table className="mt-8 w-full text-left">
              <caption className="sr-only">Measured results for {j.name}</caption>
              <thead>
                <tr className="label text-stone">
                  <th scope="col" className="border-b border-ink/30 pb-2 font-normal">Measure</th>
                  <th scope="col" className="border-b border-ink/30 pb-2 font-normal">Baseline</th>
                  <th scope="col" className="border-b border-ink/30 pb-2 font-normal">Now</th>
                </tr>
              </thead>
              <tbody>
                {j.measures.map((m) => (
                  <tr key={m.label} className="border-b border-ink/15">
                    <th scope="row" className="py-3 font-normal">{m.label}</th>
                    <td className="py-3 text-stone">{m.before}</td>
                    <td className="py-3 font-medium">{m.after}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </li>
      ))}
    </ol>
  );
}

function Voices({ items }: { items: ReadonlyArray<MemberVoice> }) {
  const reduce = useReducedMotion();
  const [i, setI] = useState(0);
  const v = items[i]!;
  return (
    <div className="mt-20 border-t border-ink pt-12" aria-roledescription="carousel" aria-label="Member voices">
      <AnimatePresence mode="wait" initial={false}>
        <motion.figure
          key={v.id}
          initial={reduce ? false : { opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          exit={reduce ? undefined : { opacity: 0, y: -16 }}
          transition={{ duration: 0.6, ease: EXPO }}
        >
          <blockquote className="display text-[clamp(2rem,5vw,5.6rem)] leading-[1.04] tracking-[-0.025em]">“{v.quote}”</blockquote>
          <figcaption className="label mt-8 text-stone">
            {v.name} — {v.context}
          </figcaption>
        </motion.figure>
      </AnimatePresence>
      {items.length > 1 && (
        <div className="mt-10 flex items-center gap-6">
          <button type="button" className="label border-b border-ink/40 pb-1 hover:border-ink" onClick={() => setI((n) => (n - 1 + items.length) % items.length)}>
            Previous
          </button>
          <span className="label tabular-nums text-stone">
            {String(i + 1).padStart(2, '0')} / {String(items.length).padStart(2, '0')}
          </span>
          <button type="button" className="label border-b border-ink/40 pb-1 hover:border-ink" onClick={() => setI((n) => (n + 1) % items.length)}>
            Next
          </button>
        </div>
      )}
    </div>
  );
}

/* --------------------------------------------------------------- the register */
/**
 * While there are no consented member stories, the site does not invent any.
 * It shows the register instead: how a journey will be documented, and the
 * numbered lines reserved for the first members.
 */
function EmptyRegister() {
  return (
    <div className="mt-16 grid-12 gap-y-16">
      <ol className="col-span-12 border-t border-ink lg:col-span-7">
        {MEASURES.map((m) => (
          <li key={m.name} className="group grid grid-cols-[2.2rem_1fr] gap-x-3 border-b border-ink/25 py-7 sm:grid-cols-[3.5rem_1fr] sm:py-9">
            <span className="label pt-3 text-bronze">{m.numeral}</span>
            <div>
              <h3 className="display text-[clamp(2.4rem,5vw,5.2rem)] leading-none transition-[font-style] group-hover:italic">{m.name}</h3>
              <p className="mt-3 max-w-[44ch] leading-relaxed text-stone">{m.line}</p>
            </div>
          </li>
        ))}
      </ol>

      <div className="col-span-12 lg:col-span-4 lg:col-start-9">
        <p className="label text-stone">Ledger — founding entries</p>
        <ul className="mt-5 border-t border-ink">
          {Array.from({ length: 6 }, (_, i) => (
            <li key={i} className="flex items-baseline gap-3 border-b border-ink/20 py-3.5">
              <span className="label tabular-nums">No. {String(i + 1).padStart(3, '0')}</span>
              <span aria-hidden="true" className="min-w-6 flex-1 border-b border-dotted border-ink/40" />
              <span className="label text-stone">{i === 0 ? 'Open' : 'Reserved'}</span>
            </li>
          ))}
        </ul>
        <p className="mt-6 max-w-[34ch] text-[0.95rem] leading-relaxed text-stone">
          Stories are published only with the member’s written consent, and only with measurements we recorded ourselves. Until the first entries are made, we would rather leave the page honest than full.
        </p>
        <LineButton to="/apply" variant="dark" className="mt-8">
          Take the first line
        </LineButton>
      </div>
    </div>
  );
}

export function Register({ journeys = realJourneys, voices = realVoices }: RegisterProps) {
  const has = journeys.length > 0 || voices.length > 0;
  return (
    <section id="register" data-theme="light" data-section="register" className="relative bg-bone text-ink">
      <div className="shell pb-[clamp(5rem,10vw,10rem)] pt-[clamp(6rem,12vw,12rem)]">
        <div className="grid-12 items-end gap-y-8">
          <div className="col-span-12 lg:col-span-8">
            <SectionLabel numeral="V">The Register</SectionLabel>
            <RevealText
              as="h2"
              text={has ? 'Journeys, *documented*.' : 'Documented, never *dramatised*.'}
              className="display mt-6 text-[clamp(3rem,8vw,9.2rem)] leading-[0.92]"
            />
          </div>
          <FadeUp className={cn('col-span-12 max-w-[38ch] text-[1.0625rem] leading-relaxed text-stone lg:col-span-3 lg:col-start-10')}>
            <p>Every member begins with a baseline. Three measures, taken the same way each time, are the only claims we make.</p>
          </FadeUp>
        </div>

        {has ? (
          <>
            {journeys.length > 0 && <Journeys items={journeys} />}
            {voices.length > 0 && <Voices items={voices} />}
          </>
        ) : (
          <EmptyRegister />
        )}
      </div>
    </section>
  );
}
