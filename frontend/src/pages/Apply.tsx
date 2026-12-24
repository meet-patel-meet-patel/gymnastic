import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { motion, useReducedMotion } from 'motion/react';
import { tiers, type TierId } from '@/content/membership';
import { programmes, type ProgrammeId } from '@/content/programmes';
import { site } from '@/content/site';
import {
  EXPERIENCE_LABEL,
  submitApplication,
  validate,
  type ApplicationData,
  type Experience,
  type FieldErrors,
  type SubmitResult,
} from '@/lib/apply';
import { prepareForm, useSlow } from '@/lib/api';
import { EXPO, cn } from '@/lib/cn';
import { scrollToElement, useLenis } from '@/lib/scroll';
import { CodeStep } from '@/components/forms/CodeStep';
import { Field, describedBy, inputClass } from '@/components/forms/Fields';
import { LineButton } from '@/components/ui/Buttons';
import { Knurl, SectionLabel } from '@/components/ui/Bits';
import { RevealText } from '@/components/ui/Reveal';

const STEPS = [
  { n: 'I', title: 'You write to us', body: 'Tell us how you train and what you want from the club. Two minutes.' },
  { n: 'II', title: 'We talk', body: 'A short conversation with the Head Coach — in person or by phone.' },
  { n: 'III', title: 'You see the club', body: 'A private viewing, one party at a time. Then, only then, a decision.' },
] as const;

const isTier = (v: string | null): v is TierId => tiers.some((t) => t.id === v);

/** What came of sending, with the answers as they were sent: the form can be edited meanwhile. */
type Outcome = SubmitResult & { sent: ApplicationData; reference?: string };

export default function Apply() {
  const [params] = useSearchParams();
  const reduce = useReducedMotion();
  const lenis = useLenis();
  const formRef = useRef<HTMLFormElement>(null);
  const column = useRef<HTMLDivElement>(null);
  const thanks = useRef<HTMLHeadingElement>(null);
  const uid = useId();
  const intent = params.get('intent') === 'viewing' ? 'viewing' : 'apply';
  const presetTier = params.get('tier');

  // The intent stays in the address, where it can change while this page is open.
  const [data, setData] = useState<Omit<ApplicationData, 'intent'>>(() => ({
    name: '',
    email: params.get('email') ?? '',
    phone: '',
    tier: isTier(presetTier) ? presetTier : intent === 'apply' ? 'residence' : '',
    programmes: [],
    experience: '',
    message: '',
    consent: false,
    website: '',
  }));
  const [errors, setErrors] = useState<FieldErrors>({});
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [copied, setCopied] = useState(false);
  // An application sent from here does not stand in the way of a viewing request, or the reverse.
  const result = outcome?.sent.intent === intent ? outcome : null;
  const slow = useSlow(busy);

  useEffect(prepareForm, []);

  const id = (k: string) => `${uid}-${k}`;
  const set = <K extends keyof typeof data>(k: K, v: (typeof data)[K]) => {
    setData((d) => ({ ...d, [k]: v }));
    if (errors[k]) setErrors((e) => ({ ...e, [k]: undefined }));
  };
  const toggleProgramme = (p: ProgrammeId) =>
    set('programmes', data.programmes.includes(p) ? data.programmes.filter((x) => x !== p) : [...data.programmes, p]);

  const focusFirstError = () => requestAnimationFrame(() => formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
  /** Bring the next step into view. On a phone it sits below the introduction. */
  const showColumn = () =>
    requestAnimationFrame(() => {
      if (column.current) scrollToElement(lenis, column.current);
      thanks.current?.focus({ preventScroll: true });
    });

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const sent: ApplicationData = { ...data, intent };
    const found = validate(sent);
    setErrors(found);
    if (Object.keys(found).length) {
      focusFirstError();
      return;
    }
    setBusy(true);
    const r = await submitApplication(sent);
    setBusy(false);
    setOutcome({ ...r, sent });
    if (r.kind === 'error') {
      setErrors(r.fields);
      focusFirstError();
      return;
    }
    if (r.kind === 'prepared') window.location.href = r.mailto;
    showColumn();
  };

  const heading = intent === 'viewing' ? 'Request a *viewing.*' : 'Apply to *MEET.*';
  const selectedTier = useMemo(() => tiers.find((t) => t.id === data.tier), [data.tier]);

  return (
    <section data-theme="light" className="relative min-h-svh bg-bone text-ink">
      <div className="shell pb-[clamp(5rem,9vw,9rem)] pt-[calc(var(--nav-h)+clamp(3rem,7vw,7rem))]">
        <div className="grid-12 gap-y-16">
          <aside className="col-span-12 lg:col-span-5">
            <div className="lg:sticky lg:top-28">
              <SectionLabel numeral="VII">{intent === 'viewing' ? 'Viewing' : 'Application'}</SectionLabel>
              <RevealText as="h1" text={heading} className="display mt-6 text-[clamp(3.4rem,8vw,8.6rem)] leading-[1.04]" />
              <p className="mt-8 max-w-[38ch] text-[1.0625rem] leading-relaxed text-stone">
                Membership is small by design. We read every application and reply to each one personally.
              </p>
              <ol className="mt-12 border-t border-ink">
                {STEPS.map((s) => (
                  <li key={s.n} className="grid grid-cols-[2.6rem_1fr] gap-x-3 border-b border-ink/20 py-5">
                    <span className="label pt-1 text-bronze">{s.n}</span>
                    <div>
                      <p className="display text-[1.55rem] leading-tight">{s.title}</p>
                      <p className="mt-1 max-w-[36ch] text-[0.95rem] leading-relaxed text-stone">{s.body}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          </aside>

          <div ref={column} className="col-span-12 scroll-mt-[calc(var(--nav-h)+1rem)] lg:col-span-6 lg:col-start-7">
            {result?.kind === 'started' && !result.reference ? (
              <CodeStep
                started={result.started}
                email={result.sent.email.trim()}
                phone={result.sent.phone.trim()}
                onDone={(reference) => {
                  setOutcome({ ...result, reference });
                  showColumn();
                }}
                onBack={() => {
                  setOutcome(null);
                  showColumn();
                }}
              />
            ) : result && result.kind !== 'error' ? (
              <motion.div
                role="status"
                initial={reduce ? false : { opacity: 0, y: 24 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.8, ease: EXPO }}
                className="border-t border-ink pt-10"
              >
                <p className="label text-bronze">{result.kind === 'started' ? 'Received' : 'Prepared'}</p>
                <h2 ref={thanks} tabIndex={-1} className="display mt-4 text-[clamp(2.4rem,4.4vw,4.4rem)] leading-[0.98] outline-none">
                  {result.kind === 'started' ? 'Thank you. We will write to you.' : 'Your application is ready to send.'}
                </h2>
                {result.kind === 'started' ? (
                  <p className="mt-6 max-w-[46ch] leading-relaxed text-stone">
                    We read every application ourselves and reply within two working days. Your reference is <strong className="font-medium text-ink">{result.reference}</strong>.
                  </p>
                ) : (
                  <>
                    <p className="mt-6 max-w-[52ch] leading-relaxed text-stone">
                      No application server is connected to this build, so nothing has been sent yet. We have prepared your application as an email to{' '}
                      <strong className="font-medium text-ink">{site.email}</strong> — it should have opened in your mail app. If it did not, use the buttons below.
                    </p>
                    <pre className="mt-6 max-h-64 overflow-auto whitespace-pre-wrap border border-ink/25 bg-paper p-5 font-mono text-[0.8rem] leading-relaxed">{result.body}</pre>
                    <div className="mt-6 flex flex-wrap gap-4">
                      <LineButton href={result.mailto} variant="dark">
                        Open in email app
                      </LineButton>
                      <LineButton
                        variant="dark"
                        onClick={() => {
                          void navigator.clipboard?.writeText(`To: ${site.email}\nSubject: ${result.subject}\n\n${result.body}`).then(() => setCopied(true)).catch(() => setCopied(false));
                        }}
                      >
                        {copied ? 'Copied' : 'Copy text'}
                      </LineButton>
                    </div>
                  </>
                )}
              </motion.div>
            ) : (
              <form ref={formRef} onSubmit={onSubmit} noValidate aria-label={intent === 'viewing' ? 'Viewing request' : 'Membership application'} className="space-y-10 border-t border-ink pt-10">
                {/* honeypot */}
                <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
                  <label>
                    Website
                    <input tabIndex={-1} autoComplete="off" value={data.website} onChange={(e) => set('website', e.target.value)} />
                  </label>
                </div>

                <Field id={id('name')} label="Full name" error={errors.name}>
                  <input
                    id={id('name')}
                    name="name"
                    autoComplete="name"
                    value={data.name}
                    onChange={(e) => set('name', e.target.value)}
                    aria-invalid={!!errors.name}
                    aria-describedby={describedBy(id('name'), errors.name)}
                    className={inputClass(!!errors.name)}
                  />
                </Field>

                <div className="grid gap-10 sm:grid-cols-2">
                  <Field id={id('email')} label="Email" error={errors.email}>
                    <input
                      id={id('email')}
                      name="email"
                      type="email"
                      inputMode="email"
                      autoComplete="email"
                      value={data.email}
                      onChange={(e) => set('email', e.target.value)}
                      aria-invalid={!!errors.email}
                      aria-describedby={describedBy(id('email'), errors.email)}
                      className={inputClass(!!errors.email)}
                    />
                  </Field>
                  <Field id={id('phone')} label="Phone" optional error={errors.phone}>
                    <input
                      id={id('phone')}
                      name="phone"
                      type="tel"
                      inputMode="tel"
                      autoComplete="tel"
                      value={data.phone}
                      onChange={(e) => set('phone', e.target.value)}
                      aria-invalid={!!errors.phone}
                      aria-describedby={describedBy(id('phone'), errors.phone)}
                      className={inputClass(!!errors.phone)}
                    />
                  </Field>
                </div>

                <fieldset aria-describedby={errors.tier ? id('tier-error') : undefined}>
                  <legend className="label text-stone">{intent === 'viewing' ? 'Membership of interest' : 'Membership'}</legend>
                  <div className="mt-3 border-t border-ink/30">
                    {tiers.map((t) => {
                      const checked = data.tier === t.id;
                      return (
                        <label
                          key={t.id}
                          className={cn(
                            'group relative flex cursor-pointer items-baseline gap-4 border-b border-ink/30 px-4 py-5 transition-colors duration-500 has-[:focus-visible]:outline has-[:focus-visible]:outline-1 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-bronze',
                            checked ? 'bg-ink text-bone' : 'hover:bg-paper',
                          )}
                        >
                          <input
                            type="radio"
                            name="tier"
                            value={t.id}
                            checked={checked}
                            onChange={() => set('tier', t.id)}
                            aria-invalid={!!errors.tier}
                            className="sr-only"
                          />
                          <span className={cn('label w-6', checked ? 'text-brass' : 'text-bronze')}>{t.numeral}.</span>
                          <span className="display text-[1.9rem] leading-none">{t.name}</span>
                          <span className="ml-auto hidden max-w-[22ch] text-right text-[0.85rem] opacity-70 sm:block">{t.line}</span>
                          <span aria-hidden="true" className={cn('ml-auto size-3 shrink-0 rounded-full border sm:ml-4', checked ? 'border-brass bg-brass' : 'border-ink/50')} />
                        </label>
                      );
                    })}
                  </div>
                  {errors.tier && (
                    <p id={id('tier-error')} role="alert" className="label mt-2 text-[#a8431f]">
                      {errors.tier}
                    </p>
                  )}
                </fieldset>

                <fieldset>
                  <legend className="label text-stone">
                    Programmes <span className="opacity-70">· Optional</span>
                  </legend>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {programmes.map((p) => {
                      const on = data.programmes.includes(p.id);
                      return (
                        <label
                          key={p.id}
                          className={cn(
                            'label cursor-pointer border px-4 py-3 transition-colors duration-500 has-[:focus-visible]:outline has-[:focus-visible]:outline-1 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-bronze',
                            on ? 'border-ink bg-ink text-bone' : 'border-ink/35 text-stone hover:border-ink hover:text-ink',
                          )}
                        >
                          <input type="checkbox" className="sr-only" checked={on} onChange={() => toggleProgramme(p.id)} />
                          {p.name} · {p.translation}
                        </label>
                      );
                    })}
                  </div>
                </fieldset>

                <Field id={id('xp')} label="Training background" optional>
                  <select
                    id={id('xp')}
                    name="experience"
                    value={data.experience}
                    onChange={(e) => set('experience', e.target.value as Experience)}
                    className={cn(inputClass(false), 'appearance-none bg-[length:12px] bg-[right_0.2rem_center] bg-no-repeat pr-6')}
                    style={{
                      backgroundImage:
                        "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='12' height='7' fill='none' stroke='%230d0e0c'><path d='M1 1l5 5 5-5'/></svg>\")",
                    }}
                  >
                    <option value="">Select…</option>
                    {(Object.keys(EXPERIENCE_LABEL) as Array<Exclude<Experience, ''>>).map((k) => (
                      <option key={k} value={k}>
                        {EXPERIENCE_LABEL[k]}
                      </option>
                    ))}
                  </select>
                </Field>

                <Field id={id('msg')} label="How do you train today, and what do you want from us?" optional error={errors.message}>
                  <textarea
                    id={id('msg')}
                    name="message"
                    rows={4}
                    maxLength={1000}
                    value={data.message}
                    onChange={(e) => set('message', e.target.value)}
                    className={cn(inputClass(false), 'resize-y')}
                  />
                </Field>

                <div>
                  <label className="flex cursor-pointer items-start gap-4 has-[:focus-visible]:outline has-[:focus-visible]:outline-1 has-[:focus-visible]:outline-offset-4 has-[:focus-visible]:outline-bronze">
                    <input
                      type="checkbox"
                      className="peer sr-only"
                      checked={data.consent}
                      onChange={(e) => set('consent', e.target.checked)}
                      aria-invalid={!!errors.consent}
                      aria-describedby={errors.consent ? id('consent-error') : undefined}
                    />
                    <span aria-hidden="true" className="mt-1 grid size-5 shrink-0 place-items-center border border-ink/60 peer-checked:bg-ink peer-checked:[&>svg]:opacity-100">
                      <svg width="11" height="9" viewBox="0 0 11 9" fill="none" className="opacity-0 transition-opacity" stroke="#f3efe6" strokeWidth="1.4">
                        <path d="M1 4.5l3 3 6-6.5" />
                      </svg>
                    </span>
                    <span className="text-[0.95rem] leading-relaxed text-stone">
                      I agree that MEET may contact me about this application. My details will be used for that purpose only.
                    </span>
                  </label>
                  {errors.consent && (
                    <p id={id('consent-error')} role="alert" className="label mt-2 text-[#a8431f]">
                      {errors.consent}
                    </p>
                  )}
                </div>

                {result?.kind === 'error' && (
                  <p role="alert" className="border border-[#a8431f] px-4 py-3 text-[0.95rem] text-[#a8431f]">
                    {result.message}
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-6 pt-2">
                  <LineButton type="submit" variant="dark" disabled={busy} className="min-w-[16rem]">
                    {busy ? 'Sending…' : intent === 'viewing' ? 'Request viewing' : selectedTier ? `Apply for ${selectedTier.name}` : 'Submit application'}
                  </LineButton>
                  <p className="label max-w-[28ch] text-stone">Indicative rates are shown on the home page. There is no fee to apply.</p>
                </div>
                <p role="status" className="text-[0.95rem] text-stone empty:hidden">
                  {slow ? 'Our server is waking up. This can take up to a minute. Please keep this page open.' : ''}
                </p>
              </form>
            )}
          </div>
        </div>
      </div>
      <Knurl className="text-ink" />
    </section>
  );
}
