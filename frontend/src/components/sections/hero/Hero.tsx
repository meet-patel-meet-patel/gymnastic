import './hero.css';
import { useRef } from 'react';
import athleteUrl from '@/assets/glb/ossa-athlete.glb?url';
import { HEADLINE_LEAD, HEADLINE_WORD, SCROLL_LENGTH_VH } from '@/content/hero';
import { useIntro } from '@/lib/intro';
import { useTransition } from '@/lib/transition';
import { HeroHeadline } from './HeroHeadline';
import { HeroHud } from './HeroHud';
import { HeroRings } from './HeroRings';
import { useAthleteScene } from './useAthleteScene';

/**
 * The opening scene. A scanned athlete grows out of the centre of "BONE": the solid
 * letters sit behind him, a hairline copy passes in front. Scroll turns him on a
 * turntable. The section is 100svh + SCROLL_LENGTH_VH of runway; the stage is sticky.
 */
export function Hero() {
  const { ready } = useIntro();
  const { toSection } = useTransition();
  const refs = {
    root: useRef<HTMLElement>(null),
    pin: useRef<HTMLDivElement>(null),
    canvasHost: useRef<HTMLDivElement>(null),
    top: useRef<HTMLDivElement>(null),
    tick: useRef<HTMLDivElement>(null),
    spin: useRef<SVGGElement>(null),
    loader: useRef<HTMLDivElement>(null),
    cur: useRef<HTMLSpanElement>(null),
    az: useRef<HTMLSpanElement>(null),
    scrollCue: useRef<HTMLDivElement>(null),
  };
  const { failed } = useAthleteScene({ modelUrl: athleteUrl, play: ready, refs });

  return (
    <section
      ref={refs.root}
      id="top"
      data-theme="dark"
      data-section="hero"
      className="ossa-hero"
      aria-label="OSSA — private performance house"
      style={{ height: `calc(100svh + ${SCROLL_LENGTH_VH}vh)` }}
    >
      <div ref={refs.pin} className="ossa-pin" data-3d={failed ? 'off' : 'on'}>
        <h1 className="ossa-sr">
          {HEADLINE_LEAD} {HEADLINE_WORD} — OSSA, a private performance house. Membership by application.
        </h1>

        <div className="ossa-layer ossa-grid" aria-hidden="true" />
        <HeroRings spinRef={refs.spin} />

        <HeroHeadline layer="back" />
        <div ref={refs.canvasHost} className="ossa-canvas-host" aria-hidden="true" />
        <HeroHeadline layer="front" />

        <div ref={refs.loader} className="ossa-loader ossa-mono" aria-hidden="true">
          <span>LOADING</span>
          <i />
        </div>

        <HeroHud refs={refs} onWatchClick={() => toSection('house')} />

        <div className="ossa-layer ossa-vignette" aria-hidden="true" />
        <div className="ossa-layer ossa-grain" aria-hidden="true" />
      </div>
    </section>
  );
}
