import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Band } from '../../components/Band';
import { Closing } from '../../components/Closing';
import { RoomHero } from '../../components/RoomHero';
import { priceNote, tiers, type TierId } from '../../content/membership';
import type { Opening } from '../../stage/scenes';
import { Join } from './Join';
import { Questions } from '../../components/Questions';
import { Tiers } from './Tiers';

const SCENE: Opening = { room: 'lounge', letters: { text: 'MEMBERSHIP', z: 7.4, most: 6, gap: 0.15, behind: true }, who: 'coach', at: [4.3, 4.9], walk: 3 };

/** The choice stays while the visitor looks at another page and comes back. */
let kept: { id: TierId; key: string } = { id: 'performance', key: '' };

/** `/membership#private` starts with that choice, and so do the older links with `?plates=3`. */
const asked = (search: string, hash: string) => (tiers.find((t) => t.id === hash.slice(1)) ?? tiers[Number(new URLSearchParams(search).get('plates')) - 1])?.id;

export default function Membership() {
  const { search, hash, key } = useLocation();
  const [id, setId] = useState<TierId>(() => (kept.key === key ? kept.id : (asked(search, hash) ?? kept.id)));
  const from = useRef(search + hash);
  useEffect(() => {
    if (from.current === search + hash) return;
    from.current = search + hash;
    const next = asked(search, hash);
    if (next) setId(next);
  }, [search, hash]);
  useEffect(() => {
    kept = { id, key };
  }, [id, key]);

  return (
    <>
      <RoomHero scene={SCENE} title="Three ways to train here." lead={priceNote} />
      <Tiers id={id} choose={setId} />
      <Band id="pull" focus="60% 40%">Every session is booked ahead, so nobody waits.</Band>
      <Join />
      <Questions title="Questions people ask first" />
      <Closing title="Not sure yet? See it first." text="You do not have to choose anything today. Come for 45 minutes, talk to a coach, and try a session if you bring your kit." />
    </>
  );
}
