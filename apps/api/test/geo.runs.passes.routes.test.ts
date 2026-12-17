// The two extra passes over running (2026-11-29), against REAL Postgres. DATABASE_URL-gated.
// First the worst thing they found: one free account holding the whole server with its runs' maths, now answered busy
// past a wait, with nothing kept and nothing counted. Then the day's new runs (security L1), a stranger's run id
// (security L5) and two run plan changes at the same instant (integrity 3).
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import postgres from "postgres";
import { RUNS_A_DAY_MOST, RUN_WORDS, type RunPlanAnswers, type SaveRunRequest } from "@app/shared";
import { buildApp } from "../src/app.js";
import { givePro } from "./givePro.js";
import { loadConfig } from "../src/config.js";
import type { EmailSender } from "../src/modules/auth/email.js";
import { createMemoryRedis } from "../src/redis.js";
import { createRunWork } from "../src/modules/geo/runWork.js";
import type { HeightAsker, HeightMap } from "../src/modules/geo/heights.adapter.js";
import { listWaitingClimbs } from "../src/modules/geo/repo.js";

const url = process.env["DATABASE_URL"];
const d = describe.skipIf(url === undefined || url === "");

const PASSWORD = "a-Perfectly-fine-pw-1"; // dummy fixture, gitleaks:allow
const baseEnv = {
  NODE_ENV: "test",
  DATABASE_URL: url ?? "",
  WEB_ORIGIN: "http://localhost:5173",
  JWT_SECRET: "run-test-secret-0123456789abcdef-32", // dummy test value, gitleaks:allow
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
const nextIp = () => `10.39.${String(Math.floor(ipCounter / 250))}.${String((ipCounter++ % 250) + 1)}`;
const cookieMap = (res: { cookies: { name: string; value: string }[] }) => Object.fromEntries(res.cookies.map((c) => [c.name, c.value]));

/** A short run north from a front door: a point a second. */
const body = (over: Partial<SaveRunRequest> = {}): SaveRunRequest => ({
  runId: randomUUID(),
  startedAt: new Date(Date.now() - 3_600_000).toISOString(),
  elapsedMs: 120_000,
  name: "Morning Run",
  effort: null,
  note: null,
  points: Array.from({ length: 121 }, (_, i): [number, number, number, number] => [i * 1000, 26.1445 + (i * 3) / 110_760, 91.7362, 5]),
  pauses: [],
  ...over,
});
const RUNNER: RunPlanAnswers = { doesRun: "yes", jog: "30plus", days: [1, 3, 5, 7], goal: "10k", weeklyM: 20_000, longestM: 8_000, race: null };

d("the two extra passes over running (real Postgres)", () => {
  const sql = postgres(url ?? "", { prepare: false, max: 5 });
  const redis = createMemoryRedis();
  // Who the height map is told each run is (security M1): a stand-in that answers at once and keeps the askers.
  const asked: (HeightAsker | undefined)[] = [];
  const heights: HeightMap = {
    heightsAt: (places, _waitMs, asker) => {
      asked.push(asker);
      return Promise.resolve(places.map(() => 10));
    },
  };
  let app: App | undefined;
  /** The same server with no turn ever free for a run's maths, as when other runs hold it. */
  let busyApp: App | undefined;
  /** The same server whose height map answers only when told: a climb waiting on it for as long as the test likes. */
  const waitingOnMap: (() => void)[] = [];
  const letMapAnswer = () => {
    for (const answer of waitingOnMap.splice(0)) answer();
  };
  const slowHeights: HeightMap = {
    heightsAt: (places) =>
      new Promise((ok) => {
        waitingOnMap.push(() => {
          ok(places.map(() => 10));
        });
      }),
  };
  let slowApp: App | undefined;
  const call = (target: App | undefined, opts: { method: "GET" | "POST" | "PUT"; url: string; body?: unknown; cookies?: Cookies; key?: string }) => {
    if (target === undefined) throw new Error("beforeAll did not build the app");
    return target.inject({
      method: opts.method,
      url: opts.url,
      remoteAddress: nextIp(),
      headers: { ...(opts.body !== undefined ? { "content-type": "application/json" } : {}), ...(opts.key !== undefined ? { "idempotency-key": opts.key } : {}) },
      cookies: opts.cookies ?? {},
      ...(opts.body !== undefined ? { payload: JSON.stringify(opts.body) } : {}),
    });
  };
  const save = (cookies: Cookies, run: SaveRunRequest, target: App | undefined = app) => call(target, { method: "POST", url: "/v1/geo/runs", body: run, cookies, key: run.runId });
  const makeUser = async (name: string): Promise<{ cookies: Cookies; id: string }> => {
    const email = `runpass-${name}@example.com`;
    expect((await call(app, { method: "POST", url: "/v1/auth/register", body: { email, password: PASSWORD, displayName: "Run Fixture" } })).statusCode).toBe(201);
    const login = await call(app, { method: "POST", url: "/v1/auth/login", body: { email, password: PASSWORD } });
    expect(login.statusCode).toBe(200);
    const id = (await sql<{ id: string }[]>`SELECT id FROM users WHERE email = ${email}`)[0]?.id;
    if (id === undefined) throw new Error(`no fixture ${name}`);
    return { cookies: cookieMap(login), id };
  };
  const runsOf = async (userId: string) => (await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM runs WHERE user_id = ${userId}`)[0]?.n ?? 0;

  const mine = sql`SELECT id FROM users WHERE email LIKE 'runpass-%@example.com'`;
  const clear = async () => {
    await sql`DELETE FROM user_achievements WHERE user_id IN (${mine})`;
    await sql`DELETE FROM user_xp WHERE user_id IN (${mine})`;
    await sql`DELETE FROM streaks WHERE user_id IN (${mine})`;
    await sql`DELETE FROM runs WHERE user_id IN (${mine})`;
    await sql`DELETE FROM run_removed_ids WHERE user_id IN (${mine})`;
    await sql`DELETE FROM run_plans WHERE user_id IN (${mine})`;
    await sql`DELETE FROM gym_members WHERE user_id IN (${mine})`;
    await sql`DELETE FROM gyms WHERE slug LIKE 'runpass-%'`;
    await sql`DELETE FROM subscriptions WHERE owner_type = 'user' AND owner_id IN (SELECT id FROM users WHERE email LIKE 'runpass-%@example.com')`;
    await sql`DELETE FROM users WHERE email LIKE 'runpass-%@example.com'`;
  };

  beforeAll(async () => {
    await clear();
    app = await buildApp(loadConfig(baseEnv), { emailSender: silentAuthSender(), redis, geo: { heights } });
    busyApp = await buildApp(loadConfig(baseEnv), { emailSender: silentAuthSender(), redis, geo: { runWork: createRunWork({ atOnce: 0, waitMs: 20 }) } });
    slowApp = await buildApp(loadConfig(baseEnv), { emailSender: silentAuthSender(), redis, geo: { heights: slowHeights, runWork: createRunWork({ waitMs: 300 }) } });
  });
  afterAll(async () => {
    await clear();
    await app?.close();
    await busyApp?.close();
    await slowApp?.close();
    await sql.end();
  });

  describe("the worst thing: one account holding the server for everybody (security H1)", () => {
    it("with no turn free, a run is answered busy, kept nowhere, and not counted against the person's day", async () => {
      const me = await makeUser("busy");
      const run = body();
      const res = await save(me.cookies, run, busyApp);
      expect(res.statusCode).toBe(429);
      expect(JSON.parse(res.body)).toMatchObject({ error: "busy", message: "Too many runs are being saved right now. Try again in a moment." });
      expect(await runsOf(me.id)).toBe(0);
      // Refused before its body was read: the day's count was never touched.
      expect(await redis.get(`rl:geo_run_day:id:${me.id}`)).toBeNull();
      // Its climb is answered the same, and the phone asks again.
      const climb = await call(busyApp, { method: "POST", url: "/v1/geo/runs/climb", body: { elapsedMs: run.elapsedMs, points: run.points, pauses: [] }, cookies: me.cookies });
      expect(climb.statusCode).toBe(429);
      // Sent again once a turn is free: saved, once.
      expect((await save(me.cookies, run)).statusCode).toBe(201);
      expect(await runsOf(me.id)).toBe(1);
    });
  });

  it("a run waiting on the height map holds no turn: another runner's run is worked out and saved meanwhile", async () => {
    const one = await makeUser("slow-one");
    const two = await makeUser("slow-two");
    const run = body();
    // One runner's summary asks for its climb, and waits on the height map well past the turn's 300 ms wait.
    const climbing = call(slowApp, { method: "POST", url: "/v1/geo/runs/climb", body: { elapsedMs: run.elapsedMs, points: run.points, pauses: [] }, cookies: one.cookies });
    await new Promise((ok) => setTimeout(ok, 500));
    // The other's run is saved (its own climb waits too, and is let go below), never answered busy.
    const saving = save(two.cookies, body(), slowApp);
    await new Promise((ok) => setTimeout(ok, 400));
    // Both are waiting on the map now, neither on a turn: the map answers them.
    expect(waitingOnMap).toHaveLength(2);
    letMapAnswer();
    expect((await saving).statusCode).toBe(201);
    expect((await climbing).statusCode).toBe(200);
  });

  it("the height map is told whether a runner is in a gym that is open, on the summary's ask, the save and the worker's (security M1)", async () => {
    const owner = await makeUser("gym-owner");
    const me = await makeUser("gym-member");
    const run = body();
    const climb = () => call(app, { method: "POST", url: "/v1/geo/runs/climb", body: { elapsedMs: run.elapsedMs, points: run.points, pauses: [] }, cookies: me.cookies });
    asked.length = 0;
    expect((await climb()).statusCode).toBe(200);
    const gym = (await sql<{ id: string }[]>`INSERT INTO gyms (slug, name, owner_user_id) VALUES ('runpass-gym', 'Runpass Gym', ${owner.id}) RETURNING id`)[0]?.id ?? "";
    await sql`INSERT INTO gym_members (gym_id, user_id) VALUES (${gym}, ${me.id})`;
    expect((await climb()).statusCode).toBe(200);
    expect((await save(me.cookies, run)).statusCode).toBe(201);
    // The worker's list of runs whose climb waited says it too (read, never worked out here: other files' runs share it).
    await sql`UPDATE runs SET climb_state = 'waiting', climb_m = NULL WHERE id = ${run.runId}`;
    expect((await listWaitingClimbs(sql, 10_000)).find((w) => w.id === run.runId)?.inGym).toBe(true);
    await sql`UPDATE runs SET climb_state = 'none' WHERE id = ${run.runId}`;
    // Removed from the gym, or the gym closed: no longer a member's.
    await sql`UPDATE gym_members SET removed_at = now() WHERE user_id = ${me.id}`;
    expect((await climb()).statusCode).toBe(200);
    await sql`UPDATE gym_members SET removed_at = NULL WHERE user_id = ${me.id}`;
    await sql`UPDATE gyms SET status = 'archived' WHERE id = ${gym}`;
    expect((await climb()).statusCode).toBe(200);
    const mineAsked = asked.filter((a) => a?.id === me.id);
    expect(mineAsked.map((a) => a?.inGym)).toEqual([false, true, true, false, false]);
  });

  it(`a person saves at most ${String(RUNS_A_DAY_MOST)} new runs a day; a run sent again is not one, and another person is not held back (security L1)`, async () => {
    const me = await makeUser("many");
    const other = await makeUser("other");
    // The day's count as if 49 had been saved already (each save is also limited to ten a minute).
    await redis.setex(`rl:geo_run_day:id:${me.id}`, 86_400, String(RUNS_A_DAY_MOST - 1));
    const last = body();
    expect((await save(me.cookies, last)).statusCode).toBe(201);
    expect((await save(me.cookies, last)).statusCode).toBe(200);
    const over = await save(me.cookies, body());
    expect(over.statusCode).toBe(429);
    expect(JSON.parse(over.body)).toMatchObject({ error: "rate_limited", message: `You have saved ${String(RUNS_A_DAY_MOST)} runs today. Your run is kept on this phone and saved tomorrow.` });
    expect(await runsOf(me.id)).toBe(1);
    expect((await save(other.cookies, body())).statusCode).toBe(201);
  });

  it("another person's run id is answered with the words every run route answers it with (security L5)", async () => {
    const runner = await makeUser("owner");
    const stranger = await makeUser("taker");
    const run = body();
    expect((await save(runner.cookies, run)).statusCode).toBe(201);
    const taken = await save(stranger.cookies, body({ runId: run.runId, name: "Not yours" }));
    const read = await call(app, { method: "GET", url: `/v1/geo/runs/${run.runId}`, cookies: stranger.cookies });
    expect(taken.statusCode).toBe(404);
    expect(read.statusCode).toBe(404);
    expect(JSON.parse(taken.body)).toMatchObject({ error: "not_found", message: RUN_WORDS.not_found });
    expect(JSON.parse(read.body)).toMatchObject({ error: "not_found", message: RUN_WORDS.not_found });
    expect((await sql<{ name: string }[]>`SELECT name FROM runs WHERE id = ${run.runId}`)[0]?.name).toBe("Morning Run");
  });

  it("two plan changes at the same instant are made one after the other: a new weekly distance always starts the plan again (integrity 3)", async () => {
    const me = await makeUser("plan");
    await givePro(sql, me.id);
    const put = (answers: RunPlanAnswers) => call(app, { method: "PUT", url: "/v1/geo/run-plan", body: answers, cookies: me.cookies });
    expect((await put(RUNNER)).statusCode).toBe(200);
    const weekAgo = new Date(Date.now() - 7 * 86_400_000);
    const kept: Date[] = [];
    // Ten rounds (each PUT is limited to 30 a minute): the plan answered, its start a week back; then at once A (a new
    // weekly distance, which starts it again) and B (only the days). In either order the start is new.
    for (let round = 0; round < 10; round++) {
      await sql`UPDATE run_plans SET answers = ${sql.json(RUNNER)}, started_at = ${weekAgo} WHERE user_id = ${me.id}`;
      const [a, b] = await Promise.all([put({ ...RUNNER, weeklyM: 25_000 }), put({ ...RUNNER, days: [2, 4, 6] })]);
      expect([a.statusCode, b.statusCode]).toEqual([200, 200]);
      kept.push((await sql<{ started_at: Date }[]>`SELECT started_at FROM run_plans WHERE user_id = ${me.id}`)[0]?.started_at ?? weekAgo);
    }
    expect(kept.filter((at) => at.getTime() <= weekAgo.getTime() + 1000)).toEqual([]);
  }, 60_000);
});
