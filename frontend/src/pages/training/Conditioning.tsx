import { Band } from '../../components/Band';
import { Photo } from '../../components/Photo';
import type { Opening } from '../../stage/scenes';
import { DisciplinePage } from './parts';

const SCENE: Opening = { room: 'track', letters: { text: 'CONDITIONING', z: 7.9, most: 7.3, gap: 0.1, behind: true }, who: 'woman', at: [4.3, 5] };

export default function Conditioning() {
  return (
    <DisciplinePage
      id="conditioning"
      scene={SCENE}
      picture={<Photo id="carry" melt drift={0.3} sizes="(min-width: 860px) 40vw, 100vw" />}
      say={['Your own target.', 'Not the person next to you.']}
      hour="Forty-five minutes on the track."
      note="Every slab is one effort. Its height is how hard it is, out of ten."
      band={<Band id="sled" focus="40% 60%">Paced to a target. Not to exhaustion.</Band>}
      next={{ id: 'recovery', say: 'You get stronger while you rest.' }}
      closing={{ title: 'Come and find your pace.', text: 'A visit takes about 45 minutes. A coach shows you the track, the sleds and the rowers, and you can try a session if you bring your kit.' }}
    />
  );
}
