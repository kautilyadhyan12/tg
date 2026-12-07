// What a run's share card says (ROADMAP Stage 5 39a; Kd's drawing, `rulings/2026-12-06-39-share-plan.md`): the
// distance always, then each number the run keeps, one short word under each; and the record it holds, in gold. Pure, so
// the card and its tests read the same answer, and the card's numbers are the run page's own (`runWords`). What every
// card shares (the title, the day, the business's name) is in `card.ts`.
import type { RunDetail, RunRecordKind, Units } from "@app/shared";
import { recordName, shownKinds } from "../running/runRecords";
import { climbNumber, clock, distance, pace, unitWord } from "../running/runWords";
import { cardDay, type CardFacts, type CardNumber } from "./card";

// The records a card may name, the most to tell first: the longer a fastest distance, the bigger the feat; the longest
// run last, since a first run holds it at any length.
const RECORD_ORDER: readonly RunRecordKind[] = ["k10", "k5", "mile", "k1", "longest"];

/** "Your fastest 5K", "Your fastest mile", "Your longest run": the record the run holds now that tells the most, of the
 *  ones the person's own units show (the mile in miles, the 1K in kilometres); never indoors (Kd, 2026-11-28). */
export function cardRecord(records: readonly RunRecordKind[], indoor: boolean, units: Units): string | null {
  if (indoor) return null;
  const shown = new Set(shownKinds(units));
  const kind = RECORD_ORDER.find((k) => shown.has(k) && records.includes(k));
  if (kind === undefined) return null;
  const name = recordName(kind);
  return `Your ${name.charAt(0).toLowerCase()}${name.slice(1)}`;
}

/** A run's card's own title, as Edit card starts it: the run's name. */
export const runCardTitle = (run: Pick<RunDetail, "name">): string => run.name;

/** A saved run's card: its numbers as the run's page shows them, each only where the run keeps it. */
export function runCardFacts(run: RunDetail, units: Units): CardFacts {
  const numbers: CardNumber[] = [{ key: "time", value: clock(run.durationS), word: "Time", name: "Time" }];
  // The run's page's own pace: none under 50 m, and none a person could not walk.
  const perUnit = pace(run.durationS, run.distanceM < 50 ? 0 : run.distanceM, units);
  if (perUnit !== "--:--") numbers.push({ key: "pace", value: perUnit, word: units === "imperial" ? "Per mi" : "Per km", name: "Pace" });
  if (run.kcalPoint !== null && run.kcalPoint > 0) numbers.push({ key: "kcal", value: run.kcalPoint.toLocaleString("en-US"), word: "Kcal", name: "Calories" });
  if (!run.indoor && run.climbM !== null) {
    numbers.push({ key: "climb", value: climbNumber(run.climbM, units).toLocaleString("en-US"), word: units === "imperial" ? "ft climbed" : "m climbed", name: "Climbed" });
  }
  if (run.heartAvg !== null) numbers.push({ key: "heart", value: String(run.heartAvg), word: "bpm", name: "Heart rate" });
  return {
    day: cardDay(new Date(run.startedAt)),
    first: { value: distance(run.distanceM, units), word: unitWord(units) },
    numbers,
    record: cardRecord(run.records, run.indoor, units),
  };
}
