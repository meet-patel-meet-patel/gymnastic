import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

interface FieldProps {
  id: string;
  label: string;
  optional?: boolean;
  error?: string;
  hint?: string;
  children: ReactNode;
}

/** Label, control and message — wired together with ids for assistive tech. */
export function Field({ id, label, optional, error, hint, children }: FieldProps) {
  return (
    <div>
      <label htmlFor={id} className="label flex items-baseline justify-between text-stone">
        <span>{label}</span>
        {optional && <span className="opacity-70">Optional</span>}
      </label>
      {children}
      {hint && !error && (
        <p id={`${id}-hint`} className="mt-2 text-[0.85rem] text-stone">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} role="alert" className="label mt-2 text-[#a8431f]">
          {error}
        </p>
      )}
    </div>
  );
}

export const inputClass = (invalid: boolean) =>
  cn(
    'mt-2 block w-full rounded-none border-0 border-b bg-transparent px-0 py-3.5 text-[1.15rem] text-ink outline-none transition-colors',
    'placeholder:text-ink/30 focus:border-ink',
    invalid ? 'border-[#a8431f]' : 'border-ink/35',
  );

export function describedBy(id: string, error?: string, hint?: string): string | undefined {
  if (error) return `${id}-error`;
  if (hint) return `${id}-hint`;
  return undefined;
}
