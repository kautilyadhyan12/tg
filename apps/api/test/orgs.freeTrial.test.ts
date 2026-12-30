// A BUSINESS'S FREE TRIAL (ROADMAP Stage 3 4a-i; Kd, 2026-12-16, rulings/2026-12-16-4a-i.md): 15 days, up to the
// biggest size of the business's own price list, and 5 photo scans for each member for the whole trial; its plan's own
// number a day once it pays. Against real Postgres, through the real routes, with Paddle answered by a fake in Paddle's
// own shapes. DATABASE_URL-gated.
//
// THE WORST THING THIS JOB COULD DO: a business that has paid finds its members still held to the trial's 5 scans. The
// first test is that one, through Paddle's checkout and its sync, with the member's allowance read (and so kept for a
// minute) just before the payment. Then its neighbours: the trial's own 5 scans, its size, and every plan that must
// keep its number a day.
import { randomBytes } from "node:crypto";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GYM_TRIAL_DAYS, GYM_TRIAL_SCANS, entitlementsMeReplySchema, photoScansLeftSchema, type VisionEvidence } from "@app/shared";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { createMemoryRedis, type RedisLike } from "../src/redis.js";
import { claimSeatByInvitation, lockOrg } from "../src/modules/orgs/repo.js";
import { BUST_AT_ONCE, bustGymMembers, yourPlansAt } from "../src/modules/entitlements/service.js";
import { VisionProviderError, type VisionProvider } from "../src/modules/nutrition/vision.adapter.js";
import { BILLING_LOCK_WAIT_MS, holdBillingSuiteLock } from "./billingSuiteLock.js";
import { FakePaddle, paddleId } from "./fakePaddle.js";
import { confirmOwnerOf } from "./confirmOwner.js";
import { AGREED_TERMS } from "./agreedTerms.js";
import { MEAL_PHOTO } from "./fixtures/mealPhoto.js";
import { allowAiPhotosByEmail } from "./allowAiPhotos.js";

const url = process.env["DATABASE_URL"];
const d = describe.skipIf(url === undefined || url === "");

const PASSWORD = "free-trial-safe-test-password-1"; // gitleaks:allow
const PREFIX = "freetrial-t-";
const DAY_MS = 24 * 60 * 60 * 1000;
const TEST_TIMEOUT_MS = 90_000;
const HOOK_TIMEOUT_MS = 60_000;

/** Fakes in Paddle's shapes, built at run time so no key-shaped text is in the repository. */
const CLIENT_TOKEN = ["test", "5".repeat(27)].join("_");
const baseEnv = {
  NODE_ENV: "test",
  DATABASE_URL: url ?? "",
  WEB_ORIGIN: "http://localhost:5173",
  JWT_SECRET: "free-trial-test-secret-0123456789ab", // dummy test value, gitleaks:allow
  LOG_LEVEL: "error",
  PADDLE_ENV: "sandbox",
  PADDLE_API_KEY: ["pdl", "sdbx", "apikey", "01" + "f".repeat(24), "FreeTrialSuiteFreeTria", "Xyz"].join("_"),
  PADDLE_CLIENT_TOKEN: CLIENT_TOKEN,
};

/** The size a business pays for in these tests: Paddle's price, no trial of its own (so no trial ever runs on it),
 *  and the member document the seeded sizes carry. */
const PAID = "zz_freetrial_paid";
const PAID_PRICE = paddleId("pri");
/** A price list of its own, in a currency no country is billed in, so its sizes are this file's alone: the trial
 *  must take its biggest size WITH a trial and a limit, whatever else is on the list. */
const XTS = "XTS";
const XTS_ROWS = [
  { code: "zz_freetrial_x3", cap: 3, trial: 15, interval: "month", active: true },
  { code: "zz_freetrial_x5", cap: 5, trial: 15, interval: "month", active: true },
  { code: "zz_freetrial_xnocap", cap: null, trial: 15, interval: "month", active: true },
  { code: "zz_freetrial_xnotrial", cap: 50, trial: 0, interval: "month", active: true },
  { code: "zz_freetrial_xoff", cap: 60, trial: 15, interval: "month", active: false },
  { code: "zz_freetrial_xyear", cap: 70, trial: 15, interval: "year", active: true },
] as const;

const evidence: VisionEvidence = {
  meal_name: "Zqxtrial bowl",
  items: [{ name: "Zqxtrial bowl", canonical_hint: "zqxtrial bowl", count: null, grams: 200, kcal: 180, protein_g: 9, carbs_g: 14, fat_g: 8 }],
  unknown_items: [],
  photo_quality: "good",
};

d("a business's free trial: 15 days, up to its biggest size, 5 photo scans each (real Postgres)", () => {
  const sql = postgres(url ?? "", { prepare: false, max: 6 });
  const redis = createMemoryRedis();
  const paddle = new FakePaddle({ [PAID_PRICE]: { amount: "7900", currency: "USD" } });
  const vision: VisionProvider & { fail: boolean } = {
    fail: false,
    analyze() {
      if (this.fail) return Promise.reject(new VisionProviderError("vision HTTP 500", "unavailable"));
      return Promise.resolve({ evidence, tokensIn: 100, tokensOut: 200 });
    },
  };
  let app: Awaited<ReturnType<typeof buildApp>> | undefined;
  const api = () => {
    if (app === undefined) throw new Error("beforeAll did not build the app");
    return app;
  };

  let ip = 0;
  const nextIp = () => `10.56.${String(Math.floor(ip / 250))}.${String((ip++ % 250) + 1)}`;
  let seq = 0;
  type Cookies = Record<string, string>;
  const send = (method: "GET" | "POST" | "PATCH", path: string, cookies: Cookies, body?: unknown, headers: Record<string, string> = {}) =>
    api().inject({
      method,
      url: path,
      remoteAddress: nextIp(),
      cookies,
      headers: body === undefined ? headers : { "content-type": "application/json", ...headers },
      ...(body === undefined ? {} : { payload: JSON.stringify(body) }),
    });

  const person = async (name: string): Promise<{ id: string; email: string; cookies: Cookies }> => {
    const email = `${PREFIX}${name.toLowerCase()}-${String(seq++)}@example.com`;
    const reg = await send("POST", "/v1/auth/register", {}, { email, password: PASSWORD, displayName: name });
    expect(reg.statusCode, reg.body).toBe(201);
    const login = await send("POST", "/v1/auth/login", {}, { email, password: PASSWORD });
    await allowAiPhotosByEmail(sql, email);
    expect(login.statusCode, login.body).toBe(200);
    return { id: reg.json<{ userId: string }>().userId, email, cookies: Object.fromEntries(login.cookies.map((c) => [c.name, c.value])) };
  };
  /** A business made through the real door, its owner confirmed, its free trial started through the real door. */
  const trialBusiness = async (country = "US") => {
    const owner = await person("Owner");
    const made = await send("POST", "/v1/orgs", owner.cookies, { ...AGREED_TERMS, trainsHere: false, name: `Iron Temple ${String(seq++)}`, city: "Austin", country, timezone: "America/Chicago" });
    expect(made.statusCode, made.body).toBe(201);
    const gymId = made.json<{ org: { id: string } }>().org.id;
    await confirmOwnerOf(sql, gymId);
    const started = await send("POST", `/v1/orgs/${gymId}/trial`, owner.cookies, {});
    expect(started.statusCode, started.body).toBe(200);
    const name = (await sql<{ name: string }[]>`SELECT name FROM gyms WHERE id = ${gymId}`)[0]?.name ?? "";
    return { owner, gymId, name, started: started.json<{ subscription: { seatCap: number | null; trialEndsAt: string | null } }>().subscription };
  };
  const join = async (gymId: string, userId: string) => {
    await sql`INSERT INTO gym_members (gym_id, user_id) VALUES (${gymId}, ${userId})`;
  };
  const scansLeft = async (cookies: Cookies) => {
    const res = await send("GET", "/v1/nutrition/photo-scans", cookies);
    expect(res.statusCode, res.body).toBe(200);
    return photoScansLeftSchema.parse(res.json());
  };
  const scan = (cookies: Cookies) => send("POST", "/v1/nutrition/analyze-photo", cookies, { imageBase64: MEAL_PHOTO, mimeType: "image/jpeg" });

  const mine = () => sql`SELECT id FROM gyms WHERE owner_user_id IN (SELECT id FROM users WHERE email LIKE ${`${PREFIX}%`})`;
  const cleanup = async () => {
    const people = sql`SELECT id FROM users WHERE email LIKE ${`${PREFIX}%`}`;
    await sql`DELETE FROM billing_checkouts WHERE gym_id IN (${mine()})`;
    await sql`DELETE FROM billing_refunds WHERE gym_id IN (${mine()})`;
    await sql`DELETE FROM gym_members WHERE gym_id IN (${mine()})`;
    await sql`DELETE FROM subscriptions WHERE owner_type = 'gym' AND owner_id IN (${mine()})`;
    await sql`DELETE FROM subscriptions WHERE owner_type = 'user' AND owner_id IN (${people})`;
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
    await sql`
      INSERT INTO plans (code, audience, name_key, price_minor, currency, interval, seat_cap, trial_days, rank,
                         entitlements, member_entitlements, paddle_price_id)
      VALUES (${PAID}, 'org', ${"plan." + PAID}, 7900, 'USD', 'month', 500, 0, 10, '{}'::jsonb,
              (SELECT member_entitlements FROM plans WHERE code = 'org_b1_us_m'), ${PAID_PRICE})
      ON CONFLICT (code) DO UPDATE SET active = true, paddle_price_id = ${PAID_PRICE}`;
    for (const row of XTS_ROWS) {
      await sql`
        INSERT INTO plans (code, audience, name_key, price_minor, currency, interval, seat_cap, trial_days, rank,
                           entitlements, member_entitlements, active)
        VALUES (${row.code}, 'org', ${"plan." + row.code}, 1000, ${XTS}, ${row.interval}, ${row.cap}, ${row.trial}, 10,
                '{}'::jsonb, (SELECT member_entitlements FROM plans WHERE code = 'org_b1_us_m'), ${row.active})
        ON CONFLICT (code) DO UPDATE SET active = ${row.active}`;
    }
    app = await buildApp(loadConfig(baseEnv), {
      redis,
      paddleApi: paddle,
      nutrition: { visionProvider: vision, foodSearchProvider: { search: () => Promise.resolve([]) } },
    });
  }, HOOK_TIMEOUT_MS);

  afterAll(async () => {
    await cleanup();
    await sql`DELETE FROM plans WHERE code = ${PAID} OR currency = ${XTS}`;
    await app?.close();
    await releaseLock?.();
    await sql.end();
  }, HOOK_TIMEOUT_MS);

  // ---- the worst thing ---------------------------------------------------------------------------------------------

  it(
    "WORST THING: a business that pays during its trial gives its members 7 scans a day at once, though their allowance was read a moment before",
    async () => {
      const biz = await trialBusiness();
      const maya = await person("Maya");
      await join(biz.gymId, maya.id);
      // Maya reads her scans: the trial's 5, and the answer is kept for a minute.
      expect(await scansLeft(maya.cookies)).toEqual({ window: "trial", limit: GYM_TRIAL_SCANS, left: GYM_TRIAL_SCANS, gymName: biz.name, afterADay: 7 });
      for (let i = 0; i < GYM_TRIAL_SCANS; i++) expect((await scan(maya.cookies)).statusCode).toBe(200);
      expect((await scan(maya.cookies)).statusCode).toBe(429);

      // The owner pays during the trial, through Paddle's window and the console's sync, as the console does.
      const opened = await send("POST", `/v1/orgs/${biz.gymId}/billing/checkout`, biz.owner.cookies, { planCode: PAID }, { "idempotency-key": randomBytes(8).toString("hex") });
      expect(opened.statusCode, opened.body).toBe(200);
      const { checkoutId, transactionId } = opened.json<{ checkoutId: string; transactionId: string }>();
      paddle.pay(transactionId, "api", true, biz.owner.email);
      const synced = await send("POST", `/v1/orgs/${biz.gymId}/billing/checkouts/${checkoutId}/sync`, biz.owner.cookies, {});
      expect(synced.statusCode, synced.body).toBe(200);
      expect(synced.json<{ state: string }>().state).toBe("paid");

      // At once: her plan's number a day, counted afresh, and her next scan goes through.
      expect(await scansLeft(maya.cookies)).toEqual({ window: "day", limit: 7, left: 7 });
      expect((await scan(maya.cookies)).statusCode).toBe(200);
      expect(await scansLeft(maya.cookies)).toEqual({ window: "day", limit: 7, left: 6 });
    },
    TEST_TIMEOUT_MS,
  );

  // ---- the trial's 5 scans -----------------------------------------------------------------------------------------

  it(
    "a member of a business on its trial has 5 photo scans for the whole trial: the 6th is refused, naming the business, and a scan the scanner failed is given back",
    async () => {
      const biz = await trialBusiness();
      const leo = await person("Leo");
      await join(biz.gymId, leo.id);
      vision.fail = true;
      const failed = await scan(leo.cookies);
      vision.fail = false;
      expect(failed.statusCode, failed.body).toBe(503);
      expect((await scansLeft(leo.cookies)).left).toBe(GYM_TRIAL_SCANS);
      for (let i = 0; i < GYM_TRIAL_SCANS; i++) expect((await scan(leo.cookies)).statusCode).toBe(200);
      const refused = await scan(leo.cookies);
      expect(refused.statusCode).toBe(429);
      // The trial's whole: no "more tomorrow", the trial's end is when it stops counting.
      expect(refused.json()).toMatchObject({ error: "quota_exceeded", window: "trial", limit: GYM_TRIAL_SCANS, gymName: biz.name, resetsAt: biz.started.trialEndsAt });
      expect(await scansLeft(leo.cookies)).toEqual({ window: "trial", limit: GYM_TRIAL_SCANS, left: 0, gymName: biz.name, afterADay: 7 });
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "a member's own allowance names the trial by its kind, never by the business's or its subscription's id (review, L2)",
    async () => {
      const biz = await trialBusiness();
      const ravi = await person("Ravi");
      await join(biz.gymId, ravi.id);
      const res = await send("GET", "/v1/entitlements/me", ravi.cookies);
      expect(res.statusCode, res.body).toBe(200);
      expect(entitlementsMeReplySchema.parse(res.json()).entitlements.meal_scan).toEqual({ window: "trial", limit: GYM_TRIAL_SCANS });
      const sub = (await sql<{ id: string }[]>`SELECT id FROM subscriptions WHERE owner_type = 'gym' AND owner_id = ${biz.gymId}`)[0]?.id ?? "";
      expect(sub).not.toBe("");
      expect(res.body).not.toContain(sub);
      expect(res.body).not.toContain(biz.gymId);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "a member with KWAZO Pro of their own keeps 15 a day in a business on its trial, and the Join screen says what Pro still adds",
    async () => {
      const biz = await trialBusiness();
      const ana = await person("Ana");
      await sql`INSERT INTO subscriptions (owner_type, owner_id, plan_id, status, provider) SELECT 'user', ${ana.id}, id, 'active', 'pilot' FROM plans WHERE code = 'pro_us_m'`;
      const plans = await yourPlansAt(sql, ana.id, [biz.gymId]);
      expect(plans.get(biz.gymId)?.extras).toContainEqual({ feature: "meal_scan", own: { window: "day", limit: 15 }, gym: { window: "trial", limit: GYM_TRIAL_SCANS } });
      await join(biz.gymId, ana.id);
      expect(await scansLeft(ana.cookies)).toEqual({ window: "day", limit: 15, left: 15 });
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "a business's plan keeps its number a day: paying, a hand-sold pilot, a trial begun before 2026-12-16 and a trial paid through Paddle",
    async () => {
      const owner = await person("Plans");
      const cases = [
        { status: "active", provider: "pilot", scans: null, ends: null },
        { status: "trialing", provider: "pilot", scans: GYM_TRIAL_SCANS, ends: new Date(Date.now() + DAY_MS) },
        { status: "trialing", provider: "none", scans: null, ends: new Date(Date.now() + DAY_MS) },
        { status: "trialing", provider: "paddle", scans: GYM_TRIAL_SCANS, ends: new Date(Date.now() + DAY_MS) },
      ] as const;
      for (const c of cases) {
        const rows = await sql<{ id: string }[]>`INSERT INTO gyms (slug, name, owner_user_id) VALUES (${`${PREFIX}g-${String(seq++)}`}, 'Zqx Gym', ${owner.id}) RETURNING id`;
        const gymId = rows[0]?.id ?? "";
        await sql`
          INSERT INTO subscriptions (owner_type, owner_id, plan_id, status, provider, trial_ends_at, trial_member_scans)
          SELECT 'gym', ${gymId}, id, ${c.status}, ${c.provider}, ${c.ends}, ${c.scans} FROM plans WHERE code = 'org_b1_us_m'`;
        const member = await person("Kept");
        await join(gymId, member.id);
        expect(await scansLeft(member.cookies), JSON.stringify(c)).toEqual({ window: "day", limit: 7, left: 7 });
      }
    },
    TEST_TIMEOUT_MS,
  );

  // ---- the trial's size --------------------------------------------------------------------------------------------

  it.each([
    { country: "US", code: "org_b5_us_m", seatCap: 2000, afterADay: 7 },
    // India's own list stops at 1,000 members, with 3 photo scans a day (Kd, 2026-12-09; 4b-i).
    { country: "IN", code: "org_s1000_in_m", seatCap: 1000, afterADay: 3 },
  ])(
    "a business in $country trials for 15 days on the biggest size of its own list, $seatCap members, and is told so",
    async ({ country, code, seatCap, afterADay }) => {
      const before = Date.now();
      const biz = await trialBusiness(country);
      const after = Date.now();
      expect(biz.started.seatCap).toBe(seatCap);
      const ends = Date.parse(biz.started.trialEndsAt ?? "");
      expect(ends).toBeGreaterThanOrEqual(before + GYM_TRIAL_DAYS * DAY_MS - 60_000);
      expect(ends).toBeLessThanOrEqual(after + GYM_TRIAL_DAYS * DAY_MS + 60_000);
      expect(GYM_TRIAL_DAYS).toBe(15);
      const rows = await sql<{ code: string; trial_seat_cap: number; trial_member_scans: number }[]>`
        SELECT p.code, s.trial_seat_cap, s.trial_member_scans FROM subscriptions s JOIN plans p ON p.id = s.plan_id
        WHERE s.owner_type = 'gym' AND s.owner_id = ${biz.gymId} AND s.status = 'trialing'`;
      expect(rows.map((r) => ({ ...r }))).toEqual([{ code, trial_seat_cap: seatCap, trial_member_scans: 5 }]);
      // Its members are told the trial's 5, then the list's own number a day once its plan starts.
      const member = await person("Told");
      await join(biz.gymId, member.id);
      expect(await scansLeft(member.cookies)).toEqual({ window: "trial", limit: GYM_TRIAL_SCANS, left: GYM_TRIAL_SCANS, gymName: biz.name, afterADay });
      // The console's trial prompt reads the same size, to whoever can pay; a trainer is told nothing of it.
      const sizeFor = async (cookies: Cookies) =>
        (await send("GET", "/v1/orgs/mine", cookies)).json<{ orgs: { id: string; trialMembers: number | null }[] }>().orgs.find((o) => o.id === biz.gymId)?.trialMembers;
      expect(await sizeFor(biz.owner.cookies)).toBe(seatCap);
      const trainer = await person("Trainer");
      await sql`INSERT INTO gym_staff (gym_id, user_id, role) VALUES (${biz.gymId}, ${trainer.id}, 'trainer')`;
      expect(await sizeFor(trainer.cookies)).toBeNull();
    },
    TEST_TIMEOUT_MS,
  );

  it.each([
    { from: "US", to: "IN", code: "org_s1000_in_m", seatCap: 1000, afterADay: 3 },
    { from: "IN", to: "US", code: "org_b5_us_m", seatCap: 2000, afterADay: 7 },
    // Dollars to dollars: the same list, and nothing about the trial moves.
    { from: "US", to: "GB", code: "org_b5_us_m", seatCap: 2000, afterADay: 7 },
  ])(
    "4c: a business that moves from $from to $to on its free trial trials on that country's list: $seatCap members, and its members are told $afterADay a day",
    async ({ from, to, code, seatCap, afterADay }) => {
      const biz = await trialBusiness(from);
      const member = await person("Moved");
      await join(biz.gymId, member.id);
      expect((await scan(member.cookies)).statusCode).toBe(200);
      const moved = await send("PATCH", `/v1/orgs/${biz.gymId}`, biz.owner.cookies, { country: to });
      expect(moved.statusCode, moved.body).toBe(200);
      const rows = await sql<{ code: string; trial_seat_cap: number; trial_member_scans: number; trial_ends_at: Date }[]>`
        SELECT p.code, s.trial_seat_cap, s.trial_member_scans, s.trial_ends_at FROM subscriptions s JOIN plans p ON p.id = s.plan_id
        WHERE s.owner_type = 'gym' AND s.owner_id = ${biz.gymId}`;
      expect(rows.map((r) => ({ ...r, trial_ends_at: r.trial_ends_at.toISOString() }))).toEqual([
        { code, trial_seat_cap: seatCap, trial_member_scans: GYM_TRIAL_SCANS, trial_ends_at: biz.started.trialEndsAt },
      ]);
      // The scan already made is still counted: the trial is the same one.
      expect(await scansLeft(member.cookies)).toEqual({ window: "trial", limit: GYM_TRIAL_SCANS, left: GYM_TRIAL_SCANS - 1, gymName: biz.name, afterADay });
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "4c: paying clears what each member's allowance was kept as, a hundred at a time, and stops at once where Redis does not answer",
    async () => {
      const biz = await trialBusiness();
      await sql`
        WITH u AS (INSERT INTO users (email, display_name) SELECT ${PREFIX} || 'bust-' || n || '@example.com', 'Bust' FROM generate_series(1, 250) n RETURNING id)
        INSERT INTO gym_members (gym_id, user_id) SELECT ${biz.gymId}, id FROM u`;
      const run = async (up: boolean) => {
        const seen = { cleared: 0, now: 0, most: 0 };
        const counting: RedisLike = {
          ...createMemoryRedis(),
          setex: async () => {
            seen.now += 1;
            seen.most = Math.max(seen.most, seen.now);
            await new Promise((r) => setTimeout(r, 5));
            seen.now -= 1;
            return up;
          },
          del: () => {
            seen.cleared += 1;
            return Promise.resolve();
          },
        };
        await bustGymMembers({ sql, redis: counting }, biz.gymId);
        return seen;
      };
      expect(await run(true)).toEqual({ cleared: 250, now: 0, most: BUST_AT_ONCE });
      expect(await run(false)).toEqual({ cleared: BUST_AT_ONCE, now: 0, most: BUST_AT_ONCE });
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "the trial lets in up to the biggest size its list sells with a trial and a limit, and refuses the next one",
    async () => {
      const owner = await person("Small");
      const made = await send("POST", "/v1/orgs", owner.cookies, { ...AGREED_TERMS, trainsHere: false, name: `Tiny Studio ${String(seq++)}`, city: "Austin", country: "US", timezone: "America/Chicago" });
      const gymId = made.json<{ org: { id: string } }>().org.id;
      await sql`UPDATE gyms SET currency_display = ${XTS} WHERE id = ${gymId}`;
      await confirmOwnerOf(sql, gymId);
      const started = await send("POST", `/v1/orgs/${gymId}/trial`, owner.cookies, {});
      expect(started.statusCode, started.body).toBe(200);
      // The 5 row: not the 3 below it, the size with no limit, the one with no trial, the one switched off or the yearly one.
      const on = await sql<{ code: string }[]>`
        SELECT p.code FROM subscriptions s JOIN plans p ON p.id = s.plan_id WHERE s.owner_type = 'gym' AND s.owner_id = ${gymId}`;
      expect(on.map((r) => r.code)).toEqual(["zz_freetrial_x5"]);
      const outcomes: string[] = [];
      for (let i = 0; i < 6; i++) {
        const p = await person(`Joiner${String(i)}`);
        outcomes.push(
          await sql.begin(async (tx) => {
            const org = await lockOrg(tx, gymId);
            if (org === null) throw new Error("no gym");
            return (await claimSeatByInvitation(tx, { org, userId: p.id, entryId: null, at: new Date() })).kind;
          }),
        );
      }
      expect(outcomes).toEqual(["joined", "joined", "joined", "joined", "joined", "seat_cap"]);
    },
    TEST_TIMEOUT_MS,
  );
});
