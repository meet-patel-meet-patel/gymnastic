import { useCallback, useEffect, useState } from 'react';
import { errorText, useSlow } from '../lib/api';
import type { StaffUser } from '../lib/api/ossa-api';
import { client, remember, wasHere } from './client';
import { Desk } from './Desk';
import { Frame, SignIn } from './SignIn';

type Door =
  | { at: 'asking' }
  | { at: 'closed'; why?: string }
  | { at: 'open'; user: StaffUser }
  | { at: 'stuck'; why: string };

/** The admin panel. Whoever is signed in sees the requests; everyone else sees the way in. */
export function Admin() {
  const [door, setDoor] = useState<Door>(() => ({ at: client && wasHere() ? 'asking' : 'closed' }));
  const slow = useSlow(door.at === 'asking', 3000);

  const ask = useCallback(async () => {
    if (!client) return;
    setDoor({ at: 'asking' });
    try {
      if (await client.resume()) return setDoor({ at: 'open', user: (await client.me()).user });
      remember(false);
      setDoor({ at: 'closed' });
    } catch (e) {
      setDoor({ at: 'stuck', why: errorText(e) });
    }
  }, []);
  const leave = useCallback((why?: string) => {
    remember(false);
    setDoor({ at: 'closed', why });
  }, []);

  useEffect(() => {
    if (door.at === 'asking') void ask();
    else client?.wake().catch(() => undefined); // the server may be asleep: wake it while somebody types
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the page opens
  }, []);

  if (!client) return <Frame title="MEET admin"><p>This page needs the server, and this copy of the site does not know its address (VITE_API_URL).</p></Frame>;
  if (door.at === 'open') return <Desk user={door.user} onEnd={leave} />;
  if (door.at === 'asking') return <Frame title="MEET admin"><p role="status">{slow ? 'Our server is waking up. This can take up to a minute.' : 'Loading…'}</p></Frame>;
  if (door.at === 'stuck') {
    return (
      <Frame title="MEET admin">
        <p className="box box-bad" role="alert">{door.why}</p>
        <button type="button" className="btn btn-main" onClick={() => void ask()}>Try again</button>
      </Frame>
    );
  }
  return (
    <SignIn
      client={client}
      why={door.why}
      onIn={(user) => {
        remember(true);
        setDoor({ at: 'open', user });
      }}
    />
  );
}
