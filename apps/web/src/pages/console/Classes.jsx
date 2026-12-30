import { useCallback, useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { orgWords } from '@app/shared';
import { Archive, Clock, Loader2, Pencil, Plus, RotateCcw } from 'lucide-react';
import { orgService, errorText } from '../../api/orgsApi';
import {
  ConfirmInline,
  ConsoleFailed,
  ConsoleLoading,
} from '../../components/console/ConsoleStates';
import { SidePanel } from '../../components/console/ConsoleBoxes';
import { intoView } from '../../components/console/intoView';
import LineSearch from '../../components/console/LineSearch';
import OpenLine from '../../components/console/OpenLine';
import { SEARCH_PAST, lineMatches } from '../../components/console/lineMatches';
import { useOpenLines } from '../../components/console/useOpenLines';
import BookingRulesLine from '../../components/console/BookingRulesLine';
import BookingsEndBox from '../../components/console/BookingsEndBox';
import TrainerSessionsBox from '../../components/console/TrainerSessionsBox';
import {
  CoachField,
  DateField,
  DaysPick,
  Field,
  LengthField,
  RunFields,
  SizeField,
  StartTimePick,
} from './ClassFields';
import ClassWeek from './ClassWeek';
import { OnlineBox, OnlineFields } from './ClassOnline';
import { onlineButton, onlineLine, onlineNeedsLink, onlineProblem } from './classOnlineView';
import { useConsoleOrg } from './useConsoleOrg';
import { viewerPrivileges } from './consoleView';
import { dayOrNull, placeTo } from './consolePlaces';
import { consoleIsReadOnly, readOnlyNote } from './billingView';
import { addDays, clockLabel, gymToday } from './hoursView';
import {
  archivedPageNote,
  bulkEditBounds,
  bulkEditDraft,
  bulkEditProblem,
  bulkEditRequest,
  bulkEditSlots,
  CLASS_COLOUR_CHOICES,
  canManageSchedule,
  classDraft,
  classLineWords,
  classProblem,
  classRequest,
  classSwatch,
  emptyClassDraft,
  openingView,
  peopleLine,
  repeatDatesLine,
  repeatDraft,
  repeatEditDraft,
  repeatEditMoves,
  repeatEditNote,
  repeatEditProblem,
  repeatEditRequest,
  repeatProblem,
  repeatRequest,
  replaceQuestion,
  replacesAsked,
  slotEditable,
  timeRange,
  timetableLists,
  toggleBulkSlot,
  toggleWeekday,
  updateFromBounds,
  weekdayLine,
} from './classesView';
import { bookingsAsked, endingMark } from './bookingsEndView';
import { openSessionName } from './membershipTypesView';
import { sessionsAsked } from './trainerSessionsView';
import EmptyPage from '../../components/console/EmptyPage';
import ZoneNow from '../../components/console/ZoneNow';
import TickLine from '../../components/console/TickLine';
import ViewAll from '../../components/console/ViewAll';

// CLASSES — the gym's timetable (Part 3 §13.3). Its words are gym software's
// (Kd, RULINGS 2026-09-23): a class, its time slots, Cancel, Archive, Restore;
// the Calendar tab is `ClassWeek.jsx`.
//
// Every time here is the gym's own clock; the server turns each date into an
// instant against the gym's zone, and the dates beside a time slot are the ones
// the server wrote.
//
// What takes classes off the calendar says so in full ("Cancel time slot", "Cancel class") and asks
// first, under what was pressed (Kd, 2026-09-22); a form's own "Cancel" only shuts the form. Add class, Edit class, a new time
// slot, Edit on a time slot and Bulk edit open from the right with Save at the foot;
// the bookings a change would end are named in the middle (V8; the boards `Classes`,
// `ClassAdd`, `ClassTimeSlot`, `ClassSlotEdit`).

/** Time slots a class shows before View all, one under the other (CLAUDE.md §4, a busy day). */
const SLOTS_FIRST = 4;
/** Archived classes shown before View all, one under the other. */
const ARCHIVED_FIRST = 10;

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

function Problem({ text }) {
  return text === null ? null : (
    <p className="c-s14 c-w5 m-0" style={{ color: 'var(--warn)' }}>
      {text}
    </p>
  );
}

function SaveFailed({ text }) {
  return text === null ? null : (
    <p className="c-s14 c-w5 m-0" role="alert" style={{ color: 'var(--bad)' }}>
      {text}
    </p>
  );
}

/** One form for adding a class and for editing one, in its panel. The parent keys it on
 *  the class id so a draft is never carried from one class to another. */
function ClassForm({ draft, setDraft, orgType, staff, disabled, problem, ask = null }) {
  const set = (patch) => setDraft({ ...draft, ...patch });
  return (
    <div className="flex flex-col gap-5">
      <Field label="Name">
        <input
          value={draft.name}
          onChange={(e) => set({ name: e.target.value })}
          disabled={disabled}
          maxLength={80}
          placeholder="Sunrise Yoga"
          className="c-input"
          data-autofocus
        />
      </Field>

      <Field label="Description (optional)">
        <textarea
          value={draft.description}
          onChange={(e) => set({ description: e.target.value })}
          disabled={disabled}
          maxLength={500}
          rows={2}
          className="c-area"
        />
      </Field>

      <RunFields draft={draft} set={set} staff={staff} disabled={disabled} forClass />

      <div className="c-field">
        <span className="c-label">Colour</span>
        <div className="flex flex-wrap gap-2">
          {CLASS_COLOUR_CHOICES.map((choice) => (
            <button
              key={choice.name}
              type="button"
              onClick={() => set({ colour: choice.name })}
              disabled={disabled}
              aria-label={choice.name}
              aria-pressed={draft.colour === choice.name}
              className="c-swatch rounded-full"
              style={{
                background: choice.swatch ?? 'transparent',
                outline: draft.colour === choice.name ? '2px solid var(--t1)' : 'none',
                outlineOffset: '2px',
              }}
            />
          ))}
        </div>
      </div>

      <TickLine checked={draft.openGym} onChange={(on) => set({ openGym: on })} disabled={disabled}>
        {openSessionName(orgType)} (not a taught class)
      </TickLine>

      <Problem text={problem} />
      {ask}
    </div>
  );
}

/** A new time slot: its days, its start time and dates, and its length, coach
 *  and size, filled in from the class's defaults. */
function RepeatForm({ draft, setDraft, staff, clockFormat, today, disabled, ask = null, country = null }) {
  const problem = repeatProblem(draft);
  const set = (patch) => setDraft({ ...draft, ...patch });
  return (
    <div className="flex flex-col gap-5">
      <DaysPick
        weekdays={draft.weekdays}
        onToggle={(iso) => setDraft(toggleWeekday(draft, iso))}
        disabled={disabled}
      />
      <StartTimePick
        value={draft.time}
        clockFormat={clockFormat}
        onChange={(time) => setDraft({ ...draft, time })}
        disabled={disabled}
      />

      <div className="grid gap-5">
        <DateField
          label="Start date"
          value={draft.startsOn}
          min={today}
          max={addDays(today, 365)}
          today={today}
          onChange={(startsOn) => setDraft({ ...draft, startsOn })}
          disabled={disabled}
        />
        <DateField
          label="End date (optional)"
          value={draft.endsOn}
          min={draft.startsOn || today}
          max={addDays(today, 730)}
          today={today}
          onChange={(endsOn) => setDraft({ ...draft, endsOn })}
          disabled={disabled}
          emptyText="No end date"
          onClear={() => setDraft({ ...draft, endsOn: '' })}
        />
      </div>

      <RunFields draft={draft} set={set} staff={staff} disabled={disabled} forClass={false} />
      <OnlineFields draft={draft} set={set} disabled={disabled} country={country} />

      {/* A bad link is said under its own box. */}
      <Problem text={problem === onlineProblem(draft) ? null : problem} />
      {ask}
    </div>
  );
}

/** Editing a time slot from a date: its days, start time, length, coach and
 *  size. When a move would replace classes changed on their own, the server
 *  asks and the question stands where Save was, in the panel's foot. */
function RepeatEditForm({ schedule, draft, setDraft, bounds, today, staff, clockFormat, disabled, ask = null }) {
  const problem = repeatEditProblem(draft, bounds);
  const set = (patch) => setDraft({ ...draft, ...patch });
  return (
    <div className="flex flex-col gap-5">
      <DaysPick
        weekdays={draft.weekdays}
        onToggle={(iso) => setDraft(toggleWeekday(draft, iso))}
        disabled={disabled}
      />
      <StartTimePick
        value={draft.time}
        clockFormat={clockFormat}
        onChange={(time) => set({ time })}
        disabled={disabled}
      />
      <RunFields draft={draft} set={set} staff={staff} disabled={disabled} forClass={false} />
      <DateField
        label="Update from"
        value={draft.updateFrom}
        min={bounds.min}
        max={bounds.max}
        today={today}
        onChange={(updateFrom) => set({ updateFrom })}
        disabled={disabled}
      />
      <p className="c-hint">{repeatEditNote(repeatEditMoves(schedule, draft))}</p>
      <Problem text={problem} />
      {ask}
    </div>
  );
}

/** One field of a bulk edit: a tick, and the box once it is ticked. */
function BulkChange({ label, on, onToggle, disabled, children }) {
  return (
    <div className="flex flex-col gap-2">
      <TickLine checked={on} onChange={onToggle} disabled={disabled}>
        {label}
      </TickLine>
      {on ? <div className="pl-7">{children}</div> : null}
    </div>
  );
}

/** BULK EDIT (TeamUp's name): a new length, coach or class size for the ticked
 *  time slots of one class, from an Update-from date. */
function BulkEditForm({ slots, draft, setDraft, bounds, today, staff, clockFormat, disabled, ask = null }) {
  const problem = bulkEditProblem(draft, bounds);
  const set = (patch) => setDraft({ ...draft, ...patch });
  return (
    <div className="flex flex-col gap-5">
      <div className="c-field">
        <span className="c-label">Time slots</span>
        {slots.map((slot) => (
          <TickLine
            key={slot.id}
            checked={draft.ticked.includes(slot.id)}
            onChange={() => setDraft(toggleBulkSlot(draft, slot.id))}
            disabled={disabled}
            note={
              <>
                {peopleLine(slot)}
                {/* Its dates, so the two halves of a time slot changed from a date can be told apart. */}
                <span className="block">{repeatDatesLine(slot)}</span>
              </>
            }
          >
            {weekdayLine(slot.weekdays)} ·{' '}
            <span className="whitespace-nowrap">{timeRange(slot.startMinute, slot.minutes, clockFormat)}</span>
          </TickLine>
        ))}
      </div>
      <BulkChange
        label="Change length"
        on={draft.changeMinutes}
        onToggle={() => set({ changeMinutes: !draft.changeMinutes })}
        disabled={disabled}
      >
        <LengthField draft={draft} set={set} disabled={disabled} />
      </BulkChange>
      <BulkChange
        label="Change coach"
        on={draft.changeCoach}
        onToggle={() => set({ changeCoach: !draft.changeCoach })}
        disabled={disabled}
      >
        <CoachField draft={draft} set={set} staff={staff} disabled={disabled} />
      </BulkChange>
      <BulkChange
        label="Change class size"
        on={draft.changePlaces}
        onToggle={() => set({ changePlaces: !draft.changePlaces })}
        disabled={disabled}
      >
        <SizeField draft={draft} set={set} disabled={disabled} />
      </BulkChange>
      <DateField
        label="Update from"
        value={draft.updateFrom}
        min={bounds.min}
        max={bounds.max}
        today={today}
        onChange={(updateFrom) => set({ updateFrom })}
        disabled={disabled}
      />
      <p className="c-hint">{repeatEditNote(false)}</p>
      <Problem text={problem} />
      {ask}
    </div>
  );
}

export default function Classes() {
  const { orgSlug } = useParams();
  const { loading: orgLoading, error: orgError, org, notFound, reload } = useConsoleOrg(orgSlug);
  const gymId = org?.id;

  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(null);
  const [timetable, setTimetable] = useState(null);
  const [staff, setStaff] = useState([]);
  const [busy, setBusy] = useState(null);
  const [actionError, setActionError] = useState(null);
  // The one panel open from the right: `{ kind, id, start }`, `kind` one of 'add', 'edit',
  // 'repeat' (a new time slot), 'repeatEdit' or 'bulk'; `id` the class or time slot it is
  // of; `start` its form as it opened, so closing with changes asks first.
  const [panel, setPanel] = useState(null);
  const [addDraft, setAddDraft] = useState(emptyClassDraft);
  const [editDraft, setEditDraft] = useState(emptyClassDraft);
  // Which row is asking a question — an id, so two rows never ask at once.
  const [confirming, setConfirming] = useState(null);
  const [repeatDraftState, setRepeatDraftState] = useState(() => repeatDraft(null, ''));
  // The time slot whose "Online class" box is open under it.
  const [onlineFor, setOnlineFor] = useState(null);
  const [repeatEditState, setRepeatEditState] = useState(() => repeatEditDraft(null));
  // A move the server asked about: how many classes it would replace, from
  // which date. Any change to the form puts Save back.
  const [replaceAsk, setReplaceAsk] = useState(null);
  // People booked on the classes a change would end, when the server asked: which
  // row asked (`archive:<id>`, `stop:<id>` or `move:<id>`) and who they are.
  const [endAsk, setEndAsk] = useState(null);
  // Personal training sessions a save would put a class over, when the server asked:
  // which form asked, the sessions, and the body it sent.
  const [sessionAsk, setSessionAsk] = useState(null);
  const [bulkState, setBulkState] = useState(() => bulkEditDraft([], ''));
  // Classes whose every time slot is listed, and whether every archived class is (one under the other).
  const [slotsAll, setSlotsAll] = useState([]);
  const [archivedAll, setArchivedAll] = useState(false);
  // The classes whose line is open, what is typed in the search over them, and the class just added
  // or restored: its line opens and says what is left to do.
  const lines = useOpenLines();
  const [query, setQuery] = useState('');
  const [justIn, setJustIn] = useState(null);

  const adding = panel?.kind === 'add';
  const editingRepeat = panel?.kind === 'repeatEdit' ? panel.id : null;
  const repeatFor = panel?.kind === 'repeat' ? panel.id : null;

  const [reloadKey, setReloadKey] = useState(0);
  // Which tab, in the address so a reload or a shared link keeps it.
  const [searchParams, setSearchParams] = useSearchParams();
  const inAddress = searchParams.get('view');
  const askedView = inAddress === 'week' || inAddress === 'list' ? inAddress : searchParams.get('open') === 'add' ? 'list' : null;
  // With none asked for, decided once, by the first read of the timetable (`openingView`): a time slot
  // added on the Classes tab never turns the page over.
  const [firstView, setFirstView] = useState(null);
  const view = askedView ?? firstView ?? (failed === null ? null : 'list');
  // A button on another page opens the Calendar on the week of one day (`&week=`).
  const startDay = dayOrNull(searchParams.get('week'));

  // The loading flag is set by the click, never inside the effect; Try again
  // bumps the key, which re-runs it.
  const retry = useCallback(() => {
    setLoading(true);
    setFailed(null);
    setReloadKey((n) => n + 1);
  }, []);

  useEffect(() => {
    if (gymId === undefined) return undefined;
    let live = true;
    void orgService
      .getClasses(gymId)
      .then((res) => {
        if (!live) return;
        setTimetable(res.data);
        const read = timetableLists(res.data);
        setFirstView((was) => was ?? openingView(read, gymToday(read.timezone)));
        setFailed(null);
        setLoading(false);
      })
      .catch((err) => {
        if (!live) return;
        setFailed(errorText(err, "We couldn't load your timetable."));
        setLoading(false);
      });
    return () => {
      live = false;
    };
    // `askedView` is here so the list is read again every time it is shown — by the
    // tab or by the browser's Back — since a date changed on the calendar moves
    // what its time slot shows next.
  }, [gymId, reloadKey, askedView]);

  // The coach list is a separate, optional read: somebody who may set the
  // timetable need not hold `staff.manage`, and its 403 is not this screen's
  // failure. An empty list leaves "No coach" as the only choice.
  useEffect(() => {
    if (gymId === undefined) return;
    let live = true;
    void orgService
      .getStaff(gymId)
      .then((res) => {
        if (live) setStaff(Array.isArray(res.data?.staff) ? res.data.staff : []);
      })
      .catch(() => {
        if (live) setStaff([]);
      });
    return () => {
      live = false;
    };
  }, [gymId]);

  // A panel opens alone: whatever asked under a row, or another panel, is put away.
  const openPanel = (kind, id, start) => {
    setActionError(null);
    setConfirming(null);
    setOnlineFor(null);
    setReplaceAsk(null);
    setEndAsk(null);
    setSessionAsk(null);
    setPanel({ kind, id, start: JSON.stringify(start) });
  };
  const closePanel = () => {
    setReplaceAsk(null);
    setEndAsk(null);
    setSessionAsk(null);
    setActionError(null);
    setPanel(null);
  };

  // New, in the bar across the top, opens Add class here (`?open=add`), once each time it is
  // pressed, then the address drops it.
  const opening = searchParams.get('open');
  const [openingSeen, setOpeningSeen] = useState(null);
  if (org && opening !== openingSeen) {
    setOpeningSeen(opening);
    if (opening === 'add' && !adding && canManageSchedule(viewerPrivileges(org)) && !consoleIsReadOnly(org)) {
      const start = emptyClassDraft();
      setAddDraft(start);
      setPanel({ kind: 'add', id: null, start: JSON.stringify(start) });
    }
  }
  useEffect(() => {
    if (opening === null || !org) return;
    setSearchParams(
      (was) => {
        const params = new URLSearchParams(was);
        params.delete('open');
        // The new class is on the Classes tab, where its time slots are added.
        if (opening === 'add') params.set('view', 'list');
        return params;
      },
      { replace: true },
    );
  }, [opening, org, setSearchParams]);

  if (orgLoading) {
    return (
      <div className="c-page">
        <ConsoleLoading label="Loading your business…" newLook />
      </div>
    );
  }
  if (orgError !== null) {
    return (
      <div className="c-page">
        <ConsoleFailed message={orgError} onRetry={reload} newLook />
      </div>
    );
  }
  if (notFound) {
    return (
      <div className="c-page">
        <section className="c-card p-5 md:p-6 flex flex-col gap-3">
          <p className="c-s15 c-t2">We couldn&apos;t find a business you own or work for at this address.</p>
          <Link to="/console" className="c-s15 c-w6 c-lk self-start">
            Your businesses
          </Link>
        </section>
      </div>
    );
  }

  const privileges = viewerPrivileges(org);
  const allowed = canManageSchedule(privileges);
  const readOnly = consoleIsReadOnly(org);
  const lists = timetableLists(timetable);
  const timezone = lists.timezone === '' ? org.timezone : lists.timezone;
  const today = gymToday(timezone);
  const locked = readOnly || !allowed;

  const run = async (key, call) => {
    setBusy(key);
    setActionError(null);
    try {
      const res = await call();
      setTimetable(res.data);
      return true;
    } catch (err) {
      setActionError(errorText(err, "We couldn't save that."));
      return false;
    } finally {
      setBusy(null);
    }
  };

  // Add a class or bring one back: its line opens, with what is left to do said on it, whatever was typed
  // in the search. True when saved.
  const runIn = async (key, call, text) => {
    const before = new Set(lists.entries.map((entry) => entry.type.id));
    let made = null;
    const saved = await run(key, async () => {
      const res = await call();
      made = timetableLists(res.data).entries.find((entry) => !before.has(entry.type.id)) ?? null;
      return res;
    });
    if (saved && made !== null) {
      setQuery('');
      lines.setOpen(made.type.id, true);
      setJustIn({ id: made.type.id, text });
    }
    return saved;
  };

  // Archive a class or cancel a time slot. People booked on what would go are a
  // question, in the middle, and `confirmBookings` is its answer.
  const endOrAsk = async (key, call) => {
    setBusy(key);
    setActionError(null);
    try {
      const res = await call();
      setTimetable(res.data);
      setEndAsk(null);
    } catch (err) {
      const ending = bookingsAsked(err);
      if (ending !== null) {
        setEndAsk({ key, ending });
      } else {
        setEndAsk(null);
        setActionError(errorText(err, "We couldn't save that."));
      }
    } finally {
      setBusy(null);
    }
  };

  const saveNew = async () => {
    const body = classRequest(addDraft);
    if (body === null) return;
    if (await runIn('add', () => orgService.createClass(gymId, body), 'Added. Now add its time slots: the days and times it runs.')) {
      setPanel(null);
      setAddDraft(emptyClassDraft());
    }
  };

  // A save the server may ask about first: a class over personal training sessions
  // booked with its coach is a question, shown where Save was, and its answer is the same
  // body sent again with their mark. True when saved, null when asked, false otherwise.
  const saveAsking = async (key, body, call) => {
    setBusy(key);
    setActionError(null);
    try {
      const res = await call(body);
      setTimetable(res.data);
      setSessionAsk(null);
      return true;
    } catch (err) {
      const sessions = sessionsAsked(err);
      if (sessions !== null) {
        setSessionAsk({ key, sessions, body });
        return null;
      }
      setSessionAsk(null);
      setActionError(errorText(err, "We couldn't save that."));
      return false;
    } finally {
      setBusy(null);
    }
  };

  // The question stands only while the form still holds what was asked about.
  const asked = (body) => JSON.stringify({ ...body, confirmReplace: undefined, confirmBookings: undefined, confirmTrainerSessions: undefined });
  const sessionsBox = (key, body, resend) => {
    if (sessionAsk === null || sessionAsk.key !== key || body === null || asked(sessionAsk.body) !== asked(body)) return null;
    return (
      <div className="c-cls-ask" ref={intoView}>
        <TrainerSessionsBox
          sessions={sessionAsk.sessions}
          clockFormat={lists.clockFormat}
          busy={busy !== null}
          trainingTo={placeTo(orgSlug, 'personalTraining')}
          onCancel={() => setSessionAsk(null)}
          onConfirm={() => void resend({ ...sessionAsk.body, confirmTrainerSessions: sessionAsk.sessions.mark })}
        />
      </div>
    );
  };

  const saveEdit = async (typeId, body = classRequest(editDraft)) => {
    if (body === null) return;
    if (await saveAsking(`edit:${typeId}`, body, (sent) => orgService.updateClass(gymId, typeId, sent))) {
      setPanel(null);
    }
  };

  const saveRepeat = async (typeId, body = repeatRequest(repeatDraftState)) => {
    if (body === null) return;
    if (await saveAsking(`repeat:${typeId}`, body, (sent) => orgService.addClassRepeat(gymId, typeId, sent))) {
      setPanel(null);
    }
  };

  const editBounds = (schedule) => updateFromBounds(schedule, today, lists.horizonDays);

  // Not `run`: a move the server asks about is a question, not a failure.
  // `sent`: the body a sessions box sends again, with its number.
  const saveRepeatEdit = async (schedule, confirmReplace = null, confirmBookings = null, sent = null) => {
    const body = sent ?? repeatEditRequest(repeatEditState, editBounds(schedule), confirmReplace, confirmBookings);
    if (body === null) return;
    setBusy(`repeatEdit:${schedule.id}`);
    setActionError(null);
    try {
      const res = await orgService.updateClassRepeat(gymId, schedule.id, body);
      setTimetable(res.data);
      setReplaceAsk(null);
      setEndAsk(null);
      setSessionAsk(null);
      setPanel(null);
    } catch (err) {
      const count = replacesAsked(err);
      const ending = bookingsAsked(err);
      const sessions = sessionsAsked(err);
      if (sessions !== null) {
        // Whatever was asked before has been answered; the body carries those answers.
        setSessionAsk({ key: `repeatEdit:${schedule.id}`, sessions, body });
      } else if (ending !== null) {
        // The move was agreed to (or needed no asking); the people are asked about next.
        setEndAsk({ key: `move:${schedule.id}`, ending, from: body.updateFrom, confirmReplace });
      } else if (count === null) {
        setEndAsk(null);
        setReplaceAsk(null);
        setSessionAsk(null);
        setActionError(errorText(err, "We couldn't save that."));
        // A refusal can mean the list on screen is out of date — the same Save
        // pressed again after the first one went through — so read it again
        // (round one, L-3), as the Calendar does.
        try {
          const fresh = await orgService.getClasses(gymId);
          setTimetable(fresh.data);
          // Gone meanwhile (somebody cancelled it): nothing is left to edit, so the panel closes and the page says why.
          if (!timetableLists(fresh.data).entries.some((entry) => entry.schedules.some((s) => s.id === schedule.id))) setPanel(null);
        } catch {
          // The sentence above already says the save failed.
        }
      } else {
        setReplaceAsk({ count, from: body.updateFrom });
      }
    } finally {
      setBusy(null);
    }
  };

  const bulkBounds = (slots) =>
    bulkEditBounds(
      slots.filter((s) => bulkState.ticked.includes(s.id)),
      today,
      lists.horizonDays,
    );

  const saveBulk = async (typeId, slots, body = bulkEditRequest(bulkState, bulkBounds(slots))) => {
    if (body === null) return;
    const saved = await saveAsking(`bulk:${typeId}`, body, (sent) => orgService.bulkEditClass(gymId, typeId, sent));
    if (saved === true) setPanel(null);
    if (saved !== false) return;
    // A refusal can mean the list on screen is out of date, as for one time
    // slot's Edit; read it again.
    try {
      const fresh = await orgService.getClasses(gymId);
      setTimetable(fresh.data);
      // The class archived meanwhile: the panel closes and the page says why.
      if (!timetableLists(fresh.data).entries.some((entry) => entry.type.id === typeId)) setPanel(null);
    } catch {
      // The sentence above already says the save failed.
    }
  };

  const showView = (next) => {
    if (next === view) return;
    setSearchParams({ view: next });
  };
  const weekShown = view === 'week' && allowed;

  const listReady = !loading && failed === null;
  const searchable = lists.entries.length > SEARCH_PAST;
  const shownEntries = searchable
    ? lists.entries.filter(({ type, schedules }) => lineMatches([type.name, type.description, type.coachName, ...schedules.map((s) => s.coachName)], query))
    : lists.entries;
  // The page's one main button, top right (spec Part 3 §17.2 rule 1); from the Calendar it
  // opens the panel on the Classes tab.
  const showAdd = !locked && !adding && (weekShown || listReady);
  const openAdd = () => {
    showView('list');
    const start = emptyClassDraft();
    setAddDraft(start);
    openPanel('add', null, start);
  };

  // What the open panel is of, found again in the timetable as it now is.
  const panelEntry =
    panel === null || panel.kind === 'add'
      ? null
      : (lists.entries.find((entry) =>
          panel.kind === 'repeatEdit' ? entry.schedules.some((s) => s.id === panel.id) : entry.type.id === panel.id,
        ) ?? null);
  const panelSchedule = panel?.kind === 'repeatEdit' ? (panelEntry?.schedules.find((s) => s.id === panel.id) ?? null) : null;
  const slotName = (schedule) => `${weekdayLine(schedule.weekdays)} ${clockLabel(schedule.startMinute, lists.clockFormat)}`;

  // A panel whose class or time slot is no longer on the timetable draws nothing: its error is the page's to say.
  const panelGone =
    panel !== null && panel.kind !== 'add' && (panelEntry === null || (panel.kind === 'repeatEdit' && panelSchedule === null));
  const panelError = panel === null ? null : actionError;
  const drawPanel = () => {
    if (panel === null || locked || !listReady) return null;
    const common = { onClose: closePanel, cancelLabel: 'Cancel', testId: 'class-panel' };
    if (panel.kind === 'add') {
      const problem = classProblem(addDraft);
      return (
        <SidePanel
          {...common}
          title="Add class"
          sub="Then add its time slots: the days and times it runs."
          unsaved={!same(addDraft, JSON.parse(panel.start))}
          unsavedNote={false}
          saveLabel="Add class"
          onSave={() => void saveNew()}
          busy={busy === 'add'}
          saveDisabled={problem !== null}
        >
          <ClassForm draft={addDraft} setDraft={setAddDraft} orgType={org?.orgType} staff={staff} disabled={locked} problem={problem} />
          <SaveFailed text={panelError} />
        </SidePanel>
      );
    }
    if (panelEntry === null) return null;
    const type = panelEntry.type;
    if (panel.kind === 'edit') {
      const problem = classProblem(editDraft);
      const ask = sessionsBox(`edit:${type.id}`, classRequest(editDraft), (sent) => saveEdit(type.id, sent));
      return (
        <SidePanel
          {...common}
          title="Edit class"
          sub={type.name}
          unsaved={!same(editDraft, JSON.parse(panel.start))}
          saveLabel={ask === null ? 'Save' : null}
          onSave={() => void saveEdit(type.id)}
          busy={busy === `edit:${type.id}`}
          saveDisabled={problem !== null}
        >
          <ClassForm
            key={type.id}
            draft={editDraft}
            setDraft={setEditDraft}
            orgType={org?.orgType}
            staff={staff}
            disabled={locked}
            problem={problem}
            ask={ask}
          />
          <SaveFailed text={panelError} />
        </SidePanel>
      );
    }
    if (panel.kind === 'repeat') {
      const ask = sessionsBox(`repeat:${type.id}`, repeatRequest(repeatDraftState), (sent) => saveRepeat(type.id, sent));
      return (
        <SidePanel
          {...common}
          title="Add time slot"
          sub={type.name}
          unsaved={!same(repeatDraftState, JSON.parse(panel.start))}
          unsavedNote={false}
          saveLabel={ask === null ? 'Add time slot' : null}
          onSave={() => void saveRepeat(type.id)}
          busy={busy === `repeat:${type.id}`}
          saveDisabled={repeatProblem(repeatDraftState) !== null}
        >
          <RepeatForm
            key={type.id}
            draft={repeatDraftState}
            setDraft={setRepeatDraftState}
            staff={staff}
            clockFormat={lists.clockFormat}
            today={today}
            disabled={locked}
            ask={ask}
            country={org.country ?? null}
          />
          <SaveFailed text={panelError} />
        </SidePanel>
      );
    }
    if (panel.kind === 'repeatEdit') {
      if (panelSchedule === null) return null;
      const schedule = panelSchedule;
      const moveEnds = endAsk?.key === `move:${schedule.id}` ? endAsk : null;
      const ask = sessionsBox(`repeatEdit:${schedule.id}`, repeatEditRequest(repeatEditState, editBounds(schedule)), (sent) =>
        saveRepeatEdit(schedule, null, null, sent),
      );
      // A move over classes changed on their own asks where Save was, at the foot.
      const moveAsk =
        replaceAsk === null ? null : (
          <div className="c-callout w-full">
            <ConfirmInline
              question={replaceQuestion(replaceAsk.count, replaceAsk.from)}
              confirmLabel="Move anyway"
              cancelLabel="Go back"
              busy={busy === `repeatEdit:${schedule.id}`}
              newLook
              onConfirm={() => void saveRepeatEdit(schedule, replaceAsk.count)}
              onCancel={() => setReplaceAsk(null)}
            />
          </div>
        );
      return (
        <>
          <SidePanel
            {...common}
            title="Edit time slot"
            sub={`${type.name} · ${slotName(schedule)}`}
            unsaved={!same(repeatEditState, JSON.parse(panel.start))}
            saveLabel={ask === null && moveAsk === null && moveEnds === null ? 'Save' : null}
            cancelLabel={moveAsk === null ? 'Cancel' : null}
            foot={moveAsk}
            onSave={() => void saveRepeatEdit(schedule)}
            busy={busy === `repeatEdit:${schedule.id}`}
            saveDisabled={repeatEditProblem(repeatEditState, editBounds(schedule)) !== null}
          >
            <RepeatEditForm
              key={schedule.id}
              schedule={schedule}
              draft={repeatEditState}
              setDraft={(next) => {
                setReplaceAsk(null);
                setEndAsk(null);
                setRepeatEditState(next);
              }}
              ask={ask}
              bounds={editBounds(schedule)}
              today={today}
              staff={staff}
              clockFormat={lists.clockFormat}
              disabled={locked}
            />
            <SaveFailed text={panelError} />
          </SidePanel>
          {moveEnds === null ? null : (
            <BookingsEndBox
              gymId={gymId}
              ending={moveEnds.ending}
              scope={{ by: 'slot', id: schedule.id, from: moveEnds.from }}
              kind="move"
              sub={`${type.name} · ${slotName(schedule)}`}
              clockFormat={lists.clockFormat}
              busy={busy !== null}
              cancelLabel="Go back"
              onCancel={() => setEndAsk(null)}
              onConfirm={() => void saveRepeatEdit(schedule, moveEnds.confirmReplace, endingMark(moveEnds.ending))}
            />
          )}
        </>
      );
    }
    if (panel.kind === 'bulk') {
      const bulkSlots = bulkEditSlots(panelEntry.schedules, today, lists.horizonDays);
      const ask = sessionsBox(`bulk:${type.id}`, bulkEditRequest(bulkState, bulkBounds(bulkSlots)), (sent) => saveBulk(type.id, bulkSlots, sent));
      return (
        <SidePanel
          {...common}
          title="Bulk edit"
          sub={type.name}
          unsaved={!same(bulkState, JSON.parse(panel.start))}
          saveLabel={ask === null ? 'Save' : null}
          onSave={() => void saveBulk(type.id, bulkSlots)}
          busy={busy === `bulk:${type.id}`}
          saveDisabled={bulkEditProblem(bulkState, bulkBounds(bulkSlots)) !== null}
        >
          <BulkEditForm
            key={type.id}
            slots={bulkSlots}
            draft={bulkState}
            setDraft={setBulkState}
            bounds={bulkBounds(bulkSlots)}
            today={today}
            staff={staff}
            clockFormat={lists.clockFormat}
            disabled={locked}
            ask={ask}
          />
          <SaveFailed text={panelError} />
        </SidePanel>
      );
    }
    return null;
  };

  const archivedNote = archivedPageNote(lists.archived.length, lists.archivedTotal);

  return (
    <div className="c-page c-classes flex flex-col gap-5">
      <header className="c-cls-top">
        <div className="flex flex-col gap-1.5 min-w-0">
          <div>
            <p className="c-eyebrow">Today</p>
            <h1 className="c-h1">Classes</h1>
            <p className="c-sub">
              {org.name}
              {timezone ? (
                <>
                  {' · '}
                  <ZoneNow zone={timezone} />
                </>
              ) : null}
            </p>
          </div>
          {allowed ? <BookingRulesLine org={org} orgSlug={orgSlug} privileges={privileges} /> : null}
        </div>
        {showAdd ? (
          <button type="button" onClick={openAdd} className="c-btn c-btn-p c-btn-lg w-full md:w-auto flex-shrink-0">
            <Plus aria-hidden="true" className="w-4 h-4" />
            Add class
          </button>
        ) : null}
      </header>

      {/* A lapsed gym's staff see everything and change nothing (§4.2). */}
      {readOnly && allowed ? (
        <section className="c-card p-5 md:p-6">
          <p className="c-s15 c-t2">{readOnlyNote(org.orgType)}</p>
        </section>
      ) : null}

      {!allowed ? (
        <section className="c-card p-5 md:p-6">
          <p className="c-s15 c-t2">Your role doesn&apos;t allow you to set the timetable.</p>
        </section>
      ) : null}

      {allowed ? (
        <div className="c-utabs" role="tablist" aria-label="How to show your classes">
          {[
            ['list', 'Classes'],
            ['week', 'Calendar'],
          ].map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={view === key}
              onClick={() => showView(key)}
              className={view === key ? 'c-utab c-utab-on' : 'c-utab'}
            >
              {label}
              {key === 'list' && listReady && lists.entries.length > 0 ? (
                <span className="c-count">
                  {lists.entries.length}
                </span>
              ) : null}
            </button>
          ))}
        </div>
      ) : null}

      {weekShown ? <ClassWeek gymId={gymId} org={org} readOnly={readOnly} staff={staff} locked={locked} startDay={startDay} /> : null}

      {!weekShown && actionError !== null && (panel === null || panelGone) ? <ConsoleFailed message={actionError} newLook /> : null}

      {!weekShown && loading ? <ConsoleLoading label="Loading your timetable…" newLook /> : null}
      {!weekShown && !loading && failed !== null ? (
        <ConsoleFailed message={failed} onRetry={retry} newLook />
      ) : null}

      {!weekShown && listReady ? (
        <>
          {lists.entries.length === 0 ? (
            <section className="c-card p-5 md:p-6">
              <EmptyPage page="classes" words={`No classes yet. A class has its days, times, coach and places, and your ${orgWords(org?.orgType).people} book it in the app.`}>
                {showAdd ? (
                  <button type="button" onClick={openAdd} className="c-btn c-btn-p">
                    Add your first class
                  </button>
                ) : null}
              </EmptyPage>
            </section>
          ) : null}

          {/* A line for each class, opening in place for everything it has (33d-ii). */}
          {lists.entries.length === 0 ? null : (
            <section className="c-card p-4 md:p-6 flex flex-col gap-4 min-w-0" aria-label="Your classes">
              {searchable ? <LineSearch label="Search your classes" value={query} onChange={setQuery} /> : null}
              {shownEntries.length === 0 ? (
                <p className="c-s15 c-t2 m-0" role="status">
                  No classes match.
                </p>
              ) : null}
              <div className="flex flex-col gap-2 min-w-0">
                {shownEntries.map((entry) => {
                  const type = entry.type;
                  const words = classLineWords(entry, today);
                  const isOpen = lines.isOpen(type.id, lists.entries.length);
                  const inside = `class-${type.id}`;
                  const swatch = classSwatch(type.colour);
                  const archiveKey = `archive:${type.id}`;
                  const archiveEnds = endAsk?.key === archiveKey ? endAsk.ending : null;
                  const asking = confirming === archiveKey || archiveEnds !== null;
                  // A time slot's own question is inside: the closed line says it waits.
                  const slotAsks = entry.schedules.some((s) => confirming === `stop:${s.id}` || endAsk?.key === `stop:${s.id}`);
                  const bulkSlots = bulkEditSlots(entry.schedules, today, lists.horizonDays);
                  const allSlots = slotsAll.includes(type.id);
                  return (
                    <section
                      key={type.id}
                      className="c-item c-item-line relative overflow-hidden"
                      style={{ paddingLeft: 17 }}
                      aria-label={type.name}
                      data-class-row={type.id}
                    >
                      {/* The class's own colour down its edge, as its classes carry
                          it on the Calendar (Kd, RULINGS 2026-09-23). */}
                      {swatch === null ? null : (
                        <span
                          aria-hidden="true"
                          data-testid="class-colour"
                          className="absolute left-0 top-0 bottom-0 w-[5px]"
                          style={{ background: swatch }}
                        />
                      )}
                      <OpenLine
                        open={isOpen}
                        onToggle={() => lines.setOpen(type.id, !isOpen)}
                        panelId={inside}
                        name={type.name}
                        level="h2"
                        beside
                        tags={type.openGym ? <span className="c-tag c-tag-plain">{openSessionName(org?.orgType)}</span> : null}
                        sub={
                          // Open, a class with no time slots says so under Time slots.
                          isOpen && entry.schedules.length === 0 ? null : (
                            <>
                              <span style={{ color: words.tone === 'warn' ? 'var(--warn)' : undefined }}>{words.text}</span>
                              {words.link === null || isOpen ? null : <span style={{ color: 'var(--warn)' }}>{` · ${words.link}`}</span>}
                              {!slotAsks || isOpen ? null : <span style={{ color: 'var(--warn)' }}> · Cancel a time slot? Open to answer</span>}
                            </>
                          )
                        }
                      />
                      {/* Asked about the class itself, so it stays while the line is closed. */}
                      {asking ? (
                        <div className="pt-1 pb-2 md:pl-7">
                          {archiveEnds !== null ? (
                            <BookingsEndBox
                              gymId={gymId}
                              ending={archiveEnds}
                              scope={{ by: 'class', id: type.id }}
                              kind="class"
                              sub={type.name}
                              clockFormat={lists.clockFormat}
                              busy={busy !== null}
                              onCancel={() => setEndAsk(null)}
                              onConfirm={() =>
                                void endOrAsk(archiveKey, () => orgService.archiveClass(gymId, type.id, endingMark(archiveEnds)))
                              }
                            />
                          ) : (
                            <div className="c-callout c-cls-ask" ref={intoView}>
                              <ConfirmInline
                                question={`Archive ${type.name}? Its time slots are cancelled and its upcoming classes come off the calendar. You can restore the class later and add its time slots again.`}
                                confirmLabel="Archive"
                                cancelLabel="Keep it"
                                busy={busy !== null}
                                newLook
                                onCancel={() => setConfirming(null)}
                                onConfirm={() => {
                                  setConfirming(null);
                                  void endOrAsk(archiveKey, () => orgService.archiveClass(gymId, type.id));
                                }}
                              />
                            </div>
                          )}
                        </div>
                      ) : null}
                      <div id={inside} hidden={!isOpen}>
                        <div className="flex flex-col gap-4 min-w-0 pt-1 pb-2 md:pl-7">
                          {justIn?.id === type.id && entry.schedules.length === 0 ? (
                            <p role="status" className="c-s15 m-0" style={{ color: 'var(--good)' }} ref={intoView}>
                              {justIn.text}
                            </p>
                          ) : null}
                          {/* The class's buttons sit beside its description where both fit, and under it otherwise, never
                              squeezing it into a narrow column. */}
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            {type.description === null || type.description === '' ? null : (
                              <p className="c-s14 c-t2 m-0 min-w-0" style={{ flex: '1 1 220px', overflowWrap: 'anywhere' }}>{type.description}</p>
                            )}
                            {/* Buttons for the class, words for its time slots, so the
                                two levels never look alike. */}
                            {locked || asking ? null : (
                              <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                                <button
                                  type="button"
                                  onClick={() => {
                                    const start = classDraft(type);
                                    setEditDraft(start);
                                    openPanel('edit', type.id, start);
                                  }}
                                  aria-label={`Edit ${type.name}`}
                                  className="c-btn c-btn-sm c-btn-s"
                                >
                                  <Pencil aria-hidden="true" className="w-4 h-4" />
                                  Edit class
                                </button>
                                {bulkSlots.length >= 2 ? (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const start = bulkEditDraft(bulkSlots, today);
                                      setBulkState(start);
                                      openPanel('bulk', type.id, start);
                                    }}
                                    aria-label={`Bulk edit the time slots of ${type.name}`}
                                    className="c-btn c-btn-sm c-btn-s"
                                  >
                                    Bulk edit
                                  </button>
                                ) : null}
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOnlineFor(null);
                                    setConfirming(`archive:${type.id}`);
                                  }}
                                  disabled={busy !== null}
                                  aria-label={`Archive ${type.name}`}
                                  className="c-btn c-btn-sm c-btn-s"
                                >
                                  {busy === `archive:${type.id}` ? (
                                    <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" />
                                  ) : (
                                    <Archive aria-hidden="true" className="w-4 h-4" />
                                  )}
                                  Archive
                                </button>
                              </div>
                            )}
                          </div>

                          <div className="flex flex-col gap-2 min-w-0">
                            <span className="c-s14 c-w6 c-t2">Time slots</span>
                            {entry.schedules.length === 0 ? <p className="c-s14 c-t2">No time slots yet.</p> : null}
                            <div className={entry.schedules.length > SLOTS_FIRST ? 'c-cls-many c-cls-slots' : 'c-cls-slots'}>
                              {entry.schedules.map((schedule, index) => {
                                const days = weekdayLine(schedule.weekdays);
                                const startsAt = clockLabel(schedule.startMinute, lists.clockFormat);
                                const stopKey = `stop:${schedule.id}`;
                                const stopEnds = endAsk?.key === stopKey ? endAsk.ending : null;
                                const askingThis = confirming === stopKey || stopEnds !== null;
                                const onlineThis = onlineFor === schedule.id;
                                const online = onlineLine(schedule);
                                const later = index >= SLOTS_FIRST && !allSlots;
                                return (
                                  <div key={schedule.id} className={later ? 'c-cls-slot c-cls-later' : 'c-cls-slot'} data-testid="class-slot">
                                    <div className="flex flex-col gap-3">
                                      <div className="min-w-0 flex items-start gap-2.5 md:gap-3">
                                        <Clock
                                          aria-hidden="true"
                                          className="w-[18px] h-[18px] mt-0.5 flex-shrink-0"
                                          style={{ color: swatch ?? 'var(--t3)' }}
                                        />
                                        <div className="min-w-0 flex flex-col gap-0.5">
                                          <div className="c-s15 c-w6 c-t1">
                                            {days} ·{' '}
                                            {/* The time range never breaks across lines. */}
                                            <span className="whitespace-nowrap">
                                              {timeRange(schedule.startMinute, schedule.minutes, lists.clockFormat)}
                                            </span>
                                          </div>
                                          <div className="c-s14 c-t2">{peopleLine(schedule)}</div>
                                          {online === '' ? null : (
                                            <div className="c-s14 c-w5" style={{ color: onlineNeedsLink(schedule) ? 'var(--warn)' : 'var(--t2)' }}>
                                              {online}
                                            </div>
                                          )}
                                          {editingRepeat === schedule.id ? null : (
                                            <div className="c-s14 c-t2">{repeatDatesLine(schedule)}</div>
                                          )}
                                        </div>
                                      </div>
                                      {locked || askingThis || onlineThis ? null : (
                                        <div className="flex flex-wrap items-center gap-2 pl-7">
                                          <button
                                            type="button"
                                            onClick={() => {
                                              setConfirming(null);
                                              setOnlineFor(schedule.id);
                                            }}
                                            disabled={busy !== null}
                                            aria-label={`${onlineButton(schedule)}: the ${days} ${startsAt} time slot of ${type.name}`}
                                            className="c-btn c-btn-s c-btn-sm"
                                          >
                                            {onlineButton(schedule)}
                                          </button>
                                          {/* No date is left to change an ended time slot from. */}
                                          {slotEditable(schedule, editBounds(schedule)) ? (
                                            <button
                                              type="button"
                                              onClick={() => {
                                                const start = repeatEditDraft(schedule, editBounds(schedule));
                                                setRepeatEditState(start);
                                                openPanel('repeatEdit', schedule.id, start);
                                              }}
                                              aria-label={`Edit the ${days} ${startsAt} time slot of ${type.name}`}
                                              className="c-btn c-btn-s c-btn-sm"
                                            >
                                              Edit
                                            </button>
                                          ) : null}
                                          <button
                                            type="button"
                                            onClick={() => {
                                              setOnlineFor(null);
                                              setConfirming(`stop:${schedule.id}`);
                                            }}
                                            disabled={busy !== null}
                                            aria-label={`Cancel the ${days} ${startsAt} time slot of ${type.name}`}
                                            className="c-btn c-btn-d c-btn-sm"
                                          >
                                            {busy === `stop:${schedule.id}` ? 'Cancelling…' : 'Cancel time slot'}
                                          </button>
                                        </div>
                                      )}
                                    </div>

                                    {onlineThis ? (
                                      <OnlineBox
                                        key={`online:${schedule.id}`}
                                        holder={schedule}
                                        kind="slot"
                                        country={org.country ?? null}
                                        busy={busy === `online:${schedule.id}`}
                                        onSave={(body) => run(`online:${schedule.id}`, () => orgService.setClassRepeatOnline(gymId, schedule.id, body))}
                                        onClose={() => setOnlineFor(null)}
                                        readAffected={() => orgService.getClassRepeatOnline(gymId, schedule.id)}
                                      />
                                    ) : null}

                                    {stopEnds !== null ? (
                                      <BookingsEndBox
                                        gymId={gymId}
                                        ending={stopEnds}
                                        scope={{ by: 'slot', id: schedule.id }}
                                        kind="slot"
                                        sub={`${type.name} · ${days} ${startsAt}`}
                                        clockFormat={lists.clockFormat}
                                        busy={busy !== null}
                                        onCancel={() => setEndAsk(null)}
                                        onConfirm={() =>
                                          void endOrAsk(stopKey, () => orgService.stopClassRepeat(gymId, schedule.id, endingMark(stopEnds)))
                                        }
                                      />
                                    ) : askingThis ? (
                                      <div className="c-callout c-cls-ask" ref={intoView}>
                                        <ConfirmInline
                                          question={`Cancel the ${days} ${startsAt} time slot? Its upcoming classes come off the calendar.`}
                                          confirmLabel="Cancel time slot"
                                          cancelLabel="Keep it"
                                          busy={busy !== null}
                                          newLook
                                          onCancel={() => setConfirming(null)}
                                          onConfirm={() => {
                                            setConfirming(null);
                                            void endOrAsk(stopKey, () => orgService.stopClassRepeat(gymId, schedule.id));
                                          }}
                                        />
                                      </div>
                                    ) : null}
                                  </div>
                                );
                              })}
                            </div>
                            <ViewAll
                              all={allSlots}
                              onChange={(all) => setSlotsAll(all ? [...slotsAll, type.id] : slotsAll.filter((id) => id !== type.id))}
                              count={entry.schedules.length}
                              first={SLOTS_FIRST}
                              label={`View all ${String(entry.schedules.length)} time slots`}
                              className="c-btn c-btn-link c-cls-all self-start"
                            />

                            {locked || repeatFor === type.id ? null : (
                              <button
                                type="button"
                                onClick={() => {
                                  // Filled in from the class's defaults, here and nowhere
                                  // else (Kd, RULINGS 2026-09-22).
                                  const start = repeatDraft(type, today);
                                  setRepeatDraftState(start);
                                  openPanel('repeat', type.id, start);
                                }}
                                className="c-btn c-btn-s c-btn-sm self-start mt-1"
                              >
                                <Plus aria-hidden="true" className="w-4 h-4" />
                                Add time slot
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    </section>
                  );
                })}
              </div>
            </section>
          )}

          {lists.archived.length === 0 ? null : (
            <section className="c-card flex flex-col min-w-0" aria-label="Archived classes" data-testid="archived-classes">
              <div className="flex items-center justify-between gap-3 px-5 pt-5 md:px-6 md:pt-6">
                <h2 className="c-h2">Archived classes</h2>
                {/* The gym's real total, not the length of the page. */}
                <span className="c-count">{lists.archivedTotal}</span>
              </div>
              {archivedNote === null ? null : (
                <p className="c-s14 c-t2 px-5 md:px-6 pt-1" data-testid="archived-page">
                  {archivedNote} Older ones can&apos;t be shown here yet.
                </p>
              )}
              <div className={lists.archived.length > ARCHIVED_FIRST ? 'c-cls-many mt-3' : 'mt-3'}>
                {lists.archived.map((type, index) => (
                  <div
                    key={type.id}
                    className={`${index >= ARCHIVED_FIRST && !archivedAll ? 'c-cls-later ' : ''}flex items-center justify-between gap-3 min-h-11 py-1 px-5 md:px-6`}
                    style={{ borderTop: '1px solid var(--line)' }}
                  >
                    <span className="c-s15 c-t2 min-w-0" style={{ overflowWrap: 'anywhere' }}>{type.name}</span>
                    {/* Restore takes nothing away, so it asks nothing (Kd,
                        2026-09-22, Mindbody's behaviour). */}
                    {locked ? null : (
                      <button
                        type="button"
                        onClick={() =>
                          void runIn(`restore:${type.id}`, () => orgService.restoreClass(gymId, type.id), 'Restored. Add its time slots again to put it back on the calendar.')
                        }
                        disabled={busy !== null}
                        aria-label={`Restore ${type.name}`}
                        className="c-btn c-btn-s c-btn-sm flex-shrink-0"
                      >
                        {busy === `restore:${type.id}` ? (
                          <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" />
                        ) : (
                          <RotateCcw aria-hidden="true" className="w-4 h-4" />
                        )}
                        Restore
                      </button>
                    )}
                  </div>
                ))}
              </div>
              <ViewAll
                all={archivedAll}
                onChange={setArchivedAll}
                count={lists.archived.length}
                first={ARCHIVED_FIRST}
                label={`View all ${String(lists.archived.length)} archived classes`}
                className="c-btn c-btn-link c-cls-all self-start mx-5 md:mx-6 mt-1"
              />
              <div className="pb-3" />
            </section>
          )}
        </>
      ) : null}

      {drawPanel()}
    </div>
  );
}
