import { club, hours, openNow, pages } from '../content/club';
import { Go } from '../lib/door';
import { TextLink } from './Button';
import './footer.css';

/** The street in front of the club: where it is, when it is open, and every page. */
export function Footer() {
  return (
    <footer className="footer">
      <div className="wrap footer-grid">
        <div className="footer-block">
          <h2 className="s-4">Find us</h2>
          <address>
            {club.address.map((l) => <span key={l}>{l}<br /></span>)}
            {club.mapUrl && <TextLink href={club.mapUrl}>Get directions</TextLink>}
          </address>
          <p><TextLink href={`mailto:${club.email}`}>{club.email}</TextLink></p>
          {club.phone && <p><TextLink href={`tel:${club.phone.replace(/[^+\d]/g, '')}`}>{club.phone}</TextLink></p>}
        </div>
        <div className="footer-block">
          <h2 className="s-4">{openNow().text}</h2>
          <dl className="footer-hours">
            {hours.map((h) => (
              <div key={h.days}>
                <dt>{h.days}</dt>
                <dd>{h.time}{'note' in h && <span className="quiet">, {h.note.toLowerCase()}</span>}</dd>
              </div>
            ))}
          </dl>
        </div>
        <nav className="footer-block footer-nav" aria-label="Footer">
          <h2 className="s-4">Pages</h2>
          <ul className="footer-links">
            {pages.flatMap((p) => [p, ...(p.children ?? [])]).map((p) => <li key={p.to}><Go to={p.to}>{p.label}</Go></li>)}
            <li><Go to="/visit">Book a visit</Go></li>
            <li><Go to="/apply">Apply for membership</Go></li>
          </ul>
        </nav>
      </div>
      <p className="wrap footer-end small quiet">© {new Date().getFullYear()} MEET</p>
    </footer>
  );
}
