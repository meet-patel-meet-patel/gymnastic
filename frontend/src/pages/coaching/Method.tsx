import { useEffect, useRef, useState } from 'react';
import { Photo } from '../../components/Photo';
import { method, promise } from '../../content/coaching';
import type { PhotoId } from '../../content/photos';
import { onFrame } from '../../lib/scroll';
import './method.css';

const PICTURES: ReadonlyArray<{ id: PhotoId; focus: string }> = [
  { id: 'weights', focus: '50% 20%' },
  { id: 'notebook', focus: '18% 60%' },
  { id: 'trainer', focus: '50% 20%' },
  { id: 'lifter', focus: '50% 20%' },
];

/** The four steps. The picture beside them changes with the one you are reading. */
export function Method() {
  const list = useRef<HTMLOListElement>(null);
  const [now, setNow] = useState(0);
  useEffect(
    () =>
      onFrame(() => {
        const items = [...(list.current?.children ?? [])];
        const read = innerHeight * 0.58;
        setNow(Math.max(0, items.filter((el) => el.getBoundingClientRect().top < read).length - 1));
      }),
    [],
  );
  return (
    <section className="solid method" aria-labelledby="method-title">
      <div className="wrap method-grid">
        <div className="method-side">
          <div className="method-frame" aria-hidden="true">
            {PICTURES.map((p, i) => (
              <div key={p.id} className="method-picture" data-on={i <= now}>
                <Photo id={p.id} ratio="auto" focus={p.focus} drift={0} alt="" sizes="(min-width: 860px) 46vw, 100vw" />
              </div>
            ))}
          </div>
        </div>
        <div className="method-words">
          <h2 id="method-title" className="display s-2">{promise.method}</h2>
          <ol ref={list} className="method-list">
            {method.map((m, i) => (
              <li key={m.title} data-on={i === now}>
                <p className="method-when">{m.when}</p>
                <h3 className="display strong method-name">{m.title}</h3>
                <p className="lead">{m.text}</p>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}
