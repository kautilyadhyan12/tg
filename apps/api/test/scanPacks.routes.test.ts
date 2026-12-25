// Extra photo scans bought in the app reach the server and are spent (ROADMAP Stage 5 21i-i), against real Postgres,
// with RevenueCat's network answered from a map in RevenueCat's own shape (revenuecat.com/docs/api-v1/customer-info-model,
// read 2026-12-15: `non_subscriptions` keyed by product, each purchase `{ id, is_sandbox, purchase_date, store }`).
// UNVERIFIED, and every refund test here rests on it: that RevenueCat takes a refunded purchase out of the list (a
// community answer of RevenueCat's staff, seen in a search's summary; its documents do not say). 21i-iii proves it on
// release day with a licence tester's real purchase, consumed and refunded, before any tester can buy. DATABASE_URL-gated.
//
// THE WORST THING THIS JOB COULD DO: Priya pays $1.99 and gets no scans, or 100, or one purchase read twice gives her
// 300; or a pack she already holds is taken for refunded. The first tests are those, then their neighbours: two scans at once spending one extra scan twice, a refund taking what
// was not that pack's, one person's purchase reaching another.
import Fastify from "fastify";
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { GYM_TRIAL_SCANS, scanPacksViewSchema, type VisionEvidence } from "@app/shared";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { quotaLeft, requireQuota, refundUse, type CountedUse } from "../src/modules/quotas/service.js";
import { VisionProviderError, type VisionProvider } from "../src/modules/nutrition/vision.adapter.js";
import { takeExtraScan } from "../src/modules/scanPacks/service.js";
import { createRevenueCatApi } from "../src/modules/storePlans/revenuecat.js";
import { applyStorePlan as applyByStoreId, type StorePlanDeps } from "../src/modules/storePlans/service.js";
import { purgeUser } from "../src/modules/privacy/purge.js";
import { buildUserExport } from "../src/modules/privacy/export.js";
import { bustEntitlements } from "../src/modules/entitlements/service.js";
import { asAnswered, storeIdsOf } from "./storeIds.js";
import { createIoRedis, createMemoryRedis } from "../src/redis.js";
import { MEAL_PHOTO } from "./fixtures/mealPhoto.js";

const url = process.env["DATABASE_URL"];
const d = describe.skipIf(url === undefined || url === "");
/** The real Redis where `test:local` and CI's database job give one, its counts run as Lua scripts. */
const redisUrl = process.env["TEST_REDIS_URL"];

const KEY = ["sk", "ScanPacksRouteSuiteKey01234567"].join("_");
const PASSWORD = "scan-packs-safe-test-password-1"; // gitleaks:allow
const PREFIX = "scanpack-t-";
const DAY = 24 * 60 * 60 * 1000;
/** The products by the names the stores hold: the one on sale, 150 scans, and the one before it, 100, which the tests of
 *  spending and refunds hold (what a pack holds is its own row's number, so their sums are the same for both). */
const NOW = "kwazo_scans_150";
const BEFORE = "kwazo_scans_100";
const ON_SALE = { productId: NOW, scans: 150 };

const baseEnv = {
  NODE_ENV: "test",
  DATABASE_URL: url ?? "",
  WEB_ORIGIN: "http://localhost:5173",
  JWT_SECRET: "scan-packs-test-secret-0123456789ab", // dummy test value, gitleaks:allow
  LOG_LEVEL: "error",
};

const evidence: VisionEvidence = {
  meal_name: "Zqxpack stew",
  items: [{ name: "Zqxpack stew", canonical_hint: "zqxpack stew", count: null, grams: 200, kcal: 180, protein_g: 9, carbs_g: 14, fat_g: 8 }],
  unknown_items: [],
  photo_quality: "good",
};

d("extra photo scans bought in the app (real Postgres, RevenueCat's answers from a map)", () => {
  const sql = postgres(url ?? "", { prepare: false, max: 6 });
  let app: Awaited<ReturnType<typeof buildApp>> | undefined;
  const api = () => {
    if (app === undefined) throw new Error("beforeAll did not build the app");
    return app;
  };
  const silent = { info: () => undefined, warn: () => undefined, error: () => undefined };
  const errors: string[] = [];
  const log = { info: () => undefined, warn: () => undefined, error: (obj: object) => void errors.push(String((obj as { event?: unknown }).event)) };
  const redis = createMemoryRedis();
  const ids = storeIdsOf(sql);
  const applyStorePlan = (d: StorePlanDeps, userId: string) => applyByStoreId(d, ids.of(userId));
  /** The window a free person's scans are counted in now. */
  const thisMonth = () => new Date().toISOString().slice(0, 7).replace("-", "");

  /** What RevenueCat answers about each person, in its own shape; a person not here has nothing. */
  const records = new Map<string, () => object>();
  const fetchImpl: typeof fetch = (input) => {
    const href = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const id = ids.person(decodeURIComponent(href.split("/subscribers/")[1] ?? ""));
    const body = records.get(id)?.() ?? customer(id, {});
    return Promise.resolve(new Response(ids.sent(JSON.stringify(body)), { status: 200 }));
  };
  const revenueCat = createRevenueCatApi({ secretKey: KEY, fetchImpl });
  const deps = (at: () => Date = () => new Date()): StorePlanDeps => ({ sql, redis, revenueCat, log, now: at });

  /** A purchase as RevenueCat lists it. */
  const bought = (id: string, more: Record<string, unknown> = {}) => ({ id, is_sandbox: true, purchase_date: new Date(Date.now() - 60_000).toISOString(), store: "play_store", ...more });
  /** A RevenueCat record answered at `at` (RevenueCat's request time), first known by `recordId`. */
  function customer(recordId: string, oneTime: unknown, at = Date.now(), pro = false) {
    const expires = new Date(Date.now() + 30 * DAY).toISOString();
    return {
      request_date: new Date(at).toISOString(),
      request_date_ms: at,
      subscriber: {
        original_app_user_id: recordId,
        first_seen: "2026-12-01T00:00:00Z",
        management_url: null,
        non_subscriptions: oneTime,
        other_purchases: {},
        entitlements: pro ? { pro: { expires_date: expires, grace_period_expires_date: null, product_identifier: "kwazo_pro", ...asAnswered("kwazo_pro:monthly").plan, purchase_date: new Date().toISOString() } } : {},
        subscriptions: pro
          ? { kwazo_pro: { ...asAnswered("kwazo_pro:monthly").plan, billing_issues_detected_at: null, expires_date: expires, grace_period_expires_date: null, is_sandbox: true, refunded_at: null, store: "play_store", unsubscribe_detected_at: null } }
          : {},
      },
    };
  }
  /** RevenueCat now holds these packs of 100 for the person, in their own record. */
  const holds = (id: string, purchases: object[], at?: () => number) => records.set(id, () => customer(id, { [BEFORE]: purchases }, at?.()));
  /** ...these of 150, the one on sale; with `more`, other products beside them. */
  const holdsNow = (id: string, purchases: object[], more: Record<string, unknown> = {}) => records.set(id, () => customer(id, { [NOW]: purchases, ...more }));

  const vision: VisionProvider & { fail: boolean } = {
    fail: false,
    analyze() {
      if (this.fail) return Promise.reject(new VisionProviderError("vision HTTP 500", "unavailable"));
      return Promise.resolve({ evidence, tokensIn: 100, tokensOut: 200 });
    },
  };

  let ip = 0;
  const nextIp = () => `10.54.${String(Math.floor(ip / 250))}.${String((ip++ % 250) + 1)}`;
  let seq = 0;
  const made: string[] = [];
  const inject = (opts: { method?: "GET" | "POST"; url: string; access?: string; body?: unknown }) =>
    api().inject({
      method: opts.method ?? "GET",
      url: opts.url,
      remoteAddress: nextIp(),
      headers: opts.body === undefined ? {} : { "content-type": "application/json" },
      cookies: opts.access === undefined ? {} : { accessToken: opts.access },
      ...(opts.body === undefined ? {} : { payload: JSON.stringify(opts.body) }),
    });
  const signedIn = async (name: string): Promise<{ id: string; access: string }> => {
    const email = `${PREFIX}${name.toLowerCase()}-${String(seq++)}@example.com`;
    const reg = await inject({ method: "POST", url: "/v1/auth/register", body: { email, password: PASSWORD, displayName: name } });
    if (reg.statusCode !== 201) throw new Error(`register failed: ${reg.body}`);
    const login = await inject({ method: "POST", url: "/v1/auth/login", body: { email, password: PASSWORD } });
    const access = login.cookies.find((c) => c.name === "accessToken")?.value ?? "";
    const id = reg.json<{ userId: string }>().userId;
    made.push(id);
    await ids.give(id); // they opened the box that sells the scans
    return { id, access };
  };
  /** A business with a live plan of this code, and the person a member of it. */
  const memberOf = async (userId: string, planCode: string, status: "active" | "trialing" | "past_due" | "expired" = "active") => {
    const rows = await sql<{ id: string }[]>`INSERT INTO gyms (slug, name, owner_user_id) VALUES (${`${PREFIX}${String(seq++)}`}, 'Zqx Gym', ${userId}) RETURNING id`;
    const gym = rows[0]?.id ?? "";
    // A free trial as the app writes one: no payment company, its last day, and its scans for the whole trial.
    const trial = status === "trialing";
    await sql`
      INSERT INTO subscriptions (owner_type, owner_id, plan_id, status, provider, trial_ends_at, trial_member_scans)
      SELECT 'gym', ${gym}, id, ${status}, ${trial ? "none" : "pilot"}, ${trial ? new Date(Date.now() + 20 * DAY) : null}, ${trial ? GYM_TRIAL_SCANS : null}
      FROM plans WHERE code = ${planCode}`;
    await sql`INSERT INTO gym_members (gym_id, user_id) VALUES (${gym}, ${userId})`;
  };
  const ownPlan = async (userId: string, code: string) => {
    await sql`INSERT INTO subscriptions (owner_type, owner_id, plan_id, status, provider) SELECT 'user', ${userId}, id, 'active', 'pilot' FROM plans WHERE code = ${code}`;
  };
  const products = (userId: string) => sql<{ product_id: string; scans: number }[]>`SELECT product_id, scans FROM scan_packs WHERE user_id = ${userId} ORDER BY scans`;
  const packs = (userId: string) =>
    sql<{ purchase_ref: string; scans: number; taken_back: number; refunded: boolean; store: string; sandbox: boolean }[]>`
      SELECT purchase_ref, scans, taken_back, refunded_at IS NOT NULL AS refunded, store, sandbox FROM scan_packs WHERE user_id = ${userId}
      ORDER BY created_at, bought_at, purchase_ref, id`;
  const view = async (access: string) => {
    const res = await inject({ url: "/v1/nutrition/scan-packs", access });
    expect(res.statusCode, res.body).toBe(200);
    return scanPacksViewSchema.parse(res.json());
  };
  const scan = (access: string) => inject({ method: "POST", url: "/v1/nutrition/analyze-photo", access, body: { imageBase64: MEAL_PHOTO, mimeType: "image/jpeg" } });
  /** Extra scans used, written straight in, as that many scans spent on earlier days would leave them. */
  const usedEarlier = async (userId: string, n: number) => {
    for (let i = 0; i < n; i++) {
      const at = new Date(Date.now() - 3 * DAY);
      const rows = await sql<{ id: string }[]>`INSERT INTO metered_uses (user_id, feature, at) VALUES (${userId}, 'meal_scan', ${at}) RETURNING id`;
      await sql`INSERT INTO scan_pack_uses (metered_use_id, user_id, at) VALUES (${rows[0]?.id ?? ""}, ${userId}, ${at})`;
    }
  };

  const cleanup = async () => {
    const mine = sql`SELECT id FROM users WHERE email LIKE ${`${PREFIX}%`} OR id = ANY(${made}::uuid[])`;
    await sql`DELETE FROM audit_log WHERE action LIKE 'scan_pack.%' AND target_id IN (SELECT id::text FROM scan_packs WHERE user_id IN (${mine}))`;
    await sql`DELETE FROM audit_log WHERE action LIKE 'store_plan.%' AND target_id IN (SELECT id::text FROM subscriptions WHERE owner_type = 'user' AND owner_id IN (${mine}))`;
    await sql`DELETE FROM scan_packs WHERE user_id IN (${mine})`;
    await sql`DELETE FROM usage_limits WHERE user_id IN (${mine})`;
    await sql`DELETE FROM subscriptions WHERE owner_type = 'user' AND owner_id IN (${mine})`;
    await sql`DELETE FROM gym_members WHERE gym_id IN (SELECT id FROM gyms WHERE slug LIKE ${`${PREFIX}%`})`;
    await sql`DELETE FROM subscriptions WHERE owner_type = 'gym' AND owner_id IN (SELECT id FROM gyms WHERE slug LIKE ${`${PREFIX}%`})`;
    await sql`DELETE FROM gyms WHERE slug LIKE ${`${PREFIX}%`}`;
    await sql`DELETE FROM meal_logs WHERE user_id IN (${mine})`;
    await sql`DELETE FROM api_cost_events WHERE user_id IN (${mine})`;
    await sql`DELETE FROM users WHERE email LIKE ${`${PREFIX}%`} OR id = ANY(${made}::uuid[])`;
  };

  beforeAll(async () => {
    await cleanup();
    app = await buildApp(loadConfig(baseEnv), {
      redis,
      revenueCat,
      nutrition: { visionProvider: vision, foodSearchProvider: { search: () => Promise.resolve([]) } },
    });
  }, 60_000);
  afterAll(async () => {
    await cleanup();
    await app?.close();
    await sql.end();
  }, 60_000);
  beforeEach(() => {
    records.clear();
    errors.length = 0;
    vision.fail = false;
  });

  // ---- the worst thing ---------------------------------------------------------------------------

  it("WORST THING (21l): Priya pays and her 150 scans are hers, read once however many times and however many at once", async () => {
    const priya = await signedIn("Priya");
    holdsNow(priya.id, [bought("rc-tx-priya-1")]);
    // RevenueCat's message read by the worker three times, two of them at the same instant, and her phone's own check.
    expect(await applyStorePlan(deps(), priya.id)).toBe("applied");
    await Promise.all([applyStorePlan(deps(), priya.id), applyStorePlan(deps(), priya.id)]);
    const check = await inject({ method: "POST", url: "/v1/subscription/check", access: priya.access });
    expect(check.statusCode).toBe(200);
    expect(await packs(priya.id)).toEqual([{ purchase_ref: "rc-tx-priya-1", scans: 150, taken_back: 0, refunded: false, store: "play_store", sandbox: true }]);
    expect(await products(priya.id)).toEqual([{ product_id: NOW, scans: 150 }]);
    expect((await view(priya.access)).left).toBe(150);
    expect(errors).toEqual([]);
  });

  it("WORST THING (21l): a pack of 100 she already holds is hers still when she buys the 150: never refunded, never 150", async () => {
    const priya = await signedIn("Priya");
    holds(priya.id, [bought("rc-tx-old")]);
    await applyStorePlan(deps(), priya.id);
    await usedEarlier(priya.id, 30);
    holdsNow(priya.id, [bought("rc-tx-new")], { [BEFORE]: [bought("rc-tx-old")] });
    expect(await applyStorePlan(deps(), priya.id)).toBe("applied");
    expect(await products(priya.id)).toEqual([{ product_id: BEFORE, scans: 100 }, { product_id: NOW, scans: 150 }]);
    expect((await view(priya.access)).left).toBe(220);
    // The 150 is refunded with none of it used: its 150 go, and the 70 left of the 100 stay.
    holds(priya.id, [bought("rc-tx-old")]);
    await applyStorePlan(deps(), priya.id);
    expect((await view(priya.access)).left).toBe(70);
    expect(errors).toEqual([]);
  });

  it("WORST THING (21l): a purchase listed under a product this server does not know gives nothing, takes nothing back, and is logged", async () => {
    const priya = await signedIn("Priya");
    holdsNow(priya.id, [bought("rc-tx-known")]);
    await applyStorePlan(deps(), priya.id);
    // An older server put back after a newer one: the pack she holds is of a product it has never heard of.
    records.set(priya.id, () => customer(priya.id, { kwazo_scans_500: [bought("rc-tx-known"), bought("rc-tx-never-heard-of")] }));
    expect(await applyStorePlan(deps(), priya.id)).toBe("unchanged");
    expect(await packs(priya.id)).toEqual([expect.objectContaining({ purchase_ref: "rc-tx-known", scans: 150, taken_back: 0, refunded: false })]);
    expect((await view(priya.access)).left).toBe(150);
    expect(errors).toEqual(["scan_pack.unknown_product"]);
  });

  it("WORST THING (21l, round one's L1): one purchase that cannot be read never hides the one she just paid for, nor takes back one she holds", async () => {
    const priya = await signedIn("Priya");
    holdsNow(priya.id, [bought("rc-tx-held")]);
    await applyStorePlan(deps(), priya.id);
    holdsNow(priya.id, [bought("rc-tx-just-paid")], { [BEFORE]: [{ id: 42 }] });
    expect(await applyStorePlan(deps(), priya.id)).toBe("applied");
    expect((await packs(priya.id)).map((p) => [p.purchase_ref, p.scans, p.refunded])).toEqual([["rc-tx-held", 150, false], ["rc-tx-just-paid", 150, false]]);
    expect((await view(priya.access)).left).toBe(300);
    expect(errors).toEqual(["scan_pack.unreadable"]);
  });

  it("WORST THING (21l): a 150 restored on another account goes there with what it has unused, once", async () => {
    const ana = await signedIn("Ana");
    const ben = await signedIn("Ben");
    holdsNow(ana.id, [bought("rc-tx-150-moves")]);
    await applyStorePlan(deps(), ana.id);
    await usedEarlier(ana.id, 40);
    holdsNow(ana.id, []);
    holdsNow(ben.id, [bought("rc-tx-150-moves")]);
    await Promise.all([ben, ana, ben].map((who) => applyStorePlan(deps(), who.id)));
    expect([(await view(ana.access)).left, (await view(ben.access)).left]).toEqual([0, 110]);
    expect(errors).toEqual([]);
  });

  it("WORST THING (41l): Priya pays Apple on her iPhone and her 150 scans are hers, once, beside a pack bought on Google Play", async () => {
    const priya = await signedIn("Priya");
    holdsNow(priya.id, [bought("rc-tx-apple-1", { store: "app_store" })]);
    expect(await applyStorePlan(deps(), priya.id)).toBe("applied");
    await Promise.all([applyStorePlan(deps(), priya.id), applyStorePlan(deps(), priya.id)]);
    expect(await packs(priya.id)).toEqual([{ purchase_ref: "rc-tx-apple-1", scans: 150, taken_back: 0, refunded: false, store: "app_store", sandbox: true }]);
    expect((await view(priya.access)).left).toBe(150);
    // The same person buys again on her Android phone: a second 150, from Google Play.
    holdsNow(priya.id, [bought("rc-tx-apple-1", { store: "app_store" }), bought("rc-tx-google-2")]);
    expect(await applyStorePlan(deps(), priya.id)).toBe("applied");
    expect((await view(priya.access)).left).toBe(300);
    expect(errors).toEqual([]);
  });

  it("WORST THING: a purchase her phone checks before RevenueCat's message comes is hers, and the message later adds nothing", async () => {
    const priya = await signedIn("Priya");
    holds(priya.id, [bought("rc-tx-early-1")]);
    expect((await inject({ method: "POST", url: "/v1/subscription/check", access: priya.access })).statusCode).toBe(200);
    expect((await view(priya.access)).left).toBe(100);
    expect(await applyStorePlan(deps(), priya.id)).toBe("unchanged");
    expect((await view(priya.access)).left).toBe(100);
    // A second pack is a second 100.
    holds(priya.id, [bought("rc-tx-early-1"), bought("rc-tx-early-2")]);
    expect(await applyStorePlan(deps(), priya.id)).toBe("applied");
    expect((await view(priya.access)).left).toBe(200);
  });

  it("WORST THING: two scans at the same instant never spend her last extra scan twice", async () => {
    const priya = await signedIn("Priya");
    holds(priya.id, [bought("rc-tx-last-1")]);
    await applyStorePlan(deps(), priya.id);
    await usedEarlier(priya.id, 99);
    // Straight at the spending, five at once.
    const spent = await Promise.all(Array.from({ length: 5 }, () => takeExtraScan(sql, { userId: priya.id, now: new Date(), scannedBefore: null, countedIn: thisMonth() })));
    expect(spent.filter((s) => s !== null)).toHaveLength(1);
    expect((await view(priya.access)).left).toBe(0);
  });

  it("WORST THING: through the scan counter, two scans at once past the day's own spend one extra scan, never two", async () => {
    const priya = await signedIn("Priya");
    holds(priya.id, [bought("rc-tx-counter-1")]);
    await applyStorePlan(deps(), priya.id);
    await usedEarlier(priya.id, 99);
    // A free person's 3 a month, used; then the counter itself, two requests at once, on the real Redis where there is one.
    const quotaRedis = redisUrl === undefined || redisUrl === "" ? createMemoryRedis() : createIoRedis(redisUrl);
    // The real client takes no command before it has connected (no offline queue): wait for it.
    for (let tries = 0; !(await quotaRedis.setex(`scanpack-t:ready:${priya.id}`, 5, "1")); tries++) {
      if (tries > 50) throw new Error("the real Redis did not answer");
      await new Promise((r) => setTimeout(r, 100));
    }
    const counter = Fastify();
    const counted: CountedUse[] = [];
    counter.post("/scan", {
      preHandler: [
        (req, _reply, done) => {
          req.authUser = { id: priya.id, familyId: null };
          done();
        },
        requireQuota("meal_scan", { sql, redis: quotaRedis }, (_req, use) => void counted.push(use)),
      ],
    }, (_req, reply) => reply.send({ ok: true }));
    await counter.ready();
    for (let i = 0; i < 3; i++) expect((await counter.inject({ method: "POST", url: "/scan" })).statusCode).toBe(200);
    const both = await Promise.all([counter.inject({ method: "POST", url: "/scan" }), counter.inject({ method: "POST", url: "/scan" })]);
    expect(both.map((r) => r.statusCode).sort()).toEqual([200, 429]);
    expect((await view(priya.access)).left).toBe(0);
    // The scan that spent it fails: given back, and the next one may spend it again.
    const last = counted.at(-1);
    if (last === undefined) throw new Error("no use counted");
    expect(await refundUse({ sql, redis: quotaRedis, log: silent }, priya.id, last)).toBe(true);
    expect((await view(priya.access)).left).toBe(1);
    expect((await counter.inject({ method: "POST", url: "/scan" })).statusCode).toBe(200);
    expect((await view(priya.access)).left).toBe(0);
    await counter.close();
    const month = new Date();
    await quotaRedis.del(`quota:meal_scan:${priya.id}:${String(month.getUTCFullYear())}${String(month.getUTCMonth() + 1).padStart(2, "0")}`);
    await quotaRedis.close();
  });

  it("WORST THING: a refund takes back only that pack's unused scans: her other pack stays hers, and nothing goes below nothing", async () => {
    const priya = await signedIn("Priya");
    // Both told in one answer: A was bought first, so its scans are spent first.
    holds(priya.id, [bought("rc-tx-a", { purchase_date: new Date(Date.now() - 2 * DAY).toISOString() }), bought("rc-tx-b")]);
    await applyStorePlan(deps(), priya.id);
    await usedEarlier(priya.id, 120); // pack A spent whole, 20 of pack B
    // Google refunds pack A: RevenueCat takes it out of her list. A was all used, so nothing is taken back.
    holds(priya.id, [bought("rc-tx-b")]);
    expect(await applyStorePlan(deps(), priya.id)).toBe("applied");
    expect((await view(priya.access)).left).toBe(80);
    // Then pack B is refunded too: its 80 unused go, the 20 used stay used.
    holds(priya.id, []);
    await applyStorePlan(deps(), priya.id);
    expect((await view(priya.access)).left).toBe(0);
    expect(await packs(priya.id)).toEqual([
      expect.objectContaining({ purchase_ref: "rc-tx-a", taken_back: 0, refunded: true }),
      expect.objectContaining({ purchase_ref: "rc-tx-b", taken_back: 80, refunded: true }),
    ]);
  });

  it("WORST THING: a refunded pack bought last leaves the first pack's unused scans alone", async () => {
    const priya = await signedIn("Priya");
    holds(priya.id, [bought("rc-tx-first")]);
    await applyStorePlan(deps(), priya.id);
    holds(priya.id, [bought("rc-tx-first"), bought("rc-tx-second")]);
    await applyStorePlan(deps(), priya.id);
    await usedEarlier(priya.id, 30); // all from the first
    holds(priya.id, [bought("rc-tx-first")]);
    await applyStorePlan(deps(), priya.id);
    expect((await view(priya.access)).left).toBe(70);
    expect(await packs(priya.id)).toEqual([
      expect.objectContaining({ purchase_ref: "rc-tx-first", taken_back: 0, refunded: false }),
      expect.objectContaining({ purchase_ref: "rc-tx-second", taken_back: 100, refunded: true }),
    ]);
  });

  it("WORST THING: an answer older than the one that gave a pack never takes it back, and a refund the store reverses gives it back", async () => {
    const priya = await signedIn("Priya");
    holds(priya.id, [bought("rc-tx-late")]);
    await applyStorePlan(deps(), priya.id);
    // An answer RevenueCat gave before the purchase, read late (a slow worker): no pack in it.
    records.set(priya.id, () => customer(priya.id, {}, Date.now() - 10 * 60_000));
    expect(await applyStorePlan(deps(), priya.id)).toBe("unchanged");
    expect((await view(priya.access)).left).toBe(100);
    // Refunded now, then the refund reversed: the purchase is in her list again.
    holds(priya.id, []);
    await applyStorePlan(deps(), priya.id);
    expect((await view(priya.access)).left).toBe(0);
    holds(priya.id, [bought("rc-tx-late")]);
    expect(await applyStorePlan(deps(), priya.id)).toBe("applied");
    expect((await view(priya.access)).left).toBe(100);
    expect(errors).toEqual(["scan_pack.restored"]);
  });

  it("WORST THING: a list RevenueCat sends in a shape we cannot read gives nothing, takes nothing back, and still reads KWAZO Pro", async () => {
    const priya = await signedIn("Priya");
    holds(priya.id, [bought("rc-tx-shape")]);
    await applyStorePlan(deps(), priya.id);
    records.set(priya.id, () => customer(priya.id, { [BEFORE]: [{ id: 42 }] }, Date.now(), true));
    expect(await applyStorePlan(deps(), priya.id)).toBe("applied"); // the plan
    expect((await view(priya.access)).left).toBe(100);
    expect(await packs(priya.id)).toEqual([expect.objectContaining({ refunded: false })]);
    const plan = await sql<{ status: string }[]>`SELECT status FROM subscriptions WHERE owner_type = 'user' AND owner_id = ${priya.id}`;
    expect(plan).toEqual([{ status: "active" }]);
    expect(errors).toContain("scan_pack.unreadable");
  });

  it("WORST THING: Leo's purchase never reaches Priya, and a purchase from the Test Store or of another product gives nothing", async () => {
    const priya = await signedIn("Priya");
    const leo = await signedIn("Leo");
    // RevenueCat answers about Priya with Leo's record (an alias of his): it is his, so she gets nothing of it.
    records.set(priya.id, () => customer(leo.id, { [BEFORE]: [bought("rc-tx-leos")] }));
    records.set(leo.id, () => customer(leo.id, { [BEFORE]: [bought("rc-tx-leos")] }));
    await applyStorePlan(deps(), priya.id);
    expect(await packs(priya.id)).toEqual([]);
    expect((await view(priya.access)).left).toBe(0);
    expect(await packs(leo.id)).toEqual([expect.objectContaining({ purchase_ref: "rc-tx-leos" })]);
    // Her own record: a Test Store purchase, a gift's shape, and another product.
    records.set(priya.id, () =>
      customer(priya.id, {
        [BEFORE]: [bought("rc-tx-test-store", { store: "test_store" }), bought("rc-tx-promo", { store: "promotional" })],
        kwazo_scans_1000: [bought("rc-tx-other-product")],
      }),
    );
    expect(await applyStorePlan(deps(), priya.id)).toBe("unchanged");
    expect(await packs(priya.id)).toEqual([]);
    // The first read, of his record; then the other product, which somebody paid Google for and nobody knows here (21l).
    expect(errors).toEqual(["store_plan.record_of_another", "scan_pack.unknown_product"]);
  });

  it.each([["the account it left is read first", true], ["the account it came to is read first", false]])(
    "WORST THING (21e-v): a pack restored on another account goes there with what it has unused, never to both and never to neither: %s",
    async (_name, leftFirst) => {
      const ana = await signedIn("Ana");
      const ben = await signedIn("Ben");
      const ref = `rc-tx-moves-${String(leftFirst)}`;
      holds(ana.id, [bought(ref), bought(`${ref}-stays`)]);
      await applyStorePlan(deps(), ana.id);
      await usedEarlier(ana.id, 30);
      const [spentFrom] = (await packs(ana.id)).map((p) => p.purchase_ref);
      const usedOfIt = spentFrom === ref ? 30 : 0;
      holds(ana.id, [bought(`${ref}-stays`)]);
      holds(ben.id, [bought(ref)]);
      for (const who of leftFirst ? [ana, ben] : [ben, ana]) await applyStorePlan(deps(), who.id);
      expect((await view(ben.access)).left).toBe(100 - usedOfIt);
      expect((await view(ana.access)).left).toBe(100 - (30 - usedOfIt));
      // Read again and again, at once: the same.
      await Promise.all([ana, ben, ana, ben].map((who) => applyStorePlan(deps(), who.id)));
      expect((await view(ben.access)).left + (await view(ana.access)).left).toBe(170);
      // Restored back: what Ben had not spent comes back to her.
      await usedEarlier(ben.id, 10);
      holds(ben.id, []);
      holds(ana.id, [bought(ref), bought(`${ref}-stays`)]);
      for (const who of leftFirst ? [ben, ana] : [ana, ben]) await applyStorePlan(deps(), who.id);
      expect((await view(ben.access)).left).toBe(0);
      expect((await view(ana.access)).left).toBe(160);
      expect(errors).toEqual([]);
    },
  );

  it("an answer about Ben from before the pack came back to Ana never takes it from her (21e-v)", async () => {
    const ana = await signedIn("Ana");
    const ben = await signedIn("Ben");
    holds(ana.id, [bought("rc-tx-back")]);
    await applyStorePlan(deps(), ana.id);
    records.set(ben.id, () => customer(ben.id, { [BEFORE]: [bought("rc-tx-back")] }, Date.now() - 60_000));
    await applyStorePlan(deps(), ben.id);
    expect([(await view(ana.access)).left, (await view(ben.access)).left]).toEqual([100, 0]);
  });

  it("WORST THING (21e-v): a pack bought and refunded before it was written gives nothing when the older answer lands last, and a refund's reversal is not undone by one", async () => {
    const priya = await signedIn("Priya");
    holds(priya.id, []); // the newest: refunded, gone from her list
    await applyStorePlan(deps(), priya.id);
    records.set(priya.id, () => customer(priya.id, { [BEFORE]: [bought("rc-tx-older")] }, Date.now() - 60_000));
    await applyStorePlan(deps(), priya.id);
    expect((await view(priya.access)).left).toBe(0);
    // Bought, refunded, the refund reversed; then the answer from between the last two.
    holds(priya.id, [bought("rc-tx-reversed")]);
    await applyStorePlan(deps(), priya.id);
    holds(priya.id, []);
    await applyStorePlan(deps(), priya.id);
    const between = Date.now();
    await new Promise((r) => setTimeout(r, 20));
    holds(priya.id, [bought("rc-tx-reversed")]);
    await applyStorePlan(deps(), priya.id);
    records.set(priya.id, () => customer(priya.id, {}, between + 5));
    await applyStorePlan(deps(), priya.id);
    expect((await view(priya.access)).left).toBe(100);
  });

  /** The counter alone, as one person, on this Redis; `counted` hears each use. */
  const counterFor = async (userId: string, quotaRedis: ReturnType<typeof createMemoryRedis>) => {
    const counter = Fastify();
    const counted: CountedUse[] = [];
    counter.post("/scan", {
      preHandler: [
        (req, _reply, done) => {
          req.authUser = { id: userId, familyId: null };
          done();
        },
        requireQuota("meal_scan", { sql, redis: quotaRedis }, (_req, use) => void counted.push(use)),
      ],
    }, (_req, reply) => reply.send({ ok: true }));
    await counter.ready();
    return { scan: async () => (await counter.inject({ method: "POST", url: "/scan" })).statusCode, counted, close: () => counter.close() };
  };

  it.each([["Redis lost its count", "lost"], ["Redis does not answer", "down"]])("WORST THING (21e-v): a paid scan that failed goes back to her pack though %s", async (_name, how) => {
    const priya = await signedIn("Priya");
    holds(priya.id, [bought(`rc-tx-redis-${how}`)]);
    await applyStorePlan(deps(), priya.id);
    const quotaRedis = createMemoryRedis();
    const counter = await counterFor(priya.id, quotaRedis);
    for (let i = 0; i < 4; i++) expect(await counter.scan()).toBe(200);
    expect((await view(priya.access)).left).toBe(99);
    const last = counter.counted.at(-1);
    if (last === undefined) throw new Error("no use counted");
    if (how === "lost") await quotaRedis.del(last.key);
    else quotaRedis.down = true;
    expect(await refundUse({ sql, redis: quotaRedis, log: silent }, priya.id, last)).toBe(true);
    expect((await view(priya.access)).left).toBe(100);
    expect(await refundUse({ sql, redis: quotaRedis, log: silent }, priya.id, last)).toBe(false); // once
    expect((await view(priya.access)).left).toBe(100);
    await counter.close();
  });

  it("one of the plan's own scans fails after an extra one was used: the extra one is hers again, and three own ones are used, not two (21e-v)", async () => {
    const priya = await signedIn("Priya");
    holds(priya.id, [bought("rc-tx-own-first")]);
    await applyStorePlan(deps(), priya.id);
    const quotaRedis = createMemoryRedis();
    const counter = await counterFor(priya.id, quotaRedis);
    for (let i = 0; i < 5; i++) expect(await counter.scan()).toBe(200); // 3 of the month's own, 2 extra
    expect((await view(priya.access)).left).toBe(98);
    const third = counter.counted[2];
    if (third === undefined) throw new Error("no third use");
    expect(await refundUse({ sql, redis: quotaRedis, log: silent }, priya.id, third)).toBe(true);
    expect((await view(priya.access)).left).toBe(99);
    expect(await counter.scan()).toBe(200);
    expect((await view(priya.access)).left).toBe(98); // four used of the month and extra: three own, two extra again
    await counter.close();
  });

  it.each([
    ["for a moment: the scan is given back", 2, true, 200],
    ["and goes on not answering: it stays counted, and that is said", 9, false, 429],
  ])("the database does not answer as a failed scan is given back, %s (21e-v)", async (_name, fails, givenBack, next) => {
    const leo = await signedIn("Leo");
    const quotaRedis = createMemoryRedis();
    const counter = await counterFor(leo.id, quotaRedis);
    for (let i = 0; i < 3; i++) expect(await counter.scan()).toBe(200);
    const last = counter.counted.at(-1);
    if (last === undefined) throw new Error("no use counted");
    let left = fails;
    const flaky = new Proxy(sql, {
      get: (target, key, receiver) => (key === "begin" && left-- > 0 ? () => Promise.reject(new Error("the database did not answer")) : Reflect.get(target, key, receiver) as unknown),
    });
    expect(await refundUse({ sql: flaky, redis: quotaRedis, log: silent }, leo.id, last)).toBe(givenBack);
    expect((await quotaLeft("meal_scan", { sql, redis: quotaRedis }, leo.id)).left).toBe(givenBack ? 1 : 0); // what the camera says is what happens
    expect(await counter.scan()).toBe(next);
    await counter.close();
  });

  it("a Redis that restarts empty gives nobody the month's scans again, and the camera says so (21e-v)", async () => {
    const leo = await signedIn("Leo");
    const quotaRedis = createMemoryRedis();
    const counter = await counterFor(leo.id, quotaRedis);
    for (let i = 0; i < 3; i++) expect(await counter.scan()).toBe(200);
    const key = counter.counted[0]?.key ?? "";
    await quotaRedis.del(key);
    expect((await quotaLeft("meal_scan", { sql, redis: quotaRedis }, leo.id)).left).toBe(0);
    expect(await counter.scan()).toBe(429);
    expect(await sql`SELECT 1 FROM metered_uses WHERE user_id = ${leo.id}`).toHaveLength(3);
    // One given back is one more to use, once.
    const last = counter.counted.at(-1);
    if (last === undefined) throw new Error("no use counted");
    expect(await refundUse({ sql, redis: quotaRedis, log: silent }, leo.id, last)).toBe(true);
    expect((await quotaLeft("meal_scan", { sql, redis: quotaRedis }, leo.id)).left).toBe(1);
    expect(await counter.scan()).toBe(200);
    expect(await counter.scan()).toBe(429);
    await counter.close();
  });

  // ---- spending, and what the phone is told -------------------------------------------------------

  it("a member of an Indian business scans her day's 3, then extra scans up to 15 in the day; a failed scan gives its extra scan back", async () => {
    const priya = await signedIn("Priya");
    await memberOf(priya.id, "org_s200_in_m");
    holds(priya.id, [bought("rc-tx-day")]);
    await applyStorePlan(deps(), priya.id);
    expect(await view(priya.access)).toEqual({ offered: true, onSale: ON_SALE, left: 100, usableToday: 15, mostADay: 15 });
    for (let i = 0; i < 3; i++) expect((await scan(priya.access)).statusCode).toBe(200);
    expect((await view(priya.access)).left).toBe(100); // the day's own first
    // The scanner fails on the fourth: the extra scan it took is given back.
    vision.fail = true;
    expect((await scan(priya.access)).statusCode).toBe(503);
    vision.fail = false;
    expect((await view(priya.access)).left).toBe(100);
    for (let i = 0; i < 12; i++) expect((await scan(priya.access)).statusCode).toBe(200);
    expect(await view(priya.access)).toEqual({ offered: true, onSale: ON_SALE, left: 88, usableToday: 0, mostADay: 15 });
    // The sixteenth of the day is refused, with 88 extra scans left for tomorrow.
    const refused = await scan(priya.access);
    expect(refused.statusCode).toBe(429);
    expect((await view(priya.access)).left).toBe(88);
  });

  // The day a business's free trial becomes its plan, the plan's counter begins at nothing with scans already made that day
  // (4c). The photo route's first look reads the day's rows; this is the counter's own rule, for presses that race past it.
  it.each([
    { rows: 15, counter: 3, spends: false },
    { rows: 14, counter: 3, spends: true },
    { rows: 3, counter: 15, spends: false }, // the counter ahead of the rows: a scan counted and not yet written down
    { rows: 3, counter: 14, spends: true },
    { rows: 15, counter: null, spends: false },
    { rows: 14, counter: null, spends: true },
  ])("4c: with $rows scans written down today and the day's counter at $counter, an extra scan is spent: $spends", async ({ rows, counter, spends }) => {
    const priya = await signedIn("Priya");
    holds(priya.id, [bought(`rc-tx-cap-${String(rows)}-${String(counter)}`)]);
    await applyStorePlan(deps(), priya.id);
    const now = new Date();
    await sql`INSERT INTO metered_uses (user_id, feature, at) SELECT ${priya.id}, 'meal_scan', ${now} FROM generate_series(1, ${rows})`;
    expect((await takeExtraScan(sql, { userId: priya.id, now, scannedBefore: counter, countedIn: "day" })) !== null).toBe(spends);
    expect((await view(priya.access)).left).toBe(spends ? 99 : 100);
  });

  it("Kd's own number on the admin page holds whatever she bought: at 0 she scans nothing, at 3 she scans 3, and no pack is offered", async () => {
    const own = async (userId: string, n: number) => {
      await sql`INSERT INTO usage_limits (user_id, meal_scans_a_day) VALUES (${userId}, ${n})`;
      await bustEntitlements(redis, userId);
    };
    const zero = await signedIn("Priya");
    await memberOf(zero.id, "org_s200_in_m");
    holds(zero.id, [bought("rc-tx-kd-zero")]);
    await applyStorePlan(deps(), zero.id);
    await own(zero.id, 0);
    expect(await view(zero.access)).toEqual({ offered: false, onSale: ON_SALE, left: 100, usableToday: 0, mostADay: 15 });
    expect((await scan(zero.access)).statusCode).toBe(429);
    expect(await takeExtraScan(sql, { userId: zero.id, now: new Date(), scannedBefore: null, countedIn: thisMonth() })).toBeNull();
    const three = await signedIn("Meera");
    await memberOf(three.id, "org_s200_in_m");
    holds(three.id, [bought("rc-tx-kd-three")]);
    await applyStorePlan(deps(), three.id);
    await own(three.id, 3);
    for (let i = 0; i < 3; i++) expect((await scan(three.access)).statusCode).toBe(200);
    expect((await scan(three.access)).statusCode).toBe(429);
    expect(await view(three.access)).toEqual({ offered: false, onSale: ON_SALE, left: 100, usableToday: 0, mostADay: 15 });
  });

  it("a person on the free plan, with a pack from when she was a member, scans her 3 a month and then extra scans", async () => {
    const asha = await signedIn("Asha");
    holds(asha.id, [bought("rc-tx-free")]);
    await applyStorePlan(deps(), asha.id);
    expect(await view(asha.access)).toEqual({ offered: false, onSale: ON_SALE, left: 100, usableToday: 15, mostADay: 15 });
    for (let i = 0; i < 5; i++) expect((await scan(asha.access)).statusCode).toBe(200);
    expect(await view(asha.access)).toEqual({ offered: false, onSale: ON_SALE, left: 98, usableToday: 10, mostADay: 15 });
  });

  it("with no extra scans, the day's own used up is refused as before", async () => {
    const leo = await signedIn("Leo");
    for (let i = 0; i < 3; i++) expect((await scan(leo.access)).statusCode).toBe(200);
    const refused = await scan(leo.access);
    expect(refused.statusCode).toBe(429);
    expect(refused.json<{ error: string }>().error).toBe("quota_exceeded");
  });

  it("who is offered a pack: a member of any paying business, in any country (Kd, 2026-12-25)", async () => {
    const cases: [string, (id: string) => Promise<void>, boolean][] = [
      ["a member of an Indian business", (id) => memberOf(id, "org_s200_in_m"), true],
      ["a member of a business on the dollar list", (id) => memberOf(id, "org_b1_us_m"), true],
      ["a member of an Indian business on its free trial", (id) => memberOf(id, "org_s200_in_m", "trialing"), true],
      ["a member of a business on the dollar list on its free trial", (id) => memberOf(id, "org_b5_us_m", "trialing"), true],
      ["a member of a business whose last payment failed, still on its plan", (id) => memberOf(id, "org_b1_us_m", "past_due"), true],
      ["a member of an Indian business that stopped paying", (id) => memberOf(id, "org_s500_in_m", "expired"), false],
      ["a member of a business on the dollar list that stopped paying", (id) => memberOf(id, "org_b1_us_m", "expired"), false],
      [
        "a member of one business that stopped paying and of another that pays",
        async (id) => {
          await memberOf(id, "org_b1_us_m", "expired");
          await memberOf(id, "org_s50_us_m");
        },
        true,
      ],
      [
        "removed by the business",
        async (id) => {
          await memberOf(id, "org_b1_us_m");
          await sql`UPDATE gym_members SET removed_at = now() WHERE user_id = ${id}`;
        },
        false,
      ],
      ["on KWAZO Pro, 15 a day already", (id) => ownPlan(id, "pro_us_m"), false],
      [
        "a member of an Indian business who also pays for KWAZO Pro",
        async (id) => {
          await memberOf(id, "org_s1000_in_m");
          await ownPlan(id, "pro_us_m");
        },
        false,
      ],
      [
        "a member of a business on the dollar list who also pays for KWAZO Pro",
        async (id) => {
          await memberOf(id, "org_b1_us_m");
          await ownPlan(id, "pro_us_y");
        },
        false,
      ],
      ["neither: the free plan, offered KWAZO Pro instead", () => Promise.resolve(), false],
      [
        "a member of an Indian business whose scans Kd set on the admin page",
        async (id) => {
          await memberOf(id, "org_s50_in_m");
          await sql`INSERT INTO usage_limits (user_id, meal_scans_a_day) VALUES (${id}, 10)`;
        },
        false,
      ],
      [
        "a member of an Indian business whose route plans alone Kd set",
        async (id) => {
          await memberOf(id, "org_s100_in_m");
          await sql`INSERT INTO usage_limits (user_id, route_plans_a_day) VALUES (${id}, 1)`;
        },
        true,
      ],
    ];
    for (const [who, setUp, offered] of cases) {
      const person = await signedIn("Case");
      await setUp(person.id);
      const answer = await view(person.access);
      expect(answer.offered, who).toBe(offered);
      expect(answer.onSale, who).toEqual(ON_SALE); // what is on sale is the same for everybody
    }
  });

  it("the answer holds these five things and nothing more", async () => {
    const priya = await signedIn("Priya");
    const res = await inject({ url: "/v1/nutrition/scan-packs", access: priya.access });
    expect(res.json()).toEqual({ offered: false, onSale: ON_SALE, left: 0, usableToday: 0, mostADay: 15 });
  });

  it("a phone from before 21l, which knows no onSale, reads the answer as not read: it offers nothing, and a phone from now reads one with a field added later", () => {
    const answer = { offered: true, onSale: ON_SALE, left: 0, usableToday: 0, mostADay: 15 };
    const before21l = z.object({ offered: z.boolean(), left: z.number(), usableToday: z.number(), mostADay: z.number() }).strict(); // as 21i-i shipped it
    expect(before21l.safeParse(answer).success).toBe(false);
    expect(scanPacksViewSchema.safeParse({ ...answer, addedLater: 1 })).toEqual({ success: true, data: answer });
  });

  it("the extra scans are the signed-in person's own: nobody else's, and nobody signed out", async () => {
    const priya = await signedIn("Priya");
    const leo = await signedIn("Leo");
    holds(priya.id, [bought("rc-tx-own")]);
    await applyStorePlan(deps(), priya.id);
    expect((await view(leo.access)).left).toBe(0);
    expect((await inject({ url: "/v1/nutrition/scan-packs" })).statusCode).toBe(401);
    // The route takes no id: an id in the address is not a route.
    expect((await inject({ url: `/v1/nutrition/scan-packs/${priya.id}`, access: leo.access })).statusCode).toBe(404);
  });

  it("Download my data gives the packs and the extra scans used; deleting the account for good keeps the purchase and not the uses", async () => {
    const priya = await signedIn("Priya");
    holds(priya.id, [bought("rc-tx-export")]);
    await applyStorePlan(deps(), priya.id);
    await usedEarlier(priya.id, 2);
    const file = await buildUserExport({ sql }, priya.id);
    expect(file.data["scan_packs"]).toEqual([expect.objectContaining({ product_id: BEFORE, scans: 100, taken_back: 0, store: "play_store" })]);
    expect(file.data["scan_pack_uses"]).toHaveLength(2);
    const status = await sql.begin(async (tx) => {
      await tx`UPDATE users SET status = 'deleted', deleted_at = now() - interval '15 days' WHERE id = ${priya.id}`;
      return await purgeUser(tx, priya.id, new Date(Date.now() - 14 * DAY));
    });
    expect(status).toBe("purged");
    expect(await sql`SELECT 1 FROM scan_pack_uses WHERE user_id = ${priya.id}`).toHaveLength(0);
    expect(await packs(priya.id)).toHaveLength(1);
    // A removed account is never asked about again, so no pack is given to it.
    holds(priya.id, [bought("rc-tx-export"), bought("rc-tx-after")]);
    expect(await applyStorePlan(deps(), priya.id)).toBe("not_ours");
    expect(await packs(priya.id)).toHaveLength(1);
  });
});
