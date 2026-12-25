import { useId, useState, type CSSProperties } from 'react';
import { discipline, weeks, type Week as WeekData } from '../../content/training';
import { asset } from '../../lib/asset';
import { LIT, ROOM } from './parts';
import './week.css';

/** An example week for the goal you pick: seven doors, and behind each one the room of that day. */
export function Week() {
  const name = useId();
  const [id, setId] = useState<WeekData['id']>('stronger');
  const week = weeks.find((w) => w.id === id)!;
  const count = (['strength', 'conditioning', 'recovery'] as const).map((k) => [k, week.days.filter((d) => d.do === k).length] as const);
  const off = week.days.filter((d) => !d.do).length;
  return (
    <section className="section solid week" aria-labelledby="week-title">
      <div className="wrap week-head">
        <h2 id="week-title" className="display s-1">How a week fits together</h2>
        <p className="lead">Your coach mixes the three around your goal and your calendar. Here are three examples.</p>
      </div>
      <fieldset className="wrap week-goals">
        <legend className="quiet">What do you want to do?</legend>
        <div className="week-options">
          {weeks.map((w) => (
            <label key={w.id} className="week-goal">
              <input type="radio" name={name} value={w.id} checked={w.id === id} onChange={() => setId(w.id)} />
              <span className="display">{w.goal}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <ol className="wrap week-days" aria-label={`Example week: ${week.goal.toLowerCase()}`}>
        {week.days.map((d, i) => {
          const k = d.do && discipline(d.do);
          return (
            <li key={d.day} className="week-day" data-off={!k} style={{ '--lit': k ? LIT[k.id] : 'var(--sand)', '--i': i, '--size': k ? k.session.minutes / 60 : 0.16 } as CSSProperties}>
              <span className="week-door" aria-hidden="true">
                {k && <span key={id + d.day} className="week-room" style={{ backgroundImage: `url(${asset(`stage/${ROOM[k.id]}-tall.webp`)})` }} />}
              </span>
              <span className="week-text">
                <span className="week-name">{d.day}</span>
                <span className="display strong week-do">{k ? k.name : 'Rest'}</span>
                {k && <span className="week-min num"><span className="sr-only">, </span>{k.session.minutes} minutes</span>}
                <span className="small quiet week-what">{d.text}</span>
              </span>
            </li>
          );
        })}
      </ol>
      <p className="wrap lead week-why" aria-live="polite">
        <span className="sr-only">{count.filter(([, n]) => n > 0).map(([k, n]) => `${n} ${k}`).join(', ')}, {off} rest. </span>
        {week.text}
      </p>
    </section>
  );
}
