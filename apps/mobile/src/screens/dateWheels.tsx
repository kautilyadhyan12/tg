import { useState } from "react";
import { MONTH_SHORT, START_WORDS, birthYears, dateBoxOrder, daysInMonth, typedDateOfBirth } from "@app/shared";
import { Wheel, Wheels } from "../look/Wheel";
import { phoneLanguageTag } from "../session/phoneTimeZone";

// The date of birth's three wheels (14e-i: picked, never typed; each starts on its own name, so nothing is chosen by
// accident; the month first where the phone's region is the US; the year newest first), one piece for Before you start
// and for Settings' Change (14e-i-c), so the two can never pick a date differently.

export interface Picked {
  day: number;
  month: number;
  year: number;
}
type Part = "day" | "month" | "year";

/** Today on the phone's own calendar, 'YYYY-MM-DD'. */
export function phoneToday(): string {
  const now = new Date();
  return `${String(now.getFullYear())}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

/** A date 'YYYY-MM-DD' as the wheels hold it. */
export function pickedOf(dateOfBirth: string): Picked {
  return { day: Number(dateOfBirth.slice(8, 10)), month: Number(dateOfBirth.slice(5, 7)), year: Number(dateOfBirth.slice(0, 4)) };
}

/** What was picked, made a date, or null where it is none. */
export function dateOf(picked: Picked | null): string | null {
  return picked === null ? null : typedDateOfBirth(String(picked.day), String(picked.month), String(picked.year));
}

export const PART_LABEL: Record<Part, string> = { day: START_WORDS.day, month: START_WORDS.month, year: START_WORDS.year };
const GROW: Record<Part, number> = { day: 2, month: 3, year: 3 };
const NOTHING: Record<Part, number> = { day: 0, month: 0, year: 0 };

export interface DateWheelsState {
  order: readonly Part[];
  years: readonly number[];
  /** Each wheel's row: 0 is the wheel's own name, nothing chosen yet. */
  at: Record<Part, number>;
  turn: (part: Part, index: number) => void;
  /** Sets the wheels on a date, or back on their names. */
  startAt: (picked: Picked | null) => void;
  /** The three turned, as a date; null while one still shows its name. */
  picked: Picked | null;
}

export function useDateWheels(): DateWheelsState {
  const order = dateBoxOrder(phoneLanguageTag());
  const [years] = useState(() => birthYears(Number(phoneToday().slice(0, 4))));
  const [at, setAt] = useState<Record<Part, number>>(NOTHING);
  const turn = (part: Part, index: number) => {
    setAt((now) => {
      const next = { ...now, [part]: index };
      // A day past the month's end (31 April) moves back to its last day.
      const lastDay = daysInMonth(next.month === 0 ? null : next.month, next.year === 0 ? null : (years[next.year - 1] ?? null));
      return next.day > lastDay ? { ...next, day: lastDay } : next;
    });
  };
  const startAt = (picked: Picked | null) => {
    setAt(picked === null ? NOTHING : { day: picked.day, month: picked.month, year: Math.max(0, years.indexOf(picked.year) + 1) });
  };
  const year = years[at.year - 1];
  const picked = at.day !== 0 && at.month !== 0 && year !== undefined ? { day: at.day, month: at.month, year } : null;
  return { order, years, at, turn, startAt, picked };
}

/** The three wheels side by side, in the phone's own order. */
export function DateWheels({ wheels }: { wheels: DateWheelsState }) {
  const { order, years, at, turn } = wheels;
  const monthAt = at.month === 0 ? null : at.month;
  const yearAt = at.year === 0 ? null : (years[at.year - 1] ?? null);
  const rowsOf: Record<Part, string[]> = {
    day: [START_WORDS.day, ...Array.from({ length: daysInMonth(monthAt, yearAt) }, (_, i) => String(i + 1))],
    month: [START_WORDS.month, ...MONTH_SHORT],
    year: [START_WORDS.year, ...years.map(String)],
  };
  return (
    <Wheels wide>
      {order.map((part) => (
        <Wheel
          key={part}
          label={PART_LABEL[part]}
          rows={rowsOf[part]}
          index={Math.min(at[part], rowsOf[part].length - 1)}
          onPick={(index) => {
            turn(part, index);
          }}
          grow={GROW[part]}
        />
      ))}
    </Wheels>
  );
}
