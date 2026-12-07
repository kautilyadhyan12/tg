// What every share card says, whatever was shared (ROADMAP Stage 5 39a and 39b; Kd's drawing, `rulings/2026-12-06-39-share-plan.md`):
// the main number always, then each number the person has not turned off, one short word under each; the record, in gold;
// the title and its day; and the name of the business the person is a member of. Pure, so the cards and their tests read
// the same answer. A run's numbers are in `runCard.ts`, a workout's in `workoutCard.ts`.
import type { MyOrg } from "@app/shared";
import { runWhen } from "../running/runWords";

/** A number the person may turn off in Edit card: a run's and a workout's. The main number (a run's distance, a workout's
 *  time) is never one of them (Kd, 2026-12-06). */
export type CardNumberKey = "time" | "pace" | "kcal" | "climb" | "heart" | "exercises" | "sets" | "lifted" | "form";
/** What Edit card can turn off: a number, or the record's line. Never the main number, never the business's name. */
export type CardPart = CardNumberKey | "record";

export interface CardNumber {
  key: CardNumberKey;
  /** "28:41". */
  value: string;
  /** The one short word under it: "Time", "Per km", "Kcal", "Sets", "kg lifted". */
  word: string;
  /** Its switch's name in Edit card: "Time", "Pace", "Calories", "Weight lifted". */
  name: string;
}

/** An exercise's line on the whole workout's card (39b): its name, its sets ("4 × 8 · 60 kg"), and whether it made a
 *  record. */
export interface CardListRow {
  key: string;
  name: string;
  amount: string;
  record: boolean;
}

/** The whole workout's card: every exercise while they fit, then how many more. */
export interface CardList {
  rows: CardListRow[];
  /** Exercises past the last line: "and 12 more exercises". */
  more: number;
  /** How many new records the workout's page lists: "2 new records". */
  records: number;
}

export interface CardFacts {
  /** The card's title to start with: the run's or the workout's own name. */
  title: string;
  /** "Sat 5 Dec", the day it was done, in the phone's own time, as its page says it. */
  day: string;
  /** The main number, always shown: a run's distance with "km" under it, a workout's time with "Time". */
  first: { value: string; word: string };
  /** Every other number it keeps, in the drawing's order. */
  numbers: CardNumber[];
  /** "Your fastest 5K", "New record: Bench Press 60 kg": the record's line, if any. */
  record: string | null;
  /** A workout's every exercise, for its own card; null for a run. */
  list: CardList | null;
}

/** What the person changed in Edit card. */
export interface CardChoice {
  title: string;
  hidden: ReadonlySet<CardPart>;
}

/** "Sat 5 Dec" of "Sat 5 Dec · 7:12 am": the day, in the phone's own time. */
export const cardDay = (at: Date): string => runWhen(at).split(" · ")[0] ?? "";

/** The longest title a card takes, so the title and its day fit the card's left side in its small capitals (a run's or a
 *  workout's own name may be 60). */
export const CARD_TITLE_MOST = 32;

/** A title no longer than the card takes: a longer one ends at its last whole word with "…", never mid-word (39a round
 *  one, L1). */
export function shortTitle(title: string): string {
  const whole = title.trim();
  if (whole.length <= CARD_TITLE_MOST) return whole;
  const cut = whole.slice(0, CARD_TITLE_MOST - 1);
  // A word that ends just where the room does is whole: kept.
  if (whole.charAt(CARD_TITLE_MOST - 1) === " ") return `${cut.trimEnd()}…`;
  const space = cut.lastIndexOf(" ");
  return `${(space >= CARD_TITLE_MOST / 2 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

/** The title the card shows: what the person typed, or the card's own name when they emptied it. */
export const cardTitle = (facts: CardFacts, choice: CardChoice): string => {
  const typed = choice.title.trim();
  return shortTitle(typed === "" ? facts.title : typed);
};

/** The numbers left on the card once the person's choices are taken. */
export const shownNumbers = (facts: CardFacts, choice: CardChoice): CardNumber[] => facts.numbers.filter((n) => !choice.hidden.has(n.key));

/** The record's line, unless the person turned it off. */
export const shownRecord = (facts: CardFacts, choice: CardChoice): string | null => (choice.hidden.has("record") ? null : facts.record);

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
