import { useMemo } from "react";
import { startOfDay, wholeDaySums, type Sums } from "../food/day";
import { dayRows, useDayMeals } from "../food/dayRows";
import { useMealOutbox } from "../food/MealOutbox";

/** `sums` null: a meal of today is not in the numbers yet, so what was eaten is not known. */
export type EatenToday = { kind: "loading" } | { kind: "failed" } | { kind: "ok"; sums: Sums | null };

const NO_SETTLE = () => undefined;

/** What the person has eaten today, for the Dashboard's plate (43h): the same meals Food's own page reads, on the phone's
 *  own day, with the ones just logged here that the server does not have yet. */
export function useEatenToday(now: Date): { eaten: EatenToday; again: () => void } {
  const { view } = useMealOutbox();
  const dayStart = startOfDay(now).getTime();
  const day = useMemo(() => new Date(dayStart), [dayStart]);
  // The Food page is the one that tells the outbox a read has caught up.
  const { read, again } = useDayMeals(day, view.sent, NO_SETTLE);
  const rows = dayRows(read, view, day);
  if (read.kind !== "ok" || rows === null) return { eaten: { kind: read.kind === "failed" ? "failed" : "loading" }, again };
  return { eaten: { kind: "ok", sums: wholeDaySums(read, rows) }, again };
}
