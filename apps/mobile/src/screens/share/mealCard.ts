// What a meal's share card says (ROADMAP Stage 5 39c; Kd's drawing, `rulings/2026-12-06-39-share-plan.md`): its calories
// always, then its protein, carbs and fat, one short word under each; the meal's name ("Dinner") and its day; and its foods
// while they fit in four lines, else how many. Read from the meal as its box on the Food page shows it, through the same
// `mealNumbers`, so every number is that box's. Pure.
//
// THE WORST THING HERE: a card that says something false about a person's meal: numbers or foods its own box does not
// show, a meal's numbers from before a change still waiting to be sent, or the scan's estimate shown as an exact count.
import type { Meal, MealItem, MealType } from "@app/shared";
import { mealNumbers, mealTypeName } from "../food/day";
import { foodTitle, type Row } from "../food/rows";
import { cardDay, type CardFacts } from "./card";

/** A meal as it is shared: one the account holds, with its numbers, and nothing about it waiting to be sent. */
export interface MealShared {
  id: string;
  section: MealType;
  takenAt: string;
  items: readonly MealItem[];
  totals: Meal["totals"];
}

/** The meal on the Food page as it can be shared, or null while it cannot: still waiting to be sent, or a change to it
 *  still waiting (its box then shows numbers the account does not hold yet), or with no numbers or foods. */
export function mealToShare(row: Row): MealShared | null {
  if (row.waiting || row.saved === null || row.foodsChange !== null || row.totals === null || row.items === null || row.items.length === 0) return null;
  return { id: row.id, section: row.section, takenAt: row.takenAt, items: row.items, totals: row.totals };
}

/** A meal's card's own title, as Edit card starts it: which of the day's meals it is, as the drawing's "Dinner". */
export const mealCardTitle = (meal: Pick<MealShared, "section">): string => mealTypeName(meal.section);

/** A meal's card: its calories, then protein, carbs and fat as its box writes them. A scan's estimate reads "~462", where
 *  the box reads "about 462 kcal". */
export function mealCardFacts(meal: MealShared): CardFacts {
  const n = mealNumbers(meal.totals, meal.items);
  return {
    day: cardDay(new Date(meal.takenAt)),
    first: { value: `${n.about ? "~" : ""}${n.kcal}`, word: "kcal", said: `${n.about ? "about " : ""}${n.kcal} kcal` },
    numbers: [
      { key: "protein", value: n.proteinG, word: "g protein", name: "Protein" },
      { key: "carbs", value: n.carbsG, word: "g carbs", name: "Carbs" },
      { key: "fat", value: n.fatG, word: "g fat", name: "Fat" },
    ],
    record: null,
    foods: meal.items.map(foodTitle),
  };
}
