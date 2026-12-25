import { useRef, type CSSProperties } from 'react';
import type { Discipline, Session as Data } from '../../content/training';
import { Pinned } from '../../lib/depth';
import './session.css';

/**
 * From scroll to minutes. The drawing stays true to the clock, but every part of a
 * session gets a fair share of the scrolling, so that two minutes in cold water can
 * still be read. `even`: 0 = by the clock only, 1 = the same share for every part.
 */
export function clockOf({ minutes, phases }: Data, even = 0.6, lead = 0.05, tail = 0.12) {
  const stops = [{ p: lead, t: 0 }];
  for (const f of phases) {
    const share = ((f.to - f.from) / minutes) * (1 - even) + even / phases.length;
    stops.push({ p: stops[stops.length - 1].p + share * (1 - lead - tail), t: f.to });
  }
  return (p: number) => {
    if (p <= lead) return 0;
    for (let i = 1; i < stops.length; i++) {
      const [a, b] = [stops[i - 1], stops[i]];
      if (p < b.p) return a.t + ((b.t - a.t) * (p - a.p)) / (b.p - a.p);
    }
    return minutes;
  };
}

/** A whole session as slabs of lit stone: each one is a set, a round or a stay, and its height is the load. */
export function Session({ d, title, note }: { d: Discipline; title: string; note: string }) {
  const s = d.session;
  const clock = useRef<HTMLElement>(null);
  const at = clockOf(s);
  const slabs = (
    <>
      {s.blocks.map((b) => (
        <i
          key={b.from}
          data-tone={b.tone}
          style={{ '--from': b.from, left: `${(b.from / s.minutes) * 100}%`, width: `${((b.to - b.from) / s.minutes) * 100}%`, height: `${Math.max(3, (b.value / s.max) * 100)}%` } as CSSProperties}
        >
          <b style={{ backgroundPosition: `${(b.from / s.minutes) * 100}% 60%` }} />
        </i>
      ))}
    </>
  );
  return (
    <Pinned
      length={3.6}
      rest={0.999}
      className={`session session-${d.id}`}
      sceneClassName="session-view"
      aria-labelledby="session-title"
      onProgress={(p, el) => {
        const m = at(p);
        el.style.setProperty('--minute', m.toFixed(2));
        if (clock.current) clock.current.textContent = String(Math.round(m));
      }}
    >
      <div className="wrap session-head">
        <h2 id="session-title" className="display s-2">{title}</h2>
        <p className="session-clock num" aria-hidden="true"><b ref={clock}>0</b> min</p>
      </div>
      <p className="sr-only">{s.summary}</p>
      <div className="session-plot" aria-hidden="true">
        <div className="session-slabs">{slabs}</div>
        <div className="session-slabs session-wet">{slabs}</div>
      </div>
      <div className="wrap session-foot">
        <ol className="session-phases">
          {s.phases.map((f) => (
            <li key={f.label} style={{ '--from': f.from, '--to': f.to } as CSSProperties}>
              <h3 className="display session-name">{f.label}</h3>
              <p className="session-when num">Minutes {f.from} to {f.to}</p>
              <p className="quiet">{f.text}</p>
            </li>
          ))}
        </ol>
        <p className="small quiet session-note">{note}</p>
      </div>
    </Pinned>
  );
}
