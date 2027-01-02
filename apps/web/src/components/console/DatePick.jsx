import { useEffect, useRef, useState } from 'react';
import { Calendar, ChevronLeft, ChevronRight } from 'lucide-react';
import { closureDateLabel } from '../../pages/console/hoursView';
import PickList from './PickList';
import { dayAllowed, monthGrid, monthOf, monthTitle, openingMonth, shiftMonth, withYear, yearsToPick } from './datePickView';
import { bringInSight, keepWidth, useFloating } from './floating';

// A date, picked from a month calendar in the console's colours and never
// typed (Kd, 17b-ii-b-ii-b's click-through). The button's value is the picked
// `YYYY-MM-DD`, or '' for none. The calendar opens in place, under the button,
// so a card that clips its edges never cuts it off.

/** Seven full-size days across: `.c-dp-cal`. */
const CALENDAR_PX = 358;
const WEEKDAY_HEADS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];

// `yearSelect` adds a list of years, those between `min` and `max` where both are given, for a date many
// years back such as a date of birth; with it, an empty calendar opens on today's
// month rather than on the earliest allowed one. `floating` opens the calendar over the page instead of pushing what is
// under it down, for a picker in a row of buttons. `button`: the words of a plain button that opens the
// calendar ("View another day"), in place of the field showing the day picked; it floats. `opensOn`: the day whose month
// an empty calendar opens on, where that is not today's (the week on the screen). `startOpen`: drawn with its calendar open,
// for a list whose choice is to pick a day.
export default function DatePick({ label, value, min, max, today, opensOn = today, onChange, disabled, emptyText, onClear, yearSelect, floating = false, button = null, startOpen = false, testId }) {
  const [open, setOpen] = useState(startOpen);
  const [month, setMonth] = useState(() => openingMonth(value, yearSelect ? '' : min, opensOn, max));
  const wrap = useRef(null);
  const field = useRef(null);
  const sheet = useRef(null);
  const floats = floating || button !== null;
  useFloating(open);
  /** Shut from inside it: the keys go back to the date, as the browser's own date box keeps them. */
  const leave = () => {
    setOpen(false);
    field.current?.focus();
  };

  useEffect(() => {
    if (!open) return undefined;
    const away = (e) => {
      if (wrap.current !== null && !wrap.current.contains(e.target)) setOpen(false);
    };
    const escape = (e) => {
      if (e.key !== 'Escape') return;
      const inside = sheet.current?.contains(document.activeElement);
      setOpen(false);
      if (inside) field.current?.focus();
    };
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('mousedown', away);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);

  // The whole month comes into sight as it opens, also inside a box that scrolls on its own (a join code's Limits, a
  // panel), clear of a panel's foot, a form's Save bar and a phone's tabs: on 27 December the days left to pick are its last row.
  useEffect(() => {
    if (!open || sheet.current === null) return;
    if (wrap.current !== null) keepWidth(sheet.current, wrap.current, CALENDAR_PX, floats ? 'left' : 'marginLeft');
    bringInSight(sheet.current);
  }, [open, floats]);

  const show = () => {
    if (disabled) return;
    setMonth(openingMonth(value, yearSelect ? '' : min, opensOn, max));
    setOpen(!open);
  };
  const canBack = !min || shiftMonth(month, -1) >= monthOf(min);
  const canForward = !max || shiftMonth(month, 1) <= monthOf(max);
  const text = value ? closureDateLabel(value) : (emptyText ?? 'Pick a date');

  return (
    <div ref={wrap} className={floats ? 'relative' : undefined}>
      {button !== null ? (
        <button ref={field} type="button" aria-haspopup="dialog" aria-expanded={open} onClick={show} disabled={disabled} className="c-btn c-btn-s" data-testid={testId}>
          <Calendar aria-hidden="true" className="w-4 h-4" />
          {button}
        </button>
      ) : (
        <button
          ref={field}
          type="button"
          aria-label={label}
          aria-haspopup="dialog"
          aria-expanded={open}
          value={value ?? ''}
          onClick={show}
          disabled={disabled}
          className={`c-sel text-left ${value ? 'c-t1' : 'c-t3'}`}
          data-testid={testId}
        >
          <span>{text}</span>
          <Calendar aria-hidden="true" className="w-4 h-4 flex-shrink-0" style={{ color: 'var(--link)' }} />
        </button>
      )}

      {open ? (
        <div
          ref={sheet}
          role="dialog"
          aria-label={`${label}: pick a date`}
          className={`c-sheet c-dp-cal mt-2 rounded-xl p-3 ${floats ? 'absolute z-30 left-0 max-w-[calc(100vw-32px)]' : 'relative max-w-full'}`}
          style={{ border: '1px solid var(--raise-line)' }}
        >
          <div className="flex items-center justify-between mb-2">
            <button
              type="button"
              aria-label="Previous month"
              onClick={() => setMonth(shiftMonth(month, -1))}
              disabled={!canBack}
              className="c-icon-btn c-dp-nav"
              style={{ color: 'var(--link)', opacity: canBack ? 1 : 0.35 }}
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="c-s15 c-w6 c-t1 flex items-center gap-2 c-dp-title">
              {yearSelect ? monthTitle(month).split(' ')[0] : monthTitle(month)}
              {yearSelect ? (
                <span className="c-dp-year">
                  <PickList
                    label="Year"
                    chips={false}
                    options={yearsToPick(min, max, today, month).map((year) => ({ value: year, label: String(year) }))}
                    value={Number(month.slice(0, 4))}
                    onChange={(year) => setMonth(withYear(month, year))}
                  />
                </span>
              ) : null}
            </span>
            <button
              type="button"
              aria-label="Next month"
              onClick={() => setMonth(shiftMonth(month, 1))}
              disabled={!canForward}
              className="c-icon-btn c-dp-nav"
              style={{ color: 'var(--link)', opacity: canForward ? 1 : 0.35 }}
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-7 gap-1 text-center">
            {WEEKDAY_HEADS.map((head) => (
              <span key={head} aria-hidden="true" className="c-s14 c-t2 py-1">
                {head}
              </span>
            ))}
            {monthGrid(month)
              .flat()
              .map((day, i) => {
                if (day === null) return <span key={`blank-${String(i)}`} />;
                const allowed = dayAllowed(day, min, max);
                const picked = day === value;
                const isToday = day === today;
                return (
                  <button
                    key={day}
                    type="button"
                    aria-label={closureDateLabel(day)}
                    aria-pressed={picked}
                    disabled={!allowed}
                    onClick={() => {
                      onChange(day);
                      leave();
                    }}
                    className="rounded-lg c-dp-day c-s14 c-num"
                    style={{
                      background: picked ? 'var(--accent)' : 'transparent',
                      color: picked ? 'var(--on-accent)' : 'var(--t1)',
                      opacity: allowed ? 1 : 0.3,
                      border: isToday && !picked ? '1px solid var(--accent)' : '1px solid transparent',
                      fontWeight: picked ? 600 : 400,
                    }}
                  >
                    {Number(day.slice(8))}
                  </button>
                );
              })}
          </div>
          {onClear && value ? (
            <button
              type="button"
              onClick={() => {
                onClear();
                leave();
              }}
              className="c-btn c-btn-s c-btn-sm mt-2"
            >
              {emptyText ?? 'Clear'}
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
