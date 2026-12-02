// A person's own numbers for each exercise (ROADMAP Stage 5 63g), against REAL Postgres. DATABASE_URL-gated. The first
// block is the job's worst thing: a set started on somebody else's numbers, or on another exercise's. On the server that
// is one member reading or changing another's numbers, or a change landing on another exercise. Then a change and its
// read-back, sent twice, a newer and a late older one, Back to suggested, two at the same instant, an exercise the Library
// does not know, the broken requests, the database's own checks, and the write limit.
//
// Each person may write sixty a minute, so every test makes the people it needs.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import postgres from "postgres";
import { SAVED_EDITED_AHEAD, ownSetsEntrySchema, ownSetsListSchema, ownSetsWrittenSchema, workoutSaveRefusalSchema, type OwnSetsPlan, type OwnSetsEntry } from "@app/shared";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { seed } from "../src/db/seed.js";
import type { EmailSender } from "../src/modules/auth/email.js";

const url = process.env["DATABASE_URL"];
const d = describe.skipIf(url === undefined || url === "");

const PASSWORD = "a-Perfectly-fine-pw-1"; // dummy fixture, gitleaks:allow
const NOW = new Date("2026-12-02T12:00:00.000Z");

const baseEnv = {
  NODE_ENV: "test",
  DATABASE_URL: url ?? "",
  WEB_ORIGIN: "http://localhost:5173",
  JWT_SECRET: "training-test-secret-0123456789ab-32", // dummy test value, gitleaks:allow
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
const nextIp = () => `10.63.${String(Math.floor(ipCounter / 250))}.${String((ipCounter++ % 250) + 1)}`;
const cookieMap = (res: { cookies: { name: string; value: string }[] }) => Object.fromEntries(res.cookies.map((c) => [c.name, c.value]));

const edited = (minutesBeforeNow: number) => new Date(NOW.getTime() - minutesBeforeNow * 60_000).toISOString();

/** 4 × 8 at 20 kg, the last with no rest. */
const squat4x8: OwnSetsPlan = {
  measuredIn: "reps",
  sets: [
    { target: 8, weightGrams: 20_000, restSeconds: 90 },
    { target: 8, weightGrams: 20_000, restSeconds: 90 },
    { target: 8, weightGrams: 22_500, restSeconds: 90 },
    { target: 6, weightGrams: 22_500, restSeconds: null },
  ],
};
/** 2 × 45 s. */
const plank2x45: OwnSetsPlan = { measuredIn: "time", sets: [{ target: 45, weightGrams: null, restSeconds: 30 }, { target: 45, weightGrams: null, restSeconds: 30 }] };
/** 5 × 5, somebody else's. */
const squat5x5: OwnSetsPlan = { measuredIn: "reps", sets: Array.from({ length: 5 }, () => ({ target: 5, weightGrams: 60_000, restSeconds: 180 })) };

d("a person's own numbers for each exercise (real Postgres)", () => {
  const sql = postgres(url ?? "", { prepare: false, max: 5 });
  let app: App | undefined;
  const api = (): App => {
    if (app === undefined) throw new Error("beforeAll did not build the app");
    return app;
  };

  let people = 0;
  const person = async (): Promise<Person> => {
    const email = `ownsets-${String(people++)}-${randomUUID().slice(0, 8)}@example.com`;
    const inject = (path: string, b: unknown) =>
      api().inject({ method: "POST", url: path, remoteAddress: nextIp(), headers: { "content-type": "application/json" }, payload: JSON.stringify(b) });
    expect((await inject("/v1/auth/register", { email, password: PASSWORD, displayName: "Own Sets Fixture" })).statusCode).toBe(201);
    const login = await inject("/v1/auth/login", { email, password: PASSWORD });
    expect(login.statusCode).toBe(200);
    const id = (await sql<{ id: string }[]>`SELECT id FROM users WHERE email = ${email}`)[0]?.id;
    if (id === undefined) throw new Error(`no fixture ${email}`);
    return { cookies: cookieMap(login), id };
  };

  const call = (method: "GET" | "PUT", who: Person | null, path: string, payload?: unknown, address: string = nextIp()) =>
    api().inject({
      method,
      url: path,
      remoteAddress: address,
      ...(payload === undefined ? {} : { headers: { "content-type": "application/json" }, payload: JSON.stringify(payload) }),
      ...(who === null ? {} : { cookies: who.cookies }),
    });
  const put = (who: Person | null, exercise: string, plan: OwnSetsPlan | null, editedAt = edited(10), address?: string) =>
    call("PUT", who, `/v1/training/own-sets/${exercise}`, { editedAt, plan }, address);
  const putRaw = (who: Person, exercise: string, b: unknown) => call("PUT", who, `/v1/training/own-sets/${exercise}`, b);
  const list = async (who: Person): Promise<OwnSetsEntry[]> => {
    const res = await call("GET", who, "/v1/training/own-sets");
    expect(res.statusCode).toBe(200);
    return ownSetsListSchema.parse(res.json()).ownSets.map((e) => ownSetsEntrySchema.parse(e));
  };
  /** Every row kept for the person, as the table holds it. */
  const rows = async (who: Person) =>
    await sql<{ slug: string; measured_in: string | null; sets: unknown; edited_at: Date }[]>`
      SELECT e.slug, o.measured_in, o.sets, o.edited_at FROM own_exercise_sets o JOIN exercises e ON e.id = o.exercise_id
      WHERE o.user_id = ${who.id} ORDER BY e.slug`;
  const exerciseId = async (slug: string) => (await sql<{ id: string }[]>`SELECT id FROM exercises WHERE slug = ${slug}`)[0]?.id ?? "";

  const mine = sql`SELECT id FROM users WHERE email LIKE 'ownsets-%@example.com'`;
  const clear = async () => {
    await sql`DELETE FROM own_exercise_sets WHERE user_id IN (${mine})`;
    await sql`DELETE FROM users WHERE email LIKE 'ownsets-%@example.com'`;
  };

  beforeAll(async () => {
    await seed(url ?? "");
    await clear();
    app = await buildApp(loadConfig(baseEnv), { emailSender: silentAuthSender(), training: { now: () => NOW } });
  }, 120_000);
  afterAll(async () => {
    await clear();
    await app?.close();
    await sql.end();
  });

  describe("the worst thing: a set started on somebody else's numbers, or on another exercise's", () => {
    it("one member never reads another's numbers, and a change from another member never touches them", async () => {
      const [a, b] = [await person(), await person()];
      expect((await put(a, "squat", squat4x8)).statusCode).toBe(201);
      const before = await rows(a);
      expect(before.map((r) => r.slug)).toEqual(["squat"]);

      // b sees nothing of a's.
      expect(await list(b)).toEqual([]);
      // b's change to the same exercise, even a newer one, is b's own: a's row is kept as it was.
      const fromB = await put(b, "squat", squat5x5, edited(1));
      expect(fromB.statusCode).toBe(201);
      expect(await rows(a)).toEqual(before);
      expect((await list(a)).map((e) => e.plan)).toEqual([squat4x8]);
      expect((await list(b)).map((e) => e.plan)).toEqual([squat5x5]);
      // b going back to the Library's numbers leaves a's too.
      expect((await put(b, "squat", null, edited(0))).statusCode).toBe(200);
      expect(await rows(a)).toEqual(before);
      expect((await list(b)).map((e) => e.plan)).toEqual([null]);
    });

    it("numbers are kept under the exercise they were sent for, never another", async () => {
      const a = await person();
      expect((await put(a, "squat", squat4x8)).statusCode).toBe(201);
      expect((await put(a, "plank", plank2x45)).statusCode).toBe(201);
      const listed = await list(a);
      expect(listed.map((e) => [e.exercise, e.plan])).toEqual([
        ["plank", plank2x45],
        ["squat", squat4x8],
      ]);
      // A change to one leaves the other as it was.
      expect((await put(a, "squat", null, edited(5))).statusCode).toBe(200);
      expect((await list(a)).map((e) => [e.exercise, e.plan])).toEqual([
        ["plank", plank2x45],
        ["squat", null],
      ]);
    });

    it("two members setting one exercise at the same instant each keep their own", async () => {
      for (let round = 0; round < 5; round++) {
        const [a, b] = [await person(), await person()];
        const [ra, rb] = await Promise.all([put(a, "squat", squat4x8, edited(2)), put(b, "squat", squat5x5, edited(1))]);
        expect([ra.statusCode, rb.statusCode]).toEqual([201, 201]);
        expect((await list(a)).map((e) => e.plan)).toEqual([squat4x8]);
        expect((await list(b)).map((e) => e.plan)).toEqual([squat5x5]);
      }
    });
  });

  describe("a change", () => {
    it("is 201 the first time and reads back exactly as sent; sent twice it is one, answered unchanged", async () => {
      const a = await person();
      const at = edited(10);
      const first = await put(a, "squat", squat4x8, at);
      expect(first.statusCode).toBe(201);
      expect(ownSetsWrittenSchema.parse(first.json())).toEqual({ exercise: "squat", status: "created", editedAt: at });
      const again = await put(a, "squat", squat4x8, at);
      expect(again.statusCode).toBe(200);
      expect(ownSetsWrittenSchema.parse(again.json())).toEqual({ exercise: "squat", status: "unchanged", editedAt: at });
      expect(await list(a)).toEqual([{ exercise: "squat", editedAt: at, plan: squat4x8 }]);
      expect(await rows(a)).toHaveLength(1);
    });

    it("a newer change replaces it; an older one that arrives late keeps nothing and is told the newer time", async () => {
      const a = await person();
      expect((await put(a, "squat", squat4x8, edited(10))).statusCode).toBe(201);
      const newer = await put(a, "squat", squat5x5, edited(5));
      expect(ownSetsWrittenSchema.parse(newer.json())).toMatchObject({ status: "updated", editedAt: edited(5) });
      const late = await put(a, "squat", squat4x8, edited(8));
      expect(late.statusCode).toBe(200);
      expect(ownSetsWrittenSchema.parse(late.json())).toEqual({ exercise: "squat", status: "unchanged", editedAt: edited(5) });
      expect((await list(a)).map((e) => e.plan)).toEqual([squat5x5]);
    });

    it("back to the Library's numbers is kept with its time, so an older change on its way never brings the old numbers back", async () => {
      const a = await person();
      expect((await put(a, "squat", squat4x8, edited(10))).statusCode).toBe(201);
      expect((await put(a, "squat", null, edited(4))).statusCode).toBe(200);
      expect(await list(a)).toEqual([{ exercise: "squat", editedAt: edited(4), plan: null }]);
      const r = await rows(a);
      expect([r[0]?.measured_in, r[0]?.sets]).toEqual([null, null]);
      expect(ownSetsWrittenSchema.parse((await put(a, "squat", squat4x8, edited(6))).json()).status).toBe("unchanged");
      expect((await list(a)).map((e) => e.plan)).toEqual([null]);
      // A newer change after it is kept.
      expect(ownSetsWrittenSchema.parse((await put(a, "squat", squat5x5, edited(1))).json()).status).toBe("updated");
      expect((await list(a)).map((e) => e.plan)).toEqual([squat5x5]);
    });

    it("two changes from two phones at the same instant: the newer is kept, whichever lands first", async () => {
      for (let round = 0; round < 10; round++) {
        const a = await person();
        const sends = [() => put(a, "squat", squat4x8, edited(3)), () => put(a, "squat", squat5x5, edited(2))];
        const answers = await Promise.all((round % 2 === 0 ? sends : [...sends].reverse()).map((send) => send()));
        expect(answers.every((r) => r.statusCode === 200 || r.statusCode === 201)).toBe(true);
        expect((await list(a)).map((e) => [e.editedAt, e.plan])).toEqual([[edited(2), squat5x5]]);
      }
    });

    it("a time exercise's numbers are kept in time, as sent: never as reps", async () => {
      const a = await person();
      expect((await put(a, "plank", plank2x45)).statusCode).toBe(201);
      const r = await rows(a);
      expect(r[0]?.measured_in).toBe("time");
      expect((await list(a))[0]?.plan).toEqual(plank2x45);
    });

    it("an exercise the Library never had refuses the change with its id word and keeps nothing", async () => {
      const a = await person();
      const res = await put(a, "not_an_exercise_here", squat4x8);
      expect(res.statusCode).toBe(422);
      expect(workoutSaveRefusalSchema.parse(res.json())).toMatchObject({ error: "unknown_exercise", exercises: ["not_an_exercise_here"] });
      expect(await rows(a)).toEqual([]);
    });

    it("a body the shape refuses is 400, naming its fields, and keeps nothing", async () => {
      const a = await person();
      const set = { target: 8, weightGrams: null, restSeconds: 60 };
      const bad: unknown[] = [
        { editedAt: edited(1) },
        { editedAt: edited(1), plan: { measuredIn: "reps", sets: [] } },
        { editedAt: edited(1), plan: { measuredIn: "reps", sets: Array.from({ length: 11 }, () => set) } },
        { editedAt: edited(1), plan: { measuredIn: "reps", sets: [{ ...set, target: 1001 }] } },
        { editedAt: edited(1), plan: { measuredIn: "time", sets: [{ ...set, target: 4 * 3600 + 1 }] } },
        { editedAt: edited(1), plan: { measuredIn: "minutes", sets: [set] } },
        { editedAt: edited(1), plan: { measuredIn: "reps", sets: [{ ...set, weightGrams: 0 }] } },
        { editedAt: edited(1), plan: { measuredIn: "reps", sets: [{ ...set, restSeconds: 3601 }] } },
        { editedAt: edited(1), plan: { measuredIn: "reps", sets: [set], userId: a.id } },
        { editedAt: edited(1), plan: null, exercise: "plank" },
        { editedAt: "2026-12-02T11:00:00.0001Z", plan: null },
        { editedAt: "yesterday", plan: null },
      ];
      for (const b of bad) {
        const res = await putRaw(a, "squat", b);
        expect(res.statusCode, JSON.stringify(b)).toBe(400);
        expect(res.json()).toMatchObject({ error: "validation_error" });
      }
      expect(await rows(a)).toEqual([]);
    });

    it("the edges are kept: 1,000 reps, 4 hours, 10 sets, an hour's rest", async () => {
      const a = await person();
      const ten: OwnSetsPlan = { measuredIn: "reps", sets: Array.from({ length: 10 }, () => ({ target: 1000, weightGrams: 1_000_000, restSeconds: 3600 })) };
      expect((await put(a, "squat", ten)).statusCode).toBe(201);
      expect((await put(a, "plank", { measuredIn: "time", sets: [{ target: 4 * 3600, weightGrams: null, restSeconds: 0 }] })).statusCode).toBe(201);
      expect((await list(a)).map((e) => e.plan?.sets.length)).toEqual([1, 10]);
    });

    it("a change made later than the server's clock is refused with its own word and the server's time", async () => {
      const a = await person();
      const ahead = await put(a, "squat", squat4x8, new Date(NOW.getTime() + 5 * 60_000 + 1000).toISOString());
      expect(ahead.statusCode).toBe(400);
      expect(ahead.json()).toMatchObject({ error: SAVED_EDITED_AHEAD, serverTime: NOW.toISOString() });
      expect(await rows(a)).toEqual([]);
      expect((await put(a, "squat", squat4x8, new Date(NOW.getTime() + 4 * 60_000).toISOString())).statusCode).toBe(201);
    });

    it("a broken exercise word is 400", async () => {
      const a = await person();
      for (const word of ["Squat", "squat-1", "_squat", "x".repeat(61)]) expect((await put(a, word, squat4x8)).statusCode, word).toBe(400);
    });

    it("nobody signed in gets 401 from both routes", async () => {
      expect((await call("GET", null, "/v1/training/own-sets")).statusCode).toBe(401);
      expect((await put(null, "squat", squat4x8)).statusCode).toBe(401);
    });

    it("sixty changes a minute for a person, never counted by address", async () => {
      const [a, b] = [await person(), await person()];
      const address = "10.63.250.1";
      for (let i = 0; i < 60; i++) expect((await put(a, "squat", squat4x8, edited(60 - i), address)).statusCode).toBeLessThan(300);
      expect((await put(a, "squat", squat5x5, edited(0), address)).statusCode).toBe(429);
      // Somebody else at the same address is not held back, and the person may still read.
      expect((await put(b, "squat", squat5x5, edited(1), address)).statusCode).toBe(201);
      expect((await list(a)).map((e) => e.plan)).toEqual([squat4x8]);
    });
  });

  describe("the database's own checks, whoever writes", () => {
    it("refuses sets that are not a list of 1 to 10, numbers without a unit, a unit without numbers, and an unknown unit", async () => {
      const a = await person();
      const squat = await exerciseId("squat");
      const set = { target: 8, weightGrams: null, restSeconds: 60 };
      const one = [set];
      const refused = [
        sql`INSERT INTO own_exercise_sets (user_id, exercise_id, measured_in, sets, edited_at) VALUES (${a.id}, ${squat}, 'reps', ${sql.json([])}, now())`,
        sql`INSERT INTO own_exercise_sets (user_id, exercise_id, measured_in, sets, edited_at) VALUES (${a.id}, ${squat}, 'reps', ${sql.json(Array.from({ length: 11 }, () => set))}, now())`,
        sql`INSERT INTO own_exercise_sets (user_id, exercise_id, measured_in, sets, edited_at) VALUES (${a.id}, ${squat}, 'reps', '7'::jsonb, now())`,
        sql`INSERT INTO own_exercise_sets (user_id, exercise_id, measured_in, sets, edited_at) VALUES (${a.id}, ${squat}, NULL, ${sql.json(one)}, now())`,
        sql`INSERT INTO own_exercise_sets (user_id, exercise_id, measured_in, sets, edited_at) VALUES (${a.id}, ${squat}, 'reps', NULL, now())`,
        sql`INSERT INTO own_exercise_sets (user_id, exercise_id, measured_in, sets, edited_at) VALUES (${a.id}, ${squat}, 'minutes', ${sql.json(one)}, now())`,
      ];
      for (const q of refused) await expect(q).rejects.toMatchObject({ code: "23514" });
      expect(await rows(a)).toEqual([]);
      await sql`INSERT INTO own_exercise_sets (user_id, exercise_id, measured_in, sets, edited_at) VALUES (${a.id}, ${squat}, 'reps', ${sql.json(one)}, now())`;
      await expect(sql`INSERT INTO own_exercise_sets (user_id, exercise_id, measured_in, sets, edited_at) VALUES (${a.id}, ${squat}, NULL, NULL, now())`).rejects.toMatchObject({ code: "23505" });
    });

    it("a row the shared schema cannot read is left out of the list, never sent, and the rest are", async () => {
      const a = await person();
      expect((await put(a, "plank", plank2x45)).statusCode).toBe(201);
      await sql`INSERT INTO own_exercise_sets (user_id, exercise_id, measured_in, sets, edited_at)
                VALUES (${a.id}, ${await exerciseId("squat")}, 'reps', ${sql.json([{ target: "eight" }])}, now())`;
      expect((await list(a)).map((e) => e.exercise)).toEqual(["plank"]);
    });
  });
});
