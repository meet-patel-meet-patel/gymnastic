import { Band } from '../../components/Band';
import { Photo } from '../../components/Photo';
import type { Opening } from '../../stage/scenes';
import { DisciplinePage } from './parts';

const SCENE: Opening = { room: 'hall', letters: { text: 'STRENGTH', z: 7.5, most: 6.3, gap: 0.14, behind: true }, who: 'strong', at: [4.1, 4.8] };

export default function Strength() {
  return (
    <DisciplinePage
      id="strength"
      scene={SCENE}
      picture={<Photo id="squat" className="disc-wide" melt drift={0.2} sizes="(min-width: 860px) 50vw, 100vw" />}
      say={['The load rises', 'when the technique holds.']}
      hour="An hour on the platform."
      note="Every slab is one set. Its height is the load, measured against your best single lift."
      band={<Band id="bar" focus="42% 50%">A platform to yourself, for the whole hour.</Band>}
      next={{ id: 'conditioning', say: 'Lifting makes you strong. Intervals keep you going.' }}
      closing={{ title: 'Come and load the bar.', text: 'A visit takes about 45 minutes. A coach shows you the platforms, and you can try a session if you bring your kit.' }}
    />
  );
}
