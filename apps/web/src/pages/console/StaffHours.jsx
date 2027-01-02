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
import { useConsoleOrg } from './useConsoleOrg';
import { CHANGES_FIRST, PERIOD_CHOICES, approvalOf, canSeeAllHours, changeWords, changesShown, correctedWords, dayWords, entryTags, entryWords, openWords, periodAsked, removedWords, rowRole, seesHoursPage, spanWords, toCheckWords, totalOf, weeksWorked } from './staffHoursView';

// HOURS AND PAY (ROADMAP 32a-i, 32a-ii; spec Part 3 §19): the hours each member of staff worked, by day
// and by week. The owner, and whoever the owner gives "Manage staff hours", sees everybody, opens a person for
// their days, approves the hours and puts a shift right where it is shown; anybody else sees their own and nobody
// else's, and the server refuses the rest. The period is in the address, so a reload stays where it was. It is read
// again when somebody clocks, approves or corrects, through live updates.

/** On a phone the list shows this many people first; from 768 px it scrolls inside its box. */
const PEOPLE_FIRST = 10;

/** Whether the server said this is not there, or not this person's to see: what was on the screen is no longer true. */
const isGone = (err) => err?.response?.status === 403 || err?.response?.status === 404;

/** One answer from the server for a `key`; another key is still loading. `again` reads the same one once more and
 *  keeps what is on screen until it answers, and when it cannot be reached. */
function useAnswer(key, ask) {
  const [state, setState] = useState({ key: null, data: null, error: null });
  const latest = useRef(ask);
  const asked = useRef(0);
  useEffect(() => {
    latest.current = ask;
  });
  const again = useCallback(() => {
    if (key === null) return;
    asked.current += 1;
    const mine = asked.current;
    latest.current().then(
      (data) => mine === asked.current && setState({ key, data, error: null }),
      (err) => mine === asked.current && setState((was) => (was.key === key && was.data !== null && !isGone(err) ? was : { key, data: null, error: errorText(err, "We couldn't load the hours.") })),
    );
  }, [key]);
  useEffect(() => {
    again();
    return () => {
      asked.current += 1;
    };
  }, [again]);
  const here = state.key === key ? state : { data: null, error: null };
  return { data: here.data, error: here.error, loading: key !== null && here.data === null && here.error === null, again };
}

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

/** One person's days, opened from the right by whoever looks after the hours: read for themselves, and again with the list. */
function PersonPanel({ gymId, userId, row, orgType, query, queryKey, shape, turn, readOnly, onChanged, onClose }) {
  const { data, error, loading, again } = useAnswer(`${gymId}|${userId}|${queryKey}`, () => staffHoursService.person(gymId, userId, query));
  const seen = useRef(turn);
  useEffect(() => {
    if (seen.current === turn) return;
    seen.current = turn;
    again();
  }, [turn, again]);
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
  return (
    <SidePanel
      title={data?.name ?? row?.name ?? 'Hours'}
      sub={row === null ? null : rowRole(row, orgType)}
      onClose={onClose}
      saveLabel={null}
      cancelLabel={open === null ? 'Close' : null}
      foot={<span ref={setFoot} className="contents" />}
      unsaved={dirty && open !== null}
      unsavedNote={dirty && open !== null && !waits}
      testId="hours-person-panel"
    >
      {error !== null ? <ConsoleFailed message={error} onRetry={again} newLook /> : null}
      {loading ? <ConsoleLoading label="Loading their hours…" newLook /> : null}
      {data !== null ? (
        <>
          <PeriodHead data={data} minutes={totalOf(data.days.map((d) => d.minutes))} label="Total" />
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

function OwnHours({ data, shape }) {
  const waiting = openWords(data.open, data.today, shape);
  return (
    <section className="c-card p-5 md:p-6 flex flex-col gap-5" aria-label="Your hours" data-testid="own-hours">
      <PeriodHead data={data} minutes={totalOf(data.days.map((d) => d.minutes))} label="Total" />
      {waiting !== null ? <WaitingTag waiting={waiting} /> : null}
      <p className="c-s14 c-t2 m-0">The owner, or a manager they choose, approves your hours. If a time is wrong, tell them.</p>
      <WeeksList person={data} shape={shape} />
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

function HoursPage({ org }) {
  const [params, setParams] = useSearchParams();
  const everybody = canSeeAllHours(viewerPrivileges(org));
  const readOnly = consoleIsReadOnly(org);
  const allowed = seesHoursPage(viewerPrivileges(org), org.ownHours);
  const asked = periodAsked(params);
  const queryKey = asked.query === null ? null : JSON.stringify(asked.query);
  const answer = useAnswer(allowed && queryKey !== null ? `${org.id}|${String(everybody)}|${queryKey}` : null, () =>
    everybody ? staffHoursService.all(org.id, asked.query) : staffHoursService.mine(org.id, asked.query),
  );
  // Counted up so that a person open under their row reads again with the list.
  const [turn, setTurn] = useState(0);
  const { again } = answer;
  const readAgain = useCallback(() => {
    again();
    setTurn((n) => n + 1);
  }, [again]);
  useCameBack(allowed, readAgain);
  useOwnPress(readAgain, allowed);
  useLiveNews(
    org.id,
    (message) => {
      if (message.what === 'ready' || (message.what === 'staffHours' && message.change !== 'yours')) readAgain();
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

  return (
    <div className="c-page c-hours">
      <header className="c-page-headrow">
        <div className="flex flex-col gap-1.5 min-w-0">
          <h1 className="c-h1">Hours and pay</h1>
          <p className="c-sub">{everybody ? 'The hours your staff worked, by day and by week' : 'The hours you worked, by day and by week'}</p>
        </div>
        {everybody && answer.data !== null && answer.data.people.length > 0 ? <ExportHours key={`${answer.data.from}|${answer.data.to}`} gymId={org.id} from={answer.data.from} to={answer.data.to} /> : null}
      </header>

      {!allowed ? (
        <section className="c-card p-5 md:p-6">
          <p className="c-s15 c-t2 m-0">Your hours aren&apos;t recorded here. The owner can switch on Records hours for you.</p>
        </section>
      ) : (
        <>
          <div className="c-hours-picks">
            <PickField className="c-hours-pick" label="Period" value={asked.when} options={PERIOD_CHOICES} onChange={(when) => set({ when, from: null, to: null })} />
            {asked.when === 'dates' ? (
              <>
                <div className="c-field c-hours-pick">
                  <span className="c-label">First day</span>
                  <DatePick label="First day" value={asked.from} min={addDays(today, -1096)} max={today} today={today} yearSelect emptyText="Choose a day" onChange={(day) => set({ from: day })} />
                </div>
                <div className="c-field c-hours-pick">
                  <span className="c-label">Last day</span>
                  <DatePick label="Last day" value={asked.to} min={addDays(today, -1096)} max={today} today={today} yearSelect emptyText="Choose a day" onChange={(day) => set({ to: day })} />
                </div>
              </>
            ) : null}
            {canManageStaff(viewerPrivileges(org)) && answer.data !== null ? <WeekStart gymId={org.id} value={answer.data.weekStart} disabled={readOnly} onSaved={readAgain} /> : null}
          </div>
          {asked.problem !== null ? (
            <p className="c-s14 m-0" role="alert" style={{ color: 'var(--bad)' }}>
              {asked.problem}
            </p>
          ) : null}
          {asked.query === null && asked.problem === null ? <p className="c-s15 c-t2 m-0">Choose the first and the last day.</p> : null}

          {answer.loading ? <ConsoleLoading label="Loading hours…" newLook /> : null}
          {answer.error !== null ? <ConsoleFailed message={answer.error} onRetry={again} newLook /> : null}
          {answer.data !== null && everybody ? <AllHours org={org} data={answer.data} shape={shape} readOnly={readOnly} onChanged={readAgain} onOpen={(id) => set({ person: id })} /> : null}
          {everybody && queryKey !== null && opened !== null ? (
            <PersonPanel
              key={opened}
              gymId={org.id}
              userId={opened}
              row={answer.data?.people.find((p) => p.userId === opened) ?? null}
              orgType={org.orgType}
              query={asked.query}
              queryKey={queryKey}
              shape={shape}
              turn={turn}
              readOnly={readOnly}
              onChanged={readAgain}
              onClose={() => set({ person: null })}
            />
          ) : null}
          {answer.data !== null && !everybody ? <OwnHours data={answer.data} shape={shape} /> : null}
        </>
      )}
    </div>
  );
}
