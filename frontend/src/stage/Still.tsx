import { asset } from '../lib/asset';
import type { RoomId } from './rooms';

type Shapes = [media: string, file: string][];

/** The rooms are photographs without words: an upright one, and `wide` for every other screen. */
const ROOM: Shapes = [['(max-aspect-ratio: 4/5)', 'tall']];

/**
 * `still` is the first screen of the home page as it looks on the stage. Its letters reach
 * almost from edge to edge, so there is one for every shape of screen, never wider than
 * the screen itself: it may lose a strip above or below, but nothing at the sides.
 */
const FIRST: Shapes = [
  ['(max-aspect-ratio: 31/50)', 'slim'],
  ['(max-aspect-ratio: 19/20)', 'tall'],
  ['(max-aspect-ratio: 61/50)', 'square'],
  ['(max-aspect-ratio: 31/20)', 'broad'],
];

/** A room as a still photograph, for screens without the stage. */
export function Still({ name }: { name: RoomId | 'still' }) {
  const file = (shape: string, ext: string) => asset(`stage/${name}-${shape}.${ext}`);
  const first = name === 'still';
  return (
    <picture className="still" data-first={first || undefined} aria-hidden="true">
      {(first ? FIRST : ROOM).flatMap(([media, shape]) => ['avif', 'webp'].map((ext) => <source key={shape + ext} media={media} type={`image/${ext}`} srcSet={file(shape, ext)} />))}
      <source type="image/avif" srcSet={file('wide', 'avif')} />
      <img src={file('wide', 'webp')} alt="" loading={first ? 'eager' : 'lazy'} decoding="async" />
    </picture>
  );
}
