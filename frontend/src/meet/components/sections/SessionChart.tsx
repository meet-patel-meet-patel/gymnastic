import type { CSSProperties } from 'react'
import type { SessionShape } from '../../content/site'

const pct = (n: number) => `${+n.toFixed(3)}%`

/**
 * The shape of a typical session, drawn to time: x is minutes, height is load,
 * effort or temperature. Plain HTML boxes positioned in percent, so the drawing
 * fills any width and its labels stay at text size. The drawing is decorative;
 * the caption says the same thing in words.
 */
export function SessionChart({ shape }: { shape: SessionShape }) {
  const { minutes, tickEvery, domain, baseline, reference, blocks, spans, notes = [], axisLabel, summary } = shape
  const [lo, hi] = domain
  const x = (m: number) => (m / minutes) * 100
  const y = (v: number) => ((v - lo) / (hi - lo)) * 100
  const ticks = Array.from({ length: Math.floor(minutes / tickEvery) + 1 }, (_, i) => i * tickEvery)
  const base = y(baseline)
  const last = ticks.length - 1
  /** On a phone, a long axis keeps every other label (and always the last). */
  const minor = (i: number) => ticks.length > 7 && i !== last && (i % 2 === 1 || (i === last - 1 && last % 2 === 1))

  return (
    <figure className="session">
      <div className="session__drawing" aria-hidden="true">
        <p className="session__axis">{axisLabel}</p>

        <div className="session__spans">
          {spans.map((s) => (
            <span
              key={s.label}
              className="session__span"
              data-align={s.align ?? 'start'}
              style={{ left: pct(x(s.from)), width: pct(x(s.to) - x(s.from)) }}
            >
              <span className="session__span-label">
                <span className="session__span-full">{s.label}</span>
                <span className="session__span-short">{s.short ?? s.label}</span>
              </span>
            </span>
          ))}
        </div>

        <div className="session__plot" style={{ '--base': pct(base) } as CSSProperties}>
          <span
            className="session__ref"
            data-baseline={reference.value === baseline}
            style={{ bottom: pct(y(reference.value)) }}
          >
            <span className="session__span-full">{reference.label}</span>
            <span className="session__span-short">{reference.short ?? reference.label}</span>
          </span>

          {blocks.map((b, i) => {
            const top = Math.max(y(b.value), base)
            const bottom = Math.min(y(b.value), base)
            return (
              <span
                key={i}
                className={`session__block session__block--${b.tone}`}
                data-below={b.value < baseline}
                style={{
                  left: pct(x(b.from)),
                  width: pct(x(b.to) - x(b.from)),
                  bottom: pct(bottom),
                  height: pct(top - bottom),
                }}
              />
            )
          })}

          {notes.map((n) => (
            <span key={n.label} className="session__note" style={{ left: pct(x(n.at)), bottom: pct(y(n.value)) }}>
              {n.label}
            </span>
          ))}
        </div>

        <div className="session__ticks">
          {ticks.map((t, i) => (
            <span
              key={t}
              data-edge={i === 0 ? 'start' : i === last ? 'end' : undefined}
              data-minor={minor(i) || undefined}
              style={{ left: pct(x(t)) }}
            >
              {i === last ? `${t} min` : t}
            </span>
          ))}
        </div>
      </div>
      <figcaption className="session__caption">{summary}</figcaption>
    </figure>
  )
}
