import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { WAIVER_MAX_CHARS, cleanWaiverText } from '@app/shared';
import { orgService, errorText } from '../../api/orgsApi';
import { readOnlyNote } from '../../pages/console/billingView';
import { waiverAbout } from '../../pages/console/agreementView';
import { signedCount, waiverAsksLine, waiverDraftState, waiverSaveLabel, waiverSavedLine, waiverSideLine, waiverStopWords, waiverSummary } from '../../pages/console/waiverView';
import { OpenUnder } from './ConsoleBoxes';
import { ConsoleFailed, ConsoleLoading } from './ConsoleStates';
import PlaceLink from './PlaceLink';
import { SettingsCard } from './SettingsSection';
import { useInSettings, useSettingsShown, useSettingsState } from './settingsSectionState';
import { say } from '../../utils/ownWords';

// WAIVER (ROADMAP 3e-i; the third look, V11-d), on `org.manage` as the server gates it. The gym
// writes its own waiver; people read it and sign by typing their name when they join in the app,
// and people already in the app are asked on their gym's page. Changing the words asks
// everybody again, and the box says so before Save. Save and Turn off stay at the foot of the
// window; Turn off asks under its button (from the bottom on a phone).

// `membersName`: what this person's menu calls the Members page (`membersPageName`).
export default function WaiverPanel({ org, readOnly, membersTo = '../members', membersName = say('Members') }) {
  const gymId = org.id;
  const fieldId = useId();
  const turnOffButton = useRef(null);
  const onScreen = useSettingsShown();
  const [data, setData] = useState(null);
  const [draft, setDraft] = useState('');
  const [loadError, setLoadError] = useState(null);
  const [saveError, setSaveError] = useState(null);
  const [stopError, setStopError] = useState(null);
  const [busy, setBusy] = useState(null);
  // What the last save or stop said, until the words are typed in again.
  const [doneLine, setDoneLine] = useState(null);
  const [asking, setAsking] = useState(false);

  const fetchWaiver = useCallback(
    (isLive = () => true) =>
      orgService
        .getGymWaiver(gymId)
        .then((res) => {
          if (!isLive()) return;
          setData(res.data);
          setDraft(res.data.waiver?.text ?? '');
        })
        .catch((err) => {
          if (isLive()) setLoadError(errorText(err, "We couldn't load your waiver."));
        }),
    [gymId],
  );

  useEffect(() => {
    let cancelled = false;
    void fetchWaiver(() => !cancelled);
    return () => {
      cancelled = true;
    };
  }, [fetchWaiver]);

  const retry = () => {
    setLoadError(null);
    void fetchWaiver();
  };

  const state = data === null ? { canSave: false, problem: null } : waiverDraftState(data, draft);
  const canSave = state.canSave && busy === null && !readOnly;
  const off = readOnly || busy !== null;
  const asks = data === null || !state.canSave ? null : waiverAsksLine(data, draft);
  const unsaved = data !== null && cleanWaiverText(draft) !== cleanWaiverText(data.waiver?.text ?? '');
  useSettingsState({ line: waiverSideLine(data), attention: loadError !== null, unsaved });
  // Inside Settings a link off the page asks Leave this page? in the middle, when anything is not
  // saved; drawn anywhere else, the button asks in place.
  const guard = !useInSettings();

  const save = async (event) => {
    event.preventDefault();
    if (!canSave) return;
    setBusy('save');
    setSaveError(null);
    try {
      const res = await orgService.saveGymWaiver(gymId, draft);
      setData(res.data);
      setDraft(res.data.waiver?.text ?? '');
      setDoneLine(waiverSavedLine(res.data));
    } catch (err) {
      setSaveError(errorText(err, "We couldn't save your waiver."));
    } finally {
      setBusy(null);
    }
  };

  const stop = async () => {
    setBusy('stop');
    setStopError(null);
    try {
      const res = await orgService.stopGymWaiver(gymId);
      setData(res.data);
      setDraft(res.data.waiver?.text ?? '');
      setAsking(false);
      setDoneLine(say('Waiver turned off. Members are not asked to sign it.'));
    } catch (err) {
      // Said inside the question, which stays open.
      setStopError(errorText(err, "We couldn't stop your waiver."));
    } finally {
      setBusy(null);
    }
  };

  const closeAsk = () => {
    if (busy !== null) return;
    setAsking(false);
    setStopError(null);
  };

  const stopWords = data === null ? null : waiverStopWords(data);

  return (
    <SettingsCard title="Waiver" sub={waiverSummary(data)}>
      <div className="c-stack" style={{ paddingBottom: loadError !== null || data === null ? 16 : 0 }}>
        <p className="c-s14 c-t1">{waiverAbout(org.name)}</p>
        {readOnly ? <p className="c-s14 c-t2">{readOnlyNote(org.orgType)}</p> : null}
        {loadError !== null ? (
          <ConsoleFailed message={loadError} onRetry={retry} newLook />
        ) : data === null ? (
          <ConsoleLoading label="Loading…" newLook />
        ) : (
          <form onSubmit={save} className="c-stack">
            {data.waiver === null ? (
              // Only until the gym has written its waiver: after that the box holds its own words.
              <div role="note" className="c-strip c-strip-warn">
                <span className="c-strip-words">
                  <span className="c-s15 c-w6 c-t1">No waiver yet.</span>
                  <span className="c-s14 c-t1">
                    {say('Write or paste your waiver below. Members sign it in the app when they join, or at the front desk on your screen. We do not write or review your waiver.')}
                  </span>
                </span>
              </div>
            ) : null}

            {data.waiver !== null && !data.inUse ? (
              <div className="c-strip c-strip-plain">
                <span className="c-strip-words">
                  <span className="c-s14 c-t1">{say('This waiver is turned off. Members are not asked to sign it. To turn it back on, select Use this waiver.')}</span>
                </span>
              </div>
            ) : null}

            <div className="c-field">
              <label htmlFor={fieldId} className="c-label">
                Your waiver
              </label>
              <textarea
                id={fieldId}
                value={draft}
                onChange={(event) => {
                  setDraft(event.target.value);
                  setDoneLine(null);
                  setSaveError(null);
                }}
                disabled={off}
                rows={14}
                maxLength={WAIVER_MAX_CHARS * 2}
                placeholder="Write or paste your waiver."
                className="c-area c-setwv-text"
              />
              {state.problem !== null ? (
                <p role="alert" className="c-err">
                  {state.problem}
                </p>
              ) : null}
              {asks !== null ? <p className="c-s14 c-t1">{asks}</p> : null}
            </div>

            {data.inUse ? (
              <div role="group" aria-label="Who has signed" className="c-setnames">
                <p className="c-s15 c-w6 c-t1">Who has signed</p>
                <p className="c-s14 c-t1">{signedCount(data).replace(/^./, (first) => first.toUpperCase())}.</p>
                <p className="c-s14 c-t2">
                  {say('To check whether a member has signed, open their page from')} {membersName} and look under App.
                </p>
                <PlaceLink to={membersTo} guard={guard}>
                  Open {membersName}
                </PlaceLink>
              </div>
            ) : null}

            {/* Save stays at the foot of the window while the section is on it (Kd, 2026-11-29). */}
            <div className="c-box-foot c-set-foot" data-testid="waiver-save">
              {saveError !== null ? (
                <div className="c-set-foot-line">
                  <ConsoleFailed message={saveError} newLook />
                </div>
              ) : null}
              <button type="submit" disabled={!canSave} className="c-btn c-btn-p">
                {busy === 'save' ? <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> : null}
                {busy === 'save' ? 'Saving…' : waiverSaveLabel(data)}
              </button>
              {doneLine !== null ? (
                <span role="status" className="c-s14 c-t2">
                  {doneLine}
                </span>
              ) : unsaved ? (
                <span className="c-s14 c-t2">You have changes that aren&apos;t saved.</span>
              ) : null}
            </div>

            {/* Turn off has its own line at the end, as Disconnect Square does on Payments: in the pinned bar, its
               question could not open whole on a phone turned sideways. */}
            {data.inUse ? (
              <div className="c-setwv-off">
                <button
                  ref={turnOffButton}
                  type="button"
                  onClick={() => {
                    setAsking(true);
                    setDoneLine(null);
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
            {asking && data.inUse && stopWords !== null && onScreen ? (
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
        )}
      </div>
    </SettingsCard>
  );
}
