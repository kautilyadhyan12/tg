// An Indian gym pays through Razorpay (ROADMAP Stage 3 items 1d-i and 1d-ii), against real Postgres with
// a fake Razorpay in place of Razorpay's API. DATABASE_URL-gated.
//
// THE WORST THING THIS JOB COULD DO: open a paid plan for a gym that has not paid — a "paid"
// message from the browser or a webhook, believed — or put one gym's payment on another. The
// first test is that. Then: charged exactly our price, never twice, never touching what
// something else on the same Razorpay account made.
import { createHash, createHmac, randomBytes } from "node:crypto";
import * as Sentry from "@sentry/node";
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { processRazorpayEvents } from "../src/modules/billing/events.js";
import { claimCancelsToSend } from "../src/modules/billing/repo.js";
import { applyRazorpaySubscription } from "../src/modules/billing/service.js";
import { gymSeatCap } from "../src/modules/orgs/repo.js";
import { expireLapsedGymTrials } from "../src/modules/orgs/trialSweep.js";
import { createMemoryRedis } from "../src/redis.js";
import { orgCheckoutResponseSchema } from "@app/shared";
import { BILLING_LOCK_WAIT_MS, holdBillingSuiteLock } from "./billingSuiteLock.js";
import { FakeRazorpay } from "./fakeRazorpay.js";
import { confirmOwnerOf } from "./confirmOwner.js";
import { AGREED_TERMS } from "./agreedTerms.js";

const url = process.env["DATABASE_URL"];
const d = describe.skipIf(url === undefined || url === "");

const PASSWORD = "a-Perfectly-fine-pw-1"; // dummy fixture, gitleaks:allow
const WEBHOOK_SECRET = ["rzp", "webhook", "test", "secret", "for", "routes"].join("-");
/** Fakes in Razorpay's shapes, built at run time so no key-shaped text is in the repository. */
const KEY_ID = ["rzp", "test", "A".repeat(14)].join("_");
const KEY_SECRET = "B".repeat(24);

const baseEnv = {
  NODE_ENV: "test",
  DATABASE_URL: url ?? "",
  WEB_ORIGIN: "http://localhost:5173",
  JWT_SECRET: "billing-rzp-secret-0123456789abc", // dummy test value, gitleaks:allow
  LOG_LEVEL: "error",
  RAZORPAY_KEY_ID: KEY_ID,
  RAZORPAY_KEY_SECRET: KEY_SECRET,
  RAZORPAY_WEBHOOK_SECRET: WEBHOOK_SECRET,
};

const TEST_TIMEOUT_MS = 60_000;
const HOOK_TIMEOUT_MS = 60_000;
const DAY_MS = 24 * 60 * 60 * 1000;

const SMALL = "zz_rzp_small"; // up to 1 member, ₹100
const BIG = "zz_rzp_big"; // up to 5,000 members, ₹200

d("an Indian gym pays through Razorpay (real Postgres, fake Razorpay)", () => {
  const sql = postgres(url ?? "", { prepare: false, max: 5 });
  const razorpay = new FakeRazorpay();
  /** Razorpay's clock as each test starts: a test that moves it (a trial's last day, a month
   *  later) would otherwise hand the next test a clock at that test's own trial end, and two
   *  trials begun in the same second end in the same second, so the next one was charged at
   *  once where it should be waiting (seen on CI, PR #138). */
  const startClock = razorpay.clock;
  const INDIAN_CARD = razorpay.paidWith;
  const FOREIGN_CARD = { international: true, card: { international: true } };
  /** What the worker told us of (Sentry, on the server). */
  const reported: string[] = [];
  beforeEach(() => {
    razorpay.clock = startClock;
    razorpay.paidWith = INDIAN_CARD;
    razorpay.paymentFailures = 0;
    razorpay.paymentAnswer = null;
    reported.length = 0;
  });
  const SMALL_PLAN = razorpay.addPlan(10000);
  const BIG_PLAN = razorpay.addPlan(20000);
  let app: Awaited<ReturnType<typeof buildApp>> | undefined;
  let noRazorpay: Awaited<ReturnType<typeof buildApp>> | undefined;
  const api = () => {
    if (app === undefined) throw new Error("beforeAll did not build the app");
    return app;
  };
  const silent = { info: () => undefined, warn: () => undefined, error: () => undefined };
  /** One run of the worker's job; `aheadMs` runs it that far in the future (see the Paddle
   *  suite: an event's `not_before` is Postgres's clock, so at least a second ahead). */
  const runWorker = (aheadMs = 1000, keyId = KEY_ID) =>
    processRazorpayEvents({
      report: (err) => {
        reported.push(err.message);
      },
      sql,
      redis: createMemoryRedis(),
      paddle: null,
      razorpay: { api: razorpay, keyId },
      log: silent,
      now: () => new Date(Date.now() + aheadMs),
    });

  let ip = 0;
  const nextIp = () => `10.43.${String(Math.floor(ip / 250))}.${String((ip++ % 250) + 1)}`;
  type Cookies = Record<string, string>;

  const mine = sql`SELECT id FROM gyms WHERE owner_user_id IN (SELECT id FROM users WHERE email LIKE 'billing-rzp-%@example.com')`;
  const cleanup = async () => {
    await sql`DELETE FROM webhook_events WHERE provider = 'razorpay'`;
    await sql`DELETE FROM billing_refunds WHERE provider = 'razorpay'`;
    await sql`DELETE FROM billing_checkouts WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM subscriptions WHERE owner_type = 'gym' AND owner_id IN (${mine})`;
    await sql`DELETE FROM gym_members WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM gym_staff WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM audit_log WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM gyms WHERE id IN (${mine})`;
    await sql`DELETE FROM users WHERE email LIKE 'billing-rzp-%@example.com'`;
  };

  // The other billing suite's worker sweeps every gym: the two take turns (billingSuiteLock.ts).
  let releaseLock: (() => Promise<void>) | null = null;
  beforeAll(async () => {
    releaseLock = await holdBillingSuiteLock(sql);
  }, BILLING_LOCK_WAIT_MS);

  beforeAll(async () => {
    await cleanup();
    for (const [code, cap, price, planId] of [
      [SMALL, 1, 10000, SMALL_PLAN],
      [BIG, 5000, 20000, BIG_PLAN],
    ] as const) {
      // trial_days 0: the trial is on the smallest plan WITH a trial (the seeded ₹ band 1).
      await sql`
        INSERT INTO plans (code, audience, name_key, price_minor, currency, interval, seat_cap,
                           trial_days, rank, entitlements, member_entitlements, razorpay_plan_id)
        VALUES (${code}, 'org', ${"plan." + code}, ${price}, 'INR', 'month', ${cap}, 0, 10,
                '{}'::jsonb, '{}'::jsonb, ${planId})
        ON CONFLICT (code) DO UPDATE SET active = true, price_minor = ${price}, seat_cap = ${cap},
                                         razorpay_plan_id = ${planId}`;
    }
    app = await buildApp(loadConfig(baseEnv), { razorpayApi: razorpay });
    noRazorpay = await buildApp(loadConfig({ ...baseEnv, RAZORPAY_KEY_ID: undefined, RAZORPAY_KEY_SECRET: undefined }));
  }, HOOK_TIMEOUT_MS);

  afterAll(async () => {
    await cleanup();
    await sql`DELETE FROM plans WHERE code IN (${SMALL}, ${BIG})`;
    await app?.close();
    await noRazorpay?.close();
    await releaseLock?.();
    await sql.end();
  }, HOOK_TIMEOUT_MS);

  const post = (path: string, payload: unknown, cookies: Cookies = {}, headers: Record<string, string> = {}, on = api()) =>
    on.inject({
      method: "POST",
      url: path,
      remoteAddress: nextIp(),
      headers: { "content-type": "application/json", ...headers },
      cookies,
      payload: JSON.stringify(payload),
    });
  const get = (path: string, cookies: Cookies, on = api()) => on.inject({ method: "GET", url: path, remoteAddress: nextIp(), cookies });

  let seq = 0;
  const makeUser = async (): Promise<{ userId: string; cookies: Cookies }> => {
    const email = `billing-rzp-${String(seq++)}-${String(Date.now() % 100000)}@example.com`;
    const reg = await post("/v1/auth/register", { email, password: PASSWORD, displayName: "Billing" });
    expect(reg.statusCode).toBe(201);
    const login = await post("/v1/auth/login", { email, password: PASSWORD });
    expect(login.statusCode).toBe(200);
    return {
      userId: (JSON.parse(reg.body) as { userId: string }).userId,
      cookies: Object.fromEntries(login.cookies.map((c) => [c.name, c.value])),
    };
  };
  const owner = async () => {
    const user = await makeUser();
    const res = await post("/v1/orgs", { ...AGREED_TERMS, trainsHere: true, name: `Rupee Gym ${String(seq++)}`, city: "Pune", country: "IN", timezone: "Asia/Kolkata" }, user.cookies);
    expect(res.statusCode).toBe(201);
    return { ...user, gymId: (JSON.parse(res.body) as { org: { id: string } }).org.id };
  };
  const checkout = (gymId: string, cookies: Cookies, planCode: string, key: string = randomBytes(8).toString("hex")) =>
    post(`/v1/orgs/${gymId}/billing/checkout`, { planCode }, cookies, { "idempotency-key": key });
  /** A paid trial's window, as a press before 2f-i made it (1d-i): Razorpay's subscription
   *  starts when the gym's own trial ends, so the mandate is given now and the first payment
   *  taken then. No press makes one now (Kd, RULINGS 2026-09-30), but those already made are
   *  still followed, so this writes the checkout row and the subscription that press made. */
  const trialWindow = async (a: { gymId: string; userId: string }, planCode: string) => {
    const own = (await sql<{ trial_ends_at: Date }[]>`
      SELECT trial_ends_at FROM subscriptions WHERE owner_id = ${a.gymId} AND provider = 'none' AND status = 'trialing'`)[0];
    if (own === undefined) throw new Error("no free trial");
    const row = (await sql<{ id: string }[]>`
      INSERT INTO billing_checkouts (gym_id, plan_id, created_by, idempotency_key, provider, trial_ends_at)
      VALUES (${a.gymId}, (SELECT id FROM plans WHERE code = ${planCode}), ${a.userId}, ${randomBytes(8).toString("hex")}, 'razorpay', ${own.trial_ends_at})
      RETURNING id`)[0];
    if (row === undefined) throw new Error("no checkout row");
    const made = await razorpay.createSubscription({
      planId: planCode === BIG ? BIG_PLAN : SMALL_PLAN,
      startAt: own.trial_ends_at,
      notes: { app: "aihg", gym_id: a.gymId, checkout_id: row.id },
    });
    if (made.kind !== "ok") throw new Error("fake Razorpay made no subscription");
    await sql`UPDATE billing_checkouts SET state = 'open', provider_ref = ${made.value.id} WHERE id = ${row.id}`;
    return { checkoutId: row.id, subscriptionId: made.value.id };
  };
  const opened = (res: { statusCode: number; body: string }) => {
    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body) as { checkoutId: string; provider: string; keyId: string; subscriptionId: string; description: string; contact: string | null; email: string | null };
    expect(body.provider).toBe("razorpay");
    return body;
  };
  const sync = (gymId: string, checkoutId: string, cookies: Cookies) => post(`/v1/orgs/${gymId}/billing/checkouts/${checkoutId}/sync`, {}, cookies);
  const signedWebhook = (subId: string, event = "subscription.charged", secret = WEBHOOK_SECRET, eventId = `evt_${randomBytes(7).toString("hex")}`) => {
    const raw = JSON.stringify({ entity: "event", event, payload: { subscription: { entity: { id: subId, status: "active" } } } });
    return api().inject({
      method: "POST",
      url: "/v1/webhooks/razorpay",
      remoteAddress: nextIp(),
      headers: {
        "content-type": "application/json",
        "x-razorpay-signature": createHmac("sha256", secret).update(raw).digest("hex"),
        "x-razorpay-event-id": eventId,
      },
      payload: raw,
    });
  };
  const paidRows = (gymId: string) =>
    sql<{ status: string; provider_ref: string; cancel_reason: string | null }[]>`
      SELECT status, provider_ref, cancel_reason FROM subscriptions
      WHERE owner_type = 'gym' AND owner_id = ${gymId} AND provider = 'razorpay' ORDER BY created_at`;
  const myGym = async (gymId: string, cookies: Cookies) =>
    (JSON.parse((await get("/v1/orgs/mine", cookies)).body) as { orgs: { id: string; subscription: Record<string, unknown> | null; paymentOverdue: boolean | null; paymentOverdueThrough: string | null; consoleReadOnly: boolean | null; billingMobile: string | null }[] }).orgs.find(
      (o) => o.id === gymId,
    );

  const patch = (path: string, payload: unknown, cookies: Cookies) =>
    api().inject({ method: "PATCH", url: path, remoteAddress: nextIp(), headers: { "content-type": "application/json" }, cookies, payload: JSON.stringify(payload) });
  const createGym = (cookies: Cookies, extra: Record<string, unknown>) =>
    post("/v1/orgs", { ...AGREED_TERMS, trainsHere: true, name: `Mobile Gym ${String(seq++)}`, city: "Pune", country: "IN", timezone: "Asia/Kolkata", ...extra }, cookies);
  const addStaff = async (gymId: string, userId: string, role: "manager" | "trainer", privileges: string[]) => {
    await sql`INSERT INTO gym_staff (gym_id, user_id, role, privileges) VALUES (${gymId}, ${userId}, ${role}, ${privileges})`;
  };

  it(
    "WORST THING: an owner's mobile reaches nobody but their own gym's billing staff — not a manager, a trainer, a member, another gym or the gym's public page",
    async () => {
      const owner1 = await makeUser();
      const created = await createGym(owner1.cookies, { billingMobile: "+91 98765-43210" });
      expect(created.statusCode).toBe(201);
      const gymId = (JSON.parse(created.body) as { org: { id: string; slug: string } }).org.id;
      const slug = (JSON.parse(created.body) as { org: { slug: string } }).org.slug;
      expect(created.body).not.toContain("9876543210");
      await confirmOwnerOf(sql, gymId);
      expect((await post(`/v1/orgs/${gymId}/trial`, {}, owner1.cookies)).statusCode).toBe(200);
      expect(await myGym(gymId, owner1.cookies)).toMatchObject({ billingMobile: "+919876543210" });

      const manager = await makeUser();
      const trainer = await makeUser();
      const member = await makeUser();
      const stranger = await owner();
      await addStaff(gymId, manager.userId, "manager", ["members.read", "codes.invite", "members.confirm", "org.manage"]);
      await addStaff(gymId, trainer.userId, "trainer", ["members.read", "codes.invite"]);
      await sql`INSERT INTO gym_members (gym_id, user_id) VALUES (${gymId}, ${member.userId})`;

      for (const who of [manager, trainer, member, stranger]) {
        const mineRes = await get("/v1/orgs/mine", who.cookies);
        expect(mineRes.statusCode).toBe(200);
        expect(mineRes.body).not.toContain("9876543210");
      }
      expect((await get(`/v1/public/gyms/${slug}`, stranger.cookies)).body).not.toContain("9876543210");
      // A manager may rename the gym but neither sees nor changes where its payment messages go.
      const renamed = await patch(`/v1/orgs/${gymId}`, { name: "Renamed by the manager" }, manager.cookies);
      expect(renamed.statusCode).toBe(200);
      expect(renamed.body).not.toContain("9876543210");
      expect((await patch(`/v1/orgs/${gymId}`, { billingMobile: "70123 45678" }, manager.cookies)).statusCode).toBe(403);
      expect([403, 404]).toContain((await patch(`/v1/orgs/${gymId}`, { billingMobile: "70123 45678" }, stranger.cookies)).statusCode);
      // Nobody but billing staff can open a window, so nobody else is handed it there either.
      expect([403, 404]).toContain((await checkout(gymId, manager.cookies, BIG)).statusCode);
      expect((await sql`SELECT billing_mobile FROM gyms WHERE id = ${gymId}`)[0]).toEqual({ billing_mobile: "+919876543210" });

      // The owner's own window is filled in with it.
      expect(opened(await checkout(gymId, owner1.cookies, BIG))).toMatchObject({ contact: "+919876543210" });
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "the mobile for payments: an Indian mobile or none, only in India, changed or cleared by billing staff in Settings",
    async () => {
      const user = await makeUser();
      expect(JSON.parse((await post("/v1/orgs", { ...AGREED_TERMS, trainsHere: true, name: `Austin Gym ${String(seq++)}`, country: "US", timezone: "America/Chicago", billingMobile: "9876543210" }, user.cookies)).body)).toMatchObject({ error: "mobile_india_only" });
      for (const bad of ["020 2612 3456", "12345", "+44 7911 123456"]) {
        const res = await createGym(user.cookies, { billingMobile: bad });
        expect([res.statusCode, JSON.parse(res.body)]).toMatchObject([400, { error: "mobile_invalid" }]);
      }
      // None given: allowed, and Razorpay's window asks for it.
      const none = await createGym(user.cookies, {});
      expect(none.statusCode).toBe(201);
      const gymId = (JSON.parse(none.body) as { org: { id: string } }).org.id;
      await confirmOwnerOf(sql, gymId);
      expect((await post(`/v1/orgs/${gymId}/trial`, {}, user.cookies)).statusCode).toBe(200);
      expect(opened(await checkout(gymId, user.cookies, BIG))).toMatchObject({ contact: null });

      const set = await patch(`/v1/orgs/${gymId}`, { billingMobile: "(+91) 70123 45678" }, user.cookies);
      expect([set.statusCode, JSON.parse(set.body)]).toMatchObject([200, { billingMobile: "+917012345678" }]);
      expect(await sql`SELECT 1 FROM audit_log WHERE gym_id = ${gymId} AND action = 'org.updated' AND meta->'changed' ? 'billingMobile'`).toHaveLength(1);
      expect(JSON.parse((await patch(`/v1/orgs/${gymId}`, { billingMobile: "5876543210" }, user.cookies)).body)).toMatchObject({ error: "mobile_invalid" });
      const cleared = await patch(`/v1/orgs/${gymId}`, { billingMobile: null }, user.cookies);
      expect(JSON.parse(cleared.body)).toMatchObject({ billingMobile: null });
      expect((await sql`SELECT billing_mobile FROM gyms WHERE id = ${gymId}`)[0]).toEqual({ billing_mobile: null });
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "a plan paid for with Razorpay's test key is kept as a test, and one paid for with a live key is not (14d)",
    async () => {
      for (const keyId of [KEY_ID, KEY_ID.replace("test", "live")]) {
        const a = await owner();
        const { subscriptionId } = opened(await checkout(a.gymId, a.cookies, BIG));
        razorpay.authenticate(subscriptionId);
        await signedWebhook(subscriptionId);
        await runWorker(1000, keyId);
        expect(await sql`SELECT status, sandbox FROM subscriptions WHERE provider_ref = ${subscriptionId}`).toEqual([{ status: "active", sandbox: keyId === KEY_ID }]);
      }
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "WORST THING: nothing opens a plan until Razorpay itself says it is paid, and one gym's payment never lands on another",
    async () => {
      const a = await owner();
      const b = await owner();
      const aWin = opened(await checkout(a.gymId, a.cookies, BIG));
      const bWin = opened(await checkout(b.gymId, b.cookies, BIG));
      // The window carries what our server made: our note, our checkout, A's gym.
      expect(razorpay.created.at(-2)?.notes).toEqual({ app: "aihg", gym_id: a.gymId, checkout_id: aWin.checkoutId });

      // The browser says "paid" and a signed webhook says "charged", but Razorpay says the
      // window was never paid: nothing opens.
      expect(JSON.parse((await sync(a.gymId, aWin.checkoutId, a.cookies)).body)).toEqual({ state: "waiting" });
      expect((await signedWebhook(aWin.subscriptionId)).statusCode).toBe(200);
      await runWorker();
      expect(await paidRows(a.gymId)).toEqual([]);
      expect((await myGym(a.gymId, a.cookies))?.subscription).toBeNull();

      // A webhook that is not Razorpay's is refused and kept nowhere.
      razorpay.authenticate(aWin.subscriptionId);
      // And whatever the subscription's own notes come to say, its gym is our checkout's.
      const aSub = razorpay.subs.get(aWin.subscriptionId);
      if (aSub === undefined) throw new Error("no subscription");
      razorpay.subs.set(aWin.subscriptionId, { ...aSub, notes: { ...aSub.notes, gym_id: b.gymId, checkout_id: bWin.checkoutId } });
      expect((await signedWebhook(aWin.subscriptionId, "subscription.charged", "not-the-secret-at-all")).statusCode).toBe(401);
      expect(await sql`SELECT 1 FROM webhook_events WHERE provider = 'razorpay' AND payload->>'subscriptionId' = ${aWin.subscriptionId} AND status = 'pending'`).toHaveLength(0);

      // Razorpay now says A's is paid: it lands on A, never on B, whichever gym asks.
      expect((await sync(b.gymId, aWin.checkoutId, b.cookies)).statusCode).toBe(404);
      expect((await sync(a.gymId, aWin.checkoutId, b.cookies)).statusCode).toBe(404);
      expect((await signedWebhook(aWin.subscriptionId)).statusCode).toBe(200);
      await runWorker();
      expect((await paidRows(a.gymId)).map((r) => [r.status, r.provider_ref])).toEqual([["active", aWin.subscriptionId]]);
      expect(await paidRows(b.gymId)).toEqual([]);
      expect(JSON.parse((await sync(b.gymId, bWin.checkoutId, b.cookies)).body)).toEqual({ state: "waiting" });

      // A's console shows the plan, its price in rupees, and who takes the payments.
      expect((await myGym(a.gymId, a.cookies))?.subscription).toMatchObject({
        status: "active",
        priceLabel: "₹200",
        subscribed: true,
        paidThrough: "razorpay",
        seatCap: 5000,
      });
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "WORST THING: a window opens only at exactly our price; otherwise nothing is opened and Razorpay's subscription is cancelled",
    async () => {
      const a = await owner();
      razorpay.wrongAmount = true;
      const res = await checkout(a.gymId, a.cookies, BIG);
      expect(res.statusCode).toBe(503);
      const made = [...razorpay.subs.values()].filter((s) => s.notes["gym_id"] === a.gymId);
      expect(made).toHaveLength(1);
      expect(razorpay.cancelled).toContain(made[0]?.id);
      expect(await sql`SELECT state FROM billing_checkouts WHERE gym_id = ${a.gymId}`).toEqual([{ state: "failed" }]);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "WORST THING: a gym is never charged twice — the replaced window is cancelled, and a second paid plan is cancelled and refunded once",
    async () => {
      const a = await owner();
      const first = opened(await checkout(a.gymId, a.cookies, BIG));
      const second = opened(await checkout(a.gymId, a.cookies, BIG));
      expect(razorpay.cancelled).toContain(first.subscriptionId);
      razorpay.authenticate(second.subscriptionId);
      expect(JSON.parse((await sync(a.gymId, second.checkoutId, a.cookies)).body)).toMatchObject({ state: "paid", subscription: { status: "active" } });
      expect(JSON.parse((await checkout(a.gymId, a.cookies, BIG)).body)).toMatchObject({ error: "already_subscribed" });

      // The first window was paid anyway, in the instant before Razorpay cancelled it.
      const firstSub = razorpay.subs.get(first.subscriptionId);
      if (firstSub === undefined) throw new Error("no first subscription");
      razorpay.subs.set(first.subscriptionId, { ...firstSub, status: "created", ended_at: null });
      razorpay.authenticate(first.subscriptionId);
      const extraPayment = razorpay.invoices.get(first.subscriptionId)?.[0]?.payment_id;
      await signedWebhook(first.subscriptionId);
      await runWorker();
      expect((await paidRows(a.gymId)).map((r) => [r.provider_ref, r.status, r.cancel_reason])).toEqual([
        [second.subscriptionId, "active", null],
        [first.subscriptionId, "expired", "duplicate"],
      ]);
      expect(razorpay.refunds).toEqual(expect.arrayContaining([extraPayment]));
      const secondPayment = razorpay.invoices.get(second.subscriptionId)?.[0]?.payment_id;
      expect(razorpay.refunds).not.toContain(secondPayment);
      // Its events again, and the worker again: Razorpay is asked for nothing more.
      const refundsBefore = razorpay.refunds.length;
      await signedWebhook(first.subscriptionId, "subscription.cancelled");
      await runWorker(2 * 60_000);
      expect(razorpay.refunds).toHaveLength(refundsBefore);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "WORST THING: a window paid in the instant a second press replaces it is refunded — the gym is never charged with no plan",
    async () => {
      const a = await owner();
      const first = opened(await checkout(a.gymId, a.cookies, BIG));
      // The owner pays the first window in one tab just as a second press, in another, closes it.
      razorpay.duringNextCancel = (id) => {
        if (id === first.subscriptionId) razorpay.authenticate(id);
        return Promise.resolve();
      };
      const second = opened(await checkout(a.gymId, a.cookies, BIG));
      expect([razorpay.subs.get(first.subscriptionId)?.status, razorpay.subs.get(first.subscriptionId)?.paid_count]).toEqual(["cancelled", 1]);
      const firstPayment = razorpay.invoices.get(first.subscriptionId)?.[0]?.payment_id;
      expect(firstPayment).toBeDefined();

      expect(JSON.parse((await sync(a.gymId, first.checkoutId, a.cookies)).body)).toEqual({ state: "refunded" });
      await runWorker();
      expect(razorpay.refunds).toContain(firstPayment);
      expect(await sql`SELECT 1 FROM subscriptions WHERE owner_id = ${a.gymId} AND provider = 'razorpay' AND status <> 'expired'`).toHaveLength(0);

      // The second window still opens the plan, and its payment is kept.
      razorpay.authenticate(second.subscriptionId);
      expect(JSON.parse((await sync(a.gymId, second.checkoutId, a.cookies)).body)).toMatchObject({ state: "paid", subscription: { status: "active" } });
      await runWorker();
      expect((await paidRows(a.gymId)).map((r) => [r.provider_ref, r.status, r.cancel_reason])).toEqual([
        [first.subscriptionId, "expired", "duplicate"],
        [second.subscriptionId, "active", null],
      ]);
      expect(razorpay.refunds).not.toContain(razorpay.invoices.get(second.subscriptionId)?.[0]?.payment_id);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "WORST THING: a subscription something else on the same Razorpay account made is never touched",
    async () => {
      const foreign = razorpay.foreign(BIG_PLAN);
      const itsPayment = razorpay.invoices.get(foreign)?.[0]?.payment_id;
      expect((await signedWebhook(foreign)).statusCode).toBe(200);
      await runWorker();
      expect(await sql`SELECT 1 FROM subscriptions WHERE provider_ref = ${foreign}`).toHaveLength(0);
      expect(await sql`SELECT 1 FROM billing_refunds WHERE subscription_ref = ${foreign}`).toHaveLength(0);
      expect(razorpay.cancelled).not.toContain(foreign);
      expect(razorpay.refunds).not.toContain(itsPayment);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "a paid trial made before 2f-i: the mandate given, the first payment when the trial ends, the trial's 1,000 members until then",
    async () => {
      const a = await owner();
      await confirmOwnerOf(sql, a.gymId);
      expect((await post(`/v1/orgs/${a.gymId}/trial`, {}, a.cookies)).statusCode).toBe(200);
      const own = (await sql<{ trial_ends_at: Date }[]>`
        SELECT trial_ends_at FROM subscriptions WHERE owner_id = ${a.gymId} AND provider = 'none'`)[0];
      const win = await trialWindow(a, BIG);
      // Razorpay starts the subscription at the gym's own trial end, to the second.
      expect(razorpay.created.at(-1)?.startAt?.getTime()).toBe(own?.trial_ends_at.getTime());
      const startAt = razorpay.subs.get(win.subscriptionId)?.start_at ?? 0;
      expect(startAt).toBe(Math.ceil((own?.trial_ends_at.getTime() ?? 0) / 1000));

      razorpay.authenticate(win.subscriptionId);
      const synced = JSON.parse((await sync(a.gymId, win.checkoutId, a.cookies)).body) as { state: string; subscription?: Record<string, unknown> };
      const trialEnd = new Date(startAt * 1000).toISOString();
      expect(synced).toMatchObject({
        state: "paid",
        subscription: { status: "trialing", subscribed: true, paidThrough: "razorpay", priceLabel: "₹200", seatCap: 1000, nextSeatCap: 5000, currentPeriodEnd: trialEnd },
      });
      expect(razorpay.invoices.get(win.subscriptionId) ?? []).toEqual([]);
      // An Indian business's free trial holds India's biggest size, 1,000 (4b-i).
      expect(await gymSeatCap(sql, a.gymId)).toBe(1000);

      // The trial's last day: Razorpay takes the first payment, and the chosen size starts.
      razorpay.clock = startAt;
      razorpay.charge(win.subscriptionId);
      await signedWebhook(win.subscriptionId);
      await runWorker();
      expect((await myGym(a.gymId, a.cookies))?.subscription).toMatchObject({ status: "active", seatCap: 5000, nextSeatCap: null, paidThrough: "razorpay" });
      expect(await sql`SELECT 1 FROM audit_log WHERE gym_id = ${a.gymId} AND action = 'billing.converted'`).toHaveLength(1);
    },
    TEST_TIMEOUT_MS,
  );

  // India's prices are paid only from India (4b-ii). Razorpay refuses a foreign card itself while its "International
  // payments" is off; these are the day it is on, and the answers an honest business's payment may come with.
  const refundsOf = async (subscriptionRef: string) =>
    (await sql<{ transaction_ref: string; state: string }[]>`SELECT transaction_ref, state FROM billing_refunds WHERE subscription_ref = ${subscriptionRef} ORDER BY created_at`).map((r) => [r.transaction_ref, r.state]);

  it.each([
    ["both marks", { international: true, card: { international: true } }],
    ["the card's mark alone", { international: false, card: { international: true } }],
    ["the payment's mark alone", { international: true, card: null }],
  ] as const)(
    "WORST THING (4b-ii): a card from outside India never starts a plan at India's price, and every rupee it paid goes back, once (%s)",
    async (_name, marks) => {
      const a = await owner();
      await confirmOwnerOf(sql, a.gymId);
      expect((await post(`/v1/orgs/${a.gymId}/trial`, {}, a.cookies)).statusCode).toBe(200);
      const trialCap = await gymSeatCap(sql, a.gymId);
      const win = opened(await checkout(a.gymId, a.cookies, BIG));
      razorpay.paidWith = marks;
      razorpay.authenticate(win.subscriptionId);
      const taken = (razorpay.invoices.get(win.subscriptionId) ?? [])[0]?.payment_id ?? "";
      expect(JSON.parse((await sync(a.gymId, win.checkoutId, a.cookies)).body)).toEqual({ state: "foreign_card" });

      // Not the business's plan: cancelled at Razorpay, the free trial still running as it was.
      expect((await paidRows(a.gymId)).map((r) => [r.status, r.cancel_reason])).toEqual([["expired", "foreign_card"]]);
      expect(razorpay.subs.get(win.subscriptionId)?.status).toBe("cancelled");
      expect((await myGym(a.gymId, a.cookies))?.subscription).toMatchObject({ status: "trialing" });
      expect(await gymSeatCap(sql, a.gymId)).toBe(trialCap);

      // Told again by the page, by Razorpay's messages and by two runs of the worker: the same answer, one refund.
      expect((await signedWebhook(win.subscriptionId)).statusCode).toBe(200);
      await runWorker();
      await runWorker();
      expect(JSON.parse((await sync(a.gymId, win.checkoutId, a.cookies)).body)).toEqual({ state: "foreign_card" });
      expect(razorpay.refunds.filter((r) => r === taken)).toEqual([taken]);
      expect(await refundsOf(win.subscriptionId)).toEqual([[taken, "requested"]]);
      expect(await paidRows(a.gymId)).toHaveLength(1);
      expect(await sql`SELECT 1 FROM audit_log WHERE gym_id = ${a.gymId} AND action = 'billing.foreign_card'`).toHaveLength(1);

      // The same business with an Indian card: its plan starts, and nothing of it goes back.
      razorpay.paidWith = INDIAN_CARD;
      const again = opened(await checkout(a.gymId, a.cookies, BIG));
      razorpay.authenticate(again.subscriptionId);
      expect(JSON.parse((await sync(a.gymId, again.checkoutId, a.cookies)).body)).toMatchObject({ state: "paid", subscription: { seatCap: 5000 } });
      await runWorker();
      expect(await refundsOf(again.subscriptionId)).toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );

  it.each([
    ["an Indian bank's card", { international: false, card: { international: false } }, 0],
    ["UPI or a bank account, with no card", { international: false }, 0],
    ["a payment Razorpay says nothing of, and we are told", {}, 1],
  ] as const)(
    "WORST THING (4b-ii): an honest Indian business is never refused: its plan starts and nothing is refunded (%s)",
    async (_name, marks, told) => {
      const a = await owner();
      const win = opened(await checkout(a.gymId, a.cookies, BIG));
      razorpay.paidWith = marks;
      razorpay.authenticate(win.subscriptionId);
      reported.length = 0;
      // Its tab closed: Razorpay's own message brings it, through the worker.
      expect((await signedWebhook(win.subscriptionId, "subscription.activated")).statusCode).toBe(200);
      await runWorker();
      expect((await paidRows(a.gymId)).map((r) => [r.status, r.cancel_reason])).toEqual([["active", null]]);
      expect(JSON.parse((await sync(a.gymId, win.checkoutId, a.cookies)).body)).toMatchObject({ state: "paid" });
      expect(await refundsOf(win.subscriptionId)).toEqual([]);
      expect(reported).toHaveLength(told);
      for (const message of reported) expect(message).toMatch(/did not say whether/);
    },
    TEST_TIMEOUT_MS,
  );

  // Round one, H1: an answer asking again would not change never keeps a business that paid waiting.
  it.each([
    ["Razorpay refuses to say (a 400)", () => (razorpay.paymentAnswer = { kind: "refused", status: 400, code: "BAD_REQUEST_ERROR" })],
    ["Razorpay knows no such payment", () => (razorpay.paymentAnswer = { kind: "not_found" })],
    ["its answer is one we cannot read", () => (razorpay.paymentAnswer = { kind: "unavailable", status: 200 })],
    [
      "its paid bill names no payment",
      (ref: string) => razorpay.invoices.set(ref, (razorpay.invoices.get(ref) ?? []).map((i) => ({ ...i, payment_id: null }))),
    ],
  ] as const)(
    "WORST THING (4b-ii, round one H1): an Indian business that paid gets its plan at once, and we are told: %s",
    async (_name, breakIt) => {
      const a = await owner();
      // Razorpay's clock is the real one here: paid a moment ago.
      razorpay.clock = Math.floor(Date.now() / 1000);
      const win = opened(await checkout(a.gymId, a.cookies, BIG));
      razorpay.authenticate(win.subscriptionId);
      breakIt(win.subscriptionId);
      expect((await signedWebhook(win.subscriptionId)).statusCode).toBe(200);
      await runWorker();
      expect((await paidRows(a.gymId)).map((r) => [r.status, r.cancel_reason])).toEqual([["active", null]]);
      expect(reported).toHaveLength(1);
      expect(reported[0]).toMatch(/did not say whether a payment came from outside India, and the plan runs/);
      expect(JSON.parse((await sync(a.gymId, win.checkoutId, a.cookies)).body)).toMatchObject({ state: "paid" });
      expect(await refundsOf(win.subscriptionId)).toEqual([]);
      await runWorker();
      expect(reported).toHaveLength(1);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "WORST THING (4b-ii, round one H1): Razorpay silent about a payment holds the plan back ten minutes, never longer",
    async () => {
      const a = await owner();
      razorpay.clock = Math.floor(Date.now() / 1000);
      const win = opened(await checkout(a.gymId, a.cookies, BIG));
      razorpay.authenticate(win.subscriptionId);
      razorpay.paymentFailures = 1000;
      const at = (minutes: number) =>
        applyRazorpaySubscription(
          { sql, redis: createMemoryRedis(), paddle: null, razorpay: { api: razorpay, keyId: KEY_ID }, log: silent, report: (err) => void reported.push(err.message), now: () => new Date(razorpay.clock * 1000 + minutes * 60_000) },
          win.subscriptionId,
        );
      expect(await at(0)).toBe("retry");
      expect(await at(9)).toBe("retry");
      expect(await paidRows(a.gymId)).toEqual([]);
      expect(reported).toEqual([]);
      expect(await at(10)).toBe("applied");
      expect((await paidRows(a.gymId)).map((r) => [r.status, r.cancel_reason])).toEqual([["active", null]]);
      expect(reported).toHaveLength(1);
      expect(await refundsOf(win.subscriptionId)).toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "4b-ii (re-check, N1): with the tab closed, the worker's own asks start that plan eleven minutes after the payment",
    async () => {
      const a = await owner();
      razorpay.clock = Math.floor(Date.now() / 1000);
      const win = opened(await checkout(a.gymId, a.cookies, BIG));
      razorpay.authenticate(win.subscriptionId);
      razorpay.paymentFailures = 1000;
      expect((await signedWebhook(win.subscriptionId)).statusCode).toBe(200);
      // A run every minute, as the worker runs: which minute the plan starts in.
      let startedAt: number | null = null;
      for (let minute = 0; minute <= 25 && startedAt === null; minute += 1) {
        await runWorker(1000 + minute * 60_000 + minute * 10);
        if ((await paidRows(a.gymId)).length > 0) startedAt = minute;
      }
      expect(startedAt).toBe(11);
      expect((await paidRows(a.gymId)).map((r) => [r.status, r.cancel_reason])).toEqual([["active", null]]);
      expect(reported).toHaveLength(1);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "4b-ii (round one, L3 and the past-due half): a plan first seen after its money was taken is checked whatever Razorpay says of it by then, and one ended before it was ever the business's is refunded",
    async () => {
      // First seen with its next debit failing: the foreign payment that started it is still never placed.
      const a = await owner();
      const pending = opened(await checkout(a.gymId, a.cookies, BIG));
      razorpay.paidWith = FOREIGN_CARD;
      razorpay.authenticate(pending.subscriptionId);
      razorpay.fail(pending.subscriptionId);
      expect(JSON.parse((await sync(a.gymId, pending.checkoutId, a.cookies)).body)).toEqual({ state: "foreign_card" });
      expect((await paidRows(a.gymId)).map((r) => [r.status, r.cancel_reason])).toEqual([["expired", "foreign_card"]]);

      // Ended at Razorpay first: an Indian card's money goes back too, since the business never had the plan.
      razorpay.paidWith = INDIAN_CARD;
      const b = await owner();
      const ended = opened(await checkout(b.gymId, b.cookies, BIG));
      razorpay.authenticate(ended.subscriptionId);
      const taken = (razorpay.invoices.get(ended.subscriptionId) ?? [])[0]?.payment_id ?? "";
      await razorpay.cancelSubscriptionNow(ended.subscriptionId);
      expect(JSON.parse((await sync(b.gymId, ended.checkoutId, b.cookies)).body)).toEqual({ state: "refunded" });
      expect((await paidRows(b.gymId)).map((r) => [r.status, r.cancel_reason])).toEqual([["expired", "duplicate"]]);
      await runWorker();
      await runWorker();
      expect(await refundsOf(ended.subscriptionId)).toEqual([[taken, "requested"]]);
      expect(razorpay.refunds.filter((r) => r === taken)).toEqual([taken]);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "4b-ii (round one, L4): a foreign payment whose window a newer press closed goes back, and we are told all the same",
    async () => {
      const a = await owner();
      const first = opened(await checkout(a.gymId, a.cookies, BIG));
      razorpay.paidWith = FOREIGN_CARD;
      // Paid in the instant the newer press cancels it.
      razorpay.duringNextCancel = (id) => {
        razorpay.authenticate(id);
        razorpay.paidWith = INDIAN_CARD;
        return Promise.resolve();
      };
      const second = opened(await checkout(a.gymId, a.cookies, BIG));
      expect((await signedWebhook(first.subscriptionId, "subscription.cancelled")).statusCode).toBe(200);
      await runWorker();
      await runWorker();
      expect((await paidRows(a.gymId)).map((r) => [r.provider_ref, r.status, r.cancel_reason])).toEqual([[first.subscriptionId, "expired", "foreign_card"]]);
      expect(reported.filter((m) => /is being refunded/.test(m))).toHaveLength(1);
      expect((await refundsOf(first.subscriptionId)).map((r) => r[1])).toEqual(["requested"]);
      razorpay.authenticate(second.subscriptionId);
      expect(JSON.parse((await sync(a.gymId, second.checkoutId, a.cookies)).body)).toMatchObject({ state: "paid" });
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "4b-ii: the api itself sends the alert to Sentry, with nothing about the business in it (round one: the wiring)",
    async () => {
      const sent: string[] = [];
      const recording = () => ({
        send: (envelope: unknown) => {
          sent.push(JSON.stringify(envelope));
          return Promise.resolve({ statusCode: 200 });
        },
        flush: () => Promise.resolve(true),
      });
      const alerting = await buildApp(loadConfig({ ...baseEnv, SENTRY_DSN: "https://public@sentry.example.invalid/1" }), { razorpayApi: razorpay, sentryTransport: recording });
      try {
        const a = await owner();
        const win = opened(await checkout(a.gymId, a.cookies, BIG));
        razorpay.paidWith = FOREIGN_CARD;
        razorpay.authenticate(win.subscriptionId);
        expect(JSON.parse((await post(`/v1/orgs/${a.gymId}/billing/checkouts/${win.checkoutId}/sync`, {}, a.cookies, {}, alerting)).body)).toEqual({ state: "foreign_card" });
        await Sentry.flush(2000);
        const alerts = sent.filter((s) => s.includes("card from outside India"));
        expect(alerts).toHaveLength(1);
        for (const secret of [a.gymId, a.userId, win.subscriptionId, win.checkoutId]) expect(alerts[0]).not.toContain(secret);
      } finally {
        await alerting.close();
        await Sentry.close(2000);
      }
    },
    TEST_TIMEOUT_MS,
  );

  it.each([
    [
      "a trial's first payment (converted)",
      async (a: { gymId: string; userId: string; cookies: Cookies }) => {
        await confirmOwnerOf(sql, a.gymId);
        expect((await post(`/v1/orgs/${a.gymId}/trial`, {}, a.cookies)).statusCode).toBe(200);
        const win = await trialWindow(a, BIG);
        razorpay.authenticate(win.subscriptionId);
        expect((await signedWebhook(win.subscriptionId, "subscription.authenticated")).statusCode).toBe(200);
        await runWorker();
        expect((await paidRows(a.gymId)).map((r) => r.status)).toEqual(["trialing"]);
        razorpay.paidWith = FOREIGN_CARD;
        razorpay.clock = razorpay.subs.get(win.subscriptionId)?.start_at ?? razorpay.clock;
        razorpay.charge(win.subscriptionId);
        return win.subscriptionId;
      },
    ],
    [
      "an overdue bill paid (recovered)",
      async (a: { gymId: string; userId: string; cookies: Cookies }) => {
        const win = opened(await checkout(a.gymId, a.cookies, BIG));
        razorpay.authenticate(win.subscriptionId);
        expect(JSON.parse((await sync(a.gymId, win.checkoutId, a.cookies)).body)).toMatchObject({ state: "paid" });
        razorpay.fail(win.subscriptionId);
        expect((await signedWebhook(win.subscriptionId, "subscription.pending")).statusCode).toBe(200);
        await runWorker();
        expect((await paidRows(a.gymId)).map((r) => r.status)).toEqual(["past_due"]);
        razorpay.paidWith = FOREIGN_CARD;
        // Razorpay's clock moves on, so this payment is the newest.
        razorpay.clock += 3600;
        razorpay.retrySucceeds(win.subscriptionId);
        return win.subscriptionId;
      },
    ],
    [
      "a plan paid after its grace ran out (reactivated)",
      async (a: { gymId: string; userId: string; cookies: Cookies }) => {
        const win = opened(await checkout(a.gymId, a.cookies, BIG));
        razorpay.authenticate(win.subscriptionId);
        expect(JSON.parse((await sync(a.gymId, win.checkoutId, a.cookies)).body)).toMatchObject({ state: "paid" });
        razorpay.fail(win.subscriptionId, "halted");
        expect((await signedWebhook(win.subscriptionId, "subscription.halted")).statusCode).toBe(200);
        await runWorker();
        await sql`UPDATE subscriptions SET past_due_since = now() - interval '3 days' WHERE owner_id = ${a.gymId} AND provider = 'razorpay'`;
        await runWorker();
        expect((await paidRows(a.gymId)).map((r) => [r.status, r.cancel_reason])).toEqual([["expired", "grace_expired"]]);
        razorpay.paidWith = FOREIGN_CARD;
        razorpay.clock += 3600;
        razorpay.chargeUnpaid(win.subscriptionId);
        return win.subscriptionId;
      },
    ],
  ] as const)(
    "4b-ii: a payment from outside India on a plan already the business's is reported, and the plan runs: %s",
    async (_name, arrive) => {
      const a = await owner();
      const ref = await arrive(a);
      reported.length = 0;
      expect((await signedWebhook(ref)).statusCode).toBe(200);
      await runWorker(2000);
      expect((await paidRows(a.gymId)).map((r) => [r.status, r.cancel_reason])).toEqual([["active", null]]);
      expect(reported).toHaveLength(1);
      expect(reported[0]).toMatch(/took a month of a running plan from a card from outside India/);
      expect(await refundsOf(ref)).toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "4b-ii (round one, L1): a later month Razorpay could not be asked about is reported too, once",
    async () => {
      const a = await owner();
      const win = opened(await checkout(a.gymId, a.cookies, BIG));
      razorpay.authenticate(win.subscriptionId);
      expect(JSON.parse((await sync(a.gymId, win.checkoutId, a.cookies)).body)).toMatchObject({ state: "paid" });
      razorpay.charge(win.subscriptionId);
      razorpay.paymentFailures = 1;
      expect((await signedWebhook(win.subscriptionId)).statusCode).toBe(200);
      await runWorker();
      await runWorker();
      expect(reported).toHaveLength(1);
      expect(reported[0]).toMatch(/did not say whether a payment came from outside India, and the plan runs/);
      expect((await paidRows(a.gymId)).map((r) => [r.status, r.cancel_reason])).toEqual([["active", null]]);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "4b-ii: a payment message nobody could act on for a day is reported to us when it is given up (round one, H1)",
    async () => {
      const a = await owner();
      const win = opened(await checkout(a.gymId, a.cookies, BIG));
      razorpay.authenticate(win.subscriptionId);
      expect((await signedWebhook(win.subscriptionId)).statusCode).toBe(200);
      await sql`UPDATE webhook_events SET tries = 11 WHERE provider = 'razorpay' AND payload->>'subscriptionId' = ${win.subscriptionId}`;
      razorpay.down = true;
      try {
        await runWorker();
      } finally {
        razorpay.down = false;
      }
      expect(reported).toHaveLength(1);
      expect(reported[0]).toMatch(/billing\.event_given_up/);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "4b-ii: a payment Razorpay cannot be asked about yet starts nothing and refunds nothing, and is asked again",
    async () => {
      const a = await owner();
      razorpay.clock = Math.floor(Date.now() / 1000);
      const win = opened(await checkout(a.gymId, a.cookies, BIG));
      razorpay.authenticate(win.subscriptionId);
      razorpay.paymentFailures = 1;
      expect(JSON.parse((await sync(a.gymId, win.checkoutId, a.cookies)).body)).toEqual({ state: "waiting" });
      expect(await paidRows(a.gymId)).toEqual([]);
      expect(await refundsOf(win.subscriptionId)).toEqual([]);
      expect(JSON.parse((await sync(a.gymId, win.checkoutId, a.cookies)).body)).toMatchObject({ state: "paid" });
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "4b-ii: a later month taken from a card from outside India is reported to us, and the business's plan is left running",
    async () => {
      const a = await owner();
      const win = opened(await checkout(a.gymId, a.cookies, BIG));
      razorpay.authenticate(win.subscriptionId);
      expect(JSON.parse((await sync(a.gymId, win.checkoutId, a.cookies)).body)).toMatchObject({ state: "paid" });
      reported.length = 0;
      // Razorpay takes a month's payment once that month begins.
      const nextMonth = () => {
        razorpay.clock = razorpay.subs.get(win.subscriptionId)?.current_end ?? razorpay.clock;
        razorpay.charge(win.subscriptionId);
      };
      nextMonth();
      expect((await signedWebhook(win.subscriptionId)).statusCode).toBe(200);
      await runWorker();
      expect(reported).toEqual([]);

      razorpay.paidWith = { international: true, card: { international: true } };
      nextMonth();
      expect((await signedWebhook(win.subscriptionId)).statusCode).toBe(200);
      await runWorker();
      expect(reported).toHaveLength(1);
      expect(reported[0]).toMatch(/card from outside India/);
      expect(reported[0]).not.toContain(a.gymId);
      expect((await paidRows(a.gymId)).map((r) => [r.status, r.cancel_reason])).toEqual([["active", null]]);
      expect(await refundsOf(win.subscriptionId)).toEqual([]);
      // Told again about the same month: once is enough.
      expect((await signedWebhook(win.subscriptionId)).statusCode).toBe(200);
      await runWorker();
      expect(reported).toHaveLength(1);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "WORST THING: a gym that pays in its free trial is charged now at the plan's own price, and gets its full size at once; the trial ends (Razorpay)",
    async () => {
      const a = await owner();
      await confirmOwnerOf(sql, a.gymId);
      expect((await post(`/v1/orgs/${a.gymId}/trial`, {}, a.cookies)).statusCode).toBe(200);
      const win = opened(await checkout(a.gymId, a.cookies, BIG));
      // No start date: Razorpay charges when the window is paid, never at the trial's end.
      expect(razorpay.created.at(-1)?.startAt ?? null).toBeNull();
      expect(razorpay.subs.get(win.subscriptionId)?.start_at ?? null).toBeNull();
      razorpay.authenticate(win.subscriptionId);
      expect((razorpay.invoices.get(win.subscriptionId) ?? []).map((i) => i.amount_paid)).toEqual([20000]);
      const synced = JSON.parse((await sync(a.gymId, win.checkoutId, a.cookies)).body) as { state: string };
      expect(synced).toMatchObject({ state: "paid", subscription: { status: "active", seatCap: 5000, nextSeatCap: null, paidThrough: "razorpay" } });
      const ownRow = (await sql<{ status: string; cancel_reason: string | null }[]>`
        SELECT status, cancel_reason FROM subscriptions WHERE owner_id = ${a.gymId} AND provider = 'none'`)[0];
      expect(ownRow).toEqual({ status: "expired", cancel_reason: "subscribed" });
      expect(await gymSeatCap(sql, a.gymId)).toBe(5000);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "4a-i: a business that pays through Razorpay during its trial gives its members the plan's scans at once, though their allowance was read a moment before",
    async () => {
      const a = await owner();
      await confirmOwnerOf(sql, a.gymId);
      expect((await post(`/v1/orgs/${a.gymId}/trial`, {}, a.cookies)).statusCode).toBe(200);
      // A member who is not the one paying: the sync clears the payer's own allowance anyway, so only hers shows the
      // business's members being cleared.
      const priya = await makeUser();
      await sql`INSERT INTO gym_members (gym_id, user_id) VALUES (${a.gymId}, ${priya.userId})`;
      const scans = async () => JSON.parse((await get("/v1/nutrition/photo-scans", priya.cookies)).body) as { window: string; limit: number };
      // Read, and so kept for a minute: the trial's 5 for the whole trial.
      expect(await scans()).toMatchObject({ window: "trial", limit: 5 });
      const win = opened(await checkout(a.gymId, a.cookies, BIG));
      razorpay.authenticate(win.subscriptionId);
      expect(JSON.parse((await sync(a.gymId, win.checkoutId, a.cookies)).body)).toMatchObject({ state: "paid" });
      // At once: BIG's own member document, which names no scans, so the plan's default of 3 a month.
      expect(await scans()).toMatchObject({ window: "month", limit: 3 });
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "a trial window not paid before the trial ends is told so, nothing charged",
    async () => {
      const a = await owner();
      await confirmOwnerOf(sql, a.gymId);
      expect((await post(`/v1/orgs/${a.gymId}/trial`, {}, a.cookies)).statusCode).toBe(200);
      const win = await trialWindow(a, SMALL);
      const sub = razorpay.subs.get(win.subscriptionId);
      if (sub === undefined) throw new Error("no subscription");
      razorpay.subs.set(win.subscriptionId, { ...sub, status: "expired", ended_at: sub.start_at });
      expect(JSON.parse((await sync(a.gymId, win.checkoutId, a.cookies)).body)).toEqual({ state: "trial_ended" });
      expect(await paidRows(a.gymId)).toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "a failed payment: past due, then after 2 days the console is read-only and names Razorpay's email; a payment opens it again",
    async () => {
      const a = await owner();
      const win = opened(await checkout(a.gymId, a.cookies, BIG));
      razorpay.authenticate(win.subscriptionId);
      await sync(a.gymId, win.checkoutId, a.cookies);

      razorpay.fail(win.subscriptionId);
      await signedWebhook(win.subscriptionId, "subscription.pending");
      await runWorker();
      expect((await paidRows(a.gymId)).map((r) => r.status)).toEqual(["past_due"]);
      await runWorker(2 * DAY_MS - 60_000);
      expect((await paidRows(a.gymId)).map((r) => r.status)).toEqual(["past_due"]);
      // Razorpay gives up retrying (halted) after the grace: still unpaid.
      razorpay.fail(win.subscriptionId, "halted");
      await signedWebhook(win.subscriptionId, "subscription.halted");
      // The sweep ends every gym's grace due, other test files' too: this gym's row is the proof.
      expect((await runWorker(2 * DAY_MS + 5000)).gracesEnded).toBeGreaterThanOrEqual(1);
      expect(await paidRows(a.gymId)).toEqual([{ status: "expired", provider_ref: win.subscriptionId, cancel_reason: "grace_expired" }]);
      expect(await sql`SELECT 1 FROM audit_log WHERE gym_id = ${a.gymId} AND action = 'billing.grace_ended'`).toHaveLength(1);
      expect(await myGym(a.gymId, a.cookies)).toMatchObject({ consoleReadOnly: true, paymentOverdue: true, paymentOverdueThrough: "razorpay" });
      // A second plan would charge twice: the overdue one is paid instead.
      expect(JSON.parse((await checkout(a.gymId, a.cookies, BIG)).body)).toMatchObject({ error: "payment_overdue" });

      // The card is changed on the halted plan: Razorpay says `active` but charges nothing
      // (its "Payment Retries" page), so the month is still owed and nothing opens.
      razorpay.changeCard(win.subscriptionId);
      await signedWebhook(win.subscriptionId, "subscription.activated");
      await runWorker(2 * DAY_MS + 10_000);
      expect(await paidRows(a.gymId)).toEqual([{ status: "expired", provider_ref: win.subscriptionId, cancel_reason: "grace_expired" }]);
      expect(await myGym(a.gymId, a.cookies)).toMatchObject({ consoleReadOnly: true, paymentOverdue: true });

      // The owed month is charged: everything opens again.
      razorpay.chargeUnpaid(win.subscriptionId);
      await signedWebhook(win.subscriptionId, "subscription.charged");
      await runWorker(2 * DAY_MS + 20_000);
      expect(await myGym(a.gymId, a.cookies)).toMatchObject({ consoleReadOnly: false, paymentOverdue: false, paymentOverdueThrough: null, subscription: { status: "active" } });
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "an Indian gym can pay online only where Razorpay is set up; its plan's size and payment page are not Paddle's",
    async () => {
      const a = await owner();
      expect(JSON.parse((await get(`/v1/orgs/${a.gymId}/plans`, a.cookies)).body)).toMatchObject({ payOnline: "available" });
      expect(JSON.parse((await get(`/v1/orgs/${a.gymId}/plans`, a.cookies, noRazorpay)).body)).toMatchObject({ payOnline: "unavailable" });
      const off = await post(`/v1/orgs/${a.gymId}/billing/checkout`, { planCode: BIG }, a.cookies, { "idempotency-key": "k-off" }, noRazorpay);
      expect(off.statusCode).toBe(503);

      const win = opened(await checkout(a.gymId, a.cookies, BIG));
      razorpay.authenticate(win.subscriptionId);
      await sync(a.gymId, win.checkoutId, a.cookies);
      expect(JSON.parse((await post(`/v1/orgs/${a.gymId}/billing/portal`, {}, a.cookies)).body)).toMatchObject({ error: "paid_through_razorpay" });
      const size = await post(`/v1/orgs/${a.gymId}/billing/size`, { planCode: SMALL }, a.cookies, { "idempotency-key": "k-size" });
      expect(JSON.parse(size.body)).toMatchObject({ error: "paid_through_razorpay" });
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "WORST THING: a trial paid for through Razorpay is never ended by the nightly trial check, however late its first charge arrives, nor can its country move its money",
    async () => {
      const a = await owner();
      await confirmOwnerOf(sql, a.gymId);
      expect((await post(`/v1/orgs/${a.gymId}/trial`, {}, a.cookies)).statusCode).toBe(200);
      const win = await trialWindow(a, BIG);
      razorpay.authenticate(win.subscriptionId);
      await sync(a.gymId, win.checkoutId, a.cookies);
      const firstCharge = (razorpay.subs.get(win.subscriptionId)?.start_at ?? 0) * 1000;
      // A bank mandate's first debit is confirmed a day or more after the trial's end.
      const swept = await expireLapsedGymTrials({ sql, log: silent }, { now: new Date(firstCharge + DAY_MS), gymIds: [a.gymId] });
      expect(swept.expired).toBe(0);
      expect((await paidRows(a.gymId)).map((r) => r.status)).toEqual(["trialing"]);
      expect(await myGym(a.gymId, a.cookies)).toMatchObject({ consoleReadOnly: false });
      expect(JSON.parse((await patch(`/v1/orgs/${a.gymId}`, { country: "US" }, a.cookies)).body)).toMatchObject({ error: "currency_locked" });
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "WORST THING: a Razorpay plan charged while the gym already pays for another is cancelled, and that charge refunded, never an earlier month",
    async () => {
      const a = await owner();
      const first = opened(await checkout(a.gymId, a.cookies, BIG));
      razorpay.authenticate(first.subscriptionId);
      await sync(a.gymId, first.checkoutId, a.cookies);
      const honestMonth = razorpay.invoices.get(first.subscriptionId)?.[0]?.payment_id;
      // The first plan's row ends (as the old trial check could end one) after its month was paid.
      await sql`
        UPDATE subscriptions SET status = 'expired', ended_at = to_timestamp(${razorpay.clock + 3600})
        WHERE provider_ref = ${first.subscriptionId}`;
      const second = opened(await checkout(a.gymId, a.cookies, BIG));
      razorpay.authenticate(second.subscriptionId);
      expect(JSON.parse((await sync(a.gymId, second.checkoutId, a.cookies)).body)).toMatchObject({ state: "paid" });

      // Razorpay charges the first plan's next month anyway.
      razorpay.clock += 31 * 24 * 3600;
      const late = razorpay.charge(first.subscriptionId);
      await signedWebhook(first.subscriptionId);
      await runWorker();
      expect(razorpay.cancelled).toContain(first.subscriptionId);
      expect(razorpay.refunds).toContain(late);
      expect(razorpay.refunds).not.toContain(honestMonth);
      expect((await paidRows(a.gymId)).map((r) => [r.provider_ref, r.status])).toEqual([
        [first.subscriptionId, "expired"],
        [second.subscriptionId, "active"],
      ]);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "WORST THING: an out-of-date answer about a gym's only plan never cancels or refunds it",
    async () => {
      const a = await owner();
      const win = opened(await checkout(a.gymId, a.cookies, BIG));
      razorpay.authenticate(win.subscriptionId);
      await sync(a.gymId, win.checkoutId, a.cookies);
      const live = razorpay.subs.get(win.subscriptionId);
      if (live === undefined) throw new Error("no subscription");
      // Razorpay hands a later ask an older state ("authenticated") than the one written.
      razorpay.subs.set(win.subscriptionId, { ...live, status: "authenticated" });
      await signedWebhook(win.subscriptionId, "subscription.authenticated");
      await runWorker();
      razorpay.subs.set(win.subscriptionId, live);
      expect(razorpay.cancelled).not.toContain(win.subscriptionId);
      expect(await sql`SELECT 1 FROM billing_refunds WHERE subscription_ref = ${win.subscriptionId}`).toHaveLength(0);
      expect((await paidRows(a.gymId)).map((r) => r.status)).toEqual(["active"]);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "a failed payment that Razorpay's own retry takes within the grace keeps the gym open",
    async () => {
      const a = await owner();
      const win = opened(await checkout(a.gymId, a.cookies, BIG));
      razorpay.authenticate(win.subscriptionId);
      await sync(a.gymId, win.checkoutId, a.cookies);
      razorpay.fail(win.subscriptionId);
      await signedWebhook(win.subscriptionId, "subscription.pending");
      await runWorker();
      expect((await paidRows(a.gymId)).map((r) => r.status)).toEqual(["past_due"]);
      // The retry takes the same month's charge: its invoice is paid, no new one made.
      razorpay.retrySucceeds(win.subscriptionId);
      await signedWebhook(win.subscriptionId, "subscription.charged");
      await runWorker(60_000);
      expect((await paidRows(a.gymId)).map((r) => r.status)).toEqual(["active"]);
      expect(await myGym(a.gymId, a.cookies)).toMatchObject({ consoleReadOnly: false, paymentOverdue: false });
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "an answer asked for earlier never overwrites one asked for later, however slowly it arrives",
    async () => {
      const a = await owner();
      const win = opened(await checkout(a.gymId, a.cookies, BIG));
      razorpay.authenticate(win.subscriptionId);
      await sync(a.gymId, win.checkoutId, a.cookies);
      let tick = Date.now() + 5000;
      const deps = { sql, redis: createMemoryRedis(), paddle: null, razorpay: { api: razorpay, keyId: KEY_ID }, log: silent, now: () => new Date((tick += 1000)) };
      razorpay.fail(win.subscriptionId);
      await applyRazorpaySubscription(deps, win.subscriptionId);
      expect((await paidRows(a.gymId)).map((r) => r.status)).toEqual(["past_due"]);
      // A worker asks and its answer ("pending") is slow; meanwhile the retry is paid and a
      // second ask writes that. The slow answer lands last and must not undo it.
      razorpay.duringNextGet = async () => {
        razorpay.chargeUnpaid(win.subscriptionId);
        await applyRazorpaySubscription(deps, win.subscriptionId);
      };
      await applyRazorpaySubscription(deps, win.subscriptionId);
      expect((await paidRows(a.gymId)).map((r) => r.status)).toEqual(["active"]);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "a Razorpay event is kept once, however often it is delivered: by Razorpay's id, else by the body itself",
    async () => {
      const a = await owner();
      const win = opened(await checkout(a.gymId, a.cookies, BIG));
      const eventId = `evt_${randomBytes(7).toString("hex")}`;
      for (let i = 0; i < 3; i++) expect((await signedWebhook(win.subscriptionId, "subscription.charged", WEBHOOK_SECRET, eventId)).statusCode).toBe(200);
      expect(await sql`SELECT 1 FROM webhook_events WHERE provider = 'razorpay' AND event_id = ${`evt:${eventId}`}`).toHaveLength(1);
      // Razorpay's id header is not signed: one shaped like the worker's own re-read takes nothing from it.
      const due = `due:${win.subscriptionId}:${String(Math.floor(Date.now() / (15 * 60 * 1000)))}`;
      expect((await signedWebhook(win.subscriptionId, "subscription.charged", WEBHOOK_SECRET, due)).statusCode).toBe(200);
      expect(await sql`SELECT 1 FROM webhook_events WHERE provider = 'razorpay' AND event_id = ${due}`).toHaveLength(0);

      const raw = JSON.stringify({ entity: "event", event: "subscription.pending", payload: { subscription: { entity: { id: win.subscriptionId } } } });
      const unnamed = () =>
        api().inject({
          method: "POST",
          url: "/v1/webhooks/razorpay",
          remoteAddress: nextIp(),
          headers: { "content-type": "application/json", "x-razorpay-signature": createHmac("sha256", WEBHOOK_SECRET).update(raw).digest("hex") },
          payload: raw,
        });
      expect((await unnamed()).statusCode).toBe(200);
      expect((await unnamed()).statusCode).toBe(200);
      const byBody = `body:${createHash("sha256").update(raw).digest("hex")}`;
      expect(await sql`SELECT 1 FROM webhook_events WHERE provider = 'razorpay' AND event_id = ${byBody}`).toHaveLength(1);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "a webhook with no signature of Razorpay's shape is refused before its body is read, and a body over 64 KB is refused even signed",
    async () => {
      const big = JSON.stringify({ entity: "event", event: "subscription.charged", pad: "x".repeat(70 * 1024) });
      const send = (headers: Record<string, string>) =>
        api().inject({ method: "POST", url: "/v1/webhooks/razorpay", remoteAddress: nextIp(), headers: { "content-type": "application/json", ...headers }, payload: big });
      expect((await send({})).statusCode).toBe(401);
      expect((await send({ "x-razorpay-signature": "ABC" })).statusCode).toBe(401);
      expect((await send({ "x-razorpay-signature": createHmac("sha256", WEBHOOK_SECRET).update(big).digest("hex") })).statusCode).toBe(413);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "a gym paying on a Razorpay plan is still followed after its price's Razorpay plan is replaced",
    async () => {
      const a = await owner();
      const win = opened(await checkout(a.gymId, a.cookies, BIG));
      razorpay.authenticate(win.subscriptionId);
      await sync(a.gymId, win.checkoutId, a.cookies);
      const replacement = razorpay.addPlan(25000);
      await sql`UPDATE plans SET razorpay_plan_id = ${replacement} WHERE code = ${BIG}`;
      try {
        razorpay.fail(win.subscriptionId);
        await signedWebhook(win.subscriptionId, "subscription.pending");
        await runWorker();
        expect((await paidRows(a.gymId)).map((r) => r.status)).toEqual(["past_due"]);
      } finally {
        await sql`UPDATE plans SET razorpay_plan_id = ${BIG_PLAN} WHERE code = ${BIG}`;
      }
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "Razorpay's window gets the OWNER's email, whoever of the billing staff opens it; and a gym leaving India drops the mobile",
    async () => {
      const owner1 = await makeUser();
      const created = await createGym(owner1.cookies, { billingMobile: "70123 45678" });
      const gymId = (JSON.parse(created.body) as { org: { id: string } }).org.id;
      await confirmOwnerOf(sql, gymId);
      expect((await post(`/v1/orgs/${gymId}/trial`, {}, owner1.cookies)).statusCode).toBe(200);
      const ownerEmail = (await sql<{ email: string }[]>`SELECT email FROM users WHERE id = ${owner1.userId}`)[0]?.email;
      const clerk = await makeUser();
      await addStaff(gymId, clerk.userId, "manager", ["members.read", "billing.manage"]);
      expect(opened(await checkout(gymId, clerk.cookies, BIG))).toMatchObject({ email: ownerEmail, contact: "+917012345678" });

      const leaving = await patch(`/v1/orgs/${gymId}`, { country: "US" }, owner1.cookies);
      expect(leaving.statusCode).toBe(200);
      expect((await sql`SELECT billing_mobile FROM gyms WHERE id = ${gymId}`)[0]).toEqual({ billing_mobile: null });
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "an owner's stored email the console can't read back is left out, and Razorpay's window asks for it; the reply still reads",
    async () => {
      const odd = await owner();
      // A dot before the @, as a migrated or Google account may hold.
      await sql`UPDATE users SET email = ${`billing-rzp-odd-${String(seq++)}.@example.com`} WHERE id = ${odd.userId}`;
      const res = await checkout(odd.gymId, odd.cookies, BIG);
      expect(res.statusCode).toBe(200);
      const reply: unknown = JSON.parse(res.body);
      expect(reply).toMatchObject({ provider: "razorpay", email: null });
      expect(orgCheckoutResponseSchema.safeParse(reply).success).toBe(true);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "nobody but the gym's billing staff can open a window or ask after one",
    async () => {
      const a = await owner();
      const stranger = await makeUser();
      expect([403, 404]).toContain((await checkout(a.gymId, stranger.cookies, BIG)).statusCode);
      const win = opened(await checkout(a.gymId, a.cookies, BIG));
      expect([403, 404]).toContain((await sync(a.gymId, win.checkoutId, stranger.cookies)).statusCode);
      expect((await post(`/v1/orgs/${a.gymId}/billing/checkout`, { planCode: 7 }, a.cookies, { "idempotency-key": "k-bad" })).statusCode).toBe(400);
    },
    TEST_TIMEOUT_MS,
  );

  // ── 1d-ii: a plan paid through Razorpay, managed from the console ──────────────

  const HOUR_MS = 60 * 60 * 1000;
  const put = (path: string, cookies: Cookies) => api().inject({ method: "PUT", url: path, remoteAddress: nextIp(), headers: { "content-type": "application/json" }, cookies, payload: "{}" });
  const del = (path: string, cookies: Cookies) => api().inject({ method: "DELETE", url: path, remoteAddress: nextIp(), cookies });
  const cancelPlan = (gymId: string, cookies: Cookies) => put(`/v1/orgs/${gymId}/billing/cancel`, cookies);
  const keepPlan = (gymId: string, cookies: Cookies) => del(`/v1/orgs/${gymId}/billing/cancel`, cookies);
  const payLink = (gymId: string, cookies: Cookies) => post(`/v1/orgs/${gymId}/billing/razorpay/pay`, {}, cookies);
  const method = (gymId: string, cookies: Cookies) => post(`/v1/orgs/${gymId}/billing/razorpay/method`, {}, cookies);
  const refresh = (gymId: string, cookies: Cookies) => post(`/v1/orgs/${gymId}/billing/razorpay/refresh`, {}, cookies);
  const planRow = async (gymId: string) =>
    (
      await sql<{ status: string; cancel_at_period_end: boolean; cancel_sent_at: Date | null; current_period_end: Date | null; ended_at: Date | null }[]>`
        SELECT status, cancel_at_period_end, cancel_sent_at, current_period_end, ended_at FROM subscriptions
        WHERE owner_type = 'gym' AND owner_id = ${gymId} AND provider = 'razorpay' ORDER BY created_at DESC LIMIT 1`
    )[0];
  /** A gym on a paid month through Razorpay, its month started a day ago (Razorpay's clock is set
   *  from now, so the month's end is ahead of the worker's clock whatever day the suite runs; a
   *  day back, so the first payment is never in the same second as a test's Cancel). */
  const paidPlan = async () => {
    razorpay.clock = Math.floor(Date.now() / 1000) - 24 * 60 * 60;
    const a = await owner();
    const win = opened(await checkout(a.gymId, a.cookies, BIG));
    razorpay.authenticate(win.subscriptionId);
    expect(JSON.parse((await sync(a.gymId, win.checkoutId, a.cookies)).body)).toMatchObject({ state: "paid" });
    const end = (await planRow(a.gymId))?.current_period_end;
    if (end === null || end === undefined) throw new Error("no period end");
    return { ...a, sub: win.subscriptionId, end };
  };
  /** The worker run this long before (negative) or after the plan's month ends. */
  const runAt = (end: Date, fromEnd: number) => runWorker(end.getTime() + fromEnd - Date.now());
  /** Razorpay's month for this plan ends `ms` from now; the console's refresh writes it. */
  const endsIn = async (p: { gymId: string; sub: string; cookies: Cookies }, ms: number) => {
    const s = razorpay.subs.get(p.sub);
    if (s === undefined) throw new Error("no subscription");
    const end = Math.floor((Date.now() + ms) / 1000);
    razorpay.subs.set(p.sub, { ...s, current_end: end, charge_at: end });
    expect((await refresh(p.gymId, p.cookies)).statusCode).toBe(204);
    return new Date(end * 1000);
  };

  it(
    "WORST THING: Cancel plan never ends a gym's plan before the month it paid for ends, and nobody but its own billing staff can cancel, pay or change it",
    async () => {
      const a = await paidPlan();
      const b = await paidPlan();
      const trainer = await makeUser();
      const manager = await makeUser();
      await addStaff(a.gymId, trainer.userId, "trainer", ["members.read", "codes.invite"]);
      await addStaff(a.gymId, manager.userId, "manager", ["members.read", "org.manage"]);
      for (const [who, status] of [
        [b, 404],
        [trainer, 403],
        [manager, 403],
      ] as const) {
        expect((await cancelPlan(a.gymId, who.cookies)).statusCode).toBe(status);
        expect((await keepPlan(a.gymId, who.cookies)).statusCode).toBe(status);
        expect((await payLink(a.gymId, who.cookies)).statusCode).toBe(status);
        expect((await method(a.gymId, who.cookies)).statusCode).toBe(status);
        expect((await refresh(a.gymId, who.cookies)).statusCode).toBe(status);
      }
      expect(await planRow(a.gymId)).toMatchObject({ status: "active", cancel_at_period_end: false });

      // The owner cancels: the plan is the gym's to the end of the month it paid for.
      const res = await cancelPlan(a.gymId, a.cookies);
      expect(res.statusCode).toBe(200);
      expect(JSON.parse(res.body)).toMatchObject({
        subscription: {
          status: "active",
          cancelAtPeriodEnd: true,
          currentPeriodEnd: a.end.toISOString(),
          keepUntil: new Date(a.end.getTime() - 3 * HOUR_MS).toISOString(),
          seatCap: 5000,
        },
      });
      expect(await planRow(b.gymId)).toMatchObject({ status: "active", cancel_at_period_end: false });
      expect(razorpay.endAtCycleEnd.has(a.sub)).toBe(false);

      // Razorpay's record of it, still `active` as the real one stays, changes nothing; nor do
      // the worker's runs until the hours before the end.
      expect((await signedWebhook(a.sub, "subscription.charged")).statusCode).toBe(200);
      await runWorker();
      await runAt(a.end, -DAY_MS);
      expect(await planRow(a.gymId)).toMatchObject({ status: "active", cancel_at_period_end: true, cancel_sent_at: null });
      expect(razorpay.endAtCycleEnd.has(a.sub)).toBe(false);
      expect(await myGym(a.gymId, a.cookies)).toMatchObject({ consoleReadOnly: false, subscription: { status: "active", cancelAtPeriodEnd: true } });
      expect(await gymSeatCap(sql, a.gymId)).toBe(5000);

      // Two hours before the end it goes to Razorpay, to end with the month; still the gym's.
      await runAt(a.end, -2 * HOUR_MS);
      expect(razorpay.endAtCycleEnd.has(a.sub)).toBe(true);
      expect(razorpay.cancelled).not.toContain(a.sub);
      expect(await planRow(a.gymId)).toMatchObject({ status: "active", cancel_at_period_end: true });
      expect((await myGym(a.gymId, a.cookies))?.subscription).toMatchObject({ status: "active", keepUntil: null });

      // Razorpay ends it when the month ends, and so does the gym's plan.
      razorpay.endCycle(a.sub);
      await signedWebhook(a.sub, "subscription.cancelled");
      await runAt(a.end, 60_000);
      expect(await planRow(a.gymId)).toMatchObject({ status: "expired" });
      expect((await myGym(a.gymId, a.cookies))?.subscription).toBeNull();
      // The other gym was never touched.
      expect(await planRow(b.gymId)).toMatchObject({ status: "active", cancel_at_period_end: false });
      expect(razorpay.endAtCycleEnd.has(b.sub)).toBe(false);
      expect(await sql`SELECT 1 FROM audit_log WHERE gym_id = ${a.gymId} AND action = 'billing.cancel_requested' AND actor_user_id = ${a.userId}`).toHaveLength(1);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "Keep my plan undoes a cancel until it goes to Razorpay, then says it is too late",
    async () => {
      const a = await paidPlan();
      expect((await cancelPlan(a.gymId, a.cookies)).statusCode).toBe(200);
      const kept = await keepPlan(a.gymId, a.cookies);
      expect(JSON.parse(kept.body)).toMatchObject({ subscription: { cancelAtPeriodEnd: false, keepUntil: null } });
      expect(await sql`SELECT action FROM audit_log WHERE gym_id = ${a.gymId} AND action LIKE 'billing.cancel_%' AND actor_user_id = ${a.userId} ORDER BY at, id`).toEqual([
        { action: "billing.cancel_requested" },
        { action: "billing.cancel_withdrawn" },
      ]);
      // Kept: nothing goes to Razorpay, and the month renews.
      await runAt(a.end, -2 * HOUR_MS);
      expect(razorpay.endAtCycleEnd.has(a.sub)).toBe(false);
      razorpay.clock = Math.floor(a.end.getTime() / 1000);
      razorpay.endCycle(a.sub);
      await signedWebhook(a.sub, "subscription.charged");
      await runAt(a.end, 60_000);
      const renewed = await planRow(a.gymId);
      expect(renewed).toMatchObject({ status: "active", cancel_at_period_end: false });
      expect(renewed?.current_period_end?.getTime()).toBeGreaterThan(a.end.getTime());

      // Cancelled with under three hours left: it goes to Razorpay at once, and can't be kept.
      // (Another gym: this one's last answer was written by a worker run a month ahead.)
      const c = await paidPlan();
      await endsIn(c, 2 * HOUR_MS);
      const late = JSON.parse((await cancelPlan(c.gymId, c.cookies)).body) as { subscription: { keepUntil: string | null; cancelAtPeriodEnd: boolean } };
      expect(late.subscription).toMatchObject({ cancelAtPeriodEnd: true, keepUntil: null });
      expect(razorpay.endAtCycleEnd.has(c.sub)).toBe(true);
      const refused = await keepPlan(c.gymId, c.cookies);
      expect(refused.statusCode).toBe(409);
      expect(JSON.parse(refused.body)).toMatchObject({ error: "cancel_sent" });
      expect((JSON.parse(refused.body) as { message: string }).message).toMatch(/^Your plan ends on .+, and it's too close to then to keep it\./);
      expect(await planRow(c.gymId)).toMatchObject({ status: "active", cancel_at_period_end: true });
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "within the last three hours Keep my plan is refused even before the cancel is sent, and a cancel Razorpay refuses is sent again",
    async () => {
      const a = await paidPlan();
      expect((await cancelPlan(a.gymId, a.cookies)).statusCode).toBe(200);
      await endsIn(a, 2 * HOUR_MS);
      // The worker has not run yet: the cancel is still ours alone, but too close to send late.
      expect(await planRow(a.gymId)).toMatchObject({ cancel_sent_at: null });
      expect((await keepPlan(a.gymId, a.cookies)).statusCode).toBe(409);

      razorpay.down = true;
      try {
        const run = await runWorker();
        expect(run.cancels).toMatchObject({ sent: 0, failed: 1 });
      } finally {
        razorpay.down = false;
      }
      expect(await planRow(a.gymId)).toMatchObject({ cancel_at_period_end: true, cancel_sent_at: null });
      expect((await keepPlan(a.gymId, a.cookies)).statusCode).toBe(409);
      expect((await runWorker()).cancels).toMatchObject({ sent: 1, failed: 0 });
      expect(razorpay.endAtCycleEnd.has(a.sub)).toBe(true);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "two workers at once send a cancel once; two presses at once set it once",
    async () => {
      const a = await paidPlan();
      const [one, two] = await Promise.all([cancelPlan(a.gymId, a.cookies), cancelPlan(a.gymId, a.cookies)]);
      expect([one.statusCode, two.statusCode]).toEqual([200, 200]);
      expect(await sql`SELECT 1 FROM audit_log WHERE gym_id = ${a.gymId} AND action = 'billing.cancel_requested'`).toHaveLength(1);

      const asked: string[] = [];
      const real = razorpay.cancelSubscriptionAtCycleEnd.bind(razorpay);
      razorpay.cancelSubscriptionAtCycleEnd = (id: string) => {
        asked.push(id);
        return real(id);
      };
      try {
        await Promise.all([runAt(a.end, -2 * HOUR_MS), runAt(a.end, -2 * HOUR_MS)]);
        // An hour later, as a real run would be: the cancel is sent, so it is not sent again. Run
        // together with the two above, it saw their claim as an hour old with no answer written,
        // and sent it again on purpose (4b-vi-b), which failed this test now and then.
        await runAt(a.end, -HOUR_MS);
      } finally {
        razorpay.cancelSubscriptionAtCycleEnd = real;
      }
      expect(asked.filter((id) => id === a.sub)).toHaveLength(1);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "a cancel claimed by a run that stopped before sending it is sent when the month ends, so Razorpay charges no month after it",
    async () => {
      const a = await paidPlan();
      expect((await cancelPlan(a.gymId, a.cookies)).statusCode).toBe(200);
      // A run claims the cancel two hours before the end, then dies before asking Razorpay.
      const claimed = await claimCancelsToSend(sql, { now: new Date(a.end.getTime() - 2 * HOUR_MS), leadMs: 3 * HOUR_MS, limit: 50, gymId: a.gymId });
      expect(claimed.map((c) => c.subscriptionRef)).toEqual([a.sub]);
      // An hour later its answer was never written down: it is sent again (4b-vi-b).
      await runAt(a.end, -HOUR_MS);
      expect(razorpay.endAtCycleEnd.has(a.sub)).toBe(true);
      // The month is over: the plan ends here, and is ended at Razorpay too.
      await runAt(a.end, 60_000);
      expect(await planRow(a.gymId)).toMatchObject({ status: "expired", cancel_at_period_end: true });
      expect(razorpay.subs.get(a.sub)?.status).toBe("cancelled");
      expect(await sql`SELECT 1 FROM billing_refunds WHERE gym_id = ${a.gymId}`).toHaveLength(0);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "a second plan set aside whose cancel Razorpay does not take is asked again until Razorpay has ended it",
    async () => {
      const a = await owner();
      const first = opened(await checkout(a.gymId, a.cookies, BIG));
      const second = opened(await checkout(a.gymId, a.cookies, BIG));
      razorpay.authenticate(second.subscriptionId);
      expect(JSON.parse((await sync(a.gymId, second.checkoutId, a.cookies)).body)).toMatchObject({ state: "paid" });
      // The first window was paid anyway, in the instant before Razorpay cancelled it.
      const firstSub = razorpay.subs.get(first.subscriptionId);
      if (firstSub === undefined) throw new Error("no first subscription");
      razorpay.subs.set(first.subscriptionId, { ...firstSub, status: "created", ended_at: null });
      razorpay.authenticate(first.subscriptionId);
      await signedWebhook(first.subscriptionId);
      razorpay.cancelFailures = 1;
      await runWorker();
      expect(razorpay.subs.get(first.subscriptionId)?.status).toBe("active");
      // The event is asked again after its wait, and the cancel taken then.
      await runWorker(2 * 60_000);
      expect(razorpay.subs.get(first.subscriptionId)?.status).toBe("cancelled");
      expect(razorpay.refunds).toContain(razorpay.invoices.get(first.subscriptionId)?.[0]?.payment_id);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "a month Razorpay charges after a cancel — the worker was down — ends the plan at its paid end and is refunded in full",
    async () => {
      const a = await paidPlan();
      const firstPayment = razorpay.invoices.get(a.sub)?.[0]?.payment_id;
      expect((await cancelPlan(a.gymId, a.cookies)).statusCode).toBe(200);
      // No worker ran before the end, so Razorpay was never told and charges the next month.
      razorpay.clock = Math.floor(a.end.getTime() / 1000);
      razorpay.endCycle(a.sub);
      const lateInvoice = razorpay.invoices.get(a.sub)?.at(-1);
      expect(lateInvoice?.status).toBe("paid");
      await signedWebhook(a.sub, "subscription.charged");
      await runAt(a.end, 10 * 60_000);
      expect(await planRow(a.gymId)).toMatchObject({ status: "expired", cancel_at_period_end: true });
      expect(razorpay.cancelled).toContain(a.sub);
      expect(await sql`SELECT transaction_ref, reason FROM billing_refunds WHERE gym_id = ${a.gymId}`).toEqual([
        { transaction_ref: lateInvoice?.payment_id, reason: "cancelled" },
      ]);
      expect(razorpay.refunds).toContain(lateInvoice?.payment_id);
      expect(razorpay.refunds).not.toContain(firstPayment);
      expect((await myGym(a.gymId, a.cookies))?.subscription).toBeNull();
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "a plan set to end ends when its month does even if Razorpay's webhook never comes",
    async () => {
      const a = await paidPlan();
      expect((await cancelPlan(a.gymId, a.cookies)).statusCode).toBe(200);
      // One run past the end: the cancel is sent, then the plan is read and ended.
      const run = await runAt(a.end, 60_000);
      expect(run.cancels).toMatchObject({ sent: 1, ended: 1 });
      expect(await planRow(a.gymId)).toMatchObject({ status: "expired" });
      expect(await sql`SELECT 1 FROM billing_refunds WHERE gym_id = ${a.gymId}`).toHaveLength(0);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "a paid trial set to end is ended at Razorpay before its first charge, yet stays the gym's until the trial's last day",
    async () => {
      razorpay.clock = Math.floor(Date.now() / 1000);
      const a = await owner();
      await confirmOwnerOf(sql, a.gymId);
      expect((await post(`/v1/orgs/${a.gymId}/trial`, {}, a.cookies)).statusCode).toBe(200);
      const t = await trialWindow(a, BIG);
      razorpay.authenticate(t.subscriptionId);
      await sync(a.gymId, t.checkoutId, a.cookies);
      const row = await planRow(a.gymId);
      expect(row).toMatchObject({ status: "trialing" });
      const end = row?.current_period_end;
      if (end === null || end === undefined) throw new Error("no trial end");

      expect(JSON.parse((await cancelPlan(a.gymId, a.cookies)).body)).toMatchObject({ subscription: { status: "trialing", cancelAtPeriodEnd: true } });
      await runAt(end, -2 * HOUR_MS);
      // Razorpay takes no month-end cancel before a first charge: it is cancelled now.
      expect(razorpay.cancelled).toContain(t.subscriptionId);
      await signedWebhook(t.subscriptionId, "subscription.cancelled");
      await runAt(end, -HOUR_MS);
      expect(await planRow(a.gymId)).toMatchObject({ status: "trialing", cancel_at_period_end: true });
      expect((await myGym(a.gymId, a.cookies))?.subscription).toMatchObject({ status: "trialing", cancelAtPeriodEnd: true });
      await runAt(end, 60_000);
      expect(await planRow(a.gymId)).toMatchObject({ status: "expired" });
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "Pay now opens Razorpay's page for the oldest bill owed, of this gym's plan only; paid, the plan opens again",
    async () => {
      const a = await paidPlan();
      const b = await paidPlan();
      expect(JSON.parse((await payLink(a.gymId, a.cookies)).body)).toMatchObject({ error: "nothing_owed" });
      razorpay.fail(a.sub);
      razorpay.fail(b.sub);
      await refresh(a.gymId, a.cookies);
      expect(await planRow(a.gymId)).toMatchObject({ status: "past_due" });
      const owed = razorpay.invoices.get(a.sub)?.find((i) => i.status === "issued");
      const link = await payLink(a.gymId, a.cookies);
      expect(link.statusCode).toBe(200);
      expect(link.headers["cache-control"]).toBe("no-store");
      expect(JSON.parse(link.body)).toEqual({ url: owed?.short_url });
      const bOwed = razorpay.invoices.get(b.sub)?.find((i) => i.status === "issued");
      expect(link.body).not.toContain(String(bOwed?.short_url));

      // Paid from its page: Razorpay may still say `pending`, and its own invoice says paid.
      razorpay.payInvoice(owed?.id ?? "");
      expect(razorpay.subs.get(a.sub)?.status).toBe("pending");
      expect((await refresh(a.gymId, a.cookies)).statusCode).toBe(204);
      expect(await planRow(a.gymId)).toMatchObject({ status: "active" });
      expect(JSON.parse((await payLink(a.gymId, a.cookies)).body)).toMatchObject({ error: "nothing_owed" });
      expect(await planRow(b.gymId)).toMatchObject({ status: "active" });
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "a gym whose grace ran out pays its bills oldest first from the read-only console, and opens again only when none is owed",
    async () => {
      const a = await paidPlan();
      razorpay.fail(a.sub);
      await refresh(a.gymId, a.cookies);
      // Three days on, the grace has run out (the run writes no answer of Razorpay's).
      await runWorker(3 * DAY_MS);
      razorpay.fail(a.sub, "halted");
      razorpay.billUncharged(a.sub);
      expect(await myGym(a.gymId, a.cookies)).toMatchObject({ consoleReadOnly: true, paymentOverdue: true, paymentOverdueThrough: "razorpay" });
      const [first, second] = (razorpay.invoices.get(a.sub) ?? []).filter((i) => i.status === "issued");
      expect(JSON.parse((await payLink(a.gymId, a.cookies)).body)).toEqual({ url: first?.short_url });

      // A new card makes Razorpay's plan `active` but pays no bill: still overdue.
      expect(JSON.parse((await method(a.gymId, a.cookies)).body)).toMatchObject({ subscriptionId: a.sub });
      razorpay.changeCard(a.sub);
      await refresh(a.gymId, a.cookies);
      expect(await myGym(a.gymId, a.cookies)).toMatchObject({ consoleReadOnly: true, paymentOverdue: true });

      razorpay.payInvoice(first?.id ?? "");
      await refresh(a.gymId, a.cookies);
      expect(await myGym(a.gymId, a.cookies)).toMatchObject({ consoleReadOnly: true });
      expect(JSON.parse((await payLink(a.gymId, a.cookies)).body)).toEqual({ url: second?.short_url });
      razorpay.payInvoice(second?.id ?? "");
      await refresh(a.gymId, a.cookies);
      expect(await myGym(a.gymId, a.cookies)).toMatchObject({ consoleReadOnly: false, paymentOverdue: false, subscription: { status: "active" } });
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "a halted plan whose newest bill is paid from its page counts as paid; one whose newest bill is in a state we don't know does not",
    async () => {
      const a = await paidPlan();
      razorpay.fail(a.sub, "halted");
      const list = razorpay.invoices.get(a.sub) ?? [];
      const last = list.at(-1);
      if (last === undefined) throw new Error("no invoice");
      list[list.length - 1] = { ...last, status: "expired" };
      await refresh(a.gymId, a.cookies);
      expect(await planRow(a.gymId)).toMatchObject({ status: "past_due" });
      razorpay.billUncharged(a.sub);
      const newest = (razorpay.invoices.get(a.sub) ?? []).at(-1);
      razorpay.payInvoice(newest?.id ?? "");
      await refresh(a.gymId, a.cookies);
      expect(await planRow(a.gymId)).toMatchObject({ status: "active" });
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "a bill paid from its own page reaches the gym through Razorpay's invoice webhook",
    async () => {
      const a = await paidPlan();
      razorpay.fail(a.sub, "halted");
      await refresh(a.gymId, a.cookies);
      const owed = razorpay.invoices.get(a.sub)?.find((i) => i.status === "issued");
      razorpay.payInvoice(owed?.id ?? "");
      const raw = JSON.stringify({ entity: "event", event: "invoice.paid", payload: { invoice: { entity: { id: owed?.id, subscription_id: a.sub } } } });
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
      expect(await sql`SELECT 1 FROM webhook_events WHERE provider = 'razorpay' AND payload->>'subscriptionId' = ${a.sub} AND payload->>'type' = 'invoice.paid'`).toHaveLength(1);
      await runWorker();
      expect(await planRow(a.gymId)).toMatchObject({ status: "active" });
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "Update payment method hands Razorpay's window THIS gym's plan, filled in with the owner's details, to its billing staff",
    async () => {
      const a = await paidPlan();
      const clerk = await makeUser();
      await addStaff(a.gymId, clerk.userId, "manager", ["members.read", "billing.manage"]);
      const ownerEmail = (await sql<{ email: string }[]>`SELECT email FROM users WHERE id = ${a.userId}`)[0]?.email;
      const res = await method(a.gymId, clerk.cookies);
      expect(res.statusCode).toBe(200);
      expect(JSON.parse(res.body)).toEqual({ keyId: KEY_ID, subscriptionId: a.sub, contact: null, email: ownerEmail });
      razorpay.down = true;
      try {
        expect((await method(a.gymId, a.cookies)).statusCode).toBe(503);
      } finally {
        razorpay.down = false;
      }
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "an overdue plan cancelled ends now at Razorpay, with nothing more charged",
    async () => {
      const a = await paidPlan();
      razorpay.fail(a.sub);
      await refresh(a.gymId, a.cookies);
      expect(await planRow(a.gymId)).toMatchObject({ status: "past_due" });
      const res = await cancelPlan(a.gymId, a.cookies);
      expect([res.statusCode, JSON.parse(res.body)]).toEqual([200, { subscription: null }]);
      expect(razorpay.cancelled).toContain(a.sub);
      expect(await planRow(a.gymId)).toMatchObject({ status: "expired", cancel_at_period_end: true });
      expect(await myGym(a.gymId, a.cookies)).toMatchObject({ subscription: null, paymentOverdue: false });
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "a gym with no plan paid through Razorpay is told so, and a bad gym id is a 400",
    async () => {
      const a = await owner();
      await confirmOwnerOf(sql, a.gymId);
      expect((await post(`/v1/orgs/${a.gymId}/trial`, {}, a.cookies)).statusCode).toBe(200);
      for (const res of [await cancelPlan(a.gymId, a.cookies), await payLink(a.gymId, a.cookies), await method(a.gymId, a.cookies), await keepPlan(a.gymId, a.cookies)]) {
        expect([res.statusCode, (JSON.parse(res.body) as { error: string }).error]).toEqual([404, "no_paid_plan"]);
      }
      for (const res of [await cancelPlan("not-a-gym", a.cookies), await payLink("not-a-gym", a.cookies), await method("not-a-gym", a.cookies), await refresh("not-a-gym", a.cookies)]) {
        expect(res.statusCode).toBe(400);
      }
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "round one H1: a halted plan paid from its bill's page is the gym's through the month that bill covers, then owed again",
    async () => {
      const a = await paidPlan();
      razorpay.fail(a.sub, "halted");
      await refresh(a.gymId, a.cookies);
      expect(await planRow(a.gymId)).toMatchObject({ status: "past_due" });
      const owed = razorpay.invoices.get(a.sub)?.find((i) => i.status === "issued");
      const paidTo = new Date((owed?.billing_end ?? 0) * 1000);
      razorpay.payInvoice(owed?.id ?? "");
      // Re-check 2 Low: paid a moment ago, before the plan is read again — a payment on its
      // way, never "Razorpay has stopped taking payments".
      expect(JSON.parse((await payLink(a.gymId, a.cookies)).body)).toMatchObject({ error: "nothing_owed" });
      await refresh(a.gymId, a.cookies);
      const row = await planRow(a.gymId);
      expect(row).toMatchObject({ status: "active" });
      expect(row?.current_period_end?.toISOString()).toBe(paidTo.toISOString());
      // Razorpay, halted, charges nothing and says nothing when that month ends; the worker
      // reads the plan again, and the next month is owed.
      expect(razorpay.subs.get(a.sub)?.status).toBe("halted");
      await runAt(paidTo, -60 * 60_000);
      expect(await planRow(a.gymId)).toMatchObject({ status: "active" });
      const run = await runAt(paidTo, 10 * 60_000);
      expect(run.reread).toBeGreaterThanOrEqual(1);
      expect(await planRow(a.gymId)).toMatchObject({ status: "past_due" });
      // Re-check N1: with no bill issued, Pay now says what is true and what to press instead.
      // The request runs on the real clock, so the paid month is made to have ended by now.
      const list = razorpay.invoices.get(a.sub) ?? [];
      razorpay.invoices.set(a.sub, list.map((i) => (i.id === owed?.id ? { ...i, billing_end: Math.floor(Date.now() / 1000) - 60 } : i)));
      const pay = await payLink(a.gymId, a.cookies);
      expect(pay.statusCode).toBe(409);
      expect(JSON.parse(pay.body)).toMatchObject({
        error: "update_payment_method",
        message: expect.stringMatching(
          /^There's no bill to pay here, your last payment covered up to .+, and Razorpay has stopped taking payments for this plan\. Press Update payment method so it can take the next one\.$/,
        ) as unknown,
      });
      // A plan Razorpay still charges, with nothing owed, is told nothing is owed.
      const b = await paidPlan();
      expect(JSON.parse((await payLink(b.gymId, b.cookies)).body)).toMatchObject({ error: "nothing_owed" });
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "round one H2: a retry Razorpay takes between Cancel and its cancel landing, on an overdue plan, is refunded",
    async () => {
      const a = await paidPlan();
      const firstPayment = razorpay.invoices.get(a.sub)?.[0]?.payment_id;
      razorpay.fail(a.sub);
      await refresh(a.gymId, a.cookies);
      const real = razorpay.cancelSubscriptionNow.bind(razorpay);
      razorpay.cancelSubscriptionNow = (id: string) => {
        // Razorpay's own retry of the failed month succeeds just before the cancel arrives.
        razorpay.clock = Math.floor(Date.now() / 1000);
        razorpay.chargeUnpaid(id);
        return real(id);
      };
      try {
        const res = await cancelPlan(a.gymId, a.cookies);
        expect([res.statusCode, JSON.parse(res.body)]).toEqual([200, { subscription: null }]);
      } finally {
        razorpay.cancelSubscriptionNow = real;
      }
      const retried = razorpay.invoices.get(a.sub)?.find((i) => i.status === "paid" && i.payment_id !== firstPayment);
      expect(retried?.payment_id).toBeTruthy();
      expect(await sql`SELECT transaction_ref, reason FROM billing_refunds WHERE gym_id = ${a.gymId}`).toEqual([
        { transaction_ref: retried?.payment_id, reason: "cancelled" },
      ]);
      await runWorker();
      expect(razorpay.refunds).toContain(retried?.payment_id);
      expect(razorpay.refunds).not.toContain(firstPayment);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "round one H2: a bill paid from Razorpay's email after an overdue plan was cancelled is refunded, though Razorpay says cancelled",
    async () => {
      const a = await paidPlan();
      razorpay.fail(a.sub);
      await refresh(a.gymId, a.cookies);
      expect((await cancelPlan(a.gymId, a.cookies)).statusCode).toBe(200);
      expect(razorpay.subs.get(a.sub)?.status).toBe("cancelled");
      const owed = razorpay.invoices.get(a.sub)?.find((i) => i.status === "issued");
      razorpay.clock = Math.floor(Date.now() / 1000) + 60;
      razorpay.payInvoice(owed?.id ?? "");
      const paid = razorpay.invoices.get(a.sub)?.find((i) => i.id === owed?.id);
      const raw = JSON.stringify({ entity: "event", event: "invoice.paid", payload: { invoice: { entity: { id: owed?.id, subscription_id: a.sub } } } });
      await api().inject({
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
      await runWorker(2 * 60_000);
      expect(await sql`SELECT transaction_ref, reason FROM billing_refunds WHERE gym_id = ${a.gymId}`).toEqual([
        { transaction_ref: paid?.payment_id, reason: "cancelled" },
      ]);
      expect(razorpay.refunds).toContain(paid?.payment_id);
      expect(await planRow(a.gymId)).toMatchObject({ status: "expired" });
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "re-check N2: Razorpay's own word that a cancelled plan is cancelled logs no error; a payment after the cancel does",
    async () => {
      const errors: string[] = [];
      const recording = { info: () => undefined, warn: () => undefined, error: (obj: object) => void errors.push(String((obj as { event?: string }).event)) };
      const run = () =>
        processRazorpayEvents({ sql, redis: createMemoryRedis(), paddle: null, razorpay: { api: razorpay, keyId: KEY_ID }, log: recording, now: () => new Date(Date.now() + 1000) });
      const a = await paidPlan();
      razorpay.fail(a.sub);
      await refresh(a.gymId, a.cookies);
      expect((await cancelPlan(a.gymId, a.cookies)).statusCode).toBe(200);
      await signedWebhook(a.sub, "subscription.cancelled");
      await run();
      expect(errors).not.toContain("billing.charged_after_cancel");
      // The unpaid bill paid after all, from its page: that one is news.
      const owed = razorpay.invoices.get(a.sub)?.find((i) => i.status === "issued");
      razorpay.clock = Math.floor(Date.now() / 1000) + 60;
      razorpay.payInvoice(owed?.id ?? "");
      await signedWebhook(a.sub, "subscription.cancelled");
      await run();
      expect(errors.filter((e) => e === "billing.charged_after_cancel")).toHaveLength(1);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "round one L1: two staff cancelling an overdue plan at once both see it cancelled, once at Razorpay, one audit line",
    async () => {
      const a = await paidPlan();
      const clerk = await makeUser();
      await addStaff(a.gymId, clerk.userId, "manager", ["members.read", "billing.manage"]);
      razorpay.fail(a.sub);
      await refresh(a.gymId, a.cookies);
      const [one, two] = await Promise.all([cancelPlan(a.gymId, a.cookies), cancelPlan(a.gymId, clerk.cookies)]);
      expect([one.statusCode, two.statusCode]).toEqual([200, 200]);
      expect(razorpay.cancelled.filter((id) => id === a.sub)).toHaveLength(1);
      expect(await sql`SELECT 1 FROM audit_log WHERE gym_id = ${a.gymId} AND action = 'billing.cancel_requested'`).toHaveLength(1);
      // Pressed again later: already done, not "isn't paid through Razorpay".
      const again = await cancelPlan(a.gymId, a.cookies);
      expect([again.statusCode, JSON.parse(again.body)]).toEqual([200, { subscription: null }]);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "round one L1: a paid trial's cancel whose answer was lost is found done on the next read, not asked forever",
    async () => {
      razorpay.clock = Math.floor(Date.now() / 1000);
      const a = await owner();
      await confirmOwnerOf(sql, a.gymId);
      expect((await post(`/v1/orgs/${a.gymId}/trial`, {}, a.cookies)).statusCode).toBe(200);
      const t = await trialWindow(a, BIG);
      razorpay.authenticate(t.subscriptionId);
      await sync(a.gymId, t.checkoutId, a.cookies);
      const end = (await planRow(a.gymId))?.current_period_end;
      if (end === null || end === undefined) throw new Error("no trial end");
      expect((await cancelPlan(a.gymId, a.cookies)).statusCode).toBe(200);
      const real = razorpay.cancelSubscriptionNow.bind(razorpay);
      razorpay.cancelSubscriptionNow = async (id: string) => {
        await real(id);
        return { kind: "unavailable", status: null };
      };
      try {
        expect((await runAt(end, -2 * HOUR_MS)).cancels).toMatchObject({ sent: 1, failed: 0 });
      } finally {
        razorpay.cancelSubscriptionNow = real;
      }
      expect((await planRow(a.gymId))?.cancel_sent_at).not.toBeNull();
      expect((await runAt(end, -HOUR_MS)).cancels).toMatchObject({ sent: 0, failed: 0 });
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "a business Kd has closed (14b): the worker's minute sets its plan to end and ends one whose payment failed; opened again, the first carries on",
    async () => {
      razorpay.clock = Math.floor(Date.now() / 1000);
      const running = await owner();
      const failed = await owner();
      const refs: string[] = [];
      for (const a of [running, failed]) {
        const { subscriptionId } = opened(await checkout(a.gymId, a.cookies, BIG));
        razorpay.authenticate(subscriptionId);
        await signedWebhook(subscriptionId);
        refs.push(subscriptionId);
      }
      const [runs, fails] = [refs[0] ?? "", refs[1] ?? ""];
      await runWorker();
      razorpay.fail(fails);
      await signedWebhook(fails, "subscription.pending");
      await runWorker();
      for (const [a, ref] of [[running, runs], [failed, fails]] as const) {
        await sql`UPDATE gyms SET status = 'archived', archived_at = now() WHERE id = ${a.gymId}`;
        await sql`INSERT INTO admin_closures (gym_id, reason, closed_at, stopped_subscription_id) SELECT ${a.gymId}, 'fraud', now(), id FROM subscriptions WHERE provider_ref = ${ref}`;
      }
      expect((await runWorker()).closedPlans).toBeGreaterThanOrEqual(2);
      const rows = () => sql`SELECT provider_ref, status, cancel_at_period_end FROM subscriptions WHERE provider_ref IN (${runs}, ${fails}) ORDER BY provider_ref = ${fails}`;
      expect(await rows()).toEqual([
        { provider_ref: runs, status: "active", cancel_at_period_end: true },
        { provider_ref: fails, status: "expired", cancel_at_period_end: true },
      ]);
      expect(razorpay.cancelled).toContain(fails);
      expect(razorpay.cancelled).not.toContain(runs);
      await sql`UPDATE gyms SET status = 'active' WHERE id = ${running.gymId}`;
      await sql`UPDATE admin_closures SET opened_at = now() WHERE gym_id = ${running.gymId}`;
      await runWorker();
      expect((await rows())[0]).toMatchObject({ status: "active", cancel_at_period_end: false });
    },
    TEST_TIMEOUT_MS,
  );
});
