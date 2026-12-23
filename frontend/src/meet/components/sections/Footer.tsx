import { useRef } from 'react'
import { club, sections } from '../../content/site'
import { useReveal } from './useReveal'
import { BrandEmblem } from '../navigation/BrandEmblem'
import { Arrow } from '../ui/Kicker'
import './footer.css'

/** Closing frame: the brand, the menu again, the one action, and the small print. */
export function Footer() {
  const year = new Date().getFullYear()
  const mark = useRef<HTMLParagraphElement>(null)
  const reveal = useReveal(mark, 0.35)

  return (
    <footer className="site-footer">
      <div className="site-footer__top">
        {/* The mark only: "Back to the top" below is the link home. */}
        <p className="site-footer__brand">
          <BrandEmblem className="site-footer__emblem" />
          <span className="site-footer__word">MEET</span>
        </p>

        <p className="site-footer__line">
          <span>Private performance club.</span>
          <em>By appointment.</em>
        </p>

        <nav className="site-footer__nav" aria-label="Footer">
          <ul>
            {sections.map((s) => (
              <li key={s.href}>
                <a href={s.href}>
                  <span className="site-footer__n" aria-hidden="true">
                    {s.n}
                  </span>
                  {s.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <a className="btn-line site-footer__cta" href="#visit">
          <span>Book a visit</span>
          <Arrow />
        </a>
      </div>

      {/* The last thing on the page is the name, set as large as the hero's: the page ends where it began. */}
      <p ref={mark} className="site-footer__mark" data-reveal={reveal} aria-hidden="true">
        <span>MEET</span>
      </p>

      <div className="site-footer__bottom">
        <p>
          © {year} {club.name}
        </p>
        <p>Address, hours and contact details on this page are placeholders.</p>
        <a className="text-link" href="#home">
          Back to the top
        </a>
      </div>
    </footer>
  )
}
