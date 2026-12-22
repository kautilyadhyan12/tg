import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { foodWords } from "./foodWords";

// Kd, 2026-11-14 (32c, the Food tab redrawn): "be careful no existing features gets deleted". The words
// the Food tab had on master before 32c are kept in fixtures/food-words.json; each must still be on it.
// A word changed on purpose is named here with what took its place, from Kd's drawing.
const REPLACED: Readonly<Record<string, string>> = {
  // The week's box and its box from the bottom are now one Week tab (32c-i): the tab is its title.
  "This Week": "the Week tab",
  "See your week": "the Week tab",
  "Your Week in Food": "the Week tab",
  // The box's "Line: your daily target, 2,300 kcal today" is the Week tab's same line, its unit read from the figure.
  "kcal today": "the Week tab's \"Line: your daily target, … {unit} today\"",
  // What to eat's box under its tab had its own title (32c-ii-b, drawings 5b and 5c): the What to eat tab is its title.
  "What to eat next": "the What to eat tab",
  // A scanner that will not mend never says "later" (33d, the food hunt's A2): what is wrong, and the search or the barcode instead.
  // One sentence, one spelling: the server writes it with the curly apostrophe (33e round one, Low 3).
  "This meal couldn't be saved. Add it again.": "\"This meal couldn’t be saved. Add it again.\"",
  // A plan's day under the least a person may eat keeps its warning in the words nutrition apps use (Kd, 33g's click-through).
  "kcal, the least we plan for anyone.": "\"This day is under {kcal} kcal. Eating less than {kcal} kcal a day isn’t recommended.\"",
  "kcal, what keeps your weight. Eat at least that.": "\"This day is under {kcal} kcal, the amount that keeps your weight. Your plan has no calorie cut, so eat at least that.\"",
  "Photo scanning isn’t available right now. Try again later.": "\"Photo scanning isn’t working right now. Search for the food or scan its barcode instead.\" and the pause's \"… Try again in a few minutes, or search for the food.\"",
  // The camera's line says which scans are gone and the day more come (21i-ii, Kd's drawing of 2026-12-15, after "are the
  // wordin misleading and vague"): "No photo scans left today. More tomorrow." or "… this month. More on 1 January.".
  // "No photo scans left." is said again for a business's free trial (4a-i), whose scans do not come back by a date.
  "More next month.": "\"More on 1 January.\" and the rest of \"More {when}.\"",
  // When more come is the server's UTC day, said on the phone's calendar (21i-ii round one, H2): built, never written whole.
  "More tomorrow.": "\"More {tomorrow, later today or on 1 January}.\"",
  // A government food list is not named under each food (Kd, 2026-12-21, 43d: "no need to show usda uk in each and every
  // food"): its credit, "Food data from USDA FoodData Central, …", is behind the ⓘ under the list.
  USDA: "the credits behind the ⓘ under the list",
};

const before: readonly string[] = (JSON.parse(readFileSync(join(__dirname, "fixtures", "food-words.json"), "utf8")) as string[]).map((w) => w.trim()).filter((w) => w !== "");

describe("no word of the Food tab is lost (32c)", () => {
  it("every word it had before is still there, or was replaced on purpose", () => {
    const kept = new Set([...foodWords()].map((w) => w.trim()));
    const replaced = new Set(Object.keys(REPLACED).map((w) => w.trim()));
    // The whole words, never a part of another string: a word kept only inside a longer line is lost.
    const lost = before.filter((w) => !replaced.has(w) && !kept.has(w));
    expect(lost).toEqual([]);
  });

  it("a word named as replaced is really gone, so this list never hides a word that is still there", () => {
    const now = new Set([...foodWords()].map((w) => w.trim()));
    const stillThere = Object.keys(REPLACED).filter((w) => now.has(w.trim()));
    expect(stillThere).toEqual([]);
  });
});
