import { useEffect, useRef, useState } from 'react';
import { staffHoursService } from '../../api/staffHoursApi';
import ClassBookingsList from '../../components/console/ClassBookingsList';
import { SidePanel } from '../../components/console/ConsoleBoxes';
import { ConsoleFailed, ConsoleLoading } from '../../components/console/ConsoleStates';
import { intoView } from '../../components/console/intoView';
import { spanWords } from './staffHoursView';
import { Said, SessionMarks } from './StaffWorkLists';
import { EndsQuestion, TaughtBox } from './TaughtBox';
import { useAnswer } from './useAnswer';
import { useCorrection } from './useCorrection';
import { REVIEW_GROUPS, SETTLED_ELSEWHERE, attendanceDone, classFacts, classWhen, groupCards, groupOfClass, hoursFacts, partWords, sessionWhen, sessionWho } from './staffWorkView';

// THE ITEMS TO REVIEW (ROADMAP 32b-i; spec Part 3 §19): everything of these days that is not counted yet, or may be counted
// wrongly, in one list, each with who, which class, when, what is wrong and the buttons that put it right. One that is dealt
// with stays in its place and says what was done until the list is closed, so no button moves under a finger.

function Group({ group, children }) {
  return (
    <section className="flex flex-col gap-3" aria-label={group.title} data-testid={`review-${group.key}`}>
      <div className="flex flex-col gap-0.5">
        <h3 className="c-h3 c-work-group">{group.title}</h3>
        <p className="c-s14 c-t2 m-0">{group.why}</p>
      </div>
      {children}
    </section>
  );
}

const Card = ({ title, lines, children, testId }) => (
  <article className="c-work-card" data-testid={testId}>
    <div className="flex flex-col gap-0.5 min-w-0">
      <h4 className="c-s15 c-w6 c-t1 m-0 c-work-name">{title}</h4>
      {lines.map((line) => (
        <p key={line} className="c-s14 c-t2 m-0">
          {line}
        </p>
      ))}
    </div>
    {children}
  </article>
);

const titled = (key) => REVIEW_GROUPS.find((g) => g.key === key);
const NOT_HELD = { key: 'not_held', title: 'Classes that did not take place', why: 'Not counted for anyone. Their bookings stay cancelled if you put one back.' };

export function ReviewPanel({ gymId, businessName, query, queryKey, clockFormat, turn, readOnly, onChanged, onPerson, onEverybodysHours, onClose }) {
  const { data, error, loading, again } = useAnswer(`${gymId}|review|${queryKey}`, () => staffHoursService.review(gymId, query), "We couldn't load the items to review.");
  const seen = useRef(turn);
  useEffect(() => {
    if (seen.current === turn) return;
    seen.current = turn;
    again();
  }, [turn, again]);
  // What was dealt with since the list was opened: `group:id` to the item and what was done.
  const [done, setDone] = useState(() => new Map());
  const [taught, setTaught] = useState(null);
  /** The class whose attendance is being marked, as it was when it was opened, and what the marks came to. */
  const [marking, setMarking] = useState(null);
  const settle = (group, pairs) =>
    setDone((was) => {
      const next = new Map(was);
      for (const [c, text] of pairs) next.set(`${group}:${c.id}`, { c, text });
      return next;
    });
  const changed = () => {
    again();
    onChanged();
  };
  const fix = useCorrection({
    gymId,
    clockFormat,
    onStale: changed,
    onDone: (text, c, rest, group) => {
      settle(group, [[c, text]]);
      changed();
    },
  });
  const off = readOnly || fix.busy;
  const may = data !== null && data.canCorrect;

  const act = (group, c, by, label, tone = 's') => (
    <button type="button" className={`c-btn c-btn-${tone} c-btn-sm`} disabled={off} onClick={() => void fix.send(c, { by }, { group })} aria-label={`${label}: ${c.name}, ${classWhen(c, clockFormat)}`}>
      {label}
    </button>
  );
  const refusal = (group, c) =>
    fix.refused !== null && fix.refused.id === c.id && fix.refused.group === group && (group === 'not_held' || isIn(group, c.id)) ? (
      <p ref={intoView} className="c-s14 m-0" role="alert" style={{ color: 'var(--bad)' }}>
        {fix.refused.text}
      </p>
    ) : null;

  const classCard = (group, { c, text }) => {
    const open = marking !== null && marking.c.id === c.id && group === 'attendance';
    return (
      <Card key={`${group}:${c.id}`} title={c.name} lines={classFacts(c, clockFormat, businessName)} testId="review-class">
        {open ? (
          <>
            <ClassBookingsList gymId={gymId} sessionId={c.id} onMarked={(list) => setMarking({ c, text: attendanceDone(list) })} />
            <div className="c-work-acts">
              <button
                type="button"
                className="c-btn c-btn-p c-btn-sm"
                onClick={() => {
                  if (marking.text !== null) settle('attendance', [[c, marking.text]]);
                  setMarking(null);
                  changed();
                }}
              >
                Done
              </button>
            </div>
          </>
        ) : text !== null ? (
          <div className="c-work-acts">
            <Said text={text} />
          </div>
        ) : may ? (
          <div className="c-work-acts">
            {group === 'no_coach' ? (
              <>
                <button type="button" className="c-btn c-btn-soft c-btn-sm" disabled={off} onClick={() => setTaught(c)} aria-label={`Choose who taught it: ${c.name}, ${classWhen(c, clockFormat)}`}>
                  Choose who taught it
                </button>
                {act(group, c, 'not_held', 'It did not take place')}
              </>
            ) : null}
            {group === 'closed_day' ? (
              <>
                {act(group, c, 'held', 'It took place', 'soft')}
                {act(group, c, 'not_held', 'It did not take place')}
              </>
            ) : null}
            {group === 'attendance' ? (
              <>
                <button type="button" className="c-btn c-btn-soft c-btn-sm" disabled={off || marking !== null} onClick={() => setMarking({ c, text: null })} aria-label={`Mark attendance: ${c.name}, ${classWhen(c, clockFormat)}`}>
                  Mark attendance
                </button>
                {act(group, c, 'unmarked', 'Leave unmarked')}
              </>
            ) : null}
            {group === 'not_held' ? act(group, c, 'held', 'It took place') : null}
          </div>
        ) : null}
        {refusal(group, c)}
      </Card>
    );
  };

  const sessions = data === null ? [] : sessionCards(data.sessions, done);
  const isIn = (group, id) => data !== null && data.classes.some((c) => c.id === id && groupOfClass(c) === group);
  // Held on to while it is used: the class being marked, and one that somebody else settled before this press.
  const held = new Map(done);
  if (marking !== null && !isIn('attendance', marking.c.id)) held.set(`attendance:${marking.c.id}`, { c: marking.c, text: null });
  const { refused } = fix;
  if (refused !== null && refused.group !== 'not_held' && !loading && !isIn(refused.group, refused.id)) held.set(`${refused.group}:${refused.id}`, { c: refused.c, text: SETTLED_ELSEWHERE });
  const groups = data === null ? [] : ['no_coach', 'closed_day', 'attendance'].map((key) => ({ group: titled(key), cards: groupCards(key, data.classes, held) })).filter((g) => g.cards.length > 0);
  const notHeld = data === null ? [] : data.notHeld.map((c) => ({ c, text: done.get(`not_held:${c.id}`)?.text ?? null }));
  const putBack = [...done].filter(([key, was]) => key.startsWith('not_held:') && !notHeld.some((card) => card.c.id === was.c.id)).map(([, was]) => was);
  const last = [...notHeld, ...putBack];
  const nothing = data !== null && groups.length === 0 && sessions.length === 0 && data.people.length === 0;
  const part = data === null ? [] : [[data.classes.length, data.classesTotal, 'classes'], [data.sessions.length, data.sessionsTotal, 'sessions']].map(([shown, total]) => partWords(shown, total)).filter((w) => w !== null);
  return (
    <>
      <SidePanel title="Items to review" sub={data === null ? null : spanWords(data.from, data.to)} onClose={onClose} saveLabel={null} cancelLabel="Close" testId="review-panel">
        {error !== null ? <ConsoleFailed message={error} onRetry={again} newLook /> : null}
        {loading ? <ConsoleLoading label="Loading the items to review…" newLook /> : null}
        {nothing ? <p className="c-s15 c-t2 m-0">Nothing to review on these dates.</p> : null}
        {data !== null && !may && groups.length + sessions.length > 0 ? <p className="c-s14 c-t2 m-0">The owner, or staff who manage the timetable, can correct these classes and sessions.</p> : null}
        {part.map((words) => (
          <p key={words} className="c-s14 c-t2 m-0">
            {words}
          </p>
        ))}
        {groups.map(({ group, cards }) => (
          <Group key={group.key} group={group}>
            {cards.map((card) => classCard(group.key, card))}
          </Group>
        ))}
        {sessions.length > 0 ? (
          <Group group={titled('sessions')}>
            {sessions.map(({ s, text }) => {
              const who = sessionWho(s, may);
              return (
                <Card key={s.id} title={`${who} with ${s.trainer?.name ?? 'a trainer who has left'}`} lines={[sessionWhen(s, clockFormat)]} testId="review-session">
                  {text !== null ? <Said text={text} /> : null}
                  <SessionMarks
                    gymId={gymId}
                    s={s}
                    name={who}
                    currency={data.currency}
                    readOnly={readOnly}
                    onStale={changed}
                    onMarked={(status) => {
                      const now = { ...s, status };
                      setDone((was) => new Map(was).set(`sessions:${s.id}`, { s: now, text: status === 'attended' ? 'Marked Attended.' : 'Marked No-show.' }));
                      changed();
                    }}
                  />
                </Card>
              );
            })}
          </Group>
        ) : null}
        {data !== null && data.people.length > 0 ? (
          <Group group={titled('hours')}>
            {data.people.filter((p) => p.waiting.entries > 0).length > 1 ? (
              <button type="button" className="c-btn c-btn-s c-btn-sm self-start" onClick={onEverybodysHours}>
                Approve everybody&apos;s hours together
              </button>
            ) : null}
            {data.people.map((person) => {
              const facts = hoursFacts(person);
              return (
                <Card key={person.userId} title={person.name} lines={facts.lines} testId="review-person">
                  <div className="c-work-acts">
                    <button type="button" className="c-btn c-btn-s c-btn-sm" onClick={() => onPerson(person.userId)} aria-label={`${facts.button}: ${person.name}`}>
                      {facts.button}
                    </button>
                  </div>
                </Card>
              );
            })}
          </Group>
        ) : null}
        {last.length > 0 ? <Group group={NOT_HELD}>{last.map((card) => classCard('not_held', card))}</Group> : null}
      </SidePanel>
      {taught !== null ? (
        <TaughtBox
          gymId={gymId}
          c={data?.classes.find((c) => c.id === taught.id) ?? taught}
          gone={data !== null && !data.classes.some((c) => c.id === taught.id)}
          classes={data?.classes ?? []}
          teachers={data?.teachers ?? []}
          clockFormat={clockFormat}
          onClose={() => setTaught(null)}
          onStale={changed}
          onSaved={(text, c, rest) => {
            settle('no_coach', [[c, text], ...rest]);
            setTaught(null);
            changed();
          }}
        />
      ) : null}
      <EndsQuestion gymId={gymId} fix={fix} clockFormat={clockFormat} />
    </>
  );
}

/** The sessions to mark with the ones marked since the list was opened, oldest first. */
function sessionCards(list, done) {
  const cards = list.map((s) => done.get(`sessions:${s.id}`) ?? { s, text: null });
  const ids = new Set(list.map((s) => s.id));
  for (const [key, was] of done) if (key.startsWith('sessions:') && !ids.has(was.s.id)) cards.push(was);
  return cards.sort((a, b) => (a.s.startsAt < b.s.startsAt || (a.s.startsAt === b.s.startsAt && a.s.id < b.s.id) ? -1 : 1));
}
