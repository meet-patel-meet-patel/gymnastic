import { useRef } from 'react'
import { club, questions, visitFacts } from '../../content/site'
import { Kicker } from '../ui/Kicker'
import { useReveal } from './useReveal'
import { VisitForm } from './VisitForm'
import './contact.css'

const plate = (name: string) => `${import.meta.env.BASE_URL}hero/${name}`

/**
 * N° 07 — Contact. The visit form over the hero's gym plate (the page ends where it
 * began), then where to find the club, its hours, and questions before a visit.
 */
export function Contact() {
  const head = useRef<HTMLElement>(null)
  const reveal = useReveal(head)

  return (
    <section id="contact" className="contact" aria-labelledby="contact-title">
      <div className="contact__visit">
        {/* The hero's plate, pinned while the form scrolls past it. Already cached from the hero. */}
        <div className="contact__plate" aria-hidden="true">
          <div className="contact__plate-pin">
            <picture>
              <source media="(max-aspect-ratio: 23/25)" type="image/avif" srcSet={plate('meet-plate-portrait.avif')} />
              <source media="(max-aspect-ratio: 23/25)" type="image/webp" srcSet={plate('meet-plate-portrait.webp')} />
              <source type="image/avif" srcSet={plate('meet-plate-1920.avif')} />
              <img src={plate('meet-plate-1920.webp')} alt="" width={1920} height={1080} loading="lazy" decoding="async" />
            </picture>
          </div>
        </div>
        <div className="meet-grain" aria-hidden="true" />

        <div className="contact__layout">
          <header ref={head} className="contact__head" data-reveal={reveal}>
            <Kicker n="07">Contact</Kicker>
            <h2 id="contact-title" className="title title--xl">
              <span>Come and</span>
              <em>meet us.</em>
            </h2>
            <p className="lead">
              A coach greets you at the door, walks you round the club and answers whatever you came to ask. Tell us
              when suits you.
            </p>
            <dl className="contact__facts">
              {visitFacts.map(([term, value]) => (
                <div key={term}>
                  <dt className="meet-label">{term}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
          </header>

          <div id="visit" className="contact__form">
            <VisitForm />
          </div>
        </div>
      </div>

      <div className="contact__info">
        <div className="contact__find">
          <h3 className="title title--l contact__find-title">Find us.</h3>

          <div className="contact__block">
            <h4 className="meet-label">Address</h4>
            <address className="contact__address">
              {club.address.map((line) => (
                <span key={line}>{line}</span>
              ))}
            </address>
            {club.mapUrl && (
              <a className="text-link" href={club.mapUrl} target="_blank" rel="noreferrer">
                Get directions<span className="sr-only"> (opens a map)</span>
              </a>
            )}
          </div>

          <div className="contact__block">
            <h4 className="meet-label">Hours</h4>
            <dl className="hours">
              {club.hours.map((h) => (
                <div key={h.days} className="hours__row">
                  <dt>
                    {h.days}
                    {h.note && <span className="hours__note">{h.note}</span>}
                  </dt>
                  <dd>{h.time}</dd>
                </div>
              ))}
            </dl>
          </div>

          <div className="contact__block">
            <h4 className="meet-label">Write or call</h4>
            <a className="contact__email" href={`mailto:${club.email}`}>
              {club.email}
            </a>
            {club.phone && (
              <a className="contact__email" href={`tel:${club.phone.replace(/\s/g, '')}`}>
                {club.phone}
              </a>
            )}
            <p className="body">{club.visitHours}</p>
          </div>
        </div>

        <div className="faq">
          <h3 className="title title--l faq__title">Before you visit.</h3>
          <div className="faq__list">
            {questions.map(({ q, a }) => (
              <details key={q} className="faq__item">
                <summary>
                  <span>{q}</span>
                  <span className="faq__icon" aria-hidden="true" />
                </summary>
                <p className="body">{a}</p>
              </details>
            ))}
          </div>
        </div>
      </div>
    </section>
  )
}
