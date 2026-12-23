import { useEffect, useState } from 'react';
import { animate, motion, useReducedMotion } from 'motion/react';
import { annualMonths, currency, tiers, type Tier, type TierId } from '@/content/membership';
import { EXPO, cn } from '@/lib/cn';
import { SectionLabel } from '@/components/ui/Bits';
import { LineButton } from '@/components/ui/Buttons';
import { FadeUp, RevealText } from '@/components/ui/Reveal';

type Term = 'monthly' | 'annual';

const money = new Intl.NumberFormat('en', { style: 'currency', currency, maximumFractionDigits: 0 });

/** Numerals that roll to their new value rather than snapping. */
function RollingPrice({ value }: { value: number }) {
  const reduce = useReducedMotion();
  const [shown, setShown] = useState(value);
  useEffect(() => {
    if (reduce) {
      setShown(value);
      return;
    }
    const controls = animate(shown, value, { duration: 0.9, ease: EXPO, onUpdate: (v) => setShown(Math.round(v)) });
    return () => controls.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, reduce]);
  return <span className="tabular-nums">{money.format(shown)}</span>;
}

function priceFor(tier: Tier, term: Term): { perMonth: number; note: string } {
  if (term === 'monthly') return { perMonth: tier.monthly, note: 'Billed monthly. Cancel with one month’s notice.' };
  const total = tier.monthly * annualMonths;
  return { perMonth: Math.round(total / 12), note: `${money.format(total)} billed once a year — two months complimentary.` };
}

function TierPanel({ tier, active, term, onSelect }: { tier: Tier; active: boolean; term: Term; onSelect: () => void }) {
  const { perMonth, note } = priceFor(tier, term);
  const panelId = `tier-${tier.id}`;
  return (
    <article
      className={cn(
        'relative border-b border-ink/25 bg-paper transition-[flex-grow,background-color] duration-[900ms] ease-[var(--ease-expo)] lg:flex lg:flex-col lg:border-b-0 lg:border-r lg:last:border-r-0',
        active ? 'lg:flex-[3.1_1_0%] lg:bg-ink lg:text-bone' : 'lg:flex-[1_1_0%] lg:hover:bg-bone',
        active && 'max-lg:bg-ink max-lg:text-bone',
      )}
    >
      <h3 className="contents">
        <button
          type="button"
          onClick={onSelect}
          aria-expanded={active}
          aria-controls={panelId}
          className="flex w-full items-baseline gap-4 px-5 py-6 text-left lg:px-8 lg:pb-4 lg:pt-8"
        >
          <span className={cn('label w-6', active ? 'text-brass' : 'text-bronze')}>{tier.numeral}.</span>
          <span className="display text-[clamp(2.2rem,3.6vw,4.2rem)] leading-none">{tier.name}</span>
          <span className="label ml-auto hidden text-right opacity-60 sm:block lg:hidden xl:block">{money.format(tier.monthly)}+</span>
        </button>
      </h3>

      <div
        id={panelId}
        inert={!active}
        className={cn(
          'grid transition-[grid-template-rows,opacity] duration-[900ms] ease-[var(--ease-expo)] lg:flex-1',
          active ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0 lg:grid-rows-[1fr] lg:opacity-0',
        )}
      >
        <div className="overflow-hidden lg:min-w-[22rem]">
          <div className="px-5 pb-8 lg:px-8 lg:pb-9">
            <p className="display text-[clamp(1.25rem,1.8vw,1.8rem)] italic text-brass">{tier.line}</p>

            <p className="mt-8 flex items-baseline gap-3">
              <span className="display text-[clamp(3.6rem,7.2vw,8rem)] leading-[0.9] tracking-[-0.04em]">
                <RollingPrice value={perMonth} />
              </span>
              <span className="label opacity-60">/ month</span>
            </p>
            <p className="mt-2 min-h-[2.6em] max-w-[34ch] text-[0.85rem] leading-snug opacity-65" aria-live="polite">
              {note}
            </p>

            <ul className="mt-6 border-t border-bone/20">
              {tier.features.map((f) => (
                <li key={f} className="flex gap-4 border-b border-bone/15 py-3 text-[0.95rem]">
                  <span aria-hidden="true" className="mt-[0.7em] size-1 shrink-0 rotate-45 bg-brass" />
                  {f}
                </li>
              ))}
            </ul>

            <LineButton to={`/apply?tier=${tier.id}`} variant="light" className="mt-8 w-full sm:w-auto">
              Apply for {tier.name}
            </LineButton>
          </div>
        </div>
      </div>

      {/* collapsed desktop footer: the price, quietly */}
      <div className={cn('mt-auto hidden px-8 pb-8 transition-opacity duration-500 lg:block', active ? 'pointer-events-none opacity-0' : 'opacity-100')} aria-hidden={active}>
        <p className="display text-[clamp(1.5rem,2.4vw,2.6rem)] leading-none">
          {money.format(priceFor(tier, term).perMonth)}
          <span className="label ml-2 text-stone">/ mo</span>
        </p>
        <p className="mt-3 text-[0.85rem] leading-snug text-stone">{tier.line}</p>
      </div>
    </article>
  );
}

export function Membership() {
  const [selected, setSelected] = useState<TierId>('residence');
  const [term, setTerm] = useState<Term>('monthly');

  return (
    <section id="membership" data-theme="light" data-section="membership" className="relative bg-paper text-ink">
      <div className="shell pb-[clamp(5rem,10vw,10rem)] pt-[clamp(6rem,12vw,12rem)]">
        <div className="grid-12 items-end gap-y-8">
          <div className="col-span-12 lg:col-span-8">
            <SectionLabel numeral="VI">Membership</SectionLabel>
            <RevealText as="h2" text="Three ways *in*." className="display mt-6 text-[clamp(3rem,8vw,9.2rem)] leading-[0.92]" />
          </div>
          <FadeUp className="col-span-12 lg:col-span-3 lg:col-start-10">
            <p className="label mb-3 text-stone">Term</p>
            <div role="group" aria-label="Billing term" className="inline-flex border border-ink/40">
              {(['monthly', 'annual'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  aria-pressed={term === t}
                  onClick={() => setTerm(t)}
                  className={cn('label px-5 py-3 capitalize transition-colors duration-500', term === t ? 'bg-ink text-bone' : 'text-stone hover:text-ink')}
                >
                  {t}
                </button>
              ))}
            </div>
          </FadeUp>
        </div>

        <motion.div
          className="mt-14 flex flex-col border-y border-ink lg:mt-20 lg:min-h-[44rem] lg:flex-row"
          initial={false}
        >
          {tiers.map((t) => (
            <TierPanel key={t.id} tier={t} active={selected === t.id} term={term} onSelect={() => setSelected(t.id)} />
          ))}
        </motion.div>

        <p className="label mt-6 max-w-[70ch] text-stone">
          Membership is by application and follows a conversation and a viewing. Rates shown are indicative, in euros, and exclude nothing — there is no joining fee. Annual terms bill ten months for twelve.
        </p>
      </div>
    </section>
  );
}
