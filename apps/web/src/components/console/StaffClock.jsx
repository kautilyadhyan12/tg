import { useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Clock, Loader2 } from 'lucide-react';
import PickField from './PickField';
import TimePick from './TimePick';
import { OpenUnder } from './ConsoleBoxes';
import { useAuth } from '../../context/AuthContext';
import { useStaffClock } from '../../pages/console/useStaffClock';
import { dayWords, finishDays, onOwnHours, openStateNow, ownHoursTo, sinceWords } from '../../pages/console/staffHoursView';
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
      <PickField label="Day" value={day} options={days} disabled={busy} onChange={setDay} />
      <div className="c-field">
        <span className="c-label">Time you finished</span>
        <TimePick label="Time you finished" kind="opens" value={time} clockFormat={clockFormat} onChange={setTime} disabled={busy} />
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
  // The press under way: the entry it is about (null for Clock in), the box open for it under the button, 'ask' (did
  // you finish just now?) or 'when' (the day and time), and why it was refused.
  const [press, setPress] = useState(null);
  // What the last press did, and a finish that was not taken, each said on the line until the next one.
  const [said, setSaid] = useState(null);
  const [notSaved, setNotSaved] = useState(null);
  const button = useRef(null);
  const { user } = useAuth();
  const { pathname } = useLocation();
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
  const entryId = open?.entryId ?? null;
  // What was said with no shift open, and a refused Clock in, are over once one is: neither is true again after it.
  if (open !== null && said !== null) setSaid(null);
  if (open !== null && press !== null && press.entryId === null) setPress(null);
  // A box and a refusal go with the entry they were about: neither is ever drawn over the next one.
  const here = press !== null && press.entryId === entryId ? press : null;
  const box = here?.box ?? null;
  const refusal = here?.refusal ?? null;
  // The entry they were finishing was closed without this screen being told how: on their phone, or by a press here
  // whose answer was lost.
  const closedUnsaid = press !== null && press.entryId !== null && open === null;
  const close = () => setPress(null);
  const finish = async (finished) => {
    setPress(box === null ? null : { entryId, box, refusal: null });
    const refused = await clockOut(entryId, finished);
    if (refused === null) {
      close();
      setSaid(finished === null ? "You're clocked out" : 'Finish time saved');
    } else if (refused.code === 'missed_clock_out') {
      setPress({ entryId, box: 'when', refusal: null });
    } else if (refused.code === 'already_finished' || refused.code === 'entry_not_found') {
      close();
      setNotSaved(refused.message);
    } else {
      setPress({ entryId, box, refusal: refused.message });
    }
  };
  const begin = () => {
    close();
    setSaid(null);
    setNotSaved(null);
  };
  const pressIn = async () => {
    begin();
    const refused = await clockIn();
    if (refused !== null) setPress({ entryId: null, box: null, refusal: refused.message });
  };
  const pressOut = () => {
    begin();
    // The line may have been on screen for hours, so where the entry stands is asked at the press.
    const state = openStateNow(open, org.timezone);
    if (state === 'running') void finish(null);
    else setPress({ entryId, box: state === 'asks' ? 'ask' : 'when', refusal: null });
  };

  const onLine = notSaved ?? (box === null ? refusal : null);
  const words =
    open === null
      ? (said ?? (closedUnsaid ? "You're clocked out. Check your finish time in your hours." : "You're not clocked in"))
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
      {onLine !== null ? (
        <span className="c-clock-bad c-s14" role="alert">
          {onLine}
        </span>
      ) : null}
      <span className="c-clock-btns">
        {onOwnHours(org, pathname) ? null : (
          <Link to={ownHoursTo(org, user?.id)} className="c-btn c-btn-s c-btn-sm">
            Your hours
          </Link>
        )}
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
      {box !== null ? (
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
                  <button type="button" className="c-btn c-btn-s" disabled={busy} onClick={() => setPress({ entryId, box: 'when', refusal: null })}>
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
