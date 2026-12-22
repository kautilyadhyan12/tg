// ROADMAP 7a-iii-a — a USDA food through the routes a person actually uses:
// searched, added by grams, saved, and unreadable by anyone else.
//
// The fixture rows are keyed above 90,000,000 and carry the nonsense word
// "zqxroute", so this file finds its own foods whether or not the machine has
// had `tools/import-usda.ts` run against it (see usda.table.test.ts).
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import postgres from "postgres";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { createMemoryRedis } from "../src/redis.js";
import type { FoodReference, FoodSearchProvider } from "../src/modules/nutrition/openfoodfacts.adapter.js";
import { importUsda, usdaWordsRefresh } from "../tools/usda-table.js";
import { USDA_NUTRIENTS, type UsdaEntry, type UsdaNutrient } from "../tools/usda-files.js";

const sentry = vi.hoisted(() => ({ init: vi.fn(), captureException: vi.fn(), httpIntegration: vi.fn() }));
vi.mock("@sentry/node", () => sentry);

const url = process.env["DATABASE_URL"];
const d = describe.skipIf(url === undefined || url === "");
const PASSWORD = "usda7a-safe-test-password-1"; // gitleaks:allow
const env = {
  NODE_ENV: "test",
  DATABASE_URL: url ?? "",
  WEB_ORIGIN: "http://localhost:5173",
  JWT_SECRET: "usda7a-test-secret-0123456789abcdef-32", // gitleaks:allow
  LOG_LEVEL: "error",
};

const FIRST_ID = 90_000_201;
const LAST_ID = 90_000_299;
const CANONICAL = "usda_fndds_90000201";

/** The fixture food's own numbers per 100 g — deliberately not round, so
 *  "× grams ÷ 100" is a real check rather than one any scale would pass. */
const PER_100G = { kcal: 213, proteinG: 11.5, carbsG: 27.3, fatG: 6.4, fiberG: 2.1 } as const;

const fixture = (fdcId: number, description: string): UsdaEntry => {
  const figures = new Map<UsdaNutrient, number | null>();
  // Every other nutrient gets its own distinct value, so a column read back from
  // the wrong one would show.
  for (const [at, n] of USDA_NUTRIENTS.entries()) figures.set(n.key, at + 1);
  figures.set("kcal", PER_100G.kcal);
  figures.set("proteinG", PER_100G.proteinG);
  figures.set("carbsG", PER_100G.carbsG);
  figures.set("fatG", PER_100G.fatG);
  figures.set("fiberG", PER_100G.fiberG);
  return { fdcId, description, figures, portions: [{ seqNum: 1, amount: null, unit: "1 cup", gramWeight: 240 }] };
};

/** A packaged-product provider that says which queries reached it — a usda_*
 *  canonical must never be one of them — and has as many products as it is
 *  asked for, so the room it is given is what the page shows. A query in
 *  `silent` gets none, as the real one answers when its deadline passes. */
function recordingOff(): FoodSearchProvider & { asked: string[]; silent: string[] } {
  const product = (at: number): FoodReference => ({
    canonical: `off_zqxroute_${String(at)}`, name: `Zqxroute bottled coffee ${String(at)}`, kcal: 44, proteinG: 1, carbsG: 8,
    fatG: 1, fiberG: 0, serving: 250, unit: "bottle", source: "openfoodfacts",
  });
  return {
    asked: [],
    silent: [],
    search(query, limit) {
      this.asked.push(query);
      if (this.silent.includes(query)) return Promise.resolve([]);
      return Promise.resolve(Array.from({ length: limit }, (_, at) => product(at)));
    },
  };
}

/** ROADMAP 43c's foods: a dish kept under one spelling, and two foods one letter apart. */
const SPELT = { biryani: 90_000_240, lamb: 90_000_241, lam: 90_000_242, curry: 90_000_243, sauce: 90_000_244, chili: 90_000_245 } as const;

/** ROADMAP 43d: dishes of the UK's table, named as the table names them, each with a word of the
 *  brief's 25 (words people searched for and found nothing). Raita holds milk. */
const UK = { raita: 90_000_260, gulab: 90_000_261, vindaloo: 90_000_262, aloo: 90_000_263, bhindi: 90_000_264, korma: 90_000_265 } as const;
const UK_DISHES: readonly (readonly [number, string, string])[] = [
  [UK.raita, "Raita, yogurt and gram flour, homemade", "raita"],
  [UK.gulab, "Gulab jamen/jambu, homemade", "gulab"],
  [UK.vindaloo, "Curry, lamb vindaloo, homemade", "vindaloo"],
  [UK.aloo, "Methi aloo, homemade", "aloo"],
  [UK.bhindi, "Curry, bhindi subji, homemade", "bhindi"],
  [UK.korma, "Quorn korma", "korma"],
];
/** The UK's table gives no household measure: its foods are served by the gram. */
const ukFixture = (fdcId: number, description: string): UsdaEntry => ({ ...fixture(fdcId, description), portions: [] });

/** More USDA foods for one word than the web's box of 15 holds. */
const RESERVE_FIXTURES = 16;

d("a USDA food through the food routes (real Postgres)", () => {
  const sql = postgres(url ?? "", { prepare: false, max: 4 });
  const off = recordingOff();
  let app: Awaited<ReturnType<typeof buildApp>> | undefined;
  let cookieA = "";
  let cookieB = "";
  let mealId = "";

  const api = () => { if (app === undefined) throw new Error("beforeAll did not run"); return app; };
  const inject = (method: "GET" | "POST", path: string, access: string, body?: unknown) =>
    api().inject({
      method, url: path,
      cookies: access === "" ? {} : { accessToken: access },
      ...(body === undefined ? {} : { headers: { "content-type": "application/json" }, payload: JSON.stringify(body) }),
    });
  const session = async (email: string): Promise<string> => {
    await inject("POST", "/v1/auth/register", "", { email, password: PASSWORD, displayName: "USDA fixture" });
    const login = await inject("POST", "/v1/auth/login", "", { email, password: PASSWORD });
    return login.cookies.find((c) => c.name === "accessToken")?.value ?? "";
  };
  const clean = async (): Promise<void> => {
    await sql`DELETE FROM meal_logs WHERE user_id IN (SELECT id FROM users WHERE email LIKE 'usda7a-%@example.com')`;
    await sql`DELETE FROM users WHERE email LIKE 'usda7a-%@example.com'`;
    await sql`DELETE FROM usda_food_portions WHERE fdc_id BETWEEN ${FIRST_ID} AND ${LAST_ID}`;
    await sql`DELETE FROM usda_foods WHERE fdc_id BETWEEN ${FIRST_ID} AND ${LAST_ID}`;
    // The fixtures' words go with their foods, as an import would take them.
    await sql.begin((tx) => usdaWordsRefresh(tx));
  };

  beforeAll(async () => {
    await clean();
    await importUsda(sql, [
      [
        "fndds",
        [
          fixture(90_000_201, "Zqxroute cappuccino, whole milk"),
          // "paneer" is on the curated list too, which is how the order test
          // reaches the USDA rung with a word a person would really type.
          fixture(90_000_202, "Paneer, zqxroute style"),
          ...Array.from({ length: RESERVE_FIXTURES }, (_, at) => fixture(90_000_210 + at, `Zqxreserve zqxspare ${String(at)}`)),
          // ROADMAP 43c: a word the list does not know, read as the word it nearly is.
          fixture(SPELT.biryani, "Biryani with chicken, zqxtag"),
          fixture(SPELT.lamb, "Zqxlamb stew"),
          fixture(SPELT.lam, "Zqxlam stew"),
          fixture(SPELT.curry, "Chili zqxcurry"),
          fixture(SPELT.sauce, "Zqxchilli zqxsauce"),
          fixture(SPELT.chili, "Zqxchili biryani"),
        ],
      ],
      ["cofid", UK_DISHES.map(([id, name]) => ukFixture(id, name))],
    ]);
    app = await buildApp(loadConfig(env), { redis: createMemoryRedis(), nutrition: { foodSearchProvider: off } });
    cookieA = await session("usda7a-alice@example.com");
    cookieB = await session("usda7a-bob@example.com");
  }, 60_000);

  afterAll(async () => {
    if (app !== undefined) await app.close();
    await clean();
    await sql.end({ timeout: 5 });
  });

  describe("the UK's dishes beside USDA's foods (ROADMAP 43d)", () => {
    const search = async (query: string): Promise<(FoodReference & { packaged?: unknown })[]> => {
      const res = await inject("GET", `/v1/nutrition/foods?q=${encodeURIComponent(query)}&limit=10`, cookieA);
      expect(res.statusCode, res.body).toBe(200);
      return res.json<{ items: (FoodReference & { packaged?: unknown })[] }>().items;
    };

    // The worst thing: a dish shown with no allergen when it holds milk, nuts or gluten. The table
    // gives no allergen list, so a dish carries none, and the phone never reads an empty list as
    // "No allergens listed": it shows what a USDA food shows.
    it("never gives a dish that holds milk an empty allergen list", async () => {
      const raita = (await search("raita")).find((i) => i.canonical === `usda_cofid_${String(UK.raita)}`);
      expect(raita).toBeDefined();
      expect(raita).not.toHaveProperty("packaged");
      expect(JSON.stringify(raita)).not.toMatch(/allergen/i);
    });

    it("finds five of the words people searched for and found nothing, each a dish of the UK's table", async () => {
      for (const [id, name, word] of UK_DISHES.slice(1)) {
        const found = (await search(word)).find((i) => i.canonical === `usda_cofid_${String(id)}`);
        expect(found, word).toMatchObject({ name, source: "usda", kcal: PER_100G.kcal, proteinG: PER_100G.proteinG, serving: 100, unit: "g" });
      }
    });

    it("keeps the dish where it came from, so a meal logged with it comes back to the same row", async () => {
      const canonical = `usda_cofid_${String(UK.vindaloo)}`;
      const res = await inject("POST", "/v1/nutrition/meals", cookieA, {
        mealName: "Zqxroute UK lunch", takenAt: new Date().toISOString(), items: [{ canonical, grams: 150 }],
      });
      expect(res.statusCode, res.body).toBe(201);
      const meal = res.json<{ meal: { items: Record<string, unknown>[] } }>().meal;
      // 150 g of the fixture: 213 × 1.5 = 319.5 → 320 kcal.
      expect(meal.items[0]).toMatchObject({ canonical, name: "Curry, lamb vindaloo, homemade", nutritionSource: "usda", gramsPoint: 150, kcalPoint: 320 });
    });
  });

  it("finds the food, names USDA as its source, and gives it the measure USDA lists", async () => {
    const res = await inject("GET", "/v1/nutrition/foods?q=zqxroute%20cappuccino&limit=10", cookieA);
    expect(res.statusCode, res.body).toBe(200);
    const items = res.json<{ items: FoodReference[] }>().items;
    expect(items[0]).toMatchObject({
      canonical: CANONICAL,
      name: "Zqxroute cappuccino, whole milk",
      source: "usda",
      kcal: PER_100G.kcal,
      proteinG: PER_100G.proteinG,
      fiberG: PER_100G.fiberG,
      serving: 240,
      unit: "cup",
    });
  });

  /** The order Kd chose on 2026-09-16, read off the response as a list of
   *  sources. No source may appear after one that ranks below it. */
  const inOrder = (sources: readonly FoodReference["source"][]): boolean => {
    const rank = { curated: 0, usda: 1, openfoodfacts: 2, estimate: 3, label: 4 };
    return sources.every((s, at) => at === 0 || rank[sources[at - 1] ?? s] <= rank[s]);
  };
  const sourcesFor = async (query: string, limit = 10): Promise<FoodReference["source"][]> => {
    const res = await inject("GET", `/v1/nutrition/foods?q=${encodeURIComponent(query)}&limit=${String(limit)}`, cookieA);
    expect(res.statusCode, res.body).toBe(200);
    const sources = res.json<{ items: FoodReference[] }>().items.map((i) => i.source);
    // A search never offers a scan's estimate: no table stands behind one.
    expect(sources).not.toContain("estimate");
    return sources;
  };

  describe("a food is found however it is spelt (ROADMAP 43c)", () => {
    const usdaFor = async (query: string): Promise<string[]> => {
      const res = await inject("GET", `/v1/nutrition/foods?q=${encodeURIComponent(query)}&limit=15`, cookieA);
      expect(res.statusCode, res.body).toBe(200);
      return res.json<{ items: FoodReference[] }>().items.filter((i) => i.source === "usda").map((i) => i.canonical);
    };
    const canonical = (fdcId: number): string => `usda_fndds_${String(fdcId)}`;

    it("never reads a word the list knows as another, even one a letter away", async () => {
      const lamb = await usdaFor("zqxlamb");
      expect(lamb).toContain(canonical(SPELT.lamb));
      expect(lamb).not.toContain(canonical(SPELT.lam));
      const lam = await usdaFor("zqxlam stew");
      expect(lam).toContain(canonical(SPELT.lam));
    });

    it("never reads a word the list knows as another when a word beside it is misspelt", async () => {
      // As typed nothing holds both; "zqxchilli" is one slip from "zqxchili", which is in a
      // biryani. Only the unknown word is read again, so the search still finds nothing.
      expect(await usdaFor("zqxchilli biriyani")).toEqual([]);
      expect(await usdaFor("zqxchili biriyani")).toContain(canonical(SPELT.chili));
    });

    it("searches a swapped word whole, never as the start of a longer one", async () => {
      // "zqxlaam" is read as "zqxlam"; as a start it would find Zqxlamb too.
      const found = await usdaFor("zqxlaam");
      expect(found).toContain(canonical(SPELT.lam));
      expect(found).not.toContain(canonical(SPELT.lamb));
    });

    it("finds the dish typed as people spell it", async () => {
      for (const typed of ["biriyani", "briyani", "Biriyani"]) {
        expect(await usdaFor(typed), typed).toContain(canonical(SPELT.biryani));
      }
      // One word of two misspelt, the other kept ("chilli" is a word of the UK table since 43d).
      expect(await usdaFor("chiili zqxcurry")).toContain(canonical(SPELT.curry));
      // The nearest of two list words: one slip, never two.
      const near = await usdaFor("zqxlammb");
      expect(near).toContain(canonical(SPELT.lamb));
      expect(near).not.toContain(canonical(SPELT.lam));
    });

    it("finds nothing for a made-up word, and never asks the packaged list for another word", async () => {
      expect(await usdaFor("xqzvbn")).toEqual([]);
      // A spelling no earlier search asked, so no answer of the packaged list is kept for it.
      off.asked.length = 0;
      expect(await usdaFor("biryanni")).toContain(canonical(SPELT.biryani));
      expect(off.asked).toEqual(["biryanni"]);
    });
  });

  it("puts our own list before USDA (Kd, 2026-09-16)", async () => {
    // "paneer" is on the curated list AND in a USDA fixture, so both rungs
    // answer: the curated Paneer must come first, because its numbers are the
    // ones Kd ruled on 2026-09-14 and USDA's own paneer entry is the one he
    // rejected.
    const sources = await sourcesFor("paneer");
    expect(sources).toContain("curated");
    expect(sources).toContain("usda");
    expect(sources[0]).toBe("curated");
    expect(inOrder(sources), sources.join(" ")).toBe(true);
  });

  it("puts USDA before packaged products", async () => {
    // Only the fixtures hold "zqxroute", so USDA cannot fill the page and the
    // packaged product is reached — in CI and on a machine with the whole table.
    const sources = await sourcesFor("zqxroute");
    expect(sources).toContain("usda");
    expect(sources).toContain("openfoodfacts");
    expect(sources[0]).toBe("usda");
    expect(inOrder(sources), sources.join(" ")).toBe(true);
  });

  it("holds three places of the web's box of 15 for packaged products when USDA could fill it", async () => {
    // Sixteen fixtures answer "zqxreserve", so USDA alone could fill the box the
    // web asks for — as a real "milk" or "peanut butter" did, leaving no jar at
    // all. The last three places go to packaged products.
    const usda = (n: number) => Array.from({ length: n }, () => "usda");
    const packaged = (n: number) => Array.from({ length: n }, () => "openfoodfacts");
    expect(await sourcesFor("zqxreserve", 15)).toEqual([...usda(12), ...packaged(3)]);
    expect(await sourcesFor("zqxreserve", 6)).toEqual([...usda(3), ...packaged(3)]);
  });

  it("never gives packaged products more of a small box than USDA keeps", async () => {
    // At most half of the places left: four read two and two, not one and three.
    expect(await sourcesFor("zqxreserve", 5)).toEqual(["usda", "usda", "usda", "openfoodfacts", "openfoodfacts"]);
    expect(await sourcesFor("zqxreserve", 4)).toEqual(["usda", "usda", "openfoodfacts", "openfoodfacts"]);
    expect(await sourcesFor("zqxreserve", 3)).toEqual(["usda", "usda", "openfoodfacts"]);
    expect(await sourcesFor("zqxreserve", 2)).toEqual(["usda", "openfoodfacts"]);
    // And a single place is USDA's.
    expect(await sourcesFor("zqxreserve", 1)).toEqual(["usda"]);
  });

  it("gives USDA back the places packaged products leave empty, as when Open Food Facts times out", async () => {
    // A query of its own, so no answer cached by the tests above can stand in.
    off.silent.push("zqxreserve zqxspare");
    expect(await sourcesFor("zqxreserve zqxspare", 15)).toEqual(Array.from({ length: 15 }, () => "usda"));
    expect(off.asked).toContain("zqxreserve zqxspare");
  });

  it("saves it by grams with the table's numbers scaled, and nothing else's", async () => {
    const created = await inject("POST", "/v1/nutrition/meals", cookieA, {
      mealName: "Zqxroute morning",
      takenAt: new Date().toISOString(),
      items: [{ canonical: CANONICAL, grams: 250 }],
    });
    expect(created.statusCode, created.body).toBe(201);
    const meal = created.json<{ meal: { id: string; origin: string; items: Record<string, unknown>[]; totals: Record<string, number> } }>().meal;
    mealId = meal.id;
    expect(meal.origin).toBe("manual");
    // 250 g of the fixture: 213 × 2.5 = 532.5 → 533 kcal; 11.5 × 2.5 = 28.75 → 28.8 g
    // of protein; 27.3 × 2.5 = 68.25 → 68.3 g of carbohydrate; 6.4 × 2.5 = 16 g of fat.
    expect(meal.items).toHaveLength(1);
    expect(meal.items[0]).toMatchObject({
      canonical: CANONICAL,
      name: "Zqxroute cappuccino, whole milk",
      nutritionSource: "usda",
      gramsPoint: 250,
      kcalPoint: 533,
      proteinG: 28.8,
      carbsG: 68.3,
      fatG: 16,
    });
    expect(meal.totals["kcalPoint"]).toBe(533);
  });

  it("reads back for its owner and 404s for anyone else", async () => {
    const mine = await inject("GET", `/v1/nutrition/meals/${mealId}`, cookieA);
    expect(mine.statusCode).toBe(200);
    expect(mine.json<{ meal: { items: { nutritionSource: string }[] } }>().meal.items[0]?.nutritionSource).toBe("usda");
    expect((await inject("GET", `/v1/nutrition/meals/${mealId}`, cookieB)).statusCode).toBe(404);
    expect((await inject("GET", `/v1/nutrition/meals/${mealId}`, "")).statusCode).toBe(401);
  });

  it("refuses a USDA canonical the table does not hold, and never asks Open Food Facts about one", async () => {
    off.asked.length = 0;
    const res = await inject("POST", "/v1/nutrition/meals", cookieA, {
      mealName: "Not a food",
      takenAt: new Date().toISOString(),
      items: [{ canonical: "usda_fndds_90000299", grams: 100 }],
    });
    expect(res.statusCode).toBe(400);
    expect(res.json<{ error: string }>().error).toBe("unknown_food");
    // Falling through would send "usda_fndds_90000299" to their search index,
    // where the top hit for it could only ever be the wrong food.
    expect(off.asked).toEqual([]);
  });
});
