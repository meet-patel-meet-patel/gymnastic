import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { HashRouter, Link, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { errorText } from '../lib/api';
import type { StaffUser } from '../lib/api/ossa-api';
import { Book } from './Book';
import { Cabinet, useCabinet, waiting } from './cabinet';
import { client } from './client';
import { both } from './entries';
import { PasswordField, Submit, Trouble, useSend } from './ui';

/** How often the panel asks for news while somebody can see it. */
const BEAT_MS = 60_000;

export function Desk({ user, onEnd }: { user: StaffUser; onEnd: (why?: string) => void }) {
  const cabinet = useMemo(() => new Cabinet(client!, () => onEnd('You were signed out. Please sign in again.')), [onEnd]);
  const { counts, behind, news } = useCabinet(cabinet);
  const [trouble, setTrouble] = useState<string>();
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    let last = 0;
    const look = () => {
      if (document.hidden || Date.now() - last < BEAT_MS / 2) return;
      last = Date.now();
      void cabinet.beat();
    };
    look();
    const t = setInterval(look, BEAT_MS);
    document.addEventListener('visibilitychange', look);
    window.addEventListener('online', look);
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', look);
      window.removeEventListener('online', look);
    };
  }, [cabinet]);

  const open = both.reduce((n, kind) => n + waiting(counts, kind), 0);
  useEffect(() => {
    document.title = `${open ? `(${open}) ` : ''}MEET admin`;
    return () => void (document.title = 'MEET admin');
  }, [open]);

  /** On purpose, unlike a session that ended by itself: whoever signs in next starts at the list. */
  const leave = (why: string) => {
    window.location.hash = '';
    onEnd(why);
  };
  const signOut = () => {
    if (leaving) return;
    setLeaving(true);
    setTrouble(undefined);
    client!.signOut().then(() => leave('You are signed out.'), (e) => {
      setTrouble(`You are still signed in on this device. ${errorText(e)}`);
      setLeaving(false);
    });
  };

  return (
    <HashRouter>
      <header className="top">
        <Link className="top-name" to="/visits/open">MEET admin</Link>
        <Nav counts={(kind) => waiting(counts, kind)} />
        <div className="top-you">
          <Link to="/account"><span className="top-mail">{user.email}</span><span className="top-short">Account</span></Link>
          <button type="button" className="link" onClick={signOut}>{leaving ? 'Signing out…' : 'Sign out'}</button>
        </div>
      </header>
      {trouble && <p className="bar box-bad" role="alert">{trouble}</p>}
      {behind && <p className="bar" role="status">We cannot reach the server at the moment, so this page may be out of date. We keep trying. <button type="button" className="link" onClick={() => void cabinet.beat()}>Try now</button></p>}
      <p className="sr-only" role="status">{news}</p>
      <Routes>
        <Route path="/account" element={<Mine user={user} onEnd={leave} />} />
        <Route path="/:kind/:tab/:id?" element={<Book cabinet={cabinet} user={user} />} />
        <Route path="*" element={<Navigate to="/visits/open" replace />} />
      </Routes>
    </HashRouter>
  );
}

function Nav({ counts }: { counts: (kind: (typeof both)[number]) => number }) {
  const { pathname } = useLocation();
  return (
    <nav className="top-nav" aria-label="Main">
      {both.map((kind) => (
        <Link key={kind.id} to={`/${kind.id}/open`} aria-current={pathname.startsWith(`/${kind.id}/`) ? 'page' : undefined}>
          {kind.label} {counts(kind) > 0 && <span className="count">{counts(kind)}<span className="sr-only"> to answer</span></span>}
        </Link>
      ))}
    </nav>
  );
}

function Mine({ user, onEnd }: { user: StaffUser; onEnd: (why: string) => void }) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const { send, busy, slow, error } = useSend();
  const change = (e: FormEvent) => {
    e.preventDefault();
    void send(async () => {
      await client!.changePassword(current, next);
      onEnd('Your password is changed. Please sign in with the new one.');
    });
  };
  return (
    <main className="mine">
      <h1>Your account</h1>
      <p>{user.email}<br /><span className="soft">{user.role === 'admin' ? 'May do everything.' : 'May do everything except deleting people’s data.'}{user.mfaEnabled && ' Protected by a code from your phone.'}</span></p>
      <form className="stack" aria-labelledby="mine-password" onSubmit={change}>
        <h2 id="mine-password">Change your password</h2>
        <PasswordField id="current" label="Current password" value={current} onValue={setCurrent} />
        <PasswordField id="next" label="New password" fresh value={next} onValue={setNext} error={error?.fields.password} help="At least 12 characters. Afterwards you sign in again on every device." />
        <Trouble error={error} />
        <Submit {...{ busy, slow }}>Change the password</Submit>
      </form>
      <h2>A new colleague, or a lost phone?</h2>
      <p>The owner sets a new setup code on the server. Then choose “Use a setup code” on the sign-in page.</p>
    </main>
  );
}
