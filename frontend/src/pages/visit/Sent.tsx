import { useEffect, useRef } from 'react';
import { FormStage } from '../../components/form/FormStage';
import { useTakeOver } from '../../components/form/hooks';
import { club } from '../../content/club';
import { disciplines } from '../../content/training';
import { fullDate, visitTimes } from '../../lib/dates';
import type { VisitRequest } from '../../lib/visit';
import { signFor } from './Visit';

/** The day stands in light, and what was sent beside it (not what was edited meanwhile). */
export function Sent({ request, day, reference, onAgain }: { request: VisitRequest; day?: Date; reference: string | null; onAgain: () => void }) {
  const title = useRef<HTMLHeadingElement>(null);
  const takeOver = useTakeOver();
  useEffect(() => takeOver(title.current), [takeOver]);
  const time = visitTimes.find((t) => t.id === request.time);
  const demo = reference === null;
  const training = disciplines.filter((d) => request.interests.includes(d.name)).map((d) => d.name);
  const heading = demo ? 'Request not sent.' : 'Request sent.';

  return (
    <FormStage room="door" text={signFor(day)} label={heading} words={<h1 ref={title} tabIndex={-1} className="display">{heading}</h1>}>
      <div className="visit-sent">
        <p className="visit-when">{day && fullDate.format(day)}{time && `, ${time.phrase}`}</p>
        {time && <p className="num">{time.hours}{training.length > 0 && `. You want to train ${training.join(', ').toLowerCase().replace(/, ([^,]*)$/, ' and $1')}.`}</p>}
        {demo ? (
          <p className="lead">This is a preview without a booking inbox, so nothing left this page. On the live site we would confirm by email to <strong>{request.email}</strong> {club.replyTime}.</p>
        ) : (
          <>
            <p className="lead">We confirm by email to <strong>{request.email}</strong> {club.replyTime}.</p>
            <p className="visit-ref">Your reference <strong className="num">{reference}</strong></p>
          </>
        )}
        <p><button type="button" className="tlink" onClick={onAgain}>{demo ? 'Change details' : 'Send another request'}</button></p>
      </div>
    </FormStage>
  );
}
