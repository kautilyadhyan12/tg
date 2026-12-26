// A person's workout history and records for each exercise (job 61b): the four reads of
// `training/routes.ts` against REAL Postgres. DATABASE_URL-gated. The first block is the job's worst
// thing: one member reading another's workouts, or told "New record" against somebody else's past.
//
// The dates are worked out from today, because a free plan reads back 7 days of the real clock (90 before 21e-iv-a). The
// people are on KWAZO Pro, which reads every day, but where a test says the free plan.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import postgres from "postgres";
import {
  exerciseFormSchema,
  exerciseRecordsSchema,
  historyDayOutSchema,
  historyMonthOutSchema,
  historyRangeOutSchema,
  workoutPageSchema,
  historyWorkoutSchema,
  type SavedSet,
} from "@app/shared";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { seed } from "../src/db/seed.js";
import type { EmailSender } from "../src/modules/auth/email.js";
import { exerciseRecords, namedWorkouts, newRecordsIn, recentBests, unitAndDone, type SetFact } from "../src/modules/training/records.js";
import { givePro } from "./givePro.js";

const url = process.env["DATABASE_URL"];
const d = describe.skipIf(url === undefined || url === "");

const PASSWORD = "a-Perfectly-fine-pw-1"; // dummy fixture, gitleaks:allow
const baseEnv = {
  NODE_ENV: "test",
  DATABASE_URL: url ?? "",
  WEB_ORIGIN: "http://localhost:5173",
  JWT_SECRET: "history-test-secret-0123456789ab-32", // dummy test value, gitleaks:allow
  LOG_LEVEL: "error",
};

type App = Awaited<ReturnType<typeof buildApp>>;
interface Person {
  cookies: Record<string, string>;
  id: string;
}

const silentAuthSender = (): EmailSender => ({
  sendVerificationEmail: () => Promise.resolve(),
  sendPasswordResetEmail: () => Promise.resolve(),
  sendSignInCodeEmail: () => Promise.resolve(),
});

let ipCounter = 0;
const nextIp = () => `10.62.${String(Math.floor(ipCounter / 250))}.${String((ipCounter++ % 250) + 1)}`;
const cookieMap = (res: { cookies: { name: string; value: string }[] }) => Object.fromEntries(res.cookies.map((c) => [c.name, c.value]));

const DAY_MS = 86_400_000;
/** Midnight UTC, `n` days before today. */
const daysAgo = (n: number) => new Date(Math.floor(Date.now() / DAY_MS) * DAY_MS - n * DAY_MS);
/** The calendar day of an instant in a zone, "YYYY-MM-DD". */
const dayIn = (instant: Date, timeZone: string) => new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(instant);

const set = (over: Partial<SavedSet> = {}): SavedSet => ({
  exercise: "squat",
  position: 0,
  measuredIn: "reps",
  target: 5,
  done: 5,
  weightGrams: 100_000,
  restSeconds: 60,
  durationMs: 30_000,
  counted: "hand",
  ...over,
});

/** A squat set the camera scored, with its reps' numbers for the form report (65i-b), or without them, as a phone from before
 *  it sends one; "before the way back", as a phone from before 65k does. */
const scored = (repScores: number[], over: Partial<SavedSet> = {}, numbers: boolean | "before the way back" = true): SavedSet => {
  const all = (v: number) => repScores.map(() => v);
  return set({
    done: repScores.length,
    weightGrams: null,
    counted: "camera",
    camera: {
      done: repScores.length,
      left: null,
      engineVersion: numbers === true ? "2.3.0" : "2.2.0",
      summary: {
        definitionVersion: 8, repScores, faultCounts: {}, watchedMs: 28_000, tempoMsAvg: 2_100, romStats: { depth: 0.42 }, view: "side",
        ...(numbers !== false ? { quality: { range: repScores, tempo: all(100), stability: all(100), technique: null, depth: all(98), ...(numbers === true ? { back: all(100) } : {}), at: repScores.map((_, k) => 1_000 + k * 3_000), outMs: all(1_200), backMs: all(900), steadyRule: null, short: {} } } : {}),
      },
    },
    ...over,
  });
};

const workout = (startedAt: Date, sets: SavedSet[], over: Record<string, unknown> = {}) => ({
  workoutId: randomUUID(),
  name: "Leg day",
  startedAt: startedAt.toISOString(),
  endedAt: new Date(startedAt.getTime() + 30 * 60_000).toISOString(),
  timeZone: "Asia/Kolkata",
  startedFrom: "none",
  effort: 3,
  heart: [],
  platform: "android",
  appVersion: "1.0.0",
  sets,
  ...over,
});

d("history and records for each exercise (real Postgres)", () => {
  const sql = postgres(url ?? "", { prepare: false, max: 5 });
  let app: App | undefined;
  const api = (): App => {
    if (app === undefined) throw new Error("beforeAll did not build the app");
    return app;
  };

  let people = 0;
  const person = async (plan: "pro" | "free" = "pro"): Promise<Person> => {
    const email = `history-${String(people++)}-${randomUUID().slice(0, 8)}@example.com`;
    const inject = (path: string, body: unknown) =>
      api().inject({ method: "POST", url: path, remoteAddress: nextIp(), headers: { "content-type": "application/json" }, payload: JSON.stringify(body) });
    expect((await inject("/v1/auth/register", { email, password: PASSWORD, displayName: "History Fixture" })).statusCode).toBe(201);
    const login = await inject("/v1/auth/login", { email, password: PASSWORD });
    expect(login.statusCode).toBe(200);
    const id = (await sql<{ id: string }[]>`SELECT id FROM users WHERE email = ${email}`)[0]?.id;
    if (id === undefined) throw new Error(`no fixture ${email}`);
    // Before anything of theirs is read, so the server's 60-second memory never holds the free plan for them.
    if (plan === "pro") await givePro(sql, id);
    return { cookies: cookieMap(login), id };
  };

  const save = async (who: Person, body: ReturnType<typeof workout>) => {
    const res = await api().inject({
      method: "POST",
      url: "/v1/workouts",
      remoteAddress: nextIp(),
      headers: { "content-type": "application/json", "idempotency-key": body.workoutId },
      cookies: who.cookies,
      payload: JSON.stringify(body),
    });
    expect(res.statusCode, res.body).toBe(201);
    return body.workoutId;
  };

  const get = (who: Person | null, path: string) =>
    api().inject({ method: "GET", url: path, remoteAddress: nextIp(), ...(who === null ? {} : { cookies: who.cookies }) });

  /** A workout as the old save route kept it: no name, no zone, no unit; by default a plank held 95.5
   *  seconds, or `set` for another set, such as one of reps with no hold. */
  const oldWorkout = async (who: Person, startedAt: Date, set: { slug: string; reps: number; holdMs: number | null } = { slug: "plank", reps: 0, holdMs: 95_500 }) => {
    const id = randomUUID();
    await sql`
      INSERT INTO workouts (id, user_id, started_at, ended_at, platform, engine_version, sets_count, total_reps, duration_ms)
      VALUES (${id}, ${who.id}, ${startedAt}, ${new Date(startedAt.getTime() + 10 * 60_000)}, 'web', 'old', 1, 0, 600000)`;
    await sql`
      INSERT INTO workout_sets (workout_id, user_id, exercise_id, started_at, set_index, mode, reps, hold_ms, duration_ms, engine_version, definition_version)
      VALUES (${id}, ${who.id}, (SELECT id FROM exercises WHERE slug = ${set.slug}), ${startedAt}, 0, 'log_only', ${set.reps}, ${set.holdMs}, ${set.holdMs ?? 30_000}, NULL, NULL)`;
    return id;
  };

  /** The Library's own name for an exercise, read from its file as published. */
  const libraryName = async (slug: string): Promise<string> => {
    const rows = await sql<{ name: string }[]>`
      SELECT l.entry->'text'->'en'->>'name' AS name FROM exercises e JOIN library_exercises l ON l.exercise_id = e.id WHERE e.slug = ${slug}`;
    const name = rows[0]?.name;
    if (name === undefined) throw new Error(`no Library name for ${slug}`);
    return name;
  };

  const mine = sql`SELECT id FROM users WHERE email LIKE 'history-%@example.com'`;
  const clear = async () => {
    await sql`DELETE FROM user_achievements WHERE user_id IN (${mine})`;
    await sql`DELETE FROM user_xp WHERE user_id IN (${mine})`;
    await sql`DELETE FROM streaks WHERE user_id IN (${mine})`;
    await sql`DELETE FROM workouts WHERE user_id IN (${mine})`;
    await sql`DELETE FROM subscriptions WHERE owner_type = 'user' AND owner_id IN (${mine})`;
    await sql`DELETE FROM users WHERE email LIKE 'history-%@example.com'`;
  };

  beforeAll(async () => {
    await seed(url ?? "");
    await clear();
    app = await buildApp(loadConfig(baseEnv), { emailSender: silentAuthSender() });
  }, 120_000);
  afterAll(async () => {
    await clear();
    await app?.close();
    await sql.end();
  });

  /** The calendar's days from `from` to `to` (64a-v). */
  const range = async (who: Person, from: string, to: string) =>
    historyRangeOutSchema.parse((await get(who, `/v1/training/days?from=${from}&to=${to}`)).json());
  /** The first day of the calendar's year that ends on `to`. */
  const yearTo = (to: string) => new Date(Date.parse(`${to}T00:00:00Z`) - 364 * DAY_MS).toISOString().slice(0, 10);
  const todayIn = (timeZone: string) => dayIn(new Date(), timeZone);

  describe("64a-v, the worst thing: somebody else's workout in a person's calendar or Recent Activity", () => {
    it("the calendar's year holds only the person's own days; Recent Activity only their own workouts and names", async () => {
      const [a, b] = [await person(), await person()];
      await save(b, workout(daysAgo(4), [set()], { name: "Somebody else's" }));
      await save(b, workout(daysAgo(6), [set()], { name: "Somebody else's" }));
      const when = daysAgo(2);
      await save(a, workout(when, [set()], { name: "Push day" }));
      const today = todayIn("Asia/Kolkata");
      expect((await range(a, yearTo(today), today)).days).toEqual([{ day: dayIn(when, "Asia/Kolkata"), workouts: 1 }]);
      const listed = workoutPageSchema.parse((await get(a, "/v1/workouts?limit=3")).json());
      expect(listed.items.map((w) => w.name)).toEqual(["Push day"]);
      expect(JSON.stringify(listed)).not.toContain("Somebody else's");
    });
  });

  describe("64a-v, the calendar's days", () => {
    it("a workout counts on the same day in the year, the month and the day: the day in the zone it was done in", async () => {
      const a = await person();
      // 20:00 UTC is 01:30 the next day in Kolkata: the day there, never the UTC one.
      const late = new Date(daysAgo(5).getTime() + 20 * 3_600_000);
      await save(a, workout(late, [set()]));
      // An old workout kept with no zone counts in the person's own zone (none set: UTC).
      await oldWorkout(a, new Date(daysAgo(7).getTime() + 12 * 3_600_000));
      const day = dayIn(late, "Asia/Kolkata");
      expect(day).not.toBe(late.toISOString().slice(0, 10));
      const oldDay = daysAgo(7).toISOString().slice(0, 10);
      const today = todayIn("Asia/Kolkata");
      expect((await range(a, yearTo(today), today)).days).toEqual([
        { day: oldDay, workouts: 1 },
        { day, workouts: 1 },
      ]);
      const month = historyMonthOutSchema.parse((await get(a, `/v1/training/month?month=${day.slice(0, 7)}`)).json());
      expect(month.days).toContainEqual({ day, workouts: 1 });
      expect(historyDayOutSchema.parse((await get(a, `/v1/training/days/${day}`)).json()).total).toBe(1);
    });

    it("counts only the days from 'from' to 'to', both included, each day's workouts together", async () => {
      const a = await person();
      const at = (n: number, minutes: number) => new Date(daysAgo(n).getTime() + 6 * 3_600_000 + minutes * 60_000);
      for (const t of [at(3, 0), at(4, 0), at(4, 45), at(5, 0)]) await save(a, workout(t, [set()]));
      const [k3, k4, k5] = [3, 4, 5].map((n) => dayIn(at(n, 0), "Asia/Kolkata")) as [string, string, string];
      expect(await range(a, k4, k3)).toEqual({ from: k4, to: k3, days: [{ day: k4, workouts: 2 }, { day: k3, workouts: 1 }], limitedToDays: null });
      expect((await range(a, k5, k5)).days).toEqual([{ day: k5, workouts: 1 }]);
    });

    // Round one, weak test 1: the query narrows by UTC days first, a day either side; a workout at the very start of
    // `from` east of UTC, or the very end of `to` west of it, is still counted, and only there.
    it("counts a workout at the very start of a day east of UTC and at the very end of a day west of it", async () => {
      const a = await person();
      // 02:00 in Kolkata on day F is 20:30 UTC the day before.
      const f = dayIn(daysAgo(6), "Asia/Kolkata");
      const early = new Date(Date.parse(`${f}T02:00:00+05:30`));
      await save(a, workout(early, [set()]));
      // 23:30 in Honolulu on day T is 09:30 UTC the day after.
      const t = dayIn(daysAgo(4), "Pacific/Honolulu");
      const late = new Date(Date.parse(`${t}T23:30:00-10:00`));
      await save(a, workout(late, [set()], { timeZone: "Pacific/Honolulu" }));
      expect((await range(a, f, f)).days).toEqual([{ day: f, workouts: 1 }]);
      expect((await range(a, t, t)).days).toEqual([{ day: t, workouts: 1 }]);
      const before = new Date(Date.parse(`${f}T00:00:00Z`) - DAY_MS).toISOString().slice(0, 10);
      const after = new Date(Date.parse(`${t}T00:00:00Z`) + DAY_MS).toISOString().slice(0, 10);
      expect((await range(a, before, before)).days).toEqual([]);
      expect((await range(a, after, after)).days).toEqual([]);
    });

    it("a day's workouts name their exercises as the Library does, as a workout's page does (round one L2)", async () => {
      const a = await person();
      const when = daysAgo(3);
      await save(a, workout(when, [set({ exercise: "plank", measuredIn: "time", target: 30, done: 30, weightGrams: null, durationMs: 30_000 }), set({ position: 1 })]));
      const listed = historyDayOutSchema.parse((await get(a, `/v1/training/days/${dayIn(when, "Asia/Kolkata")}`)).json());
      expect(listed.workouts[0]?.exerciseNames).toEqual([await libraryName("plank"), await libraryName("squat")]);
      const page = historyWorkoutSchema.parse((await get(a, `/v1/training/workouts/${listed.workouts[0]?.workoutId ?? ""}`)).json());
      expect(page.sets.map((s) => s.exerciseName)).toEqual(listed.workouts[0]?.exerciseNames);
      // One the Library never had is named by nobody on the day's list too.
      const slug = (await sql<{ slug: string }[]>`
        SELECT slug FROM exercises WHERE id NOT IN (SELECT exercise_id FROM library_exercises) ORDER BY slug LIMIT 1`)[0]?.slug;
      if (slug === undefined) throw new Error("every exercise has a Library row");
      const old = await oldWorkout(a, daysAgo(9));
      await sql`UPDATE workout_sets SET exercise_id = (SELECT id FROM exercises WHERE slug = ${slug}) WHERE workout_id = ${old}`;
      const oldDay = historyDayOutSchema.parse((await get(a, `/v1/training/days/${daysAgo(9).toISOString().slice(0, 10)}`)).json());
      expect(oldDay.workouts.map((w) => [w.exercises, w.exerciseNames])).toEqual([[[slug], [null]]]);
    });

    it("a free plan's year reads back 7 days and says so", async () => {
      const a = await person("free");
      await oldWorkout(a, daysAgo(200));
      await oldWorkout(a, daysAgo(10));
      await oldWorkout(a, daysAgo(3));
      const today = new Date().toISOString().slice(0, 10);
      expect(await range(a, yearTo(today), today)).toMatchObject({ days: [{ day: daysAgo(3).toISOString().slice(0, 10), workouts: 1 }], limitedToDays: 7 });
    });

    it("a workout's page names the weight its calories were worked out at, as the summary does", async () => {
      const a = await person();
      const none = await save(a, workout(daysAgo(3), [set()]));
      expect(historyWorkoutSchema.parse((await get(a, `/v1/training/workouts/${none}`)).json()).kcalWeightKg).toBeNull();
      await sql`INSERT INTO body_measurements (user_id, measured_at, weight_kg, source) VALUES (${a.id}, now(), 82.5, 'self_reported')`;
      const weighed = await save(a, workout(daysAgo(2), [set()]));
      expect(historyWorkoutSchema.parse((await get(a, `/v1/training/workouts/${weighed}`)).json()).kcalWeightKg).toBe(82.5);
    });
  });

  describe("the worst thing: one member's workouts read by, or told against, another", () => {
    it("somebody else's workout is the same 404 as one that does not exist", async () => {
      const [a, b] = [await person(), await person()];
      const id = await save(a, workout(daysAgo(3), [set()]));
      expect((await get(a, `/v1/training/workouts/${id}`)).statusCode).toBe(200);
      const theirs = await get(b, `/v1/training/workouts/${id}`);
      const none = await get(b, `/v1/training/workouts/${randomUUID()}`);
      expect([theirs.statusCode, none.statusCode]).toEqual([404, 404]);
      expect(theirs.json<{ error: string; message: string }>()).toMatchObject({ error: "not_found", message: "workout not found" });
      expect(none.json<{ message: string }>().message).toBe("workout not found");
      expect(theirs.body).not.toContain("Leg day");
    });

    it("a month, a day and an exercise's records hold only the person's own workouts", async () => {
      const [a, b] = [await person(), await person()];
      const when = daysAgo(2);
      await save(b, workout(when, [set({ weightGrams: 200_000, done: 20 })], { name: "Somebody else's" }));
      await save(a, workout(new Date(when.getTime() + 3600_000), [set({ weightGrams: 60_000 })]));
      const day = dayIn(when, "Asia/Kolkata");

      const month = historyMonthOutSchema.parse((await get(a, `/v1/training/month?month=${day.slice(0, 7)}`)).json());
      expect(month.days).toEqual([{ day, workouts: 1 }]);
      const listed = historyDayOutSchema.parse((await get(a, `/v1/training/days/${day}`)).json());
      expect(listed.workouts.map((w) => w.name)).toEqual(["Leg day"]);
      expect(listed.total).toBe(1);
      const records = exerciseRecordsSchema.parse((await get(a, "/v1/training/exercises/squat/records")).json());
      expect(records.reps.heaviest?.weightGrams).toBe(60_000);
      expect(records.reps.mostReps?.done).toBe(5);
      // The last times (63c) hold A's one workout only, never B's heavier one.
      expect(records.recent.map((w) => w.reps.heaviestGrams)).toEqual([60_000]);
    });

    it("'New record' is told against the person's own past only, never somebody else's", async () => {
      const [a, b] = [await person(), await person()];
      // B lifted far more, earlier; A's second squat beats only A's own first.
      await save(b, workout(daysAgo(10), [set({ weightGrams: 300_000 })]));
      await save(a, workout(daysAgo(9), [set({ weightGrams: 80_000 })]));
      const second = await save(a, workout(daysAgo(8), [set({ weightGrams: 90_000 })]));
      const seen = historyWorkoutSchema.parse((await get(a, `/v1/training/workouts/${second}`)).json());
      expect(seen.newRecords).toContainEqual({ exercise: "squat", measuredIn: "reps", kind: "heaviest", position: 0 });
      // And B's own lighter one afterwards is no record of B's.
      const bLater = await save(b, workout(daysAgo(7), [set({ weightGrams: 90_000 })]));
      expect(historyWorkoutSchema.parse((await get(b, `/v1/training/workouts/${bLater}`)).json()).newRecords).toEqual([]);
    });

    it("a lunge, whose legs take turns, has no estimated one-rep max in its records or as a new record; a squat beside it has (65c)", async () => {
      const who = await person();
      const both = (done: number) => [set({ exercise: "barbell_forward_lunge", done, target: done, weightGrams: 40_000 }), set({ position: 1, done, target: done, weightGrams: 40_000 })];
      await save(who, workout(daysAgo(9), both(8)));
      const better = await save(who, workout(daysAgo(8), both(10)));
      const records = async (id: string) => exerciseRecordsSchema.parse((await get(who, `/v1/training/exercises/${id}/records`)).json());
      const lunge = await records("barbell_forward_lunge");
      expect(lunge.reps.bestEstimated1rm).toBeNull();
      expect([lunge.reps.heaviest?.weightGrams, lunge.reps.mostReps?.done]).toEqual([40_000, 10]);
      expect((await records("squat")).reps.bestEstimated1rm?.estimateGrams).toBe(53_333);
      const seen = historyWorkoutSchema.parse((await get(who, `/v1/training/workouts/${better}`)).json());
      expect(seen.newRecords.filter((r) => r.kind === "best_estimated_1rm").map((r) => r.exercise)).toEqual(["squat"]);
    });

    it("a set written into somebody else's workout is never read as theirs or as the writer's", async () => {
      const [a, b] = [await person(), await person()];
      const id = await save(a, workout(daysAgo(4), [set({ weightGrams: 50_000 })]));
      // A row the save never writes: B's user id on A's workout. Neither read shows it.
      await sql`
        INSERT INTO workout_sets (workout_id, user_id, exercise_id, started_at, set_index, mode, reps, duration_ms, engine_version, definition_version, weight_grams, measured_in)
        VALUES (${id}, ${b.id}, (SELECT id FROM exercises WHERE slug = 'squat'), ${daysAgo(4)}, 1, 'log_only', 5, 30000, NULL, NULL, 500000, 'reps')`;
      const seen = historyWorkoutSchema.parse((await get(a, `/v1/training/workouts/${id}`)).json());
      expect(seen.sets.map((s) => s.weightGrams)).toEqual([50_000]);
      const bRecords = exerciseRecordsSchema.parse((await get(b, "/v1/training/exercises/squat/records")).json());
      expect(bRecords.reps.heaviest).toBeNull();
      expect(bRecords.recent).toEqual([]);
      const aRecords = exerciseRecordsSchema.parse((await get(a, "/v1/training/exercises/squat/records")).json());
      expect(aRecords.recent.map((w) => w.reps.heaviestGrams)).toEqual([50_000]);
    });
  });

  describe("one workout, set by set", () => {
    it("every set as it was done, with its exercise's name and how it was counted", async () => {
      const a = await person();
      const id = await save(
        a,
        workout(daysAgo(5), [
          set({ target: 8, done: 6, weightGrams: 20_000, restSeconds: 90, exercise: "barbell_curl" }),
          set({ position: 1, exercise: "plank", measuredIn: "time", target: 30, done: 30, weightGrams: null, restSeconds: null, durationMs: 30_500, counted: "timer" }),
        ]),
      );
      const seen = historyWorkoutSchema.parse((await get(a, `/v1/training/workouts/${id}`)).json());
      expect(seen).toMatchObject({ workoutId: id, name: "Leg day", timeZone: "Asia/Kolkata", startedFrom: "none", effort: 3, platform: "android" });
      const [curl, plank] = [await libraryName("barbell_curl"), await libraryName("plank")];
      expect(seen.sets).toEqual([
        { position: 0, exercise: "barbell_curl", exerciseName: curl, measuredIn: "reps", target: 8, done: 6, weightGrams: 20_000, restSeconds: 90, durationMs: 30_000, counted: "hand", formScore: null, formCheck: null, quality: null },
        { position: 1, exercise: "plank", exerciseName: plank, measuredIn: "time", target: 30, done: 30, weightGrams: null, restSeconds: null, durationMs: 30_500, counted: "timer", formScore: null, formCheck: null, quality: null },
      ]);
      expect(seen.newRecords).toEqual([]);
    });

    it("an old workout reads as it was kept: a hold in whole seconds, by hand, and counts for records", async () => {
      const a = await person();
      const old = await oldWorkout(a, daysAgo(6));
      const seen = historyWorkoutSchema.parse((await get(a, `/v1/training/workouts/${old}`)).json());
      expect(seen).toMatchObject({ name: null, timeZone: null, startedFrom: null, effort: null, platform: "web" });
      expect(seen.sets).toEqual([
        { position: 0, exercise: "plank", exerciseName: await libraryName("plank"), measuredIn: "time", target: null, done: 95, weightGrams: null, restSeconds: null, durationMs: 95_500, counted: "hand", formScore: null, formCheck: null, quality: null },
      ]);
      // A newer, longer plank beats the old one; a shorter one would not.
      const longer = await save(a, workout(daysAgo(5), [set({ exercise: "plank", measuredIn: "time", target: 96, done: 96, weightGrams: null, durationMs: 96_000, counted: "timer" })]));
      expect(historyWorkoutSchema.parse((await get(a, `/v1/training/workouts/${longer}`)).json()).newRecords).toEqual([
        { exercise: "plank", measuredIn: "time", kind: "longest_hold", position: 0 },
      ]);
    });

    it("an exercise the Library never had is named by nobody: its name is null, its set still shown", async () => {
      const a = await person();
      const slug = (await sql<{ slug: string }[]>`
        SELECT slug FROM exercises WHERE id NOT IN (SELECT exercise_id FROM library_exercises) ORDER BY slug LIMIT 1`)[0]?.slug;
      if (slug === undefined) throw new Error("every exercise has a Library row");
      const id = await oldWorkout(a, daysAgo(6));
      await sql`UPDATE workout_sets SET exercise_id = (SELECT id FROM exercises WHERE slug = ${slug}) WHERE workout_id = ${id}`;
      const seen = historyWorkoutSchema.parse((await get(a, `/v1/training/workouts/${id}`)).json());
      expect(seen.sets.map((s) => [s.exercise, s.exerciseName])).toEqual([[slug, null]]);
    });

    it("of two workouts started at the same instant, the one with the smaller id came first", async () => {
      const a = await person();
      const when = daysAgo(3);
      const [first, second] = [randomUUID(), randomUUID()].sort();
      // The heavier one is the one with the larger id, so it beats the other: never itself, never nothing.
      await save(a, workout(when, [set({ weightGrams: 70_000 })], { workoutId: first }));
      await save(a, workout(when, [set({ weightGrams: 75_000 })], { workoutId: second }));
      const told = await Promise.all(
        [first, second].map(async (id) => historyWorkoutSchema.parse((await get(a, `/v1/training/workouts/${id ?? ""}`)).json()).newRecords.map((r) => r.kind)),
      );
      expect(told).toEqual([[], ["heaviest", "best_estimated_1rm", "most_lifted"]]);
    });
  });

  describe("the database sends only what can be a record, and the records come out the same", () => {
    it("an exercise's records, and a workout's new records, equal the rule read over every set", async () => {
      const a = await person();
      // Workouts as the old route kept them: two planks held 95.5 and 95.9 seconds (both 95 whole
      // seconds, kept apart by their holds), and squats of reps with no hold and no weight.
      // Before them, an old plank with no hold at all: a set of nothing in reps, which must never stand
      // for the holds that were done the same way in every other column.
      await oldWorkout(a, daysAgo(31), { slug: "plank", reps: 0, holdMs: null });
      await oldWorkout(a, daysAgo(30));
      await oldWorkout(a, daysAgo(29), { slug: "plank", reps: 0, holdMs: 95_900 });
      await oldWorkout(a, daysAgo(28), { slug: "squat", reps: 9, holdMs: null });
      // Five workouts of the same few sets again and again, ties included, and a plank in time.
      const ids: string[] = [];
      for (let w = 0; w < 5; w++) {
        const sets = [0, 1, 2, 3, 4].map((i) => set({ position: i, done: 5 + ((w + i) % 3), weightGrams: 60_000 + ((w * i) % 3) * 5_000, durationMs: 20_000, restSeconds: 30 }));
        // The last workout's first set is heavier than anything before it, so it holds a record.
        if (w === 4) sets[0] = set({ position: 0, done: 5, weightGrams: 80_000, durationMs: 20_000, restSeconds: 30 });
        sets.push(set({ position: 5, exercise: "plank", measuredIn: "time", target: 60, done: 40 + (w % 2) * 20, weightGrams: null, durationMs: 60_000, restSeconds: null, counted: "timer" }));
        ids.push(await save(a, workout(daysAgo(20 - w), sets)));
      }
      const rows = await sql<{ workout_id: string; started_at: Date; slug: string; set_index: number; measured_in: string | null; reps: number; hold_ms: number | null; weight_grams: number | null }[]>`
        SELECT s.workout_id, w.started_at, e.slug, s.set_index, s.measured_in, s.reps, s.hold_ms, s.weight_grams
        FROM workout_sets s JOIN workouts w ON w.id = s.workout_id JOIN exercises e ON e.id = s.exercise_id WHERE s.user_id = ${a.id}`;
      const every: SetFact[] = rows.map((r) => ({ workoutId: r.workout_id, startedAt: r.started_at.toISOString(), exercise: r.slug, position: r.set_index, ...unitAndDone(r.measured_in, r.reps, r.hold_ms), weightGrams: r.weight_grams, sidesTakeTurns: false }));

      for (const exercise of ["squat", "plank"]) {
        const got = exerciseRecordsSchema.parse((await get(a, `/v1/training/exercises/${exercise}/records`)).json());
        const its = every.filter((x) => x.exercise === exercise);
        const bests = recentBests(its).slice(-7);
        const { days, ...rest } = got;
        expect(rest).toEqual({ exercise, ...exerciseRecords(its), recent: bests, limitedToDays: null });
        expect(Object.keys(days).sort()).toEqual(namedWorkouts(exerciseRecords(its), bests).sort());
      }
      // The old sets hold records: the first 95-second plank, and the nine squats.
      const plank = exerciseRecordsSchema.parse((await get(a, "/v1/training/exercises/plank/records")).json());
      expect(plank.time.longestHold).toMatchObject({ startedAt: daysAgo(30).toISOString(), done: 95 });
      const squat = exerciseRecordsSchema.parse((await get(a, "/v1/training/exercises/squat/records")).json());
      expect(squat.reps.mostReps).toMatchObject({ startedAt: daysAgo(28).toISOString(), done: 9 });
      const last = ids[4] ?? "";
      const seen = historyWorkoutSchema.parse((await get(a, `/v1/training/workouts/${last}`)).json());
      expect(seen.newRecords).toContainEqual({ exercise: "squat", measuredIn: "reps", kind: "heaviest", position: 0 });
      expect(seen.newRecords).toEqual(newRecordsIn(every.filter((x) => x.workoutId === last), every.filter((x) => x.workoutId !== last)));
    });
  });

  describe("the last times (63c)", () => {
    it("the latest seven workouts of the exercise in which something was done, the earliest first", async () => {
      const a = await person();
      const ids: string[] = [];
      for (let w = 0; w < 9; w++) ids.push(await save(a, workout(daysAgo(30 - w), [set({ weightGrams: 40_000 + w * 2_500 })])));
      // The newest workout did squats of nothing, and a plank: it is no time of the squat's.
      await save(a, workout(daysAgo(5), [set({ done: 0 }), set({ position: 1, exercise: "plank", measuredIn: "time", target: 60, done: 50, weightGrams: null, durationMs: 50_000, counted: "timer" })]));
      const got = exerciseRecordsSchema.parse((await get(a, "/v1/training/exercises/squat/records")).json());
      expect(got.recent.map((w) => w.workoutId)).toEqual(ids.slice(2));
      expect(got.recent.map((w) => w.reps.heaviestGrams)).toEqual([45_000, 47_500, 50_000, 52_500, 55_000, 57_500, 60_000]);
      const plank = exerciseRecordsSchema.parse((await get(a, "/v1/training/exercises/plank/records")).json());
      expect(plank.recent).toMatchObject([{ time: { longestHold: 50, heaviestGrams: null }, reps: { heaviestGrams: null, mostReps: null } }]);
    });
  });

  describe("an exercise's form scores, for the form report's line (65i-b)", () => {
    const form = async (who: Person, exercise = "squat") => {
      const res = await get(who, `/v1/training/exercises/${exercise}/form`);
      expect(res.statusCode, res.body).toBe(200);
      return exerciseFormSchema.parse(res.json());
    };

    it("the worst thing: somebody else's scores in a person's line. Each reads only their own", async () => {
      const [a, b, c] = [await person(), await person(), await person()];
      const theirs = await save(b, workout(daysAgo(3), [scored([40, 40])]));
      const own = await save(a, workout(daysAgo(2), [scored([90, 100])]));
      expect((await form(a)).workouts.map((w) => [w.workoutId, w.score])).toEqual([[own, 95]]);
      expect((await form(b)).workouts.map((w) => [w.workoutId, w.score])).toEqual([[theirs, 40]]);
      // Somebody with none is told none, never a stranger's.
      expect(await form(c)).toEqual({ exercise: "squat", workouts: [], limitedToDays: null });
      // A row the save never writes: C's user id on A's workout. Neither line shows it.
      await sql`
        INSERT INTO workout_sets (workout_id, user_id, exercise_id, started_at, set_index, mode, counted, camera_done, reps, duration_ms, engine_version, definition_version, avg_form_score, rep_scores, quality, measured_in)
        SELECT workout_id, ${c.id}, exercise_id, started_at, 1, mode, counted, camera_done, reps, duration_ms, engine_version, definition_version, 10, rep_scores, quality, measured_in
        FROM workout_sets WHERE workout_id = ${own}`;
      expect((await form(a)).workouts.map((w) => w.score)).toEqual([95]);
      expect((await form(c)).workouts).toEqual([]);
    });

    it("the latest eight workouts that scored it, the earliest first", async () => {
      const a = await person();
      const ids: string[] = [];
      for (let w = 0; w < 10; w++) ids.push(await save(a, workout(daysAgo(30 - w), [scored([80 + w])])));
      const got = (await form(a)).workouts;
      expect(got.map((w) => w.workoutId)).toEqual(ids.slice(2));
      expect(got.map((w) => w.score)).toEqual([82, 83, 84, 85, 86, 87, 88, 89]);
    });

    it("a workout's score is the mean of its camera sets of that exercise: never another exercise's, nor a set by hand", async () => {
      const a = await person();
      const id = await save(
        a,
        workout(daysAgo(2), [scored([100, 80]), set({ position: 1 }), scored([70, 72], { position: 2 }), scored([10], { position: 3, exercise: "barbell_curl" }), scored([], { position: 4, done: 6 })]),
      );
      // (90 + 71) / 2, rounded as a workout's own form score is; the set with no rep scored counts for nothing.
      expect((await form(a)).workouts.map((w) => [w.workoutId, w.score])).toEqual([[id, 81]]);
      expect((await form(a, "barbell_curl")).workouts.map((w) => w.score)).toEqual([10]);
    });

    it("leaves out every workout that has no score of today's rule: by hand, before the numbers were kept, before how far a rep comes back was scored (65k), with no rep scored, and the web's old camera", async () => {
      const a = await person();
      await save(a, workout(daysAgo(9), [set()]));
      await save(a, workout(daysAgo(8), [scored([100, 100], {}, false)]));
      await save(a, workout(daysAgo(8), [scored([100, 100], {}, "before the way back")]));
      await save(a, workout(daysAgo(7), [scored([], { done: 5 })]));
      const web = randomUUID();
      const synced = await api().inject({
        method: "POST", url: "/v1/workouts/sync", remoteAddress: nextIp(), cookies: a.cookies, headers: { "content-type": "application/json", "idempotency-key": web },
        payload: JSON.stringify({
          workoutId: web, startedAt: daysAgo(6).toISOString(), platform: "web", engineVersion: "1.0.0", defsVersion: 1, traceSample: null,
          sets: [{ exercise: "squat", setIndex: 1, reps: 2, durationMs: 30_000, mode: "engine", avgFormScore: 76, repScores: [80, 72], faultCounts: {}, tempoMsAvg: 2_000, romStats: null, view: "side", holdMs: null, calibration: null, engineVersion: "1.0.0", definitionVersion: 1 }],
        }),
      });
      expect(synced.statusCode).toBeLessThan(300);
      const id = await save(a, workout(daysAgo(5), [scored([91])]));
      expect((await form(a)).workouts.map((w) => [w.workoutId, w.score])).toEqual([[id, 91]]);
    });

    // Round one of 65k, L3: the app updated in the middle of a workout. Its sets of the earlier rule came in with those of today's.
    it("a workout holding sets of two rules has the score of today's rule's alone", async () => {
      const a = await person();
      const updated = await save(a, workout(daysAgo(4), [scored([100, 100], {}, "before the way back"), scored([60, 60], { position: 1 })]));
      const older = await save(a, workout(daysAgo(3), [scored([100, 100], {}, false), scored([70, 70], { position: 1 }), scored([80, 80], { position: 2 })]));
      expect((await form(a)).workouts.map((w) => [w.workoutId, w.score])).toEqual([[updated, 60], [older, 75]]);
    });

    it("an exercise whose movement asks nothing of the way back has its line all the same: its numbers say so (65k)", async () => {
      const a = await person();
      const one = scored([91, 95]);
      const quality = one.camera?.summary?.quality;
      if (one.camera?.summary == null || quality === undefined) throw new Error("a scored set");
      const id = await save(a, workout(daysAgo(5), [{ ...one, camera: { ...one.camera, summary: { ...one.camera.summary, quality: { ...quality, back: null } } } }]));
      expect((await form(a)).workouts.map((w) => [w.workoutId, w.score])).toEqual([[id, 93]]);
    });

    // Round one, T1: each of these stayed green with its own rule taken out of the "latest eight".
    it("eight newer workouts the camera scored another exercise in never push this one's scores out, nor does a squat by hand beside them count", async () => {
      const a = await person();
      const id = await save(a, workout(daysAgo(20), [scored([77])]));
      for (let w = 0; w < 8; w++) await save(a, workout(daysAgo(15 - w), [scored([90], { exercise: "barbell_curl" }), set({ position: 1 })]));
      expect((await form(a)).workouts.map((w) => [w.workoutId, w.score])).toEqual([[id, 77]]);
    });

    it("a squat scored before its numbers were kept is not brought in by another exercise's numbers beside it", async () => {
      const a = await person();
      await save(a, workout(daysAgo(3), [scored([90], { exercise: "barbell_curl" }), scored([60], { position: 1 }, false)]));
      expect((await form(a)).workouts).toEqual([]);
      expect((await form(a, "barbell_curl")).workouts.map((w) => w.score)).toEqual([90]);
    });

    it("a newer workout with no rep scored takes none of the eight places", async () => {
      const a = await person();
      for (let w = 0; w < 9; w++) await save(a, workout(daysAgo(20 - w), [scored([80 + w])]));
      await save(a, workout(daysAgo(2), [scored([], { done: 5 })]));
      expect((await form(a)).workouts.map((w) => w.score)).toEqual([81, 82, 83, 84, 85, 86, 87, 88]);
    });

    it("each workout's day is the day in the zone it was done in, as History tells it", async () => {
      const a = await person();
      // 20:00 UTC is already the next day in Kolkata (01:30).
      const when = new Date(daysAgo(3).getTime() + 20 * 3600_000);
      await save(a, workout(when, [scored([90])]));
      expect((await form(a)).workouts.map((w) => [w.startedAt, w.day])).toEqual([[when.toISOString(), dayIn(when, "Asia/Kolkata")]]);
    });

    it("a free plan reads back 7 days and says so", async () => {
      const a = await person("free");
      await save(a, workout(daysAgo(20), [scored([70])]));
      await save(a, workout(daysAgo(2), [scored([90])]));
      const got = await form(a);
      expect(got.limitedToDays).toBe(7);
      expect(got.workouts.map((w) => w.score)).toEqual([90]);
    });
  });

  describe("the day of a record (63c)", () => {
    it("is the day in the zone the workout was done in, as History tells it, never the server's", async () => {
      const a = await person();
      // 20:00 UTC is already the next day in Kolkata (01:30).
      const when = new Date(daysAgo(3).getTime() + 20 * 3600_000);
      const id = await save(a, workout(when, [set({ weightGrams: 70_000 })]));
      const got = exerciseRecordsSchema.parse((await get(a, "/v1/training/exercises/squat/records")).json());
      expect(got.days).toEqual({ [id]: dayIn(when, "Asia/Kolkata") });
      expect(got.days[id]).not.toBe(when.toISOString().slice(0, 10));
      const listed = historyDayOutSchema.parse((await get(a, `/v1/training/days/${dayIn(when, "Asia/Kolkata")}`)).json());
      expect(listed.workouts.map((w) => w.workoutId)).toEqual([id]);
    });
  });

  describe("a month and a day", () => {
    it("a day is the day in the zone the workout was done in; an old one in the person's own", async () => {
      const a = await person();
      // 20:00 UTC is 01:30 the next day in Kolkata.
      const evening = new Date(daysAgo(4).getTime() + 20 * 3600_000);
      await save(a, workout(evening, [set()]));
      await oldWorkout(a, new Date(daysAgo(4).getTime() + 2 * 3600_000));
      const kolkataDay = dayIn(evening, "Asia/Kolkata");
      const zone = (await sql<{ timezone: string | null }[]>`SELECT timezone FROM users WHERE id = ${a.id}`)[0]?.timezone ?? "UTC";
      const oldDay = dayIn(new Date(daysAgo(4).getTime() + 2 * 3600_000), zone);
      expect(kolkataDay).not.toBe(oldDay);

      // In calendar order: on the 4th of a month the two days fall in different months.
      const months = [...new Set([kolkataDay.slice(0, 7), oldDay.slice(0, 7)])].sort();
      const days = (await Promise.all(months.map(async (m) => historyMonthOutSchema.parse((await get(a, `/v1/training/month?month=${m}`)).json()).days))).flat();
      expect(days).toEqual([{ day: oldDay, workouts: 1 }, { day: kolkataDay, workouts: 1 }]);
      const listed = historyDayOutSchema.parse((await get(a, `/v1/training/days/${kolkataDay}`)).json());
      expect(listed.workouts).toHaveLength(1);
      expect(listed.workouts[0]).toMatchObject({ name: "Leg day", setsCount: 1, exercises: ["squat"] });
    });

    it("an old workout's day in a person's own zone kept as an offset is the day in UTC, never west of it", async () => {
      // Postgres reads "+05:30" as five and a half hours WEST: 02:00 UTC would land on the day before.
      const a = await person();
      await sql`UPDATE users SET timezone = '+05:30' WHERE id = ${a.id}`;
      const early = new Date(daysAgo(5).getTime() + 2 * 3600_000);
      await oldWorkout(a, early);
      const day = early.toISOString().slice(0, 10);
      const month = historyMonthOutSchema.parse((await get(a, `/v1/training/month?month=${day.slice(0, 7)}`)).json());
      expect(month.days).toEqual([{ day, workouts: 1 }]);
      expect(historyDayOutSchema.parse((await get(a, `/v1/training/days/${day}`)).json()).total).toBe(1);
    });

    it("a free plan reads back 7 days and says so; a workout's own page still opens", async () => {
      const a = await person("free");
      const long = await oldWorkout(a, daysAgo(200));
      const month = historyMonthOutSchema.parse((await get(a, `/v1/training/month?month=${daysAgo(200).toISOString().slice(0, 7)}`)).json());
      expect(month).toMatchObject({ days: [], limitedToDays: 7 });
      const day = historyDayOutSchema.parse((await get(a, `/v1/training/days/${daysAgo(200).toISOString().slice(0, 10)}`)).json());
      expect(day).toMatchObject({ workouts: [], total: 0, limitedToDays: 7 });
      const records = exerciseRecordsSchema.parse((await get(a, "/v1/training/exercises/plank/records")).json());
      expect(records).toMatchObject({ limitedToDays: 7, time: { longestHold: null }, recent: [] });
      expect((await get(a, `/v1/training/workouts/${long}`)).statusCode).toBe(200);
    });

    it("a day's workouts list their exercises once each, in the order first done", async () => {
      const a = await person();
      const when = daysAgo(2);
      await save(a, workout(when, [set({ exercise: "plank", measuredIn: "time", target: 30, done: 30, weightGrams: null, durationMs: 30_000 }), set({ position: 1 }), set({ position: 2, exercise: "plank", measuredIn: "time", target: 30, done: 30, weightGrams: null, durationMs: 30_000 })]));
      const listed = historyDayOutSchema.parse((await get(a, `/v1/training/days/${dayIn(when, "Asia/Kolkata")}`)).json());
      expect(listed.workouts[0]?.exercises).toEqual(["plank", "squat"]);
    });
  });

  describe("what is refused", () => {
    it.each([
      ["/v1/training/month?month=2026-13", 400],
      ["/v1/training/month?month=2026-1", 400],
      ["/v1/training/month", 400],
      ["/v1/training/month?month=2026-11&x=1", 400],
      ["/v1/training/days/2026-02-30", 400],
      ["/v1/training/days/today", 400],
      ["/v1/training/days?from=2026-11-20&to=2026-11-19", 400],
      ["/v1/training/days?from=2025-11-21&to=2026-11-22", 400],
      ["/v1/training/days?from=2026-02-30&to=2026-03-02", 400],
      ["/v1/training/days?from=2026-11-01", 400],
      ["/v1/training/days?from=2026-11-01&to=2026-11-02&x=1", 400],
      ["/v1/training/workouts/not-an-id", 404],
      ["/v1/training/exercises/no_such_exercise/records", 404],
      ["/v1/training/exercises/Bad%20Word/records", 404],
      ["/v1/training/exercises/no_such_exercise/form", 404],
      ["/v1/training/exercises/Bad%20Word/form", 404],
    ])("%s is %s", async (path, status) => {
      const a = await person();
      expect((await get(a, path)).statusCode).toBe(status);
    });

    it("a person may read 120 times a minute; the 121st is refused, and somebody else at the same address is not", async () => {
      const [a, b] = [await person(), await person()];
      const read = (who: Person) =>
        api().inject({ method: "GET", url: "/v1/training/month?month=2026-11", remoteAddress: "10.62.250.250", cookies: who.cookies });
      for (let i = 0; i < 120; i++) expect((await read(a)).statusCode).toBe(200);
      expect((await read(a)).statusCode).toBe(429);
      expect((await read(b)).statusCode).toBe(200);
    });

    it("nobody signed in reads nothing", async () => {
      for (const path of ["/v1/training/month?month=2026-11", "/v1/training/days?from=2026-11-01&to=2026-11-22", "/v1/training/days/2026-11-18", `/v1/training/workouts/${randomUUID()}`, "/v1/training/exercises/squat/records", "/v1/training/exercises/squat/form"]) {
        expect((await get(null, path)).statusCode).toBe(401);
      }
    });
  });
});
