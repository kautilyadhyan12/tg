// ROADMAP Stage 5 33f — a label read as it is printed, and a pack's allergens kept when an edit takes its
// numbers away (the food hunt's E1 to E5, `reviews/food-bug-hunt-2026-11-30.md`). The wordings are the
// lists' own (`reviews/food-hunt-2026-11-30/labels.txt` measured them on real rows), with words the rules
// have never heard of beside them.
import { Readable } from "node:stream";
import { describe, expect, it } from "vitest";
import { offDailyLineSchema } from "@app/shared";
import { NO_LABEL, servingOf } from "../src/modules/nutrition/openfoodfacts.adapter.js";
import { packSize } from "../src/modules/nutrition/packSize.js";
import { offProductOfDaily, offRowOf, packagedFoodOf, type OffRow } from "../src/modules/nutrition/packagedRows.js";
import { linesOf, readDailyFile } from "../src/modules/nutrition/packagedSync.js";

const offRow = (over: Partial<OffRow>): OffRow => ({
  code: "8901063092617", name: "Test product", kcal: 500, proteinG: 10, carbsG: 60, fatG: 24,
  more: { fiberG: null, sugarsG: null, satFatG: null, unsatFatG: null, sodiumMg: null, potassiumMg: null, calciumMg: null, ironMg: null, magnesiumMg: null, vitaminDUg: null },
  servingSize: null, quantity: null, numbersFit: true, allergens: [], traces: [], listedAsTyped: [], ...over,
});

describe("a serving read as it is printed", () => {
  it.each<[string, number, string]>([
    // The usual spelling on Indian packs (E2).
    ["1 pack (25 gm)", 25, "pack"],
    ["25 gms", 25, "g"],
    ["30 grammes", 30, "g"],
    ["1 packet (30 GM)", 30, "packet"],
    // A count of items times the weight of one (E3): what the words say.
    ["2 x 15 g", 30, "g"],
    ["2 x 30 g", 60, "g"],
    ["2x15g", 30, "g"],
    ["3 × 20 gms", 60, "g"],
    ["6 x 25 g", 150, "g"],
    ["2 x 100 ml", 200, "ml"],
    // Real servings that must read as before.
    ["1 bar (40 g)", 40, "bar"],
    ["30g (2 tbsp)", 30, "2 tbsp"],
    ["12 fl oz (355 mL)", 355, "12 fl oz"],
    ["1 biscuit (12,5 g)", 12.5, "biscuit"],
    ["1 tbsp (15 ml)", 15, "tbsp"],
    ["100 g", 100, "g"],
    ["33 cl", 330, "ml"],
    ["1 grapefruit (123 g)", 123, "grapefruit"],
  ])("%s is %s g by %s", (printed, grams, unit) => {
    expect(servingOf(printed)).toMatchObject({ grams, unit });
  });

  it("says whether the serving was printed as a volume, which an oil's weight needs", () => {
    expect(servingOf("1 tbsp (15 ml)").volume).toBe(true);
    expect(servingOf("12 fl oz").volume).toBe(true);
    expect(servingOf("33 cl").volume).toBe(true);
    expect(servingOf("2 x 100 ml").volume).toBe(true);
    expect(servingOf("1 tbsp (14 g)").volume).toBe(false);
    expect(servingOf("2 x 15 g").volume).toBe(false);
  });

  it.each(["2 pcs", "approx. 3 pieces", "एक पैकेट", "1 портия", "0 x 15 g", "2 x 9000 g", "", "1 gummy bear"])(
    "%s is no label: 100 g by the gram, and never a throw",
    (printed) => {
      expect(servingOf(printed)).toBe(NO_LABEL);
    },
  );
});

describe("a pack's size read as it is printed", () => {
  it.each<[string, { grams: number; volume: boolean } | null]>([
    ["200 gm", { grams: 200, volume: false }],
    ["Net Wt. 200 gm", { grams: 200, volume: false }],
    ["500 gms", { grams: 500, volume: false }],
    ["200 g", { grams: 200, volume: false }],
    ["6 x 25 g", { grams: 150, volume: false }],
    ["1,5 l", { grams: 1500, volume: true }],
    ["100 g", { grams: 100, volume: false }],
    ["1 kg", { grams: 1000, volume: false }],
    // A separator before three digits is still not guessed at.
    ["1.000 g", null],
    ["200 unidades", null],
    ["एक पैकेट", null],
  ])("%s", (printed, whole) => {
    expect(packSize(printed)).toEqual(whole);
  });

  it("a whole pack is offered from a size printed in gm, and never one lighter than its serving", () => {
    expect(packagedFoodOf(offRow({ quantity: "200 gm", servingSize: "1 pack (25 gm)" }), null)?.food).toMatchObject({ serving: 25, unit: "pack", pack: { grams: 200, volume: false } });
    expect(packagedFoodOf(offRow({ quantity: "30 g", servingSize: "100 g" }), null)?.food.pack).toBeUndefined();
  });

  it("a product printed '2 x 15 g' starts at a serving of 30 g", () => {
    expect(packagedFoodOf(offRow({ servingSize: "2 x 15 g" }), null)?.food).toMatchObject({ serving: 30, unit: "g" });
  });
});

describe("a spoon of oil weighed as oil (E4)", () => {
  it("an oil served by '1 tbsp (15 ml)' at 884 kcal is 13.8 g, 122 kcal, as the label says", () => {
    const food = packagedFoodOf(offRow({ kcal: 884, proteinG: 0, carbsG: 0, fatG: 100, servingSize: "1 tbsp (15 ml)" }), null)?.food;
    expect(food).toMatchObject({ serving: 13.8, unit: "tbsp" });
    expect(Math.round(((food?.kcal ?? 0) * (food?.serving ?? 0)) / 100)).toBe(122);
  });

  it("a ghee or butter at 880 kcal and up is weighed so too; a drink, a syrup and a spoon in grams are not", () => {
    expect(packagedFoodOf(offRow({ kcal: 880, proteinG: 0, carbsG: 0, fatG: 99.6, servingSize: "1 tsp (5 ml)" }), null)?.food.serving).toBe(4.6);
    expect(packagedFoodOf(offRow({ kcal: 42, proteinG: 0, carbsG: 10.6, fatG: 0, servingSize: "330 ml" }), null)?.food.serving).toBe(330);
    expect(packagedFoodOf(offRow({ kcal: 300, proteinG: 0, carbsG: 75, fatG: 0, servingSize: "1 tbsp (15 ml)" }), null)?.food.serving).toBe(15);
    expect(packagedFoodOf(offRow({ kcal: 884, proteinG: 0, carbsG: 0, fatG: 100, servingSize: "1 tbsp (14 g)" }), null)?.food.serving).toBe(14);
  });
});

describe("energy typed by a volunteer (E5)", () => {
  const line = (nutrients: Record<string, { value: number; unit: string; source: string }>) =>
    offRowOf(offProductOfDaily(offDailyLineSchema.parse({ code: "8901063092617", product_name: "Biscuits", nutrition: { aggregated_set: { per: "100g", nutrients: { proteins: { value: 7, unit: "g", source: "packaging" }, carbohydrates: { value: 70, unit: "g", source: "packaging" }, fat: { value: 18, unit: "g", source: "packaging" }, ...nutrients } } } })));
  const kj = (value: number) => ({ "energy-kj": { value, unit: "kJ", source: "packaging" } });
  const kcal = (value: number) => ({ "energy-kcal": { value, unit: "kcal", source: "packaging" } });

  it.each<[string, Record<string, { value: number; unit: string; source: string }>, number | string]>([
    ["kJ typed into both boxes, 1569 and 1569: kept at 375 kcal", { ...kcal(1569), ...kj(1569) }, 375],
    ["both boxes within 1 % of each other: the kJ figure", { ...kcal(1560), ...kj(1569) }, 375],
    ["375 kcal with 1569 kJ: as printed", { ...kcal(375), ...kj(1569) }, 375],
    ["only kJ, 1569: 375 kcal", kj(1569), 375],
    ["1200 kcal with no kJ: still refused", kcal(1200), "out_of_bounds"],
    ["1200 kcal in the kcal box, 5020 kJ beside it: the kJ figure, 1199.8, still past any food", { ...kcal(1200), ...kj(5020) }, "out_of_bounds"],
    ["1569 kcal with 6565 kJ: 1569 kJ is no food either, so the kJ figure, 1569.1, still refused", { ...kcal(1569), ...kj(6565) }, "out_of_bounds"],
    ["0 and 0: kept at 0, as a diet cola is", { ...kcal(0), ...kj(0) }, 0],
    ["0 kcal with 1569 kJ: the kJ figure, as before", { ...kcal(0), ...kj(1569) }, 375],
  ])("%s", (_name, nutrients, expected) => {
    const read = line(nutrients);
    if (typeof expected === "number") expect("row" in read ? read.row.kcal : read.refused).toBe(expected);
    else expect("refused" in read ? read.refused : read.row.kcal).toBe(expected);
  });
});

describe("one figure typed in both boxes: the macros say which it is", () => {
  const line = (kcal: number | null, kj: number | null, macros: { protein: number; carbs: number; fat: number } | null) =>
    offRowOf(offProductOfDaily(offDailyLineSchema.parse({ code: "8901063092617", product_name: "Real row", nutrition: { aggregated_set: { per: "100g", nutrients: {
      ...(kcal === null ? {} : { "energy-kcal": { value: kcal, unit: "kcal", source: "packaging" } }),
      ...(kj === null ? {} : { "energy-kj": { value: kj, unit: "kJ", source: "packaging" } }),
      ...(macros === null ? {} : { proteins: { value: macros.protein, unit: "g", source: "packaging" }, carbohydrates: { value: macros.carbs, unit: "g", source: "packaging" }, fat: { value: macros.fat, unit: "g", source: "packaging" } }),
    } } } })));
  const kcalOf = (read: ReturnType<typeof line>) => ("row" in read ? read.row.kcal : read.refused);

  it("a smoked trout, '707 kcal' and '704.6 kJ', its macros 168: kJ, 168.4", () => {
    expect(kcalOf(line(707, 704.6, { protein: 23, carbs: 0.6, fat: 8.2 }))).toBe(168.4);
  });
  it("a sauce, '152.72' in both boxes, its macros 153: the kcal figure stays, never a quarter of it", () => {
    expect(kcalOf(line(152.72, 152.72, { protein: 3, carbs: 20, fat: 7 }))).toBe(152.7);
  });
  it("the same figure twice with no macros to tell: the kcal figure, as before", () => {
    expect(kcalOf(line(400, 400, null))).toBe(400);
    expect(kcalOf(line(302, 301.8, null))).toBe(302);
  });
  it("over 1,000 kcal with a kJ figure of 0, or none: refused, never kept at 0", () => {
    expect(kcalOf(line(1569, 0, { protein: 7, carbs: 70, fat: 18 }))).toBe("out_of_bounds");
    expect(kcalOf(line(1569, null, { protein: 7, carbs: 70, fat: 18 }))).toBe("out_of_bounds");
  });
});

describe("the worst thing: an edit that takes a product's numbers away never takes its allergens (E1)", () => {
  const line = (over: Record<string, unknown>) => JSON.stringify({ code: "3017620422003", product_name: "Nutella", allergens_tags: ["en:milk", "en:nuts", "en:soybeans"], traces_tags: ["en:gluten"], ...over });
  const withKcal = (value: number) => ({ nutrition: { aggregated_set: { per: "100g", nutrients: { "energy-kcal": { value, unit: "kcal", source: "packaging" }, proteins: { value: 6.3, unit: "g", source: "packaging" }, carbohydrates: { value: 57.5, unit: "g", source: "packaging" }, fat: { value: 30.9, unit: "g", source: "packaging" } } } } });
  const readLines = async (...lines: string[]) => {
    return await readDailyFile(linesOf(Readable.from([Buffer.from(lines.join("\n"))])));
  };
  const nutella = { code: "3017620422003", name: "Nutella", searchText: "nutella", allergens: ["milk", "nuts", "soybeans"], traces: ["gluten"], listedAsTyped: [] };

  it("a refusal for the numbers carries the product's allergens; one for the name or the code does not need them", () => {
    expect(offRowOf(offProductOfDaily(offDailyLineSchema.parse(JSON.parse(line({})))))).toEqual({ refused: "no_calories", ...nutella });
    expect(offRowOf(offProductOfDaily(offDailyLineSchema.parse(JSON.parse(line(withKcal(5000))))))).toEqual({ refused: "out_of_bounds", ...nutella });
    expect(offRowOf(offProductOfDaily(offDailyLineSchema.parse(JSON.parse(line({ product_name: "", ...withKcal(539) })))))).toEqual({ refused: "no_name", code: "3017620422003" });
  });

  it("the daily file marks it to check the pack, never removes it; a lost name still removes it", async () => {
    expect(await readLines(line({}))).toMatchObject({ rows: [], removeCodes: [], demote: [nutella] });
    expect(await readLines(line({ product_name: "" }))).toMatchObject({ rows: [], removeCodes: ["3017620422003"], demote: [] });
  });

  it("an edit that renames the product and takes its numbers: the row takes the new name too", async () => {
    expect(await readLines(line({ product_name: "Nutella Plus" }))).toMatchObject({ demote: [{ ...nutella, name: "Nutella Plus", searchText: "nutella plus" }] });
  });

  it("a later line for the same code in the same file wins, whichever way round", async () => {
    expect(await readLines(line({}), line(withKcal(539)))).toMatchObject({ rows: [{ code: "3017620422003", kcal: 539 }], removeCodes: [], demote: [] });
    expect(await readLines(line(withKcal(539)), line({}))).toMatchObject({ rows: [], removeCodes: [], demote: [nutella] });
    expect(await readLines(line({}), line({ product_name: "" }))).toMatchObject({ rows: [], removeCodes: ["3017620422003"], demote: [] });
    expect(await readLines(line({ product_name: "" }), line({}))).toMatchObject({ rows: [], removeCodes: [], demote: [nutella] });
  });
});
