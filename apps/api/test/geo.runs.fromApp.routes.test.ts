// A run from a watch, brought in through Health Connect (ROADMAP Stage 5 job 40a), against REAL Postgres. DATABASE_URL-gated.
// The first block is the job's worst thing: one run counted twice, so a person's totals, records and their gym's
// board show distance they never ran (a watch's run that Garmin Connect and Strava both put into Health Connect; a run
// recorded in KWAZO and on a watch at once, whichever arrives first; two copies sent at the same instant). Then a
// stranger, what a run with no route and a run with its route keep and show, what is refused, and a deleted run.
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import postgres from "postgres";
import { z } from "zod";
import { APP_RUN_SENDS_A_DAY_MOST, runDetailSchema, runPageSchema, saveAppRunResponseSchema, saveRunResponseSchema, type SaveAppRunRequest, type SaveRunRequest } from "@app/shared";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import type { EmailSender } from "../src/modules/auth/email.js";
import type { HeightMap } from "../src/modules/geo/heights.adapter.js";
import { createMemoryRedis } from "../src/redis.js";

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
/** A body of nothing but names no route knows, up to `bytes` long. */
const onlyNames = (bytes: number): string => {
  const names: string[] = [];
  for (let i = 0, size = 2; size + 14 < bytes; i++) {
    const one = `"k${String(i)}":1`;
    names.push(one);
    size += one.length + 1;
  }
  return `{${names.join(",")}}`;
};
type Cookies = Record<string, string>;

const silentAuthSender = (): EmailSender => ({
  sendVerificationEmail: () => Promise.resolve(),
  sendPasswordResetEmail: () => Promise.resolve(),
  sendSignInCodeEmail: () => Promise.resolve(),
});

let ipCounter = 0;
const nextIp = () => `10.41.${String(Math.floor(ipCounter / 250))}.${String((ipCounter++ % 250) + 1)}`;
const cookieMap = (res: { cookies: { name: string; value: string }[] }) => Object.fromEntries(res.cookies.map((c) => [c.name, c.value]));

const RAD = Math.PI / 180;
/** A route going north at `mps` metres a second, one place a second. */
function northRoute(seconds: number, mps: number): SaveAppRunRequest["points"] {
  const points: SaveAppRunRequest["points"] = [];
  for (let i = 0; i <= seconds; i++) points.push([i * 1000, 26.1445 + (i * mps) / 110_760, 91.7362 + 0.00001 * Math.sin(i * RAD * 7), 5]);
  return points;
}

/** Two real runs from Garmin watches (msimms/TestFilesForFitnessApps, MIT, as 37f-i kept them): each watch's own
 *  average and highest heart rate, and its readings. */
const realRuns = z
  .object({ runs: z.array(z.object({ file: z.string(), totalS: z.number(), garminAvg: z.number(), garminMax: z.number(), heart: z.array(z.tuple([z.number(), z.number()])) })) })
  .parse(JSON.parse(readFileSync(new URL("../../../packages/shared/test/real-heart-runs.json", import.meta.url), "utf8")));

const HOUR = 3_600_000;
/** Thirty minutes from Garmin Connect with no route, 5 km, started `agoMs` before now. */
const garminRun = (agoMs: number, over: Partial<SaveAppRunRequest> = {}): SaveAppRunRequest => ({
  runId: randomUUID(),
  startedAt: new Date(Date.now() - agoMs).toISOString(),
  elapsedMs: 1_800_000,
  name: "Guwahati Running",
  points: [],
  pauses: [],
  app: { id: "com.garmin.android.apps.connectmobile", name: "Garmin Connect" },
  treadmill: false,
  distanceM: 5000,
  kcal: 380,
  ...over,
});
/** The same run as Strava put it into Health Connect: its own id, its route, a few seconds apart. */
const stravaCopy = (of: SaveAppRunRequest): SaveAppRunRequest => ({
  ...of,
  runId: randomUUID(),
  startedAt: new Date(new Date(of.startedAt).getTime() + 4000).toISOString(),
  elapsedMs: of.elapsedMs - 6000,
  name: "Morning Run",
  points: northRoute(Math.floor((of.elapsedMs - 6000) / 1000), 2.75),
  app: { id: "com.strava", name: "Strava" },
});
/** Thirty minutes recorded in KWAZO, started `agoMs` before now. */
const kwazoRun = (agoMs: number, over: Partial<SaveRunRequest> = {}): SaveRunRequest => ({
  runId: randomUUID(),
  startedAt: new Date(Date.now() - agoMs).toISOString(),
  elapsedMs: 1_800_000,
  name: "Morning Run",
  effort: null,
  note: null,
  points: northRoute(1800, 2.75),
  pauses: [],
  ...over,
});

d("a run from a watch through Health Connect (real Postgres)", () => {
  const sql = postgres(url ?? "", { prepare: false, max: 5 });
  const redis = createMemoryRedis();
  let app: App | undefined;
  /** A second copy of the server on the same database, as when two run at once: each works on one run at a time, so
   *  two runs sent to one server never meet, and only two servers race. */
  let other: App | undefined;
  const api = (on: "one" | "other" = "one"): App => {
    const picked = on === "one" ? app : other;
    if (picked === undefined) throw new Error("beforeAll did not build the app");
    return picked;
  };
  const inject = (opts: { method: "GET" | "POST" | "PATCH" | "DELETE"; url: string; body?: unknown; cookies?: Cookies; key?: string; on?: "one" | "other" }) =>
    api(opts.on).inject({
      method: opts.method,
      url: opts.url,
      remoteAddress: nextIp(),
      headers: {
        ...(opts.body !== undefined ? { "content-type": "application/json" } : {}),
        ...(opts.key !== undefined ? { "idempotency-key": opts.key } : {}),
      },
      cookies: opts.cookies ?? {},
      ...(opts.body !== undefined ? { payload: JSON.stringify(opts.body) } : {}),
    });
  /** Sends each at the same instant: every save first reads the deleted runs, so each is held there until all have
   *  arrived, and all are let go together. */
  const atOnce = async <T>(sends: (() => Promise<T>)[]): Promise<T[]> => {
    let answers: Promise<T[]> | undefined;
    await sql.begin(async (tx) => {
      await tx`LOCK TABLE run_removed_ids IN ACCESS EXCLUSIVE MODE`;
      answers = Promise.all(sends.map((go) => go()));
      for (let i = 0; i < 300; i++) {
        const [held] = await sql<{ n: number }[]>`
          SELECT count(*)::int AS n FROM pg_stat_activity
          WHERE wait_event_type = 'Lock' AND datname = current_database() AND query ILIKE '%run_removed_ids%'`;
        if ((held?.n ?? 0) >= sends.length) break;
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
    });
    if (answers === undefined) throw new Error("nothing was sent");
    return await answers;
  };
  const send = (cookies: Cookies, run: SaveAppRunRequest, on: "one" | "other" = "one") => inject({ method: "POST", url: "/v1/geo/runs/from-app", body: run, cookies, key: run.runId, on });
  const sent = async (cookies: Cookies, run: SaveAppRunRequest, status = 201) => {
    const res = await send(cookies, run);
    expect(res.statusCode, res.body).toBe(status);
    return saveAppRunResponseSchema.parse(JSON.parse(res.body));
  };
  const savedApp = async (cookies: Cookies, run: SaveAppRunRequest) => {
    const answer = await sent(cookies, run);
    if (answer.status === "overlaps") throw new Error("expected the run saved");
    return answer.run;
  };
  const savedKwazo = async (cookies: Cookies, run: SaveRunRequest, status = 201) => {
    const res = await inject({ method: "POST", url: "/v1/geo/runs", body: run, cookies, key: run.runId });
    expect(res.statusCode, res.body).toBe(status);
    return saveRunResponseSchema.parse(JSON.parse(res.body)).run;
  };
  const yours = async (cookies: Cookies) => {
    const res = await inject({ method: "GET", url: "/v1/geo/runs?limit=50", cookies });
    expect(res.statusCode).toBe(200);
    return runPageSchema.parse(JSON.parse(res.body));
  };
  const detail = async (cookies: Cookies, id: string) => {
    const res = await inject({ method: "GET", url: `/v1/geo/runs/${id}`, cookies });
    expect(res.statusCode, res.body).toBe(200);
    return runDetailSchema.parse((JSON.parse(res.body) as { run: unknown }).run);
  };

  let made = 0;
  const makeUser = async (): Promise<{ cookies: Cookies; id: string }> => {
    const email = `runapp-${String(made++)}@example.com`;
    expect((await inject({ method: "POST", url: "/v1/auth/register", body: { email, password: PASSWORD, displayName: "Watch Fixture" } })).statusCode).toBe(201);
    const login = await inject({ method: "POST", url: "/v1/auth/login", body: { email, password: PASSWORD } });
    expect(login.statusCode).toBe(200);
    const id = (await sql<{ id: string }[]>`SELECT id FROM users WHERE email = ${email}`)[0]?.id;
    if (id === undefined) throw new Error(`no fixture ${email}`);
    return { cookies: cookieMap(login), id };
  };
  const rowsOf = async (userId: string) => await sql<{ id: string; source: string; from_app: string | null }[]>`SELECT id, source, from_app FROM runs WHERE user_id = ${userId} ORDER BY started_at, id`;

  const mine = sql`SELECT id FROM users WHERE email LIKE 'runapp-%@example.com'`;
  const clear = async () => {
    await sql`DELETE FROM user_achievements WHERE user_id IN (${mine})`;
    await sql`DELETE FROM user_xp WHERE user_id IN (${mine})`;
    await sql`DELETE FROM streaks WHERE user_id IN (${mine})`;
    await sql`DELETE FROM runs WHERE user_id IN (${mine})`;
    await sql`DELETE FROM run_removed_ids WHERE user_id IN (${mine})`;
    await sql`DELETE FROM user_fitness_profiles WHERE user_id IN (${mine})`;
    await sql`DELETE FROM users WHERE email LIKE 'runapp-%@example.com'`;
  };

  beforeAll(async () => {
    await clear();
    // A height map with no heights: the climb is not this file's, and no save waits on the internet.
    const heights: HeightMap = { heightsAt: (places) => Promise.resolve(places.map(() => null)) };
    app = await buildApp(loadConfig(baseEnv), { emailSender: silentAuthSender(), redis, geo: { heights } });
    other = await buildApp(loadConfig(baseEnv), { emailSender: silentAuthSender(), redis, geo: { heights } });
  }, 60_000);
  afterAll(async () => {
    await clear();
    await app?.close();
    await other?.close();
    await sql.end();
  }, 60_000);

  describe("the worst thing: one run counted twice", () => {
    it("Garmin Connect's and Strava's copies of one run: the second is the same run, and Your runs counts 5 km once", async () => {
      const runner = await makeUser();
      const garmin = garminRun(2 * HOUR);
      const first = await savedApp(runner.cookies, garmin);
      const second = await sent(runner.cookies, stravaCopy(garmin), 200);
      expect(second).toEqual({ status: "overlaps", runId: first.id });
      const page = await yours(runner.cookies);
      expect(page.total).toEqual({ runs: 1, distanceM: 5000 });
      expect((await rowsOf(runner.id)).map((r) => r.from_app)).toEqual(["Garmin Connect"]);
    });

    it("a run recorded in KWAZO first, the watch's copy after: the copy is not kept", async () => {
      const runner = await makeUser();
      const own = await savedKwazo(runner.cookies, kwazoRun(3 * HOUR));
      const copy = garminRun(3 * HOUR - 30_000);
      expect(await sent(runner.cookies, copy, 200)).toEqual({ status: "overlaps", runId: own.id });
      expect((await yours(runner.cookies)).total.runs).toBe(1);
      expect((await rowsOf(runner.id)).map((r) => r.source)).toEqual(["mobile"]);
    });

    it("the watch's copy first, KWAZO's own run after (sent late from the phone): KWAZO's is kept, and the copy never comes back", async () => {
      const runner = await makeUser();
      const copy = garminRun(4 * HOUR);
      await savedApp(runner.cookies, copy);
      const own = await savedKwazo(runner.cookies, kwazoRun(4 * HOUR - 20_000));
      expect((await rowsOf(runner.id)).map((r) => r.id)).toEqual([own.id]);
      expect((await yours(runner.cookies)).total.runs).toBe(1);
      // Read again from Health Connect on the next open: the copy stays out.
      const again = await send(runner.cookies, copy);
      expect(again.statusCode, again.body).toBe(410);
      expect((await rowsOf(runner.id)).map((r) => r.id)).toEqual([own.id]);
    });

    // Round one, H1: a short run inside a long one is two runs, whichever comes first, and neither takes the other's
    // place. Before, the watch's hour was not kept, or was deleted for good, with 3 minutes left in its place.
    it("a 3-minute run recorded in KWAZO, then the watch's hour-long 10 km run that holds it: both kept", async () => {
      const runner = await makeUser();
      const own = await savedKwazo(runner.cookies, kwazoRun(5 * HOUR - 20 * 60_000, { elapsedMs: 180_000, points: northRoute(180, 2.75) }));
      const long = await savedApp(runner.cookies, garminRun(5 * HOUR, { elapsedMs: 3_600_000, distanceM: 10_000, kcal: 700 }));
      expect((await rowsOf(runner.id)).map((r) => r.id).sort()).toEqual([own.id, long.id].sort());
      expect((await yours(runner.cookies)).total.runs).toBe(2);
    });

    it("the watch's hour-long 10 km run, then a 3-minute run recorded in KWAZO inside it: both kept, the watch's never deleted", async () => {
      const runner = await makeUser();
      const watch = garminRun(6 * HOUR, { elapsedMs: 3_600_000, distanceM: 10_000, kcal: 700 });
      const long = await savedApp(runner.cookies, watch);
      const own = await savedKwazo(runner.cookies, kwazoRun(6 * HOUR - 20 * 60_000, { elapsedMs: 180_000, points: northRoute(180, 2.75) }));
      expect((await rowsOf(runner.id)).map((r) => r.id).sort()).toEqual([own.id, long.id].sort());
      const total = (await yours(runner.cookies)).total;
      expect(total.runs).toBe(2);
      // The watch's 10 km are counted, with the 3 minutes recorded in KWAZO beside them.
      expect(total.distanceM).toBeGreaterThan(10_000);
      // Read again from Health Connect on the next open: answered as kept, and still two.
      const again = await send(runner.cookies, watch);
      expect(again.statusCode, again.body).toBe(200);
      expect((await rowsOf(runner.id)).length).toBe(2);
    });

    it("two copies sent at the same instant, to two servers: exactly one is kept", async () => {
      const runner = await makeUser();
      const garmin = garminRun(5 * HOUR);
      const strava = stravaCopy(garmin);
      const answers = await atOnce([() => send(runner.cookies, garmin), () => send(runner.cookies, strava, "other")]);
      expect(answers.map((a) => a.statusCode).sort()).toEqual([200, 201]);
      const said = answers.map((a) => saveAppRunResponseSchema.parse(JSON.parse(a.body)).status).sort();
      expect(said).toEqual(["created", "overlaps"]);
      expect((await rowsOf(runner.id)).length).toBe(1);
    });

    it("a KWAZO run and a watch's copy sent at the same instant, to two servers: KWAZO's alone is kept", async () => {
      const runner = await makeUser();
      const own = kwazoRun(6 * HOUR);
      const copy = garminRun(6 * HOUR + 10_000);
      await atOnce([() => inject({ method: "POST", url: "/v1/geo/runs", body: own, cookies: runner.cookies, key: own.runId }), () => send(runner.cookies, copy, "other")]);
      expect((await rowsOf(runner.id)).map((r) => r.id)).toEqual([own.runId]);
    });

    it("the same copy read again: answered as sent, one row", async () => {
      const runner = await makeUser();
      const garmin = garminRun(7 * HOUR);
      const first = await savedApp(runner.cookies, garmin);
      const again = await sent(runner.cookies, garmin, 200);
      expect(again.status).toBe("duplicate");
      expect(again.status === "duplicate" ? again.run.id : null).toBe(first.id);
      expect((await rowsOf(runner.id)).length).toBe(1);
    });

    // Two runs, not one: they share less than half of the shorter one's time.
    it.each<[string, number, number]>([
      ["a run straight after another (a warm-up recorded apart)", 30 * 60_000, 20 * 60_000],
      ["a run that overlaps the one before by five minutes", 25 * 60_000, 20 * 60_000],
      ["a run the next morning", 24 * HOUR, 30 * 60_000],
    ])("%s: both are kept", async (_name, gapMs, secondMs) => {
      const runner = await makeUser();
      const first = garminRun(30 * HOUR);
      await savedApp(runner.cookies, first);
      const second = garminRun(30 * HOUR - gapMs, { elapsedMs: secondMs, distanceM: 3000 });
      await savedApp(runner.cookies, second);
      expect((await yours(runner.cookies)).total).toEqual({ runs: 2, distanceM: 8000 });
    });

    it("somebody else's run at the same time stops nothing: each keeps their own", async () => {
      const one = await makeUser();
      const other = await makeUser();
      const garmin = garminRun(8 * HOUR);
      await savedApp(one.cookies, garmin);
      await savedApp(other.cookies, { ...garmin, runId: randomUUID() });
      expect((await rowsOf(one.id)).length).toBe(1);
      expect((await rowsOf(other.id)).length).toBe(1);
    });
  });

  // The two extra passes over watch data (40f): what the server remembers of a run once it is gone, or gave way.
  describe("a deleted run never comes back, and a real one is never lost", () => {
    const remove = (cookies: Cookies, id: string, on: "one" | "other" = "one") => inject({ method: "DELETE", url: `/v1/geo/runs/${id}`, cookies, on });
    const streakOf = async (userId: string) => (await sql<{ current: number }[]>`SELECT current FROM streaks WHERE user_id = ${userId}`)[0]?.current ?? 0;
    const xpOf = async (userId: string) => (await sql<{ total_xp: number }[]>`SELECT total_xp FROM user_xp WHERE user_id = ${userId}`)[0]?.total_xp ?? 0;

    it("Garmin's run deleted, then Strava's copy of it: 410, and Your runs stays empty (H1)", async () => {
      const runner = await makeUser();
      const garmin = garminRun(2 * HOUR);
      await savedApp(runner.cookies, garmin);
      expect((await remove(runner.cookies, garmin.runId)).statusCode).toBe(204);
      const copy = await send(runner.cookies, stravaCopy(garmin));
      expect(copy.statusCode, copy.body).toBe(410);
      expect(await rowsOf(runner.id)).toEqual([]);
      // Another run that day is another run.
      await savedApp(runner.cookies, garminRun(4 * HOUR));
      expect((await rowsOf(runner.id)).length).toBe(1);
    });

    it("a KWAZO run deleted, then the watch's copy of it: 410", async () => {
      const runner = await makeUser();
      const own = await savedKwazo(runner.cookies, kwazoRun(3 * HOUR));
      expect((await remove(runner.cookies, own.id)).statusCode).toBe(204);
      expect((await send(runner.cookies, garminRun(3 * HOUR - 30_000))).statusCode).toBe(410);
      expect(await rowsOf(runner.id)).toEqual([]);
    });

    it("the delete and Strava's copy at the same instant, to two servers, six times: nothing is left", async () => {
      const runner = await makeUser();
      for (let i = 0; i < 6; i++) {
        const garmin = garminRun((2 + i) * HOUR);
        await savedApp(runner.cookies, garmin);
        await atOnce([() => remove(runner.cookies, garmin.runId), () => send(runner.cookies, stravaCopy(garmin), "other")]);
        expect(await rowsOf(runner.id), `time ${String(i)}`).toEqual([]);
      }
    });

    it("somebody else's deleted run at the same time keeps nobody else's out", async () => {
      const [ravi, asha] = [await makeUser(), await makeUser()];
      const garmin = garminRun(2 * HOUR);
      await savedApp(ravi.cookies, garmin);
      await remove(ravi.cookies, garmin.runId);
      await savedApp(asha.cookies, stravaCopy(garmin));
      expect((await rowsOf(asha.id)).length).toBe(1);
    });

    /** The phone left in a locker: an hour that covered about 58 m. */
    const lockerRun = (agoMs: number) => kwazoRun(agoMs, { elapsedMs: 3_600_000, points: northRoute(21, 2.75) });
    const watchHour = (agoMs: number) => garminRun(agoMs, { elapsedMs: 3_600_000, distanceM: 10_000, kcal: 700 });

    it.each(["the watch's 10 km hour first", "KWAZO's 58 m first"])("%s: a KWAZO run that went nowhere never takes the real run away (H2)", async (order) => {
      const runner = await makeUser();
      const watch = watchHour(6 * HOUR);
      const own = lockerRun(6 * HOUR);
      if (order.startsWith("the watch")) {
        await savedApp(runner.cookies, watch);
        await savedKwazo(runner.cookies, own);
      } else {
        await savedKwazo(runner.cookies, own);
        await savedApp(runner.cookies, watch);
      }
      expect((await rowsOf(runner.id)).map((r) => r.id).sort()).toEqual([own.runId, watch.runId].sort());
      expect((await detail(runner.cookies, own.runId)).distanceM).toBeLessThan(200);
      // 50 for the run, 30 for its week and 50 for the Distance Run badge its 10 km earned.
      expect([await streakOf(runner.id), await xpOf(runner.id)]).toEqual([1, 130]);
      // The one that went nowhere deleted, the real one stays; and the watch's read again is answered as kept.
      expect((await remove(runner.cookies, own.runId)).statusCode).toBe(204);
      expect((await send(runner.cookies, watch)).statusCode).toBe(200);
      expect((await rowsOf(runner.id)).map((r) => r.id)).toEqual([watch.runId]);
    });

    it("KWAZO's 58 m saved and deleted before the watch's run came: the watch's run still comes in", async () => {
      const runner = await makeUser();
      const own = lockerRun(6 * HOUR);
      await savedKwazo(runner.cookies, own);
      await remove(runner.cookies, own.runId);
      await savedApp(runner.cookies, watchHour(6 * HOUR));
      expect((await yours(runner.cookies)).total).toEqual({ runs: 1, distanceM: 10_000 });
    });

    it("two copies of a run that went nowhere are still kept once", async () => {
      const runner = await makeUser();
      const first = garminRun(6 * HOUR, { distanceM: 80 });
      await savedApp(runner.cookies, first);
      expect((await sent(runner.cookies, { ...garminRun(6 * HOUR - 3000), distanceM: 80, app: { id: "com.strava", name: "Strava" } }, 200)).status).toBe("overlaps");
    });

    it("a phone an hour fast: its KWAZO run, moved back, and its watch's copy brought in later are one run (H5)", async () => {
      const runner = await makeUser();
      // The clock says an hour later than it is: a half-hour run that has just ended was sent as beginning in half an hour.
      const own = kwazoRun(-HOUR / 2);
      await savedKwazo(runner.cookies, own);
      // Three hours go by.
      await sql`UPDATE runs SET started_at = started_at - interval '3 hours', sent_started_at = sent_started_at - interval '3 hours' WHERE user_id = ${runner.id}`;
      const copy = garminRun(3 * HOUR - HOUR / 2 + 5000);
      expect(await sent(runner.cookies, copy, 200)).toEqual({ status: "overlaps", runId: own.runId });
      expect((await rowsOf(runner.id)).length).toBe(1);
      expect(await xpOf(runner.id)).toBe(50 + 30);
    });

    it("a phone three hours fast: two watch runs ninety minutes apart, brought in together, are both kept (H5)", async () => {
      const runner = await makeUser();
      const first = garminRun(-HOUR);
      const second = garminRun(-2.5 * HOUR, { distanceM: 4000 });
      await savedApp(runner.cookies, first);
      await savedApp(runner.cookies, second);
      expect((await yours(runner.cookies)).total).toEqual({ runs: 2, distanceM: 9000 });
    });

    it("a phone an hour fast beside a watch that is right: still one run", async () => {
      const runner = await makeUser();
      const own = kwazoRun(-HOUR / 2);
      await savedKwazo(runner.cookies, own);
      expect((await sent(runner.cookies, garminRun(HOUR / 2 + 2000), 200)).status).toBe("overlaps");
    });

    it("what the person put on the watch's run stays with KWAZO's own that takes its place (L12)", async () => {
      const runner = await makeUser();
      const watch = garminRun(4 * HOUR);
      await savedApp(runner.cookies, watch);
      const res = await inject({ method: "PATCH", url: `/v1/geo/runs/${watch.runId}`, body: { name: "Race day", effort: 9, note: "Felt strong" }, cookies: runner.cookies });
      expect(res.statusCode, res.body).toBe(200);
      const own = await savedKwazo(runner.cookies, kwazoRun(4 * HOUR));
      expect(await detail(runner.cookies, own.id)).toMatchObject({ name: "Race day", effort: 9, note: "Felt strong", fromApp: null });
    });

    it("KWAZO's own name, rating and note win; and the name a watch's app gave is never carried over", async () => {
      const runner = await makeUser();
      const watch = garminRun(4 * HOUR);
      await savedApp(runner.cookies, watch);
      await inject({ method: "PATCH", url: `/v1/geo/runs/${watch.runId}`, body: { effort: 9, note: "From the watch's page" }, cookies: runner.cookies });
      const own = await savedKwazo(runner.cookies, kwazoRun(4 * HOUR, { effort: 3, note: "Mine" }));
      expect(await detail(runner.cookies, own.id)).toMatchObject({ name: "Morning Run", effort: 3, note: "Mine" });
      const named = garminRun(8 * HOUR);
      await savedApp(runner.cookies, named);
      await inject({ method: "PATCH", url: `/v1/geo/runs/${named.runId}`, body: { name: "Race day" }, cookies: runner.cookies });
      const mine = await savedKwazo(runner.cookies, kwazoRun(8 * HOUR, { name: "Club night" }));
      expect((await detail(runner.cookies, mine.id)).name).toBe("Club night");
    });
  });

  describe("a stranger", () => {
    it("is refused without signing in", async () => {
      const res = await send({}, garminRun(HOUR));
      expect(res.statusCode).toBe(401);
    });
    it("sending another person's run id learns nothing and changes nothing", async () => {
      const owner = await makeUser();
      const stranger = await makeUser();
      const run = garminRun(9 * HOUR);
      await savedApp(owner.cookies, run);
      const res = await send(stranger.cookies, { ...run, distanceM: 9000 });
      expect(res.statusCode).toBe(404);
      expect(res.body).not.toContain(owner.id);
      expect((await rowsOf(stranger.id)).length).toBe(0);
      expect((await yours(owner.cookies)).total).toEqual({ runs: 1, distanceM: 5000 });
      // And the owner's run is not theirs to read.
      expect((await inject({ method: "GET", url: `/v1/geo/runs/${run.runId}`, cookies: stranger.cookies })).statusCode).toBe(404);
    });
  });

  describe("what a run from another app keeps and shows", () => {
    it("with no route (Garmin Connect shares none): its app's distance, its calories, its app's name, no map and no fastest times", async () => {
      const runner = await makeUser();
      const run = await savedApp(runner.cookies, garminRun(10 * HOUR, { pauses: [[600_000, 660_000]] }));
      expect(run).toMatchObject({ distanceM: 5000, movingS: 1740, elapsedS: 1800, kcal: 380, polyline: "", distanceFrom: "app", indoor: false, name: "Guwahati Running" });
      const page = await yours(runner.cookies);
      expect(page.items[0]).toMatchObject({ fromApp: "Garmin Connect", shape: null, indoor: false });
      const shown = await detail(runner.cookies, run.id);
      expect(shown).toMatchObject({ fromApp: "Garmin Connect", polyline: null, distanceFrom: "app", bests: { k1: null, mile: null, k5: null, k10: null }, splitsKm: [] });
      expect((await rowsOf(runner.id))[0]?.source).toBe("health_connect");
    });

    it("with its route: every number from the route, as a run recorded in KWAZO, and its app's name", async () => {
      const runner = await makeUser();
      const run = await savedApp(runner.cookies, { ...garminRun(11 * HOUR), points: northRoute(1800, 2.75), distanceM: 9999, app: { id: "com.strava", name: "Strava" } });
      expect(Math.abs(run.distanceM - 4950)).toBeLessThan(60);
      expect(run.distanceFrom).toBe("gps");
      expect(run.polyline).not.toBe("");
      const shown = await detail(runner.cookies, run.id);
      expect(shown.fromApp).toBe("Strava");
      expect(shown.bests.k1).not.toBeNull();
      expect(shown.splitsKm.length).toBeGreaterThan(3);
    });

    // 41f-i: an iPhone sends the apps' own bundle ids, as Apple's App Store listed them on 2026-12-13, and Apple's own watch
    // as "com.apple.health" (packages/shared/src/appleHealth.ts): each is saved, and its page names the app.
    it.each<[string, string]>([
      ["com.apple.health", "Apple Watch"],
      ["com.nike.nikeplus-gps", "Nike Run Club"],
      ["RunKeeperPro", "ASICS Runkeeper"],
      ["Q5AWL8WCY6.iMapMyRun", "Map My Run"],
    ])("from an iPhone app (%s): saved, and its page names %s", async (id, name) => {
      const runner = await makeUser();
      const run = await savedApp(runner.cookies, garminRun(12 * HOUR, { app: { id, name } }));
      expect(run).toMatchObject({ distanceM: 5000, distanceFrom: "app" });
      expect((await detail(runner.cookies, run.id)).fromApp).toBe(name);
      expect((await rowsOf(runner.id))[0]).toMatchObject({ source: "health_connect" });
    });

    it("a treadmill run from a watch: its app's distance, no route", async () => {
      const runner = await makeUser();
      const run = await savedApp(runner.cookies, garminRun(12 * HOUR, { treadmill: true, name: "Treadmill Run", distanceM: 4200 }));
      expect(run).toMatchObject({ distanceM: 4200, distanceFrom: "app", polyline: "" });
    });

    it("calories nobody burns are not believed: worked out from the pace instead", async () => {
      const runner = await makeUser();
      const run = await savedApp(runner.cookies, garminRun(13 * HOUR, { kcal: 5000 }));
      expect(run.kcal).toBeGreaterThan(200);
      expect(run.kcal).toBeLessThan(600);
      const none = await savedApp(runner.cookies, garminRun(14 * HOUR, { kcal: null }));
      expect(none.kcal).toBe(run.kcal);
    });

    for (const real of realRuns.runs) {
      it(`a real Garmin run's heart rate gives the watch's own average and highest: ${real.file}`, async () => {
        const runner = await makeUser();
        const elapsedMs = Math.round(real.totalS * 1000);
        const run = await savedApp(runner.cookies, garminRun(15 * HOUR, { elapsedMs, distanceM: 4000, heart: real.heart.filter(([at]) => at <= elapsedMs) }));
        expect(run.heartMax).toBe(real.garminMax);
        expect(Math.abs((run.heartAvg ?? 0) - real.garminAvg)).toBeLessThanOrEqual(1);
      });
    }

    it("deleted from Your runs, it stays deleted when Health Connect is read again", async () => {
      const runner = await makeUser();
      const garmin = garminRun(16 * HOUR);
      const run = await savedApp(runner.cookies, garmin);
      expect((await inject({ method: "DELETE", url: `/v1/geo/runs/${run.id}`, cookies: runner.cookies })).statusCode).toBe(204);
      expect((await send(runner.cookies, garmin)).statusCode).toBe(410);
      expect((await rowsOf(runner.id)).length).toBe(0);
    });
  });

  describe("what is refused", () => {
    it.each<[string, Partial<SaveAppRunRequest>, string]>([
      ["no distance came with it", { distanceM: null }, "no_distance"],
      ["a distance of nothing", { distanceM: 0 }, "no_distance"],
      ["50 km in thirty minutes", { distanceM: 50_000 }, "too_fast"],
      // Round one, L2: no moving time is no pace, never "faster than anyone has ever run".
      ["paused from start to end", { pauses: [[0, 1_800_000]] }, "no_moving_time"],
    ])("%s: not saved, and the phone is told why", async (_name, over, reason) => {
      const runner = await makeUser();
      const res = await send(runner.cookies, garminRun(17 * HOUR, over));
      expect(res.statusCode, res.body).toBe(422);
      expect(JSON.parse(res.body)).toMatchObject({ error: "not_a_run", reason });
      expect((await rowsOf(runner.id)).length).toBe(0);
    });

    it.each<[string, Record<string, unknown>]>([
      ["a treadmill run with a route", { treadmill: true, points: northRoute(60, 2.5) }],
      ["under a minute long", { elapsedMs: 59_000 }],
      ["an app whose id is no app's", { app: { id: "not a package", name: "Garmin Connect" } }],
      ["an app whose id holds a slash", { app: { id: "com.strava/../x", name: "Strava" } }],
      ["an app with no name", { app: { id: "com.strava", name: "   " } }],
      ["a field the phone never sends", { effort: 5 }],
    ])("%s: refused as a broken phone", async (_name, over) => {
      const runner = await makeUser();
      const res = await send(runner.cookies, { ...garminRun(18 * HOUR), ...over });
      expect(res.statusCode, res.body).toBe(400);
      expect((await rowsOf(runner.id)).length).toBe(0);
    });

    it("the day's limit counts only the runs kept: a second app's copy, one refused and one deleted give their turn back (40f, L1)", async () => {
      const runner = await makeUser();
      const used = async () => Number((await redis.get(`rl:geo_app_run_day:id:${runner.id}`)) ?? 0);
      const garmin = garminRun(20 * HOUR);
      await savedApp(runner.cookies, garmin);
      expect(await used()).toBe(1);
      expect((await send(runner.cookies, stravaCopy(garmin))).statusCode).toBe(200);
      expect((await send(runner.cookies, garminRun(23 * HOUR, { distanceM: null }))).statusCode).toBe(422);
      await inject({ method: "DELETE", url: `/v1/geo/runs/${garmin.runId}`, cookies: runner.cookies });
      expect((await send(runner.cookies, stravaCopy(garmin))).statusCode).toBe(410);
      expect(await used()).toBe(1);
    });

    it("copies are not free without end: every new run sent counts, kept or not, and past the day's most each waits for tomorrow (N1)", async () => {
      const runner = await makeUser();
      const other = await makeUser();
      const kept = async () => Number((await redis.get(`rl:geo_app_run_day:id:${runner.id}`)) ?? 0);
      const garmin = garminRun(20 * HOUR);
      await savedApp(runner.cookies, garmin);
      // Sent again under its own id it is answered from its row, and not counted.
      expect((await send(runner.cookies, garmin)).statusCode).toBe(200);
      const key = `rl:geo_app_run_sends:id:${runner.id}`;
      expect(Number(await redis.get(key))).toBe(1);
      while (Number(await redis.get(key)) < APP_RUN_SENDS_A_DAY_MOST - 1) await redis.incrWithTtl(key, 86_400);
      expect((await send(runner.cookies, stravaCopy(garmin))).statusCode).toBe(200);
      const over = await send(runner.cookies, stravaCopy(garmin));
      expect(over.statusCode, over.body).toBe(429);
      expect(JSON.parse(over.body)).toMatchObject({ message: "Too many runs from other apps were sent today. The rest come in tomorrow." });
      expect((await send(runner.cookies, garminRun(40 * HOUR))).statusCode).toBe(429);
      // None of them used up a run the day may keep, nor anybody else's day; and the one kept is still answered.
      expect(await kept()).toBe(1);
      expect((await send(other.cookies, garminRun(20 * HOUR))).statusCode).toBe(201);
      expect((await send(runner.cookies, garmin)).statusCode).toBe(200);
    });

    it.each<["POST" | "PUT", string, number]>([
      ["POST", "/v1/geo/runs/from-app", 4 * 1024 * 1024],
      ["PUT", `/v1/geo/runs/${randomUUID()}/route`, 4 * 1024 * 1024],
      ["POST", "/v1/geo/runs", 4 * 1024 * 1024],
      ["POST", "/v1/geo/runs/climb", 3 * 1024 * 1024],
    ])("%s %s: a body of names no run has is refused before it is read (40f, security H1)", async (method, path, most) => {
      const runner = await makeUser();
      const res = await api().inject({ method, url: path, remoteAddress: nextIp(), headers: { "content-type": "application/json" }, cookies: runner.cookies, payload: onlyNames(most) });
      expect(res.statusCode, res.body).toBe(413);
      expect(JSON.parse(res.body)).toMatchObject({ error: "too_many_items" });
    });

    it("an Idempotency-Key that is not the run's own", async () => {
      const runner = await makeUser();
      const run = garminRun(19 * HOUR);
      const res = await inject({ method: "POST", url: "/v1/geo/runs/from-app", body: run, cookies: runner.cookies, key: randomUUID() });
      expect(res.statusCode).toBe(400);
    });
  });
});
