import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { ChevronDown, Loader2, Plus } from 'lucide-react';
import { MAIN_AGREEMENT_NAME, WAIVER_MAX_CHARS, cleanWaiverText } from '@app/shared';
import { orgService, errorText } from '../../api/orgsApi';
import { readOnlyNote } from '../../pages/console/billingView';
import {
  AGREEMENTS_ABOUT,
  agreementAsksLine,
  agreementDraftState,
  agreementSaveLabel,
  agreementSavedLine,
  agreementStopWords,
  agreementSummary,
  mainAgreementLine,
  otherAgreementLine,
  signedLine,
  usedForNames,
  withLists,
} from '../../pages/console/agreementView';
import { OpenUnder } from './ConsoleBoxes';
import { ConsoleFailed, ConsoleLoading } from './ConsoleStates';
import OtherAgreementForm from './OtherAgreementForm';
import AgreementBookingsPart from './AgreementBookingsPart';
import PlaceLink from './PlaceLink';
import { SettingsCard } from './SettingsSection';
import { useInSettings, useSettingsShown, useSettingsState } from './settingsSectionState';
import { say } from '../../utils/ownWords';

// MEMBERSHIP AGREEMENTS (ROADMAP 18u-i; the third look, V11-e; boards `SettingsAgreement`,
// `SettingsAgreementAdd`), on `org.manage` as the server gates it. The business writes its own
// agreement; each membership it gives is signed on staff's screen, with that membership's details
// filled in above these words, and the person gets a copy by email. Changing the words keeps what
// was already signed, and the box says so before Save.
//
// Three parts, each under an orange heading: the default agreement, with its Save pinned at the
// foot of the window and Turn off asking under its button; Other agreements (18u-ii-a), each a
// row that opens its form under it, Add agreement opening one in place, the list scrolling in its
// own box once long; and Before they book (18u-iv), with its own Save.

// `membersName`: what this person's menu calls the Members page (`membersPageName`).
// `openAgreementId`: another agreement shown open at once (the price list's Open agreement);
// `openPress`: which press of that link, so pressed again it opens again.
export default function AgreementPanel({ org, readOnly, openAgreementId = null, openPress = null, membersTo = '../members', membersName = say('Members') }) {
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
  // Whether Add agreement's form is open ('new'), and what the last save of another agreement said.
  const [editing, setEditing] = useState(null);
  const [otherLine, setOtherLine] = useState(null);
  // The other agreements shown open: each is a row that opens and closes when pressed.
  const [openOthers, setOpenOthers] = useState(() => new Set(openAgreementId === null ? [] : [openAgreementId]));
  // A link to another agreement that arrives while the page is open opens it too.
  const linkNow = `${String(openAgreementId)}:${String(openPress)}`;
  const [wasLinked, setWasLinked] = useState(linkNow);
  // The one opened last, by a press or a link, is brought to the top of its list, the list whole in the
  // window, so its Save is in sight: once its row is drawn, which for a link may be after the list is read.
  const [opened, setOpened] = useState(() => (openAgreementId === null ? null : { id: openAgreementId }));
  if (linkNow !== wasLinked) {
    setWasLinked(linkNow);
    if (openAgreementId !== null) {
      setOpenOthers((now) => new Set(now).add(openAgreementId));
      setOpened({ id: openAgreementId });
    }
  }
  const broughtUp = useRef(null);
  useEffect(() => {
    if (opened === null || data === null || broughtUp.current === opened) return;
    const row = document.getElementById(`agreement-${opened.id}`);
    if (row === null) return;
    broughtUp.current = opened;
    row.scrollIntoView?.({ block: 'start' });
  }, [opened, data]);
  const toggleOther = (id) => {
    if (!openOthers.has(id)) setOpened({ id });
    setOpenOthers((now) => {
      const next = new Set(now);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };
  const otherDone = (next, line, id) => {
    setData(withLists(next));
    setEditing(null);
    setOtherLine({ at: id, text: line });
    // A new agreement is shown open where it was saved.
    if (id !== null) setOpenOthers((now) => new Set(now).add(id));
  };

  const fetchAgreement = useCallback(
    (isLive = () => true) =>
      orgService
        .getGymAgreement(gymId)
        .then((res) => {
          if (!isLive()) return;
          setData(withLists(res.data));
          setDraft(res.data.agreement?.text ?? '');
        })
        .catch((err) => {
          if (isLive()) setLoadError(errorText(err, "We couldn't load your membership agreement."));
        }),
    [gymId],
  );

  useEffect(() => {
    let cancelled = false;
    void fetchAgreement(() => !cancelled);
    return () => {
      cancelled = true;
    };
  }, [fetchAgreement]);

  const retry = () => {
    setLoadError(null);
    void fetchAgreement();
  };

  const state = data === null ? { canSave: false, problem: null } : agreementDraftState(data, draft);
  const canSave = state.canSave && busy === null && !readOnly;
  const off = readOnly || busy !== null;
  const asks = data === null || !state.canSave ? null : agreementAsksLine(data, draft);
  const unsaved = data !== null && cleanWaiverText(draft) !== cleanWaiverText(data.agreement?.text ?? '');
  useSettingsState({ line: data === null ? undefined : agreementSummary(data), attention: loadError !== null, unsaved });
  // Inside Settings a link off the page asks Leave this page? in the middle; drawn anywhere else,
  // the button asks in place.
  const guard = !useInSettings();

  const save = async (event) => {
    event.preventDefault();
    if (!canSave) return;
    setBusy('save');
    setSaveError(null);
    try {
      const res = await orgService.saveGymAgreement(gymId, draft);
      setDoneLine(agreementSavedLine(data, res.data));
      setData(withLists(res.data));
      setDraft(res.data.agreement?.text ?? '');
    } catch (err) {
      setSaveError(errorText(err, "We couldn't save your membership agreement."));
    } finally {
      setBusy(null);
    }
  };

  const stop = async () => {
    setBusy('stop');
    setStopError(null);
    try {
      const res = await orgService.stopGymAgreement(gymId);
      setData(withLists(res.data));
      setDraft(res.data.agreement?.text ?? '');
      setAsking(false);
      setDoneLine(say('Agreement turned off. Members are not asked to sign it.'));
    } catch (err) {
      // Said inside the question, which stays open.
      setStopError(errorText(err, "We couldn't stop your membership agreement."));
    } finally {
      setBusy(null);
    }
  };

  const closeAsk = () => {
    if (busy !== null) return;
    setAsking(false);
    setStopError(null);
  };

  const stopWords = agreementStopWords();
  const mainLine = data === null ? null : mainAgreementLine(data);

  return (
    <SettingsCard title="Membership agreements" sub={data === null ? null : agreementSummary(data)}>
      <div className="c-stack-s" style={{ paddingBottom: loadError !== null || data === null ? 16 : 0 }}>
        <p className="c-s14 c-t1">{say(AGREEMENTS_ABOUT)}</p>
        {readOnly ? <p className="c-s14 c-t2">{readOnlyNote(org.orgType)}</p> : null}
        {loadError !== null ? (
          <ConsoleFailed message={loadError} onRetry={retry} newLook />
        ) : data === null ? (
          <ConsoleLoading label="Loading…" newLook />
        ) : (
          <>
            <form onSubmit={save} className="c-setbk-part c-setag-main">
              <div className="c-setbk-words">
                <label htmlFor={fieldId} className="c-setbk-h">
                  {MAIN_AGREEMENT_NAME}
                </label>
                {mainLine !== null ? <p className="c-s14 c-t2">{mainLine}</p> : null}
              </div>

              {data.agreement === null ? (
                // Only until the business has written its agreement: after that the box holds its own words.
                <div role="note" className="c-strip c-strip-warn">
                  <span className="c-strip-words">
                    <span className="c-s15 c-w6 c-t1">{data.others.length > 0 ? 'No default agreement yet.' : 'No membership agreement yet.'}</span>
                    <span className="c-s14 c-t1">
                      {say('Write or paste your terms below: cancellation, refunds, freezes, fees and house rules. When you add a membership for a member, they sign the agreement on your screen and receive a copy by email.')}
                    </span>
                  </span>
                </div>
              ) : null}

              {data.agreement !== null && !data.inUse ? (
                <div className="c-strip c-strip-plain">
                  <span className="c-strip-words">
                    <span className="c-s14 c-t1">{say('This agreement is turned off. Members are not asked to sign it. To turn it back on, select Use this agreement.')}</span>
                  </span>
                </div>
              ) : null}

              <div className="c-field">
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
                  placeholder="Write or paste your membership terms."
                  className="c-area c-setwv-text"
                />
                <p className="c-s14 c-t2">{say("We do not write or review your terms. Each member's price and dates are added above your terms automatically.")}</p>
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
                  <p className="c-s14 c-t1">{signedLine(data.signed)}</p>
                  <p className="c-s14 c-t2">{say("To view a member's signed agreement, open the member on")} {membersName} and go to Memberships.</p>
                  <PlaceLink to={membersTo} guard={guard && unsaved}>
                    Open {membersName}
                  </PlaceLink>
                </div>
              ) : null}

              {/* Save stays at the foot of the window while the default agreement is on it (Kd, 2026-11-29). */}
              <div className="c-box-foot c-set-foot" data-testid="agreement-save">
                {saveError !== null ? (
                  <div className="c-set-foot-line">
                    <ConsoleFailed message={saveError} newLook />
                  </div>
                ) : null}
                <button type="submit" disabled={!canSave} className="c-btn c-btn-p">
                  {busy === 'save' ? <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> : null}
                  {busy === 'save' ? 'Saving…' : agreementSaveLabel(data)}
                </button>
                {doneLine !== null ? (
                  <span role="status" className="c-s14 c-t2">
                    {doneLine}
                  </span>
                ) : unsaved ? (
                  <span className="c-s14 c-t2">You have changes that aren&apos;t saved.</span>
                ) : null}
              </div>

              {/* Turn off has its own line, as on Waiver: in the pinned bar its question could not open whole on a phone turned sideways. */}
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
              {asking && data.inUse && onScreen ? (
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

            <div role="group" aria-label="Other agreements" className="c-setbk-part">
              {data.others.length > 0 ? <h3 className="c-setbk-h">Other agreements</h3> : null}
              {data.others.length > 0 ? (
                // Never taller than the window: a long list scrolls in its own box, an opened form with it.
                <ul className="c-setag-list" aria-label="Your other agreements" data-testid="other-agreements">
                  {data.others.map((other) => {
                    const open = openOthers.has(other.id);
                    return (
                      <li key={other.id} id={`agreement-${other.id}`} className="c-setag">
                        <button type="button" aria-expanded={open} onClick={() => toggleOther(other.id)} className="c-setag-row">
                          <span className="c-setag-words">
                            <span className="c-s15 c-w6 c-t1">{other.name}</span>
                            <span className="c-s14 c-t2">{otherAgreementLine(data, other)}</span>
                          </span>
                          <ChevronDown aria-hidden="true" className="c-setag-go" style={{ transform: open ? 'rotate(180deg)' : 'none' }} />
                        </button>
                        {/* Drawn again from what was saved whenever this agreement or its memberships change. */}
                        {open ? (
                          <OtherAgreementForm
                            key={`${other.id}:${String(other.agreement.version)}:${other.name}:${String(other.inUse)}:${usedForNames(data, other.id).join('|')}`}
                            gymId={gymId}
                            data={data}
                            other={other}
                            readOnly={readOnly}
                            membersTo={membersTo}
                            membersName={membersName}
                            onDone={otherDone}
                            onStale={(said) => {
                              // Its form is drawn again from what is saved now, so what was refused is said under its row.
                              setOtherLine({ at: other.id, text: said });
                              void fetchAgreement();
                            }}
                            onCancel={null}
                          />
                        ) : null}
                        {otherLine !== null && otherLine.at === other.id ? (
                          <p role="status" className="c-s14 c-t2 c-setag-said">
                            {otherLine.text}
                          </p>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              ) : null}
              {editing === 'new' ? (
                <OtherAgreementForm
                  key="new"
                  gymId={gymId}
                  data={data}
                  other={null}
                  readOnly={readOnly}
                  onDone={otherDone}
                  onStale={() => void fetchAgreement()}
                  onCancel={() => setEditing(null)}
                />
              ) : (
                <div className="c-stack-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setEditing('new');
                      setOtherLine(null);
                    }}
                    disabled={readOnly || busy !== null}
                    className="c-btn c-btn-s self-start"
                  >
                    <Plus aria-hidden="true" className="w-4 h-4" />
                    Add agreement
                  </button>
                  {data.others.length === 0 ? <p className="c-s14 c-t2">Add a separate agreement for memberships with different terms, for example class packs.</p> : null}
                </div>
              )}
            </div>
            {data.inUse || data.others.some((other) => other.inUse) ? (
              <AgreementBookingsPart
                gymId={gymId}
                readOnly={readOnly}
                membersTo={membersTo}
                version={`${String(data.inUse)}:${String(data.signed)}:${data.others.map((other) => `${other.id}:${String(other.inUse)}:${String(other.signed)}`).join('|')}`}
              />
            ) : null}
          </>
        )}
      </div>
    </SettingsCard>
  );
}
