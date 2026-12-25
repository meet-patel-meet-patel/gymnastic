import type { ComponentPropsWithoutRef, MouseEvent, ReactNode, Ref } from 'react';
import { club } from '../../content/club';
import { cx } from '../../lib/media';
import { useShow } from './hooks';
import './form.css';

export const describe = (...ids: Array<string | false | undefined>) => ids.filter(Boolean).join(' ') || undefined;

export function Optional() {
  return <span className="field-optional"> (optional)</span>;
}

export function FieldError({ id, children }: { id: string; children?: ReactNode }) {
  return children ? <p id={id} className="field-error">{children}</p> : null;
}

type Common = {
  id: string;
  label: ReactNode;
  value: string;
  onValue: (value: string) => void;
  /** When the field is left: the moment to check it. */
  onLeave?: () => void;
  optional?: boolean;
  help?: ReactNode;
  error?: string;
  className?: string;
};
type Native<T extends 'input' | 'textarea'> = Omit<ComponentPropsWithoutRef<T>, 'id' | 'value' | 'onChange' | 'onBlur' | 'className'>;

function Shell({ id, label, optional, help, error, className, children }: Pick<Common, 'id' | 'label' | 'optional' | 'help' | 'error' | 'className'> & { children: ReactNode }) {
  return (
    <div className={cx('field', className)}>
      <label className="field-label" htmlFor={id}>{label}{optional && <Optional />}</label>
      <div className="field-box">{children}</div>
      <FieldError id={`${id}-error`}>{error}</FieldError>
      {help && <div id={`${id}-help`} className="field-help">{help}</div>}
    </div>
  );
}

export function TextField({ id, label, value, onValue, onLeave, optional, help, error, className, ref, ...input }: Common & Native<'input'> & { ref?: Ref<HTMLInputElement> }) {
  return (
    <Shell {...{ id, label, optional, help, error, className }}>
      <input
        {...input}
        ref={ref}
        id={id}
        className="field-input"
        value={value}
        onChange={(e) => onValue(e.target.value)}
        onBlur={onLeave}
        aria-invalid={!!error}
        aria-describedby={describe(!!error && `${id}-error`, !!help && `${id}-help`)}
      />
    </Shell>
  );
}

/** Several lines, with the number of characters used. */
export function AreaField({ id, label, value, onValue, onLeave, optional, help, error, className, maxLength, ...area }: Common & Native<'textarea'> & { maxLength: number }) {
  const count = <span className="field-count num">{value.length} of {maxLength} characters</span>;
  return (
    <Shell {...{ id, label, optional, error, className }} help={<>{help && <span>{help}</span>}{count}</>}>
      <textarea
        rows={4}
        {...area}
        maxLength={maxLength}
        id={id}
        className="field-input field-area"
        value={value}
        onChange={(e) => onValue(e.target.value)}
        onBlur={onLeave}
        aria-invalid={!!error}
        aria-describedby={describe(!!error && `${id}-error`, `${id}-help`)}
      />
    </Shell>
  );
}

/** One choice: round for one of several, square for any number. */
export function Option({ type, children, className, ...input }: { type: 'radio' | 'checkbox'; children: ReactNode; className?: string } & Omit<ComponentPropsWithoutRef<'input'>, 'type' | 'className' | 'style'>) {
  return (
    <label className={cx('option', className)}>
      <input {...input} type={type} className="option-input" />
      <span className={cx('option-lamp', type === 'checkbox' && 'option-box')} aria-hidden="true" />
      <span className="option-text">{children}</span>
    </label>
  );
}

/** People never see it, many bots fill it. */
export function Honeypot({ value, onValue }: { value: string; onValue: (value: string) => void }) {
  return (
    <div className="form-trap" aria-hidden="true">
      <label>Website<input tabIndex={-1} autoComplete="off" value={value} onChange={(e) => onValue(e.target.value)} /></label>
    </div>
  );
}

export type Problem = { /** id of the field, or of the fieldset around a group of choices */ id: string; text: string };

/** Everything that needs another look, in the order of the form. Each line leads to its field. */
export function Summary({ ref, problems }: { ref: Ref<HTMLDivElement>; problems: Problem[] }) {
  const show = useShow();
  const reach = (id: string) => (e: MouseEvent) => {
    e.preventDefault();
    const target = document.getElementById(id);
    if (!target) return;
    const group = target.matches('fieldset');
    const field = group ? (target.querySelector<HTMLInputElement>('input:checked') ?? target.querySelector<HTMLInputElement>('input:not(:disabled)')) : target;
    show(field, { around: group ? target : target.closest('.field'), offset: 120 });
  };
  return (
    <div ref={ref} className="form-summary" tabIndex={-1} role="alert" aria-labelledby="form-summary-title">
      <p id="form-summary-title" className="s-4">{problems.length === 1 ? 'One answer needs a look' : `${problems.length} answers need a look`}</p>
      <ul className="form-problems">
        {problems.map((p) => <li key={p.id}><a href={`#${p.id}`} onClick={reach(p.id)}>{p.text}</a></li>)}
      </ul>
    </div>
  );
}

/** Sending did not work: why, that nothing is lost, and what else can be done. */
export function Failed({ ref, what, why }: { ref: Ref<HTMLParagraphElement>; what: string; why: string }) {
  return (
    <p ref={ref} tabIndex={-1} className="form-failed" role="alert">
      {what} {why} Your answers are still here. You can also write to <a href={`mailto:${club.email}`}>{club.email}</a>.
    </p>
  );
}

/** What is going on while we wait. Always in the page, so that it is read out when it changes. */
export function Waiting({ busy, slow, children }: { busy: boolean; slow: boolean; children: string }) {
  return (
    <p className={slow ? 'form-waiting' : 'sr-only'} role="status">
      {slow ? 'Our server is waking up. This can take up to a minute. Please keep this page open.' : busy ? children : ''}
    </p>
  );
}
