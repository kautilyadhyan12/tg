import { useState } from 'react';
import { Eye } from 'lucide-react';
import { adminService, isDoorShut } from '../../api/adminApi';
import { errorText } from '../../api/apiErrors';
import BusinessClose from './AdminClose';
import { calendarWords, clueWords } from './adminView';

// HAVE A LOOK (ROADMAP Stage 2 item 14b; Kd, 2026-10-17): free trials that may be an older business opening again, newest first, at
// the top of Businesses. A clue, never proof: nothing has been done to the business and it has been told nothing. Kd clears one, or
// closes the business there. What a press did is said in that warning's own place until the list is read again.

/** Shown before View all: many warnings never push the businesses off the screen. */
const FIRST = 3;

function Look({ look, onClosed, onDone, onShut }) {
  const [closing, setClosing] = useState(false);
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
            {look.clues.map((clue) => (
              <li key={`${clue.kind}:${clue.gymId}`} style={{ overflowWrap: 'anywhere' }}>
                {clueWords(clue)}
              </li>
            ))}
          </ul>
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
        <div style={{ background: 'var(--raise)', containerType: 'inline-size' }}>
          <BusinessClose business={look.business} onShut={onShut} onClose={() => setClosing(false)} onDone={(business, text) => onClosed(business, look.gymId, text)} />
        </div>
      ) : null}
    </>
  );
}

/** `looks` is `useRead`'s, kept by the page. `onClosed(business)`: a business closed here, for the list below. */
export default function AdminLooks({ looks, onClosed, onShut }) {
  const [all, setAll] = useState(false);
  // What was done to each since the list was read: said in its place, and gone once it is read again.
  const [done, setDone] = useState({ of: null, words: {} });
  const words = done.of === looks.data ? done.words : {};
  const say = (gymId, text) => setDone({ of: looks.data, words: { ...words, [gymId]: text } });
  const rows = looks.data?.looks ?? [];
  const waiting = looks.data === null ? null : looks.data.total - Object.keys(words).length;
  const shown = all ? rows : rows.slice(0, FIRST);
  return (
    <section className="c-card" aria-label="Have a look">
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, padding: '14px 16px' }}>
        <Eye size={18} aria-hidden="true" style={{ color: 'var(--accent)', flex: 'none', marginTop: 3 }} />
        <div>
          <p className="c-s15 m-0">
            <span className="c-w6">Have a look</span>
            {waiting === null ? null : <span className="c-t2" data-testid="looks-waiting"> {waiting <= 0 ? 'Nothing waiting' : waiting.toLocaleString('en')}</span>}
          </p>
          <p className="c-s14 c-t2 m-0">Free trials that may be an older business opening again. A clue, not proof: nothing has been done to them. Checked every hour.</p>
        </div>
      </div>
      {looks.error ? (
        <p className="c-s14" style={{ margin: 0, padding: '0 16px 14px' }}>
          {looks.error}{' '}
          <button type="button" className="c-btn c-btn-link" onClick={looks.reload}>
            Try again
          </button>
        </p>
      ) : null}
      {shown.length > 0 ? (
        <ul style={{ margin: 0, padding: 0, listStyle: 'none', maxHeight: all ? 480 : 'none', overflowY: all ? 'auto' : 'visible' }} aria-label="Businesses to have a look at" tabIndex={all ? 0 : undefined}>
          {shown.map((look) => (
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
      {rows.length > FIRST ? (
        <div style={{ borderTop: '1px solid var(--line)', padding: '10px 16px' }}>
          <button type="button" className="c-btn c-btn-link" aria-expanded={all} onClick={() => setAll(!all)}>
            {all ? 'Show fewer' : `View all ${rows.length.toLocaleString('en')}`}
          </button>
          {all && looks.data.total > rows.length ? (
            <p className="c-s14 c-t2" style={{ margin: '6px 0 0' }}>
              Showing the newest {rows.length} of {looks.data.total.toLocaleString('en')}. Clear some to see the rest.
            </p>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
