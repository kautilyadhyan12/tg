import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { CalendarDays, ChevronDown, ImagePlus, MapPin, Pencil, Plus, Users } from 'lucide-react';
import { eventPosterUrl, staffEventsService } from '../../api/eventsApi';
import { errorStatus, errorText } from '../../api/orgsApi';
import { SidePanel } from '../../components/console/ConsoleBoxes';
import { ConsoleFailed, ConsoleLoading } from '../../components/console/ConsoleStates';
import EventPeople from '../../components/console/EventPeople';
import TimePick from '../../components/console/TimePick';
import { intoView } from '../../components/console/intoView';
import { eventIsOn, eventWhen } from '../../components/gym/eventsView';
import CountInput from '../../components/console/CountInput';
import TickLine from '../../components/console/TickLine';
import ViewAll from '../../components/console/ViewAll';
import { rowsShown } from '../../components/console/rowsShown';
import { DateField, Field } from './ClassFields';
import {
  EVENT_LIMITS,
  EVENT_NOTES,
  cancelBox,
  changeHint,
  dateLeaf,
  dayAfter,
  detailsLine,
  draftOf,
  eventPeopleCount,
  eventProblem,
  eventTaken,
  fieldsOf,
  newEventDraft,
  pastTitle,
  placesHint,
  posterBox,
  posterProblem,
  sameAsSent,
  withStartDay,
} from './eventsView';
import { preparePostPhoto } from './gymPagePhotos';
import SaidHere from './SaidHere';
import { saidPlace } from './saidPlace';
import { useConsoleOrg } from './useConsoleOrg';
import { orgWords } from './consoleView';
import { consoleIsReadOnly, readOnlyNote } from './billingView';
import EmptyPage from '../../components/console/EmptyPage';

// The gym's Events, for staff (ROADMAP 19c-i, 19c-ii; spec Part 3 §15.4): add an event with
// its day, time, place, places and a poster; edit it; cancel or un-cancel it; see who is
// coming and who is waiting. `posts.manage`'s; the server refuses anyone else whatever this
// screen shows. In the third look (V9a): Add event and Edit open from the right with Save at
// their foot; a question opens under what was pressed.

const newKey = () => globalThis.crypto.randomUUID();

/** How many events show before View all, coming or past: each is a whole card. */
const EVENTS_FIRST = 10;

/** A time on the gym's clock, in a field of its own. */
function TimeField({ label, value, clockFormat, onChange, disabled }) {
  return (
    <div className="c-field">
      <span className="c-label">{label}</span>
      <TimePick label={label} kind="opens" value={value} clockFormat={clockFormat} onChange={onChange} disabled={disabled} />
    </div>
  );
}

/** What the form holds, for "is anything changed": a new poster by its picture, never its preview's address. */
const draftKey = (draft) => JSON.stringify({ ...draft, poster: draft.poster.kind === 'new' ? { kind: 'new', base64: draft.poster.base64 } : draft.poster });

/** Add event, or Edit on one: a panel from the right, its Save and Close always at its foot. */
function EventPanel({ gymId, event, today, clockFormat, words, onSaved, onClose }) {
  const adding = event === null;
  const [draft, setDraft] = useState(() => (adding ? newEventDraft() : draftOf(event)));
  const [start] = useState(() => draftKey(adding ? newEventDraft() : draftOf(event)));
  // One key an event: pressed again after a lost reply, the server answers with the event it kept.
  const [eventKey] = useState(newKey);
  const [preparing, setPreparing] = useState(false);
  const [saving, setSaving] = useState(false);
  /** A save of this form has failed: an earlier press may have been kept all the same. */
  const [failedOnce, setFailedOnce] = useState(false);
  const [problem, setProblem] = useState(null);
  const [error, setError] = useState(null);
  const pickerRef = useRef(null);
  const set = (change) => {
    setDraft((d) => ({ ...d, ...change }));
    setProblem(null);
    setError(null);
  };
  const chars = detailsLine(draft.details);
  const placesNote = placesHint(event);
  const changeNote = changeHint(event);

  const pickPoster = async (file) => {
    setPreparing(true);
    try {
      const prepared = await preparePostPhoto(file);
      if (draft.poster.kind === 'new') URL.revokeObjectURL?.(draft.poster.preview);
      set({ poster: { kind: 'new', base64: prepared.base64, preview: prepared.preview } });
    } catch (err) {
      setProblem({ field: 'poster', text: posterProblem(err.message) });
    } finally {
      setPreparing(false);
    }
  };
  const removePoster = () => {
    if (draft.poster.kind === 'new') URL.revokeObjectURL?.(draft.poster.preview);
    set({ poster: { kind: 'none' } });
  };

  const save = async () => {
    const wrong = eventProblem(draft);
    if (wrong !== null) {
      setProblem(wrong);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const fields = fieldsOf(draft, adding);
      let saved = adding ? await staffEventsService.add(gymId, eventKey, fields) : await staffEventsService.change(gymId, event.id, fields);
      // An earlier press of this form was kept and its reply lost: the server answered
      // with that event, so what the form holds now is sent as a change to it. A poster
      // cannot be compared, so after a failed press a picked one is always sent again.
      const posterMayDiffer = failedOnce && draft.poster.kind === 'new';
      if (adding && (!sameAsSent(saved, fields) || posterMayDiffer)) saved = await staffEventsService.change(gymId, saved.id, fields);
      if (draft.poster.kind === 'new') URL.revokeObjectURL?.(draft.poster.preview);
      onSaved(saved, adding);
    } catch (err) {
      setFailedOnce(true);
      setError(errorText(err, "We couldn't save that. Please try again."));
    } finally {
      setSaving(false);
    }
  };

  const posterSrc =
    draft.poster.kind === 'new' ? draft.poster.preview : draft.poster.kind === 'kept' ? eventPosterUrl({ gymId, eventId: event.id, posterId: draft.poster.id }) : null;
  const busy = saving || preparing;
  // What the form refuses, or why Save failed, is said at its foot over Save, where it was pressed.
  const said = problem !== null ? problem.text : error;

  return (
    <SidePanel
      title={adding ? 'Add event' : 'Edit event'}
      sub={adding ? null : event.name}
      onClose={onClose}
      unsaved={draftKey(draft) !== start}
      saveLabel={adding ? 'Add event' : 'Save changes'}
      onSave={() => void save()}
      busy={saving}
      saveDisabled={preparing}
      cancelLabel="Cancel"
      testId="event-form"
      foot={said !== null ? <SaidHere said={{ text: said, bad: true }} className="w-full" style={{ order: -1 }} /> : null}
    >
      <Field label="Event name">
        <input value={draft.name} onChange={(e) => set({ name: e.target.value })} disabled={busy} maxLength={EVENT_LIMITS.name * 2} className="c-input" placeholder="Saturday Open Day" />
      </Field>

      <div className="grid gap-4 sm:grid-cols-2">
        <DateField label="Starts on" value={draft.startsOn} min={adding ? today : undefined} max={dayAfter(today, 730)} today={today} onChange={(day) => { setDraft((d) => withStartDay(d, day)); setProblem(null); setError(null); }} disabled={busy} emptyText="Pick a date" />
        <TimeField label="Start time" value={draft.startTime} clockFormat={clockFormat} onChange={(startTime) => set({ startTime })} disabled={busy} />
        <DateField label="Ends on" value={draft.endsOn} min={draft.startsOn === '' ? today : draft.startsOn} max={dayAfter(draft.startsOn === '' ? today : draft.startsOn, EVENT_LIMITS.days)} today={today} onChange={(endsOn) => set({ endsOn })} disabled={busy} emptyText="Pick a date" />
        <TimeField label="End time" value={draft.endTime} clockFormat={clockFormat} onChange={(endTime) => set({ endTime })} disabled={busy} />
      </div>

      <Field label="Location (optional)">
        <input value={draft.place} onChange={(e) => set({ place: e.target.value })} disabled={busy} maxLength={EVENT_LIMITS.place * 2} className="c-input" placeholder="Main hall" />
      </Field>

      <div className="c-field">
        <span className="c-label">Capacity</span>
        <div className="flex flex-wrap items-center gap-4">
          <CountInput label="Capacity" min={1} max={EVENT_LIMITS.places} value={draft.places} onChange={(places) => set({ places })} disabled={busy || draft.unlimited} />
          <TickLine checked={draft.unlimited} onChange={(on) => set({ unlimited: on })} disabled={busy}>
            No limit
          </TickLine>
        </div>
        {placesNote !== null ? <span className="c-hint">{placesNote}</span> : null}
      </div>

      <label className="c-field">
        <span className="c-label">Details (optional)</span>
        <textarea className="c-area" rows={4} value={draft.details} onChange={(e) => set({ details: e.target.value })} disabled={busy} aria-describedby="event-chars" placeholder="What is happening, and what to bring" />
        <span id="event-chars" className="c-hint" style={chars.over ? { color: 'var(--bad)' } : undefined}>
          {chars.text}
        </span>
      </label>

      <div className="c-field">
        <span className="c-label">Poster (optional)</span>
        {posterSrc !== null ? (
          <img src={posterSrc} alt="The event's poster" className="rounded-[10px] object-contain self-start" style={{ maxHeight: 220, maxWidth: '100%', background: 'var(--raise)' }} />
        ) : null}
        <input
          ref={pickerRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
          hidden
          aria-label="Choose a poster"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file !== undefined) pickPoster(file);
          }}
        />
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" onClick={() => pickerRef.current?.click()} disabled={busy} className="c-btn c-btn-s c-btn-sm">
            <ImagePlus aria-hidden="true" className="w-[18px] h-[18px]" />
            {preparing ? 'Adding…' : posterSrc === null ? 'Add a poster' : 'Change poster'}
          </button>
          {posterSrc !== null ? (
            <button type="button" onClick={removePoster} disabled={busy} className="c-btn c-btn-s c-btn-sm">
              Remove poster
            </button>
          ) : null}
        </div>
        <span className="c-hint">{`A picture your ${words.people} see with the event. Where a photo was taken is never kept.`}</span>
      </div>

      <div className="flex flex-col gap-2">
        <p className="c-hint">{`Every one of your ${words.people} in the app sees it right away. Nobody is emailed.`}</p>
        {changeNote !== null ? <p className="c-hint">{changeNote}</p> : null}
      </div>
    </SidePanel>
  );
}

/** The event's first day as a small calendar leaf beside its name. */
function DateLeaf({ day }) {
  const leaf = dateLeaf(day);
  if (leaf === null) return null;
  return (
    <div className="c-ev-date" aria-hidden="true">
      <span className="c-ev-mon">{leaf.month}</span>
      <span className="c-ev-day">{leaf.day}</span>
      <span className="c-ev-wd">{leaf.weekday}</span>
    </div>
  );
}

function EventCard({ gymId, event, words, today, clockFormat, past, readAt, readOnly, busy, asking, said, onEdit, onAsk, onCancel, onUncancel, onRemovePoster, onPeopleChanged }) {
  const on = !past && !event.cancelled && eventIsOn(event, readAt);
  const peopleCount = eventPeopleCount(event);
  const [showPeople, setShowPeople] = useState(false);
  /** Who is coming, read for the cancel box so it can name them. */
  const [named, setNamed] = useState(null);
  const naming = asking && !past && peopleCount > 0;
  useEffect(() => {
    if (!naming) return undefined;
    let live = true;
    staffEventsService.people(gymId, event.id).then(
      (people) => {
        if (live) setNamed(people);
      },
      // The box still says how many; only the names are missing.
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [naming, gymId, event.id]);
  const box = !asking ? null : past ? posterBox(event) : cancelBox(event, words, today, named);
  const canChange = !past && !readOnly;
  const canRemovePoster = past && !readOnly && event.poster !== null;
  return (
    <li className="c-card p-4 md:p-5 flex flex-col gap-4" data-testid="event">
      <div className="flex flex-col gap-4 sm:flex-row">
        <div className="flex gap-4 min-w-0 flex-grow">
          <DateLeaf day={event.startsOn} />
          <div className="flex flex-col gap-1.5 min-w-0 flex-grow">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="c-s16 c-w6 c-t1 break-words min-w-0" style={event.cancelled ? { textDecoration: 'line-through' } : undefined}>
                {event.name}
              </h3>
              {event.cancelled ? <span className="c-tag c-tag-bad">Cancelled</span> : on ? <span className="c-tag c-tag-good">On now</span> : null}
            </div>
            <p className="c-s14 c-t1 flex items-start gap-2">
              <CalendarDays aria-hidden="true" className="w-4 h-4 mt-0.5 flex-shrink-0 c-t3" />
              <span className="min-w-0">{eventWhen(event, today, clockFormat)}</span>
            </p>
            {event.place !== '' ? (
              <p className="c-s14 c-t2 flex items-start gap-2">
                <MapPin aria-hidden="true" className="w-4 h-4 mt-0.5 flex-shrink-0 c-t3" />
                <span className="break-words min-w-0">{event.place}</span>
              </p>
            ) : null}
            <p className="c-s14 c-t2 flex items-start gap-2">
              <Users aria-hidden="true" className="w-4 h-4 mt-0.5 flex-shrink-0 c-t3" />
              <span className="min-w-0">{eventTaken(event, past)}</span>
            </p>
            {event.details !== '' ? <p className="c-s14 c-t2 whitespace-pre-wrap break-words mt-1">{event.details}</p> : null}
          </div>
        </div>
        {event.poster !== null ? (
          <img
            src={eventPosterUrl({ gymId, eventId: event.id, posterId: event.poster.id })}
            alt={`Poster for ${event.name}`}
            loading="lazy"
            className="c-ev-poster"
            style={event.cancelled ? { opacity: 0.5 } : undefined}
          />
        ) : null}
      </div>

      {box === null && (canChange || canRemovePoster || peopleCount > 0) ? (
        <div className="flex flex-wrap items-center gap-2 pt-4 border-t" style={{ borderColor: 'var(--line)' }}>
          {canChange ? (
            <button type="button" onClick={() => onEdit(event)} disabled={busy} className="c-btn c-btn-s c-btn-sm" aria-label={`Edit ${event.name}`}>
              <Pencil aria-hidden="true" className="w-4 h-4" />
              Edit
            </button>
          ) : null}
          {canChange && event.cancelled ? (
            <button type="button" onClick={() => onUncancel(event)} disabled={busy} className="c-btn c-btn-s c-btn-sm" aria-label={`Un-cancel ${event.name}`}>
              {busy ? 'Saving…' : 'Un-cancel'}
            </button>
          ) : null}
          {peopleCount > 0 ? (
            <button
              type="button"
              onClick={() => setShowPeople((v) => !v)}
              aria-expanded={showPeople}
              className="c-btn c-btn-s c-btn-sm"
              aria-label={`${showPeople ? 'Hide' : 'View'} who's coming to ${event.name}`}
            >
              {showPeople ? "Hide who's coming" : `View who's coming (${peopleCount.toLocaleString('en-GB')})`}
            </button>
          ) : null}
          {canChange && !event.cancelled ? (
            <button type="button" onClick={() => onAsk(event.id)} disabled={busy} className="c-btn c-btn-d c-btn-sm sm:ml-auto" aria-label={`Cancel ${event.name}`}>
              Cancel event
            </button>
          ) : null}
          {canRemovePoster ? (
            <button type="button" onClick={() => onAsk(event.id)} disabled={busy} className="c-btn c-btn-d c-btn-sm sm:ml-auto" aria-label={`Remove the poster from ${event.name}`}>
              Remove poster
            </button>
          ) : null}
        </div>
      ) : null}

      {box !== null ? (
        <div className="c-callout c-com-ask flex-col" role="group" aria-label={box.title} ref={intoView}>
          <p className="c-s15 c-w6 c-t1">{box.title}</p>
          {box.lines.map((line) => (
            <p key={line} className="c-s14 c-t1">
              {line}
            </p>
          ))}
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => (past ? onRemovePoster(event) : onCancel(event))} disabled={busy} className="c-btn c-btn-danger c-btn-sm">
              {busy ? 'Working…' : box.yes}
            </button>
            <button type="button" onClick={() => onAsk(null)} disabled={busy} className="c-btn c-btn-s c-btn-sm">
              {box.no}
            </button>
          </div>
        </div>
      ) : null}

      <SaidHere said={said} />

      {showPeople && peopleCount > 0 && box === null ? (
        <EventPeople gymId={gymId} event={event} canRemove={!past && !readOnly} onChanged={onPeopleChanged} />
      ) : null}
    </li>
  );
}

/** A list of events, the first few until View all. `said`: what the last press did, on one of them or at the
 *  place of one that has gone. */
function EventList({ events, said, cardProps, label }) {
  const [all, setAll] = useState(null);
  const where = saidPlace(said, events.map((e) => e.id));
  const shown = rowsShown(all, EVENTS_FIRST, where.at);
  const rows = events.slice(0, shown);
  const note = (key) => (
    <li key={key} className="list-none">
      <SaidHere said={said} />
    </li>
  );
  return (
    <>
      <ul className="flex flex-col gap-3">
        {rows.map((event, i) => [
          where.at === i ? note('said') : null,
          <EventCard key={event.id} event={event} said={where.inRow === event.id ? said : null} {...cardProps(event)} />,
        ])}
        {where.at !== -1 && where.at >= rows.length ? note('said-end') : null}
      </ul>
      <ViewAll
        all={all}
        onChange={setAll}
        count={events.length}
        first={EVENTS_FIRST}
        shown={shown}
        label={`View all ${events.length.toLocaleString('en-GB')} ${label}`}
        className="c-btn c-btn-s self-start"
      />
    </>
  );
}

export default function Events() {
  const { orgSlug } = useParams();
  const { loading: orgLoading, error: orgError, org, notFound, reload } = useConsoleOrg(orgSlug);
  const gymId = org?.id ?? null;
  const words = orgWords(org?.orgType);
  const readOnly = consoleIsReadOnly(org);

  // `readAt`: when the list was read, which is the moment "On now" is true of.
  const [state, setState] = useState({ loading: true, error: null, refused: false, list: null, readAt: 0 });
  /** The panel that is open: `{ id }`, the event's id or null for a new one; null when none is. */
  const [form, setForm] = useState(null);
  const [busy, setBusy] = useState(null);
  const [asking, setAsking] = useState(null);
  /** What the last press did, said where it was pressed: `{ list, id, index, inRow, text, bad }`, `list` 'top'
   *  (Add event), 'coming' or 'past'. */
  const [said, setSaid] = useState(null);
  const [showPast, setShowPast] = useState(false);

  const load = useCallback(() => {
    if (gymId === null) return Promise.resolve();
    return staffEventsService.list(gymId).then(
      (list) => setState({ loading: false, error: null, refused: false, list, readAt: Date.now() }),
      (err) =>
        setState((s) => ({
          loading: false,
          error: errorText(err, "We couldn't load your events."),
          refused: errorStatus(err) === 403,
          list: s.list,
          readAt: s.readAt,
        })),
    );
  }, [gymId]);

  useEffect(() => {
    load();
    // Read again when the tab or window is shown again: an event may have ended meanwhile.
    const shown = () => {
      if (document.visibilityState === 'visible') load();
    };
    document.addEventListener('visibilitychange', shown);
    return () => document.removeEventListener('visibilitychange', shown);
  }, [load]);

  /** Where one event is in its list now, for the sentence said at its place should it go. */
  const placeOf = (listName, id) => (state.list?.[listName] ?? []).findIndex((e) => e.id === id);

  const setCancelled = async (event, cancelled) => {
    const index = placeOf('coming', event.id);
    setBusy(event.id);
    setSaid(null);
    try {
      await staffEventsService.setCancelled(gymId, event.id, cancelled);
      setAsking(null);
      setSaid({ list: 'coming', id: event.id, index, inRow: true, text: cancelled ? EVENT_NOTES.cancelled(words) : EVENT_NOTES.uncancelled(words), bad: false });
      await load();
    } catch (err) {
      setAsking(null);
      setSaid({ list: 'coming', id: event.id, index, inRow: true, text: errorText(err, "We couldn't change that. Please try again."), bad: true });
      // Ended or changed somewhere else in the meantime: show what is true now.
      if (errorStatus(err) === 404 || errorStatus(err) === 409) await load();
    } finally {
      setBusy(null);
    }
  };

  const removePoster = async (event) => {
    const index = placeOf('past', event.id);
    setBusy(event.id);
    setSaid(null);
    try {
      await staffEventsService.change(gymId, event.id, { ...fieldsOf(draftOf(event), false), poster: null });
      setSaid({ list: 'past', id: event.id, index, inRow: true, text: EVENT_NOTES.posterRemoved, bad: false });
    } catch (err) {
      setSaid({ list: 'past', id: event.id, index, inRow: true, text: errorText(err, "We couldn't change that. Please try again."), bad: true });
    } finally {
      setAsking(null);
      await load();
      setBusy(null);
    }
  };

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

  const list = state.list;
  // An event that has gone from the coming list (it ended) takes its open panel with it.
  const editing = form !== null && form.id !== null && list !== null ? (list.coming.find((e) => e.id === form.id) ?? null) : null;
  const formOpen = form !== null && list !== null && (form.id === null || editing !== null);
  const open = (event) => {
    setSaid(null);
    setAsking(null);
    setForm({ id: event === null ? null : event.id });
  };
  const saidIn = (name) => (said !== null && said.list === name ? said : null);
  const cardProps = (past) => (event) => ({
    gymId,
    words,
    today: list.today,
    clockFormat: org.clockFormat,
    past,
    readAt: state.readAt,
    readOnly,
    busy: busy === event.id,
    asking: asking === event.id,
    onEdit: open,
    onAsk: (id) => {
      setSaid(null);
      setAsking(id);
    },
    onCancel: (e) => setCancelled(e, true),
    onUncancel: (e) => setCancelled(e, false),
    onRemovePoster: removePoster,
    onPeopleChanged: load,
  });

  return (
    <div className="c-page c-com">
      <header className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between min-w-0">
        <div className="flex flex-col gap-1.5 min-w-0">
          <h1 className="c-h1">Events</h1>
          <p className="c-sub">{`What's coming up at ${org.name}, shown to your ${words.people} in their app`}</p>
        </div>
        {!readOnly && !state.refused && list !== null ? (
          <button type="button" onClick={() => open(null)} className="c-btn c-btn-p self-start md:self-auto">
            <Plus aria-hidden="true" className="w-[18px] h-[18px]" />
            Add event
          </button>
        ) : null}
      </header>

      {readOnly && !state.refused ? (
        <section className="c-card p-5 md:p-6">
          <p className="c-s15 c-t2">{`${readOnlyNote(org?.orgType)} Your ${words.people} can't see these events until then.`}</p>
        </section>
      ) : null}

      {state.refused ? (
        <section className="c-card p-5 md:p-6">
          <p className="c-s15 c-t2">{state.error}</p>
        </section>
      ) : (
        <>
          <SaidHere said={saidIn('top')} />

          {state.loading ? <ConsoleLoading label="Loading your events…" newLook /> : null}
          {!state.loading && list === null ? <ConsoleFailed message={state.error} onRetry={load} newLook /> : null}

          {list !== null && list.coming.length === 0 && saidIn('coming') === null ? (
            <section className="c-card p-5 md:p-6">
              <EmptyPage page="events" words={`No events coming up. An event is a one-off, such as an open day or a workshop. Your ${words.people} see it in their app and say they are coming.`}>
                {readOnly ? null : (
                  <button type="button" onClick={() => open(null)} className="c-btn c-btn-p">
                    Add an event
                  </button>
                )}
              </EmptyPage>
            </section>
          ) : null}

          {list !== null && (list.coming.length > 0 || saidIn('coming') !== null) ? (
            <section className="flex flex-col gap-3" aria-label="Coming events">
              <h2 className="c-s15 c-w6 c-t1">{`Coming events (${list.coming.length})`}</h2>
              <EventList events={list.coming} said={saidIn('coming')} cardProps={cardProps(false)} label="coming events" />
            </section>
          ) : null}

          {list !== null && list.pastTotal > 0 ? (
            <section className="c-card flex flex-col" aria-label="Past events">
              <button
                type="button"
                onClick={() => setShowPast((v) => !v)}
                aria-expanded={showPast}
                className="flex items-center justify-between gap-3 w-full text-left px-4 md:px-5 min-h-[56px] c-s15 c-w6 c-t1"
              >
                <span className="min-w-0">{showPast ? 'Hide past events' : pastTitle(list)}</span>
                <ChevronDown aria-hidden="true" className="w-5 h-5 flex-shrink-0 c-t2" style={showPast ? { transform: 'rotate(180deg)' } : undefined} />
              </button>
              {showPast ? (
                <div className="flex flex-col gap-3 px-4 md:px-5 pb-4 md:pb-5">
                  <p className="c-s14 c-t2">{`Events that have ended. Your ${words.people} no longer see them, and they can't be changed.`}</p>
                  {list.pastTotal > list.past.length ? (
                    <p className="c-s14 c-t2">{`Showing the newest ${list.past.length.toLocaleString('en-GB')} of ${list.pastTotal.toLocaleString('en-GB')}. Older events can't be shown here yet.`}</p>
                  ) : null}
                  <EventList events={list.past} said={saidIn('past')} cardProps={cardProps(true)} label="past events" />
                </div>
              ) : null}
            </section>
          ) : null}
        </>
      )}

      {formOpen ? (
        <EventPanel
          key={form.id ?? 'new'}
          gymId={gymId}
          event={editing}
          today={list.today}
          clockFormat={org.clockFormat}
          words={words}
          onClose={() => setForm(null)}
          onSaved={(saved, added) => {
            setForm(null);
            if (added) setSaid({ list: 'top', id: null, index: -1, inRow: true, text: EVENT_NOTES.added(words), bad: false });
            else setSaid({ list: 'coming', id: saved.id, index: placeOf('coming', saved.id), inRow: true, text: EVENT_NOTES.saved(words), bad: false });
            load();
          }}
        />
      ) : null}
    </div>
  );
}
