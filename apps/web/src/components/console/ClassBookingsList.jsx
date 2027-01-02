import { useEffect, useState } from 'react';
import { errorText, orgService } from '../../api/orgsApi';
import { intoView } from './intoView';
import {
  MARK_FAILED,
  MARK_HELP,
  MARK_HELP_ONLINE,
  REMOVE_FAILED,
  NOBODY_BOOKED,
  bookedHeading,
  bookingRow,
  lateHeading,
  listRefusal,
  markRow,
  removeAsk,
  waitlistHeading,
} from '../../pages/console/classBookingsListView';

// WHO IS BOOKED ON ONE CLASS (spec Part 3 §13.6; ROADMAP 17c-iii), under the class the
// Calendar opened: who holds a place, the waitlist in its order, and the late cancels.
// `version` changes when the class was saved, so the list is read again. A name the
// server sent a record for opens that person's page (`onOpen`), where staff cancel a
// booking's membership or see what else they hold. Once the class has started each
// place says attended or no-show, with a button to mark or change it (17f). `onMarked(list)`:
// told of each mark saved here, with the list as it now is.

function People({ heading, help = null, rows, numbered = false, onOpen, list = null, currency = null, marks = false, onMark, busy = false, failed = null, asking = null, onAsk, onRemove }) {
  return (
    <div className="flex flex-col gap-1.5 min-w-0">
      <div className="c-s14 c-w6 c-t1 pb-1.5" style={{ borderBottom: '1px solid var(--line)' }}>{heading}</div>
      {help === null ? null : <p className="c-s14 c-t2 m-0">{help}</p>}
      <ol className="m-0 p-0 list-none flex flex-col gap-1.5">
        {rows.map((booking, index) => {
          const row = bookingRow(booking, list?.currency ?? currency);
          const mark = marks ? markRow(booking, list) : null;
          const remove = list === null ? null : removeAsk(booking, list);
          const asked = remove !== null && asking === booking.bookingId;
          return (
            <li key={booking.bookingId} className="min-w-0 flex flex-col gap-1" data-testid="class-booking">
              <div className="min-w-0 flex flex-col gap-1.5 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
                <div className="min-w-0 flex items-baseline gap-2">
                  {numbered ? <span className="c-s14 c-t3 c-num">{index + 1}.</span> : null}
                  <span className="min-w-0">
                    {typeof booking.entryId === 'string' && onOpen !== undefined ? (
                      <button
                        type="button"
                        onClick={() => onOpen(booking.entryId)}
                        aria-label={`Open ${row.name}`}
                        className="c-btn-link c-touch c-s15 c-w6 text-left max-w-full"
                        style={{ overflowWrap: 'anywhere' }}
                      >
                        {row.name}
                      </button>
                    ) : (
                      <span className="c-s15 c-t1 block c-ell">{row.name}</span>
                    )}
                    {row.detail === '' ? null : (
                      <span className="c-s14 c-t2 block" style={{ overflowWrap: 'anywhere' }}>
                        {row.detail}
                      </span>
                    )}
                  </span>
                </div>
                {mark === null ? (
                  remove === null || asked ? null : (
                    <button
                      type="button"
                      onClick={() => onAsk(booking.bookingId)}
                      disabled={busy}
                      aria-label={remove.button.aria}
                      className="c-btn c-btn-sm c-btn-d self-start flex-shrink-0"
                      data-testid="class-remove"
                    >
                      {remove.button.label}
                    </button>
                  )
                ) : (
                  <div className="flex flex-wrap items-center gap-2" role="group" aria-label={`Did ${row.name} come?`} data-testid="class-mark">
                    {mark.tag !== null ? <span className={`c-tag c-tag-${mark.tag.tone}`}>{mark.tag.label}</span> : <span className="c-s14 c-w5 c-t2">{mark.note}</span>}
                    {mark.actions.map((action) => (
                      <button
                        key={action.status}
                        type="button"
                        onClick={() => onMark(booking, action.status)}
                        disabled={busy}
                        aria-label={action.aria}
                        className="c-btn c-btn-sm c-btn-s"
                      >
                        {action.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              {mark !== null && mark.tag !== null && mark.note !== '' ? <span className="c-s14 c-t2">{mark.note}</span> : null}
              {mark === null || remove === null || asked ? null : (
                <div>
                  <button
                    type="button"
                    onClick={() => onAsk(booking.bookingId)}
                    disabled={busy}
                    aria-label={remove.button.aria}
                    className="c-btn c-btn-sm c-btn-d"
                    data-testid="class-remove"
                  >
                    {remove.button.label}
                  </button>
                </div>
              )}
              {asked ? (
                <div
                  role="group"
                  aria-label={remove.title}
                  data-testid="class-remove-ask"
                  className="c-cls-ask flex flex-col gap-2 rounded-xl p-3"
                  ref={intoView}
                  style={{ background: 'var(--raise)' }}
                >
                  <p className="c-s15 c-w6 c-t1 m-0">{remove.title}</p>
                  <ul className="m-0 pl-4 flex flex-col gap-1">
                    {remove.lines.map((line) => (
                      <li key={line} className="c-s14 c-t2">
                        {line}
                      </li>
                    ))}
                  </ul>
                  <div className="flex flex-wrap items-center gap-2">
                    <button type="button" onClick={() => onRemove(booking)} disabled={busy} className="c-btn c-btn-sm c-btn-danger">
                      {remove.yes}
                    </button>
                    <button type="button" onClick={() => onAsk(null)} disabled={busy} className="c-btn c-btn-sm c-btn-s">
                      {remove.no}
                    </button>
                  </div>
                </div>
              ) : null}
              {failed !== null && failed.id === booking.bookingId ? (
                <p className="c-s14 c-w5 m-0" role="alert" style={{ color: 'var(--bad)' }}>
                  {failed.message}
                </p>
              ) : null}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

export default function ClassBookingsList({ gymId, sessionId, version = 0, onOpen, onMarked = undefined }) {
  /** The answer, and the class and version it is of: never drawn under another. */
  const [read, setRead] = useState(null);
  /** Raised after a mark the server refused, so the list is read as it now is. */
  const [again, setAgain] = useState(0);
  const [busy, setBusy] = useState(false);
  const [markFailed, setMarkFailed] = useState(null);
  /** The booking whose "Remove from class" box is open: nothing is removed until its Yes. */
  const [asking, setAsking] = useState(null);
  const key = `${sessionId}:${String(version)}`;

  useEffect(() => {
    let live = true;
    orgService.getClassBookings(gymId, sessionId).then(
      (res) => {
        if (live) setRead({ key, list: res.data, failed: null });
      },
      (err) => {
        if (live) setRead({ key, list: null, failed: listRefusal(err) });
      },
    );
    return () => {
      live = false;
    };
  }, [gymId, sessionId, key, again]);

  const onMark = async (booking, status) => {
    setBusy(true);
    setMarkFailed(null);
    try {
      const res = await orgService.markClassBooking(gymId, sessionId, booking.bookingId, status);
      setRead((now) => (now !== null && now.key === key ? { key, list: res.data, failed: null } : now));
      onMarked?.(res.data);
    } catch (err) {
      // Refused (the class was cancelled meanwhile, say): the server's sentence, and the list as it now is.
      setMarkFailed({ id: booking.bookingId, message: errorText(err, MARK_FAILED) });
      setAgain((n) => n + 1);
    } finally {
      setBusy(false);
    }
  };

  const onRemove = async (booking) => {
    setBusy(true);
    setMarkFailed(null);
    try {
      const res = await orgService.removeClassBooking(gymId, sessionId, booking.bookingId);
      setRead((now) => (now !== null && now.key === key ? { key, list: res.data, failed: null } : now));
      setAsking(null);
    } catch (err) {
      // Refused (the class started meanwhile, say): the server's sentence, and the list as it now is.
      setMarkFailed({ id: booking.bookingId, message: errorText(err, REMOVE_FAILED) });
      setAsking(null);
      setAgain((n) => n + 1);
    } finally {
      setBusy(false);
    }
  };

  const shown = read !== null && read.key === key ? read : null;
  if (shown === null) return <p className="c-s14 c-t3 m-0">Loading who is booked…</p>;
  if (shown.failed !== null) {
    return (
      <p className="c-s14 c-t2 m-0" data-testid="class-bookings-refused">
        {shown.failed}
      </p>
    );
  }
  const { list } = shown;
  const empty = list.booked.length === 0 && list.waitlisted.length === 0 && list.lateCancelledTotal === 0;
  return (
    <div
      role="group"
      aria-label="Who is booked"
      data-testid="class-bookings"
      className="flex flex-col gap-4"
    >
      {/* In the class's panel from the right, which scrolls as one page: the list is as long as the class. */}
      <h3 className="c-h3 m-0">Who is booked</h3>
      {empty ? <p className="c-s14 c-t2 m-0">{NOBODY_BOOKED}</p> : null}
      {empty ? null : (
        <People
          heading={bookedHeading(list)}
          help={list.canMark === true && list.booked.length > 0 ? (list.online === true ? MARK_HELP_ONLINE : MARK_HELP) : null}
          rows={list.booked}
          onOpen={onOpen}
          list={list}
          marks
          onMark={onMark}
          busy={busy}
          failed={markFailed}
          asking={asking}
          onAsk={setAsking}
          onRemove={onRemove}
        />
      )}
      {list.waitlisted.length > 0 ? (
        <People
          heading={waitlistHeading(list)}
          rows={list.waitlisted}
          numbered
          onOpen={onOpen}
          list={list}
          busy={busy}
          failed={markFailed}
          asking={asking}
          onAsk={setAsking}
          onRemove={onRemove}
        />
      ) : null}
      {list.lateCancelledTotal > 0 ? <People heading={lateHeading(list)} rows={list.lateCancelled} onOpen={onOpen} currency={list.currency ?? null} /> : null}
    </div>
  );
}
