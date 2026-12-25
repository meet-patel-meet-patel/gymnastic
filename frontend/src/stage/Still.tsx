import { asset } from '../lib/asset';
import type { RoomId } from './rooms';

/** A room as a still photograph, for screens without the stage. `still` is the first screen of the home page as it looks on the stage. */
export function Still({ name }: { name: RoomId | 'still' }) {
  const file = (size: string, ext: string) => asset(`stage/${name}-${size}.${ext}`);
  return (
    <picture className="still" aria-hidden="true">
      <source media="(max-aspect-ratio: 4/5)" type="image/avif" srcSet={file('tall', 'avif')} />
      <source media="(max-aspect-ratio: 4/5)" type="image/webp" srcSet={file('tall', 'webp')} />
      <source type="image/avif" srcSet={file('wide', 'avif')} />
      <img src={file('wide', 'webp')} alt="" loading="lazy" decoding="async" />
    </picture>
  );
}
