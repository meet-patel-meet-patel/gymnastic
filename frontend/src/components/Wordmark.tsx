import { cx } from '../lib/media';
import './wordmark.css';

/** MEET, cut from the same lit onyx as the letters at the door. */
export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={cx('wordmark', className)} role="img" aria-label="MEET">
      MEET
    </span>
  );
}
