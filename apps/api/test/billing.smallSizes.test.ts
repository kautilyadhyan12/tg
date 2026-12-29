// The two smaller dollar sizes (ROADMAP Stage 3 4a-ii; Kd, rulings/2026-12-09-business-prices-plan.md): up to 50
// members $39 and up to 100 $59, beside up to 200 $79 and the bigger ones. Driven through the REAL seeded rows, never
// hand-made ones, against real Postgres with a fake Paddle. DATABASE_URL-gated.
//
// THE WORST THING THIS JOB COULD DO: put a business on a size too small for its members — its 51st member shut out of
// the app, or 80 people on a $39 plan. The first tests are that, through the routes an owner presses; the table after
// them walks every edge (0, 50, 51, 100, 101, 200, 201 members) through each door a size is chosen by.
//
// A test here never leaves a Paddle price on a real row. The three sizes the edges are walked against are given a
// made-up one for this suite's run where they have none (a database the price tool has not run on, as GitHub's), and it
// is taken off at the end; the scenarios that need a price on every size (a size change, the smallest size that fits)
// run inside a transaction that gives the rows one and is rolled back.
import { randomBytes } from "node:crypto";
import postgres, { type Sql, type TransactionSql } from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { applySnapshot, beginCheckout, claimPendingPlan, sizeTarget, smallestFittingPlan } from "../src/modules/billing/repo.js";
import { claimSeatByInvitation, gymSeatCap, lockOrg, trialPlanFor } from "../src/modules/orgs/repo.js";
import { AGREED_TERMS } from "./agreedTerms.js";
import { BILLING_LOCK_WAIT_MS, holdBillingSuiteLock } from "./billingSuiteLock.js";
import { confirmOwnerOf } from "./confirmOwner.js";
import { FakePaddle } from "./fakePaddle.js";

const url = process.env["DATABASE_URL"];
const d = describe.skipIf(url === undefined || url === "");

const PASSWORD = "a-Perfectly-fine-pw-1"; // dummy fixture, gitleaks:allow
const WEBHOOK_SECRET = ["pdl", "ntfset", "01" + "s".repeat(24), "TestSecretForSmallSizes"].join("_");
/** Fakes in Paddle's shapes, built at run time so no key-shaped text is in the repository. */
const fakePaddleKey = ["pdl", "sdbx", "apikey", "01" + "s".repeat(24), "AbCdEfGhIjKlMnOpQrStUv", "Xyz"].join("_");

const baseEnv = {
  NODE_ENV: "test",
  DATABASE_URL: url ?? "",
  WEB_ORIGIN: "http://localhost:5173",
  JWT_SECRET: "smallsizes-test-secret-0123456789", // dummy test value, gitleaks:allow
  LOG_LEVEL: "error",
  PADDLE_ENV: "sandbox",
  PADDLE_API_KEY: fakePaddleKey,
  PADDLE_CLIENT_TOKEN: ["test", "1".repeat(27)].join("_"),
  PADDLE_WEBHOOK_SECRET: WEBHOOK_SECRET,
};

const TEST_TIMEOUT_MS = 120_000;
const HOOK_TIMEOUT_MS = 60_000;

/** The dollar list as Kd priced it, smallest first (RULINGS 2026-09-22; rulings/2026-12-09-business-prices-plan.md). */
const DOLLAR_SIZES = [
  { code: "org_s50_us_m", seatCap: 50 },
  { code: "org_s100_us_m", seatCap: 100 },
  { code: "org_b1_us_m", seatCap: 200 },
  { code: "org_b2_us_m", seatCap: 500 },
  { code: "org_b3_us_m", seatCap: 1000 },
  { code: "org_b4_us_m", seatCap: 1500 },
  { code: "org_b5_us_m", seatCap: 2000 },
] as const;
const DOLLAR_CODES: string[] = DOLLAR_SIZES.map((s) => s.code);
const isDollarSize = (code: string) => DOLLAR_CODES.includes(code);
/** The sizes the edges are walked against: the two new ones and the one they sit under. */
const EDGE_SIZES = DOLLAR_SIZES.slice(0, 3);
const EDGES = [0, 50, 51, 100, 101, 200, 201] as const;

/** The smallest size of the dollar list that holds `members`, as Kd's list reads. */
const smallestHolding = (members: number) => DOLLAR_SIZES.find((s) => s.seatCap >= members)?.code ?? null;

type Cookies = Record<string, string>;
class Rollback extends Error {}

d("the two smaller dollar sizes, on the real price list (real Postgres, fake Paddle)", () => {
  const sql = postgres(url ?? "", { prepare: false, max: 5 });
  /** The fake Paddle's catalogue: each edge size's price, at the row's own amount, filled in before the first test. */
  const prices: Record<string, { amount: string; currency: string }> = {};
  const paddle = new FakePaddle(prices);
  // A window paid with the email it is filled in with: the business's owner's.
  paddle.payerEmailFor = async (gymId) =>
    (await sql<{ email: string }[]>`SELECT u.email FROM gyms g JOIN users u ON u.id = g.owner_user_id WHERE g.id = ${gymId}`)[0]?.email ?? null;
  /** A made-up Paddle price for a real row that has none, for this run only: recognisable, so a run cut off is undone by
   *  the next one. */
  const MADE_UP = "pri_zzsmallsize";
  const madeUpPrice = (seatCap: number) => `${MADE_UP}${String(seatCap).padStart(15, "0")}`;
  let app: Awaited<ReturnType<typeof buildApp>> | undefined;
  const api = () => {
    if (app === undefined) throw new Error("beforeAll did not build the app");
    return app;
  };

  let ip = 0;
  const nextIp = () => `10.42.${String(Math.floor(ip / 250))}.${String((ip++ % 250) + 1)}`;
  const send = (method: "GET" | "POST", path: string, cookies: Cookies, payload?: unknown, headers: Record<string, string> = {}) =>
    api().inject({
      method,
      url: path,
      remoteAddress: nextIp(),
      cookies,
      headers: payload === undefined ? headers : { "content-type": "application/json", ...headers },
      ...(payload === undefined ? {} : { payload: JSON.stringify(payload) }),
    });

  const mine = sql`SELECT id FROM gyms WHERE owner_user_id IN (SELECT id FROM users WHERE email LIKE 'smallsize-t-%@example.com')`;
  const cleanup = async () => {
    await sql`DELETE FROM billing_refunds WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM billing_checkouts WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM billing_plan_changes WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM subscriptions WHERE owner_type = 'gym' AND owner_id IN (${mine})`;
    await sql`DELETE FROM gym_join_applications WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM gym_members WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM gym_staff WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM audit_log WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM gyms WHERE id IN (${mine})`;
    await sql`DELETE FROM users WHERE email LIKE 'smallsize-t-%@example.com'`;
    await sql`DELETE FROM users WHERE display_name LIKE 'smallsize-m-%'`;
  };

  // Another billing suite's worker sweeps every gym's plans: the suites take turns (billingSuiteLock.ts).
  let releaseLock: (() => Promise<void>) | null = null;
  beforeAll(async () => {
    releaseLock = await holdBillingSuiteLock(sql);
  }, BILLING_LOCK_WAIT_MS);

  beforeAll(async () => {
    await cleanup();
    await sql`UPDATE plans SET paddle_price_id = NULL WHERE paddle_price_id LIKE ${MADE_UP + "%"}`;
    for (const size of EDGE_SIZES) {
      await sql`UPDATE plans SET paddle_price_id = ${madeUpPrice(size.seatCap)} WHERE code = ${size.code} AND paddle_price_id IS NULL`;
      const row = (await sql<{ id: string; minor: number }[]>`SELECT paddle_price_id AS id, price_minor AS minor FROM plans WHERE code = ${size.code}`)[0];
      if (row === undefined) throw new Error(`${size.code} is not seeded`);
      prices[row.id] = { amount: String(row.minor), currency: "USD" };
    }
    app = await buildApp(loadConfig(baseEnv), { paddleApi: paddle });
  }, HOOK_TIMEOUT_MS);

  afterAll(async () => {
    await sql`UPDATE plans SET paddle_price_id = NULL WHERE paddle_price_id LIKE ${MADE_UP + "%"}`;
    await cleanup();
    await app?.close();
    await releaseLock?.();
    await sql.end();
  }, HOOK_TIMEOUT_MS);

  let seq = 0;
  const owner = async (country = "US"): Promise<{ userId: string; cookies: Cookies; gymId: string }> => {
    const email = `smallsize-t-${String(seq++)}-${String(Date.now() % 100000)}@example.com`;
    const reg = await send("POST", "/v1/auth/register", {}, { email, password: PASSWORD, displayName: "Small Sizes" });
    expect(reg.statusCode, reg.body).toBe(201);
    const login = await send("POST", "/v1/auth/login", {}, { email, password: PASSWORD });
    expect(login.statusCode, login.body).toBe(200);
    const cookies = Object.fromEntries(login.cookies.map((c) => [c.name, c.value]));
    const made = await send("POST", "/v1/orgs", cookies, { ...AGREED_TERMS, trainsHere: false, name: `Small Studio ${String(seq++)}`, city: "Austin", country, timezone: "America/Chicago" });
    expect(made.statusCode, made.body).toBe(201);
    return { userId: reg.json<{ userId: string }>().userId, cookies, gymId: made.json<{ org: { id: string } }>().org.id };
  };

  /** `n` more members on the business, each a person of their own. */
  const addMembers = async (db: Sql | TransactionSql, gymId: string, n: number) => {
    if (n <= 0) return;
    await db`
      WITH u AS (INSERT INTO users (display_name) SELECT 'smallsize-m-' || n FROM generate_series(1, ${n}) n RETURNING id)
      INSERT INTO gym_members (gym_id, user_id) SELECT ${gymId}, id FROM u`;
  };
  const membersOf = async (gymId: string) =>
    (await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM gym_members WHERE gym_id = ${gymId} AND removed_at IS NULL`)[0]?.n ?? -1;

  /** Run `fn` with every dollar size given a Paddle price and the other suites' made-up sizes switched off, then undo
   *  all of it, whatever `fn` wrote. */
  const rolledBack = async <T,>(fn: (tx: TransactionSql) => Promise<T>): Promise<T> => {
    const out: { value: T }[] = [];
    try {
      await sql.begin(async (tx) => {
        await tx`
          UPDATE plans SET paddle_price_id = coalesce(paddle_price_id, 'pri_' || substr(md5(code), 1, 26))
          WHERE code IN ${tx(DOLLAR_CODES)}`;
        await tx`UPDATE plans SET active = false WHERE audience = 'org' AND currency = 'USD' AND code NOT IN ${tx(DOLLAR_CODES)} AND active`;
        out.push({ value: await fn(tx) });
        throw new Rollback();
      });
    } catch (e) {
      if (!(e instanceof Rollback)) throw e;
    }
    const first = out[0];
    if (first === undefined) throw new Error("the rolled-back step returned nothing");
    return first.value;
  };
  /** A paid plan placed on the business inside `tx`: through Paddle, on the size `code`. */
  const placePlan = async (tx: TransactionSql, gymId: string, code: string, status: "trialing" | "active") => {
    await tx`
      INSERT INTO subscriptions (owner_type, owner_id, plan_id, status, provider, provider_ref, current_period_end, trial_ends_at)
      SELECT 'gym', ${gymId}, id, ${status}, 'paddle', ${"sub_" + randomBytes(13).toString("hex")}, now() + interval '27 days',
             CASE WHEN ${status} = 'trialing' THEN now() + interval '12 days' END
      FROM plans WHERE code = ${code}`;
  };

  // ---- the worst thing ---------------------------------------------------------------------------------------------

  it(
    "WORST THING: a business of 51 on its free trial is refused the $39 size with the reason, and may take $59; at 50 it may take $39",
    async () => {
      const biz = await owner();
      await confirmOwnerOf(sql, biz.gymId);
      const trial = await send("POST", `/v1/orgs/${biz.gymId}/trial`, biz.cookies, {});
      expect(trial.statusCode, trial.body).toBe(200);
      await addMembers(sql, biz.gymId, 51);
      expect(await membersOf(biz.gymId)).toBe(51);

      const subscribe = (planCode: string) =>
        send("POST", `/v1/orgs/${biz.gymId}/billing/checkout`, biz.cookies, { planCode }, { "idempotency-key": randomBytes(8).toString("hex") });
      const windowsBefore = paddle.created;
      const refused = await subscribe("org_s50_us_m");
      expect(refused.statusCode, refused.body).toBe(409);
      expect(refused.json()).toMatchObject({ error: "plan_too_small", message: "You have 51 members, more than this plan's 50. Choose a bigger plan." });
      // Refused before anything was written or asked of Paddle.
      expect(await sql`SELECT 1 FROM billing_checkouts WHERE gym_id = ${biz.gymId}`).toHaveLength(0);
      expect(paddle.created).toBe(windowsBefore);
      // $59 holds them: Paddle's window opens for it, its checkout on the $59 size.
      const checkoutsOn = async () =>
        (await sql<{ code: string }[]>`
          SELECT p.code FROM billing_checkouts c JOIN plans p ON p.id = c.plan_id
          WHERE c.gym_id = ${biz.gymId} AND c.state IN ('creating','open') ORDER BY c.created_at`).map((r) => r.code);
      const bigger = await subscribe("org_s100_us_m");
      expect(bigger.statusCode, bigger.body).toBe(200);
      expect(await checkoutsOn()).toEqual(["org_s100_us_m"]);

      // The owner's list says the same before anybody presses.
      const list = (await send("GET", `/v1/orgs/${biz.gymId}/plans`, biz.cookies)).json<{ plans: { code: string; seatCap: number; priceLabel: string; fits: boolean }[] }>();
      // Only the real sizes: the made-up ones of suites running beside this one are on the same list.
      expect(list.plans.filter((p) => isDollarSize(p.code)).slice(0, 3).map((p) => [p.code, p.seatCap, p.priceLabel, p.fits])).toEqual([
        ["org_s50_us_m", 50, "$39", false],
        ["org_s100_us_m", 100, "$59", true],
        ["org_b1_us_m", 200, "$79", true],
      ]);

      // One member leaves: 50 fit the $39 size.
      await sql`UPDATE gym_members SET removed_at = now() WHERE id = (SELECT id FROM gym_members WHERE gym_id = ${biz.gymId} AND removed_at IS NULL LIMIT 1)`;
      const fits = await subscribe("org_s50_us_m");
      expect(fits.statusCode, fits.body).toBe(200);
      expect(await checkoutsOn()).toEqual(["org_s50_us_m"]);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "WORST THING: a business paying in its trial with 51 members is refused a change to the $39 size, with the number to remove",
    async () => {
      const biz = await owner();
      await addMembers(sql, biz.gymId, 51);
      await sql.begin((tx) => placePlan(tx, biz.gymId, "org_b5_us_m", "trialing"));
      const preview = await send("POST", `/v1/orgs/${biz.gymId}/billing/size/preview`, biz.cookies, { planCode: "org_s50_us_m" });
      expect(preview.statusCode, preview.body).toBe(409);
      expect(preview.json()).toMatchObject({
        error: "too_many_members",
        message: "You have 51 members, and that size is for up to 50. Remove 1 first, or keep your size.",
      });
      const press = await send("POST", `/v1/orgs/${biz.gymId}/billing/size`, biz.cookies, { planCode: "org_s50_us_m" }, { "idempotency-key": randomBytes(8).toString("hex") });
      expect(press.statusCode, press.body).toBe(409);
      expect(press.json<{ error: string }>().error).toBe("too_many_members");
      // Its plan and its limit are untouched: still 2,000.
      const on = await sql<{ code: string; pending: string | null }[]>`
        SELECT p.code, s.pending_plan_id AS pending FROM subscriptions s JOIN plans p ON p.id = s.plan_id
        WHERE s.owner_type = 'gym' AND s.owner_id = ${biz.gymId}`;
      expect(on.map((r) => ({ ...r }))).toEqual([{ code: "org_b5_us_m", pending: null }]);
      expect(paddle.changeCalls).toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "WORST THING: on the $39 size, the 50th member joins and the 51st is refused; a smaller size due with 51 moves to $59, never $39",
    async () => {
      const biz = await owner();
      await addMembers(sql, biz.gymId, 49);
      const joins = await rolledBack(async (tx) => {
        await placePlan(tx, biz.gymId, "org_s50_us_m", "active");
        const kinds: string[] = [];
        for (const name of ["fiftieth", "fifty-first"]) {
          const person = (await tx<{ id: string }[]>`INSERT INTO users (display_name) VALUES (${"smallsize-m-" + name}) RETURNING id`)[0];
          const org = await lockOrg(tx, biz.gymId);
          if (person === undefined || org === null) throw new Error("no person or no business");
          kinds.push((await claimSeatByInvitation(tx, { org, userId: person.id, entryId: null, at: new Date() })).kind);
        }
        return kinds;
      });
      expect(joins).toEqual(["joined", "seat_cap"]);

      // Paying $79, with $39 asked for from the next bill; by the bill, 51 people. The worker's own decide step makes the
      // smallest size that holds them, at its Paddle price, and that size holds for joins from then.
      await addMembers(sql, biz.gymId, 2);
      expect(await membersOf(biz.gymId)).toBe(51);
      const plan = (await sql<{ id: string }[]>`
        INSERT INTO subscriptions (owner_type, owner_id, plan_id, status, provider, provider_ref, current_period_end, pending_plan_id, pending_from)
        SELECT 'gym', ${biz.gymId}, b.id, 'active', 'paddle', ${"sub_" + randomBytes(13).toString("hex")}, now() + interval '1 hour', s.id, now() + interval '1 hour'
        FROM plans b, plans s WHERE b.code = 'org_b1_us_m' AND s.code = 'org_s50_us_m'
        RETURNING id`)[0];
      if (plan === undefined) throw new Error("no plan placed");
      const decided = await claimPendingPlan(sql, { gymId: biz.gymId, subscriptionRowId: plan.id, now: new Date(), bucket: 1 });
      const s100 = (await sql<{ id: string }[]>`SELECT paddle_price_id AS id FROM plans WHERE code = 'org_s100_us_m'`)[0]?.id;
      expect(decided).toMatchObject({ kind: "claimed", claim: { planCode: "org_s100_us_m", priceId: s100, fitted: { askedSeatCap: 50, members: 51 } } });
      expect(await gymSeatCap(sql, biz.gymId)).toBe(100);
    },
    TEST_TIMEOUT_MS,
  );

  /** Every plan the business has had, oldest first, with why it ended. */
  const plansOf = async (gymId: string) =>
    (
      await sql<{ code: string; status: string; provider: string; reason: string | null }[]>`
        SELECT p.code, s.status, s.provider, s.cancel_reason AS reason FROM subscriptions s JOIN plans p ON p.id = s.plan_id
        WHERE s.owner_type = 'gym' AND s.owner_id = ${gymId} ORDER BY s.created_at`
    ).map((r) => ({ ...r }));
  /** One more person joins through the door an invitation uses. */
  const joinThroughDoor = async (gymId: string) =>
    await sql.begin(async (tx) => {
      const person = (await tx<{ id: string }[]>`INSERT INTO users (display_name) VALUES ('smallsize-m-joiner') RETURNING id`)[0];
      const org = await lockOrg(tx, gymId);
      if (person === undefined || org === null) throw new Error("no person or no business");
      return (await claimSeatByInvitation(tx, { org, userId: person.id, entryId: null, at: new Date() })).kind;
    });
  const startTrialWith = async (members: number, country = "US") => {
    const biz = await owner(country);
    await confirmOwnerOf(sql, biz.gymId);
    const trial = await send("POST", `/v1/orgs/${biz.gymId}/trial`, biz.cookies, {});
    expect(trial.statusCode, trial.body).toBe(200);
    await addMembers(sql, biz.gymId, members);
    return biz;
  };
  const openWindow = async (biz: { gymId: string; cookies: Cookies }, planCode: string) => {
    const res = await send("POST", `/v1/orgs/${biz.gymId}/billing/checkout`, biz.cookies, { planCode }, { "idempotency-key": randomBytes(8).toString("hex") });
    expect(res.statusCode, res.body).toBe(200);
    return res.json<{ checkoutId: string; transactionId: string }>();
  };
  const syncOf = (biz: { gymId: string; cookies: Cookies }, checkoutId: string) =>
    send("POST", `/v1/orgs/${biz.gymId}/billing/checkouts/${checkoutId}/sync`, biz.cookies, {});

  it(
    "WORST THING (second review): people who join while Paddle's window is open are counted when the payment lands: 80 on $39 is refunded and the free trial goes on",
    async () => {
      const biz = await startTrialWith(50);
      const { checkoutId, transactionId } = await openWindow(biz, "org_s50_us_m");
      // 30 people join through the door while the window is open, as the trial's 2,000 lets them.
      for (let i = 0; i < 30; i++) expect(await joinThroughDoor(biz.gymId), `join ${String(i + 1)}`).toBe("joined");
      expect(await membersOf(biz.gymId)).toBe(80);

      const subId = paddle.pay(transactionId);
      const synced = await syncOf(biz, checkoutId);
      expect(synced.statusCode, synced.body).toBe(200);
      expect(synced.json()).toEqual({ state: "too_many_members", members: 80, seatCap: 50, charged: true });
      // Nothing placed: the free trial of 2,000 goes on; the payment is cancelled at Paddle and its refund written down.
      expect(await plansOf(biz.gymId)).toEqual([
        { code: "org_b5_us_m", status: "trialing", provider: "none", reason: null },
        { code: "org_s50_us_m", status: "expired", provider: "paddle", reason: "too_many_members" },
      ]);
      expect(await gymSeatCap(sql, biz.gymId)).toBe(2000);
      expect(paddle.cancelledSubs).toContain(subId);
      const refunds = async () =>
        (await sql<{ ref: string; reason: string }[]>`SELECT transaction_ref AS ref, reason FROM billing_refunds WHERE gym_id = ${biz.gymId}`).map((r) => ({ ...r }));
      expect(await refunds()).toEqual([{ ref: transactionId, reason: "duplicate" }]);

      // Told again (the console's next ask, or Paddle's own message): the same answer, and nothing more written.
      const again = await syncOf(biz, checkoutId);
      expect(again.json()).toEqual({ state: "too_many_members", members: 80, seatCap: 50, charged: true });
      expect(await plansOf(biz.gymId)).toHaveLength(2);
      expect(await refunds()).toHaveLength(1);

      // The size that holds them is still there to pay for.
      await openWindow(biz, "org_s100_us_m");
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "a payment that lands with exactly the members its size holds is placed: 50 on $39, the free trial ended",
    async () => {
      const biz = await startTrialWith(50);
      const { checkoutId, transactionId } = await openWindow(biz, "org_s50_us_m");
      paddle.pay(transactionId);
      const synced = await syncOf(biz, checkoutId);
      expect(synced.json<{ state: string; subscription?: { seatCap: number } }>()).toMatchObject({ state: "paid", subscription: { seatCap: 50 } });
      expect(await plansOf(biz.gymId)).toEqual([
        { code: "org_b5_us_m", status: "expired", provider: "none", reason: "subscribed" },
        { code: "org_s50_us_m", status: "active", provider: "paddle", reason: null },
      ]);
      expect(await joinThroughDoor(biz.gymId)).toBe("seat_cap");
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "WORST THING (second review), through Razorpay too: a rupee payment that lands with more members than its size is set aside, each time it is told",
    async () => {
      // India's smallest size (4b-i), ₹799 for up to 50.
      const biz = await startTrialWith(51, "IN");
      const plan = (await sql<{ id: string }[]>`SELECT id FROM plans WHERE code = 'org_s50_in_m'`)[0];
      if (plan === undefined) throw new Error("org_s50_in_m is not seeded");
      const ref = `sub_${randomBytes(7).toString("hex")}`;
      const checkout = (await sql<{ id: string }[]>`
        INSERT INTO billing_checkouts (gym_id, plan_id, created_by, idempotency_key, provider, state, provider_ref)
        VALUES (${biz.gymId}, ${plan.id}, ${biz.userId}, ${randomBytes(8).toString("hex")}, 'razorpay', 'open', ${ref})
        RETURNING id`)[0];
      if (checkout === undefined) throw new Error("no checkout");
      const told = (updatedAt: Date) =>
        applySnapshot(sql, {
          gymId: biz.gymId,
          provider: "razorpay",
          subscriptionId: ref,
          customerId: null,
          snapshot: { status: "active", updatedAt, planId: plan.id, currentPeriodEnd: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000), cancelAtPeriodEnd: false },
          checkoutId: checkout.id,
          now: new Date(),
          sandbox: true,
        });
      const first = await told(new Date());
      expect(first).toMatchObject({ decision: { kind: "duplicate" }, duplicate: true, overSize: { members: 51, seatCap: 50 }, endedFreeTrial: false });
      const second = await told(new Date(Date.now() + 1000));
      expect(second).toMatchObject({ duplicate: true, overSize: null });
      expect(await plansOf(biz.gymId)).toEqual([
        { code: "org_s1000_in_m", status: "trialing", provider: "none", reason: null },
        { code: "org_s50_in_m", status: "expired", provider: "razorpay", reason: "too_many_members" },
      ]);
      // A second plan set aside before is never opened again either, once the members would fit it.
      await sql`UPDATE subscriptions SET cancel_reason = 'duplicate' WHERE provider = 'razorpay' AND provider_ref = ${ref}`;
      await sql`UPDATE gym_members SET removed_at = now() WHERE gym_id = ${biz.gymId} AND removed_at IS NULL AND id IN (SELECT id FROM gym_members WHERE gym_id = ${biz.gymId} LIMIT 1)`;
      expect(await membersOf(biz.gymId)).toBe(50);
      const third = await told(new Date(Date.now() + 2000));
      expect(third).toMatchObject({ decision: { kind: "ignore" }, duplicate: true });
      expect((await plansOf(biz.gymId)).map((p) => p.status)).toEqual(["trialing", "expired"]);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "a new business's free trial is still the biggest size, 2,000, with the two smaller sizes on the list",
    async () => {
      expect(await trialPlanFor(sql, "USD")).toMatchObject({ seatCap: 2000, priceMinor: 37900, trialDays: 15 });
      const biz = await owner();
      await confirmOwnerOf(sql, biz.gymId);
      const trial = await send("POST", `/v1/orgs/${biz.gymId}/trial`, biz.cookies, {});
      expect(trial.statusCode, trial.body).toBe(200);
      const on = await sql<{ code: string; trial_seat_cap: number }[]>`
        SELECT p.code, s.trial_seat_cap FROM subscriptions s JOIN plans p ON p.id = s.plan_id
        WHERE s.owner_type = 'gym' AND s.owner_id = ${biz.gymId}`;
      expect(on.map((r) => ({ ...r }))).toEqual([{ code: "org_b5_us_m", trial_seat_cap: 2000 }]);
    },
    TEST_TIMEOUT_MS,
  );

  // ---- every edge, through every door -------------------------------------------------------------------------------

  it(
    "TABLE: at 0, 50, 51, 100, 101, 200 and 201 members, each door holds a size to its own limit",
    async () => {
      const biz = await owner();
      let members = 0;
      for (const edge of EDGES) {
        await addMembers(sql, biz.gymId, edge - members);
        members = edge;
        expect(await membersOf(biz.gymId), `${String(edge)} members`).toBe(edge);

        // The list: which sizes hold them.
        const list = (await send("GET", `/v1/orgs/${biz.gymId}/plans`, biz.cookies)).json<{ plans: { code: string; fits: boolean }[] }>();
        expect(list.plans.filter((p) => isDollarSize(p.code)).map((p) => [p.code, p.fits]), `list at ${String(edge)}`).toEqual(DOLLAR_SIZES.map((s) => [s.code, edge <= s.seatCap]));

        for (const size of EDGE_SIZES) {
          const at = `${size.code} at ${String(edge)} members`;
          const fits = edge <= size.seatCap;

          // Subscribe, with no plan yet.
          const begun = await beginCheckout(sql, {
            gymId: biz.gymId,
            userId: biz.userId,
            planCode: size.code,
            idempotencyKey: randomBytes(8).toString("hex"),
            currency: "USD",
            provider: "paddle",
            now: new Date(),
            followLeadMs: 0,
          });
          if (fits) expect(begun.kind, at).toBe("created");
          else expect(begun, at).toEqual({ kind: "plan_too_small", seatCap: size.seatCap, seatsUsed: edge });

          // A smaller size in a paid trial, from the biggest: made at once, so the members must fit now.
          const inTrial = await rolledBack(async (tx) => {
            await placePlan(tx, biz.gymId, "org_b5_us_m", "trialing");
            return await sizeTarget(tx, { gymId: biz.gymId, planCode: size.code, now: new Date() });
          });
          if (fits) expect(inTrial, at).toMatchObject({ kind: "ok", target: { direction: "smaller", planCode: size.code, seatCap: size.seatCap } });
          else expect(inTrial, at).toEqual({ kind: "too_many_members", seatsUsed: edge, seatCap: size.seatCap });

          // On a paying plan the smaller size waits for the bill and is never refused at the press.
          const paying = await rolledBack(async (tx) => {
            await placePlan(tx, biz.gymId, "org_b5_us_m", "active");
            return await sizeTarget(tx, { gymId: biz.gymId, planCode: size.code, now: new Date() });
          });
          expect(paying, at).toMatchObject({ kind: "ok", target: { direction: "smaller", planCode: size.code } });

          // A bigger size from the smallest is never refused for the members.
          if (size.code !== "org_s50_us_m") {
            const bigger = await rolledBack(async (tx) => {
              await placePlan(tx, biz.gymId, "org_s50_us_m", "active");
              return await sizeTarget(tx, { gymId: biz.gymId, planCode: size.code, now: new Date() });
            });
            expect(bigger, at).toMatchObject({ kind: "ok", target: { direction: "bigger", planCode: size.code } });
          }

          // Joining at this size: the next person gets in only while there is room.
          const join = await rolledBack(async (tx) => {
            await placePlan(tx, biz.gymId, size.code, "active");
            const person = (await tx<{ id: string }[]>`INSERT INTO users (display_name) VALUES ('smallsize-m-joiner') RETURNING id`)[0];
            const org = await lockOrg(tx, biz.gymId);
            if (person === undefined || org === null) throw new Error("no person or no business");
            return (await claimSeatByInvitation(tx, { org, userId: person.id, entryId: null, at: new Date() })).kind;
          });
          expect(join, at).toBe(edge < size.seatCap ? "joined" : "seat_cap");
        }

        // When a smaller size falls due, the smallest size that holds everybody, from the biggest.
        const fallback = await rolledBack(async (tx) => {
          await placePlan(tx, biz.gymId, "org_b5_us_m", "active");
          return await smallestFittingPlan(tx, { gymId: biz.gymId, members: edge });
        });
        expect(fallback?.code ?? null, `smallest that fits ${String(edge)}`).toBe(smallestHolding(edge));
      }
      // Nothing above was left behind: no plan, and no made-up Paddle price on a real row.
      expect(await sql`SELECT 1 FROM subscriptions WHERE owner_type = 'gym' AND owner_id = ${biz.gymId}`).toHaveLength(0);
      const priced = await sql<{ code: string }[]>`SELECT code FROM plans WHERE paddle_price_id LIKE 'pri_' || substr(md5(code), 1, 26)`;
      expect(priced).toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );
});
