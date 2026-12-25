import { Closing } from '../../components/Closing';
import { RoomHero } from '../../components/RoomHero';
import type { Opening } from '../../stage/scenes';
import { Hours } from './Hours';
import { Rooms } from './Rooms';
import { Rules } from './Rules';

const SCENE: Opening = { room: 'lounge', letters: { text: 'THE CLUB', z: 7.2, most: 5.4 }, walk: 3 };

export default function Club() {
  return (
    <>
      <RoomHero scene={SCENE} title="One place to train, and one to sit down afterwards." />
      <Rooms />
      <Hours />
      <Rules />
      <Closing />
    </>
  );
}
