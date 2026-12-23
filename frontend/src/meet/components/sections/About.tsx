import { useRef } from 'react'
import { Shot } from '@/components/ui/Shot'
import { promises } from '../../content/site'
import { Kicker } from '../ui/Kicker'
import { useReveal } from './useReveal'
import './about.css'

/** N° 02 — The club. The first section after the hero; it carries the hand-off. */
export function About() {
  const head = useRef<HTMLDivElement>(null)
  const reveal = useReveal(head)

  return (
    <section id="about" className="section about" aria-labelledby="about-title">
      <div ref={head} className="about__head" data-reveal={reveal}>
        <Kicker n="02">The club</Kicker>
        <h2 id="about-title" className="title title--xl about__title">
          <span>Built for people who</span>
          <em>train like it matters.</em>
        </h2>
      </div>

      {/* the floor itself, wide and slow: the first photograph after the hero */}
      <figure className="meet-photo about__floor">
        <Shot id="house" sizes="100vw" className="about__floor-frame" parallax={0.12} />
        <figcaption>
          <b>N° 02</b> The floor — racks, platforms and room to work
        </figcaption>
      </figure>

      <div className="about__body meet-grid">
        <div className="about__lead">
          <p className="lead">
            MEET is a private performance club: a small floor, a few coaches, and members who come to work. It is what a
            gym becomes when every session has a purpose.
          </p>
          <Shot id="j-review" sizes="(min-width: 1024px) 34vw, 100vw" className="about__coach" parallax={0.06} />
        </div>

        <ul className="about__promises">
          {promises.map(({ title, text }) => (
            <li className="about__promise" key={title}>
              <h3 className="title title--m">{title}</h3>
              <p className="body">{text}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}
