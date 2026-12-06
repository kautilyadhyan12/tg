// What a run's share card says (ROADMAP Stage 5 39a; Kd's drawing, `rulings/2026-12-06-39-share-plan.md`): the
// distance always, then each number the run keeps and the person has not turned off, one short word under each; the
// record it holds, in gold; its title and day; and the name of the business the person is a member of. Pure, so the
// card and its tests read the same answer, and the card's numbers are the run page's own (`runWords`).
import type { MyOrg, RunDetail, RunRecordKind, Units } from "@app/shared";
import { recordName, shownKinds } from "../running/runRecords";
import { climbNumber, clock, distance, pace, runWhen, unitWord } from "../running/runWords";

/** A number the person may turn off in Edit card. The distance is never one of them (Kd, 2026-12-06). */
export type CardNumberKey = "time" | "pace" | "kcal" | "climb" | "heart";
/** What Edit card can turn off: a number, or the record's line. Never the distance, never the business's name. */
export type CardPart = CardNumberKey | "record";

export interface CardNumber {
  key: CardNumberKey;
  /** "28:41". */
  value: string;
  /** The one short word under it: "Time", "Per km", "Kcal", "m climbed", "bpm". */
  word: string;
  /** Its switch's name in Edit card: "Time", "Pace", "Calories", "Climbed", "Heart rate". */
  name: string;
}

export interface RunCardFacts {
  /** The card's title to start with: the run's own name. */
  title: string;
  /** "Sat 5 Dec", the day it was run, in the phone's own time, as the run's page says it. */
  day: string;
  /** The main number, always shown: the distance, and "km" or "mi" under it. */
  first: { value: string; word: string };
  /** Every other number the run keeps, in the drawing's order. */
  numbers: CardNumber[];
  /** "Your fastest 5K": the record the run holds now, if any. */
  record: string | null;
}

/** What the person changed in Edit card. */
export interface CardChoice {
  title: string;
  hidden: ReadonlySet<CardPart>;
}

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

/** "Sat 5 Dec · 7:12 am" without its time. */
const dayOf = (at: Date): string => runWhen(at).split(" · ")[0] ?? "";

/** A saved run's card: its numbers as the run's page shows them, each only where the run keeps it. */
export function runCardFacts(run: RunDetail, units: Units): RunCardFacts {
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
    title: run.name,
    day: dayOf(new Date(run.startedAt)),
    first: { value: distance(run.distanceM, units), word: unitWord(units) },
    numbers,
    record: cardRecord(run.records, run.indoor, units),
  };
}

/** The longest title a card takes, so the title and its day fit the card's left side in its small capitals (a run's own
 *  name may be 60). */
export const CARD_TITLE_MOST = 32;

/** A title no longer than the card takes: a longer one ends at its last whole word with "…", never mid-word (round one,
 *  L1). */
export function shortTitle(title: string): string {
  const whole = title.trim();
  if (whole.length <= CARD_TITLE_MOST) return whole;
  const cut = whole.slice(0, CARD_TITLE_MOST - 1);
  // A word that ends just where the room does is whole: kept.
  if (whole.charAt(CARD_TITLE_MOST - 1) === " ") return `${cut.trimEnd()}…`;
  const space = cut.lastIndexOf(" ");
  return `${(space >= CARD_TITLE_MOST / 2 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

/** The title the card shows: what the person typed, or the run's own name when they emptied it. */
export const cardTitle = (facts: RunCardFacts, choice: CardChoice): string => {
  const typed = choice.title.trim();
  return shortTitle(typed === "" ? facts.title : typed);
};

/** The numbers left on the card once the person's choices are taken. */
export const shownNumbers = (facts: RunCardFacts, choice: CardChoice): CardNumber[] => facts.numbers.filter((n) => !choice.hidden.has(n.key));

/** The record's line, unless the person turned it off. */
export const shownRecord = (facts: RunCardFacts, choice: CardChoice): string | null => (choice.hidden.has("record") ? null : facts.record);

export interface CardBusiness {
  id: string;
  name: string;
}

/** The businesses whose name the person's cards may carry: only those they are a member of now, in the order their Gym
 *  tab lists them. A business they only work at, or one that removed them, is never on a card (Kd, 2026-12-06: the
 *  business's name is for its members). */
export const cardBusinesses = (orgs: readonly MyOrg[]): CardBusiness[] =>
  orgs.filter((org) => org.isMember && org.name.trim() !== "").map((org) => ({ id: org.id, name: org.name.trim() }));

/** The business on the card: the one the person picked while they are still its member, else their first. Never off
 *  (Kd, 2026-12-06: *"business name should not be off"*). */
export const cardBusiness = (businesses: readonly CardBusiness[], picked: string | null): CardBusiness | null =>
  businesses.find((b) => b.id === picked) ?? businesses[0] ?? null;
