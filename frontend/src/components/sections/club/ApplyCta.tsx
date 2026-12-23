import { Shot } from '@/components/ui/Shot';
import { LineButton } from '@/components/ui/Buttons';
import { FadeUp } from '@/components/ui/Reveal';
import { Eyebrow, Gold, Headline } from './Head';

/** Final call: the athlete in the dark, one decision left. */
export function ApplyCta() {
  return (
    <section id="apply" data-theme="dark" data-section="apply" className="relative isolate overflow-hidden bg-coal text-chalk">
      <Shot id="cta" sizes="100vw" parallax={0.1} className="absolute inset-0 -z-20" imgClassName="object-[70%_50%]" />
      <div className="absolute inset-0 -z-10 bg-[linear-gradient(90deg,rgba(8,8,7,0.92)_0%,rgba(8,8,7,0.6)_50%,rgba(8,8,7,0.15)_100%)]" />

      <div className="shell flex min-h-[min(90svh,52rem)] flex-col justify-center py-[clamp(6rem,12vw,10rem)]">
        <Eyebrow>The door is open</Eyebrow>
        <Headline className="mt-6 text-[clamp(3rem,7vw,7.5rem)]" lines={['Apply for', <><Gold>membership.</Gold></>]} />
        <FadeUp className="mt-7 max-w-[38ch]">
          <p className="text-[1.0625rem] leading-relaxed text-chalk/80">Take the first step toward a stronger, more disciplined you. We reply to every application in person.</p>
        </FadeUp>
        <FadeUp delay={0.1} className="mt-9 flex flex-wrap gap-4">
          <LineButton to="/apply" variant="gold">
            Apply now
          </LineButton>
          <LineButton to="/apply?intent=viewing" variant="light">
            Book a visit first
          </LineButton>
        </FadeUp>
      </div>
    </section>
  );
}
