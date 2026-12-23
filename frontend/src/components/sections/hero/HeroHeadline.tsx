import { HEADLINE_LEAD, HEADLINE_WORD } from '@/content/hero';

/**
 * "Build on BONE". Rendered twice: `back` is solid behind the athlete,
 * `front` is a hairline outline passing in front of him.
 */
export function HeroHeadline({ layer }: { layer: 'back' | 'front' }) {
  return (
    <div className={`ossa-type ossa-type--${layer}`} aria-hidden="true">
      <span className="ossa-lead">{HEADLINE_LEAD}</span>
      <span className="ossa-bone">
        {HEADLINE_WORD.split('').map((c, i) => (
          <span className="ossa-ch" key={i}>
            {c}
          </span>
        ))}
      </span>
    </div>
  );
}
