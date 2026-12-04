import type { AppWorkout, HistoryWorkoutListed } from "@app/shared";
import { count, hoursWords } from "../dashboard/words";
import { exercisesLine, serverFirst, type Named } from "../workout/pastWords";
import { addDays, dayKeyOf } from "./progressRules";

// Progress's Calendar (ROADMAP Stage 5 35c-i): a month of days with a flame on each day trained, and
// the year as squares. The days are the server's (`GET /v1/training/days`, 64a-v): each workout on the day in the
// zone it was done in, as a workout's records and its page tell it ("YYYY-MM-DD"); the phone's today ends them. Pure,
// so tested alone.

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"] as const;
const SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;
const pad = (n: number) => String(n).padStart(2, "0");
const keyOf = (y: number, m: number, d: number) => `${String(y)}-${pad(m)}-${pad(d)}`;
const parts = (key: string) => {
  const [y = 0, m = 1, d = 1] = key.split("-").map(Number);
  return { y, m, d };
};
/** Monday 0 … Sunday 6. */
const weekday = (key: string) => {
  const { y, m, d } = parts(key);
  return (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7;
};

/** A month: "2026-10". */
export interface Month {
  y: number;
  /** 1 to 12. */
  m: number;
}

export const monthOf = (key: string): Month => {
  const { y, m } = parts(key);
  return { y, m };
};
export const monthWords = (mo: Month) => `${MONTHS[mo.m - 1] ?? ""} ${String(mo.y)}`;
export const sameMonth = (a: Month, b: Month) => a.y === b.y && a.m === b.m;
export const nextMonth = (mo: Month, by: number): Month => {
  const z = mo.y * 12 + (mo.m - 1) + by;
  return { y: Math.floor(z / 12), m: (z % 12) + 1 };
};

export interface DayCell {
  key: string;
  date: number;
  /** Workouts that day. */
  workouts: number;
  today: boolean;
  /** After today: drawn faint, never lit. */
  later: boolean;
  /** Before the first day the server sent: drawn faint, never lit, nothing said of its workouts, as
   *  the calendar was never told them (a plan's limit, or the year's start). */
  before: boolean;
}

/** The server's days the calendar draws: from the window's first day (`span` days back, today the
 *  last) to today. A day sent outside it, such as part of the day before, is counted nowhere. */
export function windowWorkouts(days: readonly { day: string; workouts: number }[], today: string, span: number): Map<string, number> {
  const first = addDays(today, -(span - 1));
  return new Map(days.filter((d) => d.day >= first && d.day <= today).map((d) => [d.day, d.workouts]));
}

/** The days the calendar asks the server for: `span` days, today the last. */
export const yearRange = (today: string, span: number): { from: string; to: string } => ({ from: addDays(today, -(span - 1)), to: today });

/** A month, Monday first: blanks before its first day, then each day with its workouts; `firstDay`
 *  is the first day the server sent. */
export function monthCells(mo: Month, workouts: ReadonlyMap<string, number>, today: string, firstDay: string): (DayCell | null)[] {
  const first = keyOf(mo.y, mo.m, 1);
  const days = new Date(Date.UTC(mo.y, mo.m, 0)).getUTCDate();
  const cells: (DayCell | null)[] = Array.from({ length: weekday(first) }, () => null);
  for (let d = 1; d <= days; d += 1) {
    const key = keyOf(mo.y, mo.m, d);
    const later = key > today;
    const before = key < firstDay;
    cells.push({ key, date: d, workouts: later || before ? 0 : Math.max(0, workouts.get(key) ?? 0), today: key === today, later, before });
  }
  return cells;
}

export function activeDaysWords(cells: readonly (DayCell | null)[]): string {
  const n = cells.filter((c) => c !== null && c.workouts > 0).length;
  return `${count(n)} active ${n === 1 ? "day" : "days"}`;
}

/** What a screen reader says for a day: "Wednesday 14 October, 1 workout". */
export function daySaid(c: DayCell): string {
  const names = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
  const { m } = parts(c.key);
  const what = c.workouts === 0 ? (c.later || c.before ? "" : ", no workout") : `, ${count(c.workouts)} ${c.workouts === 1 ? "workout" : "workouts"}`;
  return `${names[weekday(c.key)] ?? ""} ${String(c.date)} ${MONTHS[m - 1] ?? ""}${c.today ? ", today" : ""}${what}`;
}

/** What a screen reader says for a lit square of the year: "Monday 26 October, 2 workouts". */
export function squareSaid(s: YearSquare, today: string): string {
  return daySaid({ key: s.key, date: parts(s.key).d, workouts: s.workouts, today: s.key === today, later: false, before: false });
}

/** The months the calendar can show: from the first month of the server's year of days to this one. */
export function monthRange(today: string, days: number): { first: Month; last: Month } {
  return { first: monthOf(addDays(today, -(days - 1))), last: monthOf(today) };
}

export interface YearSquare {
  key: string;
  workouts: number;
  /** Before the year's first day or after today: drawn empty. */
  outside: boolean;
}

/** The year as weeks, Monday at the top: the first column starts on the Monday before its first day,
 *  the last ends on the Sunday of this week. Each column names its month where a new one begins. */
export function yearColumns(today: string, days: number, workouts: ReadonlyMap<string, number>): { label: string; squares: YearSquare[] }[] {
  const from = addDays(today, -(days - 1));
  const start = addDays(from, -weekday(from));
  const end = addDays(today, 6 - weekday(today));
  const out: { label: string; squares: YearSquare[] }[] = [];
  let shown = -1;
  for (let monday = start; monday <= end; monday = addDays(monday, 7)) {
    const squares: YearSquare[] = [];
    for (let i = 0; i < 7; i += 1) {
      const key = addDays(monday, i);
      const outside = key < from || key > today;
      squares.push({ key, workouts: outside ? 0 : Math.max(0, workouts.get(key) ?? 0), outside });
    }
    const firstIn = squares.find((s) => !s.outside)?.key ?? monday;
    const { m } = parts(firstIn);
    const label = m !== shown ? (SHORT[m - 1] ?? "") : "";
    shown = m;
    out.push({ label, squares });
  }
  return out;
}

/** How bright a day's square is: none, one workout, two, three or more. */
export const level = (workouts: number): 0 | 1 | 2 | 3 => (workouts <= 0 ? 0 : workouts === 1 ? 1 : workouts === 2 ? 2 : 3);

export interface MonthPick {
  month: Month;
  /** "Oct". */
  label: string;
  /** Days with a workout in it. */
  active: number;
  /** Inside the server's year of days, so it can be opened. */
  open: boolean;
}

/** Every month the calendar can open, for the box that picks one: the newest year first, each year's
 *  months in order; the first year from its first month, this year to December, its later months shut. */
export function monthsToPick(first: Month, last: Month, workouts: ReadonlyMap<string, number>): { year: number; months: MonthPick[] }[] {
  const active = new Map<string, number>();
  for (const [key, n] of workouts) if (n > 0) active.set(key.slice(0, 7), (active.get(key.slice(0, 7)) ?? 0) + 1);
  const at = (mo: Month) => mo.y * 12 + mo.m;
  const years: { year: number; months: MonthPick[] }[] = [];
  for (let y = last.y; y >= first.y; y -= 1) {
    const months: MonthPick[] = [];
    for (let m = y === first.y ? first.m : 1; m <= 12; m += 1) {
      const month = { y, m };
      months.push({ month, label: SHORT[m - 1] ?? "", active: active.get(`${String(y)}-${pad(m)}`) ?? 0, open: at(month) >= at(first) && at(month) <= at(last) });
    }
    years.push({ year: y, months });
  }
  return years;
}

/** What a screen reader says for a month to pick: "October 2026, 7 active days". */
export const monthPickSaid = (p: MonthPick) => `${monthWords(p.month)}, ${p.active === 1 ? "1 active day" : `${count(p.active)} active days`}`;

/** The day box's title: "Monday 26 October", with its year when it is not this year's. */
export function dayTitle(key: string, today: string): string {
  const names = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
  const { y, m, d } = parts(key);
  const year = key.slice(0, 4) === today.slice(0, 4) ? "" : ` ${String(y)}`;
  return `${names[weekday(key)] ?? ""} ${String(d)} ${MONTHS[m - 1] ?? ""}${year}`;
}

/** "6:30 pm", on the phone's clock. */
export function clockWords(at: Date): string {
  const h = at.getHours();
  return `${String(h % 12 === 0 ? 12 : h % 12)}:${pad(at.getMinutes())} ${h < 12 ? "am" : "pm"}`;
}

/** When a workout began, for its page: "Wednesday 18 November · 7:05 am", on the phone's clock, with its year when it is
 *  not this year's. */
export const pastWhen = (at: Date, today: string): string => `${dayTitle(dayKeyOf(at), today)} · ${clockWords(at)}`;

export interface DayWorkout {
  id: string;
  /** A gym workout from a watch (40d): its row opens its own page, never a workout's set by set. */
  fromApp: boolean;
  /** Its name, or "Workout" for one with none. */
  name: string;
  /** "6:30 pm · 40 min · 9 sets". */
  when: string;
  /** "Bench Press, Barbell Curl and Plank". */
  exercises: string;
  /** Its first exercise, for its picture; null for a workout with no sets. */
  first: string | null;
  /** "21", or null where the workout has no calories. */
  kcal: string | null;
  said: string;
}

/** A workout's time trained; under a minute is still a workout that happened, never "0 min" (as Recent Activity says it). */
const trainedWords = (ms: number): string => hoursWords(ms > 0 && ms < 60_000 ? 60_000 : ms);

const many = (n: number, one: string, more: string) => `${count(n)} ${n === 1 ? one : more}`;

/** A workout's name, or "Workout" for one never named. */
export const workoutName = (name: string | null): string => (name === null || name.trim() === "" ? "Workout" : name.trim());

/** A day's workouts, earliest first, in the words of the day box; `named` names an exercise from the Library on the phone. */
export function dayWorkouts(items: readonly HistoryWorkoutListed[], named: Named): DayWorkout[] {
  return [...items]
    .sort((a, b) => Date.parse(a.startedAt) - Date.parse(b.startedAt))
    .map((w) => {
      const name = workoutName(w.name);
      const when = [clockWords(new Date(w.startedAt)), w.durationMs === null ? null : trainedWords(w.durationMs), many(w.setsCount, "set", "sets")].filter((x) => x !== null).join(" · ");
      const exercises = exercisesLine(w.exercises, serverFirst(named, new Map(w.exercises.map((id, i) => [id, w.exerciseNames[i] ?? null]))));
      const kcal = w.kcalPoint === null ? null : count(w.kcalPoint);
      return { id: w.workoutId, fromApp: false, name, when, exercises, first: w.exercises[0] ?? null, kcal, said: [name, when, exercises, kcal === null ? null : `${kcal} kcal`].filter((x) => x !== null && x !== "").join(", ") };
    });
}

/** "Strength training · From Garmin Connect", or the app alone where the name is the kind's. */
const fromWords = (w: Pick<AppWorkout, "name" | "kindName" | "fromApp">): string => (w.name === w.kindName ? `From ${w.fromApp}` : `${w.kindName} · From ${w.fromApp}`);

/** A day's KWAZO workouts and its gym workouts from a watch (40d) in one list, earliest first, in the words of the day box:
 *  a watch's says its kind and the app it came from where KWAZO's says its exercises. */
export function dayAllWorkouts(items: readonly HistoryWorkoutListed[], fromApps: readonly AppWorkout[], named: Named): DayWorkout[] {
  const starts = new Map(items.map((w) => [w.workoutId, w.startedAt]));
  const timeOf = (at: string | undefined): number => {
    const t = Date.parse(at ?? "");
    return Number.isNaN(t) ? Infinity : t;
  };
  const own = dayWorkouts(items, named).map((row) => ({ row, at: timeOf(starts.get(row.id)) }));
  const watch = fromApps.map((w): { row: DayWorkout; at: number } => {
    const when = [clockWords(new Date(w.startedAt)), trainedWords(w.movingS * 1000)].join(" · ");
    const exercises = fromWords(w);
    const kcal = w.kcal === null ? null : count(w.kcal);
    return {
      at: timeOf(w.startedAt),
      row: { id: w.id, fromApp: true, name: w.name, when, exercises, first: null, kcal, said: [w.name, when, exercises, kcal === null ? null : `${kcal} kcal`].filter((x) => x !== null).join(", ") },
    };
  });
  return [...own, ...watch].sort((a, b) => (a.at === b.at ? 0 : a.at < b.at ? -1 : 1)).map((x) => x.row);
}

/** The day's three numbers above its workouts: how many, the time trained, the calories; a watch's gym workouts (40d)
 *  counted with KWAZO's own, its time without pauses. */
export function daySum(items: readonly HistoryWorkoutListed[], fromApps: readonly AppWorkout[] = []): { workouts: string; trained: string | null; kcal: string | null } {
  const ms = items.reduce((n, w) => n + (w.durationMs ?? 0), 0) + fromApps.reduce((n, w) => n + w.movingS * 1000, 0);
  const kcals = [...items.map((w) => w.kcalPoint), ...fromApps.map((w) => w.kcal)].filter((k): k is number => k !== null);
  return {
    workouts: count(items.length + fromApps.length),
    trained: items.some((w) => w.durationMs !== null) || fromApps.length > 0 ? trainedWords(ms) : null,
    kcal: kcals.length === 0 ? null : count(kcals.reduce((n, k) => n + k, 0)),
  };
}

/** Above the calendar, while finished workouts wait on the phone for the server: so nobody thinks one is lost. */
export const waitingWords = (n: number): string =>
  n === 1 ? "1 workout is saved on this phone. It shows here once it reaches your account." : `${count(n)} workouts are saved on this phone. They show here once they reach your account.`;

/** A day older than the plan's last days, by the server's own word on the read (`limitedToDays`):
 *  its workouts, if any, are saved but not shown, so the day box says so rather than "No workout"
 *  (the calendar left open past midnight, 35c-i re-check). */
export function beyondPlan(day: string, today: string, limitedToDays: number | null): boolean {
  return limitedToDays !== null && day < addDays(today, -(limitedToDays - 1));
}
