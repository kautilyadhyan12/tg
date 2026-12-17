// What the two extra passes over the price lists found in how a payment is read (ROADMAP Stage 3 4c): routes and the
// worker's own steps against REAL Postgres (DATABASE_URL-gated), with the stand-in Razorpay and Paddle.
//
// The worst thing here is money: a payment we said we would give back and forgot, an old bill paid that opens nothing, or
// one business's fault stopping every other business's payments. The finds about a new owner's next plan are in
// `billing.nextPlan.routes.test.ts` and its Razorpay twin, where a hand-over is made; the trial's in `orgs.freeTrial.test.ts`.
import { createHmac, randomBytes } from "node:crypto";
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { SET_ASIDE_REASONS } from "../src/modules/billing/cancelReasons.js";
import { processPaddleEvents, processRazorpayEvents } from "../src/modules/billing/events.js";
import { otherGymsOfCustomer } from "../src/modules/billing/repo.js";
import { applyRazorpaySubscription, type BillingDeps } from "../src/modules/billing/service.js";
import { keepPaddleEvent } from "../src/modules/webhooks/repo.js";
import { createMemoryRedis } from "../src/redis.js";
import { AGREED_TERMS } from "./agreedTerms.js";
import { BILLING_LOCK_WAIT_MS, holdBillingSuiteLock } from "./billingSuiteLock.js";
import { confirmOwnerOf } from "./confirmOwner.js";
import { FakePaddle } from "./fakePaddle.js";
import { FakeRazorpay } from "./fakeRazorpay.js";

const url = process.env["DATABASE_URL"];
const d = describe.skipIf(url === undefined || url === "");

const PASSWORD = "a-Perfectly-fine-pw-1"; // dummy fixture, gitleaks:allow
/** Fakes in the companies' own shapes, built at run time so no key-shaped text is in the repository. */
const KEY_ID = ["rzp", "test", "F".repeat(14)].join("_");
const WEBHOOK_SECRET = ["rzp", "webhook", "passes", "4c"].join("-");
const PADDLE_TOKEN = ["test", "4".repeat(27)].join("_");
const baseEnv = {
  NODE_ENV: "test",
  DATABASE_URL: url ?? "",
  WEB_ORIGIN: "http://localhost:5173",
  JWT_SECRET: "passes-4c-test-secret-0123456789ab", // dummy test value, gitleaks:allow
  LOG_LEVEL: "error",
  RAZORPAY_KEY_ID: KEY_ID,
  RAZORPAY_KEY_SECRET: "Q".repeat(24),
  RAZORPAY_WEBHOOK_SECRET: WEBHOOK_SECRET,
  PADDLE_ENV: "sandbox",
  PADDLE_API_KEY: ["pdl", "sdbx", "apikey", "01" + "p".repeat(24), "Passes4cPasses4cPasses", "Xyz"].join("_"),
  PADDLE_CLIENT_TOKEN: PADDLE_TOKEN,
};
const TEST_TIMEOUT_MS = 120_000;
const HOOK_TIMEOUT_MS = 60_000;
const DAY_MS = 24 * 60 * 60 * 1000;

const ONE = "zz_4c_in_one"; // rupees, up to 1 member
const MANY = "zz_4c_in_many"; // rupees, up to 5,000
const DOLLARS = "zz_4c_us"; // dollars, up to 200
const PRICE = "pri_" + "4c".repeat(13);
const FOREIGN = { international: true, card: { international: true } };

type Cookies = Record<string, string>;

d("the two extra passes over the price lists (real Postgres, stand-in Razorpay and Paddle)", () => {
  const sql = postgres(url ?? "", { prepare: false, max: 6 });
  const razorpay = new FakeRazorpay();
  const indian = razorpay.paidWith;
  const paddle = new FakePaddle({ [PRICE]: { amount: "7900", currency: "USD" } });
  paddle.payerEmailFor = async (gymId) =>
    (await sql<{ email: string }[]>`SELECT u.email FROM gyms g JOIN users u ON u.id = g.owner_user_id WHERE g.id = ${gymId}`)[0]?.email ?? null;
  const ONE_PLAN = razorpay.addPlan(10000);
  const MANY_PLAN = razorpay.addPlan(20000);
  /** What was told to us (Sentry, on the server). */
  const told: string[] = [];
  const listBills = razorpay.listSubscriptionInvoices.bind(razorpay);
  beforeEach(async () => {
    // A message one test left waiting is not the next one's.
    await sql`DELETE FROM webhook_events WHERE provider IN ('razorpay','paddle')`;
    razorpay.clock = Math.floor(Date.now() / 1000);
    razorpay.paidWith = indian;
    razorpay.listSubscriptionInvoices = listBills;
    told.length = 0;
  });

  let app: Awaited<ReturnType<typeof buildApp>> | undefined;
  const api = () => {
    if (app === undefined) throw new Error("beforeAll did not build the app");
    return app;
  };
  const silent = { info: () => undefined, warn: () => undefined, error: () => undefined };
  /** The worker's own deps, its clock `aheadMs` from now. */
  const deps = (aheadMs = 1000): BillingDeps => ({
    sql,
    redis: createMemoryRedis(),
    paddle: { api: paddle, environment: "sandbox", clientToken: PADDLE_TOKEN },
    razorpay: { api: razorpay, keyId: KEY_ID },
    log: silent,
    now: () => new Date(Date.now() + aheadMs),
    report: (err) => void told.push(err.message),
  });

  let ip = 0;
  const nextIp = () => `10.46.${String(Math.floor(ip / 250))}.${String((ip++ % 250) + 1)}`;
  const send = (method: "GET" | "POST" | "PATCH", path: string, cookies: Cookies, body?: unknown, headers: Record<string, string> = {}) =>
    api().inject({
      method,
      url: path,
      remoteAddress: nextIp(),
      cookies,
      headers: body === undefined ? headers : { "content-type": "application/json", ...headers },
      ...(body === undefined ? {} : { payload: JSON.stringify(body) }),
    });

  const mine = sql`SELECT id FROM gyms WHERE owner_user_id IN (SELECT id FROM users WHERE email LIKE 'passes4c-%@example.com')`;
  const cleanup = async () => {
    await sql`DELETE FROM webhook_events WHERE provider IN ('razorpay','paddle')`;
    await sql`DELETE FROM billing_refunds WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM billing_checkouts WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM subscriptions WHERE owner_type = 'gym' AND owner_id IN (${mine})`;
    await sql`DELETE FROM gym_members WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM gym_staff WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM audit_log WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM gyms WHERE id IN (${mine})`;
    await sql`DELETE FROM one_time_tokens WHERE user_id IN (SELECT id FROM users WHERE email LIKE 'passes4c-%@example.com')`;
    await sql`DELETE FROM users WHERE email LIKE 'passes4c-%@example.com'`;
  };

  // Another billing suite's worker sweeps every gym: the suites take turns (billingSuiteLock.ts).
  let releaseLock: (() => Promise<void>) | null = null;
  beforeAll(async () => {
    releaseLock = await holdBillingSuiteLock(sql);
  }, BILLING_LOCK_WAIT_MS);
  beforeAll(async () => {
    await cleanup();
    for (const [code, currency, cap, minor, rzp, pdl] of [
      [ONE, "INR", 1, 10000, ONE_PLAN, null],
      [MANY, "INR", 5000, 20000, MANY_PLAN, null],
      [DOLLARS, "USD", 200, 7900, null, PRICE],
    ] as const) {
      await sql`
        INSERT INTO plans (code, audience, name_key, price_minor, currency, interval, seat_cap, trial_days, rank, entitlements,
                           member_entitlements, razorpay_plan_id, paddle_price_id)
        VALUES (${code}, 'org', ${"plan." + code}, ${minor}, ${currency}, 'month', ${cap}, 0, 10, '{}'::jsonb, '{}'::jsonb, ${rzp}, ${pdl})
        ON CONFLICT (code) DO UPDATE SET active = true, razorpay_plan_id = ${rzp}, paddle_price_id = ${pdl}`;
    }
    app = await buildApp(loadConfig(baseEnv), { razorpayApi: razorpay, paddleApi: paddle });
  }, HOOK_TIMEOUT_MS);
  afterAll(async () => {
    await cleanup();
    await sql`DELETE FROM plans WHERE code IN (${ONE}, ${MANY}, ${DOLLARS})`;
    await app?.close();
    await releaseLock?.();
    await sql.end();
  }, HOOK_TIMEOUT_MS);

  let seq = 0;
  const person = async () => {
    const email = `passes4c-${String(seq++)}-${String(Date.now() % 100000)}@example.com`;
    const reg = await send("POST", "/v1/auth/register", {}, { email, password: PASSWORD, displayName: "Passes" });
    expect(reg.statusCode, reg.body).toBe(201);
    const login = await send("POST", "/v1/auth/login", {}, { email, password: PASSWORD });
    expect(login.statusCode, login.body).toBe(200);
    return { userId: reg.json<{ userId: string }>().userId, email, cookies: Object.fromEntries(login.cookies.map((c) => [c.name, c.value])) };
  };
  /** A business in India or the United States, its owner confirmed, with no plan and nobody in it. */
  const business = async (country: "IN" | "US") => {
    const owner = await person();
    const made = await send("POST", "/v1/orgs", owner.cookies, {
      ...AGREED_TERMS,
      trainsHere: false,
      name: `Passes Gym ${String(seq++)}`,
      city: country === "IN" ? "Pune" : "Austin",
      country,
      timezone: country === "IN" ? "Asia/Kolkata" : "America/Chicago",
    });
    expect(made.statusCode, made.body).toBe(201);
    const gymId = made.json<{ org: { id: string } }>().org.id;
    await confirmOwnerOf(sql, gymId);
    return { ...owner, gymId };
  };
  type Business = Awaited<ReturnType<typeof business>>;
  const join = async (biz: Business, n: number) => {
    for (let i = 0; i < n; i++) await sql`INSERT INTO gym_members (gym_id, user_id) VALUES (${biz.gymId}, ${(await person()).userId})`;
  };
  const trial = (biz: Business) => send("POST", `/v1/orgs/${biz.gymId}/trial`, biz.cookies, {});
  const subscribe = async (biz: Business, planCode: string) => {
    const res = await send("POST", `/v1/orgs/${biz.gymId}/billing/checkout`, biz.cookies, { planCode }, { "idempotency-key": randomBytes(8).toString("hex") });
    expect(res.statusCode, res.body).toBe(200);
    return res.json<{ checkoutId: string; subscriptionId: string; transactionId: string }>();
  };
  const sync = async (biz: Business, checkoutId: string) => {
    const res = await send("POST", `/v1/orgs/${biz.gymId}/billing/checkouts/${checkoutId}/sync`, biz.cookies, {});
    expect(res.statusCode, res.body).toBe(200);
    return res.json<Record<string, unknown>>();
  };
  /** Razorpay's signed message about one of its plans. */
  const message = async (subscriptionId: string, event = "subscription.charged") => {
    const raw = JSON.stringify({ entity: "event", event, payload: { subscription: { entity: { id: subscriptionId, status: "active" } } } });
    const res = await api().inject({
      method: "POST",
      url: "/v1/webhooks/razorpay",
      remoteAddress: nextIp(),
      headers: {
        "content-type": "application/json",
        "x-razorpay-signature": createHmac("sha256", WEBHOOK_SECRET).update(raw).digest("hex"),
        "x-razorpay-event-id": `evt_${randomBytes(7).toString("hex")}`,
      },
      payload: raw,
    });
    expect(res.statusCode).toBe(200);
  };
  const messageState = async (subscriptionId: string) =>
    (await sql<{ status: string; tries: number }[]>`
      SELECT status, tries FROM webhook_events WHERE payload->>'subscriptionId' = ${subscriptionId} ORDER BY received_at, id`).map((r) => ({ ...r }));
  const plansOf = async (gymId: string) =>
    (await sql<{ provider: string; status: string; cancel_reason: string | null }[]>`
      SELECT provider, status, cancel_reason FROM subscriptions WHERE owner_type = 'gym' AND owner_id = ${gymId} ORDER BY created_at, id`).map((r) => ({ ...r }));
  const refundsOf = async (subscriptionId: string) =>
    (await sql<{ transaction_ref: string; state: string }[]>`SELECT transaction_ref, state FROM billing_refunds WHERE subscription_ref = ${subscriptionId}`).map((r) => ({ ...r }));

  // ---- money we said we would give back ----------------------------------------------------------------------------

  it(
    "4c WORST THING: a payment set aside whose bill Razorpay lists late is asked about until its refund is written down, and refunded once",
    async () => {
      const biz = await business("IN");
      const win = await subscribe(biz, ONE);
      await join(biz, 2);
      // Razorpay took ₹100 eleven minutes ago, and does not list its bill yet.
      razorpay.clock -= 11 * 60;
      razorpay.authenticate(win.subscriptionId);
      const bills = razorpay.invoices.get(win.subscriptionId) ?? [];
      const paymentRef = bills[0]?.payment_id ?? "";
      razorpay.invoices.set(win.subscriptionId, []);
      await message(win.subscriptionId);
      await processRazorpayEvents(deps());
      expect(await sync(biz, win.checkoutId)).toEqual({ state: "too_many_members", members: 2, seatCap: 1, charged: true });
      expect(await refundsOf(win.subscriptionId)).toEqual([]);
      // The owner has read that it is going back, so the message is not finished.
      expect(await messageState(win.subscriptionId)).toEqual([{ status: "pending", tries: 1 }]);

      razorpay.invoices.set(win.subscriptionId, bills);
      await processRazorpayEvents(deps(10 * 60_000));
      expect(await messageState(win.subscriptionId)).toEqual([{ status: "done", tries: 1 }]);
      expect(await refundsOf(win.subscriptionId)).toEqual([{ transaction_ref: paymentRef, state: "requested" }]);
      await message(win.subscriptionId, "subscription.cancelled");
      await processRazorpayEvents(deps(20 * 60_000));
      expect(razorpay.refunds.filter((id) => id === paymentRef)).toHaveLength(1);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "4c: a bill that never names its payment is given up on only by telling us, once, what to give back by hand",
    async () => {
      const biz = await business("IN");
      const win = await subscribe(biz, ONE);
      await join(biz, 2);
      razorpay.authenticate(win.subscriptionId);
      razorpay.invoices.set(win.subscriptionId, (razorpay.invoices.get(win.subscriptionId) ?? []).map((i) => ({ ...i, payment_id: null })));
      await message(win.subscriptionId);
      for (let run = 1; run <= 14; run++) await processRazorpayEvents(deps(run * 4 * 60 * 60_000));
      expect(await messageState(win.subscriptionId)).toEqual([{ status: "failed", tries: 11 }]);
      expect(told.filter((m) => m.includes("give back by hand"))).toHaveLength(1);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "4c: the owner is told the members counted when the payment was set aside, whoever has left since",
    async () => {
      const biz = await business("IN");
      const win = await subscribe(biz, ONE);
      await join(biz, 2);
      razorpay.authenticate(win.subscriptionId);
      await applyRazorpaySubscription(deps(), win.subscriptionId);
      await sql`UPDATE gym_members SET removed_at = now() WHERE gym_id = ${biz.gymId}`;
      expect(await sync(biz, win.checkoutId)).toEqual({ state: "too_many_members", members: 2, seatCap: 1, charged: true });
    },
    TEST_TIMEOUT_MS,
  );

  it.each([{ paid: true }, { paid: false }])(
    "4c: a first window closed in the moment it was paid (paid: $paid), its count and its bill both late, is asked about for ten minutes and goes back",
    async ({ paid }) => {
      const biz = await business("IN");
      const win = await subscribe(biz, MANY);
      if (paid) razorpay.authenticate(win.subscriptionId);
      const bills = razorpay.invoices.get(win.subscriptionId) ?? [];
      razorpay.invoices.set(win.subscriptionId, []);
      await razorpay.cancelSubscriptionNow(win.subscriptionId);
      const ended = razorpay.subs.get(win.subscriptionId) ?? expect.fail("no plan");
      razorpay.subs.set(win.subscriptionId, { ...ended, paid_count: 0, current_start: null, current_end: null });
      expect(await applyRazorpaySubscription(deps(60_000), win.subscriptionId)).toBe("retry");
      razorpay.invoices.set(win.subscriptionId, bills);
      expect(await applyRazorpaySubscription(deps(6 * 60_000), win.subscriptionId)).toBe(paid ? "set_aside" : "retry");
      expect(await applyRazorpaySubscription(deps(11 * 60_000), win.subscriptionId)).toBe(paid ? "set_aside" : "unchanged");
      expect((await refundsOf(win.subscriptionId)).map((r) => r.transaction_ref)).toEqual(paid ? [bills[0]?.payment_id] : []);
      expect(told).toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "4c: a plan ended by its cancel asks about the payments after it alone: an old month's bill that names no payment is not money owed back",
    async () => {
      const biz = await business("IN");
      const win = await subscribe(biz, MANY);
      razorpay.authenticate(win.subscriptionId);
      expect((await sync(biz, win.checkoutId))["state"]).toBe("paid");
      const first = (razorpay.invoices.get(win.subscriptionId) ?? []).map((i) => ({ ...i, payment_id: null }));
      razorpay.invoices.set(win.subscriptionId, first);
      await sql`
        UPDATE subscriptions SET status = 'expired', cancel_at_period_end = true, ended_at = now(), cancel_sent_at = now() + interval '1 minute',
                                 current_period_end = now() + interval '1 minute'
        WHERE provider_ref = ${win.subscriptionId}`;
      // The worker asks a day on: nothing was taken after the end, so nothing is owed and it is finished.
      razorpay.clock += 24 * 60 * 60;
      await razorpay.cancelSubscriptionNow(win.subscriptionId);
      await sql`UPDATE subscriptions SET ended_at = now() + interval '1 minute' WHERE provider_ref = ${win.subscriptionId}`;
      expect(await applyRazorpaySubscription(deps(DAY_MS), win.subscriptionId)).toBe("set_aside");
      expect(await refundsOf(win.subscriptionId)).toEqual([]);
      // One taken after it, its bill naming no payment, is owed back, and asked about until it does.
      razorpay.charge(win.subscriptionId);
      const late = razorpay.invoices.get(win.subscriptionId)?.at(-1) ?? expect.fail("no bill");
      razorpay.invoices.set(win.subscriptionId, [...first, { ...late, payment_id: null }]);
      expect(await applyRazorpaySubscription(deps(DAY_MS + 60_000), win.subscriptionId)).toBe("retry");
      razorpay.invoices.set(win.subscriptionId, [...first, late]);
      expect(await applyRazorpaySubscription(deps(DAY_MS + 120_000), win.subscriptionId)).toBe("set_aside");
      expect((await refundsOf(win.subscriptionId)).map((r) => r.transaction_ref)).toEqual([late.payment_id]);
    },
    TEST_TIMEOUT_MS,
  );

  // ---- an old bill beside a free trial -----------------------------------------------------------------------------

  /** A plan paid for a month, whose next payment failed and whose two days' grace ran out. */
  const lapsed = async (through: "razorpay" | "paddle", planCode = through === "razorpay" ? MANY : DOLLARS) => {
    const biz = await business(through === "razorpay" ? "IN" : "US");
    const win = await subscribe(biz, planCode);
    let ref: string;
    if (through === "razorpay") {
      razorpay.authenticate(win.subscriptionId);
      ref = win.subscriptionId;
    } else ref = paddle.pay(win.transactionId, "api", true, biz.email);
    expect((await sync(biz, win.checkoutId))["state"]).toBe("paid");
    await sql`UPDATE subscriptions SET status = 'expired', ended_at = now(), past_due_since = now() - interval '3 days', cancel_reason = 'grace_expired' WHERE provider_ref = ${ref}`;
    return { biz, ref };
  };
  const paysOldBill = async (through: "razorpay" | "paddle", ref: string) => {
    if (through === "razorpay") {
      await message(ref);
      return;
    }
    paddle.update(ref, { status: "active" });
    await keepPaddleEvent(sql, { eventId: `evt:${ref}`, payload: { type: "subscription.updated", subscriptionId: ref } });
  };

  it.each([
    { through: "razorpay" as const, words: "A payment is overdue. Press Pay now on your plan to pay it and carry on." },
    { through: "paddle" as const, words: "A payment is overdue. Update your payment method to pay it and carry on." },
  ])(
    "4c: a business with an unpaid plan ($through) starts no free trial beside it: it is told to pay, and nothing is written",
    async ({ through, words }) => {
      const { biz } = await lapsed(through);
      const res = await trial(biz);
      expect([res.statusCode, res.json()]).toMatchObject([409, { error: "payment_overdue", message: words }]);
      expect(await plansOf(biz.gymId)).toEqual([{ provider: through, status: "expired", cancel_reason: "grace_expired" }]);
    },
    TEST_TIMEOUT_MS,
  );

  it.each([{ through: "razorpay" as const }, { through: "paddle" as const }])(
    "4c WORST THING: an old bill paid ($through) while the business is on a free trial opens its plan again, in the trial's place",
    async ({ through }) => {
      const { biz, ref } = await lapsed(through);
      // A trial started beside it before 4c refused one.
      await sql`
        INSERT INTO subscriptions (owner_type, owner_id, plan_id, status, trial_ends_at, trial_seat_cap, trial_member_scans, provider)
        SELECT 'gym', ${biz.gymId}, id, 'trialing', now() + interval '10 days', 2000, 5, 'none' FROM plans WHERE code = 'org_b5_us_m'`;
      await paysOldBill(through, ref);
      const run = through === "razorpay" ? await processRazorpayEvents(deps()) : await processPaddleEvents(deps());
      expect(run.applied).toBe(1);
      expect(told).toEqual([]);
      expect(await messageState(ref)).toEqual([{ status: "done", tries: 0 }]);
      expect(await plansOf(biz.gymId)).toEqual([
        { provider: through, status: "active", cancel_reason: null },
        { provider: "none", status: "expired", cancel_reason: "subscribed" },
      ]);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "4c: an old plan that opens again for fewer members than the trial let in still runs, and we are told once",
    async () => {
      const { biz, ref } = await lapsed("razorpay", ONE);
      await sql`
        INSERT INTO subscriptions (owner_type, owner_id, plan_id, status, trial_ends_at, trial_seat_cap, trial_member_scans, provider)
        SELECT 'gym', ${biz.gymId}, id, 'trialing', now() + interval '10 days', 1000, 5, 'none' FROM plans WHERE code = 'org_s1000_in_m'`;
      await join(biz, 2);
      for (let i = 0; i < 2; i++) {
        await paysOldBill("razorpay", ref);
        await processRazorpayEvents(deps(1000 + i * 60_000));
      }
      expect((await plansOf(biz.gymId)).map((p) => [p.provider, p.status])).toEqual([
        ["razorpay", "active"],
        ["none", "expired"],
      ]);
      expect(told).toHaveLength(1);
      expect(told[0]).toContain("choose a bigger size");
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "4c WORST THING: a message that fails stops nobody else's payment: it is told to us, its try counted, and asked again",
    async () => {
      const broken = await business("IN");
      const brokenWin = await subscribe(broken, MANY);
      razorpay.authenticate(brokenWin.subscriptionId);
      const other = await business("IN");
      const otherWin = await subscribe(other, MANY);
      razorpay.authenticate(otherWin.subscriptionId);
      await message(brokenWin.subscriptionId);
      await message(otherWin.subscriptionId);
      // The first message's plan cannot be read: the kind of fault no rule of ours expects.
      razorpay.duringNextGet = () => Promise.reject(new Error("a fault of our own"));
      await processRazorpayEvents(deps());
      expect((await plansOf(other.gymId)).map((p) => p.status)).toEqual(["active"]);
      expect(told).toEqual(["a fault of our own"]);
      expect(await messageState(brokenWin.subscriptionId)).toEqual([{ status: "pending", tries: 1 }]);
      await processRazorpayEvents(deps(5 * 60_000));
      expect((await plansOf(broken.gymId)).map((p) => p.status)).toEqual(["active"]);
    },
    TEST_TIMEOUT_MS,
  );

  it.each([{ through: "razorpay" as const }, { through: "paddle" as const }])(
    "4c: Start free trial pressed by a business already paying ($through) answers that it is on its plan",
    async ({ through }) => {
      const biz = await business(through === "razorpay" ? "IN" : "US");
      const win = await subscribe(biz, through === "razorpay" ? MANY : DOLLARS);
      if (through === "razorpay") razorpay.authenticate(win.subscriptionId);
      else paddle.pay(win.transactionId, "api", true, biz.email);
      expect((await sync(biz, win.checkoutId))["state"]).toBe("paid");
      const res = await trial(biz);
      expect([res.statusCode, res.json()]).toMatchObject([200, { outcome: "already_subscribed", subscription: { status: "active", subscribed: true, paidThrough: through } }]);
    },
    TEST_TIMEOUT_MS,
  );

  // ---- India's prices, paid from India -----------------------------------------------------------------------------

  it(
    "4c: a plan Razorpay calls active before it counts a payment is asked where that payment came from",
    async () => {
      const abroad = await business("IN");
      const win = await subscribe(abroad, MANY);
      razorpay.paidWith = FOREIGN;
      razorpay.authenticate(win.subscriptionId);
      const uncounted = { ...(razorpay.subs.get(win.subscriptionId) ?? expect.fail("no plan")), paid_count: 0 };
      razorpay.subs.set(win.subscriptionId, uncounted);
      // Its bill not listed yet: nothing is placed on a guess, and it is asked again.
      const bills = razorpay.invoices.get(win.subscriptionId) ?? [];
      razorpay.invoices.set(win.subscriptionId, []);
      expect(await applyRazorpaySubscription(deps(), win.subscriptionId)).toBe("retry");
      expect(await plansOf(abroad.gymId)).toEqual([]);
      razorpay.invoices.set(win.subscriptionId, bills);
      expect(await sync(abroad, win.checkoutId)).toEqual({ state: "foreign_card" });
      expect(await plansOf(abroad.gymId)).toEqual([{ provider: "razorpay", status: "expired", cancel_reason: "foreign_card" }]);
      expect(await refundsOf(win.subscriptionId)).toHaveLength(1);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "4c: a foreign payment two asks find at the same moment is told to us once",
    async () => {
      const biz = await business("IN");
      const win = await subscribe(biz, MANY);
      razorpay.paidWith = FOREIGN;
      razorpay.authenticate(win.subscriptionId);
      // The second ask runs whole between the first one's finding nothing placed and its write.
      razorpay.listSubscriptionInvoices = async (id) => {
        razorpay.listSubscriptionInvoices = listBills;
        await applyRazorpaySubscription(deps(), id);
        return await listBills(id);
      };
      await applyRazorpaySubscription(deps(), win.subscriptionId);
      expect(await plansOf(biz.gymId)).toEqual([{ provider: "razorpay", status: "expired", cancel_reason: "foreign_card" }]);
      expect(told).toHaveLength(1);
      expect(told[0]).toContain("from outside India");
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "4c: a month paid from abroad whose bill is not listed yet is told to us, never read off the month before",
    async () => {
      const biz = await business("IN");
      const win = await subscribe(biz, MANY);
      razorpay.authenticate(win.subscriptionId);
      expect((await sync(biz, win.checkoutId))["state"]).toBe("paid");
      const nextMonth = async (paidWith: typeof indian, listed: boolean) => {
        razorpay.paidWith = paidWith;
        razorpay.clock = razorpay.subs.get(win.subscriptionId)?.current_end ?? 0;
        razorpay.charge(win.subscriptionId);
        const bills = razorpay.invoices.get(win.subscriptionId) ?? [];
        if (!listed) razorpay.invoices.set(win.subscriptionId, bills.slice(0, -1));
        told.length = 0;
        expect(await applyRazorpaySubscription(deps(razorpay.clock * 1000 - Date.now() + 5000), win.subscriptionId)).toBe("applied");
        razorpay.invoices.set(win.subscriptionId, bills);
        return [...told];
      };
      expect(await nextMonth(indian, true)).toEqual([]);
      const unseen = await nextMonth(FOREIGN, false);
      expect(unseen).toHaveLength(1);
      expect(unseen[0]).toContain("did not say whether");
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "4c: a payment given back holds neither the country nor another business's payment page; a plan that was really theirs still does",
    async () => {
      const biz = await business("IN");
      expect((await trial(biz)).statusCode).toBe(200);
      const win = await subscribe(biz, MANY);
      razorpay.paidWith = FOREIGN;
      razorpay.authenticate(win.subscriptionId);
      expect(await sync(biz, win.checkoutId)).toEqual({ state: "foreign_card" });
      // The owner was in the United States all along, and puts it right.
      const moved = await send("PATCH", `/v1/orgs/${biz.gymId}`, biz.cookies, { country: "US" });
      expect(moved.statusCode, moved.body).toBe(200);

      const paying = await business("IN");
      razorpay.paidWith = indian;
      const theirs = await subscribe(paying, MANY);
      razorpay.authenticate(theirs.subscriptionId);
      expect((await sync(paying, theirs.checkoutId))["state"]).toBe("paid");
      expect((await send("PATCH", `/v1/orgs/${paying.gymId}`, paying.cookies, { country: "US" })).statusCode).toBe(409);

      // One Paddle customer, two businesses: the other's plan closes the page to this one's staff; a payment given back,
      // for whatever reason, does not.
      for (const reason of [...SET_ASIDE_REASONS, null, "grace_expired"]) {
        const customerRef = `ctm_${randomBytes(13).toString("hex")}`;
        await sql`
          INSERT INTO subscriptions (owner_type, owner_id, plan_id, status, provider, provider_ref, provider_customer_ref, ended_at, cancel_reason)
          SELECT 'gym', ${paying.gymId}, id, 'expired', 'paddle', ${`sub_${randomBytes(13).toString("hex")}`}, ${customerRef}, now() - ${DAY_MS} * interval '1 millisecond', ${reason}
          FROM plans WHERE code = ${DOLLARS}`;
        const others = await otherGymsOfCustomer(sql, { customerRef, gymId: biz.gymId, callerUserId: biz.userId });
        expect(others, String(reason)).toEqual(reason !== null && SET_ASIDE_REASONS.includes(reason) ? [] : [paying.gymId]);
      }
    },
    TEST_TIMEOUT_MS,
  );
});
