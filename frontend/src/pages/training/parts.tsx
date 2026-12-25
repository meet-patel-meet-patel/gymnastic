import type { CSSProperties, ReactNode } from 'react';
import { Button } from '../../components/Button';
import { Closing } from '../../components/Closing';
import { RoomHero } from '../../components/RoomHero';
import { discipline, type DisciplineId } from '../../content/training';
import { asset } from '../../lib/asset';
import { Depth } from '../../lib/depth';
import { Go } from '../../lib/door';
import type { Opening } from '../../stage/scenes';
import { Session } from './Session';
import './discipline.css';

export const LIT: Record<DisciplineId, string> = { strength: 'var(--honey)', conditioning: 'var(--ember)', recovery: 'var(--ice)' };
export const ROOM = { strength: 'hall', conditioning: 'track', recovery: 'spa' } as const satisfies Record<DisciplineId, string>;

type Props = {
  id: DisciplineId;
  scene: Opening;
  /** The picture next to the words, and what it shows. */
  picture: ReactNode;
  /** One line each. */
  say: readonly string[];
  hour: string;
  note: string;
  band?: ReactNode;
  next: { id: DisciplineId; say: string };
  closing: { title: string; text: string };
};

/** The page of one discipline: its room, what it is, one session minute by minute, and the door to the next room. */
export function DisciplinePage({ id, scene, picture, say, hour, note, band, next, closing }: Props) {
  const d = discipline(id);
  return (
    <div className="disc" style={{ '--lit': LIT[id] } as CSSProperties}>
      <RoomHero scene={scene} title={<><span className="sr-only">{d.name}. </span>{d.line}</>}>
        <Button to="/visit">Book a visit</Button>
      </RoomHero>
      <section className="solid disc-about" aria-labelledby="about-title">
        <div className="wrap disc-grid">
          <Depth z={0.05} className="disc-picture">{picture}</Depth>
          <div className="disc-words">
            <h2 id="about-title" className="display s-1">{say.map((l) => <span key={l}>{l} </span>)}</h2>
            <p className="lead">{d.text}</p>
            <dl className="disc-facts">
              {d.facts.map(([label, value]) => (
                <div key={label}>
                  <dt className="quiet">{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      </section>
      {band}
      <Session d={d} title={hour} note={note} />
      <NextRoom id={next.id} say={next.say} />
      <Closing title={closing.title} text={closing.text} />
    </div>
  );
}

/** A door standing open: you see the next room through it, and it opens further when you reach for it. */
export function NextRoom({ id, say }: { id: DisciplineId; say: string }) {
  const d = discipline(id);
  return (
    <section className="solid next" style={{ '--lit': LIT[id] } as CSSProperties} aria-label="Next room">
      <Go to={`/training/${id}`} className="next-link">
        <span className="next-door" aria-hidden="true">
          <img src={asset(`stage/${ROOM[id]}-wide.webp`)} width={2816} height={1584} alt="" loading="lazy" decoding="async" />
        </span>
        <span className="wrap next-words">
          <span className="lead next-say">{say}</span>
          <span className="display strong next-name">{d.name}</span>
        </span>
      </Go>
    </section>
  );
}
