import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { errorText } from '../lib/api';
import { OssaApiError, type OssaAdminClient, type StaffUser } from '../lib/api/ossa-api';
import { useCabinet, type Cabinet } from './cabinet';
import { ago, longDay, showPhone, type Entry, type Kind, type Status, type Step } from './entries';
import { Field } from './ui';

type Props = { cabinet: Cabinet; user: StaffUser; kind: Kind; id: string; base: string };
const NOTE_MAX = 400;

/** One request: who, when, how to reach them, what the team knows, and what to do about it. */
export function Page({ cabinet, user, kind, id, base }: Props) {
  const entry = useCabinet(cabinet).known[id];
  const [gone, setGone] = useState<string>();
  useEffect(() => {
    if (!entry) cabinet.ask((c) => kind.get(c, id)).then((e) => (e.name === '[erased]' ? setGone('These details have been deleted.') : cabinet.put(kind, e)), (e) => setGone(errorText(e)));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per page: later versions arrive through the cabinet
  }, []);
  return (
    <article className="page" aria-labelledby={entry ? 'page-title' : undefined}>
      <Link className="page-back" to={base}>Back to the list</Link>
      {entry ? <Sheet {...{ cabinet, user, kind, base, entry }} /> : <p role="status">{gone ?? 'Loading…'}</p>}
    </article>
  );
}

function Sheet({ cabinet, user, kind, base, entry }: Omit<Props, 'id'> & { entry: Entry }) {
  const { id } = entry;
  const heading = useRef<HTMLHeadingElement>(null);
  const working = useRef(false);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState<string>();
  const [last, setLast] = useState<{ step: Step; from: Status }>();
  const [asking, setAsking] = useState(false);
  const go = useNavigate();
  useEffect(() => heading.current?.focus({ preventScroll: true }), []);

  /** One change at a time. If somebody else was quicker, show what they did instead of overwriting it. */
  const change = async (what: string, run: (c: OssaAdminClient) => Promise<Entry>): Promise<boolean> => {
    if (working.current) return false;
    working.current = true;
    setBusy(what);
    setError(undefined);
    try {
      cabinet.put(kind, await cabinet.ask(run));
      void cabinet.beat();
      return true;
    } catch (e) {
      const late = e instanceof OssaApiError && ['changed_meanwhile', 'bad_transition'].includes(e.code);
      if (late) await cabinet.ask((c) => kind.get(c, id)).then((newest) => cabinet.put(kind, newest), () => undefined);
      setError(late ? 'Somebody else changed this a moment ago. You now see the newest version.' : errorText(e));
      return false;
    } finally {
      working.current = false;
      setBusy('');
    }
  };
  const move = async (to: Status, step?: Step) => {
    const from = entry.status;
    if (!(await change(to, (c) => kind.move(c, id, to)))) return;
    setLast(step && { step, from });
    heading.current?.focus({ preventScroll: true });
  };

  const waits = kind.tabs[0].statuses.includes(entry.status);
  const digits = entry.phone?.replace(/\D/g, '');
  const letter = `subject=${encodeURIComponent(entry.subject)}&body=${encodeURIComponent(`${entry.message}\n\n`)}`;

  return (
    <>
      <header>
        <p><span className="tag" data-on={waits}>{kind.states[entry.status]}</span></p>
        <h1 ref={heading} id="page-title" tabIndex={-1} className="page-name">{entry.name}</h1>
        <p className="page-wish">{entry.wish}</p>
        <p className="soft small">{kind.asked} {ago(entry.createdAt)}. Reference {entry.reference}</p>
      </header>

      <div className="said" data-on={!!last}>
        <p role="status">{last && `${last.step.done}${last.step.tell ? ` ${entry.first} does not know yet: write or call.` : ''}`}</p>
        {last && <button type="button" className="link" onClick={() => void move(last.from)}>Undo</button>}
      </div>
      {error && <p className="box box-bad" role="alert">{error}</p>}
      {entry.hints.length > 0 && <ul className="box box-bad hints">{entry.hints.map((h) => <li key={h}>{h}</li>)}</ul>}

      {kind.steps(entry).length > 0 && (
        <section aria-labelledby="steps-title">
          <h2 id="steps-title">Next step</h2>
          <div className="buttons">
            {kind.steps(entry).map((s) => (
              <button key={s.to} type="button" className={s.kind === 'back' ? 'link' : s.kind === 'main' ? 'btn btn-main' : 'btn'} aria-disabled={busy !== ''} onClick={() => void move(s.to, s)}>
                {busy === s.to ? 'One moment…' : s.label}
              </button>
            ))}
          </div>
        </section>
      )}

      <section aria-labelledby="reach-title">
        <h2 id="reach-title">Contact {entry.first}</h2>
        <div className="buttons">
          {entry.phone && <a className="btn" href={`tel:${entry.phone}`}>Call {showPhone(entry.phone)}</a>}
          {digits && <a className="btn" href={`https://wa.me/${digits}?text=${encodeURIComponent(entry.message)}`} target="_blank" rel="noopener noreferrer">WhatsApp</a>}
          <a className="btn" href={`mailto:${entry.email.split('@').map(encodeURIComponent).join('@')}?${letter}`}>Email {entry.email}</a>
        </div>
        <p className="soft small">The website sends nothing by itself. WhatsApp and email open with a text that you can still change.</p>
      </section>

      {(entry.words || entry.facts.length > 0 || entry.others.length > 0) && (
        <section aria-labelledby="facts-title">
          <h2 id="facts-title">Details</h2>
          <dl className="facts">
            {entry.facts.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
            {entry.words && <div><dt>Message</dt><dd className="words">{entry.words}</dd></div>}
            {entry.others.length > 0 && <div><dt>Similar name</dt><dd>{entry.others.map((o, i) => <Link key={o} to={`${base}/${o}`}>See the other application{entry.others.length > 1 && ` ${i + 1}`}</Link>)}</dd></div>}
          </dl>
        </section>
      )}

      <Notes {...{ cabinet, entry, busy: busy === 'note' }} onSave={(text) => change('note', (c) => kind.note(c, id, text))} />

      {user.role === 'admin' && <p className="page-delete"><button type="button" className="link link-bad" onClick={() => setAsking(true)}>Delete {entry.first}’s data</button></p>}
      {asking && (
        <Delete
          {...{ entry, kind }}
          onNo={() => setAsking(false)}
          onYes={async () => {
            await cabinet.ask((c) => kind.erase(c, id));
            cabinet.drop(id);
            void cabinet.beat();
            go(base, { replace: true });
          }}
        />
      )}
    </>
  );
}

function Notes({ cabinet, entry, busy, onSave }: { cabinet: Cabinet; entry: Entry; busy: boolean; onSave: (text: string) => Promise<boolean> }) {
  const [text, setText] = useState(cabinet.drafts.get(entry.id) ?? '');
  const write = (v: string) => {
    setText(v);
    if (v) cabinet.drafts.set(entry.id, v);
    else cabinet.drafts.delete(entry.id);
  };
  const save = (e: FormEvent) => {
    e.preventDefault();
    if (text.trim()) void onSave(text).then((ok) => ok && write(''));
  };
  return (
    <section aria-labelledby="notes-title">
      <h2 id="notes-title">Notes for the team</h2>
      {entry.notes.length > 0 && <ul className="notes">{entry.notes.map((n, i) => <li key={i}>{n.day && <span className="soft">{longDay(n.day)}: </span>}{n.text}</li>)}</ul>}
      <form className="stack" onSubmit={save}>
        <Field id="note" label="New note" help={`${entry.first} never sees it.`}>
          <textarea id="note" rows={2} maxLength={NOTE_MAX} aria-describedby="note-help" value={text} onChange={(e) => write(e.target.value)} />
        </Field>
        <button type="submit" className="btn" aria-disabled={busy || !text.trim()}>{busy ? 'Saving…' : 'Save the note'}</button>
      </form>
    </section>
  );
}

/** The only step without a way back, so it is the only one that asks. */
function Delete({ entry, kind, onNo, onYes }: { entry: Entry; kind: Kind; onNo: () => void; onYes: () => Promise<void> }) {
  const box = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  useEffect(() => box.current?.showModal(), []);
  const yes = () => {
    if (busy) return;
    setBusy(true);
    onYes().catch((e: unknown) => {
      setError(errorText(e));
      setBusy(false);
    });
  };
  return (
    <dialog ref={box} aria-labelledby="ask-title" onClose={onNo}>
      <h2 id="ask-title">Delete everything about {entry.name}?</h2>
      <p>Name, email, phone number and notes of this {kind.one} are erased for good. Nobody can bring them back. Only the reference and the date stay, without a name.</p>
      {error && <p className="box box-bad" role="alert">{error}</p>}
      <div className="buttons">
        <button type="button" className="btn" autoFocus onClick={() => box.current?.close()}>Keep it</button>
        <button type="button" className="btn btn-bad" aria-disabled={busy} onClick={yes}>{busy ? 'Deleting…' : 'Delete for good'}</button>
      </div>
    </dialog>
  );
}
