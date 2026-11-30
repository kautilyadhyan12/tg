import { useCallback, useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { orgService, errorText } from '../../api/orgsApi';
import { readOnlyNote } from '../../pages/console/billingView';
import {
  OVERDUE_CHOICES,
  WAIVER_CHOICES,
  WHO_CHOICES,
  notListedLine,
  overdueHint,
  previewNames,
  previewPartLine,
  previewWords,
  rulesChanged,
  rulesSavedLine,
  rulesSideLine,
  rulesSummary,
  waiverHint,
} from '../../pages/console/checkinRulesView';
import { ConsoleFailed, ConsoleLoading } from './ConsoleStates';
import PlaceLink from './PlaceLink';
import SettingsNames from './SettingsNames';
import { SettingsCard } from './SettingsSection';
import { useInSettings, useSettingsState } from './settingsSectionState';

// WHO CAN CHECK IN (ROADMAP 16d; spec Part 3 §12.4; the third look, V11-d), on `org.manage` as
// the server gates it. The gym picks whom its front desk checks in, what it does with an overdue
// payment and with somebody who has not signed its waiver (3e-ii); all three wait for one Save,
// which stays at the foot of the window. Under the choices the box names who the desk would send
// to staff today and how many it would not, before anything is saved.

/** One question: its choices as boxes, the picked one lit. `wide`: each choice has a line under
 *  it, so they stand one under the other. */
function Choices({ legend, name, choices, value, onPick, disabled, hint, wide = false, children }) {
  return (
    <fieldset className="c-setbk-part" aria-label={legend}>
      <p className="c-s15 c-w6 c-t1">{legend}</p>
      <div className={wide ? 'c-stack-s' : 'c-choices'}>
        {choices.map((choice) => (
          <label key={choice.value} className={`c-choice c-setbk-choice${value === choice.value ? ' c-choice-on' : ''}`}>
            <input type="radio" name={name} value={choice.value} checked={value === choice.value} onChange={() => onPick(choice.value)} disabled={disabled} />
            <span className="c-stack-xs">
              <span className="c-s15 c-w6">{choice.label}</span>
              {choice.hint ? <span className="c-s14 c-t2">{choice.hint}</span> : null}
            </span>
          </label>
        ))}
      </div>
      {hint ? <p className="c-s14 c-t2">{hint}</p> : null}
      {children}
    </fieldset>
  );
}

/** Who the desk sends to staff today under the choices picked, and who it does not. */
function Today({ preview, changed, attendanceTo, guard }) {
  if (preview.status === 'loading') return <ConsoleLoading label="Working out who this stops…" newLook />;
  if (preview.status === 'failed') return <ConsoleFailed message={preview.error} onRetry={preview.retry} newLook />;
  const words = previewWords(preview.data, changed);
  if (words === null) return null;
  const alsoStopped = notListedLine(preview.data, changed);
  return (
    <SettingsNames
      label="Who is sent to staff today"
      title={words.title}
      names={(all) => previewNames(preview.data, all)}
      person={(one) => (
        <>
          {one.name} <span className="c-t2">· {one.reason}</span>
        </>
      )}
      partLine={previewPartLine}
    >
      {words.rest !== null ? <p className="c-s14 c-t2">{words.rest}</p> : null}
      {alsoStopped !== null ? <p className="c-s14 c-t1">{alsoStopped}</p> : null}
      {preview.data.stopped > 0 || alsoStopped !== null ? (
        <>
          <p className="c-s14 c-t2">
            At the desk they read &ldquo;Please see a member of staff&rdquo;, with no name and no reason. Your staff can still check them in on the Attendance page,
            which says why. Your own staff are always checked in when they scan their own pass.
          </p>
          <PlaceLink to={attendanceTo} guard={guard}>
            Open Attendance
          </PlaceLink>
        </>
      ) : null}
    </SettingsNames>
  );
}

// Settings shows one section at a time, always open. `waiverTo`: the Waiver section in
// Settings, for a gym with no waiver in use.
export default function CheckinRulesPanel({ org, readOnly, attendanceTo = '../attendance', waiverTo = null }) {
  const gymId = org.id;
  const [saved, setSaved] = useState(null);
  const [overdueAfterDays, setOverdueAfterDays] = useState(0);
  const [waiverInUse, setWaiverInUse] = useState(false);
  const [draft, setDraft] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [saveError, setSaveError] = useState(null);
  const [saving, setSaving] = useState(false);
  // What the last save said, until a choice is picked again; null before one.
  const [savedLine, setSavedLine] = useState(null);
  // The last answer about who the choices stop, with the choices it was asked for.
  const [answer, setAnswer] = useState(null);
  const [attempt, setAttempt] = useState(0);

  const fetchRules = useCallback(
    (isLive = () => true) =>
      orgService
        .getCheckinRules(gymId)
        .then((res) => {
          if (!isLive()) return;
          setSaved(res.data.rules);
          setOverdueAfterDays(res.data.overdueAfterDays);
          setWaiverInUse(res.data.waiverInUse);
          setDraft(res.data.rules);
        })
        .catch((err) => {
          if (isLive()) setLoadError(errorText(err, "We couldn't load who can check in."));
        }),
    [gymId],
  );

  useEffect(() => {
    let cancelled = false;
    void fetchRules(() => !cancelled);
    return () => {
      cancelled = true;
    };
  }, [fetchRules]);

  const who = draft?.who ?? null;
  const overdue = draft?.overdue ?? null;
  const waiver = draft?.waiver ?? null;
  // Who the choices on screen stop today: asked again each time one is picked. An answer
  // is drawn only for the choices on screen now, so an older one never stands under them.
  const askedFor = who === null || overdue === null || waiver === null ? null : `${who}|${overdue}|${waiver}|${String(attempt)}`;
  useEffect(() => {
    if (who === null || overdue === null || waiver === null) return undefined;
    let live = true;
    const key = `${who}|${overdue}|${waiver}|${String(attempt)}`;
    void orgService
      .previewCheckinRules(gymId, { who, overdue, waiver })
      .then((res) => {
        if (live) setAnswer({ key, data: res.data, error: null });
      })
      .catch((err) => {
        if (live) setAnswer({ key, data: null, error: errorText(err, "We couldn't work out who this stops.") });
      });
    return () => {
      live = false;
    };
  }, [gymId, who, overdue, waiver, attempt]);
  const preview =
    answer === null || answer.key !== askedFor
      ? { status: 'loading', data: null, error: null }
      : answer.error !== null
        ? { status: 'failed', data: null, error: answer.error }
        : { status: 'ready', data: answer.data, error: null };

  const retry = () => {
    setLoadError(null);
    void fetchRules();
  };

  const ready = saved !== null && draft !== null;
  const changed = ready && rulesChanged(draft, saved);
  // Save waits for the box that names who it stops: nothing is saved unseen.
  const canSave = changed && !saving && !readOnly && preview.status === 'ready';
  const off = readOnly || saving;
  useSettingsState({ line: rulesSideLine(saved), attention: loadError !== null, unsaved: changed });
  // Inside Settings a link off the page asks Leave this page? in the middle, when anything is not
  // saved; drawn anywhere else, the button asks in place.
  const guard = !useInSettings();

  const pick = (patch) => {
    setDraft({ ...draft, ...patch });
    setSavedLine(null);
    setSaveError(null);
  };

  const save = async (event) => {
    event.preventDefault();
    if (!canSave) return;
    setSaving(true);
    setSaveError(null);
    try {
      const res = await orgService.updateCheckinRules(gymId, draft);
      setSaved(res.data.rules);
      setOverdueAfterDays(res.data.overdueAfterDays);
      setWaiverInUse(res.data.waiverInUse);
      setDraft(res.data.rules);
      setSavedLine(rulesSavedLine(res.data.rules, preview.data));
    } catch (err) {
      setSaveError(errorText(err, "We couldn't save who can check in."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <SettingsCard title="Who can check in" sub={rulesSummary(saved)}>
      {loadError !== null ? (
        <div className="c-stack" style={{ paddingBottom: 16 }}>
          <ConsoleFailed message={loadError} onRetry={retry} newLook />
        </div>
      ) : !ready ? (
        <div className="c-stack" style={{ paddingBottom: 16 }}>
          <ConsoleLoading label="Loading…" newLook />
        </div>
      ) : (
        <form onSubmit={save} className="c-stack" style={{ gap: 0 }}>
          {readOnly ? <p className="c-s14 c-t2 c-setmsg-intro">{readOnlyNote(org.orgType)}</p> : null}
          <p className="c-s14 c-t2 c-setmsg-intro">
            Choose who your front desk checks in when they scan a pass or a key tag. This reads the memberships, payments and waiver signatures you keep in this app.
          </p>
          <Choices legend="Who the front desk checks in" name={`checkin-who-${gymId}`} choices={WHO_CHOICES} value={draft.who} onPick={(value) => pick({ who: value })} disabled={off} wide />
          <Choices
            legend="Someone with an overdue payment"
            name={`checkin-overdue-${gymId}`}
            choices={OVERDUE_CHOICES}
            value={draft.overdue}
            onPick={(value) => pick({ overdue: value })}
            disabled={off}
            hint={overdueHint(overdueAfterDays)}
          />
          <Choices
            legend="Someone who has not signed your waiver"
            name={`checkin-waiver-${gymId}`}
            choices={WAIVER_CHOICES}
            value={draft.waiver}
            onPick={(value) => pick({ waiver: value })}
            disabled={off}
            hint={waiverInUse ? waiverHint(true) : null}
          >
            {waiverInUse ? null : (
              <div className="c-strip c-strip-plain" data-testid="no-waiver">
                <span className="c-strip-words">
                  <span className="c-s14 c-t1">{waiverHint(false)}</span>
                </span>
                {waiverTo === null ? null : (
                  <PlaceLink to={waiverTo} guard={guard}>
                    Set up your waiver
                  </PlaceLink>
                )}
              </div>
            )}
          </Choices>

          <div className="c-setbk-part">
            <Today
              key={`${draft.who}-${draft.overdue}-${draft.waiver}`}
              preview={{ ...preview, retry: () => setAttempt((n) => n + 1) }}
              changed={changed}
              attendanceTo={attendanceTo}
              guard={guard}
            />
          </div>

          {/* Save stays at the foot of the window while the section is on it (Kd, 2026-11-29). */}
          <div className="c-box-foot c-set-foot" data-testid="checkin-rules-save">
            {saveError !== null ? (
              <div className="c-set-foot-line">
                <ConsoleFailed message={saveError} newLook />
              </div>
            ) : null}
            <button type="submit" disabled={!canSave} className="c-btn c-btn-p">
              {saving ? <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> : null}
              {saving ? 'Saving…' : 'Save changes'}
            </button>
            {savedLine !== null ? (
              <span role="status" className="c-s14 c-t2">
                {savedLine}
              </span>
            ) : changed ? (
              <span className="c-s14 c-t2">
                {preview.status === 'ready' ? "You have changes that aren't saved." : "You have changes that aren't saved. Save waits until it has worked out who this stops."}
              </span>
            ) : null}
          </div>
        </form>
      )}
    </SettingsCard>
  );
}
