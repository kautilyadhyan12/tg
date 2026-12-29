import { useEffect, useRef, useState } from 'react';
import { BLOCK_NOTE_MOST, BLOCK_REASONS, BLOCK_REASON_LABELS } from '@app/shared';
import { adminService, isDoorShut } from '../../api/adminApi';
import { errorText } from '../../api/apiErrors';
import { blockLines, blockedWords, dateWords, personName } from './adminView';

// BLOCK A PERSON (ROADMAP Stage 2 item 14e; Kd, 2026-12-29). Both boxes open under the person's row, name them, and say what
// will happen before anything does. Nothing of theirs is deleted, and Unblock puts all of it back.

const BOX = { padding: 16, position: 'sticky', left: 0, width: '100cqw', maxWidth: 680, boxSizing: 'border-box', outline: 'none' };

/** One press at a time, with its words when it fails. A door that shut sends the page back to it. */
function useSend(onShut) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState(null);
  const send = async (run) => {
    setBusy(true);
    setProblem(null);
    try {
      await run();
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

function BlockBox({ person, onDone, onClose, onShut }) {
  const name = personName(person);
  const [reason, setReason] = useState(null);
  const [note, setNote] = useState('');
  const { busy, problem, send } = useSend(onShut);
  const box = useOpened();
  const block = () =>
    send(async () => {
      const done = await adminService.blockPerson(person.id, { reason, note: note.trim() });
      onDone(done.person, blockedWords(done));
    });
  return (
    <section ref={box} tabIndex={-1} aria-label={`Block ${name}`} className="c-stack-s" style={BOX}>
      <h3 className="c-s15 c-w6 m-0">Block {name}</h3>
      <ul className="c-s14 c-t1 c-stack-xs" style={{ margin: 0, paddingLeft: 20, listStyle: 'disc' }}>
        {blockLines(person).map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
      <div className="c-stack-xs">
        <span className="c-label" id={`why-${person.id}`}>
          Reason (they are told this)
        </span>
        <div role="group" aria-labelledby={`why-${person.id}`} style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {BLOCK_REASONS.map((r) => (
            <button key={r} type="button" aria-pressed={reason === r} className={reason === r ? 'c-chip c-chip-on' : 'c-chip'} disabled={busy} onClick={() => setReason(r)}>
              {BLOCK_REASON_LABELS[r]}
            </button>
          ))}
        </div>
      </div>
      <div className="c-field">
        <label className="c-label" htmlFor={`note-${person.id}`}>
          Note for yourself (optional)
        </label>
        <textarea
          id={`note-${person.id}`}
          className="c-input"
          rows={2}
          style={{ height: 'auto', minHeight: 64, paddingTop: 10, resize: 'vertical' }}
          maxLength={BLOCK_NOTE_MOST}
          value={note}
          disabled={busy}
          onChange={(e) => setNote(e.target.value)}
        />
        <span className="c-hint">Only you see it.</span>
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button type="button" className="c-btn c-btn-sm c-btn-ds" disabled={busy || reason === null} onClick={() => void block()}>
          {busy ? 'Blocking…' : `Block ${name}`}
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

function UnblockBox({ person, onDone, onClose, onShut }) {
  const name = personName(person);
  const { busy, problem, send } = useSend(onShut);
  const box = useOpened();
  const unblock = () =>
    send(async () => {
      onDone(await adminService.unblockPerson(person.id), `Done. ${name} is unblocked and can sign in again.`);
    });
  return (
    <section ref={box} tabIndex={-1} aria-label={`Unblock ${name}`} className="c-stack-s" style={BOX}>
      <h3 className="c-s15 c-w6 m-0">Unblock {name}</h3>
      <p className="c-s14 c-t1 m-0">
        Blocked on {dateWords(person.block.at)}. Reason: {BLOCK_REASON_LABELS[person.block.reason]}.
      </p>
      {person.block.note !== '' ? <p className="c-s14 c-t2 m-0" style={{ overflowWrap: 'anywhere' }}>Your note: {person.block.note}</p> : null}
      <p className="c-s14 c-t1 m-0">
        They can sign in again, and other members see their posts, comments, photo and place on leaderboards again. Nobody is emailed, so tell them yourself.
      </p>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button type="button" className="c-btn c-btn-sm c-btn-p" disabled={busy} onClick={() => void unblock()}>
          {busy ? 'Unblocking…' : `Unblock ${name}`}
        </button>
        <button type="button" className="c-btn c-btn-sm c-btn-s" disabled={busy} onClick={onClose}>
          Cancel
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

/** Block, or Unblock for somebody blocked. `onDone(person, words)`: the row as it now stands, and what happened. */
export default function PersonBlock(props) {
  return props.person.block === null ? <BlockBox {...props} /> : <UnblockBox {...props} />;
}

/** A whole address searched for that is a blocked person's whose account is deleted: no row says so, and this lets it back in. */
export function KeptBlock({ kept, onLifted, onShut }) {
  const { busy, problem, send } = useSend(onShut);
  const lift = () =>
    send(async () => {
      await adminService.liftKeptBlock(kept.email);
      onLifted(kept.email);
    });
  return (
    <div className="c-card c-stack-s" style={{ padding: 16 }}>
      <p className="c-s15 m-0" style={{ overflowWrap: 'anywhere' }}>
        <span className="c-w6">{kept.email} is blocked, and its account is deleted.</span> It stays blocked until {dateWords(kept.until)}. Reason: {BLOCK_REASON_LABELS[kept.reason]}.
      </p>
      <button type="button" className="c-btn c-btn-sm c-btn-s" style={{ alignSelf: 'flex-start' }} disabled={busy} onClick={() => void lift()}>
        {busy ? 'Unblocking…' : 'Unblock this address'}
      </button>
      {problem !== null ? (
        <p className="c-err m-0" role="alert">
          {problem}
        </p>
      ) : null}
    </div>
  );
}
