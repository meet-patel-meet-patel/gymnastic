import { TextLink } from '../../components/Button';
import { promise, voices } from '../../content/coaching';
import './voices.css';

/** Who does what, line by line. */
export function Voices() {
  return (
    <section className="solid voices" aria-labelledby="voices-title">
      <h2 id="voices-title" className="sr-only">Who does what</h2>
      <ul className="voices-list">
        {voices.map((v) => (
          <li key={v.coach} className="wrap">
            <p className="display voices-coach">{v.coach}</p>
            <p className="lead voices-you">{v.you}</p>
          </li>
        ))}
      </ul>
      <p className="wrap voices-foot">{promise.often} <TextLink to="/membership">{promise.oftenLink}</TextLink></p>
    </section>
  );
}
