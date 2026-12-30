// A person's own subscription on the phone (ROADMAP Stage 5 21e-ii): `GET /v1/subscription`, `POST
// /v1/subscription/check`, and a removed account's record deleted at RevenueCat. Real Postgres; RevenueCat's network
// answered from a map in RevenueCat's own shape (revenuecat.com/docs/api-v1/customer-info-model and customers, read
// 2026-12-11 and 2026-12-13). DATABASE_URL-gated.
//
// THE WORST THING THIS JOB COULD DO: Maya pays Google and the app still treats her as free, or somebody else signed
// in (on her phone, or anywhere) gets her KWAZO Pro. The first four tests are those.
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { storeIdAnswerSchema, subscriptionCheckSchema, subscriptionViewSchema } from "@app/shared";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { getEntitlements } from "../src/modules/entitlements/service.js";
import { purgeUser } from "../src/modules/privacy/purge.js";
import { createRevenueCatApi } from "../src/modules/storePlans/revenuecat.js";
import { processStoreEvents } from "../src/modules/storePlans/service.js";
import { CHECK_LIMIT } from "../src/modules/subscription/routes.js";
import { createMemoryRedis } from "../src/redis.js";
import { asAnswered, storeIdsOf } from "./storeIds.js";

const url = process.env["DATABASE_URL"];
const d = describe.skipIf(url === undefined || url === "");

const KEY = ["sk", "SubscriptionRouteSuiteKey01234"].join("_");
const PASSWORD = "a-Perfectly-fine-pw-1"; // dummy fixture, gitleaks:allow
const PREFIX = "subs-t-";
const DAY = 24 * 60 * 60 * 1000;

const baseEnv = {
  NODE_ENV: "test",
  DATABASE_URL: url ?? "",
  WEB_ORIGIN: "http://localhost:5173",
  JWT_SECRET: "subscription-test-secret-0123456789", // dummy test value, gitleaks:allow
  LOG_LEVEL: "error",
};

d("a person's own subscription on the phone (real Postgres, RevenueCat's answers from a map)", () => {
  const sql = postgres(url ?? "", { prepare: false, max: 5 });
  const redis = createMemoryRedis();
  const ids = storeIdsOf(sql);
  const silent = { info: () => undefined, warn: () => undefined, error: () => undefined };
  let app: Awaited<ReturnType<typeof buildApp>> | undefined;
  let off: Awaited<ReturnType<typeof buildApp>> | undefined;
  const api = () => {
    if (app === undefined) throw new Error("beforeAll did not build the app");
    return app;
  };

  /** What RevenueCat holds about each person, in its own shape; a person not here has nothing. */
  const records = new Map<string, object>();
  /** Every call to RevenueCat, as "GET <id>" or "DELETE <id>", in order. */
  const calls: string[] = [];
  let revenueCatDown = false;
  const fetchImpl: typeof fetch = (input, init) => {
    const href = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const id = ids.person(decodeURIComponent(href.split("/subscribers/")[1] ?? ""));
    const method = init?.method ?? "GET";
    calls.push(`${method} ${id}`);
    if (revenueCatDown) return Promise.resolve(new Response("{}", { status: 503 }));
    if (method === "DELETE") {
      const had = records.delete(id);
      return Promise.resolve(had ? new Response(JSON.stringify({ app_user_id: id, deleted: true }), { status: 200 }) : new Response("{}", { status: 404 }));
    }
    return Promise.resolve(new Response(ids.sent(JSON.stringify(records.get(id) ?? customer(id, null))), { status: 200 }));
  };
  const revenueCat = createRevenueCatApi({ secretKey: KEY, fetchImpl });

  function customer(id: string, product: string | null, sub: Record<string, unknown> = {}, ends = Date.now() + 30 * DAY) {
    const expires = new Date(ends).toISOString();
    const named = asAnswered(product ?? "");
    return {
      request_date_ms: Date.now(),
      subscriber: {
        original_app_user_id: id,
        entitlements: product === null ? {} : { pro: { expires_date: expires, grace_period_expires_date: null, product_identifier: named.id, ...named.plan, purchase_date: new Date(Date.now() - DAY).toISOString() } },
        subscriptions:
          product === null
            ? {}
            : {
                [named.id]: {
                  ...named.plan,
                  billing_issues_detected_at: null,
                  expires_date: expires,
                  grace_period_expires_date: null,
                  is_sandbox: true,
                  refunded_at: null,
                  store: "play_store",
                  unsubscribe_detected_at: null,
                  ...sub,
                },
              },
      },
    };
  }
  /** RevenueCat now holds this plan for the person. */
  const pays = (id: string, product = "kwazo_pro:monthly", sub: Record<string, unknown> = {}) => {
    records.set(id, customer(id, product, sub));
  };

  let ip = 0;
  const nextIp = () => `10.53.${String(Math.floor(ip / 250))}.${String((ip++ % 250) + 1)}`;
  let seq = 0;
  /** Everybody this suite made, found by id once the removal has taken their address and name. */
  const made: string[] = [];
  const inject = (opts: { method?: "GET" | "POST"; url: string; access?: string; body?: unknown; on?: Awaited<ReturnType<typeof buildApp>> }) =>
    (opts.on ?? api()).inject({
      method: opts.method ?? "GET",
      url: opts.url,
      remoteAddress: nextIp(),
      headers: opts.body === undefined ? {} : { "content-type": "application/json" },
      cookies: opts.access === undefined ? {} : { accessToken: opts.access },
      ...(opts.body === undefined ? {} : { payload: JSON.stringify(opts.body) }),
    });
  /** `opened`: they have opened something the app sells, so the phone asked for their store id. */
  const signedIn = async (name: string, opened = true): Promise<{ id: string; access: string }> => {
    const email = `${PREFIX}${name.toLowerCase()}-${String(seq++)}@example.com`;
    const reg = await inject({ method: "POST", url: "/v1/auth/register", body: { email, password: PASSWORD, displayName: name } });
    if (reg.statusCode !== 201) throw new Error(`register failed: ${reg.body}`);
    const login = await inject({ method: "POST", url: "/v1/auth/login", body: { email, password: PASSWORD } });
    const access = login.cookies.find((c) => c.name === "accessToken")?.value ?? "";
    const id = reg.json<{ userId: string }>().userId;
    made.push(id);
    if (opened) {
      const res = await inject({ method: "POST", url: "/v1/subscription/store-id", access });
      expect(storeIdAnswerSchema.parse(res.json()).storeId).toBe(await ids.give(id));
    }
    return { id, access };
  };
  /** Deleted 15 days ago and removed for good, for these people alone, in one transaction: the purge suite's own run
   *  removes every account due in the shared database, and must not take one of these between the two. */
  const removeForGood = async (...ids: string[]) => {
    for (const id of ids) {
      const status = await sql.begin(async (tx) => {
        await tx`UPDATE users SET status = 'deleted', deleted_at = now() - interval '15 days' WHERE id = ${id}`;
        return await purgeUser(tx, id, new Date(Date.now() - 14 * DAY));
      });
      expect(status).toBe("purged");
    }
  };
  const view = async (access: string) => {
    const res = await inject({ url: "/v1/subscription", access });
    expect(res.statusCode).toBe(200);
    return subscriptionViewSchema.parse(res.json());
  };
  const check = async (access: string) => {
    const res = await inject({ method: "POST", url: "/v1/subscription/check", access });
    expect(res.statusCode).toBe(200);
    return subscriptionCheckSchema.parse(res.json());
  };
  const plan = (id: string) => getEntitlements({ sql, redis }, id);

  const cleanup = async () => {
    const mine = sql`SELECT id FROM users WHERE email LIKE ${`${PREFIX}%`} OR id = ANY(${made}::uuid[])`;
    await sql`DELETE FROM webhook_events WHERE provider = 'revenuecat'`;
    await sql`DELETE FROM audit_log WHERE action LIKE 'store_plan.%' AND target_id IN (SELECT id::text FROM subscriptions WHERE owner_type = 'user' AND owner_id IN (${mine}))`;
    await sql`DELETE FROM subscriptions WHERE owner_type = 'user' AND owner_id IN (${mine})`;
    await sql`DELETE FROM gym_members WHERE gym_id IN (SELECT id FROM gyms WHERE slug LIKE ${`${PREFIX}%`})`;
    await sql`DELETE FROM subscriptions WHERE owner_type = 'gym' AND owner_id IN (SELECT id FROM gyms WHERE slug LIKE ${`${PREFIX}%`})`;
    await sql`DELETE FROM gyms WHERE slug LIKE ${`${PREFIX}%`}`;
    await sql`DELETE FROM users WHERE email LIKE ${`${PREFIX}%`} OR id = ANY(${made}::uuid[])`;
  };

  beforeAll(async () => {
    await cleanup();
    app = await buildApp(loadConfig(baseEnv), { redis, revenueCat });
    off = await buildApp(loadConfig(baseEnv), { redis });
  }, 60_000);
  afterAll(async () => {
    await cleanup();
    await app?.close();
    await off?.close();
    await sql.end();
  }, 60_000);
  beforeEach(async () => {
    records.clear();
    calls.length = 0;
    revenueCatDown = false;
    await sql`DELETE FROM webhook_events WHERE provider = 'revenuecat'`;
  });

  // ---- the worst thing ---------------------------------------------------------------------------

  it("WORST THING: Maya pays Google and her check gives her KWAZO Pro at once, with no message from RevenueCat", async () => {
    const maya = await signedIn("Maya");
    expect((await plan(maya.id)).source).toBe("free"); // remembered for 60 seconds
    expect(await view(maya.access)).toEqual({ own: null, businesses: [] });
    pays(maya.id, "kwazo_pro:yearly");
    const checked = await check(maya.access);
    expect(checked.read).toBe("read");
    expect(checked.view.own).toMatchObject({ interval: "year", from: "google_play", status: "active", renews: true });
    expect((await plan(maya.id)).source).toBe("own_subscription");
    expect(await view(maya.access)).toEqual(checked.view);
  });

  it("WORST THING: Ravi pays the App Store on his iPhone and his check gives him KWAZO Pro at once, managed in the App Store (41l)", async () => {
    const ravi = await signedIn("Ravi");
    pays(ravi.id, "kwazo_pro_monthly", { store: "app_store" });
    const checked = await check(ravi.access);
    expect(checked.read).toBe("read");
    expect(checked.view.own).toMatchObject({ interval: "month", from: "app_store", status: "active", renews: true });
    expect((await plan(ravi.id)).source).toBe("own_subscription");
    expect(await view(ravi.access)).toEqual(checked.view);
  });

  it.each([
    ["Google Play's name, said to be sold by the App Store", "kwazo_pro:yearly", "app_store"],
    ["the App Store's name, said to be sold by Google Play", "kwazo_pro_yearly", "play_store"],
    ["the App Store's name, bought from RevenueCat's Test Store", "kwazo_pro_yearly", "test_store"],
    ["the Mac App Store, where KWAZO sells nothing", "kwazo_pro_monthly", "mac_app_store"],
  ])("WORST THING (41l): a product counts only from the store that sells it: %s gives nothing", async (_name, product, store) => {
    const maya = await signedIn("Maya");
    pays(maya.id, product, { store });
    expect((await check(maya.access)).view.own).toBeNull();
    expect((await plan(maya.id)).source).toBe("free");
  });

  it("WORST THING: a check reads the signed-in person alone, whatever is sent with it", async () => {
    const maya = await signedIn("Maya");
    const leo = await signedIn("Leo");
    pays(maya.id);
    // Leo, signed in on Maya's phone or anywhere, names her every way a request can.
    for (const attempt of [
      { method: "POST" as const, url: "/v1/subscription/check", body: { userId: maya.id, appUserId: maya.id } },
      { method: "POST" as const, url: `/v1/subscription/check?userId=${maya.id}` },
      { method: "GET" as const, url: `/v1/subscription?userId=${maya.id}` },
    ]) {
      const res = await inject({ ...attempt, access: leo.access });
      expect(res.statusCode).toBe(200);
    }
    expect(calls.filter((c) => c.includes(maya.id))).toEqual([]);
    expect(calls.every((c) => c === `GET ${leo.id}`)).toBe(true);
    expect((await view(leo.access)).own).toBeNull();
    expect((await plan(leo.id)).source).toBe("free");
    // Nobody signed in reads or checks anything.
    expect((await inject({ url: "/v1/subscription" })).statusCode).toBe(401);
    expect((await inject({ method: "POST", url: "/v1/subscription/check" })).statusCode).toBe(401);
  });

  it("WORST THING: RevenueCat's Test Store, which sells for nothing, gives no KWAZO Pro", async () => {
    const maya = await signedIn("Maya");
    pays(maya.id, "kwazo_pro:monthly", { store: "test_store" });
    const checked = await check(maya.access);
    expect(checked.view.own).toBeNull();
    expect((await plan(maya.id)).source).toBe("free");
  });

  it("WORST THING: a record RevenueCat holds for Leo, first known by Maya, is never Leo's by his check", async () => {
    const maya = await signedIn("Maya");
    const leo = await signedIn("Leo");
    // RevenueCat answers Leo's id with Maya's record (an alias between two of ours).
    records.set(leo.id, customer(maya.id, "kwazo_pro:monthly"));
    const checked = await check(leo.access);
    expect(checked.view.own).toBeNull();
    expect((await plan(leo.id)).source).toBe("free");
  });

  it("WORST THING (21e-v): a person's store id is a random one of their own, the same every time, and nobody else's to read", async () => {
    const maya = await signedIn("Maya", false);
    const leo = await signedIn("Leo", false);
    const ask = (access: string, body?: unknown) => inject({ method: "POST", url: "/v1/subscription/store-id", access, ...(body === undefined ? {} : { body }) });
    const answers = await Promise.all(Array.from({ length: 5 }, () => ask(maya.access)));
    const hers = new Set(answers.map((res) => storeIdAnswerSchema.parse(res.json()).storeId));
    expect(hers.size).toBe(1);
    const [storeId] = [...hers];
    expect(storeId).not.toBe(maya.id);
    // Leo, naming her any way a request can, gets his own.
    const his = storeIdAnswerSchema.parse((await ask(leo.access, { userId: maya.id })).json()).storeId;
    expect(his).not.toBe(storeId);
    expect((await inject({ method: "POST", url: "/v1/subscription/store-id" })).statusCode).toBe(401);
    // What she reads of her own subscription, and what she gets, never carry it.
    for (const url of ["/v1/subscription", "/v1/entitlements/me", "/v1/auth/me"]) expect((await inject({ url, access: maya.access })).body).not.toContain(storeId);
  });

  it("somebody who never opened anything the app sells is never named to RevenueCat by a check (21e-v)", async () => {
    const maya = await signedIn("Maya", false);
    expect(await check(maya.access)).toEqual({ view: { own: null, businesses: [] }, read: "read" });
    expect(calls).toEqual([]);
    // Nor by the removal of their account.
    await removeForGood(maya.id);
    await processStoreEvents({ sql, redis, revenueCat, log: silent, now: () => new Date(Date.now() + 1000) });
    expect(calls.filter((c) => c.endsWith(` ${maya.id}`))).toEqual([]);
  });

  // ---- what the phone is told ----------------------------------------------------------------------

  it("says when it renews, when a cancelled plan ends, and when Google could not take a payment", async () => {
    const maya = await signedIn("Maya");
    pays(maya.id);
    expect((await check(maya.access)).view.own).toMatchObject({ interval: "month", status: "active", renews: true });
    pays(maya.id, "kwazo_pro:monthly", { unsubscribe_detected_at: new Date(Date.now() - 1000).toISOString() });
    expect((await check(maya.access)).view.own).toMatchObject({ status: "active", renews: false });
    pays(maya.id, "kwazo_pro:monthly", { billing_issues_detected_at: new Date(Date.now() - 1000).toISOString() });
    expect((await check(maya.access)).view.own).toMatchObject({ status: "past_due", renews: true });
  });

  it("a plan given in RevenueCat's dashboard gives nothing: she is free, on her phone and at every check (14c)", async () => {
    const maya = await signedIn("Maya");
    pays(maya.id, "rc_promo_pro_yearly", { store: "promotional" });
    expect((await check(maya.access)).view.own).toBeNull();
    expect(await sql`SELECT 1 FROM subscriptions WHERE owner_id = ${maya.id}`).toHaveLength(0);
    const me = await inject({ url: "/v1/entitlements/me", access: maya.access });
    expect(me.json<{ source: string; entitlements: { pro_features: boolean } }>()).toMatchObject({ source: "free", entitlements: { pro_features: false } });
  });

  it("names the businesses that give the person the app, and only theirs", async () => {
    const maya = await signedIn("Maya");
    const leo = await signedIn("Leo");
    const owner = await signedIn("Owner");
    const gym = async (name: string, live: boolean | "trial") => {
      const rows = await sql<{ id: string }[]>`INSERT INTO gyms (slug, name, owner_user_id) VALUES (${`${PREFIX}${String(seq++)}`}, ${name}, ${owner.id}) RETURNING id`;
      const id = rows[0]?.id ?? "";
      await sql`
        INSERT INTO subscriptions (owner_type, owner_id, plan_id, status, provider)
        SELECT 'gym', ${id}, id, ${live === "trial" ? "trialing" : live ? "active" : "expired"}, 'pilot' FROM plans WHERE code = 'org_b1_us_m'`;
      return id;
    };
    const iron = await gym("Iron Temple", true);
    const lapsed = await gym("Lapsed Gym", false);
    const left = await gym("Left Gym", true);
    await sql`INSERT INTO gym_members (gym_id, user_id) VALUES (${iron}, ${maya.id}), (${lapsed}, ${maya.id})`;
    await sql`INSERT INTO gym_members (gym_id, user_id, removed_at) VALUES (${left}, ${maya.id}, now())`;
    expect((await view(maya.access)).businesses).toEqual([{ id: iron, name: "Iron Temple" }]);
    expect((await view(leo.access)).businesses).toEqual([]);

    // On its free trial: nothing more is said to somebody with no plan of their own; beside one, that it is a trial (41n).
    const trial = await gym("New Yoga", "trial");
    await sql`INSERT INTO gym_members (gym_id, user_id) VALUES (${trial}, ${maya.id}), (${trial}, ${leo.id})`;
    expect((await view(leo.access)).businesses).toEqual([{ id: trial, name: "New Yoga" }]);
    await sql`
      INSERT INTO subscriptions (owner_type, owner_id, plan_id, status, provider)
      SELECT 'user', ${maya.id}, id, 'active', 'pilot' FROM plans WHERE code = 'pro_us_m'`;
    const both = await view(maya.access);
    expect(both.own).not.toBeNull();
    expect(both.businesses).toEqual([{ id: iron, name: "Iron Temple" }, { id: trial, name: "New Yoga", mayEnd: true }]);
    // Nor is one that pays but is ending: cancelled and running out, or its payment not taken (round one, L2).
    const ironIs = async () => (await view(maya.access)).businesses.find((b) => b.id === iron);
    await sql`UPDATE subscriptions SET cancel_at_period_end = true, current_period_end = now() + interval '3 days' WHERE owner_type = 'gym' AND owner_id = ${iron}`;
    expect(await ironIs()).toEqual({ id: iron, name: "Iron Temple", mayEnd: true });
    await sql`UPDATE subscriptions SET cancel_at_period_end = false, status = 'past_due' WHERE owner_type = 'gym' AND owner_id = ${iron}`;
    expect(await ironIs()).toEqual({ id: iron, name: "Iron Temple", mayEnd: true });
    await sql`UPDATE subscriptions SET status = 'active' WHERE owner_type = 'gym' AND owner_id = ${iron}`;
    expect(await ironIs()).toEqual({ id: iron, name: "Iron Temple" });
  });

  it("RevenueCat out of reach: the check says so and changes nothing", async () => {
    const maya = await signedIn("Maya");
    pays(maya.id);
    revenueCatDown = true;
    const checked = await check(maya.access);
    expect(checked).toEqual({ view: { own: null, businesses: [] }, read: "pending" });
    expect((await plan(maya.id)).source).toBe("free");
  });

  it("a person checks at most ten times a minute; a server without RevenueCat says it cannot check", async () => {
    const maya = await signedIn("Maya");
    for (let i = 0; i < CHECK_LIMIT.max; i++) expect((await inject({ method: "POST", url: "/v1/subscription/check", access: maya.access })).statusCode).toBe(200);
    expect((await inject({ method: "POST", url: "/v1/subscription/check", access: maya.access })).statusCode).toBe(429);
    // Reading what she has is not limited this way.
    expect((await inject({ url: "/v1/subscription", access: maya.access })).statusCode).toBe(200);
    const leo = await signedIn("Leo");
    if (off === undefined) throw new Error("beforeAll did not build the second app");
    const res = await inject({ on: off, method: "POST", url: "/v1/subscription/check", access: leo.access });
    expect(res.statusCode).toBe(503);
    expect(res.json()).toMatchObject({ error: "store_plans_off" });
  });

  // ---- an account removed for good -------------------------------------------------------------------

  it("an account removed for good: its plan ends and RevenueCat deletes its record; one being deleted is left alone", async () => {
    const maya = await signedIn("Maya");
    pays(maya.id);
    await check(maya.access);
    const live = await signedIn("Leo");
    pays(live.id);
    // Maya deleted her account 15 days ago; Leo 3 days ago, so he can still bring it back.
    await sql`UPDATE users SET status = 'deleted', deleted_at = now() - interval '3 days' WHERE id = ${live.id}`;
    await removeForGood(maya.id);
    // Leo is not due: the removal takes nobody inside their days to bring the account back.
    expect(await sql.begin((tx) => purgeUser(tx, live.id, new Date(Date.now() - 14 * DAY)))).toBe("skipped");
    const ends = await sql<{ status: string }[]>`SELECT status FROM subscriptions WHERE owner_type = 'user' AND owner_id = ${maya.id}`;
    expect(ends.map((r) => r.status)).toEqual(["expired"]);
    const queued = await sql<{ event_id: string }[]>`SELECT event_id FROM webhook_events WHERE provider = 'revenuecat' AND event_id LIKE 'forget:%'`;
    expect(queued.map((r) => r.event_id)).toContain(`forget:${ids.of(maya.id)}`);
    expect(queued.map((r) => r.event_id)).not.toContain(`forget:${ids.of(live.id)}`);

    calls.length = 0;
    await processStoreEvents({ sql, redis, revenueCat, log: silent, now: () => new Date(Date.now() + 1000) });
    expect(calls).toContain(`DELETE ${maya.id}`);
    expect(calls).not.toContain(`DELETE ${live.id}`);
    expect(records.has(maya.id)).toBe(false);
    const done = await sql<{ status: string }[]>`SELECT status FROM webhook_events WHERE provider = 'revenuecat' AND event_id = ${`forget:${ids.of(maya.id)}`}`;
    expect(done.map((r) => r.status)).toEqual(["done"]);

    // A message about her afterwards never asks RevenueCat, which would make her record anew.
    calls.length = 0;
    await sql`INSERT INTO webhook_events (provider, event_id, payload) VALUES ('revenuecat', ${`evt:late-${maya.id}`}, ${sql.json({ type: "RENEWAL", storeIds: [ids.of(maya.id)] })})`;
    await processStoreEvents({ sql, redis, revenueCat, log: silent, now: () => new Date(Date.now() + 1000) });
    // Nothing about her; the run may also take what other suites on the same database queued.
    expect(calls.filter((c) => c.endsWith(` ${maya.id}`))).toEqual([]);
  });

  it("a forget is asked again while RevenueCat is out of reach, and never for an account still here", async () => {
    const maya = await signedIn("Maya");
    await removeForGood(maya.id);
    revenueCatDown = true;
    await processStoreEvents({ sql, redis, revenueCat, log: silent, now: () => new Date(Date.now() + 1000) });
    const waiting = await sql<{ status: string; tries: number }[]>`SELECT status, tries FROM webhook_events WHERE provider = 'revenuecat' AND event_id = ${`forget:${ids.of(maya.id)}`}`;
    expect(waiting).toEqual([{ status: "pending", tries: 1 }]);

    // A forget kept for somebody whose account is here (never the purge's doing) asks nothing.
    const leo = await signedIn("Leo");
    pays(leo.id);
    revenueCatDown = false;
    calls.length = 0;
    await sql`INSERT INTO webhook_events (provider, event_id, payload) VALUES ('revenuecat', ${`forget:${ids.of(leo.id)}`}, ${sql.json({ type: "KWAZO_FORGET", storeIds: [ids.of(leo.id)] })})`;
    await processStoreEvents({ sql, redis, revenueCat, log: silent, now: () => new Date(Date.now() + 1000) });
    expect(calls).not.toContain(`DELETE ${leo.id}`);
    expect(records.has(leo.id)).toBe(true);
  });

  it("round one's L2: a removed account's deletion is never given up while RevenueCat is out of reach", async () => {
    const maya = await signedIn("Maya");
    await removeForGood(maya.id);
    // As if it had already been tried all but once of the times anything else is tried.
    await sql`UPDATE webhook_events SET tries = 11 WHERE provider = 'revenuecat' AND event_id = ${`forget:${ids.of(maya.id)}`}`;
    revenueCatDown = true;
    await processStoreEvents({ sql, redis, revenueCat, log: silent, now: () => new Date(Date.now() + 1000) });
    const still = await sql<{ status: string; tries: number }[]>`SELECT status, tries FROM webhook_events WHERE provider = 'revenuecat' AND event_id = ${`forget:${ids.of(maya.id)}`}`;
    expect(still).toEqual([{ status: "pending", tries: 12 }]);
  });

  it("round one's L4: a removed account's id held in another customer's record is not deleted with it", async () => {
    const maya = await signedIn("Maya");
    const shared = "$RCAnonymousID:0123456789abcdef0123456789abcdef";
    // RevenueCat answers Maya's id with a record first known by somebody else's id (an alias of hers inside it).
    records.set(maya.id, customer(shared, "kwazo_pro:monthly"));
    await removeForGood(maya.id);
    // Somebody else's account removed meanwhile, as another suite on the same database does (privacy.purge): the worker
    // sends their delete in the same run, and it is none of this test's business.
    const other = await signedIn("Other");
    records.set(other.id, customer(other.id, "kwazo_pro:monthly"));
    await removeForGood(other.id);
    calls.length = 0;
    await processStoreEvents({ sql, redis, revenueCat, log: silent, now: () => new Date(Date.now() + 1000) });
    expect(calls).toContain(`GET ${maya.id}`);
    // Only the deletes about Maya's record count: the worker's run also takes deletes other suites queued.
    expect(calls.filter((c) => c === `DELETE ${maya.id}` || c === `DELETE ${shared}`)).toEqual([]);
    expect(calls).toContain(`DELETE ${other.id}`);
    const done = await sql<{ status: string }[]>`SELECT status FROM webhook_events WHERE provider = 'revenuecat' AND event_id = ${`forget:${ids.of(maya.id)}`}`;
    expect(done.map((r) => r.status)).toEqual(["done"]);
  });
});
