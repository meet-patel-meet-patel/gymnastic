import { useEffect, useState, type CSSProperties } from 'react';
import { club, openNow, week } from '../../content/club';
import './hours.css';

const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
const share = (t: string) => minutes(t) / 1440;
/** Monday first. */
const days = [...week.slice(1), week[0]];

/** The time on the club's own clock, wherever the reader is. */
function useClubClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 15_000);
    return () => clearInterval(id);
  }, []);
  const f = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-GB', { timeZone: club.timeZone, ...o }).format(now);
  return { today: f({ weekday: 'long' }), time: f({ hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }), open: openNow(now).text };
}

/** The week as seven slabs of stone on a line of 24 hours. Today's is lit. */
export function Hours() {
  const { today, time, open } = useClubClock();
  return (
    <section className="section solid wrap hours" aria-labelledby="hours-title">
      <div className="hours-head">
        <h2 id="hours-title" className="display s-1">Opening hours</h2>
        <p className="lead">{open}. The clock at the club says {time}.</p>
      </div>
      <div className="hours-plan" style={{ '--now': share(time) } as CSSProperties}>
        <div className="hours-scale num" aria-hidden="true">
          {['00', '06', '12', '18', '24'].map((t) => <span key={t} style={{ left: `${share(`${t}:00`) * 100}%` }}>{t}:00</span>)}
        </div>
        <ol className="hours-week">
          {days.map((d) => (
            <li key={d.day} data-today={d.day === today}>
              <span className="hours-day">{d.day}{d.day === today && <span className="sr-only">, today</span>}</span>
              <span className="hours-track">
                <span className="hours-slab num" style={{ left: `${share(d.opens) * 100}%`, right: `${(1 - share(d.closes)) * 100}%` }}>
                  <span className="sr-only">: </span><span>{d.opens}</span><span className="sr-only"> to </span>
                  {'note' in d && <span className="hours-note">{d.note}</span>}
                  <span>{d.closes}</span>
                </span>
              </span>
            </li>
          ))}
        </ol>
        <span className="hours-now" aria-hidden="true"><i>{time}</i></span>
      </div>
    </section>
  );
}
