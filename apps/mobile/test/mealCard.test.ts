// A meal's share card, its rules (ROADMAP Stage 5 39c). The worst thing it could do to a real person: say something false
// about their meal: numbers or foods its own box does not show, a meal's numbers from before a change still waiting to be
// sent, or the scan's estimate shown as an exact count. Then: the title is which of the day's meals it is, as Kd's drawing
// ("Dinner"), and the foods are listed while they fit, else counted.
import { describe, expect, it } from "vitest";
import { mealSchema, type Meal, type MealItem, type WaitingChange } from "@app/shared";
import { foodLines, serverRow, waitingRow, withChanges } from "../src/screens/food/rows";
import { cardDay, foodsCount, foodsWords, shownFoods, shownNumbers, type CardChoice, type CardFacts } from "../src/screens/share/card";
import { mealCardFacts, mealToShare, type MealShared } from "../src/screens/share/mealCard";

const ID = "6f1c2d3e-4a5b-4c6d-8e7f-9a0b1c2d3e4f";

/** A food as the server keeps it in a meal. `seenAs`: what the photo saw, where that is not the food's own name. */
function food(name: string, kcal: number, g: { p: number; c: number; f: number }, more: Partial<MealItem> = {}): MealItem {
  return {
    name, canonical: name.toLowerCase().replace(/[^a-z]+/g, "_"), gramsPoint: 100, gramsRange: [100, 100], portionSource: "default", nutritionSource: "usda",
    kcalPoint: kcal, kcalLow: kcal, kcalHigh: kcal, proteinG: g.p, carbsG: g.c, fatG: g.f, ...more,
  };
}

/** A meal as the server sends it (GET /v1/nutrition/meals), read through the app's own shape of it; its totals the sum
 *  of its foods, as the server adds them. */
function meal(items: MealItem[], more: Partial<Meal> = {}): Meal {
  const sum = (pick: (i: MealItem) => number) => items.reduce((n, i) => n + pick(i), 0);
  return mealSchema.parse({
    id: ID, takenAt: "2026-12-05T13:40:00.000Z", mealType: "dinner", mealName: "Dinner out", items,
    totals: { kcalPoint: sum((i) => i.kcalPoint), kcalLow: sum((i) => i.kcalLow), kcalHigh: sum((i) => i.kcalHigh), proteinG: sum((i) => i.proteinG), carbsG: sum((i) => i.carbsG), fatG: sum((i) => i.fatG) },
    confirmed: true, origin: "manual", portionSource: "default", nutritionSources: ["usda"], calcVersion: 1, itemsVersion: "v1",
    ...more,
  });
}

// Foods with USDA's own names, as a person's day holds them.
const RIBS = food("Pork, fresh, spareribs, separable lean and fat, cooked, braised", 397, { p: 29.06, c: 0, f: 30.3 });
const POTATOES = food("Potatoes, roasted, salt added in processing, frozen, unprepared", 148, { p: 2.51, c: 23.4, f: 4.48 });
const SALAD = food("Salad, tomato and cucumber, with dressing", 95, { p: 1.43, c: 7.5, f: 6.5 });

const shared = (m: Meal): MealShared => {
  const one = mealToShare(serverRow(m));
  if (one === null) throw new Error("the meal could not be shared");
  return one;
};
const all: CardChoice = { title: "", hidden: new Set() };

describe("the worst thing: a card says only what the meal's box says", () => {
  it("the numbers are the box's own, rounded as the box rounds them", () => {
    const m = meal([RIBS, POTATOES, SALAD]);
    const facts = mealCardFacts(shared(m));
    // The box: "640 kcal · Protein 33 g · Carbs 31 g · Fat 41 g" (29.06 + 2.51 + 1.43 = 33.0; 0 + 23.4 + 7.5 = 30.9;
    // 30.3 + 4.48 + 6.5 = 41.28).
    expect(facts.first).toEqual({ value: "640", word: "kcal", said: "640 kcal" });
    expect(facts.numbers.map((n) => [n.value, n.word])).toEqual([["33", "g protein"], ["31", "g carbs"], ["41", "g fat"]]);
    expect(facts.record).toBeNull();
  });

  it("a meal holding the scan's estimate reads about, never as an exact count; the grams as the box writes them", () => {
    const scanned = meal([food("Chicken curry", 462, { p: 31.6, c: 14.2, f: 30.5 }, { nutritionSource: "estimate" })]);
    const facts = mealCardFacts(shared(scanned));
    expect(facts.first).toEqual({ value: "~462", word: "kcal", said: "about 462 kcal" });
    expect(facts.numbers.map((n) => n.value)).toEqual(["32", "14", "31"]);
    // One estimate among exact foods makes the whole meal about, as the box's "about 1,102 kcal".
    expect(mealCardFacts(shared(meal([RIBS, POTATOES, SALAD, food("Chicken curry", 462, { p: 31.6, c: 14.2, f: 30.5 }, { nutritionSource: "estimate" })]))).first.value).toBe("~1,102");
    expect(mealCardFacts(shared(meal([RIBS]))).first.value).toBe("397");
  });

  it("the foods are the box's own names: what the photo saw, where that is not the food its numbers are from", () => {
    const seen = food("Rice, white, long-grain, regular, enriched, cooked", 205, { p: 4.25, c: 44.5, f: 0.44 }, { seenAs: "Jeera rice" });
    const m = meal([seen, RIBS]);
    const facts = mealCardFacts(shared(m));
    expect(facts.foods).toEqual(foodLines(serverRow(m)).map((l) => l.name));
    expect(facts.foods).toEqual(["Jeera rice", "Pork, fresh, spareribs, separable lean and fat, cooked, braised"]);
  });

  it("a meal is never shared while anything about it waits to be sent: its box would show numbers the account does not hold", () => {
    const m = meal([RIBS, POTATOES]);
    expect(mealToShare(serverRow(m))).not.toBeNull();
    // Logged with no signal: on the phone only.
    expect(mealToShare(waitingRow({ id: ID, body: { id: ID, mealName: "Dinner out", takenAt: m.takenAt, mealType: "dinner", items: [] }, items: m.items, totals: m.totals, tried: false }))).toBeNull();
    // A food taken off, not sent yet: the box shows the new numbers before the account has them.
    const change = { id: ID, name: "Dinner out", tried: false, body: { items: [{ from: 0 }], itemsVersion: "v1", changeId: "c1" }, items: [RIBS], totals: { ...m.totals, kcalPoint: 397 }, foods: null } as unknown as WaitingChange;
    expect(mealToShare(withChanges(serverRow(m), [change]))).toBeNull();
    // Only its name or time changed, not sent yet: still not shared, as the box says it is waiting to send.
    const renamed = { id: ID, name: "Dinner out", tried: false, body: { mealType: "lunch", changeId: "c2" }, items: null, totals: null, foods: null } as unknown as WaitingChange;
    expect(mealToShare(withChanges(serverRow(m), [renamed]))).toBeNull();
  });

  it("a meal with no foods or no numbers is never shared", () => {
    const m = meal([RIBS]);
    expect(mealToShare({ ...serverRow(m), totals: null })).toBeNull();
    expect(mealToShare({ ...serverRow(m), items: [] })).toBeNull();
    expect(mealToShare({ ...serverRow(m), items: null })).toBeNull();
  });
});

describe("the card's words", () => {
  it("is titled by which of the day's meals it is, as the drawing's Dinner, on the day it was eaten", () => {
    const m = meal([RIBS]);
    expect(mealCardFacts(shared(m)).title).toBe("Dinner");
    expect(mealCardFacts(shared(m)).day).toBe(cardDay(new Date(m.takenAt)));
    // A meal given no meal is put where its time falls, as the Food page puts it.
    const noon = new Date(2026, 11, 5, 13, 10).toISOString();
    expect(mealCardFacts(shared(meal([RIBS], { mealType: null, takenAt: noon }))).title).toBe("Lunch");
  });

  it("every food while they fit, else how many; none once turned off; a run and a workout have none", () => {
    const facts = mealCardFacts(shared(meal([RIBS, POTATOES, SALAD])));
    expect(shownFoods(facts, all, true)).toBe(foodsWords(facts.foods ?? []));
    expect(shownFoods(facts, all, true)).toBe("Pork, fresh, spareribs, separable lean and fat, cooked, braised · Potatoes, roasted, salt added in processing, frozen, unprepared · Salad, tomato and cucumber, with dressing");
    expect(shownFoods(facts, all, false)).toBe("3 foods");
    expect(foodsCount(1)).toBe("1 food");
    expect(foodsCount(1200)).toBe("1,200 foods");
    expect(shownFoods(facts, { title: "", hidden: new Set(["foods"]) }, true)).toBeNull();
    const run: CardFacts = { title: "Morning run", day: "Sat 5 Dec", first: { value: "5.20", word: "km" }, numbers: [], record: null };
    expect(shownFoods(run, all, true)).toBeNull();
  });

  it("protein, carbs and fat can each be turned off; the calories never", () => {
    const facts = mealCardFacts(shared(meal([RIBS, POTATOES, SALAD])));
    expect(shownNumbers(facts, { title: "", hidden: new Set(["protein", "fat"]) }).map((n) => n.key)).toEqual(["carbs"]);
    expect(facts.numbers.map((n) => n.name)).toEqual(["Protein", "Carbs", "Fat"]);
    expect(facts.numbers.some((n) => n.key === "kcal")).toBe(false);
  });
});
