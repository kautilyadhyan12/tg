// The free plan's last 7 days (ROADMAP Stage 5 21e-iv-a; Kd, rulings/2026-12-05-21e-plan.md: "Last 90 days should be 7
// days"): wherever a past day is read, workouts, runs, the food diary and body measurements, a free person, and a member
// of a business that stopped paying, read back their last 7 whole days; a person on KWAZO Pro, and a member of a paying
// business, read every day. Nothing is deleted: what lies before the 7 days is kept and read again the day they pay.
// Real Postgres; DATABASE_URL-gated.
//
// THE WORST THING THIS JOB COULD DO: Ravi pays for KWAZO Pro, or Asha's business pays, and still reads back only a week
// of their runs, meals or body measurements; or a free person's older days are lost. The first tests are those.
import { randomUUID } from "node:crypto";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  appWorkoutsListSchema,
  bodyMeasurementListResponseSchema,
  foodWeekResponseSchema,
  mealPageSchema,
  proFeaturesMeSchema,
  runDaysResponseSchema,
  runPageSchema,
  runRecordsSchema,
  workoutPageSchema,
} from "@app/shared";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { bustEntitlements } from "../src/modules/entitlements/service.js";
import { createMemoryRedis } from "../src/redis.js";

const url = process.env["DATABASE_URL"];
const d = describe.skipIf(url === undefined || url === "");

const PASSWORD = "a-Perfectly-fine-pw-1"; // dummy fixture, gitleaks:allow
const PREFIX = "histlim-t-";
const ZONE = "Asia/Kolkata";

const baseEnv = {
  NODE_ENV: "test",
  DATABASE_URL: url ?? "",
  WEB_ORIGIN: "http://localhost:5173",
  JWT_SECRET: "history-limit-test-secret-0123456789", // dummy test value, gitleaks:allow
  LOG_LEVEL: "error",
};

interface Person {
  id: string;
  access: string;
}

/** What each read gave a person: how many of their runs, meals, body measurements, watch workouts and workouts. */
interface Read {
  runs: number;
  runTotal: number;
  meals: number;
  body: number;
  watch: number;
  workouts: number;
}

d("the free plan's last 7 days (real Postgres)", () => {
  const sql = postgres(url ?? "", { prepare: false, max: 5 });
  const redis = createMemoryRedis();
  let app: Awaited<ReturnType<typeof buildApp>> | undefined;
  const api = () => {
    if (app === undefined) throw new Error("beforeAll did not build the app");
    return app;
  };

  let ip = 0;
  const nextIp = () => `10.58.${String(Math.floor(ip / 250))}.${String((ip++ % 250) + 1)}`;
  let seq = 0;
  const inject = (opts: { method?: "GET" | "POST"; url: string; access?: string; body?: unknown }) =>
    api().inject({
      method: opts.method ?? "GET",
      url: opts.url,
      remoteAddress: nextIp(),
      headers: opts.body === undefined ? {} : { "content-type": "application/json" },
      cookies: opts.access === undefined ? {} : { accessToken: opts.access },
      ...(opts.body === undefined ? {} : { payload: JSON.stringify(opts.body) }),
    });
  const get = async (access: string, path: string): Promise<unknown> => {
    const res = await inject({ url: path, access });
    expect(res.statusCode, `${path}: ${res.body}`).toBe(200);
    return res.json();
  };

  /** A person signed in, in India's time zone. */
  const person = async (name: string): Promise<Person> => {
    const email = `${PREFIX}${name.toLowerCase()}-${String(seq++)}@example.com`;
    const reg = await inject({ method: "POST", url: "/v1/auth/register", body: { email, password: PASSWORD, displayName: name } });
    if (reg.statusCode !== 201) throw new Error(`register failed: ${reg.body}`);
    const login = await inject({ method: "POST", url: "/v1/auth/login", body: { email, password: PASSWORD } });
    const access = login.cookies.find((c) => c.name === "accessToken")?.value ?? "";
    const id = reg.json<{ userId: string }>().userId;
    await sql`UPDATE users SET timezone = ${ZONE} WHERE id = ${id}`;
    return { id, access };
  };
  const ownPlan = async (userId: string, status: string) => {
    await sql`INSERT INTO subscriptions (owner_type, owner_id, plan_id, status, provider) SELECT 'user', ${userId}, id, ${status}, 'pilot' FROM plans WHERE code = 'pro_us_m'`;
  };
  /** A business with a plan in this state, and these people its members. */
  const business = async (status: string, ...members: Person[]): Promise<void> => {
    const owner = await person("Owner");
    const [gym] = await sql<{ id: string }[]>`INSERT INTO gyms (slug, name, owner_user_id) VALUES (${`${PREFIX}${String(seq++)}`}, 'Iron Temple', ${owner.id}) RETURNING id`;
    if (gym === undefined) throw new Error("no gym");
    await sql`INSERT INTO subscriptions (owner_type, owner_id, plan_id, status, provider) SELECT 'gym', ${gym.id}, id, ${status}, 'pilot' FROM plans WHERE code = 'org_b1_us_m'`;
    for (const m of members) await sql`INSERT INTO gym_members (gym_id, user_id) VALUES (${gym.id}, ${m.id})`;
  };

  /** The start of the day `back` days before today, in India's zone, and that day's date. */
  const dayStart = async (back: number): Promise<{ at: Date; day: string }> => {
    const [row] = await sql<{ at: Date; day: string }[]>`
      SELECT ((date_trunc('day', now() AT TIME ZONE ${ZONE}) - make_interval(days => ${back})) AT TIME ZONE ${ZONE}) AS at,
             to_char(date_trunc('day', now() AT TIME ZONE ${ZONE}) - make_interval(days => ${back}), 'YYYY-MM-DD') AS day`;
    if (row === undefined) throw new Error("no day");
    return row;
  };

  const minutes = (at: Date, m: number): Date => new Date(at.getTime() + m * 60_000);

  /** One of each thing the person keeps of a day, from `at` to a quarter of an hour after it: a gym workout from a watch
   *  first (a watch's workout that KWAZO's own run or workout began inside is not shown), then a run with a fastest 5 km
   *  of `best5k` seconds, a workout, a meal and a body measurement. */
  const dayOf = async (p: Person, at: Date, best5k: number): Promise<void> => {
    await sql`INSERT INTO app_workouts (id, user_id, kind, name, started_at, ended_at, moving_s, time_zone, from_app, from_package)
      VALUES (${randomUUID()}, ${p.id}, 70, 'Strength training', ${at}, ${minutes(at, 5)}, 300, ${ZONE}, 'Garmin Connect', 'com.garmin.android.apps.connectmobile')`;
    await sql`INSERT INTO runs (id, user_id, started_at, duration_s, distance_m, elapsed_s, name, run_calc_version, best_5k_s, time_zone)
      VALUES (${randomUUID()}, ${p.id}, ${minutes(at, 10)}, 1800, 5200, 1800, 'Morning Run', 1, ${best5k}, ${ZONE})`;
    await sql`INSERT INTO workouts (id, user_id, started_at, platform, engine_version) VALUES (${randomUUID()}, ${p.id}, ${minutes(at, 12)}, 'android', 'test')`;
    await sql`INSERT INTO meal_logs (user_id, taken_at, items, kcal_point, kcal_low, kcal_high, portion_source, nutrition_sources, calc_version)
      VALUES (${p.id}, ${minutes(at, 14)}, ${sql.json([])}, 500, 450, 550, 'default', ${sql.array(["curated"])}, 1)`;
    await sql`INSERT INTO body_measurements (user_id, measured_at, weight_kg) VALUES (${p.id}, ${minutes(at, 15)}, 70)`;
  };

  /** Everything the person reads back of their past, each list in one page. */
  const readBack = async (p: Person): Promise<Read> => {
    const runs = runPageSchema.parse(await get(p.access, "/v1/geo/runs?limit=50"));
    const meals = mealPageSchema.parse(await get(p.access, "/v1/nutrition/meals?limit=50"));
    const body = bodyMeasurementListResponseSchema.parse(await get(p.access, "/v1/nutrition/body-measurements?limit=50"));
    const watch = appWorkoutsListSchema.parse(await get(p.access, "/v1/training/app-workouts?limit=20"));
    const workouts = workoutPageSchema.parse(await get(p.access, "/v1/workouts?limit=50"));
    return { runs: runs.items.length, runTotal: runs.total.runs, meals: meals.items.length, body: body.items.length, watch: watch.items.length, workouts: workouts.items.length };
  };
  /** What the database holds of the person: nothing is ever deleted by the plan. */
  const kept = async (p: Person): Promise<Read> => {
    const [row] = await sql<Read[]>`
      SELECT (SELECT count(*)::int FROM runs WHERE user_id = ${p.id}) AS runs,
             (SELECT count(*)::int FROM runs WHERE user_id = ${p.id}) AS "runTotal",
             (SELECT count(*)::int FROM meal_logs WHERE user_id = ${p.id}) AS meals,
             (SELECT count(*)::int FROM body_measurements WHERE user_id = ${p.id}) AS body,
             (SELECT count(*)::int FROM app_workouts WHERE user_id = ${p.id}) AS watch,
             (SELECT count(*)::int FROM workouts WHERE user_id = ${p.id}) AS workouts`;
    if (row === undefined) throw new Error("no row");
    return row;
  };
  const ALL: Read = { runs: 2, runTotal: 2, meals: 2, body: 2, watch: 2, workouts: 2 };
  const WEEK: Read = { runs: 1, runTotal: 1, meals: 1, body: 1, watch: 1, workouts: 1 };

  /** Two days of each thing: one 2 days ago, and one 40 days ago (a slower 5 km). */
  const twoDays = async (p: Person): Promise<{ recent: { at: Date; day: string }; old: { at: Date; day: string } }> => {
    const recent = await dayStart(2);
    const old = await dayStart(40);
    await dayOf(p, minutes(recent.at, 7 * 60), 1500);
    await dayOf(p, minutes(old.at, 7 * 60), 1600);
    return { recent, old };
  };

  const mine = sql`SELECT id FROM users WHERE email LIKE ${`${PREFIX}%`}`;
  const clear = async () => {
    await sql`DELETE FROM gym_members WHERE gym_id IN (SELECT id FROM gyms WHERE slug LIKE ${`${PREFIX}%`})`;
    await sql`DELETE FROM subscriptions WHERE owner_type = 'gym' AND owner_id IN (SELECT id FROM gyms WHERE slug LIKE ${`${PREFIX}%`})`;
    await sql`DELETE FROM gyms WHERE slug LIKE ${`${PREFIX}%`}`;
    await sql`DELETE FROM subscriptions WHERE owner_type = 'user' AND owner_id IN (${mine})`;
    for (const table of ["runs", "meal_logs", "body_measurements", "app_workouts", "workouts"] as const) {
      await sql`DELETE FROM ${sql(table)} WHERE user_id IN (${mine})`;
    }
    await sql`DELETE FROM users WHERE email LIKE ${`${PREFIX}%`}`;
  };

  beforeAll(async () => {
    await clear();
    app = await buildApp(loadConfig(baseEnv), { redis });
  }, 60_000);
  afterAll(async () => {
    if (app !== undefined) await app.close();
    await clear();
    await sql.end({ timeout: 5 });
  }, 60_000);

  describe("THE WORST THING: a person who pays, or whose business pays, reads back only a week", () => {
    it("Ravi, on KWAZO Pro, reads every day of his runs, meals, body measurements and workouts", { timeout: 60_000 }, async () => {
      const ravi = await person("Ravi");
      await ownPlan(ravi.id, "active");
      const { old } = await twoDays(ravi);
      expect(await readBack(ravi)).toEqual(ALL);
      // The calendar's old month, his records and 30 days of food, all of it.
      const month = runDaysResponseSchema.parse(await get(ravi.access, `/v1/geo/runs/days?month=${old.day.slice(0, 7)}`));
      expect(month.days.map((x) => x.day)).toContain(old.day);
      expect(month.first).toBe(old.day);
      const records = runRecordsSchema.parse(await get(ravi.access, "/v1/geo/runs/records"));
      expect(records.k5?.value).toBe(1500);
      expect(records.k5?.before).toBe(1600);
      // His records are every run's already: no second set beside them.
      expect(records.allTime).toBeUndefined();
      const food = foodWeekResponseSchema.parse(await get(ravi.access, "/v1/nutrition/food-week?days=30"));
      expect(food.span).toBe(30);
      // Every month's runs counted, and no first day told to the phone.
      const page = runPageSchema.parse(await get(ravi.access, "/v1/geo/runs?limit=50"));
      expect(page.months.reduce((n, m) => n + m.runs, 0)).toBe(2);
      const me = proFeaturesMeSchema.parse(await get(ravi.access, "/v1/entitlements/me"));
      expect(me.history_from).toBeNull();
    });

    it("Asha, whose business pays (active or on its trial), reads every day", { timeout: 60_000 }, async () => {
      const asha = await person("Asha");
      const tara = await person("Tara");
      await business("active", asha);
      await business("trialing", tara);
      for (const p of [asha, tara]) {
        await twoDays(p);
        expect(await readBack(p)).toEqual(ALL);
        expect(foodWeekResponseSchema.parse(await get(p.access, "/v1/nutrition/food-week?days=30")).span).toBe(30);
      }
    });

    it("a free person's older days are kept, and read again the moment they pay", { timeout: 60_000 }, async () => {
      const faye = await person("Faye");
      await twoDays(faye);
      // Read while free, so the server's 60-second memory holds the free plan when she pays.
      expect(await readBack(faye)).toEqual(WEEK);
      expect(await kept(faye)).toEqual(ALL);
      await ownPlan(faye.id, "active");
      await bustEntitlements(redis, faye.id);
      expect(await readBack(faye)).toEqual(ALL);
    });
  });

  describe("a free person, and a member of a business that stopped paying, read their last 7 days", () => {
    it("Faye and Leo read the 2-day-old day and never the 40-day-old one, in every list", { timeout: 60_000 }, async () => {
      const faye = await person("Faye");
      const leo = await person("Leo");
      const lee = await person("Lee");
      await business("canceled", leo);
      await business("expired", lee);
      await ownPlan(lee.id, "canceled");
      for (const p of [faye, leo, lee]) {
        await twoDays(p);
        expect(await readBack(p)).toEqual(WEEK);
        expect(await kept(p)).toEqual(ALL);
      }
    });

    it("the runs' calendar, records and the food week stop at the 7 days too", { timeout: 60_000 }, async () => {
      const faye = await person("Faye");
      const { recent, old } = await twoDays(faye);
      const month = runDaysResponseSchema.parse(await get(faye.access, `/v1/geo/runs/days?month=${old.day.slice(0, 7)}`));
      expect(month.days.map((x) => x.day)).not.toContain(old.day);
      // The calendar goes back no further than the plan reads.
      expect(month.first).toBe(recent.day);
      // The records are from the 7 days: the 2-day-old 5 km, with no slower one before it.
      const records = runRecordsSchema.parse(await get(faye.access, "/v1/geo/runs/records"));
      expect(records.k5?.value).toBe(1500);
      expect(records.k5?.before).toBeNull();
      // 30 days asked, 7 given: a day the plan does not read is never drawn as a day with no meals.
      const food = foodWeekResponseSchema.parse(await get(faye.access, "/v1/nutrition/food-week?days=30"));
      expect(food.span).toBe(7);
      expect(food.days).toHaveLength(7);
      expect(food.days.reduce((n, x) => n + x.meals, 0)).toBe(1);
      // The month totals count the 7 days alone (its review, T3), and the phone is told where they begin (L2): the start
      // of the 7th day back in her own zone, the instant every list reads from.
      const page = runPageSchema.parse(await get(faye.access, "/v1/geo/runs?limit=50"));
      expect(page.months).toEqual([{ month: recent.day.slice(0, 7), runs: 1, distanceM: 5200 }]);
      const me = proFeaturesMeSchema.parse(await get(faye.access, "/v1/entitlements/me"));
      expect(me.entitlements.history_days).toBe(7);
      expect(me.history_from).toBe((await dayStart(6)).at.toISOString());
    });

    it("a new record is judged against every run: an older, faster 5 km is told beside the 7 days' best", { timeout: 60_000 }, async () => {
      // Its review, T1: the older run is the FASTER one, so the 7 days' best and every run's best differ.
      const fred = await person("Fred");
      const recent = await dayStart(2);
      const old = await dayStart(20);
      await dayOf(fred, minutes(recent.at, 7 * 60), 1700);
      await dayOf(fred, minutes(old.at, 7 * 60), 1400);
      const records = runRecordsSchema.parse(await get(fred.access, "/v1/geo/runs/records"));
      expect(records.k5?.value).toBe(1700);
      expect(records.allTime?.k5).toBe(1400);
    });

    it("a run's own page still says which of all the person's records it holds", { timeout: 60_000 }, async () => {
      const faye = await person("Faye");
      await twoDays(faye);
      const runs = runPageSchema.parse(await get(faye.access, "/v1/geo/runs?limit=5"));
      const recent = runs.items[0];
      if (recent === undefined) throw new Error("no run");
      const page = await get(faye.access, `/v1/geo/runs/${recent.id}`);
      expect((page as { run: { records: string[] } }).run.records).toContain("k5");
    });
  });

  it("the 7 days are 7 whole days of the person's own: the evening of the 8th is in none", { timeout: 60_000 }, async () => {
    const gina = await person("Gina");
    const first = await dayStart(6);
    const before = await dayStart(7);
    // Half an hour before the first of the 7 midnights, and half an hour after it.
    await dayOf(gina, minutes(first.at, -30), 1700);
    await dayOf(gina, minutes(first.at, 30), 1600);
    expect(await readBack(gina)).toEqual(WEEK);
    const month = runDaysResponseSchema.parse(await get(gina.access, `/v1/geo/runs/days?month=${before.day.slice(0, 7)}`));
    expect(month.days.map((x) => x.day)).not.toContain(before.day);
    const food = foodWeekResponseSchema.parse(await get(gina.access, "/v1/nutrition/food-week?days=7"));
    expect(food.days[0]?.day).toBe(first.day);
    expect(food.days[0]?.meals).toBe(1);
  });

  it("each list is the person's own: a stranger's days are in none of them", { timeout: 60_000 }, async () => {
    const ravi = await person("Ravi");
    const stranger = await person("Sam");
    await ownPlan(ravi.id, "active");
    await twoDays(stranger);
    expect(await readBack(ravi)).toEqual({ runs: 0, runTotal: 0, meals: 0, body: 0, watch: 0, workouts: 0 });
  });

  it("a list read signed out is refused", async () => {
    for (const path of ["/v1/geo/runs", "/v1/geo/runs/days?month=2026-12", "/v1/geo/runs/records", "/v1/nutrition/meals", "/v1/nutrition/body-measurements", "/v1/nutrition/food-week?days=7", "/v1/training/app-workouts"]) {
      expect((await inject({ url: path })).statusCode, path).toBe(401);
    }
  });
});
