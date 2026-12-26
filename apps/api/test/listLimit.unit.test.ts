// The most list items one request may carry (`src/listLimit.ts`). No database: every request here
// is signed out, so a request the check lets through is answered 401 by the route's sign-in, and
// one it refuses is answered 413 before the route reads anything.
// The job's worst thing, a member's longest run refused and lost, is tested signed in: the two run
// routes settle who is asking before they read a body (21a-iii-c), so signed out they never reach
// the check (`geo.runs.record.routes.test.ts`, `geo.runs.climb.routes.test.ts`).
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { RUN_MAX_PAUSES, RUN_MAX_POINTS, runClimbRequestSchema, saveRunRequestSchema } from "@app/shared";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { countJson, countJsonListItems, countJsonObjectMembers, countListItems, LIST_ITEMS_MOST } from "../src/listLimit.js";

type App = Awaited<ReturnType<typeof buildApp>>;

/** Twelve hours of one point a second and the most pauses the phone keeps, as the phone sends them. */
interface SentRun {
  runId: string;
  startedAt: string;
  elapsedMs: number;
  name: string;
  effort: number;
  note: null;
  points: (number | null)[][];
  pauses: number[][];
}
function longestRun(extraPoints = 0): SentRun {
  const points: (number | null)[][] = [];
  for (let i = 0; i < RUN_MAX_POINTS + extraPoints; i++) points.push([i * 1000, 26.1445 + i / 110_760, 91.7362, i % 2 === 0 ? 5 : null]);
  const pauses: number[][] = [];
  for (let i = 0; i < RUN_MAX_PAUSES; i++) pauses.push([i * 20_000 + 1000, i * 20_000 + 2000]);
  return {
    runId: "3f2b8c1e-4d5a-4b6c-8d7e-9f0a1b2c3d4e",
    startedAt: "2026-11-08T05:00:00.000Z",
    elapsedMs: RUN_MAX_POINTS * 1000,
    name: "Long Run",
    effort: 8,
    note: null,
    points,
    pauses,
  };
}

describe("the most list items one request may carry", () => {
  let app: App | undefined;
  let ip = 0;
  const post = (url: string, payload: unknown) => {
    if (app === undefined) throw new Error("beforeAll did not build the app");
    return app.inject({
      method: "POST",
      url,
      remoteAddress: `10.77.0.${String((ip++ % 250) + 1)}`,
      headers: { "content-type": "application/json" },
      payload: typeof payload === "string" ? payload : JSON.stringify(payload),
    });
  };

  beforeAll(async () => {
    app = await buildApp(
      loadConfig({
        NODE_ENV: "test",
        DATABASE_URL: "postgres://x:y@localhost:5432/z",
        WEB_ORIGIN: "http://localhost:5173",
        JWT_SECRET: "list-limit-secret-0123456789abcdef-32", // dummy test value, gitleaks:allow
        LOG_LEVEL: "error",
      }),
    );
  });
  afterAll(async () => {
    await app?.close();
  });

  it("twelve hours of points and 2,000 pauses count exactly what the run routes allow", () => {
    expect(countListItems(longestRun(), Number.MAX_SAFE_INTEGER)).toBe(RUN_MAX_POINTS * 5 + RUN_MAX_PAUSES * 3);
  });

  it(`an ordinary route takes ${LIST_ITEMS_MOST.toLocaleString("en")} list items and refuses one more`, async () => {
    expect((await post("/v1/geo/saved-routes", { points: new Array(LIST_ITEMS_MOST).fill(0) })).statusCode).toBe(401);
    const res = await post("/v1/geo/saved-routes", { points: new Array(LIST_ITEMS_MOST + 1).fill(0) });
    expect(res.statusCode).toBe(413);
    const body: unknown = JSON.parse(res.body);
    expect(body).toMatchObject({ error: "too_many_items", message: "This request holds more items than the server takes." });
  });

  it("lists are counted together, however they are spread or nested", async () => {
    const half = Math.ceil((LIST_ITEMS_MOST + 1) / 2);
    expect((await post("/v1/geo/saved-routes", { a: new Array(half).fill(1), b: { c: new Array(half).fill(1) } })).statusCode).toBe(413);
    // 5,001 lists of five: 5,001 items in the outer list and 25,005 inside.
    expect((await post("/v1/geo/saved-routes", new Array(5001).fill([1, 2, 3, 4, 5]))).statusCode).toBe(413);
  });

  it("a 1 MB body of 500,000 junk items is refused at once, and nothing it held is said back", async () => {
    const junk = JSON.stringify({ points: new Array(500_000).fill(7) });
    const started = performance.now();
    const res = await post("/v1/geo/saved-routes", junk);
    const ms = performance.now() - started;
    expect(res.statusCode).toBe(413);
    expect(res.body).not.toContain("7,7");
    expect(ms).toBeLessThan(500);
  });

  it("the body is counted in its text, before it is parsed: a cut-off body with too many items is 413, not 400", async () => {
    const cut = `{"points":[${new Array(LIST_ITEMS_MOST + 1).fill("1").join(",")}`;
    expect((await post("/v1/geo/saved-routes", cut)).statusCode).toBe(413);
    expect((await post("/v1/geo/saved-routes", `{"points":[1,2`)).statusCode).toBe(400);
  });

  it("Fastify's own JSON rules still hold: an empty body, a __proto__ key and a constructor key are refused", async () => {
    expect((await post("/v1/geo/saved-routes", "")).statusCode).toBe(400);
    expect((await post("/v1/geo/saved-routes", `{"__proto__":{"isAdmin":true}}`)).statusCode).toBe(400);
    expect((await post("/v1/geo/saved-routes", `{"constructor":{"prototype":{"isAdmin":true}}}`)).statusCode).toBe(400);
    expect((await post("/v1/geo/saved-routes", `{"a":1}`)).statusCode).toBe(401);
  });

  it("a list in the query string is counted as well", async () => {
    if (app === undefined) throw new Error("beforeAll did not build the app");
    const query = new Array(LIST_ITEMS_MOST + 1).fill("a=1").join("&");
    const res = await app.inject({ method: "GET", url: `/v1/geo/runs?${query}`, remoteAddress: "10.77.1.1" });
    expect(res.statusCode).toBe(413);
  });

  describe("countJsonListItems, on the text, gives what countListItems gives on the parsed value", () => {
    const cases: [string, unknown][] = [
      ["nothing but a number", 7],
      ["a string full of brackets and commas", "[1,2],[3]{4,5}"],
      ["escaped quotes and backslashes", ['a\\"b', "c\\", '"', "\\\\", "[,]"]],
      ["empty lists, alone and nested", [[], [[]], { a: [] }]],
      ["objects in lists and lists in objects", [{ a: [1, 2], b: { c: [3, [4, 5]] } }, null, true, false]],
      ["numbers of every shape", [-1.5e10, 0, 3.14, 1e-7]],
      ["words from outside, any alphabet", ["ഒരു ഓട്ടം", "跑步 [1,2]", "🏃‍♀️,🏃"]],
      ["the longest run", longestRun()],
    ];
    for (const [what, value] of cases) {
      it(what, () => {
        const most = Number.MAX_SAFE_INTEGER;
        expect(countJsonListItems(JSON.stringify(value), most)).toBe(countListItems(value, most));
        expect(countJsonListItems(JSON.stringify(value, null, 2), most)).toBe(countListItems(value, most));
      });
    }

    it("stops as soon as the most is passed", () => {
      expect(countJsonListItems(`[${new Array(1000).fill("0").join(",")}]`, 10)).toBe(11);
    });
  });

  it("a run with too many points, pauses or still stretches is refused before one is read", () => {
    const whole = longestRun();
    const forClimb = { elapsedMs: whole.elapsedMs, points: whole.points, pauses: whole.pauses };
    for (const [schema, run] of [[saveRunRequestSchema, whole], [runClimbRequestSchema, forClimb]] as const) {
      const tooManyPoints = schema.safeParse({ ...run, points: new Array(RUN_MAX_POINTS + 1).fill("x") });
      expect(tooManyPoints.success).toBe(false);
      expect(tooManyPoints.error?.issues.length).toBe(1);
      const tooManyPauses = schema.safeParse({ ...run, pauses: new Array(RUN_MAX_PAUSES + 1).fill("x") });
      expect(tooManyPauses.error?.issues.length).toBe(1);
      // The still stretches (37k) are counted before one is read, as the pauses are.
      const tooManyStill = schema.safeParse({ ...run, still: new Array(RUN_MAX_PAUSES + 1).fill("x") });
      expect(tooManyStill.error?.issues.map((issue) => issue.message)).toEqual(["too many still stretches"]);
      expect(schema.safeParse(run).success).toBe(true);
      const notAList = schema.safeParse({ ...run, points: "not a list" });
      expect(notAList.error?.issues.map((issue) => issue.message)).toEqual(["Invalid input: expected array, received string"]);
    }
  });

  describe("countListItems", () => {
    it("counts items, not lists, and nothing outside a list", () => {
      expect(countListItems(null, 10)).toBe(0);
      expect(countListItems("a string of [1,2,3]", 10)).toBe(0);
      expect(countListItems({ a: 1, b: { c: "x" } }, 10)).toBe(0);
      expect(countListItems([], 10)).toBe(0);
      // three in the outer list, two in [2, 3], one in [4]
      expect(countListItems([1, [2, 3], { d: [4] }], 10)).toBe(6);
    });

    it("stops as soon as the most is passed", () => {
      expect(countListItems([new Array(1000).fill(0), new Array(1000).fill(0)], 10)).toBe(1002);
      expect(countListItems([1, 2, 3], 2)).toBe(3);
    });

    it("a list nested 200,000 deep is counted without running out of stack", () => {
      let deep: unknown = [];
      for (let i = 0; i < 200_000; i++) deep = [deep];
      expect(countListItems(deep, Number.MAX_SAFE_INTEGER)).toBe(200_000);
    });
  });
});

describe("the object keys a body holds, for a route that names its most (job 64b-i, round one, H1)", () => {
  /** The same count walked over the parsed value, to hold the text's count to. */
  const membersOf = (value: unknown): number => {
    if (Array.isArray(value)) return value.reduce((n: number, v: unknown) => n + membersOf(v), 0);
    if (typeof value === "object" && value !== null) return Object.values(value).reduce((n: number, v: unknown) => n + 1 + membersOf(v), 0);
    return 0;
  };
  it.each<[string, unknown]>([
    ["nothing", {}],
    ["one key", { a: 1 }],
    ["three keys", { a: 1, b: 2, c: 3 }],
    ["an empty object in a list", [{}]],
    ["objects in a list", [{ a: 1 }, { b: 2, c: 3 }]],
    ["nested objects", { a: { b: { c: {} } }, d: [{ e: 1 }] }],
    ["keys and values that hold commas, braces, colons and quotes", { "a,b": "{c:d},", 'e"f': "[g, h]", "i\\": "\\" }],
    ["a list of numbers holds no keys", [1, 2, 3]],
    ["a string alone holds none", "a, b: {c}"],
  ])("%s", (_name, value) => {
    expect(countJsonObjectMembers(JSON.stringify(value), Number.MAX_SAFE_INTEGER)).toBe(membersOf(value));
    expect(countJsonObjectMembers(JSON.stringify(value, null, 2), Number.MAX_SAFE_INTEGER)).toBe(membersOf(value));
  });

  it("stops as soon as the most is passed", () => {
    const many = JSON.stringify(Object.fromEntries(Array.from({ length: 1000 }, (_, i) => [`k${String(i)}`, i])));
    expect(countJsonObjectMembers(many, 10)).toBe(11);
  });

  // Both in one pass (40f's re-check, N2), stopped by whichever is passed first.
  it("counts the items and the names of one text together, and stops at either", () => {
    const text = JSON.stringify({ points: [[0, -1.5, 91.7, null], [1000, 26.1, 91.7, 5]], app: { id: "com.strava", name: "a,[b" }, pauses: [] });
    expect(countJson(text, { items: 1000, members: 1000 })).toEqual({ items: 10, members: 5 });
    expect(countJson(text, { items: 3, members: 1000 })).toEqual({ items: 4, members: 1 });
    expect(countJson(text, { items: 1000, members: 2 })).toEqual({ items: 10, members: 3 });
  });

  // The save route that names one settles who is asking before it reads a body, so its 413 is tested signed in
  // (`training.camera.routes.test.ts`, the reviewer's 131,594 keys).
  it("a route that names none counts no keys: a body of 50,000 keys reaches its sign-in", async () => {
    const app = await buildApp(
      loadConfig({
        NODE_ENV: "test",
        DATABASE_URL: "postgres://x:y@localhost:5432/z",
        WEB_ORIGIN: "http://localhost:5173",
        JWT_SECRET: "list-limit-secret-0123456789abcdef-32", // dummy test value, gitleaks:allow
        LOG_LEVEL: "error",
      }),
    );
    const post = (url: string, payload: string) => app.inject({ method: "POST", url, remoteAddress: "10.77.1.1", headers: { "content-type": "application/json" }, payload });
    try {
      const keys = (n: number) => JSON.stringify(Object.fromEntries(Array.from({ length: n }, (_, i) => [`k${String(i)}`, 1])));
      expect((await post("/v1/geo/saved-routes", keys(50_000))).statusCode).toBe(401);
    } finally {
      await app.close();
    }
  });
});
