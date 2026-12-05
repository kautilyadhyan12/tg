import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate } from 'react-router-dom';
import { authService } from '../api/authApi';
import { consoleLook } from '../pages/console/consoleMenu';
import { GYM_DOOR, rememberDoor } from '../pages/landingRoute';
import { deviceStore, lastReport, lastUse, lockLine, lockPhase, noteReport, noteSignedOutUnused, noteUse, reportDue } from './sharedComputer';
import '../components/console/console.css';

/** What counts as somebody using KWAZO: a key, a press, the mouse, the wheel, a touch. */
const USE_EVENTS = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart'];

/** Signs out once, and opens the sign-in page; `unused`: the 30 minutes ran, and the sign-in page says so. From a
 *  page of the console it opens at the business's door, as Switch person does: the next person here works there too. */
async function endSignIn(ending, latest, unused) {
  if (ending.current) return;
  ending.current = true;
  if (unused) noteSignedOutUnused();
  const fromConsole = latest.current.pathname.startsWith('/console');
  await latest.current.logout(unused ? { unused: true } : undefined);
  if (fromConsole) rememberDoor(GYM_DOOR);
  latest.current.navigate('/login', { replace: true });
}

/** THE SHARED COMPUTER'S CLOCK (sharedComputer.js says why). Drawn by the sign-in context on every page, and
 *  `active` while the person signed in ticked Shared computer; always mounted there, so the sign-out at the end
 *  can still open the sign-in page once the person is gone. In the last minute a box asks "Still there?"; while it
 *  is open only its buttons answer, so a mouse knocked in passing does not keep the computer open. */
export default function SharedComputerLock({ active, logout }) {
  const navigate = useNavigate();
  const { search, pathname } = useLocation();
  const [left, setLeft] = useState(null);
  const own = useRef({ use: 0, report: 0 });
  const warning = useRef(false);
  const ending = useRef(false);
  const latest = useRef({ logout, navigate, pathname });
  useLayoutEffect(() => {
    latest.current = { logout, navigate, pathname };
  });
  const titleId = useId();
  const lineId = useId();

  const stay = () => {
    const now = Date.now();
    const store = deviceStore();
    own.current = { use: now, report: now };
    noteUse(now, store);
    noteReport(now, store);
    warning.current = false;
    setLeft(null);
    // A sign-in the server has already ended answers 401, and the page goes to the sign-in page as for any request.
    authService.stillHere().catch(() => {});
  };

  useEffect(() => {
    if (!active) return undefined;
    const store = deviceStore();
    const start = Date.now();
    own.current = { use: start, report: 0 };
    ending.current = false;
    warning.current = false;
    noteUse(start, store);
    let noted = start;

    const used = () => {
      if (warning.current || ending.current) return;
      const now = Date.now();
      // A computer woken from sleep after the 30 minutes: its first touch signs out, before any tick has run.
      if (lockPhase(now, lastUse(own.current.use, store)).phase === 'out') {
        void endSignIn(ending, latest, true);
        return;
      }
      own.current.use = now;
      if (now - noted >= 1000) {
        noteUse(now, store);
        noted = now;
      }
    };
    const tick = () => {
      const now = Date.now();
      const usedAt = lastUse(own.current.use, store);
      const state = lockPhase(now, usedAt);
      if (state.phase === 'out') {
        void endSignIn(ending, latest, true);
        return;
      }
      warning.current = state.phase === 'warn';
      setLeft(state.secondsLeft);
      if (state.phase === 'in_use' && reportDue(now, usedAt, lastReport(own.current.report, store))) {
        own.current.report = now;
        noteReport(now, store);
        authService.stillHere().catch(() => {});
      }
    };
    for (const name of USE_EVENTS) window.addEventListener(name, used, { capture: true, passive: true });
    document.addEventListener('visibilitychange', tick);
    tick();
    const timer = setInterval(tick, 1000);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
      for (const name of USE_EVENTS) window.removeEventListener(name, used, { capture: true });
      warning.current = false;
      setLeft(null);
    };
  }, [active]);

  if (!active || left === null) return null;
  return createPortal(
    <div className={`t-${consoleLook(search, import.meta.env.DEV)} c-lock`} data-testid="shared-computer-lock">
      <div className="c-scrim" />
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={lineId}
        className="c-ask"
        onKeyDown={(event) => {
          if (event.key === 'Escape') stay();
        }}
      >
        <span className="c-grab" aria-hidden="true" />
        <div className="c-inbox flex flex-col gap-3">
          <h2 id={titleId} className="c-inbox-t c-s15 c-w6 c-t1 m-0">
            Still there?
          </h2>
          <p id={lineId} className="c-s14 c-t2 m-0">
            {lockLine(left)}
          </p>
          <div className="c-inbox-a">
            <button type="button" className="c-btn c-btn-s" onClick={() => void endSignIn(ending, latest, false)}>
              Sign out
            </button>
            <button type="button" className="c-btn c-btn-p" onClick={stay} autoFocus>
              Stay signed in
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
