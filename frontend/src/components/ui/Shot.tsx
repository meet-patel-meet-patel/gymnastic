import { useRef } from 'react';
import { motion, useInView, useReducedMotion, useScroll, useTransform } from 'motion/react';
import { shots, type ShotId } from '@/content/shots';
import { EXPO, cn } from '@/lib/cn';

interface ShotProps {
  id: ShotId;
  /** `sizes` attribute: how wide the image renders. */
  sizes?: string;
  className?: string;
  /** Classes for the <img> itself (object-position, etc.). */
  imgClassName?: string;
  /** Drift against the scroll by this share of the frame height (0 = still). */
  parallax?: number;
  /** Uncover the frame with a wipe when it first enters view. */
  reveal?: boolean;
  priority?: boolean;
  /** Skip the monochrome grade. */
  colour?: boolean;
}

/**
 * Club photograph: AVIF/WebP at two widths, graded to warm monochrome,
 * with an optional scroll parallax and a one-time wipe reveal. The frame
 * (className) sets the size; the image covers it.
 */
export function Shot({ id, sizes = '100vw', className, imgClassName, parallax = 0, reveal = true, priority, colour }: ShotProps) {
  const ref = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start end', 'end start'] });
  const drift = useTransform(scrollYProgress, [0, 1], [`${-parallax * 100}%`, `${parallax * 100}%`]);
  const s = shots[id];
  const src = (w: number, f: 'avif' | 'webp') => `${import.meta.env.BASE_URL}photography/${id}-${w}.${f}`;
  const set = (f: 'avif' | 'webp') => `${src(800, f)} 800w, ${src(1600, f)} 1600w`;
  const still = reduce || !parallax;

  // watch the unclipped frame: a fully clipped element never reads as in view
  const seen = useInView(ref, { once: true, margin: '0px 0px -10% 0px' });
  const hidden = reveal && !reduce && !seen;

  return (
    <div ref={ref} className={cn('shot overflow-hidden bg-pit', !className?.includes('absolute') && 'relative', className)}>
      <motion.div
        className="absolute inset-0"
        initial={false}
        animate={{ clipPath: hidden ? 'inset(100% 0% 0% 0%)' : 'inset(0% 0% 0% 0%)' }}
        transition={{ duration: reduce ? 0 : 1.3, ease: EXPO }}
      >
      <motion.picture
        className="absolute inset-x-0 block"
        style={still ? { top: 0, bottom: 0 } : { top: `${-parallax * 100}%`, bottom: `${-parallax * 100}%`, y: drift }}
      >
        <source type="image/avif" srcSet={set('avif')} sizes={sizes} />
        <img
          src={src(1600, 'webp')}
          srcSet={set('webp')}
          sizes={sizes}
          width={s.w}
          height={s.h}
          alt={s.alt}
          loading={priority ? 'eager' : 'lazy'}
          decoding="async"
          className={cn('size-full object-cover', !colour && 'grade', imgClassName)}
        />
      </motion.picture>
      </motion.div>
    </div>
  );
}
