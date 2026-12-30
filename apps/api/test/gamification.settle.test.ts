// The rewards worked out from a person's own rows (ROADMAP 45a), against REAL Postgres. DATABASE_URL-gated. The first
// block is the job's worst thing: a badge or a level somebody earned taken away, one they did not earn shown, or a reward
// for training with no rest day or for eating too little. Then what counts, the gym's own badges, and two saves at once.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import postgres, { type TransactionSql } from "postgres";
import type { Badge } from "@app/shared";
import { seed } from "../src/db/seed.js";
import { awardAchievements, listEarned } from "../src/modules/gamification/repo.js";
import { settleEverybody } from "../src/modules/gamification/everybody.js";
import { getBadges, getMe, onHealthAnswered, onMealLogged, onWorkoutSynced, workoutXp } from "../src/modules/gamification/service.js";

const url = process.env["DATABASE_URL"];
const d = describe.skipIf(url === undefined || url === "");

/** A Wednesday; its week is Monday 2 November to Sunday 8 November 2026. */
const NOW = new Date("2026-11-04T12:00:00Z");
const at = (day: string, hhmm = "10:00") => new Date(`${day}T${hhmm}:00Z`);
const plus = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const MONDAY = "2026-11-02";

d("the rewards, from a person's own rows (real Postgres)", () => {
  const sql = postgres(url ?? "", { prepare: false, max: 5 });
  const deps = { sql };

  const person = async (over: { timezone?: string; planned?: number | null; checkFirst?: string } = {}): Promise<string> => {
    const [row] = await sql<{ id: string }[]>`
      INSERT INTO users (email, display_name, timezone) VALUES (${`settle-${randomUUID()}@example.com`}, 'Settle Fixture', ${over.timezone ?? "UTC"}) RETURNING id`;
    const id = row?.id ?? "";
    const planned = over.planned === undefined ? 3 : over.planned;
    await sql`INSERT INTO user_fitness_profiles (user_id, exercise_frequency) VALUES (${id}, ${planned})`;
    return id;
  };
  const workout = async (userId: string, startedAt: Date, over: { minutes?: number | null; form?: number | null; kcal?: number; savedAt?: Date } = {}): Promise<string> => {
    const id = randomUUID();
    const ms = over.minutes === null ? null : Math.round((over.minutes ?? 30) * 60_000);
    await sql`
      INSERT INTO workouts (id, user_id, started_at, platform, engine_version, duration_ms, kcal_point, avg_form_score, created_at)
      VALUES (${id}, ${userId}, ${startedAt}, 'android', 'test', ${ms}, ${over.kcal ?? 0}, ${over.form ?? null}, ${over.savedAt ?? startedAt})`;
    return id;
  };
  const run = (userId: string, startedAt: Date, metres: number) => sql`
    INSERT INTO runs (id, user_id, started_at, distance_m, duration_s, run_calc_version) VALUES (${randomUUID()}, ${userId}, ${startedAt}, ${metres}, 600, 1)`;
  const meal = async (userId: string, takenAt: Date, proteinG = 10): Promise<string> => {
    const [row] = await sql<{ id: string }[]>`
      INSERT INTO meal_logs (user_id, taken_at, items, kcal_point, kcal_low, kcal_high, protein_g, portion_source, nutrition_sources, calc_version)
      VALUES (${userId}, ${takenAt}, ${sql.json([])}, 300, 300, 300, ${proteinG}, 'default', ${sql.array(["curated"])}, 1) RETURNING id`;
    return row?.id ?? "";
  };
  const steps = (userId: string, day: string, n: number) => sql`
    INSERT INTO step_days (user_id, day, steps, source, zone, read_at) VALUES (${userId}, ${day}::date, ${n}, 'health_connect', 'UTC', now())`;
  const gym = async (): Promise<string> => {
    const [row] = await sql<{ id: string }[]>`
      INSERT INTO gyms (slug, name, owner_user_id, timezone) VALUES (${`settle-${randomUUID()}`}, 'Settle Gym', ${await person()}, 'UTC') RETURNING id`;
    return row?.id ?? "";
  };
  /** A record on a gym's list, with nobody's account on it yet. */
  const record = async (gymId: string): Promise<string> => {
    const [row] = await sql<{ id: string }[]>`
      INSERT INTO gym_member_list_entries (gym_id, full_name, email, identity_key, source)
      VALUES (${gymId}, 'Settle Fixture', ${`settle-r-${randomUUID()}@example.com`}, encode(sha256(${randomUUID()}::bytea), 'hex'), 'typed') RETURNING id`;
    return row?.id ?? "";
  };
  /** A check-in by the staff, or the person's own old "I'm here" tap (`manual`), of an account or of a record alone. */
  const visit = (gymId: string, who: { userId?: string; entryId?: string }, day: string, method: "staff" | "manual" = "staff") => sql`
    INSERT INTO gym_attendance (gym_id, user_id, entry_id, marked_by_user_id, day, marked_at, method, hours_status, slot_key)
    SELECT g.id, ${who.userId ?? null}, ${who.entryId ?? null}, CASE WHEN ${method === "manual"} THEN ${who.userId ?? null}::uuid ELSE g.owner_user_id END,
           ${day}::date, ${at(day)}, ${method}, 'hours_unset', 'hours_unset'
    FROM gyms g WHERE g.id = ${gymId}`;

  const me = (userId: string, now: Date = NOW, timezone = "UTC") => getMe(deps, userId, timezone, now);
  const list = async (userId: string, now: Date = NOW) => (await getBadges(deps, userId, "UTC", now)).badges;
  const held = (badges: readonly Badge[]) => badges.filter((b) => b.earnedAt !== null).map((b) => b.code);
  const countOf = (badges: readonly Badge[], badge: string) => badges.find((b) => b.badge === badge)?.count;

  const clear = async () => {
    const mine = sql`SELECT id FROM users WHERE email LIKE 'settle-%@example.com'`;
    await sql`DELETE FROM workout_sets WHERE user_id IN (${mine})`;
    for (const t of ["user_achievements", "meal_logs", "runs", "step_days", "workouts", "food_day_targets"]) await sql`DELETE FROM ${sql(t)} WHERE user_id IN (${mine})`;
    const theirs = sql`SELECT id FROM gyms WHERE owner_user_id IN (${mine})`;
    for (const t of ["gym_attendance", "gym_class_bookings", "gym_members"]) await sql`DELETE FROM ${sql(t)} WHERE gym_id IN (${theirs})`;
    await sql`DELETE FROM gyms WHERE owner_user_id IN (${mine})`;
    await sql`DELETE FROM users WHERE email LIKE 'settle-%@example.com'`;
  };
  beforeAll(async () => {
    await clear();
    await seed(url ?? "");
    // The first settling loads the food module; it is not one test's time.
    await getMe(deps, await person(), "UTC");
  }, 120_000);
  afterAll(async () => {
    await clear();
    await sql.end();
  }, 60_000);

  describe("the worst thing: what somebody earned is taken away", () => {
    /** Five weeks of training with everything that could move when something else changes. */
    const busy = async (): Promise<{ id: string; gymId: string }> => {
      const id = await person({ planned: 2 });
      const gymId = await gym();
      const entryId = await record(gymId);
      await sql`INSERT INTO gym_members (gym_id, user_id, entry_id) VALUES (${gymId}, ${id}, ${entryId})`;
      // A visit made under their record alone, before they had the app: theirs by the boards' own rule.
      await visit(gymId, { entryId }, plus(MONDAY, -40));
      for (let w = 0; w < 5; w++) {
        const monday = plus(MONDAY, -7 * w);
        // 11 pm on a Sunday in UTC is Monday in India and still Sunday in New York.
        await workout(id, at(monday, "06:00"), { form: 90 });
        if (w > 0) await workout(id, at(plus(monday, 6), "23:00"), { form: 100 });
        await visit(gymId, { userId: id }, plus(monday, 1));
        await meal(id, at(plus(monday, 1), "23:30"));
        await steps(id, plus(monday, 1), 9_999);
      }
      return { id, gymId };
    };

    it("nothing but a deletion lowers the total, a badge, or the longest streak", async () => {
      const { id, gymId } = await busy();
      const before = await me(id);
      const codes = before.achievements.map((a) => a.code).sort();
      expect(before.streak.longest).toBe(5);
      expect(before.xp.total).toBeGreaterThan(1000);
      expect(codes).toEqual(expect.arrayContaining(["first_workout", "streak_3", "perfect_week_4", "form_master", "early_bird"]));

      const stillAll = async (what: string, now: Date, timezone = "UTC") => {
        const got = await me(id, now, timezone);
        expect(got.xp.total, what).toBeGreaterThanOrEqual(before.xp.total);
        expect(got.streak.longest, what).toBeGreaterThanOrEqual(5);
        expect(got.achievements.map((a) => a.code), what).toEqual(expect.arrayContaining(codes));
      };
      for (const zone of ["Asia/Kolkata", "America/New_York", "Pacific/Auckland"]) await stillAll(`a move to ${zone}`, NOW, zone);
      await sql`UPDATE user_fitness_profiles SET exercise_frequency = 6 WHERE user_id = ${id}`;
      await stillAll("more days planned", NOW);
      await sql`UPDATE user_fitness_profiles SET exercise_frequency = NULL WHERE user_id = ${id}`;
      await stillAll("the days planned left empty", NOW);
      await sql`UPDATE step_days SET steps = 10 WHERE user_id = ${id}`;
      await stillAll("a step count corrected by the phone", NOW);
      await sql`UPDATE gym_members SET removed_at = now() WHERE gym_id = ${gymId} AND user_id = ${id}`;
      await stillAll("leaving the gym", NOW);
      await stillAll("half a year with nothing done", at(plus(MONDAY, 180)));
      expect((await me(id, at(plus(MONDAY, 180)))).streak.current).toBe(0);
    });

    it("a stage held under the old rules stays held, with its day, and gives its new XP", async () => {
      const id = await person();
      const day = new Date("2026-10-01T09:00:00Z");
      for (const code of ["streak_7", "form_master", "macro_master"]) await sql`INSERT INTO user_achievements (user_id, code, earned_at) VALUES (${id}, ${code}, ${day})`;
      const got = await list(id);
      expect(held(got).sort()).toEqual(["form_master", "macro_master", "streak_7"]);
      expect(got.find((b) => b.code === "streak_7")).toMatchObject({ earnedAt: day.toISOString(), current: 7, target: 7, count: 0 });
      expect((await me(id)).xp.total).toBe(50 + 100 + 50);
    });

    it("something the person deletes does lower the total, and never a badge", async () => {
      const id = await person();
      const first = await meal(id, at(MONDAY));
      const before = (await me(id)).xp.total;
      expect(before).toBe(10 + 50); // the day's food, and First Meal Logged
      await sql`DELETE FROM meal_logs WHERE id = ${first}`;
      expect((await me(id)).xp.total).toBe(before); // not told of a deletion: never lowered
      await onMealLogged(deps, id, "UTC", { removed: true });
      const after = await me(id);
      expect(after.xp.total).toBe(50);
      expect(after.achievements.map((a) => a.code)).toEqual(["first_meal"]);
    });
  });

  describe("the worst thing: a reward not earned", () => {
    it("somebody else's training, food, steps and visits give a person nothing", async () => {
      const [busy, quiet, gymId] = [await person(), await person(), await gym()];
      for (let i = 0; i < 12; i++) {
        await workout(busy, at(plus(MONDAY, -i)), { form: 100, kcal: 500 });
        await meal(busy, at(plus(MONDAY, -i)));
        await steps(busy, plus(MONDAY, -i), 20_000);
        await visit(gymId, { userId: busy }, plus(MONDAY, -i));
      }
      expect(held(await list(busy))).toEqual(expect.arrayContaining(["ten_workouts", "visits_10", "steps_100k", "food_logged_7"]));
      const theirs = await list(quiet);
      expect(held(theirs)).toEqual([]);
      expect(theirs.every((b) => b.count === 0)).toBe(true);
      expect(await me(quiet)).toMatchObject({ xp: { total: 0, level: 1 }, streak: { current: 0, longest: 0 }, week: { trainingDays: 0, perfect: false } });
    });

    it.each([
      { name: "ten seconds", minutes: 1 / 6, counts: false },
      { name: "a second under five minutes", minutes: 4 + 59 / 60, counts: false },
      { name: "five minutes", minutes: 5, counts: true },
      { name: "no length kept", minutes: null, counts: false },
    ])("a workout of $name: counts $counts", async ({ minutes, counts }) => {
      const id = await person({ planned: 1 });
      const w = await workout(id, at(MONDAY, "06:00"), { minutes, form: 100, kcal: 2000 });
      const got = await me(id);
      expect(got.streak.current).toBe(counts ? 1 : 0);
      expect(got.week).toEqual({ weekStart: MONDAY, trainingDays: counts ? 1 : 0, days: counts ? [MONDAY] : [], plannedDays: 1, perfect: counts });
      expect(got.achievements.map((a) => a.code).sort()).toEqual(counts ? ["calorie_1k", "first_workout", "form_perfect", "perfect_week_1"] : []);
      expect(got.xp.total).toBe(counts ? 50 + 50 + 30 + 100 + 4 * 50 : 0);
      expect(await workoutXp(deps, id, "UTC", { id: w, startedAt: at(MONDAY, "06:00"), avgFormScore: 100 })).toEqual(
        counts
          ? { forWorkout: 50, forForm: 50, forWeek: 30, forPerfectWeek: 100, forChallenges: 0, challenges: 0, unpaid: null }
          : { forWorkout: 0, forForm: 0, forWeek: 0, forPerfectWeek: 0, forChallenges: 0, challenges: 0, unpaid: "short" },
      );
    });

    it("no more than two workouts a day earn XP: the first two saved, and a third saved later takes nothing from them", async () => {
      const id = await person({ planned: null });
      const one = await workout(id, at(MONDAY, "18:00"), { form: 80, savedAt: at(MONDAY, "19:00") });
      const two = await workout(id, at(MONDAY, "12:00"), { form: null, savedAt: at(MONDAY, "19:01") });
      const before = (await me(id)).xp.total;
      expect(before).toBe(50 + 20 + 50 + 30 + 50);
      // Done first and saved last, with the best form of the three.
      const three = await workout(id, at(MONDAY, "09:00"), { form: 100, savedAt: at(MONDAY, "19:02") });
      const got = await list(id);
      expect((await me(id)).xp.total).toBe(before + 50); // Perfect Form's badge, and nothing for the workout
      expect(countOf(got, "workouts")).toBe(3);
      const xp = async (w: string, hhmm: string, form: number | null) => workoutXp(deps, id, "UTC", { id: w, startedAt: at(MONDAY, hhmm), avgFormScore: form });
      expect(await xp(one, "18:00", 80)).toMatchObject({ forWorkout: 50, forForm: 20, unpaid: null });
      expect(await xp(two, "12:00", null)).toMatchObject({ forWorkout: 50, forForm: 0, unpaid: null });
      expect(await xp(three, "09:00", 100)).toMatchObject({ forWorkout: 0, forForm: 0, unpaid: "two_today" });
    });

    it("training with no rest day earns nothing a rest day would lose", async () => {
      const [rested, never] = [await person({ planned: 7 }), await person({ planned: 7 })];
      for (let i = 0; i < 7; i++) {
        if (i < 6) await workout(rested, at(plus(MONDAY, i)));
        await workout(never, at(plus(MONDAY, i)));
      }
      const sunday = at(plus(MONDAY, 6), "20:00");
      const [a, b] = [await me(rested, sunday), await me(never, sunday)];
      expect([a.week.perfect, b.week.perfect]).toEqual([true, true]);
      expect(a.streak.current).toBe(b.streak.current);
      expect(a.achievements.map((x) => x.code).sort()).toEqual(b.achievements.map((x) => x.code).sort());
      expect(b.xp.total - a.xp.total).toBe(50); // the seventh workout itself, as any other
    });

    it("eating less earns nothing more: a day of a little food and a day of plenty give the same", async () => {
      const [little, plenty] = [await person(), await person()];
      await sql`UPDATE user_fitness_profiles SET weight_goal = 'lose' WHERE user_id IN ${sql([little, plenty])}`;
      await meal(little, at(MONDAY), 1);
      for (let i = 0; i < 5; i++) await meal(plenty, at(MONDAY, `1${String(i)}:00`), 40);
      expect((await me(little)).xp.total).toBe((await me(plenty)).xp.total);
    });

    it("in Safe mode calories are neither shown nor given on any page, nor told on the phone; what was held is counted, and back after it (L7)", async () => {
      const id = await person();
      await workout(id, at(MONDAY), { kcal: 1500 });
      const before = (await me(id)).xp.total;
      await sql`INSERT INTO user_health_screenings (user_id, has_condition, check_first) VALUES (${id}, true, 'not_yet')`;
      await workout(id, at(plus(MONDAY, 1)), { kcal: 20_000 });
      const got = await list(id);
      expect(got.some((b) => b.badge === "calories")).toBe(false);
      const now = await me(id);
      expect(now.achievements.map((a) => a.code)).toEqual(["first_workout"]);
      expect(now.xp.total).toBe(before + 50);
      const untold = await sql<{ code: string }[]>`SELECT code FROM user_achievements WHERE user_id = ${id} AND told_at IS NULL`;
      expect(untold.map((r) => r.code)).toEqual(["first_workout"]);
      await sql`UPDATE user_health_screenings SET check_first = 'cleared' WHERE user_id = ${id}`;
      await onHealthAnswered(deps, id);
      expect((await me(id)).achievements.map((a) => a.code).sort()).toEqual(["calorie_10k", "calorie_1k", "first_workout"]);
    });
  });

  describe("what the phone draws is what counts (45b)", () => {
    it("the week's days are the streak's: a day at the gym alone is one, a workout under five minutes is none, last Sunday is last week's", async () => {
      const [id, gymId] = [await person({ planned: 2 }), await gym()];
      await visit(gymId, { userId: id }, plus(MONDAY, 1));
      await workout(id, at(MONDAY), { minutes: 1 });
      await workout(id, at(plus(MONDAY, -1)));
      expect(await me(id)).toMatchObject({ week: { trainingDays: 1, days: [plus(MONDAY, 1)], perfect: false }, streak: { current: 2, thisWeek: true } });
    });

    it("the Month Badge's months are the ones its stages and its count are given for, and the freezes are the Dashboard's", async () => {
      const id = await person();
      // Twelve days of October, eleven of September; four weeks and more in a row earn a freeze.
      for (let n = 1; n <= 12; n++) await workout(id, at(`2026-10-${String(2 * n).padStart(2, "0")}`));
      for (let n = 1; n <= 11; n++) await workout(id, at(`2026-09-${String(2 * n).padStart(2, "0")}`));
      const got = await getBadges(deps, id, "UTC", NOW);
      expect(got.months).toEqual({ needed: 12, now: { month: "2026-11", days: 0, left: 31 - NOW.getUTCDate() }, earned: [{ month: "2026-10", days: 12 }] });
      expect(countOf(got.badges, "month_badge")).toBe(got.months.earned.length);
      expect(held(got.badges).filter((code) => code.startsWith("months_"))).toEqual(["months_1"]);
      expect(got.freezesAvailable).toBe((await me(id)).streak.freezesAvailable);
      expect(got.freezesAvailable).toBeGreaterThan(0);
      // The day a badge was earned is measured against this, never the phone's clock (round one, L2).
      expect(got.asOf).toBe(NOW.toISOString());
    });

    it("the week says which it is, a week with no training too, in the person's own time zone (round one, H2)", async () => {
      const id = await person();
      const sundayNight = new Date(`${plus(MONDAY, 6)}T23:30:00Z`);
      expect((await me(id, sundayNight)).week).toMatchObject({ weekStart: MONDAY, days: [] });
      expect((await me(id, sundayNight, "Asia/Kolkata")).week).toMatchObject({ weekStart: plus(MONDAY, 7), days: [] });
    });

    it("Safe mode is said, so that no page asks for one more day", async () => {
      const id = await person();
      expect((await me(id)).safeMode).toBe(false);
      await sql`INSERT INTO user_health_screenings (user_id, has_condition, check_first) VALUES (${id}, true, 'not_yet')`;
      expect((await me(id)).safeMode).toBe(true);
    });
  });

  describe("what counts", () => {
    it("each figure, and each point, from its own rows", async () => {
      const [id, gymId] = [await person({ planned: 5 }), await gym()];
      await sql`INSERT INTO gym_members (gym_id, user_id) VALUES (${gymId}, ${id})`;
      await workout(id, at(MONDAY, "07:59"), { minutes: 90, form: 95, kcal: 400 });
      await workout(id, at(plus(MONDAY, 1), "21:00"), { minutes: 30, kcal: 100 });
      await run(id, at(plus(MONDAY, 1), "08:00"), 5_200);
      await run(id, at(plus(MONDAY, 2), "08:00"), 199); // an accidental Start
      await meal(id, at(MONDAY, "09:00"));
      await meal(id, at(MONDAY, "19:00"));
      await meal(id, at(plus(MONDAY, 1), "09:00"));
      await steps(id, MONDAY, 6_999);
      await steps(id, plus(MONDAY, 1), 25_000);
      await visit(gymId, { userId: id }, MONDAY);
      await visit(gymId, { userId: id }, plus(MONDAY, -1), "manual"); // the old "I'm here" tap: keeps the streak, is no visit on a board
      const got = await list(id);
      expect(Object.fromEntries(got.filter((b) => b.count > 0).map((b) => [b.badge, b.count]))).toEqual({
        workouts: 2, week_streak: 2, training_time: 2, calories: 500, form_master: 1, early_bird: 1, night_owl: 1, distance_run: 5,
        first_meal: 3, food_days: 2, steps: 31_999, gym_visits: 1,
      });
      expect(held(got).sort()).toEqual(["first_meal", "first_workout"]);
      // 2 workouts, 1 with form; 1 run; 2 weeks; 2 days of food; 6 and 10 for steps; 1 visit; 2 bronze badges.
      expect((await me(id)).xp.total).toBe(2 * 50 + 20 + 50 + 2 * 30 + 2 * 10 + 16 + 20 + 2 * 50);
      expect((await me(id)).week).toEqual({ weekStart: MONDAY, trainingDays: 2, days: [MONDAY, plus(MONDAY, 1)], plannedDays: 5, perfect: false });
    });

    it("classes that were attended and have begun; never one booked, missed, or still to come", async () => {
      const [id, gymId] = [await person(), await gym()];
      const [type] = await sql<{ id: string }[]>`INSERT INTO gym_class_types (gym_id, name, minutes, colour) VALUES (${gymId}, 'Yoga', 60, 'orange') RETURNING id`;
      const session = async (day: string, status: string) => {
        const [s] = await sql<{ id: string }[]>`
          INSERT INTO gym_class_sessions (gym_id, class_type_id, local_date, local_start_minute, starts_at, minutes)
          VALUES (${gymId}, ${type?.id ?? ""}, ${day}::date, ${600 + Math.floor(Math.random() * 600)}, ${at(day)}, 60) RETURNING id`;
        await sql`
          INSERT INTO gym_class_bookings (gym_id, session_id, user_id, status, request_key, booked_at)
          VALUES (${gymId}, ${s?.id ?? ""}, ${id}, ${status}, ${randomUUID()}, ${at(MONDAY)})`;
      };
      await session(MONDAY, "attended");
      await session(plus(MONDAY, 1), "attended");
      await session(plus(MONDAY, -1), "no_show");
      await session(plus(MONDAY, 4), "booked");
      await session(plus(MONDAY, 5), "attended"); // checked in early, on Wednesday
      await sql`INSERT INTO gym_members (gym_id, user_id) VALUES (${gymId}, ${id})`;
      expect(countOf(await list(id), "classes")).toBe(2);
      expect((await me(id)).xp.total).toBe(20);
    });

    it("the gym's badges are shown to a member of a business only", async () => {
      const [id, gymId] = [await person(), await gym()];
      const gymsOf = async () => (await list(id)).filter((b) => ["gym_visits", "classes", "gym_challenges"].includes(b.badge)).length;
      expect(await gymsOf()).toBe(0);
      await sql`INSERT INTO gym_members (gym_id, user_id) VALUES (${gymId}, ${id})`;
      expect(await gymsOf()).toBe(12);
    });

    it("a visit under a record two people hold is nobody's, as on the boards", async () => {
      const [a, b, gymId] = [await person(), await person(), await gym()];
      const entryId = await record(gymId);
      await visit(gymId, { entryId }, MONDAY);
      await sql`INSERT INTO gym_members (gym_id, user_id, entry_id) VALUES (${gymId}, ${a}, ${entryId})`;
      expect(countOf(await list(a), "gym_visits")).toBe(1);
      await sql`INSERT INTO gym_members (gym_id, user_id, entry_id) VALUES (${gymId}, ${b}, ${entryId})`;
      expect(countOf(await list(a), "gym_visits")).toBe(0);
      expect(countOf(await list(b), "gym_visits")).toBe(0);
    });

    it("the week is the person's own: a Sunday-night workout in India is that week's, though it is Monday nowhere else", async () => {
      const id = await person({ timezone: "Asia/Kolkata", planned: null });
      await workout(id, new Date("2026-11-08T17:00:00Z")); // Sunday 22:30 in India
      await workout(id, new Date("2026-11-08T19:00:00Z")); // Monday 00:30 in India
      expect((await me(id, at("2026-11-09"), "Asia/Kolkata")).streak.current).toBe(2);
    });

    it("a time zone no database knows reads as UTC, and nobody's rewards fail to load", async () => {
      const id = await person();
      await workout(id, at(MONDAY));
      expect((await me(id, NOW, "Mars/Olympus")).streak.current).toBe(1);
    });
  });

  describe("round one", () => {
    it("a workout that arrives late for an old week never ends a running streak; deleting some training works it out afresh (L1)", async () => {
      const id = await person({ planned: null });
      const week = (n: number) => at(plus(MONDAY, 7 * (n - 14)));
      for (const [n, mark] of Array.from("11110011111100").entries()) if (mark === "1") await workout(id, week(n));
      expect((await me(id)).streak.current).toBe(6);
      const late = await workout(id, week(4));
      expect((await me(id)).streak).toMatchObject({ current: 6, longest: 11 });
      expect((await me(id)).streak.current).toBe(6); // and it stays, read after read
      await onMealLogged(deps, id, "UTC", { removed: true }); // a meal deleted is no training
      expect((await me(id)).streak.longest).toBe(11);
      await sql`DELETE FROM workouts WHERE id = ${late}`;
      await onWorkoutSynced(deps, id, "UTC", { removed: true });
      expect((await me(id)).streak.longest).toBe(11);
    });

    it("the first answer to days a week judges this week on, never the ones before it (L2)", async () => {
      const id = await person({ planned: null });
      for (let n = 1; n <= 26; n++) await workout(id, at(plus(MONDAY, -7 * n)));
      await workout(id, at(MONDAY));
      const before = await me(id);
      await sql`UPDATE user_fitness_profiles SET exercise_frequency = 1 WHERE user_id = ${id}`;
      const after = await me(id);
      expect(after.week).toEqual({ weekStart: MONDAY, trainingDays: 1, days: [MONDAY], plannedDays: 1, perfect: true });
      expect(after.xp.total - before.xp.total).toBe(100 + 50); // this week, and the badge's first stage
      expect(after.achievements.map((a) => a.code).filter((c) => c.startsWith("perfect_week"))).toEqual(["perfect_week_1"]);
    });

    it("the switch works everybody out with nothing told on a phone, and the next workout claims only its own (L3)", async () => {
      const id = await person();
      for (let n = 1; n <= 60; n++) await workout(id, at(plus(MONDAY, -n)), { form: 95, kcal: 300 });
      const log = { info: () => undefined, warn: () => undefined };
      expect(await settleEverybody({ sql, log }, [id])).toEqual({ people: 1, failed: 0 });
      const rows = await sql<{ n: number; untold: number }[]>`SELECT count(*)::int AS n, count(*) FILTER (WHERE told_at IS NULL)::int AS untold FROM user_achievements WHERE user_id = ${id}`;
      expect(rows[0]?.n).toBeGreaterThan(8);
      expect(rows[0]?.untold).toBe(0);
      const before = new Date();
      await workout(id, at(MONDAY));
      await onWorkoutSynced(deps, id, "UTC");
      expect((await sql`SELECT code FROM user_achievements WHERE user_id = ${id} AND earned_at >= ${before}`).length).toBe(0);
      expect(await settleEverybody({ sql, log }, [id])).toEqual({ people: 1, failed: 0 });
    });

    it("days at a business under their record stay theirs once they leave it; days after that are not (L5)", async () => {
      const id = await person();
      const gymId = await gym();
      const entryId = await record(gymId);
      await sql`INSERT INTO gym_members (gym_id, user_id, entry_id, joined_at) VALUES (${gymId}, ${id}, ${entryId}, ${at("2026-09-01")})`;
      for (const day of ["2026-10-05", "2026-10-06", "2026-10-07"]) await visit(gymId, { entryId }, day);
      const before = countOf(await list(id), "gym_visits");
      const total = (await me(id)).xp.total;
      expect(before).toBe(3);
      await sql`UPDATE gym_members SET removed_at = ${at("2026-10-08")} WHERE gym_id = ${gymId} AND user_id = ${id}`;
      await visit(gymId, { entryId }, "2026-10-12"); // the record's, after they left
      const w = await workout(id, at("2026-10-20"), { savedAt: new Date() });
      await onWorkoutSynced(deps, id, "UTC");
      const told = await workoutXp(deps, id, "UTC", { id: w, startedAt: at("2026-10-20"), avgFormScore: null });
      expect((await me(id)).xp.total - total).toBe(told.forWorkout + told.forWeek + 50); // and First Workout's 50
      const [row] = await sql<{ total_xp: number; worked_out_xp: number }[]>`SELECT total_xp, worked_out_xp FROM user_xp WHERE user_id = ${id}`;
      expect(row?.worked_out_xp).toBe(row?.total_xp);
    });

    it("a read begun before a deletion never puts the old total back (T1)", async () => {
      const id = await person({ planned: 3 });
      const w = await workout(id, at(MONDAY));
      // The read stops with its numbers read and nothing written yet.
      let letGo = (): void => undefined;
      const held = new Promise<void>((resolve) => (letGo = resolve));
      let stopped = (): void => undefined;
      const ready = new Promise<void>((resolve) => (stopped = resolve));
      const pausing = (tx: TransactionSql): TransactionSql =>
        new Proxy(tx, {
          apply(target, self, args: unknown[]): unknown {
            const words = args[0];
            if (!Array.isArray(words) || !words.join("").includes("INSERT INTO streaks")) return Reflect.apply(target, self, args);
            stopped();
            return held.then((): unknown => Reflect.apply(target, self, args));
          },
        });
      const slow = new Proxy(sql, {
        get: (target, key): unknown =>
          key === "begin" ? (run: (tx: TransactionSql) => Promise<unknown>) => target.begin((tx) => run(pausing(tx))) : Reflect.get(target, key),
      });
      const early = getMe({ sql: slow }, id, "UTC", NOW);
      await ready;
      await sql`DELETE FROM workouts WHERE id = ${w}`;
      const deletion = onWorkoutSynced(deps, id, "UTC", { removed: true });
      // Long enough for the deletion to finish first, were it free to.
      await Promise.race([deletion, new Promise((resolve) => setTimeout(resolve, 1500))]);
      letGo();
      await Promise.all([early, deletion]);
      const [row] = await sql<{ total_xp: number }[]>`SELECT total_xp FROM user_xp WHERE user_id = ${id}`;
      expect(row?.total_xp).toBe(50); // First Workout, which nothing takes away
      expect((await me(id)).xp.total).toBe(50);
    }, 20_000);
  });

  describe("safe to run twice, and at once", () => {
    it("the same save twice, and ten reads and saves at the same moment, give one answer", async () => {
      const id = await person();
      for (let i = 0; i < 3; i++) await workout(id, at(plus(MONDAY, i)), { form: 100 });
      await Promise.all(Array.from({ length: 10 }, (_, i) => (i % 2 === 0 ? onWorkoutSynced(deps, id, "UTC") : me(id))));
      const first = await me(id);
      await onWorkoutSynced(deps, id, "UTC");
      expect(await me(id)).toEqual(first);
      const rows = await sql<{ code: string; n: number }[]>`SELECT code, count(*)::int AS n FROM user_achievements WHERE user_id = ${id} GROUP BY code HAVING count(*) > 1`;
      expect(rows).toEqual([]);
      expect(first.week).toEqual({ weekStart: MONDAY, trainingDays: 3, days: [MONDAY, plus(MONDAY, 1), plus(MONDAY, 2)], plannedDays: 3, perfect: true });
    });

    it("a stage the database does not have yet waits for the next save, and nothing fails", async () => {
      const id = await person();
      await sql.begin((tx) => awardAchievements(tx, id, ["first_workout", "a_stage_not_seeded_yet"]));
      expect((await listEarned(sql, id)).map((e) => e.code)).toEqual(["first_workout"]);
    });
  });
});
