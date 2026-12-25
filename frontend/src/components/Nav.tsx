import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { club, openNow, pages } from '../content/club';
import { asset } from '../lib/asset';
import { Go } from '../lib/door';
import { useLenis } from '../lib/scroll';
import { Button } from './Button';
import { Wordmark } from './Wordmark';
import './nav.css';

const within = (path: string, to: string) => path === to || path.startsWith(`${to}/`);

/** The bar at the top. It leaves while you read down and returns when you look up. */
export function Nav() {
  const { pathname } = useLocation();
  const [away, setAway] = useState(false);
  const [open, setOpen] = useState(false);
  const bar = useRef<HTMLElement>(null);

  useEffect(() => {
    let last = window.scrollY;
    const onScroll = () => {
      const y = window.scrollY;
      if (Math.abs(y - last) < 6) return;
      setAway(y > last && y > window.innerHeight * 0.5 && !bar.current?.contains(document.activeElement));
      last = y;
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  useEffect(() => {
    setAway(false);
    setOpen(false);
  }, [pathname]);

  return (
    <>
      <header ref={bar} className="nav" data-away={away && !open} onFocus={() => setAway(false)}>
        <Go to="/" className="nav-home" aria-label="MEET, home page"><Wordmark /></Go>
        <nav className="nav-links" aria-label="Main">
          {pages.map((p) => (
            <div key={p.to} className="nav-item">
              <Go to={p.to} className="nav-link" aria-current={pathname === p.to ? 'page' : within(pathname, p.to) ? 'true' : undefined}>{p.label}</Go>
              {p.children && (
                <div className="nav-drop">
                  {p.children.map((c) => (
                    <Go key={c.to} to={c.to} className="nav-room" style={{ backgroundImage: `url(${asset(`stage/${c.room}-tall.webp`)})` }} aria-current={pathname === c.to ? 'page' : undefined}>
                      <span className="display strong">{c.label}</span>
                    </Go>
                  ))}
                </div>
              )}
            </div>
          ))}
        </nav>
        <Button to="/visit" className="nav-cta">Book a visit</Button>
        <button type="button" className="nav-menu" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}>Menu</button>
      </header>
      <Menu open={open} close={() => setOpen(false)} pathname={pathname} />
    </>
  );
}

/** The menu on small screens: a native dialog, so focus, Escape and the page behind it are handled by the browser. */
function Menu({ open, close, pathname }: { open: boolean; close: () => void; pathname: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  const lenis = useLenis();
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      d.showModal();
      lenis.current?.stop();
      document.documentElement.style.overflow = 'clip';
    }
    if (!open && d.open) d.close();
    if (!open) {
      lenis.current?.start();
      document.documentElement.style.overflow = '';
    }
  }, [open, lenis]);

  return (
    <dialog ref={ref} className="menu" aria-label="Menu" onClose={close} data-lenis-prevent>
      <div className="menu-top">
        <Wordmark />
        <button type="button" className="nav-menu" onClick={close}>Close</button>
      </div>
      <nav aria-label="Main" className="menu-links">
        <Go to="/" className="menu-link" aria-current={pathname === '/' ? 'page' : undefined} onClick={close}>Home</Go>
        {pages.map((p) => (
          <div key={p.to}>
            <Go to={p.to} className="menu-link" aria-current={pathname === p.to ? 'page' : undefined} onClick={close}>{p.label}</Go>
            {p.children && (
              <div className="menu-sub">
                {p.children.map((c) => (
                  <Go key={c.to} to={c.to} className="menu-room" style={{ backgroundImage: `url(${asset(`stage/${c.room}-tall.webp`)})` }} aria-current={pathname === c.to ? 'page' : undefined} onClick={close}><span>{c.label}</span></Go>
                ))}
              </div>
            )}
          </div>
        ))}
      </nav>
      <div className="menu-foot">
        <Button to="/visit" className="menu-cta">Book a visit</Button>
        <p className="small quiet">{openNow().text}<br />{club.address.join(', ')}</p>
      </div>
    </dialog>
  );
}
