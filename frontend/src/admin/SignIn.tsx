import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode, type Ref } from 'react';
import { encode } from 'uqr';
import { OssaApiError, type OssaAdminClient, type SignInResult, type StaffUser } from '../lib/api/ossa-api';
import { Copy, EmailField, PasswordField, Submit, TextField, Trouble, useSend } from './ui';

let opened = false;
/** One narrow column in the middle of the page. Every one after the first takes the focus, so that a screen reader reads its title. */
export function Frame({ title, children }: { title: string; children: ReactNode }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (opened) heading.current?.focus();
    opened = true;
  }, []);
  return <main className="frame"><h1 ref={heading} id="title" tabIndex={-1}>{title}</h1>{children}</main>;
}

type Step =
  | { is: 'password' | 'account' }
  | { is: 'code'; ticket: string; fresh?: boolean }
  | { is: 'app'; secret: string; uri: string }
  | { is: 'spare'; codes: string[] };
type Props = { client: OssaAdminClient; why?: string; onIn: (user: StaffUser) => void };

/** The way in: password, then a code from an app. The first time, the app is set up in between. */
export function SignIn({ client, why, onIn }: Props) {
  const [step, setStep] = useState<Step>({ is: 'password' });
  const [note, setNote] = useState(why);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  const enter = async (r: SignInResult, fresh = false) => {
    if (r.status === 'ok') return onIn(r.user);
    if (r.status === 'mfa_required') return setStep({ is: 'code', ticket: r.mfaToken, fresh });
    const { secret, otpauthUri } = await client.startMfaSetup(password);
    setStep({ is: 'app', secret, uri: otpauthUri });
  };
  const again = (text?: string) => {
    setNote(text);
    setStep({ is: 'password' });
  };
  const own = { client, email, password, setEmail, setPassword, enter, again };

  switch (step.is) {
    case 'password':
      return <Password {...own} note={note} onAccount={() => setStep({ is: 'account' })} />;
    case 'account':
      return <Account {...own} />;
    case 'code':
      return <Code {...own} key={step.ticket} ticket={step.ticket} fresh={step.fresh} />;
    case 'app':
      return <App {...own} secret={step.secret} uri={step.uri} onSpare={(codes) => setStep({ is: 'spare', codes })} />;
    case 'spare':
      return <Spare codes={step.codes} onNext={async () => enter(await client.signIn(email, password), true)} />;
  }
}

type Own = {
  client: OssaAdminClient;
  email: string;
  password: string;
  setEmail: (v: string) => void;
  setPassword: (v: string) => void;
  enter: (r: SignInResult, fresh?: boolean) => Promise<void>;
  /** Back to the start, with a word about why. */
  again: (text?: string) => void;
};
function Form({ onGo, children }: { onGo: () => void; children: ReactNode }) {
  const go = (e: FormEvent) => {
    e.preventDefault();
    onGo();
  };
  return <form className="stack" aria-labelledby="title" onSubmit={go}>{children}</form>;
}

function Password({ client, email, password, setEmail, setPassword, enter, note, onAccount }: Own & { note?: string; onAccount: () => void }) {
  const { send, error, busy, slow } = useSend();
  return (
    <Frame title="MEET admin">
      <Form onGo={() => void send(async () => enter(await client.signIn(email, password)))}>
        {note && <p className="box" role="status">{note}</p>}
        <EmailField value={email} onValue={setEmail} />
        <PasswordField id="password" label="Password" value={password} onValue={setPassword} />
        <Trouble error={error} />
        <Submit {...{ busy, slow }} sending="Signing in…">Sign in</Submit>
        <button type="button" className="link" onClick={onAccount}>Use a setup code</button>
      </Form>
    </Frame>
  );
}

/** For the first account, and for a lost password or phone. The code comes from the owner of the server. */
function Account({ client, email, password, setEmail, setPassword, enter, again }: Own) {
  const { send, error, busy, slow } = useSend();
  const [code, setCode] = useState('');
  const [role, setRole] = useState<StaffUser['role']>('admin');
  const go = () =>
    void send(async () => {
      await client.setUp({ code, email, password, role });
      await enter(await client.signIn(email, password));
    });
  return (
    <Frame title="Create an account">
      <Form onGo={go}>
        <p>You need a setup code. The owner sets it on the server, under the name STAFF_SETUP_CODE. Each code works once: for a new account, or for a new password if you lost yours or your phone.</p>
        <TextField id="setup" label="Setup code" autoComplete="off" maxLength={200} value={code} onValue={setCode} />
        <EmailField value={email} onValue={setEmail} error={error?.fields.email} />
        <PasswordField id="password" label="New password" fresh value={password} onValue={setPassword} error={error?.fields.password} help="At least 12 characters. A short sentence is easy to remember." />
        <fieldset>
          <legend>What may this account do?</legend>
          <label><input type="radio" name="role" checked={role === 'admin'} onChange={() => setRole('admin')} /> Everything</label>
          <label><input type="radio" name="role" checked={role === 'reviewer'} onChange={() => setRole('reviewer')} /> Everything except deleting people’s data</label>
        </fieldset>
        <Trouble error={error} />
        <Submit {...{ busy, slow }}>Create the account</Submit>
        <button type="button" className="link" onClick={() => again()}>Back to sign in</button>
      </Form>
    </Frame>
  );
}

function Digits({ ref, value, onValue, error }: { ref?: Ref<HTMLInputElement>; value: string; onValue: (v: string) => void; error?: string }) {
  return <TextField ref={ref} id="digits" label="Six-digit code" className="digits" inputMode="numeric" autoComplete="one-time-code" value={value} onValue={(v) => onValue(v.replace(/\D/g, '').slice(0, 6))} error={error} />;
}
const tooLate = (e: unknown) => e instanceof OssaApiError && e.code === 'unauthenticated';
const LATE = 'That took too long. Please sign in again.';

function Code({ client, enter, again, ticket, fresh }: Own & { ticket: string; fresh?: boolean }) {
  const { send, error, setError, busy, slow } = useSend();
  const [digits, setDigits] = useState('');
  const [spare, setSpare] = useState<string>();
  const input = useRef<HTMLInputElement>(null);
  const useApp = spare === undefined;
  useEffect(() => input.current?.focus(), [useApp]);
  const go = () =>
    void send(async () => {
      try {
        await enter(await client.submitSecondFactor(ticket, spare ?? digits));
      } catch (e) {
        if (tooLate(e)) return again(LATE);
        requestAnimationFrame(() => input.current?.focus());
        throw e;
      }
    });
  return (
    <Frame title="Enter your code">
      <Form onGo={go}>
        {useApp ? (
          <>
            <p>{fresh ? 'Last step. Wait until your app shows a new code, then enter it here.' : 'Open the authenticator app on your phone and enter the code it shows for MEET.'}</p>
            <Digits ref={input} value={digits} onValue={(v) => (setDigits(v), setError(undefined))} error={error?.text} />
          </>
        ) : (
          <>
            <p>Enter one of the spare codes that you saved when you set up your account. Each works once.</p>
            <TextField ref={input} id="spare" label="Spare code" autoComplete="off" maxLength={16} value={spare} onValue={setSpare} error={error?.text} />
          </>
        )}
        <Submit {...{ busy, slow }}>Sign in</Submit>
        <button type="button" className="link" onClick={() => (setError(undefined), setSpare(useApp ? '' : undefined))}>{useApp ? 'I do not have my phone' : 'Use the app instead'}</button>
        <button type="button" className="link" onClick={() => again()}>Start again</button>
      </Form>
    </Frame>
  );
}

/** The key for an authenticator app: as a picture for another screen, as a link for this phone, and as text. */
function App({ client, secret, uri, again, onSpare }: Own & { secret: string; uri: string; onSpare: (codes: string[]) => void }) {
  const { send, error, setError, busy, slow } = useSend();
  const [digits, setDigits] = useState('');
  const go = () =>
    void send(async () => {
      try {
        onSpare((await client.activateMfa(digits)).recoveryCodes);
      } catch (e) {
        if (tooLate(e)) return again(LATE);
        throw e;
      }
    });
  return (
    <Frame title="Protect your account">
      <Form onGo={go}>
        <p>This panel shows names, phone numbers and emails, so a password alone is not enough. You also need a code from an app on your phone, such as Google Authenticator.</p>
        <h2>1. Scan this with the app</h2>
        <Qr text={uri} />
        <p>On the phone itself? <a href={uri}>Open it in your app</a>, or enter this key there:</p>
        <p className="key"><code>{secret.replace(/(.{4})(?=.)/g, '$1 ')}</code> <Copy text={secret} what="key" /></p>
        <h2>2. Enter the code that the app shows</h2>
        <Digits value={digits} onValue={(v) => (setDigits(v), setError(undefined))} error={error?.text} />
        <Submit {...{ busy, slow }}>Go on</Submit>
      </Form>
    </Frame>
  );
}

/** Shown once. Without them, a lost phone means a new setup code. */
function Spare({ codes, onNext }: { codes: string[]; onNext: () => Promise<void> }) {
  const { send, error, busy, slow } = useSend();
  return (
    <Frame title="Save your spare codes">
      <Form onGo={() => void send(onNext)}>
        <p>If you lose your phone, each of these codes lets you in once. We cannot show them again. Keep them where you keep your passwords.</p>
        <ul className="spare">{codes.map((c) => <li key={c}>{c}</li>)}</ul>
        <p><Copy text={codes.join('\n')} what="codes" /></p>
        <Trouble error={error} />
        <Submit {...{ busy, slow }}>I have saved them</Submit>
      </Form>
    </Frame>
  );
}

function Qr({ text }: { text: string }) {
  const { size, path } = useMemo(() => {
    const { size, data } = encode(text, { ecc: 'M', border: 2 });
    return { size, path: data.flatMap((row, y) => row.flatMap((dark, x) => (dark ? [`M${x} ${y}h1v1h-1z`] : []))).join('') };
  }, [text]);
  return <svg className="qr" viewBox={`0 0 ${size} ${size}`} role="img" aria-label="Code to scan with your authenticator app" shapeRendering="crispEdges"><path d={path} /></svg>;
}
