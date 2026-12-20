import type { DietPlanMeal, LowestKcal, MyGymMealPlan, MyGymMealPlansResponse } from "@app/shared";
import { count } from "../dashboard/words";

// The plan a gym gave the person, as the phone draws it (ROADMAP Stage 5 31g; spec Part 6 §16.6): as
// the gym wrote it, with who wrote it, never changed on the phone.

export type GymOfMine = MyGymMealPlansResponse["gyms"][number];

/** Who wrote it: "By Sam". The plan's own name stands alone for a writer whose account is gone. */
export const writtenByLine = (plan: Pick<MyGymMealPlan, "name" | "writtenBy">): string =>
  plan.writtenBy === null ? plan.name : `${plan.name} · By ${plan.writtenBy}`;

export const noGymPlanLine = (gymName: string): string => `${gymName} hasn’t given you a meal plan.`;

/** The one line beside a day under the least this person may eat (RULINGS 2026-09-07). */
export function underLine(under: LowestKcal | null): string | null {
  if (under === null) return null;
  return under.why === "floor"
    ? `This day is under ${count(under.kcal)} kcal. Eating less than ${count(under.kcal)} kcal a day isn’t recommended.`
    : `This day is under ${count(under.kcal)} kcal, the amount that keeps your weight. Your plan has no calorie cut, so eat at least that.`;
}

/** A gym's meal as the plan's screens draw a meal: as the gym wrote it, with the foods the person's diet
 *  doesn't eat named, to say so only. */
export const gymMeal = (meal: MyGymMealPlan["days"][number]["meals"][number]): DietPlanMeal => ({ ...meal });

/** The foods of a gym's meal the app cannot check against a diet (food hunt F1): only a food of the app's
 *  own list carries one, so a USDA food, a packed product or a coach's own food is never checked. Named
 *  for a person whose diet is not "eats everything", the one person the plan gives the label line to; a
 *  food already named as not in their diet is not named again. Worked out here, from what the reply
 *  already carries, so the app testers hold reads the same reply. */
export function notCheckedFoods(meal: Pick<DietPlanMeal, "items" | "outsideDiet">, labelCaution: string | null): string[] {
  if (labelCaution === null) return [];
  const named = new Set(meal.outsideDiet);
  return [...new Set(meal.items.filter((i) => i.nutritionSource !== "curated").map((i) => i.name))].filter((name) => !named.has(name));
}

/** The note under a meal with foods the app has no diet info for: a plain fact and who to ask, as nutrition
 *  apps say it, never a warning against the gym's plan (Kd at 33g's click-through: the first words read as
 *  casual, and as if following the gym were dangerous). */
export const notCheckedLine = (foods: readonly string[], gymName: string, named: (foods: readonly string[]) => string = (all) => all.join(", ")): string | null =>
  foods.length === 0 ? null : `Diet info isn’t available for ${named(foods)}. Ask ${gymName} if it suits your diet.`;

/** A gym's day with no meals, on Food and the Dashboard alike (food hunt F2). */
export const GYM_NOTHING_TODAY = "No meals in this plan today.";

/** The email to the gym, already about the plan: "Meal plan", "Run plan" (37w). */
export const planEmail = (href: string, subject: string): string => (href.startsWith("mailto:") ? `${href}?subject=${encodeURIComponent(subject)}` : href);
export const mealPlanEmail = (href: string): string => planEmail(href, "Meal plan");
