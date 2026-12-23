import { useRef, type CSSProperties } from 'react'
import { useHeroReady } from './useHeroReady'
import { useHeroScroll } from './useHeroScroll'
import './hero.css'

/**
 * MEET — homepage hero.
 *
 * Stacking order inside the frame (bottom → top) is what produces the occlusion:
 *   0 plate     cinematic gym photograph, with its original athlete removed
 *   1 glow      warm backlight behind the head
 *   2 wordmark  enormous serif MEET
 *   3 athlete   contact shadow + transparent cutout, standing in front of the letters
 *   4 shade     settles the frame into the page; dims it on scroll
 *   5 grain     one film grain over type and photograph alike
 *   6 content   supporting copy and editorial details
 *
 * Render <Navigation /> before <main>; it sits over this hero and fades in last.
 */

const asset = (path: string) => `${import.meta.env.BASE_URL}hero/${path}`

/** Matches the portrait composition in hero.css (@container stage (aspect-ratio <= 0.92)). */
const PORTRAIT = '(max-aspect-ratio: 23/25)'

const PAIRS = [
  ['M', 'E'],
  ['E', 'T'],
] as const

const DISCIPLINES = ['Strength', 'Conditioning', 'Recovery'] as const

const vars = (v: Record<string, number | string>) => v as CSSProperties

function Arrow() {
  return (
    <svg viewBox="0 0 24 8" aria-hidden="true" focusable="false">
      <path d="M0 4h22.5M19 .6 22.6 4 19 7.4" fill="none" stroke="currentColor" strokeWidth="1" />
    </svg>
  )
}

export function Hero() {
  const root = useRef<HTMLElement>(null)
  const plate = useRef<HTMLImageElement>(null)
  const athlete = useRef<HTMLImageElement>(null)

  const ready = useHeroReady([plate, athlete])
  useHeroScroll(root)

  return (
    <section ref={root} id="home" className="hero" data-ready={ready} aria-labelledby="hero-title">
      <div className="hero__stage">
        <div className="hero__frame">
          {/* 0 · plate */}
          <div className="hero__plate" aria-hidden="true">
            <div className="hero__plate-motion">
              <picture>
                <source media={PORTRAIT} type="image/avif" srcSet={asset('meet-plate-portrait.avif')} />
                <source media={PORTRAIT} type="image/webp" srcSet={asset('meet-plate-portrait.webp')} />
                <source
                  type="image/avif"
                  srcSet={`${asset('meet-plate-1920.avif')} 1920w, ${asset('meet-plate-2560.avif')} 2560w`}
                  sizes="100vw"
                />
                <img
                  ref={plate}
                  className="hero__plate-img"
                  src={asset('meet-plate-1920.webp')}
                  srcSet={`${asset('meet-plate-1920.webp')} 1920w, ${asset('meet-plate-2560.webp')} 2560w`}
                  sizes="100vw"
                  width={2560}
                  height={1440}
                  alt=""
                  decoding="async"
                  fetchPriority="high"
                />
              </picture>
            </div>
          </div>

          {/* 1 · backlight */}
          <div className="hero__glow" aria-hidden="true" />

          {/* 2 · wordmark */}
          <div className="hero__mark-motion">
            <h1 id="hero-title" className="hero__mark">
              <span className="sr-only">MEET</span>
              {PAIRS.map((pair, p) => (
                <span className="hero__pair" aria-hidden="true" key={p}>
                  {pair.map((letter, j) => (
                    <span className="hero__letter" style={vars({ '--i': p * 2 + j })} key={j}>
                      {letter}
                    </span>
                  ))}
                </span>
              ))}
            </h1>
          </div>

          {/* 3 · athlete */}
          <div className="hero__athlete-motion">
            <div className="hero__athlete-box">
              <img
                className="hero__athlete-shadow"
                src={asset('meet-athlete-shadow.webp')}
                alt=""
                aria-hidden="true"
                decoding="async"
              />
              <picture>
                <source type="image/avif" srcSet={asset('meet-athlete.avif')} />
                <img
                  ref={athlete}
                  className="hero__athlete"
                  src={asset('meet-athlete.webp')}
                  width={896}
                  height={1888}
                  alt="An athlete seen from behind, head lowered, shoulders catching the light in a dark training hall"
                  decoding="async"
                  fetchPriority="high"
                />
              </picture>
            </div>
          </div>

          {/* 4 · shade, 5 · grain */}
          <div className="hero__shade" aria-hidden="true" />
          <div className="hero__grain" aria-hidden="true" />

          {/* 6 · content */}
          <div className="hero__content">
            <div className="hero__info">
              <p className="hero__kicker hero__rise" style={vars({ '--d': 0 })}>
                <span className="hero__kicker-num">N° 01</span>
                <span className="hero__kicker-rule" aria-hidden="true" />
                <span>More than a gym.</span>
              </p>
              <p className="hero__tagline hero__rise" style={vars({ '--d': 1 })}>
                <span>A performance</span>
                <em>destination.</em>
              </p>
              <a className="btn-line hero__cta hero__rise" style={vars({ '--d': 2 })} href="#visit">
                <span>Book a visit</span>
                <Arrow />
              </a>
            </div>

            <div className="hero__foot">
              <ol className="hero__services hero__rise" style={vars({ '--d': 2 })} aria-label="Disciplines">
                {DISCIPLINES.map((name, i) => (
                  <li key={name}>
                    <span className="hero__index" aria-hidden="true">
                      0{i + 1}
                    </span>
                    {name}
                  </li>
                ))}
              </ol>
              <a className="hero__scroll hero__rise" style={vars({ '--d': 3 })} href="#about">
                <span className="hero__scroll-label">Scroll</span>
                <span className="hero__scroll-line" aria-hidden="true" />
              </a>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
