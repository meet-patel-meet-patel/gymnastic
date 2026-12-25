import { useEffect, useRef } from 'react';
import { houseRules } from '../../content/club';
import { onFrame } from '../../lib/scroll';
import './rules.css';

/** House rules. The one you are reading is lit. */
export function Rules() {
  const list = useRef<HTMLUListElement>(null);
  useEffect(
    () =>
      onFrame(() => {
        for (const el of list.current?.children ?? []) {
          const r = el.getBoundingClientRect();
          const far = Math.abs(r.top + r.height / 2 - innerHeight * 0.52) / innerHeight;
          (el as HTMLElement).style.setProperty('--on', Math.max(0, Math.min(1, 1.35 - far * 5)).toFixed(3));
        }
      }),
    [],
  );
  return (
    <section className="section solid rules" aria-labelledby="rules-title">
      <div className="wrap"><h2 id="rules-title" className="s-4 quiet">Five things we ask of every member</h2></div>
      <ul ref={list} className="rules-list">
        {houseRules.map(({ rule, text }) => (
          <li key={rule} className="wrap">
            <p className="display rules-rule">{rule}</p>
            <p className="rules-text">{text}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
