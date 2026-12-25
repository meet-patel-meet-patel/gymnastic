import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { clamp, cx, useHeight } from '../lib/media';
import { onFrame } from '../lib/scroll';
import { opening, type Opening } from '../stage/scenes';
import { useStage, useZone } from '../stage/Stage';
import { Still } from '../stage/Still';
import './roomhero.css';

type Props = {
  scene: Opening;
  title: ReactNode;
  lead?: ReactNode;
  children?: ReactNode;
  id?: string;
  className?: string;
};

/**
 * The opening of a page: you stand in the room it is about, its name in front of you in
 * lit stone. Scrolling takes you a few steps in, and the page slides over the picture.
 */
export function RoomHero({ scene, title, lead, children, id = 'page-title', className }: Props) {
  const ref = useRef<HTMLElement>(null);
  const since = useRef(0);
  const text = useRef<HTMLDivElement>(null);
  const words = useHeight(text);
  const { stage, state } = useStage();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!stage) return;
    since.current = 0;
    void Promise.all([stage.load(scene.room), stage.load('onyx'), scene.who && stage.load(scene.who)]).then(() => setOpen(true));
  }, [stage, scene]);
  // the words fade as you walk past them
  useEffect(
    () =>
      onFrame(() => {
        const el = ref.current;
        if (!el) return;
        const r = el.getBoundingClientRect();
        el.style.setProperty('--p', clamp(-r.top / Math.max(1, r.height - innerHeight), 0, 1.5).toFixed(4));
      }),
    [],
  );
  useZone(ref, (f, p, height) => {
    if (f.ready(scene.room) && f.ready('onyx') && (!scene.who || f.ready(scene.who))) since.current += f.dt;
    return opening(f, scene, (p * height) / Math.max(1, height - f.h), since.current, words.current);
  });

  return (
    <header ref={ref} className={cx('room', className)} data-stage={state} data-room={scene.room} data-open={open || state === 'off'} style={{ '--p': 0 } as CSSProperties}>
      <div className="room-view">
        {state === 'off' && <Still name={scene.room} />}
        {state === 'off' && scene.letters && <p className="room-letters" style={{ '--n': scene.letters.text.length } as CSSProperties} aria-hidden="true">{scene.letters.text}</p>}
        <div ref={text} className="wrap room-text">
          <h1 id={id} className="display s-2">{title}</h1>
          {(lead || children) && (
            <div className="room-more">
              {lead && <p className="lead">{lead}</p>}
              {children}
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
