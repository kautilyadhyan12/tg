// The free plan's saved workouts (ROADMAP Stage 5 21e-iv-b; Kd, rulings/2026-12-14-21e-iv-b.md: "2 saved workout and 5
// exercies per workout"): a free person, and a member of a business that stopped paying, keep 2 saved workouts of 5
// exercises each; a person on KWAZO Pro, and a member of a paying business, keep 50 of 50. Nothing is taken away: what was
// saved while paying stays, can be read and changed, and never grows past the free plan's limits. Real Postgres;
// DATABASE_URL-gated.
//
// THE WORST THING THIS JOB COULD DO: Ravi pays for KWAZO Pro, or Asha's business pays, and is still stopped at a third saved
// workout or a sixth exercise; or a free person loses the workouts they saved while paying. The first tests are those.
import { randomUUID } from "node:crypto";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  apiRefusalSchema,
  FREE_SAVED_LIMITS,
  PLANNED_WORKOUT_LIMITS,
  savedWorkoutListSchema,
  savedWorkoutSchema,
  savedWorkoutTooLongSchema,
  savedWorkoutsFullSchema,
  type PlannedExercise,
} from "@app/shared";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { seed } from "../src/db/seed.js";

const url = process.env["DATABASE_URL"];
const d = describe.skipIf(url === undefined || url === "");

const PASSWORD = "a-Perfectly-fine-pw-1"; // dummy fixture, gitleaks:allow
const PREFIX = "savedlim-t-";

const baseEnv = {
  NODE_ENV: "test",
  DATABASE_URL: url ?? "",
  WEB_ORIGIN: "http://localhost:5173",
  JWT_SECRET: "saved-limits-test-secret-0123456789ab", // dummy test value, gitleaks:allow
  LOG_LEVEL: "error",
};

/** Ten of the Library's exercises, each a set of 10. */
const LIBRARY = ["squat", "barbell_curl", "plank", "calf_raise", "sumo_squat", "squat_jump", "squat_jack", "prisoner_squat", "smith_machine_squat", "kettlebell_goblet_squat"] as const;
const workoutOf = (n: number, from = 0): PlannedExercise[] =>
  Array.from({ length: n }, (_, i) => {
    const exercise = LIBRARY[(from + i) % LIBRARY.length] ?? "squat";
    return exercise === "plank"
      ? { exercise, measuredIn: "time" as const, sets: [{ target: 30, weightGrams: null, restSeconds: null }] }
      : { exercise, measuredIn: "reps" as const, sets: [{ target: 10, weightGrams: null, restSeconds: 60 }] };
  });

interface Person {
  id: string;
  access: string;
}

d("the free plan's saved workouts (real Postgres)", () => {
  const sql = postgres(url ?? "", { prepare: false, max: 5 });
  let app: Awaited<ReturnType<typeof buildApp>> | undefined;
  const api = () => {
    if (app === undefined) throw new Error("beforeAll did not build the app");
    return app;
  };

  let ip = 0;
  const nextIp = () => `10.63.${String(Math.floor(ip / 250))}.${String((ip++ % 250) + 1)}`;
  let seq = 0;
  // Each change a second later than the one before, all in the past: a later one always wins.
  let edits = 0;
  const editedAt = () => new Date(Date.now() - 3_600_000 + 1000 * edits++).toISOString();
  const inject = (opts: { method?: "GET" | "POST" | "PUT"; url: string; access?: string; body?: unknown }) =>
    api().inject({
      method: opts.method ?? "GET",
      url: opts.url,
      remoteAddress: nextIp(),
      headers: opts.body === undefined ? {} : { "content-type": "application/json" },
      cookies: opts.access === undefined ? {} : { accessToken: opts.access },
      ...(opts.body === undefined ? {} : { payload: JSON.stringify(opts.body) }),
    });

  const person = async (name: string): Promise<Person> => {
    const email = `${PREFIX}${name.toLowerCase()}-${String(seq++)}@example.com`;
    const reg = await inject({ method: "POST", url: "/v1/auth/register", body: { email, password: PASSWORD, displayName: name } });
    if (reg.statusCode !== 201) throw new Error(`register failed: ${reg.body}`);
    const login = await inject({ method: "POST", url: "/v1/auth/login", body: { email, password: PASSWORD } });
    const access = login.cookies.find((c) => c.name === "accessToken")?.value ?? "";
    return { id: reg.json<{ userId: string }>().userId, access };
  };
  const ownPlan = async (userId: string, status: string) => {
    await sql`INSERT INTO subscriptions (owner_type, owner_id, plan_id, status, provider) SELECT 'user', ${userId}, id, ${status}, 'pilot' FROM plans WHERE code = 'pro_us_m'`;
  };
  const endPlans = async (userId: string) => {
    await sql`UPDATE subscriptions SET status = 'canceled' WHERE owner_type = 'user' AND owner_id = ${userId}`;
  };
  /** A business with a plan in this state, and these people its members. */
  const business = async (status: string, ...members: Person[]): Promise<void> => {
    const owner = await person("Owner");
    const [gym] = await sql<{ id: string }[]>`INSERT INTO gyms (slug, name, owner_user_id) VALUES (${`${PREFIX}${String(seq++)}`}, 'Iron Temple', ${owner.id}) RETURNING id`;
    if (gym === undefined) throw new Error("no gym");
    await sql`INSERT INTO subscriptions (owner_type, owner_id, plan_id, status, provider) SELECT 'gym', ${gym.id}, id, ${status}, 'pilot' FROM plans WHERE code = 'org_b1_us_m'`;
    for (const m of members) await sql`INSERT INTO gym_members (gym_id, user_id) VALUES (${gym.id}, ${m.id})`;
  };

  const put = (p: Person, id: string, exercises: PlannedExercise[], name = "Leg day") =>
    inject({ method: "PUT", url: `/v1/training/saved/${id}`, access: p.access, body: { name, editedAt: editedAt(), exercises } });
  const list = async (p: Person) => {
    const res = await inject({ url: "/v1/training/saved", access: p.access });
    expect(res.statusCode).toBe(200);
    return savedWorkoutListSchema.parse(res.json());
  };
  const read = async (p: Person, id: string) => {
    const res = await inject({ url: `/v1/training/saved/${id}`, access: p.access });
    expect(res.statusCode).toBe(200);
    return savedWorkoutSchema.parse(res.json());
  };
  const countOf = async (p: Person) => (await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM saved_workouts WHERE user_id = ${p.id}`)[0]?.n ?? -1;
  /** Saves `n` new workouts of `exercises` exercises each and answers their ids; each must be saved. */
  const saveNew = async (p: Person, n: number, exercises: number): Promise<string[]> => {
    const ids: string[] = [];
    for (let i = 0; i < n; i += 1) {
      const id = randomUUID();
      const res = await put(p, id, workoutOf(exercises, i), `Workout ${String(i + 1)}`);
      expect(res.statusCode, res.body).toBe(201);
      ids.push(id);
    }
    return ids;
  };

  const mine = sql`SELECT id FROM users WHERE email LIKE ${`${PREFIX}%`}`;
  const clear = async () => {
    await sql`DELETE FROM gym_members WHERE gym_id IN (SELECT id FROM gyms WHERE slug LIKE ${`${PREFIX}%`})`;
    await sql`DELETE FROM subscriptions WHERE owner_type = 'gym' AND owner_id IN (SELECT id FROM gyms WHERE slug LIKE ${`${PREFIX}%`})`;
    await sql`DELETE FROM gyms WHERE slug LIKE ${`${PREFIX}%`}`;
    await sql`DELETE FROM subscriptions WHERE owner_type = 'user' AND owner_id IN (${mine})`;
    await sql`DELETE FROM saved_workouts WHERE user_id IN (${mine})`;
    await sql`DELETE FROM saved_workout_removed_ids WHERE user_id IN (${mine})`;
    await sql`DELETE FROM users WHERE email LIKE ${`${PREFIX}%`}`;
  };

  beforeAll(async () => {
    await seed(url ?? "");
    await clear();
    app = await buildApp(loadConfig(baseEnv));
  }, 120_000);
  afterAll(async () => {
    if (app !== undefined) await app.close();
    await clear();
    await sql.end({ timeout: 5 });
  }, 60_000);

  describe("THE WORST THING: a person who pays, or whose business pays, is stopped; or what they saved while paying is lost", () => {
    it("Ravi, on KWAZO Pro, saves a third workout and one of 12 exercises, and is told 50 of 50", { timeout: 60_000 }, async () => {
      const ravi = await person("Ravi");
      await ownPlan(ravi.id, "active");
      await saveNew(ravi, 3, 12);
      expect(await countOf(ravi)).toBe(3);
      const held = await list(ravi);
      expect(held.most).toBe(PLANNED_WORKOUT_LIMITS.savedMost);
      expect(held.exercisesMost).toBe(PLANNED_WORKOUT_LIMITS.exercisesMost);
    });

    it("Asha, whose business pays (active or on its trial), saves a third workout of 6 exercises", { timeout: 60_000 }, async () => {
      const asha = await person("Asha");
      const tara = await person("Tara");
      await business("active", asha);
      await business("trialing", tara);
      for (const p of [asha, tara]) {
        await saveNew(p, 3, 6);
        expect(await countOf(p)).toBe(3);
        expect((await list(p)).most).toBe(50);
      }
    });

    it("Lena's 4 workouts of 8 exercises, saved while she paid, are all kept, listed and read back whole after her plan ends", { timeout: 60_000 }, async () => {
      const lena = await person("Lena");
      await ownPlan(lena.id, "active");
      const ids = await saveNew(lena, 4, 8);
      await endPlans(lena.id);
      const held = await list(lena);
      expect(held.savedWorkouts.map((w) => w.id).sort()).toEqual([...ids].sort());
      expect(held.most).toBe(FREE_SAVED_LIMITS.savedMost);
      expect(held.exercisesMost).toBe(FREE_SAVED_LIMITS.exercisesMost);
      for (const id of ids) expect((await read(lena, id)).exercises).toHaveLength(8);
    });

    it("Lena changes one of them: its 8 are kept or fewer saved, never 9; and no new one is saved while 2 or more are kept", { timeout: 60_000 }, async () => {
      const lena = await person("Lena");
      await ownPlan(lena.id, "active");
      const [first] = await saveNew(lena, 3, 8);
      if (first === undefined) throw new Error("no workout");
      await endPlans(lena.id);
      // Another 8, renamed: kept.
      expect((await put(lena, first, workoutOf(8, 2), "Leg day, changed")).statusCode).toBe(200);
      expect((await read(lena, first)).name).toBe("Leg day, changed");
      // 9 is past both the free plan's 5 and the 8 it held.
      const nine = await put(lena, first, workoutOf(9));
      expect(nine.statusCode).toBe(403);
      expect(savedWorkoutTooLongSchema.parse(nine.json())).toMatchObject({ error: "saved_workout_too_long", most: 5 });
      expect((await read(lena, first)).exercises).toHaveLength(8);
      // Fewer is kept, and from then on that is what it holds: 7, then 7 again, never 8.
      expect((await put(lena, first, workoutOf(7))).statusCode).toBe(200);
      expect((await put(lena, first, workoutOf(8))).statusCode).toBe(403);
      expect((await read(lena, first)).exercises).toHaveLength(7);
      // A new one, even of one exercise, waits until she keeps fewer than 2.
      const fourth = await put(lena, randomUUID(), workoutOf(1));
      expect(fourth.statusCode).toBe(409);
      expect(savedWorkoutsFullSchema.parse(fourth.json())).toMatchObject({ error: "saved_workouts_full", most: 2 });
      expect(await countOf(lena)).toBe(3);
    });
  });

  describe("the free plan: 2 saved workouts of 5 exercises", () => {
    it("Faye saves 2 workouts of 5; the third is refused with 2, a sixth exercise with 5, and nothing of either is kept", { timeout: 60_000 }, async () => {
      const faye = await person("Faye");
      const [first] = await saveNew(faye, 2, 5);
      if (first === undefined) throw new Error("no workout");
      const third = randomUUID();
      const full = await put(faye, third, workoutOf(1));
      expect(full.statusCode).toBe(409);
      expect(savedWorkoutsFullSchema.parse(full.json())).toMatchObject({ error: "saved_workouts_full", most: 2 });
      expect((await sql`SELECT 1 FROM saved_workouts WHERE id = ${third}`).length).toBe(0);
      const six = await put(faye, first, workoutOf(6));
      expect(six.statusCode).toBe(403);
      expect(savedWorkoutTooLongSchema.parse(six.json())).toMatchObject({ error: "saved_workout_too_long", most: 5 });
      expect((await read(faye, first)).exercises).toHaveLength(5);
      const held = await list(faye);
      expect([held.most, held.exercisesMost]).toEqual([2, 5]);
      // Each refusal is one the phone reads as a refusal (an error and a message), never as no answer, which it would
      // keep and say waits on the phone for ever.
      expect(apiRefusalSchema.safeParse(full.json()).success).toBe(true);
      expect(apiRefusalSchema.safeParse(six.json()).success).toBe(true);
    });

    it("a new workout of 6 with 2 saved is told it is full first, as the phone's line says: a delete is what makes room (round one L2)", { timeout: 60_000 }, async () => {
      const faye = await person("Faye");
      await saveNew(faye, 2, 2);
      const both = await put(faye, randomUUID(), workoutOf(6));
      expect(both.statusCode).toBe(409);
      expect(savedWorkoutsFullSchema.parse(both.json())).toMatchObject({ error: "saved_workouts_full", most: 2 });
      expect(await countOf(faye)).toBe(2);
    });

    it("a new workout of 6 exercises is refused, even with no other saved, and nothing is kept", { timeout: 60_000 }, async () => {
      const faye = await person("Faye");
      const id = randomUUID();
      const six = await put(faye, id, workoutOf(6));
      expect(six.statusCode).toBe(403);
      expect(six.json()).toMatchObject({ error: "saved_workout_too_long", most: 5 });
      expect(await countOf(faye)).toBe(0);
    });

    it("an exercise counted twice is two of the five: five places are what a workout holds", { timeout: 60_000 }, async () => {
      const faye = await person("Faye");
      const squats = Array.from({ length: 6 }, () => workoutOf(1)).flat();
      expect((await put(faye, randomUUID(), squats)).statusCode).toBe(403);
      expect((await put(faye, randomUUID(), squats.slice(0, 5))).statusCode).toBe(201);
    });

    it("Leo and Lee, whose businesses stopped paying, have the free plan's limits", { timeout: 60_000 }, async () => {
      const leo = await person("Leo");
      const lee = await person("Lee");
      await business("canceled", leo);
      await business("expired", lee);
      for (const p of [leo, lee]) {
        await saveNew(p, 2, 5);
        expect((await put(p, randomUUID(), workoutOf(1))).statusCode).toBe(409);
        expect(await countOf(p)).toBe(2);
      }
    });

    it("Faye pays: her third workout and her sixth exercise are saved at once", { timeout: 60_000 }, async () => {
      const faye = await person("Faye");
      const [first] = await saveNew(faye, 2, 5);
      if (first === undefined) throw new Error("no workout");
      await ownPlan(faye.id, "active");
      expect((await put(faye, randomUUID(), workoutOf(1))).statusCode).toBe(201);
      expect((await put(faye, first, workoutOf(6))).statusCode).toBe(200);
      expect((await list(faye)).most).toBe(50);
    });

    it("two new ones at the same instant with one place left: one is saved, the other refused, and 2 are kept", { timeout: 60_000 }, async () => {
      for (let round = 0; round < 3; round += 1) {
        const faye = await person("Faye");
        await saveNew(faye, 1, 2);
        const answers = await Promise.all([put(faye, randomUUID(), workoutOf(2)), put(faye, randomUUID(), workoutOf(2))]);
        expect(answers.map((a) => a.statusCode).sort()).toEqual([201, 409]);
        expect(await countOf(faye)).toBe(2);
      }
    });

    it("a delete makes room: after it a new one is saved", { timeout: 60_000 }, async () => {
      const faye = await person("Faye");
      const [first] = await saveNew(faye, 2, 3);
      if (first === undefined) throw new Error("no workout");
      expect((await inject({ method: "PUT", url: `/v1/training/saved/${randomUUID()}`, access: faye.access, body: { name: "Third", editedAt: editedAt(), exercises: workoutOf(1) } })).statusCode).toBe(409);
      expect((await api().inject({ method: "DELETE", url: `/v1/training/saved/${first}`, remoteAddress: nextIp(), cookies: { accessToken: faye.access } })).statusCode).toBe(204);
      expect((await put(faye, randomUUID(), workoutOf(1))).statusCode).toBe(201);
    });
  });
});
