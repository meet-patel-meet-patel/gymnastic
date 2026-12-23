/**
 * The hero's kicker line — "N° 01 —— More than a gym." — reused as each chapter's
 * opener. The number follows the menu (02 About … 05 Contact).
 */
export function Kicker({ n, children, className = '' }: { n: string; children: string; className?: string }) {
  return (
    <p className={`kicker ${className}`}>
      <span className="kicker__num">N° {n}</span>
      <span className="kicker__rule" aria-hidden="true" />
      <span>{children}</span>
    </p>
  )
}

/** The hero's thin arrow, for calls to action. */
export function Arrow() {
  return (
    <svg viewBox="0 0 24 8" aria-hidden="true" focusable="false">
      <path d="M0 4h22.5M19 .6 22.6 4 19 7.4" fill="none" stroke="currentColor" strokeWidth="1" />
    </svg>
  )
}
