import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { log, logWords } from '../../content/coaching';
import { useReduced } from '../../lib/media';
import './log.css';

const least = 78;
const most = Math.max(...log.map((l) => l.kg));
const height = (kg: number) => (kg - least) / (most - least);

/** Twelve weeks of squats as twelve slabs of lit stone. They light up in order when you get there. */
export function Log() {
  const plot = useRef<HTMLOListElement>(null);
  const reduced = useReduced();
  const [seen, setSeen] = useState(false);
  const [week, setWeek] = useState(12);
  useEffect(() => {
    if (!plot.current || reduced) return setSeen(true);
    const io = new IntersectionObserver(([e]) => e.isIntersecting && (setSeen(true), io.disconnect()), { rootMargin: '0px 0px -34% 0px' });
    io.observe(plot.current);
    return () => io.disconnect();
  }, [reduced]);
  const now = log[week - 1];
  return (
    <section className="solid log" aria-labelledby="log-title">
      <div className="wrap log-head">
        <h2 id="log-title" className="display s-1">Twelve weeks on paper</h2>
        <p className="log-now" aria-hidden="true">
          <span className="display strong num log-kg">{now.kg}<small> kg</small></span>
          <span className="quiet">Week {now.week}{now.note ? `, ${now.note.charAt(0).toLowerCase()}${now.note.slice(1)}` : ''}</span>
        </p>
      </div>
      <ol ref={plot} className="wrap log-plot" data-seen={seen} onPointerLeave={() => setWeek(12)}>
        {log.map((l, i) => (
          <li key={l.week} data-light={!!l.note && l.week < 12} data-here={l.week === week} style={{ '--h': height(l.kg), '--i': i } as CSSProperties} onPointerEnter={() => setWeek(l.week)} onPointerDown={() => setWeek(l.week)}>
            <span className="log-slab" aria-hidden="true"><b style={{ backgroundPosition: `${i * 9}% 60%` }} /></span>
            <span className="log-week num"><span className="sr-only">Week </span>{l.week}<span className="sr-only">: {l.kg} kilograms{l.note ? `, ${l.note}` : ''}</span></span>
          </li>
        ))}
      </ol>
      <div className="wrap log-foot">
        <p className="lead">{logWords.endText}</p>
        <p className="small quiet">{logWords.example} {logWords.sets}</p>
      </div>
    </section>
  );
}
