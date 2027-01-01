import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { staffEventsService } from '../../api/eventsApi';
import { errorStatus, errorText } from '../../api/orgsApi';
import { peopleHeading, removeBox } from '../../pages/console/eventsView';
import SaidHere from '../../pages/console/SaidHere';
import { saidPlace } from '../../pages/console/saidPlace';
import { ConsoleLoading } from './ConsoleStates';
import { intoView } from './intoView';
import ViewAll from './ViewAll';

// WHO IS COMING TO AN EVENT, for staff (ROADMAP 19c-ii; spec Part 3 §15.4): the people
// with a place and the waitlist, first in line first, and Remove on each. Drawn inside
// the event's card on the console's Events page. From 1024 px the two lists sit side by
// side, each scrolling inside its own box (up to 1,000 each); one under the other, each
// shows its first few until View all.

/** How many people a list shows before View all, one under the other. */
const PEOPLE_FIRST = 8;

function PersonRow({ person, place, waiting, eventName, later, canRemove, busy, asking, box, said, onAsk, onRemove }) {
  const name = person.name ?? 'No name yet';
  return [
    <li key="row" className={`c-ev-row${later ? ' c-ev-later' : ''}`} data-testid="event-person">
      {/* Remove stays beside the name, however narrow the column: a long name wraps beside it. */}
      <span className="c-s14 c-t1 break-words min-w-0 flex-grow flex gap-2 py-1">
        {waiting ? <span className="c-t2 c-num">{place}</span> : null}
        <span className="min-w-0">{name}</span>
      </span>
      {canRemove && !asking ? (
        <button type="button" onClick={() => onAsk({ person, waiting, index: place - 1 })} disabled={busy} className="c-btn c-btn-d c-btn-sm flex-shrink-0" aria-label={`Remove ${name} from ${eventName}`}>
          Remove
        </button>
      ) : null}
    </li>,
    said !== null ? (
      <li key="said" className="list-none py-2" style={{ gridColumn: '1 / -1' }}>
        <SaidHere said={said} />
      </li>
    ) : null,
    // Asked under the person, across the whole list (two columns of people from 1,024 px), so its buttons stay
    // in sight inside the list's own box.
    asking && box !== null ? (
      <li key="ask" className="list-none py-2" style={{ gridColumn: '1 / -1' }}>
        <div className="c-callout c-com-ask flex-col w-full" role="group" aria-label={box.title} ref={intoView}>
          <p className="c-s15 c-w6 c-t1">{box.title}</p>
          {box.lines.map((line) => (
            <p key={line} className="c-s14 c-t1">
              {line}
            </p>
          ))}
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={onRemove} disabled={busy} className="c-btn c-btn-danger c-btn-sm">
              {busy ? 'Working…' : box.yes}
            </button>
            <button type="button" onClick={() => onAsk(null)} disabled={busy} className="c-btn c-btn-s c-btn-sm">
              {box.no}
            </button>
          </div>
        </div>
      </li>
    ) : null,
  ];
}

/** `canRemove`: the event has not ended and the console can be changed. `onChanged`: a
 *  person was removed, so the event's numbers have changed. */
export default function EventPeople({ gymId, event, canRemove, onChanged }) {
  const [state, setState] = useState({ loading: true, error: null, people: null });
  const [asking, setAsking] = useState(null);
  const [busy, setBusy] = useState(false);
  /** What the last Remove did, said at the place of the person: `{ list, id, index, inRow, text, bad }`. */
  const [said, setSaid] = useState(null);
  const [all, setAll] = useState({ coming: false, waiting: false });
  /** The question open as the names arrive: read again, they may have moved its person. */
  const askingNow = useRef(asking);
  useLayoutEffect(() => {
    askingNow.current = asking;
  }, [asking]);

  const load = useCallback(
    () =>
      staffEventsService.people(gymId, event.id).then(
        (people) => {
          setState({ loading: false, error: null, people });
          // A question asked about a person who has since moved list (a waitlisted person given a place keeps
          // its id) or left both is closed, and the page says why: its words and its Remove were for where they were.
          const asked = askingNow.current;
          if (asked === null) return;
          const id = asked.person.id;
          const was = asked.waiting ? 'waiting' : 'coming';
          const now = people.coming.some((p) => p.id === id) ? 'coming' : people.waiting.some((p) => p.id === id) ? 'waiting' : null;
          if (now === was) return;
          const name = asked.person.name ?? 'They';
          setAsking(null);
          setSaid(
            now === null
              ? { list: was, id, index: asked.index, inRow: false, text: `${name} is no longer on this list, so nothing was removed.`, bad: false }
              : { list: now, id, index: -1, inRow: true, text: `${name} moved from ${was === 'waiting' ? 'the waitlist to Coming' : 'Coming to the waitlist'}, so nothing was removed.`, bad: false },
          );
        },
        (err) => setState((s) => ({ loading: false, error: errorText(err, "We couldn't load who is coming."), people: s.people })),
      ),
    [gymId, event.id],
  );
  useEffect(() => {
    load();
    // The numbers on the card changed (somebody said they are coming): read the names again.
  }, [load, event.coming, event.waiting]);

  const remove = async ({ person, waiting }) => {
    const list = waiting ? 'waiting' : 'coming';
    const index = (state.people?.[list] ?? []).findIndex((p) => p.id === person.id);
    const name = person.name ?? 'They';
    setBusy(true);
    setSaid(null);
    try {
      const people = await staffEventsService.removePerson(gymId, event.id, person.id);
      setState({ loading: false, error: null, people });
      setSaid({ list, id: person.id, index, inRow: false, text: waiting ? `${name} left the waitlist.` : `${name} is no longer coming.`, bad: false });
      onChanged();
    } catch (err) {
      setSaid({ list, id: person.id, index, inRow: true, text: errorText(err, "We couldn't remove them. Please try again."), bad: true });
      // Gone or ended somewhere else in the meantime: show what is true now.
      if (errorStatus(err) === 404 || errorStatus(err) === 409) {
        await load();
        onChanged();
      }
    } finally {
      setAsking(null);
      setBusy(false);
    }
  };

  const { people } = state;
  // Asked only while its person is still where it was asked: never drawn, or acted on, in another list.
  const stillThere = asking !== null && people !== null && people[asking.waiting ? 'waiting' : 'coming'].some((p) => p.id === asking.person.id);
  const box = stillThere ? removeBox(asking.person, asking.waiting, event, people) : null;
  const lists =
    people === null
      ? []
      : [
          { key: 'coming', title: peopleHeading('coming', people), rows: people.coming, total: people.comingTotal },
          { key: 'waiting', title: peopleHeading('waiting', people), rows: people.waiting, total: people.waitingTotal },
        ].filter((list) => list.total > 0 || (said !== null && said.list === list.key));

  return (
    <div className={`c-ev-people${lists.length === 2 ? ' c-ev-people-two' : ''}`} data-testid="event-people">
      {state.loading && people === null ? <ConsoleLoading label="Loading who is coming…" newLook /> : null}
      {state.error !== null ? (
        <p className="c-s14" role="alert" style={{ color: 'var(--bad)' }}>
          {state.error}
        </p>
      ) : null}
      {people !== null && lists.length === 0 ? <p className="c-s14 c-t2">{`Nobody has said they're coming yet.`}</p> : null}
      {lists.map((list) => {
        const where = saidPlace(said !== null && said.list === list.key ? said : null, list.rows.map((p) => p.id));
        const open = all[list.key];
        return (
          <section key={list.key} className="flex flex-col gap-2 min-w-0" aria-label={list.title}>
            <h4 className="c-s14 c-w6 c-t1">{list.title}</h4>
            {list.total > list.rows.length ? (
              <p className="c-s14 c-t2">{`Showing ${list.rows.length.toLocaleString('en-GB')} of ${list.total.toLocaleString('en-GB')}. The others can't be listed here yet.`}</p>
            ) : null}
            <ul className={`c-ev-rows${list.key === 'coming' ? ' c-ev-rows-coming' : ''}${list.rows.length > PEOPLE_FIRST ? ' c-ev-many' : ''}`}>
              {list.rows.map((person, i) => [
                where.at === i ? (
                  <li key="said" className="list-none py-2" style={{ gridColumn: '1 / -1' }}>
                    <SaidHere said={said} />
                  </li>
                ) : null,
                <PersonRow
                  key={person.id}
                  person={person}
                  place={i + 1}
                  waiting={list.key === 'waiting'}
                  eventName={event.name}
                  later={i >= PEOPLE_FIRST && !open}
                  canRemove={canRemove && (box === null || asking.person.id === person.id)}
                  busy={busy}
                  asking={asking !== null && asking.person.id === person.id}
                  box={box}
                  said={where.inRow === person.id ? said : null}
                  onAsk={(next) => {
                    setSaid(null);
                    setAsking(next);
                  }}
                  onRemove={() => (stillThere ? remove(asking) : undefined)}
                />,
              ])}
              {where.at !== -1 && where.at >= list.rows.length ? (
                <li key="said-end" className="list-none py-2" style={{ gridColumn: '1 / -1' }}>
                  <SaidHere said={said} />
                </li>
              ) : null}
            </ul>
            <ViewAll
              all={open}
              onChange={(next) => setAll((was) => ({ ...was, [list.key]: next }))}
              count={list.rows.length}
              first={PEOPLE_FIRST}
              label={`View all ${list.rows.length.toLocaleString('en-GB')}`}
              className="c-btn c-btn-link c-ev-all c-touch self-start"
            />
          </section>
        );
      })}
    </div>
  );
}
