import { useEffect, useRef, type CSSProperties, type ReactNode, type RefObject } from 'react';
import { Button } from '../../components/Button';
import { Go } from '../../lib/door';
import { clamp, cx } from '../../lib/media';
import { onFrame, showElement, useLenis } from '../../lib/scroll';
import { tiers } from '../../content/membership';
import { discipline, type DisciplineId } from '../../content/training';
import type { Frame } from '../../stage/engine';
import { useStage, useZone } from '../../stage/Stage';
import { Still } from '../../stage/Still';
import { Opening, useOpening } from './Opening';
import { doorway, PARTS, view, type PartId } from './scene';
import './walk.css';

/**
 * The home page is one shot: from the street through the bronze doors and on through
 * every room of the club. The scroll moves the camera; each part below is as many
 * screens long as its room takes, and holds the words for it.
 */
export function Walk() {
  const { stage, state } = useStage();
  const walk = useRef<HTMLDivElement>(null);
  const refs = useRef<Array<HTMLElement | null>>([]);
  const bar = useRef<HTMLElement>(null);
  const opening = useOpening(stage);
  const lenis = useLenis();
  const gates = useRef<Array<HTMLButtonElement | null>>([]);
  /** Somebody points at the doors: they give way a little. */
  const reach = useRef({ to: 0, at: 0 });

  // the words, and the line that shows where you are
  useEffect(
    () =>
      onFrame(() => {
        const el = walk.current;
        if (!el) return;
        const vh = window.innerHeight;
        const r = el.getBoundingClientRect();
        el.setAttribute('data-in', String(r.top < vh * -0.12 && r.bottom > vh * 0.7));
        if (r.bottom < -vh) return;
        let here = 0;
        refs.current.forEach((part, i) => {
          if (!part) return;
          const q = part.getBoundingClientRect();
          const p = -q.top / q.height;
          if (q.top <= vh * 0.2) here = i;
          part.style.setProperty('--p', Math.min(1.2, Math.max(-0.5, p)).toFixed(4));
          (bar.current?.children[i] as HTMLElement | undefined)?.style.setProperty('--f', clamp(p).toFixed(3));
        });
        [...(bar.current?.children ?? [])].forEach((a, i) => a.toggleAttribute('data-here', i === here));
      }),
    [],
  );
  // the picture behind them
  const draw = (f: Frame) => {
    let part = 0;
    let p = 0;
    refs.current.forEach((el, i) => {
      const r = el?.getBoundingClientRect();
      if (r && (i === 0 || r.top <= 0)) [part, p] = [i, -r.top / r.height];
    });
    const hand = reach.current;
    hand.at += (hand.to - hand.at) * (1 - Math.exp(-f.dt * 4.5));
    const v = view(f, { part, p, time: f.time, intro: opening.clock.tick(f, window.scrollY), reach: hand.at });
    gates.current.forEach((el, i) => {
      if (!el) return;
      const on = i === part && (i === 0 ? p > 0.3 && p < 0.72 : p > 0.2 && p < 0.92);
      if (on) {
        const d = doorway(f, v);
        el.style.transform = `translate(${d.x.toFixed(1)}px, ${d.y.toFixed(1)}px) scale(${(d.w / 100).toFixed(4)}, ${(d.h / 100).toFixed(4)})`;
      }
      if (el.dataset.on !== String(on)) {
        el.dataset.on = String(on);
        if (!on) hand.to = 0;
      }
    });
    return v;
  };
  useZone(walk, draw);

  const walkOn = (i: number) => {
    const el = refs.current[i + 1];
    if (el) showElement(lenis.current, el, { offset: 0, seconds: 3.2 });
  };
  const part = (i: number, children: ReactNode, className = '') => (
    <section
      key={PARTS[i].id}
      id={PARTS[i].id}
      ref={(el) => void (refs.current[i] = el)}
      className={cx('part', `part-${PARTS[i].id}`, className)}
      style={{ '--screens': PARTS[i].screens } as CSSProperties}
      aria-labelledby={`h-${PARTS[i].id}`}
    >
      <div className="part-view">
        {state === 'off' && <Still name={i ? PARTS[i].room : 'still'} />}
        {i < PARTS.length - 1 && (
          <button
            ref={(el) => void (gates.current[i] = el)}
            type="button"
            className="gate"
            tabIndex={-1}
            data-say="Open"
            aria-label={`Open the door: ${LABELS[PARTS[i + 1].id]}`}
            onClick={() => walkOn(i)}
            onPointerEnter={(e) => e.pointerType === 'mouse' && (reach.current.to = 1)}
            onPointerLeave={() => (reach.current.to = 0)}
          />
        )}
        {children}
      </div>
    </section>
  );

  return (
    <div ref={walk} className="walk" data-stage={state} data-open={opening.done}>
      {state === 'on' && <Opening progress={opening.progress} done={opening.lit} />}
      {state === 'on' && <Path bar={bar} />}
      {part(0, <Street />)}
      {part(1, <RoomWords id="strength" />)}
      {part(2, <RoomWords id="conditioning" />)}
      {part(3, <RoomWords id="recovery" />)}
      {part(4, <Lounge />)}
    </div>
  );
}

function Street() {
  const lenis = useLenis();
  const enter = () => {
    const el = document.getElementById('strength');
    if (el) showElement(lenis.current, el, { offset: 0, seconds: 3.4 });
  };
  return (
    <div className="street">
      <h1 id="h-door" className="sr-only">MEET, a private club for strength, conditioning and recovery</h1>
      <p className="display street-line">Strength, conditioning and recovery. Behind one door.</p>
      <div className="street-actions">
        <Button onClick={enter} kind="line">Walk in</Button>
        <Button to="/visit">Book a visit</Button>
      </div>
    </div>
  );
}

function RoomWords({ id }: { id: DisciplineId }) {
  const d = discipline(id);
  return (
    <div className="room-words">
      <h2 id={`h-${id}`} className="sr-only">{d.name}</h2>
      <p className="display s-3">{d.line}</p>
      <dl className="room-facts">
        {d.facts.slice(0, 2).map(([label, value]) => (
          <div key={label}>
            <dt className="small quiet">{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <Go to={`/training/${id}`} className="more">{`See ${d.name.toLowerCase()}`}</Go>
    </div>
  );
}

function Lounge() {
  return (
    <div className="lounge">
      <h2 id="h-lounge" className="display s-2">Take a seat. Choose how you train.</h2>
      <ul className="lounge-list">
        {tiers.map((t) => (
          <li key={t.id}>
            <Go to={`/membership#${t.id}`} className="tier">
              <span className="display strong tier-name">{t.name}</span>
              <span className="tier-line">{t.line}</span>
              <span className="tier-row">{t.rows.Coaching}. {t.rows['Recovery rooms'] === 'Twice a week' ? 'Recovery rooms twice a week.' : 'Recovery rooms without limit.'}</span>
            </Go>
          </li>
        ))}
      </ul>
    </div>
  );
}

const LABELS: Record<PartId, string> = { door: 'The door', strength: 'Strength', conditioning: 'Conditioning', recovery: 'Recovery', lounge: 'The lounge' };

/** Where you are on the way through the club, and a way to any room. */
function Path({ bar }: { bar: RefObject<HTMLElement | null> }) {
  const lenis = useLenis();
  return (
    <nav ref={bar} className="path" aria-label="Rooms">
      {PARTS.map(({ id }) => (
        <a
          key={id}
          href={`#${id}`}
          onClick={(e) => {
            e.preventDefault();
            const el = document.getElementById(id);
            if (el) showElement(lenis.current, el, { offset: 0, seconds: 1.8 });
          }}
        >
          <span>{LABELS[id]}</span>
          <i />
        </a>
      ))}
    </nav>
  );
}
