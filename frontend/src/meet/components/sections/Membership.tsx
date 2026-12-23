import { useRef } from 'react'
import { tierRows, tiers } from '../../content/site'
import { Arrow, Kicker } from '../ui/Kicker'
import { useReveal } from './useReveal'
import { useVisitIntent } from './visitIntent'
import './membership.css'

/** Coached sessions a week, drawn as dots against a full week of three. */
function Dots({ n }: { n: number }) {
  return (
    <span className="tier__dots" aria-hidden="true">
      {[0, 1, 2].map((i) => (
        <i key={i} data-on={i < n} />
      ))}
    </span>
  )
}

/**
 * N° 05 — Membership, set like a printed card: three tiers whose rows line up
 * across, so each line compares directly. The featured tier is set in ink.
 */
export function Membership() {
  const { chooseTier } = useVisitIntent()
  const head = useRef<HTMLElement>(null)
  const reveal = useReveal(head)

  return (
    <section id="membership" className="section membership" aria-labelledby="membership-title">
      <header ref={head} className="chapter-head" data-reveal={reveal}>
        <Kicker n="05">Membership</Kicker>
        <h2 id="membership-title" className="title title--xl">
          <span>One club.</span>
          <em>Three ways in.</em>
        </h2>
        <p className="lead chapter-head__intro">
          Every membership includes a written programme, a coach who knows it and an assessment every twelve weeks.
          Rates are shared in person at your visit.
        </p>
      </header>

      <ul className="tiers">
        {tiers.map((t) => (
          <li key={t.id} className="tier" data-featured={Boolean(t.featured)} aria-labelledby={`tier-${t.id}`}>
            {t.featured && <p className="tier__flag">{t.featured}</p>}
            <h3 id={`tier-${t.id}`} className="title title--l tier__name">
              {t.name}
            </h3>
            <p className="tier__line">
              {t.line}
              {t.price && <span className="tier__price">{t.price}</span>}
            </p>
            <dl className="tier__rows">
              {tierRows.map((row) => (
                <div className="tier__row" key={row}>
                  <dt className="meet-label">{row}</dt>
                  <dd>
                    {row === 'Coaching' && <Dots n={t.sessions} />}
                    {t.rows[row]}
                  </dd>
                </div>
              ))}
            </dl>
            <a className="btn-line btn-line--ink tier__cta" href="#visit" onClick={() => chooseTier(t.id)}>
              <span>
                Book a visit<span className="sr-only"> about {t.name} membership</span>
              </span>
              <Arrow />
            </a>
          </li>
        ))}
      </ul>
    </section>
  )
}
