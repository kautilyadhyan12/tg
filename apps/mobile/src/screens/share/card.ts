// What every share card says, whatever was shared (ROADMAP Stage 5 39a, 39b and 39c; Kd's drawing, `rulings/2026-12-06-39-share-plan.md`):
// the main number always, then each number the person has not turned off, one short word under each; the record, in gold;
// the title and its day; and the name of the business the person is a member of. Pure, so the cards and their tests read
// the same answer. A run's numbers are in `runCard.ts`, a workout's in `workoutCard.ts`, a meal's in `mealCard.ts`.
import type { MyOrg } from "@app/shared";
import { count } from "../dashboard/words";
import { runWhen } from "../running/runWords";

/** A number the person may turn off in Edit card: a run's, a workout's and a meal's. The main number (a run's distance, a
 *  workout's time, a meal's calories) is never one of them (Kd, 2026-12-06). */
export type CardNumberKey = "time" | "pace" | "kcal" | "climb" | "heart" | "exercises" | "sets" | "lifted" | "form" | "protein" | "carbs" | "fat";
/** What Edit card can turn off: a number, the record's line, or a meal's foods. Never the main number, never the business's
 *  name. */
export type CardPart = CardNumberKey | "record" | "foods";

export interface CardNumber {
  key: CardNumberKey;
  /** "28:41". */
  value: string;
  /** The one short word under it: "Time", "Per km", "Kcal", "Sets", "kg lifted". */
  word: string;
  /** Its switch's name in Edit card: "Time", "Pace", "Calories", "Weight lifted". */
  name: string;
}

/** Every card's facts but its title, which the person may change: Edit card starts it at the card's own name (`runCardTitle`,
 *  `workoutCardTitle`, `mealCardTitle`, read by the Share page alone, round one's L2). */
export interface CardFacts {
  /** "Sat 5 Dec", the day it was done, in the phone's own time, as its page says it. */
  day: string;
  /** The main number, always shown: a run's distance with "km" under it, a workout's time with "Time", a meal's calories
   *  with "kcal". `said` is how a screen reader says it, where the card's own writing would read wrong ("~462"). */
  first: { value: string; word: string; said?: string };
  /** Every other number it keeps, in the drawing's order. */
  numbers: CardNumber[];
  /** "Your fastest 5K", "New record: Bench Press 60 kg": the record's line, if any. */
  record: string | null;
  /** A meal's foods, by the names its box gives them; a run and a workout have none. */
  foods?: readonly string[];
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

/** The title the card shows: what Edit card holds, which starts as the card's own name; none once the person empties it,
 *  the day then standing alone (Kd, 39c's click-through: *"i removed the complete name and gave nothing [press] done but leg
 *  day was still there"*). */
export const cardTitle = (choice: CardChoice): string => shortTitle(choice.title);

/** The numbers left on the card once the person's choices are taken. */
export const shownNumbers = (facts: CardFacts, choice: CardChoice): CardNumber[] => facts.numbers.filter((n) => !choice.hidden.has(n.key));

/** The record's line, unless the person turned it off. */
export const shownRecord = (facts: CardFacts, choice: CardChoice): string | null => (choice.hidden.has("record") ? null : facts.record);

/** The most lines a meal's foods take on its card: past that it says how many foods (`rulings/2026-12-06-39-share-plan.md`). */
export const FOODS_MOST_LINES = 4;

/** A meal's foods in one line, as the drawing writes them: "BBQ ribs · Roasted potatoes · Salad". */
export const foodsWords = (foods: readonly string[]): string => foods.join(" · ");

/** "3 foods". */
export const foodsCount = (n: number): string => `${count(n)} ${n === 1 ? "food" : "foods"}`;

/** The foods' line on a meal's card: every food while they fit in `FOODS_MOST_LINES` lines, else how many; none for a run,
 *  a workout, or when the person turned it off. */
export function shownFoods(facts: CardFacts, choice: CardChoice, fits: boolean): string | null {
  if (facts.foods === undefined || facts.foods.length === 0 || choice.hidden.has("foods")) return null;
  return fits ? foodsWords(facts.foods) : foodsCount(facts.foods.length);
}

export interface CardBusiness {
  id: string;
  name: string;
}

/** The businesses whose name the person's cards may carry: only those they are a member of now, in the order their Gym
 *  tab lists them. A business they only work at, one that removed them, or one that has closed (39e's security pass, L4) is
 *  never on a card (Kd, 2026-12-06: the business's name is for its members). */
export const cardBusinesses = (orgs: readonly MyOrg[]): CardBusiness[] =>
  orgs.filter((org) => org.isMember && org.status === "active" && org.name.trim() !== "").map((org) => ({ id: org.id, name: org.name.trim() }));

/** The business on the card: the one the person picked while they are still its member, else their first. Never off
 *  (Kd, 2026-12-06: *"business name should not be off"*). */
export const cardBusiness = (businesses: readonly CardBusiness[], picked: string | null): CardBusiness | null =>
  businesses.find((b) => b.id === picked) ?? businesses[0] ?? null;
