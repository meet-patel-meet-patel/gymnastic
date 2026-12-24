import { useEffect, useMemo, useRef, useState, type FormEvent, type MouseEvent, type ReactNode } from 'react'
import { club, disciplines, tiers, visitTimes } from '../../content/site'
import { prepareForm, useSlow } from '@/lib/api'
import { submitVisit, type VisitRequest } from '../../lib/visit'
import { BrandEmblem } from '../navigation/BrandEmblem'
import { Arrow } from '../ui/Kicker'
import { fullDate, shortMonth, upcomingDays, weekdayNames } from './visitDates'
import { useVisitIntent } from './visitIntent'
import './visit-form.css'

type Field = 'name' | 'email' | 'phone' | 'day' | 'time'
type Errors = Partial<Record<Field, string>>
type Status = 'editing' | 'sending' | 'failed' | 'sent'

/** Field order = reading order = order in the error summary. */
const FIELDS: Field[] = ['name', 'email', 'phone', 'day', 'time']
const NOTE_MAX = 500
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

const EMPTY: VisitRequest = {
  name: '',
  email: '',
  phone: '',
  day: '',
  time: '',
  interests: [],
  membership: '',
  note: '',
  website: '',
}

/** Each message names the problem and how to put it right. */
function check(field: Field, v: VisitRequest): string | undefined {
  switch (field) {
    case 'name':
      return v.name.trim() ? undefined : 'Enter your name.'
    case 'email': {
      const email = v.email.trim()
      if (!email) return 'Enter your email address.'
      return EMAIL.test(email) ? undefined : 'Enter an email address like name@example.com.'
    }
    case 'phone': {
      if (!v.phone.trim()) return undefined
      const digits = v.phone.replace(/\D/g, '').length // spaces, dashes and + are fine
      return digits >= 7 && digits <= 15 ? undefined : 'Enter a phone number of 7 to 15 digits, or leave it empty.'
    }
    case 'day':
      return v.day ? undefined : 'Choose a day for your visit.'
    case 'time':
      return v.time ? undefined : 'Choose a time of day.'
  }
}

const isField = (key: string): key is Field => (FIELDS as string[]).includes(key)

function Optional() {
  return <span className="field__optional"> (optional)</span>
}

function FieldError({ id, children }: { id: string; children?: ReactNode }) {
  if (!children) return null
  return (
    <p id={id} className="field__error">
      {children}
    </p>
  )
}

/**
 * The visit request. Validates when a field is left and on sending, never while
 * typing (except to clear an error already shown); keeps every answer if sending
 * fails; the submit button is never disabled.
 */
export function VisitForm() {
  const days = useMemo(() => upcomingDays(), [])
  const weekdays = useMemo(() => weekdayNames(), [])
  const { tier } = useVisitIntent()

  const [values, setValues] = useState<VisitRequest>(EMPTY)
  const [errors, setErrors] = useState<Errors>({})
  const [showSummary, setShowSummary] = useState(false)
  const [status, setStatus] = useState<Status>('editing')
  /** The request as it was sent (the form can be edited meanwhile), and its reference: null when no backend is configured. */
  const [sent, setSent] = useState<{ request: VisitRequest; reference: string | null }>()
  const [failure, setFailure] = useState('')

  const form = useRef<HTMLFormElement>(null)
  const summary = useRef<HTMLDivElement>(null)
  const done = useRef<HTMLHeadingElement>(null)
  const failed = useRef<HTMLParagraphElement>(null)
  const sending = useRef(false)

  // "Book a visit" under a membership tier arrives with that tier selected.
  useEffect(() => {
    if (tier) setValues((v) => ({ ...v, membership: tier }))
  }, [tier])

  // Unsent answers: ask before the tab is closed or reloaded.
  const dirty = status !== 'sent' && (values.name || values.email || values.phone || values.note || values.day) !== ''
  useEffect(() => {
    if (!dirty) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  const set = <K extends keyof VisitRequest>(key: K, value: VisitRequest[K]) => {
    const next = { ...values, [key]: value }
    setValues(next)
    // while typing, only clear (or correct) an error that is already on screen
    if (isField(key) && errors[key]) setErrors((e) => ({ ...e, [key]: check(key, next) }))
  }

  /** On leaving a field: check what was typed. An empty field waits for sending. */
  const leave = (field: Field) => {
    const typed = String(values[field]).trim() !== ''
    if (typed || errors[field]) setErrors((e) => ({ ...e, [field]: check(field, values) }))
  }

  const toggleInterest = (name: string) =>
    set('interests', values.interests.includes(name) ? values.interests.filter((n) => n !== name) : [...values.interests, name])

  const errorList = FIELDS.filter((f) => errors[f]).map((f) => [f, errors[f]!] as const)

  const jumpTo = (field: Field) => (e: MouseEvent<HTMLAnchorElement>) => {
    e.preventDefault()
    const root = form.current
    if (!root) return
    const target =
      field === 'day' || field === 'time'
        ? root.querySelector<HTMLInputElement>(`input[name="visit-${field}"]:checked`) ??
          root.querySelector<HTMLInputElement>(`input[name="visit-${field}"]:not(:disabled)`)
        : root.querySelector<HTMLElement>(`#visit-${field}`)
    target?.focus()
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (sending.current) return // a second click while sending does nothing

    const found: Errors = {}
    for (const f of FIELDS) {
      const message = check(f, values)
      if (message) found[f] = message
    }
    setErrors(found)
    if (Object.keys(found).length > 0) {
      setShowSummary(true)
      requestAnimationFrame(() => summary.current?.focus())
      return
    }

    setShowSummary(false)
    sending.current = true
    setStatus('sending')
    const request = {
      ...values,
      name: values.name.trim(),
      email: values.email.trim(),
      phone: values.phone.trim(),
      note: values.note.trim(),
    }
    const result = await submitVisit(request)
    sending.current = false

    if (result.kind !== 'failed') {
      setSent({ request, reference: result.kind === 'sent' ? result.reference : null })
      setStatus('sent')
      requestAnimationFrame(() => done.current?.focus())
      return
    }
    // The server checks more than we can here (does the phone number exist?): show its answers in place.
    const refused: Errors = {}
    for (const f of FIELDS) if (result.fields[f]) refused[f] = result.fields[f]
    if (Object.keys(refused).length > 0) {
      setErrors(refused)
      setShowSummary(true)
      setStatus('editing')
      requestAnimationFrame(() => summary.current?.focus())
      return
    }
    setFailure(result.message)
    setStatus('failed')
    requestAnimationFrame(() => failed.current?.focus())
  }

  const busy = status === 'sending'
  const slow = useSlow(busy)

  const chosenDay = days.find((d) => d.value === values.day)
  const sentDay = days.find((d) => d.value === sent?.request.day)
  const sentTime = visitTimes.find((t) => t.id === sent?.request.time)

  if (status === 'sent' && sent && sentDay && sentTime) {
    const demo = sent.reference === null
    const when = `${fullDate.format(sentDay.date)}, ${sentTime.phrase} (${sentTime.hours})`
    return (
      <div className="visit-panel visit-done">
        {demo && <p className="visit-done__tag">Preview</p>}
        <h3 ref={done} tabIndex={-1} className="title title--l visit-done__title">
          {demo ? 'Request not sent.' : 'Request sent.'}
        </h3>
        <p className="lead">
          {demo ? (
            <>
              On the live site, this asks for a visit on {when}, and we confirm by email to{' '}
              <strong>{sent.request.email}</strong> {club.replyTime}.
            </>
          ) : (
            <>
              We will confirm your visit on {when} by email to <strong>{sent.request.email}</strong> {club.replyTime}.
              Your reference is <strong>{sent.reference}</strong>.
            </>
          )}
        </p>
        {demo && (
          <p className="visit-done__demo">
            This preview is not connected to a booking inbox yet, so nothing left this page.
          </p>
        )}
        <button type="button" className="text-link visit-done__edit" onClick={() => setStatus('editing')}>
          {demo ? 'Change details' : 'Send another request'}
        </button>
      </div>
    )
  }

  const describe = (...ids: (string | false | undefined)[]) => ids.filter(Boolean).join(' ') || undefined

  return (
    <form
      ref={form}
      className="visit-panel visit-form"
      noValidate
      onSubmit={submit}
      onFocus={prepareForm}
      aria-labelledby="visit-form-title"
      aria-busy={busy}
    >
      {/* honeypot: people never see it, many bots fill it */}
      <div aria-hidden="true" style={{ position: 'absolute', left: '-9999px' }}>
        <label>
          Website
          <input tabIndex={-1} autoComplete="off" value={values.website} onChange={(e) => set('website', e.target.value)} />
        </label>
      </div>

      <div className="visit-form__head">
        {/* an invitation card's letterhead: the club's emblem over the title */}
        <p className="visit-form__crest meet-label">
          <BrandEmblem className="visit-form__emblem" />
          <span>Your first visit</span>
        </p>
        <h3 id="visit-form-title" className="title title--l">
          Book a visit
        </h3>
        <p className="visit-form__hint">Every field is needed unless it says optional.</p>
      </div>

      {showSummary && errorList.length > 0 && (
        <div ref={summary} className="form-summary" tabIndex={-1} role="alert" aria-labelledby="visit-summary-title">
          <p id="visit-summary-title" className="form-summary__title">
            {errorList.length === 1 ? 'One answer needs a look' : `${errorList.length} answers need a look`}
          </p>
          <ul>
            {errorList.map(([field, message]) => (
              <li key={field}>
                <a href={`#visit-${field}`} onClick={jumpTo(field)}>
                  {message}
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="field">
        <label className="field__label" htmlFor="visit-name">
          Name
        </label>
        <input
          id="visit-name"
          className="field__input"
          type="text"
          autoComplete="name"
          value={values.name}
          onChange={(e) => set('name', e.target.value)}
          onBlur={() => leave('name')}
          aria-invalid={!!errors.name}
          aria-describedby={describe(errors.name && 'visit-name-error')}
        />
        <FieldError id="visit-name-error">{errors.name}</FieldError>
      </div>

      <div className="field-row">
        <div className="field">
          <label className="field__label" htmlFor="visit-email">
            Email
          </label>
          <input
            id="visit-email"
            className="field__input"
            type="email"
            inputMode="email"
            autoComplete="email"
            spellCheck={false}
            value={values.email}
            onChange={(e) => set('email', e.target.value)}
            onBlur={() => leave('email')}
            aria-invalid={!!errors.email}
            aria-describedby={describe('visit-email-help', errors.email && 'visit-email-error')}
          />
          <p id="visit-email-help" className="field__help">
            Your confirmation comes here.
          </p>
          <FieldError id="visit-email-error">{errors.email}</FieldError>
        </div>

        <div className="field">
          <label className="field__label" htmlFor="visit-phone">
            Phone
            <Optional />
          </label>
          <input
            id="visit-phone"
            className="field__input"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            value={values.phone}
            onChange={(e) => set('phone', e.target.value)}
            onBlur={() => leave('phone')}
            aria-invalid={!!errors.phone}
            aria-describedby={describe('visit-phone-help', errors.phone && 'visit-phone-error')}
          />
          <p id="visit-phone-help" className="field__help">
            Only if you would like a text as well.
          </p>
          <FieldError id="visit-phone-error">{errors.phone}</FieldError>
        </div>
      </div>

      <fieldset
        id="visit-day"
        className="field"
        aria-invalid={!!errors.day}
        aria-describedby={describe('visit-day-help', errors.day && 'visit-day-error')}
      >
        <legend className="field__label">Day</legend>
        <p id="visit-day-help" className="field__help">
          The next two weeks. {club.visitHours} Sundays are for members.
        </p>
        <div className="days">
          {weekdays.map((w) => (
            <span key={w.long} className="days__head" aria-hidden="true">
              {w.short}
            </span>
          ))}
          {days.map((d, i) => (
            <label key={d.value} className="day" style={i === 0 ? { gridColumnStart: d.column } : undefined}>
              <input
                type="radio"
                name="visit-day"
                value={d.value}
                checked={values.day === d.value}
                disabled={!d.open}
                onChange={() => set('day', d.value)}
              />
              <span className="day__face" aria-hidden="true">
                <span className="day__n">{d.date.getDate()}</span>
                {d.showMonth && <span className="day__m">{shortMonth.format(d.date)}</span>}
              </span>
              <span className="sr-only">
                {fullDate.format(d.date)}
                {d.open ? '' : ', members only'}
              </span>
            </label>
          ))}
        </div>
        <p className="field__echo" aria-live="polite">
          {chosenDay ? fullDate.format(chosenDay.date) : ''}
        </p>
        <FieldError id="visit-day-error">{errors.day}</FieldError>
      </fieldset>

      <fieldset
        id="visit-time"
        className="field"
        aria-invalid={!!errors.time}
        aria-describedby={describe(errors.time && 'visit-time-error')}
      >
        <legend className="field__label">Time of day</legend>
        <div className="chips chips--times">
          {visitTimes.map((t) => (
            <label key={t.id} className="chip">
              <input
                type="radio"
                name="visit-time"
                value={t.id}
                checked={values.time === t.id}
                onChange={() => set('time', t.id)}
              />
              <span className="chip__face">
                <span className="chip__label">{t.label}</span>
                <span className="chip__meta">{t.hours}</span>
              </span>
            </label>
          ))}
        </div>
        <FieldError id="visit-time-error">{errors.time}</FieldError>
      </fieldset>

      <fieldset className="field">
        <legend className="field__label">
          What would you like to train?
          <Optional />
        </legend>
        <div className="chips">
          {disciplines.map((d) => (
            <label key={d.id} className="chip chip--check">
              <input
                type="checkbox"
                name="visit-interests"
                value={d.name}
                checked={values.interests.includes(d.name)}
                onChange={() => toggleInterest(d.name)}
              />
              <span className="chip__face">
                <span className="chip__label">{d.name}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className="field">
        <label className="field__label" htmlFor="visit-membership">
          Membership you are considering
          <Optional />
        </label>
        <div className="field__select">
          <select
            id="visit-membership"
            className="field__input"
            value={values.membership}
            onChange={(e) => set('membership', e.target.value as VisitRequest['membership'])}
          >
            <option value="">Not sure yet</option>
            {tiers.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="field">
        <label className="field__label" htmlFor="visit-note">
          Anything we should know?
          <Optional />
        </label>
        <textarea
          id="visit-note"
          className="field__input field__input--area"
          rows={4}
          maxLength={NOTE_MAX}
          value={values.note}
          onChange={(e) => set('note', e.target.value)}
          aria-describedby="visit-note-help"
        />
        <p id="visit-note-help" className="field__help field__help--split">
          <span>An injury, a goal, a guest, or a better time.</span>
          <span className="field__count">
            {values.note.length} of {NOTE_MAX} characters
          </span>
        </p>
      </div>

      {status === 'failed' && (
        <p ref={failed} tabIndex={-1} className="form-failed" role="alert">
          Your request could not be sent. {failure} Your answers are still here. You can also write to{' '}
          <a href={`mailto:${club.email}`}>{club.email}</a>.
        </p>
      )}

      <div className="visit-form__send">
        <button type="submit" className="btn-solid" aria-disabled={busy}>
          <span>{busy ? 'Sending request…' : 'Send request'}</span>
          <Arrow />
        </button>
        <p className="field__help">We use these details only to arrange your visit.</p>
      </div>

      <p className={slow ? 'field__help' : 'sr-only'} role="status">
        {slow ? 'Our server is waking up. This can take up to a minute. Please keep this page open.' : busy ? 'Sending your request.' : ''}
      </p>
    </form>
  )
}
