import { useMemo } from "react";
import { inDay, startOfDay, wholeDaySums, type DayShort, type Sums } from "../food/day";
import { dayRows, useDayMeals, type DayMeals } from "../food/dayRows";
import { useMealOutbox } from "../food/MealOutbox";

/** `short`: a meal of today is not in the numbers, and why, so what was eaten is not known. */
export type EatenToday = { kind: "loading" } | { kind: "failed" } | { kind: "ok"; sums: Sums } | { kind: "short"; why: DayShort };

/** What the person has eaten today, for the Dashboard's plate (43h): the same meals Food's own page reads, on the phone's
 *  own day, with the ones just logged here that the server does not have yet. `meals`: that one reading, for the
 *  Recommended box too. */
export function useEatenToday(now: Date): { eaten: EatenToday; meals: DayMeals } {
  const { view } = useMealOutbox();
  const dayStart = startOfDay(now).getTime();
  const day = useMemo(() => new Date(dayStart), [dayStart]);
  const meals = useDayMeals(day);
  const { read } = meals;
  const rows = dayRows(read, view, day);
  if (read.kind !== "ok" || rows === null) return { eaten: { kind: read.kind === "failed" ? "failed" : "loading" }, meals };
  const whole = wholeDaySums(read, { unseen: view.since(read.upTo).unseen, refused: view.refused.filter((r) => r.takenAt === undefined || inDay(r.takenAt, day)).length }, rows);
  return { eaten: "sums" in whole ? { kind: "ok", sums: whole.sums } : { kind: "short", why: whole.short }, meals };
}
