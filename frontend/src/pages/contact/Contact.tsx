import { useEffect, useState } from 'react';
import { Button, TextLink } from '../../components/Button';
import { Closing } from '../../components/Closing';
import { Questions } from '../../components/Questions';
import { RoomHero } from '../../components/RoomHero';
import { club, hours, openNow } from '../../content/club';
import { visit } from '../../content/visit';
import type { Opening } from '../../stage/scenes';
import './contact.css';

const SCENE: Opening = { room: 'door', letters: { text: 'FIND US', z: 6.2, most: 7.6 }, walk: 1.2 };

const names = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
/** Is `day` one of the days that a line such as "Monday to Friday" or "Saturday" speaks about? */
const covers = (days: string, day: string) => {
  const [a, b = a] = days.split(' to ').map((d) => names.indexOf(d));
  return names.indexOf(day) >= a && names.indexOf(day) <= b;
};

/** The state of the club by its own clock, checked four times a minute. */
function useClub() {
  const read = () => ({ ...openNow(), today: new Intl.DateTimeFormat('en-GB', { timeZone: club.timeZone, weekday: 'long' }).format(new Date()) });
  const [now, setNow] = useState(read);
  useEffect(() => {
    const id = setInterval(() => setNow((was) => {
      const is = read();
      return is.text === was.text && is.today === was.today ? was : is;
    }), 15_000);
    return () => clearInterval(id);
  }, []);
  return now;
}

const [name, domain] = club.email.split('@');

export default function Contact() {
  const { text, today } = useClub();
  return (
    <>
      <RoomHero scene={SCENE} title={club.address.join(', ')} lead={`${text}.`}>
        {club.mapUrl ? <Button href={club.mapUrl}>Get directions</Button> : <Button to="/visit">Book a visit</Button>}
      </RoomHero>
      <section className="solid contact" aria-labelledby="contact-write">
        <div className="wrap contact-write">
          <h2 id="contact-write" className="s-4 quiet">Write to us</h2>
          <a href={`mailto:${club.email}`} className="display contact-email" aria-label={club.email}>
            <span>{name}@</span><wbr /><span>{domain}</span>
          </a>
          <p className="lead">Email is answered {club.replyTime}.{club.phone && <> Or call <TextLink href={`tel:${club.phone.replace(/[^+\d]/g, '')}`}>{club.phone}</TextLink>.</>}</p>
        </div>
        <div className="wrap contact-grid">
          <div>
            <h2 className="display s-3">Opening hours</h2>
            <dl className="contact-hours num">
              {hours.map((h) => (
                <div key={h.days} data-today={covers(h.days, today)}>
                  <dt>{h.days}{covers(h.days, today) && <span className="sr-only">, today</span>}</dt>
                  <dd><span>{h.time}</span>{'note' in h && <span>{h.note}</span>}</dd>
                </div>
              ))}
            </dl>
          </div>
          <div>
            <h2 className="display s-3">Visits</h2>
            <p>{visit.short} You pick the day on its own page, and we confirm the exact time by email.</p>
            <TextLink to="/visit">Book a visit</TextLink>
          </div>
        </div>
      </section>
      <Questions title="Quick answers" />
      <Closing text={`${visit.short} ${visit.bring}`} />
    </>
  );
}
