// ROADMAP Stage 5 33e (the food hunt's A4, A5, D3), through the routes a person uses, on real Postgres.
// A cooking oil printed "130 kcal for a 14 g spoon" is 928.6 kcal in 100 g; our lists kept it, a meal's food
// may carry at most 900, so the server priced it, the phone could not read the price, and every save of it
// answered 500, for ever. Now one ceiling holds where a product or a label becomes a food: the search row,
// the price and the saved meal say one number, and the meal reads back. The cases are real labels worked
// to 100 g as the lists' own row makers work them, not numbers from the code's own list.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import postgres from "postgres";
import { z } from "zod";
import { MOST_KCAL_PER_100G, barcodeReplySchema, foodSearchResponseSchema, mealItemSchema, mealPageSchema, mealPreviewSchema, mealSchema, moreForGrams, type Meal, type MoreNutrients } from "@app/shared";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { createMemoryRedis } from "../src/redis.js";
import { offRowOf, usdaRowOf, type RowResult } from "../src/modules/nutrition/packagedRows.js";
import { CURATED_FOODS } from "../src/modules/nutrition/foods.js";
import type { FoodReference, FoodSearchProvider } from "../src/modules/nutrition/openfoodfacts.adapter.js";

const sentry = vi.hoisted(() => ({ init: vi.fn(), captureException: vi.fn(), httpIntegration: vi.fn() }));
vi.mock("@sentry/node", () => sentry);

const url = process.env["DATABASE_URL"];
const d = describe.skipIf(url === undefined || url === "");
const PASSWORD = "ceiling33e-safe-test-password-1"; // gitleaks:allow
const env = { NODE_ENV: "test", DATABASE_URL: url ?? "", WEB_ORIGIN: "http://localhost:5173", JWT_SECRET: "ceiling33e".padEnd(40, "z"), LOG_LEVEL: "error" };

const checkDigit = (body: string): string => {
  let sum = 0;
  for (const [at, digit] of Array.from(body).reverse().entries()) sum += Number(digit) * (at % 2 === 0 ? 3 : 1);
  return String((10 - (sum % 10)) % 10);
};
/** A valid 13-digit code in a range neither list holds. */
const codeOf = (n: number): string => {
  const body = `14097777${String(n).padStart(4, "0")}`;
  return `${body}${checkDigit(body)}`;
};

/** A US label: "Serving size 1 Tbsp (14 g) · Calories 130 · Total fat 14 g", as USDA's branded file states it
 *  per 100 g, worked out from the label. */
const usLabel = (n: number, name: string, grams: number, kcal: number, fat: number, protein = 0, carbs = 0): RowResult =>
  usdaRowOf({
    code: codeOf(n), name, brand: "Zqxceil", size: String(grams), unit: "g", household: "1 Tbsp",
    figures: { "energy-kcal_100g": (kcal / grams) * 100, fat_100g: (fat / grams) * 100, proteins_100g: (protein / grams) * 100, carbohydrates_100g: (carbs / grams) * 100 },
  });

interface Case {
  name: string;
  row: RowResult;
  list: "usda_branded_products" | "off_products";
  /** The label worked to 100 g, before any ceiling. */
  per100: number;
  /** The amount logged: one spoon, as printed. */
  grams: number;
}

// Real labels, worked to 100 g: three oils, a ghee, an EU oil that prints only kJ, and a butter under the line.
const CASES: Case[] = [
  { name: "oil, 130 kcal in a 14 g spoon", row: usLabel(1, "Zqxceil coconut oil", 14, 130, 14), list: "usda_branded_products", per100: (130 / 14) * 100, grams: 14 },
  { name: "oil, 120 kcal in a 13 g spoon", row: usLabel(2, "Zqxceil canola oil", 13, 120, 13), list: "usda_branded_products", per100: (120 / 13) * 100, grams: 13 },
  { name: "oil, 120 kcal in a 14 g spoon", row: usLabel(3, "Zqxceil olive oil", 14, 120, 14), list: "usda_branded_products", per100: (120 / 14) * 100, grams: 14 },
  { name: "ghee, 45 kcal in 5 g", row: usLabel(4, "Zqxceil pure ghee", 5, 45, 5), list: "usda_branded_products", per100: 900, grams: 5 },
  {
    name: "an EU oil listed only as 3768 kJ",
    row: offRowOf({ code: codeOf(5), name: "Zqxceil huile d'olive", allergens: [], traces: [], figures: { energy_100g: 3768, fat_100g: 100 } }),
    list: "off_products", per100: 3768 / 4.184, grams: 14,
  },
  { name: "butter, 100 kcal in a 14 g spoon", row: usLabel(6, "Zqxceil salted butter", 14, 100, 11), list: "usda_branded_products", per100: (100 / 14) * 100, grams: 14 },
];

/** Every figure of a packaged product per 100 g (the hunt's D3: 20 mg sodium, 180 mg potassium, 2.4 g fibre). */
const MUESLI_MORE = { fiberG: 2.4, sugarsG: 5, satFatG: 1.2, unsatFatG: null, sodiumMg: 20, potassiumMg: 180, calciumMg: 40, ironMg: 1.1, magnesiumMg: 30, vitaminDUg: 0.4 } satisfies MoreNutrients;
const MUESLI = usdaRowOf({
  code: codeOf(7), name: "Zqxceil fruit muesli", brand: "Zqxceil", size: "45", unit: "g", household: "1 cup",
  figures: {
    "energy-kcal_100g": 360, proteins_100g: 9, carbohydrates_100g: 66, fat_100g: 6, fiber_100g: 2.4, sugars_100g: 5, "saturated-fat_100g": 1.2,
    // USDA's own units: milligrams, and micrograms for vitamin D.
    sodium_100g: 20, potassium_100g: 180, calcium_100g: 40, iron_100g: 1.1, magnesium_100g: 30, "vitamin-d_100g": 0.4,
  },
});

const LIST_COLUMNS = ["search_text", "code", "name", "kcal", "protein_g", "carbs_g", "fat_g", "fiber_g", "sugars_g", "sat_fat_g", "unsat_fat_g", "sodium_mg", "potassium_mg", "calcium_mg", "iron_mg", "magnesium_mg", "vitamin_d_ug", "serving_size", "quantity", "numbers_fit"] as const;

const errorOf = (res: { statusCode: number; json: () => unknown }): [number, string] => [res.statusCode, z.object({ error: z.string() }).parse(res.json()).error];
const mealOf = (body: string): Meal => mealSchema.parse(z.object({ meal: z.unknown() }).parse(JSON.parse(body)).meal);

d("33e: a food above 900 kcal in 100 g is held to it, and its meal reads back", () => {
  const sql = postgres(url ?? "", { max: 2, prepare: false });
  let app: Awaited<ReturnType<typeof buildApp>> | undefined;
  let alice = "";
  let bob = "";
  const codes: string[] = [];
  const labels: string[] = [];

  const api = () => { if (app === undefined) throw new Error("beforeAll did not run"); return app; };
  const inject = (method: "GET" | "POST" | "PUT" | "PATCH", path: string, access: string, body?: unknown) =>
    api().inject({ method, url: path, cookies: access === "" ? {} : { accessToken: access }, ...(body === undefined ? {} : { headers: { "content-type": "application/json" }, payload: JSON.stringify(body) }) });
  const session = async (email: string): Promise<string> => {
    await inject("POST", "/v1/auth/register", "", { email, password: PASSWORD, displayName: "Ceiling fixture" });
    const login = await inject("POST", "/v1/auth/login", "", { email, password: PASSWORD });
    return login.cookies.find((c) => c.name === "accessToken")?.value ?? "";
  };
  /** The row as the lists' own nightly update writes it. */
  const keep = async (list: Case["list"], result: RowResult): Promise<string> => {
    if (!("row" in result)) throw new Error(`the list refuses it: ${result.refused}`);
    const r = result.row;
    codes.push(r.code);
    const values = [r.searchText, r.code, r.name, r.kcal, r.proteinG, r.carbsG, r.fatG, r.more.fiberG, r.more.sugarsG, r.more.satFatG, r.more.unsatFatG, r.more.sodiumMg, r.more.potassiumMg, r.more.calciumMg, r.more.ironMg, r.more.magnesiumMg, r.more.vitaminDUg, r.servingSize, r.quantity, r.numbersFit];
    const row = Object.fromEntries(LIST_COLUMNS.map((c, at) => [c, values[at] ?? null]));
    if (list === "off_products") await sql`INSERT INTO off_products ${sql({ ...row, allergens: sql.array(r.allergens), traces: sql.array(r.traces), listed_as_typed: sql.array(r.listedAsTyped), scans: 0 })}`;
    else await sql`INSERT INTO usda_branded_products ${sql(row)}`;
    return r.code;
  };
  const clean = async (): Promise<void> => {
    await sql`DELETE FROM meal_logs WHERE user_id IN (SELECT id FROM users WHERE email LIKE 'ceiling33e-%@example.com')`;
    await sql`DELETE FROM member_label_foods WHERE user_id IN (SELECT id FROM users WHERE email LIKE 'ceiling33e-%@example.com')`;
    await sql`DELETE FROM users WHERE email LIKE 'ceiling33e-%@example.com'`;
    const all = [...Array(8).keys()].map((n) => codeOf(n + 1));
    await sql`DELETE FROM off_products WHERE code = ANY(${sql.array(all)})`;
    await sql`DELETE FROM usda_branded_products WHERE code = ANY(${sql.array(all)})`;
  };

  beforeAll(async () => {
    await clean();
    app = await buildApp(loadConfig(env), { redis: createMemoryRedis() });
    alice = await session("ceiling33e-alice@example.com");
    bob = await session("ceiling33e-bob@example.com");
    for (const c of CASES) await keep(c.list, c.row);
    await keep("usda_branded_products", MUESLI);
  }, 60_000);

  afterAll(async () => {
    await clean();
    await app?.close();
    await sql.end();
  }, 60_000);

  /** A spoon of the food, previewed then saved, then read back as a list and as itself. */
  const logOne = async (canonical: string, grams: number): Promise<{ previewed: Meal["items"]; saved: Meal; listed: Meal | undefined }> => {
    const items = [{ canonical, measure: "g", amount: grams }];
    const preview = await inject("POST", "/v1/nutrition/meals/preview", alice, { items });
    expect(preview.statusCode, preview.body).toBe(200);
    const previewed = mealPreviewSchema.parse(preview.json()).items;
    const save = await inject("POST", "/v1/nutrition/meals", alice, { id: randomUUID(), mealName: "Ceiling fixture", takenAt: new Date().toISOString(), items });
    expect(save.statusCode, save.body).toBe(201);
    const saved = mealOf(save.body);
    const page = await inject("GET", "/v1/nutrition/meals?limit=100", alice);
    expect(page.statusCode, page.body).toBe(200);
    const listed = mealPageSchema.parse(page.json()).items.find((m) => m.id === saved.id);
    const one = await inject("GET", `/v1/nutrition/meals/${saved.id}`, alice);
    expect(one.statusCode, one.body).toBe(200);
    expect(mealOf(one.body)).toEqual(saved);
    return { previewed, saved, listed };
  };

  describe("the table: real labels, held to 900 where they work out above it", () => {
    it.each(CASES)("$name: the search row, the barcode, the preview and the saved meal agree", async (c) => {
      if (!("row" in c.row)) throw new Error("kept above");
      const code = c.row.row.code;
      // What the list keeps is the label as worked out, to a tenth; only the food made from it is held.
      expect(c.row.row.kcal).toBeCloseTo(c.per100, 0);
      const held = Math.min(MOST_KCAL_PER_100G, c.row.row.kcal);

      const search = await inject("GET", `/v1/nutrition/foods?q=${encodeURIComponent(c.row.row.name)}&limit=10`, alice);
      expect(search.statusCode, search.body).toBe(200);
      const row = foodSearchResponseSchema.parse(search.json()).items.find((f) => f.canonical.endsWith(code));
      expect(row?.kcal).toBeCloseTo(held, 5);

      const barcode = barcodeReplySchema.parse((await inject("GET", `/v1/nutrition/barcode/${code}`, alice)).json());
      if (barcode.status !== "found") throw new Error(`the barcode finds it: ${barcode.status}`);
      expect(barcode.food.kcal).toBeCloseTo(held, 5);

      for (const canonical of [row?.canonical ?? "missing", `pack_${code}`]) {
        const { previewed, saved, listed } = await logOne(canonical, c.grams);
        const item = saved.items[0];
        expect(mealItemSchema.safeParse(item).success).toBe(true);
        expect(item?.per100g?.kcal).toBeCloseTo(held, 5);
        expect(item?.kcalPoint).toBe(Math.round((held * c.grams) / 100));
        expect(previewed).toEqual(saved.items);
        expect(listed).toEqual(saved);
      }
    });

    it("the oil's cost, said: a 14 g spoon printed 130 kcal reads 126", async () => {
      const { saved } = await logOne(`pack_${codeOf(1)}`, 14);
      expect(saved.totals.kcalPoint).toBe(126);
    });

    it("a label typed at 950 kcal in 100 g is kept as typed and prices at 900", async () => {
      const id = randomUUID();
      labels.push(id);
      const put = await inject("PUT", `/v1/nutrition/labels/${id}`, alice, { name: "Zqxceil ghee typed", unit: "g", amount: 100, kcal: 950, proteinG: 0, carbsG: 0, fatG: 100, servingAmount: 15, contains: [], mayContain: [], code: codeOf(8) });
      expect(put.statusCode, put.body).toBe(200);
      const [stored] = await sql<{ kcal: number }[]>`SELECT kcal FROM member_label_foods WHERE id = ${id}`;
      expect(stored?.kcal).toBe(950);
      const reply = barcodeReplySchema.parse(put.json());
      if (reply.status !== "found") throw new Error("the label is found");
      expect(reply.food.kcal).toBe(900);
      const { saved, previewed, listed } = await logOne(`label_${id}`, 15);
      expect(saved.items[0]?.per100g?.kcal).toBe(900);
      expect(saved.totals.kcalPoint).toBe(135);
      expect(previewed).toEqual(saved.items);
      expect(listed).toEqual(saved);
    });
  });

  describe("a packaged product keeps its further figures per 100 g (the hunt's D3)", () => {
    it("saved at 2 g and changed to 200 g, it holds what 200 g holds", async () => {
      const { saved } = await logOne(`pack_${codeOf(7)}`, 2);
      expect(saved.items[0]?.more100).toEqual(MUESLI_MORE);
      const items = [{ canonical: `pack_${codeOf(7)}`, grams: 200, from: 0 }];
      const preview = await inject("POST", `/v1/nutrition/meals/${saved.id}/preview`, alice, { items, itemsVersion: saved.itemsVersion });
      expect(preview.statusCode, preview.body).toBe(200);
      const changed = await inject("PATCH", `/v1/nutrition/meals/${saved.id}`, alice, { items, itemsVersion: saved.itemsVersion });
      expect(changed.statusCode, changed.body).toBe(200);
      const meal = mealOf(changed.body);
      expect(meal.items[0]?.more).toEqual(moreForGrams(MUESLI_MORE, 200));
      expect(meal.items[0]?.more?.sodiumMg).toBe(40);
      expect(mealPreviewSchema.parse(preview.json()).items).toEqual(meal.items);
    });

    it("a meal saved before the figures were kept is still changed from its saved ones", async () => {
      const { saved } = await logOne(`pack_${codeOf(7)}`, 100);
      const first = saved.items[0];
      if (first === undefined) throw new Error("the meal holds the muesli");
      const before = { ...first };
      delete before.more100;
      await sql`UPDATE meal_logs SET items = ${sql.json([before])} WHERE id = ${saved.id}`;
      const read = mealOf((await inject("GET", `/v1/nutrition/meals/${saved.id}`, alice)).body);
      const changed = await inject("PATCH", `/v1/nutrition/meals/${saved.id}`, alice, { items: [{ canonical: `pack_${codeOf(7)}`, grams: 200, from: 0 }], itemsVersion: read.itemsVersion });
      expect(changed.statusCode, changed.body).toBe(200);
      expect(mealOf(changed.body).items[0]?.more?.potassiumMg).toBe(360);
    });
  });

  describe("one stored meal that cannot be read costs that meal, never the page", () => {
    it("the page leaves it out and goes on past it; reading it alone is still the server's fault", async () => {
      const { saved: kept } = await logOne(`pack_${codeOf(3)}`, 14);
      const { saved: broken } = await logOne(`pack_${codeOf(3)}`, 14);
      const bad = { ...broken.items[0], per100g: { kcal: 950, proteinG: 0, carbsG: 0, fatG: 100 } };
      await sql`UPDATE meal_logs SET items = ${sql.json([bad])} WHERE id = ${broken.id}`;
      const ids: string[] = [];
      let cursor: string | null = null;
      for (let pages = 0; pages < 100; pages += 1) {
        const page = await inject("GET", `/v1/nutrition/meals?limit=1${cursor === null ? "" : `&cursor=${encodeURIComponent(cursor)}`}`, alice);
        expect(page.statusCode, page.body).toBe(200);
        const read = mealPageSchema.parse(page.json());
        ids.push(...read.items.map((m) => m.id));
        cursor = read.nextCursor;
        if (cursor === null) break;
      }
      expect(ids).toContain(kept.id);
      expect(ids).not.toContain(broken.id);
      expect((await inject("GET", `/v1/nutrition/meals/${broken.id}`, alice)).statusCode).toBe(500);
      await sql`DELETE FROM meal_logs WHERE id = ${broken.id}`;
    });
  });

  it("a stranger reads none of it: another person's meal is not found, and their page holds none of it", async () => {
    const { saved } = await logOne(`pack_${codeOf(1)}`, 14);
    expect((await inject("GET", `/v1/nutrition/meals/${saved.id}`, bob)).statusCode).toBe(404);
    expect(errorOf(await inject("POST", `/v1/nutrition/meals/${saved.id}/preview`, bob, { items: [{ from: 0 }], itemsVersion: saved.itemsVersion }))[0]).toBe(404);
    const page = mealPageSchema.parse((await inject("GET", "/v1/nutrition/meals?limit=100", bob)).json());
    expect(page.items).toEqual([]);
    expect((await inject("GET", "/v1/nutrition/meals?limit=100", "")).statusCode).toBe(401);
  });
});

// A food whose numbers no meal can carry, from a stand-in search: our own fault, never a 500 the phone sends again
// for a day. Protein 101 cannot be planted (the saved labels' table and every cache refuse it); a protein below
// zero is what a stand-in can still hand the server.
const STAND_IN: FoodReference = { canonical: "zqxunreadable", name: "Zqxunreadable stand-in", kcal: 100, proteinG: -1, carbsG: 10, fatG: 1, fiberG: null, serving: 100, unit: "g", source: "openfoodfacts" };
const standIn: FoodSearchProvider = { search: () => Promise.resolve([STAND_IN]) };

d("33e: a meal the server could not read back is refused in words, and reported once", () => {
  const sql = postgres(url ?? "", { max: 2, prepare: false });
  let app: Awaited<ReturnType<typeof buildApp>> | undefined;
  let carol = "";
  const api = () => { if (app === undefined) throw new Error("beforeAll did not run"); return app; };
  const inject = (method: "GET" | "POST" | "PATCH", path: string, access: string, body?: unknown) =>
    api().inject({ method, url: path, cookies: access === "" ? {} : { accessToken: access }, ...(body === undefined ? {} : { headers: { "content-type": "application/json" }, payload: JSON.stringify(body) }) });
  const clean = async (): Promise<void> => {
    await sql`DELETE FROM meal_logs WHERE user_id IN (SELECT id FROM users WHERE email LIKE 'unread33e-%@example.com')`;
    await sql`DELETE FROM users WHERE email LIKE 'unread33e-%@example.com'`;
  };

  beforeAll(async () => {
    await clean();
    app = await buildApp(loadConfig({ ...env, SENTRY_DSN: "https://public@sentry.example.com/1" }), { redis: createMemoryRedis(), nutrition: { foodSearchProvider: standIn } });
    const email = "unread33e-carol@example.com";
    await inject("POST", "/v1/auth/register", "", { email, password: PASSWORD, displayName: "Unreadable fixture" });
    const login = await inject("POST", "/v1/auth/login", "", { email, password: PASSWORD });
    carol = login.cookies.find((c) => c.name === "accessToken")?.value ?? "";
  }, 60_000);

  afterAll(async () => {
    await clean();
    await app?.close();
    await sql.end();
  }, 60_000);

  const items = [{ canonical: STAND_IN.canonical, measure: "g", amount: 100 }];

  it("its save answers 400 meal_unreadable, keeps nothing, and reaches Sentry once with where, never the values", async () => {
    sentry.captureException.mockClear();
    const res = await inject("POST", "/v1/nutrition/meals", carol, { id: randomUUID(), mealName: "Stand-in", takenAt: new Date().toISOString(), items });
    expect(errorOf(res)).toEqual([400, "meal_unreadable"]);
    expect(z.object({ message: z.string() }).parse(res.json()).message).toBe("This meal couldn’t be saved. Add it again.");
    const [count] = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM meal_logs WHERE user_id IN (SELECT id FROM users WHERE email = 'unread33e-carol@example.com')`;
    expect(count?.n).toBe(0);
    const requestId = z.object({ requestId: z.string() }).parse(res.json()).requestId;
    expect(sentry.captureException.mock.calls).toEqual([[new Error("meal items unreadable: 0.proteinG:too_small"), { extra: { requestId } }]]);
  });

  it("its preview answers 400 food_unreadable, and reaches Sentry once", async () => {
    sentry.captureException.mockClear();
    const res = await inject("POST", "/v1/nutrition/meals/preview", carol, { items });
    expect(errorOf(res)).toEqual([400, "food_unreadable"]);
    expect(sentry.captureException).toHaveBeenCalledTimes(1);
  });

  /** A meal of the list's own food, saved as any is. */
  const kept = async (): Promise<Meal> => {
    const paneer = CURATED_FOODS.find((f) => f.name.startsWith("Paneer"));
    if (paneer === undefined) throw new Error("paneer is on the list");
    const res = await inject("POST", "/v1/nutrition/meals", carol, { id: randomUUID(), mealName: "Paneer", takenAt: new Date().toISOString(), items: [{ canonical: paneer.canonical, measure: "g", amount: 100 }] });
    expect(res.statusCode, res.body).toBe(201);
    return mealOf(res.body);
  };

  it("round one, High 2: a change the server cannot keep says so in its own words, and leaves the meal as saved", async () => {
    const meal = await kept();
    const edit = { items: [{ from: 0 }, { canonical: STAND_IN.canonical, grams: 100 }], itemsVersion: meal.itemsVersion };
    sentry.captureException.mockClear();
    const res = await inject("PATCH", `/v1/nutrition/meals/${meal.id}`, carol, edit);
    expect(errorOf(res)).toEqual([400, "change_unreadable"]);
    expect(z.object({ message: z.string() }).parse(res.json()).message).toBe("This change couldn’t be saved. Open the meal and make the change again.");
    expect(sentry.captureException).toHaveBeenCalledTimes(1);
    expect(mealOf((await inject("GET", `/v1/nutrition/meals/${meal.id}`, carol)).body)).toEqual(meal);
    expect(errorOf(await inject("POST", `/v1/nutrition/meals/${meal.id}/preview`, carol, edit))).toEqual([400, "food_unreadable"]);
  });

  it("round one, Low 1: a stored meal the server cannot read is left out of the page and reaches Sentry with its id", async () => {
    const meal = await kept();
    const first = meal.items[0];
    await sql`UPDATE meal_logs SET items = ${sql.json([{ ...first, per100g: { kcal: 950, proteinG: 0, carbsG: 0, fatG: 100 } }])} WHERE id = ${meal.id}`;
    sentry.captureException.mockClear();
    const page = await inject("GET", "/v1/nutrition/meals?limit=100", carol);
    expect(page.statusCode, page.body).toBe(200);
    expect(mealPageSchema.parse(page.json()).items.map((m) => m.id)).not.toContain(meal.id);
    expect(sentry.captureException.mock.calls.map(([err]) => (err instanceof Error ? err.message : String(err)))).toEqual([`stored meal unreadable: ${meal.id}`]);
    await sql`DELETE FROM meal_logs WHERE id = ${meal.id}`;
  });
});
