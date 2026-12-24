/**
 * Small, dependency-free helpers for the browser side of debouncing.
 * The server enforces the real limits (one fresh submission per client every
 * two seconds, replay of identical requests); these make the page behave well
 * before a request is ever sent.
 */

/** Delay a call until `waitMs` of quiet. For search boxes and live validation, never for submitting. */
export function debounce<A extends unknown[]>(fn: (...args: A) => void, waitMs: number): ((...args: A) => void) & { cancel(): void } {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const wrapped = (...args: A) => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = undefined;
      fn(...args);
    }, waitMs);
  };
  wrapped.cancel = () => {
    if (timer) clearTimeout(timer);
    timer = undefined;
  };
  return wrapped;
}

/**
 * Run an async action at most once at a time. A second click while the first
 * is in flight gets the first one's result instead of sending a duplicate.
 * This is the right guard for a submit button.
 */
export function singleFlight<A extends unknown[], R>(fn: (...args: A) => Promise<R>): ((...args: A) => Promise<R>) & { readonly busy: boolean } {
  let inFlight: Promise<R> | undefined;
  const wrapped = (...args: A): Promise<R> => {
    inFlight ??= fn(...args).finally(() => {
      inFlight = undefined;
    });
    return inFlight;
  };
  Object.defineProperty(wrapped, 'busy', { get: () => inFlight !== undefined });
  return wrapped as typeof wrapped & { readonly busy: boolean };
}

/**
 * A countdown for "Resend code in 42s". Calls `onTick` every second with the
 * seconds left (0 when ready) and returns a function that stops it. It counts to
 * a fixed moment, because phones pause timers while the tab is in the background.
 */
export function cooldown(seconds: number, onTick: (left: number) => void): () => void {
  const end = Date.now() + Math.max(0, seconds) * 1000;
  // A tick may come a few milliseconds early: without the 0.05 it would show the same second twice.
  const left = () => Math.max(0, Math.ceil((end - Date.now()) / 1000 - 0.05));
  onTick(left());
  if (left() === 0) return () => undefined;
  const id = setInterval(() => {
    const now = left();
    onTick(now);
    if (now === 0) clearInterval(id);
  }, 1000);
  return () => clearInterval(id);
}

export const sleep = (ms: number, signal?: AbortSignal): Promise<void> =>
  new Promise((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    signal?.addEventListener('abort', () => {
      clearTimeout(t);
      reject(signal.reason ?? new DOMException('Aborted', 'AbortError'));
    });
  });
