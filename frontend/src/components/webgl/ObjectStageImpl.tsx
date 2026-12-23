import { useEffect, useRef, useState } from 'react';
import { useReducedMotion, type MotionValue } from 'motion/react';
import type { ObjectKind } from '@/content/programmes';
import { Stage, type StageVariant } from './Stage';

export interface ObjectStageProps {
  kind: ObjectKind;
  variant: StageVariant;
  /** 0 → 1 scroll progress that drives the hero choreography. */
  progress?: MotionValue<number>;
  /** Hero: hold the reveal until this turns true (e.g. after the intro). */
  play?: boolean;
  className?: string;
  onFail?: () => void;
}

async function loadFonts(): Promise<void> {
  try {
    await Promise.all([
      document.fonts.load('500 40px "DM Mono"'),
      document.fonts.load('italic 500 120px "Bodoni Moda Variable"'),
    ]);
  } catch {
    /* fonts are best-effort; the canvas falls back to system faces */
  }
}

/** Mounts a Stage on a canvas and keeps it sized, paused offscreen, and in sync. */
export default function ObjectStageImpl({ kind, variant, progress, play = true, className, onFail }: ObjectStageProps) {
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const stage = useRef<Stage | null>(null);
  const latestKind = useRef(kind);
  const reduce = useReducedMotion();
  const [ready, setReady] = useState(false);

  latestKind.current = kind;

  useEffect(() => {
    const host = wrap.current;
    const el = canvas.current;
    if (!host || !el) return;
    let cancelled = false;
    let io: IntersectionObserver | null = null;
    let ro: ResizeObserver | null = null;
    let onPointer: ((e: PointerEvent) => void) | null = null;

    void (async () => {
      await loadFonts();
      if (cancelled) return;
      try {
        const s = new Stage(el, { variant, kind: latestKind.current, reduceMotion: !!reduce });
        stage.current = s;
        const r = host.getBoundingClientRect();
        s.resize(r.width, r.height);
        ro = new ResizeObserver(([entry]) => {
          if (entry) s.resize(entry.contentRect.width, entry.contentRect.height);
        });
        ro.observe(host);
        io = new IntersectionObserver(([entry]) => s.setVisible(!!entry?.isIntersecting), { rootMargin: '10% 0px' });
        io.observe(host);
        onPointer = (e: PointerEvent) => {
          s.setPointer((e.clientX / window.innerWidth) * 2 - 1, (e.clientY / window.innerHeight) * 2 - 1);
        };
        window.addEventListener('pointermove', onPointer, { passive: true });
        setReady(true);
      } catch (err) {
        console.warn('[OSSA] WebGL stage unavailable', err);
        onFail?.();
      }
    })();

    return () => {
      cancelled = true;
      io?.disconnect();
      ro?.disconnect();
      if (onPointer) window.removeEventListener('pointermove', onPointer);
      stage.current?.dispose();
      stage.current = null;
      setReady(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [variant, reduce]);

  useEffect(() => {
    stage.current?.setKind(kind);
  }, [kind]);

  useEffect(() => {
    stage.current?.setPlay(play);
  }, [play, ready]);

  useEffect(() => {
    if (!progress) return;
    stage.current?.setScroll(progress.get());
    return progress.on('change', (v) => stage.current?.setScroll(v));
  }, [progress, ready]);

  return (
    <div ref={wrap} className={className}>
      <canvas
        ref={canvas}
        aria-hidden="true"
        className="size-full touch-pan-y transition-opacity duration-1000"
        style={{ opacity: ready ? 1 : 0 }}
      />
    </div>
  );
}
