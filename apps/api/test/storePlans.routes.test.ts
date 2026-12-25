// A person's own plan bought through Google Play reaches the server (ROADMAP Stage 5 21e-i), against
// real Postgres, with RevenueCat's network answered from a map in RevenueCat's own shape
// (revenuecat.com/docs/api-v1/customer-info-model, read 2026-12-11). DATABASE_URL-gated.
//
// THE WORST THING THIS JOB COULD DO: give somebody the paid plan nobody paid for (a forged message, a
// message replayed or sent twice, one person's message reaching another), or leave somebody who paid
// on the free plan. The first five tests are those.
import { createHmac } from "node:crypto";
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { getEntitlements } from "../src/modules/entitlements/service.js";
import { createRevenueCatApi } from "../src/modules/storePlans/revenuecat.js";
import { purgeUser } from "../src/modules/privacy/purge.js";
import { applyStorePlan, processStoreEvents } from "../src/modules/storePlans/service.js";
import { createMemoryRedis } from "../src/redis.js";
import { asAnswered, storeIdsOf } from "./storeIds.js";

const url = process.env["DATABASE_URL"];
const d = describe.skipIf(url === undefined || url === "");

const SECRET = "kwazo-store-plans-route-suite-secret"; // a test value, gitleaks:allow
const KEY = ["sk", "StorePlansRouteSuiteKey0123456"].join("_");
const PREFIX = "store-t-";
const DAY = 24 * 60 * 60 * 1000;

const baseEnv = {
  NODE_ENV: "test",
  DATABASE_URL: url ?? "",
  WEB_ORIGIN: "http://localhost:5173",
  JWT_SECRET: "store-plans-test-secret-0123456789", // dummy test value, gitleaks:allow
  LOG_LEVEL: "error",
  REVENUECAT_SECRET_KEY: KEY,
  REVENUECAT_WEBHOOK_SECRET: SECRET,
};

d("a plan bought on Google Play reaches the server (real Postgres, RevenueCat's answers from a map)", () => {
  const sql = postgres(url ?? "", { prepare: false, max: 5 });
  let app: Awaited<ReturnType<typeof buildApp>> | undefined;
  const api = () => {
    if (app === undefined) throw new Error("beforeAll did not build the app");
    return app;
  };
  const silent = { info: () => undefined, warn: () => undefined, error: () => undefined };
  const redis = createMemoryRedis();
  const ids = storeIdsOf(sql);

  /** What RevenueCat answers about each person, in its own shape; a person not here has nothing. */
  const records = new Map<string, () => object>();
  /** Every person RevenueCat was asked about, in order. */
  const asked: string[] = [];
  let revenueCatDown = false;
  /** People RevenueCat fails with a 500 about, and nobody else. */
  const downFor = new Set<string>();
  const fetchImpl: typeof fetch = (input) => {
    const href = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const id = ids.person(decodeURIComponent(href.split("/subscribers/")[1] ?? ""));
    asked.push(id);
    if (revenueCatDown || downFor.has(id)) return Promise.resolve(new Response("{}", { status: 503 }));
    const body = records.get(id)?.() ?? customer(id, null);
    return Promise.resolve(new Response(ids.sent(JSON.stringify(body)), { status: 200 }));
  };
  const real = createRevenueCatApi({ secretKey: KEY, fetchImpl });
  /** People whose question fails with an error nobody expected (not a refusal: a throw). */
  const throwFor = new Set<string>();
  const revenueCat = { customer: (id: string) => (throwFor.has(ids.person(id)) ? Promise.reject(new Error("a fault nobody expected")) : real.customer(id)), forget: (id: string) => real.forget(id) };
  /** One run of the worker's minute, a second ahead (an event's not_before is Postgres's clock). */
  const runWorker = (aheadMs = 1000) => processStoreEvents({ sql, redis, revenueCat, log: silent, now: () => new Date(Date.now() + aheadMs) });

  /** `also`: other purchases the record still holds beside the entitled one (an App Store upgrade keeps the old plan's). */
  function customer(id: string, product: string | null, sub: Record<string, unknown> = {}, ent: { expires?: number; grace?: number | null } = {}, also: Record<string, object> = {}) {
    // RevenueCat answers about an id with the record of the customer it was first known as.
    const expires = new Date(ent.expires ?? Date.now() + 30 * DAY).toISOString();
    const grace = ent.grace === undefined || ent.grace === null ? null : new Date(ent.grace).toISOString();
    const named = asAnswered(product ?? "");
    return {
      request_date: new Date().toISOString(),
      request_date_ms: Date.now(),
      subscriber: {
        original_app_user_id: id,
        first_seen: "2026-12-01T00:00:00Z",
        management_url: product === null ? null : "https://play.google.com/store/account/subscriptions",
        non_subscriptions: {},
        other_purchases: {},
        entitlements: product === null ? {} : { pro: { expires_date: expires, grace_period_expires_date: grace, product_identifier: named.id, ...named.plan, purchase_date: new Date(Date.now() - DAY).toISOString() } },
        subscriptions:
          product === null
            ? {}
            : {
                [named.id]: {
                  ...named.plan,
                  auto_resume_date: null,
                  billing_issues_detected_at: null,
                  expires_date: expires,
                  grace_period_expires_date: grace,
                  is_sandbox: true,
                  original_purchase_date: new Date(Date.now() - DAY).toISOString(),
                  ownership_type: "PURCHASED",
                  period_type: "normal",
                  purchase_date: new Date(Date.now() - DAY).toISOString(),
                  refunded_at: null,
                  store: "play_store",
                  store_transaction_id: "GPA.3300-0000-0000-00001",
                  unsubscribe_detected_at: null,
                  ...sub,
                },
                ...also,
              },
      },
    };
  }
  /** RevenueCat now holds this plan for the person: its dates are fixed here, as a store's are. */
  const pays = (id: string, sub: Record<string, unknown> = {}, ent: { expires?: number; grace?: number | null } = {}, product = "kwazo_pro:monthly") => {
    const fixed = { ...ent, expires: ent.expires ?? Date.now() + 30 * DAY };
    records.set(id, () => customer(id, product, sub, fixed));
  };

  let ip = 0;
  const nextIp = () => `10.52.${String(Math.floor(ip / 250))}.${String((ip++ % 250) + 1)}`;
  let seq = 0;
  /** A message from RevenueCat, in its own shape (its event types page and sample events). */
  const event = (type: string, people: Record<string, unknown>, id = `evt-${String(Date.now())}-${String(seq++)}`) => ({
    api_version: "1.0",
    event: {
      id,
      type,
      event_timestamp_ms: Date.now(),
      environment: "SANDBOX",
      store: "PLAY_STORE",
      product_id: "kwazo_pro:monthly",
      price: 7.99,
      currency: "USD",
      country_code: "IN",
      subscriber_attributes: { $email: { value: "someone@example.com", updated_at_ms: Date.now() } },
      ...people,
    },
  });
  const send = (body: object, opts: { secret?: string; t?: number; raw?: string; signature?: string | null } = {}) => {
    const raw = opts.raw ?? ids.sent(JSON.stringify(body));
    const t = opts.t ?? Math.floor(Date.now() / 1000);
    const v1 = createHmac("sha256", opts.secret ?? SECRET).update(`${String(t)}.${raw}`).digest("hex");
    const signature = opts.signature === undefined ? `t=${String(t)},v1=${v1}` : opts.signature;
    return api().inject({
      method: "POST",
      url: "/v1/webhooks/revenuecat",
      remoteAddress: nextIp(),
      headers: { "content-type": "application/json", ...(signature === null ? {} : { "x-revenuecat-webhook-signature": signature }) },
      payload: raw,
    });
  };

  const person = async (name: string): Promise<string> => {
    const rows = await sql<{ id: string }[]>`INSERT INTO users (email, display_name) VALUES (${`${PREFIX}${name}-${String(seq++)}@example.com`}, ${name}) RETURNING id`;
    const id = rows[0]?.id;
    if (id === undefined) throw new Error("no person");
    await ids.give(id);
    return id;
  };
  const plan = (id: string) => getEntitlements({ sql, redis }, id);
  const rows = (id: string) =>
    sql<{ status: string; code: string; cancel_at_period_end: boolean; current_period_end: Date | null; past_due_since: Date | null; ended_at: Date | null }[]>`
      SELECT s.status, p.code, s.cancel_at_period_end, s.current_period_end, s.past_due_since, s.ended_at
      FROM subscriptions s JOIN plans p ON p.id = s.plan_id
      WHERE s.owner_type = 'user' AND s.owner_id = ${id}`;
  const kept = () => sql<{ event_id: string; payload: { type: string; storeIds: string[] } }[]>`SELECT event_id, payload FROM webhook_events WHERE provider = 'revenuecat' ORDER BY received_at`;
  const notes = (id: string) =>
    sql<{ action: string }[]>`
      SELECT a.action FROM audit_log a JOIN subscriptions s ON s.id::text = a.target_id
      WHERE s.owner_type = 'user' AND s.owner_id = ${id} AND a.action LIKE 'store_plan.%' ORDER BY a.at, a.id`;

  const cleanup = async () => {
    const mine = sql`SELECT id FROM users WHERE email LIKE ${`${PREFIX}%`}`;
    await sql`DELETE FROM webhook_events WHERE provider = 'revenuecat'`;
    await sql`DELETE FROM audit_log WHERE action LIKE 'store_plan.%' AND target_id IN (SELECT id::text FROM subscriptions WHERE owner_type = 'user' AND owner_id IN (${mine}))`;
    await sql`DELETE FROM subscriptions WHERE owner_type = 'user' AND owner_id IN (${mine})`;
    await sql`DELETE FROM users WHERE email LIKE ${`${PREFIX}%`}`;
  };

  beforeAll(async () => {
    await cleanup();
    app = await buildApp(loadConfig(baseEnv));
  }, 60_000);
  afterAll(async () => {
    await cleanup();
    await app?.close();
    await sql.end();
  }, 60_000);
  beforeEach(async () => {
    records.clear();
    asked.length = 0;
    revenueCatDown = false;
    throwFor.clear();
    downFor.clear();
    await sql`DELETE FROM webhook_events WHERE provider = 'revenuecat'`;
  });

  // ---- the worst thing ---------------------------------------------------------------------------

  it("WORST THING: a forged, unsigned or replayed message gives nobody a plan and is not even kept", async () => {
    const maya = await person("Maya");
    pays(maya); // even were RevenueCat to say so, nothing may be asked on a message we did not verify
    const body = event("INITIAL_PURCHASE", { app_user_id: maya });
    expect((await send(body, { signature: null })).statusCode).toBe(401);
    expect((await send(body, { secret: "somebody-elses-secret-0123456789" })).statusCode).toBe(401);
    expect((await send(body, { t: Math.floor(Date.now() / 1000) - 3600 })).statusCode).toBe(401); // a captured message an hour later
    expect((await send(body, { signature: "t=1,v1=nothex" })).statusCode).toBe(401);
    // Signed, then changed to name somebody else.
    const raw = ids.sent(JSON.stringify(body));
    const t = Math.floor(Date.now() / 1000);
    const v1 = createHmac("sha256", SECRET).update(`${String(t)}.${raw}`).digest("hex");
    const leo = await person("Leo");
    expect((await send(body, { raw: raw.replace(ids.of(maya), ids.of(leo)), signature: `t=${String(t)},v1=${v1}` })).statusCode).toBe(401);
    expect(await kept()).toEqual([]);
    await runWorker();
    expect(asked).toEqual([]);
    expect((await plan(maya)).source).toBe("free");
    expect(await rows(maya)).toEqual([]);
  });

  it("WORST THING: a message RevenueCat really signed grants nothing RevenueCat's own record does not hold", async () => {
    const maya = await person("Maya");
    // The message says she bought; RevenueCat, asked, holds no plan for her.
    expect((await send(event("INITIAL_PURCHASE", { app_user_id: maya }))).statusCode).toBe(200);
    const run = await runWorker();
    expect(asked).toEqual([maya]);
    expect(run).toMatchObject({ applied: 0, unchanged: 1 });
    expect((await plan(maya)).source).toBe("free");
    expect(await rows(maya)).toEqual([]);
  });

  it("WORST THING: the same message twice, and two workers at once, are one plan and one note", async () => {
    const maya = await person("Maya");
    pays(maya);
    const body = event("INITIAL_PURCHASE", { app_user_id: maya }, "evt-the-same-one");
    expect((await send(body)).statusCode).toBe(200);
    expect((await send(body)).statusCode).toBe(200); // RevenueCat's retry: "Retries reuse the same id"
    expect(await kept()).toHaveLength(1);
    // A second message about her, and two workers taking the minute at the same time.
    expect((await send(event("RENEWAL", { app_user_id: maya }))).statusCode).toBe(200);
    await Promise.all([runWorker(), runWorker()]);
    await runWorker();
    expect(await rows(maya)).toHaveLength(1);
    expect((await notes(maya)).map((n) => n.action)).toEqual(["store_plan.activated"]);
  });

  it("WORST THING: Maya pays and gets the paid plan at once, over a free plan remembered a moment before", async () => {
    const maya = await person("Maya");
    expect((await plan(maya)).source).toBe("free"); // remembered for 60 seconds
    pays(maya);
    expect((await send(event("INITIAL_PURCHASE", { app_user_id: maya }))).statusCode).toBe(200);
    expect(await runWorker()).toMatchObject({ applied: 1 });
    const now = await plan(maya);
    expect(now.source).toBe("own_subscription");
    expect(now.entitlements.meal_scan).toEqual({ window: "day", limit: 15 }); // the paid plan's (seed.ts)
    expect(await rows(maya)).toEqual([
      expect.objectContaining({ status: "active", code: "pro_us_m", cancel_at_period_end: false, past_due_since: null, ended_at: null }),
    ]);
  });

  it("WORST THING: a message about Maya never touches Leo, even one that names Leo beside her", async () => {
    const maya = await person("Maya");
    const leo = await person("Leo");
    pays(maya);
    // Leo is named as an alias of Maya's; RevenueCat, asked about Leo, holds nothing for him.
    expect((await send(event("INITIAL_PURCHASE", { app_user_id: maya, aliases: [maya, leo] }))).statusCode).toBe(200);
    await runWorker();
    expect(asked.sort()).toEqual([leo, maya].sort());
    expect((await plan(maya)).source).toBe("own_subscription");
    expect((await plan(leo)).source).toBe("free");
    expect(await rows(leo)).toEqual([]);
  });

  it("WORST THING: RevenueCat holding Leo as an alias of Maya answers with her record: one payment is one plan, hers", async () => {
    const maya = await person("Maya");
    const leo = await person("Leo");
    pays(maya);
    // As RevenueCat really answered round one's run on Kd's project: asked about Leo, Maya's record.
    const hers = records.get(maya);
    if (hers === undefined) throw new Error("no record");
    records.set(leo, hers);
    expect((await send(event("INITIAL_PURCHASE", { app_user_id: leo, original_app_user_id: maya, aliases: [maya, leo] }))).statusCode).toBe(200);
    await runWorker();
    expect((await plan(leo)).source).toBe("free");
    expect(await rows(leo)).toEqual([]);
    expect((await plan(maya)).source).toBe("own_subscription");
    // And a plan Leo held before RevenueCat joined him to Maya ends: it was never his own record.
    const leo2 = await person("Leo two");
    pays(leo2);
    await send(event("INITIAL_PURCHASE", { app_user_id: leo2 }));
    await runWorker();
    expect((await plan(leo2)).source).toBe("own_subscription");
    records.set(leo2, hers);
    await send(event("TRANSFER", { transferred_from: [leo2], transferred_to: [maya] }));
    await runWorker();
    expect((await plan(leo2)).source).toBe("free");
    expect((await plan(maya)).source).toBe("own_subscription");
    expect(await rows(maya)).toHaveLength(1);
  });

  /** RevenueCat's own anonymous id, as its samples write one: the phone used RevenueCat before sign-in. */
  const anonymous = () => `$RCAnonymousID:${String(Date.now())}${String(seq++)}c58069238dce29853916d6`;
  const storeRows = (recordId: string) =>
    sql<{ owner_id: string; status: string }[]>`SELECT owner_id, status FROM subscriptions WHERE provider = 'revenuecat' AND provider_ref = ${recordId}`;

  it("WORST THING: Ana pays after signing in on a phone that used RevenueCat before: hers, though RevenueCat names the record after its anonymous id", async () => {
    const ana = await person("Ana");
    const anon = anonymous();
    // As the re-check ran it on Kd's project: anonymous, then log-in (identify) to Ana, then Ana buys; asked about
    // Ana, RevenueCat answers with the record whose `original_app_user_id` is the anonymous id.
    records.set(ana, () => customer(anon, "kwazo_pro:monthly", {}, { expires: Date.now() + 30 * DAY }));
    await send(event("INITIAL_PURCHASE", { app_user_id: ana, original_app_user_id: anon, aliases: [anon, ana] }));
    await runWorker();
    expect((await plan(ana)).source).toBe("own_subscription");
    expect(await storeRows(anon)).toEqual([{ owner_id: ana, status: "active" }]);
  });

  it("WORST THING: Sam buys before signing in, then signs in: his once his id is named", async () => {
    const sam = await person("Sam");
    const anon = anonymous();
    // Bought while anonymous: the message names nobody of ours, so it is dropped.
    await send(event("INITIAL_PURCHASE", { app_user_id: anon, original_app_user_id: anon, aliases: [anon] }));
    expect(await kept()).toEqual([]);
    // Signed in: RevenueCat holds Sam in the anonymous record; the next message naming him is read.
    records.set(sam, () => customer(anon, "kwazo_pro:monthly", {}, { expires: Date.now() + 30 * DAY }));
    await send(event("RENEWAL", { app_user_id: sam, original_app_user_id: anon, aliases: [anon, sam] }));
    // Not a purchase made now, so no buyer: it waits ten minutes for one to claim the record, then Sam does.
    expect(await runWorker()).toMatchObject({ deferred: 1, applied: 0 });
    expect((await plan(sam)).source).toBe("free");
    await runWorker(11 * 60 * 1000);
    expect((await plan(sam)).source).toBe("own_subscription");
  });

  it("two of ours in one anonymous record: the one who bought gets it, even when the other's message comes first (the re-check's L6)", async () => {
    const sam = await person("Sam");
    const leo = await person("Leo");
    const anon = anonymous();
    const record = customer(anon, "kwazo_pro:monthly", {}, { expires: Date.now() + 30 * DAY });
    records.set(sam, () => record);
    records.set(leo, () => record);
    await send(event("RENEWAL", { app_user_id: leo, original_app_user_id: anon, aliases: [anon, sam, leo] }));
    await send(event("INITIAL_PURCHASE", { app_user_id: sam, original_app_user_id: anon, aliases: [anon, sam] }));
    await Promise.all([runWorker(), runWorker()]);
    expect(await storeRows(anon)).toEqual([{ owner_id: sam, status: "active" }]);
    await runWorker(11 * 60 * 1000); // Leo's message, after its wait: the record is Sam's
    expect((await plan(sam)).source).toBe("own_subscription");
    expect((await plan(leo)).source).toBe("free");
    expect(await storeRows(anon)).toEqual([{ owner_id: sam, status: "active" }]);
  });

  it("WORST THING: two of ours in one anonymous record, read by two workers at once: one plan, the first to claim it", async () => {
    const ana = await person("Ana");
    const ben = await person("Ben");
    const anon = anonymous();
    const record = customer(anon, "kwazo_pro:monthly", {}, { expires: Date.now() + 30 * DAY });
    records.set(ana, () => record);
    records.set(ben, () => record);
    await send(event("INITIAL_PURCHASE", { app_user_id: ana }));
    await send(event("INITIAL_PURCHASE", { app_user_id: ben }));
    await Promise.all([runWorker(), runWorker()]);
    await runWorker();
    const held = await storeRows(anon);
    expect(held).toHaveLength(1);
    const winner = held[0]?.owner_id;
    const other = winner === ana ? ben : ana;
    expect((await plan(winner ?? "")).source).toBe("own_subscription");
    expect((await plan(other)).source).toBe("free");
    // And a later message about the other still gives them nothing.
    await send(event("RENEWAL", { app_user_id: other }));
    await runWorker();
    expect((await plan(other)).source).toBe("free");
    expect(await storeRows(anon)).toHaveLength(1);
  });

  // ---- the App Store (41l): Ravi pays on his iPhone ---------------------------------------------

  /** RevenueCat now holds Ravi's App Store plan: its own product names, its own store. */
  const paysApple = (id: string, sub: Record<string, unknown> = {}, ent: { expires?: number; grace?: number | null } = {}, product = "kwazo_pro_monthly") => {
    pays(id, { store: "app_store", store_transaction_id: "2000000815361234", ...sub }, ent, product);
  };
  const apple = (type: string, people: Record<string, unknown>, id?: string) =>
    event(type, { store: "APP_STORE", product_id: "kwazo_pro_monthly", environment: "PRODUCTION", ...people }, id);
  const storeOf = async (id: string) =>
    (await sql<{ store: string | null }[]>`SELECT store FROM subscriptions WHERE owner_type = 'user' AND owner_id = ${id}`).map((r) => r.store);

  it("WORST THING (41l): Ravi pays Apple and has KWAZO Pro at once; Apple's message twice and two workers at once are one plan and one note", async () => {
    const ravi = await person("Ravi");
    paysApple(ravi);
    const body = apple("INITIAL_PURCHASE", { app_user_id: ravi }, "evt-apple-the-same-one");
    expect((await send(body)).statusCode).toBe(200);
    expect((await send(body)).statusCode).toBe(200);
    expect(await kept()).toHaveLength(1);
    expect((await send(apple("RENEWAL", { app_user_id: ravi }))).statusCode).toBe(200);
    await Promise.all([runWorker(), runWorker()]);
    await runWorker();
    expect((await plan(ravi)).source).toBe("own_subscription");
    expect(await rows(ravi)).toEqual([expect.objectContaining({ status: "active", code: "pro_us_m", ended_at: null })]);
    expect(await storeOf(ravi)).toEqual(["app_store"]);
    expect((await notes(ravi)).map((n) => n.action)).toEqual(["store_plan.activated"]);
  });

  it("WORST THING (41l): a message from Apple about Ravi never gives Leo anything, and Google's name from Apple gives nobody a plan", async () => {
    const ravi = await person("Ravi");
    const leo = await person("Leo");
    paysApple(ravi, {}, {}, "kwazo_pro:monthly");
    await send(apple("INITIAL_PURCHASE", { app_user_id: ravi, aliases: [ravi, leo] }));
    await runWorker();
    expect((await plan(ravi)).source).toBe("free");
    expect((await plan(leo)).source).toBe("free");
    expect(await rows(ravi)).toEqual([]);
    expect(await rows(leo)).toEqual([]);
  });

  it("Apple's lifecycle: auto-renew off keeps it to the end; a failed payment in Apple's grace keeps it on; moved up to the yearly; refunded by Apple, free at once", async () => {
    const ravi = await person("Ravi");
    const end = Date.now() + 20 * DAY;
    paysApple(ravi, {}, { expires: end });
    await send(apple("INITIAL_PURCHASE", { app_user_id: ravi }));
    await runWorker();
    paysApple(ravi, { unsubscribe_detected_at: new Date().toISOString() }, { expires: end });
    await send(apple("CANCELLATION", { app_user_id: ravi, cancel_reason: "UNSUBSCRIBE" }));
    await runWorker();
    expect(await rows(ravi)).toEqual([expect.objectContaining({ status: "active", cancel_at_period_end: true })]);
    paysApple(ravi, { billing_issues_detected_at: new Date().toISOString() }, { expires: Date.now() - 1000, grace: Date.now() + 16 * DAY });
    await send(apple("BILLING_ISSUE", { app_user_id: ravi }));
    await runWorker();
    expect(await rows(ravi)).toEqual([expect.objectContaining({ status: "past_due" })]);
    expect((await plan(ravi)).source).toBe("own_subscription");
    // Moved up to the yearly: as Apple's record stands after an upgrade, the monthly is still in it, ended at the move.
    const movedAt = new Date().toISOString();
    const monthlyEnded = {
      kwazo_pro_monthly: {
        billing_issues_detected_at: null,
        expires_date: movedAt,
        grace_period_expires_date: null,
        is_sandbox: false,
        ownership_type: "PURCHASED",
        period_type: "normal",
        refunded_at: null,
        store: "app_store",
        store_transaction_id: "2000000815361234",
        unsubscribe_detected_at: null,
      },
    };
    const yearEnd = Date.now() + 365 * DAY;
    const yearly = { store: "app_store", store_transaction_id: "2000000815369999" };
    records.set(ravi, () => customer(ravi, "kwazo_pro_yearly", yearly, { expires: yearEnd }, monthlyEnded));
    await send(apple("PRODUCT_CHANGE", { app_user_id: ravi, new_product_id: "kwazo_pro_yearly" }));
    await runWorker();
    expect(await rows(ravi)).toEqual([expect.objectContaining({ status: "active", code: "pro_us_y", past_due_since: null })]);
    records.set(ravi, () => customer(ravi, "kwazo_pro_yearly", { ...yearly, refunded_at: new Date().toISOString() }, { expires: yearEnd }, monthlyEnded));
    await send(apple("CANCELLATION", { app_user_id: ravi, cancel_reason: "CUSTOMER_SUPPORT" }));
    await runWorker();
    expect((await plan(ravi)).source).toBe("free");
    expect(await storeOf(ravi)).toEqual(["app_store"]);
    expect((await notes(ravi)).map((n) => n.action)).toEqual([
      "store_plan.activated",
      "store_plan.cancel_scheduled",
      "store_plan.payment_failed",
      "store_plan.recovered",
      "store_plan.ended",
    ]);
  });

  // ---- what the store says, as the person lives it ----------------------------------------------

  it("cancelled in Google Play: paid to the end, then free", async () => {
    const maya = await person("Maya");
    const end = Date.now() + 20 * DAY;
    pays(maya, {}, { expires: end });
    await send(event("INITIAL_PURCHASE", { app_user_id: maya }));
    await runWorker();
    pays(maya, { unsubscribe_detected_at: new Date().toISOString() }, { expires: end });
    await send(event("CANCELLATION", { app_user_id: maya }));
    await runWorker();
    expect(await rows(maya)).toEqual([expect.objectContaining({ status: "active", cancel_at_period_end: true })]);
    expect((await rows(maya))[0]?.current_period_end?.getTime()).toBe(end);
    expect((await plan(maya)).source).toBe("own_subscription");
    pays(maya, { unsubscribe_detected_at: new Date(Date.now() - DAY).toISOString() }, { expires: Date.now() - 1000 });
    await send(event("EXPIRATION", { app_user_id: maya }));
    await runWorker();
    expect(await rows(maya)).toEqual([expect.objectContaining({ status: "expired", cancel_at_period_end: false })]);
    expect((await rows(maya))[0]?.ended_at).not.toBeNull();
    expect((await plan(maya)).source).toBe("free");
    expect((await notes(maya)).map((n) => n.action)).toEqual(["store_plan.activated", "store_plan.cancel_scheduled", "store_plan.ended"]);
  });

  it("a failed payment: on while Google retries, then off when it gives up; a later payment brings it back", async () => {
    const maya = await person("Maya");
    pays(maya);
    await send(event("INITIAL_PURCHASE", { app_user_id: maya }));
    await runWorker();
    pays(maya, { billing_issues_detected_at: new Date().toISOString() }, { expires: Date.now() - 1000, grace: Date.now() + 6 * DAY });
    await send(event("BILLING_ISSUE", { app_user_id: maya }));
    await runWorker();
    expect(await rows(maya)).toEqual([expect.objectContaining({ status: "past_due" })]);
    expect((await rows(maya))[0]?.past_due_since).not.toBeNull();
    expect((await plan(maya)).source).toBe("own_subscription");
    pays(maya, { billing_issues_detected_at: new Date(Date.now() - 7 * DAY).toISOString() }, { expires: Date.now() - 7 * DAY, grace: Date.now() - 1000 });
    await send(event("EXPIRATION", { app_user_id: maya }));
    await runWorker();
    expect(await rows(maya)).toEqual([expect.objectContaining({ status: "expired" })]);
    expect((await plan(maya)).source).toBe("free");
    pays(maya, {}, {}, "kwazo_pro:yearly");
    await send(event("INITIAL_PURCHASE", { app_user_id: maya }));
    await runWorker();
    expect(await rows(maya)).toEqual([expect.objectContaining({ status: "active", code: "pro_us_y", past_due_since: null, ended_at: null })]);
    expect((await notes(maya)).map((n) => n.action)).toEqual([
      "store_plan.activated",
      "store_plan.payment_failed",
      "store_plan.ended",
      "store_plan.reactivated",
    ]);
  });

  it("refunded by Google: free at once", async () => {
    const maya = await person("Maya");
    pays(maya);
    await send(event("INITIAL_PURCHASE", { app_user_id: maya }));
    await runWorker();
    pays(maya, { refunded_at: new Date().toISOString() });
    await send(event("CANCELLATION", { app_user_id: maya, cancel_reason: "CUSTOMER_SUPPORT" }));
    await runWorker();
    expect((await plan(maya)).source).toBe("free");
  });

  it("a message lost for good: a plan past its end is asked about again by itself, once", async () => {
    const maya = await person("Maya");
    pays(maya);
    await send(event("INITIAL_PURCHASE", { app_user_id: maya }));
    await runWorker();
    // Its paid time ended two hours ago; RevenueCat says so; no message ever came.
    await sql`UPDATE subscriptions SET current_period_end = ${new Date(Date.now() - 2 * 60 * 60 * 1000)}, provider_updated_at = ${new Date(Date.now() - 3 * DAY)} WHERE owner_type = 'user' AND owner_id = ${maya}`;
    pays(maya, {}, { expires: Date.now() - 2 * 60 * 60 * 1000 });
    asked.length = 0;
    const run = await runWorker();
    expect(run.overdue).toBe(1);
    expect(asked).toEqual([maya]);
    expect((await plan(maya)).source).toBe("free");
    asked.length = 0;
    expect((await runWorker()).overdue).toBe(0);
    expect(asked).toEqual([]);
  });

  it("a plan past its end is never given up: RevenueCat refusing for a day and more, then answering, ends it", async () => {
    const maya = await person("Maya");
    pays(maya);
    await send(event("INITIAL_PURCHASE", { app_user_id: maya }));
    await runWorker();
    await sql`UPDATE subscriptions SET current_period_end = ${new Date(Date.now() - 2 * 60 * 60 * 1000)}, provider_updated_at = ${new Date(Date.now() - 3 * DAY)} WHERE owner_type = 'user' AND owner_id = ${maya}`;
    pays(maya, {}, { expires: Date.now() - 2 * 60 * 60 * 1000 });
    revenueCatDown = true; // a key rotated in the dashboard, or RevenueCat down: every question refused
    const HOUR = 60 * 60 * 1000;
    let ahead = 1000;
    // Fifteen tries, each run four hours after the last, past each wait.
    for (let i = 0; i < 15; i++, ahead += 4 * HOUR) await runWorker(ahead);
    const still = await sql<{ status: string; tries: number }[]>`SELECT status, tries FROM webhook_events WHERE provider = 'revenuecat' AND event_id LIKE ${`due:${ids.of(maya)}:%`}`;
    expect(still).toEqual([{ status: "pending", tries: 15 }]);
    expect((await plan(maya)).source).toBe("own_subscription"); // still on while nothing could be asked
    revenueCatDown = false;
    asked.length = 0;
    await runWorker(ahead);
    expect(asked).toContain(maya);
    expect((await plan(maya)).source).toBe("free");
  });

  it("one message whose write fails never stops the others, and is tried again with its tries counted", async () => {
    const maya = await person("Maya");
    const bad = await person("Bad");
    pays(maya);
    throwFor.add(bad);
    await send(event("INITIAL_PURCHASE", { app_user_id: bad }, "evt-the-bad-one"));
    await send(event("INITIAL_PURCHASE", { app_user_id: maya }));
    const run = await runWorker();
    expect(run).toMatchObject({ applied: 1, deferred: 1 });
    expect((await plan(maya)).source).toBe("own_subscription");
    expect(await sql`SELECT status, tries FROM webhook_events WHERE provider = 'revenuecat' AND event_id = 'evt:evt-the-bad-one'`).toEqual([{ status: "pending", tries: 1 }]);
  });

  it("a purchase made beside another plan of the person's own is written the day after that plan ends", async () => {
    const maya = await person("Maya");
    await sql`INSERT INTO subscriptions (owner_type, owner_id, plan_id, status, provider) VALUES ('user', ${maya}, (SELECT id FROM plans WHERE code = 'pro_us_y'), 'active', 'pilot')`;
    pays(maya);
    await send(event("INITIAL_PURCHASE", { app_user_id: maya }));
    await runWorker();
    expect(await rows(maya)).toEqual([expect.objectContaining({ code: "pro_us_y", status: "active" })]); // the other plan only
    await sql`UPDATE subscriptions SET status = 'expired', ended_at = now() WHERE owner_type = 'user' AND owner_id = ${maya} AND provider = 'pilot'`;
    asked.length = 0;
    await runWorker(60 * 60 * 1000); // not yet: an hour later
    expect(asked).toEqual([]);
    await runWorker(25 * 60 * 60 * 1000);
    expect(asked).toEqual([maya]);
    expect((await sql`SELECT s.status, s.provider FROM subscriptions s WHERE s.owner_type = 'user' AND s.owner_id = ${maya} AND s.status = 'active'`)).toEqual([
      { status: "active", provider: "revenuecat" },
    ]);
  });

  it("RevenueCat down: nothing changes, the message waits, and is acted on when it answers", async () => {
    const maya = await person("Maya");
    pays(maya);
    revenueCatDown = true;
    await send(event("INITIAL_PURCHASE", { app_user_id: maya }));
    expect(await runWorker()).toMatchObject({ deferred: 1, applied: 0 });
    expect((await plan(maya)).source).toBe("free");
    revenueCatDown = false;
    expect(await runWorker(2 * 60_000)).toMatchObject({ applied: 1 });
    expect((await plan(maya)).source).toBe("own_subscription");
  });

  it("restored on another account (RevenueCat's transfer): the plan moves with the purchase", async () => {
    const maya = await person("Maya");
    const second = await person("Maya again");
    pays(maya);
    await send(event("INITIAL_PURCHASE", { app_user_id: maya }));
    await runWorker();
    records.delete(maya); // RevenueCat now holds nothing for her first account
    pays(second);
    await send(event("TRANSFER", { transferred_from: [maya], transferred_to: [second] }));
    await runWorker();
    expect((await plan(maya)).source).toBe("free");
    expect((await plan(second)).source).toBe("own_subscription");
  });

  // ---- the two extra passes over paying (21e-v) ---------------------------------------------------

  it("WORST THING (21e-v): Google Play's plan as RevenueCat's answer really sends it, the base plan apart, gives KWAZO Pro", async () => {
    for (const [base, code] of [["monthly", "pro_us_m"], ["yearly", "pro_us_y"]] as const) {
      const maya = await person("Maya");
      const expires = new Date(Date.now() + 30 * DAY).toISOString();
      // The page's own words: "subscriptions is the identifier without the suffix (e.g. premium_sub), and the plan is
      // returned separately in product_plan_identifier (e.g. p1m)".
      records.set(maya, () => ({
        request_date_ms: Date.now(),
        subscriber: {
          original_app_user_id: maya,
          entitlements: { pro: { expires_date: expires, grace_period_expires_date: null, product_identifier: "kwazo_pro", product_plan_identifier: base, purchase_date: new Date().toISOString() } },
          subscriptions: {
            kwazo_pro: { product_plan_identifier: base, expires_date: expires, grace_period_expires_date: null, billing_issues_detected_at: null, unsubscribe_detected_at: null, refunded_at: null, is_sandbox: true, store: "play_store" },
          },
        },
      }));
      await send(event("INITIAL_PURCHASE", { app_user_id: maya, product_id: `kwazo_pro:${base}` }));
      expect(await runWorker()).toMatchObject({ applied: 1 });
      expect((await plan(maya)).source).toBe("own_subscription");
      expect(await rows(maya)).toEqual([expect.objectContaining({ code, status: "active" })]);
    }
  });

  it("WORST THING (21e-v): somebody's KWAZO id, which other members see, reaches nothing at RevenueCat or here", async () => {
    const maya = await person("Maya");
    pays(maya);
    expect(ids.of(maya)).not.toBe(maya);
    // A message naming her by the id a board shows: she is not asked about, and nothing is written.
    const raw = JSON.stringify(event("INITIAL_PURCHASE", { app_user_id: maya }));
    expect((await send({}, { raw })).statusCode).toBe(200);
    await runWorker();
    expect(asked).toEqual([]);
    expect(await rows(maya)).toEqual([]);
  });

  /** RevenueCat's answer about each person as it stood `agoMs` ago, arriving now. */
  const answeredAgo = (id: string, agoMs: number, body: () => { request_date_ms: number }) => {
    records.set(id, () => ({ ...body(), request_date_ms: Date.now() - agoMs }));
  };

  it("WORST THING (21e-v): one purchase restored on Ben's account is never both Ana's and Ben's, though Ana's older answer lands last", async () => {
    const ana = await person("Ana");
    const ben = await person("Ben");
    // The newest answers first: the purchase is Ben's, and Ana, who never had a row here, has nothing.
    pays(ben);
    await send(event("TRANSFER", { transferred_from: [ana], transferred_to: [ben] }));
    await runWorker();
    // Then what RevenueCat said of Ana a minute earlier, held up on its way: "paid".
    answeredAgo(ana, 60_000, () => customer(ana, "kwazo_pro:yearly", {}, { expires: Date.now() + 365 * DAY }));
    await send(event("INITIAL_PURCHASE", { app_user_id: ana }));
    await runWorker();
    expect((await plan(ben)).source).toBe("own_subscription");
    expect((await plan(ana)).source).toBe("free");
    expect(await rows(ana)).toEqual([]);
  });

  it("WORST THING (21e-v): bought and refunded before it was written: the older 'paid' after the newer 'refunded' gives no plan", async () => {
    const maya = await person("Maya");
    pays(maya, { refunded_at: new Date().toISOString() });
    await send(event("CANCELLATION", { app_user_id: maya }));
    await runWorker();
    answeredAgo(maya, 60_000, () => customer(maya, "kwazo_pro:yearly", {}, { expires: Date.now() + 365 * DAY }));
    await send(event("INITIAL_PURCHASE", { app_user_id: maya }));
    await runWorker();
    expect((await plan(maya)).source).toBe("free");
    // And what RevenueCat says next is believed as ever.
    pays(maya);
    await send(event("INITIAL_PURCHASE", { app_user_id: maya }));
    await runWorker();
    expect((await plan(maya)).source).toBe("own_subscription");
  });

  it("renewing again, then an older 'cancelled': the app never says a plan ends that the store goes on charging for (21e-v)", async () => {
    const maya = await person("Maya");
    const end = Date.now() + 20 * DAY;
    pays(maya, {}, { expires: end });
    await send(event("INITIAL_PURCHASE", { app_user_id: maya }));
    await runWorker();
    await send(event("UNCANCELLATION", { app_user_id: maya })); // renews, as the row says already: nothing to change
    await runWorker();
    answeredAgo(maya, 60_000, () => customer(maya, "kwazo_pro:monthly", { unsubscribe_detected_at: new Date(Date.now() - 90_000).toISOString() }, { expires: end }));
    // The row itself was written longer ago than that answer.
    await sql`UPDATE subscriptions SET provider_updated_at = now() - interval '1 hour' WHERE owner_type = 'user' AND owner_id = ${maya}`;
    await send(event("CANCELLATION", { app_user_id: maya }));
    await runWorker();
    expect(await rows(maya)).toEqual([expect.objectContaining({ status: "active", cancel_at_period_end: false })]);
  });

  it("WORST THING (21e-v): a purchase told while RevenueCat is out of reach for two days is still written when it answers", async () => {
    const maya = await person("Maya");
    pays(maya);
    revenueCatDown = true;
    await send(event("INITIAL_PURCHASE", { app_user_id: maya }));
    const HOUR = 60 * 60 * 1000;
    let ahead = 1000;
    for (let i = 0; i < 15; i++, ahead += 4 * HOUR) await runWorker(ahead);
    revenueCatDown = false;
    await runWorker(ahead);
    expect((await plan(maya)).source).toBe("own_subscription");
  });

  it("the buyer could not be asked about: nobody else in the record gets the plan, however old the message (21e-v)", async () => {
    const ana = await person("Ana");
    const ben = await person("Ben");
    const anon = anonymous();
    const record = customer(anon, "kwazo_pro:monthly", {}, { expires: Date.now() + 30 * DAY });
    records.set(ana, () => record);
    records.set(ben, () => record);
    await send(event("INITIAL_PURCHASE", { app_user_id: ana, original_app_user_id: anon, aliases: [ben, anon] }));
    // The worker was down for eleven minutes, and RevenueCat's answer about Ana does not parse.
    records.set(ana, () => ({ nothing: "of ours" }));
    await runWorker(11 * 60 * 1000);
    expect(await storeRows(anon)).toEqual([]);
    records.set(ana, () => record);
    await runWorker(20 * 60 * 1000);
    expect(await storeRows(anon)).toEqual([{ owner_id: ana, status: "active" }]);
    expect((await plan(ben)).source).toBe("free");
  });

  it("a restore RevenueCat will not answer about for the account it left still reaches the one it came to, in the first minute (21e-v)", async () => {
    const ana = await person("Ana");
    const ben = await person("Ben");
    pays(ben);
    downFor.add(ana);
    await send(event("TRANSFER", { transferred_from: [ana], transferred_to: [ben] }));
    expect(await runWorker()).toMatchObject({ deferred: 1 });
    expect((await plan(ben)).source).toBe("own_subscription");
    // Down for everybody, a message naming ten people asks about two and waits: it never holds the minute up for all ten.
    const many = await Promise.all(Array.from({ length: 10 }, (_, i) => person(`Many ${String(i)}`)));
    await sql`DELETE FROM webhook_events WHERE provider = 'revenuecat'`;
    revenueCatDown = true;
    asked.length = 0;
    await send(event("TRANSFER", { transferred_from: many, transferred_to: [] }));
    await runWorker();
    expect(asked).toHaveLength(2);
  });

  it("an account removed for good while RevenueCat is being asked: no plan is left on it, and its record is deleted again (21e-v)", async () => {
    const maya = await person("Maya");
    const storeId = ids.of(maya);
    pays(maya);
    await sql`UPDATE users SET status = 'deleted', deleted_at = now() - interval '13 days' WHERE id = ${maya}`;
    const slow = {
      customer: async (id: string) => {
        const answer = await real.customer(id);
        await sql.begin(async (tx) => {
          await tx`UPDATE users SET deleted_at = now() - interval '15 days' WHERE id = ${maya}`;
          expect(await purgeUser(tx, maya, new Date(Date.now() - 14 * DAY))).toBe("purged");
        });
        return answer;
      },
      forget: (id: string) => real.forget(id),
    };
    expect(await applyStorePlan({ sql, redis, revenueCat: slow, log: silent, now: () => new Date() }, storeId)).toBe("unchanged");
    expect(await rows(maya)).toEqual([]);
    const forgets = await sql<{ event_id: string }[]>`SELECT event_id FROM webhook_events WHERE provider = 'revenuecat' AND event_id LIKE ${`forget:${storeId}%`} ORDER BY event_id`;
    expect(forgets).toHaveLength(2);
    await sql`DELETE FROM users WHERE id = ${maya}`;
  });

  it("a message naming more people than one turn asks about is kept as several, each person once (21e-v)", async () => {
    const many = Array.from({ length: 23 }, (_, i) => `0d1e2f3a-4b5c-4d6e-8f70-${String(i).padStart(12, "0")}`);
    const maya = await person("Maya");
    await send(event("INITIAL_PURCHASE", { app_user_id: maya, aliases: many }, "evt-many"));
    const held = await kept();
    expect(held.map((e) => e.payload.storeIds.length)).toEqual([10, 10, 4]);
    expect(held.flatMap((e) => e.payload.storeIds)).toEqual([ids.of(maya), ...many]);
    await send(event("INITIAL_PURCHASE", { app_user_id: maya, aliases: many }, "evt-many"));
    expect(await kept()).toHaveLength(3);
  });

  // ---- what is kept, and what is not ------------------------------------------------------------

  it("only the type and our people are kept; the price, the country and the email are not", async () => {
    const maya = await person("Maya");
    await send(event("INITIAL_PURCHASE", { app_user_id: maya, aliases: ["$RCAnonymousID:87c6049c58069238dce29853916d624c", maya] }, "evt-kept"));
    expect(await kept()).toEqual([{ event_id: "evt:evt-kept", payload: { type: "INITIAL_PURCHASE", storeIds: [ids.of(maya)], buyer: ids.of(maya) } }]);
  });

  it.each([
    ["the dashboard's test message", () => event("TEST", { app_user_id: "5f0c7c0e-6a3b-4f7e-9a51-2d3b4c5d6e7f" })],
    ["an anonymous buyer (RevenueCat's own sample ids)", () => event("INITIAL_PURCHASE", { app_user_id: "$RCAnonymousID:8069238d6049ce87cc529853916d624c", original_app_user_id: "1234567890" })],
    ["a body in another shape", () => ({ api_version: "1.0", event: { type: "INITIAL_PURCHASE" } })],
  ])("%s is answered 200 and dropped", async (_name, body) => {
    expect((await send(body())).statusCode).toBe(200);
    expect(await kept()).toEqual([]);
  });

  it("a signed body that is not JSON is answered 200 and dropped", async () => {
    expect((await send({}, { raw: "not json" })).statusCode).toBe(200);
    expect(await kept()).toEqual([]);
  });

  it("a person this server does not have is never written", async () => {
    const nobody = "0d1e2f3a-4b5c-4d6e-8f70-81a2b3c4d5e6";
    pays(nobody);
    await send(event("INITIAL_PURCHASE", { app_user_id: nobody }));
    expect(await runWorker()).toMatchObject({ unchanged: 1, applied: 0 });
    expect(asked).toEqual([]);
    expect(await rows(nobody)).toEqual([]);
  });

  it("not set up: 503, so RevenueCat keeps the message and tries again", async () => {
    const bare = await buildApp(loadConfig({ ...baseEnv, REVENUECAT_SECRET_KEY: undefined, REVENUECAT_WEBHOOK_SECRET: undefined }));
    try {
      const raw = JSON.stringify(event("INITIAL_PURCHASE", { app_user_id: "5f0c7c0e-6a3b-4f7e-9a51-2d3b4c5d6e7f" }));
      const t = Math.floor(Date.now() / 1000);
      const v1 = createHmac("sha256", SECRET).update(`${String(t)}.${raw}`).digest("hex");
      const res = await bare.inject({
        method: "POST",
        url: "/v1/webhooks/revenuecat",
        remoteAddress: nextIp(),
        headers: { "content-type": "application/json", "x-revenuecat-webhook-signature": `t=${String(t)},v1=${v1}` },
        payload: raw,
      });
      expect(res.statusCode).toBe(503);
    } finally {
      await bare.close();
    }
  });
});
