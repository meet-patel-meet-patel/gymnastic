import { Button } from '../../components/Button';
import { rows, tiers, type TierId } from '../../content/membership';
import { useMedia } from '../../lib/media';
import './tiers.css';

/** The three memberships. The chosen one is lit; everything it gives you stands under it. */
export function Tiers({ id, choose }: { id: TierId; choose: (id: TierId) => void }) {
  const wide = useMedia('(min-width: 900px)');
  const chosen = tiers.find((t) => t.id === id)!;
  const pick = (t: (typeof tiers)[number]) => (
    <button type="button" className="tiers-pick" aria-pressed={t.id === id} onClick={() => choose(t.id)}>
      <span className="display strong tiers-name">{t.name}</span>
      <span className="tiers-line">{t.line}</span>
    </button>
  );
  const apply = (t: (typeof tiers)[number]) => <Button to={`/apply?tier=${t.id}`} kind={t.id === id ? 'onyx' : 'line'}>{`Apply for ${t.name}`}</Button>;

  return (
    <section className="solid tiers" aria-labelledby="tiers-title">
      {/* where the links from the home page arrive */}
      {tiers.map((t) => <span key={t.id} id={t.id} className="tiers-anchor" />)}
      <div className="wrap">
        <h2 id="tiers-title" className="sr-only">What each membership gives you</h2>
        {wide ? (
          <table className="tiers-table" data-chosen={id}>
            <caption className="sr-only">The three memberships side by side</caption>
            <thead>
              <tr>
                <td />
                {tiers.map((t) => <th key={t.id} scope="col" data-lit={t.id === id}>{pick(t)}</th>)}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r}>
                  <th scope="row">{r}</th>
                  {tiers.map((t) => <td key={t.id} data-lit={t.id === id}>{t.rows[r]}</td>)}
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td />
                {tiers.map((t) => <td key={t.id} data-lit={t.id === id}>{apply(t)}</td>)}
              </tr>
            </tfoot>
          </table>
        ) : (
          <>
            <div className="tiers-picks" role="group" aria-label="Choose a membership">{tiers.map((t) => <div key={t.id} data-lit={t.id === id}>{pick(t)}</div>)}</div>
            <div className="tiers-one" key={id}>
              <p className="lead">{chosen.text}</p>
              <dl>
                {rows.map((r) => (
                  <div key={r}>
                    <dt>{r}</dt>
                    <dd>{chosen.rows[r]}</dd>
                  </div>
                ))}
              </dl>
              {apply(chosen)}
            </div>
          </>
        )}
        <p className="sr-only" role="status">{`${chosen.name}: ${chosen.line}`}</p>
      </div>
    </section>
  );
}
