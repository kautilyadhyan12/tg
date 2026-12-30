// What a workout is told it earned is what the total moved by (45a, round one H1, L4, L5 and T3), against REAL Postgres.
// DATABASE_URL-gated. The worst thing on the screen after a workout: "+230 XP" while the total moved by 100. Things are saved
// in the order they reach the server, which is not the order they were done: a visit scanned while a workout is going on, a
// workout kept on a phone with no signal.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import postgres from "postgres";
import { seed } from "../src/db/seed.js";
import { badgeXpForCodes } from "../src/modules/gamification/badges.js";
import { mondayOf } from "../src/modules/gamification/streak.js";
import { getMe, onAttendanceMarked, onTimeZoneChanged, onWorkoutSynced, workoutXp } from "../src/modules/gamification/service.js";

const url = process.env["DATABASE_URL"];
const d = describe.skipIf(url === undefined || url === "");
const DAY_MS = 86_400_000;

type Done = { kind: "workout" | "visit" | "run"; day: number; hhmm: string; minutes?: number; form?: number | null };

d("what a workout is told is what the total moved by (real Postgres)", () => {
  const sql = postgres(url ?? "", { prepare: false, max: 5 });
  const deps = { sql };
  /** A whole week long over, so that nothing here depends on the day the test runs. */
  const MONDAY = Date.parse(`${mondayOf(new Date(Date.now() - 28 * DAY_MS).toISOString().slice(0, 10))}T00:00:00Z`);
  const at = (day: number, hhmm: string) => new Date(MONDAY + day * DAY_MS + Number(hhmm.slice(0, 2)) * 3_600_000 + Number(hhmm.slice(3)) * 60_000);
  let clock = Date.now() - 5 * DAY_MS;

  const mine = sql`SELECT id FROM users WHERE email LIKE 'told-%@example.com'`;
  const clear = async () => {
    await sql`DELETE FROM gym_attendance WHERE gym_id IN (SELECT id FROM gyms WHERE owner_user_id IN (${mine}))`;
    await sql`DELETE FROM gyms WHERE owner_user_id IN (${mine})`;
    for (const t of ["user_achievements", "runs", "workouts"]) await sql`DELETE FROM ${sql(t)} WHERE user_id IN (${mine})`;
    await sql`DELETE FROM users WHERE email LIKE 'told-%@example.com'`;
  };
  let gymId = "";
  const person = async (planned: number | null): Promise<string> => {
    const [row] = await sql<{ id: string }[]>`INSERT INTO users (email, display_name, timezone) VALUES (${`told-${randomUUID()}@example.com`}, 'Told Fixture', 'UTC') RETURNING id`;
    await sql`INSERT INTO user_fitness_profiles (user_id, exercise_frequency) VALUES (${row?.id ?? ""}, ${planned})`;
    return row?.id ?? "";
  };
  beforeAll(async () => {
    await clear();
    await seed(url ?? "");
    const [g] = await sql<{ id: string }[]>`INSERT INTO gyms (slug, name, owner_user_id, timezone) VALUES (${`told-${randomUUID()}`}, 'Told Gym', ${await person(null)}, 'UTC') RETURNING id`;
    gymId = g?.id ?? "";
  }, 120_000);
  afterAll(async () => {
    await clear();
    await sql.end();
  }, 60_000);

  const standing = async (userId: string, zone = "UTC") => {
    const me = await getMe(deps, userId, zone);
    return { total: me.xp.total, badges: badgeXpForCodes(me.achievements.map((a) => a.code)) };
  };
  /** Saves one thing now, as the server does, and answers what a workout was told; null for anything else. */
  const save = async (userId: string, done: Done, zone = "UTC"): Promise<number | null> => {
    const saved = new Date((clock += 1000));
    const startedAt = at(done.day, done.hhmm);
    if (done.kind === "visit") {
      await sql`
        INSERT INTO gym_attendance (gym_id, user_id, marked_by_user_id, day, marked_at, created_at, method, hours_status, slot_key)
        SELECT id, ${userId}, owner_user_id, ${startedAt.toISOString().slice(0, 10)}::date, ${startedAt}, ${saved}, 'staff', 'hours_unset', 'hours_unset' FROM gyms WHERE id = ${gymId}`;
      await onAttendanceMarked(deps, userId, zone);
      return null;
    }
    const id = randomUUID();
    if (done.kind === "run") {
      await sql`INSERT INTO runs (id, user_id, started_at, distance_m, duration_s, run_calc_version, created_at) VALUES (${id}, ${userId}, ${startedAt}, 3000, 1200, 1, ${saved})`;
      await onWorkoutSynced(deps, userId, zone);
      return null;
    }
    const form = done.form ?? null;
    await sql`
      INSERT INTO workouts (id, user_id, started_at, platform, engine_version, duration_ms, kcal_point, avg_form_score, created_at)
      VALUES (${id}, ${userId}, ${startedAt}, 'android', 'test', ${(done.minutes ?? 30) * 60_000}, 100, ${form}, ${saved})`;
    await onWorkoutSynced(deps, userId, zone);
    const told: Record<string, unknown> = { ...(await workoutXp(deps, userId, zone, { id, startedAt, avgFormScore: form })) };
    return ["forWorkout", "forForm", "forWeek", "forPerfectWeek", "forChallenges"].reduce((sum, key) => sum + Number(told[key] ?? 0), 0);
  };
  /** Every workout of these, saved in this order: what it was told beside what the total gained, badges apart. */
  const compare = async (userId: string, order: readonly Done[]): Promise<{ told: number; moved: number }[]> => {
    const out: { told: number; moved: number }[] = [];
    for (const done of order) {
      const before = await standing(userId);
      const told = await save(userId, done);
      const after = await standing(userId);
      if (told !== null) out.push({ told, moved: after.total - before.total - (after.badges - before.badges) });
    }
    return out;
  };
  const w = (day: number, hhmm: string, over: Partial<Done> = {}): Done => ({ kind: "workout", day, hhmm, ...over });
  const v = (day: number, hhmm: string): Done => ({ kind: "visit", day, hhmm });

  it.each([
    { name: "a workout begun before the desk scan, saved after it", planned: 1, order: [v(0, "10:05"), w(0, "09:55")], told: [50] },
    { name: "Monday's workout done with no signal, saved after Tuesday's visit", planned: 3, order: [v(1, "09:00"), w(0, "09:00")], told: [50] },
    { name: "visits Monday and Thursday, Tuesday's workout saved last", planned: 2, order: [v(0, "09:00"), v(3, "09:00"), w(1, "09:00")], told: [50] },
    { name: "saved as they were done", planned: 2, order: [w(0, "09:00"), w(2, "09:00"), w(4, "09:00")], told: [80, 150, 50] },
    { name: "saved backwards", planned: 2, order: [w(4, "09:00"), w(2, "09:00"), w(0, "09:00")], told: [80, 150, 50] },
    { name: "a third in one day, done first", planned: null, order: [w(0, "18:00", { form: 90 }), w(0, "12:00"), w(0, "07:00", { form: 100 })], told: [100, 50, 0] },
    { name: "one of four minutes between", planned: 2, order: [w(0, "09:00", { minutes: 4 }), w(0, "10:00"), w(1, "09:00", { minutes: 4 }), w(2, "09:00")], told: [0, 80, 0, 150] },
  ])("$name", async ({ planned, order, told }) => {
    const got = await compare(await person(planned), order);
    expect(got.map((g) => g.told)).toEqual(told);
    expect(got.map((g) => g.moved)).toEqual(told);
  }, 30_000);

  it("three weeks of workouts, visits and runs, shuffled ten ways: never a word more or less than the total moved", async () => {
    // A small generator of its own, so a failure is the same failure every time.
    let seedNumber = 45;
    const random = () => (seedNumber = (seedNumber * 1103515245 + 12345) % 2147483648) / 2147483648;
    const kinds = ["workout", "workout", "workout", "visit", "run"] as const;
    for (let round = 0; round < 10; round++) {
      const id = await person(1 + Math.floor(random() * 5));
      const week = await sql<{ code: string }[]>`SELECT unnest(ARRAY['train_days_3','train_minutes_120','form_80_workouts_3']) AS code`;
      for (const n of [0, 7, 14])
        await sql`
          INSERT INTO weekly_challenges (user_id, week_start, time_zone, codes, created_at)
          VALUES (${id}, ${new Date(MONDAY + n * DAY_MS).toISOString().slice(0, 10)}::date, 'UTC', ${sql.array(week.map((c) => c.code))}, ${new Date(MONDAY)})`;
      const visited = new Set<number>();
      const order: Done[] = Array.from({ length: 12 }, (): Done => {
        const day = Math.floor(random() * 21);
        const kind = kinds[Math.floor(random() * kinds.length)] ?? "workout";
        const free = kind !== "visit" || !visited.has(day);
        if (kind === "visit") visited.add(day);
        return { kind: free ? kind : "workout", day, hhmm: `${String(6 + Math.floor(random() * 15)).padStart(2, "0")}:00`, minutes: random() < 0.15 ? 4 : 45, form: random() < 0.5 ? null : 75 + Math.floor(random() * 26) };
      });
      for (const [i, one] of (await compare(id, order)).entries()) expect(one.told, `round ${String(round)}, workout ${String(i)}: ${JSON.stringify(order)}`).toBe(one.moved);
    }
  }, 120_000);

  it("a weekly challenge the workout finished is in what it is told, once (L4)", async () => {
    const id = await person(null);
    const monday = new Date(MONDAY).toISOString().slice(0, 10);
    await sql`INSERT INTO weekly_challenges (user_id, week_start, time_zone, codes, created_at) VALUES (${id}, ${monday}::date, 'UTC', ARRAY['train_days_3'], ${new Date(MONDAY)})`;
    const got = await compare(id, [w(0, "09:00"), w(4, "09:00"), w(2, "09:00"), w(5, "09:00")]);
    expect(got).toEqual([{ told: 80, moved: 80 }, { told: 50, moved: 50 }, { told: 150, moved: 150 }, { told: 50, moved: 50 }]);
  }, 30_000);

  it("after a move to another time zone, the next workout still moves the total by what it is told (L5)", async () => {
    const id = await person(1);
    // Late on Sunday in UTC, already Monday in India: two weeks trained there, one here once they move.
    await save(id, w(6, "20:00"), "Asia/Kolkata");
    await save(id, w(6, "10:00"), "Asia/Kolkata");
    const before = await standing(id, "Asia/Kolkata");
    await onTimeZoneChanged(deps, id); // their account now says UTC, as the phone sends it
    const moved = await standing(id, "UTC");
    expect(moved.total).toBe(before.total);
    const told = await save(id, w(9, "10:00"), "UTC");
    const after = await standing(id, "UTC");
    expect(after.total - moved.total - (after.badges - moved.badges)).toBe(told);
  }, 30_000);

  it.each([true, false])("there and back five times over adds nothing (a page read before the change is settled: %s)", async (readFirst) => {
    const id = await person(1);
    // One Sunday night in UTC: two weeks in India, one here, so every trip changes what the history alone gives.
    await save(id, w(6, "20:00"));
    await save(id, w(6, "10:00"));
    const { total } = await standing(id);
    for (let i = 0; i < 5; i++) {
      for (const zone of ["Asia/Kolkata", "UTC"]) {
        await sql`UPDATE users SET timezone = ${zone} WHERE id = ${id}`;
        if (readFirst) await getMe(deps, id, zone);
        await onTimeZoneChanged(deps, id);
        const [row] = await sql<{ total_xp: number }[]>`SELECT total_xp FROM user_xp WHERE user_id = ${id}`;
        expect(row?.total_xp, `trip ${String(i)}, ${zone}`).toBe(total);
      }
    }
    // In India the same history gives more than they have. Deleted there, it leaves First Workout's 50, never less than nothing.
    await getMe(deps, id, "Asia/Kolkata");
    await sql`DELETE FROM workouts WHERE user_id = ${id}`;
    await onWorkoutSynced(deps, id, "Asia/Kolkata", { removed: true });
    const left = await standing(id, "Asia/Kolkata");
    expect(left.total).toBe(left.badges);
  }, 30_000);

  it("a workout saved as the phone changes the time zone, before the change is settled, still moves the total by what it is told", async () => {
    const id = await person(1);
    await save(id, w(6, "20:00"), "Asia/Kolkata");
    await save(id, w(8, "10:00"), "Asia/Kolkata");
    const before = await standing(id, "Asia/Kolkata");
    const told = await save(id, w(9, "10:00", { form: 100 }), "UTC");
    const after = await standing(id, "UTC");
    expect([told, after.total - before.total - (after.badges - before.badges)]).toEqual([100, 100]);
  }, 30_000);

  it("moving time zones never adds a week to the streak that was not trained", async () => {
    const id = await person(null);
    const zones = ["UTC", "Asia/Kolkata"] as const;
    const read = async (week: number, zone: string) => (await getMe(deps, id, zone, at(7 * week + 6, "21:30"))).streak.current;
    for (let week = 0; week < 6; week++) {
      const [here, there] = week % 2 === 0 ? zones : ([zones[1], zones[0]] as const);
      const startedAt = at(7 * week + 6, "20:00"); // late on Sunday in UTC, Monday in India
      await sql`INSERT INTO workouts (id, user_id, started_at, platform, engine_version, duration_ms) VALUES (${randomUUID()}, ${id}, ${startedAt}, 'android', 'test', 1800000)`;
      expect([await read(week, here), await read(week, there), await read(week, here)], `week ${String(week)}`).toEqual([week + 1, week + 1, week + 1]);
    }
  }, 30_000);
});
