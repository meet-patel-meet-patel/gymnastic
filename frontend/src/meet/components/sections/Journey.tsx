import { useRef, type CSSProperties } from 'react'
import type { ShotId } from '@/content/shots'
import { Shot } from '@/components/ui/Shot'
import { cycleWeeks, joinSteps } from '../../content/site'
import { Arrow, Kicker } from '../ui/Kicker'
import { useReveal } from './useReveal'
import './journey.css'

/** One photograph per station, in route order: the talk, the floor, the plan, the assessment, the first cycle. */
const STATION_SHOTS: readonly ShotId[] = ['j-consult', 'house-2', 'j-plan', 'j-assess', 'j-coached']

/**
 * N° 06 — How to join: the route from this page to a first training cycle. One
 * line through five stations; the visitor stands on the first one. The last
 * station is a twelve-week band with its check-ins marked.
 */
export function Journey() {
  const last = joinSteps.length - 1
  const head = useRef<HTMLElement>(null)
  const reveal = useReveal(head)

  return (
    <section id="join" className="section journey" aria-labelledby="join-title">
      <header ref={head} className="journey__head" data-reveal={reveal}>
        <Kicker n="06" className="journey__kicker">
          Joining
        </Kicker>
        <h2 id="join-title" className="title title--xl">
          <span>How to join.</span>
          <em>Five steps in.</em>
        </h2>
        <p className="lead">
          Five steps from this page to your first training cycle. The first takes two minutes; the rest are planned with
          you.
        </p>
      </header>

      <ol className="journey__route">
        {joinSteps.map((step, i) => (
          <li
            key={step.title}
            className="journey__step"
            data-first={i === 0}
            data-last={i === last}
            aria-current={i === 0 ? 'step' : undefined}
          >
            <span className="journey__dot" aria-hidden="true" />
            {i === 0 && <span className="journey__here">You are here</span>}

            {i === last && (
              <span className="journey__cycle" aria-hidden="true">
                {cycleWeeks.checkIns.map((w) => (
                  <span
                    key={w}
                    className="journey__check"
                    style={{ '--at': `${(w / cycleWeeks.length) * 100}%` } as CSSProperties}
                  >
                    Week {w}
                  </span>
                ))}
                <span className="journey__review">Week {cycleWeeks.length}</span>
              </span>
            )}

            <span className="journey__num" aria-hidden="true">
              0{i + 1}
            </span>
            <h3 className="title title--m journey__title">{step.title}</h3>
            <p className="meet-label journey__when">{step.when}</p>
            <p className="body journey__text">{step.text}</p>

            {i === 0 && (
              <a className="btn-line journey__cta" href="#visit">
                <span>Book a visit</span>
                <Arrow />
              </a>
            )}

            {STATION_SHOTS[i] && (
              <Shot id={STATION_SHOTS[i]} sizes="(min-width: 1100px) 20vw, (min-width: 600px) 38rem, 100vw" className="journey__shot" />
            )}
          </li>
        ))}
      </ol>
    </section>
  )
}
