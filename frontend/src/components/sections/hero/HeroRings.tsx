import type { Ref } from 'react';
import { STATURE_M } from '@/content/hero';

const TICKS = Array.from({ length: 72 }, (_, i) => {
  const a = (i * 5 * Math.PI) / 180;
  const major = i % 6 === 0;
  const r1 = 500;
  const r2 = major ? 472 : i % 2 === 0 ? 487 : 492;
  return { i, a, major, r1, r2 };
});

/** Technical measurement graphics: rings, degree ticks, crosshair, stature dimension line. */
export function HeroRings({ spinRef }: { spinRef: Ref<SVGGElement> }) {
  return (
    <svg className="ossa-rings" viewBox="-500 -500 1000 1000" fill="none" stroke="currentColor" aria-hidden="true" data-r="rings">
      <g opacity={0.5}>
        <circle r={900} strokeWidth={0.7} opacity={0.18} />
        <circle r={690} strokeWidth={0.8} strokeDasharray="2 12" opacity={0.5} />
      </g>
      <g ref={spinRef}>
        <circle r={500} strokeWidth={0.9} opacity={0.4} />
        {TICKS.map(({ i, a, major, r1, r2 }) => (
          <line
            key={i}
            x1={Math.sin(a) * r1}
            y1={-Math.cos(a) * r1}
            x2={Math.sin(a) * r2}
            y2={-Math.cos(a) * r2}
            strokeWidth={major ? 1.4 : 0.8}
            opacity={major ? 0.7 : 0.38}
          />
        ))}
        {[0, 90, 180, 270].map((d) => {
          const a = (d * Math.PI) / 180;
          return (
            <text key={d} x={Math.sin(a) * 448} y={-Math.cos(a) * 448 + 4} fontSize={12} textAnchor="middle" opacity={0.6}>
              {String(d).padStart(3, '0')}
            </text>
          );
        })}
      </g>
      <circle r={400} strokeWidth={0.8} strokeDasharray="1 7" opacity={0.45} />
      <circle r={290} strokeWidth={0.8} opacity={0.2} />
      <circle r={150} strokeWidth={0.8} opacity={0.2} />
      <g opacity={0.2} strokeWidth={0.8}>
        <line x1={-760} x2={760} y1={0} y2={0} />
        <line x1={0} x2={0} y1={-760} y2={760} />
      </g>
      <g className="g" stroke="currentColor" strokeWidth={1}>
        <circle r={3.5} fill="currentColor" stroke="none" />
        <line x1={-14} x2={14} y1={0} y2={0} />
        <line x1={0} x2={0} y1={-14} y2={14} />
      </g>
      {/* stature dimension line (head → sole) */}
      <g>
        <line x1={-342} x2={-342} y1={-500} y2={500} strokeWidth={0.9} opacity={0.5} />
        {Array.from({ length: 11 }, (_, i) => (
          <line key={i} x1={-352} x2={i % 5 === 0 ? -332 : -342} y1={-500 + i * 100} y2={-500 + i * 100} strokeWidth={0.9} opacity={0.55} />
        ))}
        <text transform="translate(-364 0) rotate(-90)" fontSize={12} textAnchor="middle" opacity={0.7}>
          {`STATURE ${STATURE_M.toFixed(2)} M`}
        </text>
      </g>
    </svg>
  );
}
