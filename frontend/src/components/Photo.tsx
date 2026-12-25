import type { CSSProperties } from 'react';
import { photos, type PhotoId } from '../content/photos';
import { asset } from '../lib/asset';
import { cx } from '../lib/media';
import './photo.css';

type Props = {
  id: PhotoId;
  /** How wide it is shown, for the browser to pick a file: e.g. "(min-width: 900px) 40vw, 90vw". */
  sizes: string;
  /** Shape of the frame, e.g. "4 / 5". Left out, the photograph keeps its own shape. */
  ratio?: string;
  /** Which part to keep when cropped, e.g. "50% 20%". */
  focus?: string;
  /** How far the picture drifts inside its frame while you scroll (0 to 1). */
  drift?: number;
  /** Empty when the text next to it already says what it shows. */
  alt?: string;
  eager?: boolean;
  /** Somebody photographed on black: no frame, and the lower edge melts into the page. */
  melt?: boolean;
  className?: string;
  style?: CSSProperties;
};

/** A photograph that drifts slightly inside its frame. */
export function Photo({ id, sizes, ratio, focus = '50% 50%', drift = 0.5, alt, eager = false, melt = false, className, style }: Props) {
  const p = photos[id];
  const widths = p.w >= 2400 ? [800, 1600, 2400] : [800, 1600];
  const set = (ext: string) => widths.map((w) => `${asset(`photos/${id}-${w}.${ext}`)} ${w}w`).join(', ');
  return (
    <div className={cx('photo', melt && 'photo-melt', className)} style={{ aspectRatio: ratio ?? `${p.w} / ${p.h}`, '--drift': drift, ...style } as CSSProperties}>
      <picture>
        <source type="image/avif" srcSet={set('avif')} sizes={sizes} />
        <img src={asset(`photos/${id}-1600.webp`)} srcSet={set('webp')} sizes={sizes} width={p.w} height={p.h} alt={alt ?? p.alt} loading={eager ? 'eager' : 'lazy'} decoding="async" style={{ objectPosition: focus }} />
      </picture>
    </div>
  );
}
