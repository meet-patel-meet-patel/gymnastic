import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Button } from '../../components/Button';
import { describe, FieldError } from '../../components/form/fields';
import { FormStage } from '../../components/form/FormStage';
import { useTakeOver } from '../../components/form/hooks';
import { api, errorText, useSlow } from '../../lib/api';
import { cooldown } from '../../lib/api/debounce';
import { OssaApiError, type Channel, type StartedApplication } from '../../lib/api/ossa-api';

type Props = {
  started: StartedApplication;
  /** As they were sent: the form can be edited meanwhile. */
  email: string;
  phone: string;
  /** What is typed so far. It stands in the room in large letters. */
  digits: string;
  onDigits: (digits: string) => void;
  onDone: (reference: string) => void;
  /** Back to the form, with every answer kept. */
  onBack: () => void;
};

/** Confirm the emailed (and, if asked for, texted) code. The application reaches staff only after this. */
export function Code({ started, email, phone, digits: code, onDigits: setCode, onDone, onBack }: Props) {
  const heading = useRef<HTMLHeadingElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const working = useRef(false);
  const takeOver = useTakeOver();
  const [channel, setChannel] = useState<Channel>('email');
  const [error, setError] = useState<string>();
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState<'' | 'confirm' | 'resend'>('');
  const [wait, setWait] = useState({ sec: started.resendAfterSec });
  const [left, setLeft] = useState(started.resendAfterSec);
  const slow = useSlow(busy !== '');

  useEffect(() => takeOver(heading.current), [takeOver, channel]);
  useEffect(() => cooldown(wait.sec, setLeft), [wait]);

  const fail = (e: unknown) => {
    setError(errorText(e));
    requestAnimationFrame(() => input.current?.focus());
  };
  /** One request at a time: a second press while one is under way does nothing. */
  const run = async (what: 'confirm' | 'resend', request: () => Promise<void>) => {
    if (working.current) return;
    working.current = true;
    setBusy(what);
    setNotice('');
    try {
      await request();
    } catch (e) {
      if (what === 'resend' && e instanceof OssaApiError && e.retryAfterSec) setWait({ sec: e.retryAfterSec });
      fail(e);
    } finally {
      working.current = false;
      setBusy('');
    }
  };

  const confirm = (e: FormEvent) => {
    e.preventDefault();
    const client = api;
    if (!client || working.current) return;
    if (!/^\d{6}$/.test(code)) return fail(new OssaApiError(422, 'validation_failed', 'Enter the six-digit code.'));
    void run('confirm', async () => {
      const r = await client.verify(started, channel, code);
      if (r.status === 'submitted') return onDone(r.reference);
      setCode('');
      setError(undefined);
      if (r.remaining[0]) setChannel(r.remaining[0]);
    });
  };
  const resend = () => {
    const client = api;
    if (!client || left > 0) return;
    void run('resend', async () => {
      const r = await client.resend(started, channel);
      setWait({ sec: r.resendAfterSec });
      setCode('');
      setError(undefined);
      setNotice('We have sent a new code. The old one no longer works.');
    });
  };

  return (
    <FormStage room="private" text={code || 'CODE'} words={<h1 ref={heading} id="apply-code-title" tabIndex={-1} className="display">{channel === 'email' ? 'Check your email.' : 'Check your phone.'}</h1>}>
      <form className="form apply-step" noValidate onSubmit={confirm} aria-labelledby="apply-code-title" aria-busy={busy !== ''}>
        {channel === 'email' ? (
          <p className="lead">
            If these details are new to us, a six-digit code is on its way to <strong className="apply-address">{email}</strong>. Enter it here, and your application reaches us. Please keep this page open.
          </p>
        ) : (
          <p className="lead">
            One more code. We have texted it to <strong className="apply-address">{phone}</strong>. Enter it here, and your application reaches us. Please keep this page open.
          </p>
        )}

        <div className="field">
          <label className="field-label" htmlFor="apply-code">Six-digit code</label>
          <div className="field-box apply-code">
            <input
              ref={input}
              id="apply-code"
              name="code"
              className="field-input num"
              inputMode="numeric"
              autoComplete="one-time-code"
              value={code}
              onChange={(e) => {
                // pasted with spaces or words around it is fine
                setCode(e.target.value.replace(/\D/g, '').slice(0, 6));
                setError(undefined);
              }}
              aria-required="true"
              aria-invalid={!!error}
              aria-describedby={describe(!!error && 'apply-code-error')}
            />
          </div>
          <FieldError id="apply-code-error">{error}</FieldError>
        </div>

        <div className="form-send">
          <Button type="submit" aria-disabled={busy !== ''}>{busy === 'confirm' ? 'One moment…' : 'Confirm'}</Button>
          <p className={slow || notice ? 'form-waiting' : 'sr-only'} role="status">{slow ? 'Our server is waking up. This can take up to a minute.' : notice}</p>
          <div className="apply-more">
            <button type="button" className="tlink num" aria-disabled={busy !== '' || left > 0} onClick={resend}>
              {busy === 'resend' ? 'Sending a new code…' : left > 0 ? `Send a new code in ${left} s` : 'Send a new code'}
            </button>
            <button type="button" className="tlink" aria-disabled={busy !== ''} onClick={() => !working.current && onBack()}>Change my details</button>
          </div>
          {channel === 'email' && <p className="small quiet">No code after a few minutes? Look in your spam folder. If we already have an application from you, we do not send a code.</p>}
        </div>
      </form>
    </FormStage>
  );
}
