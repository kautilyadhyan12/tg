// INDIA'S OWN PRICE LIST (ROADMAP Stage 3 4b-i; Kd, rulings/2026-12-09-business-prices-plan.md): up to 50 members ₹799,
// 100 ₹1,099, 200 ₹1,499, 500 ₹3,499 and 1,000 ₹6,499 a month, more than 1,000 by writing to us, and 3 photo scans a day
// for each member; the 2026-09-23 list (₹7,500 to ₹36,500) switched off, never deleted. Driven through the REAL seeded
// rows and the real routes, against real Postgres, with Razorpay answered by a fake in Razorpay's own shapes.
// DATABASE_URL-gated.
//
// THE WORST THING THIS JOB COULD DO: an Indian business charged an amount that is not on its list (the old ₹7,500 for
// 200), or the members of a dollar business cut to India's 3 scans a day. The first tests are those: the amount
// Razorpay is asked to take for each size, with the old rows still holding their Razorpay plans as a database that sold
// them does; and the scans a day a member of each list is given and held to.
//
// A test here never leaves a made-up Razorpay plan on a real row: a row with none is given one for this run, recognisable
// by its id, and it is taken off at the end. A row that already has one (this laptop's, after `tools/razorpay-plans.ts`
// ran on Razorpay's test account) keeps it, and the fake answers for it at the row's own price.
import { randomBytes } from "node:crypto";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GYM_TRIAL_SCANS, photoScansLeftSchema, type VisionEvidence } from "@app/shared";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { createMemoryRedis } from "../src/redis.js";
import type { VisionProvider } from "../src/modules/nutrition/vision.adapter.js";
import { AGREED_TERMS } from "./agreedTerms.js";
import { BILLING_LOCK_WAIT_MS, holdBillingSuiteLock } from "./billingSuiteLock.js";
import { confirmOwnerOf } from "./confirmOwner.js";
import { FakeRazorpay } from "./fakeRazorpay.js";
import { MEAL_PHOTO } from "./fixtures/mealPhoto.js";
import { allowAiPhotosByEmail } from "./allowAiPhotos.js";

const url = process.env["DATABASE_URL"];
const d = describe.skipIf(url === undefined || url === "");

const PASSWORD = "india-list-safe-test-password-1"; // gitleaks:allow
const PREFIX = "indialist-t-";
const TEST_TIMEOUT_MS = 90_000;
const HOOK_TIMEOUT_MS = 60_000;
/** Fakes in Razorpay's shapes, built at run time so no key-shaped text is in the repository. */
const KEY_ID = ["rzp", "test", "I".repeat(14)].join("_");
const baseEnv = {
  NODE_ENV: "test",
  DATABASE_URL: url ?? "",
  WEB_ORIGIN: "http://localhost:5173",
  JWT_SECRET: "india-list-test-secret-0123456789ab", // dummy test value, gitleaks:allow
  LOG_LEVEL: "error",
  RAZORPAY_KEY_ID: KEY_ID,
  RAZORPAY_KEY_SECRET: "J".repeat(24),
  RAZORPAY_WEBHOOK_SECRET: ["rzp", "webhook", "india", "list"].join("-"),
};

/** India's list as Kd priced it on 2026-12-09, written from his words, never read from the seed. */
const INDIA = [
  { code: "org_s50_in_m", seatCap: 50, minor: 79900, label: "₹799" },
  { code: "org_s100_in_m", seatCap: 100, minor: 109900, label: "₹1,099" },
  { code: "org_s200_in_m", seatCap: 200, minor: 149900, label: "₹1,499" },
  { code: "org_s500_in_m", seatCap: 500, minor: 349900, label: "₹3,499" },
  { code: "org_s1000_in_m", seatCap: 1000, minor: 649900, label: "₹6,499" },
] as const;
/** The 2026-09-23 list's rows, as a database that sold them still holds them: switched off. */
const OLD_RUPEES = [
  { code: "org_b1_in_m", seatCap: 200, minor: 750000 },
  { code: "org_b5_in_m", seatCap: 2000, minor: 3650000 },
] as const;

const evidence: VisionEvidence = {
  meal_name: "Zqxindia thali",
  items: [{ name: "Zqxindia thali", canonical_hint: "zqxindia thali", count: null, grams: 300, kcal: 420, protein_g: 14, carbs_g: 60, fat_g: 12 }],
  unknown_items: [],
  photo_quality: "good",
};

d("India's own price list (real Postgres, real seeded rows, fake Razorpay)", () => {
  const sql = postgres(url ?? "", { prepare: false, max: 5 });
  const redis = createMemoryRedis();
  const razorpay = new FakeRazorpay();
  const vision: VisionProvider = { analyze: () => Promise.resolve({ evidence, tokensIn: 100, tokensOut: 200 }) };
  /** A made-up Razorpay plan for a real row that has none, for this run only: recognisable, so a run cut off is undone
   *  by the next one (Razorpay's shape: `plan_` and 14 letters or digits). */
  const MADE_UP = "plan_zzindia";
  const madeUpPlan = (seatCap: number) => `${MADE_UP}${String(seatCap).padStart(7, "0")}`;
  /** The old rows this run inserted itself, on a database that never had them: taken out again at the end. */
  const insertedOld: string[] = [];
  let app: Awaited<ReturnType<typeof buildApp>> | undefined;
  const api = () => {
    if (app === undefined) throw new Error("beforeAll did not build the app");
    return app;
  };

  let ip = 0;
  const nextIp = () => `10.57.${String(Math.floor(ip / 250))}.${String((ip++ % 250) + 1)}`;
  let seq = 0;
  type Cookies = Record<string, string>;
  const send = (method: "GET" | "POST", path: string, cookies: Cookies, body?: unknown, headers: Record<string, string> = {}) =>
    api().inject({
      method,
      url: path,
      remoteAddress: nextIp(),
      cookies,
      headers: body === undefined ? headers : { "content-type": "application/json", ...headers },
      ...(body === undefined ? {} : { payload: JSON.stringify(body) }),
    });

  const person = async (name: string): Promise<{ id: string; cookies: Cookies }> => {
    const email = `${PREFIX}${name.toLowerCase()}-${String(seq++)}@example.com`;
    const reg = await send("POST", "/v1/auth/register", {}, { email, password: PASSWORD, displayName: name });
    expect(reg.statusCode, reg.body).toBe(201);
    const login = await send("POST", "/v1/auth/login", {}, { email, password: PASSWORD });
    await allowAiPhotosByEmail(sql, email);
    expect(login.statusCode, login.body).toBe(200);
    return { id: reg.json<{ userId: string }>().userId, cookies: Object.fromEntries(login.cookies.map((c) => [c.name, c.value])) };
  };
  /** A business made through the real door, its owner confirmed. */
  const business = async (country: string) => {
    const owner = await person("Owner");
    const made = await send("POST", "/v1/orgs", owner.cookies, {
      ...AGREED_TERMS,
      trainsHere: false,
      name: `Shakti Fitness ${String(seq++)}`,
      city: country === "IN" ? "Pune" : "Austin",
      country,
      timezone: country === "IN" ? "Asia/Kolkata" : "America/Chicago",
    });
    expect(made.statusCode, made.body).toBe(201);
    const gymId = made.json<{ org: { id: string } }>().org.id;
    await confirmOwnerOf(sql, gymId);
    return { owner, gymId };
  };
  /** A business on `planCode`, paying (or trialing on a retired row, as one begun before 4b-i), with one member. */
  const memberOn = async (planCode: string, status: "active" | "trialing", provider: "pilot" | "none" = "pilot") => {
    const biz = await business(planCode.includes("_in_") ? "IN" : "US");
    await sql`
      INSERT INTO subscriptions (owner_type, owner_id, plan_id, status, provider, trial_ends_at, trial_seat_cap, trial_member_scans)
      SELECT 'gym', ${biz.gymId}, id, ${status}, ${provider},
             ${provider === "none" ? new Date(Date.now() + 10 * 24 * 60 * 60 * 1000) : null},
             ${provider === "none" ? 2000 : null}, ${provider === "none" ? GYM_TRIAL_SCANS : null}
      FROM plans WHERE code = ${planCode}`;
    const member = await person("Member");
    await sql`INSERT INTO gym_members (gym_id, user_id) VALUES (${biz.gymId}, ${member.id})`;
    return { ...biz, member };
  };
  const scansLeft = async (cookies: Cookies) => {
    const res = await send("GET", "/v1/nutrition/photo-scans", cookies);
    expect(res.statusCode, res.body).toBe(200);
    return photoScansLeftSchema.parse(res.json());
  };
  const scan = (cookies: Cookies) => send("POST", "/v1/nutrition/analyze-photo", cookies, { imageBase64: MEAL_PHOTO, mimeType: "image/jpeg" });
  const checkout = (gymId: string, cookies: Cookies, planCode: string) =>
    send("POST", `/v1/orgs/${gymId}/billing/checkout`, cookies, { planCode }, { "idempotency-key": randomBytes(8).toString("hex") });
  const plansOf = async (gymId: string, cookies: Cookies) => {
    const res = await send("GET", `/v1/orgs/${gymId}/plans`, cookies);
    expect(res.statusCode, res.body).toBe(200);
    return res.json<{ plans: { code: string; seatCap: number | null; priceLabel: string; currency: string }[] }>().plans.filter((p) => !p.code.startsWith("zz_"));
  };

  const mine = () => sql`SELECT id FROM gyms WHERE owner_user_id IN (SELECT id FROM users WHERE email LIKE ${`${PREFIX}%`})`;
  const cleanup = async () => {
    const people = sql`SELECT id FROM users WHERE email LIKE ${`${PREFIX}%`}`;
    await sql`DELETE FROM billing_refunds WHERE gym_id IN (${mine()})`;
    await sql`DELETE FROM billing_checkouts WHERE gym_id IN (${mine()})`;
    await sql`DELETE FROM gym_members WHERE gym_id IN (${mine()})`;
    await sql`DELETE FROM subscriptions WHERE owner_type = 'gym' AND owner_id IN (${mine()})`;
    await sql`DELETE FROM gym_staff WHERE gym_id IN (${mine()})`;
    await sql`DELETE FROM audit_log WHERE gym_id IN (${mine()})`;
    await sql`DELETE FROM gym_codes WHERE gym_id IN (${mine()})`;
    await sql`DELETE FROM gyms WHERE id IN (${mine()})`;
    await sql`DELETE FROM meal_logs WHERE user_id IN (${people})`;
    await sql`DELETE FROM api_cost_events WHERE user_id IN (${people})`;
    await sql`DELETE FROM metered_uses WHERE user_id IN (${people})`;
    await sql`DELETE FROM one_time_tokens WHERE user_id IN (${people})`;
    await sql`DELETE FROM users WHERE email LIKE ${`${PREFIX}%`}`;
  };

  // Another billing suite's worker sweeps every gym's paid plans: the billing suites take turns (billingSuiteLock.ts).
  let releaseLock: (() => Promise<void>) | null = null;
  beforeAll(async () => {
    releaseLock = await holdBillingSuiteLock(sql);
  }, BILLING_LOCK_WAIT_MS);

  beforeAll(async () => {
    await cleanup();
    await sql`UPDATE plans SET razorpay_plan_id = NULL WHERE razorpay_plan_id LIKE ${MADE_UP + "%"}`;
    for (const old of OLD_RUPEES) {
      const made = await sql`
        INSERT INTO plans (code, audience, name_key, price_minor, currency, interval, seat_cap, trial_days, rank,
                           entitlements, member_entitlements, active)
        VALUES (${old.code}, 'org', ${"plan." + old.code}, ${old.minor}, 'INR', 'month', ${old.seatCap}, 15, 10, '{}'::jsonb,
                (SELECT member_entitlements FROM plans WHERE code = 'org_b1_us_m'), false)
        ON CONFLICT (code) DO NOTHING
        RETURNING id`;
      if (made.length > 0) insertedOld.push(old.code);
    }
    for (const row of [...INDIA, ...OLD_RUPEES]) {
      await sql`UPDATE plans SET razorpay_plan_id = ${madeUpPlan(row.seatCap * (row.code.startsWith("org_b") ? 10 : 1))}
                WHERE code = ${row.code} AND razorpay_plan_id IS NULL`;
      const held = (await sql<{ plan: string; minor: number }[]>`SELECT razorpay_plan_id AS plan, price_minor AS minor FROM plans WHERE code = ${row.code}`)[0];
      if (held === undefined) throw new Error(`${row.code} is not seeded`);
      // Razorpay's plan says what the row's price was when it was made: the old rows' ₹7,500 and ₹36,500.
      razorpay.plans.set(held.plan, {
        id: held.plan,
        entity: "plan",
        period: "monthly",
        interval: 1,
        item: { active: true, amount: held.minor, currency: "INR", name: `Monthly, ${row.code}` },
        notes: { plan_code: row.code },
      });
    }
    app = await buildApp(loadConfig(baseEnv), {
      redis,
      razorpayApi: razorpay,
      nutrition: { visionProvider: vision, foodSearchProvider: { search: () => Promise.resolve([]) } },
    });
  }, HOOK_TIMEOUT_MS);

  afterAll(async () => {
    await cleanup();
    await sql`UPDATE plans SET razorpay_plan_id = NULL WHERE razorpay_plan_id LIKE ${MADE_UP + "%"}`;
    if (insertedOld.length > 0) await sql`DELETE FROM plans WHERE code IN ${sql(insertedOld)}`;
    await app?.close();
    await releaseLock?.();
    await sql.end();
  }, HOOK_TIMEOUT_MS);

  // ---- the worst thing ---------------------------------------------------------------------------------------------

  it(
    "WORST THING: an Indian business's Subscribe asks Razorpay for exactly its list's price at each size, and the old ₹7,500 and ₹36,500 sizes can no longer be bought",
    async () => {
      const biz = await business("IN");
      expect((await plansOf(biz.gymId, biz.owner.cookies)).map((p) => [p.code, p.seatCap, p.priceLabel])).toEqual(INDIA.map((s) => [s.code, s.seatCap, s.label]));
      for (const size of INDIA) {
        const before = razorpay.created.length;
        const res = await checkout(biz.gymId, biz.owner.cookies, size.code);
        expect(res.statusCode, `${size.code}: ${res.body}`).toBe(200);
        expect(res.json<{ provider: string }>().provider).toBe("razorpay");
        const asked = razorpay.created[before];
        expect(asked, size.code).toBeDefined();
        // What Razorpay will take each month is the plan it is asked for: its amount must be the list's, to the paisa.
        expect(razorpay.plans.get(asked?.planId ?? "")?.item, size.code).toMatchObject({ amount: size.minor, currency: "INR" });
        expect(razorpay.created.length, size.code).toBe(before + 1);
      }
      for (const old of OLD_RUPEES) {
        const before = razorpay.created.length;
        const refused = await checkout(biz.gymId, biz.owner.cookies, old.code);
        expect(refused.statusCode, `${old.code}: ${refused.body}`).toBe(404);
        expect(razorpay.created.length, old.code).toBe(before);
      }
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "WORST THING: a member of a business on the dollar list keeps 7 photo scans a day; a member of one on India's list has 3, and the fourth is refused",
    async () => {
      const dollar = await memberOn("org_b1_us_m", "active");
      expect(await scansLeft(dollar.member.cookies)).toEqual({ window: "day", limit: 7, left: 7 });
      const rupee = await memberOn("org_s200_in_m", "active");
      expect(await scansLeft(rupee.member.cookies)).toEqual({ window: "day", limit: 3, left: 3 });
      for (let i = 0; i < 3; i++) expect((await scan(rupee.member.cookies)).statusCode, `scan ${String(i + 1)}`).toBe(200);
      const fourth = await scan(rupee.member.cookies);
      expect(fourth.statusCode, fourth.body).toBe(429);
      expect(await scansLeft(rupee.member.cookies)).toEqual({ window: "day", limit: 3, left: 0 });
      // The dollar member's 7 are untouched by the rupee member's day.
      expect((await scan(dollar.member.cookies)).statusCode).toBe(200);
      expect(await scansLeft(dollar.member.cookies)).toEqual({ window: "day", limit: 7, left: 6 });
    },
    TEST_TIMEOUT_MS,
  );

  // ---- the old list --------------------------------------------------------------------------------------------------

  it(
    "a free trial begun on the old ₹36,500 size finishes as it began, and its members are told the list's 3 a day, never the old row's 7",
    async () => {
      const biz = await memberOn("org_b5_in_m", "trialing", "none");
      const name = (await sql<{ name: string }[]>`SELECT name FROM gyms WHERE id = ${biz.gymId}`)[0]?.name ?? "";
      expect(await scansLeft(biz.member.cookies)).toEqual({ window: "trial", limit: GYM_TRIAL_SCANS, left: GYM_TRIAL_SCANS, gymName: name, afterADay: 3 });
      // It keeps the 2,000 members it began with; the list it chooses from stops at 1,000, and offers India's sizes alone.
      const mine = await send("GET", "/v1/orgs/mine", biz.owner.cookies);
      const org = mine.json<{ orgs: { id: string; trialMembers: number | null; subscription: { seatCap: number | null } | null }[] }>().orgs.find((o) => o.id === biz.gymId);
      expect(org?.subscription?.seatCap).toBe(2000);
      expect(org?.trialMembers).toBe(1000);
      expect((await plansOf(biz.gymId, biz.owner.cookies)).map((p) => p.code)).toEqual(INDIA.map((s) => s.code));
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "a business still paying on the old ₹7,500 size keeps it and its members' 7 a day until it changes, and is offered only India's list",
    async () => {
      const biz = await memberOn("org_b1_in_m", "active");
      expect(await scansLeft(biz.member.cookies)).toEqual({ window: "day", limit: 7, left: 7 });
      const offered = await plansOf(biz.gymId, biz.owner.cookies);
      expect(offered.map((p) => p.code)).toEqual(INDIA.map((s) => s.code));
      expect(offered.every((p) => p.currency === "INR")).toBe(true);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "Change size on the old ₹7,500 for 200 (review, T2): the console is told its own plan's code and price, India's 200 is no change of size, and 500 is a bigger one with nothing to pay now",
    async () => {
      // Paid through Razorpay half way through a month, then put on the old row, as a business that paid before 4b-i is.
      razorpay.clock = Math.floor(Date.now() / 1000) - 15 * 24 * 60 * 60;
      const biz = await business("IN");
      const win = await checkout(biz.gymId, biz.owner.cookies, "org_s200_in_m");
      expect(win.statusCode, win.body).toBe(200);
      const opened = win.json<{ checkoutId: string; subscriptionId: string }>();
      razorpay.authenticate(opened.subscriptionId);
      const synced = await send("POST", `/v1/orgs/${biz.gymId}/billing/checkouts/${opened.checkoutId}/sync`, biz.owner.cookies, {});
      expect(synced.json<{ state: string }>().state, synced.body).toBe("paid");
      const old = (await sql<{ id: string; plan: string }[]>`SELECT id, razorpay_plan_id AS plan FROM plans WHERE code = 'org_b1_in_m'`)[0];
      if (old === undefined) throw new Error("no old row");
      await sql`UPDATE subscriptions SET plan_id = ${old.id} WHERE owner_type = 'gym' AND owner_id = ${biz.gymId} AND status = 'active'`;
      const held = razorpay.subs.get(opened.subscriptionId);
      if (held === undefined) throw new Error("no subscription at the fake");
      razorpay.subs.set(opened.subscriptionId, { ...held, plan_id: old.plan });

      const mine = await send("GET", "/v1/orgs/mine", biz.owner.cookies);
      const org = mine.json<{ orgs: { id: string; subscription: { planCode: string | null; priceLabel: string | null; seatCap: number | null } | null }[] }>().orgs.find((o) => o.id === biz.gymId);
      expect(org?.subscription).toMatchObject({ planCode: "org_b1_in_m", priceLabel: "₹7,500", seatCap: 200 });

      const preview = (planCode: string) => send("POST", `/v1/orgs/${biz.gymId}/billing/size/preview`, biz.owner.cookies, { planCode });
      const same = await preview("org_s200_in_m");
      expect(same.statusCode, same.body).toBe(409);
      expect(same.json<{ error: string }>().error).toBe("same_size");
      const up = await preview("org_s500_in_m");
      expect(up.statusCode, up.body).toBe(200);
      // ₹3,499 for 500 costs less than the ₹7,500 it pays: nothing now, ₹3,499 from the next payment.
      expect(up.json<{ planCode: string; seatCap: number; priceLabel: string; dueNow: unknown }>()).toMatchObject({ planCode: "org_s500_in_m", seatCap: 500, priceLabel: "₹3,499", dueNow: null });
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "a business outside India is never offered a rupee size, and cannot choose one",
    async () => {
      const biz = await business("US");
      const offered = await plansOf(biz.gymId, biz.owner.cookies);
      expect(offered.filter((p) => p.currency !== "USD")).toEqual([]);
      // A dollar business pays through Paddle, which this app has none of: refused before any size is looked at. That a
      // rupee size is refused to it by name, with Paddle there, is `billing.routes.test.ts`'s (404).
      const before = razorpay.created.length;
      expect((await checkout(biz.gymId, biz.owner.cookies, "org_s50_in_m")).statusCode).not.toBe(200);
      expect(razorpay.created.length).toBe(before);
    },
    TEST_TIMEOUT_MS,
  );
});
