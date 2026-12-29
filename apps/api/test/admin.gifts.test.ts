// Who pays, and KWAZO Pro free from Kd (ROADMAP Stage 2 item 14c) against the local Postgres.
//
// THE WORST THING THIS JOB COULD DO (its plan, Kd's yes 2026-12-29): KWAZO Pro given to somebody Kd did not tick, a gift
// that never ends, or a person who paid losing what they paid for when a gift is taken back. So the first test: only the
// ticked people get it, it ends on its day, and taking it back never touches a plan bought at a store.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import postgres from "postgres";
import {
  adminChangesResponseSchema,
  adminGiveProResponseSchema,
  adminPeopleResponseSchema,
  adminPeopleSummarySchema,
  adminTakeBackProResponseSchema,
  subscriptionViewSchema,
  type AdminPlanKind,
} from "@app/shared";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { seed } from "../src/db/seed.js";
import { createMemoryRedis } from "../src/redis.js";
import type { EmailSender } from "../src/modules/auth/email.js";
import { bustEntitlements, proFeaturesOf } from "../src/modules/entitlements/service.js";
import { insertStoreRow } from "../src/modules/storePlans/repo.js";

const url = process.env["DATABASE_URL"];
const d = describe.skipIf(url === undefined || url === "");

const PASSWORD = "a-Perfectly-fine-pw-1"; // dummy fixture, gitleaks:allow
const baseEnv = {
  NODE_ENV: "test",
  DATABASE_URL: url ?? "",
  WEB_ORIGIN: "http://localhost:5173",
  JWT_SECRET: "admin-gifts-test-secret-0123456789-ab", // dummy test value, gitleaks:allow
  LOG_LEVEL: "error",
};
const PREFIX = "a14c-";
const DAY = 24 * 60 * 60 * 1000;

type App = Awaited<ReturnType<typeof buildApp>>;
type Person = { userId: string; access: string };

d("who pays, and KWAZO Pro free from Kd (real Postgres)", () => {
  const sql = postgres(url ?? "", { prepare: false, max: 8 });
  const redis = createMemoryRedis();
  const codes: { email: string; code: string }[] = [];
  const sender: EmailSender = {
    sendVerificationEmail: () => Promise.resolve(),
    sendPasswordResetEmail: () => Promise.resolve(),
    sendSignInCodeEmail: (email, code) => {
      codes.push({ email, code });
      return Promise.resolve();
    },
  };
  let app: App | undefined;
  let admin: Person = { userId: "", access: "" };
  let door = "";
  // Maya and Leo are ticked; Nia is beside them in the list and is not. Tom pays at a store; Ria is a business's member.
  let maya: Person = { userId: "", access: "" };
  let leo: Person = { userId: "", access: "" };
  let nia: Person = { userId: "", access: "" };
  let tom: Person = { userId: "", access: "" };
  let ria: Person = { userId: "", access: "" };
  let gone = "";
  let gymId = "";

  const must = (): App => {
    if (app === undefined) throw new Error("beforeAll did not build the app");
    return app;
  };
  const call = (opts: { method?: "GET" | "POST" | "PUT"; url: string; body?: unknown; access?: string; door?: string; ip?: string }) =>
    must().inject({
      method: opts.method ?? "GET",
      url: opts.url,
      ...(opts.ip === undefined ? {} : { remoteAddress: opts.ip }),
      headers: opts.body !== undefined ? { "content-type": "application/json" } : {},
      cookies: { ...(opts.access ? { accessToken: opts.access } : {}), ...(opts.door ? { adminDoor: opts.door } : {}) },
      ...(opts.body !== undefined ? { payload: JSON.stringify(opts.body) } : {}),
    });
  const asAdmin = (opts: { method?: "GET" | "POST" | "PUT"; url: string; body?: unknown }) => call({ ...opts, access: admin.access, door });
  const give = async (people: readonly { userId: string }[], days: number, pressId: string = randomUUID()) => {
    const res = await asAdmin({ method: "POST", url: "/v1/admin/pro-gifts", body: { pressId, userIds: people.map((p) => p.userId), days } });
    if (res.statusCode !== 200) throw new Error(`give: ${String(res.statusCode)} ${res.body}`);
    return adminGiveProResponseSchema.parse(res.json());
  };
  const takeBack = async (people: readonly { userId: string }[]) => {
    const res = await asAdmin({ method: "POST", url: "/v1/admin/pro-gifts/take-back", body: { userIds: people.map((p) => p.userId) } });
    if (res.statusCode !== 200) throw new Error(`take back: ${String(res.statusCode)} ${res.body}`);
    return adminTakeBackProResponseSchema.parse(res.json());
  };
  const list = async (query = "") => adminPeopleResponseSchema.parse((await asAdmin({ url: `/v1/admin/people?search=${PREFIX}${query}` })).json()).people;
  const rowOf = async (p: Person) => {
    const row = (await list()).find((x) => x.id === p.userId);
    if (row === undefined) throw new Error("not in the list");
    return row;
  };
  /** What the person's own phone is told: whether they have KWAZO Pro, their meal scans, and Your plan. */
  const phone = async (p: Person) => {
    const me = (await call({ url: "/v1/entitlements/me", access: p.access })).json<{ entitlements: { pro_features: boolean; meal_scan: { window: string; limit: number }; history_days: number } }>();
    const view = subscriptionViewSchema.parse((await call({ url: "/v1/subscription", access: p.access })).json());
    return { pro: me.entitlements.pro_features, scans: me.entitlements.meal_scan, history: me.entitlements.history_days, own: view.own };
  };
  const FREE = { pro: false, scans: { window: "month", limit: 3 }, history: 7, own: null };
  /** Every gift of the person moved `ms` into the past: the clock moving on, without waiting. */
  const later = async (p: Person, ms: number) => {
    await sql`UPDATE pro_gifts SET starts_at = starts_at - ${`${String(ms)} milliseconds`}::interval, ends_at = ends_at - ${`${String(ms)} milliseconds`}::interval WHERE user_id = ${p.userId}`;
    await bustEntitlements(redis, p.userId);
  };
  const subscriptionsOf = async (p: Person) => await sql`SELECT * FROM subscriptions WHERE owner_id = ${p.userId} ORDER BY id`;
  const audits = async (p: Person) =>
    await sql<{ action: string; actor_user_id: string; meta: { days?: number; until: string } }[]>`
      SELECT action, actor_user_id, meta FROM audit_log WHERE target_id = ${p.userId} AND action LIKE 'admin.pro_%' ORDER BY id`;
  const planId = async (code: string): Promise<string> => {
    const id = (await sql<{ id: string }[]>`SELECT id FROM plans WHERE code = ${code}`)[0]?.id;
    if (id === undefined) throw new Error(`plan ${code} not seeded`);
    return id;
  };

  let signUps = 0;
  const signUp = async (name: string): Promise<Person> => {
    signUps += 1;
    const email = `${PREFIX}${name.toLowerCase()}@example.com`;
    const ip = `10.14.3.${String(signUps)}`;
    const reg = await call({ method: "POST", url: "/v1/auth/register", body: { email, password: PASSWORD, displayName: `A14c ${name}` }, ip });
    if (reg.statusCode !== 201) throw new Error(`register failed: ${reg.body}`);
    const login = await call({ method: "POST", url: "/v1/auth/login", body: { email, password: PASSWORD }, ip });
    return { userId: reg.json<{ userId: string }>().userId, access: login.cookies.find((c) => c.name === "accessToken")?.value ?? "" };
  };

  const clean = async () => {
    const mine = sql`SELECT id FROM users WHERE email LIKE ${`${PREFIX}%`}`;
    await sql`DELETE FROM audit_log WHERE actor_user_id IN (${mine})`;
    await sql`DELETE FROM subscriptions WHERE owner_id IN (${mine}) OR owner_id IN (SELECT id FROM gyms WHERE slug = 'a14c-gym')`;
    await sql`DELETE FROM gym_members WHERE gym_id IN (SELECT id FROM gyms WHERE slug = 'a14c-gym')`;
    await sql`DELETE FROM website_reports WHERE gym_id IN (SELECT id FROM gyms WHERE slug = 'a14c-gym')`;
    await sql`DELETE FROM gym_pages WHERE gym_id IN (SELECT id FROM gyms WHERE slug = 'a14c-gym')`;
    await sql`DELETE FROM gyms WHERE slug = 'a14c-gym'`;
    await sql`DELETE FROM api_cost_events WHERE user_id IN (${mine})`;
    await sql`DELETE FROM refresh_tokens WHERE user_id IN (${mine})`;
    await sql`DELETE FROM sign_in_codes WHERE email LIKE ${`${PREFIX}%`}`;
    await sql`DELETE FROM users WHERE email LIKE ${`${PREFIX}%`}`;
  };

  beforeAll(async () => {
    await seed(url ?? "");
    await clean();
    const adminRow = await sql<{ id: string }[]>`INSERT INTO users (email, display_name) VALUES (${`${PREFIX}admin@example.com`}, 'A14c Admin') RETURNING id`;
    const adminId = adminRow[0]?.id ?? "";
    app = await buildApp(loadConfig({ ...baseEnv, ADMIN_USER_ID: adminId }), { redis, emailSender: sender });
    maya = await signUp("Maya");
    leo = await signUp("Leo");
    nia = await signUp("Nia");
    tom = await signUp("Tom");
    ria = await signUp("Ria");
    gone = (await sql<{ id: string }[]>`INSERT INTO users (email, display_name, status, deleted_at) VALUES (${`${PREFIX}gone@example.com`}, 'A14c Gone', 'deleted', now()) RETURNING id`)[0]?.id ?? "";
    gymId = (await sql<{ id: string }[]>`INSERT INTO gyms (slug, name, owner_user_id) VALUES ('a14c-gym', 'A14c Studio', ${adminId}) RETURNING id`)[0]?.id ?? "";
    await sql`INSERT INTO subscriptions (owner_type, owner_id, plan_id, status, provider) VALUES ('gym', ${gymId}, ${await planId("org_b1_us_m")}, 'active', 'pilot')`;
    await sql`INSERT INTO gym_members (gym_id, user_id) VALUES (${gymId}, ${ria.userId})`;
    const email = `${PREFIX}admin@example.com`;
    const sent = await call({ method: "POST", url: "/v1/auth/code/send", body: { email } });
    if (sent.statusCode !== 200) throw new Error("code send: " + sent.body);
    const verified = await call({ method: "POST", url: "/v1/auth/code/verify", body: { email, code: codes.find((c) => c.email === email)?.code ?? "" } });
    admin = { userId: adminId, access: verified.cookies.find((c) => c.name === "accessToken")?.value ?? "" };
    const made = await call({ method: "POST", url: "/v1/admin/door/password", body: { password: "a-long-admin-door-pw-1" }, access: admin.access }); // dummy fixture, gitleaks:allow
    if (made.statusCode !== 200) throw new Error("door password: " + made.body);
    door = made.cookies.find((c) => c.name === "adminDoor")?.value ?? "";
  }, 180_000);

  /** Each test starts with nobody given anything, and Tom paying at Google Play. */
  beforeEach(async () => {
    const mine = sql`SELECT id FROM users WHERE email LIKE ${`${PREFIX}%`}`;
    await sql`DELETE FROM pro_gifts WHERE user_id IN (${mine})`;
    await sql`DELETE FROM subscriptions WHERE owner_type = 'user' AND owner_id IN (${mine})`;
    await sql`DELETE FROM audit_log WHERE actor_user_id = ${admin.userId} AND action <> 'admin.door_opened'`;
    await buy(tom, { store: "play_store" });
    for (const p of [maya, leo, nia, ria]) await bustEntitlements(redis, p.userId);
  });

  /** A plan bought at a store, written by the code that writes a real purchase. */
  const buy = async (p: Person, over: { store?: string; planCode?: "pro_us_m" | "pro_us_y"; status?: "active" | "past_due"; periodEnd?: Date; cancelled?: boolean } = {}) => {
    await sql.begin(async (tx) => {
      await insertStoreRow(tx, {
        userId: p.userId,
        recordId: randomUUID(),
        plan: {
          planCode: over.planCode ?? "pro_us_m",
          unknownProduct: null,
          status: over.status ?? "active",
          periodEnd: over.periodEnd ?? new Date(Date.now() + 20 * DAY),
          cancelAtPeriodEnd: over.cancelled ?? false,
          store: over.store ?? "play_store",
          sandbox: false,
          answeredAt: new Date(),
        },
        now: new Date(),
      });
    });
    await bustEntitlements(redis, p.userId);
  };

  afterAll(async () => {
    if (app !== undefined) await app.close();
    await clean();
    await sql.end({ timeout: 5 });
  }, 180_000);

  it("WORST THING: only the ticked people get it, it ends on its day by itself, and taking it back never touches what somebody bought", { timeout: 60_000 }, async () => {
    const tomBefore = await subscriptionsOf(tom);
    expect(tomBefore).toHaveLength(1);
    expect(await phone(maya)).toEqual(FREE);
    const started = Date.now();
    const done = await give([maya, leo, tom], 15);
    // The two ticked people who had none; Tom, who pays, is left as he is; Nia, beside them, is not touched.
    expect(new Set(done.given.map((g) => g.id))).toEqual(new Set([maya.userId, leo.userId]));
    expect(done).toMatchObject({ hadOwn: 1, notFound: 0 });
    for (const p of [maya, leo]) {
      const now = await phone(p);
      expect(now).toMatchObject({ pro: true, scans: { window: "day", limit: 15 }, history: -1, own: { from: "gift", status: "active", renews: false } });
      const ends = new Date(now.own?.periodEnd ?? 0).getTime();
      expect(ends - started).toBeGreaterThanOrEqual(15 * DAY - 1000);
      expect(ends - started).toBeLessThan(15 * DAY + 60_000);
    }
    expect(await phone(nia)).toEqual(FREE);
    expect(await sql`SELECT 1 FROM pro_gifts WHERE user_id NOT IN (${maya.userId}, ${leo.userId}) AND created_at > now() - interval '1 minute' AND user_id IN (SELECT id FROM users WHERE email LIKE ${`${PREFIX}%`})`).toHaveLength(0);

    // A minute before its end it still runs; at its end it is over, with nothing run to end it.
    await later(maya, 15 * DAY - 60_000);
    expect((await phone(maya)).pro).toBe(true);
    expect(await proFeaturesOf(sql, maya.userId)).toBe(true);
    await later(maya, 60_001);
    expect(await phone(maya)).toEqual(FREE);
    expect(await proFeaturesOf(sql, maya.userId)).toBe(false);
    expect((await rowOf(maya)).giftUntil).toBeNull();

    // Taken back: Leo's stops now. He bought it too in the meantime, and Tom only ever bought: both keep what they paid for.
    await buy(leo, { store: "app_store", planCode: "pro_us_y" });
    const leoBought = await subscriptionsOf(leo);
    expect(await takeBack([leo, tom, nia])).toEqual({ takenBack: 1, hadNone: 2, notFound: 0 });
    expect(await subscriptionsOf(leo)).toEqual(leoBought);
    expect(await subscriptionsOf(tom)).toEqual(tomBefore);
    expect(await phone(leo)).toMatchObject({ pro: true, own: { from: "app_store", interval: "year", renews: true } });
    expect(await phone(tom)).toMatchObject({ pro: true, own: { from: "google_play", interval: "month", renews: true } });
    expect((await rowOf(leo)).giftUntil).toBeNull();
  });

  it("taken back, it stops at once, though the plan check remembered it; somebody with none is told apart", { timeout: 30_000 }, async () => {
    await give([maya], 30);
    expect((await phone(maya)).pro).toBe(true); // now in the 60-second memory
    expect(await takeBack([maya])).toEqual({ takenBack: 1, hadNone: 0, notFound: 0 });
    expect(await phone(maya)).toEqual(FREE);
    expect(await takeBack([maya, { userId: gone }, { userId: randomUUID() }])).toEqual({ takenBack: 0, hadNone: 1, notFound: 2 });
    expect((await audits(maya)).map((a) => a.action)).toEqual(["admin.pro_given", "admin.pro_taken_back"]);
  });

  it("the same press sent twice, or twice at the same instant, gives the days once", { timeout: 30_000 }, async () => {
    const pressId = randomUUID();
    const [a, b] = await Promise.all([give([maya, leo], 15, pressId), give([maya, leo], 15, pressId)]);
    const c = await give([maya, leo], 15, pressId);
    const sorted = (r: typeof a) => [...r.given].sort((x, y) => x.id.localeCompare(y.id));
    expect(sorted(b)).toEqual(sorted(a));
    expect(sorted(c)).toEqual(sorted(a));
    expect(await sql`SELECT 1 FROM pro_gifts WHERE press_id = ${pressId}`).toHaveLength(2);
    expect(await audits(maya)).toHaveLength(1);
    // Sent again after it was taken back, it gives nothing back.
    await takeBack([maya]);
    await give([maya, leo], 15, pressId);
    expect((await phone(maya)).pro).toBe(false);
  });

  it("given again while it runs, the days are added to its end, two presses at once included; after a take-back or its end it starts from now", { timeout: 30_000 }, async () => {
    const first = (await give([maya], 15)).given[0]?.until ?? "";
    const second = (await give([maya], 30)).given[0]?.until ?? "";
    expect(new Date(second).getTime() - new Date(first).getTime()).toBe(30 * DAY);
    expect((await rowOf(maya)).giftUntil).toBe(second);
    expect((await phone(maya)).own?.periodEnd).toBe(second);
    // Past the first one's end the second has taken over, with no gap at the instant between them.
    await later(maya, 15 * DAY + 1000);
    expect((await phone(maya)).pro).toBe(true);
    // Two different presses at once: both add their days.
    await Promise.all([give([leo], 10), give([leo], 20)]);
    const leoEnds = new Date((await rowOf(leo)).giftUntil ?? 0).getTime();
    expect(Math.abs(leoEnds - Date.now() - 30 * DAY)).toBeLessThan(60_000);
    // A take-back ends the days still to come too.
    await takeBack([leo]);
    await later(leo, 12 * DAY);
    expect(await phone(leo)).toEqual(FREE);
    const again = (await give([leo], 5)).given[0]?.until ?? "";
    expect(Math.abs(new Date(again).getTime() - Date.now() - 5 * DAY)).toBeLessThan(60_000);
  });

  it("a gift never stops a purchase being written, and Your plan shows what the person can manage, or the day they stop having Pro", { timeout: 30_000 }, async () => {
    const until = (await give([maya], 30)).given[0]?.until ?? "";
    await buy(maya, { store: "app_store" });
    expect(await subscriptionsOf(maya)).toHaveLength(1);
    expect((await phone(maya)).own).toMatchObject({ from: "app_store", renews: true });
    expect(await rowOf(maya)).toMatchObject({ own: { from: "app_store", interval: "month", status: "active", renews: true }, giftUntil: until });
    // Cancelled, ending before the gift does: they have Pro until the gift's day.
    await sql`UPDATE subscriptions SET cancel_at_period_end = true WHERE owner_id = ${maya.userId}`;
    expect((await phone(maya)).own).toEqual({ interval: "month", from: "gift", status: "active", renews: false, periodEnd: until });
  });

  it("a business's member can be given it, keeps it if they leave, and is under both kinds", { timeout: 30_000 }, async () => {
    expect((await phone(ria)).scans).toEqual({ window: "day", limit: 7 });
    await give([ria], 15);
    expect(await phone(ria)).toMatchObject({ pro: true, scans: { window: "day", limit: 15 } });
    expect(await rowOf(ria)).toMatchObject({ gyms: ["A14c Studio"], own: null });
    expect((await rowOf(ria)).giftUntil).not.toBeNull();
  });

  it("each kind: the filter, the counts and the row say one thing, person by person", { timeout: 60_000 }, async () => {
    const before = adminPeopleSummarySchema.parse((await asAdmin({ url: "/v1/admin/people/summary?zone=UTC" })).json());
    await give([maya, ria], 15);
    // Leo was given a year in RevenueCat's dashboard; Nia's own plan is over, so she has none.
    await buy(leo, { store: "promotional", planCode: "pro_us_y" });
    await sql`INSERT INTO subscriptions (owner_type, owner_id, plan_id, status, provider, store) VALUES ('user', ${nia.userId}, ${await planId("pro_us_m")}, 'expired', 'revenuecat', 'play_store')`;
    const kindsOf = (row: Awaited<ReturnType<typeof rowOf>>): AdminPlanKind[] => {
      const kinds: AdminPlanKind[] = [];
      if (row.own !== null && row.own.from !== "gift") kinds.push("paying");
      if (row.giftUntil !== null || row.own?.from === "gift") kinds.push("gift");
      if (row.gyms.length > 0) kinds.push("business");
      return kinds.length === 0 ? ["free"] : kinds;
    };
    const everyone = await list();
    const said = new Map(everyone.map((p) => [p.id, kindsOf(p)]));
    expect(said.get(maya.userId)).toEqual(["gift"]);
    expect(said.get(leo.userId)).toEqual(["gift"]);
    expect(said.get(nia.userId)).toEqual(["free"]);
    expect(said.get(tom.userId)).toEqual(["paying"]);
    expect(said.get(ria.userId)).toEqual(["gift", "business"]);
    for (const kind of ["paying", "gift", "business", "free"] as const) {
      const filtered = await list(`&plan=${kind}`);
      expect({ kind, ids: filtered.map((p) => p.id) }).toEqual({ kind, ids: everyone.filter((p) => said.get(p.id)?.includes(kind)).map((p) => p.id) });
    }
    const after = adminPeopleSummarySchema.parse((await asAdmin({ url: "/v1/admin/people/summary?zone=UTC" })).json());
    // Other test files use this database at the same time only for people of their own kinds; ours moved these by exactly this.
    expect({ gift: after.gift - before.gift, paying: after.paying - before.paying, business: after.business - before.business }).toEqual({ gift: 3, paying: 0, business: 0 });
    expect((await asAdmin({ url: "/v1/admin/people?plan=rich" })).statusCode).toBe(400);
  });

  it("the row says how they pay: the store, monthly or yearly, renewing, ending, or a payment the store could not take", { timeout: 30_000 }, async () => {
    const ends = new Date(Date.now() + 40 * DAY);
    const cases = [
      { p: maya, over: { store: "play_store", periodEnd: ends }, says: { interval: "month", from: "google_play", status: "active", renews: true, periodEnd: ends.toISOString() } },
      { p: leo, over: { store: "app_store", planCode: "pro_us_y" as const, periodEnd: ends, cancelled: true }, says: { interval: "year", from: "app_store", status: "active", renews: false, periodEnd: ends.toISOString() } },
      { p: nia, over: { store: "app_store", status: "past_due" as const, periodEnd: ends }, says: { interval: "month", from: "app_store", status: "past_due", renews: true, periodEnd: ends.toISOString() } },
    ];
    for (const { p, over, says } of cases) {
      await buy(p, over);
      expect((await rowOf(p)).own).toEqual(says);
      expect((await phone(p)).own).toEqual(says);
    }
  });

  it("the month's AI cost: this month's scans in the admin's own zone, not last month's and not a route plan", { timeout: 30_000 }, async () => {
    const cost = async (zone: string) => adminPeopleSummarySchema.parse((await asAdmin({ url: `/v1/admin/people/summary?zone=${encodeURIComponent(zone)}` })).json()).aiCostMicro;
    // Two zones, each read against its own month's first instant.
    for (const zone of ["Asia/Kolkata", "America/Los_Angeles"]) {
      const before = await cost(zone);
      const first = sql`(date_trunc('month', now() AT TIME ZONE ${zone}) AT TIME ZONE ${zone})`;
      await sql`
        INSERT INTO api_cost_events (at, user_id, feature, provider, units, unit_type, cost_micro) VALUES
          (${first}, ${maya.userId}, 'meal_scan', 'openai', 100, 'tokens', 700),
          (${first} - interval '1 second', ${maya.userId}, 'meal_scan', 'openai', 100, 'tokens', 50000),
          (${first}, ${maya.userId}, 'route_gen', 'ors', 1, 'route', 9)`;
      expect((await cost(zone)) - before).toBe(700);
      await sql`DELETE FROM api_cost_events WHERE user_id = ${maya.userId}`;
    }
    expect((await asAdmin({ url: "/v1/admin/people/summary" })).statusCode).toBe(400);
  });

  it("refuses what is not a gift: 0 days, 366, half a day, nobody, somebody twice, over 100 people, no press, another key; nothing is given", { timeout: 30_000 }, async () => {
    const good = { pressId: randomUUID(), userIds: [maya.userId], days: 15 };
    const bad: unknown[] = [
      { ...good, days: 0 },
      { ...good, days: -15 },
      { ...good, days: 366 },
      { ...good, days: 1.5 },
      { ...good, days: "15" },
      { ...good, userIds: [] },
      { ...good, userIds: [maya.userId, maya.userId] },
      { ...good, userIds: Array.from({ length: 101 }, () => randomUUID()) },
      { ...good, userIds: ["maya"] },
      { userIds: [maya.userId], days: 15 },
      { ...good, forever: true },
      null,
    ];
    for (const body of bad) {
      expect({ body, status: (await asAdmin({ method: "POST", url: "/v1/admin/pro-gifts", body })).statusCode }).toEqual({ body, status: 400 });
    }
    for (const body of [{}, { userIds: [] }, { userIds: [maya.userId], all: true }]) {
      expect((await asAdmin({ method: "POST", url: "/v1/admin/pro-gifts/take-back", body })).statusCode).toBe(400);
    }
    expect(await sql`SELECT 1 FROM pro_gifts WHERE user_id = ${maya.userId}`).toHaveLength(0);
    // The edges themselves are gifts.
    expect((await give([maya], 1)).given).toHaveLength(1);
    expect((await give([leo], 365)).given).toHaveLength(1);
    // A deleted account, and an id of nobody.
    expect(await give([{ userId: gone }, { userId: randomUUID() }], 15)).toEqual({ given: [], hadOwn: 0, notFound: 2 });
  });

  it("What you did: every change made on the page, newest first, with who and what; nobody else's, and no door opened", { timeout: 60_000 }, async () => {
    await sql`INSERT INTO gym_pages (gym_id) VALUES (${gymId}) ON CONFLICT DO NOTHING`;
    const report = (await sql<{ id: string }[]>`INSERT INTO website_reports (gym_id, reason, details) VALUES (${gymId}, 'other', '') RETURNING id`)[0]?.id ?? "";
    await asAdmin({ method: "PUT", url: "/v1/admin/limits", body: { userIds: [maya.userId], feature: "meal_scan", perDay: 15 } });
    await asAdmin({ method: "PUT", url: "/v1/admin/limits", body: { userIds: [maya.userId], feature: "meal_scan", perDay: null } });
    const until = (await give([maya], 30)).given[0]?.until ?? "";
    await takeBack([maya]);
    await asAdmin({ method: "POST", url: `/v1/admin/websites/${gymId}/take-down` });
    await asAdmin({ method: "POST", url: `/v1/admin/websites/${gymId}/put-back` });
    await asAdmin({ method: "POST", url: `/v1/admin/reports/${report}/done` });
    await asAdmin({ method: "POST", url: `/v1/admin/reports/${report}/done` }); // done already: not a change
    // The business's own log never shows that somebody reported its website.
    expect(await sql`SELECT 1 FROM audit_log WHERE gym_id = ${gymId} AND action = 'admin.website_report_done'`).toHaveLength(0);
    // Somebody else's change is not his.
    await sql`INSERT INTO audit_log (actor_user_id, action, target_type, target_id, meta) VALUES (${nia.userId}, 'admin.usage_limit_set', 'user', ${maya.userId}, '{"feature":"meal_scan","from":null,"to":1}')`;
    const person = { name: "A14c Maya", email: `${PREFIX}maya@example.com` };
    const read = async (query = "") => adminChangesResponseSchema.parse((await asAdmin({ url: `/v1/admin/changes${query}` })).json());
    const all = await read();
    const what = (change: (typeof all.changes)[number]) => Object.fromEntries(Object.entries(change).filter(([key]) => key !== "id" && key !== "at"));
    expect(all.changes.map(what)).toEqual([
      { kind: "report_done", business: "A14c Studio" },
      { kind: "website_put_back", business: "A14c Studio" },
      { kind: "website_taken_down", business: "A14c Studio" },
      { kind: "pro_taken_back", person, until },
      { kind: "pro_given", person, days: 30, until },
      { kind: "limit", person, feature: "meal_scan", perDay: null },
      { kind: "limit", person, feature: "meal_scan", perDay: 15 },
    ]);
    expect(all.next).toBeNull();
    // A deleted account's name and email are not shown.
    await sql`UPDATE users SET status = 'deleted', deleted_at = now() WHERE id = ${maya.userId}`;
    try {
      const change = (await read()).changes[3];
      expect(change).toMatchObject({ kind: "pro_taken_back", person: null });
    } finally {
      await sql`UPDATE users SET status = 'active', deleted_at = NULL WHERE id = ${maya.userId}`;
    }
    // 50 a page, nobody twice or missed.
    await sql`
      INSERT INTO audit_log (actor_user_id, action, target_type, target_id, meta)
      SELECT ${admin.userId}, 'admin.usage_limit_set', 'user', ${leo.userId}, jsonb_build_object('feature', 'route_gen', 'from', null, 'to', n) FROM generate_series(1, 60) AS n`;
    const first = await read();
    expect(first.changes).toHaveLength(50);
    const second = await read(`?before=${first.next ?? ""}`);
    expect(second.changes).toHaveLength(17);
    expect(second.next).toBeNull();
    expect(new Set([...first.changes, ...second.changes].map((c) => c.id)).size).toBe(67);
    for (const bad of ["?before=abc", "?before=-1", "?other=1"]) expect((await asAdmin({ url: `/v1/admin/changes${bad}` })).statusCode).toBe(400);
  });
});
