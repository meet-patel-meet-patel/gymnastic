import { useEffect, useId, useState, type CSSProperties } from 'react'
import { BrandEmblem } from './BrandEmblem'
import './navigation.css'

const LINKS = [
  { label: 'Home', href: '#home' },
  { label: 'About', href: '#about' },
  { label: 'Training', href: '#training' },
  { label: 'Membership', href: '#membership' },
  { label: 'Contact', href: '#contact' },
] as const

const DESKTOP = '(min-width: 1024px)'

function Arrow() {
  return (
    <svg viewBox="0 0 24 8" aria-hidden="true" focusable="false">
      <path d="M0 4h22.5M19 .6 22.6 4 19 7.4" fill="none" stroke="currentColor" strokeWidth="1" />
    </svg>
  )
}

/**
 * Site navigation. Render it before <main>, at the top of the page: it is
 * absolutely positioned over the hero and fades in once the hero is ready.
 */
export function Navigation() {
  const [open, setOpen] = useState(false)
  const panelId = useId()

  // While the full-screen menu is open: Escape closes it, the page behind does not
  // scroll, and growing into the desktop layout resets it.
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    const mq = window.matchMedia(DESKTOP)
    const onChange = () => mq.matches && setOpen(false)
    const html = document.documentElement
    const previous = html.style.overflow

    document.addEventListener('keydown', onKey)
    mq.addEventListener('change', onChange)
    html.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      mq.removeEventListener('change', onChange)
      html.style.overflow = previous
    }
  }, [open])

  return (
    <header className="meet-nav" data-open={open}>
      <a className="meet-nav__brand" href="#home" aria-label="MEET, home">
        <BrandEmblem className="meet-nav__emblem" />
        <span className="meet-nav__word" aria-hidden="true">
          MEET
        </span>
      </a>

      <nav className="meet-nav__panel" id={panelId} aria-label="Primary">
        <ul className="meet-nav__list">
          {LINKS.map(({ label, href }, i) => (
            <li key={label} style={{ '--n': i } as CSSProperties}>
              <a
                className="meet-nav__link"
                href={href}
                aria-current={i === 0 ? 'page' : undefined}
                onClick={() => setOpen(false)}
              >
                {label}
              </a>
            </li>
          ))}
        </ul>

        {/* Only shown inside the mobile menu */}
        <div className="meet-nav__panel-foot">
          <a className="btn-line meet-nav__panel-cta" href="#visit" onClick={() => setOpen(false)}>
            <span>Book a visit</span>
            <Arrow />
          </a>
          <p className="meet-nav__panel-meta">Private performance club · By appointment</p>
        </div>
      </nav>

      <a className="btn-line meet-nav__cta" href="#visit">
        <span>Book a visit</span>
        <Arrow />
      </a>

      <button
        type="button"
        className="meet-nav__toggle"
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={open ? 'Close menu' : 'Open menu'}
        onClick={() => setOpen((v) => !v)}
      >
        <span aria-hidden="true" />
        <span aria-hidden="true" />
      </button>
    </header>
  )
}
