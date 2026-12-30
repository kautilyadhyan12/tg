// The person's training weeks (ROADMAP 45a): a perfect week, a month's badge, and what one workout made of its week.
// Pure. A training day is a day with a workout or a run that counts, a visit to their gym, or a gym workout from a watch
// (`trainingDays` in repo.ts): one meaning for the streak, a perfect week and a month.
import { mondayOf } from "./streak.js";

/** No week ever needs all seven days: a rest day is part of training (Kd, 2026-12-30). */
export const PERFECT_WEEK_MOST_DAYS = 6;
export const perfectAt = (plannedDays: number): number => Math.min(plannedDays, PERFECT_WEEK_MOST_DAYS);

/** Training days in a calendar month that earn the Month Badge. */
export const MONTH_BADGE_DAYS = 12;

/** How many different days fall in each group. */
function countBy(days: readonly string[], group: (day: string) => string): Map<string, number> {
  const out = new Map<string, number>();
  for (const day of new Set(days)) out.set(group(day), (out.get(group(day)) ?? 0) + 1);
  return out;
}

export const daysByWeek = (days: readonly string[]): Map<string, number> => countBy(days, mondayOf);

export const monthsEarned = (days: readonly string[]): number =>
  [...countBy(days, (day) => day.slice(0, 7)).values()].filter((n) => n >= MONTH_BADGE_DAYS).length;

/** The planned days each trained week is judged by. A week keeps the number it was first given; this week follows the
 *  person's answer until it is perfect, so that a number changed later never makes an old week perfect or takes one away.
 *  `planned` null (not answered): nothing new is given. */
export function plannedByWeek(byWeek: ReadonlyMap<string, number>, kept: ReadonlyMap<string, number>, planned: number | null, thisWeek: string): Map<string, number> {
  const out = new Map(kept);
  if (planned === null) return out;
  for (const [week, days] of byWeek) {
    const had = kept.get(week);
    if (had === undefined || (week === thisWeek && days < perfectAt(had))) out.set(week, planned);
  }
  return out;
}

export function perfectWeeks(byWeek: ReadonlyMap<string, number>, planned: ReadonlyMap<string, number>): string[] {
  return [...byWeek].filter(([week, days]) => days >= perfectAt(planned.get(week) ?? Infinity)).map(([week]) => week);
}

/** One thing that made a day a training day. `id`: a workout's own, null for anything else. */
export interface TrainingItem {
  day: string;
  at: Date;
  id: string | null;
}

/** What one workout made of its week: whether it was the one that made the week count, and the one that made it perfect.
 *  `week`: everything done in that week. The first thing done takes each, so no two workouts are ever told the same. */
export function madeWeek(week: readonly TrainingItem[], workoutId: string, plannedDays: number | null): { counted: boolean; perfect: boolean } {
  const own = week.find((i) => i.id === workoutId);
  if (own === undefined) return { counted: false, perfect: false };
  const before = week.filter((i) => i !== own && (i.at.getTime() < own.at.getTime() || (i.at.getTime() === own.at.getTime() && (i.id ?? "") < workoutId)));
  const days = new Set(before.map((i) => i.day));
  const need = plannedDays === null ? null : perfectAt(plannedDays);
  return { counted: before.length === 0, perfect: need !== null && days.size < need && days.add(own.day).size >= need };
}
