import { useEffect, useRef, type CSSProperties } from 'react';
import { Button } from '../../components/Button';
import { joinSteps } from '../../content/coaching';
import { clamp } from '../../lib/media';
import { onFrame } from '../../lib/scroll';
import './join.css';

/** From the first click to the first twelve weeks, along one line of light. */
export function Join() {
  const list = useRef<HTMLOListElement>(null);
  useEffect(
    () =>
      onFrame(() => {
        const el = list.current;
        if (!el) return;
        const r = el.getBoundingClientRect();
        el.style.setProperty('--p', clamp((innerHeight * 0.62 - r.top) / r.height).toFixed(4));
      }),
    [],
  );
  return (
    <section id="join" className="solid join" aria-labelledby="join-title">
      <div className="wrap join-grid">
        <div className="join-side">
          <h2 id="join-title" className="display s-1">How joining works</h2>
          <Button to="/visit">Book a visit</Button>
        </div>
        <ol ref={list} className="join-steps">
          {joinSteps.map((s, i) => (
            <li key={s.title} style={{ '--i': i, '--n': joinSteps.length } as CSSProperties}>
              <h3 className="display join-name">{s.title}</h3>
              <p className="join-when">{s.when}</p>
              <p className="quiet">{s.text}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
