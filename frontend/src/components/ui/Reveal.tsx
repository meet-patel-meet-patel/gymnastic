import { createElement, Fragment, useRef, type ReactNode } from "react";
import {
  motion,
  useInView,
  useReducedMotion,
  useScroll,
  useTransform,
  type MotionValue,
} from "motion/react";
import { EXPO, cn, groupTokens, tokenise } from "@/lib/cn";

type Tag = "h1" | "h2" | "h3" | "h4" | "p" | "div" | "span";

interface RevealTextProps {
  text: string;
  as?: Tag;
  className?: string;
  /** Seconds before the first word moves. */
  delay?: number;
  /** Seconds between words. */
  step?: number;
  /** Hold the animation until this is true (e.g. the intro finishing). */
  when?: boolean;
}

/**
 * Masked word-by-word headline reveal. Wrap a phrase in *asterisks* to set it
 * in italic. Each word rises out of its own clipping line.
 */
export function RevealText({
  text,
  as = "div",
  className,
  delay = 0,
  step = 0.06,
  when = true,
}: RevealTextProps) {
  const ref = useRef<HTMLElement>(null);
  const inView = useInView(ref, { once: true, margin: "0px 0px -12% 0px" });
  const reduce = useReducedMotion();
  const show = inView && when;
  const groups = groupTokens(tokenise(text));

  return createElement(
    as,
    { ref, className },
    groups.map((group, gi) => (
      <Fragment key={gi}>
        {gi > 0 ? " " : null}
        <span className="whitespace-nowrap">
          {group.map(({ t, i }) => (
            <span
              key={i}
              className="inline-block overflow-hidden pb-[0.3em] -mb-[0.3em] pt-[0.08em] -mt-[0.08em] align-bottom"
            >
              <motion.span
                className={cn(
                  "inline-block will-change-transform",
                  t.italic && "italic",
                )}
                initial={reduce ? false : { y: "112%" }}
                animate={show || reduce ? { y: "0%" } : { y: "112%" }}
                transition={{
                  duration: 1.05,
                  ease: EXPO,
                  delay: delay + i * step,
                }}
              >
                {t.word}
              </motion.span>
            </span>
          ))}
        </span>
      </Fragment>
    )),
  );
}

/** Fade + rise on entering the viewport. */
export function FadeUp({
  children,
  className,
  delay = 0,
  y = 28,
  when = true,
  as = "div",
}: {
  children: ReactNode;
  className?: string;
  delay?: number;
  y?: number;
  when?: boolean;
  as?: "div" | "p" | "li" | "span";
}) {
  const reduce = useReducedMotion();
  const Comp = motion[as];
  return (
    <Comp
      className={className}
      initial={reduce ? false : { opacity: 0, y }}
      whileInView={when ? { opacity: 1, y: 0 } : undefined}
      viewport={{ once: true, margin: "0px 0px -8% 0px" }}
      transition={{ duration: 1, ease: EXPO, delay }}
    >
      {children}
    </Comp>
  );
}

/**
 * Paragraph whose words light up with scroll, from ash to full ink.
 * Used for the doctrine — the reader's pace sets the reading pace.
 */
export function ScrubText({
  text,
  className,
}: {
  text: string;
  className?: string;
}) {
  const ref = useRef<HTMLParagraphElement>(null);
  const reduce = useReducedMotion();
  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ["start 0.82", "end 0.5"],
  });
  const groups = groupTokens(tokenise(text));
  const count = groups.reduce((n, g) => n + g.length, 0);

  return (
    <p ref={ref} className={className}>
      {groups.map((group, gi) => (
        <Fragment key={gi}>
          {gi > 0 ? " " : null}
          <span className="whitespace-nowrap">
            {group.map(({ t, i }) => (
              <ScrubWord
                key={i}
                progress={scrollYProgress}
                from={i / count}
                to={(i + 1) / count}
                italic={t.italic}
                still={!!reduce}
              >
                {t.word}
              </ScrubWord>
            ))}
          </span>
        </Fragment>
      ))}
    </p>
  );
}

function ScrubWord({
  progress,
  from,
  to,
  italic,
  still,
  children,
}: {
  progress: MotionValue<number>;
  from: number;
  to: number;
  italic: boolean;
  still: boolean;
  children: ReactNode;
}) {
  const opacity = useTransform(
    progress,
    [from, Math.min(to + 0.04, 1)],
    [0.16, 1],
  );
  return (
    <motion.span
      className={cn(italic && "italic")}
      style={still ? undefined : { opacity }}
    >
      {children}
    </motion.span>
  );
}
