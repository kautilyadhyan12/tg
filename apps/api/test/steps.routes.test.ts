// A person's steps each day, through Google Health Connect (ROADMAP Stage 5 job 40b), against REAL Postgres.
// DATABASE_URL-gated. The phone sends each day's total as Health Connect gave it (PUT /v1/me/step-days); one number is
// kept for each person and day, the reading taken last.
// The first block is the job's worst thing on the server: one person's steps kept as another's. Then what is kept, a
// total that went down, readings that arrive late or twice at once, what is ignored and what is refused.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import postgres from "postgres";
import { STEPS_DAY_MOST, stepDaysResponseSchema, type StepDaysRequest } from "@app/shared";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import type { EmailSender } from "../src/modules/auth/email.js";
import { createMemoryRedis } from "../src/redis.js";

const url = process.env["DATABASE_URL"];
const d = describe.skipIf(url === undefined || url === "");

const PASSWORD = "a-Perfectly-fine-pw-1"; // dummy fixture, gitleaks:allow

const baseEnv = {
  NODE_ENV: "test",
  DATABASE_URL: url ?? "",
  WEB_ORIGIN: "http://localhost:5173",
  JWT_SECRET: "steps-test-secret-0123456789abcdef-32", // dummy test value, gitleaks:allow
  LOG_LEVEL: "error",
};

type App = Awaited<ReturnType<typeof buildApp>>;
type Cookies = Record<string, string>;

const silentAuthSender = (): EmailSender => ({
  sendVerificationEmail: () => Promise.resolve(),
  sendPasswordResetEmail: () => Promise.resolve(),
  sendSignInCodeEmail: () => Promise.resolve(),
});

let ipCounter = 0;
const nextIp = () => `10.43.${String(Math.floor(ipCounter / 250))}.${String((ipCounter++ % 250) + 1)}`;
const cookieMap = (res: { cookies: { name: string; value: string }[] }) => Object.fromEntries(res.cookies.map((c) => [c.name, c.value]));

const ZONE = "Asia/Kolkata";
const DAY_MS = 86_400_000;
/** The calendar day `offset` days from today, in ZONE, as the phone names it. */
const dayIn = (offset: number, zone = ZONE): string => new Intl.DateTimeFormat("en-CA", { timeZone: zone }).format(new Date(Date.now() + offset * DAY_MS));
const body = (days: [number, number][], readAt = Date.now(), zone = ZONE): StepDaysRequest => ({
  readAt,
  zone,
  days: days.map(([offset, steps]) => ({ day: dayIn(offset, zone), steps })),
});

d("a person's steps each day (real Postgres)", () => {
  const sql = postgres(url ?? "", { prepare: false, max: 5 });
  const redis = createMemoryRedis();
  let app: App | undefined;
  /** A second copy of the server on the same database, for two sends at the same instant. */
  let other: App | undefined;
  const api = (on: "one" | "other" = "one"): App => {
    const picked = on === "one" ? app : other;
    if (picked === undefined) throw new Error("beforeAll did not build the app");
    return picked;
  };
  const inject = (opts: { method: "GET" | "POST" | "PUT"; url: string; body?: unknown; cookies?: Cookies; on?: "one" | "other"; ip?: string }) =>
    api(opts.on).inject({
      method: opts.method,
      url: opts.url,
      remoteAddress: opts.ip ?? nextIp(),
      headers: opts.body !== undefined ? { "content-type": "application/json" } : {},
      cookies: opts.cookies ?? {},
      ...(opts.body !== undefined ? { payload: JSON.stringify(opts.body) } : {}),
    });
  const put = (cookies: Cookies, sent: unknown, on: "one" | "other" = "one") => inject({ method: "PUT", url: "/v1/me/step-days", body: sent, cookies, on });
  const sent = async (cookies: Cookies, sentBody: StepDaysRequest, on: "one" | "other" = "one") => {
    const res = await put(cookies, sentBody, on);
    expect(res.statusCode, res.body).toBe(200);
    return stepDaysResponseSchema.parse(JSON.parse(res.body));
  };
  const daysOf = async (userId: string) =>
    (await sql<{ day: string; steps: number }[]>`SELECT day::text AS day, steps FROM step_days WHERE user_id = ${userId} ORDER BY day`).map((r) => [r.day, r.steps]);

  let made = 0;
  const makeUser = async (): Promise<{ cookies: Cookies; id: string }> => {
    const email = `steps-${String(made++)}@example.com`;
    expect((await inject({ method: "POST", url: "/v1/auth/register", body: { email, password: PASSWORD, displayName: "Steps Fixture" } })).statusCode).toBe(201);
    const login = await inject({ method: "POST", url: "/v1/auth/login", body: { email, password: PASSWORD } });
    expect(login.statusCode).toBe(200);
    const id = (await sql<{ id: string }[]>`SELECT id FROM users WHERE email = ${email}`)[0]?.id;
    if (id === undefined) throw new Error(`no fixture ${email}`);
    return { cookies: cookieMap(login), id };
  };

  const mine = sql`SELECT id FROM users WHERE email LIKE 'steps-%@example.com'`;
  const clear = async () => {
    await sql`DELETE FROM step_days WHERE user_id IN (${mine})`;
    await sql`DELETE FROM user_fitness_profiles WHERE user_id IN (${mine})`;
    await sql`DELETE FROM users WHERE email LIKE 'steps-%@example.com'`;
  };

  beforeAll(async () => {
    await clear();
    app = await buildApp(loadConfig(baseEnv), { emailSender: silentAuthSender(), redis });
    other = await buildApp(loadConfig(baseEnv), { emailSender: silentAuthSender(), redis });
  }, 60_000);
  afterAll(async () => {
    await clear();
    await app?.close();
    await other?.close();
    await sql.end();
  }, 60_000);

  describe("the worst thing: one person's steps kept as another's", () => {
    it("Ravi's steps are kept as his alone; Asha's days are untouched, whatever Ravi sends", async () => {
      const ravi = await makeUser();
      const asha = await makeUser();
      await sent(asha.cookies, body([[0, 3100], [-1, 8000]]));
      expect(await sent(ravi.cookies, body([[0, 9999], [-1, 12000], [-2, 4000]]))).toEqual({ kept: 3, ignored: 0 });
      expect(await daysOf(ravi.id)).toEqual([[dayIn(-2), 4000], [dayIn(-1), 12000], [dayIn(0), 9999]]);
      expect(await daysOf(asha.id)).toEqual([[dayIn(-1), 8000], [dayIn(0), 3100]]);
    });

    it("a body that names a person is refused, and nobody's days change", async () => {
      const ravi = await makeUser();
      const asha = await makeUser();
      await sent(asha.cookies, body([[0, 3100]]));
      for (const named of [{ ...body([[0, 50]]), userId: asha.id }, { ...body([[0, 50]]), user: { id: asha.id } }]) {
        const res = await put(ravi.cookies, named);
        expect(res.statusCode).toBe(400);
        expect(res.body).not.toContain(asha.id);
      }
      expect(await daysOf(asha.id)).toEqual([[dayIn(0), 3100]]);
      expect(await daysOf(ravi.id)).toEqual([]);
    });

    it("nobody signed in: 401, and nothing is kept", async () => {
      const before = (await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM step_days`)[0]?.n;
      const res = await inject({ method: "PUT", url: "/v1/me/step-days", body: body([[0, 100]]) });
      expect(res.statusCode).toBe(401);
      expect((await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM step_days`)[0]?.n).toBe(before);
    });
  });

  describe("one number a person and day: the reading taken last", () => {
    it("a total that went down is kept as it is now (a watch's steps took the phone's place)", async () => {
      const asha = await makeUser();
      const first = Date.now() - 60_000;
      await sent(asha.cookies, body([[0, 6400]], first));
      expect(await sent(asha.cookies, body([[0, 5900]], first + 30_000))).toEqual({ kept: 1, ignored: 0 });
      expect(await daysOf(asha.id)).toEqual([[dayIn(0), 5900]]);
    });

    it("a reading that arrives after a later one does not take its place", async () => {
      const asha = await makeUser();
      const later = Date.now() - 10_000;
      await sent(asha.cookies, body([[0, 7000]], later));
      // The phone gave up waiting on an older send, sent the newer, and the older came after.
      expect(await sent(asha.cookies, body([[0, 4200]], later - 600_000))).toEqual({ kept: 1, ignored: 0, taken: [] });
      expect(await daysOf(asha.id)).toEqual([[dayIn(0), 7000]]);
    });

    it("the same reading sent twice keeps one row, unchanged", async () => {
      const asha = await makeUser();
      const sameBody = body([[0, 2500], [-1, 9100]]);
      await sent(asha.cookies, sameBody);
      const stamp = await sql<{ updated_at: Date }[]>`SELECT updated_at FROM step_days WHERE user_id = ${asha.id} ORDER BY day`;
      await sent(asha.cookies, sameBody);
      expect(await daysOf(asha.id)).toEqual([[dayIn(-1), 9100], [dayIn(0), 2500]]);
      expect(await sql<{ updated_at: Date }[]>`SELECT updated_at FROM step_days WHERE user_id = ${asha.id} ORDER BY day`).toEqual(stamp);
    });

    it("two readings sent at the same instant to two servers: the later reading is kept, never the earlier", async () => {
      const asha = await makeUser();
      const at = Date.now() - 5_000;
      for (let round = 0; round < 6; round++) {
        const older = body([[0, 1000 + round], [-1, 2000 + round]], at + round * 10);
        const newer = body([[0, 5000 + round], [-1, 6000 + round]], at + round * 10 + 1);
        const answers = await Promise.all([put(asha.cookies, older, "one"), put(asha.cookies, newer, "other"), put(asha.cookies, older, "other"), put(asha.cookies, newer, "one")]);
        for (const res of answers) expect(res.statusCode, res.body).toBe(200);
        expect(await daysOf(asha.id)).toEqual([[dayIn(-1), 6000 + round], [dayIn(0), 5000 + round]]);
      }
    });

    // The two extra passes over watch data (40f, L3): a phone 20 hours fast once, then right.
    it("a day held from a reading of a clock that ran ahead is said not to stand as sent, so the phone sends it again; the others stand", async () => {
      const asha = await makeUser();
      const now = Date.now();
      await sent(asha.cookies, body([[0, 3000]], now + 20 * 3_600_000));
      expect(await sent(asha.cookies, body([[-1, 7000], [0, 9000]], now))).toEqual({ kept: 2, ignored: 0, taken: [dayIn(-1)] });
      expect(await daysOf(asha.id)).toEqual([[dayIn(-1), 7000], [dayIn(0), 3000]]);
      // A phone from before is answered as it always was where every day stands: nothing it does not know.
      expect(await sent(asha.cookies, body([[-1, 7100]], now + 1000))).toEqual({ kept: 1, ignored: 0 });
      // The very number held already stands, whichever reading it came from.
      expect(await sent(asha.cookies, body([[0, 3000]], now + 2000))).toEqual({ kept: 1, ignored: 0 });
    });

    it("each day is its own: a later reading of today leaves yesterday's total as it was", async () => {
      const asha = await makeUser();
      const at = Date.now() - 60_000;
      await sent(asha.cookies, body([[-1, 8800], [0, 1200]], at));
      await sent(asha.cookies, body([[0, 3300]], at + 1000));
      expect(await daysOf(asha.id)).toEqual([[dayIn(-1), 8800], [dayIn(0), 3300]]);
    });
  });

  describe("what is ignored", () => {
    it("a day older than 40 days, or after the phone's tomorrow, is ignored; the rest are kept", async () => {
      const asha = await makeUser();
      expect(await sent(asha.cookies, body([[-41, 100], [-38, 200], [0, 300], [1, 0], [2, 400]]))).toEqual({ kept: 3, ignored: 2 });
      expect(await daysOf(asha.id)).toEqual([[dayIn(-38), 200], [dayIn(0), 300], [dayIn(1), 0]]);
    });

    it("the day is the phone's own, in its own time zone", async () => {
      const asha = await makeUser();
      // Kiritimati is 14 hours ahead of UTC: its tomorrow can be two days after Honolulu's today.
      expect(await sent(asha.cookies, body([[1, 50]], Date.now(), "Pacific/Kiritimati"))).toEqual({ kept: 1, ignored: 0 });
      expect(await daysOf(asha.id)).toEqual([[dayIn(1, "Pacific/Kiritimati"), 50]]);
    });

    it("a reading taken more than a day ahead of the server's clock, or before the oldest day kept, keeps nothing", async () => {
      const asha = await makeUser();
      expect(await sent(asha.cookies, body([[0, 500]], Date.now() + 2 * DAY_MS))).toEqual({ kept: 0, ignored: 1 });
      expect(await sent(asha.cookies, body([[0, 500]], Date.now() - 45 * DAY_MS))).toEqual({ kept: 0, ignored: 1 });
      expect(await daysOf(asha.id)).toEqual([]);
      // A phone's clock a little ahead is believed.
      expect(await sent(asha.cookies, body([[0, 500]], Date.now() + 3_600_000))).toEqual({ kept: 1, ignored: 0 });
    });

    it("a zone sent by an old name is kept, by the name every database knows (item 42)", async () => {
      const asha = await makeUser();
      expect(await sent(asha.cookies, body([[0, 500]], Date.now(), "Asia/Calcutta"))).toEqual({ kept: 1, ignored: 0 });
      expect(await daysOf(asha.id)).toEqual([[dayIn(0), 500]]);
      expect((await sql<{ zone: string }[]>`SELECT zone FROM step_days WHERE user_id = ${asha.id}`).map((r) => r.zone)).toEqual(["Asia/Kolkata"]);
      const ivan = await makeUser();
      expect(await sent(ivan.cookies, body([[0, 700]], Date.now(), "Europe/Kiev"))).toEqual({ kept: 1, ignored: 0 });
      expect((await sql<{ zone: string }[]>`SELECT zone FROM step_days WHERE user_id = ${ivan.id}`).map((r) => r.zone)).toEqual(["Europe/Kyiv"]);
    });

    it("a zone the database cannot read days in, an offset such as +05:30, keeps nothing", async () => {
      const asha = await makeUser();
      expect(await sent(asha.cookies, body([[0, 500]], Date.now(), "+05:30"))).toEqual({ kept: 0, ignored: 1 });
      expect(await daysOf(asha.id)).toEqual([]);
    });
  });

  describe("what is refused", () => {
    it("a total over the most, a part step, a day named twice, an unknown zone, no days or too many, a time past any date: 400, nothing kept", async () => {
      const asha = await makeUser();
      const good = body([[0, 1000]]);
      const bad: unknown[] = [
        { ...good, days: [{ day: dayIn(0), steps: STEPS_DAY_MOST + 1 }] },
        { ...good, days: [{ day: dayIn(0), steps: -1 }] },
        { ...good, days: [{ day: dayIn(0), steps: 12.5 }] },
        { ...good, days: [{ day: dayIn(0), steps: 10 }, { day: dayIn(0), steps: 20 }] },
        { ...good, days: [{ day: "2026-02-30", steps: 10 }] },
        { ...good, zone: "Mars/Olympus_Mons" },
        { ...good, days: [] },
        { ...good, days: Array.from({ length: 32 }, (_, i) => ({ day: dayIn(-i), steps: 10 })) },
        { ...good, readAt: -5 },
        // Past the last time JavaScript can name: no date at all, refused here rather than failing in the database.
        { ...good, readAt: 8_640_000_000_000_001 },
        { ...good, readAt: 9_000_000_000_000_000 },
        { ...good, days: [{ day: dayIn(0), steps: 10, app: "com.garmin.android.apps.connectmobile" }] },
      ];
      for (const one of bad) expect((await put(asha.cookies, one)).statusCode).toBe(400);
      expect(await daysOf(asha.id)).toEqual([]);
      // The most itself is kept.
      expect(await sent(asha.cookies, body([[0, STEPS_DAY_MOST]]))).toEqual({ kept: 1, ignored: 0 });
    });

    it("the person's own allowance: 30 sends a minute, then 429, whatever the address", async () => {
      const asha = await makeUser();
      for (let i = 0; i < 28; i++) await redis.incrWithTtl(`rl:step_days:id:${asha.id}`, 3600);
      expect((await put(asha.cookies, body([[0, 1]]))).statusCode).toBe(200);
      expect((await put(asha.cookies, body([[0, 2]]))).statusCode).toBe(200);
      expect((await put(asha.cookies, body([[0, 3]]))).statusCode).toBe(429);
      // Somebody else at the same gym's address is not held back by her.
      const ravi = await makeUser();
      expect((await put(ravi.cookies, body([[0, 4]]))).statusCode).toBe(200);
    });
  });
});
