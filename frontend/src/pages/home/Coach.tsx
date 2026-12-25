import { useEffect, useRef, type CSSProperties } from 'react';
import { TextLink } from '../../components/Button';
import { Photo } from '../../components/Photo';
import { method, promise } from '../../content/coaching';
import { Depth } from '../../lib/depth';
import { clamp } from '../../lib/media';
import { onFrame } from '../../lib/scroll';
import './coach.css';

/** What you pay for: one person who tests you, plans, stands next to you and tests you again. */
export function Coach() {
  const steps = useRef<HTMLOListElement>(null);
  useEffect(
    () =>
      onFrame(() => {
        const el = steps.current;
        if (!el) return;
        const r = el.getBoundingClientRect();
        const vh = window.innerHeight;
        el.style.setProperty('--p', clamp((vh * 0.86 - r.top) / (Math.max(r.height, 1) + vh * 0.34)).toFixed(4));
      }),
    [],
  );
  return (
    <section className="coach solid" aria-labelledby="h-coach">
      <div className="coach-top">
        <div className="coach-photo">
          <Depth z={-0.16} className="coach-move"><Photo id="notebook" sizes="(min-width: 820px) 130vw, 240vw" ratio="auto" focus="78% 60%" drift={0} /></Depth>
        </div>
        <div className="wrap coach-words">
          <h2 id="h-coach" className="display s-1">
            <span>One coach.</span> <span>Twelve weeks.</span> <span>Written down.</span>
          </h2>
          <p className="lead">{promise.lead}</p>
          <TextLink to="/coaching">See how coaching works</TextLink>
        </div>
      </div>
      <ol ref={steps} className="wrap coach-steps plain">
        {method.map((m, i) => (
          <li key={m.title} style={{ '--i': i } as CSSProperties}>
            <h3 className="display s-3">{m.title}</h3>
            <p className="coach-when">{m.when}</p>
            <p className="quiet">{m.text}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}
