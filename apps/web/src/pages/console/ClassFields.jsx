import CountInput from '../../components/console/CountInput';
import DatePick from '../../components/console/DatePick';
import PickField from '../../components/console/PickField';
import TickLine from '../../components/console/TickLine';
import TimePick from '../../components/console/TimePick';
import { coachChoices } from './classesView';
import { WEEKDAYS } from './hoursView';

// The fields the Classes screen's forms share: a class, a time slot, and one
// class on the calendar. Drawn from `console.css` (spec Part 3 §17.6).

export function Field({ label, children }) {
  return (
    <label className="c-field">
      <span className="c-label">{label}</span>
      {children}
    </label>
  );
}

/** A date, picked from a calendar. Not a `Field`: the calendar opens inside
 *  it, and a <label> around a calendar would click its button again. */
export function DateField({ label, value, min, max, today, onChange, disabled, emptyText, onClear }) {
  return (
    <div className="c-field">
      <span className="c-label">{label}</span>
      <DatePick
        label={label}
        value={value}
        min={min}
        max={max}
        today={today}
        onChange={onChange}
        disabled={disabled}
        emptyText={emptyText}
        onClear={onClear}
      />
    </div>
  );
}

/** A time slot's days, one button a day. */
export function DaysPick({ weekdays, onToggle, disabled }) {
  const on = Array.isArray(weekdays) ? weekdays : [];
  return (
    <div className="c-field">
      <span className="c-label">Days</span>
      <div className="flex flex-wrap gap-2">
        {WEEKDAYS.map((day) => {
          const picked = on.includes(day.iso);
          return (
            <button
              key={day.iso}
              type="button"
              onClick={() => onToggle(day.iso)}
              disabled={disabled}
              aria-pressed={picked}
              className={picked ? 'c-chip c-chip-on' : 'c-chip'}
            >
              {day.short}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** A class's start time, on the gym's clock. */
export function StartTimePick({ value, clockFormat, onChange, disabled }) {
  return (
    <div className="c-field">
      <span className="c-label">Start time</span>
      <TimePick
        label="Start time"
        kind="opens"
        value={value}
        clockFormat={clockFormat}
        onChange={onChange}
        disabled={disabled}
      />
    </div>
  );
}

export function LengthField({ draft, set, disabled, label = 'Length (minutes)' }) {
  return (
    <div className="c-field">
      <span className="c-label">{label}</span>
      <CountInput label={label} min={5} max={600} step={5} value={draft.minutes} onChange={(minutes) => set({ minutes })} disabled={disabled} />
    </div>
  );
}

export function CoachField({ draft, set, staff, disabled, label = 'Coach (optional)' }) {
  return (
    <PickField
      label={label}
      // Whoever is already set is always a choice, or the next Save would send no coach (`coachChoices`).
      options={[{ value: '', label: 'No coach' }, ...coachChoices(staff, draft).map((person) => ({ value: person.userId, label: person.displayName }))]}
      value={draft.coachUserId}
      onChange={(coachUserId) => set({ coachUserId })}
      disabled={disabled}
    />
  );
}

/** Not a `Field`: a <label> around two controls names neither, so the box and
 *  the tick each carry their own. */
export function SizeField({ draft, set, disabled, label = 'Class size' }) {
  return (
    <div className="c-field">
      <span className="c-label">{label}</span>
      <div className="flex flex-wrap items-center gap-4">
        {/* Disabled, not emptied, while "No limit" is ticked, so unticking it brings the number back. */}
        <CountInput label={label} min={1} max={500} value={draft.places} onChange={(places) => set({ places })} disabled={disabled || draft.unlimited} />
        <TickLine checked={draft.unlimited} onChange={(on) => set({ unlimited: on })} disabled={disabled}>
          No limit
        </TickLine>
      </div>
    </div>
  );
}

/** Length, coach and class size. On a CLASS these are the defaults a new time
 *  slot is filled in from (Kd, RULINGS 2026-09-22), so their labels say
 *  "Default"; on a time slot or one date they are what it runs as. */
export function RunFields({ draft, set, staff, disabled, forClass }) {
  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-4 md:grid-cols-2">
        <LengthField
          draft={draft}
          set={set}
          disabled={disabled}
          label={forClass ? 'Default length (minutes)' : 'Length (minutes)'}
        />
        <CoachField
          draft={draft}
          set={set}
          staff={staff}
          disabled={disabled}
          label={forClass ? 'Default coach (optional)' : 'Coach (optional)'}
        />
      </div>
      <SizeField
        draft={draft}
        set={set}
        disabled={disabled}
        label={forClass ? 'Default class size' : 'Class size'}
      />
    </div>
  );
}
