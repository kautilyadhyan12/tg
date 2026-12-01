// The food search's packaged products, from our own copy of the lists (ROADMAP Stage 5 33b-iii-d).
// Nothing leaves the server. Each product is priced by the rule a barcode is (`packagedFoodOf`), so a pick
// costs what it was shown at, and one listed twice shows once.
import type { Sql } from "postgres";
import type { FoodReference, FoodSearchProvider } from "./openfoodfacts.adapter.js";
import { packagedCodesFor, packagedRowsForCodes } from "./packagedRepo.js";
import { isDoubtful, packagedFoodOf } from "./packagedRows.js";

/** How many are read for each place on the page: the same product is often listed under several codes. */
const READ_PER_PLACE = 4;

export function createPackagedSearch(sql: Sql): FoodSearchProvider {
  return {
    async search(query, limit) {
      const codes = await packagedCodesFor(sql, query, limit * READ_PER_PLACE);
      const rows = await packagedRowsForCodes(sql, codes);
      // Where each product, by its name and rounded calories, sits in the list.
      const seen = new Map<string, number>();
      const foods: { food: FoodReference; sinks: boolean; listsAllergens: boolean }[] = [];
      for (const code of codes) {
        const found = packagedFoodOf(rows.off.get(code) ?? null, rows.usda.get(code) ?? null);
        if (found === null) continue;
        const same = `${found.food.name.toLowerCase()}|${String(Math.round(found.food.kcal))}`;
        const shown = { food: { ...found.food, canonical: `off_${code}`, packaged: { check: found.check, allergens: found.allergens, mayContain: found.mayContain, listedAsTyped: found.listedAsTyped, allergensFrom: found.allergensFrom } }, sinks: isDoubtful(found), listsAllergens: found.allergens.length + found.mayContain.length + found.listedAsTyped.length > 0 };
        const at = seen.get(same);
        if (at === undefined) {
          seen.set(same, foods.length);
          foods.push(shown);
        } else if (shown.listsAllergens && foods[at]?.listsAllergens === false) {
          // Of two codes alike, the one that says what it contains (the food hunt's E8), in the first's place.
          foods[at] = shown;
        }
      }
      // The other list can put a row right, so this is decided on what will be shown, not on the row.
      return [...foods.filter((f) => !f.sinks), ...foods.filter((f) => f.sinks)].slice(0, limit).map((f) => f.food);
    },
  };
}
