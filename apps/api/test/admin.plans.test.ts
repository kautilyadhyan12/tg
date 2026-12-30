// How each person has the app, on Kd's admin page (ROADMAP Stage 2 item 14c) against the local Postgres.
//
// THE WORST THING THIS JOB COULD DO (Kd, 2026-12-29: a person has KWAZO Pro by buying it in the app, and KWAZO gives nobody
// KWAZO Pro, more scans or more features): somebody holds paid features they never bought, or somebody who paid loses what
// they paid for as the old ways of giving are taken out. So the first tests: the addresses that gave are gone for Kd too,
// and a number he once set changes nobody, whatever plan they are on.
import { randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import postgres from "postgres";
import {
  adminChangesResponseSchema,
  adminPeopleResponseSchema,
  adminPeopleSummarySchema,
  subscriptionViewSchema,
  type AdminPlanKind,
} from "@app/shared";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { seed } from "../src/db/seed.js";
import { createMemoryRedis } from "../src/redis.js";
import { aiCostThisMonth, countPeople } from "../src/modules/admin/repo.js";
import type { EmailSender } from "../src/modules/auth/email.js";
import { bustEntitlements } from "../src/modules/entitlements/service.js";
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

class Rollback extends Error {}
type App = Awaited<ReturnType<typeof buildApp>>;
type Person = { userId: string; access: string };

d("how each person has the app (real Postgres)", () => {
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
  // Maya, Leo and Nia are free; Tom pays at Google Play; Ria is a business's member.
  let maya: Person = { userId: "", access: "" };
  let leo: Person = { userId: "", access: "" };
  let nia: Person = { userId: "", access: "" };
  let tom: Person = { userId: "", access: "" };
  let ria: Person = { userId: "", access: "" };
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

  /** Each test starts with Tom alone paying, at Google Play. */
  beforeEach(async () => {
    const mine = sql`SELECT id FROM users WHERE email LIKE ${`${PREFIX}%`}`;
    await sql`DELETE FROM subscriptions WHERE owner_type = 'user' AND owner_id IN (${mine})`;
    await sql`DELETE FROM audit_log WHERE actor_user_id = ${admin.userId} AND action <> 'admin.door_opened'`;
    await buy(tom, { store: "play_store" });
    for (const p of [maya, leo, nia, ria]) await bustEntitlements(redis, p.userId);
  });

  /** A plan bought at a store, written by the code that writes a real purchase. */
  const buy = async (p: Person, over: { store?: string; planCode?: "pro_us_m" | "pro_us_y"; status?: "active" | "past_due"; periodEnd?: Date; cancelled?: boolean; test?: boolean } = {}) => {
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
          sandbox: over.test ?? false,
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

  it("WORST THING: nothing on the admin page gives a person anything: the addresses that did are gone, for Kd too", { timeout: 30_000 }, async () => {
    const before = await Promise.all([maya, tom, ria].map(phone));
    for (const p of [maya, tom, ria]) {
      const asks = [
        { method: "PUT" as const, url: "/v1/admin/limits", body: { userIds: [p.userId], feature: "meal_scan", perDay: 100 } },
        { method: "POST" as const, url: "/v1/admin/pro-gifts", body: { pressId: randomUUID(), userIds: [p.userId], days: 365 } },
        { method: "POST" as const, url: "/v1/admin/pro-gifts/take-back", body: { userIds: [p.userId] } },
      ];
      for (const ask of asks) expect({ url: ask.url, status: (await asAdmin(ask)).statusCode }).toEqual({ url: ask.url, status: 404 });
      await bustEntitlements(redis, p.userId);
    }
    expect(await Promise.all([maya, tom, ria].map(phone))).toEqual(before);
    expect(before.map((b) => b.pro)).toEqual([false, true, true]);
  });

  it("everything the admin page can change, by its address: a new one that writes is added here on purpose, and none gives a person a plan, scans or features", () => {
    const writes: string[] = [];
    const walk = (dir: URL) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        if (entry.isDirectory()) walk(new URL(`${entry.name}/`, dir));
        else if (entry.name.endsWith(".ts")) {
          const text = readFileSync(new URL(entry.name, dir), "utf8");
          for (const m of text.matchAll(/\.(post|put|patch|delete|route|all)\b(?:<[^(]*>)?\(\s*["'`](\/v1\/admin\/[^"'`]*)/g)) writes.push(`${m[1] ?? ""} ${m[2] ?? ""}`);
          // Any other way of writing an address (`app.route({ url })`, a list, a constant) is not read above: every address in
          // the admin's own file is one of its calls, and no other file names one.
          const named = [...text.matchAll(/["'`]\/v1\/admin\/[^"'`]*/g)].length;
          const called = [...text.matchAll(/\bapp\s*\.(?:get|post|put|patch|delete)\b(?:<[^(]*>)?\(\s*["'`]\/v1\/admin\/[a-z]/g)].length;
          const prefix = [...text.matchAll(/\.startsWith\("\/v1\/admin\/"\)/g)].length;
          if (named !== called + prefix) writes.push(`not a plain call: ${entry.name}`);
          if (text.includes("/v1/admin/") && !/modules\/admin\/routes\.ts$/.test(new URL(entry.name, dir).pathname)) writes.push(`elsewhere: ${entry.name}`);
        }
      }
    };
    walk(new URL("../src/", import.meta.url));
    // The four of 14d are for businesses alone: a business's own free trial, and codes a business types for one. The three of
    // 14e take the app away from somebody and give it back as it was: a plan is never read or written by them. The three of 14b
    // close one business and open it again, stopping its own plan and taking that back, and clear a warning.
    expect([...writes].sort()).toEqual([
      "post /v1/admin/blocked-sign-ins/lift",
      "post /v1/admin/businesses/:id/close",
      "post /v1/admin/businesses/:id/open",
      "post /v1/admin/businesses/:id/trial-day",
      "post /v1/admin/door/lock",
      "post /v1/admin/door/open",
      "post /v1/admin/door/password",
      "post /v1/admin/looks/:id/clear",
      "post /v1/admin/people/:id/block",
      "post /v1/admin/people/:id/unblock",
      "post /v1/admin/reports/:id/done",
      "post /v1/admin/trial-codes",
      "post /v1/admin/trial-codes/:id/cancel",
      "post /v1/admin/trial-codes/second",
      "post /v1/admin/websites/:id/put-back",
      "post /v1/admin/websites/:id/take-down",
    ]);
  });

  it("WORST THING: a number Kd once set changes nobody: free, paying or a business's member, each has what their plan gives", { timeout: 30_000 }, async () => {
    const plan = async (p: Person) => ({ told: await phone(p), listed: await rowOf(p), packs: (await call({ url: "/v1/nutrition/scan-packs", access: p.access })).json<unknown>() });
    const before = await Promise.all([maya, tom, ria].map(plan));
    expect(before.map((b) => b.told.scans)).toEqual([
      { window: "month", limit: 3 },
      { window: "day", limit: 15 },
      { window: "day", limit: 7 },
    ]);
    // As a server from before 14c could still write one while an update runs: more than the plan, and less.
    for (const [p, n] of [[maya, 100], [tom, 0], [ria, 1]] as const) {
      await sql`INSERT INTO usage_limits (user_id, meal_scans_a_day, route_plans_a_day) VALUES (${p.userId}, ${n}, ${n})`;
      await bustEntitlements(redis, p.userId);
    }
    try {
      expect(await Promise.all([maya, tom, ria].map(plan))).toEqual(before);
    } finally {
      await sql`DELETE FROM usage_limits WHERE user_id IN (${maya.userId}, ${tom.userId}, ${ria.userId})`;
    }
  });

  it("each kind: the filter, the counts and the row say one thing, person by person; a store's test purchase is never paying", { timeout: 60_000 }, async () => {
    // Ria pays for herself beside her business's plan; Leo has it by a store's test purchase; Nia's own plan is over.
    await buy(ria, { store: "app_store" });
    await buy(leo, { test: true });
    await sql`INSERT INTO subscriptions (owner_type, owner_id, plan_id, status, provider, store) VALUES ('user', ${nia.userId}, ${await planId("pro_us_m")}, 'expired', 'revenuecat', 'play_store')`;
    const kindsOf = (row: Awaited<ReturnType<typeof rowOf>>): AdminPlanKind[] => {
      const kinds: AdminPlanKind[] = [];
      if (row.own !== null) kinds.push(row.own.test ? "test" : "paying");
      if (row.gyms.length > 0) kinds.push("business");
      return kinds.length === 0 ? ["free"] : kinds;
    };
    const everyone = await list();
    const said = new Map(everyone.map((p) => [p.id, kindsOf(p)]));
    expect(said.get(maya.userId)).toEqual(["free"]);
    expect(said.get(nia.userId)).toEqual(["free"]);
    expect(said.get(tom.userId)).toEqual(["paying"]);
    expect(said.get(leo.userId)).toEqual(["test"]);
    expect(said.get(ria.userId)).toEqual(["paying", "business"]);
    for (const kind of ["paying", "test", "business", "free"] as const) {
      const filtered = await list(`&show=${kind}`);
      expect({ kind, ids: filtered.map((p) => p.id) }).toEqual({ kind, ids: everyone.filter((p) => said.get(p.id)?.includes(kind)).map((p) => p.id) });
    }
    for (const none of ["rich", "gift"]) expect((await asAdmin({ url: `/v1/admin/people?show=${none}` })).statusCode).toBe(400);
  });

  it("the counts move by exactly the person who changed", { timeout: 30_000 }, async () => {
    // One moment of the database, which other test files' people cannot move; nothing of it is kept.
    await sql
      .begin("isolation level repeatable read", async (tx) => {
        const add = async (p: Person, test: boolean) => {
          await tx`INSERT INTO subscriptions (owner_type, owner_id, plan_id, status, provider, store, sandbox)
            VALUES ('user', ${p.userId}, ${await planId("pro_us_m")}, 'active', 'revenuecat', 'play_store', ${test})`;
        };
        const moved = async (change: () => Promise<unknown>) => {
          const before = await countPeople(tx);
          await change();
          const after = await countPeople(tx);
          const by: Record<string, number> = {};
          for (const kind of ["everyone", "paying", "test", "business", "free"] as const) if (after[kind] !== before[kind]) by[kind] = after[kind] - before[kind];
          return by;
        };
        expect(await moved(() => add(maya, false))).toEqual({ paying: 1, free: -1 });
        expect(await moved(() => add(leo, true))).toEqual({ test: 1, free: -1 });
        // Covered already: she pays now too, and is under both.
        expect(await moved(() => add(ria, false))).toEqual({ paying: 1 });
        expect(await moved(() => tx`UPDATE gym_members SET removed_at = now() WHERE user_id = ${ria.userId}`)).toEqual({ business: -1 });
        expect(await moved(() => tx`UPDATE subscriptions SET status = 'expired' WHERE owner_id = ${maya.userId}`)).toEqual({ paying: -1, free: 1 });
        expect(await moved(() => tx`UPDATE users SET status = 'deleted', deleted_at = now() WHERE id = ${nia.userId}`)).toEqual({ everyone: -1, free: -1 });
        throw new Rollback();
      })
      .catch((err: unknown) => {
        if (!(err instanceof Rollback)) throw err;
      });
    // The page's own address answers the same five and the cost.
    const summary = adminPeopleSummarySchema.parse((await asAdmin({ url: "/v1/admin/people/summary?zone=UTC" })).json());
    expect(summary.everyone).toBeGreaterThanOrEqual(6);
    expect(summary.paying).toBeGreaterThanOrEqual(1);
  });

  it("the row says how they pay: the store, monthly or yearly, renewing, ending, a payment the store could not take, or a store's test purchase", { timeout: 30_000 }, async () => {
    const ends = new Date(Date.now() + 40 * DAY);
    const cases = [
      { p: maya, over: { store: "play_store", periodEnd: ends }, says: { interval: "month", from: "google_play", status: "active", renews: true, periodEnd: ends.toISOString() } },
      { p: leo, over: { store: "app_store", planCode: "pro_us_y" as const, periodEnd: ends, cancelled: true }, says: { interval: "year", from: "app_store", status: "active", renews: false, periodEnd: ends.toISOString() } },
      // Their own phone is not told that it is a test.
      { p: ria, over: { store: "play_store", periodEnd: ends, test: true }, says: { interval: "month", from: "google_play", status: "active", renews: true, periodEnd: ends.toISOString() } },
      { p: nia, over: { store: "app_store", status: "past_due" as const, periodEnd: ends }, says: { interval: "month", from: "app_store", status: "past_due", renews: true, periodEnd: ends.toISOString() } },
    ];
    for (const { p, over, says } of cases) {
      await buy(p, over);
      expect((await rowOf(p)).own).toEqual({ ...says, test: "test" in over });
      expect((await phone(p)).own).toEqual(says);
    }
  });

  it("the month's AI cost: this month's scans in the admin's own zone, not last month's and not a route plan", { timeout: 30_000 }, async () => {
    /** The first instant of this month in `zone`, worked out here without the database: midnight there on the 1st, found by
     *  what a clock there shows at each quarter of an hour around it. */
    const monthBegan = (zone: string): Date => {
      const clock = new Intl.DateTimeFormat("en-GB", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
      const shows = (at: number) => Object.fromEntries(clock.formatToParts(at).map((p) => [p.type, p.value]));
      const now = shows(Date.now());
      const first = Date.UTC(Number(now["year"]), Number(now["month"]) - 1, 1);
      for (let at = first - DAY; at <= first + DAY; at += 15 * 60 * 1000) {
        const there = shows(at);
        if (there["month"] === now["month"] && there["day"] === "01" && there["hour"] === "00" && there["minute"] === "00") return new Date(at);
      }
      throw new Error(`no first of the month found in ${zone}`);
    };
    for (const zone of ["Asia/Kolkata", "America/Los_Angeles", "UTC"]) {
      const first = monthBegan(zone);
      await sql
        .begin("isolation level repeatable read", async (tx) => {
          const before = Number(await aiCostThisMonth(tx, zone));
          await tx`
            INSERT INTO api_cost_events (at, user_id, feature, provider, units, unit_type, cost_micro) VALUES
              (${first}, ${maya.userId}, 'meal_scan', 'openai', 100, 'tokens', 700),
              (${new Date(first.getTime() - 1000)}, ${maya.userId}, 'meal_scan', 'openai', 100, 'tokens', 50000),
              (${first}, ${maya.userId}, 'route_gen', 'ors', 1, 'route', 9)`;
          expect({ zone, more: Number(await aiCostThisMonth(tx, zone)) - before }).toEqual({ zone, more: 700 });
          throw new Rollback();
        })
        .catch((err: unknown) => {
          if (!(err instanceof Rollback)) throw err;
        });
    }
    expect((await asAdmin({ url: "/v1/admin/people/summary" })).statusCode).toBe(400);
  });

  it("What you did: every change made on the page, newest first, with who and what; nobody else's, and no door opened", { timeout: 60_000 }, async () => {
    await sql`INSERT INTO gym_pages (gym_id) VALUES (${gymId}) ON CONFLICT DO NOTHING`;
    const report = (await sql<{ id: string }[]>`INSERT INTO website_reports (gym_id, reason, details) VALUES (${gymId}, 'other', '') RETURNING id`)[0]?.id ?? "";
    // Two numbers he set and took back before 14c, as the page wrote them then: still what he did.
    for (const to of [15, null]) {
      await sql`INSERT INTO audit_log (actor_user_id, action, target_type, target_id, meta) VALUES (${admin.userId}, 'admin.usage_limit_set', 'user', ${maya.userId}, ${sql.json({ feature: "meal_scan", from: null, to })})`;
    }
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
      { kind: "limit", person, feature: "meal_scan", perDay: null },
      { kind: "limit", person, feature: "meal_scan", perDay: 15 },
    ]);
    expect(all.next).toBeNull();
    // A deleted account's name and email are not shown.
    await sql`UPDATE users SET status = 'deleted', deleted_at = now() WHERE id = ${maya.userId}`;
    try {
      const change = (await read()).changes[3];
      expect(change).toMatchObject({ kind: "limit", person: null });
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
    expect(second.changes).toHaveLength(15);
    expect(second.next).toBeNull();
    expect(new Set([...first.changes, ...second.changes].map((c) => c.id)).size).toBe(65);
    for (const bad of ["?before=abc", "?before=-1", "?other=1"]) expect((await asAdmin({ url: `/v1/admin/changes${bad}` })).statusCode).toBe(400);
  });
});
