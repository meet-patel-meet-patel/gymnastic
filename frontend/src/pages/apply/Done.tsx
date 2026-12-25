import { useEffect, useRef, useState } from 'react';
import { Button } from '../../components/Button';
import { FormStage } from '../../components/form/FormStage';
import { useTakeOver } from '../../components/form/hooks';
import { club } from '../../content/club';
import { tiers } from '../../content/membership';
import { programmes, type ApplicationData } from '../../lib/apply';

function useHeading() {
  const heading = useRef<HTMLHeadingElement>(null);
  const takeOver = useTakeOver();
  useEffect(() => takeOver(heading.current), [takeOver]);
  return heading;
}

/** What was sent (not what was edited meanwhile). */
function What({ sent }: { sent: ApplicationData }) {
  const tier = tiers.find((t) => t.apply === sent.tier);
  const wanted = programmes.filter((p) => sent.programmes.includes(p.id));
  return (
    <ul className="apply-what" aria-label="Your application">
      {tier && <li>{tier.name}</li>}
      {wanted.map((p) => <li key={p.id}>{p.name}</li>)}
    </ul>
  );
}

/** The application has reached the club. */
export function Done({ sent, reference }: { sent: ApplicationData; reference: string }) {
  const heading = useHeading();
  return (
    <FormStage room="lounge" text="THANKS" words={<h1 ref={heading} tabIndex={-1} className="display">Thank you. We will write to you.</h1>}>
      <div className="form apply-step">
        <What sent={sent} />
        <p className="lead">We read every application and reply within two working days, to <strong className="apply-address">{sent.email.trim()}</strong>.</p>
        <p className="apply-reference">Your reference <strong className="num">{reference}</strong></p>
        <div className="form-send">
          <p>Would you like to see the club in the meantime?</p>
          <Button to="/visit" kind="line">Book a visit</Button>
        </div>
      </div>
    </FormStage>
  );
}

/** No backend is configured: nothing was sent, and the page says so. The application is ready as an email. */
export function Prepared({ sent, mailto, subject, body, onBack }: { sent: ApplicationData; mailto: string; subject: string; body: string; onBack: () => void }) {
  const heading = useHeading();
  const [copied, setCopied] = useState<'' | 'yes' | 'no'>('');
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`To: ${club.email}\nSubject: ${subject}\n\n${body}`);
      setCopied('yes');
    } catch {
      setCopied('no');
    }
  };
  return (
    <FormStage room="lounge" text="READY" words={<h1 ref={heading} tabIndex={-1} className="display">Your application is ready to send.</h1>}>
      <div className="form apply-step">
        <What sent={sent} />
        <p className="lead">
          This is a preview without an application service, so nothing has been sent yet. We prepared your application as an email to <strong>{club.email}</strong>. It should have opened in your email app. If it did not, use the buttons below.
        </p>
        <pre className="apply-letter" tabIndex={0} aria-label="Your application as an email">{body}</pre>
        <div className="form-send">
          <div className="apply-more">
            <Button href={mailto}>Open in email app</Button>
            <Button kind="line" onClick={() => void copy()}>{copied === 'yes' ? 'Copied' : 'Copy text'}</Button>
          </div>
          <p className={copied === 'no' ? 'form-waiting' : 'sr-only'} role="status">{copied === 'yes' ? 'Copied.' : copied === 'no' ? 'Copying did not work here. Select the text above and copy it.' : ''}</p>
          <button type="button" className="tlink" onClick={onBack}>Change my details</button>
        </div>
      </div>
    </FormStage>
  );
}
