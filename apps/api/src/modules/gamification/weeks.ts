// The person's training weeks (ROADMAP 45a): a perfect week, a month's badge, and what one workout made of its week.
// Pure. A training day is a day with a workout or a run that counts, a visit to their gym, or a gym workout from a watch
// (`trainingDays` in repo.ts): one meaning for the streak, a perfect week and a month.
import { MONTH_BADGE_DAYS, PERFECT_WEEK_MOST_DAYS, type MonthBadge } from "@app/shared";
import { dayDiff, mondayOf } from "./streak.js";

export const perfectAt = (plannedDays: number): number => Math.min(plannedDays, PERFECT_WEEK_MOST_DAYS);

/** How many different days fall in each group. */
function countBy(days: readonly string[], group: (day: string) => string): Map<string, number> {
  const out = new Map<string, number>();
  for (const day of new Set(days)) out.set(group(day), (out.get(group(day)) ?? 0) + 1);
  return out;
}

export const daysByWeek = (days: readonly string[]): Map<string, number> => countBy(days, mondayOf);

const monthOf = (day: string): string => day.slice(0, 7);

/** The days of a month after this one. */
function daysAfter(today: string): number {
  const [year, month] = today.split("-").map(Number);
  return dayDiff(today, new Date(Date.UTC(year ?? 0, month ?? 1, 0)).toISOString().slice(0, 10));
}

/** The Month Badge: this month's training days so far, and every month that earned it, the newest first. */
export function monthBadge(days: readonly string[], today: string): MonthBadge {
  const byMonth = countBy(days, monthOf);
  const now = monthOf(today);
  return {
    needed: MONTH_BADGE_DAYS,
    now: { month: now, days: byMonth.get(now) ?? 0, left: daysAfter(today) + (days.includes(today) ? 0 : 1) },
    earned: [...byMonth]
      .filter(([, n]) => n >= MONTH_BADGE_DAYS)
      .map(([month, n]) => ({ month, days: n }))
      .sort((a, b) => b.month.localeCompare(a.month)),
  };
}

/** The planned days each trained week is judged by; null where the person had answered no number, and the week is then never
 *  judged by a later one. A week keeps what it was first given; this week follows the person's answer until it is perfect, so
 *  that a number changed later never makes an old week perfect or takes one away. */
export function plannedByWeek(
  byWeek: ReadonlyMap<string, number>,
  kept: ReadonlyMap<string, number | null>,
  planned: number | null,
  thisWeek: string,
): Map<string, number | null> {
  const out = new Map(kept);
  for (const [week, days] of byWeek) {
    const had = kept.get(week);
    if (had === undefined) out.set(week, planned);
    else if (week === thisWeek && planned !== null && (had === null || days < perfectAt(had))) out.set(week, planned);
  }
  return out;
}

export function perfectWeeks(byWeek: ReadonlyMap<string, number>, planned: ReadonlyMap<string, number | null>): string[] {
  return [...byWeek]
    .filter(([week, days]) => {
      const need = planned.get(week) ?? null;
      return need !== null && days >= perfectAt(need);
    })
    .map(([week]) => week);
}

/** What one workout made of its week: whether it was the one that made the week count, and the one that made it perfect.
 *  `before`: the week's training days as they stood when it was SAVED, since that is when the week's XP is given, whatever
 *  was done first: a workout saved after a visit is never told the points the visit brought. */
export function madeWeek(before: readonly string[], ownDay: string, plannedDays: number | null): { counted: boolean; perfect: boolean } {
  const days = new Set(before);
  const counted = days.size === 0;
  if (plannedDays === null) return { counted, perfect: false };
  const need = perfectAt(plannedDays);
  return { counted, perfect: days.size < need && days.add(ownDay).size >= need };
}
