// Change your date of birth in Settings (ROADMAP Stage 5 14e-i-c; Kd, 2026-12-06, as Strava does). The worst thing it
// could do to a real person: somebody who changes to a child's date is still treated as an adult (a calorie cut, signing
// alone), a 16- or 17-year-old switches the under-18 limits off on their own word (Kd, 2026-12-06: that change is
// KWAZO's, on writing), or somebody under the app's age keeps their account. Real Postgres. Every date of birth is counted
// back from today on the phone's own day, so the tests do not expire.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import postgres from "postgres";
import {
  CURRENT_DISCLAIMER_VERSION,
  CURRENT_PARENT_VERSION,
  PRIVACY_VERSION,
  TERMS_VERSION,
  dateOfBirthChangedSchema,
  userProfileResponseSchema,
  type UserProfile,
} from "@app/shared";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { createIoRedis, createMemoryRedis, type RedisLike } from "../src/redis.js";
import { proveAddress } from "./proveAddress.js";
import { AGREED_TERMS } from "./agreedTerms.js";

const url = process.env["DATABASE_URL"];
const d = describe.skipIf(url === undefined || url === "");

const PASSWORD = "a-Perfectly-fine-pw-1"; // dummy fixture, gitleaks:allow
const baseEnv = {
  NODE_ENV: "test",
  DATABASE_URL: url ?? "",
  WEB_ORIGIN: "http://localhost:5173",
  JWT_SECRET: "users-date-of-birth-secret-0123456789", // dummy test value, gitleaks:allow
  LOG_LEVEL: "error",
};

type App = Awaited<ReturnType<typeof buildApp>>;
type Cookies = Record<string, string>;

const T = 180_000;
let ipCounter = 0;
const nextIp = () => `10.93.${String(Math.floor(ipCounter / 250) % 250)}.${String((ipCounter++ % 250) + 1)}`;
const cookieMap = (res: { cookies: { name: string; value: string }[] }): Cookies =>
  Object.fromEntries(res.cookies.map((c) => [c.name, c.value]));
const redisUrl = process.env["TEST_REDIS_URL"];
let seq = 0;
const uniq = (): string => `${String(Date.now())}${String(seq++)}`;

const NEW_YORK = "America/New_York";
const KOLKATA = "Asia/Kolkata";

/** Today on that zone's calendar, 'YYYY-MM-DD'. */
const todayIn = (zone: string): string =>
  new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
/** Born `years` years before today in `zone`, `days` later than that (a positive `days` is younger). */
const bornAgo = (years: number, zone: string, days = 0): string => {
  const [y, m, dd] = todayIn(zone).split("-").map(Number);
  return new Date(Date.UTC((y ?? 0) - years, (m ?? 1) - 1, (dd ?? 1) + days)).toISOString().slice(0, 10);
};

const startBody = (dateOfBirth: string, zone: string, locale: string, parent: boolean) => ({
  dateOfBirth,
  timeZone: zone,
  locale,
  agreed: {
    note: CURRENT_DISCLAIMER_VERSION.sign_up,
    terms: TERMS_VERSION,
    privacy: PRIVACY_VERSION,
    ...(parent ? { parent: CURRENT_PARENT_VERSION } : {}),
  },
  appVersion: "test-14e-i-c",
});
const changeBody = (dateOfBirth: string, zone: string | null, locale: string | null, parent = false) => ({
  dateOfBirth,
  timeZone: zone,
  locale,
  ...(parent ? { parent: CURRENT_PARENT_VERSION } : {}),
  appVersion: "test-14e-i-c",
});

/** Setup's answers that make a plan with a calorie cut for an adult (the age is the date of birth's). */
const LOSING = [
  { weightGoal: "lose" },
  { gender: "female", heightCm: 165, weightKg: 70 },
  { targetWeightKg: 65, pace: "steady" },
  { dayActivity: "sitting" },
  { fitnessLevel: "beginner", pushUpsMax: 12, plankHoldSeconds: 45 },
  { trainingDays: 3, sessionMinutes: 45 },
  { availableEquipment: ["dumbbells"] },
  { diet: "non_vegetarian", mealsPerDay: 3 },
];

d("Settings: change your date of birth (real Postgres)", { timeout: T }, () => {
  const sql = postgres(url ?? "", { prepare: false, max: 5 });
  let app: App | undefined;
  let redis: RedisLike | undefined;
  const api = (): App => {
    if (app === undefined) throw new Error("beforeAll did not build the app");
    return app;
  };
  const everyone: string[] = [];

  const cleanup = async () => {
    const mine = sql`SELECT id FROM gyms WHERE owner_user_id = ANY(${everyone})`;
    await sql`DELETE FROM subscriptions WHERE owner_type = 'gym' AND owner_id IN (${mine})`;
    await sql`DELETE FROM gym_members WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM gym_staff WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM audit_log WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM gyms WHERE id IN (${mine})`;
    await sql`DELETE FROM food_day_targets WHERE user_id = ANY(${everyone})`;
    await sql`DELETE FROM consent_log WHERE user_id = ANY(${everyone})`;
    await sql`DELETE FROM body_measurements WHERE user_id = ANY(${everyone})`;
    await sql`DELETE FROM user_fitness_profiles WHERE user_id = ANY(${everyone})`;
    await sql`DELETE FROM audit_log WHERE target_type = 'user' AND target_id = ANY(${everyone})`;
    await sql`DELETE FROM users WHERE id = ANY(${everyone})`;
  };

  const inject = (method: "GET" | "POST" | "PUT" | "PATCH", path: string, cookies: Cookies, payload?: unknown) =>
    api().inject({
      method,
      url: path,
      remoteAddress: nextIp(),
      cookies,
      ...(payload === undefined ? {} : { headers: { "content-type": "application/json" }, payload: JSON.stringify(payload) }),
    });

  interface Person {
    userId: string;
    cookies: Cookies;
    email: string;
  }
  /** Signed in, through Before you start with this date of birth on a phone in `zone`. */
  const startedAt = async (displayName: string, dateOfBirth: string, zone: string, locale: string, parent = false): Promise<Person> => {
    const email = `dob14eic-t-${uniq()}@example.com`;
    const reg = await inject("POST", "/v1/auth/register", {}, { email, password: PASSWORD, displayName });
    expect(reg.statusCode, reg.body).toBe(201);
    const { userId } = JSON.parse(reg.body) as { userId: string };
    everyone.push(userId);
    await proveAddress(sql, email);
    const login = await inject("POST", "/v1/auth/login", {}, { email, password: PASSWORD });
    expect(login.statusCode).toBe(200);
    const who = { userId, cookies: cookieMap(login), email };
    const started = await inject("POST", "/v1/users/me/start", who.cookies, startBody(dateOfBirth, zone, locale, parent));
    expect(started.statusCode, started.body).toBe(200);
    return who;
  };
  const change = (who: Person, body: unknown) => inject("PUT", "/v1/users/me/date-of-birth", who.cookies, body);
  const changedAs = async (who: Person, body: unknown): Promise<string> => {
    const res = await change(who, body);
    expect(res.statusCode, res.body).toBe(200);
    return dateOfBirthChangedSchema.parse(JSON.parse(res.body)).result;
  };
  const refusal = async (who: Person, body: unknown): Promise<[number, string]> => {
    const res = await change(who, body);
    return [res.statusCode, (JSON.parse(res.body) as { error: string }).error];
  };
  const profileOf = async (who: Person): Promise<UserProfile> => {
    const res = await inject("GET", "/v1/users/me", who.cookies);
    expect(res.statusCode, res.body).toBe(200);
    return userProfileResponseSchema.parse(JSON.parse(res.body)).user;
  };
  /** Setup's answers, saved through the routes, and the plan they make now. */
  const setUp = async (who: Person) => {
    for (const screen of LOSING) {
      const res = await inject("PATCH", "/v1/users/me/onboarding", who.cookies, screen);
      expect(res.statusCode, res.body).toBe(200);
    }
  };
  const planOf = async (who: Person) => {
    const res = await inject("GET", "/v1/users/me/onboarding", who.cookies);
    expect(res.statusCode, res.body).toBe(200);
    return (JSON.parse(res.body) as { plan: { targetKcal: number; dailyChangeKcal: number; flags: { code: string; reasons?: string[] }[] } | null }).plan;
  };
  /** Today's calories as Your week in food reads them: the targets kept for today. */
  const weekTodayKcal = async (who: Person) => {
    const res = await inject("GET", "/v1/nutrition/food-week", who.cookies);
    expect(res.statusCode, res.body).toBe(200);
    const week = JSON.parse(res.body) as { days: { today?: boolean; targetsOfTheDay?: boolean; targets: { kcal: number } | null }[] };
    const today = week.days.at(-1);
    expect(today?.today).toBe(true);
    return today?.targets?.kcal ?? null;
  };
  const consentsOf = async (who: Person) =>
    (await sql<{ purpose: string; wording_version: string }[]>`
      SELECT purpose, wording_version FROM consent_log WHERE user_id = ${who.userId} ORDER BY purpose`).map((r) => `${r.purpose} ${r.wording_version}`);
  const kept = async (who: Person) =>
    (await sql<{ status: string; date_of_birth: string | null; email: string | null }[]>`
      SELECT status, date_of_birth::text AS date_of_birth, email FROM users WHERE id = ${who.userId}`)[0];

  beforeAll(async () => {
    await cleanup();
    redis = redisUrl === undefined || redisUrl === "" ? createMemoryRedis() : createIoRedis(redisUrl);
    app = await buildApp(loadConfig(baseEnv), { redis });
    await api().ready();
  }, T);

  afterAll(async () => {
    await cleanup();
    await app?.close();
    await redis?.close();
    await sql.end({ timeout: 5 });
  }, T);

  it(
    "THE WORST THING: a 17-year-old cannot make themselves an adult; an adult who changes to 17 loses the calorie cut at once; 15 is turned away",
    async () => {
      // Maya, 17 in New York: an adult's date, or one that makes her 18 today, is refused and nothing changes.
      const mayaBorn = bornAgo(17, NEW_YORK, -30);
      const maya = await startedAt("Maya Seventeen", mayaBorn, NEW_YORK, "en-US", true);
      await setUp(maya);
      for (const adult of [bornAgo(30, NEW_YORK), bornAgo(18, NEW_YORK)]) {
        expect(await refusal(maya, changeBody(adult, NEW_YORK, "en-US")), adult).toEqual([409, "adult_by_us"]);
        expect(await refusal(maya, changeBody(adult, NEW_YORK, "en-US", true)), adult).toEqual([409, "adult_by_us"]);
      }
      const mayaNow = await profileOf(maya);
      expect([mayaNow.dateOfBirth, mayaNow.under18]).toEqual([mayaBorn, true]);
      expect((await planOf(maya))?.flags).toEqual([{ code: "no_deficit", reasons: ["under_18"] }]);
      // A younger date, still 17, is hers to change.
      expect(await changedAs(maya, changeBody(bornAgo(17, NEW_YORK, -10), NEW_YORK, "en-US", true))).toBe("saved");

      // Tom, 30: the calorie cut, then a 17-year-old's date with his parent agreeing, and the cut is gone at once.
      const tom = await startedAt("Tom Thirty", bornAgo(30, NEW_YORK), NEW_YORK, "en-US");
      await setUp(tom);
      const adultPlan = await planOf(tom);
      expect(adultPlan?.dailyChangeKcal).toBeLessThan(0);
      // Setup kept today's targets: Your week in food reads today against the cut.
      expect(await weekTodayKcal(tom)).toBe(adultPlan?.targetKcal);
      expect((await profileOf(tom)).under18).toBe(false);
      expect(await refusal(tom, changeBody(bornAgo(17, NEW_YORK), NEW_YORK, "en-US"))).toEqual([409, "parent_needed"]);
      expect((await profileOf(tom)).dateOfBirth).toBe(bornAgo(30, NEW_YORK));
      expect(await changedAs(tom, changeBody(bornAgo(17, NEW_YORK), NEW_YORK, "en-US", true))).toBe("saved");
      const tomNow = await profileOf(tom);
      expect([tomNow.dateOfBirth, tomNow.under18, tomNow.signUpDisclaimerAgreed]).toEqual([bornAgo(17, NEW_YORK), true, true]);
      const teenPlan = await planOf(tom);
      expect(teenPlan).toMatchObject({ dailyChangeKcal: 0, flags: [{ code: "no_deficit", reasons: ["under_18"] }] });
      // And the targets kept for today with it: no cut in Your week in food either.
      expect(await weekTodayKcal(tom)).toBe(teenPlan?.targetKcal);
      expect(teenPlan?.targetKcal).toBeGreaterThan(adultPlan?.targetKcal ?? Infinity);
      expect((await consentsOf(tom)).filter((row) => row.startsWith("parent"))).toEqual([`parent ${CURRENT_PARENT_VERSION}`]);
      // And now he is 17 by the date he gave, so going back to 30 is KWAZO's to do.
      expect(await refusal(tom, changeBody(bornAgo(30, NEW_YORK), NEW_YORK, "en-US"))).toEqual([409, "adult_by_us"]);

      // Sam, 30, picks a 15-year-old's date: turned away as Before you start turns away, nothing kept.
      const sam = await startedAt("Sam Thirty", bornAgo(30, NEW_YORK), NEW_YORK, "en-US");
      expect(await changedAs(sam, changeBody(bornAgo(15, NEW_YORK), NEW_YORK, "en-US", true))).toBe("turned_away");
      expect(await kept(sam)).toEqual({ status: "deleted", date_of_birth: null, email: null });
      expect(await consentsOf(sam)).toEqual([]);
      expect((await inject("GET", "/v1/users/me", sam.cookies)).statusCode).toBe(401);
    },
    T,
  );

  it("a change that waits on another one's lock reads the date that one left: 17 by then, an adult's date is refused", async () => {
    const kim = await startedAt("Kim Thirty", bornAgo(30, NEW_YORK), NEW_YORK, "en-US");
    const seventeen = bornAgo(17, NEW_YORK, -5);
    // Another change holds Kim's row; the adult's date reads 30 before it waits, then finds 17 under the lock.
    const { pending } = await sql.begin(async (tx) => {
      const [me] = await tx<{ pid: number }[]>`SELECT pg_backend_pid() AS pid`;
      await tx`SELECT 1 FROM users WHERE id = ${kim.userId} FOR UPDATE`;
      const waiting = change(kim, changeBody(bornAgo(41, NEW_YORK), NEW_YORK, "en-US"));
      for (let i = 0; i < 200; i += 1) {
        const [w] = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM pg_stat_activity WHERE ${me?.pid ?? 0}::int = ANY(pg_blocking_pids(pid))`;
        if ((w?.n ?? 0) > 0) break;
        await new Promise((resolve) => setTimeout(resolve, 25));
      }
      await tx`UPDATE users SET date_of_birth = ${seventeen} WHERE id = ${kim.userId}`;
      return { pending: waiting };
    });
    const res = await pending;
    expect([res.statusCode, (JSON.parse(res.body) as { error: string }).error]).toEqual([409, "adult_by_us"]);
    expect((await profileOf(kim)).dateOfBirth).toBe(seventeen);
  });

  it("under 18 on the account's day, though 18 on the phone's, a parent agrees", async () => {
    // Pago Pago (UTC-11) and Kiritimati (UTC+14) are a day apart at every hour: the account's day is the phone's yesterday.
    const PAGO = "Pacific/Pago_Pago";
    const KIRITIMATI = "Pacific/Kiritimati";
    const ana = await startedAt("Ana Thirty", bornAgo(30, PAGO), PAGO, "en-US");
    const eighteenOnThePhone = bornAgo(18, KIRITIMATI);
    expect(await refusal(ana, changeBody(eighteenOnThePhone, KIRITIMATI, "en-US"))).toEqual([409, "parent_needed"]);
    expect(await changedAs(ana, changeBody(eighteenOnThePhone, KIRITIMATI, "en-US", true))).toBe("saved");
    expect((await consentsOf(ana)).filter((row) => row.startsWith("parent"))).toEqual([`parent ${CURRENT_PARENT_VERSION}`]);
  });

  it("a business's owner whose new date is under the app's age keeps the account and the old date, told why in Change's own words", async () => {
    const owner = await startedAt("Owner Thirty", bornAgo(30, "Europe/London"), "Europe/London", "en-GB");
    const made = await inject("POST", "/v1/orgs", owner.cookies, { ...AGREED_TERMS, trainsHere: false, name: `Change Gym ${uniq()}`, city: "Leeds", country: "GB", timezone: "Europe/London" });
    expect(made.statusCode, made.body).toBe(201);
    const gymName = (JSON.parse(made.body) as { org: { name: string } }).org.name;
    const res = await change(owner, changeBody(bornAgo(14, "Europe/London"), "Europe/London", "en-GB", true));
    expect(res.statusCode, res.body).toBe(409);
    expect(JSON.parse(res.body)).toMatchObject({
      error: "owns_gym",
      message: `That date of birth is under the age KWAZO is for, so your account would be deleted. You own ${gymName}: make someone else the owner first.`,
    });
    expect([(await kept(owner))?.status, (await profileOf(owner)).dateOfBirth]).toEqual(["active", bornAgo(30, "Europe/London")]);
  });

  it("in India 17 is under the app's age; a phone that says nothing of its place is 18", async () => {
    const arjun = await startedAt("Arjun Thirty", bornAgo(30, KOLKATA), KOLKATA, "en-IN");
    expect(await changedAs(arjun, changeBody(bornAgo(17, KOLKATA), KOLKATA, "en-IN", true))).toBe("turned_away");
    expect((await kept(arjun))?.status).toBe("deleted");
    const noor = await startedAt("Noor Thirty", bornAgo(30, NEW_YORK), NEW_YORK, "en-US");
    expect(await changedAs(noor, changeBody(bornAgo(17, NEW_YORK), null, null, true))).toBe("turned_away");
  });

  it("an adult's change to another adult's date saves, and twice, or two at once, is the same", async () => {
    const lee = await startedAt("Lee Thirty", bornAgo(30, NEW_YORK), NEW_YORK, "en-US");
    const body = changeBody(bornAgo(41, NEW_YORK, 12), NEW_YORK, "en-US");
    expect(await changedAs(lee, body)).toBe("saved");
    expect(await changedAs(lee, body)).toBe("saved");
    const now = await profileOf(lee);
    expect([now.dateOfBirth, now.under18]).toEqual([bornAgo(41, NEW_YORK, 12), false]);
    expect((await consentsOf(lee)).some((row) => row.startsWith("parent"))).toBe(false);
    // Two presses at once of a 17-year-old's date keep one parent's agreement.
    const teen = changeBody(bornAgo(17, NEW_YORK, -3), NEW_YORK, "en-US", true);
    const both = await Promise.all([change(lee, teen), change(lee, teen)]);
    expect(both.map((res) => res.statusCode)).toEqual([200, 200]);
    expect((await consentsOf(lee)).filter((row) => row.startsWith("parent")).length).toBe(1);
  });

  it("refuses a date after today, a body it does not know and a parent's words of another version, and changes nothing", async () => {
    const zoe = await startedAt("Zoe Thirty", bornAgo(30, NEW_YORK), NEW_YORK, "en-US");
    expect(await refusal(zoe, changeBody(bornAgo(0, NEW_YORK, 2), NEW_YORK, "en-US"))).toEqual([400, "not_a_date"]);
    expect((await change(zoe, { ...changeBody(bornAgo(31, NEW_YORK), NEW_YORK, "en-US"), today: "2001-01-01" })).statusCode).toBe(400);
    expect((await change(zoe, changeBody("1999-02-30", NEW_YORK, "en-US"))).statusCode).toBe(400);
    expect(await refusal(zoe, { ...changeBody(bornAgo(17, NEW_YORK), NEW_YORK, "en-US"), parent: "v999" })).toEqual([409, "words_changed"]);
    expect((await profileOf(zoe)).dateOfBirth).toBe(bornAgo(30, NEW_YORK));
  });

  it("a person changes only their own date: no id names anybody, another person's stays, and nobody signed out changes one", async () => {
    const ann = await startedAt("Ann Thirty", bornAgo(30, NEW_YORK), NEW_YORK, "en-US");
    const bea = await startedAt("Bea Thirty", bornAgo(33, NEW_YORK), NEW_YORK, "en-US");
    expect(await changedAs(ann, { ...changeBody(bornAgo(35, NEW_YORK), NEW_YORK, "en-US") })).toBe("saved");
    expect((await profileOf(bea)).dateOfBirth).toBe(bornAgo(33, NEW_YORK));
    expect((await inject("PUT", `/v1/users/${bea.userId}/date-of-birth`, ann.cookies, changeBody(bornAgo(40, NEW_YORK), NEW_YORK, "en-US"))).statusCode).toBe(404);
    expect((await inject("PUT", "/v1/users/me/date-of-birth", {}, changeBody(bornAgo(40, NEW_YORK), NEW_YORK, "en-US"))).statusCode).toBe(401);
    expect((await profileOf(bea)).dateOfBirth).toBe(bornAgo(33, NEW_YORK));
  });

  it("somebody who has not given a date on Before you start gives it there first", async () => {
    const email = `dob14eic-t-${uniq()}@example.com`;
    const reg = await inject("POST", "/v1/auth/register", {}, { email, password: PASSWORD, displayName: "New Person" });
    const { userId } = JSON.parse(reg.body) as { userId: string };
    everyone.push(userId);
    await proveAddress(sql, email);
    const login = await inject("POST", "/v1/auth/login", {}, { email, password: PASSWORD });
    const who = { userId, cookies: cookieMap(login), email };
    expect(await refusal(who, changeBody(bornAgo(30, NEW_YORK), NEW_YORK, "en-US"))).toEqual([409, "not_started"]);
    expect((await profileOf(who)).dateOfBirth).toBeNull();
  });
});
