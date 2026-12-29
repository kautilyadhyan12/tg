import { useState } from 'react';
import { ADMIN_GIFT_DAYS_MAX } from '@app/shared';
import { adminService, isDoorShut } from '../../api/adminApi';
import { errorText } from '../../api/apiErrors';
import { NAMES_SHOWN, giveDoneWords, giveWords, namesWords, takeBackDoneWords, takeBackWords } from './adminView';

// KWAZO PRO FREE FROM KD (ROADMAP Stage 2 item 14c; Kd, 2026-12-29): the ticked people get KWAZO Pro for 15 days, 30 days or
// a number he types, after a box names each of them with the day theirs ends, and who will not change and why. It ends by
// itself, and Take back ends it now. Each press carries an id of its own, so one sent again after a lost connection never
// gives the days twice.

const newPress = () => globalThis.crypto.randomUUID();
const PRESETS = ['15', '30'];

/** Some people by name; past a few, See all names every one, since each is somebody who will change. */
function Names({ people }) {
  const [all, setAll] = useState(false);
  return (
    <>
      {namesWords(people, all)}
      {people.length > NAMES_SHOWN ? (
        <>
          {' '}
          <button type="button" className="c-btn c-btn-link" onClick={() => setAll(!all)}>
            {all ? 'Show fewer' : 'See all'}
          </button>
        </>
      ) : null}
    </>
  );
}

/** The two presses for the ticked people. */
export function GiftControls({ chosen, setBox }) {
  const [length, setLength] = useState('15');
  const [typed, setTyped] = useState('');
  const [problem, setProblem] = useState(null);
  const ask = () => {
    const said = length === 'other' ? typed.trim() : length;
    const days = /^\d+$/.test(said) ? Number(said) : 0;
    if (days < 1 || days > ADMIN_GIFT_DAYS_MAX) {
      setProblem(`Type a number of days from 1 to ${String(ADMIN_GIFT_DAYS_MAX)}.`);
      return;
    }
    setProblem(null);
    setBox({ kind: 'give', pressId: newPress(), days, words: giveWords(chosen, days), problem: null });
  };
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <span className="c-s14 c-t2">KWAZO Pro free for</span>
          <select className="c-input" style={{ width: 'auto' }} value={length} onChange={(e) => { setLength(e.target.value); setProblem(null); setBox(null); }}>
            {PRESETS.map((n) => (
              <option key={n} value={n}>
                {n} days
              </option>
            ))}
            <option value="other">My own number</option>
          </select>
        </label>
        {length === 'other' ? (
          <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span className="sr-only">How many days</span>
            <input
              className="c-input"
              style={{ width: 80 }}
              inputMode="numeric"
              maxLength={3}
              value={typed}
              aria-invalid={problem !== null}
              onChange={(e) => { setTyped(e.target.value); setProblem(null); setBox(null); }}
            />
            <span className="c-s14 c-t2">days</span>
          </label>
        ) : null}
        <button type="button" className="c-btn c-btn-s" onClick={ask}>
          Give KWAZO Pro free
        </button>
        {chosen.some((p) => p.giftUntil !== null) ? (
          <button type="button" className="c-btn c-btn-s" onClick={() => { setProblem(null); setBox({ kind: 'take', words: takeBackWords(chosen), problem: null }); }}>
            Take back KWAZO Pro
          </button>
        ) : null}
      </div>
      {problem !== null ? (
        <p role="alert" className="c-s14" style={{ margin: 0, color: 'var(--bad)' }}>
          {problem}
        </p>
      ) : null}
    </div>
  );
}

/** What is about to happen, to whom and until when; pressed, it says what did in the same place. */
export function GiftBox({ box, setBox, onDone, onShut, reload }) {
  const [saving, setSaving] = useState(false);
  const { words } = box;
  const giving = box.kind === 'give';
  const confirm = async () => {
    setSaving(true);
    try {
      const userIds = words.change.map((p) => p.id);
      if (giving) onDone(giveDoneWords(await adminService.givePro({ pressId: box.pressId, userIds, days: box.days }), words.change));
      else onDone(takeBackDoneWords(await adminService.takeBackPro({ userIds }), words.change));
    } catch (err) {
      if (isDoorShut(err)) onShut();
      // The answer may have been lost after it was saved: the box stays, with the same press, and the list says what is so.
      const lost = err?.response === undefined;
      setBox({
        ...box,
        problem: lost
          ? `We couldn't tell whether that was saved. Press ${giving ? 'Give KWAZO Pro free' : 'Take back KWAZO Pro'} again${giving ? ': the days are never added twice' : ''}.`
          : errorText(err, "That didn't save. Nothing was changed; please try again."),
      });
      reload();
    } finally {
      setSaving(false);
    }
  };
  return (
    <div role="dialog" aria-label={giving ? 'Check before giving' : 'Check before taking back'} className="c-banner-info" style={{ padding: 14, borderRadius: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
      <span className="c-s15 c-w6">{words.change.length === 0 ? 'Nobody to change.' : words.question}</span>
      {words.lines.map((line) => (
        <span key={line.after} className="c-s14">
          <Names people={line.people} />
          {line.after}
        </span>
      ))}
      {words.change.length > 0 ? <span className="c-s14">{words.will}</span> : null}
      {words.stay.map((line) => (
        <span key={line.after} className="c-s14 c-t2">
          No change for <Names people={line.people} />
          {line.after}
        </span>
      ))}
      {box.problem !== null ? (
        <span role="alert" className="c-s14 c-w6" style={{ color: 'var(--bad)' }}>
          {box.problem}
        </span>
      ) : null}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {words.change.length > 0 ? (
          <button type="button" className="c-btn c-btn-p" disabled={saving} onClick={() => void confirm()}>
            {saving ? 'Saving…' : giving ? 'Give KWAZO Pro free' : 'Take back KWAZO Pro'}
          </button>
        ) : null}
        <button type="button" className="c-btn c-btn-s" disabled={saving} onClick={() => setBox(null)}>
          Cancel
        </button>
      </div>
    </div>
  );
}
