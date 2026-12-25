import { useEffect, useRef, type ReactNode } from 'react';
import { goodnight } from '../stage/scenes';
import { useStage, useZone } from '../stage/Stage';
import { Still } from '../stage/Still';
import { Button } from './Button';
import './closing.css';

/** The end of every page: outside again, at night, in front of the letters. They go out one by one as you leave. */
export function Closing({ title = 'Come and see it.', text = 'A visit takes about 45 minutes. A coach shows you round, and you can try a session if you bring your kit.', to = '/visit', action = 'Book a visit', children }: { title?: string; text?: string; to?: string; action?: string; children?: ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  const { stage, state } = useStage();
  // after the pictures of the page itself
  useEffect(() => {
    const id = setTimeout(() => void stage?.load('door').then(() => Promise.all([stage.load('onyx'), stage.load('leaves')])), 1500);
    return () => clearTimeout(id);
  }, [stage]);
  useZone(ref, goodnight, true);
  return (
    <section ref={ref} className="closing" data-stage={state} aria-labelledby="closing-title">
      {state === 'off' && <Still name="door" />}
      <div className="closing-view">
        <div className="wrap closing-words">
          <h2 id="closing-title" className="display s-2">{title}</h2>
          <p className="lead">{text}</p>
          <Button to={to}>{action}</Button>
          {children}
        </div>
      </div>
    </section>
  );
}
