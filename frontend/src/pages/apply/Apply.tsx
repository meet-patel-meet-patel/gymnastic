import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import { Navigate, useSearchParams } from 'react-router-dom';
import { Button, TextLink } from '../../components/Button';
import { AreaField, describe, Failed, FieldError, Honeypot, Option, Optional, Summary, TextField, Waiting, type Problem } from '../../components/form/fields';
import { FormStage } from '../../components/form/FormStage';
import { useShow, useTakeOver, useUnsent } from '../../components/form/hooks';
import { tiers, type ApplyTier, type Tier } from '../../content/membership';
import { prepareForm, useSlow } from '../../lib/api';
import type { StartedApplication } from '../../lib/api/ossa-api';
import { EXPERIENCE_LABEL, programmes, submitApplication, validate, type ApplicationData, type Experience, type FieldErrors, type ProgrammeId } from '../../lib/apply';
import { Code } from './Code';
import { Done, Prepared } from './Done';
import { asset } from '../../lib/asset';
import './apply.css';

/** Field order = reading order = order in the list of problems. */
const FIELDS = ['tier', 'programmes', 'experience', 'message', 'name', 'email', 'phone', 'consent'] as const satisfies ReadonlyArray<keyof ApplicationData>;
type Field = (typeof FIELDS)[number];
const MESSAGE_MAX = 1000;
/** The room behind each choice. */
const PICTURE: Record<ProgrammeId, { room: string; lit: string }> = {
  robur: { room: 'hall', lit: 'var(--honey)' },
  cursus: { room: 'track', lit: 'var(--ember)' },
  anima: { room: 'private', lit: 'var(--honey)' },
  quies: { room: 'spa', lit: 'var(--ice)' },
};

/** Where the visitor is. Every step after the form carries the application as it was sent: the form can be edited meanwhile. */
type Step =
  | { kind: 'form' }
  | { kind: 'code'; sent: ApplicationData; started: StartedApplication }
  | { kind: 'done'; sent: ApplicationData; reference: string }
  | { kind: 'prepared'; sent: ApplicationData; mailto: string; subject: string; body: string };
const FORM: Step = { kind: 'form' };

/** The membership in a link: `?tier=performance`, or one of the older names (`residence`). */
const asked = (v: string | null): ApplyTier | undefined => tiers.find((t) => t.id === v || t.apply === v)?.apply;

/** Answers that have not reached the club, kept while the visitor looks at another page of the site. Never stored. */
let kept: { data: ApplicationData; step: Step } | undefined;

/** Requests to see the club have their own page now. */
export default function Apply() {
  const [params] = useSearchParams();
  if (params.get('intent') !== 'viewing') return <Application />;
  const tier = tiers.find((t) => t.apply === asked(params.get('tier')));
  return <Navigate to={tier ? `/visit?membership=${tier.id}` : '/visit'} replace />;
}

/**
 * Apply for membership. The letters in the private room spell the membership you choose,
 * and later the code you enter. Checks a field when it is left and on sending, never while typing (except to clear an error already shown), keeps every
 * answer if sending fails, and never disables the button.
 */
function Application() {
  const [params] = useSearchParams();
  const wanted = asked(params.get('tier'));
  const show = useShow();
  const takeOver = useTakeOver();

  const [data, setData] = useState<ApplicationData>(
    () => kept?.data ?? { name: '', email: params.get('email') ?? '', phone: '', tier: wanted ?? 'residence', programmes: [], experience: '', message: '', intent: 'apply', consent: false, website: '' },
  );
  // Coming back finds the code step again, unless the link asks for another membership.
  const [step, setStep] = useState<Step>(() => (kept?.step.kind === 'code' && (!wanted || wanted === kept.step.sent.tier) ? kept.step : FORM));
  const [errors, setErrors] = useState<FieldErrors>({});
  const [listed, setListed] = useState(false);
  const [busy, setBusy] = useState(false);
  /** The digits of the code, as far as they are typed. */
  const [digits, setDigits] = useState('');
  const [failure, setFailure] = useState('');
  const slow = useSlow(busy);

  const title = useRef<HTMLHeadingElement>(null);
  const summary = useRef<HTMLDivElement>(null);
  const failed = useRef<HTMLParagraphElement>(null);
  const sending = useRef(false);

  useEffect(prepareForm, []);
  // "Apply for Private" on another page arrives with that membership chosen.
  useEffect(() => {
    if (wanted) setData((d) => (d.tier === wanted ? d : { ...d, tier: wanted }));
  }, [wanted]);

  const answered = [data.name, data.email, data.phone, data.message, data.experience].some((v) => v.trim() !== '') || data.programmes.length > 0 || data.consent;
  const unsent = step.kind === 'form' && answered;
  const handOver = useUnsent(unsent);
  useEffect(() => {
    kept = unsent || step.kind === 'code' ? { data, step } : undefined;
  }, [unsent, data, step]);

  const set = <K extends keyof ApplicationData>(key: K, value: ApplicationData[K]) => {
    const next = { ...data, [key]: value };
    setData(next);
    // while typing, only clear (or correct) an error that is already on screen
    if (errors[key]) setErrors((e) => ({ ...e, [key]: validate(next)[key] }));
  };
  /** On leaving a field: check what was typed. An empty field waits for sending. */
  const leave = (field: 'name' | 'email' | 'phone') => () => {
    if (data[field].trim() !== '' || errors[field]) setErrors((e) => ({ ...e, [field]: validate(data)[field] }));
  };
  const toggle = (id: ProgrammeId) => set('programmes', data.programmes.includes(id) ? data.programmes.filter((p) => p !== id) : [...data.programmes, id]);

  const later = (go: () => void) => requestAnimationFrame(() => requestAnimationFrame(go));
  const refuse = (found: FieldErrors) => {
    setErrors(found);
    setListed(true);
    later(() => show(summary.current));
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (sending.current) return; // a second press while sending does nothing
    setFailure('');
    const found = validate(data);
    if (Object.keys(found).length > 0) return refuse(found);

    setErrors({});
    setListed(false);
    sending.current = true;
    setBusy(true);
    const sent = data;
    const result = await submitApplication(sent);
    sending.current = false;
    setBusy(false);

    if (result.kind === 'started') return setStep({ kind: 'code', sent, started: result.started });
    if (result.kind === 'prepared') {
      const { mailto, subject, body } = result;
      setStep({ kind: 'prepared', sent, mailto, subject, body });
      handOver();
      window.location.href = mailto;
      return;
    }
    // The server checks more than we can here (does the phone number exist?): show its answers in place.
    if (FIELDS.some((f) => result.fields[f])) return refuse(result.fields);
    setFailure(result.message);
    later(() => show(failed.current, { offset: 160 }));
  };

  /** Back to the form with every answer. The next application is a new one, so it needs its own token. */
  const change = () => {
    setStep(FORM);
    prepareForm();
    later(() => takeOver(title.current));
  };

  const chosen = step.kind === 'form' ? data.tier : step.sent.tier;
  const tier: Tier | undefined = tiers.find((t) => t.apply === chosen);
  const problems: Problem[] = FIELDS.filter((f) => errors[f]).map((f) => ({ id: `apply-${f}`, text: errors[f]! }));
  const mistake = (f: Field) => <FieldError id={`apply-${f}-error`}>{errors[f]}</FieldError>;

  if (step.kind === 'code')
    return (
      <Code key={step.started.applicationId} started={step.started} email={step.sent.email.trim()} phone={step.sent.phone.trim()} digits={digits} onDigits={setDigits} onDone={(reference) => setStep({ kind: 'done', sent: step.sent, reference })} onBack={change} />
    );
  if (step.kind === 'done') return <Done sent={step.sent} reference={step.reference} />;
  if (step.kind === 'prepared') return <Prepared {...step} onBack={change} />;

  return (
    <FormStage
      room="private"
      text={tier ? tier.name.toUpperCase() : 'JOIN'}
      words={
        <>
          <h1 ref={title} id="apply-title" tabIndex={-1} className="display">Apply for membership</h1>
          {tier && <p className="lead" aria-live="polite"><strong>{tier.line}</strong> {tier.text}</p>}
        </>
      }
    >
      <form className="form" noValidate onSubmit={submit} onFocus={prepareForm} aria-labelledby="apply-title" aria-busy={busy}>
        <Honeypot value={data.website} onValue={(v) => set('website', v)} />
        {listed && problems.length > 0 && <Summary ref={summary} problems={problems} />}

        <div className="form-part">
          <h2 aria-hidden="true">Your membership</h2>
          <fieldset id="apply-tier" className="form-group" role="radiogroup" aria-required="true" aria-invalid={!!errors.tier} aria-describedby={describe(!!errors.tier && 'apply-tier-error')}>
            <legend className="sr-only">Membership</legend>
            <div className="apply-tiers">
              {tiers.map((t) => (
                <label key={t.id} className="apply-tier">
                  <input type="radio" name="apply-tier" value={t.id} checked={data.tier === t.apply} onChange={() => set('tier', t.apply)} />
                  <span className="apply-tier-name">{t.name}</span>
                  <span className="apply-tier-line"><span className="sr-only">, </span>{t.line}</span>
                </label>
              ))}
            </div>
            {mistake('tier')}
          </fieldset>
        </div>

        <div className="form-part">
          <h2>Your training</h2>
          <fieldset id="apply-programmes" className="form-group" aria-describedby={describe(!!errors.programmes && 'apply-programmes-error')}>
            <legend className="form-legend">What do you want to train?<Optional /></legend>
            <div className="picks apply-picks">
              {programmes.map((p) => (
                <label key={p.id} className="pick" style={{ '--lit': PICTURE[p.id].lit, backgroundImage: `url(${asset(`stage/${PICTURE[p.id].room}-tall.webp`)})` } as CSSProperties}>
                  <input type="checkbox" name="apply-programmes" value={p.id} checked={data.programmes.includes(p.id)} onChange={() => toggle(p.id)} />
                  <span>{p.name}</span>
                </label>
              ))}
            </div>
            {mistake('programmes')}
          </fieldset>
          <fieldset id="apply-experience" className="form-group" role="radiogroup" aria-describedby={describe(!!errors.experience && 'apply-experience-error')}>
            <legend className="form-legend">How long have you been training?<Optional /></legend>
            <div>
              <Option type="radio" name="apply-experience" value="" checked={data.experience === ''} onChange={() => set('experience', '')}>Rather not say</Option>
              {(Object.keys(EXPERIENCE_LABEL) as Array<Exclude<Experience, ''>>).map((k) => (
                <Option key={k} type="radio" name="apply-experience" value={k} checked={data.experience === k} onChange={() => set('experience', k)}>{EXPERIENCE_LABEL[k]}</Option>
              ))}
            </div>
            {mistake('experience')}
          </fieldset>
          <AreaField id="apply-message" name="message" label="How do you train today, and what do you want from us?" optional maxLength={MESSAGE_MAX} value={data.message} onValue={(v) => set('message', v)} error={errors.message} help="A goal, an old injury, the days you can come." />
        </div>

        <div className="form-part">
          <h2>You</h2>
          <div className="form-fields">
            <TextField id="apply-name" name="name" label="Full name" autoComplete="name" value={data.name} onValue={(v) => set('name', v)} onLeave={leave('name')} error={errors.name} aria-required="true" />
            <TextField id="apply-email" name="email" label="Email" type="email" inputMode="email" autoComplete="email" spellCheck={false} value={data.email} onValue={(v) => set('email', v)} onLeave={leave('email')} error={errors.email} help="Your code comes here, and later our reply." aria-required="true" />
            <TextField id="apply-phone" name="phone" label="Phone" optional type="tel" inputMode="tel" autoComplete="tel" value={data.phone} onValue={(v) => set('phone', v)} onLeave={leave('phone')} error={errors.phone} help="If you add it, we may text it a code as well." />
          </div>
          <div>
            <Option type="checkbox" id="apply-consent" name="consent" checked={data.consent} onChange={(e) => set('consent', e.target.checked)} aria-required="true" aria-invalid={!!errors.consent} aria-describedby={describe(!!errors.consent && 'apply-consent-error')}>
              I agree that MEET may contact me about this application. My details will be used for that purpose only.
            </Option>
            {mistake('consent')}
          </div>
        </div>

        <div className="form-send">
          <ol className="apply-next">
            <li><strong>First, a code.</strong> We email you six digits. Enter them on this page, and your application reaches us.</li>
            <li><strong>Then, a reply.</strong> We read every application and answer within two working days.</li>
          </ol>
          {failure && <Failed ref={failed} what="Your application could not be sent." why={failure} />}
          <Button type="submit" aria-disabled={busy}>{busy ? 'Sending…' : tier ? `Apply for ${tier.name}` : 'Send application'}</Button>
          <Waiting busy={busy} slow={slow}>Sending your application.</Waiting>
          <p className="quiet"><span>Would you like to see the club first?</span> <TextLink to="/visit">Book a visit</TextLink></p>
        </div>
      </form>
    </FormStage>
  );
}
