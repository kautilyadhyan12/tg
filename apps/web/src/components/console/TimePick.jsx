import { useId, useRef, useState } from 'react';
import { Clock } from 'lucide-react';
import { clockLabel, clockToMinutes, hourChoices, joinClock, minuteChoices, splitClock } from '../../pages/console/hoursView';
import { OpenUnder } from './ConsoleBoxes';

// The console's one time control: a field that says the time on the business's own clock, and under it the hours and the
// minutes to press (Kd, 2026-09-01: the hour, then the minute, never one long list of times made for them). Classes,
// events, trainers' hours and opening hours all use it.

const TWO = (n) => (n === null ? '--' : String(n).padStart(2, '0'));

/** What the field says: the time, or as much of it as has been picked. */
function shownTime(value, parts, clockFormat) {
  const minutes = clockToMinutes(value);
  if (minutes !== null) return clockLabel(minutes, clockFormat);
  if (parts.hour === null && parts.minute === null && parts.meridiem === null) return 'Pick a time';
  const hour = parts.hour === null ? '--' : clockFormat === '12h' ? String(parts.hour) : TWO(parts.hour);
  return `${hour}:${TWO(parts.minute)}${clockFormat === '12h' ? ` ${parts.meridiem ?? '--'}` : ''}`;
}

/** One row of numbers. The one picked is where the keys start as the box opens (`data-autofocus`): from 18, an arrow is 19. */
function Numbers({ label, words, options, value, onPick, onKeys, disabled = false, wide = false }) {
  const name = useId();
  return (
    <div className="c-stack-xs" onKeyDown={() => onKeys(true)} onPointerDown={() => onKeys(false)}>
      <span aria-hidden="true" className="c-label">
        {words}
      </span>
      <div role="radiogroup" aria-label={label} className={wide ? 'c-flow-s' : 'c-clock-grid'}>
        {options.map((option) => {
          const on = option.value === value;
          return (
            <label key={String(option.value)} className={`c-chip c-pickchip c-clock-n c-num${on ? ' c-chip-on' : ''}${option.value === 24 ? ' c-clock-end' : ''}`}>
              <input type="radio" className="c-unseen" name={name} checked={on} disabled={disabled} data-autofocus={on ? '' : undefined} onChange={() => onPick(option.value)} />
              {option.label}
            </label>
          );
        })}
      </div>
    </div>
  );
}

/** What a time that was begun still lacks: 'hour', 'minute' or 'meridiem'; null for one that is whole or not begun. */
function lacks(parts, joined) {
  if (joined !== '' || (parts.hour === null && parts.minute === null && parts.meridiem === null)) return null;
  if (parts.hour === null) return 'hour';
  return parts.minute === null ? 'minute' : 'meridiem';
}

/** `value` is "06:30", or '' until the whole time is picked; `onChange` is given the same after each press, and with it
 *  what a time half picked still lacks. Nothing is chosen for the person: a time half picked is '' to the form, which
 *  refuses it. `kind` "closes" also offers 24, midnight at the end of the day, whose minutes are always 00. */
export default function TimePick({ label, kind, value, clockFormat, onChange, disabled }) {
  const field = useRef(null);
  // Whether the last press was the keyboard's: an arrow key picks every number it passes.
  const byKeys = useRef(false);
  const [open, setOpen] = useState(false);
  // The hour, the minute and AM or PM as picked so far: `value` cannot say "6, and no minute yet".
  const [parts, setParts] = useState(() => splitClock(value, clockFormat));
  const [lastValue, setLastValue] = useState(value);
  const [lastFormat, setLastFormat] = useState(clockFormat);

  // The value was changed from outside: a save came back, the week was copied, the business changed its clock.
  if (value !== lastValue || clockFormat !== lastFormat) {
    setLastValue(value);
    setLastFormat(clockFormat);
    setParts(splitClock(value, clockFormat));
  }

  const endOfDay = parts.hour === 24;
  const emit = (merged) => {
    setParts(merged);
    const joined = joinClock(merged, clockFormat);
    // Moved with it, so a time half picked is not wiped by the '' the form still holds.
    setLastValue(joined);
    onChange(joined, lacks(merged, joined));
    // The press that completes an empty time closes the box; one that changes a time, or a key, leaves it open.
    if (value === '' && joined !== '' && !byKeys.current) setOpen(false);
  };
  const onKeys = (keys) => {
    byKeys.current = keys;
  };
  const picked = parts.hour !== null || parts.minute !== null || parts.meridiem !== null;

  return (
    <span className="c-timepick">
      <button
        ref={field}
        type="button"
        value={value}
        aria-label={label}
        aria-haspopup="dialog"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => setOpen(true)}
        className={`c-sel c-num text-left ${picked ? 'c-t1' : 'c-t3'}`}
      >
        <span className="c-ell">{shownTime(value, parts, clockFormat)}</span>
        <Clock aria-hidden="true" className="w-4 h-4 flex-shrink-0" style={{ color: 'var(--link)' }} />
      </button>
      {open ? (
        <OpenUnder anchorRef={field} label={`${label}: pick a time`} onClose={() => setOpen(false)}>
          {/* The end of the day has no minutes to pick, and never keeps a :45 from before it. */}
          <Numbers onKeys={onKeys} label={`${label} hour`} words="Hour" options={hourChoices(kind, clockFormat)} value={parts.hour} onPick={(hour) => emit(hour === 24 ? { ...parts, hour, minute: 0 } : { ...parts, hour })} />
          <Numbers onKeys={onKeys} label={`${label} minute`} words="Minute" options={minuteChoices()} value={parts.minute} onPick={(minute) => emit({ ...parts, minute })} disabled={endOfDay} />
          {clockFormat === '12h' && !endOfDay ? (
            <Numbers onKeys={onKeys} wide label={`${label} AM or PM`} words="AM or PM" options={[{ value: 'AM', label: 'AM' }, { value: 'PM', label: 'PM' }]} value={parts.meridiem} onPick={(meridiem) => emit({ ...parts, meridiem })} />
          ) : null}
          <div className="flex flex-wrap gap-2">
            <button type="button" className="c-btn c-btn-p" onClick={() => setOpen(false)}>
              Done
            </button>
            {picked ? (
              <button type="button" className="c-btn c-btn-s c-btn-lg" onClick={() => emit({ hour: null, minute: null, meridiem: null })}>
                Clear
              </button>
            ) : null}
          </div>
        </OpenUnder>
      ) : null}
    </span>
  );
}
