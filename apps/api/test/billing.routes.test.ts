// A gym pays through Paddle (ROADMAP Stage 3 items 1a, 1c-i, 1c-ii and 1c-iii), against real Postgres with a
// fake Paddle in place of Paddle's API. DATABASE_URL-gated.
//
// THE WORST THING THIS JOB COULD DO: charge an owner twice for one gym, or let their
// payment switch on a different gym. The first three tests are those; the fourth, that
// Paddle's window is filled in with nobody's details but this gym owner's (1e). Managing a paid
// plan (1c-i: Paddle's own page, the 2-day grace) and a bigger size (1c-ii) are at the
// end, with their own.
import { createHmac, randomBytes } from "node:crypto";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GYM_TRIAL_DAYS } from "@app/shared";
import { buildApp } from "../src/app.js";
import type { EmailMessage } from "../src/email/resend.js";
import { loadConfig } from "../src/config.js";
import { processPaddleEvents } from "../src/modules/billing/events.js";
import { gymSeatCap } from "../src/modules/orgs/repo.js";
import { expireLapsedGymTrials } from "../src/modules/orgs/trialSweep.js";
import { BILLING_LOCK_WAIT_MS, holdBillingSuiteLock } from "./billingSuiteLock.js";
import { FakePaddle, paddleId } from "./fakePaddle.js";
import { createMemoryRedis } from "../src/redis.js";
import { confirmOwnerOf } from "./confirmOwner.js";
import { AGREED_TERMS } from "./agreedTerms.js";

const url = process.env["DATABASE_URL"];
const d = describe.skipIf(url === undefined || url === "");

const PASSWORD = "a-Perfectly-fine-pw-1"; // dummy fixture, gitleaks:allow
const WEBHOOK_SECRET = ["pdl", "ntfset", "01" + "c".repeat(24), "TestSecretForBillingRoutes"].join("_");
/** Fakes in Paddle's shapes, built at run time so no key-shaped text is in the repository. */
const fakePaddleKey = (env: "sdbx" | "live") => ["pdl", env, "apikey", "01" + "a".repeat(24), "AbCdEfGhIjKlMnOpQrStUv", "Xyz"].join("_");
const CLIENT_TOKEN = ["test", "0".repeat(27)].join("_");

const baseEnv = {
  NODE_ENV: "test",
  DATABASE_URL: url ?? "",
  WEB_ORIGIN: "http://localhost:5173",
  JWT_SECRET: "billing-test-secret-0123456789abc", // dummy test value, gitleaks:allow
  LOG_LEVEL: "error",
  // The join door is a fixture here; join codes are off by default (ROADMAP 3c).
  JOIN_CODES: "on",
  PADDLE_ENV: "sandbox",
  PADDLE_API_KEY: fakePaddleKey("sdbx"),
  PADDLE_CLIENT_TOKEN: CLIENT_TOKEN,
  PADDLE_WEBHOOK_SECRET: WEBHOOK_SECRET,
};

const TEST_TIMEOUT_MS = 60_000;
const HOOK_TIMEOUT_MS = 60_000;


const SMALL = "zz_billing_small"; // up to 1 member, $10
const MID = "zz_billing_mid"; // up to 50 members, $15
const BIG = "zz_billing_big"; // up to 5,000 members, $20
const SMALL_PRICE = paddleId("pri");
const MID_PRICE = paddleId("pri");
const BIG_PRICE = paddleId("pri");
const PRICES: Record<string, { amount: string; currency: string }> = {
  [SMALL_PRICE]: { amount: "1000", currency: "USD" },
  [MID_PRICE]: { amount: "1500", currency: "USD" },
  [BIG_PRICE]: { amount: "2000", currency: "USD" },
};

d("a gym pays through Paddle (real Postgres, fake Paddle)", () => {
  const sql = postgres(url ?? "", { prepare: false, max: 5 });
  const paddle = new FakePaddle(PRICES);
  // A window paid with the email it is filled in with: the gym's owner's (1e).
  paddle.payerEmailFor = async (gymId) =>
    (await sql<{ email: string }[]>`SELECT u.email FROM gyms g JOIN users u ON u.id = g.owner_user_id WHERE g.id = ${gymId}`)[0]?.email ?? null;
  let app: Awaited<ReturnType<typeof buildApp>> | undefined;
  const api = () => {
    if (app === undefined) throw new Error("beforeAll did not build the app");
    return app;
  };
  const silent = { info: () => undefined, warn: () => undefined, error: () => undefined };
  /** Every billing email the worker sent. */
  const mails = { sent: [] as EmailMessage[] };
  /** One run of the worker's job; `aheadMs` runs it that far in the future, past a wait.
   *  At least a second: an event's `not_before` is Postgres's microsecond clock and this
   *  one counts milliseconds, so a run in the same millisecond as the webhook (CI is that
   *  fast) reads the event as not yet due. The real worker runs a minute apart. */
  const runWorker = (aheadMs = 1000, environment: "sandbox" | "production" = "sandbox") =>
    processPaddleEvents({
      sql,
      redis: createMemoryRedis(),
      paddle: { api: paddle, environment, clientToken: CLIENT_TOKEN },
      log: silent,
      now: () => new Date(Date.now() + aheadMs),
      mail: {
        transport: {
          send: (message: EmailMessage) => {
            mails.sent.push(message);
            return Promise.resolve();
          },
        },
        webOrigin: "http://localhost:5173",
      },
    });

  let ip = 0;
  const nextIp = () => `10.41.${String(Math.floor(ip / 250))}.${String((ip++ % 250) + 1)}`;
  type Cookies = Record<string, string>;

  const mine = sql`SELECT id FROM gyms WHERE owner_user_id IN (SELECT id FROM users WHERE email LIKE 'billing-t-%@example.com')`;
  const cleanup = async () => {
    await sql`DELETE FROM webhook_events WHERE provider = 'paddle'`;
    await sql`DELETE FROM billing_refunds WHERE provider = 'paddle'`;
    await sql`DELETE FROM billing_checkouts WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM billing_plan_changes WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM subscriptions WHERE owner_type = 'gym' AND owner_id IN (${mine})`;
    await sql`DELETE FROM gym_join_applications WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM gym_members WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM gym_staff WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM audit_log WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM gyms WHERE id IN (${mine})`;
    await sql`DELETE FROM users WHERE email LIKE 'billing-t-%@example.com'`;
    await sql`DELETE FROM users WHERE display_name LIKE 'billing-n1-%'`;
  };

  // The other billing suite's worker sweeps every gym: the two take turns (billingSuiteLock.ts).
  let releaseLock: (() => Promise<void>) | null = null;
  beforeAll(async () => {
    releaseLock = await holdBillingSuiteLock(sql);
  }, BILLING_LOCK_WAIT_MS);

  beforeAll(async () => {
    await cleanup();
    for (const [code, cap, price, priceId] of [
      [SMALL, 1, 1000, SMALL_PRICE],
      [MID, 50, 1500, MID_PRICE],
      [BIG, 5000, 2000, BIG_PRICE],
    ] as const) {
      // trial_days 0: the trial is on the smallest plan WITH a trial, and these must not be it.
      await sql`
        INSERT INTO plans (code, audience, name_key, price_minor, currency, interval, seat_cap,
                           trial_days, rank, entitlements, member_entitlements, paddle_price_id)
        VALUES (${code}, 'org', ${"plan." + code}, ${price}, 'USD', 'month', ${cap}, 0, 10,
                '{}'::jsonb, '{}'::jsonb, ${priceId})
        ON CONFLICT (code) DO UPDATE SET active = true, price_minor = ${price}, seat_cap = ${cap},
                                         paddle_price_id = ${priceId}`;
    }
    app = await buildApp(loadConfig(baseEnv), { paddleApi: paddle });
  }, HOOK_TIMEOUT_MS);

  afterAll(async () => {
    await cleanup();
    await sql`DELETE FROM plans WHERE code IN (${SMALL}, ${MID}, ${BIG})`;
    await app?.close();
    await releaseLock?.();
    await sql.end();
  }, HOOK_TIMEOUT_MS);

  const post = (path: string, payload: unknown, cookies: Cookies = {}, headers: Record<string, string> = {}) =>
    api().inject({
      method: "POST",
      url: path,
      remoteAddress: nextIp(),
      headers: { "content-type": "application/json", ...headers },
      cookies,
      payload: JSON.stringify(payload),
    });
  const get = (path: string, cookies: Cookies) => api().inject({ method: "GET", url: path, remoteAddress: nextIp(), cookies });

  let seq = 0;
  const makeUser = async (): Promise<{ userId: string; cookies: Cookies }> => {
    const email = `billing-t-${String(seq++)}-${String(Date.now() % 100000)}@example.com`;
    const reg = await post("/v1/auth/register", { email, password: PASSWORD, displayName: "Billing" });
    expect(reg.statusCode).toBe(201);
    const login = await post("/v1/auth/login", { email, password: PASSWORD });
    expect(login.statusCode).toBe(200);
    return {
      userId: (JSON.parse(reg.body) as { userId: string }).userId,
      cookies: Object.fromEntries(login.cookies.map((c) => [c.name, c.value])),
    };
  };
  const makeGym = async (cookies: Cookies, country = "US"): Promise<string> => {
    const res = await post("/v1/orgs", { ...AGREED_TERMS, trainsHere: false, name: `Billing Gym ${String(seq++)}`, city: "Austin", country, timezone: "America/Chicago" }, cookies);
    expect(res.statusCode).toBe(201);
    return (JSON.parse(res.body) as { org: { id: string } }).org.id;
  };
  const owner = async (country = "US") => {
    const user = await makeUser();
    return { ...user, gymId: await makeGym(user.cookies, country) };
  };
  const checkout = (gymId: string, cookies: Cookies, planCode: string, key: string = randomBytes(8).toString("hex")) =>
    post(`/v1/orgs/${gymId}/billing/checkout`, { planCode }, cookies, { "idempotency-key": key });
  const opened = (res: { statusCode: number; body: string }) => {
    expect(res.statusCode).toBe(200);
    return JSON.parse(res.body) as { checkoutId: string; transactionId: string; clientToken: string; environment: string };
  };
  const signedWebhook = (body: object, secret = WEBHOOK_SECRET, ts = Math.floor(Date.now() / 1000)) => {
    const raw = JSON.stringify(body);
    const h1 = createHmac("sha256", secret).update(`${String(ts)}:${raw}`).digest("hex");
    return api().inject({
      method: "POST",
      url: "/v1/webhooks/paddle",
      remoteAddress: nextIp(),
      headers: { "content-type": "application/json", "paddle-signature": `ts=${String(ts)};h1=${h1}` },
      payload: raw,
    });
  };
  const subscriptionEvent = (subId: string, type = "subscription.created", extra: object = {}) => ({
    event_id: paddleId("evt"),
    event_type: type,
    occurred_at: new Date().toISOString(),
    data: { id: subId, ...extra },
  });
  const paidRows = (gymId: string) =>
    sql<{ status: string; provider_ref: string; cancel_reason: string | null; ended_at: Date | null }[]>`
      SELECT status, provider_ref, cancel_reason, ended_at FROM subscriptions
      WHERE owner_type = 'gym' AND owner_id = ${gymId} AND provider = 'paddle' ORDER BY created_at`;

  it(
    "WORST THING: gym A's payment switches on gym A and never gym B, whatever the payment says",
    async () => {
      const a = await owner();
      const b = await owner();
      // B has a checkout of its own, made first, so "the first checkout" is B's.
      opened(await checkout(b.gymId, b.cookies, BIG));
      const txn = opened(await checkout(a.gymId, a.cookies, BIG));
      // Paddle carries what we sent, and the webhook body below lies about the gym:
      // neither is read to place the plan.
      expect(paddle.customData.get(txn.transactionId)).toEqual({ gym_id: a.gymId, checkout_id: txn.checkoutId });
      const subId = paddle.pay(txn.transactionId);
      expect((await signedWebhook(subscriptionEvent(subId, "subscription.created", { custom_data: { gym_id: b.gymId } }))).statusCode).toBe(200);
      await runWorker();

      expect((await paidRows(a.gymId)).map((r) => [r.status, r.provider_ref])).toEqual([["active", subId]]);
      expect(await paidRows(b.gymId)).toEqual([]);
      // B's owner cannot ask after A's checkout, under either gym.
      expect((await post(`/v1/orgs/${b.gymId}/billing/checkouts/${txn.checkoutId}/sync`, {}, b.cookies)).statusCode).toBe(404);
      expect((await post(`/v1/orgs/${a.gymId}/billing/checkouts/${txn.checkoutId}/sync`, {}, b.cookies)).statusCode).toBe(404);
      // A's console shows the plan, its price and its month.
      const mineRes = await get("/v1/orgs/mine", a.cookies);
      const gym = (JSON.parse(mineRes.body) as { orgs: { id: string; subscription: Record<string, unknown> | null; consoleReadOnly: boolean | null }[] }).orgs.find(
        (o) => o.id === a.gymId,
      );
      expect(gym?.subscription).toMatchObject({ status: "active", priceLabel: "$20", currentPeriodEnd: "2027-11-01T00:00:00.000Z", cancelAtPeriodEnd: false, seatCap: 5000 });
      expect(gym?.consoleReadOnly).toBe(false);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "a plan paid for while Paddle is in its test mode is kept as one, and a real one is not (14d)",
    async () => {
      for (const environment of ["sandbox", "production"] as const) {
        const a = await owner();
        const subId = paddle.pay(opened(await checkout(a.gymId, a.cookies, BIG)).transactionId);
        await signedWebhook(subscriptionEvent(subId, "subscription.created"));
        await runWorker(1000, environment);
        expect(await sql`SELECT status, sandbox FROM subscriptions WHERE provider_ref = ${subId}`).toEqual([{ status: "active", sandbox: environment === "sandbox" }]);
      }
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "WORST THING: a subscription no checkout of ours made gives nobody a plan, and is cancelled and refunded",
    async () => {
      const a = await owner();
      // Somebody pays a Paddle transaction our server never made (as Paddle.js with our
      // public token could), naming gym A.
      const stray = (await paddle.createTransaction({ priceId: BIG_PRICE, customData: { gym_id: a.gymId } }));
      if (stray.kind !== "ok") throw new Error("fake Paddle refused");
      const subId = paddle.pay(stray.value.id, "web");
      await signedWebhook(subscriptionEvent(subId));
      await runWorker();
      expect(await paidRows(a.gymId)).toEqual([]);
      expect(await sql`SELECT 1 FROM subscriptions WHERE provider_ref = ${subId}`).toHaveLength(0);
      expect(paddle.cancelledSubs).toContain(subId);
      expect(paddle.refunds).toContain(stray.value.id);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "WORST THING: a gym is never charged twice — a second Subscribe is refused, and a second paid plan is cancelled and refunded",
    async () => {
      const a = await owner();
      const first = opened(await checkout(a.gymId, a.cookies, BIG));
      const second = opened(await checkout(a.gymId, a.cookies, BIG));
      // Starting the second cancelled the first at Paddle.
      expect(paddle.cancelledTxns).toContain(first.transactionId);
      const liveSub = paddle.pay(second.transactionId);
      const synced = await post(`/v1/orgs/${a.gymId}/billing/checkouts/${second.checkoutId}/sync`, {}, a.cookies);
      expect(synced.statusCode).toBe(200);
      expect(JSON.parse(synced.body)).toMatchObject({ state: "paid", subscription: { status: "active" } });
      const third = await checkout(a.gymId, a.cookies, BIG);
      expect(third.statusCode).toBe(409);
      expect(JSON.parse(third.body)).toMatchObject({ error: "already_subscribed" });

      // The first window was paid anyway, in the instant before Paddle cancelled it.
      const extraSub = paddle.pay(first.transactionId);
      await signedWebhook(subscriptionEvent(extraSub));
      await runWorker();
      const rows = await paidRows(a.gymId);
      expect(rows.map((r) => [r.provider_ref, r.status, r.cancel_reason])).toEqual([
        [liveSub, "active", null],
        [extraSub, "expired", "duplicate"],
      ]);
      expect(paddle.cancelledSubs).toContain(extraSub);
      expect(paddle.refunds).toContain(first.transactionId);
      expect(paddle.refunds).not.toContain(second.transactionId);
      // Running it again asks Paddle nothing more.
      const refundsBefore = paddle.refunds.length;
      await signedWebhook(subscriptionEvent(extraSub, "subscription.canceled"));
      await runWorker();
      expect(paddle.refunds).toHaveLength(refundsBefore);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "WORST THING: Paddle's window is filled in with THIS gym's owner's email and THIS gym's country, whoever of its billing staff opens it — never the opener's, another gym's, or anybody's for staff who may not pay",
    async () => {
      const emailOf = async (userId: string) => (await sql<{ email: string }[]>`SELECT email FROM users WHERE id = ${userId}`)[0]?.email;
      const tokyo = await owner("JP");
      const austin = await owner("US");
      // The clerk pays for Tokyo and owns a gym of their own in Ireland.
      const clerk = await owner("IE");
      await addStaff(tokyo.gymId, clerk.userId, "manager", ["members.read", "billing.manage"]);
      const desk = await makeUser();
      await addStaff(tokyo.gymId, desk.userId, "manager", ["members.read", "org.manage"]);
      const [tokyoEmail, austinEmail, clerkEmail] = [await emailOf(tokyo.userId), await emailOf(austin.userId), await emailOf(clerk.userId)];

      const key = randomBytes(8).toString("hex");
      const byClerk = await checkout(tokyo.gymId, clerk.cookies, BIG, key);
      expect(opened(byClerk)).toMatchObject({ email: tokyoEmail, country: "JP" });
      expect(byClerk.body).not.toContain(clerkEmail);
      // The same press again reopens the same window, filled in the same way.
      expect(opened(await checkout(tokyo.gymId, clerk.cookies, BIG, key))).toMatchObject({ email: tokyoEmail, country: "JP" });
      // The clerk's own gym gets the clerk's own details.
      expect(opened(await checkout(clerk.gymId, clerk.cookies, BIG))).toMatchObject({ email: clerkEmail, country: "IE" });
      // Paddle takes a US address only with a ZIP code: the email alone, and the payer types the rest.
      const byAustin = await checkout(austin.gymId, austin.cookies, BIG);
      expect(opened(byAustin)).toMatchObject({ email: austinEmail, country: null });
      expect(byAustin.body).not.toContain(tokyoEmail);

      // Staff who may not pay, and strangers, open nothing and are told nobody's email.
      for (const who of [desk, austin]) {
        const refused = await checkout(tokyo.gymId, who.cookies, BIG);
        expect([403, 404]).toContain(refused.statusCode);
        expect(refused.body).not.toContain(tokyoEmail);
      }

      // A gym saved without a country: the email only.
      await sql`UPDATE gyms SET country = NULL WHERE id = ${tokyo.gymId}`;
      expect(opened(await checkout(tokyo.gymId, tokyo.cookies, BIG))).toMatchObject({ email: tokyoEmail, country: null });
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "an owner's stored email Paddle's window can't be filled in with opens no window: a plan paid as anybody else is refunded",
    async () => {
      const odd = await owner("JP");
      // A dot before the @, as a migrated or Google account may hold.
      const oddEmail = `billing-t-odd-${String(seq++)}.@example.com`;
      await sql`UPDATE users SET email = ${oddEmail} WHERE id = ${odd.userId}`;
      const made = paddle.created;
      const res = await checkout(odd.gymId, odd.cookies, BIG);
      expect(res.statusCode).toBe(409);
      expect(JSON.parse(res.body)).toMatchObject({ error: "payer_email_unusable" });
      expect(res.body).not.toContain(oddEmail);
      expect(paddle.created).toBe(made);
      expect(await sql`SELECT 1 FROM billing_checkouts WHERE gym_id = ${odd.gymId}`).toHaveLength(0);
    },
    TEST_TIMEOUT_MS,
  );

  const refundRow = async (transactionRef: string) =>
    (await sql<{ state: string; reason: string }[]>`
      SELECT state, reason FROM billing_refunds WHERE provider = 'paddle' AND transaction_ref = ${transactionRef}`)[0] ?? null;
  const refundsOf = (transactionRef: string) => paddle.refunds.filter((id) => id === transactionRef).length;

  /** A gym on a paid plan (the second of two windows) and the first window paid anyway. */
  const payTwice = async (completeExtra: boolean) => {
    const a = await owner();
    const first = opened(await checkout(a.gymId, a.cookies, BIG));
    const second = opened(await checkout(a.gymId, a.cookies, BIG));
    paddle.pay(second.transactionId);
    await post(`/v1/orgs/${a.gymId}/billing/checkouts/${second.checkoutId}/sync`, {}, a.cookies);
    const extraSub = paddle.pay(first.transactionId, "api", completeExtra);
    await signedWebhook(subscriptionEvent(extraSub));
    return { a, extraTxn: first.transactionId, extraSub };
  };

  it(
    "a second plan set aside whose cancel Paddle does not take is asked again until Paddle has ended it",
    async () => {
      paddle.cancelFailures = 1;
      const { extraSub } = await payTwice(true);
      await runWorker();
      expect(paddle.subs.get(extraSub)?.status).toBe("active");
      // The event is asked again after its wait, and the cancel taken then.
      await runWorker(2 * 60_000);
      expect(paddle.subs.get(extraSub)?.status).toBe("canceled");
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "WORST THING: a second payment still finishing at Paddle is refunded once it finishes, and once only",
    async () => {
      const { a, extraTxn, extraSub } = await payTwice(false);
      await runWorker();
      expect(paddle.cancelledSubs).toContain(extraSub);
      expect(refundsOf(extraTxn)).toBe(0);
      expect(await refundRow(extraTxn)).toEqual({ state: "owed", reason: "duplicate" });

      paddle.complete(extraTxn);
      await runWorker(2 * 60_000);
      expect(refundsOf(extraTxn)).toBe(1);
      expect((await refundRow(extraTxn))?.state).toBe("requested");
      await runWorker(20 * 60_000);
      expect(refundsOf(extraTxn)).toBe(1);
      expect((await paidRows(a.gymId)).filter((r) => r.status === "active")).toHaveLength(1);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "WORST THING: a refund Paddle fails to make is tried again until it is",
    async () => {
      const { extraTxn } = await payTwice(true);
      paddle.refundFailures = 1;
      await runWorker();
      expect(refundsOf(extraTxn)).toBe(0);
      expect((await refundRow(extraTxn))?.state).toBe("owed");
      await runWorker(2 * 60_000);
      expect(refundsOf(extraTxn)).toBe(1);
      expect((await refundRow(extraTxn))?.state).toBe("requested");
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "a refund whose answer was lost is never asked for twice",
    async () => {
      const { extraTxn } = await payTwice(true);
      paddle.loseRefundAnswer = true;
      await runWorker();
      expect(refundsOf(extraTxn)).toBe(1);
      expect((await refundRow(extraTxn))?.state).toBe("owed");
      await runWorker(2 * 60_000);
      expect(refundsOf(extraTxn)).toBe(1);
      expect((await refundRow(extraTxn))?.state).toBe("requested");
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "a subscription no checkout of ours made is refunded even when Paddle has already cancelled it",
    async () => {
      const stray = await paddle.createTransaction({ priceId: BIG_PRICE, customData: {} });
      if (stray.kind !== "ok") throw new Error("fake Paddle refused");
      const subId = paddle.pay(stray.value.id, "web");
      paddle.update(subId, { status: "canceled", canceled_at: paddle.tick() });
      await signedWebhook(subscriptionEvent(subId, "subscription.canceled"));
      await runWorker();
      expect(refundsOf(stray.value.id)).toBe(1);
      expect(await refundRow(stray.value.id)).toEqual({ state: "requested", reason: "unmatched" });
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "a payment made but not yet on the gym stops a second Subscribe, and puts the plan on the gym",
    async () => {
      const a = await owner();
      const first = opened(await checkout(a.gymId, a.cookies, BIG));
      // Paid, and the tab closed before the console confirmed it: no sync, no webhook yet.
      const subId = paddle.pay(first.transactionId);
      const before = paddle.created;
      const again = await checkout(a.gymId, a.cookies, BIG);
      expect(again.statusCode).toBe(409);
      expect(JSON.parse(again.body)).toMatchObject({ error: "already_subscribed" });
      expect(paddle.created).toBe(before);
      expect((await paidRows(a.gymId)).map((r) => [r.provider_ref, r.status])).toEqual([[subId, "active"]]);

      // Paid a moment ago, and Paddle has not made the subscription yet.
      const b = await owner();
      const pending = opened(await checkout(b.gymId, b.cookies, BIG));
      const txn = paddle.txns.get(pending.transactionId);
      if (txn === undefined) throw new Error("no transaction");
      paddle.txns.set(pending.transactionId, { ...txn, status: "paid" });
      const wait = await checkout(b.gymId, b.cookies, BIG);
      expect(wait.statusCode).toBe(409);
      expect(JSON.parse(wait.body)).toMatchObject({ error: "payment_in_progress" });
      expect(paddle.cancelledTxns).not.toContain(pending.transactionId);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "staff without the billing tick may neither pay nor ask after a payment; a press still opening says so",
    async () => {
      const a = await owner();
      const desk = await makeUser();
      await sql`INSERT INTO gym_staff (gym_id, user_id, role, privileges) VALUES (${a.gymId}, ${desk.userId}, 'manager', ARRAY['members.read'])`;
      const txn = opened(await checkout(a.gymId, a.cookies, BIG));
      expect((await checkout(a.gymId, desk.cookies, BIG)).statusCode).toBe(403);
      expect((await post(`/v1/orgs/${a.gymId}/billing/checkouts/${txn.checkoutId}/sync`, {}, desk.cookies)).statusCode).toBe(403);

      await sql`
        INSERT INTO billing_checkouts (gym_id, plan_id, idempotency_key, provider)
        SELECT ${a.gymId}, id, 'still-opening', 'paddle' FROM plans WHERE code = ${BIG}`;
      const replay = await checkout(a.gymId, a.cookies, BIG, "still-opening");
      expect(replay.statusCode).toBe(409);
      expect(JSON.parse(replay.body)).toMatchObject({ error: "checkout_in_progress" });
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "a gym's payment is never cancelled because Paddle would not list its transactions",
    async () => {
      const a = await owner();
      const txn = opened(await checkout(a.gymId, a.cookies, BIG));
      const subId = paddle.pay(txn.transactionId);
      await signedWebhook(subscriptionEvent(subId));
      paddle.listRefused = true;
      try {
        const run = await runWorker();
        expect(run.deferred).toBe(1);
      } finally {
        paddle.listRefused = false;
      }
      expect(paddle.cancelledSubs).not.toContain(subId);
      await runWorker(2 * 60_000);
      expect((await paidRows(a.gymId)).map((r) => [r.provider_ref, r.status])).toEqual([[subId, "active"]]);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "two Subscribe presses at the same instant leave one window open",
    async () => {
      const a = await owner();
      const [x, y] = await Promise.all([checkout(a.gymId, a.cookies, BIG), checkout(a.gymId, a.cookies, BIG)]);
      // One opens; the other either opened first and was replaced, or is told so. Never a 500.
      const answers = [x, y].map((r) => (r.statusCode === 200 ? "open" : `${String(r.statusCode)} ${(JSON.parse(r.body) as { error: string }).error}`));
      expect(answers).toContain("open");
      for (const answer of answers) expect(["open", "409 checkout_replaced"]).toContain(answer);
      const open = await sql<{ n: number }[]>`
        SELECT count(*)::int AS n FROM billing_checkouts WHERE gym_id = ${a.gymId} AND state = 'open'`;
      expect(open[0]?.n).toBe(1);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "a forged, stale or repeated Paddle message changes nothing",
    async () => {
      const a = await owner();
      const txn = opened(await checkout(a.gymId, a.cookies, BIG));
      const subId = paddle.pay(txn.transactionId);
      const event = subscriptionEvent(subId);
      const kept = () => sql`SELECT 1 FROM webhook_events WHERE provider = 'paddle' AND event_id = ${event.event_id}`;

      expect((await signedWebhook(event, ["pdl", "ntfset", "01" + "d".repeat(24), "NotOurSecret"].join("_"))).statusCode).toBe(401);
      expect((await signedWebhook(event, WEBHOOK_SECRET, Math.floor(Date.now() / 1000) - 60)).statusCode).toBe(401);
      const unsigned = await api().inject({ method: "POST", url: "/v1/webhooks/paddle", remoteAddress: nextIp(), headers: { "content-type": "application/json" }, payload: JSON.stringify(event) });
      expect(unsigned.statusCode).toBe(401);
      expect(await kept()).toHaveLength(0);

      expect((await signedWebhook(event)).statusCode).toBe(200);
      expect((await signedWebhook(event)).statusCode).toBe(200);
      expect(await kept()).toHaveLength(1);
      await runWorker();
      await signedWebhook(subscriptionEvent(subId, "subscription.updated"));
      await runWorker();
      expect(await paidRows(a.gymId)).toHaveLength(1);
      const activations = await sql`SELECT 1 FROM audit_log WHERE gym_id = ${a.gymId} AND action = 'billing.activated'`;
      expect(activations).toHaveLength(1);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "a payment that fails keeps the plan; Paddle ending it closes the console",
    async () => {
      const a = await owner();
      const txn = opened(await checkout(a.gymId, a.cookies, BIG));
      const subId = paddle.pay(txn.transactionId);
      await signedWebhook(subscriptionEvent(subId));
      await runWorker();

      paddle.update(subId, { status: "past_due" });
      await signedWebhook(subscriptionEvent(subId, "subscription.past_due"));
      await runWorker();
      expect((await paidRows(a.gymId))[0]?.status).toBe("past_due");

      // An older record arriving late is not written over the newer one.
      const older = paddle.subs.get(subId);
      if (older === undefined) throw new Error("no subscription");
      paddle.update(subId, { status: "canceled", canceled_at: paddle.tick() });
      await signedWebhook(subscriptionEvent(subId, "subscription.canceled"));
      await runWorker();
      const ended = (await paidRows(a.gymId))[0];
      expect(ended?.status).toBe("expired");
      expect(ended?.ended_at).not.toBeNull();
      paddle.subs.set(subId, { ...older, status: "active" });
      await signedWebhook(subscriptionEvent(subId, "subscription.updated"));
      await runWorker();
      expect((await paidRows(a.gymId))[0]?.status).toBe("expired");

      const mineRes = await get("/v1/orgs/mine", a.cookies);
      const gym = (JSON.parse(mineRes.body) as { orgs: { id: string; consoleReadOnly: boolean | null }[] }).orgs.find((o) => o.id === a.gymId);
      expect(gym?.consoleReadOnly).toBe(true);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "the same Idempotency-Key opens the same window; for another plan it is refused",
    async () => {
      const a = await owner();
      const before = paddle.created;
      const one = opened(await checkout(a.gymId, a.cookies, BIG, "key-1"));
      const again = opened(await checkout(a.gymId, a.cookies, BIG, "key-1"));
      expect(again.transactionId).toBe(one.transactionId);
      expect(paddle.created).toBe(before + 1);
      const other = await checkout(a.gymId, a.cookies, SMALL, "key-1");
      expect(other.statusCode).toBe(422);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "refusals: a stranger, no key, an unknown plan, a rupee gym, too many members, a wrong price, Paddle down",
    async () => {
      const a = await owner();
      const stranger = await makeUser();
      expect((await checkout(a.gymId, stranger.cookies, BIG)).statusCode).toBe(404);
      expect((await post(`/v1/orgs/${a.gymId}/billing/checkout`, { planCode: BIG }, a.cookies)).statusCode).toBe(400);
      expect((await checkout(a.gymId, a.cookies, "org_nope")).statusCode).toBe(404);
      expect((await checkout(a.gymId, a.cookies, "org_s200_in_m")).statusCode).toBe(404);

      // A rupee gym pays through Razorpay, never Paddle: on a server without Razorpay it cannot pay.
      const india = await owner("IN");
      const txnsBefore = paddle.txns.size;
      const rupees = await checkout(india.gymId, india.cookies, "org_s200_in_m");
      expect(rupees.statusCode).toBe(503);
      expect(JSON.parse(rupees.body)).toMatchObject({ error: "payments_unavailable" });
      expect(paddle.txns.size).toBe(txnsBefore);

      const full = await owner();
      for (const person of [await makeUser(), await makeUser()]) {
        await sql`INSERT INTO gym_members (gym_id, user_id) VALUES (${full.gymId}, ${person.userId})`;
      }
      const small = await checkout(full.gymId, full.cookies, SMALL);
      expect(small.statusCode).toBe(409);
      expect(JSON.parse(small.body)).toMatchObject({ error: "plan_too_small" });
      const plans = JSON.parse((await get(`/v1/orgs/${full.gymId}/plans`, full.cookies)).body) as { plans: { code: string; fits: boolean }[]; payOnline: string };
      expect(plans.payOnline).toBe("available");
      expect(plans.plans.find((p) => p.code === SMALL)?.fits).toBe(false);
      expect(plans.plans.find((p) => p.code === BIG)?.fits).toBe(true);
      const indianPlans = JSON.parse((await get(`/v1/orgs/${india.gymId}/plans`, india.cookies)).body) as { payOnline: string };
      expect(indianPlans.payOnline).toBe("unavailable");

      paddle.wrongAmount = true;
      const wrong = await checkout(a.gymId, a.cookies, BIG);
      expect(wrong.statusCode).toBe(503);
      const lastTxn = [...paddle.txns.keys()].at(-1);
      expect(paddle.cancelledTxns).toContain(lastTxn);

      paddle.down = true;
      try {
        expect((await checkout(a.gymId, a.cookies, BIG)).statusCode).toBe(503);
      } finally {
        paddle.down = false;
      }
      const failed = await sql<{ state: string }[]>`SELECT state FROM billing_checkouts WHERE gym_id = ${a.gymId} ORDER BY created_at`;
      expect(failed.map((r) => r.state)).toEqual(["failed", "failed"]);
    },
    TEST_TIMEOUT_MS,
  );

  // ── Managing a paid plan (ROADMAP Stage 3 item 1c-i) ────────────────────────
  //
  // THE WORST THING THIS HALF COULD DO: open one gym's Paddle page — its card, its
  // invoices, its Cancel — for somebody who is not that gym's billing staff.

  const GRACE_MS = 2 * 24 * 60 * 60 * 1000; // Kd, RULINGS 2027-09-24
  const openPortal = (gymId: string, cookies: Cookies) => post(`/v1/orgs/${gymId}/billing/portal`, {}, cookies);
  /** A gym on a paid plan: its owner, the Paddle subscription and its customer. */
  const paying = async () => {
    const a = await owner();
    const txn = opened(await checkout(a.gymId, a.cookies, BIG));
    const subId = paddle.pay(txn.transactionId);
    await post(`/v1/orgs/${a.gymId}/billing/checkouts/${txn.checkoutId}/sync`, {}, a.cookies);
    const customerId = paddle.subs.get(subId)?.customer_id ?? null;
    if (customerId === null) throw new Error("fake Paddle made no customer");
    return { ...a, subId, customerId };
  };
  const addStaff = async (gymId: string, userId: string, role: "manager" | "trainer", privileges: string[]) => {
    await sql`INSERT INTO gym_staff (gym_id, user_id, role, privileges) VALUES (${gymId}, ${userId}, ${role}, ${privileges})`;
  };
  const myGym = async (gymId: string, cookies: Cookies) => {
    const res = await get("/v1/orgs/mine", cookies);
    expect(res.statusCode).toBe(200);
    return (JSON.parse(res.body) as { orgs: { id: string; subscription: Record<string, unknown> | null; consoleReadOnly: boolean | null; paymentOverdue: boolean | null }[] }).orgs.find(
      (o) => o.id === gymId,
    );
  };
  /** Paddle says the plan changed, and the worker writes it, as a webhook would have it. */
  const paddleSays = async (subId: string, patch: Parameters<FakePaddle["update"]>[1], aheadMs = 1000) => {
    paddle.update(subId, patch);
    expect((await signedWebhook(subscriptionEvent(subId, "subscription.updated"))).statusCode).toBe(200);
    return await runWorker(aheadMs);
  };
  const graceRow = async (subId: string) =>
    (await sql<{ status: string; cancel_reason: string | null; past_due_since: Date | null; ended_at: Date | null }[]>`
      SELECT status, cancel_reason, past_due_since, ended_at FROM subscriptions WHERE provider_ref = ${subId}`)[0];

  it(
    "WORST THING: only this gym's billing staff open its Paddle page — a stranger, a member, a trainer and a manager without the tick are refused and Paddle is never asked",
    async () => {
      const a = await paying();
      const b = await paying();
      const trainer = await makeUser();
      const manager = await makeUser();
      const billingManager = await makeUser();
      const member = await makeUser();
      await addStaff(a.gymId, trainer.userId, "trainer", ["members.read", "codes.invite", "attendance.read"]);
      await addStaff(a.gymId, manager.userId, "manager", ["members.read", "codes.invite", "codes.manage", "members.confirm", "members.remove", "attendance.read", "schedule.manage"]);
      await addStaff(a.gymId, billingManager.userId, "manager", ["members.read", "billing.manage"]);
      await sql`INSERT INTO gym_members (gym_id, user_id) VALUES (${a.gymId}, ${member.userId})`;

      const asked = paddle.portalCalls.length;
      // Gym B's owner, under A's id: indistinguishable from a gym that does not exist.
      expect((await openPortal(a.gymId, b.cookies)).statusCode).toBe(404);
      expect((await openPortal(a.gymId, member.cookies)).statusCode).toBe(404);
      expect((await openPortal(a.gymId, trainer.cookies)).statusCode).toBe(403);
      expect((await openPortal(a.gymId, manager.cookies)).statusCode).toBe(403);
      expect(paddle.portalCalls.length).toBe(asked);

      // A's owner, and a manager given the billing tick, get A's customer and A's plan only.
      for (const who of [a.cookies, billingManager.cookies]) {
        const res = await openPortal(a.gymId, who);
        expect(res.statusCode).toBe(200);
        expect(res.headers["cache-control"]).toBe("no-store");
        expect(paddle.portalCalls.at(-1)).toEqual({ customerId: a.customerId, subscriptionIds: [a.subId] });
        expect((JSON.parse(res.body) as { url: string }).url).toMatch(/^https:\/\/sandbox-customer-portal\.paddle\.com\/.*action=overview/);
      }
      // B's owner on B gets B's, never A's.
      expect((await openPortal(b.gymId, b.cookies)).statusCode).toBe(200);
      expect(paddle.portalCalls.at(-1)).toEqual({ customerId: b.customerId, subscriptionIds: [b.subId] });
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "WORST THING: one Paddle account paying for two gyms opens only for somebody who manages the billing of both",
    async () => {
      // Paddle keeps one customer per email and reuses it at checkout, and its page shows
      // everything that customer pays for: here gym B was paid for with gym A's email.
      const a = await paying();
      const b = await paying();
      await sql`UPDATE subscriptions SET provider_customer_ref = ${a.customerId} WHERE provider_ref = ${b.subId}`;
      const bookkeeper = await makeUser();
      await addStaff(a.gymId, bookkeeper.userId, "manager", ["members.read", "billing.manage"]);

      const asked = paddle.portalCalls.length;
      for (const who of [bookkeeper.cookies, a.cookies]) {
        const refused = await openPortal(a.gymId, who);
        expect(refused.statusCode).toBe(409);
        // Gym B's payer is not A's owner, who can't open it either: nobody is named.
        const body = JSON.parse(refused.body) as { error: string; message: string };
        expect(body.error).toBe("shared_payer");
        expect(body.message).toMatch(/The person who pays can open it\.$/);
      }
      expect(paddle.portalCalls.length).toBe(asked);

      // A's owner given B's billing too manages everything on that page: it opens.
      await addStaff(b.gymId, a.userId, "manager", ["members.read", "billing.manage"]);
      expect((await openPortal(a.gymId, a.cookies)).statusCode).toBe(200);
      expect(paddle.portalCalls.at(-1)).toEqual({ customerId: a.customerId, subscriptionIds: [a.subId] });
      expect((await openPortal(a.gymId, bookkeeper.cookies)).statusCode).toBe(409);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "WORST THING: another gym paying its own plan as this gym's owner is refunded, and never locks this gym out of its Paddle page",
    async () => {
      const victim = await owner();
      const victimTxn = opened(await checkout(victim.gymId, victim.cookies, BIG)) as ReturnType<typeof opened> & { email: string | null };
      const victimEmail = victimTxn.email;
      if (victimEmail === null) throw new Error("no owner's email");
      paddle.pay(victimTxn.transactionId, "api", true, victimEmail);
      expect(JSON.parse((await post(`/v1/orgs/${victim.gymId}/billing/checkouts/${victimTxn.checkoutId}/sync`, {}, victim.cookies)).body)).toMatchObject({ state: "paid" });

      // Another gym's owner opens Paddle's window from the browser's console with the victim's
      // owner's email: Paddle files it under the victim's account.
      const other = await owner();
      const txn = opened(await checkout(other.gymId, other.cookies, BIG));
      const subId = paddle.pay(txn.transactionId, "api", true, victimEmail.toUpperCase());
      expect(paddle.subs.get(subId)?.customer_id).toBe(paddle.customersByEmail.get(victimEmail.toLowerCase()));
      expect(JSON.parse((await post(`/v1/orgs/${other.gymId}/billing/checkouts/${txn.checkoutId}/sync`, {}, other.cookies)).body)).toEqual({ state: "refunded" });
      await runWorker();
      expect(await paidRows(other.gymId)).toEqual([]);
      expect(paddle.cancelledSubs).toContain(subId);
      expect(paddle.refunds).toContain(txn.transactionId);

      // The victim's owner still opens their own Paddle page.
      expect((await openPortal(victim.gymId, victim.cookies)).statusCode).toBe(200);
      // The other gym's owner, paying as themselves, gets the plan.
      const again = opened(await checkout(other.gymId, other.cookies, BIG));
      paddle.pay(again.transactionId);
      expect(JSON.parse((await post(`/v1/orgs/${other.gymId}/billing/checkouts/${again.checkoutId}/sync`, {}, other.cookies)).body)).toMatchObject({ state: "paid" });
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "people with no say in a gym's billing never use up its address's allowance: its owner at that address can still Subscribe",
    async () => {
      const a = await owner();
      const member = await makeUser();
      await sql`INSERT INTO gym_members (gym_id, user_id) VALUES (${a.gymId}, ${member.userId})`;
      const trainer = await makeUser();
      await addStaff(a.gymId, trainer.userId, "trainer", ["members.read"]);
      const strangers = [member, trainer, await makeUser(), await makeUser(), await makeUser(), await makeUser(), await makeUser()];
      const at = "10.99.0.7";
      const press = (cookies: Cookies, gymId: string) =>
        api().inject({
          method: "POST",
          url: `/v1/orgs/${gymId}/billing/checkout`,
          remoteAddress: at,
          headers: { "content-type": "application/json", "idempotency-key": randomBytes(8).toString("hex") },
          cookies,
          payload: JSON.stringify({ planCode: BIG }),
        });
      // 7 × 18 presses: more than the address's 120 an hour, each person under their own 20.
      const codes = new Map<number, number>();
      for (const s of strangers) {
        for (let i = 0; i < 18; i++) {
          const code = (await press(s.cookies, i % 2 === 0 ? a.gymId : "00000000-0000-4000-8000-000000000000")).statusCode;
          codes.set(code, (codes.get(code) ?? 0) + 1);
        }
      }
      expect([...codes.keys()].sort()).toEqual([403, 404]);
      const res = await press(a.cookies, a.gymId);
      expect([res.statusCode, res.body]).toEqual([200, expect.any(String)]);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "a plan paid with a discount code typed into Paddle's window is refunded: our server gives no discount",
    async () => {
      const a = await owner();
      const txn = opened(await checkout(a.gymId, a.cookies, BIG));
      const subId = paddle.pay(txn.transactionId);
      paddle.update(subId, { discount: { id: "dsc_01h0000000000000000000000" } });
      expect(JSON.parse((await post(`/v1/orgs/${a.gymId}/billing/checkouts/${txn.checkoutId}/sync`, {}, a.cookies)).body)).toEqual({ state: "refunded" });
      await runWorker();
      expect(await paidRows(a.gymId)).toEqual([]);
      expect(paddle.refunds).toContain(txn.transactionId);

      // A code for the first payment alone: the subscription shows no discount, its payment does.
      const b = await owner();
      const second = opened(await checkout(b.gymId, b.cookies, BIG));
      paddle.pay(second.transactionId);
      const paid = paddle.txns.get(second.transactionId);
      if (paid === undefined) throw new Error("no transaction");
      paddle.txns.set(second.transactionId, { ...paid, details: { totals: { grand_total: "1000", discount: "1000" } } });
      expect(JSON.parse((await post(`/v1/orgs/${b.gymId}/billing/checkouts/${second.checkoutId}/sync`, {}, b.cookies)).body)).toEqual({ state: "refunded" });
      expect(await paidRows(b.gymId)).toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "an owner's two gyms paid through windows filled in with the owner's email share one Paddle account: a clerk of one gym is told to ask the owner, by name, and the owner opens it",
    async () => {
      const boss = await owner("JP");
      const dublin = await makeGym(boss.cookies, "IE");
      await sql`UPDATE users SET display_name = 'Aoife Byrne' WHERE id = ${boss.userId}`;
      const clerk = await makeUser();
      await addStaff(boss.gymId, clerk.userId, "manager", ["members.read", "billing.manage"]);

      // The clerk pays for Tokyo and the owner for Dublin; both windows carry the owner's email.
      const tokyo = opened(await checkout(boss.gymId, clerk.cookies, BIG)) as ReturnType<typeof opened> & { email: string | null };
      const second = opened(await checkout(dublin, boss.cookies, BIG)) as ReturnType<typeof opened> & { email: string | null };
      expect(tokyo.email).not.toBeNull();
      expect(second.email).toBe(tokyo.email);
      paddle.pay(tokyo.transactionId, "api", true, tokyo.email);
      paddle.pay(second.transactionId, "api", true, second.email);
      expect((await post(`/v1/orgs/${boss.gymId}/billing/checkouts/${tokyo.checkoutId}/sync`, {}, clerk.cookies)).statusCode).toBe(200);
      expect((await post(`/v1/orgs/${dublin}/billing/checkouts/${second.checkoutId}/sync`, {}, boss.cookies)).statusCode).toBe(200);

      const refused = await openPortal(boss.gymId, clerk.cookies);
      expect(refused.statusCode).toBe(409);
      const body = JSON.parse(refused.body) as { error: string; message: string };
      expect(body.error).toBe("shared_payer");
      expect(body.message).toMatch(/Ask Aoife Byrne, the owner, to open it\.$/);
      expect((await openPortal(boss.gymId, boss.cookies)).statusCode).toBe(200);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "a gym on no paid plan has no Paddle page to open, and a Paddle answer for another customer is never passed on",
    async () => {
      const trialling = await owner();
      await confirmOwnerOf(sql, trialling.gymId);
      expect((await post(`/v1/orgs/${trialling.gymId}/trial`, {}, trialling.cookies)).statusCode).toBeLessThan(300);
      const asked = paddle.portalCalls.length;
      const none = await openPortal(trialling.gymId, trialling.cookies);
      expect(none.statusCode).toBe(404);
      expect(JSON.parse(none.body)).toMatchObject({ error: "no_paid_plan" });
      expect(paddle.portalCalls.length).toBe(asked);

      const a = await paying();
      paddle.portalWrongCustomer = true;
      const wrong = await openPortal(a.gymId, a.cookies);
      expect(wrong.statusCode).toBe(503);
      expect(wrong.body).not.toContain("paddle.com");
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "a cancel made on Paddle's page keeps the plan to the end of its month and says when it ends",
    async () => {
      const a = await paying();
      await paddleSays(a.subId, { scheduled_change: { action: "cancel", effective_at: "2027-11-01T00:00:00Z" } });
      expect((await myGym(a.gymId, a.cookies))?.subscription).toMatchObject({ status: "active", cancelAtPeriodEnd: true, currentPeriodEnd: "2027-11-01T00:00:00.000Z" });
      await paddleSays(a.subId, { status: "canceled", scheduled_change: null, canceled_at: paddle.tick() });
      const gym = await myGym(a.gymId, a.cookies);
      expect(gym?.subscription).toBeNull();
      expect(gym?.consoleReadOnly).toBe(true);
      // Ended by the gym's own choice: nothing is overdue, so Subscribe is open again.
      expect(gym?.paymentOverdue).toBe(false);
      expect((await checkout(a.gymId, a.cookies, BIG)).statusCode).toBe(200);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "a failed payment: members keep everything for 2 days, then the console goes read-only until it is paid, and the payment brings it all back",
    async () => {
      const a = await paying();
      await paddleSays(a.subId, { status: "past_due" });
      const failed = await graceRow(a.subId);
      expect(failed?.status).toBe("past_due");
      expect(failed?.past_due_since).not.toBeNull();
      let gym = await myGym(a.gymId, a.cookies);
      expect(gym).toMatchObject({ consoleReadOnly: false, paymentOverdue: false, subscription: { status: "past_due" } });
      // The page opens straight on the card, where Paddle shows what is owed.
      const onCard = await openPortal(a.gymId, a.cookies);
      expect((JSON.parse(onCard.body) as { url: string }).url).toContain("action=update_subscription_payment_method");

      // Paddle retries and fails again a day later: the grace does not start over.
      await paddleSays(a.subId, { current_billing_period: { starts_at: "2027-10-01T00:00:00Z", ends_at: "2027-11-02T00:00:00Z" } }, 24 * 60 * 60 * 1000);
      expect((await graceRow(a.subId))?.past_due_since).toEqual(failed?.past_due_since);

      // A minute short of 2 days: still in grace.
      await runWorker(GRACE_MS - 60_000);
      expect((await graceRow(a.subId))?.status).toBe("past_due");
      // Past 2 days: the plan stops, the console is read-only, and the gym is told why.
      // The sweep ends every gym's grace due, the Razorpay suite's too when it runs alongside:
      // this gym's row and its one audit line are the proof, not the run's count.
      expect((await runWorker(GRACE_MS + 5000)).gracesEnded).toBeGreaterThanOrEqual(1);
      expect(await graceRow(a.subId)).toMatchObject({ status: "expired", cancel_reason: "grace_expired" });
      gym = await myGym(a.gymId, a.cookies);
      expect(gym).toMatchObject({ subscription: null, consoleReadOnly: true, paymentOverdue: true });
      // Twice changes nothing.
      await runWorker(GRACE_MS + 10_000);
      expect(await graceRow(a.subId)).toMatchObject({ status: "expired", cancel_reason: "grace_expired" });
      expect(await sql`SELECT 1 FROM audit_log WHERE gym_id = ${a.gymId} AND action = 'billing.grace_ended'`).toHaveLength(1);

      // The fix is the card, never a second plan.
      const second = await checkout(a.gymId, a.cookies, BIG);
      expect(second.statusCode).toBe(409);
      expect(JSON.parse(second.body)).toMatchObject({ error: "payment_overdue" });
      expect((JSON.parse((await openPortal(a.gymId, a.cookies)).body) as { url: string }).url).toContain("action=update_subscription_payment_method");
      // Paddle still retrying, still unpaid: nothing opens.
      await paddleSays(a.subId, { status: "past_due" }, GRACE_MS + 20_000);
      expect((await graceRow(a.subId))?.status).toBe("expired");

      // The new card pays it: everything is back at once.
      await paddleSays(a.subId, { status: "active" }, GRACE_MS + 30_000);
      expect(await graceRow(a.subId)).toMatchObject({ status: "active", cancel_reason: null, past_due_since: null, ended_at: null });
      gym = await myGym(a.gymId, a.cookies);
      expect(gym).toMatchObject({ consoleReadOnly: false, paymentOverdue: false, subscription: { status: "active" } });
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "a payment Paddle collects inside the grace keeps the plan, and an unpaid plan Paddle ends lets the gym subscribe afresh",
    async () => {
      const a = await paying();
      await paddleSays(a.subId, { status: "past_due" });
      await paddleSays(a.subId, { status: "active" }, 24 * 60 * 60 * 1000);
      await runWorker(GRACE_MS + 5000);
      expect(await graceRow(a.subId)).toMatchObject({ status: "active", past_due_since: null });

      const b = await paying();
      await paddleSays(b.subId, { status: "past_due" });
      await runWorker(GRACE_MS + 5000);
      expect((await myGym(b.gymId, b.cookies))?.paymentOverdue).toBe(true);
      // Paddle's own retries run out and it cancels: nothing more can be collected.
      await paddleSays(b.subId, { status: "canceled", canceled_at: paddle.tick() }, GRACE_MS + 60_000);
      expect(await graceRow(b.subId)).toMatchObject({ status: "expired", cancel_reason: null });
      expect((await myGym(b.gymId, b.cookies))?.paymentOverdue).toBe(false);
      expect((await openPortal(b.gymId, b.cookies)).statusCode).toBe(404);
      expect((await checkout(b.gymId, b.cookies, BIG)).statusCode).toBe(200);
    },
    TEST_TIMEOUT_MS,
  );

  // ── A bigger size, and paying during the trial (ROADMAP Stage 3 item 1c-ii) ───
  //
  // THE WORST THING THIS HALF COULD DO: charge a gym owner twice for one press, or for a
  // size nobody at that gym chose.

  const DAY_MS = 24 * 60 * 60 * 1000;
  const sizePreview = (gymId: string, cookies: Cookies, planCode: string) => post(`/v1/orgs/${gymId}/billing/size/preview`, { planCode }, cookies);
  const sizeChange = (gymId: string, cookies: Cookies, planCode: string, key: string = randomBytes(8).toString("hex")) =>
    post(`/v1/orgs/${gymId}/billing/size`, { planCode }, cookies, { "idempotency-key": key });
  /** A gym paying for one plan through Paddle. */
  const payingOn = async (planCode: string) => {
    const a = await owner();
    const txn = opened(await checkout(a.gymId, a.cookies, planCode));
    const subId = paddle.pay(txn.transactionId);
    expect((await post(`/v1/orgs/${a.gymId}/billing/checkouts/${txn.checkoutId}/sync`, {}, a.cookies)).statusCode).toBe(200);
    return { ...a, subId };
  };
  const PRICE_OF: Record<string, readonly [string, number]> = { [SMALL]: [SMALL_PRICE, 1000], [MID]: [MID_PRICE, 1500], [BIG]: [BIG_PRICE, 2000] };
  /** A paid trial's window, as a press before 2f-i made it (1c-ii): Paddle saves the card and
   *  takes the first payment when the gym's own trial ends. No press sells one now (Kd, RULINGS
   *  2027-09-30), but those already made are still followed, so this writes the checkout row
   *  and Paddle's trial transaction that press wrote. */
  const trialWindow = async (a: { gymId: string; userId: string }, planCode: string) => {
    const own = (await sql<{ trial_ends_at: Date }[]>`
      SELECT trial_ends_at FROM subscriptions WHERE owner_id = ${a.gymId} AND provider = 'none' AND status = 'trialing'`)[0];
    const price = PRICE_OF[planCode];
    if (own === undefined || price === undefined) throw new Error("no free trial, or no such plan");
    const row = (await sql<{ id: string }[]>`
      INSERT INTO billing_checkouts (gym_id, plan_id, created_by, idempotency_key, provider, trial_ends_at)
      VALUES (${a.gymId}, (SELECT id FROM plans WHERE code = ${planCode}), ${a.userId}, ${randomBytes(8).toString("hex")}, 'paddle', ${own.trial_ends_at})
      RETURNING id`)[0];
    if (row === undefined) throw new Error("no checkout row");
    const trialDays = Math.ceil((own.trial_ends_at.getTime() - Date.now()) / DAY_MS);
    const made = await paddle.createTransaction({
      priceId: price[0],
      customData: { gym_id: a.gymId, checkout_id: row.id },
      trial: { trialDays, planCode, productId: FakePaddle.PRODUCT, name: planCode, amountMinor: price[1], currency: "USD" },
    });
    if (made.kind !== "ok") throw new Error("fake Paddle made no transaction");
    await sql`UPDATE billing_checkouts SET state = 'open', provider_ref = ${made.value.id} WHERE id = ${row.id}`;
    return { checkoutId: row.id, transactionId: made.value.id };
  };
  /** A gym in its own free trial that paid during it before 2f-i: Paddle saved the card and
   *  charged nothing. */
  const payingInTrial = async (planCode: string) => {
    const a = await owner();
    await confirmOwnerOf(sql, a.gymId);
    expect((await post(`/v1/orgs/${a.gymId}/trial`, {}, a.cookies)).statusCode).toBe(200);
    const txn = await trialWindow(a, planCode);
    const subId = paddle.pay(txn.transactionId);
    const synced = await post(`/v1/orgs/${a.gymId}/billing/checkouts/${txn.checkoutId}/sync`, {}, a.cookies);
    expect(synced.statusCode).toBe(200);
    return { ...a, subId, txn, synced: JSON.parse(synced.body) as { state: string; subscription?: Record<string, unknown> } };
  };
  const planOf = async (subId: string) =>
    (await sql<{ code: string; status: string }[]>`
      SELECT p.code, s.status FROM subscriptions s JOIN plans p ON p.id = s.plan_id WHERE s.provider_ref = ${subId}`)[0];
  const chargesFor = (subId: string) => paddle.charges.filter((c) => c.subscriptionId === subId);
  const changesAsked = (subId: string) => paddle.changeCalls.filter((c) => c.subscriptionId === subId).length;

  it(
    "WORST THING: two presses at once make one change and one charge, and nobody but this gym's billing staff can make or price one",
    async () => {
      const a = await payingOn(SMALL);
      const b = await payingOn(SMALL);
      const trainer = await makeUser();
      const manager = await makeUser();
      const member = await makeUser();
      await addStaff(a.gymId, trainer.userId, "trainer", ["members.read", "codes.invite", "attendance.read"]);
      await addStaff(a.gymId, manager.userId, "manager", ["members.read", "codes.invite", "members.confirm", "schedule.manage"]);
      await sql`INSERT INTO gym_members (gym_id, user_id) VALUES (${a.gymId}, ${member.userId})`;

      // Another gym's owner, a member, a trainer and a manager without the tick: refused, Paddle never asked.
      for (const [who, status] of [
        [b.cookies, 404],
        [member.cookies, 404],
        [trainer.cookies, 403],
        [manager.cookies, 403],
      ] as const) {
        expect((await sizeChange(a.gymId, who, BIG)).statusCode).toBe(status);
        expect((await sizePreview(a.gymId, who, BIG)).statusCode).toBe(status);
      }
      expect(changesAsked(a.subId)).toBe(0);
      expect(await planOf(a.subId)).toEqual({ code: SMALL, status: "active" });

      // Two different presses at the same moment: one change, one charge.
      paddle.changeDelayMs = 300;
      let both: Awaited<ReturnType<typeof sizeChange>>[];
      try {
        both = await Promise.all([sizeChange(a.gymId, a.cookies, BIG), sizeChange(a.gymId, a.cookies, BIG)]);
      } finally {
        paddle.changeDelayMs = 0;
      }
      expect(both.map((r) => r.statusCode).sort()).toEqual([200, 409]);
      expect(both.map((r) => (JSON.parse(r.body) as { error?: string }).error).filter(Boolean)).toEqual(["change_in_progress"]);
      expect(changesAsked(a.subId)).toBe(1);
      expect(chargesFor(a.subId)).toEqual([{ subscriptionId: a.subId, amount: 500 }]);
      expect(await planOf(a.subId)).toEqual({ code: BIG, status: "active" });

      // The same press sent again answers the same, and asks Paddle nothing.
      const key = "size-key-1";
      const c = await payingOn(SMALL);
      expect((await sizeChange(c.gymId, c.cookies, BIG, key)).statusCode).toBe(200);
      const again = await sizeChange(c.gymId, c.cookies, BIG, key);
      expect(again.statusCode).toBe(200);
      expect((JSON.parse(again.body) as { subscription: { seatCap: number } }).subscription.seatCap).toBe(5000);
      expect(changesAsked(c.subId)).toBe(1);
      expect(chargesFor(c.subId)).toHaveLength(1);
      // Gym B was never touched.
      expect(await planOf(b.subId)).toEqual({ code: SMALL, status: "active" });
      expect(changesAsked(b.subId)).toBe(0);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "the preview says what Paddle will charge now and from when, before tax and with it",
    async () => {
      const a = await payingOn(SMALL);
      const res = await sizePreview(a.gymId, a.cookies, BIG);
      expect(res.statusCode).toBe(200);
      // The fake charges half the difference ($10 → $20: $5) and 10 % tax.
      expect(JSON.parse(res.body)).toEqual({
        planCode: BIG,
        seatCap: 5000,
        priceLabel: "$20",
        dueNow: { totalLabel: "$5.50", subtotalLabel: "$5", taxLabel: "$0.50" },
        nextPaymentAt: "2027-11-01T00:00:00.000Z",
      });
      expect(changesAsked(a.subId)).toBe(0);
      paddle.down = true;
      try {
        expect((await sizePreview(a.gymId, a.cookies, BIG)).statusCode).toBe(503);
      } finally {
        paddle.down = false;
      }
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "WORST THING: a paid trial made before 2f-i: nothing charged, the trial's 2,000 members until the first payment, and the chosen size from then",
    async () => {
      const a = await payingInTrial(BIG);
      // The trial checkout asked for exactly the days left of the gym's own 15.
      expect(paddle.trialCheckouts.at(-1)).toMatchObject({ trialDays: GYM_TRIAL_DAYS, planCode: BIG, amountMinor: 2000, currency: "USD" });
      const trialEnd = paddle.subs.get(a.subId)?.next_billed_at ?? null;
      // Paddle counted 15 whole days from the fake's clock; the charge was moved to the gym's
      // own trial end, to the millisecond, so no free day is added.
      const own = (await sql<{ trial_ends_at: Date }[]>`
        SELECT trial_ends_at FROM subscriptions WHERE owner_id = ${a.gymId} AND provider = 'none'`)[0];
      expect(trialEnd).toBe(own?.trial_ends_at.toISOString());
      expect(paddle.trialMoves.filter((m) => m.subscriptionId === a.subId)).toHaveLength(1);
      // Choosing 5,000 does not open 5,000 places for free: the trial's 2,000 hold until Paddle is paid
      // (Kd, RULINGS 2027-09-25), on the screen and where a join is refused.
      expect(a.synced).toMatchObject({
        state: "paid",
        subscription: { status: "trialing", subscribed: true, priceLabel: "$20", seatCap: 2000, nextSeatCap: 5000, currentPeriodEnd: trialEnd, trialEndsAt: trialEnd },
      });
      expect(await gymSeatCap(sql, a.gymId)).toBe(2000);
      // Its own free trial gave way to the paid one; the owner's one free trial stays spent.
      const rows = await sql<{ provider: string; status: string; cancel_reason: string | null }[]>`
        SELECT provider, status, cancel_reason FROM subscriptions WHERE owner_type = 'gym' AND owner_id = ${a.gymId} ORDER BY created_at`;
      expect(rows).toEqual([
        { provider: "none", status: "expired", cancel_reason: "subscribed" },
        { provider: "paddle", status: "trialing", cancel_reason: null },
      ]);
      const mineRes = JSON.parse((await get("/v1/orgs/mine", a.cookies)).body) as { orgs: { id: string; ownerTrialUsed: boolean; consoleReadOnly: boolean }[] };
      expect(mineRes.orgs.find((o) => o.id === a.gymId)).toMatchObject({ ownerTrialUsed: true, consoleReadOnly: false });
      expect(JSON.parse((await checkout(a.gymId, a.cookies, BIG)).body)).toMatchObject({ error: "already_subscribed" });

      // The free-trial sweep, long after, leaves a paid trial to Paddle.
      expect((await expireLapsedGymTrials({ sql, log: silent }, { now: new Date(Date.now() + 30 * DAY_MS), gymIds: [a.gymId] })).expired).toBe(0);
      expect(await planOf(a.subId)).toEqual({ code: BIG, status: "trialing" });

      // The trial's last day: Paddle takes the first payment.
      await paddleSays(a.subId, {
        status: "active",
        current_billing_period: { starts_at: trialEnd ?? "", ends_at: "2027-12-11T00:00:00Z" },
        next_billed_at: "2027-12-11T00:00:00Z",
      });
      expect(await planOf(a.subId)).toEqual({ code: BIG, status: "active" });
      const converted = await sql`SELECT 1 FROM audit_log WHERE gym_id = ${a.gymId} AND action = 'billing.converted'`;
      expect(converted).toHaveLength(1);
      expect((await myGym(a.gymId, a.cookies))?.subscription).toMatchObject({
        status: "active",
        currentPeriodEnd: "2027-12-11T00:00:00.000Z",
        subscribed: true,
        seatCap: 5000,
        nextSeatCap: null,
      });
      expect(await gymSeatCap(sql, a.gymId)).toBe(5000);
    },
    TEST_TIMEOUT_MS,
  );

  // ── Paying during the trial (ROADMAP Stage 3 item 2f-i) ─────────────────────
  //
  // THE WORST THING THIS JOB COULD DO: take a gym's money in its free trial and hold it to the
  // trial's 2,000 members, or sell it a trial it never asked for.

  /** A gym in its own free trial, nothing chosen yet. */
  const inTrial = async () => {
    const a = await owner();
    await confirmOwnerOf(sql, a.gymId);
    const started = await post(`/v1/orgs/${a.gymId}/trial`, {}, a.cookies);
    expect(started.statusCode).toBe(200);
    return { ...a, started: JSON.parse(started.body) as { subscription: Record<string, unknown> } };
  };
  const ownTrialRow = async (gymId: string) =>
    (await sql<{ status: string; cancel_reason: string | null }[]>`
      SELECT status, cancel_reason FROM subscriptions WHERE owner_id = ${gymId} AND provider = 'none'`)[0];

  it(
    "WORST THING: a gym that pays in its free trial is charged now at the plan's own price, and gets its full size at once; the trial ends",
    async () => {
      const a = await inTrial();
      const trialsAsked = paddle.trialCheckouts.length;
      const txn = opened(await checkout(a.gymId, a.cookies, BIG));
      // Paddle is asked for the plan's own price, which it charges when the window is paid:
      // never a trial of the days left.
      expect(paddle.trialCheckouts.length).toBe(trialsAsked);
      const item = paddle.txns.get(txn.transactionId)?.items[0];
      expect(item?.price.id).toBe(BIG_PRICE);
      expect(item?.price.trial_period ?? null).toBeNull();
      expect(paddle.txns.get(txn.transactionId)?.details?.totals?.grand_total).toBe("2000");
      const subId = paddle.pay(txn.transactionId);
      const synced = await post(`/v1/orgs/${a.gymId}/billing/checkouts/${txn.checkoutId}/sync`, {}, a.cookies);
      expect(JSON.parse(synced.body)).toMatchObject({ state: "paid", subscription: { status: "active", seatCap: 5000, nextSeatCap: null, subscribed: true } });
      expect(await planOf(subId)).toEqual({ code: BIG, status: "active" });
      expect(await ownTrialRow(a.gymId)).toEqual({ status: "expired", cancel_reason: "subscribed" });
      expect(await gymSeatCap(sql, a.gymId)).toBe(5000);
      // Nobody else can press it: another gym's owner, and a trainer of this one.
      const b = await inTrial();
      const trainer = await makeUser();
      await addStaff(b.gymId, trainer.userId, "trainer", ["members.read"]);
      const txnsBefore = paddle.txns.size;
      expect((await checkout(b.gymId, a.cookies, BIG)).statusCode).toBe(404);
      expect((await checkout(b.gymId, trainer.cookies, BIG)).statusCode).toBe(403);
      // A press asking to keep the trial and pay later is refused as a request: no such choice.
      expect((await post(`/v1/orgs/${b.gymId}/billing/checkout`, { planCode: BIG, start: "after_trial" }, b.cookies, { "idempotency-key": "k-keep" })).statusCode).toBe(400);
      expect(paddle.txns.size).toBe(txnsBefore);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "WORST THING: a Paddle transaction that would sell a trial, or charge another price, is cancelled and never opened",
    async () => {
      const a = await inTrial();
      for (const wrong of ["trial", "amount"] as const) {
        if (wrong === "trial") paddle.sneakTrial = true;
        else paddle.wrongAmount = true;
        const res = await checkout(a.gymId, a.cookies, BIG);
        expect(res.statusCode).toBe(503);
        expect(paddle.cancelledTxns).toContain([...paddle.txns.keys()].at(-1));
      }
      expect(await ownTrialRow(a.gymId)).toEqual({ status: "trialing", cancel_reason: null });
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "a free trial holds 2,000 members from its first day; a trial started before holds what it was given",
    async () => {
      const a = await inTrial();
      expect(a.started.subscription).toMatchObject({ status: "trialing", seatCap: 2000, planSeatCap: 2000, subscribed: false });
      expect(await gymSeatCap(sql, a.gymId)).toBe(2000);
      expect((await myGym(a.gymId, a.cookies))?.subscription).toMatchObject({ seatCap: 2000, planSeatCap: 2000 });
      // A trial written before the limit had its own column ran on the smallest band (before 4a-i) and keeps its 200.
      await sql`
        UPDATE subscriptions SET trial_seat_cap = NULL, plan_id = (SELECT id FROM plans WHERE code = 'org_b1_us_m')
        WHERE owner_id = ${a.gymId} AND provider = 'none'`;
      expect(await gymSeatCap(sql, a.gymId)).toBe(200);
      expect((await myGym(a.gymId, a.cookies))?.subscription).toMatchObject({ seatCap: 200, planSeatCap: 200 });
      // ... and a paid trial made from it before 2f-i keeps that 200 until the first payment.
      const txn = await trialWindow(a, BIG);
      paddle.pay(txn.transactionId);
      await post(`/v1/orgs/${a.gymId}/billing/checkouts/${txn.checkoutId}/sync`, {}, a.cookies);
      expect(await gymSeatCap(sql, a.gymId)).toBe(200);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "a second paid trial for one gym is cancelled, and owes no refund for a checkout that charged nothing",
    async () => {
      const a = await owner();
      await confirmOwnerOf(sql, a.gymId);
      expect((await post(`/v1/orgs/${a.gymId}/trial`, {}, a.cookies)).statusCode).toBe(200);
      const first = await trialWindow(a, BIG);
      await sql`UPDATE billing_checkouts SET state = 'superseded' WHERE id = ${first.checkoutId}`;
      const second = await trialWindow(a, BIG);
      const liveSub = paddle.pay(second.transactionId);
      await post(`/v1/orgs/${a.gymId}/billing/checkouts/${second.checkoutId}/sync`, {}, a.cookies);
      // The first window was saved too, in the instant before Paddle cancelled it.
      const extraSub = paddle.pay(first.transactionId);
      await signedWebhook(subscriptionEvent(extraSub));
      await runWorker();
      expect((await paidRows(a.gymId)).map((r) => [r.provider_ref, r.status, r.cancel_reason])).toEqual([
        [liveSub, "trialing", null],
        [extraSub, "expired", "duplicate"],
      ]);
      expect(paddle.cancelledSubs).toContain(extraSub);
      expect(await refundRow(first.transactionId)).toBeNull();
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "a paid trial whose card fails when the trial ends keeps the trial's 2,000 until Paddle collects",
    async () => {
      // The first charge fails: the 5,000 chosen were never paid for, so the trial's 2,000 hold.
      const b = await payingInTrial(BIG);
      await paddleSays(b.subId, { status: "past_due" });
      expect(await graceRow(b.subId)).toMatchObject({ status: "past_due" });
      expect((await myGym(b.gymId, b.cookies))?.subscription).toMatchObject({ status: "past_due", seatCap: 2000, nextSeatCap: 5000 });
      expect(await gymSeatCap(sql, b.gymId)).toBe(2000);
      // Paddle collects: the chosen size starts.
      await paddleSays(b.subId, { status: "active" });
      expect((await myGym(b.gymId, b.cookies))?.subscription).toMatchObject({ status: "active", seatCap: 5000, nextSeatCap: null });
      expect(await gymSeatCap(sql, b.gymId)).toBe(5000);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "WORST THING: a trial window paid after the gym's own trial ended gives no free days and charges nothing: it is cancelled",
    async () => {
      const a = await owner();
      await confirmOwnerOf(sql, a.gymId);
      expect((await post(`/v1/orgs/${a.gymId}/trial`, {}, a.cookies)).statusCode).toBe(200);
      const txn = await trialWindow(a, BIG);
      expect(paddle.trialCheckouts.at(-1)?.trialDays).toBe(GYM_TRIAL_DAYS);
      // The gym's own trial runs out and is swept; the old window, still showing
      // "Due today $0.00", is paid before the worker closes it.
      await sql`UPDATE subscriptions SET trial_ends_at = now() - interval '1 day' WHERE owner_id = ${a.gymId} AND provider = 'none'`;
      expect((await expireLapsedGymTrials({ sql, log: silent }, { gymIds: [a.gymId] })).expired).toBe(1);
      const subId = paddle.pay(txn.transactionId);
      const synced = await post(`/v1/orgs/${a.gymId}/billing/checkouts/${txn.checkoutId}/sync`, {}, a.cookies);
      expect(JSON.parse(synced.body)).toEqual({ state: "trial_ended" });
      expect(paddle.cancelledSubs).toContain(subId);
      expect(paddle.activations).not.toContain(subId);
      expect(chargesFor(subId)).toEqual([]);
      expect(await planOf(subId)).toEqual({ code: BIG, status: "expired" });
      expect(await gymSeatCap(sql, a.gymId)).toBeNull();
      expect((await myGym(a.gymId, a.cookies))?.subscription).toBeNull();
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "WORST THING: a paid trial lined up with the gym's own is never cancelled in the gap before Paddle's first charge",
    async () => {
      const a = await payingInTrial(SMALL);
      expect(paddle.trialMoves.filter((m) => m.subscriptionId === a.subId)).toHaveLength(1);
      // Both ends passed two minutes ago; Paddle has not taken the first charge yet.
      const ended = new Date(Date.now() - 2 * 60 * 1000);
      await sql`UPDATE subscriptions SET trial_ends_at = ${ended} WHERE owner_id = ${a.gymId} AND provider = 'none'`;
      paddle.update(a.subId, { next_billed_at: ended.toISOString() });
      expect((await signedWebhook(subscriptionEvent(a.subId, "subscription.updated"))).statusCode).toBe(200);
      await runWorker();
      expect((await sizeChange(a.gymId, a.cookies, BIG)).statusCode).toBe(200);
      expect(paddle.cancelledSubs).not.toContain(a.subId);
      expect(paddle.activations).not.toContain(a.subId);
      expect(await planOf(a.subId)).toEqual({ code: BIG, status: "trialing" });
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "a trial window left open when the gym's own trial ends is closed at Paddle, once",
    async () => {
      const a = await owner();
      await confirmOwnerOf(sql, a.gymId);
      expect((await post(`/v1/orgs/${a.gymId}/trial`, {}, a.cookies)).statusCode).toBe(200);
      const txn = await trialWindow(a, BIG);
      await runWorker();
      expect(paddle.cancelledTxns).not.toContain(txn.transactionId);
      await sql`UPDATE subscriptions SET trial_ends_at = now() - interval '1 minute' WHERE owner_id = ${a.gymId} AND provider = 'none'`;
      await sql`UPDATE billing_checkouts SET trial_ends_at = now() - interval '1 minute' WHERE id = ${txn.checkoutId}`;
      await runWorker();
      await runWorker();
      expect(paddle.cancelledTxns.filter((t) => t === txn.transactionId)).toHaveLength(1);
      const state = await sql<{ state: string }[]>`SELECT state FROM billing_checkouts WHERE id = ${txn.checkoutId}`;
      expect(state[0]?.state).toBe("superseded");
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "a trial ending within the hour is charged when saved, the day its window named; a refused charge cancels it",
    async () => {
      for (const refused of [false, true]) {
        const a = await owner();
        await confirmOwnerOf(sql, a.gymId);
        expect((await post(`/v1/orgs/${a.gymId}/trial`, {}, a.cookies)).statusCode).toBe(200);
        const txn = await trialWindow(a, BIG);
        await sql`UPDATE subscriptions SET trial_ends_at = now() + interval '30 minutes' WHERE owner_id = ${a.gymId} AND provider = 'none'`;
        paddle.refuseNextActivation = refused;
        const subId = paddle.pay(txn.transactionId);
        const synced = JSON.parse((await post(`/v1/orgs/${a.gymId}/billing/checkouts/${txn.checkoutId}/sync`, {}, a.cookies)).body) as { state: string };
        if (refused) {
          expect(synced).toEqual({ state: "trial_ended" });
          expect(paddle.cancelledSubs).toContain(subId);
          expect(chargesFor(subId)).toEqual([]);
        } else {
          expect(synced).toMatchObject({ state: "paid", subscription: { status: "active", seatCap: 5000 } });
          expect(chargesFor(subId)).toEqual([{ subscriptionId: subId, amount: 2000 }]);
        }
      }
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "a price made for a trial is read as our plan only at that plan's amount, currency and month",
    async () => {
      const variants = [
        { unit_price: { amount: "1999", currency_code: "USD" } },
        { unit_price: { amount: "2000", currency_code: "EUR" } },
        { billing_cycle: { interval: "year" as const, frequency: 1 } },
      ];
      for (const patch of variants) {
        const a = await owner();
        await confirmOwnerOf(sql, a.gymId);
        expect((await post(`/v1/orgs/${a.gymId}/trial`, {}, a.cookies)).statusCode).toBe(200);
        const txn = await trialWindow(a, BIG);
        const subId = paddle.pay(txn.transactionId);
        const item = paddle.subs.get(subId)?.items[0];
        if (item === undefined) throw new Error("fake Paddle made no item");
        paddle.update(subId, { items: [{ ...item, price: { ...item.price, ...patch } }] });
        const synced = await post(`/v1/orgs/${a.gymId}/billing/checkouts/${txn.checkoutId}/sync`, {}, a.cookies);
        expect(JSON.parse(synced.body)).toEqual({ state: "waiting" });
        expect(await paidRows(a.gymId)).toEqual([]);
      }
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "a change cut off before it finished does not block the next, and its own key then says so",
    async () => {
      const a = await payingOn(SMALL);
      const row = (await sql<{ id: string; plan_id: string }[]>`
        SELECT id, plan_id FROM subscriptions WHERE provider_ref = ${a.subId}`)[0];
      if (row === undefined) throw new Error("no paid plan");
      await sql`
        INSERT INTO billing_plan_changes (gym_id, subscription_id, from_plan_id, to_plan_id, idempotency_key, provider, created_at)
        VALUES (${a.gymId}, ${row.id}, ${row.plan_id}, (SELECT id FROM plans WHERE code = ${BIG}), 'stuck-1', 'paddle', now() - interval '3 minutes')`;
      expect((await sizeChange(a.gymId, a.cookies, BIG)).statusCode).toBe(200);
      const stuck = await sizeChange(a.gymId, a.cookies, BIG, "stuck-1");
      expect(stuck.statusCode).toBe(503);
      expect(JSON.parse(stuck.body)).toMatchObject({ error: "interrupted" });
      expect(chargesFor(a.subId)).toHaveLength(1);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "a bigger size during the paid trial charges nothing now and opens no places: the new price and size start with the first payment",
    async () => {
      const a = await payingInTrial(SMALL);
      const preview = JSON.parse((await sizePreview(a.gymId, a.cookies, BIG)).body) as { dueNow: unknown; nextPaymentAt: string | null };
      expect(preview.dueNow).toBeNull();
      expect(preview.nextPaymentAt).toBe(paddle.subs.get(a.subId)?.next_billed_at);
      const res = await sizeChange(a.gymId, a.cookies, BIG);
      expect(res.statusCode).toBe(200);
      // SMALL's 1 place was under the trial's 2,000; BIG's 5,000 wait for the first payment.
      expect(JSON.parse(res.body)).toMatchObject({ subscription: { status: "trialing", seatCap: 2000, nextSeatCap: 5000, priceLabel: "$20", subscribed: true } });
      expect(await gymSeatCap(sql, a.gymId)).toBe(2000);
      expect(paddle.changeCalls.filter((c) => c.subscriptionId === a.subId)).toEqual([{ subscriptionId: a.subId, priceId: BIG_PRICE, mode: "do_not_bill" }]);
      expect(chargesFor(a.subId)).toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "a declined card changes nothing and is answered the same again; a lost answer is never charged twice",
    async () => {
      const a = await payingOn(SMALL);
      paddle.declineNextChange = true;
      const declined = await sizeChange(a.gymId, a.cookies, BIG, "declined-1");
      expect(declined.statusCode).toBe(409);
      expect(JSON.parse(declined.body)).toMatchObject({ error: "change_declined" });
      expect(await planOf(a.subId)).toEqual({ code: SMALL, status: "active" });
      expect(chargesFor(a.subId)).toEqual([]);
      const replay = await sizeChange(a.gymId, a.cookies, BIG, "declined-1");
      expect(JSON.parse(replay.body)).toMatchObject({ error: "change_declined" });
      expect(changesAsked(a.subId)).toBe(1);

      // Paddle made the change but its answer was lost: the next press reads Paddle first.
      paddle.loseChangeAnswer = true;
      const lost = await sizeChange(a.gymId, a.cookies, BIG);
      expect(lost.statusCode).toBe(503);
      expect(JSON.parse(lost.body)).toMatchObject({ error: "change_unconfirmed" });
      const retried = await sizeChange(a.gymId, a.cookies, BIG);
      expect(retried.statusCode).toBe(200);
      expect(changesAsked(a.subId)).toBe(2);
      expect(chargesFor(a.subId)).toHaveLength(1);
      expect(await planOf(a.subId)).toEqual({ code: BIG, status: "active" });
      const states = await sql<{ state: string; failure: string | null }[]>`
        SELECT state, failure FROM billing_plan_changes WHERE gym_id = ${a.gymId} ORDER BY created_at`;
      expect(states).toEqual([
        { state: "failed", failure: "change_declined" },
        { state: "failed", failure: "change_unconfirmed" },
        { state: "done", failure: null },
      ]);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "refused: the same size, a free trial with no card, an overdue plan, a plan set to end, an unknown plan, no key",
    async () => {
      const a = await payingOn(MID);
      const res = await sizeChange(a.gymId, a.cookies, MID);
      expect(res.statusCode).toBe(409);
      expect(JSON.parse(res.body)).toMatchObject({ error: "same_size" });
      expect((await sizeChange(a.gymId, a.cookies, "org_nope")).statusCode).toBe(404);
      expect((await post(`/v1/orgs/${a.gymId}/billing/size`, { planCode: BIG }, a.cookies)).statusCode).toBe(400);

      const trial = await owner();
      await confirmOwnerOf(sql, trial.gymId);
      expect((await post(`/v1/orgs/${trial.gymId}/trial`, {}, trial.cookies)).statusCode).toBe(200);
      expect(JSON.parse((await sizeChange(trial.gymId, trial.cookies, BIG)).body)).toMatchObject({ error: "no_paid_plan" });

      const overdue = await payingOn(SMALL);
      await paddleSays(overdue.subId, { status: "past_due" });
      expect(JSON.parse((await sizeChange(overdue.gymId, overdue.cookies, BIG)).body)).toMatchObject({ error: "payment_overdue" });

      const ending = await payingOn(SMALL);
      await paddleSays(ending.subId, { scheduled_change: { action: "cancel", effective_at: "2027-11-01T00:00:00Z" } });
      expect(JSON.parse((await sizeChange(ending.gymId, ending.cookies, BIG)).body)).toMatchObject({ error: "plan_ending" });
      expect(changesAsked(a.subId) + changesAsked(overdue.subId) + changesAsked(ending.subId)).toBe(0);
    },
    TEST_TIMEOUT_MS,
  );

  // ── A smaller size (ROADMAP Stage 3 item 1c-iii) ──────────────────────────────
  //
  // THE WORST THING THIS HALF COULD DO: somebody who is not this gym's billing staff shrinks
  // its plan, a gym ends up on a size smaller than the members it has, or a gym loses the size
  // it paid for before its month ends (Kd, RULINGS 2027-09-25).

  const cancelChange = (gymId: string, cookies: Cookies) =>
    api().inject({ method: "DELETE", url: `/v1/orgs/${gymId}/billing/size/pending`, remoteAddress: nextIp(), cookies });
  const seatsOf = async (gymId: string) =>
    (await sql<{ n: number }[]>`
      SELECT count(*)::int AS n FROM gym_members m
      WHERE m.gym_id = ${gymId} AND m.removed_at IS NULL AND m.complimentary = false
        AND NOT EXISTS (SELECT 1 FROM gym_staff s WHERE s.gym_id = m.gym_id AND s.user_id = m.user_id)`)[0]?.n ?? 0;
  const addMember = async (gymId: string) => {
    const person = await makeUser();
    await sql`INSERT INTO gym_members (gym_id, user_id) VALUES (${gymId}, ${person.userId})`;
  };
  /** Somebody applies with the gym's code; the owner confirms them (the seat is taken there). */
  const applyToJoin = async (gymId: string): Promise<{ applicationId: string }> => {
    const person = await makeUser();
    const code = (await sql<{ code: string }[]>`SELECT code FROM gym_codes WHERE gym_id = ${gymId} AND removed_at IS NULL LIMIT 1`)[0]?.code;
    if (code === undefined) throw new Error("the gym has no code");
    const res = await post("/v1/orgs/join", { code }, person.cookies);
    expect(res.statusCode).toBe(200);
    const id = (JSON.parse(res.body) as { application?: { id: string } }).application?.id;
    if (id === undefined) throw new Error("apply returned no application");
    return { applicationId: id };
  };
  const confirmJoin = (gymId: string, applicationId: string, cookies: Cookies) =>
    post(`/v1/orgs/${gymId}/applications/${applicationId}/confirm`, {}, cookies);
  const pendingOf = async (subId: string) =>
    (await sql<{ code: string | null; pending_from: Date | null }[]>`
      SELECT p.code, s.pending_from FROM subscriptions s LEFT JOIN plans p ON p.id = s.pending_plan_id
      WHERE s.provider_ref = ${subId}`)[0];
  /** Run the worker at this instant (the fake's paid month ends 2027-11-01). */
  const workerAt = (at: string) => runWorker(Date.parse(at) - Date.now());
  const PERIOD_END = "2027-11-01T00:00:00.000Z";
  /** Three hours before it: when a smaller size is decided. */
  const DECIDE_AT = "2027-10-31T21:00:00.000Z";
  const mailTo = (to: string) => mails.sent.filter((m) => m.to === to);
  const emailOf = async (userId: string) => (await sql<{ email: string }[]>`SELECT email FROM users WHERE id = ${userId}`)[0]?.email ?? "";

  it(
    "WORST THING: only this gym's billing staff choose or cancel a smaller size; the gym keeps its whole size until the date; too many members then keeps it, with nobody removed",
    async () => {
      const a = await payingOn(MID);
      const b = await payingOn(MID);
      const trainer = await makeUser();
      const manager = await makeUser();
      const billing = await makeUser();
      const member = await makeUser();
      await addStaff(a.gymId, trainer.userId, "trainer", ["members.read", "codes.invite", "attendance.read"]);
      await addStaff(a.gymId, manager.userId, "manager", ["members.read", "codes.invite", "members.confirm", "schedule.manage"]);
      await addStaff(a.gymId, billing.userId, "manager", ["members.read", "billing.manage"]);
      await sql`INSERT INTO gym_members (gym_id, user_id) VALUES (${a.gymId}, ${member.userId})`;

      // Another gym's owner, a member, a trainer and a manager without the tick: refused, nothing written.
      for (const [who, status] of [
        [b.cookies, 404],
        [member.cookies, 404],
        [trainer.cookies, 403],
        [manager.cookies, 403],
      ] as const) {
        expect((await sizeChange(a.gymId, who, SMALL)).statusCode).toBe(status);
        expect((await sizePreview(a.gymId, who, SMALL)).statusCode).toBe(status);
        expect((await cancelChange(a.gymId, who)).statusCode).toBe(status);
      }
      expect(await pendingOf(a.subId)).toEqual({ code: null, pending_from: null });

      // Two members and a size for one: it may be chosen; the gym keeps all 50 places meanwhile.
      await addMember(a.gymId);
      expect(await seatsOf(a.gymId)).toBe(2);
      expect((await sizeChange(a.gymId, a.cookies, SMALL)).statusCode).toBe(200);
      expect(await gymSeatCap(sql, a.gymId)).toBe(50);
      const third = await applyToJoin(a.gymId);
      expect((await confirmJoin(a.gymId, third.applicationId, a.cookies)).statusCode).toBe(200);
      expect(await seatsOf(a.gymId)).toBe(3);

      // Decided with three members: it stays on 50, nothing asked of Paddle, nobody removed.
      await workerAt(DECIDE_AT);
      expect(changesAsked(a.subId)).toBe(0);
      expect(await planOf(a.subId)).toEqual({ code: MID, status: "active" });
      expect(await pendingOf(a.subId)).toEqual({ code: null, pending_from: null });
      expect(await seatsOf(a.gymId)).toBe(3);
      expect(await gymSeatCap(sql, a.gymId)).toBe(50);
      expect((await myGym(a.gymId, a.cookies))?.subscription).toMatchObject({ seatCap: 50, priceLabel: "$15", pendingSize: null, sizeKept: { seatCap: 1, members: 3 } });
      // Told by email: the owner and the manager with the billing tick, once each; nobody else.
      const ownerMail = mailTo(await emailOf(a.userId));
      expect(ownerMail.map((m) => m.subject)).toEqual([expect.stringMatching(/ stays on up to 50 members$/)]);
      expect(ownerMail[0]?.text).toContain("had 3 members when its smaller size was due, more than the 1 it allows");
      expect(ownerMail[0]?.text).toContain("Nobody was removed.");
      expect(mailTo(await emailOf(billing.userId))).toHaveLength(1);
      for (const other of [trainer, manager, member]) expect(mailTo(await emailOf(other.userId))).toEqual([]);
      // Another run: no second email, nothing more.
      await workerAt("2027-10-31T21:30:00.000Z");
      expect(mailTo(await emailOf(a.userId))).toHaveLength(1);
      expect(changesAsked(a.subId)).toBe(0);
      // Still said after the first payment on the size kept; gone after the one after it.
      await paddleSays(a.subId, { current_billing_period: { starts_at: "2027-11-01T00:00:00Z", ends_at: "2027-12-01T00:00:00Z" }, next_billed_at: "2027-12-01T00:00:00Z" });
      expect((await myGym(a.gymId, a.cookies))?.subscription).toMatchObject({ sizeKept: { seatCap: 1, members: 3 } });
      await paddleSays(a.subId, { current_billing_period: { starts_at: "2027-12-01T00:00:00Z", ends_at: "2028-01-01T00:00:00Z" }, next_billed_at: "2028-01-01T00:00:00Z" });
      expect((await myGym(a.gymId, a.cookies))?.subscription).toMatchObject({ sizeKept: null });
      // And choosing again clears it at once.
      await paddleSays(a.subId, { current_billing_period: { starts_at: "2027-10-01T00:00:00Z", ends_at: "2027-11-01T00:00:00Z" }, next_billed_at: "2027-11-01T00:00:00Z" });
      expect((await sizeChange(a.gymId, a.cookies, SMALL)).statusCode).toBe(200);
      expect((await myGym(a.gymId, a.cookies))?.subscription).toMatchObject({ sizeKept: null, pendingSize: { seatCap: 1 } });
      expect(changesAsked(b.subId)).toBe(0);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "WORST THING: a join at the same instant as the size is decided: whichever comes first wins, and a gym never has more members than its limit",
    async () => {
      // The join lands while Paddle is making the change: the smaller limit already holds.
      const c = await payingOn(MID);
      await addMember(c.gymId);
      expect((await sizeChange(c.gymId, c.cookies, SMALL)).statusCode).toBe(200);
      const waiting = await applyToJoin(c.gymId);
      const joined: { body: string | null } = { body: null };
      paddle.duringNextChange = async () => {
        joined.body = (await confirmJoin(c.gymId, waiting.applicationId, c.cookies)).body;
      };
      await workerAt(DECIDE_AT);
      expect(JSON.parse(joined.body ?? "null")).toMatchObject({ error: "seat_cap_reached" });
      expect(await planOf(c.subId)).toEqual({ code: SMALL, status: "active" });
      expect(await seatsOf(c.gymId)).toBe(1);

      // The join comes first: two members, so the smaller size is not made.
      const d = await payingOn(MID);
      await addMember(d.gymId);
      expect((await sizeChange(d.gymId, d.cookies, SMALL)).statusCode).toBe(200);
      const early = await applyToJoin(d.gymId);
      expect((await confirmJoin(d.gymId, early.applicationId, d.cookies)).statusCode).toBe(200);
      await workerAt(DECIDE_AT);
      expect(await planOf(d.subId)).toEqual({ code: MID, status: "active" });
      expect(changesAsked(d.subId)).toBe(0);

      // At the same instant, several times: never more members than the limit.
      for (let round = 0; round < 4; round++) {
        const e = await payingOn(MID);
        await addMember(e.gymId);
        expect((await sizeChange(e.gymId, e.cookies, SMALL)).statusCode).toBe(200);
        const at = await applyToJoin(e.gymId);
        await Promise.all([workerAt(DECIDE_AT), confirmJoin(e.gymId, at.applicationId, e.cookies)]);
        const cap = await gymSeatCap(sql, e.gymId);
        expect(await seatsOf(e.gymId), `round ${String(round)}`).toBeLessThanOrEqual(cap ?? 0);
      }
    },
    TEST_TIMEOUT_MS,
  );
  it(
    "a smaller size on a paying plan: nothing charged or asked of Paddle, the whole size kept, its price from the end of the month paid, and Cancel undoes it",
    async () => {
      const a = await payingOn(MID);
      const preview = await sizePreview(a.gymId, a.cookies, SMALL);
      expect(preview.statusCode).toBe(200);
      expect(JSON.parse(preview.body)).toEqual({ planCode: SMALL, seatCap: 1, priceLabel: "$10", dueNow: null, nextPaymentAt: PERIOD_END });

      const res = await sizeChange(a.gymId, a.cookies, SMALL, "smaller-1");
      expect(res.statusCode).toBe(200);
      const waiting = { seatCap: 1, priceLabel: "$10", from: PERIOD_END, decideAt: DECIDE_AT };
      expect(JSON.parse(res.body)).toMatchObject({ subscription: { status: "active", priceLabel: "$15", seatCap: 50, nextSeatCap: null, pendingSize: waiting, sizeKept: null } });
      expect((await myGym(a.gymId, a.cookies))?.subscription).toMatchObject({ seatCap: 50, pendingSize: waiting });
      expect(await gymSeatCap(sql, a.gymId)).toBe(50);
      expect(changesAsked(a.subId)).toBe(0);
      expect(chargesFor(a.subId)).toEqual([]);
      expect(await planOf(a.subId)).toEqual({ code: MID, status: "active" });

      // The same press again answers the same; the size it is on is refused.
      expect((await sizeChange(a.gymId, a.cookies, SMALL, "smaller-1")).statusCode).toBe(200);
      expect(JSON.parse((await sizeChange(a.gymId, a.cookies, MID)).body)).toMatchObject({ error: "same_size" });
      const scheduled = await sql`SELECT 1 FROM audit_log WHERE gym_id = ${a.gymId} AND action = 'billing.size_change_scheduled'`;
      expect(scheduled).toHaveLength(1);

      // Cancel this change: nothing waits, still nothing asked of Paddle; twice is fine.
      for (let i = 0; i < 2; i++) {
        const cancelled = await cancelChange(a.gymId, a.cookies);
        expect(cancelled.statusCode).toBe(200);
        expect(JSON.parse(cancelled.body)).toMatchObject({ subscription: { seatCap: 50, priceLabel: "$15", pendingSize: null } });
      }
      await workerAt(DECIDE_AT);
      expect(changesAsked(a.subId)).toBe(0);
      expect(await planOf(a.subId)).toEqual({ code: MID, status: "active" });
      expect(mailTo(await emailOf(a.userId))).toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "when the members fit, the worker makes the smaller size at Paddle hours before the month ends, billing and crediting nothing, once",
    async () => {
      const a = await payingOn(MID);
      await addMember(a.gymId);
      expect((await sizeChange(a.gymId, a.cookies, SMALL)).statusCode).toBe(200);
      // Days before the end: nothing yet.
      await workerAt("2027-10-20T00:00:00Z");
      expect(changesAsked(a.subId)).toBe(0);
      // At the decide time: one member fits the size for one; made with nothing billed now.
      await workerAt(DECIDE_AT);
      expect(paddle.changeCalls.filter((c) => c.subscriptionId === a.subId)).toEqual([{ subscriptionId: a.subId, priceId: SMALL_PRICE, mode: "do_not_bill" }]);
      expect(chargesFor(a.subId)).toEqual([]);
      expect(await planOf(a.subId)).toEqual({ code: SMALL, status: "active" });
      expect(await pendingOf(a.subId)).toEqual({ code: null, pending_from: null });
      expect((await myGym(a.gymId, a.cookies))?.subscription).toMatchObject({ seatCap: 1, priceLabel: "$10", pendingSize: null, sizeKept: null, currentPeriodEnd: PERIOD_END });
      // Again, and again later: nothing more asked, nobody emailed.
      await workerAt("2027-10-31T21:30:00Z");
      await workerAt("2027-10-31T22:00:00Z");
      expect(changesAsked(a.subId)).toBe(1);
      expect(mailTo(await emailOf(a.userId))).toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "three days before, billing staff are emailed once if the gym still has too many members; never when it fits",
    async () => {
      const a = await payingOn(MID);
      await addMember(a.gymId);
      await addMember(a.gymId);
      expect((await sizeChange(a.gymId, a.cookies, SMALL)).statusCode).toBe(200);
      const fits = await payingOn(MID);
      expect((await sizeChange(fits.gymId, fits.cookies, SMALL)).statusCode).toBe(200);

      await workerAt("2027-10-28T12:00:00Z");
      expect(mailTo(await emailOf(a.userId))).toEqual([]);
      await workerAt("2027-10-29T01:00:00Z");
      await workerAt("2027-10-29T02:00:00Z");
      const sent = mailTo(await emailOf(a.userId));
      expect(sent).toHaveLength(1);
      expect(sent[0]?.text).toMatch(/has 2 members now\. If you do nothing, on 31 Oct Billing Gym \d+ will stay on up to 50 members at \$15 a month\./);
      expect(sent[0]?.text).toContain("To move to 1, remove 1 member before 31 Oct,");
      expect(sent[0]?.text).toContain(`http://localhost:5173/console/`);
      expect(mailTo(await emailOf(fits.userId))).toEqual([]);
      expect(changesAsked(a.subId) + changesAsked(fits.subId)).toBe(0);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "too many members for the size asked for, and a smaller one fits them: the smallest that fits is made instead, and the gym is told",
    async () => {
      const a = await payingOn(BIG);
      await addMember(a.gymId);
      await addMember(a.gymId);
      await addMember(a.gymId);
      expect((await sizeChange(a.gymId, a.cookies, SMALL)).statusCode).toBe(200);
      // Before the day, the card says where it will move if nothing is done.
      expect((await myGym(a.gymId, a.cookies))?.subscription).toMatchObject({
        seatCap: 5000,
        pendingSize: { seatCap: 1, ifTooMany: { planCode: MID, seatCap: 50, priceLabel: "$15" } },
      });
      await workerAt(DECIDE_AT);
      expect(paddle.changeCalls.filter((c) => c.subscriptionId === a.subId)).toEqual([{ subscriptionId: a.subId, priceId: MID_PRICE, mode: "do_not_bill" }]);
      expect(chargesFor(a.subId)).toEqual([]);
      expect(await planOf(a.subId)).toEqual({ code: MID, status: "active" });
      expect(await seatsOf(a.gymId)).toBe(3);
      expect((await myGym(a.gymId, a.cookies))?.subscription).toMatchObject({
        seatCap: 50,
        priceLabel: "$15",
        pendingSize: null,
        sizeKept: null,
        sizeFitted: { askedSeatCap: 1, members: 3 },
      });
      const sent = mailTo(await emailOf(a.userId));
      expect(sent.map((m) => m.subject)).toEqual([expect.stringMatching(/ moved to up to 50 members$/)]);
      expect(sent[0]?.text).toContain("had 3 members when its smaller size was due, more than the 1 it allows");
      const audit = await sql`SELECT 1 FROM audit_log WHERE gym_id = ${a.gymId} AND action = 'billing.size_change_fitted'`;
      expect(audit).toHaveLength(1);
      // Still said after the first payment at the new size; gone after the one after it.
      await paddleSays(a.subId, { current_billing_period: { starts_at: "2027-11-01T00:00:00Z", ends_at: "2027-12-01T00:00:00Z" }, next_billed_at: "2027-12-01T00:00:00Z" });
      expect((await myGym(a.gymId, a.cookies))?.subscription).toMatchObject({ sizeFitted: { askedSeatCap: 1, members: 3 } });
      await paddleSays(a.subId, { current_billing_period: { starts_at: "2027-12-01T00:00:00Z", ends_at: "2028-01-01T00:00:00Z" }, next_billed_at: "2028-01-01T00:00:00Z" });
      expect((await myGym(a.gymId, a.cookies))?.subscription).toMatchObject({ sizeFitted: null });
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "too close to the charge the worker waits, and a month renewed at the old price is credited back by Paddle's proration",
    async () => {
      const a = await payingOn(MID);
      expect((await sizeChange(a.gymId, a.cookies, SMALL)).statusCode).toBe(200);
      // Twenty minutes before the charge Paddle takes no change: nothing is asked.
      await workerAt("2027-10-31T23:40:00Z");
      expect(changesAsked(a.subId)).toBe(0);
      expect(await pendingOf(a.subId)).toMatchObject({ code: SMALL });

      // Paddle renews at $15 for November.
      await paddleSays(
        a.subId,
        { current_billing_period: { starts_at: "2027-11-01T00:00:00Z", ends_at: "2027-12-01T00:00:00Z" }, next_billed_at: "2027-12-01T00:00:00Z" },
        Date.parse("2027-11-01T00:05:00Z") - Date.now(),
      );
      // The worker ran with that event: the smaller size is made with the rest of November
      // credited (the fake: half the $5 difference back).
      expect(paddle.changeCalls.filter((c) => c.subscriptionId === a.subId)).toEqual([
        { subscriptionId: a.subId, priceId: SMALL_PRICE, mode: "prorated_immediately" },
      ]);
      expect(chargesFor(a.subId)).toEqual([{ subscriptionId: a.subId, amount: -250 }]);
      expect(await planOf(a.subId)).toEqual({ code: SMALL, status: "active" });
      expect(await pendingOf(a.subId)).toEqual({ code: null, pending_from: null });
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "a refusing Paddle is asked again later, not every run; Cancel waits while the worker is at Paddle",
    async () => {
      const a = await payingOn(MID);
      expect((await sizeChange(a.gymId, a.cookies, SMALL)).statusCode).toBe(200);
      paddle.declineChangeFor = a.subId;
      await workerAt("2027-10-31T21:00:00Z");
      await workerAt("2027-10-31T21:01:00Z");
      expect(changesAsked(a.subId)).toBe(1);
      expect(await pendingOf(a.subId)).toMatchObject({ code: SMALL });
      // Ten minutes on it is asked again, and made.
      await workerAt("2027-10-31T21:11:00Z");
      expect(changesAsked(a.subId)).toBe(2);
      expect(await planOf(a.subId)).toEqual({ code: SMALL, status: "active" });

      // A change under way at Paddle: Cancel is told to wait, and drops nothing.
      const c = await payingOn(MID);
      expect((await sizeChange(c.gymId, c.cookies, SMALL)).statusCode).toBe(200);
      const row = (await sql<{ id: string; plan_id: string; pending_plan_id: string }[]>`
        SELECT id, plan_id, pending_plan_id FROM subscriptions WHERE provider_ref = ${c.subId}`)[0];
      if (row === undefined) throw new Error("no paid plan");
      await sql`
        INSERT INTO billing_plan_changes (gym_id, subscription_id, from_plan_id, to_plan_id, idempotency_key, provider)
        VALUES (${c.gymId}, ${row.id}, ${row.plan_id}, ${row.pending_plan_id}, 'worker-holds', 'paddle')`;
      const cancelled = await cancelChange(c.gymId, c.cookies);
      expect(cancelled.statusCode).toBe(409);
      expect(JSON.parse(cancelled.body)).toMatchObject({ error: "change_in_progress" });
      expect(await pendingOf(c.subId)).toMatchObject({ code: SMALL });
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "a bigger size while a smaller one waits is charged from the size paid for, and the smaller one is dropped",
    async () => {
      const a = await payingOn(MID);
      expect((await sizeChange(a.gymId, a.cookies, SMALL)).statusCode).toBe(200);
      const res = await sizeChange(a.gymId, a.cookies, BIG);
      expect(res.statusCode).toBe(200);
      // $15 → $20 for half a month: $2.50, the fake's sum from what Paddle still bills.
      expect(chargesFor(a.subId)).toEqual([{ subscriptionId: a.subId, amount: 250 }]);
      expect(JSON.parse(res.body)).toMatchObject({ subscription: { seatCap: 5000, priceLabel: "$20", pendingSize: null } });
      expect(await pendingOf(a.subId)).toEqual({ code: null, pending_from: null });
      await workerAt(DECIDE_AT);
      expect(changesAsked(a.subId)).toBe(1);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "a smaller size in the paid trial is made at once with nothing charged; too many members, or a refusal, leaves the limit as it was",
    async () => {
      const a = await payingInTrial(BIG);
      const preview = JSON.parse((await sizePreview(a.gymId, a.cookies, MID)).body) as { dueNow: unknown; nextPaymentAt: string | null };
      expect(preview).toMatchObject({ dueNow: null, nextPaymentAt: paddle.subs.get(a.subId)?.next_billed_at });
      const res = await sizeChange(a.gymId, a.cookies, MID);
      expect(res.statusCode).toBe(200);
      expect(JSON.parse(res.body)).toMatchObject({ subscription: { status: "trialing", seatCap: 50, nextSeatCap: null, priceLabel: "$15", pendingSize: null } });
      expect(paddle.changeCalls.filter((c) => c.subscriptionId === a.subId).at(-1)).toEqual({ subscriptionId: a.subId, priceId: MID_PRICE, mode: "do_not_bill" });
      expect(chargesFor(a.subId)).toEqual([]);
      expect(await pendingOf(a.subId)).toEqual({ code: null, pending_from: null });

      // Two members and a size for one, in a trial where it would be made now: refused.
      await addMember(a.gymId);
      await addMember(a.gymId);
      const tooMany = await sizeChange(a.gymId, a.cookies, SMALL);
      expect(tooMany.statusCode).toBe(409);
      expect(JSON.parse(tooMany.body)).toMatchObject({
        error: "too_many_members",
        message: "You have 2 members, and that size is for up to 1. Remove 1 first, or keep your size.",
      });

      const b = await payingInTrial(BIG);
      paddle.declineNextChange = true;
      expect(JSON.parse((await sizeChange(b.gymId, b.cookies, MID)).body)).toMatchObject({ error: "change_declined" });
      expect(await pendingOf(b.subId)).toEqual({ code: null, pending_from: null });
      expect(await gymSeatCap(sql, b.gymId)).toBe(2000);
      expect(await planOf(b.subId)).toEqual({ code: BIG, status: "trialing" });
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "a paid trial's smaller size cut off mid-way is finished by the worker, not left holding the gym",
    async () => {
      const a = await payingInTrial(BIG);
      const row = (await sql<{ id: string; plan_id: string }[]>`
        SELECT id, plan_id FROM subscriptions WHERE provider_ref = ${a.subId}`)[0];
      if (row === undefined) throw new Error("no paid plan");
      // The press recorded the smaller size and its change, then the server stopped.
      await sql`
        UPDATE subscriptions SET pending_plan_id = (SELECT id FROM plans WHERE code = ${MID}),
               pending_from = now() - interval '5 minutes', pending_held_at = now() - interval '5 minutes'
        WHERE id = ${row.id}`;
      await sql`
        INSERT INTO billing_plan_changes (gym_id, subscription_id, from_plan_id, to_plan_id, idempotency_key, provider, created_at)
        VALUES (${a.gymId}, ${row.id}, ${row.plan_id}, (SELECT id FROM plans WHERE code = ${MID}), 'cut-off', 'paddle', now() - interval '5 minutes')`;
      await runWorker();
      expect(paddle.changeCalls.filter((c) => c.subscriptionId === a.subId)).toEqual([{ subscriptionId: a.subId, priceId: MID_PRICE, mode: "do_not_bill" }]);
      expect(chargesFor(a.subId)).toEqual([]);
      expect(await planOf(a.subId)).toEqual({ code: MID, status: "trialing" });
      expect(await pendingOf(a.subId)).toEqual({ code: null, pending_from: null });
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "round one H1/H2: a fitted size whose first attempt fails keeps the whole size meanwhile, names the size asked for, and is told when made",
    async () => {
      const a = await payingOn(BIG);
      await addMember(a.gymId);
      await addMember(a.gymId);
      await addMember(a.gymId);
      expect((await sizeChange(a.gymId, a.cookies, SMALL)).statusCode).toBe(200);
      paddle.down = true;
      try {
        await workerAt(DECIDE_AT);
      } finally {
        paddle.down = false;
      }
      // The attempt failed: the gym keeps all 5,000, and the card still names the size asked for.
      expect(await gymSeatCap(sql, a.gymId)).toBe(5000);
      expect((await myGym(a.gymId, a.cookies))?.subscription).toMatchObject({
        seatCap: 5000,
        planSeatCap: 5000,
        priceLabel: "$20",
        pendingSize: { seatCap: 1, priceLabel: "$10", ifTooMany: { planCode: MID, seatCap: 50 } },
        sizeFitted: null,
      });
      expect(await planOf(a.subId)).toEqual({ code: BIG, status: "active" });

      // Ten minutes on it is made, and the gym is told it moved to 50 instead of 1.
      await workerAt("2027-10-31T21:11:00.000Z");
      expect(await planOf(a.subId)).toEqual({ code: MID, status: "active" });
      expect((await myGym(a.gymId, a.cookies))?.subscription).toMatchObject({
        seatCap: 50,
        pendingSize: null,
        sizeFitted: { askedSeatCap: 1, members: 3 },
      });
      const sent = mailTo(await emailOf(a.userId));
      expect(sent.map((m) => m.subject)).toEqual([expect.stringMatching(/ moved to up to 50 members$/)]);
      expect(chargesFor(a.subId)).toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "round one H2: a refused attempt lets go of the smaller limit; joins go on up to the whole size until the next attempt",
    async () => {
      const a = await payingOn(MID);
      expect((await sizeChange(a.gymId, a.cookies, SMALL)).statusCode).toBe(200);
      paddle.declineChangeFor = a.subId;
      await workerAt(DECIDE_AT);
      expect(changesAsked(a.subId)).toBe(1);
      expect(await gymSeatCap(sql, a.gymId)).toBe(50);
      const first = await applyToJoin(a.gymId);
      const second = await applyToJoin(a.gymId);
      expect((await confirmJoin(a.gymId, first.applicationId, a.cookies)).statusCode).toBe(200);
      expect((await confirmJoin(a.gymId, second.applicationId, a.cookies)).statusCode).toBe(200);
      // The next attempt recounts: two members do not fit 1, and nothing between fits them, so it stays.
      await workerAt("2027-10-31T21:11:00.000Z");
      expect(await planOf(a.subId)).toEqual({ code: MID, status: "active" });
      expect((await myGym(a.gymId, a.cookies))?.subscription).toMatchObject({ seatCap: 50, sizeKept: { seatCap: 1, members: 2 } });
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "round one H3: a former billing manager (staff access taken) is sent nothing; the owner and a current one are",
    async () => {
      const a = await payingOn(MID);
      const ghost = await makeUser();
      const current = await makeUser();
      await addStaff(a.gymId, ghost.userId, "manager", ["members.read", "billing.manage"]);
      // Since 4a-ii a closed membership leaves staff access alone; what ends it is the
      // staff row going (Remove on Staff, "also staff" on Members, or a deleted account).
      await sql`INSERT INTO gym_members (gym_id, user_id, removed_at) VALUES (${a.gymId}, ${ghost.userId}, now())`;
      await sql`DELETE FROM gym_staff WHERE gym_id = ${a.gymId} AND user_id = ${ghost.userId}`;
      await addStaff(a.gymId, current.userId, "manager", ["members.read", "billing.manage"]);
      expect((await cancelChange(a.gymId, ghost.cookies)).statusCode).toBe(404);
      await addMember(a.gymId);
      await addMember(a.gymId);
      expect((await sizeChange(a.gymId, a.cookies, SMALL)).statusCode).toBe(200);
      await workerAt("2027-10-29T01:00:00Z");
      await workerAt(DECIDE_AT);
      expect(mailTo(await emailOf(ghost.userId))).toEqual([]);
      expect(mailTo(await emailOf(current.userId)).map((m) => m.subject)).toEqual([
        expect.stringMatching(/: you have more members than your new size allows$/),
        expect.stringMatching(/ stays on up to 50 members$/),
      ]);
      expect(mailTo(await emailOf(a.userId))).toHaveLength(2);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "round one L2: a smaller size is refused while a renewal Paddle has made is not yet written",
    async () => {
      const a = await payingOn(MID);
      await sql`UPDATE subscriptions SET current_period_end = now() - interval '5 minutes' WHERE provider_ref = ${a.subId}`;
      for (const res of [await sizeChange(a.gymId, a.cookies, SMALL), await sizePreview(a.gymId, a.cookies, SMALL)]) {
        expect(res.statusCode).toBe(409);
        expect(JSON.parse(res.body)).toMatchObject({ error: "renewing" });
      }
      expect(await pendingOf(a.subId)).toEqual({ code: null, pending_from: null });
      // A bigger size is not affected: it is charged now, whatever the month's end.
      expect((await sizePreview(a.gymId, a.cookies, BIG)).statusCode).toBe(200);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "re-check N1: a paid trial's smaller size is counted again on every attempt, so members who joined after a failed one keep it from being made",
    async () => {
      const a = await payingInTrial(BIG);
      const row = (await sql<{ id: string; plan_id: string }[]>`
        SELECT id, plan_id FROM subscriptions WHERE provider_ref = ${a.subId}`)[0];
      if (row === undefined) throw new Error("no paid plan");
      // The press for 50 was cut off; its size holds for joins.
      await sql`
        UPDATE subscriptions SET pending_plan_id = (SELECT id FROM plans WHERE code = ${MID}),
               pending_from = now() - interval '5 minutes', pending_held_at = now() - interval '5 minutes'
        WHERE id = ${row.id}`;
      await sql`
        INSERT INTO billing_plan_changes (gym_id, subscription_id, from_plan_id, to_plan_id, idempotency_key, provider, created_at)
        VALUES (${a.gymId}, ${row.id}, ${row.plan_id}, (SELECT id FROM plans WHERE code = ${MID}), 'cut-off-n1', 'paddle', now() - interval '5 minutes')`;
      expect(await gymSeatCap(sql, a.gymId)).toBe(50);
      // The worker's attempt fails at Paddle: the trial's 2,000 hold again.
      paddle.down = true;
      try {
        await runWorker();
      } finally {
        paddle.down = false;
      }
      expect(await gymSeatCap(sql, a.gymId)).toBe(2000);
      // 51 people join meanwhile.
      await sql`
        WITH u AS (INSERT INTO users (display_name) SELECT 'billing-n1-' || n FROM generate_series(1, 51) n RETURNING id)
        INSERT INTO gym_members (gym_id, user_id) SELECT ${a.gymId}, id FROM u`;
      expect(await seatsOf(a.gymId)).toBe(51);
      // The next attempt counts 51 against 50: the size is dropped, Paddle is not asked for it.
      await runWorker(11 * 60 * 1000);
      expect(await planOf(a.subId)).toEqual({ code: BIG, status: "trialing" });
      expect(await pendingOf(a.subId)).toEqual({ code: null, pending_from: null });
      expect(paddle.changeCalls.filter((c) => c.subscriptionId === a.subId && c.priceId === MID_PRICE)).toEqual([]);
      expect(await seatsOf(a.gymId)).toBeLessThanOrEqual((await gymSeatCap(sql, a.gymId)) ?? 0);
      // Told in a trial's words: nothing is charged until the first payment.
      const told = mailTo(await emailOf(a.userId)).at(-1)?.text ?? "";
      expect(told).toContain("had 51 members when its smaller size was due, more than the 50 it allows");
      expect(told).toContain(", and $20 a month from its first payment. Nobody was removed.");
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "a business Kd has closed (14b): the worker's minute stops its plan at Paddle, and carries it on once it is open again",
    async () => {
      const a = await owner();
      const txn = opened(await checkout(a.gymId, a.cookies, BIG));
      const subId = paddle.pay(txn.transactionId);
      // The fake's clock is a day ahead, and a month begun after the closing would be ended and refunded: this one began before it.
      const day = (n: number) => new Date(Date.now() + n * 24 * 60 * 60 * 1000).toISOString();
      paddle.update(subId, { current_billing_period: { starts_at: day(-10), ends_at: day(20) }, next_billed_at: day(20) });
      await signedWebhook(subscriptionEvent(subId));
      await runWorker();
      await sql`UPDATE gyms SET status = 'archived', archived_at = now() WHERE id = ${a.gymId}`;
      await sql`
        INSERT INTO admin_closures (gym_id, reason, closed_at, stopped_subscription_id)
        SELECT ${a.gymId}, 'fraud', now(), id FROM subscriptions WHERE provider_ref = ${subId}`;
      expect((await runWorker()).closedPlans).toBeGreaterThanOrEqual(1);
      expect(paddle.renews(subId)).toBe(false);
      await sql`UPDATE gyms SET status = 'active' WHERE id = ${a.gymId}`;
      await sql`UPDATE admin_closures SET opened_at = now() WHERE gym_id = ${a.gymId}`;
      expect((await runWorker()).closedPlans).toBeGreaterThanOrEqual(1);
      expect(paddle.renews(subId)).toBe(true);
      expect(await sql`SELECT stopped_subscription_id FROM admin_closures WHERE gym_id = ${a.gymId}`).toEqual([{ stopped_subscription_id: null }]);
    },
    TEST_TIMEOUT_MS,
  );
});
