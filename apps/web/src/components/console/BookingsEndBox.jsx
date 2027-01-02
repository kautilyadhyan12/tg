import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { orgService, errorText } from '../../api/orgsApi';
import { AskSheet } from './ConsoleBoxes';
import {
  ENDING_NOT_TOLD,
  endingChangeLine,
  endingConfirmLabel,
  endingKeptLine,
  endingMore,
  endingPersonLine,
  endingTitle,
  endingTotal,
} from '../../pages/console/bookingsEndView';

// WHO IS BOOKED, BEFORE A CLASS GOES (ROADMAP 17c-ii-a; CLAUDE.md §4's screen rule): the
// box that asks before a change ends people's bookings. It names who changes (the first
// few, "and N more", View all a hundred at a time in its own frame), what happens to them,
// and who does not change. In the middle, over the page and over a panel it was asked from
// (V8; the boards `ClassSessionEdit`, `ClassSlotEdit`): from the bottom on a phone.
//
// `ending` is the server's answer (409 `class_has_bookings`); `scope` is what View all
// asks for: `{ by: 'session' | 'slot' | 'class', id, from? }`. `kind` is the change:
// 'cancel' (one class), 'slot' (a time slot cancelled), 'class' (archived), 'move' or 'not_held' (a class that is over
// and did not take place, 32b-i).
// `sub`: which class or time slot, under the box's title.

const TITLES = {
  cancel: 'Cancel this class?',
  slot: 'Cancel this time slot?',
  class: 'Archive this class?',
  move: 'Move this time slot?',
  not_held: 'This class did not take place?',
};

export default function BookingsEndBox({ gymId, ending, scope, kind, clockFormat, sub = null, busy = false, cancelLabel = 'Keep it', onConfirm, onCancel }) {
  // The whole list once View all is pressed: the pages read so far, and the next cursor.
  const [all, setAll] = useState(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(null);

  // A list read for an earlier answer is not this one's: the server asked again.
  const total = endingTotal(ending);
  const whole = all !== null && all.total === total ? all : null;
  const list = whole === null ? ending.people : whole.people;
  const more = endingMore(ending, list.length);
  const canLoad = whole === null ? more > 0 : whole.next !== null;

  const loadMore = async () => {
    setLoading(true);
    setFailed(null);
    try {
      const res = await orgService.getEndingBookings(gymId, { ...scope, after: whole === null ? undefined : whole.next });
      const page = Array.isArray(res.data?.people) ? res.data.people : [];
      setAll({ total, people: whole === null ? page : [...whole.people, ...page], next: res.data?.next ?? null });
    } catch (err) {
      setFailed(errorText(err, "We couldn't load the list."));
    } finally {
      setLoading(false);
    }
  };

  return (
    <AskSheet
      title={TITLES[kind] ?? 'Bookings that will end'}
      sub={sub}
      testId="bookings-end"
      onClose={onCancel}
      busy={busy}
      outsideCloses={false}
      footer={
        <>
          <button type="button" onClick={onConfirm} disabled={busy} className="c-btn c-btn-danger">
            {busy ? <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> : null}
            {endingConfirmLabel(kind, ending)}
          </button>
          <button type="button" onClick={onCancel} disabled={busy} className="c-btn c-btn-s" data-autofocus>
            {cancelLabel}
          </button>
        </>
      }
    >
      <div role="group" aria-label="Bookings that will end" className="flex flex-col gap-3">
      <p className="c-s15 c-w6 c-t1">{endingTitle(ending)}</p>
      <p className="c-s14 c-t2">{endingChangeLine(ending)}</p>
      <ul
        data-testid="ending-people"
        className="flex flex-col gap-2"
        style={whole === null ? undefined : { maxHeight: 260, overflowY: 'auto', paddingRight: 4 }}
      >
        {list.map((person) => {
          const line = endingPersonLine(person, clockFormat);
          return (
            <li key={person.id} className="min-w-0">
              <div className="c-s15 c-t1 c-ell">{line.name}</div>
              <div className="c-s14 c-t2 c-ell">{line.detail}</div>
            </li>
          );
        })}
      </ul>
      {canLoad ? (
        <p className="c-s14 c-t2">
          {more > 0 ? `and ${more.toLocaleString('en')} more · ` : null}
          <button type="button" onClick={() => void loadMore()} disabled={loading} className="c-btn-link c-touch c-w6">
            {loading ? 'Loading…' : whole === null ? 'View all' : 'Show more'}
          </button>
        </p>
      ) : null}
      {failed === null ? null : (
        <p className="c-s14 c-w5" style={{ color: 'var(--bad)' }}>
          {failed}
        </p>
      )}
      <p className="c-s14 c-t2">{endingKeptLine(kind, scope?.from)}</p>
      <p className="c-s14 c-w5" style={{ color: 'var(--warn)' }}>
        {ENDING_NOT_TOLD}
      </p>
      </div>
    </AskSheet>
  );
}
