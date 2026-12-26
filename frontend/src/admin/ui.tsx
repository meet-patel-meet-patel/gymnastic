import { useRef, useState, type ComponentPropsWithoutRef, type ReactNode, type Ref } from 'react';
import { errorText, useSlow } from '../lib/api';
import { OssaApiError } from '../lib/api/ossa-api';

export type Problem = { text: string; fields: Record<string, string> };

/** One request at a time, with everything a form needs to say about it. */
export function useSend() {
  const working = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Problem>();
  const send = async (go: () => Promise<void>) => {
    if (working.current) return;
    working.current = true;
    setBusy(true);
    setError(undefined);
    try {
      await go();
    } catch (e) {
      setError({ text: errorText(e), fields: e instanceof OssaApiError ? e.fields : {} });
    } finally {
      working.current = false;
      setBusy(false);
    }
  };
  return { busy, slow: useSlow(busy), error, setError, send };
}

type Common = { id: string; label: string; value: string; onValue: (v: string) => void; error?: string; help?: string };
const about = ({ id, error, help }: Pick<Common, 'id' | 'error' | 'help'>) => ({ 'aria-invalid': !!error, 'aria-describedby': [error && `${id}-error`, help && `${id}-help`].filter(Boolean).join(' ') || undefined });

export function Field({ id, label, error, help, children }: Pick<Common, 'id' | 'label' | 'error' | 'help'> & { children: ReactNode }) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children}
      {error && <p id={`${id}-error`} className="wrong">{error}</p>}
      {help && <p id={`${id}-help`} className="soft small">{help}</p>}
    </div>
  );
}
export function TextField({ id, label, value, onValue, error, help, ref, ...input }: Common & { ref?: Ref<HTMLInputElement> } & Omit<ComponentPropsWithoutRef<'input'>, 'id' | 'value' | 'onChange'>) {
  return <Field {...{ id, label, error, help }}><input autoCapitalize="none" spellCheck={false} required {...input} {...about({ id, error, help })} ref={ref} id={id} value={value} onChange={(e) => onValue(e.target.value)} /></Field>;
}
export const EmailField = (p: Omit<Common, 'id' | 'label'>) => <TextField {...p} id="email" label="Email" type="email" inputMode="email" autoComplete="username" maxLength={254} />;

export function PasswordField({ id, label, value, onValue, error, help, fresh }: Common & { fresh?: boolean }) {
  const [shown, setShown] = useState(false);
  return (
    <Field {...{ id, label, error, help }}>
      <span className="secret">
        <input {...about({ id, error, help })} id={id} type={shown ? 'text' : 'password'} autoComplete={fresh ? 'new-password' : 'current-password'} autoCapitalize="none" spellCheck={false} maxLength={128} required value={value} onChange={(e) => onValue(e.target.value)} />
        <button type="button" className="link" aria-pressed={shown} onClick={() => setShown(!shown)}>{shown ? 'Hide' : 'Show'}<span className="sr-only"> {label.toLowerCase()}</span></button>
      </span>
    </Field>
  );
}

/** What went wrong, unless it already stands next to a field. */
export function Trouble({ error }: { error?: Problem }) {
  return error && !Object.keys(error.fields).length ? <p className="box box-bad" role="alert">{error.text}</p> : null;
}
export function Submit({ busy, slow, sending = 'One moment…', children }: { busy: boolean; slow: boolean; sending?: string; children: string }) {
  return (
    <>
      <button type="submit" className="btn btn-main" aria-disabled={busy}>{busy ? sending : children}</button>
      <p className={slow ? 'soft' : 'sr-only'} role="status">{slow ? 'Our server is waking up. This can take up to a minute.' : busy ? sending : ''}</p>
    </>
  );
}
export function Copy({ text, what }: { text: string; what: string }) {
  const [said, setSaid] = useState('');
  const copy = () => void (navigator.clipboard?.writeText(text) ?? Promise.reject()).then(() => setSaid('Copied'), () => setSaid('Please select it and copy it by hand'));
  return <><button type="button" className="link" onClick={copy}>Copy the {what}</button> <span className="soft" role="status">{said}</span></>;
}
