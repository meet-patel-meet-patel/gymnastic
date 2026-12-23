import type { Ref } from 'react';
import { LABEL_LEFT, LABEL_RIGHT, TAGLINE, TICKER, TOTAL_VIEWS, WATCH_LABEL } from '@/content/hero';

export const pad2 = (n: number) => String(n).padStart(2, '0');

export interface HeroHudRefs {
  top: Ref<HTMLDivElement>;
  tick: Ref<HTMLDivElement>;
  cur: Ref<HTMLSpanElement>;
  az: Ref<HTMLSpanElement>;
  scrollCue: Ref<HTMLDivElement>;
}

/** Overlay: corner labels, tagline + watch button, scroll cue, view counter, ticker. */
export function HeroHud({ refs, onWatchClick }: { refs: HeroHudRefs; onWatchClick?: () => void }) {
  return (
    <div className="ossa-hud">
      {/* the site Nav sits here; this spacer is measured to centre the figure below it */}
      <div ref={refs.top} className="ossa-top" aria-hidden="true" />

      <span className="ossa-label ossa-label--l ossa-mono ossa-r">{LABEL_LEFT}</span>
      <span className="ossa-label ossa-label--r ossa-mono ossa-r">{LABEL_RIGHT}</span>

      <div className="ossa-bl">
        <p className="ossa-tag ossa-mono ossa-r">{TAGLINE}</p>
        <button type="button" className="ossa-watch ossa-r" onClick={onWatchClick} aria-label={WATCH_LABEL.toLowerCase()}>
          <span className="ossa-play" aria-hidden="true">
            <svg className="ossa-ring" viewBox="0 0 100 100" fill="none" stroke="currentColor" strokeWidth="0.8">
              <circle cx="50" cy="50" r="49" strokeDasharray="1.5 5" />
            </svg>
            <svg className="tri" viewBox="0 0 14 14">
              <path d="M1 0.5 13 7 1 13.5z" />
            </svg>
          </span>
          <span className="wl ossa-mono">{WATCH_LABEL}</span>
        </button>
      </div>

      <div ref={refs.scrollCue} className="ossa-scroll ossa-r" aria-hidden="true">
        <span className="c" />
        <span className="l" />
        <span className="t">SCROLL</span>
      </div>

      <div className="ossa-count ossa-r" aria-hidden="true">
        <div className="ossa-count-n">
          <span className="cwrap">
            <span ref={refs.cur} className="cur">
              01
            </span>
          </span>
          <span className="sep">/</span>
          <span className="tot">{pad2(TOTAL_VIEWS)}</span>
        </div>
        <div className="ossa-az ossa-mono">
          AZIMUTH <span ref={refs.az}>000</span>°
        </div>
      </div>

      <HeroTicker tickRef={refs.tick} />
    </div>
  );
}

function HeroTicker({ tickRef }: { tickRef: Ref<HTMLDivElement> }) {
  const items = TICKER.map(([k, v]) => (
    <span className="ossa-tick-item ossa-mono" key={k}>
      {k} <b>{v}</b>
    </span>
  ));
  return (
    <div ref={tickRef} className="ossa-tick ossa-r" aria-hidden="true">
      <div className="ossa-tick-track">
        <div className="ossa-tick-set">{items}</div>
        <div className="ossa-tick-set">{items}</div>
      </div>
    </div>
  );
}
