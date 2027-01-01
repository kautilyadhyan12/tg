import { useEffect, useRef, useState } from 'react';
import { UsersRound } from 'lucide-react';
import { OpenUnder } from './ConsoleBoxes';

// SWITCH PERSON (Kd, 2026-12-04): signs this person out of this computer only and opens the sign-in page for the next
// one, with Shared computer ticked. It asks first, in a box under itself (Kd, 2026-12-27: "yes it should ask"): one
// press of it used to end the sign-in of somebody who only wanted to see what it was.

/** A press this soon after the box opens is the second of a double press, not an answer: on a phone the box rises over
 *  the button, and that second tap can land on one of the box's own. */
const DOUBLE_PRESS_MS = 500;

/** The button alone. What a press does is its caller's. */
export function SwitchPersonPress({ className, onClick, disabled, buttonRef = undefined, expanded = undefined }) {
  return (
    <button
      ref={buttonRef}
      type="button"
      className={className}
      onClick={onClick}
      disabled={disabled}
      title="Switch person"
      aria-haspopup="dialog"
      aria-expanded={expanded}
      data-testid="switch-person"
    >
      <UsersRound size={18} aria-hidden="true" />
      <span className="c-switch-person-words">Switch person</span>
    </button>
  );
}

/** The question. `onSwitch` signs out, and says whether that has begun; where a page holding changes not saved asks
 *  about them instead, this box gives way to it. */
export function SwitchPersonAsk({ anchorRef, onClose, onSwitch, busy }) {
  const openedAt = useRef(0);
  useEffect(() => {
    openedAt.current = performance.now();
  }, []);
  const tooSoon = () => performance.now() - openedAt.current < DOUBLE_PRESS_MS;
  // A press hands its event; Escape, which is no press, hands none and closes at once.
  const stay = (event) => {
    if (!busy && !(event !== undefined && tooSoon())) onClose();
  };
  const go = () => {
    if (!tooSoon() && !onSwitch()) onClose();
  };
  return (
    <OpenUnder anchorRef={anchorRef} label="Switch person" onClose={stay}>
      <p className="c-s15 c-w6 c-t1 m-0">Sign out so somebody else can sign in on this device?</p>
      <div className="c-flow-s">
        <button type="button" className="c-btn c-btn-lg c-btn-p" onClick={go} disabled={busy}>
          {busy ? 'Signing out…' : 'Sign out'}
        </button>
        <button type="button" className="c-btn c-btn-lg c-btn-s" onClick={stay} disabled={busy} data-autofocus>
          Stay signed in
        </button>
      </div>
    </OpenUnder>
  );
}

/** The button with its question under it: at the top of every page, and in More on a phone. */
export function SwitchPersonButton({ className, onSwitch, busy }) {
  const button = useRef(null);
  const [asking, setAsking] = useState(false);
  return (
    <>
      <SwitchPersonPress buttonRef={button} className={className} onClick={() => setAsking(true)} disabled={busy} expanded={asking} />
      {asking ? <SwitchPersonAsk anchorRef={button} onClose={() => setAsking(false)} onSwitch={onSwitch} busy={busy} /> : null}
    </>
  );
}
