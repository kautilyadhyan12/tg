import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { daysInPeriod, hoursWords } from '@app/shared';
import { staffHoursService } from '../../api/staffHoursApi';
import { errorText } from '../../api/orgsApi';
import DatePick from '../../components/console/DatePick';
import EmptyPage from '../../components/console/EmptyPage';
import PickField from '../../components/console/PickField';
import PlaceLink from '../../components/console/PlaceLink';
import { SidePanel } from '../../components/console/ConsoleBoxes';
import { ConsoleFailed, ConsoleLoading } from '../../components/console/ConsoleStates';
import ViewAll from '../../components/console/ViewAll';
import { consoleIsReadOnly } from './billingView';
import { placeFor } from './consolePlaces';
import { viewerPrivileges } from './consoleView';
import { canManageStaff } from './staffView';
import { WEEKDAYS, addDays, gymToday } from './hoursView';
import { useLiveNews } from './liveNews';
import { useCameBack } from './useCameBack';
import { useOwnPress } from './useStaffClock';
import { AddHoursButton, ApproveEverybody, ApprovePerson, ExportHours, ShiftForm } from './StaffHoursForms';
import { ClassesList, SessionsList, WorkPicks } from './StaffWorkLists';
import { ReviewPanel } from './StaffWorkReview';
import { Summary } from './StaffWork';
import { VIEWS, anyOwnWork, hoursOf, pickOn, viewOf, workPicks } from './staffWorkView';
import { useAnswer, useSettled } from './useAnswer';
import { useConsoleOrg } from './useConsoleOrg';
import { CHANGES_FIRST, PERIOD_CHOICES, approvalOf, canSeeAllHours, changeWords, changesShown, correctedWords, dayWords, daysPicked, entryTags, entryWords, hoursPageName, openWords, periodAsked, removedWords, rowRole, seesHoursPage, spanWords, toCheckWords, totalOf, weeksWorked } from './staffHoursView';

// STAFF HOURS (ROADMAP 32a-i, 32a-ii, 32b-i; spec Part 3 §19): the hours each member of staff worked, the classes they
// taught and the sessions they gave. The owner, and whoever the owner gives "Manage staff hours", sees everybody: Summary
// has one line a person, over what there is to review; Hours has each person's days, where the hours are approved and a
// shift is put right. Anybody else sees their own and nobody else's, and the server refuses the rest. The period, the tab and
// whoever is open are in the address, so a reload stays where it was. It is read again when somebody clocks, approves,
// corrects or marks, through live updates.

/** On a phone the list shows this many people first; from 768 px it scrolls inside its box. */
const PEOPLE_FIRST = 10;

/** Every correction of a shift, oldest first, so the times that were clocked come first. */
function Changes({ changes, day, shape }) {
  const [all, setAll] = useState(false);
  return (
    <>
      {changesShown(changes, all).map((change, i) => {
        const said = changeWords(change, day, shape);
        return (
          <span key={`${change.at} ${String(i)}`} className="c-hours-was" data-testid="hours-change">
            <span className="c-s14 c-t2">{said.what}</span>
            {said.was !== null ? <span className="c-s14 c-t2">{said.was}</span> : null}
          </span>
        );
      })}
      <ViewAll all={all} onChange={setAll} count={changes.length} first={CHANGES_FIRST} label={`View all ${String(changes.length)} changes`} />
    </>
  );
}

/** One shift: its times, what is worth knowing about it, who changed it and why, and Change for whoever may. */
function Shift({ entry, day, person, shape, edit }) {
  const said = entryWords(entry, day.day, person.open, shape);
  const editing = edit !== null && edit.form === entry.id;
  return (
    <span className="c-hours-entry" data-testid="hours-entry">
      <span className="c-hours-entry-top">
        <span className="c-s14 c-t2 c-num">{said.times}</span>
        {edit !== null && !editing ? (
          <button type="button" className="c-btn c-btn-s c-btn-sm c-hours-change" disabled={edit.off || edit.form !== null} onClick={() => edit.open(entry.id)} aria-label={`${said.counts ? 'Change' : 'Add finish time'}: ${dayWords(day.day)}, ${said.times}`}>
            {said.counts ? 'Change' : 'Add finish time'}
          </button>
        ) : null}
      </span>
      <span className="c-hours-tags">
        {!said.counts ? <span className={`c-tag ${person.open?.missed ? 'c-tag-warn' : 'c-tag-good'}`}>{said.hours}</span> : null}
        {entryTags(entry).map((tag) => (
          <span key={tag.text} className={`c-tag c-tag-${tag.tone}`}>
            {tag.text}
          </span>
        ))}
      </span>
      <Changes changes={entry.changes} day={day.day} shape={shape} />
      {editing ? <ShiftForm gymId={edit.gymId} person={person} entry={entry} shape={shape} foot={edit.foot} onDirty={edit.onDirty} onCancel={edit.close} onDone={(what, workDay) => edit.done(what, workDay, day.day)} /> : null}
    </span>
  );
}

/** A person's weeks, each with its total, their days and every entry. `edit`: for whoever may put a shift right; null
 *  on somebody's own page. */
function WeeksList({ person, shape, edit = null }) {
  const weeks = weeksWorked(person);
  if (weeks.length === 0) return <p className="c-s14 c-t2 m-0">No hours in this period.</p>;
  // One whole week is already named, with its total, above the list.
  const oneWeek = weeks.length === 1 && weeks[0].label === spanWords(person.from, person.to);
  return (
    <div className="flex flex-col gap-5">
      {weeks.map((week) => (
        <section key={week.key} aria-label={week.label} data-testid="hours-week">
          {oneWeek ? null : (
            <h3 className="c-hours-weekhead">
              <span>{week.label}</span>
              <span className="c-num">{hoursWords(week.minutes)}</span>
            </h3>
          )}
          <ul className="m-0 p-0 list-none">
            {week.days.map((day) => (
              <li key={day.day} className="c-hours-day" data-testid="hours-day">
                <span className="c-s14 c-w6 c-t1 c-hours-dayname">{dayWords(day.day)}</span>
                <span className="c-hours-entries">
                  {day.entries.map((entry) => (
                    <Shift key={entry.id} entry={entry} day={day} person={person} shape={shape} edit={edit} />
                  ))}
                  {day.removed.map((gone) => {
                    const said = removedWords(gone, day.day, shape);
                    return (
                      <span key={gone.id} className="c-hours-entry" data-testid="hours-removed">
                        <span className="c-hours-entry-top">
                          <span className="c-s14 c-t2 c-num c-hours-gone">{said.times}</span>
                          <span className="c-tag c-tag-plain">Removed</span>
                        </span>
                        <Changes changes={gone.changes} day={day.day} shape={shape} />
                        <span className="c-s14 c-t2">{said.what}</span>
                      </span>
                    );
                  })}
                  {edit !== null && edit.said !== null && edit.said.day === day.day ? (
                    <span className="c-s14" role="status" style={{ color: 'var(--good)' }}>
                      {edit.said.text}
                    </span>
                  ) : null}
                </span>
                <span className="c-s14 c-w6 c-t1 c-num c-hours-sum">{day.entries.some((entry) => entry.clockedOutAt !== null) ? hoursWords(day.minutes) : '–'}</span>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

/** What one person did, opened from the right by whoever looks after the hours: their classes, sessions and days, read for
 *  themselves, and again with the list. `asked`: the tab in the address. */
function PersonPanel({ gymId, userId, row, orgType, query, queryKey, shape, turn, readOnly, asked, onTab, onChanged, onClose }) {
  const { data, error, loading, again } = useAnswer(`${gymId}|${userId}|${queryKey}`, () => staffHoursService.person(gymId, userId, query));
  const work = useAnswer(`${gymId}|${userId}|work|${queryKey}`, () => staffHoursService.personWork(gymId, userId, query), "We couldn't load the classes and sessions.");
  const { again: workAgain } = work;
  const seen = useRef(turn);
  useEffect(() => {
    if (seen.current === turn) return;
    seen.current = turn;
    again();
    workAgain();
  }, [turn, again, workAgain]);
  const panel = useRef(null);
  // The one form open here: a shift's id, or 'add'. One whose shift somebody else has removed since is shut.
  const [form, setForm] = useState(null);
  const [dirty, setDirty] = useState(false);
  // Whether the open form already says what Save waits for.
  const [waits, setWaits] = useState(false);
  const tellDirty = (isDirty, isWaiting) => {
    setDirty(isDirty);
    setWaits(isWaiting);
  };
  const [said, setSaid] = useState(null);
  // The panel's foot, where the open form puts its buttons.
  const [foot, setFoot] = useState(null);
  const open = form === 'add' || (data !== null && data.days.some((d) => d.entries.some((e) => e.id === form))) ? form : null;
  const edit = {
    gymId,
    form: open,
    off: readOnly,
    said,
    foot,
    onDirty: tellDirty,
    open: (id) => {
      setSaid(null);
      setForm(id);
    },
    close: () => setForm(null),
    done: (what, workDay, from) => {
      setForm(null);
      setSaid(correctedWords(what, workDay, from, data));
      onChanged();
    },
  };
  const shownDay = data !== null && said !== null && data.days.some((d) => d.day === said.day);
  const waiting = data === null ? null : openWords(data.open, data.today, shape);
  const ready = !loading && !work.loading;
  const picks = ready ? workPicks(work.data, data, error !== null) : [];
  // Somebody who only records hours has the one thing to look at.
  const three = ready && anyOwnWork(work.data);
  const tab = pickOn(asked, picks);
  // What is typed in the open form is asked about before another tab takes its place.
  const pick = (key) => (panel.current === null ? onTab(key) : panel.current.leave(() => onTab(key)));
  return (
    <SidePanel
      closeRef={panel}
      title={data?.name ?? work.data?.name ?? row?.name ?? 'Staff member'}
      sub={[...(row === null ? [] : [rowRole(row, orgType)]), ...(data === null ? [] : [spanWords(data.from, data.to)])].join(' · ') || null}
      onClose={onClose}
      saveLabel={null}
      cancelLabel={open === null ? 'Close' : null}
      foot={<span ref={setFoot} className="contents" />}
      unsaved={dirty && open !== null}
      unsavedNote={dirty && open !== null && !waits}
      testId="hours-person-panel"
    >
      {error !== null ? <ConsoleFailed message={error} onRetry={again} newLook /> : null}
      {work.error !== null ? <ConsoleFailed message={work.error} onRetry={workAgain} newLook /> : null}
      {!ready ? <ConsoleLoading label="Loading what they did…" newLook /> : null}
      {ready && tab === null && error === null && work.error === null ? <p className="c-s15 c-t2 m-0">No hours, classes or sessions on these dates.</p> : null}
      {three ? <WorkPicks picks={picks} on={tab} onPick={pick} /> : null}
      {tab === 'classes' ? <ClassesList key={queryKey} gymId={gymId} data={work.data} clockFormat={shape.clockFormat} readOnly={readOnly} onChanged={onChanged} /> : null}
      {tab === 'sessions' ? <SessionsList key={queryKey} gymId={gymId} data={work.data} clockFormat={shape.clockFormat} readOnly={readOnly} onChanged={onChanged} /> : null}
      {tab === 'hours' ? (
        <>
          {three ? null : <PeriodHead data={data} minutes={totalOf(data.days.map((d) => d.minutes))} label="Total" />}
          {waiting !== null ? <WaitingTag waiting={waiting} /> : null}
          <ApprovePerson key={queryKey} gymId={gymId} person={data} readOnly={readOnly} onChanged={onChanged} />
          {open === 'add' ? (
            <ShiftForm gymId={gymId} person={data} entry={null} shape={shape} foot={foot} onDirty={tellDirty} onCancel={edit.close} onDone={(what, workDay) => edit.done(what, workDay, null)} />
          ) : (
            <AddHoursButton disabled={readOnly || open !== null} onOpen={() => edit.open('add')} />
          )}
          {said !== null && !shownDay ? (
            <p className="c-s14 m-0" role="status" style={{ color: 'var(--good)' }}>
              {said.text}
            </p>
          ) : null}
          <WeeksList person={data} shape={shape} edit={edit} />
        </>
      ) : null}
    </SidePanel>
  );
}

/** The period's days, and the hours in it. */
function PeriodHead({ data, minutes, label }) {
  return (
    <div className="c-hours-head">
      <h2 className="c-h2">{spanWords(data.from, data.to)}</h2>
      <span className="c-s15 c-t2">
        {label}: <span className="c-w6 c-t1 c-num">{hoursWords(minutes)}</span>
      </span>
    </div>
  );
}

const WaitingTag = ({ waiting }) => <span className={`c-tag ${waiting.missed ? 'c-tag-warn' : 'c-tag-good'} self-start`}>{waiting.text}</span>;

function PersonRow({ person, orgType, page, shape, onOpen, later }) {
  const waiting = openWords(person.open, page.today, shape);
  const approval = approvalOf(person);
  const check = toCheckWords(person.waiting.check);
  const week = page.days.length <= 7;
  return (
    <li className={later ? 'c-hours-later' : undefined} data-testid={`hours-row-${person.userId}`}>
      <button type="button" className={`c-hours-row${week ? ' c-hours-row-week' : ''}`} aria-haspopup="dialog" onClick={onOpen}>
        <span className="c-hours-who">
          <span className="c-s15 c-w6 c-t1 c-hours-name">{person.name}</span>
          <span className="c-s14 c-t2">{rowRole(person, orgType)}</span>
          {waiting !== null || approval !== null ? (
            <span className="c-hours-tags">
              {waiting !== null ? <WaitingTag waiting={waiting} /> : null}
              {approval !== null ? <span className={`c-tag c-tag-${approval.tone}`}>{approval.text}</span> : null}
              {check !== null ? <span className="c-tag c-tag-warn">{check}</span> : null}
            </span>
          ) : null}
        </span>
        {week
          ? page.days.map((day, i) => (
              <span key={day} className={`c-hours-cell c-s14 c-num ${person.minutes[i] > 0 ? 'c-t1' : 'c-t3'}`}>
                <span className="sr-only">{`${dayWords(day)}: `}</span>
                {person.minutes[i] > 0 ? hoursWords(person.minutes[i]) : '–'}
              </span>
            ))
          : null}
        <span className="c-hours-total c-s15 c-w6 c-t1 c-num">
          <span className="sr-only">Total: </span>
          {hoursWords(totalOf(person.minutes))}
        </span>
        <ChevronRight size={18} aria-hidden="true" className="c-t2 c-hours-chev" />
      </button>
    </li>
  );
}

/** The day the business's week starts: the owner's, saved as it is picked. */
function WeekStart({ gymId, value, disabled, onSaved }) {
  const [saving, setSaving] = useState(false);
  const [said, setSaid] = useState(null);
  // The day just picked stays in the list until the hours read again carry it.
  const [picked, setPicked] = useState(null);
  if (picked === value) setPicked(null);
  const pick = async (next) => {
    setPicked(next);
    setSaving(true);
    setSaid(null);
    try {
      await staffHoursService.setWeekStart(gymId, next);
      setSaid({ good: true, text: 'Saved.' });
      onSaved();
    } catch (err) {
      setPicked(null);
      setSaid({ good: false, text: errorText(err, "We couldn't save that. Please try again.") });
    } finally {
      setSaving(false);
    }
  };
  return (
    <div className="c-hours-pick flex flex-col gap-2">
      <PickField label="Week starts on" value={picked ?? value} disabled={disabled || saving} options={WEEKDAYS.map((d) => ({ value: d.iso, label: d.label }))} onChange={(day) => void pick(day)} />
      {said !== null ? (
        <span className="c-s14" role={said.good ? 'status' : 'alert'} style={{ color: said.good ? 'var(--good)' : 'var(--bad)' }}>
          {said.text}
        </span>
      ) : null}
    </div>
  );
}

function AllHours({ org, data, shape, readOnly, onOpen, onChanged }) {
  const [all, setAll] = useState(false);
  const page = { today: data.today, days: Array.from({ length: daysInPeriod(data.from, data.to) }, (_, i) => addDays(data.from, i)) };
  const week = page.days.length <= 7;
  if (data.people.length === 0) {
    const staffList = placeFor(org.slug, viewerPrivileges(org), 'staff');
    if (staffList === null) {
      return (
        <section className="c-card p-5 md:p-6">
          <p className="c-s15 c-t2 m-0" data-testid="hours-none">
            No hours to show. The owner can switch on Records hours for each person in the staff list; they can then clock in and out at the top of the console.
          </p>
        </section>
      );
    }
    return (
      <section className="c-card p-5 md:p-6">
        <EmptyPage
          page="hours"
          testId="hours-none"
          words="No hours to show. Open a person in your staff list and press Switch on Records hours. They can then clock in and out at the top of the console, and their hours show here."
        >
          <PlaceLink to={staffList} className="c-btn c-btn-p">
            Open staff list
          </PlaceLink>
        </EmptyPage>
      </section>
    );
  }
  return (
    <section className="c-card c-hours-card" aria-label="Staff hours">
      <PeriodHead data={data} minutes={data.people.reduce((sum, p) => sum + totalOf(p.minutes), 0)} label="All staff" />
      <ApproveEverybody key={`${data.from}|${data.to}`} gymId={org.id} page={data} readOnly={readOnly} onChanged={onChanged} />
      <div className="c-hours-list">
        {week ? (
          <div className="c-hours-row c-hours-row-week c-hours-heads c-s14 c-w6" aria-hidden="true">
            <span className="c-hours-who">Staff</span>
            {page.days.map((day) => (
              <span key={day} className="c-hours-cell">
                {dayWords(day).replace(/ [A-Z][a-z]{2}$/, '')}
              </span>
            ))}
            <span className="c-hours-total">Total</span>
            <span className="c-hours-chev" />
          </div>
        ) : null}
        <ul className="m-0 p-0 list-none">
          {data.people.map((person, i) => (
            <PersonRow key={person.userId} person={person} orgType={org.orgType} page={page} shape={shape} later={!all && i >= PEOPLE_FIRST} onOpen={() => onOpen(person.userId)} />
          ))}
        </ul>
      </div>
      {data.people.length > PEOPLE_FIRST ? (
        <div className="c-hours-all">
          <ViewAll all={all} onChange={setAll} count={data.people.length} first={PEOPLE_FIRST} label={`View all ${String(data.people.length)}`} className="c-btn c-btn-s c-btn-w" />
        </div>
      ) : null}
    </section>
  );
}

/** Somebody's own page: their hours, their classes and their sessions, and nobody else's. `data` is null for somebody whose
 *  hours are not recorded, `work` for one the app could not read them for. `teaches`: they coach or train here, so the
 *  page has the same three buttons whatever the week holds. `hoursLost`: their hours could not be read, which the page says
 *  above. `onLastWeek`: null where the days shown are not this week. */
function OwnWork({ gymId, data, work, hoursLost, teaches, shape, readOnly, asked, onTab, onChanged, onLastWeek }) {
  const picks = workPicks(work, data, hoursLost);
  const three = teaches || anyOwnWork(work);
  // With nothing in any of them, what is said under them is said once.
  const nothing = picks.every((p) => p.empty && p.lost !== true);
  const on = nothing ? null : pickOn(asked, picks);
  return (
    <section className="flex flex-col gap-4" aria-label={three ? 'Your hours and classes' : 'Your hours'} data-testid="own-hours">
      {three ? <WorkPicks picks={nothing ? picks.map((p) => ({ ...p, off: true })) : picks} on={on} onPick={onTab} /> : null}
      <div className={nothing || on !== null ? 'c-card p-5 md:p-6 flex flex-col gap-4' : 'hidden'}>
        {nothing ? (
          <>
            <p className="c-s15 c-t1 m-0">{onLastWeek !== null ? 'Nothing recorded for you this week yet.' : 'Nothing recorded for you on these dates.'}</p>
            {three ? <p className="c-s14 c-t2 m-0">A class counts for you once it has ended and you are its coach. A personal training session counts when you are its trainer.</p> : null}
            {onLastWeek !== null ? (
              <button type="button" className="c-btn c-btn-p self-start" onClick={onLastWeek}>
                Show last week
              </button>
            ) : null}
          </>
        ) : null}
        {on === 'classes' ? <ClassesList gymId={gymId} data={work} clockFormat={shape.clockFormat} readOnly={readOnly} own onChanged={onChanged} /> : null}
        {on === 'sessions' ? <SessionsList gymId={gymId} data={work} clockFormat={shape.clockFormat} readOnly={readOnly} own onChanged={onChanged} /> : null}
        {on === 'hours' ? (
          <>
            {three ? null : (
              <p className="c-s15 c-t2 m-0">
                Total: <span className="c-w6 c-t1 c-num">{hoursWords(hoursOf(data).minutes ?? 0)}</span>
              </p>
            )}
            <p className="c-s14 c-t2 m-0">The owner, or a manager they choose, approves your hours. If a time is wrong, tell them.</p>
            <WeeksList person={data} shape={shape} />
          </>
        ) : null}
      </div>
    </section>
  );
}

export default function StaffHours() {
  const { orgSlug } = useParams();
  const { loading, error, org, notFound, reload } = useConsoleOrg(orgSlug);
  if (loading) {
    return (
      <div className="c-page">
        <ConsoleLoading label="Loading your business…" newLook />
      </div>
    );
  }
  if (error !== null) {
    return (
      <div className="c-page">
        <ConsoleFailed message={error} onRetry={reload} newLook />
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
  return <HoursPage org={org} />;
}

const SUBS = {
  summary: 'Hours worked, classes taught and personal training sessions given by each staff member',
  hours: 'The hours your staff worked, by day and by week',
  own: 'The hours you worked',
  teaches: 'The hours you worked, the classes you taught and your personal training sessions',
};

function HoursPage({ org }) {
  const [params, setParams] = useSearchParams();
  const everybody = canSeeAllHours(viewerPrivileges(org));
  const readOnly = consoleIsReadOnly(org);
  const allowed = seesHoursPage(viewerPrivileges(org), org.ownHours, org.ownWork);
  // Whether this person's own hours are recorded here, or were: a coach who never clocks in has none to ask for.
  const clocks = org.ownHours === 'clocks' || org.ownHours === 'kept';
  const view = everybody ? viewOf(params) : 'own';
  const asked = periodAsked(params);
  const queryKey = asked.query === null ? null : JSON.stringify(asked.query);
  const key = allowed && queryKey !== null ? `${org.id}|${view}|${queryKey}` : null;
  const summary = useAnswer(view === 'summary' ? key : null, () => staffHoursService.summary(org.id, asked.query), "We couldn't load the summary.");
  const answer = useAnswer(view === 'hours' || (view === 'own' && clocks) ? key : null, () => (everybody ? staffHoursService.all(org.id, asked.query) : staffHoursService.mine(org.id, asked.query)));
  const ownWork = useAnswer(view === 'own' ? key : null, () => staffHoursService.mineWork(org.id, asked.query), "We couldn't load your classes and sessions.");
  // Counted up so that whatever is open over the list reads again with it.
  const [turn, setTurn] = useState(0);
  const { again } = answer;
  const { again: summaryAgain } = summary;
  const { again: ownAgain } = ownWork;
  const readAgain = useCallback(() => {
    again();
    summaryAgain();
    ownAgain();
    setTurn((n) => n + 1);
  }, [again, summaryAgain, ownAgain]);
  // A class of thirty marked one by one is one read, once the last of them is saved.
  const readSoon = useSettled(readAgain, 1_500);
  useCameBack(allowed, readAgain);
  useOwnPress(readAgain, allowed);
  useLiveNews(
    org.id,
    (message) => {
      if (message.what === 'staffHours' && message.change === 'work') readSoon();
      else if (message.what === 'ready' || (message.what === 'staffHours' && message.change !== 'yours')) readAgain();
    },
    allowed,
  );

  const shape = { timezone: org.timezone, clockFormat: org.clockFormat };
  const today = gymToday(org.timezone);
  const opened = params.get('person');
  const set = (change) =>
    setParams(
      (was) => {
        const next = new URLSearchParams(was);
        for (const [key, value] of Object.entries(change)) {
          if (value === null || value === '') next.delete(key);
          else next.set(key, value);
        }
        return next;
      },
      { replace: true },
    );

  // The list on the screen, whichever tab it is.
  const page = view === 'summary' ? summary.data : view === 'hours' ? answer.data : null;
  const openPerson = (id, show) => set({ person: id, show });
  const ownReady = view === 'own' && key !== null && !answer.loading && !ownWork.loading;
  const ownPage = ownReady ? (answer.data ?? ownWork.data) : null;
  // The days on the screen, in the two calendars beside the period: picked there, or the server's for the period.
  const answered = view === 'own' ? (answer.data ?? ownWork.data) : page;
  const shown = asked.when === 'dates' ? { from: asked.from, to: asked.to } : { from: answered?.from ?? '', to: answered?.to ?? '' };
  const firstDay = addDays(today, -1096);
  const dates = { min: firstDay, max: today, today, yearSelect: true, floating: true, emptyText: 'Choose a day' };
  const pickDay = (end, day) => set({ when: 'dates', ...daysPicked(end, day, shown, firstDay, today) });
  // Counted up when "Choose dates" is picked in the list, which opens the first calendar.
  const [choosing, setChoosing] = useState(0);

  return (
    <div className="c-page c-hours">
      <header className="c-page-headrow">
        <div className="flex flex-col gap-1.5 min-w-0">
          <h1 className="c-h1">{hoursPageName(viewerPrivileges(org), org.ownWork)}</h1>
          <p className="c-sub">{SUBS[view === 'own' && org.ownWork === true ? 'teaches' : view]}</p>
        </div>
        {page !== null && page.people.length > 0 ? <ExportHours key={`${page.from}|${page.to}`} gymId={org.id} from={page.from} to={page.to} /> : null}
      </header>
      {everybody ? (
        <div className="c-utabs" role="tablist" aria-label="Staff hours">
          {VIEWS.map((tab) => (
            <button key={tab.key} type="button" role="tab" aria-selected={view === tab.key} className={view === tab.key ? 'c-utab c-utab-on' : 'c-utab'} onClick={() => set({ view: tab.key === 'hours' ? 'hours' : null })}>
              {tab.label}
            </button>
          ))}
        </div>
      ) : null}

      {!allowed ? (
        <section className="c-card p-5 md:p-6">
          <p className="c-s15 c-t2 m-0">You have no hours, classes or sessions here. The owner can switch on Records hours for you.</p>
        </section>
      ) : (
        <>
          <div className="c-hours-picks">
            <PickField
              className="c-hours-pick"
              label="Period"
              value={asked.when}
              options={PERIOD_CHOICES}
              onChange={(when) => {
                if (when !== 'dates') {
                  set({ when, from: null, to: null });
                  return;
                }
                // Choosing dates starts from the ones on the screen, with the calendar open.
                set({ when, from: shown.from, to: shown.to > today ? today : shown.to });
                setChoosing((n) => n + 1);
              }}
            />
            <div className="c-hours-dates">
              <div className="c-field">
                <span className="c-label">First day</span>
                <DatePick key={choosing} startOpen={choosing > 0} label="First day" value={shown.from} {...dates} onChange={(day) => pickDay('from', day)} />
              </div>
              <div className="c-field">
                <span className="c-label">Last day</span>
                <DatePick label="Last day" value={shown.to} {...dates} onChange={(day) => pickDay('to', day)} />
              </div>
            </div>
            {canManageStaff(viewerPrivileges(org)) && view === 'hours' && answer.data !== null ? <WeekStart gymId={org.id} value={answer.data.weekStart} disabled={readOnly} onSaved={readAgain} /> : null}
          </div>
          {asked.problem !== null ? (
            <p className="c-s14 m-0" role="alert" style={{ color: 'var(--bad)' }}>
              {asked.problem}
            </p>
          ) : null}
          {asked.query === null && asked.problem === null ? <p className="c-s15 c-t2 m-0">Choose the first and the last day.</p> : null}

          {answer.loading || summary.loading || ownWork.loading ? <ConsoleLoading label="Loading hours…" newLook /> : null}
          {[
            [summary, summaryAgain],
            [answer, again],
            [ownWork, ownAgain],
          ].map(([read, retry], i) => (read.error !== null ? <ConsoleFailed key={String(i)} message={read.error} onRetry={retry} newLook /> : null))}
          {summary.data !== null ? (
            <Summary org={org} data={summary.data} shape={shape} onOpen={(id) => openPerson(id, null)} onReview={() => set({ review: '1' })} onEnded={(days) => set({ when: 'dates', from: days.from, to: days.to })} />
          ) : null}
          {view === 'hours' && answer.data !== null ? <AllHours org={org} data={answer.data} shape={shape} readOnly={readOnly} onChanged={readAgain} onOpen={(id) => openPerson(id, 'hours')} /> : null}
          {everybody && queryKey !== null && params.get('review') === '1' ? (
            <ReviewPanel
              key={queryKey}
              gymId={org.id}
              businessName={org.name}
              query={asked.query}
              queryKey={queryKey}
              clockFormat={org.clockFormat}
              turn={turn}
              readOnly={readOnly}
              onChanged={readAgain}
              onPerson={(id) => openPerson(id, 'hours')}
              onEverybodysHours={() => set({ review: null, view: 'hours' })}
              onClose={() => set({ review: null })}
            />
          ) : null}
          {everybody && queryKey !== null && opened !== null ? (
            <PersonPanel
              key={opened}
              gymId={org.id}
              userId={opened}
              row={page?.people.find((p) => p.userId === opened) ?? null}
              orgType={org.orgType}
              query={asked.query}
              queryKey={queryKey}
              shape={shape}
              turn={turn}
              readOnly={readOnly}
              asked={params.get('show')}
              onTab={(show) => set({ show })}
              onChanged={readAgain}
              onClose={() => set({ person: null, show: null })}
            />
          ) : null}
          {ownPage !== null ? (
            <OwnWork
              gymId={org.id}
              data={answer.data}
              work={ownWork.data}
              hoursLost={answer.error !== null}
              teaches={org.ownWork === true}
              shape={shape}
              readOnly={readOnly}
              asked={params.get('show')}
              onTab={(show) => set({ show })}
              onChanged={readAgain}
              onLastWeek={asked.when === 'this-week' ? () => set({ when: 'last-week' }) : null}
            />
          ) : null}
        </>
      )}
    </div>
  );
}
