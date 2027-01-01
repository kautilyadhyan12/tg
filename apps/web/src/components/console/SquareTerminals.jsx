import { useEffect, useRef, useState } from 'react';
import { Loader2, Plus, Smartphone } from 'lucide-react';
import { orgService, errorText } from '../../api/orgsApi';
import { readOnlyNote } from '../../pages/console/billingView';
import {
  NEEDS_ALLOW_HINT,
  NEEDS_ALLOW_LINE,
  NEEDS_ALLOW_OTHERS,
  NO_TERMINALS,
  PAIRING_EXPIRED,
  PAIRING_WAITING,
  PAIRED_TERMINAL,
  PAIR_STEPS,
  REMOVED_TERMINAL,
  TERMINAL_OWNER_ONLY,
  TERMINALS_HOW,
  pairingActiveLine,
  pairingUntilLine,
  removeTerminalWords,
  terminalDetail,
  terminalName,
} from '../../pages/console/paymentsView';
import { ConsoleFailed } from './ConsoleStates';
import { AskSheet, OpenUnder } from './ConsoleBoxes';
import { intoView } from './intoView';
import ScreenWords from './ScreenWords';
import { useSettingsShown } from './settingsSectionState';
import { say } from '../../utils/ownWords';

// SQUARE TERMINALS (ROADMAP 18d-ii-b-i; the third look, V11-b), in the connected Payments section.
// Square's own way, and GymMaster's: the owner presses Pair a Terminal, enters the code on the
// Terminal's sign-in screen within five minutes, and the box in the middle asks Square every few
// seconds until a Terminal signs in with it. The code is shown here once; the server never keeps
// it. Everybody who reads the section sees the list; only the owner pairs and removes, as only the
// owner connects Square. Remove asks under the Terminal's row (from the bottom on a phone). A code
// still waiting from before this page opened is said in the section itself, never as a box that
// opens by itself. The section is the same in Square's sandbox as with a real account (Kd,
// 2026-10-21): a simulated Terminal for testing is added by
// `apps/api/tools/square-simulated-terminal.ts`, never from here.

const CHECK_EVERY_MS = 3000;
/** Asks that got no answer (no connection, too many asks, a server fault) in a row before the
 *  box stops asking and says so: the code may still work, and Get a new code starts again. */
const PASSING_FAULTS_MAX = 5;

export default function SquareTerminals({ org, terminals, owner, readOnly, onPayments, onReload, onConnectAgain, connecting = false, checkEveryMs = CHECK_EVERY_MS }) {
  // The code, for this screen alone: lost on leaving, as the server never keeps it.
  const [shown, setShown] = useState(null);
  const [expired, setExpired] = useState(false);
  // Stopped asking after a fault: the box no longer says it is waiting.
  const [stalled, setStalled] = useState(false);
  // Pair a Square Terminal, in the middle: opened by the owner's own press, closed by Cancel,
  // Close, the X or Escape, or by the Terminal signing in.
  const [boxOpen, setBoxOpen] = useState(false);
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(null);
  const [doneLine, setDoneLine] = useState(null);
  const [asking, setAsking] = useState(null);
  // Which press the last line is about: a Remove's is said by the list, a code's where the code is.
  const [lastPress, setLastPress] = useState(null);
  // The Remove that was pressed: its question opens under it.
  const removeButton = useRef(null);
  // Where the keys go back to when Pair a Square Terminal closes.
  const pairButton = useRef(null);
  const [opener, setOpener] = useState(null);
  const onScreen = useSettingsShown();
  const clock = { timezone: org.timezone, clockFormat: org.clockFormat };
  const waitingId = owner ? (terminals.pairing?.id ?? null) : null;
  // The code whose answers the box takes: none while the owner's own press (a new code, Cancel)
  // is on its way, so an answer sent before it never undoes it.
  const askingFor = useRef(null);

  // While a code waits: has a Terminal signed in with it yet?
  useEffect(() => {
    if (waitingId === null) return undefined;
    let stopped = false;
    let timer = null;
    let faults = 0;
    askingFor.current = waitingId;
    const ask = async () => {
      try {
        const res = await orgService.checkSquarePairing(org.id, waitingId);
        if (stopped) return;
        if (askingFor.current !== waitingId) {
          timer = setTimeout(ask, checkEveryMs);
          return;
        }
        faults = 0;
        onPayments(res.data.payments);
        if (res.data.outcome === 'paired') {
          setLastPress('pair');
          setShown(null);
          setBoxOpen(false);
          setDoneLine(PAIRED_TERMINAL);
        } else if (res.data.outcome === 'expired') {
          setShown(null);
          setExpired(true);
        } else {
          timer = setTimeout(ask, checkEveryMs);
        }
      } catch (err) {
        if (stopped) return;
        if (askingFor.current !== waitingId) {
          timer = setTimeout(ask, checkEveryMs);
          return;
        }
        const status = err?.response?.status;
        // No answer is not a no: the code still works, so ask again, more slowly.
        if ((status === undefined || status === 429 || status >= 500) && faults < PASSING_FAULTS_MAX) {
          faults += 1;
          timer = setTimeout(ask, checkEveryMs * 2);
          return;
        }
        setShown(null);
        setLastPress('pair');
        if (status === 404) {
          setExpired(true);
          onReload();
        } else {
          setStalled(true);
          setError(errorText(err, "We couldn't reach Square. Get a new code to try again."));
          // The server may have let the code go (past the limit, say): read the section again.
          onReload();
        }
      }
    };
    timer = setTimeout(ask, checkEveryMs);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
    // `onPayments` and `onReload` are the section's own setters; the asking follows the code alone.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [org.id, waitingId, checkEveryMs]);

  const act = async (what, request, line) => {
    setBusy(what);
    setLastPress(what);
    setError(null);
    setDoneLine(null);
    try {
      const res = await request();
      onPayments(res.data.payments);
      if (line !== null) setDoneLine(line(res.data));
      return res.data;
    } catch (err) {
      setError(errorText(err, "That didn't work. Try again in a minute."));
      return null;
    } finally {
      setBusy(null);
    }
  };

  /** The owner's own press about the code: answers about the old one are set aside meanwhile. */
  const ownPress = async (what, request) => {
    const before = askingFor.current;
    askingFor.current = null;
    const data = await act(what, request, null);
    if (data === null) askingFor.current = before;
    return data;
  };
  const pair = async () => {
    // Read before the press disables it; from the line about an older code there is none.
    if (!boxOpen) setOpener(pairButton.current);
    setExpired(false);
    setStalled(false);
    const data = await ownPress('pair', () => orgService.pairSquareTerminal(org.id));
    if (data !== null) {
      setShown({ code: data.code, pairBy: data.pairBy });
      setBoxOpen(true);
    }
  };
  const cancelPairing = async () => {
    if (busy !== null) return;
    if (waitingId !== null && (await ownPress('cancel', () => orgService.removeSquareTerminal(org.id, waitingId))) === null) return;
    setShown(null);
    setExpired(false);
    setStalled(false);
    setBoxOpen(false);
    setError(null);
  };
  const remove = async (terminal) => {
    // Refused, the question stays open and says why.
    if ((await act('remove', () => orgService.removeSquareTerminal(org.id, terminal.id), () => REMOVED_TERMINAL)) !== null) setAsking(null);
  };
  const closeRemove = () => {
    if (busy !== null) return;
    setAsking(null);
    setError(null);
  };

  // How a Terminal paired here is used, said under its name.
  const heading = (
    <div className="c-stack-xs">
      <h3 className="c-h3">Square Terminals</h3>
      <ScreenWords text={say(TERMINALS_HOW)} className="block c-s14 c-t2" />
    </div>
  );
  const doneAndError = (
    <>
      {error !== null ? <ConsoleFailed message={error} newLook /> : null}
      {doneLine !== null ? (
        <p role="status" className="c-s14 c-t1">
          {doneLine}
        </p>
      ) : null}
    </>
  );

  if (terminals.needsAllow) {
    return (
      <section aria-label="Square Terminals" className="c-stack">
        {heading}
        {owner ? (
          <div className="c-strip c-strip-warn">
            <span className="c-strip-words">
              <span className="c-s14 c-w6 c-t1">{NEEDS_ALLOW_LINE}</span>
              <span className="c-s14 c-t2">{NEEDS_ALLOW_HINT}</span>
              {readOnly ? <span className="c-s14 c-t2">{readOnlyNote(org.orgType)}</span> : null}
            </span>
            <button type="button" onClick={onConnectAgain} disabled={connecting || readOnly} className="c-btn c-btn-s c-btn-sm">
              {connecting ? <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> : null}
              {connecting ? 'Opening Square…' : 'Reconnect Square'}
            </button>
          </div>
        ) : (
          <p className="c-s14 c-t2">{NEEDS_ALLOW_OTHERS}</p>
        )}
      </section>
    );
  }

  // A code waiting from before this page opened, or one that ran out while the box was shut: said
  // in the section, with the same buttons the box has.
  const pendingHere = owner && !boxOpen && (waitingId !== null || expired);
  const asked = asking === null ? null : terminals.list.find((t) => t.id === asking) ?? null;
  const askWords = asked === null ? null : removeTerminalWords(asked, org.name);

  const pairBody = (
    <>
      {expired ? (
        <p className="c-s14 c-t1">{PAIRING_EXPIRED}</p>
      ) : shown !== null ? (
        <>
          <ol className="c-setpay-steps c-s14 c-t1">
            {PAIR_STEPS.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
          <p aria-label={`Code ${shown.code.split('').join(' ')}`} className="c-setpay-code">
            {shown.code}
          </p>
          <p className="c-s14 c-t2">{pairingUntilLine(shown.pairBy, clock)}</p>
        </>
      ) : waitingId !== null ? (
        <p className="c-s14 c-t1">{pairingActiveLine(terminals.pairing?.pairBy, clock)}</p>
      ) : null}
      {!expired && !stalled && waitingId !== null ? (
        <p role="status" className="c-s14 c-t2 flex items-center gap-2">
          <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" />
          {PAIRING_WAITING}
        </p>
      ) : null}
      {lastPress !== 'remove' ? doneAndError : null}
    </>
  );
  const newCodeButton =
    expired || shown === null ? (
      <button type="button" onClick={() => void pair()} disabled={busy !== null || readOnly} className="c-btn c-btn-p">
        {busy === 'pair' ? <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> : null}
        Get a new code
      </button>
    ) : null;
  const closeLabel = expired || (stalled && waitingId === null) ? 'Close' : 'Cancel';
  const closeButton = (
    <button type="button" onClick={() => void cancelPairing()} disabled={busy !== null} className="c-btn c-btn-s">
      {busy === 'cancel' ? <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> : null}
      {closeLabel}
    </button>
  );

  return (
    <section aria-label="Square Terminals" className="c-stack">
      {heading}
      <div className="c-setpay-terms">
        {terminals.list.length === 0 ? (
          <p className="c-s14 c-t2 c-setpay-none">{NO_TERMINALS}</p>
        ) : (
          <ul className="c-setpay-list">
            {terminals.list.map((terminal) => (
              <li key={terminal.id} className="c-setpay-term">
                <span className="c-setpay-term-ic" aria-hidden="true">
                  <Smartphone className="w-5 h-5" />
                </span>
                <span className="c-setpay-term-words">
                  <span className="c-s15 c-w6 c-t1">{terminalName(terminal)}</span>
                  <span className="c-s14 c-t2">{terminalDetail(terminal, org.timezone)}</span>
                </span>
                {owner ? (
                  <button
                    type="button"
                    onClick={(event) => {
                      removeButton.current = event.currentTarget;
                      setAsking(terminal.id);
                      setDoneLine(null);
                      setError(null);
                    }}
                    disabled={busy !== null}
                    aria-expanded={asking === terminal.id}
                    className="c-btn c-btn-d c-btn-sm"
                  >
                    Remove
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </div>

      {owner && askWords !== null && onScreen ? (
        <OpenUnder anchorRef={removeButton} label={askWords.question} onClose={closeRemove}>
          <h2 className="c-h2">{askWords.question}</h2>
          <div className="c-stack-xs">
            <p className="c-s14 c-t1">{askWords.changes}</p>
            <p className="c-s14 c-t2">{askWords.kept}</p>
          </div>
          {error !== null ? (
            <p role="alert" className="c-err c-s14">
              {error}
            </p>
          ) : null}
          <div className="c-flow-s">
            <button type="button" onClick={() => void remove(asked)} disabled={busy !== null} className="c-btn c-btn-lg c-btn-ds">
              {busy === 'remove' ? <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> : null}
              Remove
            </button>
            <button type="button" onClick={closeRemove} disabled={busy !== null} className="c-btn c-btn-lg c-btn-s" data-autofocus>
              Cancel
            </button>
          </div>
        </OpenUnder>
      ) : null}

      {pendingHere && lastPress === 'remove' && asking === null ? doneAndError : null}

      {pendingHere ? (
        <div role="group" aria-label="Pair a Square Terminal" className="c-callout c-callout-plain c-stack" ref={intoView}>
          {pairBody}
          <div className="c-flow-s">
            {newCodeButton}
            {closeButton}
          </div>
        </div>
      ) : null}

      {owner && !pendingHere ? (
        <div className="c-stack-xs">
          <button ref={pairButton} type="button" onClick={() => void pair()} disabled={busy !== null || readOnly} className="c-btn c-btn-s self-start">
            {busy === 'pair' && !boxOpen ? <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> : <Plus aria-hidden="true" className="w-4 h-4" />}
            {busy === 'pair' && !boxOpen ? 'Getting a code…' : 'Pair a Terminal'}
          </button>
          {!boxOpen && asking === null ? doneAndError : null}
          {readOnly ? <p className="c-s14 c-t2">{readOnlyNote(org.orgType)}</p> : null}
        </div>
      ) : null}

      {owner && boxOpen && onScreen ? (
        <AskSheet
          title="Pair a Square Terminal"
          testId="pair-terminal"
          onClose={() => void cancelPairing()}
          busy={busy !== null}
          outsideCloses={false}
          opener={opener}
          footer={
            <>
              {newCodeButton}
              {closeButton}
            </>
          }
        >
          {pairBody}
        </AskSheet>
      ) : null}

      {!owner ? <p className="c-s14 c-t2">{TERMINAL_OWNER_ONLY}</p> : null}
    </section>
  );
}
