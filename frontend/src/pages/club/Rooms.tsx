import { useRef, type CSSProperties } from 'react';
import { TextLink } from '../../components/Button';
import { clubRooms } from '../../content/rooms';
import { asset } from '../../lib/asset';
import { Pinned } from '../../lib/depth';
import { useMedia, useReduced } from '../../lib/media';
import './rooms.css';

function Room({ r, i }: { r: (typeof clubRooms)[number]; i: number }) {
  return (
    <li className="rooms-room" style={{ '--lit': r.lit, '--i': i } as CSSProperties}>
      <picture className="rooms-picture">
        <source type="image/avif" srcSet={asset(`${r.picture}.avif`)} />
        <img src={asset(`${r.picture}.webp`)} width={2816} height={1584} alt="" loading="lazy" decoding="async" />
      </picture>
      <div className="rooms-words">
        <h3 className="display strong rooms-name">{r.name}</h3>
        <p>{r.text}</p>
        {r.to && <TextLink to={r.to}>{r.link}</TextLink>}
      </div>
    </li>
  );
}

/** The rooms next to each other. On a wide screen scrolling down takes you along them; on a phone you swipe. */
export function Rooms() {
  const row = useRef<HTMLUListElement>(null);
  const reduced = useReduced();
  const wide = useMedia('(min-width: 900px) and (min-height: 34rem)') && !reduced;
  const title = <h2 id="rooms-title" className="display s-2 rooms-title">Six rooms behind one door</h2>;
  const list = clubRooms.map((r, i) => <Room key={r.name} r={r} i={i} />);
  if (!wide)
    return (
      <section className="solid rooms rooms-swipe" aria-labelledby="rooms-title">
        <div className="wrap">{title}</div>
        <ul className="rooms-row" tabIndex={0} aria-label="Rooms, scrolls sideways">{list}</ul>
      </section>
    );
  return (
    <Pinned
      length={5}
      className="solid rooms"
      sceneClassName="rooms-view"
      aria-labelledby="rooms-title"
      onProgress={(p) => {
        const el = row.current;
        if (!el) return;
        const far = el.scrollWidth - el.clientWidth;
        const at = Math.min(1, Math.max(0, (p - 0.04) / 0.9));
        el.style.transform = `translate3d(${-at * far}px, 0, 0)`;
        el.style.setProperty('--at', (at * (clubRooms.length - 1)).toFixed(4));
      }}
    >
      <div className="wrap">{title}</div>
      <ul ref={row} className="rooms-row">{list}</ul>
    </Pinned>
  );
}
