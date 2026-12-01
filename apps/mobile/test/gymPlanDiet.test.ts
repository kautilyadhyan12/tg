// The food hunt's F1 (2026-11-30): a gym's meal plan showed a vegetarian "Chicken, broiler, breast" with Log meal
// and no word, because only a food of the app's own list carries a diet. The worst thing: a vegetarian logs meat
// their gym's plan handed them. The names below are real ones, read from this folder's own USDA table and packed
// food list on 2026-12-01, never from the app's own list.
import { describe, expect, it } from "vitest";
import { DIET_LABEL_CAUTION, type DietPlanMeal } from "@app/shared";
import { notCheckedFoods, notCheckedLine } from "../src/screens/food/gymPlanRules";

type Source = DietPlanMeal["items"][number]["nutritionSource"];
const food = (name: string, nutritionSource: Source) => ({ name, nutritionSource }) as DietPlanMeal["items"][number];
const meal = (outsideDiet: string[], ...items: DietPlanMeal["items"]) => ({ items, outsideDiet });

const USDA_CHICKEN = "Chicken, broilers or fryers, breast, meat and skin, cooked, roasted";
const USDA_SALMON = "Fish, salmon, king, chinook, liver (Alaska Native)";
const USDA_BROCCOLI = "Broccoli, raw";
const PACKED_NUGGETS = "Organic Chicken Nuggets · Trader Joe’s";
const PACKED_JERKY = "Original Natural Beef Jerky · Trader Joes";
const PACKED_GELATIN = "Gelatin Family Pack · D'sabor";

describe("the worst thing: a vegetarian is never handed meat from a gym's plan unsaid", () => {
  it.each([
    ["a USDA chicken", food(USDA_CHICKEN, "usda"), [USDA_CHICKEN]],
    ["a USDA fish", food(USDA_SALMON, "usda"), [USDA_SALMON]],
    ["packed chicken nuggets", food(PACKED_NUGGETS, "openfoodfacts"), [PACKED_NUGGETS]],
    ["packed beef jerky", food(PACKED_JERKY, "openfoodfacts"), [PACKED_JERKY]],
    // Gelatin is an animal food whose name says no meat: no list of words would have caught it.
    ["packed gelatin, no meat word in its name", food(PACKED_GELATIN, "openfoodfacts"), [PACKED_GELATIN]],
    ["a coach's own food", food("Coach Sam's chicken wrap", "own"), ["Coach Sam's chicken wrap"]],
    ["a label read from a photo", food("Protein bar", "label"), ["Protein bar"]],
    ["the scanner's estimate", food("Mutton curry", "estimate"), ["Mutton curry"]],
    // Not checked is not "not in your diet": a vegetable from USDA is named too, and the line says only that.
    ["a USDA vegetable", food(USDA_BROCCOLI, "usda"), [USDA_BROCCOLI]],
    ["a food of the app's own list, which the server checks", food("Paneer", "curated"), []],
  ])("%s", (_case, item, named) => {
    expect(notCheckedFoods(meal([], item), DIET_LABEL_CAUTION)).toEqual(named);
  });

  it("says the foods in one line, each once, never one already said as not in their diet", () => {
    const m = meal(["Chicken tikka"], food("Chicken tikka", "curated"), food(USDA_CHICKEN, "usda"), food(USDA_CHICKEN, "usda"), food("Rice", "curated"), food(PACKED_JERKY, "openfoodfacts"));
    const foods = notCheckedFoods(m, DIET_LABEL_CAUTION);
    expect(foods).toEqual([USDA_CHICKEN, PACKED_JERKY]);
    // A plain fact and who to ask, never a warning against the gym's plan (Kd, 33g's click-through).
    expect(notCheckedLine(foods, "Iron House")).toBe(`Diet info isn’t available for ${USDA_CHICKEN}, ${PACKED_JERKY}. Ask Iron House if it suits your diet.`);
  });

  it("is said to nobody who eats everything (their plan has no label line), and a meal of the app's own foods has no line", () => {
    expect(notCheckedFoods(meal([], food(USDA_CHICKEN, "usda")), null)).toEqual([]);
    expect(notCheckedLine(notCheckedFoods(meal([], food("Paneer", "curated"), food("Rice", "curated")), DIET_LABEL_CAUTION), "Iron House")).toBeNull();
  });
});
