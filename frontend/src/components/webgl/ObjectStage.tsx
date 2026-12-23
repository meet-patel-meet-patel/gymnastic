import { Suspense, lazy, useState } from 'react';
import { cn } from '@/lib/cn';
import type { ObjectStageProps } from './ObjectStageImpl';

// three.js is only fetched when a stage mounts, keeping it out of the entry chunk.
const Impl = lazy(() => import('./ObjectStageImpl'));

/** A still ring — shown while three.js loads, or if WebGL is unavailable. */
function Poster({ className }: { className?: string }) {
  return (
    <div className={cn('grid place-items-center', className)} aria-hidden="true">
      <svg viewBox="0 0 200 200" className="size-[min(70%,26rem)] text-bone/80" fill="none">
        <circle cx="100" cy="100" r="92" stroke="currentColor" strokeWidth="1" />
        <circle cx="100" cy="100" r="64" stroke="#bfa06a" strokeWidth="14" strokeDasharray="1.8 6.3" opacity="0.8" />
        <circle cx="100" cy="100" r="9" fill="currentColor" />
      </svg>
    </div>
  );
}

export function ObjectStage(props: ObjectStageProps) {
  const [failed, setFailed] = useState(false);
  if (failed) return <Poster className={props.className} />;
  return (
    <Suspense fallback={<Poster className={props.className} />}>
      <Impl {...props} onFail={() => setFailed(true)} />
    </Suspense>
  );
}
