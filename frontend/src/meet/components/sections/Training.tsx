import { useRef, type CSSProperties } from 'react'
import type { ShotId } from '@/content/shots'
import { Shot } from '@/components/ui/Shot'
import { disciplines } from '../../content/site'
import { Kicker } from '../ui/Kicker'
import { SessionChart } from './SessionChart'
import { useReveal } from './useReveal'
import './training.css'

/** Each discipline's floor: the work itself, graded like the rest of the club's photography. */
const FLOOR: Record<string, ShotId> = {
  strength: 'svc-strength',
  conditioning: 'w-thu',
  recovery: 'w-sun',
}

const photo = (name: string, ext: 'avif' | 'webp') => `${import.meta.env.BASE_URL}sections/training-${name}.${ext}`

/** Where each detail crop is centred when a narrow screen crops it to 4:3. */
const FOCUS: Record<string, string> = {
  strength: '50% 38%',
  conditioning: '40% 52%',
  recovery: '50% 30%',
}

/**
 * N° 03 — Training. The hero's three disciplines, in the hero's order, each with
 * a detail of the same athlete and the shape of a typical session.
 */
export function Training() {
  const head = useRef<HTMLElement>(null)
  const reveal = useReveal(head)

  return (
    <section id="training" className="section training" aria-labelledby="training-title">
      <header ref={head} className="chapter-head" data-reveal={reveal}>
        <Kicker n="03">Training</Kicker>
        <h2 id="training-title" className="title title--xl">
          <span>Three disciplines.</span>
          <em>One programme.</em>
        </h2>
        <p className="lead chapter-head__intro">
          Strength, conditioning and recovery are coached as one plan. Your coach weights them to what you are training
          for, and moves the balance as you progress.
        </p>
      </header>

      <ol className="disciplines">
        {disciplines.map((d, i) => (
          <li
            key={d.id}
            id={`training-${d.id}`}
            className="discipline"
            data-side={i % 2 ? 'end' : 'start'}
            aria-labelledby={`training-${d.id}-name`}
          >
            <figure className="discipline__photo" style={{ '--focus': FOCUS[d.id] } as CSSProperties}>
              {FLOOR[d.id] && (
                <Shot id={FLOOR[d.id]!} sizes="(min-width: 768px) 40vw, 100vw" className="absolute inset-0" parallax={0.08} />
              )}
              {/* the athlete's detail, from the hero, laid over the floor like a contact print */}
              <picture className="discipline__detail">
                <source type="image/avif" srcSet={photo(d.photo.name, 'avif')} />
                <img
                  src={photo(d.photo.name, 'webp')}
                  width={720}
                  height={960}
                  alt={d.photo.alt}
                  loading="lazy"
                  decoding="async"
                />
              </picture>
            </figure>

            <div className="discipline__body">
              <h3 id={`training-${d.id}-name`} className="discipline__name">
                <span className="discipline__num" aria-hidden="true">
                  0{i + 1}
                </span>
                <span className="title title--l">{d.name}</span>
              </h3>
              <p className="lead">{d.text}</p>
              <dl className="discipline__facts">
                {d.facts.map(([term, value]) => (
                  <div key={term}>
                    <dt className="meet-label">{term}</dt>
                    <dd>{value}</dd>
                  </div>
                ))}
              </dl>
            </div>

            <div className="discipline__chart">
              <SessionChart shape={d.session} />
            </div>
          </li>
        ))}
      </ol>
    </section>
  )
}
