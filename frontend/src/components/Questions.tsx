import { questions } from '../content/membership';
import './questions.css';

/** Opened and closed by the browser itself, one at a time. */
export function Questions({ title }: { title: string }) {
  return (
    <section className="solid questions" aria-labelledby="questions-title">
      <div className="wrap questions-grid">
        <h2 id="questions-title" className="display s-2">{title}</h2>
        <div>
          {questions.map((x, i) => (
            <details key={x.q} name="questions" className="question" open={i === 0}>
              <summary>
                <span>{x.q}</span>
                <i aria-hidden="true" />
              </summary>
              <p className="lead">{x.a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
