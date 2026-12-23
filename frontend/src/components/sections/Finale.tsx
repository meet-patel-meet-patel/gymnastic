import { useId, useRef, useState } from 'react';
import { motion, useReducedMotion, useScroll, useTransform } from 'motion/react';
import { Dial } from '@/components/brand/Dial';
import { PlateButton } from '@/components/ui/Buttons';
import { FadeUp, RevealText } from '@/components/ui/Reveal';
import { Knurl } from '@/components/ui/Bits';
import { useTransition } from '@/lib/transition';
import { site } from '@/content/site';

/**
 * The close: one sentence set enormous, a circular call to apply, and a
 * lighter way in — a viewing request that carries the address through to the
 * application form.
 */
export function Finale() {
  const ref = useRef<HTMLElement>(null);
  const reduce = useReducedMotion();
  const { go } = useTransition();
  const emailId = useId();
  const errId = useId();
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start end', 'end start'] });
  const rotate = useTransform(scrollYProgress, [0, 1], [-40, 60]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const ok = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim());
    if (!ok) {
      setError('Please enter a valid email address.');
      return;
    }
    setError('');
    void go(`/apply?intent=viewing&email=${encodeURIComponent(email.trim())}`);
  };

  return (
    <section ref={ref} id="begin" data-theme="dark" data-section="begin" className="grain relative overflow-hidden bg-ink text-bone">
      <motion.div
        aria-hidden="true"
        style={{ rotate: reduce ? 0 : rotate }}
        className="absolute left-1/2 top-1/2 w-[150vw] -translate-x-1/2 -translate-y-1/2 opacity-[0.07] lg:w-[min(130vh,90vw)]"
      >
        <Dial spin={false} />
      </motion.div>

      <div className="shell relative z-10 pb-[clamp(5rem,9vw,9rem)] pt-[clamp(7rem,14vw,15rem)]">
        <p className="label text-brass">VII — Begin</p>

        <h2 className="display mt-8 text-[clamp(3.6rem,11.4vw,14rem)] leading-[0.88] tracking-[-0.045em]">
          <RevealText as="span" text="The door" className="block" />
          <RevealText as="span" text="is *heavy.*" className="block" delay={0.15} />
        </h2>
        <FadeUp delay={0.2} className="mt-8 max-w-[34ch]">
          <p className="display text-[clamp(1.4rem,2.4vw,2.6rem)] italic leading-tight text-bone/80">That is the point.</p>
        </FadeUp>

        <div className="grid-12 mt-[clamp(3.5rem,7vw,7rem)] items-end gap-y-12">
          <div className="col-span-12 lg:col-span-5">
            <PlateButton to="/apply">Apply</PlateButton>
          </div>

          <div className="col-span-12 lg:col-span-5 lg:col-start-8">
            <form onSubmit={submit} noValidate aria-label="Request a private viewing">
              <label htmlFor={emailId} className="label text-ash">
                Prefer to see it first? Request a private viewing.
              </label>
              <div className="mt-4 flex border-b border-bone/50 focus-within:border-brass">
                <input
                  id={emailId}
                  type="email"
                  autoComplete="email"
                  inputMode="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  aria-invalid={!!error}
                  aria-describedby={error ? errId : undefined}
                  placeholder="Your email address"
                  className="min-w-0 flex-1 bg-transparent py-4 text-lg text-bone outline-none placeholder:text-bone/35"
                />
                <button type="submit" className="label shrink-0 px-2 py-4 text-brass hover:text-bone">
                  Request viewing
                </button>
              </div>
              <p id={errId} role="alert" className="label mt-3 min-h-[1.5em] text-[#e08a6c]">
                {error}
              </p>
            </form>
            <p className="mt-6 max-w-[40ch] text-[0.95rem] leading-relaxed text-bone/60">
              Viewings are held by appointment, one party at a time. Write to{' '}
              <a href={`mailto:${site.email}`} className="border-b border-bone/30 text-bone/90 hover:border-brass">
                {site.email}
              </a>{' '}
              if you would rather ask a question first.
            </p>
          </div>
        </div>
      </div>
      <Knurl className="text-bone" />
    </section>
  );
}
