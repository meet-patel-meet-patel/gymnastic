import { useLocation } from 'react-router-dom';
import { Button } from '../../components/Button';
import { RoomHero } from '../../components/RoomHero';
import type { Opening } from '../../stage/scenes';
import './notfound.css';

const SCENE: Opening = { room: 'track', letters: { text: '404', z: 6.4, most: 3.6 }, walk: 0 };

export default function NotFound() {
  const { pathname } = useLocation();
  return (
    <RoomHero scene={SCENE} className="notfound" title="There is no room here." lead={<>There is no page at <span className="notfound-path">{pathname}</span>. The link may be old, or a letter is out of place.</>}>
      <div className="notfound-ways">
        <Button to="/">Go to the home page</Button>
        <Button to="/visit" kind="line">Book a visit</Button>
      </div>
    </RoomHero>
  );
}
