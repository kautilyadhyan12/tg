import { useEffect, useRef } from 'react';

// The browser's (or a phone's) Back asks before it leaves a page holding changes not saved (33f-ii). The app's router gives no
// way to stop Back, so a step of the browser's own history, at the same address, stands on top of the page while there is
// something to lose, as a person's page does (V2a): Back takes that step off, and the page puts it back and asks.

const HELD = 'leaveAsk';
const held = () => window.history.state?.[HELD] === true;

/** While `on`, Back is handed to `ask` with what leaving does. `home` is where leaving goes when the app was opened on this very
 *  page, with nothing of it behind. */
export function useBackAsks(on, ask, home) {
  const now = useRef({ on, ask, home });
  /** The step is on top of the page: this drawing's own, or one left by an earlier visit that Forward came back to. */
  const placed = useRef(false);
  const leaving = useRef(false);
  useEffect(() => {
    now.current = { on, ask, home };
  });
  useEffect(() => {
    if (held()) placed.current = true;
    else if (on) {
      window.history.pushState({ ...(window.history.state ?? {}), [HELD]: true }, '');
      placed.current = true;
    }
  }, [on]);
  useEffect(() => {
    const onMove = () => {
      if (leaving.current || held() || !placed.current) return;
      if (!now.current.on) {
        // Saved since: nothing to ask, so the one press of Back leaves.
        placed.current = false;
        window.history.back();
        return;
      }
      window.history.pushState({ ...(window.history.state ?? {}), [HELD]: true }, '');
      now.current.ask(() => {
        leaving.current = true;
        if (window.history.state?.idx === 0) now.current.home();
        else window.history.go(-2);
      });
    };
    window.addEventListener('popstate', onMove);
    return () => window.removeEventListener('popstate', onMove);
  }, []);
}
