import { highestStages, type BadgeStage } from "@app/shared";
import type { AppWorkout, GamificationMe, Meal, MealType, RunSummary, Units, WeeklyChallenge, WorkoutListItem } from "@app/shared";
import type { DayShort } from "../food/day";
import { distance as runDistance, unitWord } from "../running/runWords";

// What the Dashboard says about the numbers the server sends (ROADMAP Stage 5 item 31a). The server
// computes every number; these only put it into words. Nothing here guesses a number it was not sent.

/** A figure nobody measured (a food's, a meal's): never 0. A number still loading is a soft bar (31h). */
export const NOT_KNOWN = "–";

/** 1240 → "1,240". Written here: the phone's own number formatting differs between Android versions. */
export function count(n: number): string {
  const sign = n < 0 ? "-" : "";
  const digits = String(Math.abs(Math.trunc(n)));
  return sign + digits.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

const plural = (n: number, one: string, many: string) => `${count(n)} ${n === 1 ? one : many}`;

/** What window the server's totals cover: everything, or the plan's last N days. */
export function windowWords(limitedToDays: number | null): string {
  return limitedToDays === null ? "all time" : `last ${plural(limitedToDays, "day", "days")}`;
}

/** 64,800,000 ms → "18h"; 380 minutes → "6h 20m"; under an hour, "45 min". Minutes rounded down. */
export function hoursWords(durationMs: number): string {
  const minutes = Math.floor(durationMs / 60_000);
  if (minutes < 60) return `${count(minutes)} min`;
  const rest = minutes % 60;
  return rest === 0 ? `${count(Math.floor(minutes / 60))}h` : `${count(Math.floor(minutes / 60))}h ${String(rest)}m`;
}

const DAY_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;

export interface WeekDay {
  /** "YYYY-MM-DD", the phone's own calendar day: the server keys its days in the person's time zone. */
  key: string;
  name: (typeof DAY_NAMES)[number];
  date: number;
  today: boolean;
  future: boolean;
}

const pad = (n: number) => String(n).padStart(2, "0");
const dayKey = (d: Date) => `${String(d.getFullYear())}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** This week, Monday to Sunday, on the phone's own calendar. */
export function weekOf(now: Date): WeekDay[] {
  const fromMonday = (now.getDay() + 6) % 7;
  return DAY_NAMES.map((name, i) => {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - fromMonday + i);
    return { key: dayKey(d), name, date: d.getDate(), today: i === fromMonday, future: i > fromMonday };
  });
}

/** How many workouts and runs this week holds, from the server's days. */
export function weekSessions(
  points: readonly { date: string; workouts: number }[],
  week: readonly WeekDay[],
  runDays: readonly { date: string; runs: number }[] = [],
): number {
  const byDay = new Map<string, number>();
  for (const p of points) byDay.set(p.date, (byDay.get(p.date) ?? 0) + Math.max(0, p.workouts));
  for (const r of runDays) byDay.set(r.date, (byDay.get(r.date) ?? 0) + Math.max(0, r.runs));
  return week.reduce((n, day) => n + (byDay.get(day.key) ?? 0), 0);
}

export interface TodayTotals {
  sessions: number;
  /** Null until the day's runs are known. `kcal` null: there was training and nobody measured what it burned. */
  sums: { durationMs: number; kcal: number | null } | null;
}

/** Today's sessions, training time and calories, workouts and runs together, for the Dashboard's Today (43a): only
 *  what the server keyed to `today`, the person's own calendar day. The week's read says how many runs a day had but not
 *  their time or calories, so those come from the run list. Null when the list does not hold the same number of today's
 *  runs as the week counted: one of the two is older, and which one is not known. */
export function todayTotals(
  week: { points: readonly { date: string; workouts: number; kcal: number; durationMs: number }[]; runDays: readonly { date: string; runs: number }[] },
  runs: readonly { day: string; durationS: number; kcalPoint: number | null }[] | null,
  today: string,
): TodayTotals | null {
  const sum = (numbers: number[]) => numbers.reduce((n, one) => n + Math.max(0, one), 0);
  const workouts = week.points.filter((p) => p.date === today);
  const ran = sum(week.runDays.filter((r) => r.date === today).map((r) => r.runs));
  const listed = (runs ?? []).filter((r) => r.day === today);
  const sessions = sum(workouts.map((p) => p.workouts)) + ran;
  if (runs === null && ran > 0) return { sessions, sums: null };
  if (listed.length !== ran) return null;
  const kcal = sum(workouts.map((p) => p.kcal)) + sum(listed.map((r) => r.kcalPoint ?? 0));
  return {
    sessions,
    // The server adds a watch's workout with no calories as 0: a day that trained and burned "0" was not measured.
    sums: { durationMs: sum(workouts.map((p) => p.durationMs)) + sum(listed.map((r) => r.durationS * 1000)), kcal: kcal === 0 && sessions > 0 ? null : kcal },
  };
}

/** How many of what waits on the phone to be sent was done today, by the phone's calendar. */
export function waitingToday(waiting: readonly { startedAt: string }[], now: Date): number {
  return waiting.filter((one) => dayKey(new Date(one.startedAt)) === dayKey(now)).length;
}

/** How long until the phone's next calendar day begins, a day the clocks change on included. */
export function msToNextDay(now: Date): number {
  return Math.max(1, new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime() - now.getTime());
}

/** This Week's days: "2 of your 3 days", the number the person planned in setup; "2 of 7 days active" before they have
 *  answered it. */
export function weekDaysWords(days: number, planned: number | null): string {
  if (planned === null) return `${count(days)} of 7 days active`;
  if (days > planned) return `${count(days)} days, ${count(planned)} planned`;
  return `${count(days)} of your ${planned === 1 ? "1 day" : `${count(planned)} days`}`;
}

export interface WeekLine {
  words: string;
  tone: "text" | "orangeLight" | "gold";
}

/** Where the week and the streak stand, in one line under the week's days (45b, as drawn). In Safe mode it never asks for
 *  more training, as the reminder does not. Null where there is nothing to say. */
export function weekLine({ streak, week, safeMode }: Pick<GamificationMe, "streak" | "week" | "safeMode">): WeekLine | null {
  const weeks = count(streak.current);
  if (week.perfect) {
    const planned = week.plannedDays ?? week.trainingDays;
    // Six days are the most a perfect week needs, whatever was planned.
    if (week.trainingDays < planned) return { words: `Perfect week: ${count(week.trainingDays)} days trained.`, tone: "gold" };
    return { words: planned === 1 ? "Perfect week: the day you planned." : `Perfect week: all ${count(planned)} days you planned.`, tone: "gold" };
  }
  const covered = streak.freezeLastWeek ? "A freeze covered last week. " : "";
  if (streak.thisWeek) {
    if (covered !== "") return { words: `${covered}Your ${weeks}-week streak goes on.`, tone: "text" };
    return { words: streak.current > 1 ? `Week ${weeks} of your streak. This week counts.` : "This week counts. Your streak has started.", tone: "text" };
  }
  if (safeMode) return streak.current > 0 ? { words: `${covered}Your streak is ${weeks} ${streak.current === 1 ? "week" : "weeks"}.`, tone: "text" } : null;
  if (streak.current === 0) return { words: "Train once this week to start your streak.", tone: "orangeLight" };
  // With a freeze saved the streak is kept either way, so the line says what training adds.
  if (streak.freezesAvailable > 0) return { words: `${covered}Train once this week to make your streak ${count(streak.current + 1)} weeks.`, tone: "orangeLight" };
  return { words: `${covered}Train once this week to keep your ${weeks}-week streak.`, tone: "orangeLight" };
}

/** "Level 7 · 1,240/1,500 XP to Level 8": the person's level, and what is earned in it of what the next one needs. */
export function xpToNext(xp: { level: number; xpInLevel: number; xpForNext: number }): string {
  return `Level ${count(xp.level)} · ${count(xp.xpInLevel)}/${count(xp.xpForNext)} XP to Level ${count(xp.level + 1)}`;
}

/** Under the calories eaten today: "kcal eaten of 2,100", or "kcal eaten" with no daily number yet. */
export function eatenOfWords(target: number | null): string {
  return target === null ? "kcal eaten" : `kcal eaten of ${count(target)}`;
}

/** In its place where a meal of the day is not in the number: why, and Food, which the plate opens, says the rest. */
export const SHORT_WORDS: Record<DayShort, string> = {
  refused: "Something wasn’t saved",
  waiting: "A meal isn’t sent yet",
  unread: "A meal can’t be shown",
};

/** The bar's filled share, 0 to 100, from the server's own percentage. */
export function barShare(pct: number): number {
  if (!Number.isFinite(pct)) return 0;
  return Math.min(100, Math.max(0, pct));
}

/** "Mon 12 Oct", on the phone's own calendar. */
export function dayWords(iso: string): string | null {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return null;
  return `${DAY_NAMES[(at.getDay() + 6) % 7] ?? ""} ${String(at.getDate())} ${MONTHS[at.getMonth()] ?? ""}`;
}

export type ActivityKind = "workout" | "run" | "meal";

/** One row of Recent Activity: named by its day, with what it was under it ("Workout · 38 min · 86 form",
 *  "Evening run · 31 min", "Lunch · Meal scan") and its number on the right; each part only when known. */
export interface ActivityRow {
  key: string;
  kind: ActivityKind;
  at: string;
  /** What it was: a meal's name, a run's route. */
  name: string;
  /** Its day, and the rest of what is known of it. */
  facts: string;
  value: string | null;
  /** A run's id: its row opens the run's own page (37c-i). */
  runId?: string;
  /** A workout's id: its row opens the workout set by set (64a-v). */
  workoutId?: string;
  /** A gym workout from a watch (40d): its row opens its own page. */
  appWorkoutId?: string;
}

const MEAL_TYPES: Record<MealType, string> = { breakfast: "Breakfast", lunch: "Lunch", dinner: "Dinner", snack: "Snack" };

const minutesWords = (minutes: number | null) => (minutes === null ? null : `${count(Math.max(1, Math.round(minutes)))} min`);
const joined = (parts: (string | null)[]) => parts.filter((p) => p !== null).join(" · ");

/** 5,230 m → "5.2 km"; under a kilometre, "850 m". */
export function distanceWords(metres: number): string {
  return metres < 1000 ? `${count(metres)} m` : `${(Math.floor(metres / 100) / 10).toFixed(1)} km`;
}

export function workoutRow(w: WorkoutListItem): ActivityRow {
  return {
    key: `workout-${w.id}`,
    kind: "workout",
    at: w.startedAt,
    // The name the person gave it, as History says it (64a-v).
    name: w.name === null || w.name.trim() === "" ? "Workout" : w.name.trim(),
    facts: joined([dayWords(w.startedAt), minutesWords(w.durationMs === null ? null : w.durationMs / 60_000), w.avgFormScore === null ? null : `${count(w.avgFormScore)} form`]),
    value: w.kcalPoint === null ? null : `${count(w.kcalPoint)} kcal`,
    workoutId: w.id,
  };
}

/** A gym workout from a watch (40d), as its page names it, with the app it came from where KWAZO's says its form. */
export function appWorkoutRow(w: AppWorkout): ActivityRow {
  return {
    key: `app-workout-${w.id}`,
    kind: "workout",
    at: w.startedAt,
    name: w.name,
    facts: joined([dayWords(w.startedAt), minutesWords(w.movingS / 60), `From ${w.fromApp}`]),
    value: w.kcal === null ? null : `${count(w.kcal)} kcal`,
    appWorkoutId: w.id,
  };
}

/** A run as the person named it, in their own units (37c-i: the name their run's page shows). */
export function runRow(r: RunSummary, units: Units = "metric"): ActivityRow {
  return {
    key: `run-${r.id}`,
    kind: "run",
    at: r.startedAt,
    name: r.name,
    facts: joined([dayWords(r.startedAt), minutesWords(r.durationS / 60)]),
    value: units === "imperial" ? `${runDistance(r.distanceM, units)} ${unitWord(units)}` : distanceWords(r.distanceM),
    runId: r.id,
  };
}

export function mealRow(m: Meal): ActivityRow {
  return {
    key: `meal-${m.id}`,
    kind: "meal",
    at: m.takenAt,
    name: m.mealName ?? (m.mealType === null ? "Meal" : MEAL_TYPES[m.mealType]),
    facts: joined([dayWords(m.takenAt), m.origin === "photo" ? "Meal scan" : "Logged"]),
    value: `${count(m.totals.kcalPoint)} kcal`,
  };
}

/** The newest few of everything done, whatever kind; a time the phone cannot read goes last. */
export function recentActivity(
  lists: { workouts: readonly WorkoutListItem[]; runs: readonly RunSummary[]; meals: readonly Meal[]; appWorkouts?: readonly AppWorkout[] },
  most = 3,
  units: Units = "metric",
): ActivityRow[] {
  const rows = [...lists.workouts.map(workoutRow), ...(lists.appWorkouts ?? []).map(appWorkoutRow), ...lists.runs.map((r) => runRow(r, units)), ...lists.meals.map(mealRow)];
  const when = (row: ActivityRow) => {
    const t = Date.parse(row.at);
    return Number.isNaN(t) ? -Infinity : t;
  };
  return rows.sort((a, b) => when(b) - when(a)).slice(0, most);
}

/** Nothing recent: a new person, somebody whose workouts are all older than the plan's window, and a
 *  server that did not say which. Each is told what is true for them. */
export function noActivityWords(hasAnyWorkouts: boolean | undefined, limitedToDays: number | null): string {
  if (hasAnyWorkouts === false) return "No activity yet.";
  if (hasAnyWorkouts === true && limitedToDays !== null) return `No activity in the ${windowWords(limitedToDays)}.`;
  return "No activity to show.";
}

/** A weekly challenge in words, from its code and its target. */
export function challengeWords(c: Pick<WeeklyChallenge, "code" | "target">): string {
  const n = c.target;
  switch (c.code) {
    case "train_days_3":
    case "train_days_5":
    case "train_days_6":
    case "train_days_7":
      return `Train on ${plural(n, "day", "days")}`;
    case "burn_kcal_1500":
    case "burn_kcal_3000":
      return `Burn ${count(n)} kcal`;
    case "train_minutes_120":
    case "train_minutes_300":
      return `Train for ${plural(n, "minute", "minutes")}`;
    case "form_80_workouts_3":
      return `${plural(n, "workout", "workouts")} with form 80 or higher`;
    case "form_90_workouts_3":
      return `${plural(n, "workout", "workouts")} with form 90 or higher`;
    case "families_3":
    case "families_5":
      return `Try ${plural(n, "kind of exercise", "kinds of exercise")}`;
    case "food_days_5":
    case "food_days_7":
      return `Log your food on ${plural(n, "day", "days")}`;
  }
}

/** "1 of 3", "800 of 1,500": done of the target, never past it. */
export function challengeProgress(c: Pick<WeeklyChallenge, "current" | "target">): string {
  return `${count(Math.min(c.current, c.target))} of ${count(c.target)}`;
}

/** The badges the person reached last, newest first, one line a badge at its highest stage; a code this phone does not know
 *  yet is left out, never shown raw. */
export function latestBadges(earned: readonly { code: string; earnedAt: string }[], most = 2): BadgeStage[] {
  const newest = [...earned].sort((a, b) => Date.parse(b.earnedAt) - Date.parse(a.earnedAt));
  return highestStages(newest.map((one) => one.code)).slice(0, most);
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

/** The Daily Motivation box's clock, in the phone's own time zone: "10:20:11 am". Written here, not
 *  with the phone's own formatting, which differs between Android versions. */
export function clockWords(now: Date): string {
  const h = now.getHours();
  return `${String(h % 12 === 0 ? 12 : h % 12)}:${pad(now.getMinutes())}:${pad(now.getSeconds())} ${h < 12 ? "am" : "pm"}`;
}

/** The date under it: "Tue, 27 Oct 2026". */
export function clockDateWords(now: Date): string {
  return `${WEEKDAYS[now.getDay()] ?? ""}, ${String(now.getDate())} ${MONTHS[now.getMonth()] ?? ""} ${String(now.getFullYear())}`;
}

/** How long until the next whole second, so the clock turns over when the phone's own clock does. */
export function msToNextSecond(now: Date): number {
  return 1000 - now.getMilliseconds();
}
