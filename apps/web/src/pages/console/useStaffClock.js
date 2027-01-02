import { useCallback, useEffect, useRef, useState } from 'react';
import { staffHoursService } from '../../api/staffHoursApi';
import { errorCode, errorText } from '../../api/orgsApi';
import { refreshConsoleOrgsAfterChange } from './consoleOrgs';
import { useCameBack } from './useCameBack';
import { useLiveNews } from './liveNews';

// THE SIGNED-IN PERSON'S OWN CLOCK (ROADMAP 32a-i), read once by the console's shell while the
// owner has Records hours on for them. Read again when they come back to the window and when the
// live line says this person clocked, so a second screen of theirs never shows the wrong one. When the
// line says the owner changed who records hours, the kept list of businesses is read again: it is
// what says whether this person has a clock.

const NONE = { gymId: null, clock: null, error: null };

/** Hours and pay, where it is open beside the clock: read again at the person's own press, live line or not. */
const pressListeners = new Set();
export function useOwnPress(onPress, active = true) {
  useEffect(() => {
    if (!active) return undefined;
    pressListeners.add(onPress);
    return () => pressListeners.delete(onPress);
  }, [onPress, active]);
}

export function useStaffClock(gymId, active) {
  const on = active && typeof gymId === 'string' && gymId !== '';
  const [state, setState] = useState(NONE);
  const [busy, setBusy] = useState(false);
  // One press of Clock in keeps its key until the server has answered it.
  const pressKey = useRef(null);
  const asked = useRef(0);

  const read = useCallback(() => {
    if (!on) return;
    asked.current += 1;
    const mine = asked.current;
    staffHoursService.clock(gymId).then(
      (clock) => {
        if (mine === asked.current) setState({ gymId, clock, error: null });
      },
      (err) => {
        // A clock already on screen stays; only a first read that fails is said.
        if (mine === asked.current) setState((was) => (was.gymId === gymId && was.clock !== null ? was : { gymId, clock: null, error: errorText(err, "We couldn't load your clock.") }));
      },
    );
  }, [gymId, on]);

  useEffect(() => {
    read();
  }, [read]);
  useCameBack(on, read);
  useLiveNews(
    gymId,
    (message) => {
      if (message.what === 'staffHours' && message.change === 'setup') refreshConsoleOrgsAfterChange();
      if (message.what === 'ready' || (message.what === 'staffHours' && message.change !== 'clocked')) read();
    },
  );

  /** Sends one change. Answers `{ clock }` when it was done, or `{ refused: { code, message } }`. */
  const send = async (request) => {
    setBusy(true);
    // An answer still on its way was asked before this change.
    asked.current += 1;
    const mine = asked.current;
    try {
      const clock = await request;
      // The answer to their own press always counts. A read begun since (the live line can be told before the press is
      // answered) may have seen the clock as it was, so it is thrown away and asked again.
      const overtaken = mine !== asked.current;
      asked.current += 1;
      setState({ gymId, clock, error: null });
      if (overtaken) read();
      // Switched off meanwhile: the shell takes the clock away once nothing is left to finish.
      if (!clock.recordsHours && clock.open === null) refreshConsoleOrgsAfterChange();
      return { clock, refused: null };
    } catch (err) {
      read();
      return { clock: null, refused: { code: errorCode(err), message: errorText(err, "We couldn't save that. Please try again.") } };
    } finally {
      setBusy(false);
      // A refused press too: it may have been refused because the hours are not what the page shows.
      for (const told of [...pressListeners]) told();
    }
  };

  const clockIn = async () => {
    const again = pressKey.current !== null;
    pressKey.current ??= crypto.randomUUID();
    let answer = await send(staffHoursService.clockIn(gymId, pressKey.current));
    // The key was kept from a press whose answer was lost, and that press has been clocked out since
    // (on their phone, say): this one is new, so it gets a key of its own.
    if (again && answer.clock !== null && answer.clock.open === null && answer.clock.recordsHours) {
      pressKey.current = crypto.randomUUID();
      answer = await send(staffHoursService.clockIn(gymId, pressKey.current));
    }
    if (answer.refused === null) pressKey.current = null;
    return answer.refused;
  };
  const clockOut = async (entryId, finished = null) => (await send(staffHoursService.clockOut(gymId, entryId, finished))).refused;

  const mine = on && state.gymId === gymId ? state : NONE;
  return { on, clock: mine.clock, error: mine.error, busy, read, clockIn, clockOut };
}
