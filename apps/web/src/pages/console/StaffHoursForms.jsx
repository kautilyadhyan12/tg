import { useEffect, useRef, useState } from 'react';
import { Download, Loader2, Plus } from 'lucide-react';
import { HOURS_REASON_MAX, hoursWords } from '@app/shared';
import { staffHoursService } from '../../api/staffHoursApi';
import { blobError, errorText } from '../../api/orgsApi';
import DatePick from '../../components/console/DatePick';
import PickField from '../../components/console/PickField';
import TimePick from '../../components/console/TimePick';
import { OpenUnder } from '../../components/console/ConsoleBoxes';
import { intoView } from '../../components/console/intoView';
import { addDays, gymToday } from './hoursView';
import { newRequestKey } from './heldMembershipsView';
import { saveFile } from './saveFile';
import { OTHER_REASON, approveLists, approvedWords, dayWords, finishOf, namesShown, peopleHours, reasonsFor, shiftsWords, spanWords, timesDraft, timesReady, toCheckWords } from './staffHoursView';

// WHAT WHOEVER LOOKS AFTER THE HOURS DOES ON HOURS AND PAY (ROADMAP 32a-ii; spec Part 3 §19): approves what is on the
// screen, puts a shift right in the place it is shown, and exports the days. The server decides who may.

/** One press has one key: the same press again after a lost answer is that press, and a changed one is another. */
function usePressKey() {
  const last = useRef({ what: null, key: null });
  return (what) => {
    if (last.current.what !== what) last.current = { what, key: newRequestKey() };
    return last.current.key;
  };
}

const Refusal = ({ text }) =>
  text === null ? null : (
    <p className="c-s14 m-0" role="alert" style={{ color: 'var(--bad)' }}>
      {text}
    </p>
  );

/** Names in a box: a few, then how many more, and all of them when asked. */
function Names({ rows, line, testId }) {
  const [all, setAll] = useState(false);
  const { shown, more } = namesShown(rows, all);
  return (
    <ul className="m-0 p-0 list-none flex flex-col gap-2" data-testid={testId}>
      {shown.map((row) => (
        <li key={`${row.userId}${row.why ?? ''}`} className="c-s14 c-t2">
          <span className="c-w6 c-t1">{row.name}</span>
          <br />
          {line(row)}
        </li>
      ))}
      {more > 0 ? (
        <li>
          <button type="button" className="c-btn c-btn-s c-btn-sm" onClick={() => setAll(true)}>
            See all {String(rows.length)}
          </button>
        </li>
      ) : null}
    </ul>
  );
}

/** Everybody's hours to approve for the days on the screen: how much waits, and a box that names who is in it and who is
 *  not. What is approved is what the box showed: hours that changed meanwhile are refused, and shown again. */
export function ApproveEverybody({ gymId, page, readOnly, onChanged }) {
  const button = useRef(null);
  // The page as it was when the box opened; null while it is shut, or once the server said it has changed.
  const [held, setHeld] = useState(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState(null);
  const [said, setSaid] = useState(null);
  const keyFor = usePressKey();
  const shown = held ?? page;
  const { inIt, notIn } = approveLists(shown);
  const waiting = page.toApprove;
  const close = () => {
    setOpen(false);
    setHeld(null);
    setRefused(null);
  };
  const approve = async () => {
    const ask = shown.toApprove;
    if (busy || ask === null) return;
    setBusy(true);
    setRefused(null);
    try {
      const done = await staffHoursService.approve(gymId, { key: keyFor(ask.mark), mark: ask.mark, from: shown.from, to: shown.to });
      setSaid(approvedWords(done));
      close();
      onChanged();
    } catch (err) {
      setRefused(errorText(err, "We couldn't approve the hours. Please try again."));
      setHeld(null);
      onChanged();
    } finally {
      setBusy(false);
    }
  };

  if (waiting === null && !open) {
    const everyRow = approveLists(page);
    const finished = page.people.some((p) => p.minutes.some((m) => m > 0));
    if (!finished) return null;
    const own = page.people.some((p) => p.ownerApproves && p.waiting.entries > 0);
    return (
      <div className={`c-strip c-hours-strip ${own ? 'c-strip-plain' : 'c-strip-good'}`} data-testid="hours-approve">
        <span className="c-strip-words" role="status">
          <span className="c-s15 c-w6 c-strip-title">{said ?? (own ? 'Your own hours are not approved yet' : 'All finished shifts approved')}</span>
          {everyRow.notIn.length > 0 ? <span className="c-s14 c-strip-detail">{everyRow.notIn.map((p) => `${p.name}: ${p.why}`).slice(0, 3).join('. ')}.</span> : null}
        </span>
      </div>
    );
  }
  return (
    <div className="c-strip c-strip-warn c-hours-strip" data-testid="hours-approve">
      <span className="c-strip-words">
        {said !== null ? (
          <span className="c-s14 c-strip-detail" role="status">
            {said}
          </span>
        ) : null}
        <span className="c-s15 c-w6 c-strip-title">{waiting === null ? 'Nothing left to approve' : `${peopleHours(waiting.people)} to approve`}</span>
        {waiting !== null ? (
          <span className="c-s14 c-strip-detail">
            {[shiftsWords(waiting.entries), hoursWords(waiting.minutes), toCheckWords(inIt.reduce((n, p) => n + p.waiting.check, 0))].filter((w) => w !== null).join(' · ')}
          </span>
        ) : null}
      </span>
      <button
        ref={button}
        type="button"
        className="c-btn c-btn-p"
        aria-haspopup="dialog"
        disabled={readOnly || waiting === null}
        onClick={() => {
          setHeld(page);
          setSaid(null);
          setOpen(true);
        }}
      >
        Approve hours
      </button>
      {open ? (
        <OpenUnder anchorRef={button} label="Approve hours" onClose={busy ? () => undefined : close}>
          <div className="flex flex-col gap-1">
            <h3 className="c-h3">Approve {inIt.length === 1 ? `${inIt[0].name}'s hours` : peopleHours(inIt.length)}</h3>
            <p className="c-s14 c-t2 m-0">{spanWords(shown.from, shown.to)}</p>
          </div>
          {inIt.length > 0 ? (
            <Names
              testId="hours-approve-in"
              rows={inIt}
              line={(p) => [shiftsWords(p.waiting.entries), hoursWords(p.waiting.minutes), toCheckWords(p.waiting.check)].filter((w) => w !== null).join(' · ')}
            />
          ) : (
            <p className="c-s14 c-t2 m-0">There are no hours to approve on these days.</p>
          )}
          {notIn.length > 0 ? (
            <div className="flex flex-col gap-2">
              <h4 className="c-s14 c-w6 c-hours-notin">Not approved this time</h4>
              <Names testId="hours-approve-out" rows={notIn} line={(p) => p.why} />
            </div>
          ) : null}
          <p className="c-s14 c-t2 m-0">If a shift is changed later, it needs approving again.</p>
          <Refusal text={refused} />
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className="c-btn c-btn-p" disabled={busy || inIt.length === 0} onClick={() => void approve()}>
              {busy ? <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> : null}
              Approve
            </button>
            <button type="button" className="c-btn c-btn-s" disabled={busy} onClick={close}>
              Cancel
            </button>
          </div>
        </OpenUnder>
      ) : null}
    </div>
  );
}

/** One person's hours to approve, over the shifts themselves. */
export function ApprovePerson({ gymId, person, readOnly, onChanged }) {
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState(null);
  const [said, setSaid] = useState(null);
  const keyFor = usePressKey();
  const waiting = person.toApprove;
  const approve = async () => {
    if (busy || waiting === null) return;
    setBusy(true);
    setRefused(null);
    setSaid(null);
    try {
      const done = await staffHoursService.approve(gymId, { key: keyFor(waiting.mark), mark: waiting.mark, from: person.from, to: person.to, userId: person.userId });
      setSaid(`Approved ${shiftsWords(done.entries)}, ${hoursWords(done.minutes)}.`);
    } catch (err) {
      setRefused(errorText(err, "We couldn't approve the hours. Please try again."));
    } finally {
      setBusy(false);
      onChanged();
    }
  };
  const finished = person.days.flatMap((d) => d.entries).filter((e) => e.clockedOutAt !== null);
  const mine = person.ownerApproves && finished.some((e) => !e.approved);
  if (waiting === null && said === null && refused === null && !mine) return null;
  return (
    <div className={`c-strip ${waiting !== null ? 'c-strip-warn' : mine ? 'c-strip-plain' : 'c-strip-good'}`} data-testid="hours-approve-person">
      <span className="c-strip-words">
        {said !== null ? (
          <span className={`c-s15 ${waiting === null ? 'c-w6 c-strip-title' : 'c-strip-detail'}`} role="status">
            {said}
          </span>
        ) : null}
        {mine ? <span className="c-s15 c-strip-title">An owner approves your own hours.</span> : null}
        {waiting !== null ? (
          <>
            <span className="c-s15 c-w6 c-strip-title">{shiftsWords(waiting.entries)} to approve</span>
            <span className="c-s14 c-strip-detail">{hoursWords(waiting.minutes)}</span>
          </>
        ) : null}
        <Refusal text={refused} />
      </span>
      {waiting !== null ? (
        <button type="button" className="c-btn c-btn-p" disabled={readOnly || busy} onClick={() => void approve()}>
          {busy ? <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> : null}
          Approve
        </button>
      ) : null}
    </div>
  );
}

/** Why, picked from a few or typed. */
function ReasonFields({ kind, draft, disabled, onChange }) {
  return (
    <>
      <PickField
        label="Reason"
        value={draft.reason}
        disabled={disabled}
        options={reasonsFor(kind).map((r) => ({ value: r, label: r }))}
        onChange={(reason) => onChange({ reason })}
      />
      {draft.reason === OTHER_REASON ? (
        <label className="c-field">
          <span className="c-label">Tell them why</span>
          <input className="c-input" type="text" value={draft.other} maxLength={HOURS_REASON_MAX} disabled={disabled} onChange={(e) => onChange({ other: e.target.value })} />
        </label>
      ) : null}
    </>
  );
}

/** A shift's day, times and reason, opened in the place the shift is shown: to add one (`entry` null), to change one, or to
 *  give one with no clock-out its finish. Removing it is asked here too. `onDone(said, day)`: what was saved, and the day it is on. */
export function ShiftForm({ gymId, person, entry, shape, onDone, onCancel, onDirty }) {
  const kind = entry === null ? 'add' : entry.clockedOutAt === null ? 'finish' : 'change';
  const today = gymToday(shape.timezone);
  const [first] = useState(() => timesDraft(entry, shape.timezone, kind));
  // The times it had when this opened, for the server to hold against the ones it has.
  const [seen] = useState(() => (entry === null ? null : { clockedInAt: entry.clockedInAt, clockedOutAt: entry.clockedOutAt }));
  const [draft, setDraft] = useState(first);
  const [removing, setRemoving] = useState(false);
  const [why, setWhy] = useState({ reason: '', other: '' });
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState(null);
  const box = useRef(null);
  const keyFor = usePressKey();
  const change = (part) => {
    setRefused(null);
    setDraft((was) => ({ ...was, ...part }));
  };
  const dirty = removing || JSON.stringify(draft) !== JSON.stringify(first);
  const tellDirty = useRef(onDirty);
  useEffect(() => {
    tellDirty.current = onDirty;
  });
  useEffect(() => {
    tellDirty.current(dirty);
  }, [dirty]);
  useEffect(() => () => tellDirty.current(false), []);
  useEffect(() => {
    intoView(box.current);
  }, [removing]);

  const finish = finishOf(draft);
  const reasonOf = (d) => (d.reason === OTHER_REASON ? d.other.trim() : d.reason);
  const send = async (what, work, said) => {
    if (busy) return;
    setBusy(true);
    setRefused(null);
    try {
      const { workDay } = await work(keyFor(JSON.stringify(what)));
      onDone(said, workDay);
    } catch (err) {
      setRefused(errorText(err, "We couldn't save that. Please try again."));
      setBusy(false);
    }
  };
  const save = (e) => {
    e.preventDefault();
    if (!timesReady(draft, first)) return;
    const body = { start: { day: draft.day, time: draft.from }, finish, reason: reasonOf(draft) };
    void send(
      [kind, body],
      (key) => (entry === null ? staffHoursService.addHours(gymId, person.userId, { key, ...body }) : staffHoursService.changeHours(gymId, person.userId, entry.id, { key, seen, ...body })),
      entry === null ? 'added' : 'changed',
    );
  };
  const remove = (e) => {
    e.preventDefault();
    const reason = reasonOf(why);
    if (reason === '') return;
    void send(['remove', reason], (key) => staffHoursService.removeHours(gymId, person.userId, entry.id, { key, seen, reason }), 'removed');
  };

  if (removing) {
    return (
      <form ref={box} className="c-inbox c-hours-form" aria-label="Remove this shift" onSubmit={remove}>
        <div className="flex flex-col gap-1">
          <h4 className="c-h3">Remove this shift?</h4>
          <p className="c-s14 c-t2 m-0">It will count no hours. {person.name} will see that it was removed and why.</p>
        </div>
        <ReasonFields
          kind="remove"
          draft={why}
          disabled={busy}
          onChange={(part) => {
            setRefused(null);
            setWhy((was) => ({ ...was, ...part }));
          }}
        />
        <Refusal text={refused} />
        <div className="c-inbox-a">
          <button type="submit" className="c-btn c-btn-d" disabled={busy || reasonOf(why) === ''}>
            {busy ? <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> : null}
            Remove shift
          </button>
          <button type="button" className="c-btn c-btn-s" disabled={busy} onClick={() => setRemoving(false)}>
            Back
          </button>
        </div>
      </form>
    );
  }
  return (
    <form ref={box} className="c-inbox c-hours-form" aria-label={kind === 'add' ? 'Add hours' : kind === 'finish' ? 'Add finish time' : 'Change this shift'} onSubmit={save}>
      <div className="c-hours-times">
        <div className="c-field">
          <span className="c-label">Day</span>
          <DatePick label="Day" value={draft.day} min={addDays(today, -1096)} max={today} today={today} disabled={busy} emptyText="Choose a day" onChange={(day) => change({ day })} />
        </div>
        <div className="c-field">
          <span className="c-label">Started</span>
          <TimePick label="Started" kind="opens" value={draft.from} clockFormat={shape.clockFormat} disabled={busy} onChange={(from) => change({ from })} />
        </div>
        <div className="c-field">
          <span className="c-label">Finished</span>
          <TimePick label="Finished" kind="opens" value={draft.to} clockFormat={shape.clockFormat} disabled={busy} onChange={(to) => change({ to })} />
        </div>
      </div>
      {draft.from !== '' && draft.from === draft.to ? <p className="c-s14 c-t2 m-0">The finish time must be different from the start time.</p> : null}
      {finish !== null && finish.day !== draft.day ? <p className="c-s14 c-t1 m-0">This shift finishes the next day, {dayWords(finish.day)}.</p> : null}
      <ReasonFields kind={kind} draft={draft} disabled={busy} onChange={change} />
      <p className="c-s14 c-t2 m-0">{person.name} will see the change and your reason.</p>
      <Refusal text={refused} />
      <div className="c-inbox-a">
        <button type="submit" className="c-btn c-btn-p" disabled={busy || !timesReady(draft, first)}>
          {busy ? <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> : null}
          Save
        </button>
        <button type="button" className="c-btn c-btn-s" disabled={busy} onClick={onCancel}>
          Cancel
        </button>
        {entry !== null ? (
          <button type="button" className="c-btn c-btn-s c-hours-remove" disabled={busy} onClick={() => setRemoving(true)}>
            Remove shift
          </button>
        ) : null}
      </div>
    </form>
  );
}

/** The button a shift that was not clocked is added with; the form opens under it. */
export function AddHoursButton({ disabled, onOpen, buttonRef }) {
  return (
    <button ref={buttonRef} type="button" className="c-btn c-btn-s c-btn-sm self-start" disabled={disabled} onClick={onOpen}>
      <Plus aria-hidden="true" className="w-4 h-4" />
      Add hours
    </button>
  );
}

/** The days on the screen as an Excel file. */
export function ExportHours({ gymId, from, to }) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState(null);
  const save = async () => {
    if (busy) return;
    setBusy(true);
    setNote(null);
    try {
      const file = await staffHoursService.exportFile(gymId, { from, to });
      saveFile(file.blob, file.filename);
      setNote({ good: true, text: `Exported ${file.filename}. Open it in Excel or Google Sheets.` });
    } catch (raw) {
      setNote({ good: false, text: errorText(await blobError(raw), "We couldn't export the hours. Please try again.") });
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="c-hours-export" data-testid="hours-export">
      <button type="button" className="c-btn c-btn-s" disabled={busy} onClick={() => void save()}>
        {busy ? <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> : <Download aria-hidden="true" className="w-4 h-4" />}
        Export hours
      </button>
      {note !== null ? (
        <span className="c-s14" role={note.good ? 'status' : 'alert'} style={{ color: note.good ? 'var(--good)' : 'var(--bad)' }}>
          {note.text}
        </span>
      ) : null}
    </div>
  );
}
