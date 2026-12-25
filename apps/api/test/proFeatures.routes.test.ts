// What only KWAZO Pro has (ROADMAP Stage 5 21e-iii; Kd, rulings/2026-12-05-21e-plan.md): the meal plan and What to
// eat's ideas, one's own daily numbers and the Nutrients page, the run plan, the pace chart and Progress's predictions.
// A paying person and a member of a paying business have them; a free person, and a member of a business that stopped
// paying, are refused by the server. Real Postgres; RevenueCat's network answered from a map in its own shape, as
// subscription.routes.test.ts does. DATABASE_URL-gated.
//
// THE WORST THING THIS JOB COULD DO: Ravi pays and still meets a lock, or Asha, a member of a paying business, is locked
// out and sent to buy KWAZO Pro. The first tests are those.
import { randomUUID } from "node:crypto";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PRO_ONLY, entitlementsMeReplySchema, nutritionTargetsResponseSchema, runDetailResponseSchema, runPlanResponseSchema } from "@app/shared";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { insertRun } from "../src/modules/geo/repo.js";
import { createRevenueCatApi } from "../src/modules/storePlans/revenuecat.js";
import { createMemoryRedis } from "../src/redis.js";
import { asAnswered, storeIdsOf } from "./storeIds.js";
import { ageFirst } from "./setAge.js";

const url = process.env["DATABASE_URL"];
const d = describe.skipIf(url === undefined || url === "");

const KEY = ["sk", "ProFeaturesRouteSuiteKey01234"].join("_");
const PASSWORD = "a-Perfectly-fine-pw-1"; // dummy fixture, gitleaks:allow
const PREFIX = "profeat-t-";
const DAY = 24 * 60 * 60 * 1000;

const baseEnv = {
  NODE_ENV: "test",
  DATABASE_URL: url ?? "",
  WEB_ORIGIN: "http://localhost:5173",
  JWT_SECRET: "pro-features-test-secret-0123456789", // dummy test value, gitleaks:allow
  LOG_LEVEL: "error",
};

/** Setup's answers, finished: the app's plan can be worked out, so one's own numbers are checked against it. */
const PLAN_ANSWERS = { weightGoal: "maintain", age: 30, gender: "female", heightCm: 165, weightKg: 70, dayActivity: "sitting", trainingDays: 3, sessionMinutes: 45 };
const FINISH = { diet: "non_vegetarian", mealsPerDay: 3, onboardingCompleted: true };
/** One's own numbers, well over any floor for that body. */
const OWN = { source: "own", kcal: 2190, proteinG: 140, carbsG: 250, fatG: 70 } as const;

/** Every address that is KWAZO Pro's alone and refuses a free person outright. The run plan's read is not here: it
 *  answers the lock itself, after Safe mode. Bodies and numbers need not be right: the refusal comes first. */
const LOCKED: readonly { method: "GET" | "POST" | "PUT"; url: string; body?: unknown }[] = [
  { method: "GET", url: "/v1/nutrition/suggestions" },
  { method: "GET", url: "/v1/nutrition/diet-plan" },
  { method: "POST", url: "/v1/nutrition/diet-plan/make", body: {} },
  { method: "PUT", url: "/v1/nutrition/diet-plan/choice", body: {} },
  { method: "PUT", url: "/v1/nutrition/diet-plan/days/0", body: {} },
  { method: "GET", url: "/v1/nutrition/diet-plan/days/0/meals/0/measures" },
  { method: "POST", url: "/v1/nutrition/diet-plan/days/0/swap", body: {} },
  { method: "GET", url: "/v1/nutrition/gym-meal-plans" },
  { method: "GET", url: "/v1/nutrition/daily-amounts" },
  { method: "PUT", url: "/v1/nutrition/targets", body: OWN },
  { method: "PUT", url: "/v1/geo/run-plan", body: {} },
  { method: "PUT", url: "/v1/geo/run-plan/choice", body: {} },
  { method: "PUT", url: "/v1/geo/run-plan/own", body: {} },
  { method: "GET", url: "/v1/progress/predictions" },
  // A member's own plan from a business, by its old address (its review, H3).
  { method: "GET", url: `/v1/orgs/${randomUUID()}/meal-plans/mine` },
];

d("what only KWAZO Pro has (real Postgres, RevenueCat's answers from a map)", () => {
  const sql = postgres(url ?? "", { prepare: false, max: 5 });
  const redis = createMemoryRedis();
  const ids = storeIdsOf(sql);
  let app: Awaited<ReturnType<typeof buildApp>> | undefined;
  const api = () => {
    if (app === undefined) throw new Error("beforeAll did not build the app");
    return app;
  };

  /** What RevenueCat holds about each person, in its own shape; a person not here has nothing. */
  const records = new Map<string, object>();
  const fetchImpl: typeof fetch = (input) => {
    const href = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const id = ids.person(decodeURIComponent(href.split("/subscribers/")[1] ?? ""));
    return Promise.resolve(new Response(ids.sent(JSON.stringify(records.get(id) ?? customer(id, null))), { status: 200 }));
  };
  const revenueCat = createRevenueCatApi({ secretKey: KEY, fetchImpl });
  function customer(id: string, product: string | null) {
    const expires = new Date(Date.now() + 30 * DAY).toISOString();
    const named = asAnswered(product ?? "");
    return {
      request_date_ms: Date.now(),
      subscriber: {
        original_app_user_id: id,
        entitlements: product === null ? {} : { pro: { expires_date: expires, grace_period_expires_date: null, product_identifier: named.id, ...named.plan, purchase_date: new Date(Date.now() - DAY).toISOString() } },
        subscriptions:
          product === null
            ? {}
            : { [named.id]: { ...named.plan, billing_issues_detected_at: null, expires_date: expires, grace_period_expires_date: null, is_sandbox: true, refunded_at: null, store: "play_store", unsubscribe_detected_at: null } },
      },
    };
  }

  let ip = 0;
  const nextIp = () => `10.57.${String(Math.floor(ip / 250))}.${String((ip++ % 250) + 1)}`;
  let seq = 0;
  const inject = (opts: { method?: "GET" | "POST" | "PUT" | "PATCH"; url: string; access?: string; body?: unknown }) =>
    api().inject({
      method: opts.method ?? "GET",
      url: opts.url,
      remoteAddress: nextIp(),
      headers: opts.body === undefined ? {} : { "content-type": "application/json" },
      cookies: opts.access === undefined ? {} : { accessToken: opts.access },
      ...(opts.body === undefined ? {} : { payload: JSON.stringify(opts.body) }),
    });
  /** A person signed in, setup finished. */
  const person = async (name: string): Promise<{ id: string; access: string }> => {
    const email = `${PREFIX}${name.toLowerCase()}-${String(seq++)}@example.com`;
    const reg = await inject({ method: "POST", url: "/v1/auth/register", body: { email, password: PASSWORD, displayName: name } });
    if (reg.statusCode !== 201) throw new Error(`register failed: ${reg.body}`);
    const login = await inject({ method: "POST", url: "/v1/auth/login", body: { email, password: PASSWORD } });
    const access = login.cookies.find((c) => c.name === "accessToken")?.value ?? "";
    const id = reg.json<{ userId: string }>().userId;
    expect((await inject({ method: "PATCH", url: "/v1/users/me/onboarding", body: await ageFirst(sql, id, PLAN_ANSWERS), access })).statusCode).toBe(200);
    expect((await inject({ method: "PUT", url: "/v1/users/me/health-screening", body: { hasCondition: false }, access })).statusCode).toBe(200);
    expect((await inject({ method: "PATCH", url: "/v1/users/me/onboarding", body: FINISH, access })).statusCode).toBe(200);
    return { id, access };
  };
  const ownPlan = async (userId: string, status: string) => {
    await sql`INSERT INTO subscriptions (owner_type, owner_id, plan_id, status, provider) SELECT 'user', ${userId}, id, ${status}, 'pilot' FROM plans WHERE code = 'pro_us_m'`;
  };
  /** A business with a plan in this state, and these people its members. */
  const business = async (status: string, ...members: { id: string }[]): Promise<string> => {
    const owner = await person("Owner");
    const [gym] = await sql<{ id: string }[]>`INSERT INTO gyms (slug, name, owner_user_id) VALUES (${`${PREFIX}${String(seq++)}`}, 'Iron Temple', ${owner.id}) RETURNING id`;
    if (gym === undefined) throw new Error("no gym");
    await sql`INSERT INTO subscriptions (owner_type, owner_id, plan_id, status, provider) SELECT 'gym', ${gym.id}, id, ${status}, 'pilot' FROM plans WHERE code = 'org_b1_us_m'`;
    for (const m of members) await sql`INSERT INTO gym_members (gym_id, user_id) VALUES (${gym.id}, ${m.id})`;
    return gym.id;
  };
  const hasPro = async (access: string): Promise<boolean> => {
    const res = await inject({ url: "/v1/entitlements/me", access });
    expect(res.statusCode).toBe(200);
    return entitlementsMeReplySchema.parse(res.json()).entitlements.pro_features;
  };
  /** Each locked address's answer to this person: "locked" for KWAZO Pro's refusal, else its status. */
  const answers = async (access: string): Promise<string[]> =>
    await Promise.all(
      LOCKED.map(async (r) => {
        const res = await inject({ method: r.method, url: r.url, body: r.body, access });
        if (res.statusCode !== 403 || res.json<{ error?: string }>().error !== PRO_ONLY.error) return `${r.method} ${r.url}: ${String(res.statusCode)}`;
        expect(res.json()).toMatchObject(PRO_ONLY);
        return `${r.method} ${r.url}: locked`;
      }),
    );
  const allLocked = LOCKED.map((r) => `${r.method} ${r.url}: locked`);
  const runPlan = async (access: string) => {
    const res = await inject({ url: "/v1/geo/run-plan", access });
    expect(res.statusCode, res.body).toBe(200);
    return runPlanResponseSchema.parse(res.json());
  };
  const targets = async (access: string) => {
    const res = await inject({ url: "/v1/nutrition/targets", access });
    expect(res.statusCode, res.body).toBe(200);
    return nutritionTargetsResponseSchema.parse(res.json());
  };

  const mine = sql`SELECT id FROM users WHERE email LIKE ${`${PREFIX}%`}`;
  const clear = async () => {
    await sql`DELETE FROM gym_members WHERE gym_id IN (SELECT id FROM gyms WHERE slug LIKE ${`${PREFIX}%`})`;
    await sql`DELETE FROM subscriptions WHERE owner_type = 'gym' AND owner_id IN (SELECT id FROM gyms WHERE slug LIKE ${`${PREFIX}%`})`;
    await sql`DELETE FROM gyms WHERE slug LIKE ${`${PREFIX}%`}`;
    await sql`DELETE FROM subscriptions WHERE owner_type = 'user' AND owner_id IN (${mine})`;
    await sql`DELETE FROM runs WHERE user_id IN (${mine})`;
    await sql`DELETE FROM users WHERE email LIKE ${`${PREFIX}%`}`;
    await sql`DELETE FROM plans WHERE code LIKE 'profeat\_%'`;
  };

  beforeAll(async () => {
    await clear();
    app = await buildApp(loadConfig(baseEnv), { redis, revenueCat });
  }, 60_000);
  afterAll(async () => {
    if (app !== undefined) await app.close();
    await clear();
    await sql.end({ timeout: 5 });
  }, 60_000);

  describe("THE WORST THING: a person who pays, or whose business pays, meets a lock", () => {
    it("Ravi is refused while free; the moment the store's purchase is read, every one opens, with nothing left in the server's memory", { timeout: 60_000 }, async () => {
      const ravi = await person("Ravi");
      // Read while free, so the server's 60-second memory holds his free plan when he pays.
      expect(await hasPro(ravi.access)).toBe(false);
      expect(await answers(ravi.access)).toEqual(allLocked);
      records.set(ravi.id, customer(ravi.id, "kwazo_pro:monthly"));
      await ids.give(ravi.id); // he opened KWAZO Pro
      const check = await inject({ method: "POST", url: "/v1/subscription/check", access: ravi.access });
      expect(check.statusCode, check.body).toBe(200);
      expect(await hasPro(ravi.access)).toBe(true);
      expect((await answers(ravi.access)).filter((a) => a.endsWith("locked"))).toEqual([]);
      // No answers yet: no plan, and no lock.
      expect((await runPlan(ravi.access)).plan).toBeNull();
    });

    it("Asha, a member of a business that pays (or is on its trial), has every one", { timeout: 60_000 }, async () => {
      const asha = await person("Asha");
      const tara = await person("Tara");
      await business("active", asha);
      await business("trialing", tara);
      for (const member of [asha, tara]) {
        expect(await hasPro(member.access)).toBe(true);
        expect((await answers(member.access)).filter((a) => a.endsWith("locked"))).toEqual([]);
        expect((await runPlan(member.access)).plan).toBeNull();
      }
    });

    it("a business's payment being retried keeps its members' features, as a person's own plan being retried keeps theirs", { timeout: 60_000 }, async () => {
      const mo = await person("Mo");
      const priya = await person("Priya");
      await business("past_due", mo);
      await ownPlan(priya.id, "past_due");
      for (const p of [mo, priya]) expect((await answers(p.access)).filter((a) => a.endsWith("locked"))).toEqual([]);
    });
  });

  it("WORST THING: a paid plan's row written before the key (a retired plan, any row before the seed) gives it; the free plan's does not", { timeout: 60_000 }, async () => {
    // As every plan row was before this job: no `pro_features` in either document.
    await sql`
      INSERT INTO plans (code, audience, name_key, price_minor, currency, interval, trial_days, rank, entitlements)
      VALUES ('profeat_old_pro', 'consumer', 'plan.profeat_old_pro', 999, 'USD', 'month', 0, 10, ${sql.json({ exercises: { mode: "all" }, history_days: -1 })})`;
    await sql`
      INSERT INTO plans (code, audience, name_key, price_minor, currency, interval, seat_cap, trial_days, rank, entitlements, member_entitlements)
      VALUES ('profeat_old_org', 'org', 'plan.profeat_old_org', 7900, 'USD', 'month', 200, 14, 10, '{}'::jsonb, ${sql.json({ meal_scan: { window: "day", limit: 7 } })})`;
    const old = await person("OldPlan");
    const member = await person("OldMember");
    await sql`INSERT INTO subscriptions (owner_type, owner_id, plan_id, status, provider) SELECT 'user', ${old.id}, id, 'active', 'pilot' FROM plans WHERE code = 'profeat_old_pro'`;
    const owner = await person("OldOwner");
    const [gym] = await sql<{ id: string }[]>`INSERT INTO gyms (slug, name, owner_user_id) VALUES (${`${PREFIX}${String(seq++)}`}, 'Old Iron', ${owner.id}) RETURNING id`;
    if (gym === undefined) throw new Error("no gym");
    await sql`INSERT INTO subscriptions (owner_type, owner_id, plan_id, status, provider) SELECT 'gym', ${gym.id}, id, 'active', 'pilot' FROM plans WHERE code = 'profeat_old_org'`;
    await sql`INSERT INTO gym_members (gym_id, user_id) VALUES (${gym.id}, ${member.id})`;
    for (const p of [old, member]) {
      expect(await hasPro(p.access)).toBe(true);
      expect((await answers(p.access)).filter((a) => a.endsWith("locked"))).toEqual([]);
    }
    // The free plan's own document is the one read as not giving it, with or without the key.
    const [free] = await sql<{ gives: string | null }[]>`SELECT entitlements->>'pro_features' AS gives FROM plans WHERE code = 'free'`;
    expect(free?.gives).toBe("false");
  });

  it("WORST THING: a memory of a payer's plan written before this job is never read, so they meet no lock in its minute", { timeout: 60_000 }, async () => {
    const pat = await person("PatMemory");
    await ownPlan(pat.id, "active");
    // As the server before this job kept it: the plan's features without `pro_features`, under the old address.
    const before = { entitlements: { exercises: { mode: "all" }, meal_scan: { window: "day", limit: 15 }, route_gen: { window: "day", limit: 2 }, history_days: -1, programs: "all", global_leaderboards: true, share_watermark: false }, source: "own_subscription" };
    await redis.setex(`ent:${pat.id}`, 60, JSON.stringify(before));
    expect(await hasPro(pat.access)).toBe(true);
    expect((await inject({ url: "/v1/nutrition/daily-amounts", access: pat.access })).statusCode).toBe(200);
  });

  describe("a free person, and a member of a business that stopped paying, are refused", () => {
    it("every address of KWAZO Pro's alone refuses with its words, before anything of the request is read", { timeout: 60_000 }, async () => {
      const fay = await person("Fay");
      expect(await answers(fay.access)).toEqual(allLocked);
    });

    it("a member of a business whose plan ended, or who has left a paying one, gets what a free person gets", { timeout: 60_000 }, async () => {
      const lee = await person("Lee");
      const noor = await person("Noor");
      await business("canceled", lee);
      await business("expired", lee);
      const gymId = await business("active", noor);
      await sql`UPDATE gym_members SET removed_at = now() WHERE gym_id = ${gymId} AND user_id = ${noor.id}`;
      for (const p of [lee, noor]) {
        expect(await hasPro(p.access)).toBe(false);
        expect(await answers(p.access)).toEqual(allLocked);
      }
    });

    it("an own plan that was cancelled or has run out gives nothing", { timeout: 60_000 }, async () => {
      const ended = await person("Ended");
      const over = await person("Over");
      await ownPlan(ended.id, "canceled");
      await ownPlan(over.id, "expired");
      for (const p of [ended, over]) expect(await answers(p.access)).toEqual(allLocked);
    });

    it("signed out, every address is still 401, never the lock's words", { timeout: 60_000 }, async () => {
      for (const r of LOCKED) expect((await inject({ method: r.method, url: r.url, body: r.body })).statusCode).toBe(401);
    });
  });

  describe("the run plan: Safe mode first, then the lock, with nothing of the plan sent", () => {
    it("a free person in Safe mode is told Safe mode, never asked to pay for a plan they cannot run", { timeout: 60_000 }, async () => {
      const sam = await person("Sam");
      expect((await inject({ method: "PUT", url: "/v1/users/me/health-screening", body: { hasCondition: true, checkFirst: "not_yet" }, access: sam.access })).statusCode).toBe(200);
      expect((await runPlan(sam.access)).plan).toEqual({ kind: "none", why: "safe_mode" });
    });

    it("a free person's answers are kept, and not one of them is sent", { timeout: 60_000 }, async () => {
      const kim = await person("Kim");
      await ownPlan(kim.id, "active");
      const answersBody = { doesRun: "yes", jog: "30plus", days: [1, 3, 5, 7], goal: "10k", weeklyM: 20_000, longestM: 8_000, race: null };
      expect((await inject({ method: "PUT", url: "/v1/geo/run-plan", body: answersBody, access: kim.access })).statusCode).toBe(200);
      expect((await inject({ method: "PUT", url: "/v1/geo/run-plan/choice", body: { choice: "mine" }, access: kim.access })).statusCode).toBe(200);
      const paying = await runPlan(kim.access);
      expect(paying.answers).not.toBeNull();
      expect(paying.choice).toBe("mine");
      await sql`UPDATE subscriptions SET status = 'canceled' WHERE owner_type = 'user' AND owner_id = ${kim.id}`;
      const free = await runPlan(kim.access);
      // Not even the pick of whose plan to show (its review, L2).
      expect(free).toMatchObject({ answers: null, plan: { kind: "none", why: "pro_only" }, choice: "suggested", own: null, capM: null, gymChoice: null, gyms: [] });
      // Paying again, the plan is as it was.
      await sql`UPDATE subscriptions SET status = 'active' WHERE owner_type = 'user' AND owner_id = ${kim.id}`;
      expect((await runPlan(kim.access)).answers).toEqual(paying.answers);
    });
  });

  describe("one's own daily numbers: kept while free, used only with KWAZO Pro", () => {
    it("Owen's own numbers give way to the app's plan when his plan ends, are kept, and come back when he pays", { timeout: 60_000 }, async () => {
      const owen = await person("Owen");
      await ownPlan(owen.id, "active");
      expect((await inject({ method: "PUT", url: "/v1/nutrition/targets", body: OWN, access: owen.access })).statusCode).toBe(200);
      const paying = await targets(owen.access);
      expect(paying.source).toBe("own");
      expect(paying.targets?.kcal).toBe(OWN.kcal);

      await sql`UPDATE subscriptions SET status = 'expired' WHERE owner_type = 'user' AND owner_id = ${owen.id}`;
      const free = await targets(owen.access);
      expect(free.source).toBe("app");
      expect(free.targets?.kcal).toBe(paying.appTargets?.kcal);
      expect(free.own).toEqual({ kcal: OWN.kcal, proteinG: OWN.proteinG, carbsG: OWN.carbsG, fatG: OWN.fatG });
      // Going back to the app's plan is for everybody; picking his own again is not.
      expect((await inject({ method: "PUT", url: "/v1/nutrition/targets", body: { source: "app" }, access: owen.access })).statusCode).toBe(200);
      expect((await inject({ method: "PUT", url: "/v1/nutrition/targets", body: OWN, access: owen.access })).statusCode).toBe(403);
      expect((await targets(owen.access)).own).toEqual(free.own);

      await sql`UPDATE subscriptions SET status = 'active' WHERE owner_type = 'user' AND owner_id = ${owen.id}`;
      expect((await inject({ method: "PUT", url: "/v1/nutrition/targets", body: OWN, access: owen.access })).statusCode).toBe(200);
      expect((await targets(owen.access)).source).toBe("own");
    });
  });

  describe("the pace chart: a run's line is not sent without KWAZO Pro, and the page says it is locked", () => {
    const keepRun = async (userId: string, pace: number[]): Promise<string> => {
      const id = randomUUID();
      await insertRun(sql, userId, {
        id, startedAt: new Date(Date.now() - DAY), timeZone: null, name: "Run", effort: null, note: null, distanceM: 5000, movingS: 1500, elapsedS: 1500, leftOutM: 0, leftOutS: 0, kcal: 0,
        splits: { km: [], mi: [], starts: [0], pace, hills: [] }, polyline: "", calcVersion: 2, climb: { state: "none" }, shape: null,
        bests: { k1: null, mile: null, k5: null, k10: null },
      });
      return id;
    };
    const page = async (access: string, id: string) => {
      const res = await inject({ url: `/v1/geo/runs/${id}`, access });
      expect(res.statusCode, res.body).toBe(200);
      return runDetailResponseSchema.parse(res.json()).run;
    };

    it("free: no line and locked; paying: the line; a run with no line is never called locked", { timeout: 60_000 }, async () => {
      const fay = await person("FayRuns");
      const pat = await person("PatRuns");
      await ownPlan(pat.id, "active");
      const line = [300, 310, 305, 298];
      const fayRun = await keepRun(fay.id, line);
      const fayShort = await keepRun(fay.id, []);
      const patRun = await keepRun(pat.id, line);
      expect(await page(fay.access, fayRun)).toMatchObject({ paceLine: [], paceLocked: true });
      expect(await page(fay.access, fayShort)).toMatchObject({ paceLine: [], paceLocked: false });
      expect(await page(pat.access, patRun)).toMatchObject({ paceLine: line, paceLocked: false });
      // A change to the run's name answers the page the same way.
      const changed = await inject({ method: "PATCH", url: `/v1/geo/runs/${fayRun}`, body: { name: "Morning" }, access: fay.access });
      expect(changed.statusCode, changed.body).toBe(200);
      expect(runDetailResponseSchema.parse(changed.json()).run).toMatchObject({ paceLine: [], paceLocked: true });
    });
  });
});
