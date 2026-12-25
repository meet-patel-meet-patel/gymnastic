import { useEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Button } from '../../components/Button';
import { AreaField, describe, Failed, FieldError, Honeypot, Option, Optional, Summary, TextField, Waiting, type Problem } from '../../components/form/fields';
import { FormStage } from '../../components/form/FormStage';
import { useShow, useTakeOver, useUnsent } from '../../components/form/hooks';
import { club } from '../../content/club';
import { tiers, type TierId } from '../../content/membership';
import { disciplines } from '../../content/training';
import { visit } from '../../content/visit';
import { prepareForm, useSlow } from '../../lib/api';
import { asset } from '../../lib/asset';
import { fullDate, shortMonth, upcomingDays, visitTimes, weekdayNames } from '../../lib/dates';
import { cx } from '../../lib/media';
import { submitVisit, type VisitRequest } from '../../lib/visit';
import { LIT, ROOM } from '../training/parts';
import { Sent } from './Sent';
import './visit.css';

type Field = 'day' | 'time' | 'name' | 'email' | 'phone';
type Errors = Partial<Record<Field, string>>;
type Status = 'editing' | 'sending' | 'failed' | 'sent';

/** Field order = reading order = order in the list of problems. */
const FIELDS: Field[] = ['day', 'time', 'name', 'email', 'phone'];
const NOTE_MAX = 500;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const EMPTY: VisitRequest = { name: '', email: '', phone: '', day: '', time: '', interests: [], membership: '', note: '', website: '' };

/** Each message names the problem and how to put it right. */
function check(field: Field, v: VisitRequest): string | undefined {
  switch (field) {
    case 'day':
      return v.day ? undefined : 'Choose a day for your visit.';
    case 'time':
      return v.time ? undefined : 'Choose a time of day.';
    case 'name':
      return v.name.trim() ? undefined : 'Enter your name.';
    case 'email': {
      const email = v.email.trim();
      if (!email) return 'Enter your email address.';
      return EMAIL.test(email) ? undefined : 'Enter an email address like name@example.com.';
    }
    case 'phone': {
      if (!v.phone.trim()) return undefined;
      const digits = v.phone.replace(/\D/g, '').length; // spaces, dashes and + are fine
      return digits >= 7 && digits <= 15 ? undefined : 'Enter a phone number of 7 to 15 digits, or leave it empty.';
    }
  }
}
const isField = (key: string): key is Field => (FIELDS as string[]).includes(key);
const isTier = (v: string | null): v is TierId => tiers.some((t) => t.id === v);

/** Answers that were not sent, kept while the visitor looks at another page of the site. Never stored. */
let kept: VisitRequest | undefined;

/** What the letters outside the door say: the day of the visit, as soon as there is one. */
export const signFor = (day?: Date) => (day ? `${day.getDate()} ${shortMonth.format(day).slice(0, 3)}`.toUpperCase() : 'VISIT');

/**
 * Book a visit. The letters outside the club spell the day you choose. Checks a field when
 * it is left and on sending, never while typing (except to clear an error already
 * shown), keeps every answer if sending fails, and never disables the button.
 */
export default function Visit() {
  const days = useMemo(() => upcomingDays(), []);
  const weekdays = useMemo(() => weekdayNames(), []);
  const [params] = useSearchParams();
  const wanted = params.get('membership');
  const show = useShow();
  const takeOver = useTakeOver();

  const [values, setValues] = useState<VisitRequest>(() => kept ?? EMPTY);
  const [errors, setErrors] = useState<Errors>({});
  const [listed, setListed] = useState(false);
  const [status, setStatus] = useState<Status>('editing');
  /** The request as it was sent (the form can be edited meanwhile), and its reference: null when no backend is configured. */
  const [sent, setSent] = useState<{ request: VisitRequest; answers: VisitRequest; reference: string | null }>();
  const [failure, setFailure] = useState('');

  const title = useRef<HTMLHeadingElement>(null);
  const summary = useRef<HTMLDivElement>(null);
  const failed = useRef<HTMLParagraphElement>(null);
  const sending = useRef(false);

  // "Book a visit" beside a membership arrives with that membership chosen.
  useEffect(() => {
    if (isTier(wanted)) setValues((v) => ({ ...v, membership: wanted }));
  }, [wanted]);

  const answered = [values.name, values.email, values.phone, values.note, values.day, values.time].some(Boolean) || values.interests.length > 0;
  const unsent = status !== 'sent' && answered && values !== sent?.answers;
  useUnsent(unsent);
  useEffect(() => {
    kept = unsent ? values : undefined;
  }, [unsent, values]);

  const set = <K extends keyof VisitRequest>(key: K, value: VisitRequest[K]) => {
    const next = { ...values, [key]: value };
    setValues(next);
    // while typing, only clear (or correct) an error that is already on screen
    if (isField(key) && errors[key]) setErrors((e) => ({ ...e, [key]: check(key, next) }));
  };
  /** On leaving a field: check what was typed. An empty field waits for sending. */
  const leave = (field: Field) => () => {
    if (String(values[field]).trim() !== '' || errors[field]) setErrors((e) => ({ ...e, [field]: check(field, values) }));
  };
  const toggle = (name: string) => set('interests', values.interests.includes(name) ? values.interests.filter((n) => n !== name) : [...values.interests, name]);

  const later = (go: () => void) => requestAnimationFrame(() => requestAnimationFrame(go));
  const refuse = (found: Errors) => {
    setErrors(found);
    setListed(true);
    later(() => show(summary.current));
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (sending.current) return; // a second press while sending does nothing
    const found: Errors = {};
    for (const f of FIELDS) {
      const message = check(f, values);
      if (message) found[f] = message;
    }
    if (Object.keys(found).length > 0) {
      setStatus('editing'); // what went wrong before is no longer the news
      return refuse(found);
    }

    setErrors({});
    setListed(false);
    sending.current = true;
    setStatus('sending');
    const request = { ...values, name: values.name.trim(), email: values.email.trim(), phone: values.phone.trim(), note: values.note.trim() };
    const result = await submitVisit(request);
    sending.current = false;

    if (result.kind !== 'failed') {
      setSent({ request, answers: values, reference: result.kind === 'sent' ? result.reference : null });
      setStatus('sent');
      return;
    }
    // The server checks more than we can here (does the phone number exist?): show its answers in place.
    const refused: Errors = {};
    for (const f of FIELDS) if (result.fields[f]) refused[f] = result.fields[f];
    if (Object.keys(refused).length > 0) {
      setStatus('editing');
      return refuse(refused);
    }
    setFailure(result.message);
    setStatus('failed');
    later(() => show(failed.current, { offset: 160 }));
  };

  /** Back to the form, with the focus at its start. */
  const again = () => {
    setStatus('editing');
    later(() => takeOver(title.current));
  };

  const busy = status === 'sending';
  const slow = useSlow(busy);

  if (status === 'sent' && sent) {
    return <Sent request={sent.request} day={days.find((d) => d.value === sent.request.day)?.date} reference={sent.reference} onAgain={again} />;
  }

  const day = days.find((d) => d.value === values.day);
  const time = visitTimes.find((t) => t.id === values.time);
  const problems: Problem[] = FIELDS.filter((f) => errors[f]).map((f) => ({ id: `visit-${f}`, text: errors[f]! }));

  return (
    <FormStage
      room="door"
      text={signFor(day?.date)}
      words={
        <>
          <h1 ref={title} id="visit-title" tabIndex={-1} className="display">Book a visit</h1>
          <p className="lead">{visit.short}</p>
        </>
      }
    >
      <form className="form" noValidate onSubmit={submit} onFocus={prepareForm} aria-labelledby="visit-title" aria-busy={busy}>
        <Honeypot value={values.website} onValue={(v) => set('website', v)} />
        {listed && problems.length > 0 && <Summary ref={summary} problems={problems} />}

        <div className="form-part">
          <h2>When</h2>
          <fieldset id="visit-day" className="visit-days" role="radiogroup" aria-required="true" aria-invalid={!!errors.day} aria-describedby={describe('visit-day-help', !!errors.day && 'visit-day-error')}>
            <legend className="sr-only">Day</legend>
            <div className="visit-week">
              {weekdays.map((w) => <span key={w.long} className="visit-weekday" aria-hidden="true">{w.short}</span>)}
              {days.map((d, i) => (
                <label key={d.value} className="visit-day" data-open={d.open} style={i === 0 ? { gridColumnStart: d.column } : undefined}>
                  <input type="radio" name="visit-day" value={d.value} checked={values.day === d.value} disabled={!d.open} onChange={() => set('day', d.value)} />
                  <span className="visit-day-face num" aria-hidden="true">
                    {d.date.getDate()}
                    {d.showMonth && <small>{shortMonth.format(d.date)}</small>}
                  </span>
                  <span className="sr-only">{fullDate.format(d.date)}{d.open ? '' : ', members only'}</span>
                </label>
              ))}
            </div>
            <p id="visit-day-help" className="small quiet">Sundays are for members.</p>
            <FieldError id="visit-day-error">{errors.day}</FieldError>
          </fieldset>

          <fieldset id="visit-time" className="form-group" role="radiogroup" aria-required="true" aria-invalid={!!errors.time} aria-describedby={describe(!!errors.time && 'visit-time-error')}>
            <legend className="sr-only">Time of day</legend>
            <div className="visit-times">
              {visitTimes.map((t) => (
                <label key={t.id} className="visit-time">
                  <input type="radio" name="visit-time" value={t.id} checked={values.time === t.id} onChange={() => set('time', t.id)} />
                  <span className="visit-time-name">{t.label}</span>
                  <span className="visit-time-hours num">{t.hours}</span>
                </label>
              ))}
            </div>
            <FieldError id="visit-time-error">{errors.time}</FieldError>
          </fieldset>

          <p className={cx('visit-echo', (day || time) && 'visit-echo-on')} aria-live="polite">
            {day ? `${fullDate.format(day.date)}${time ? `, ${time.phrase}` : '. Which part of the day?'}` : time ? `${time.label}, on which day?` : 'Choose a day and a part of the day.'}
          </p>
        </div>

        <div className="form-part">
          <h2>Your training</h2>
          <fieldset className="form-group">
            <legend className="form-legend">What would you like to train?<Optional /></legend>
            <div className="picks">
              {disciplines.map((d) => (
                <label key={d.id} className="pick" style={{ '--lit': LIT[d.id], backgroundImage: `url(${asset(`stage/${ROOM[d.id]}-tall.webp`)})` } as CSSProperties}>
                  <input type="checkbox" name="visit-interests" value={d.name} checked={values.interests.includes(d.name)} onChange={() => toggle(d.name)} />
                  <span>{d.name}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <fieldset className="form-group" role="radiogroup">
            <legend className="form-legend">Which membership are you considering?<Optional /></legend>
            <div className="visit-tiers">
              <Option type="radio" name="visit-membership" value="" checked={values.membership === ''} onChange={() => set('membership', '')}>Not sure yet</Option>
              {tiers.map((t) => (
                <Option key={t.id} type="radio" name="visit-membership" value={t.id} checked={values.membership === t.id} onChange={() => set('membership', t.id)}>{t.name}</Option>
              ))}
            </div>
          </fieldset>
        </div>

        <div className="form-part">
          <h2>You</h2>
          <div className="form-fields">
            <TextField id="visit-name" label="Name" autoComplete="name" value={values.name} onValue={(v) => set('name', v)} onLeave={leave('name')} error={errors.name} aria-required="true" />
            <TextField id="visit-email" label="Email" type="email" inputMode="email" autoComplete="email" spellCheck={false} value={values.email} onValue={(v) => set('email', v)} onLeave={leave('email')} error={errors.email} help="Your confirmation comes here." aria-required="true" />
            <TextField id="visit-phone" label="Phone" optional type="tel" inputMode="tel" autoComplete="tel" value={values.phone} onValue={(v) => set('phone', v)} onLeave={leave('phone')} error={errors.phone} help="Only if you would like a text as well." />
            <AreaField id="visit-note" label="Anything we should know?" optional maxLength={NOTE_MAX} value={values.note} onValue={(v) => set('note', v)} help="An injury, a goal, a guest, or a better time." />
          </div>
        </div>

        <div className="form-send">
          {status === 'failed' && <Failed ref={failed} what="Your request could not be sent." why={failure} />}
          <Button type="submit" aria-disabled={busy}>{busy ? 'Sending request…' : 'Send request'}</Button>
          <p className="small quiet">We use these details only to arrange your visit.</p>
          <Waiting busy={busy} slow={slow}>Sending your request.</Waiting>
        </div>

        <dl className="visit-bring">
          <div><dt>What to bring</dt><dd>{visit.bring}</dd></div>
          <div><dt>Where</dt><dd>{club.address.join(', ')}</dd></div>
          <div><dt>Changing or cancelling</dt><dd>Reply to your confirmation email and we will find another time.</dd></div>
        </dl>
      </form>
    </FormStage>
  );
}
