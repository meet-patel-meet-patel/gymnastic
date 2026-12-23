import { useId } from 'react'

const RING = 'PERFORMANCE CLUB · MEET · '
const CIRCUMFERENCE = 2 * Math.PI * 37

/**
 * Circular brand emblem: a ring of small caps around a serif "M".
 * Purely decorative — the accessible name lives on the link that wraps it.
 */
export function BrandEmblem({ className }: { className?: string }) {
  const id = useId()
  const ring = `${id}-ring`

  return (
    <svg className={className} viewBox="0 0 100 100" aria-hidden="true" focusable="false">
      <defs>
        {/* starts at 9 o'clock and runs clockwise */}
        <path id={ring} d="M13 50a37 37 0 1 1 74 0a37 37 0 1 1-74 0" />
      </defs>
      <circle cx="50" cy="50" r="48.5" fill="none" stroke="currentColor" strokeOpacity="0.45" strokeWidth="0.8" />
      <circle cx="50" cy="50" r="27" fill="none" stroke="currentColor" strokeOpacity="0.28" strokeWidth="0.6" />
      <text fill="currentColor" fontSize="8" fontWeight="500" style={{ fontFamily: 'var(--font-sans)' }}>
        {/* textLength fits the phrase exactly once around the ring */}
        <textPath href={`#${ring}`} textLength={CIRCUMFERENCE - 1} lengthAdjust="spacing">
          {RING}
        </textPath>
      </text>
      <text
        x="50"
        y="60.4"
        textAnchor="middle"
        fill="currentColor"
        fontSize="29"
        fontWeight="500"
        style={{ fontFamily: 'var(--font-display)' }}
      >
        M
      </text>
    </svg>
  )
}
