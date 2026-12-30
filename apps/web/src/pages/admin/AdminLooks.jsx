import { useId, useState } from 'react';
import { ChevronDown, Eye } from 'lucide-react';
import { adminService, isDoorShut } from '../../api/adminApi';
import { errorText } from '../../api/apiErrors';
import BusinessClose from './AdminClose';
import { calendarWords, clueLines } from './adminView';

// HAVE A LOOK (ROADMAP Stage 2 item 14b; Kd, 2026-10-17): free trials that may be an older business opening again, newest first, at
// the top of Businesses: one line that says how many, and opens them there, as the free trial codes under it do, in a box of its own
// height, so that many never push the businesses off the screen. A clue, never proof: nothing has been done to the business and it has
// been told nothing. Kd clears one, or closes the business there. What a press did is said in that warning's own place until the list
// is read again.

/** The older businesses one warning names before the rest are asked for, the strongest clue first. */
const FIRST_LINES = 5;

function Look({ look, onClosed, onDone, onShut }) {
  const [closing, setClosing] = useState(false);
  const [everyClue, setEveryClue] = useState(false);
  const lines = clueLines(look.clues);
  const shown = everyClue ? lines : lines.slice(0, FIRST_LINES);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState(null);
  const clear = async () => {
    setBusy(true);
    setProblem(null);
    try {
      await adminService.clearLook(look.gymId, look.clues.map(({ kind, gymId }) => ({ kind, gymId })));
      onDone(look.gymId, `Cleared. ${look.name} comes back here only if there is a new clue.`);
    } catch (err) {
      if (isDoorShut(err)) onShut();
      setProblem(errorText(err, "That didn't work. Please try again."));
      setBusy(false);
    }
  };
  return (
    <>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px 16px', alignItems: 'flex-start', justifyContent: 'space-between', padding: '12px 16px' }}>
        <div style={{ minWidth: 0, flex: '1 1 320px' }}>
          <p className="c-s15 m-0" style={{ overflowWrap: 'anywhere' }}>
            <span className="c-w6">{look.name}</span>
            {look.city ? <span className="c-t2"> · {look.city}</span> : null}
          </p>
          <p className="c-s14 c-t2 m-0" style={{ overflowWrap: 'anywhere' }}>
            {look.ownerEmail ?? 'Account deleted'} · Free trial started {calendarWords(look.trialStartedOn)}
          </p>
          <ul className="c-s14 c-t1" style={{ margin: '6px 0 0', paddingLeft: 20, listStyle: 'disc' }}>
            {shown.map((line) => (
              <li key={line.gymId} style={{ overflowWrap: 'anywhere' }}>
                {line.words}
              </li>
            ))}
          </ul>
          {lines.length > shown.length ? (
            <button type="button" className="c-btn c-btn-link" onClick={() => setEveryClue(true)}>
              Show {lines.length - shown.length} more
            </button>
          ) : null}
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" className="c-btn c-btn-sm c-btn-s" disabled={busy} aria-label={`Clear the warning about ${look.name}`} onClick={() => void clear()}>
            {busy ? 'Clearing…' : 'Clear'}
          </button>
          <button type="button" className="c-btn c-btn-sm c-btn-s" disabled={busy} aria-expanded={closing} aria-label={`Close ${look.name}…`} onClick={() => setClosing(!closing)}>
            Close business
          </button>
        </div>
      </div>
      {problem !== null ? (
        <p className="c-err" role="alert" style={{ margin: 0, padding: '0 16px 12px' }}>
          {problem}
        </p>
      ) : null}
      {closing ? (
        <div style={{ borderTop: '1px solid var(--line)', containerType: 'inline-size' }}>
          <BusinessClose business={look.business} onShut={onShut} onClose={() => setClosing(false)} onDone={(business, text) => onClosed(business, look.gymId, text)} />
        </div>
      ) : null}
    </>
  );
}

/** `looks` is `useRead`'s, kept by the page. `onClosed(business)`: a business closed here, for the list below. */
export default function AdminLooks({ looks, onClosed, onShut }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  // What was done to each since the list was read: said in its place, and gone once it is read again.
  const [done, setDone] = useState({ of: null, words: {} });
  const words = done.of === looks.data ? done.words : {};
  const say = (gymId, text) => setDone({ of: looks.data, words: { ...words, [gymId]: text } });
  const rows = looks.data?.looks ?? [];
  const dealtWith = Object.keys(words).length;
  const waiting = looks.data === null ? null : Math.max(0, looks.data.total - dealtWith);
  return (
    <section className="c-card" aria-label="Have a look">
      <button
        type="button"
        className="c-s15"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
        style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%', padding: '14px 16px', background: 'none', border: 0, color: 'var(--t1)', cursor: 'pointer', textAlign: 'left', borderRadius: 'inherit' }}
      >
        <Eye size={18} aria-hidden="true" style={{ color: 'var(--accent)', flex: 'none' }} />
        <span style={{ display: 'flex', flexWrap: 'wrap', gap: '0 10px', flexGrow: 1 }}>
          <span className="c-w6">Have a look</span>
          {waiting === null ? null : (
            <span className={waiting === 0 ? 'c-t2' : 'c-w6'} data-testid="looks-waiting" style={waiting === 0 ? undefined : { color: 'var(--soft-t)' }}>
              {waiting === 0 ? 'Nothing waiting' : `${waiting.toLocaleString('en')} ${waiting === 1 ? 'free trial' : 'free trials'} may be an older business opening again`}
            </span>
          )}
        </span>
        <span className="c-btn c-btn-s c-btn-sm" style={{ flex: 'none' }}>
          {open ? 'Hide' : 'Show'}
          <ChevronDown size={18} aria-hidden="true" style={{ transform: open ? 'rotate(180deg)' : 'none' }} />
        </span>
      </button>
      {looks.error ? (
        <p className="c-s14" style={{ margin: 0, padding: '0 16px 14px' }}>
          {looks.error}{' '}
          <button type="button" className="c-btn c-btn-link" onClick={looks.reload}>
            Try again
          </button>
        </p>
      ) : null}
      {open ? (
        <div id={id}>
          <p className="c-s14 c-t2" style={{ margin: 0, padding: '0 16px 14px' }}>
            The owner may have had a free trial before, at a business listed under theirs. A clue, not proof: nothing has been done to them, and they have been told nothing. Checked every hour.
          </p>
          {rows.length > 0 ? (
            <ul style={{ margin: 0, padding: 0, listStyle: 'none', maxHeight: 440, overflowY: 'auto' }} aria-label="Businesses to have a look at" tabIndex={0}>
              {rows.map((look) => (
                <li key={look.gymId} style={{ borderTop: '1px solid var(--line)' }}>
                  {words[look.gymId] === undefined ? (
                    <Look
                      look={look}
                      onShut={onShut}
                      onDone={say}
                      onClosed={(business, gymId, text) => {
                        say(gymId, text);
                        onClosed(business);
                      }}
                    />
                  ) : (
                    <p className="c-s14 c-w6" role="status" style={{ margin: 0, padding: '12px 16px' }}>
                      {words[look.gymId]}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          ) : null}
          {looks.data !== null && looks.data.total > rows.length ? (
            <p className="c-s14 c-t2" style={{ margin: 0, padding: '10px 16px 14px', borderTop: '1px solid var(--line)' }}>
              Showing the newest {rows.length - dealtWith} of {waiting.toLocaleString('en')}.{' '}
              {dealtWith === 0 ? (
                'Clear some to see the rest.'
              ) : (
                <button type="button" className="c-btn c-btn-link" disabled={looks.loading} onClick={looks.reload}>
                  Show the next ones
                </button>
              )}
            </p>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
