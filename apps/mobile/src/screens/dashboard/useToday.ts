import { useEffect, useState } from "react";
import type { ProgressTrend, RunPage } from "@app/shared";
import { useZone } from "../../session/TimeZoneSync";
import type { Read } from "./useRead";
import { msToNextDay, todayTotals, weekOf, type TodayTotals } from "./words";

/** One of the Dashboard's reads, with which read it shows (`useRead`). */
interface ReadOf<T> { read: Read<T>; again: () => void; begun: () => number; shownFrom: number; failedFrom: number }

/** Moves at each midnight the Dashboard is on screen, so "Today" never holds yesterday's numbers (43a). Off screen it
 *  waits for nothing: coming back draws and reads the page again by itself. */
export function useDayTurned(running: boolean): number {
  const [turned, setTurned] = useState(0);
  useEffect(() => {
    if (!running) return;
    const timer = setTimeout(() => {
      setTurned((n) => n + 1);
    }, msToNextDay(new Date()));
    return () => {
      clearTimeout(timer);
    };
  }, [running, turned]);
  return turned;
}

export interface Today {
  /** Null while it is not known. `sums` null: the runs of the day are not known yet. */
  totals: TodayTotals | null;
  failed: boolean;
  sumsFailed: boolean;
  again: () => void;
}

/** Today's numbers from the week's read and the run list, shown only when both tell the same day: never before the
 *  server keys days by the phone's zone, never from a reply it keyed by the zone before, and never when the two do not
 *  hold the same runs (one read again and the other not). Then both are read once more; if they still differ, the boxes
 *  say they couldn't load. */
export function useToday(week: ReadOf<ProgressTrend>, runs: ReadOf<RunPage>, now: Date): Today {
  const zone = useZone();
  // The reads already sent when the zone was saved: theirs are the days of the zone before.
  const [old, setOld] = useState({ saved: zone.saved, week: 0, runs: 0 });
  if (old.saved !== zone.saved) setOld({ saved: zone.saved, week: week.begun(), runs: runs.begun() });
  const [tried, setTried] = useState(false);

  const weekNow = week.read.kind === "ok" && week.shownFrom > old.week ? week.read.data : null;
  const runsNow = runs.read.kind === "ok" && runs.shownFrom > old.runs ? runs.read.data.items : null;
  const settled = (one: { begun: () => number; shownFrom: number; failedFrom: number }) => Math.max(one.shownFrom, one.failedFrom) >= one.begun();
  const bothSettled = settled(week) && settled(runs);
  const today = weekOf(now).find((day) => day.today)?.key ?? "";
  const totals = zone.kept === "kept" && weekNow !== null ? todayTotals(weekNow, runsNow, today) : null;
  const apart = zone.kept === "kept" && weekNow !== null && totals === null;

  const weekAgain = week.again;
  const runsAgain = runs.again;
  useEffect(() => {
    if (apart && bothSettled && !tried) {
      setTried(true);
      weekAgain();
      runsAgain();
    } else if (totals !== null && tried) setTried(false);
  }, [apart, bothSettled, tried, totals, weekAgain, runsAgain]);

  const failed = zone.kept === "failed" || (weekNow === null && week.failedFrom > old.week && settled(week)) || (apart && bothSettled && tried);
  const runsFailed = runsNow === null && runs.failedFrom > old.runs && settled(runs);
  return {
    totals,
    failed,
    sumsFailed: failed || (totals !== null && totals.sums === null && runsFailed),
    again: () => {
      zone.check();
      weekAgain();
      runsAgain();
    },
  };
}
