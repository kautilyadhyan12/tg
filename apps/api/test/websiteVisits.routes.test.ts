// Where a business's website visitors came from (ROADMAP Stage 2 item 29, Q4 with Q5; spec Part 3 §16.11), against real
// Postgres (DATABASE_URL-gated).
//
// THE WORST THING THIS JOB COULD DO: a printed card that opens another business's website, or none. The QR holds the
// website's address, so the first test proves the address can never change once printed, whatever asks, and that a visit to
// one address counts for that business alone, beside a business whose name is nearly the same. Then: the same empty answer
// for every address (nothing says which businesses exist), the business's own day, the hourly caps, and staff of another
// business never reading the counts.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import postgres from "postgres";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { VISITS_PER_ADDRESS, VISITS_PER_ADDRESS_PAGE } from "../src/modules/orgs/gymPage/routes.js";
import { countAsked, countJoinAsked, countJoinAskedOnce } from "../src/modules/orgs/gymPage/visits.js";
import { createMemoryRedis, type RedisLike } from "../src/redis.js";
import type { RobotCheck } from "../src/modules/orgs/gymPage/robotCheck.js";
import { gymMembershipTypesResponseSchema, inviteEnquiryRequestSchema, WEBSITE_OWN_LOOK, websiteVisitsResponseSchema } from "@app/shared";
import { AGREED_TERMS } from "./agreedTerms.js";

const url = process.env["DATABASE_URL"];
const d = describe.skipIf(url === undefined || url === "");

const PASSWORD = "a-Perfectly-fine-pw-1"; // dummy fixture, gitleaks:allow

const baseEnv = {
  NODE_ENV: "test",
  DATABASE_URL: url ?? "",
  WEB_ORIGIN: "http://localhost:5173",
  JWT_SECRET: "website-visits-routes-secret-0123456", // dummy test value, gitleaks:allow
  LOG_LEVEL: "error",
};

type App = Awaited<ReturnType<typeof buildApp>>;
type Cookies = Record<string, string>;

const TIMEOUT_MS = 120_000;
const LIVE_PLAN = "zz_website_visits";
const RUN = Date.now().toString(36);

interface CreatedOrg {
  org: { id: string; slug: string; name: string };
}

let ipCounter = 0;
const nextIp = () => `10.72.${String(Math.floor(ipCounter / 250) % 250)}.${String((ipCounter++ % 250) + 1)}`;
const cookieMap = (res: { cookies: { name: string; value: string }[] }): Cookies => Object.fromEntries(res.cookies.map((c) => [c.name, c.value]));
const fakeRobotCheck: RobotCheck = { siteKey: "test-site-key", verify: () => Promise.resolve("passed") };

/** The app's Redis, which a test can take down: every call then answers as a Redis out of reach does. */
const memory = createMemoryRedis();
const redisState = { down: false };
const redis: RedisLike = {
  incrWithTtl: (key, ttl) => (redisState.down ? Promise.resolve(null) : memory.incrWithTtl(key, ttl)),
  decrIfPositive: (key) => (redisState.down ? Promise.resolve(null) : memory.decrIfPositive(key)),
  get: (key) => (redisState.down ? Promise.resolve(null) : memory.get(key)),
  setex: (key, ttl, value) => (redisState.down ? Promise.resolve(false) : memory.setex(key, ttl, value)),
  setNx: (key, ttl, value) => (redisState.down ? Promise.resolve(null) : memory.setNx(key, ttl, value)),
  take: (key) => (redisState.down ? Promise.resolve(null) : memory.take(key)),
  del: (key) => memory.del(key),
  close: () => memory.close(),
};

d("Where a website's visitors came from (real Postgres)", () => {
  const sql = postgres(url ?? "", { prepare: false, max: 5 });
  let app: App | undefined;
  const api = (): App => {
    if (app === undefined) throw new Error("beforeAll did not build the app");
    return app;
  };
  /** The test's clock: every visit is counted at this instant. */
  let clock = new Date("2026-12-18T12:00:00Z");

  const mine = () => sql`SELECT id FROM gyms WHERE owner_user_id IN (SELECT id FROM users WHERE email LIKE 'wvisit-t-%@example.com')`;
  const cleanup = async () => {
    await sql`DELETE FROM gym_leads WHERE gym_id IN (${mine()})`;
    await sql`DELETE FROM gym_membership_types WHERE gym_id IN (${mine()})`;
    await sql`DELETE FROM gym_pages WHERE gym_id IN (${mine()})`;
    await sql`DELETE FROM subscriptions WHERE owner_type = 'gym' AND owner_id IN (${mine()})`;
    await sql`DELETE FROM gym_members WHERE gym_id IN (${mine()})`;
    await sql`DELETE FROM gym_staff WHERE gym_id IN (${mine()})`;
    await sql`DELETE FROM audit_log WHERE gym_id IN (${mine()})`;
    await sql`DELETE FROM gyms WHERE id IN (${mine()})`;
    await sql`DELETE FROM users WHERE email LIKE 'wvisit-t-%@example.com'`;
    await sql`DELETE FROM plans WHERE code = ${LIVE_PLAN}`;
  };

  const send = (method: "GET" | "POST" | "PUT", path: string, payload: unknown, cookies: Cookies = {}, remoteAddress: string = nextIp()) =>
    api().inject({
      method,
      url: path,
      remoteAddress,
      cookies,
      ...(payload === undefined ? {} : { headers: { "content-type": "application/json" }, payload: JSON.stringify(payload) }),
    });
  const makeUser = async (local: string) => {
    const email = `wvisit-t-${local}-${RUN}@example.com`;
    expect((await send("POST", "/v1/auth/register", { email, password: PASSWORD, displayName: `Visit ${local}` })).statusCode).toBe(201);
    const login = await send("POST", "/v1/auth/login", { email, password: PASSWORD });
    expect(login.statusCode).toBe(200);
    return { email, cookies: cookieMap(login) };
  };
  const makeOrg = async (cookies: Cookies, name: string, timezone = "Europe/London"): Promise<CreatedOrg> => {
    const res = await send("POST", "/v1/orgs", { ...AGREED_TERMS, trainsHere: true, name, city: "Leeds", country: "GB", timezone }, cookies);
    expect(res.statusCode, res.body).toBe(201);
    const created = JSON.parse(res.body) as CreatedOrg;
    await sql`
      INSERT INTO subscriptions (owner_type, owner_id, plan_id, status, provider)
      VALUES ('gym', ${created.org.id}, (SELECT id FROM plans WHERE code = ${LIVE_PLAN}), 'trialing', 'pilot')`;
    return created;
  };
  const publish = async (org: CreatedOrg, cookies: Cookies, shown = true, over: Record<string, unknown> = {}) => {
    const res = await send("PUT", `/v1/orgs/${org.org.id}/page`, { shown, about: "Friendly gym by the canal.", facilities: ["showers"], ownFacilities: [], ...over }, cookies);
    expect(res.statusCode, res.body).toBe(200);
  };
  const visit = (slug: string, body: unknown = {}, ip: string = nextIp()) => send("POST", `/v1/public/gyms/${slug}/visits`, body, {}, ip);
  const counted = async (gymId: string) =>
    await sql<{ day: string; source: string; opened: number; asked: number }[]>`
      SELECT day::text AS day, source, opened, asked FROM website_visit_days WHERE gym_id = ${gymId} ORDER BY day, source`;
  const visitsOf = (gymId: string, cookies: Cookies) => send("GET", `/v1/orgs/${gymId}/page/visits`, undefined, cookies);

  beforeAll(async () => {
    await cleanup();
    await sql`
      INSERT INTO plans (code, audience, name_key, price_minor, currency, interval, seat_cap, trial_days, rank, entitlements, member_entitlements)
      VALUES (${LIVE_PLAN}, 'org', ${"plan." + LIVE_PLAN}, 0, 'INR', 'month', 100000, 0, 10, '{}'::jsonb, '{}'::jsonb)
      ON CONFLICT (code) DO UPDATE SET active = true`;
    app = await buildApp(loadConfig(baseEnv), {
      orgs: { gymLimits: { perAccount: 1000, perAddress: 1000, unpaid: 1000 }, now: () => clock },
      emailSender: { sendVerificationEmail: () => Promise.resolve(), sendPasswordResetEmail: () => Promise.resolve(), sendSignInCodeEmail: () => Promise.resolve() },
      robotCheck: fakeRobotCheck,
      redis,
    });
    await api().ready();
  }, TIMEOUT_MS);

  afterAll(async () => {
    await cleanup();
    await app?.close();
    await sql.end({ timeout: 5 });
  }, TIMEOUT_MS);

  it(
    "THE WORST THING: a business's website address never changes, whatever asks, and a visit counts for the business at that address alone, beside one named nearly the same",
    async () => {
      const owner = await makeUser("worst");
      const iron = await makeOrg(owner.cookies, `Iron House ${RUN}`);
      const twin = await makeOrg(owner.cookies, `Iron House ${RUN}`);
      expect(twin.org.slug).not.toBe(iron.org.slug);
      await publish(iron, owner.cookies);
      await publish(twin, owner.cookies);

      // The address a card prints is refused a change in the database itself: by an update, by a swap, by anything.
      await expect(sql`UPDATE gyms SET slug = ${`${iron.org.slug}-new`} WHERE id = ${iron.org.id}`).rejects.toThrow(/website address never changes/);
      await expect(sql`UPDATE gyms SET slug = CASE WHEN id = ${iron.org.id} THEN ${twin.org.slug} ELSE ${iron.org.slug} END WHERE id IN (${iron.org.id}, ${twin.org.id})`).rejects.toThrow(
        /website address never changes/,
      );
      const [kept] = await sql<{ slug: string }[]>`SELECT slug FROM gyms WHERE id = ${iron.org.id}`;
      expect(kept?.slug).toBe(iron.org.slug);
      // Anything else about the business still changes.
      await sql`UPDATE gyms SET name = ${`Iron House Leeds ${RUN}`}, slug = slug WHERE id = ${iron.org.id}`;

      for (const from of ["print", "print", "post"]) expect((await visit(iron.org.slug, { from })).statusCode).toBe(204);
      expect(await counted(iron.org.id)).toEqual([
        { day: "2026-12-18", source: "post", opened: 1, asked: 0 },
        { day: "2026-12-18", source: "print", opened: 2, asked: 0 },
      ]);
      expect(await counted(twin.org.id)).toEqual([]);
    },
    TIMEOUT_MS,
  );

  it(
    "the same empty answer for every address: a website that is off, one that is not there, a malformed one; only a live website counts, and a word it does not know is Other",
    async () => {
      const owner = await makeUser("same");
      const live = await makeOrg(owner.cookies, `Canal Live ${RUN}`);
      const off = await makeOrg(owner.cookies, `Canal Off ${RUN}`);
      await publish(live, owner.cookies);
      await publish(off, owner.cookies, false);
      const replies = await Promise.all([
        visit(live.org.slug, { from: "print" }),
        visit(off.org.slug, { from: "print" }),
        visit(`no-such-business-${RUN}`, { from: "print" }),
        visit("NOT_A_SLUG", { from: "print" }),
      ]);
      for (const res of replies) {
        expect(res.statusCode).toBe(204);
        expect(res.body).toBe("");
        expect(res.headers["cache-control"]).toBe("no-store");
      }
      expect(await counted(off.org.id)).toEqual([]);
      for (const body of [{}, { from: "instagram" }, { from: "PRINT" }, { from: "" }, undefined]) {
        expect((await send("POST", `/v1/public/gyms/${live.org.slug}/visits`, body)).statusCode).toBe(204);
      }
      expect(await counted(live.org.id)).toEqual([
        { day: "2026-12-18", source: "other", opened: 5, asked: 0 },
        { day: "2026-12-18", source: "print", opened: 1, asked: 0 },
      ]);
      // A body the schema refuses is refused, and counts nothing.
      for (const body of [{ from: "x".repeat(41) }, { from: "print", who: "me" }, { from: 7 }]) {
        expect((await visit(live.org.slug, body)).statusCode).toBe(400);
      }
      expect((await counted(live.org.id)).reduce((n, row) => n + row.opened, 0)).toBe(6);
    },
    TIMEOUT_MS,
  );

  it(
    "the business's own day: a visit late in the evening in its time zone is that day's, a minute later the next day's",
    async () => {
      const owner = await makeUser("day");
      const kolkata = await makeOrg(owner.cookies, `Mumbai Fit ${RUN}`, "Asia/Kolkata");
      await publish(kolkata, owner.cookies);
      clock = new Date("2026-12-18T18:29:00Z");
      await visit(kolkata.org.slug, { from: "link" });
      clock = new Date("2026-12-18T18:30:00Z");
      await visit(kolkata.org.slug, { from: "link" });
      clock = new Date("2026-12-18T12:00:00Z");
      expect(await counted(kolkata.org.id)).toEqual([
        { day: "2026-12-18", source: "link", opened: 1, asked: 0 },
        { day: "2026-12-19", source: "link", opened: 1, asked: 0 },
      ]);
    },
    TIMEOUT_MS,
  );

  it(
    `one address counts at most ${String(VISITS_PER_ADDRESS_PAGE)} an hour to one website, and other addresses still count; the answer never changes`,
    async () => {
      const owner = await makeUser("caps");
      const gym = await makeOrg(owner.cookies, `Capped Gym ${RUN}`);
      await publish(gym, owner.cookies);
      const one = nextIp();
      for (let i = 0; i < VISITS_PER_ADDRESS_PAGE + 5; i += 1) expect((await visit(gym.org.slug, { from: "post" }, one)).statusCode).toBe(204);
      expect(await counted(gym.org.id)).toEqual([{ day: "2026-12-18", source: "post", opened: VISITS_PER_ADDRESS_PAGE, asked: 0 }]);
      expect((await visit(gym.org.slug, { from: "post" })).statusCode).toBe(204);
      expect((await counted(gym.org.id))[0]?.opened).toBe(VISITS_PER_ADDRESS_PAGE + 1);
      expect(VISITS_PER_ADDRESS).toBeGreaterThan(VISITS_PER_ADDRESS_PAGE);
    },
    TIMEOUT_MS,
  );

  it(
    `one address counts at most ${String(VISITS_PER_ADDRESS)} an hour across every website: past it a new website's visit from it counts nothing, another address's still counts`,
    async () => {
      const owner = await makeUser("allcap");
      const gym = await makeOrg(owner.cookies, `Fresh Gym ${RUN}`);
      await publish(gym, owner.cookies);
      const busy = nextIp();
      // The address has already sent its hour's visits to other websites (counted ahead, as the limit tests here do).
      for (let i = 0; i < VISITS_PER_ADDRESS; i += 1) await redis.incrWithTtl(`rl:website_visit:ip:${busy}`, 3600);
      expect((await visit(gym.org.slug, { from: "print" }, busy)).statusCode).toBe(204);
      expect(await counted(gym.org.id)).toEqual([]);
      expect((await visit(gym.org.slug, { from: "print" })).statusCode).toBe(204);
      expect(await counted(gym.org.id)).toEqual([{ day: "2026-12-18", source: "print", opened: 1, asked: 0 }]);
    },
    TIMEOUT_MS,
  );

  it(
    "Redis down: a visit still counts, as every limit lets through; a payment page counts nothing, never twice; with Redis it counts once however often it is asked for",
    async () => {
      const owner = await makeUser("redis");
      const gym = await makeOrg(owner.cookies, `Redis Gym ${RUN}`);
      await publish(gym, owner.cookies);
      const paymentId = crypto.randomUUID();
      redisState.down = true;
      try {
        expect((await visit(gym.org.slug, { from: "link" })).statusCode).toBe(204);
        expect(await countJoinAskedOnce({ sql, redis }, gym.org.slug, paymentId, "post", clock)).toBe(false);
      } finally {
        redisState.down = false;
      }
      expect(await counted(gym.org.id)).toEqual([{ day: "2026-12-18", source: "link", opened: 1, asked: 0 }]);
      expect(await countJoinAskedOnce({ sql, redis }, gym.org.slug, paymentId, "post", clock)).toBe(true);
      expect(await countJoinAskedOnce({ sql, redis }, gym.org.slug, paymentId, "post", clock)).toBe(false);
      expect(await counted(gym.org.id)).toEqual([
        { day: "2026-12-18", source: "link", opened: 1, asked: 0 },
        { day: "2026-12-18", source: "post", opened: 0, asked: 1 },
      ]);
    },
    TIMEOUT_MS,
  );

  it(
    "asked to join is on the business's own day too: a Join late in the evening in its time zone is that day's, a minute later the next day's",
    async () => {
      const owner = await makeUser("askday");
      const kolkata = await makeOrg(owner.cookies, `Pune Fit ${RUN}`, "Asia/Kolkata");
      await sql.begin(async (tx) => {
        await countAsked(tx, kolkata.org.id, "Asia/Kolkata", "print", new Date("2026-12-18T18:29:00Z"));
        await countAsked(tx, kolkata.org.id, "Asia/Kolkata", "print", new Date("2026-12-18T18:30:00Z"));
      });
      await countJoinAsked(sql, kolkata.org.slug, "post", new Date("2026-12-18T18:29:00Z"));
      await countJoinAsked(sql, kolkata.org.slug, "post", new Date("2026-12-18T18:30:00Z"));
      expect(await counted(kolkata.org.id)).toEqual([
        { day: "2026-12-18", source: "post", opened: 0, asked: 1 },
        { day: "2026-12-18", source: "print", opened: 0, asked: 1 },
        { day: "2026-12-19", source: "post", opened: 0, asked: 1 },
        { day: "2026-12-19", source: "print", opened: 0, asked: 1 },
      ]);
    },
    TIMEOUT_MS,
  );

  it(
    "the business's own look, from Your website's Open, counts nothing: no visit, no asked to join from a Join, none from a payment page",
    async () => {
      const owner = await makeUser("own");
      const gym = await makeOrg(owner.cookies, `Own Look Gym ${RUN}`);
      const add = await send("POST", `/v1/orgs/${gym.org.id}/membership-types`, { name: "Gold Monthly", description: null, kind: "recurring", priceMinor: 4500, termCount: 1, termUnit: "month", packClasses: null, packDays: null, access: "all_classes", bookingsLimit: null, bookingsPeriod: null, classTypeIds: null, includesPt: false, ptLimit: null, ptPeriod: null }, owner.cookies);
      expect(add.statusCode, add.body).toBe(201);
      const gold = gymMembershipTypesResponseSchema.parse(JSON.parse(add.body)).types.find((t) => t.name === "Gold Monthly")?.id ?? "";
      await publish(gym, owner.cookies, true, { shownMemberships: [gold] });
      expect((await visit(gym.org.slug, { from: WEBSITE_OWN_LOOK })).statusCode).toBe(204);
      const join = await send("POST", `/v1/public/gyms/${gym.org.slug}/enquiries`, { fullName: "Owner Trying", email: `own-${RUN}@example.com`, robotToken: "ok", ask: { kind: "join", typeId: gold }, from: WEBSITE_OWN_LOOK });
      expect(join.statusCode, join.body).toBe(202);
      expect(await countJoinAskedOnce({ sql, redis }, gym.org.slug, crypto.randomUUID(), WEBSITE_OWN_LOOK, clock)).toBe(false);
      expect(await counted(gym.org.id)).toEqual([]);
      // The Join itself is kept: the business's lead list has it.
      expect((await sql`SELECT count(*)::int AS n FROM gym_leads WHERE gym_id = ${gym.org.id}`)[0]?.n).toBe(1);
    },
    TIMEOUT_MS,
  );

  it(
    "each person who asks to join counts once on the business's day, however often they send it; the next day again",
    async () => {
      const owner = await makeUser("once");
      const gym = await makeOrg(owner.cookies, `Once Gym ${RUN}`);
      const add = await send("POST", `/v1/orgs/${gym.org.id}/membership-types`, { name: "Gold Monthly", description: null, kind: "recurring", priceMinor: 4500, termCount: 1, termUnit: "month", packClasses: null, packDays: null, access: "all_classes", bookingsLimit: null, bookingsPeriod: null, classTypeIds: null, includesPt: false, ptLimit: null, ptPeriod: null }, owner.cookies);
      expect(add.statusCode, add.body).toBe(201);
      const gold = gymMembershipTypesResponseSchema.parse(JSON.parse(add.body)).types.find((t) => t.name === "Gold Monthly")?.id ?? "";
      await publish(gym, owner.cookies, true, { shownMemberships: [gold] });
      const join = (message: string) =>
        send("POST", `/v1/public/gyms/${gym.org.slug}/enquiries`, { fullName: "Pat Again", email: `pat-${RUN}@example.com`, robotToken: "ok", ask: { kind: "join", typeId: gold }, message, from: "print" });
      expect((await join("First try")).statusCode).toBe(202);
      expect((await join("Second try")).statusCode).toBe(202);
      clock = new Date("2026-12-19T12:00:00Z");
      try {
        expect((await join("The next day")).statusCode).toBe(202);
      } finally {
        clock = new Date("2026-12-18T12:00:00Z");
      }
      expect(await counted(gym.org.id)).toEqual([
        { day: "2026-12-18", source: "print", opened: 0, asked: 1 },
        { day: "2026-12-19", source: "print", opened: 0, asked: 1 },
      ]);
      // The invite page's form carries no Join and no word, so a friend invited by a member is never counted here.
      const invite = { fullName: "Friend", email: "friend@example.com", robotToken: "ok" };
      expect(inviteEnquiryRequestSchema.safeParse({ ...invite, ask: { kind: "join", typeId: gold } }).success).toBe(false);
      expect(inviteEnquiryRequestSchema.safeParse({ ...invite, from: "print" }).success).toBe(false);
    },
    TIMEOUT_MS,
  );

  it(
    "a Join or trial sent from the website counts as asked to join from where it was opened; a message or a robot does not",
    async () => {
      const owner = await makeUser("asked");
      const gym = await makeOrg(owner.cookies, `Asked Gym ${RUN}`);
      const add = await send("POST", `/v1/orgs/${gym.org.id}/membership-types`, { name: "Gold Monthly", description: null, kind: "recurring", priceMinor: 4500, termCount: 1, termUnit: "month", packClasses: null, packDays: null, access: "all_classes", bookingsLimit: null, bookingsPeriod: null, classTypeIds: null, includesPt: false, ptLimit: null, ptPeriod: null }, owner.cookies);
      expect(add.statusCode, add.body).toBe(201);
      const gold = gymMembershipTypesResponseSchema.parse(JSON.parse(add.body)).types.find((t) => t.name === "Gold Monthly")?.id ?? "";
      await publish(gym, owner.cookies, true, { shownMemberships: [gold] });
      const form = (over: Record<string, unknown>) =>
        send("POST", `/v1/public/gyms/${gym.org.slug}/enquiries`, { fullName: "Sam Stranger", email: `sam-${String(ipCounter)}-${RUN}@example.com`, robotToken: "ok", ...over });
      expect((await form({ ask: { kind: "join", typeId: gold }, from: "print" })).statusCode).toBe(202);
      expect((await form({ ask: { kind: "join", typeId: gold } })).statusCode).toBe(202);
      expect((await form({ message: "Do you have showers?", from: "print" })).statusCode).toBe(202);
      expect((await form({ ask: { kind: "join", typeId: gold }, from: "print", trap: "robot" })).statusCode).toBe(202);
      expect(await counted(gym.org.id)).toEqual([
        { day: "2026-12-18", source: "other", opened: 0, asked: 1 },
        { day: "2026-12-18", source: "print", opened: 0, asked: 1 },
      ]);
    },
    TIMEOUT_MS,
  );

  it(
    "Your website's counts: the last 30 days in the business's own time zone, every source in order with its zero; staff of another business, or nobody, never read them",
    async () => {
      const owner = await makeUser("read");
      const stranger = await makeUser("stranger");
      const gym = await makeOrg(owner.cookies, `Read Gym ${RUN}`);
      const theirs = await makeOrg(stranger.cookies, `Their Gym ${RUN}`);
      await publish(gym, owner.cookies);
      await sql`
        INSERT INTO website_visit_days (gym_id, day, source, opened, asked) VALUES
          (${gym.org.id}, '2026-12-18', 'print', 4, 1),
          (${gym.org.id}, '2026-11-19', 'print', 3, 0),
          (${gym.org.id}, '2026-11-18', 'print', 100, 100),
          (${gym.org.id}, '2026-12-01', 'link', 2, 2),
          (${theirs.org.id}, '2026-12-18', 'post', 50, 50)`;
      const res = await visitsOf(gym.org.id, owner.cookies);
      expect(res.statusCode, res.body).toBe(200);
      expect(res.headers["cache-control"]).toBe("no-store");
      expect(websiteVisitsResponseSchema.parse(JSON.parse(res.body)).visits).toEqual({
        from: "2026-11-19",
        to: "2026-12-18",
        rows: [
          { source: "print", opened: 7, asked: 1 },
          { source: "post", opened: 0, asked: 0 },
          { source: "link", opened: 2, asked: 2 },
          { source: "other", opened: 0, asked: 0 },
        ],
      });
      expect([403, 404]).toContain((await visitsOf(gym.org.id, stranger.cookies)).statusCode);
      expect((await visitsOf(gym.org.id, {})).statusCode).toBe(401);
      expect((await visitsOf("not-a-uuid", owner.cookies)).statusCode).toBe(400);
    },
    TIMEOUT_MS,
  );
});
