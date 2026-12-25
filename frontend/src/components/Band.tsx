import type { ReactNode } from 'react';
import type { PhotoId } from '../content/photos';
import { Depth } from '../lib/depth';
import { Photo } from './Photo';
import './band.css';

/** A photograph from edge to edge, melting into the page, with one sentence on it. */
export function Band({ id, focus, children }: { id: PhotoId; focus?: string; children?: ReactNode }) {
  return (
    <section className="solid band">
      <div className="band-frame">
        <Depth z={-0.18} className="band-picture"><Photo id={id} ratio="auto" focus={focus} drift={0} sizes="100vw" /></Depth>
      </div>
      {children && <p className="wrap display band-words">{children}</p>}
    </section>
  );
}
