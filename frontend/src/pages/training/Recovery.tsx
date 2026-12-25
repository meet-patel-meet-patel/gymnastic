import { Band } from '../../components/Band';
import { Photo } from '../../components/Photo';
import type { Opening } from '../../stage/scenes';
import { DisciplinePage } from './parts';

const SCENE: Opening = { room: 'spa', letters: { text: 'RECOVERY', z: 7.6, most: 7.2, gap: 0.13, behind: true }, who: 'calm', at: [4.2, 4.9] };

export default function Recovery() {
  return (
    <DisciplinePage
      id="recovery"
      scene={SCENE}
      picture={<Photo id="breathe" melt drift={0.3} sizes="(min-width: 860px) 40vw, 100vw" />}
      say={['Booked like training.', 'It is training.']}
      hour="Hot, cold, quiet. Three times."
      note="Every slab is one stay. Its height is the temperature, from 4 °C in the plunge to 85 °C in the sauna."
      band={<Band id="plunge" focus="60% 60%">Four degrees. Two minutes at most.</Band>}
      next={{ id: 'strength', say: 'Rested? The platform is free.' }}
      closing={{ title: 'Come and warm up.', text: 'A visit takes about 45 minutes. A coach shows you the sauna, the plunge and the quiet room, and talks through your week with you.' }}
    />
  );
}
