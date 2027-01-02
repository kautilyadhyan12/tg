import { useRef, useState } from 'react';
import { staffHoursService } from '../../api/staffHoursApi';
import { errorText } from '../../api/orgsApi';
import { bookingsAsked, endingMark } from './bookingsEndView';
import { classAfter, seenClass, taughtDone } from './staffWorkView';

/** Sends what is said about classes that have started (ROADMAP 32b-i), and holds the question of the bookings that one which
 *  did not take place would end (`ends`, answered by `confirm` or `back`). `onDone(text, c, rest, group)` once it is saved:
 *  what was done, `c` the class as it now is, `rest` each other class settled with it and its own words, `group` what the press was sent with.
 *  `onStale()` when the server refused, so that the page reads what is there now. */
export function useCorrection({ gymId, clockFormat, onDone, onStale }) {
  const [busy, setBusy] = useState(false);
  // Two presses in one instant both find `busy` false: this one is true from the first.
  const sending = useRef(false);
  const [refused, setRefused] = useState(null);
  const [ends, setEnds] = useState(null);
  const send = async (c, taught, { name = null, others = [], group = null } = {}) => {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setRefused(null);
    try {
      await staffHoursService.correctClasses(gymId, [c, ...others].map(seenClass), taught);
      setEnds(null);
      onDone(
        taughtDone(c, taught.by, name, clockFormat, others.length),
        classAfter(c, taught, name),
        others.map((o) => [classAfter(o, taught, name), taughtDone(o, taught.by, name, clockFormat)]),
        group,
      );
    } catch (err) {
      const ending = bookingsAsked(err);
      setEnds(ending === null ? null : { c, ending, group });
      if (ending === null) {
        setRefused({ c, id: c.id, group, text: errorText(err, "We couldn't save that. Please try again.") });
        onStale();
      }
    } finally {
      sending.current = false;
      setBusy(false);
    }
  };
  return {
    busy,
    refused,
    ends,
    send,
    clear: () => setRefused(null),
    back: () => setEnds(null),
    confirm: () => send(ends.c, { by: 'not_held', confirm: endingMark(ends.ending) }, { group: ends.group }),
  };
}
