import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { api, errorText, useSlow } from '@/lib/api';
import { cooldown } from '@/lib/api/debounce';
import { OssaApiError, type Channel, type StartedApplication } from '@/lib/api/ossa-api';
import { Field, describedBy, inputClass } from '@/components/forms/Fields';
import { LineButton } from '@/components/ui/Buttons';

interface Props {
  started: StartedApplication;
  email: string;
  phone: string;
  onDone: (reference: string) => void;
  /** Back to the form, with every answer kept. */
  onBack: () => void;
}

/** Confirm the emailed (and, if asked for, texted) code. The application reaches staff only after this. */
export function CodeStep({ started, email, phone, onDone, onBack }: Props) {
  const id = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [channel, setChannel] = useState<Channel>('email');
  const [code, setCode] = useState('');
  const [error, setError] = useState<string>();
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState({ sec: started.resendAfterSec });
  const [left, setLeft] = useState(started.resendAfterSec);
  const slow = useSlow(busy);

  useEffect(() => heading.current?.focus({ preventScroll: true }), [channel]);
  useEffect(() => cooldown(wait.sec, setLeft), [wait]);

  const fail = (e: unknown) => {
    setError(errorText(e));
    requestAnimationFrame(() => input.current?.focus());
  };

  const confirm = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || !api) return;
    const digits = code.replace(/\s+/g, '');
    if (!/^\d{6}$/.test(digits)) return fail(new OssaApiError(422, 'validation_failed', 'Enter the six-digit code.'));
    setBusy(true);
    setNotice('');
    try {
      const r = await api.verify(started, channel, digits);
      if (r.status === 'submitted') return onDone(r.reference);
      setCode('');
      setError(undefined);
      if (r.remaining[0]) setChannel(r.remaining[0]);
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  };

  const resend = async () => {
    if (busy || !api) return;
    setBusy(true);
    setNotice('');
    try {
      const r = await api.resend(started, channel);
      setWait({ sec: r.resendAfterSec });
      setCode('');
      setError(undefined);
      setNotice('We have sent a new code. The old one no longer works.');
    } catch (err) {
      if (err instanceof OssaApiError && err.retryAfterSec) setWait({ sec: err.retryAfterSec });
      fail(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={confirm} noValidate aria-label="Confirm your code" className="space-y-8 border-t border-ink pt-10">
      <div>
        <p className="label text-bronze">One more step</p>
        <h2 ref={heading} tabIndex={-1} className="display mt-4 text-[clamp(2.4rem,4.4vw,4.4rem)] leading-[0.98] outline-none">
          {channel === 'email' ? 'Check your email.' : 'Check your phone.'}
        </h2>
        <p className="mt-6 max-w-[48ch] leading-relaxed text-stone">
          If these details are new to us, a six-digit code is on its way to{' '}
          <strong className="break-words font-medium text-ink">{channel === 'email' ? email : phone}</strong>. Your application reaches us once you enter it here. Please keep this page open.
        </p>
      </div>

      <Field id={id} label="Six-digit code" error={error}>
        <input
          ref={input}
          id={id}
          name="code"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={11}
          value={code}
          onChange={(e) => {
            setCode(e.target.value);
            setError(undefined);
          }}
          aria-invalid={!!error}
          aria-describedby={describedBy(id, error)}
          className={`${inputClass(!!error)} tracking-[0.3em]`}
        />
      </Field>

      <LineButton type="submit" variant="dark" disabled={busy} className="min-w-[16rem]">
        {busy ? 'One moment…' : 'Confirm'}
      </LineButton>

      <p role="status" className="text-[0.95rem] text-stone empty:hidden">
        {slow ? 'Our server is waking up. This can take up to a minute.' : notice}
      </p>

      <div className="flex flex-wrap gap-x-8 gap-y-3 text-[0.95rem] text-stone">
        <button type="button" onClick={resend} disabled={busy || left > 0} className="underline underline-offset-4 disabled:no-underline disabled:opacity-70">
          {left > 0 ? `Send a new code in ${left}s` : 'Send a new code'}
        </button>
        <button type="button" onClick={onBack} disabled={busy} className="underline underline-offset-4">
          Change my details
        </button>
      </div>
    </form>
  );
}
