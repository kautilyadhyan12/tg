import { useRef, useState } from 'react';
import { hoursWords } from '@app/shared';
import { orgService, errorText } from '../../api/orgsApi';
import ViewAll from '../../components/console/ViewAll';
import { intoView } from '../../components/console/intoView';
import { MARK_FAILED, markRow } from './personalTrainingView';
import { TaughtBox } from './TaughtBox';
import { WORK_FIRST, attendedWords, classTags, classWhen, figures, missedWords, sessionNote, sessionTag, sessionWhen, sessionWho } from './staffWorkView';

// ONE PERSON'S CLASSES AND SESSIONS (ROADMAP 32b-i; spec Part 3 §19): every figure of the Summary, class by class and
// session by session, so that it can be checked. Read by whoever looks after the hours, and by the person themselves.

const Tags = ({ tags }) =>
  tags.length === 0 ? null : (
    <span className="c-work-tags">
      {tags.map((tag) => (
        <span key={tag.text} className={`c-tag c-tag-${tag.tone}`}>
          {tag.text}
        </span>
      ))}
    </span>
  );

/** What a press did, said in its place. */
export const Said = ({ text }) =>
  text === null ? null : (
    <p className="c-s14 m-0" role="status" style={{ color: 'var(--good)' }}>
      {text}
    </p>
  );

/** The four figures, each with what it is of. */
export function WorkTiles({ minutes, waiting = 0, totals, own = false }) {
  const f = figures(minutes, totals);
  return (
    <dl className="c-work-tiles" data-testid="work-tiles">
      <div>
        <dt>Hours</dt>
        <dd>{f.hours}</dd>
        <span>{minutes === null ? 'not recorded' : waiting > 0 ? `${hoursWords(waiting)} not approved` : 'worked'}</span>
      </div>
      <div>
        <dt>Classes</dt>
        <dd>{f.classes}</dd>
        <span>taught</span>
      </div>
      <div>
        <dt>Attendees</dt>
        <dd>{f.attendees}</dd>
        <span>in {own ? 'your' : 'their'} classes</span>
      </div>
      <div>
        <dt>Sessions</dt>
        <dd>{f.sessions}</dd>
        <span>{missedWords(totals) ?? 'personal training'}</span>
      </div>
    </dl>
  );
}

/** A person's classes, newest first, each with who attended and why one is not counted; Change coach for whoever may. */
export function ClassesList({ gymId, data, clockFormat, readOnly, own = false, onChanged }) {
  const [all, setAll] = useState(false);
  const [open, setOpen] = useState(null);
  const [said, setSaid] = useState(null);
  const shown = all ? data.classes : data.classes.slice(0, WORK_FIRST);
  const count = data.totals.classes;
  // The one in the box as it is now: somebody else may have settled it since it was opened.
  const now = open === null ? null : data.classes.find((c) => c.id === open.id && c.state !== 'not_held') ?? null;
  return (
    <div className="flex flex-col gap-3">
      <Said text={said} />
      {data.classes.length === 0 ? <p className="c-s14 c-t2 m-0">No classes on these dates.</p> : null}
      <ul className="c-work-list" aria-label="Classes">
        {shown.map((c) => (
          <li key={c.id} className="c-work-line" data-testid="work-class">
            <span className="c-work-what">
              <span className="c-s15 c-w6 c-t1">{c.name}</span>
              <span className="c-s14 c-t2">
                {classWhen(c, clockFormat)} · {attendedWords(c)}
              </span>
              <Tags tags={classTags(c)} />
            </span>
            {data.canCorrect && c.state !== 'not_held' ? (
              <button type="button" className="c-btn c-btn-s c-btn-sm" disabled={readOnly} onClick={() => setOpen(c)} aria-label={`Change coach: ${c.name}, ${classWhen(c, clockFormat)}`}>
                Change coach
              </button>
            ) : null}
          </li>
        ))}
      </ul>
      <ViewAll all={all} onChange={setAll} count={data.classes.length} first={WORK_FIRST} label={`View all ${data.classes.length.toLocaleString('en')} classes`} className="c-btn c-btn-s self-start" />
      {count > data.classes.length ? <p className="c-s14 c-t2 m-0">Showing the latest {data.classes.length.toLocaleString('en')}. Choose fewer days to see the rest.</p> : null}
      {own && data.classes.length > 0 ? <p className="c-s14 c-t2 m-0">If a class is missing or wrong, ask the owner or a manager to correct it.</p> : null}
      {open !== null ? (
        <TaughtBox
          gymId={gymId}
          c={now ?? open}
          gone={now === null}
          teachers={data.teachers}
          clockFormat={clockFormat}
          onClose={() => setOpen(null)}
          onStale={onChanged}
          onSaved={(text) => {
            setOpen(null);
            setSaid(text);
            onChanged();
          }}
        />
      ) : null}
    </div>
  );
}

/** Attended and No-show for one session, with what a No-show costs the member said before it is pressed. */
export function SessionMarks({ gymId, s, name, currency, readOnly, onMarked, onStale }) {
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  const [refused, setRefused] = useState(null);
  const mark = markRow(s, currency);
  if (mark === null) return null;
  const press = async (status) => {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setRefused(null);
    try {
      await orgService.markPt(gymId, s.id, status);
      onMarked(status);
    } catch (err) {
      setRefused(errorText(err, MARK_FAILED));
      onStale();
    } finally {
      sending.current = false;
      setBusy(false);
    }
  };
  return (
    <span className="c-work-marks" role="group" aria-label={`Mark the session: ${name}`}>
      {mark.actions.map((action) => (
        <button key={action.status} type="button" className="c-btn c-btn-s c-btn-sm" disabled={busy || readOnly} aria-label={action.aria} onClick={() => void press(action.status)}>
          {action.label}
        </button>
      ))}
      {mark.note !== '' && mark.note !== 'Not marked yet' ? <span className="c-s14 c-t2 c-work-note">{mark.note.replace('Not marked yet · ', '')}</span> : null}
      {refused !== null ? (
        <span ref={intoView} className="c-s14 c-work-note" role="alert" style={{ color: 'var(--bad)' }}>
          {refused}
        </span>
      ) : null}
    </span>
  );
}

/** A person's personal training sessions, newest first: how each went, and who marked it. */
export function SessionsList({ gymId, data, clockFormat, readOnly, own = false, onChanged }) {
  const [all, setAll] = useState(false);
  const shown = all ? data.sessions : data.sessions.slice(0, WORK_FIRST);
  const { totals } = data;
  const count = totals.sessions + totals.noShows + totals.lateCancels + totals.notMarked;
  return (
    <div className="flex flex-col gap-3">
      {data.sessions.length === 0 ? <p className="c-s14 c-t2 m-0">No personal training sessions on these dates.</p> : null}
      <ul className="c-work-list" aria-label="Personal training sessions">
        {shown.map((s) => {
          const tag = sessionTag(s);
          const note = sessionNote(s);
          const who = sessionWho(s, data.canCorrect || own);
          return (
            <li key={s.id} className="c-work-line" data-testid="work-session">
              <span className="c-work-what">
                <span className="c-s15 c-w6 c-t1">{who}</span>
                <span className="c-s14 c-t2">{sessionWhen(s, clockFormat)}</span>
                <span className="c-work-tags">
                  {tag !== null ? <span className={`c-tag c-tag-${tag.tone}`}>{tag.text}</span> : null}
                  {note !== '' ? <span className="c-s14 c-t2">{note}</span> : null}
                </span>
              </span>
              <SessionMarks gymId={gymId} s={s} name={who} currency={data.currency} readOnly={readOnly} onMarked={onChanged} onStale={onChanged} />
            </li>
          );
        })}
      </ul>
      <ViewAll all={all} onChange={setAll} count={data.sessions.length} first={WORK_FIRST} label={`View all ${data.sessions.length.toLocaleString('en')} sessions`} className="c-btn c-btn-s self-start" />
      {count > data.sessions.length ? <p className="c-s14 c-t2 m-0">Showing the latest {data.sessions.length.toLocaleString('en')}. Choose fewer days to see the rest.</p> : null}
      {own && data.sessions.length > 0 ? <p className="c-s14 c-t2 m-0">If a session is missing or wrong, ask the owner or a manager to correct it.</p> : null}
    </div>
  );
}
