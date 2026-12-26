import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Clock, Loader2 } from 'lucide-react';
import TimePick from './TimePick';
import { OpenUnder } from './ConsoleBoxes';
import { useAuth } from '../../context/AuthContext';
import { useStaffClock } from '../../pages/console/useStaffClock';
import { dayWords, finishDays, openStateNow, ownHoursTo, sinceWords } from '../../pages/console/staffHoursView';
import { gymToday } from '../../pages/console/hoursView';
import { visitTimeLabel } from '../gym/attendanceView';

// CLOCK IN AND CLOCK OUT (ROADMAP 32a-i; spec Part 3 §19), a line under the top of every console
// page, on a computer and in a phone's browser, for whoever the owner switched Records hours on
// for. A clock-out that was missed is asked about here, and nothing can be clocked until it is
// answered: the app never guesses when somebody finished.

/** When they finished, typed afterwards: the day and the time. */
function FinishForm({ open, today, clockFormat, busy, refusal, onSave, onCancel }) {
  const days = finishDays(open.workDay, today);
  const [day, setDay] = useState(open.workDay);
  const [time, setTime] = useState('');
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (time !== '') onSave({ day, time });
      }}
    >
      <label className="c-field">
        <span className="c-label">Day</span>
        <select className="c-sel" value={day} disabled={busy} onChange={(e) => setDay(e.target.value)}>
          {days.map((d) => (
            <option key={d.value} value={d.value}>
              {d.label}
            </option>
          ))}
        </select>
      </label>
      <div className="c-field">
        <span className="c-label">Time you finished</span>
        <TimePick newLook label="Time you finished" kind="opens" value={time} clockFormat={clockFormat} onChange={setTime} disabled={busy} />
      </div>
      {refusal !== null ? (
        <p className="c-s14 m-0" role="alert" style={{ color: 'var(--bad)' }}>
          {refusal}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        <button type="submit" className="c-btn c-btn-p" disabled={busy || time === ''}>
          {busy ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : null}
          Save finish time
        </button>
        <button type="button" className="c-btn c-btn-s" disabled={busy} onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}

export default function StaffClock({ org, readOnly = false }) {
  const { on, clock, error, busy, read, clockIn, clockOut } = useStaffClock(org?.id ?? null, org?.ownHours === 'clocks');
  // The box under the button: 'ask' (did you finish just now?) or 'when' (the day and time).
  const [box, setBox] = useState(null);
  const [refusal, setRefusal] = useState(null);
  // What the last press did, said on the line until the next one.
  const [said, setSaid] = useState(null);
  const button = useRef(null);
  const { user } = useAuth();
  if (!on) return null;

  const shape = { timezone: org.timezone, clockFormat: org.clockFormat };
  if (clock === null) {
    if (error === null) return null;
    return (
      <div className="c-clock" data-testid="staff-clock">
        <span className="c-clock-words c-s14 c-t2">{error}</span>
        <button type="button" className="c-btn c-btn-s c-btn-sm" onClick={read}>
          Try again
        </button>
      </div>
    );
  }

  const { open } = clock;
  if (open === null && !clock.recordsHours) return null;
  const today = gymToday(org.timezone);
  const missed = open !== null && openStateNow(open, org.timezone) === 'missed';
  const close = () => {
    setBox(null);
    setRefusal(null);
  };
  const finish = async (finished) => {
    setRefusal(null);
    const refused = await clockOut(open.entryId, finished);
    if (refused === null) {
      close();
      setSaid(finished === null ? "You're clocked out" : 'Finish time saved');
    } else if (refused.code === 'missed_clock_out') {
      setBox('when');
    } else {
      setRefusal(refused.message);
    }
  };
  const pressIn = async () => {
    setSaid(null);
    setRefusal(null);
    const refused = await clockIn();
    if (refused !== null) setRefusal(refused.message);
  };
  const pressOut = () => {
    setSaid(null);
    // The line may have been on screen for hours, so where the entry stands is asked at the press.
    const state = openStateNow(open, org.timezone);
    if (state === 'running') void finish(null);
    else setBox(state === 'asks' ? 'ask' : 'when');
  };

  const words =
    open === null
      ? (said ?? "You're not clocked in")
      : missed
        ? `You did not clock out on ${dayWords(open.workDay)}. When did you finish?`
        : `Clocked in since ${sinceWords(open, today, shape)}`;
  const label = missed ? 'Add finish time' : 'Clock out';

  return (
    <div className={`c-clock${missed ? ' c-clock-warn' : ''}`} data-testid="staff-clock">
      <Clock size={18} aria-hidden="true" className="c-clock-ic" />
      <span className="c-clock-words c-s14 c-w6" role="status">
        {words}
      </span>
      {refusal !== null && box === null ? (
        <span className="c-clock-bad c-s14" role="alert">
          {refusal}
        </span>
      ) : null}
      <span className="c-clock-btns">
        <Link to={ownHoursTo(org, user?.id)} className="c-btn c-btn-s c-btn-sm">
          Your hours
        </Link>
        {open === null ? (
          <button type="button" className="c-btn c-btn-p c-btn-sm" disabled={busy || readOnly} onClick={() => void pressIn()}>
            Clock in
          </button>
        ) : (
          <button
            ref={button}
            type="button"
            className={`c-btn c-btn-sm ${missed ? 'c-btn-p' : 'c-btn-s'}`}
            disabled={busy || readOnly}
            aria-haspopup={missed ? 'dialog' : undefined}
            onClick={pressOut}
          >
            {label}
          </button>
        )}
      </span>
      {box !== null && open !== null ? (
        <OpenUnder anchorRef={button} label={box === 'ask' ? 'Clock out' : 'When did you finish?'} onClose={close}>
          <div className="flex flex-col gap-4" data-testid="staff-clock-box">
            {box === 'ask' ? (
              <>
                <h2 className="c-h2">Did you finish just now?</h2>
                <p className="c-s14 c-t2 m-0">{`You clocked in at ${visitTimeLabel(open.clockedInAt, org.timezone, org.clockFormat)} on ${dayWords(open.workDay)}.`}</p>
                {refusal !== null ? (
                  <p className="c-s14 m-0" role="alert" style={{ color: 'var(--bad)' }}>
                    {refusal}
                  </p>
                ) : null}
                <div className="flex flex-wrap items-center gap-2">
                  <button type="button" className="c-btn c-btn-p" disabled={busy} onClick={() => void finish(null)}>
                    Yes, clock out now
                  </button>
                  <button type="button" className="c-btn c-btn-s" disabled={busy} onClick={() => setBox('when')}>
                    No, I finished earlier
                  </button>
                </div>
              </>
            ) : (
              <>
                <h2 className="c-h2">When did you finish?</h2>
                <p className="c-s14 c-t2 m-0">{`You clocked in at ${visitTimeLabel(open.clockedInAt, org.timezone, org.clockFormat)} on ${dayWords(open.workDay)}. The time you add is marked “Added later”.`}</p>
                <FinishForm open={open} today={today} clockFormat={org.clockFormat} busy={busy} refusal={refusal} onSave={(finished) => void finish(finished)} onCancel={close} />
              </>
            )}
          </div>
        </OpenUnder>
      ) : null}
    </div>
  );
}
