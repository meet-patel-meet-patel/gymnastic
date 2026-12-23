import { plans } from '@/content/club';
import { LineButton } from '@/components/ui/Buttons';
import { FadeUp } from '@/components/ui/Reveal';
import { cn } from '@/lib/cn';
import { Eyebrow, Gold, Headline } from './Head';

function Check({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 14 14" className={cn('mt-[0.3em] size-3.5 shrink-0', className)} fill="none" aria-hidden="true">
      <path d="M2 7.5l3.2 3L12 3.5" stroke="currentColor" strokeWidth="1.6" />
    </svg>
  );
}

/**
 * Three memberships on chalk. Essential and Private sit in coal; Performance
 * is set in gold and stands proud of the row. No prices — membership is
 * discussed with every applicant.
 */
export function Plans() {
  return (
    <section id="membership" data-theme="light" data-section="membership" className="relative bg-chalk py-[clamp(5rem,10vw,9rem)] text-coal">
      <div className="shell grid gap-14 xl:grid-cols-[minmax(0,0.75fr)_minmax(0,2.25fr)] xl:gap-[clamp(2rem,4vw,5rem)]">
        <div>
          <Eyebrow className="text-gold-deep">Membership</Eyebrow>
          <Headline className="mt-6 text-[clamp(2.4rem,3.9vw,4.4rem)]" lines={['Find the', <><Gold>right fit.</Gold></>]} />
          <p className="mt-7 max-w-[32ch] text-[1.0625rem] leading-relaxed text-coal/70">
            Three ways in, all by application. Tell us how you want to train and we will talk you through what fits — rates included.
          </p>
        </div>

        <ol className="mx-auto grid w-full max-w-[34rem] items-stretch gap-8 lg:max-w-none lg:grid-cols-3 lg:gap-5">
          {plans.map((p, i) => (
            <FadeUp
              key={p.tier}
              as="li"
              delay={i * 0.1}
              className={cn(
                'relative flex flex-col p-7 lg:p-8',
                p.featured ? 'bg-gold text-coal lg:-my-6 lg:py-12' : 'bg-coal text-chalk',
                p.tier === 'patron' && 'outline outline-1 -outline-offset-8 outline-gold/50',
              )}
            >
              {p.featured && <span className="label absolute left-7 top-0 -translate-y-1/2 bg-coal px-3 py-1 text-gold">Recommended</span>}
              <p className={cn('label', p.featured ? 'text-coal/70' : 'text-gold')}>{String(i + 1).padStart(2, '0')}</p>
              <h3 className="headline mt-4 text-[clamp(1.7rem,2.1vw,2.3rem)] uppercase [overflow-wrap:anywhere]">{p.name}</h3>
              <p className={cn('mt-4 leading-relaxed', p.featured ? 'text-coal/80' : 'text-chalk/70')}>{p.line}</p>
              <ul className={cn('mb-10 mt-7 space-y-3 border-t pt-7', p.featured ? 'border-coal/20' : 'border-chalk/15')}>
                {p.benefits.map((b) => (
                  <li key={b} className="flex gap-3">
                    <Check className={p.featured ? 'text-coal' : 'text-gold'} />
                    <span>{b}</span>
                  </li>
                ))}
              </ul>
              <LineButton to={`/apply?tier=${p.tier}`} variant={p.featured ? 'dark' : 'gold'} className="mt-auto w-full">
                {p.cta}
              </LineButton>
            </FadeUp>
          ))}
        </ol>
      </div>
    </section>
  );
}
