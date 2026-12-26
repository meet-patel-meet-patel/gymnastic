import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { Link, Navigate, NavLink, useNavigate, useParams } from 'react-router-dom';
import { errorText } from '../lib/api';
import type { StaffUser } from '../lib/api/ossa-api';
import { useCabinet, type Cabinet } from './cabinet';
import { ago, dayOf, daysTo, kinds, longDay, near, searchFor, type Entry, type Kind, type Tab } from './entries';
import { Page } from './Page';

const visits = kinds.visits!;
const planned = visits.tabs[1];
type Found = { typed: string; ids: string[] };

/** One list, and the request that is open in it. On a phone they take turns, on a computer they stand side by side. */
export function Book({ cabinet, user }: { cabinet: Cabinet; user: StaffUser }) {
  const params = useParams();
  const kind = kinds[params.kind ?? ''];
  const tab = kind?.tabs.find((t) => t.id === params.tab);
  return kind && tab ? <Open key={kind.id} {...{ cabinet, user, kind, tab }} id={params.id} /> : <Navigate to="/visits/open" replace />;
}

function Open({ cabinet, user, kind, tab, id }: { cabinet: Cabinet; user: StaffUser; kind: Kind; tab: Tab; id?: string }) {
  useCabinet(cabinet);
  const [found, setFound] = useState<Found>();
  const main = useRef<HTMLElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const list = useRef(0);
  const before = useRef(id);
  const base = `/${kind.id}/${tab.id}`;

  useEffect(() => {
    cabinet.need(kind, tab);
    if (kind === visits) cabinet.need(visits, planned);
  }, [cabinet, kind, tab]);
  useEffect(() => setFound(undefined), [tab]);

  // on a phone the list makes room for the request, and stands where it was when you come back
  useLayoutEffect(() => {
    // (nothing is returned here on purpose: scrollTo gives back a promise in new browsers, which React would take for a clean-up)
    const narrow = main.current && getComputedStyle(main.current).getPropertyValue('--narrow').trim() === '1';
    if (!id) window.scrollTo(0, list.current);
    else if (narrow) window.scrollTo(0, 0);
  }, [id]);
  // the link or button that was pressed is gone: go on from the request that was open, or from the title
  useEffect(() => {
    const was = before.current;
    before.current = id;
    if (id || document.activeElement !== document.body) return;
    ((was && main.current?.querySelector<HTMLElement>(`a[href$="/${was}"]`)) || title.current)?.focus({ preventScroll: true });
  }, [id]);
  useEffect(() => {
    if (id) return;
    const keep = () => (list.current = window.scrollY);
    window.addEventListener('scroll', keep, { passive: true });
    return () => window.removeEventListener('scroll', keep);
  }, [id]);

  const view = cabinet.view(kind, tab);
  const entries = found ? found.ids.map((i) => cabinet.state.known[i]).filter(Boolean) : view.entries;

  return (
    <main ref={main} className="split" data-open={!!id}>
      <section className="list" aria-labelledby="list-title">
        <div className="list-head">
          <h1 ref={title} id="list-title" tabIndex={-1}>{kind.label}</h1>
          <Search {...{ cabinet, kind, found, setFound }} />
        </div>
        {found ? (
          <p className="list-text">{found.ids.length ? `Found for ${found.typed}.` : `Nothing found for ${found.typed}. We only find a complete email address or reference.`} <button type="button" className="link" onClick={() => setFound(undefined)}>Show all again</button></p>
        ) : (
          <nav className="tabs" aria-label={`${kind.label} by state`}>
            {kind.tabs.map((t) => <Link key={t.id} to={`/${kind.id}/${t.id}`} aria-current={t.id === tab.id ? 'page' : undefined}>{t.label}</Link>)}
          </nav>
        )}
        {!found && tab.about && <p className="list-text soft">{tab.about}</p>}
        {entries ? <Days {...{ entries, kind, tab, base }} searched={!!found} /> : view.error ? (
          <p className="list-text" role="alert">{errorText(view.error)} <button type="button" className="link" onClick={() => void cabinet.load(kind, tab)}>Try again</button></p>
        ) : <p className="list-text soft" role="status">Loading…</p>}
        {entries && !entries.length && !found && <p className="list-text soft">{tab.empty}</p>}
        {!found && view.more && <More onMore={() => cabinet.more(kind, tab)} />}
      </section>
      <div className="side">
        {id ? <Page key={id} {...{ cabinet, user, kind, id, base }} /> : <>{kind === visits && <Today cabinet={cabinet} />}<p className="soft hint">Choose {kind === visits ? 'a request' : 'an application'} in the list to see it here.</p></>}
      </div>
    </main>
  );
}

function More({ onMore }: { onMore: () => Promise<void> }) {
  const [state, setState] = useState<'' | 'busy' | 'failed'>('');
  const go = () => {
    if (state === 'busy') return;
    setState('busy');
    onMore().then(() => setState(''), () => setState('failed'));
  };
  return <p className="list-text"><button type="button" className="btn" onClick={go}>{state === 'busy' ? 'Loading…' : 'Show older ones'}</button> {state === 'failed' && <span role="alert">That did not work. Please try again.</span>}</p>;
}

function Search({ cabinet, kind, found, setFound }: { cabinet: Cabinet; kind: Kind; found?: Found; setFound: (f?: Found) => void }) {
  const [typed, setTyped] = useState('');
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const go = useNavigate();
  useEffect(() => {
    if (!found) setTyped('');
  }, [found]);
  const search = async (e: FormEvent) => {
    e.preventDefault();
    const what = searchFor(typed);
    if (!what) return setError(`Enter a complete email address, or a reference such as ${kind.prefix}-7K4Q-X2MR.`);
    setError(undefined);
    setBusy(true);
    try {
      const where = 'kind' in what ? what.kind : kind;
      const { items } = await cabinet.ask((c) => where.list(c, 'kind' in what ? { reference: what.reference } : { email: what.email, limit: 100 }));
      for (const entry of items) cabinet.put(where, entry);
      if ('kind' in what && items[0]) return go(`/${where.id}/${where.tabs.find((t) => t.statuses.includes(items[0].status))!.id}/${items[0].id}`);
      setFound({ typed: typed.trim(), ids: items.map((i) => i.id) });
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };
  const type = (v: string) => {
    setTyped(v);
    setError(undefined);
    if (!v) setFound(undefined);
  };
  return (
    <form className="search" role="search" onSubmit={(e) => void search(e)} noValidate>
      <label htmlFor="search" className="sr-only">Email or reference</label>
      <input id="search" type="search" placeholder="Email or reference" autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={254} value={typed} onChange={(e) => type(e.target.value)} aria-invalid={!!error} aria-describedby={error ? 'search-error' : undefined} />
      <button type="submit" className="btn">{busy ? 'Looking…' : 'Find'}</button>
      {error && <p id="search-error" className="wrong" role="alert">{error}</p>}
    </form>
  );
}

/** What the day itself has to say. */
function remark(kind: Kind, tab: Tab, day: string): string | undefined {
  if (kind.id !== 'visits' || daysTo(day) >= 0) return undefined;
  return tab.id === 'open' ? 'This day has passed.' : tab.id === 'confirmed' ? 'Did they come?' : undefined;
}

function Days({ entries, kind, tab, base, searched }: { entries: Entry[]; kind: Kind; tab: Tab; base: string; searched: boolean }) {
  const days = new Map<string, Entry[]>();
  for (const e of entries) days.set(e.day, [...(days.get(e.day) ?? []), e]);
  return [...days].map(([day, list]) => {
    const said = searched ? undefined : remark(kind, tab, day);
    return (
      <div key={day}>
        <h2 className="day">{near(day) ? <><b>{near(day)}</b>, {longDay(day)}</> : longDay(day)}{said && <span className="wrong"> {said}</span>}</h2>
        <ul className="rows">
          {list.map((e) => (
            <li key={e.id}>
              <NavLink to={`${base}/${e.id}`} className="row">
                {e.slot && <span className="row-slot">{e.slot}</span>}
                <span className="row-name">{e.name}{(searched || (tab.statuses.length > 1 && e.status !== 'submitted')) && <span className="tag">{kind.states[e.status]}</span>}</span>
                <span className="row-ago">{ago(e.createdAt)}</span>
                {e.line && <span className="row-line">{e.line}</span>}
              </NavLink>
            </li>
          ))}
        </ul>
      </div>
    );
  });
}

/** What stands beside the list while no request is open: who comes today. On a phone it stands above the list. */
function Today({ cabinet }: { cabinet: Cabinet }) {
  const { entries } = cabinet.view(visits, planned);
  const today = entries?.filter((e) => daysTo(e.day) === 0);
  const next = entries?.find((e) => daysTo(e.day) > 0);
  const to = (e: Entry) => <Link to={`/visits/confirmed/${e.id}`}>{e.name}</Link>;
  return (
    <section className="today" aria-labelledby="today-title">
      <h2 id="today-title">Today, {longDay(dayOf())}</h2>
      {today && (today.length ? (
        <>
          <p>{today.length === 1 ? 'One person comes to visit:' : `${today.length} people come to visit:`}</p>
          <ul className="today-list">{today.map((e) => <li key={e.id}><span className="row-slot">{e.slot}</span> {to(e)}</li>)}</ul>
        </>
      ) : <p>Nobody is booked for today.{next && <> The next visit is on {longDay(next.day)}, {next.part}: {to(next)}.</>}</p>)}
    </section>
  );
}
