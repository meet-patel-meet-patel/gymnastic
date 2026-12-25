import { Band } from '../../components/Band';
import { Button } from '../../components/Button';
import { Closing } from '../../components/Closing';
import { RoomHero } from '../../components/RoomHero';
import { promise } from '../../content/coaching';
import type { Opening } from '../../stage/scenes';
import { Log } from './Log';
import { Method } from './Method';
import { Voices } from './Voices';

const SCENE: Opening = { room: 'private', letters: { text: 'COACHING', z: 6, most: 6.4, gap: 0.13, behind: true }, who: 'coach', at: [3.7, 4.6], walk: 2.4 };

/** One coach, twelve weeks, written down: the promise, how it works, the page it is written on, and who does what. */
export default function Coaching() {
  return (
    <>
      <RoomHero scene={SCENE} title={<><span>One coach. Twelve weeks.</span> <span>Written down.</span></>} lead={promise.lead}>
        <Button to="/visit">Meet a coach</Button>
      </RoomHero>
      <Method />
      <Band id="notebook" focus="50% 70%" />
      <Log />
      <Voices />
      <Closing title={promise.closing} />
    </>
  );
}
