import { useEffect, useState } from 'react';
import { onlineChanged, onlineDraft, onlineRequest } from './classOnlineView';

/** The box's draft and the server's count of who a change reaches (`readAffected()`, read
 *  once as the box opens), for `OnlineBox` under a time slot and for a class's panel on the
 *  Calendar, whose Save is in the panel's foot. `holder`: the time slot or the class as the
 *  server last sent it. `active`: the box is open; each time it opens the draft starts from
 *  `holder` and the count is read again. */
export function useOnlineDraft(holder, readAffected, active = true) {
  const [draft, setDraft] = useState(() => onlineDraft(holder));
  const [affected, setAffected] = useState(null);
  const [was, setWas] = useState(active);
  if (active !== was) {
    setWas(active);
    if (active) {
      setDraft(onlineDraft(holder));
      setAffected(null);
    }
  }
  useEffect(() => {
    if (!active) return undefined;
    let live = true;
    Promise.resolve()
      .then(() => readAffected())
      .then(
        (res) => {
          if (live) setAffected(res.data);
        },
        // Without the count the box still says who is not told.
        () => undefined,
      );
    return () => {
      live = false;
    };
    // Read once each time the box opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);
  return { draft, setDraft, affected, body: onlineRequest(draft), changed: onlineChanged(holder, draft) };
}
