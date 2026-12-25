import { Band } from '../../components/Band';
import { Closing } from '../../components/Closing';
import { Doors } from './Doors';
import { Week } from './Week';

export default function Training() {
  return (
    <>
      <Doors />
      <Week />
      <Band id="team" focus="64% 100%">Small groups. The coach sees every set.</Band>
      <Closing title="Come and see all three." text="A visit takes about 45 minutes. A coach shows you the platforms, the track and the recovery rooms, and talks through your week with you." />
    </>
  );
}
