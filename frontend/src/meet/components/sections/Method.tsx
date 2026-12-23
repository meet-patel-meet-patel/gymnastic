import { useEffect, useRef, useState } from 'react'
import { method } from '@/content/club'
import { Shot } from '@/components/ui/Shot'
import { Kicker } from '../ui/Kicker'
import { useReveal } from './useReveal'
import './method.css'

/**
 * N° 04 — Method. The coaching itself: Assess, Build, Coach, Progress. On wide
 * screens one photograph holds still and changes with the step being read; on
 * narrow screens every step carries its own.
 */
export function Method() {
  const [active, setActive] = useState(0)
  const steps = useRef<Array<HTMLLIElement | null>>([])
  const head = useRef<HTMLElement>(null)
  const reveal = useReveal(head)

  useEffect(() => {
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) if (e.isIntersecting) setActive(Number((e.target as HTMLElement).dataset.i))
      },
      { rootMargin: '-45% 0px -45% 0px' },
    )
    for (const el of steps.current) if (el) io.observe(el)
    return () => io.disconnect()
  }, [])

  return (
    <section id="method" className="section method" aria-labelledby="method-title">
      <header ref={head} className="chapter-head" data-reveal={reveal}>
        <Kicker n="04">Method</Kicker>
        <h2 id="method-title" className="title title--xl">
          <span>A method,</span>
          <em>not a motivation.</em>
        </h2>
        <p className="lead chapter-head__intro">
          Motivation fades by February. A plan built around you, and a coach at every session, is what makes the change
          stick.
        </p>
      </header>

      <div className="method__body">
        {/* wide screens: the held photograph, one frame per step, crossfading */}
        <div className="method__stage" aria-hidden="true">
          <div className="method__frame">
            {method.map((m, i) => (
              <div key={m.shot} className="method__still" data-on={i === active}>
                <Shot id={m.shot} sizes="(min-width: 1024px) 45vw, 100vw" className="absolute inset-0" reveal={false} />
              </div>
            ))}
            <div className="meet-grain" />
          </div>
          <p className="method__caption meet-label">
            <b>{method[active]?.numeral}</b> {method[active]?.title}
          </p>
        </div>

        <ol className="method__steps">
          {method.map((m, i) => (
            <li
              key={m.numeral}
              ref={(el) => {
                steps.current[i] = el
              }}
              data-i={i}
              data-on={i === active}
              className="method__step"
            >
              <Shot id={m.shot} sizes="100vw" className="method__inline" parallax={0.06} />
              <h3 className="method__name">
                <span className="discipline__num" aria-hidden="true">
                  {m.numeral}
                </span>
                <span className="title title--l">{m.title}</span>
              </h3>
              <p className="lead">{m.line}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}
