import { Closing } from '../../components/Closing';
import { Coach } from './Coach';
import { Walk } from './Walk';

export default function Home() {
  return (
    <>
      <Walk />
      <Coach />
      <Closing title="Come and see it." />
    </>
  );
}
