// Gym workouts from a watch through Google Health Connect (ROADMAP Stage 5 job 40d), against REAL Postgres.
// DATABASE_URL-gated. The phone sends each gym workout it read (POST /v1/training/app-workouts); it shows on Today
// (GET /v1/training/app-workouts), in Progress's Calendar (GET /v1/training/days, /v1/training/days/:day) and on its own
// page, keeps the streak alive and earns no XP of its own (Kd, 2026-12-04).
// The first block is the job's worst thing: one workout shown twice (two apps' copies, KWAZO's own and the watch's, a run
// and the watch's). Then XP and the streak, a delete that holds, a stranger, and what is refused.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import postgres from "postgres";
import {
  appWorkoutSchema,
  appWorkoutsListSchema,
  historyDayOutSchema,
  historyRangeOutSchema,
  saveAppWorkoutResponseSchema,
  type AppWorkoutStatus,
  type SaveAppWorkoutRequest,
} from "@app/shared";
import { buildApp } from "../src/app.js";
import { givePro, removePlans } from "./givePro.js";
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
  JWT_SECRET: "app-workouts-test-secret-0123456789abcdef", // dummy test value, gitleaks:allow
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
const nextIp = () => `10.48.${String(Math.floor(ipCounter / 250))}.${String((ipCounter++ % 250) + 1)}`;
const cookieMap = (res: { cookies: { name: string; value: string }[] }) => Object.fromEntries(res.cookies.map((c) => [c.name, c.value]));

const MIN = 60_000;
const HOUR = 60 * MIN;
/** Real Android package names (Google Play), as Health Connect names the app that wrote a session. */
const GARMIN = { id: "com.garmin.android.apps.connectmobile", name: "Garmin Connect" };
const STRAVA = { id: "com.strava", name: "Strava" };
const SAMSUNG = { id: "com.sec.android.app.shealth", name: "Samsung Health" };

/** Yesterday at 10:00 UTC, so a workout's day is the same in every test whatever the hour it runs. */
const yesterday10 = (): number => {
  const d0 = new Date(Date.now() - 24 * HOUR);
  return Date.UTC(d0.getUTCFullYear(), d0.getUTCMonth(), d0.getUTCDate(), 10);
};
const dayOf = (ms: number): string => new Date(ms).toISOString().slice(0, 10);
/** Three hours ago, but never before this week began (Monday, 00:00 UTC): a test that reads "this week" saved its workout
 *  in the last one in the first three hours of every Monday (`master` red on Monday 2026-12-14 at 02:40 UTC). */
const thisWeekHoursAgo = (): number => {
  const now = new Date();
  const monday = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - ((now.getUTCDay() + 6) % 7));
  return Math.max(now.getTime() - 3 * HOUR, monday + MIN);
};

/** A gym workout from an app: Strength training by default, `lengthMs` long from `startMs`. */
const workout = (startMs: number, lengthMs: number, more: Partial<SaveAppWorkoutRequest> = {}): SaveAppWorkoutRequest => ({
  workoutId: randomUUID(),
  kind: 70,
  name: "Strength training",
  startedAt: new Date(startMs).toISOString(),
  elapsedMs: lengthMs,
  pauses: [],
  heart: [],
  kcal: null,
  timeZone: "UTC",
  app: GARMIN,
  ...more,
});

d("gym workouts from a watch (real Postgres)", { timeout: 60_000 }, () => {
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
  const inject = (opts: { method: "GET" | "POST" | "PUT" | "DELETE"; url: string; body?: unknown; cookies?: Cookies; key?: string; on?: "one" | "other" }) =>
    api(opts.on).inject({
      method: opts.method,
      url: opts.url,
      remoteAddress: nextIp(),
      headers: { ...(opts.body !== undefined ? { "content-type": "application/json" } : {}), ...(opts.key === undefined ? {} : { "idempotency-key": opts.key }) },
      cookies: opts.cookies ?? {},
      ...(opts.body !== undefined ? { payload: JSON.stringify(opts.body) } : {}),
    });
  const post = (cookies: Cookies, body: SaveAppWorkoutRequest, on: "one" | "other" = "one", key: string = body.workoutId) =>
    inject({ method: "POST", url: "/v1/training/app-workouts", body, cookies, key, on });
  /** Sends one workout, and what became of it. */
  const send = async (cookies: Cookies, body: SaveAppWorkoutRequest, on: "one" | "other" = "one"): Promise<AppWorkoutStatus> => {
    const res = await post(cookies, body, on);
    expect([200, 201], res.body).toContain(res.statusCode);
    const answer = saveAppWorkoutResponseSchema.parse(JSON.parse(res.body));
    expect(res.statusCode === 201).toBe(answer.status === "added");
    return answer.status;
  };
  /** Today's list, as Recent Activity reads it. */
  const today = async (cookies: Cookies, limit = 20) => {
    const res = await inject({ method: "GET", url: `/v1/training/app-workouts?limit=${String(limit)}`, cookies });
    expect(res.statusCode, res.body).toBe(200);
    return appWorkoutsListSchema.parse(JSON.parse(res.body)).items;
  };
  /** The Calendar's count for one day, and that day's lists. */
  const calendar = async (cookies: Cookies, day: string) => {
    const days = await inject({ method: "GET", url: `/v1/training/days?from=${day}&to=${day}`, cookies });
    expect(days.statusCode, days.body).toBe(200);
    const list = await inject({ method: "GET", url: `/v1/training/days/${day}`, cookies });
    expect(list.statusCode, list.body).toBe(200);
    const page = historyDayOutSchema.parse(JSON.parse(list.body));
    return {
      count: historyRangeOutSchema.parse(JSON.parse(days.body)).days.find((x) => x.day === day)?.workouts ?? 0,
      own: page.workouts.map((w) => w.workoutId),
      fromApps: page.appWorkouts.map((w) => w.id),
    };
  };
  const pageOf = (cookies: Cookies, id: string) => inject({ method: "GET", url: `/v1/training/app-workouts/${id}`, cookies });

  let made = 0;
  const makeUser = async (): Promise<{ cookies: Cookies; id: string }> => {
    const email = `appworkouts-${String(made++)}@example.com`;
    expect((await inject({ method: "POST", url: "/v1/auth/register", body: { email, password: PASSWORD, displayName: "Watch Fixture" } })).statusCode).toBe(201);
    const login = await inject({ method: "POST", url: "/v1/auth/login", body: { email, password: PASSWORD } });
    expect(login.statusCode).toBe(200);
    const id = (await sql<{ id: string }[]>`SELECT id FROM users WHERE email = ${email}`)[0]?.id;
    if (id === undefined) throw new Error(`no fixture ${email}`);
    return { cookies: cookieMap(login), id };
  };
  /** A workout recorded in KWAZO, as its sync keeps it. */
  const kwazoWorkout = async (userId: string, startMs: number, lengthMs: number): Promise<string> => {
    const id = randomUUID();
    await sql`INSERT INTO workouts (id, user_id, started_at, ended_at, duration_ms, platform, engine_version, time_zone)
              VALUES (${id}, ${userId}, ${new Date(startMs)}, ${new Date(startMs + lengthMs)}, ${lengthMs}, 'android', 'test', 'UTC')`;
    return id;
  };
  /** A run recorded in KWAZO, as its save keeps it: `movingMs` of its `lengthMs` moving (the rest paused), `distanceM`. */
  const kwazoRun = async (userId: string, startMs: number, lengthMs: number, more: { movingMs?: number; distanceM?: number } = {}): Promise<string> => {
    const id = randomUUID();
    await sql`INSERT INTO runs (id, user_id, started_at, duration_s, elapsed_s, distance_m, run_calc_version, time_zone)
              VALUES (${id}, ${userId}, ${new Date(startMs)}, ${(more.movingMs ?? lengthMs) / 1000}, ${lengthMs / 1000}, ${more.distanceM ?? 5000}, 1, 'UTC')`;
    return id;
  };
  /** How many of the day's new workouts the person has used (the limit's own count). */
  const dayUsed = async (userId: string): Promise<number> => Number((await redis.get(`rl:app_workout_day:id:${userId}`)) ?? 0);
  const xpOf = async (userId: string): Promise<number> => (await sql<{ total_xp: number }[]>`SELECT total_xp FROM user_xp WHERE user_id = ${userId}`)[0]?.total_xp ?? 0;
  const streakOf = async (userId: string): Promise<number> => (await sql<{ current: number }[]>`SELECT current FROM streaks WHERE user_id = ${userId}`)[0]?.current ?? 0;
  const keptOf = async (userId: string) => (await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM app_workouts WHERE user_id = ${userId}`)[0]?.n ?? 0;

  const mine = sql`SELECT id FROM users WHERE email LIKE 'appworkouts-%@example.com'`;
  const clear = async () => {
    await sql`DELETE FROM app_workouts WHERE user_id IN (${mine})`;
    await sql`DELETE FROM app_workout_removed_ids WHERE user_id IN (${mine})`;
    await sql`DELETE FROM workouts WHERE user_id IN (${mine})`;
    await sql`DELETE FROM runs WHERE user_id IN (${mine})`;
    await sql`DELETE FROM run_removed_ids WHERE user_id IN (${mine})`;
    await sql`DELETE FROM user_achievements WHERE user_id IN (${mine})`;
    await sql`DELETE FROM user_xp WHERE user_id IN (${mine})`;
    await sql`DELETE FROM streaks WHERE user_id IN (${mine})`;
    await sql`DELETE FROM subscriptions WHERE owner_type = 'user' AND owner_id IN (SELECT id FROM users WHERE email LIKE 'appworkouts-%@example.com')`;
    await removePlans(sql, "appworkouts-%@example.com");
    await sql`DELETE FROM users WHERE email LIKE 'appworkouts-%@example.com'`;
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

  describe("the worst thing: one workout shown twice", () => {
    it("Garmin Connect's and Strava's copies of one gym session are kept once: Today, the Calendar and its count say one", async () => {
      const asha = await makeUser();
      const start = yesterday10();
      const garmin = workout(start, 50 * MIN);
      expect(await send(asha.cookies, garmin)).toBe("added");
      // Strava copies it from Garmin a moment off, and a minute shorter.
      expect(await send(asha.cookies, workout(start + 20_000, 49 * MIN, { app: STRAVA }))).toBe("same");
      expect((await today(asha.cookies)).map((w) => w.id)).toEqual([garmin.workoutId]);
      expect(await calendar(asha.cookies, dayOf(start))).toEqual({ count: 1, own: [], fromApps: [garmin.workoutId] });
      expect(await keptOf(asha.id)).toBe(1);
    });

    it("a zone sent by an old name is kept by the name every database knows, and the workout reads back (item 42)", async () => {
      const asha = await makeUser();
      const one = workout(yesterday10(), 45 * MIN, { timeZone: "Asia/Calcutta" });
      expect(await send(asha.cookies, one)).toBe("added");
      expect((await sql<{ time_zone: string | null }[]>`SELECT time_zone FROM app_workouts WHERE id = ${one.workoutId}`)[0]?.time_zone).toBe("Asia/Kolkata");
      expect(await calendar(asha.cookies, dayOf(yesterday10()))).toMatchObject({ count: 1, fromApps: [one.workoutId] });
    });

    it("the same workout sent again is answered 'had' and kept once", async () => {
      const asha = await makeUser();
      const one = workout(yesterday10(), 45 * MIN);
      expect(await send(asha.cookies, one)).toBe("added");
      expect(await send(asha.cookies, one)).toBe("had");
      expect(await keptOf(asha.id)).toBe(1);
    });

    it("a workout recorded in KWAZO, and the watch's copy of it: the copy is 'same', and the Calendar shows KWAZO's alone", async () => {
      const asha = await makeUser();
      const start = yesterday10();
      const own = await kwazoWorkout(asha.id, start, 55 * MIN);
      expect(await send(asha.cookies, workout(start - 2 * MIN, 60 * MIN))).toBe("same");
      expect(await today(asha.cookies)).toEqual([]);
      expect(await calendar(asha.cookies, dayOf(start))).toEqual({ count: 1, own: [own], fromApps: [] });
    });

    it("the watch's copy kept first gives way to the KWAZO workout saved after it: gone from Today, the Calendar and its page", async () => {
      const asha = await makeUser();
      const start = yesterday10();
      const copy = workout(start, 60 * MIN);
      expect(await send(asha.cookies, copy)).toBe("added");
      const own = await kwazoWorkout(asha.id, start + 3 * MIN, 50 * MIN);
      expect(await today(asha.cookies)).toEqual([]);
      expect(await calendar(asha.cookies, dayOf(start))).toEqual({ count: 1, own: [own], fromApps: [] });
      expect((await pageOf(asha.cookies, copy.workoutId)).statusCode).toBe(404);
    });

    it("a run and the watch's plain Workout over the same time are one: kept as the run, before or after", async () => {
      const asha = await makeUser();
      const start = yesterday10();
      await kwazoRun(asha.id, start, 40 * MIN);
      expect(await send(asha.cookies, workout(start, 41 * MIN, { kind: 0, name: "Workout" }))).toBe("same");
      const later = start + 4 * HOUR;
      const kept = workout(later, 30 * MIN, { kind: 0, name: "Workout" });
      expect(await send(asha.cookies, kept)).toBe("added");
      await kwazoRun(asha.id, later + MIN, 30 * MIN);
      expect(await today(asha.cookies)).toEqual([]);
      expect((await calendar(asha.cookies, dayOf(start))).fromApps).toEqual([]);
    });

    it("ten minutes of stretching inside an hour's KWAZO workout are two workouts, as a short run inside a long one is", async () => {
      const asha = await makeUser();
      const start = yesterday10();
      const own = await kwazoWorkout(asha.id, start, 60 * MIN);
      const stretch = workout(start + 45 * MIN, 10 * MIN, { kind: 71, name: "Stretching" });
      expect(await send(asha.cookies, stretch)).toBe("added");
      expect(await calendar(asha.cookies, dayOf(start))).toEqual({ count: 2, own: [own], fromApps: [stretch.workoutId] });
    });

    // Round one's test note 2: a race the two requests may not meet in, so eight pairs, each at its own hour.
    it("two apps' copies sent at the same instant to two servers, eight times: one of each is kept", async () => {
      const asha = await makeUser();
      for (let i = 0; i < 8; i++) {
        const start = yesterday10() - i * 2 * HOUR;
        const answers = await Promise.all([
          send(asha.cookies, workout(start, 50 * MIN), "one"),
          send(asha.cookies, workout(start + 10_000, 50 * MIN, { app: SAMSUNG }), "other"),
        ]);
        expect([...answers].sort()).toEqual(["added", "same"]);
      }
      expect(await keptOf(asha.id)).toBe(8);
      expect((await today(asha.cookies)).length).toBe(8);
    });

    // Round one's test note 1: the 12-hour bound that lets the person's index answer is reached.
    it("a 3-hour KWAZO workout begun 90 minutes before a 3-hour watch workout is the same workout", async () => {
      const asha = await makeUser();
      const start = yesterday10();
      await kwazoWorkout(asha.id, start - 90 * MIN, 3 * HOUR);
      expect(await send(asha.cookies, workout(start, 3 * HOUR))).toBe("same");
    });

    // Round one's test note 3: a run's length is its longer time (paused runs keep their pauses).
    it("a run paused for most of an hour is the same hour as the watch's workout over it", async () => {
      const asha = await makeUser();
      const start = yesterday10();
      await kwazoRun(asha.id, start, HOUR, { movingMs: 20 * MIN });
      expect(await send(asha.cookies, workout(start, HOUR, { kind: 0, name: "Workout" }))).toBe("same");
    });

    // Round one, L1: a run that counts nowhere (under 200 m) never takes a gym workout's place, or the day is lost.
    it("a run of 50 m over the hour does not take the watch's hour of strength training away", async () => {
      const asha = await makeUser();
      const start = Date.now() - 3 * HOUR;
      await kwazoRun(asha.id, start, 45 * MIN, { distanceM: 50 });
      const gym = workout(start, HOUR);
      expect(await send(asha.cookies, gym)).toBe("added");
      expect((await today(asha.cookies)).map((w) => w.id)).toEqual([gym.workoutId]);
      expect(await streakOf(asha.id)).toBe(1);
    });
  });

  describe("XP and the streak: the streak yes, no XP (Kd, 2026-12-04)", () => {
    it("a watch gym workout keeps the streak alive and earns no XP; a KWAZO workout's XP is its own", async () => {
      const asha = await makeUser();
      const start = Date.now() - 3 * HOUR;
      expect(await send(asha.cookies, workout(start, HOUR))).toBe("added");
      expect(await streakOf(asha.id)).toBe(1);
      expect(await xpOf(asha.id)).toBe(0);
      // Beside a KWAZO workout, the watch's adds nothing to its XP: deleted again, the XP worked out without it is the same.
      const ravi = await makeUser();
      await kwazoWorkout(ravi.id, start - 6 * HOUR, HOUR);
      const watch = workout(start, HOUR);
      expect(await send(ravi.cookies, watch)).toBe("added");
      const withWatch = await xpOf(ravi.id);
      expect((await inject({ method: "DELETE", url: `/v1/training/app-workouts/${watch.workoutId}`, cookies: ravi.cookies })).statusCode).toBe(204);
      expect(withWatch).toBeGreaterThan(0);
      expect(await xpOf(ravi.id)).toBe(withWatch);
    });

    // XP pays a bonus for each day trained the day after another (`countStreakContinuationDays`): a watch workout the day
    // after a KWAZO workout makes a two-day streak and pays no bonus.
    it("a watch workout the day after a KWAZO workout makes a two-day streak, and the day-after XP bonus is not paid for it", async () => {
      const asha = await makeUser();
      await kwazoWorkout(asha.id, yesterday10() - 24 * HOUR, HOUR);
      const watch = workout(yesterday10(), HOUR);
      expect(await send(asha.cookies, watch)).toBe("added");
      expect(await streakOf(asha.id)).toBe(2);
      const withWatch = await xpOf(asha.id);
      expect((await inject({ method: "DELETE", url: `/v1/training/app-workouts/${watch.workoutId}`, cookies: asha.cookies })).statusCode).toBe(204);
      expect(await streakOf(asha.id)).toBe(1);
      expect(await xpOf(asha.id)).toBe(withWatch);
    });

    it("deleting the day's only workout takes the day out of the streak", async () => {
      const asha = await makeUser();
      const one = workout(Date.now() - 3 * HOUR, HOUR);
      expect(await send(asha.cookies, one)).toBe("added");
      expect(await streakOf(asha.id)).toBe(1);
      expect((await inject({ method: "DELETE", url: `/v1/training/app-workouts/${one.workoutId}`, cookies: asha.cookies })).statusCode).toBe(204);
      expect(await streakOf(asha.id)).toBe(0);
    });
  });

  describe("every place workouts are counted shows it; what pays XP does not (Kd, 2026-12-04)", () => {
    it("Today's totals and week, Progress's Trends and a training-days goal count it; this week's challenges, which pay XP, do not", async () => {
      const asha = await makeUser();
      // Progress's Predictions are KWAZO Pro's (21e-iii).
      await givePro(sql, asha.id);
      const start = thisWeekHoursAgo();
      expect(await send(asha.cookies, workout(start, 50 * MIN, { kcal: 310, pauses: [[20 * MIN, 30 * MIN]] }))).toBe("added");
      const overview = JSON.parse((await inject({ method: "GET", url: "/v1/progress/overview?period=all", cookies: asha.cookies })).body) as Record<string, unknown>;
      expect([overview["totalWorkouts"], overview["totalKcal"], overview["totalDurationMs"], overview["avgFormScore"]]).toEqual([1, 310, 40 * MIN, null]);
      const trend = JSON.parse((await inject({ method: "GET", url: "/v1/progress/trend?period=7d", cookies: asha.cookies })).body) as { points: { date: string; workouts: number; kcal: number }[] };
      expect(trend.points.map((p) => [p.date, p.workouts, p.kcal])).toEqual([[dayOf(start), 1, 310]]);
      const goal = await inject({ method: "PUT", url: `/v1/goals/${randomUUID()}`, cookies: asha.cookies, body: { kind: "training_days", period: "week", target: 3, exerciseId: null } });
      expect(goal.statusCode, goal.body).toBeLessThan(300);
      const goals = JSON.parse((await inject({ method: "GET", url: "/v1/goals", cookies: asha.cookies })).body) as { goals: { kind: string; current: number | null }[] };
      expect(goals.goals.find((g) => g.kind === "training_days")?.current).toBe(1);
      // Progress's Predictions read the same workouts: one, with no form score.
      const predictions = JSON.parse((await inject({ method: "GET", url: "/v1/progress/predictions", cookies: asha.cookies })).body) as { workouts: number };
      expect(predictions.workouts).toBe(1);
      const challenges = JSON.parse((await inject({ method: "GET", url: "/v1/gamification/challenges", cookies: asha.cookies })).body) as { challenges: { current: number }[]; xpThisWeek: number };
      expect(challenges.challenges.map((c) => c.current)).toEqual(challenges.challenges.map(() => 0));
      expect(challenges.xpThisWeek).toBe(0);
    });

    it("a copy that gives way to KWAZO's own is counted once: Today's totals say one workout", async () => {
      const asha = await makeUser();
      const start = Date.now() - 3 * HOUR;
      expect(await send(asha.cookies, workout(start, HOUR, { kcal: 400 }))).toBe("added");
      await kwazoWorkout(asha.id, start + MIN, 55 * MIN);
      const overview = JSON.parse((await inject({ method: "GET", url: "/v1/progress/overview?period=all", cookies: asha.cookies })).body) as Record<string, unknown>;
      expect(overview["totalWorkouts"]).toBe(1);
      expect(overview["totalKcal"]).toBe(0);
    });
  });

  describe("deleted stays deleted", () => {
    it("deleted: the same id is 'removed', so is another app's copy of it, and a different workout that day is added", async () => {
      const asha = await makeUser();
      const start = yesterday10();
      const one = workout(start, 50 * MIN);
      expect(await send(asha.cookies, one)).toBe("added");
      expect((await inject({ method: "DELETE", url: `/v1/training/app-workouts/${one.workoutId}`, cookies: asha.cookies })).statusCode).toBe(204);
      // A second Delete is answered as the first.
      expect((await inject({ method: "DELETE", url: `/v1/training/app-workouts/${one.workoutId}`, cookies: asha.cookies })).statusCode).toBe(204);
      expect(await send(asha.cookies, one)).toBe("removed");
      expect(await send(asha.cookies, workout(start + 30_000, 50 * MIN, { app: STRAVA }))).toBe("removed");
      const evening = workout(start + 8 * HOUR, 40 * MIN, { kind: 83, name: "Yoga" });
      expect(await send(asha.cookies, evening)).toBe("added");
      expect((await today(asha.cookies)).map((w) => w.id)).toEqual([evening.workoutId]);
    });
  });

  // The two extra passes over watch data (40f, H1's other half): Garmin's run, and Strava's plain "Workout" of the same hour.
  describe("a run deleted takes its plain Workout copy with it, whichever came first", () => {
    const strava = (start: number) => workout(start, 40 * MIN, { kind: 0, name: "Workout", app: STRAVA });
    const deleteRun = (cookies: Cookies, id: string) => inject({ method: "DELETE", url: `/v1/geo/runs/${id}`, cookies });

    it("the plain Workout first: hidden by the run, and never on Today once the run is deleted; the streak is empty", async () => {
      const asha = await makeUser();
      const start = yesterday10();
      expect(await send(asha.cookies, strava(start))).toBe("added");
      const run = await kwazoRun(asha.id, start, 40 * MIN);
      expect((await deleteRun(asha.cookies, run)).statusCode).toBe(204);
      expect(await today(asha.cookies)).toEqual([]);
      expect(await streakOf(asha.id)).toBe(0);
    });

    it("the plain Workout after the run was deleted: 'removed'", async () => {
      const asha = await makeUser();
      const start = yesterday10();
      const run = await kwazoRun(asha.id, start, 40 * MIN);
      await deleteRun(asha.cookies, run);
      expect(await send(asha.cookies, strava(start))).toBe("removed");
      expect(await keptOf(asha.id)).toBe(0);
    });

    it("an hour of Strength training the run had hidden shows again: the person never deleted it", async () => {
      const asha = await makeUser();
      const start = yesterday10();
      const strength = workout(start, 40 * MIN);
      expect(await send(asha.cookies, strength)).toBe("added");
      const run = await kwazoRun(asha.id, start, 40 * MIN);
      expect(await today(asha.cookies)).toEqual([]);
      await deleteRun(asha.cookies, run);
      expect((await today(asha.cookies)).map((w) => w.id)).toEqual([strength.workoutId]);
    });

    it("a deleted run that went nowhere takes no plain Workout with it", async () => {
      const asha = await makeUser();
      const start = yesterday10();
      const plain = strava(start);
      expect(await send(asha.cookies, plain)).toBe("added");
      const run = await kwazoRun(asha.id, start, 40 * MIN, { distanceM: 58 });
      await deleteRun(asha.cookies, run);
      expect((await today(asha.cookies)).map((w) => w.id)).toEqual([plain.workoutId]);
    });
  });

  describe("a stranger", () => {
    it("Ravi cannot read, delete or take Asha's workout: the same 404 as none, nothing of hers said, nothing of hers changed", async () => {
      const asha = await makeUser();
      const ravi = await makeUser();
      const hers = workout(yesterday10(), 50 * MIN, { name: "Asha's leg day" });
      expect(await send(asha.cookies, hers)).toBe("added");
      const read = await pageOf(ravi.cookies, hers.workoutId);
      const none = await pageOf(ravi.cookies, randomUUID());
      expect(read.statusCode).toBe(404);
      expect(none.statusCode).toBe(404);
      const messageOf = (body: string) => (JSON.parse(body) as { message: string }).message;
      expect(messageOf(read.body)).toBe(messageOf(none.body));
      expect((await inject({ method: "DELETE", url: `/v1/training/app-workouts/${hers.workoutId}`, cookies: ravi.cookies })).statusCode).toBe(404);
      const taken = await post(ravi.cookies, { ...hers, name: "Ravi's", startedAt: new Date(yesterday10() + 5 * HOUR).toISOString() });
      expect(taken.statusCode).toBe(404);
      expect(taken.body).not.toContain("leg day");
      expect(await today(ravi.cookies)).toEqual([]);
      expect((await calendar(ravi.cookies, dayOf(yesterday10()))).count).toBe(0);
      expect((await today(asha.cookies)).map((w) => [w.id, w.name])).toEqual([[hers.workoutId, "Asha's leg day"]]);
    });

    it("an id Asha deleted is refused for Ravi as her live one was, and keeps nothing for him", async () => {
      const asha = await makeUser();
      const ravi = await makeUser();
      const hers = workout(yesterday10(), 50 * MIN);
      expect(await send(asha.cookies, hers)).toBe("added");
      expect((await inject({ method: "DELETE", url: `/v1/training/app-workouts/${hers.workoutId}`, cookies: asha.cookies })).statusCode).toBe(204);
      expect((await post(ravi.cookies, hers)).statusCode).toBe(404);
      expect(await keptOf(ravi.id)).toBe(0);
    });

    it("signed out: every route is refused", async () => {
      const one = workout(yesterday10(), 50 * MIN);
      expect((await post({}, one)).statusCode).toBe(401);
      expect((await inject({ method: "GET", url: "/v1/training/app-workouts" })).statusCode).toBe(401);
      expect((await pageOf({}, one.workoutId)).statusCode).toBe(401);
      expect((await inject({ method: "DELETE", url: `/v1/training/app-workouts/${one.workoutId}` })).statusCode).toBe(401);
    });
  });

  describe("what is refused, and what is worked out", () => {
    // Health Connect's own numbers (connect-client 1.1.0): running 56, walking 79, pool swimming 74, biking outside 8,
    // tennis 76, and a number it has not named. Walks, rides, swims and sports wait for a later job (Kd, 2026-12-04).
    it.each([56, 79, 74, 8, 76, 999, -1])("kind %i is not a gym workout: 400, nothing kept", async (kind) => {
      const asha = await makeUser();
      const res = await post(asha.cookies, workout(yesterday10(), 30 * MIN, { kind }));
      expect(res.statusCode, res.body).toBe(400);
      expect(await keptOf(asha.id)).toBe(0);
    });

    it("every gym kind is kept, each named as its screens name it", async () => {
      const asha = await makeUser();
      // Weeks back: KWAZO Pro reads every day of them (21e-iv-a; the free plan's 7 in historyLimit.routes.test.ts).
      await givePro(sql, asha.id);
      const kinds: [number, string][] = [
        [0, "Workout"], [9, "Indoor cycling"], [10, "Boot camp"], [13, "Calisthenics"], [25, "Elliptical"], [26, "Exercise class"], [36, "HIIT"],
        [48, "Pilates"], [54, "Rowing machine"], [69, "Stair climber"], [70, "Strength training"], [71, "Stretching"], [81, "Weightlifting"], [83, "Yoga"],
      ];
      const base = Date.now() - 20 * 24 * HOUR;
      for (const [i, [kind]] of kinds.entries()) expect(await send(asha.cookies, workout(base + i * 2 * HOUR, 30 * MIN, { kind, name: "Gym" }))).toBe("added");
      const kept = (await today(asha.cookies)).map((w) => [w.kind, w.kindName]);
      expect(kept.sort((a, b) => Number(a[0]) - Number(b[0]))).toEqual(kinds);
    });

    // 41f-i: an iPhone sends the apps' own bundle ids, as Apple's App Store listed them on 2026-12-13, and Apple's own watch
    // as "com.apple.health" (packages/shared/src/appleHealth.ts): each is kept, named as it was sent.
    it("gym workouts from iPhone apps are kept, each with its app's name", async () => {
      const asha = await makeUser();
      // Weeks back: KWAZO Pro reads every day of them (21e-iv-a; the free plan's 7 in historyLimit.routes.test.ts).
      await givePro(sql, asha.id);
      const apps: [string, string][] = [
        ["com.apple.health", "Apple Watch"],
        ["com.sports-tracker.suunto.iphone", "Suunto"],
        ["HM.wristband", "Zepp Life"],
      ];
      const base = Date.now() - 18 * 24 * HOUR;
      for (const [i, [id, name]] of apps.entries()) expect(await send(asha.cookies, workout(base + i * 3 * HOUR, 40 * MIN, { app: { id, name } }))).toBe("added");
      const kept = await today(asha.cookies);
      expect(kept.map((w) => w.fromApp).sort()).toEqual(apps.map(([, name]) => name).sort());
    });

    it.each(["not a package", "com.strava/../x", "a.b;DROP"])("an app id %j is refused: 400, nothing kept", async (id) => {
      const asha = await makeUser();
      const res = await post(asha.cookies, workout(yesterday10(), 30 * MIN, { app: { id, name: "Strava" } }));
      expect(res.statusCode, res.body).toBe(400);
      expect(await keptOf(asha.id)).toBe(0);
    });

    // Round one, L4: the key is read as the body's id is, in lower case.
    it("an Idempotency-Key in capitals is the workout's own", async () => {
      const asha = await makeUser();
      const one = workout(yesterday10(), 30 * MIN);
      const res = await post(asha.cookies, one, "one", one.workoutId.toUpperCase());
      expect(res.statusCode, res.body).toBe(201);
    });

    // Round one, L2: the day's 100 counts the workouts kept, never a copy, a deleted one, or one refused.
    it("the day's limit counts only what was kept", async () => {
      const asha = await makeUser();
      const start = yesterday10();
      expect(await send(asha.cookies, workout(start, 50 * MIN))).toBe("added");
      expect(await send(asha.cookies, workout(start + 20_000, 49 * MIN, { app: STRAVA }))).toBe("same");
      expect(await send(asha.cookies, workout(start + 30_000, 49 * MIN, { app: SAMSUNG }))).toBe("same");
      expect((await post(asha.cookies, workout(Date.now() + 25 * HOUR, HOUR))).statusCode).toBe(422);
      expect(await dayUsed(asha.id)).toBe(1);
    });

    it("a body of names no workout has is refused before it is read; the biggest real one is kept (40f, security H1)", async () => {
      const asha = await makeUser();
      const names = `{${Array.from({ length: 18_000 }, (_, i) => `"k${String(i)}":1`).join(",")}}`;
      expect(names.length).toBeLessThan(256 * 1024);
      const res = await api().inject({ method: "POST", url: "/v1/training/app-workouts", remoteAddress: nextIp(), headers: { "content-type": "application/json" }, cookies: asha.cookies, payload: names });
      expect(res.statusCode, res.body).toBe(413);
      const start = yesterday10();
      const heart = Array.from({ length: 6000 }, (_, i): [number, number] => [21_000_000 + i, 150]);
      const pauses = Array.from({ length: 500 }, (_, i): [number, number] => [20_000_000 + i * 1000, 20_000_500 + i * 1000]);
      expect(await send(asha.cookies, workout(start, 6 * HOUR, { heart, pauses }))).toBe("added");
    });

    it("an Idempotency-Key that is not the workout's: 400", async () => {
      const asha = await makeUser();
      const res = await post(asha.cookies, workout(yesterday10(), 30 * MIN), "one", randomUUID());
      expect(res.statusCode).toBe(400);
      expect(await keptOf(asha.id)).toBe(0);
    });

    it("under a minute or over six hours: 400; one beginning more than a day from now: 422; nothing kept", async () => {
      const asha = await makeUser();
      expect((await post(asha.cookies, workout(yesterday10(), 59_000))).statusCode).toBe(400);
      expect((await post(asha.cookies, workout(yesterday10(), 6 * HOUR + 1000))).statusCode).toBe(400);
      expect((await post(asha.cookies, workout(Date.now() + 25 * HOUR, HOUR))).statusCode).toBe(422);
      expect(await keptOf(asha.id)).toBe(0);
    });

    it("the heart rate's average and highest are worked out from the readings, pauses left out; calories nobody could burn are not kept", async () => {
      const asha = await makeUser();
      // 50 minutes, paused from minute 20 to minute 30 (a reading of 190 there is left out): 120 for 20 minutes, then 150.
      const heart: [number, number][] = [];
      for (let s = 0; s < 50 * 60; s += 5) heart.push([s * 1000, s < 20 * 60 ? 120 : s < 30 * 60 ? 190 : 150]);
      const one = workout(yesterday10(), 50 * MIN, { heart, pauses: [[20 * MIN, 30 * MIN]], kcal: 310 });
      expect(await send(asha.cookies, one)).toBe("added");
      const page = appWorkoutSchema.parse(JSON.parse((await pageOf(asha.cookies, one.workoutId)).body));
      expect([page.movingS, page.heartAvg, page.heartMax, page.kcal, page.fromApp]).toEqual([40 * 60, 135, 150, 310, "Garmin Connect"]);
      // 2,000 kcal in 30 minutes is more than 30 a minute: the workout is kept, with no calories.
      const wild = workout(yesterday10() + 3 * HOUR, 30 * MIN, { kcal: 2000 });
      expect(await send(asha.cookies, wild)).toBe("added");
      expect(appWorkoutSchema.parse(JSON.parse((await pageOf(asha.cookies, wild.workoutId)).body)).kcal).toBeNull();
    });
  });
});
