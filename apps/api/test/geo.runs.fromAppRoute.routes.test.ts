// A watch run's map, asked for on its page (ROADMAP Stage 5 job 40a-ii), against REAL Postgres. DATABASE_URL-gated.
// Health Connect asks before it lets an app read another app's route, run by run, so a run from a watch can come in with
// no map; Show map on its page sends the run again whole, with its route (PUT /v1/geo/runs/:id/route).
// The first block is the job's worst thing: somebody's route (the streets around their home) drawn on another person's
// run, or on a different run of their own. Then what the route gives the run, sends repeated and raced, what is refused.
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import postgres from "postgres";
import { z } from "zod";
import { APP_RUN_ROUTE_REFUSED, appRunRouteResponseSchema, runDetailSchema, runRecordsSchema, saveAppRunResponseSchema, type SaveAppRunRequest } from "@app/shared";
import { buildApp } from "../src/app.js";
import { givePro } from "./givePro.js";
import { loadConfig } from "../src/config.js";
import type { EmailSender } from "../src/modules/auth/email.js";
import type { HeightMap } from "../src/modules/geo/heights.adapter.js";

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
const nextIp = () => `10.42.${String(Math.floor(ipCounter / 250))}.${String((ipCounter++ % 250) + 1)}`;
const cookieMap = (res: { cookies: { name: string; value: string }[] }) => Object.fromEntries(res.cookies.map((c) => [c.name, c.value]));

const RAD = Math.PI / 180;
/** A route going north from `lat` at `mps` metres a second, one place a second, `accuracy` metres sure. */
function northRoute(seconds: number, mps: number, lat = 26.1445, accuracy = 5): SaveAppRunRequest["points"] {
  const points: SaveAppRunRequest["points"] = [];
  for (let i = 0; i <= seconds; i++) points.push([i * 1000, lat + (i * mps) / 110_760, 91.7362 + 0.00001 * Math.sin(i * RAD * 7), accuracy]);
  return points;
}

/** A real run from a Garmin watch (msimms/TestFilesForFitnessApps, MIT, as 37f-i kept it): its heart rate readings. */
const realRun = z
  .object({ runs: z.array(z.object({ file: z.string(), totalS: z.number(), heart: z.array(z.tuple([z.number(), z.number()])) })) })
  .parse(JSON.parse(readFileSync(new URL("../../../packages/shared/test/real-heart-runs.json", import.meta.url), "utf8"))).runs[0];
if (realRun === undefined) throw new Error("no real run");

const HOUR = 3_600_000;
const WATCH_APP = { id: "com.sec.android.app.shealth", name: "Samsung Health" };
/** Thirty minutes from a watch's app as Health Connect handed it over when its route was not shared: no points, its
 *  app's 5 km, started `agoMs` before now. */
const watchRun = (agoMs: number, over: Partial<SaveAppRunRequest> = {}): SaveAppRunRequest => ({
  runId: randomUUID(),
  startedAt: new Date(Date.now() - agoMs).toISOString(),
  elapsedMs: 1_800_000,
  name: "Evening Run",
  points: [],
  pauses: [],
  app: WATCH_APP,
  treadmill: false,
  distanceM: 5000,
  kcal: 380,
  ...over,
});
/** The same run read again after Show map: its route with it, everything else as before. */
const withRoute = (run: SaveAppRunRequest, points = northRoute(Math.floor(run.elapsedMs / 1000), 2.75)): SaveAppRunRequest => ({ ...run, points });

d("a watch run's map, asked for on its page (real Postgres)", () => {
  const sql = postgres(url ?? "", { prepare: false, max: 5 });
  let app: App | undefined;
  /** A second copy of the server on the same database, for two sends at the same instant. */
  let other: App | undefined;
  const api = (on: "one" | "other" = "one"): App => {
    const picked = on === "one" ? app : other;
    if (picked === undefined) throw new Error("beforeAll did not build the app");
    return picked;
  };
  const inject = (opts: { method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE"; url: string; body?: unknown; cookies?: Cookies; key?: string; on?: "one" | "other" }) =>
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
  const saved = async (cookies: Cookies, run: SaveAppRunRequest) => {
    const res = await inject({ method: "POST", url: "/v1/geo/runs/from-app", body: run, cookies, key: run.runId });
    expect(res.statusCode, res.body).toBe(201);
    const answer = saveAppRunResponseSchema.parse(JSON.parse(res.body));
    if (answer.status === "overlaps") throw new Error("expected the run saved");
    return answer.run;
  };
  const putRoute = (cookies: Cookies, runId: string, body: unknown, on: "one" | "other" = "one") => inject({ method: "PUT", url: `/v1/geo/runs/${runId}/route`, body, cookies, on });
  const added = async (cookies: Cookies, run: SaveAppRunRequest, status: "added" | "had" = "added") => {
    const res = await putRoute(cookies, run.runId, run);
    expect(res.statusCode, res.body).toBe(200);
    const answer = appRunRouteResponseSchema.parse(JSON.parse(res.body));
    expect(answer.status).toBe(status);
    return answer.run;
  };
  const refused = async (cookies: Cookies, runId: string, body: unknown, reason: keyof typeof APP_RUN_ROUTE_REFUSED) => {
    const res = await putRoute(cookies, runId, body);
    expect(res.statusCode, res.body).toBe(422);
    expect(JSON.parse(res.body)).toMatchObject({ error: "route_not_added", reason, message: APP_RUN_ROUTE_REFUSED[reason] });
  };
  const detail = async (cookies: Cookies, id: string) => {
    const res = await inject({ method: "GET", url: `/v1/geo/runs/${id}`, cookies });
    expect(res.statusCode, res.body).toBe(200);
    return runDetailSchema.parse((JSON.parse(res.body) as { run: unknown }).run);
  };
  const polylineOf = async (id: string) => (await sql<{ polyline: string | null }[]>`SELECT polyline FROM runs WHERE id = ${id}`)[0]?.polyline;

  let made = 0;
  const makeUser = async (): Promise<{ cookies: Cookies; id: string }> => {
    const email = `runroute-${String(made++)}@example.com`;
    expect((await inject({ method: "POST", url: "/v1/auth/register", body: { email, password: PASSWORD, displayName: "Route Fixture" } })).statusCode).toBe(201);
    const login = await inject({ method: "POST", url: "/v1/auth/login", body: { email, password: PASSWORD } });
    expect(login.statusCode).toBe(200);
    const id = (await sql<{ id: string }[]>`SELECT id FROM users WHERE email = ${email}`)[0]?.id;
    if (id === undefined) throw new Error(`no fixture ${email}`);
    await givePro(sql, id);
    return { cookies: cookieMap(login), id };
  };

  const mine = sql`SELECT id FROM users WHERE email LIKE 'runroute-%@example.com'`;
  const clear = async () => {
    await sql`DELETE FROM user_achievements WHERE user_id IN (${mine})`;
    await sql`DELETE FROM user_xp WHERE user_id IN (${mine})`;
    await sql`DELETE FROM streaks WHERE user_id IN (${mine})`;
    await sql`DELETE FROM runs WHERE user_id IN (${mine})`;
    await sql`DELETE FROM run_removed_ids WHERE user_id IN (${mine})`;
    await sql`DELETE FROM user_fitness_profiles WHERE user_id IN (${mine})`;
    await sql`DELETE FROM subscriptions WHERE owner_type = 'user' AND owner_id IN (SELECT id FROM users WHERE email LIKE 'runroute-%@example.com')`;
    await sql`DELETE FROM users WHERE email LIKE 'runroute-%@example.com'`;
  };

  beforeAll(async () => {
    await clear();
    // A height map with no heights: the climb is not this file's, and no save waits on the internet.
    const heights: HeightMap = { heightsAt: (places) => Promise.resolve(places.map(() => null)) };
    app = await buildApp(loadConfig(baseEnv), { emailSender: silentAuthSender(), geo: { heights } });
    other = await buildApp(loadConfig(baseEnv), { emailSender: silentAuthSender(), geo: { heights } });
  }, 60_000);
  afterAll(async () => {
    await clear();
    await app?.close();
    await other?.close();
    await sql.end();
  }, 60_000);

  describe("the worst thing: somebody's route on another person's run, or on another run of theirs", () => {
    it("a route sent for somebody else's run: refused as no such run, and their run keeps no map", async () => {
      const ravi = await makeUser();
      const asha = await makeUser();
      const run = watchRun(2 * HOUR);
      await saved(ravi.cookies, run);
      // Asha sends her own route, everything else Ravi's run's: start, length, app and id.
      const res = await putRoute(asha.cookies, run.runId, withRoute(run, northRoute(1800, 2.75, 12.97)));
      expect(res.statusCode).toBe(404);
      expect(res.body).not.toContain(ravi.id);
      expect(await polylineOf(run.runId)).toBeNull();
      expect((await detail(ravi.cookies, run.runId)).polyline).toBeNull();
    });

    it("the person's own two runs that day: each route lands on its own run only", async () => {
      const runner = await makeUser();
      const morning = watchRun(10 * HOUR, { name: "Morning Run" });
      const evening = watchRun(3 * HOUR, { elapsedMs: 2_400_000 });
      await saved(runner.cookies, morning);
      await saved(runner.cookies, evening);
      // The evening's route sent under the morning's id: its start and length are the evening's.
      await refused(runner.cookies, morning.runId, { ...withRoute(evening), runId: morning.runId }, "not_this_run");
      expect(await polylineOf(morning.runId)).toBeNull();
      expect(await polylineOf(evening.runId)).toBeNull();
      // Each with its own: each has its map, and only its own.
      const morningMap = await added(runner.cookies, withRoute(morning));
      expect(await polylineOf(evening.runId)).toBeNull();
      const eveningMap = await added(runner.cookies, withRoute(evening, northRoute(2400, 2.5, 26.2)));
      expect(morningMap.polyline).not.toBeNull();
      expect(eveningMap.polyline).not.toBe(morningMap.polyline);
      expect((await detail(runner.cookies, morning.runId)).polyline).toBe(morningMap.polyline);
    });

    it("a route read for another run is refused: another start, another length, another app", async () => {
      const runner = await makeUser();
      const run = watchRun(4 * HOUR);
      await saved(runner.cookies, run);
      const route = withRoute(run);
      await refused(runner.cookies, run.runId, { ...route, startedAt: new Date(Date.parse(run.startedAt) - 60_000).toISOString() }, "not_this_run");
      await refused(runner.cookies, run.runId, { ...route, elapsedMs: run.elapsedMs + 5000 }, "not_this_run");
      await refused(runner.cookies, run.runId, { ...route, app: { id: "com.strava", name: "Strava" } }, "not_this_run");
      expect(await polylineOf(run.runId)).toBeNull();
    });

    it("a watch whose clock ran ahead: the run was kept starting earlier than its app says, and its own route still lands on it, never one that began before it", async () => {
      const runner = await makeUser();
      // Thirty minutes that end a minute after the server's now: kept as ending the moment it was saved.
      const run = watchRun(29 * 60_000);
      await saved(runner.cookies, run);
      const kept = Date.parse((await detail(runner.cookies, run.runId)).startedAt);
      expect(Date.parse(run.startedAt) - kept).toBeGreaterThan(55_000);
      await refused(runner.cookies, run.runId, { ...withRoute(run), startedAt: new Date(kept - 60_000).toISOString() }, "not_this_run");
      await refused(runner.cookies, run.runId, { ...withRoute(run), elapsedMs: run.elapsedMs + 5000 }, "not_this_run");
      expect(await polylineOf(run.runId)).toBeNull();
      const map = await added(runner.cookies, withRoute(run));
      expect(map.polyline).not.toBeNull();
      expect(Date.parse(map.startedAt)).toBe(kept);
    });

    it("a run kept as it began, brought in a minute after it ended: a route that began later is not its", async () => {
      const runner = await makeUser();
      const run = watchRun(31 * 60_000);
      await saved(runner.cookies, run);
      expect(Date.parse((await detail(runner.cookies, run.runId)).startedAt)).toBe(Date.parse(run.startedAt));
      await refused(runner.cookies, run.runId, { ...withRoute(run), startedAt: new Date(Date.parse(run.startedAt) + 2 * HOUR).toISOString() }, "not_this_run");
      expect(await polylineOf(run.runId)).toBeNull();
    });

    it("a run recorded in KWAZO never takes a route from here", async () => {
      const runner = await makeUser();
      const runId = randomUUID();
      const startedAt = new Date(Date.now() - 5 * HOUR).toISOString();
      const own = { runId, startedAt, elapsedMs: 1_800_000, name: "Morning Run", effort: null, note: null, points: northRoute(1800, 2.75), pauses: [] };
      const res = await inject({ method: "POST", url: "/v1/geo/runs", body: own, cookies: runner.cookies, key: runId });
      expect(res.statusCode, res.body).toBe(201);
      const before = await polylineOf(runId);
      await refused(runner.cookies, runId, withRoute(watchRun(5 * HOUR, { runId, startedAt }), northRoute(1800, 2.75, 12.97)), "not_from_app");
      expect(await polylineOf(runId)).toBe(before);
    });
  });

  describe("what the route gives the run", () => {
    it("the map, and every number the route gives, worked out from it; its name, how it felt, its note, heart rate and zones as saved", async () => {
      const runner = await makeUser();
      const elapsedMs = Math.round(realRun.totalS * 1000);
      const heart = realRun.heart.filter(([at]) => at <= elapsedMs);
      const run = watchRun(6 * HOUR, { elapsedMs, heart });
      const first = await saved(runner.cookies, run);
      const change = await inject({ method: "PATCH", url: `/v1/geo/runs/${run.runId}`, body: { name: "Hill loop", effort: 7, note: "Windy" }, cookies: runner.cookies });
      expect(change.statusCode, change.body).toBe(200);
      const before = await detail(runner.cookies, run.runId);
      expect(before).toMatchObject({ polyline: null, distanceFrom: "app", distanceM: 5000, splitsKm: [], heartLine: [], bests: { k1: null } });
      expect((runRecordsSchema.parse(JSON.parse((await inject({ method: "GET", url: "/v1/geo/runs/records", cookies: runner.cookies })).body))).k1).toBeNull();

      const after = await added(runner.cookies, withRoute(run, northRoute(Math.floor(elapsedMs / 1000), 2.75)));
      expect(after.polyline).not.toBeNull();
      expect(after.distanceFrom).toBe("gps");
      expect(Math.abs(after.distanceM - 2.75 * Math.floor(elapsedMs / 1000))).toBeLessThan(80);
      expect(after.splitsKm.length).toBeGreaterThan(0);
      expect(after.paceLine.length).toBeGreaterThan(1);
      expect(after.bests.k1).not.toBeNull();
      expect(after.heartLine.length).toBeGreaterThan(1);
      // As saved: its name and feel and note, its app, its heart rate and zones, its app's calories (believable).
      expect(after).toMatchObject({ name: "Hill loop", effort: 7, note: "Windy", fromApp: "Samsung Health", heartAvg: first.heartAvg, heartMax: first.heartMax, kcalPoint: 380 });
      expect(after.heartZones).toEqual(before.heartZones);
      // Its fastest kilometre is the person's record now.
      const records = runRecordsSchema.parse(JSON.parse((await inject({ method: "GET", url: "/v1/geo/runs/records", cookies: runner.cookies })).body));
      expect(records.k1?.runId).toBe(run.runId);
    });

    it("a route added later reads exactly as the same run whose route came with it", async () => {
      const later = await makeUser();
      const atOnce = await makeUser();
      const heart = realRun.heart.filter(([at]) => at <= 1_800_000);
      const run = watchRun(7 * HOUR, { heart, pauses: [[600_000, 660_000]] });
      await saved(later.cookies, run);
      const added_ = await added(later.cookies, withRoute(run));
      const whole = await saved(atOnce.cookies, { ...withRoute(run), runId: randomUUID() });
      const came = await detail(atOnce.cookies, whole.id);
      const pick = (r: typeof came) => ({
        distanceM: r.distanceM,
        durationS: r.durationS,
        elapsedS: r.elapsedS,
        leftOutM: r.leftOutM,
        kcalPoint: r.kcalPoint,
        polyline: r.polyline,
        splitsKm: r.splitsKm,
        splitsMi: r.splitsMi,
        paceLine: r.paceLine,
        heartLine: r.heartLine,
        bests: r.bests,
        distanceFrom: r.distanceFrom,
        shape: r.shape,
      });
      expect(pick(added_)).toEqual(pick(came));
    });

    it("sent again, or another route after it: answered as had, and the first route stays", async () => {
      const runner = await makeUser();
      const run = watchRun(8 * HOUR);
      await saved(runner.cookies, run);
      const first = await added(runner.cookies, withRoute(run));
      const again = await added(runner.cookies, withRoute(run), "had");
      expect(again.polyline).toBe(first.polyline);
      const otherRoute = await added(runner.cookies, withRoute(run, northRoute(1800, 2.75, 12.97)), "had");
      expect(otherRoute.polyline).toBe(first.polyline);
      expect(await polylineOf(run.runId)).toBe(first.polyline);
    });

    it("two sends at the same instant, to two servers: one adds it, the other is told it had it, one route kept", async () => {
      const runner = await makeUser();
      const run = watchRun(9 * HOUR);
      await saved(runner.cookies, run);
      // Both are held at the run's own lock until both have arrived, then let go together.
      let answers: Promise<Awaited<ReturnType<typeof putRoute>>[]> | undefined;
      await sql.begin(async (tx) => {
        await tx`SELECT pg_advisory_xact_lock(hashtext(${`run:${run.runId}`}))`;
        answers = Promise.all([putRoute(runner.cookies, run.runId, withRoute(run), "one"), putRoute(runner.cookies, run.runId, withRoute(run, northRoute(1800, 2.75, 12.97)), "other")]);
        for (let i = 0; i < 300; i++) {
          const [held] = await sql<{ n: number }[]>`
            SELECT count(*)::int AS n FROM pg_stat_activity
            WHERE wait_event_type = 'Lock' AND wait_event = 'advisory' AND datname = current_database()`;
          if ((held?.n ?? 0) >= 2) break;
          await new Promise((resolve) => setTimeout(resolve, 10));
        }
      });
      if (answers === undefined) throw new Error("nothing was sent");
      const statuses = (await answers).map((res) => {
        expect(res.statusCode, res.body).toBe(200);
        return appRunRouteResponseSchema.parse(JSON.parse(res.body)).status;
      });
      expect([...statuses].sort()).toEqual(["added", "had"]);
      const kept = await polylineOf(run.runId);
      expect(kept).not.toBeNull();
      expect((await detail(runner.cookies, run.runId)).polyline).toBe(kept);
    });
  });

  // The re-check of the two extra passes over watch data (40f, N1).
  it("a watch's app said 150 m, so another app's copy of the run was kept beside it: its map makes it the run, and the copy gives way with what the person had put on it", async () => {
    const runner = await makeUser();
    const other = await makeUser();
    const short = watchRun(5 * HOUR, { distanceM: 150 });
    const copy: SaveAppRunRequest = { ...short, runId: randomUUID(), startedAt: new Date(Date.parse(short.startedAt) + 4000).toISOString(), distanceM: 3200, app: { id: "com.strava", name: "Strava" } };
    await saved(runner.cookies, short);
    await saved(runner.cookies, copy);
    await saved(other.cookies, { ...copy, runId: randomUUID() });
    const res = await inject({ method: "PATCH", url: `/v1/geo/runs/${copy.runId}`, body: { name: "Race day", effort: 8, note: "Windy" }, cookies: runner.cookies });
    expect(res.statusCode, res.body).toBe(200);
    await added(runner.cookies, withRoute(short));
    const mine = async (userId: string) => (await sql<{ id: string }[]>`SELECT id FROM runs WHERE user_id = ${userId}`).map((r) => r.id);
    expect(await mine(runner.id)).toEqual([short.runId]);
    expect(await detail(runner.cookies, short.runId)).toMatchObject({ name: "Race day", effort: 8, note: "Windy" });
    expect((await sql<{ total_xp: number }[]>`SELECT total_xp FROM user_xp WHERE user_id = ${runner.id}`)[0]?.total_xp).toBe(50 + 30);
    // Read again from Health Connect, the copy stays out; and nobody else's run at that time is touched.
    expect((await inject({ method: "POST", url: "/v1/geo/runs/from-app", body: copy, cookies: runner.cookies, key: copy.runId })).statusCode).toBe(410);
    expect((await mine(other.id)).length).toBe(1);
  });

  describe("what is refused", () => {
    it("without signing in", async () => {
      const run = watchRun(HOUR);
      expect((await putRoute({}, run.runId, withRoute(run))).statusCode).toBe(401);
    });

    it("more than ten a minute from one person: the eleventh waits; somebody else at the same address is not held by it", async () => {
      const ravi = await makeUser();
      const asha = await makeUser();
      const run = watchRun(14 * HOUR);
      const at = nextIp();
      const send = (cookies: Cookies) =>
        api().inject({ method: "PUT", url: `/v1/geo/runs/${randomUUID()}/route`, remoteAddress: at, headers: { "content-type": "application/json" }, cookies, payload: JSON.stringify(withRoute(run)) });
      for (let i = 0; i < 10; i++) expect((await send(ravi.cookies)).statusCode).toBe(400);
      expect((await send(ravi.cookies)).statusCode).toBe(429);
      expect((await send(asha.cookies)).statusCode).toBe(400);
    });

    it("a run deleted from Your runs: no such run, and nothing comes back", async () => {
      const runner = await makeUser();
      const run = watchRun(11 * HOUR);
      await saved(runner.cookies, run);
      expect((await inject({ method: "DELETE", url: `/v1/geo/runs/${run.runId}`, cookies: runner.cookies })).statusCode).toBe(204);
      expect((await putRoute(runner.cookies, run.runId, withRoute(run))).statusCode).toBe(404);
      expect((await sql`SELECT 1 FROM runs WHERE id = ${run.runId}`).length).toBe(0);
    });

    it("a route whose every place is too unsure counts nothing: the run stays as it was", async () => {
      const runner = await makeUser();
      const run = watchRun(12 * HOUR);
      await saved(runner.cookies, run);
      await refused(runner.cookies, run.runId, withRoute(run, northRoute(1800, 2.75, 26.1445, 5000)), "unreadable");
      expect(await detail(runner.cookies, run.runId)).toMatchObject({ polyline: null, distanceM: 5000, distanceFrom: "app" });
    });

    it("a body that is not a run with a route: one place, a treadmill, another run's id, a run id that is no id", async () => {
      const runner = await makeUser();
      const run = watchRun(13 * HOUR);
      await saved(runner.cookies, run);
      const onePlace = await putRoute(runner.cookies, run.runId, withRoute(run, northRoute(0, 2.75)));
      expect(onePlace.statusCode).toBe(400);
      expect(onePlace.body).not.toContain("26.1445");
      expect((await putRoute(runner.cookies, run.runId, { ...withRoute(run), treadmill: true })).statusCode).toBe(400);
      const otherId = await putRoute(runner.cookies, run.runId, { ...withRoute(run), runId: randomUUID() });
      expect(otherId.statusCode).toBe(400);
      expect(JSON.parse(otherId.body)).toMatchObject({ error: "run_id_mismatch" });
      expect((await putRoute(runner.cookies, "not-a-run", withRoute(run))).statusCode).toBe(404);
      expect(await polylineOf(run.runId)).toBeNull();
    });
  });
});
