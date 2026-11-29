import { useCallback, useEffect, useState } from 'react';
import { orgWords } from '@app/shared';
import { ChevronDown, Copy, Loader2, Plus } from 'lucide-react';
import { ConsoleFailed } from './ConsoleStates';
import { SettingsCard } from './SettingsSection';
import { useSettingsState } from './settingsSectionState';
// `_ _ : _ _`, shared with the Classes screen since 17b-i — see its own header.
import TimePick from './TimePick';
import {
  WEEKDAYS,
  closureAbsentReason,
  closureDateLabel,
  copyDayToAll,
  daySummary,
  gymToday,
  hoursDraft,
  hoursProblem,
  hoursRequest,
  hoursSummary,
  mintSessionId,
  sameHoursDraft,
} from '../../pages/console/hoursView';
import { canManageOrg } from '../../pages/console/gymDetailsView';
import { readOnlyNote } from '../../pages/console/billingView';
import { CLOSURES_SHOWN, closuresShown, hoursLine } from '../../pages/console/settingsView';
import { refreshConsoleOrgsAfterChange } from '../../pages/console/consoleOrgs';
import { orgService, errorText } from '../../api/orgsApi';

// WHEN WE'RE OPEN — the web half of Kd's opening-hours rulings (:26624, :26684,
// :26736). The server half shipped 2026-09-01 with four routes and no caller;
// this is the caller.
//
// **THE `unset` STATE IS THE WHOLE PANEL'S SUBJECT, not a corner of it.** A gym
// that has never filled this in has no session rows — byte-identical to a gym
// that is genuinely shut every day — so every sentence on this screen and on the
// member's card branches on the MODE before drawing a word. Printing "Closed"
// for a gym that has simply not answered is :5807 and would have hit every
// existing gym on day one.
//
// IT READS ITS OWN DATA, unlike `GymDetailsPanel` next door, and that is
// deliberate: hours are not on the console's kept org answer (the server keeps
// them off `/v1/orgs/mine`, which is loaded on every dashboard paint and capped
// at 100 gyms). So this panel owns one read, and passes `forceOpen` when that
// read fails — a failure that arrives while the section is shut would otherwise
// be invisible.
//
// WHO SEES IT: whoever holds `org.manage` — the owner by default, and a manager
// an owner has ticked it across to. It asks for the POWER, never the job title
// (:16095's Critical/High). Hiding is not the enforcement; the server refuses
// every request either way (R3.3).

// Settings shows one section at a time, always open, so it takes no `startOpen`: a link to this
// section (Overview's Start here list) opens Settings on it.
export default function OpeningHoursPanel({ org, privileges, readOnly = false }) {
  const allowed = canManageOrg(privileges);
  const gymId = org?.id;
  // The words this panel speaks (roadmap 2b).
  const words = orgWords(org?.orgType);

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [hours, setHours] = useState(null);

  const [lastSeen, setLastSeen] = useState(null);
  const [draft, setDraft] = useState(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(null);
  const [saved, setSaved] = useState(false);

  const [closureDay, setClosureDay] = useState('');
  const [closureNote, setClosureNote] = useState('');
  const [closureBusy, setClosureBusy] = useState(false);
  const [closureError, setClosureError] = useState(null);
  const [closureNotice, setClosureNotice] = useState(null);

  /** WHICH DAYS ARE UNFOLDED — Kd, 2026-09-01: *"if gym adds multiple times
   *  then a box becomes ttoo big there should be hide or drop button for the
   *  other day so when click it shows and if click again then only again undo
   *  the drop clicking other day should not undo the drop"*.
   *
   *  **A SET, NOT A SINGLE VALUE, AND THAT IS THE RULING RATHER THAN A
   *  DETAIL.** A single `openDay` would make this an accordion where opening
   *  Tuesday shuts Monday, which is exactly what he said must not happen. Each
   *  day is its own toggle and a day closes only when that same day is
   *  clicked again.
   *
   *  **Everything starts FOLDED**, because the folded row already shows the
   *  day's times — the point was a shorter screen, not a hidden one. */
  const [openDays, setOpenDays] = useState(() => new Set());
  const [clockSaving, setClockSaving] = useState(false);
  // Closed on a date lists the next few; View all lists every one, in a box that scrolls.
  const [allClosures, setAllClosures] = useState(false);

  /** ONE FETCH, TWO CALLERS — the mount effect and the retry button. Written
   *  once rather than twice because the two differ only in cancellation, and a second
   *  copy is where the error arm and the success arm drift apart.
   *
   *  `isLive` lets the effect drop a late answer after unmount; the retry passes
   *  nothing, because a person pressed it and the panel is on screen. */
  const fetchHours = useCallback(
    (isLive = () => true) =>
      orgService
        .getHours(gymId)
        .then((res) => {
          if (!isLive()) return;
          const next = res.data?.hours ?? null;
          setHours(next);
          const fresh = hoursDraft(next);
          setLastSeen(fresh);
          setDraft(fresh);
          setLoading(false);
        })
        .catch((err) => {
          if (!isLive()) return;
          // NOT AN EMPTY STATE. A failed read must never be drawn as "this gym
          // has no opening times" — that is :8267's class, and here it would put
          // the very sentence :26736 forbids in front of an owner. The section
          // forces itself open so the failure is seen rather than hidden behind
          // a heading.
          setLoadError(errorText(err, "We couldn't load your opening times."));
          setLoading(false);
        }),
    // `useCallback` rather than an eslint exemption: the only thing this closes
    // over is `gymId` (the setters are stable), so the identity is honest and
    // the effect below can depend on it without re-reading on every keystroke.
    [gymId],
  );

  const retry = () => {
    setLoading(true);
    setLoadError(null);
    void fetchHours();
  };

  useEffect(() => {
    if (gymId === undefined) return undefined;
    let cancelled = false;
    void fetchHours(() => !cancelled);
    return () => {
      cancelled = true;
    };
  }, [gymId, fetchHours]);

  const timezone = hours?.timezone ?? org?.timezone ?? 'UTC';
  const today = gymToday(timezone);
  /** THE GYM'S OWN CLOCK, from the hours read and falling back to the org
   *  row the console already holds — so the switch below shows the right
   *  state before the read lands, and a gym that has never set hours still
   *  has a clock to be asked about. */
  const clockFormat = hours?.clockFormat ?? org?.clockFormat ?? '24h';
  const problem = draft === null ? null : hoursProblem(draft, clockFormat);
  const request = draft === null ? null : hoursRequest(draft);
  const touched = draft !== null && lastSeen !== null && !sameHoursDraft(draft, lastSeen);
  const canSave = allowed && !readOnly && !saving && request !== null && problem === null && touched;
  // The side list's line; a failed read is marked there, so it is seen while another section shows.
  useSettingsState({ line: hoursLine(hours, loading), attention: loadError !== null, unsaved: touched || closureDay !== '' || closureNote.trim() !== '' });

  const edit = (next) => {
    setDraft(next);
    // A confirmation about bytes that are no longer on screen is a false
    // sentence; a refusal left standing reads as a refusal of what is there now.
    setSaved(false);
    setSaveError(null);
  };

  const setMode = (mode) => {
    if (draft === null) return;
    edit({ ...draft, mode });
  };

  /** **A ROW IS ADDRESSED BY ITS OWN ID, NEVER BY ITS POSITION** — the same
   *  sentence `mintSessionId` and the `key` below are written on, applied to the
   *  two functions that CHANGE a row rather than to the one that draws it.
   *
   *  It was safe while it was an index, and it was safe by accident: nothing
   *  currently reorders `day.sessions` in place — `hoursProblem` and
   *  `hoursRequest` each sort a COPY — so a position still named the row the
   *  owner clicked. **The first sort that lands on the draft itself would make
   *  an edit land on somebody else's row, silently**, which is T3 round 1's
   *  Critical/High arriving a third way. Identity belongs to the row; a position
   *  is a fact about a list at one moment. */
  const editSession = (weekday, id, field, value) => {
    if (draft === null) return;
    edit({
      ...draft,
      days: draft.days.map((day) =>
        day.weekday !== weekday
          ? day
          : {
              ...day,
              sessions: day.sessions.map((s) => (s.id === id ? { ...s, [field]: value } : s)),
            },
      ),
    });
  };

  const addSession = (weekday) => {
    if (draft === null) return;
    edit({
      ...draft,
      days: draft.days.map((day) =>
        day.weekday !== weekday
          ? day
          : {
              ...day,
              // ITS OWN IDENTITY FROM THE MOMENT IT EXISTS — see `mintSessionId`.
              // A row identified by its position hands its contents to whichever
              // row moves into that position when another one is deleted.
              sessions: [...day.sessions, { id: mintSessionId(), opens: '', closes: '' }],
            },
      ),
    });
  };

  /** FOLD OR UNFOLD ONE DAY. Every other day is left exactly as it was — that is
   *  Kd's *"clicking other day should not undo the drop"*, and it is why this
   *  copies the Set instead of replacing it with one value. */
  const toggleDay = (weekday) => {
    setOpenDays((current) => {
      const next = new Set(current);
      if (next.has(weekday)) next.delete(weekday);
      else next.add(weekday);
      return next;
    });
  };

  /** "SAME EVERY DAY" — copy this day's times onto the other six. It overwrites,
   *  which is his own sentence: the button means *these are my hours*, and the
   *  way he described changing one afterwards only works if the copy landed
   *  everywhere first. */
  const applyToAll = (weekday) => {
    if (draft === null) return;
    edit(copyDayToAll(draft, weekday));
  };

  /** THE CLOCK SWITCH SAVES ON ITS OWN, and it does NOT go through the hours
   *  form.
   *
   *  It rides on `PATCH /v1/orgs/:gymId` rather than `PUT /hours` for a reason
   *  that is not tidiness: a gym which has never SET hours cannot send a `PUT`
   *  at all (`unset` is not a sendable mode), and that gym is precisely the one
   *  sitting on this screen about to type its first timetable — it must be able
   *  to pick its clock first. It also means flipping the display never touches
   *  the week, so it cannot fail for a reason about opening times.
   *
   *  **The console's kept org answer is refreshed quietly afterwards**, because
   *  the same row feeds this panel's fallback and every other screen. */
  const changeClock = async (next) => {
    if (!allowed || readOnly || clockSaving || next === clockFormat) return;
    setClockSaving(true);
    setSaveError(null);
    try {
      await orgService.updateOrg(gymId, { clockFormat: next });
      setHours((current) => (current === null ? current : { ...current, clockFormat: next }));
      refreshConsoleOrgsAfterChange();
    } catch (err) {
      setSaveError(errorText(err, "We couldn't change the clock. Please try again."));
    } finally {
      setClockSaving(false);
    }
  };

  /** THE ✕. By id for `editSession`'s reason, and here the cost of a position
   *  would be a row the owner did not point at being destroyed. */
  const removeSession = (weekday, id) => {
    if (draft === null) return;
    edit({
      ...draft,
      days: draft.days.map((day) =>
        day.weekday !== weekday
          ? day
          : { ...day, sessions: day.sessions.filter((s) => s.id !== id) },
      ),
    });
  };

  const save = async (e) => {
    e.preventDefault();
    // THE SECOND DOOR. The button is disabled in every one of these states, but a
    // form submits on Enter too and browsers differ on whether a disabled default
    // button stops that — `GymDetailsPanel`'s recorded reason, and `readOnly` is
    // in here for exactly it: without this line a lapsed gym's owner would fire
    // the request from a time box and meet the server's 409.
    if (!canSave || request === null) return;
    setSaving(true);
    setSaveError(null);
    try {
      const res = await orgService.setHours(gymId, request);
      const next = res.data?.hours ?? null;
      setHours(next);
      // THE SERVER'S OWN ANSWER GOES BACK INTO THE FORM, never the draft: it is
      // the normalised one (sessions sorted, empty days dropped), and it is what
      // makes Save go quiet afterwards, since the draft and the row now agree.
      const fresh = hoursDraft(next);
      setLastSeen(fresh);
      setDraft(fresh);
      setSaved(true);
    } catch (err) {
      setSaveError(errorText(err, "We couldn't save your opening times. Please try again."));
    } finally {
      setSaving(false);
    }
  };

  const closeDay = async (e) => {
    e.preventDefault();
    if (!allowed || readOnly || closureBusy || closureDay === '') return;
    setClosureBusy(true);
    setClosureError(null);
    setClosureNotice(null);
    try {
      const body = closureNote.trim() === '' ? { day: closureDay } : { day: closureDay, note: closureNote.trim() };
      const res = await orgService.closeDay(gymId, body);
      setHours(res.data?.hours ?? null);
      // **THE SAVE CAN SUCCEED AND NOT APPEAR, and saying so is this card's
      // carry-forward from T3 round 1.** The write has no date window on purpose
      // (a gym typing last night's closure in at 1am is telling the truth late)
      // while the read is today-forward and capped at a year — so re-rendering
      // the reply and stopping there would look exactly like a silent failure.
      setClosureNotice(closureAbsentReason(closureDay, today, org?.orgType));
      setClosureDay('');
      setClosureNote('');
    } catch (err) {
      setClosureError(errorText(err, "We couldn't save that. Please try again."));
    } finally {
      setClosureBusy(false);
    }
  };

  const undoClosure = async (day) => {
    if (!allowed || readOnly || closureBusy) return;
    setClosureBusy(true);
    setClosureError(null);
    setClosureNotice(null);
    try {
      const res = await orgService.removeClosure(gymId, day);
      setHours(res.data?.hours ?? null);
    } catch (err) {
      setClosureError(errorText(err, "We couldn't undo that. Please try again."));
    } finally {
      setClosureBusy(false);
    }
  };

  const controlsOff = !allowed || readOnly || saving;

  const closures = closuresShown(hours?.closures, allClosures);
  const closureCount = (hours?.closures ?? []).length;

  return (
    <SettingsCard title="When we're open" sub={loading || loadError !== null ? 'Your opening times.' : hoursSummary(hours, org?.orgType)}>
      <div className="c-stack" style={{ gap: 28 }}>
        {readOnly ? <p className="c-s14 c-t2">{readOnlyNote(org?.orgType)}</p> : null}

        {loading ? (
          <p className="c-s14 c-t2 flex items-center gap-2">
            <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" />
            Loading your opening times…
          </p>
        ) : loadError !== null ? (
          <ConsoleFailed message={loadError} onRetry={retry} newLook />
        ) : (
          <>
            <form onSubmit={save} className="c-stack" style={{ gap: 20 }}>
              {/* THE CLOCK THIS GYM READS ITS OWN HOURS ON (Kd, 2026-09-01). It saves on its
                  own, outside the form below, as a PATCH on the gym: a gym that has never set
                  hours cannot send PUT /hours, and that gym is exactly the one about to type its
                  first timetable. It changes every screen this gym owns, its members' too. */}
              <fieldset className="c-field">
                {/* "Time format", the word calendars and gym software use for it (Kd asked, 2026-11-29). */}
                <legend className="c-label">Time format</legend>
                <span className="c-hint">How times are shown to you and to your {words.people}.</span>
                <div className="c-set-radios">
                  {[
                    ['12h', '12-hour'],
                    ['24h', '24-hour'],
                  ].map(([value, label]) => (
                    <label key={value} className={`c-choice c-set-radio${clockFormat === value ? ' c-choice-on' : ''}`}>
                      <input
                        type="radio"
                        name="clock-format"
                        checked={clockFormat === value}
                        onChange={() => void changeClock(value)}
                        disabled={!allowed || readOnly || clockSaving}
                      />
                      <span className="c-s15 c-w6">{label}</span>
                    </label>
                  ))}
                </div>
              </fieldset>

              {/* THE THREE STATES, AND `unset` IS SHOWN AS A SENTENCE RATHER THAN OFFERED AS A
                  CHOICE: a gym that has answered cannot un-answer (the server's union does not
                  admit `unset`), so a third choice would be one whose every save is refused. */}
              <fieldset className="c-field">
                <legend className="c-label">When is your {words.it} open?</legend>
                {draft?.mode === 'unset' ? (
                  <span className="c-hint">
                    You haven&apos;t said yet. Until you do, your {words.people} aren&apos;t shown anything about your opening times.
                  </span>
                ) : null}
                <div className="c-set-radios">
                  {[
                    ['open_24h', 'Open 24 hours'],
                    ['scheduled', 'Set opening times'],
                  ].map(([value, label]) => (
                    <label key={value} className={`c-choice c-set-radio${draft?.mode === value ? ' c-choice-on' : ''}`}>
                      <input type="radio" name="hours-mode" checked={draft?.mode === value} onChange={() => setMode(value)} disabled={controlsOff} />
                      <span className="c-s15 c-w6">{label}</span>
                    </label>
                  ))}
                </div>
              </fieldset>

              {draft?.mode === 'scheduled' ? (
                <div className="c-stack" style={{ gap: 8 }}>
                  {/* SAID ONCE, HERE, INSTEAD OF EVERY EMPTY ROW CLAIMING IT (Kd: "if time is
                      not chosen then beside day why closed is showing?"). */}
                  <p className="c-s14 c-t2">A day with no times is a day you are closed.</p>
                  {WEEKDAYS.map((weekday) => {
                    const day = draft.days.find((d) => d.weekday === weekday.iso);
                    const sessions = day?.sessions ?? [];
                    // Each day folds on its own; opening one never shuts another (Kd, 2026-09-01).
                    const isOpen = openDays.has(weekday.iso);
                    return (
                      <div key={weekday.iso} className="c-set-day">
                        {/* THE FOLDED ROW STILL SAYS WHAT THE DAY IS: the point was a shorter
                            screen, not a hidden one. */}
                        <button type="button" onClick={() => toggleDay(weekday.iso)} aria-expanded={isOpen} className="c-set-day-h">
                          <span className="c-s15 c-w6 c-t1">{weekday.label}</span>
                          <span className="flex items-center gap-2 min-w-0">
                            <span className="c-s14 c-t2 c-set-day-sum">{daySummary(sessions, clockFormat)}</span>
                            <ChevronDown
                              aria-hidden="true"
                              className="w-[18px] h-[18px] c-t3 flex-shrink-0 transition-transform"
                              style={{ transform: isOpen ? 'rotate(180deg)' : 'none' }}
                            />
                          </span>
                        </button>

                        {isOpen ? (
                          <div className="c-set-day-b">
                            {sessions.map((session, index) => (
                              /* KEYED BY THE ROW'S OWN ID, NEVER BY ITS POSITION (T3 round 1):
                                 with an index, deleting a row handed the next row's data to the
                                 deleted row's still-mounted boxes. The row wraps between the
                                 two times, never inside one. */
                              <div key={session.id} className="c-set-session">
                                {/* The label carries the session number: a day can hold many. */}
                                <TimePick
                                  label={`${weekday.label} session ${String(index + 1)} opens`}
                                  kind="opens"
                                  value={session.opens}
                                  clockFormat={clockFormat}
                                  onChange={(v) => editSession(weekday.iso, session.id, 'opens', v)}
                                  disabled={controlsOff}
                                  newLook
                                />
                                <span className="c-s14 c-t2 h-11 flex items-center">to</span>
                                <TimePick
                                  label={`${weekday.label} session ${String(index + 1)} closes`}
                                  kind="closes"
                                  value={session.closes}
                                  clockFormat={clockFormat}
                                  onChange={(v) => editSession(weekday.iso, session.id, 'closes', v)}
                                  disabled={controlsOff}
                                  newLook
                                />
                                <button
                                  type="button"
                                  onClick={() => removeSession(weekday.iso, session.id)}
                                  disabled={controlsOff}
                                  aria-label={`Remove ${weekday.label} session ${String(index + 1)}`}
                                  className="c-btn c-btn-quiet c-btn-sm"
                                >
                                  Remove
                                </button>
                              </div>
                            ))}

                            <div className="flex flex-wrap items-center gap-2">
                              <button type="button" onClick={() => addSession(weekday.iso)} disabled={controlsOff} className="c-btn c-btn-s c-btn-sm">
                                <Plus aria-hidden="true" className="w-4 h-4" />
                                Add a time
                              </button>
                              {/* ONLY ON A DAY THAT HAS SOMETHING TO COPY: on an empty day it would
                                  clear the whole week in one press. */}
                              {sessions.length > 0 ? (
                                <button type="button" onClick={() => applyToAll(weekday.iso)} disabled={controlsOff} className="c-btn c-btn-s c-btn-sm">
                                  <Copy aria-hidden="true" className="w-4 h-4" />
                                  Use these times every day
                                </button>
                              ) : null}
                            </div>
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              ) : null}

              {/* THE PROBLEM IS SHOWN BEFORE SAVE, not after a refusal. Every sentence mirrors a
                  rule the server enforces. */}
              {problem !== null ? (
                <p className="c-err" role="alert">
                  {problem}
                </p>
              ) : null}
              {saveError !== null ? (
                <p className="c-err" role="alert">
                  {saveError}
                </p>
              ) : null}

              {/* Save stays at the foot of the window while the week is on it (Kd, 2026-11-29). */}
              <div className="c-box-foot c-set-foot">
                <button type="submit" disabled={!canSave} className="c-btn c-btn-p">
                  {saving ? <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> : null}
                  Save opening times
                </button>
                {saved ? (
                  <span className="c-s14 c-t2" role="status">
                    Saved.
                  </span>
                ) : touched ? (
                  <span className="c-s14 c-t2">You have changes that aren&apos;t saved.</span>
                ) : null}
              </div>
            </form>

            {/* ── CLOSED ON A DATE ──────────────────────────────────────────────────────────
                THE DATED OVERRIDE, a different mechanism from the week above (:26684 §3).
                "Closed every Sunday" is the week; "closed on the 25th" is this. There is no
                repeat option here and there must never be one. */}
            <div className="c-stack c-set-part" style={{ gap: 16 }}>
              <div className="c-stack-xs">
                <h3 className="c-h3">Closed on a date</h3>
                <p className="c-s14 c-t2">For a holiday or a one-off. It clears itself once the date has passed.</p>
              </div>

              <form onSubmit={closeDay} className="c-set-close">
                <label className="c-field">
                  <span className="c-label">Date</span>
                  <input
                    type="date"
                    value={closureDay}
                    onChange={(e) => setClosureDay(e.target.value)}
                    /* THE WHOLE BOX OPENS THE CALENDAR (Kd, 2026-09-01: "for date i have to hand
                       type men"). `showPicker` throws where it is unsupported or not
                       user-activated, and typing must keep working then. */
                    onClick={(e) => {
                      try {
                        e.currentTarget.showPicker();
                      } catch {
                        /* older browser, or not user-activated — typing still works */
                      }
                    }}
                    /* NO `min` AND NO `max`: an HTML `min` silently refuses the form, which
                       made a past closure impossible to record, and the server takes one on
                       purpose. `closureAbsentReason` says what became of it instead. */
                    disabled={!allowed || readOnly || closureBusy}
                    aria-label="Date to close"
                    className="c-input c-set-native"
                  />
                </label>
                <label className="c-field c-set-close-why">
                  <span className="c-label">Reason (optional)</span>
                  <input
                    type="text"
                    value={closureNote}
                    onChange={(e) => setClosureNote(e.target.value)}
                    maxLength={120}
                    placeholder="Holi"
                    disabled={!allowed || readOnly || closureBusy}
                    aria-label="Reason"
                    className="c-input"
                  />
                </label>
                <button type="submit" disabled={!allowed || readOnly || closureBusy || closureDay === ''} className="c-btn c-btn-s">
                  Mark closed
                </button>
              </form>

              {closureError !== null ? (
                <p className="c-err" role="alert">
                  {closureError}
                </p>
              ) : null}
              {closureNotice !== null ? (
                <p className="c-s14 c-t1" role="status">
                  {closureNotice}
                </p>
              ) : null}

              {closureCount > 0 ? (
                <div className="c-stack" style={{ gap: 10 }}>
                  <ul className={`c-set-closures${allClosures ? ' c-set-closures-all' : ''}`} data-testid="closures">
                    {closures.rows.map((closure) => (
                      <li key={closure.day} className="c-set-closure">
                        <span className="c-s15 c-t1 min-w-0" style={{ overflowWrap: 'anywhere' }}>
                          Closed {closureDateLabel(closure.day)}
                          {closure.note !== null && closure.note !== '' ? <span className="c-t2"> — {closure.note}</span> : null}
                        </span>
                        <button
                          type="button"
                          onClick={() => void undoClosure(closure.day)}
                          disabled={!allowed || readOnly || closureBusy}
                          aria-label={`Undo closed ${closureDateLabel(closure.day)}`}
                          className="c-btn c-btn-s c-btn-sm flex-shrink-0"
                        >
                          Undo
                        </button>
                      </li>
                    ))}
                  </ul>
                  {closures.line !== null ? <p className="c-s14 c-t2">{closures.line}</p> : null}
                  {closureCount > CLOSURES_SHOWN ? (
                    <button type="button" onClick={() => setAllClosures((v) => !v)} className="c-btn c-btn-s c-btn-sm self-start">
                      {allClosures ? `Show the next ${String(CLOSURES_SHOWN)}` : `View all ${String(closureCount)} dates`}
                    </button>
                  ) : null}
                </div>
              ) : (
                /* Only reachable once the read has SUCCEEDED, so it is a real absence. */
                <p className="c-s14 c-t2">No dates coming up.</p>
              )}
            </div>
          </>
        )}
      </div>
    </SettingsCard>
  );
}
