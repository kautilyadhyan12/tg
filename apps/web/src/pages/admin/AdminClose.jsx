import { useEffect, useRef, useState } from 'react';
import { CLOSE_NOTE_MOST, CLOSE_REASONS, CLOSE_REASON_LABELS } from '@app/shared';
import { adminService, isDoorShut } from '../../api/adminApi';
import { errorText } from '../../api/apiErrors';
import { closeLines, closedWords, dateWords, openLines, openedWords } from './adminView';

// CLOSE A BUSINESS AND OPEN IT AGAIN (ROADMAP Stage 2 item 14b; Kd, 2026-12-30). Both boxes open under the business that was
// pressed, name it, and say what will happen to its staff, its members, its payments and its plan before anything does. Nothing of
// it is deleted, and Open again puts all of it back.

const BOX = { padding: 16, position: 'sticky', left: 0, width: '100cqw', maxWidth: 680, boxSizing: 'border-box', outline: 'none' };

/** One press at a time, with its words when it fails: the server's, or those `run` answers with where it was reached and did not
 *  do it. A door that shut sends the page back to it. */
function useSend(onShut) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState(null);
  const send = async (run) => {
    setBusy(true);
    setProblem(null);
    try {
      const notDone = await run();
      if (typeof notDone === 'string') {
        setProblem(notDone);
        setBusy(false);
      }
    } catch (err) {
      if (isDoorShut(err)) onShut();
      setProblem(errorText(err, "That didn't work. Please try again."));
      setBusy(false);
    }
  };
  return { busy, problem, send };
}

/** The box takes the keyboard as it opens, so a screen reader starts at its name. */
function useOpened() {
  const box = useRef(null);
  useEffect(() => {
    box.current?.focus();
  }, []);
  return box;
}

function Lines({ lines }) {
  return (
    <ul className="c-s14 c-t1 c-stack-xs" style={{ margin: 0, paddingLeft: 20, listStyle: 'disc' }}>
      {lines.map((line) => (
        <li key={line}>{line}</li>
      ))}
    </ul>
  );
}

function CloseBox({ business, onDone, onClose, onShut }) {
  const [reason, setReason] = useState(null);
  const [note, setNote] = useState('');
  const { busy, problem, send } = useSend(onShut);
  const box = useOpened();
  const close = () =>
    send(async () => {
      const done = await adminService.closeBusiness(business.id, { reason, note: note.trim() });
      onDone(done.business, closedWords(done));
    });
  return (
    <section ref={box} tabIndex={-1} aria-label={`Close ${business.name}`} className="c-stack-s" style={BOX}>
      <h3 className="c-s15 c-w6 m-0">Close {business.name}</h3>
      <Lines lines={closeLines(business)} />
      <div className="c-stack-xs">
        <span className="c-label" id={`why-${business.id}`}>
          Reason (its owners and staff are told this)
        </span>
        <div role="group" aria-labelledby={`why-${business.id}`} style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {CLOSE_REASONS.map((r) => (
            <button key={r} type="button" aria-pressed={reason === r} className={reason === r ? 'c-chip c-chip-on' : 'c-chip'} disabled={busy} onClick={() => setReason(r)}>
              {CLOSE_REASON_LABELS[r]}
            </button>
          ))}
        </div>
      </div>
      <div className="c-field">
        <label className="c-label" htmlFor={`close-note-${business.id}`}>
          Note for yourself (optional)
        </label>
        <textarea
          id={`close-note-${business.id}`}
          className="c-input"
          rows={2}
          style={{ height: 'auto', minHeight: 64, paddingTop: 10, resize: 'vertical' }}
          maxLength={CLOSE_NOTE_MOST}
          value={note}
          disabled={busy}
          onChange={(e) => setNote(e.target.value)}
        />
        <span className="c-hint">Only you see it.</span>
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button type="button" className="c-btn c-btn-sm c-btn-ds" disabled={busy || reason === null} onClick={() => void close()}>
          {busy ? 'Closing…' : `Close ${business.name}`}
        </button>
        <button type="button" className="c-btn c-btn-sm c-btn-s" disabled={busy} onClick={onClose}>
          Cancel
        </button>
      </div>
      {reason === null ? <p className="c-hint m-0">Pick a reason first.</p> : null}
      {problem !== null ? (
        <p className="c-err m-0" role="alert">
          {problem}
        </p>
      ) : null}
    </section>
  );
}

function OpenBox({ business, onDone, onClose, onShut }) {
  const { closure } = business;
  const { busy, problem, send } = useSend(onShut);
  const box = useOpened();
  const open = () =>
    send(async () => {
      const done = await adminService.openBusiness(business.id);
      onDone(done.business, openedWords(done));
    });
  // Pressed again on a closed business, Close only sends the emails that never went.
  const emailAgain = () =>
    send(async () => {
      const done = await adminService.closeBusiness(business.id, { reason: closure.reason, note: '' });
      if (done.emailed < done.owners) return "The email didn't go. Please try again.";
      return onDone(done.business, `Done. We emailed the reason to ${done.owners === 1 ? 'its owner' : done.owners === 2 ? 'both its owners' : 'all its owners'}.`);
    });
  return (
    <section ref={box} tabIndex={-1} aria-label={`Open ${business.name} again`} className="c-stack-s" style={BOX}>
      <h3 className="c-s15 c-w6 m-0">Open {business.name} again</h3>
      <p className="c-s14 c-t1 m-0">
        Closed on {dateWords(closure.at)}.{closure.reason === null ? '' : ` Reason: ${CLOSE_REASON_LABELS[closure.reason]}.`}
      </p>
      {closure.note !== '' ? <p className="c-s14 c-t2 m-0" style={{ overflowWrap: 'anywhere' }}>Your note: {closure.note}</p> : null}
      {closure.told || closure.reason === null || business.ownersEmailed === 0 ? null : (
        <p className="c-s14 c-t1 m-0">
          The email with the reason didn&apos;t reach every owner.{' '}
          <button type="button" className="c-btn c-btn-link" disabled={busy} onClick={() => void emailAgain()}>
            Send it again
          </button>
        </p>
      )}
      {closure.canOpen ? <Lines lines={openLines(business)} /> : <p className="c-s14 c-t1 m-0">Its owner has deleted their account, so it can&apos;t be opened again.</p>}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {closure.canOpen ? (
          <button type="button" className="c-btn c-btn-sm c-btn-p" disabled={busy} onClick={() => void open()}>
            {busy ? 'Opening…' : `Open ${business.name} again`}
          </button>
        ) : null}
        <button type="button" className="c-btn c-btn-sm c-btn-s" disabled={busy} onClick={onClose}>
          {closure.canOpen ? 'Cancel' : 'Close this box'}
        </button>
      </div>
      {problem !== null ? (
        <p className="c-err m-0" role="alert">
          {problem}
        </p>
      ) : null}
    </section>
  );
}

/** Close, or Open again for a business that is closed. `onDone(business, words)`: the row as it now stands, and what happened. */
export default function BusinessClose(props) {
  return props.business.closure === null ? <CloseBox {...props} /> : <OpenBox {...props} />;
}
