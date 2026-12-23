import { photography } from '@/content/photography';
import { cn } from '@/lib/cn';

interface PhotoProps {
  /** Key into `content/photography.ts`. */
  slot: string;
  /** Aspect ratio, CSS syntax: "4 / 5". */
  ratio?: string;
  /** Two-letter monogram used by the contact-print placeholder. */
  initials?: string;
  /** Mono caption for the placeholder. */
  caption?: string;
  tone?: 'ink' | 'bottle' | 'bone';
  className?: string;
  priority?: boolean;
}

const TONES = {
  ink: 'bg-[radial-gradient(120%_90%_at_30%_15%,#34322c_0%,#171815_55%,#0d0e0c_100%)] text-bone',
  bottle: 'bg-[radial-gradient(120%_90%_at_30%_15%,#2d4638_0%,#16251e_58%,#0d1612_100%)] text-bone',
  bone: 'bg-[radial-gradient(120%_90%_at_30%_15%,#f4f0e5_0%,#e6e0d1_55%,#cfc8b6_100%)] text-ink',
} as const;

/**
 * Photograph slot. Renders the registered asset when there is one; otherwise
 * an art-directed contact-print placeholder, so unfinished imagery reads as a
 * deliberate frame rather than a broken one.
 */
export function Photo({ slot, ratio = '4 / 5', initials, caption, tone = 'ink', className, priority }: PhotoProps) {
  const asset = photography[slot];
  return (
    <div className={cn('relative isolate overflow-hidden', !asset && TONES[tone], className)} style={{ aspectRatio: ratio }}>
      {asset ? (
        <img
          src={asset.src}
          alt={asset.alt}
          width={asset.width}
          height={asset.height}
          loading={priority ? 'eager' : 'lazy'}
          decoding="async"
          className="size-full object-cover"
          style={{ objectPosition: asset.position }}
        />
      ) : (
        <div role="img" aria-label={caption ?? 'Photograph to be commissioned'} className="grain absolute inset-0">
          <div className="hatch absolute inset-0 opacity-[0.07]" />
          <span className="label absolute left-4 top-4 opacity-70">Ossa</span>
          <span className="label absolute right-4 top-4 opacity-70">{slot.replace(/-/g, ' / ')}</span>
          <span
            className="display absolute inset-0 grid place-items-center italic opacity-[0.92]"
            style={{ fontSize: 'min(34vw, 15rem)', letterSpacing: '-0.06em' }}
            aria-hidden="true"
          >
            {initials ?? 'O'}
          </span>
          <span className="label absolute bottom-4 left-4 right-4 flex items-center justify-between gap-4 opacity-70">
            <span>{caption ?? 'Portrait to be commissioned'}</span>
            <span aria-hidden="true">+</span>
          </span>
        </div>
      )}
    </div>
  );
}
