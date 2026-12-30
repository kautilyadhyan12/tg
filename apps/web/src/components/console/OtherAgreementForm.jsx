import { useId, useRef, useState } from 'react';
import { Check, Loader2 } from 'lucide-react';
import { AGREEMENT_NAME_MAX, WAIVER_MAX_CHARS, cleanWaiverText } from '@app/shared';
import { useInSettings, useSettingsShown, useSettingsUnsaved } from './settingsSectionState';
import { orgService, errorCode, errorText } from '../../api/orgsApi';
import { otherDraftFrom, otherDraftState, otherSaveChanges, otherSaveLabel, otherSavedLine, otherStopWords, signedLine } from '../../pages/console/agreementView';
import { OpenUnder } from './ConsoleBoxes';
import PlaceLink from './PlaceLink';
import { say } from '../../utils/ownWords';

// ANOTHER OF THE BUSINESS'S AGREEMENTS (ROADMAP 18u-ii-a; the third look, V11-e; board
// `SettingsAgreementAdd`), in Settings under its row or under Add agreement: its name, its words
// and the lines of the price list it is used for. Everything waits for Save, which stays at the
// foot of the window while the form is on it; before it, the form says which lines move from
// another agreement or go back to the main one. Turn off asks under its button first.

function Tick({ checked, onChange, disabled, children, note }) {
  return (
    <button type="button" role="checkbox" aria-checked={checked} onClick={() => onChange(!checked)} disabled={disabled} className="c-setag-tick">
      <span className={checked ? 'c-check c-check-on' : 'c-check'}>{checked ? <Check aria-hidden="true" className="w-3.5 h-3.5" strokeWidth={3} /> : null}</span>
      <span className="c-setag-tick-words">
        <span className="c-s15 c-t1">{children}</span>
        {note !== null ? <span className="c-s14 c-t2">{note}</span> : null}
      </span>
    </button>
  );
}

// `other`: the agreement as saved, or null for a new one. `onDone(data, line, id)`: saved or stopped.
// `onCancel`: Add agreement's way out; null for an agreement already saved, which stays open.
// `onStale(said)`: another member of staff moved a line since this screen loaded; Settings reads again.
export default function OtherAgreementForm({ gymId, data, other, readOnly, membersTo = '../members', membersName = say('Members'), onDone, onStale = () => {}, onCancel }) {
  const nameId = useId();
  const textId = useId();
  const turnOffButton = useRef(null);
  const onScreen = useSettingsShown();
  const [draft, setDraft] = useState(() => otherDraftFrom(data, other));
  const [busy, setBusy] = useState(null);
  const [problem, setProblem] = useState(null);
  const [stopError, setStopError] = useState(null);
  const [asking, setAsking] = useState(false);

  const state = otherDraftState(data, other, draft);
  // Inside Settings, a change here marks Membership agreements Not saved (V11-a).
  const plainDraft = (d) => JSON.stringify([d.name.trim(), cleanWaiverText(d.text), [...d.usedFor].sort()]);
  const unsaved = plainDraft(draft) !== plainDraft(otherDraftFrom(data, other));
  useSettingsUnsaved(`other-${other?.id ?? 'new'}`, unsaved);
  const guard = !useInSettings() && unsaved;
  const canSave = state.canSave && busy === null && !readOnly;
  const changes = state.canSave ? otherSaveChanges(data, other, draft) : [];
  const off = readOnly || busy !== null;
  const change = (patch) => {
    setDraft((d) => ({ ...d, ...patch }));
    setProblem(null);
  };
  const tick = (id, on) => change({ usedFor: on ? [...draft.usedFor, id] : draft.usedFor.filter((x) => x !== id) });

  const save = async (event) => {
    event.preventDefault();
    if (!canSave) return;
    setBusy('save');
    setProblem(null);
    try {
      // With the price list as this screen showed it: a line moved since is never saved over.
      const body = { name: draft.name.trim(), text: draft.text, usedFor: draft.usedFor, seen: data.prices.map((p) => ({ id: p.id, agreementId: p.agreementId })) };
      const res = other === null ? await orgService.addOtherAgreement(gymId, body) : await orgService.saveOtherAgreement(gymId, other.id, body);
      const savedId = res.data.others.find((o) => o.name.toLowerCase() === body.name.toLowerCase())?.id ?? null;
      onDone(res.data, otherSavedLine(body.name, data, res.data), savedId);
    } catch (err) {
      const said = errorText(err, "We couldn't save this agreement.");
      setProblem(said);
      if (errorCode(err) === 'prices_changed') onStale(said);
      setBusy(null);
    }
  };

  const stop = async () => {
    setBusy('stop');
    setStopError(null);
    try {
      const res = await orgService.stopOtherAgreement(gymId, other.id);
      onDone(res.data, say`${other.name} turned off. Members are not asked to sign it.`, other.id);
    } catch (err) {
      // Said inside the question, which stays open.
      setStopError(errorText(err, "We couldn't stop this agreement."));
      setBusy(null);
    }
  };

  const closeAsk = () => {
    if (busy !== null) return;
    setAsking(false);
    setStopError(null);
  };

  const stopWords = other === null ? null : otherStopWords(data, other);

  return (
    <form onSubmit={save} className="c-setag-form" aria-label={other === null ? 'Add agreement' : `Change ${other.name}`}>
      <div className="c-field">
        <label htmlFor={nameId} className="c-label">
          Name
        </label>
        <input
          id={nameId}
          type="text"
          value={draft.name}
          onChange={(event) => change({ name: event.target.value })}
          disabled={off}
          maxLength={AGREEMENT_NAME_MAX + 20}
          placeholder="Class pack terms"
          className="c-input"
        />
      </div>

      <div className="c-field">
        <label htmlFor={textId} className="c-label">
          Terms
        </label>
        <textarea
          id={textId}
          value={draft.text}
          onChange={(event) => change({ text: event.target.value })}
          disabled={off}
          rows={10}
          maxLength={WAIVER_MAX_CHARS * 2}
          placeholder="Write or paste the terms for these memberships."
          className="c-area c-setag-text"
        />
      </div>

      <div role="group" aria-label="Used for" className="c-field">
        <span className="c-label">Used for</span>
        {data.prices.length === 0 ? (
          <p className="c-s14 c-t2">Your price list is empty. Add memberships on the Memberships page, then select them here.</p>
        ) : (
          // Up to 60 memberships: never taller than the window, they scroll in their own box.
          <div className="c-setag-ticks" data-testid="used-for">
            {data.prices.map((price) => {
              const elsewhere = price.agreementId !== null && price.agreementId !== other?.id ? data.others.find((o) => o.id === price.agreementId) : undefined;
              return (
                <Tick key={price.id} checked={draft.usedFor.includes(price.id)} onChange={(on) => tick(price.id, on)} disabled={off} note={elsewhere === undefined ? null : `Currently uses ${elsewhere.name}`}>
                  {price.name}
                </Tick>
              );
            })}
          </div>
        )}
        <p className="c-s14 c-t2">Memberships you don&apos;t select use the default agreement.</p>
      </div>

      {state.problem !== null ? (
        <p role="alert" className="c-err">
          {state.problem}
        </p>
      ) : null}
      {other !== null && other.inUse ? (
        // The same box as under the default agreement.
        <div role="group" aria-label="Who has signed" className="c-setnames">
          <p className="c-s15 c-w6 c-t1">Who has signed</p>
          <p className="c-s14 c-t1">{signedLine(other.signed)}</p>
          <p className="c-s14 c-t2">{say("To view a member's signed agreement, open the member on")} {membersName} and go to Memberships.</p>
          <PlaceLink to={membersTo} guard={guard}>
            Open {membersName}
          </PlaceLink>
        </div>
      ) : null}
      {changes.length > 0 ? (
        <div className="c-stack-xs">
          {changes.map((line) => (
            <p key={line} className="c-s14 c-t1">
              {line}
            </p>
          ))}
        </div>
      ) : null}

      {/* Save stays at the foot of the window while this form is on it. */}
      <div className="c-box-foot c-set-foot c-setag-foot">
        {problem !== null ? (
          <p role="alert" className="c-err c-set-foot-line">
            {problem}
          </p>
        ) : null}
        <button type="submit" disabled={!canSave} className="c-btn c-btn-p">
          {busy === 'save' ? <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> : null}
          {busy === 'save' ? 'Saving…' : otherSaveLabel(other)}
        </button>
        {onCancel !== null ? (
          <button type="button" onClick={onCancel} disabled={busy !== null} className="c-btn c-btn-s">
            Cancel
          </button>
        ) : null}
        {unsaved ? <span className="c-s14 c-t2">You have changes that aren&apos;t saved.</span> : null}
      </div>

      {other !== null && other.inUse ? (
        <div className="c-setag-off">
          <button
            ref={turnOffButton}
            type="button"
            onClick={() => {
              setAsking(true);
              setStopError(null);
            }}
            disabled={off}
            aria-expanded={asking}
            className="c-btn c-btn-d"
          >
            Turn off
          </button>
        </div>
      ) : null}
      {asking && stopWords !== null && onScreen ? (
        <OpenUnder anchorRef={turnOffButton} label={stopWords.question} onClose={closeAsk}>
          <h2 className="c-h2">{stopWords.question}</h2>
          <div className="c-stack-xs">
            <p className="c-s14 c-t1">{stopWords.changes}</p>
            <p className="c-s14 c-t2">{stopWords.kept}</p>
          </div>
          {stopError !== null ? (
            <p role="alert" className="c-err">
              {stopError}
            </p>
          ) : null}
          <div className="c-flow-s">
            <button type="button" onClick={() => void stop()} disabled={busy !== null} className="c-btn c-btn-lg c-btn-ds">
              {busy === 'stop' ? <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> : null}
              Turn off
            </button>
            <button type="button" onClick={closeAsk} disabled={busy !== null} className="c-btn c-btn-lg c-btn-s" data-autofocus>
              Cancel
            </button>
          </div>
        </OpenUnder>
      ) : null}
    </form>
  );
}
