import { useCallback, useEffect, useState } from 'react';
import { orgWords } from '@app/shared';
import { ChevronLeft, ChevronRight, Loader2 } from 'lucide-react';
import { orgService, errorStatus, errorText } from '../../api/orgsApi';
import BookingsEndBox from '../../components/console/BookingsEndBox';
import TrainerSessionsBox from '../../components/console/TrainerSessionsBox';
import ClassBookingsList from '../../components/console/ClassBookingsList';
import { SidePanel } from '../../components/console/ConsoleBoxes';
import { intoView } from '../../components/console/intoView';
import { ConfirmInline, ConsoleFailed, ConsoleLoading } from '../../components/console/ConsoleStates';
import PickList from '../../components/console/PickList';
import ViewAll from '../../components/console/ViewAll';
import { bookingsAsked, endingMark } from './bookingsEndView';
import { sessionsAsked } from './trainerSessionsView';
import { RunFields, StartTimePick } from './ClassFields';
import { OnlineBody } from './ClassOnline';
import { useOnlineDraft } from './useOnlineDraft';
import { TaughtBox } from './TaughtBox';
import { taughtFrom } from './staffWorkView';
import { onlineButton, onlineLine, onlineNeedsLink } from './classOnlineView';
import MemberListPerson from './MemberListPerson';
import { canRemoveMembers, viewerPrivileges } from './consoleView';
import { placeTo } from './consolePlaces';
import { addDays } from './hoursView';
import { NEXT_WEEK, PREVIOUS_WEEK } from './personalTrainingView';
import {
  canGoForward,
  classSwatch,
  dayDraft,
  dayHeading,
  dayProblem,
  dayRequest,
  filterWeek,
  keepTimesWhole,
  peopleLine,
  replaceQuestion,
  replacesAsked,
  sessionName,
  sessionTag,
  sessionTimeLine,
  sessionWhenLine,
  weekColumns,
  weekFilterChoices,
  weekLists,
  weekTitle,
} from './classesView';

// THE CALENDAR TAB (Part 3 §13.3, §13.6). Monday to Sunday in the gym's own
// calendar: seven columns on a wide screen, a list by day on a phone. A class
// pressed opens from the right (V8; the boards `ClassesCalendar`, `ClassSession`,
// `ClassSessionEdit`): who is booked on it (17c-iii), and Edit (this class only, or
// this and future classes of its time slot) or Cancel class for that date,
// Un-cancel for a cancelled one, with their buttons in the panel's foot.

const EMPTY_FILTER = { classTypeId: '', className: '', coach: '', coachLabel: '' };

/** Classes a day lists before View all, one day under another (CLAUDE.md §4, a busy day). */
const DAY_FIRST = 5;

const SCOPES = [
  ['this', 'This class only'],
  ['future', 'This and future classes'],
];

/** The fields of Edit on one date: which classes, then its time, length, coach and size. */
function DayFields({ draft, setDraft, staff, clockFormat, saving, scope, setScope, offerFuture }) {
  const problem = dayProblem(draft);
  const set = (patch) => setDraft({ ...draft, ...patch });
  return (
    <div className="flex flex-col gap-5">
      {offerFuture ? (
        <div className="c-field">
          <span className="c-label">Which classes to change</span>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Which classes to change">
            {SCOPES.map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setScope(key)}
                disabled={saving}
                aria-pressed={scope === key}
                className={scope === key ? 'c-chip c-chip-on' : 'c-chip'}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      ) : null}
      <StartTimePick
        value={draft.time}
        clockFormat={clockFormat}
        onChange={(time) => set({ time })}
        disabled={saving}
      />
      <RunFields draft={draft} set={set} staff={staff} disabled={saving} forClass={false} />
      {problem === null ? null : (
        <p className="c-s14 c-w5 m-0" style={{ color: 'var(--warn)' }}>
          {problem}
        </p>
      )}
    </div>
  );
}

/** One date, opened from the right. Its actions follow what the server says it is: a
 *  started class has only who taught it to put right (32b-i), a cancelled one can be un-cancelled, any other can be edited
 *  or cancelled. */
function DayPanel({ gymId, session, clockFormat, staff, locked, busy, error, peopleVersion, trainingTo, onOpenPerson, onClose, onChange, onCancel, onRestore, onOnline, onTaught, country = null }) {
  const readAffected = () => orgService.getClassDayOnline(gymId, session.id);
  const [mode, setMode] = useState(null);
  const [draft, setDraft] = useState(() => dayDraft(session));
  const [scope, setScope] = useState('this');
  // How many classes a move from this date would replace, when the server asked.
  const [asked, setAsked] = useState(null);
  // Who is booked on the classes a cancel or a move would end, when the server asked.
  const [ending, setEnding] = useState(null);
  // Personal training sessions the class would run over, when the server asked: the
  // sessions, and the body that was sent (null for an un-cancel, which has none).
  const [over, setOver] = useState(null);
  // Saves so far: a save can move people in from the waitlist, so the list is read again.
  const [saves, setSaves] = useState(0);
  const online = useOnlineDraft(session, readAffected, mode === 'online');
  // What a change of a started class's coach did, said in the panel.
  const [taught, setTaught] = useState(null);
  // What a save answered: done, a move to ask about, or people to ask about.
  const settle = (done) => {
    if (done === true) {
      setSaves((n) => n + 1);
      setEnding(null);
      setMode(null);
      return;
    }
    if (typeof done === 'number') setAsked(done);
    setEnding(done !== null && typeof done === 'object' ? (done.ending ?? null) : null);
  };
  // A change sent, and what it answered; a class over a trainer's sessions is kept with
  // the body that asked, so its answer is that body again with their mark.
  const send = async (body) => {
    const done = await onChange(body);
    const sessions = done !== null && typeof done === 'object' ? (done.sessions ?? null) : null;
    setOver(sessions === null ? null : { sessions, body });
    return done;
  };
  const restore = async (confirm = null) => {
    const done = await onRestore(confirm);
    const sessions = done !== null && typeof done === 'object' ? (done.sessions ?? null) : null;
    setOver(sessions === null ? null : { sessions, body: null });
  };
  const forget = () => {
    setAsked(null);
    setEnding(null);
    setOver(null);
  };
  const overBox =
    over === null ? null : (
      <div className="c-cls-ask" ref={intoView}>
        <TrainerSessionsBox
          sessions={over.sessions}
          clockFormat={clockFormat}
          kind={over.body === null ? 'uncancel' : 'save'}
          busy={busy}
          trainingTo={trainingTo}
          onCancel={() => setOver(null)}
          onConfirm={async () => {
            if (over.body === null) await restore(over.sessions.mark);
            else settle(await send({ ...over.body, confirmTrainerSessions: over.sessions.mark }));
          }}
        />
      </div>
    );
  const tag = sessionTag(session);
  const name = sessionName(session, clockFormat);
  const cancelled = session.status === 'cancelled';
  const onlineWords = onlineLine(session);
  // The link can be set until the class is over, a class under way included.
  const canSetOnline = !locked && !cancelled && session.ended !== true;
  const swatch = classSwatch(session.colour) ?? 'var(--ctl-line)';
  const changing = mode === 'change' && !session.started && !locked && !cancelled;
  const onlineOpen = mode === 'online' && canSetOnline;
  const unsaved = (changing && JSON.stringify(draft) !== JSON.stringify(dayDraft(session))) || (onlineOpen && online.changed);

  const save = async () => {
    const body = dayRequest(draft, scope);
    if (body !== null) settle(await send(body));
  };
  const saveOnline = async () => {
    if (online.body === null) return;
    if ((await onOnline(online.body)) === true) setMode(null);
  };
  const back = (
    <button
      type="button"
      onClick={() => {
        forget();
        setMode(null);
      }}
      disabled={busy}
      className="c-btn c-btn-s c-btn-lg"
    >
      Cancel
    </button>
  );

  let foot;
  if (changing && asked !== null && over === null) {
    // A move over classes changed on their own asks where Save was.
    foot = (
      <div className="c-callout w-full">
        <ConfirmInline
          question={replaceQuestion(asked, session.localDate)}
          confirmLabel="Move anyway"
          cancelLabel="Go back"
          busy={busy}
          newLook
          onConfirm={async () => {
            const body = dayRequest(draft, scope, asked);
            if (body === null) return;
            const done = await send(body);
            if (done === false) setAsked(null);
            settle(done);
          }}
          onCancel={() => setAsked(null)}
        />
      </div>
    );
  } else if (changing) {
    // While the trainer's sessions, or the bookings a move ends, are asked about, their box answers; Save waits.
    foot = (
      <>
        {over === null && ending === null ? (
          <button type="button" onClick={() => void save()} disabled={busy || dayProblem(draft) !== null} className="c-btn c-btn-p c-btn-lg">
            {busy ? <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> : null}
            Save
          </button>
        ) : null}
        {back}
      </>
    );
  } else if (onlineOpen) {
    foot = (
      <>
        <button type="button" onClick={() => void saveOnline()} disabled={busy || online.body === null || !online.changed} className="c-btn c-btn-p c-btn-lg">
          {busy ? <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> : null}
          Save
        </button>
        {back}
      </>
    );
  } else if (session.started) {
    foot = (
      <>
        {!locked && !cancelled && session.openGym !== true ? (
          <button type="button" onClick={() => setMode('taught')} className="c-btn c-btn-s c-btn-lg">
            Change coach
          </button>
        ) : null}
        {canSetOnline && session.online === true ? (
          <button type="button" onClick={() => setMode('online')} className="c-btn c-btn-s c-btn-lg">
            {onlineButton(session)}
          </button>
        ) : null}
      </>
    );
  } else if (locked) {
    foot = null;
  } else if (cancelled) {
    foot =
      over === null ? (
        <button type="button" onClick={() => void restore()} disabled={busy} className="c-btn c-btn-s c-btn-lg">
          {busy ? <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> : null}
          Un-cancel
        </button>
      ) : null;
  } else if (mode === 'cancel' && ending === null) {
    // It asks first, under its button (Kd, 2026-09-22): nothing on this screen takes a
    // class off the calendar on one tap.
    foot = (
      <div className="c-callout w-full">
        <ConfirmInline
          question={`Cancel ${name}?`}
          confirmLabel="Cancel class"
          cancelLabel="Keep it"
          busy={busy}
          newLook
          onCancel={() => setMode(null)}
          onConfirm={async () => settle(await onCancel(null))}
        />
      </div>
    );
  } else {
    foot = (
      <>
        <button
          type="button"
          onClick={() => {
            setDraft(dayDraft(session));
            setScope('this');
            forget();
            setMode('change');
          }}
          className="c-btn c-btn-s c-btn-lg"
        >
          Edit
        </button>
        <button type="button" onClick={() => setMode('online')} className="c-btn c-btn-s c-btn-lg">
          {onlineButton(session)}
        </button>
        <button type="button" onClick={() => setMode('cancel')} className="c-btn c-btn-d c-btn-lg">
          Cancel class
        </button>
      </>
    );
  }

  const title = (
    <span className="inline-flex flex-wrap items-center gap-2">
      <span className={cancelled ? 'c-t2 line-through' : undefined}>{session.name}</span>
      {tag === '' ? null : <span className={cancelled ? 'c-tag c-tag-bad' : 'c-tag c-tag-warn'}>{tag}</span>}
    </span>
  );
  const sub = (
    <>
      <span className="block">{sessionWhenLine(session, clockFormat)}</span>
      <span className="block">{peopleLine(session)}</span>
      {onlineWords === '' ? null : (
        <span className="block c-w5" style={{ color: onlineNeedsLink(session) ? 'var(--warn)' : 'var(--t2)' }} data-testid="class-online">
          {onlineWords}
        </span>
      )}
      {session.online === true && typeof session.onlineLink === 'string' && !cancelled ? (
        <a href={session.onlineLink} target="_blank" rel="noopener noreferrer" className="c-btn-link c-w6 block break-all">
          {session.onlineLink}
        </a>
      ) : null}
    </>
  );
  const endWhat = `${session.name} · ${sessionWhenLine(session, clockFormat)}`;

  return (
    <>
      <SidePanel
        title={title}
        sub={sub}
        accent={swatch}
        onClose={onClose}
        unsaved={unsaved}
        unsavedNote={changing && unsaved}
        saveLabel={null}
        busy={busy}
        foot={foot}
        testId="class-day"
        closeLabel="Close this class"
      >
        {error === null ? null : (
          <p className="c-s14 c-w5 m-0" role="alert" style={{ color: 'var(--bad)' }}>
            {error}
          </p>
        )}
        {changing ? (
          <div className="flex flex-col gap-5">
            <DayFields
              draft={draft}
              setDraft={(next) => {
                forget();
                setDraft(next);
              }}
              staff={staff}
              clockFormat={clockFormat}
              saving={busy}
              scope={scope}
              setScope={(next) => {
                forget();
                setScope(next);
              }}
              offerFuture={typeof session.scheduleId === 'string'}
            />
            {overBox}
          </div>
        ) : null}
        {onlineOpen ? (
          <div className="flex flex-col gap-4" role="group" aria-label="Online class">
            <OnlineBody online={online} holder={session} kind="class" busy={busy} country={country} />
          </div>
        ) : null}
        {session.started ? <p className="c-s14 c-t2 m-0">This class has started, so its time and places can&apos;t be changed.</p> : null}
        {taught !== null ? (
          <p className="c-s14 m-0" role="status" style={{ color: 'var(--good)' }}>
            {taught}
          </p>
        ) : null}
        {cancelled ? overBox : null}
        {/* A cancelled class holds nobody: its bookings ended with it. */}
        {cancelled ? null : (
          <ClassBookingsList gymId={gymId} sessionId={session.id} version={`${String(saves)}-${String(peopleVersion)}`} onOpen={onOpenPerson} />
        )}
      </SidePanel>

      {mode === 'taught' ? (
        <TaughtBox
          gymId={gymId}
          c={taughtFrom(session)}
          teachers={(Array.isArray(staff) ? staff : []).map((person) => ({ userId: person.userId, name: person.displayName, onStaff: true }))}
          clockFormat={clockFormat}
          mayEnd={false}
          onClose={() => setMode(null)}
          onStale={onTaught}
          onSaved={(text) => {
            setMode(null);
            setTaught(text);
            onTaught();
          }}
        />
      ) : null}

      {ending === null ? null : mode === 'change' ? (
        <BookingsEndBox
          gymId={gymId}
          ending={ending}
          scope={{ by: 'slot', id: session.scheduleId, from: session.localDate }}
          kind="move"
          sub={endWhat}
          clockFormat={clockFormat}
          busy={busy}
          cancelLabel="Go back"
          onCancel={() => setEnding(null)}
          onConfirm={async () => {
            const body = dayRequest(draft, scope, asked, endingMark(ending));
            if (body !== null) settle(await send(body));
          }}
        />
      ) : mode === 'cancel' ? (
        <BookingsEndBox
          gymId={gymId}
          ending={ending}
          scope={{ by: 'session', id: session.id }}
          kind="cancel"
          sub={endWhat}
          clockFormat={clockFormat}
          busy={busy}
          onCancel={() => {
            setEnding(null);
            setMode(null);
          }}
          onConfirm={async () => settle(await onCancel(endingMark(ending)))}
        />
      ) : null}
    </>
  );
}

// `startDay`: the day whose week is shown first ('YYYY-MM-DD'); this week without one.
export default function ClassWeek({ gymId, org, readOnly, staff, locked, startDay = null }) {
  const [wanted, setWanted] = useState(startDay);
  const [week, setWeek] = useState(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [filter, setFilter] = useState(EMPTY_FILTER);
  const [selected, setSelected] = useState(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState(null);
  // A person opened from a class's list: their page, over the Calendar.
  const [person, setPerson] = useState(null);
  // The gym's own columns, for that page; read when the first person is opened.
  const [memberList, setMemberList] = useState(null);
  // Closing that page reads the class's list again: a membership may have been cancelled.
  const [peopleVersion, setPeopleVersion] = useState(0);
  // Days whose every class is listed, one day under another.
  const [daysAll, setDaysAll] = useState([]);

  const openPerson = (entryId) => {
    setPerson(entryId);
    if (memberList !== null) return;
    orgService.getMemberList(gymId).then(
      (res) => setMemberList(res.data.list),
      () => undefined,
    );
  };

  // The loading flag is set by the click, never inside the effect.
  const goTo = useCallback((day) => {
    setLoading(true);
    setFailed(null);
    setSelected(null);
    setActionError(null);
    setDaysAll([]);
    setWanted(day);
    setReloadKey((n) => n + 1);
  }, []);

  useEffect(() => {
    if (gymId === undefined) return undefined;
    let live = true;
    void orgService
      .getClassWeek(gymId, wanted)
      .then((res) => {
        if (!live) return;
        setWeek(res.data);
        setLoading(false);
      })
      .catch((err) => {
        if (!live) return;
        setFailed(errorText(err, "We couldn't load this week."));
        setLoading(false);
      });
    return () => {
      live = false;
    };
  }, [gymId, wanted, reloadKey]);

  const lists = weekLists(week);
  const shown = filterWeek(lists.sessions, filter);
  const columns = weekColumns(lists.weekStart, lists.today, shown);
  const choices = weekFilterChoices(lists.sessions, filter);
  const open = selected === null ? null : lists.sessions.find((s) => s.id === selected) ?? null;
  const thisWeek = lists.today !== '' && lists.weekStart !== '' && lists.today >= lists.weekStart && lists.today <= addDays(lists.weekStart, 6);

  // True when saved; the count when a move must be asked about first, `{ ending }`
  // when people are booked on what would go, or `{ sessions }` when the class would run
  // over its coach's personal training sessions (each a question of the form's, not an
  // error); false otherwise.
  const act = async (call) => {
    setBusy(true);
    setActionError(null);
    try {
      const res = await call();
      setWeek(res.data);
      return true;
    } catch (err) {
      const count = replacesAsked(err);
      if (count !== null) return count;
      const ending = bookingsAsked(err);
      if (ending !== null) return { ending };
      const sessions = sessionsAsked(err);
      if (sessions !== null) return { sessions };
      setActionError(errorText(err, "We couldn't save that."));
      // A refusal means the week on screen is out of date — the class started,
      // or another date now holds that time — so read it again, keeping the
      // sentence and the open day (round one, L-2).
      if (errorStatus(err) === 409) {
        try {
          const fresh = await orgService.getClassWeek(gymId, lists.weekStart);
          setWeek(fresh.data);
        } catch {
          // The sentence above already says the save failed.
        }
      }
      return false;
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="c-card p-4 md:p-6 flex flex-col gap-5 min-w-0" aria-label="Calendar">
      <div className="c-week-bar">
        <div className="c-week-steps">
          <button
            type="button"
            onClick={() => goTo(addDays(lists.weekStart, -7))}
            disabled={loading || lists.weekStart === ''}
            aria-label={PREVIOUS_WEEK}
            className="c-btn c-btn-s c-week-step"
          >
            <ChevronLeft aria-hidden="true" className="w-[18px] h-[18px]" />
            {PREVIOUS_WEEK}
          </button>
          <div className="c-week-name c-s16 c-w6 c-t1 c-num">{weekTitle(lists.weekStart)}</div>
          <button
            type="button"
            onClick={() => goTo(addDays(lists.weekStart, 7))}
            disabled={loading || !canGoForward(lists.weekStart, lists.lastWeekStart)}
            aria-label={NEXT_WEEK}
            className="c-btn c-btn-s c-week-step"
          >
            {NEXT_WEEK}
            <ChevronRight aria-hidden="true" className="w-[18px] h-[18px]" />
          </button>
          {thisWeek || lists.weekStart === '' ? null : (
            <button type="button" onClick={() => goTo(null)} className="c-btn c-btn-link ml-2">
              Today
            </button>
          )}
        </div>

        {lists.sessions.length === 0 && filter === EMPTY_FILTER ? null : (
          <div className="grid grid-cols-2 gap-2 xl:flex xl:ml-auto">
            <div className="min-w-0 xl:w-[172px]">
              <PickList
                chips={false}
                label="Show which class"
                options={[{ value: '', label: 'All classes' }, ...choices.classes]}
                value={filter.classTypeId}
                onChange={(classTypeId) => setFilter({ ...filter, classTypeId, className: choices.classes.find((c) => c.value === classTypeId)?.label ?? '' })}
              />
            </div>
            <div className="min-w-0 xl:w-[172px]">
              <PickList
                chips={false}
                label="Show which coach"
                options={[{ value: '', label: 'All coaches' }, ...choices.coaches]}
                value={filter.coach}
                onChange={(coach) => setFilter({ ...filter, coach, coachLabel: choices.coaches.find((c) => c.value === coach)?.label ?? '' })}
              />
            </div>
          </div>
        )}
      </div>

      {actionError === null || open !== null ? null : <ConsoleFailed message={actionError} newLook />}
      {loading ? <ConsoleLoading label="Loading this week…" newLook /> : null}
      {!loading && failed !== null ? (
        <ConsoleFailed message={failed} onRetry={() => goTo(wanted)} newLook />
      ) : null}

      {!loading && failed === null ? (
        <>
          {shown.length === 0 ? (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <p className="c-s15 c-t2 m-0">{lists.sessions.length === 0 ? 'No classes this week.' : 'No classes match.'}</p>
              {lists.sessions.length === 0 && lists.nextClassDay !== null ? (
                <button type="button" onClick={() => goTo(lists.nextClassDay)} className="c-btn c-btn-p">
                  {`Next class: ${dayHeading(lists.nextClassDay)}`}
                </button>
              ) : null}
            </div>
          ) : null}
          {/* One list of days: a column each on a wide screen, stacked on a phone. */}
          <div className="c-week-cols c-week-scroll" data-testid="class-week">
            {columns.map((column) => {
              const allOfDay = daysAll.includes(column.date);
              return (
                <div key={column.date} className="flex flex-col gap-2 min-w-0">
                  <div className={column.isToday ? 'c-week-day c-week-day-on' : 'c-week-day'}>
                    {column.heading}
                    {column.isToday ? ' · Today' : ''}
                  </div>
                  {column.sessions.length === 0 ? <div className="c-s14 c-t2 lg:hidden">No classes</div> : null}
                  {column.sessions.map((s, index) => {
                    const cancelled = s.status === 'cancelled';
                    const tag = sessionTag(s);
                    const later = index >= DAY_FIRST && !allOfDay;
                    return (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => {
                          setActionError(null);
                          setSelected(selected === s.id ? null : s.id);
                        }}
                        aria-pressed={selected === s.id}
                        aria-label={`${sessionName(s, lists.clockFormat)}${tag === '' ? '' : `, ${tag.toLowerCase()}`}${s.online === true && !cancelled ? ', online' : ''}`}
                        className={later ? 'c-week-card c-week-later' : 'c-week-card'}
                        style={{ borderLeftColor: classSwatch(s.colour) ?? 'var(--ctl-line)' }}
                      >
                        <span className={cancelled ? 'c-t2 c-num' : 'c-t1 c-num'}>{keepTimesWhole(sessionTimeLine(s, lists.clockFormat))}</span>
                        <span className={cancelled ? 'c-w6 c-t2 line-through' : 'c-w6 c-t1'}>{s.name}</span>
                        <span className="c-t2">{peopleLine(s)}</span>
                        {s.online === true && !cancelled ? <span className="c-w6 c-lk">Online</span> : null}
                        {tag === '' ? null : (
                          <span className="c-w6" style={{ color: cancelled ? 'var(--bad)' : 'var(--warn)' }}>
                            {tag}
                          </span>
                        )}
                      </button>
                    );
                  })}
                  <ViewAll
                    all={allOfDay}
                    onChange={(all) => setDaysAll(all ? [...daysAll, column.date] : daysAll.filter((date) => date !== column.date))}
                    count={column.sessions.length}
                    first={DAY_FIRST}
                    label={`View all ${String(column.sessions.length)} classes`}
                    className="c-btn c-btn-link c-week-all self-start"
                  />
                </div>
              );
            })}
          </div>
        </>
      ) : null}

      {open === null ? null : (
        <DayPanel
          /* Keyed on the date, so a half-typed change never carries
             from one day to another. */
          key={open.id}
          gymId={gymId}
          session={open}
          clockFormat={lists.clockFormat}
          trainingTo={placeTo(org?.slug, 'personalTraining')}
          country={org?.country ?? null}
          staff={staff}
          locked={locked}
          busy={busy}
          error={actionError}
          peopleVersion={peopleVersion}
          onOpenPerson={openPerson}
          onClose={() => {
            setActionError(null);
            setSelected(null);
          }}
          onChange={(body) => act(() => orgService.changeClassDay(gymId, open.id, body))}
          onCancel={(confirmBookings) =>
            act(() =>
              confirmBookings === null
                ? orgService.cancelClassDay(gymId, open.id)
                : orgService.cancelClassDay(gymId, open.id, confirmBookings),
            )
          }
          onRestore={(confirm) => act(() => orgService.restoreClassDay(gymId, open.id, confirm))}
          onOnline={(body) => act(() => orgService.setClassDayOnline(gymId, open.id, body))}
          onTaught={() => void act(() => orgService.getClassWeek(gymId, lists.weekStart))}
        />
      )}

      {person === null ? null : (
        <MemberListPerson
          key={person}
          gymId={gymId}
          gym={org}
          entryId={person}
          list={memberList}
          words={orgWords(org?.orgType)}
          readOnly={readOnly}
          canRemove={canRemoveMembers(viewerPrivileges(org))}
          onClose={() => {
            setPerson(null);
            setPeopleVersion((n) => n + 1);
          }}
          onChanged={() => setPeopleVersion((n) => n + 1)}
        />
      )}
    </section>
  );
}
