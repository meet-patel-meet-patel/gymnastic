import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { disciplines, type DisciplineId } from '../../content/training';
import { asset } from '../../lib/asset';
import { Go } from '../../lib/door';
import { onFrame } from '../../lib/scroll';
import { LIT, ROOM } from './parts';
import './doors.css';

const WHO: Record<DisciplineId, { file: string; w: number; h: number }> = {
  strength: { file: 'man', w: 1130, h: 1100 },
  conditioning: { file: 'woman', w: 482, h: 1180 },
  recovery: { file: 'calm', w: 358, h: 1180 },
};

/**
 * Three rooms side by side, somebody in each of them. The one you point at makes room for
 * itself. On a phone they stand on top of each other.
 */
export function Doors() {
  const list = useRef<HTMLUListElement>(null);
  const [open, setOpen] = useState<DisciplineId | null>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setReady(true), 60);
    return () => clearTimeout(id);
  }, []);
  // people stand nearer than their room: they move a little faster
  useEffect(
    () =>
      onFrame(() => {
        for (const el of list.current?.children ?? []) {
          const r = el.getBoundingClientRect();
          (el as HTMLElement).style.setProperty('--at', ((r.top + r.height / 2 - innerHeight / 2) / innerHeight).toFixed(4));
        }
      }),
    [],
  );
  return (
    <section className="doors" data-ready={ready} aria-labelledby="page-title">
      <div className="wrap doors-head">
        <h1 id="page-title" className="display"><span>Three rooms.</span> <span>One programme.</span></h1>
      </div>
      <ul ref={list} className="doors-row" data-open={open ?? 'none'} onPointerLeave={() => setOpen(null)}>
        {disciplines.map((d, i) => {
          const who = WHO[d.id];
          return (
            <li key={d.id} data-open={open === d.id} className={`door-room door-room-${d.id}`} style={{ '--lit': LIT[d.id], '--i': i } as CSSProperties}>
              <Go
                to={`/training/${d.id}`}
                className="door-link"
                onPointerMove={(e) => e.pointerType === 'mouse' && open !== d.id && setOpen(d.id)}
                onFocus={(e) => e.currentTarget.matches(':focus-visible') && setOpen(d.id)}
                onBlur={() => setOpen(null)}
              >
                <picture className="door-picture">
                  <source type="image/avif" srcSet={asset(`stage/${ROOM[d.id]}-wide.avif`)} />
                  <img src={asset(`stage/${ROOM[d.id]}-wide.webp`)} width={2816} height={1584} alt="" decoding="async" />
                </picture>
                <picture className="door-person">
                  <source type="image/avif" srcSet={asset(`stage/${who.file}-tall.avif`)} />
                  <img src={asset(`stage/${who.file}-tall.webp`)} width={who.w} height={who.h} alt="" decoding="async" />
                </picture>
                <span className="door-words">
                  <span className="display strong door-name">{d.name}</span>
                  <span className="door-line">{d.line}</span>
                </span>
              </Go>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
