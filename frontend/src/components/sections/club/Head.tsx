import type { ReactNode } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { EXPO, cn } from '@/lib/cn';

/** Gold eyebrow with a short rule, as on every club section. */
export function Eyebrow({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <p className={cn('label flex items-center gap-3 text-gold', className)}>
      <span aria-hidden="true" className="h-px w-8 bg-current" />
      {children}
    </p>
  );
}

/** A word set in the gold block. */
export const Gold = ({ children }: { children: ReactNode }) => <span className="gold-block">{children}</span>;

/** Section headline: rises line by line out of its own mask once the headline enters view. */
export function Headline({ lines, className, as = 'h2' }: { lines: ReadonlyArray<ReactNode>; className?: string; as?: 'h2' | 'h3' }) {
  const reduce = useReducedMotion();
  const Tag = as === 'h2' ? motion.h2 : motion.h3;
  return (
    <Tag
      className={cn('headline', className)}
      initial={reduce ? false : 'hidden'}
      whileInView="shown"
      viewport={{ once: true, margin: '0px 0px -10% 0px' }}
      transition={{ staggerChildren: 0.09 }}
    >
      {lines.map((line, i) => (
        <span key={i} className="block overflow-hidden pb-[0.08em]">
          <motion.span className="block" variants={{ hidden: { y: '105%' }, shown: { y: '0%', transition: { duration: 1.1, ease: EXPO, delay: i * 0.09 } } }}>
            {line}
          </motion.span>
        </span>
      ))}
    </Tag>
  );
}
