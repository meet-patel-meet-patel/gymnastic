import { voices } from '@/content/stories';
import { LineButton } from '@/components/ui/Buttons';
import { FadeUp } from '@/components/ui/Reveal';
import { Eyebrow, Gold, Headline } from './Head';

/**
 * Member testimonials. Only real, consented quotes from `content/stories.ts`
 * are shown; until there are any, the section says so plainly instead of
 * inventing praise.
 */
export function Voices() {
  return (
    <section id="voices" data-theme="light" data-section="voices" className="relative bg-chalk py-[clamp(5rem,9vw,8rem)] text-coal">
      <div className="shell grid gap-12 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1.6fr)] lg:gap-[clamp(2rem,4vw,5rem)]">
        <div>
          <Eyebrow className="text-gold-deep">Members</Eyebrow>
          <Headline className="mt-6 text-[clamp(2.4rem,3.9vw,4.4rem)]" lines={['Real people.', <><Gold>Real progress.</Gold></>]} />
        </div>

        {voices.length > 0 ? (
          <ul className="grid gap-6 md:grid-cols-3">
            {voices.slice(0, 3).map((v, i) => (
              <FadeUp key={v.id} as="li" delay={i * 0.1} className="flex flex-col border-t-2 border-gold pt-6">
                <span aria-hidden="true" className="font-display text-[4rem] font-bold leading-[0.6] text-gold">“</span>
                <blockquote className="mt-4 text-[1.15rem] leading-relaxed">{v.quote}</blockquote>
                <p className="label mt-auto pt-6 text-coal/60">
                  — {v.name}, {v.context}
                </p>
              </FadeUp>
            ))}
          </ul>
        ) : (
          <FadeUp className="flex flex-col justify-between gap-10 border-l-2 border-gold pl-[clamp(1.25rem,3vw,3rem)] lg:flex-row lg:items-end">
            <div className="max-w-[46ch]">
              <span aria-hidden="true" className="font-display text-[5rem] font-bold leading-[0.6] text-gold">“</span>
              <p className="mt-4 text-[clamp(1.2rem,1.7vw,1.5rem)] leading-relaxed">
                We don't publish praise we can't stand behind. Member stories appear here only in their own words, with their written consent — the first arrive with our founding members.
              </p>
            </div>
            <LineButton to="/apply" variant="dark" className="shrink-0 self-start lg:self-auto">
              Become one
            </LineButton>
          </FadeUp>
        )}
      </div>
    </section>
  );
}
