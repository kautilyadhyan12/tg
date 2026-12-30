// Your runs (ROADMAP Stage 5 37c-i), against REAL Postgres. DATABASE_URL-gated.
// The first block is the job's worst thing: somebody else's run, with the route from their front door,
// shown to another person, or changed or deleted by them; and a deleted run brought back by a phone
// that sends it again. Then the list (its months whole, the person's own days, a day picked on the
// calendar), the calendar's month, a run changed, and a run deleted taking its streak and XP with it.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import postgres from "postgres";
import {
  RUN_SHAPE_MOST_POINTS,
  RUN_WORDS,
  decodePolyline,
  decodeShape,
  runDaysResponseSchema,
  runDetailResponseSchema,
  runPageSchema,
  runRecordsSchema,
  type SaveRunRequest,
} from "@app/shared";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import type { EmailSender } from "../src/modules/auth/email.js";
import { getRunPlanDays, insertRun } from "../src/modules/geo/repo.js";
import { insertRun as importRun, transformRun } from "../tools/migrate-mongo/collections/running.js";
import { givePro, removePlans } from "./givePro.js";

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
type Method = "GET" | "POST" | "PATCH" | "DELETE";

const silentAuthSender = (): EmailSender => ({
  sendVerificationEmail: () => Promise.resolve(),
  sendPasswordResetEmail: () => Promise.resolve(),
  sendSignInCodeEmail: () => Promise.resolve(),
});

let ipCounter = 0;
const nextIp = () => `10.47.${String(Math.floor(ipCounter / 250))}.${String((ipCounter++ % 250) + 1)}`;
const cookieMap = (res: { cookies: { name: string; value: string }[] }) => Object.fromEntries(res.cookies.map((c) => [c.name, c.value]));

const RAD = Math.PI / 180;
/** A run going north from a front door in Guwahati at `mps` metres a second, one point a second. */
function northRun(seconds: number, mps: number): SaveRunRequest["points"] {
  const points: SaveRunRequest["points"] = [];
  for (let i = 0; i <= seconds; i++) points.push([i * 1000, 26.1445 + (i * mps) / 110_760, 91.7362 + 0.00001 * Math.sin(i * RAD * 7), 5]);
  return points;
}

const body = (over: Partial<SaveRunRequest> = {}): SaveRunRequest => ({
  runId: randomUUID(),
  startedAt: "2026-10-25T01:00:00.000Z",
  elapsedMs: 600_000,
  name: "Morning Run",
  effort: 6,
  note: "Easy one",
  points: northRun(600, 3),
  pauses: [],
  ...over,
});

d("your runs (real Postgres)", () => {
  const sql = postgres(url ?? "", { prepare: false, max: 5 });
  let app: App | undefined;
  const api = (): App => {
    if (app === undefined) throw new Error("beforeAll did not build the app");
    return app;
  };
  const inject = (opts: { method: Method; url: string; body?: unknown; cookies?: Cookies; key?: string; ip?: string }) =>
    api().inject({
      method: opts.method,
      url: opts.url,
      remoteAddress: opts.ip ?? nextIp(),
      headers: {
        ...(opts.body !== undefined ? { "content-type": "application/json" } : {}),
        ...(opts.key !== undefined ? { "idempotency-key": opts.key } : {}),
      },
      cookies: opts.cookies ?? {},
      ...(opts.body !== undefined ? { payload: JSON.stringify(opts.body) } : {}),
    });
  const save = (cookies: Cookies, run: SaveRunRequest) => inject({ method: "POST", url: "/v1/geo/runs", body: run, cookies, key: run.runId });
  const list = async (cookies: Cookies, query = "") => {
    const res = await inject({ method: "GET", url: `/v1/geo/runs${query}`, cookies });
    expect(res.statusCode, res.body).toBe(200);
    return runPageSchema.parse(JSON.parse(res.body));
  };
  const open = (cookies: Cookies, id: string) => inject({ method: "GET", url: `/v1/geo/runs/${id}`, cookies });
  const change = (cookies: Cookies, id: string, to: unknown, ip?: string) => inject({ method: "PATCH", url: `/v1/geo/runs/${id}`, body: to, cookies, ...(ip === undefined ? {} : { ip }) });
  const remove = (cookies: Cookies, id: string, ip?: string) => inject({ method: "DELETE", url: `/v1/geo/runs/${id}`, cookies, ...(ip === undefined ? {} : { ip }) });

  const makeUser = async (name: string, timeZone = "Asia/Kolkata"): Promise<{ cookies: Cookies; id: string }> => {
    const email = `runyou-${name}@example.com`;
    expect((await inject({ method: "POST", url: "/v1/auth/register", body: { email, password: PASSWORD, displayName: "Run Fixture" } })).statusCode).toBe(201);
    const login = await inject({ method: "POST", url: "/v1/auth/login", body: { email, password: PASSWORD } });
    expect(login.statusCode).toBe(200);
    const id = (await sql<{ id: string }[]>`SELECT id FROM users WHERE email = ${email}`)[0]?.id;
    if (id === undefined) throw new Error(`no fixture ${name}`);
    await sql`UPDATE users SET timezone = ${timeZone} WHERE id = ${id}`;
    // Runs over months: KWAZO Pro reads every day of them (21e-iv-a; the free plan's 7 in historyLimit.routes.test.ts).
    await givePro(sql, id);
    return { cookies: cookieMap(login), id };
  };
  const xpOf = async (userId: string) => (await sql<{ total_xp: number }[]>`SELECT total_xp FROM user_xp WHERE user_id = ${userId}`)[0]?.total_xp ?? 0;

  const mine = sql`SELECT id FROM users WHERE email LIKE 'runyou-%@example.com'`;
  const clear = async () => {
    await sql`DELETE FROM user_achievements WHERE user_id IN (${mine})`;
    await sql`DELETE FROM user_xp WHERE user_id IN (${mine})`;
    await sql`DELETE FROM streaks WHERE user_id IN (${mine})`;
    await sql`DELETE FROM runs WHERE user_id IN (${mine})`;
    await sql`DELETE FROM run_removed_ids WHERE user_id IN (${mine})`;
    await removePlans(sql, "runyou-%@example.com");
    await sql`DELETE FROM users WHERE email LIKE 'runyou-%@example.com'`;
  };

  beforeAll(async () => {
    await clear();
    app = await buildApp(loadConfig(baseEnv), { emailSender: silentAuthSender() });
  }, 30_000);
  afterAll(async () => {
    await clear();
    await app?.close();
    await sql.end();
  }, 30_000);

  describe("the worst thing: somebody else's run shown, changed or deleted, or a deleted run brought back", () => {
    it("another member cannot list, open, change or delete my run, nor see its day on their calendar", async () => {
      const runner = await makeUser("runner");
      const stranger = await makeUser("stranger");
      const run = body();
      expect((await save(runner.cookies, run)).statusCode).toBe(201);

      const theirs = await list(stranger.cookies);
      expect(theirs.items).toEqual([]);
      expect(theirs.total).toEqual({ runs: 0, distanceM: 0 });
      expect(theirs.months).toEqual([]);
      const read = await open(stranger.cookies, run.runId);
      expect(read.statusCode).toBe(404);
      expect(read.body).not.toContain("polyline");
      expect(read.body).not.toContain("Morning Run");
      expect((await change(stranger.cookies, run.runId, { name: "Mine now", note: null })).statusCode).toBe(404);
      expect((await remove(stranger.cookies, run.runId)).statusCode).toBe(404);
      const calendar = runDaysResponseSchema.parse(JSON.parse((await inject({ method: "GET", url: "/v1/geo/runs/days?month=2026-10", cookies: stranger.cookies })).body));
      expect(calendar).toEqual({ month: "2026-10", days: [], first: null });

      // The runner's run is as they saved it, and theirs alone.
      const kept = await sql<{ name: string; effort: number; note: string; user_id: string }[]>`SELECT name, effort, note, user_id FROM runs WHERE id = ${run.runId}`;
      expect(kept).toEqual([{ name: "Morning Run", effort: 6, note: "Easy one", user_id: runner.id }]);
      expect((await sql`SELECT 1 FROM run_removed_ids WHERE id = ${run.runId}`).length).toBe(0);
      const own = runDetailResponseSchema.parse(JSON.parse((await open(runner.cookies, run.runId)).body)).run;
      expect(own.name).toBe("Morning Run");
      expect(own.polyline?.length ?? 0).toBeGreaterThan(10);
    });

    it("a deleted run sent again by a phone stays deleted, and so does one whose send was on its way", async () => {
      const me = await makeUser("again");
      const run = body();
      expect((await save(me.cookies, run)).statusCode).toBe(201);
      expect((await remove(me.cookies, run.runId)).statusCode).toBe(204);
      const again = await save(me.cookies, run);
      expect(again.statusCode).toBe(410);
      expect(JSON.parse(again.body)).toMatchObject({ error: "run_deleted", message: RUN_WORDS.run_deleted });
      expect((await sql`SELECT 1 FROM runs WHERE id = ${run.runId}`).length).toBe(0);
      expect((await open(me.cookies, run.runId)).statusCode).toBe(404);
      // A second Delete (its answer lost) finds nothing, and says so.
      const twice = await remove(me.cookies, run.runId);
      expect(twice.statusCode).toBe(404);
      expect(JSON.parse(twice.body)).toMatchObject({ message: RUN_WORDS.not_found });

      // A delete and a send of the same run at the same instant: whichever comes first, it stays deleted.
      const raced = body();
      expect((await save(me.cookies, raced)).statusCode).toBe(201);
      const [gone, late] = await Promise.all([remove(me.cookies, raced.runId), save(me.cookies, raced)]);
      expect(gone.statusCode).toBe(204);
      expect([200, 410]).toContain(late.statusCode);
      expect((await save(me.cookies, raced)).statusCode).toBe(410);
      expect((await sql`SELECT 1 FROM runs WHERE id = ${raced.runId}`).length).toBe(0);
    });

    it("a second send already past its first look when the run is deleted keeps nothing: the save's own look, under the lock", async () => {
      const me = await makeUser("late");
      const run = body();
      expect((await save(me.cookies, run)).statusCode).toBe(201);
      expect((await remove(me.cookies, run.runId)).statusCode).toBe(204);
      // A retry whose first look found no row (the first send not yet kept) reaches the save after the delete.
      const kept = await insertRun(sql, me.id, {
        id: run.runId, startedAt: new Date(run.startedAt), timeZone: null, name: "Morning Run", effort: null, note: null, distanceM: 1, movingS: 1, elapsedS: 1,
        leftOutM: 0, leftOutS: 0, kcal: 0, splits: { km: [], mi: [], starts: [0], pace: [], hills: [] }, polyline: "", calcVersion: 1, climb: { state: "none" }, shape: null, bests: { k1: null, mile: null, k5: null, k10: null },
      });
      expect(kept).toBe("removed");
      expect(await sql`SELECT 1 FROM runs WHERE id = ${run.runId}`).toHaveLength(0);
    });

    it("another person sending a deleted run's id learns nothing: answered as while the run stood", async () => {
      const runner = await makeUser("probed");
      const stranger = await makeUser("prober");
      const run = body();
      expect((await save(runner.cookies, run)).statusCode).toBe(201);
      const before = await save(stranger.cookies, body({ runId: run.runId, name: "Mine" }));
      expect((await remove(runner.cookies, run.runId)).statusCode).toBe(204);
      const after = await save(stranger.cookies, body({ runId: run.runId, name: "Mine" }));
      // The same answer before and after the delete: nothing to tell the two apart, and nothing kept.
      expect([before.statusCode, after.statusCode]).toEqual([404, 404]);
      const said = (res: { body: string }) => { const b = JSON.parse(res.body) as { error: string; message: string }; return [b.error, b.message]; };
      expect(said(after)).toEqual(said(before));
      expect(await sql`SELECT 1 FROM runs WHERE id = ${run.runId}`).toHaveLength(0);
      // The runner's own phone sending it again still keeps nothing.
      expect((await save(runner.cookies, run)).statusCode).toBe(410);
    });

    it("nobody signed in gets nothing", async () => {
      const id = randomUUID();
      for (const [method, path] of [["GET", "/v1/geo/runs"], ["GET", "/v1/geo/runs/days?month=2026-10"], ["GET", `/v1/geo/runs/${id}`], ["PATCH", `/v1/geo/runs/${id}`], ["DELETE", `/v1/geo/runs/${id}`]] as const) {
        expect((await inject({ method, url: path, ...(method === "PATCH" ? { body: { name: "x" } } : {}) })).statusCode, `${method} ${path}`).toBe(401);
      }
    });
  });

  it("lists each run with its name, its own day, its route small, and each month whole though the page holds part of it", async () => {
    const me = await makeUser("list");
    // 20:00 on 31 October in London is 01:30 on 1 November in Guwahati: the person's own day counts.
    const late = body({ startedAt: "2026-10-31T20:00:00.000Z", name: "Late run" });
    const early = body({ startedAt: "2026-11-03T01:00:00.000Z", name: "Early run", points: northRun(1300, 3), elapsedMs: 1_300_000, pauses: [[600_000, 700_000]] });
    const october = body({ startedAt: "2026-10-25T01:00:00.000Z", name: "October run" });
    for (const run of [late, early, october]) expect((await save(me.cookies, run)).statusCode).toBe(201);

    const first = await list(me.cookies, "?limit=1");
    expect(first.items.map((r) => [r.name, r.day])).toEqual([["Early run", "2026-11-03"]]);
    // November holds two runs; the page shows one of them and the month's line counts both.
    expect(first.months).toHaveLength(1);
    expect(first.months[0]).toMatchObject({ month: "2026-11", runs: 2 });
    const distances = await sql<{ id: string; distance_m: number }[]>`SELECT id, distance_m FROM runs WHERE user_id = ${me.id}`;
    const metres = (id: string) => distances.find((r) => r.id === id)?.distance_m ?? -1;
    expect(first.months[0]?.distanceM).toBe(metres(late.runId) + metres(early.runId));
    expect(first.total).toEqual({ runs: 3, distanceM: metres(late.runId) + metres(early.runId) + metres(october.runId) });
    const item = first.items[0];
    expect(item?.elapsedS).toBe(1300);
    expect(item?.durationS).toBeLessThan(1300);
    // Its route made small: two stretches either side of the pause, never past the picture's most points.
    const shape = decodeShape(item?.shape ?? "");
    expect(shape.starts).toHaveLength(2);
    expect(shape.track.length).toBeGreaterThan(3);
    expect(shape.track.length).toBeLessThanOrEqual(RUN_SHAPE_MOST_POINTS);
    expect(JSON.stringify(first)).not.toContain("polyline");

    const rest = await list(me.cookies, `?limit=1&cursor=${first.nextCursor ?? ""}`);
    expect(rest.items.map((r) => [r.name, r.day])).toEqual([["Late run", "2026-11-01"]]);
    const last = await list(me.cookies, `?limit=5&cursor=${rest.nextCursor ?? ""}`);
    expect(last.items.map((r) => r.name)).toEqual(["October run"]);
    expect(last.nextCursor).toBeNull();
    expect(last.months).toEqual([{ month: "2026-10", runs: 1, distanceM: metres(october.runId) }]);

    // A day picked on the calendar: the runs of that day and before, in the person's own time zone.
    const picked = await list(me.cookies, "?upTo=2026-11-01");
    expect(picked.items.map((r) => r.name)).toEqual(["Late run", "October run"]);
    expect((await list(me.cookies, "?upTo=2026-10-31")).items.map((r) => r.name)).toEqual(["October run"]);
    expect((await list(me.cookies, "?upTo=2026-10-24")).items).toEqual([]);
    for (const bad of ["1-11-2026", "2026-13-45", "2026-02-30", "0000-01-01", "1899-12-31"]) {
      expect((await inject({ method: "GET", url: `/v1/geo/runs?upTo=${bad}`, cookies: me.cookies })).statusCode, bad).toBe(400);
    }
  });

  it("a run brought over from the old app shows its own route, or none: never one made up from its JSON path", async () => {
    const me = await makeUser("legacy");
    // The old app's path, as tools/migrate-mongo keeps it: walking north-east from Guwahati.
    const path = Array.from({ length: 30 }, (_, i) => [26.1445 + i * 0.0003, 91.7362 + i * 0.0002]);
    const doc = { _id: "6a36f8d2e5a6aa387a50df81", user_id: "6a0d468a98494b5b25602e81", started_at: "2026-10-20T01:00:00Z", duration_min: 30, distance_km: 1.2, path };
    const row = transformRun(doc);
    if (row === null) throw new Error("no legacy run");
    expect(await importRun(sql, { ...row, userId: me.id })).toBe(1);
    const [listed] = (await list(me.cookies)).items;
    const small = decodeShape(listed?.shape ?? "").track;
    expect(small.length).toBeGreaterThan(1);
    for (const [lat, lng] of small) {
      expect(lat).toBeGreaterThan(26.14);
      expect(lat).toBeLessThan(26.16);
      expect(lng).toBeGreaterThan(91.73);
      expect(lng).toBeLessThan(91.75);
    }
    const page = runDetailResponseSchema.parse(JSON.parse((await open(me.cookies, row.id)).body)).run;
    const line = decodePolyline(page.polyline ?? "");
    expect(line).toHaveLength(30);
    expect(line[29]?.[0]).toBeCloseTo(26.1445 + 29 * 0.0003, 5);
    expect(line[29]?.[1]).toBeCloseTo(91.7362 + 29 * 0.0002, 5);
    // {lat, lng} points read the same way; a path that is not a path is no route at all.
    const points = transformRun({ ...doc, _id: "6a36f8d2e5a6aa387a50df82", path: path.map(([lat, lng]) => ({ lat, lng, t: 0 })) });
    const broken = transformRun({ ...doc, _id: "6a36f8d2e5a6aa387a50df83", path: [{ x: 1 }, "here"] });
    if (points === null || broken === null) throw new Error("no legacy run");
    await importRun(sql, { ...points, userId: me.id });
    await importRun(sql, { ...broken, userId: me.id });
    const pointsPage = runDetailResponseSchema.parse(JSON.parse((await open(me.cookies, points.id)).body)).run;
    expect(decodePolyline(pointsPage.polyline ?? "")).toHaveLength(30);
    const brokenPage = runDetailResponseSchema.parse(JSON.parse((await open(me.cookies, broken.id)).body)).run;
    expect(brokenPage.polyline).toBeNull();
    expect(brokenPage.shape).toBeNull();
    expect(await sql`SELECT shape FROM runs WHERE id = ${broken.id}`).toEqual([{ shape: null }]);
  });

  it("a run saved before Your runs gets its route small the first time the list reads it, and keeps it", async () => {
    const me = await makeUser("older");
    const run = body();
    expect((await save(me.cookies, run)).statusCode).toBe(201);
    await sql`UPDATE runs SET shape = NULL WHERE id = ${run.runId}`;
    const [read] = (await list(me.cookies)).items;
    expect(decodeShape(read?.shape ?? "").track.length).toBeGreaterThan(1);
    const kept = await sql<{ shape: string | null }[]>`SELECT shape FROM runs WHERE id = ${run.runId}`;
    expect(kept[0]?.shape).toBe(read?.shape);
  });

  it("opens a run with everything its summary showed after Finish", async () => {
    const me = await makeUser("open");
    const run = body({ points: northRun(1200, 3.4), elapsedMs: 1_260_000, pauses: [[1_200_000, 1_260_000]] });
    const saved = JSON.parse((await save(me.cookies, run)).body) as { run: Record<string, unknown> };
    const res = await open(me.cookies, run.runId);
    expect(res.statusCode).toBe(200);
    const page = runDetailResponseSchema.parse(JSON.parse(res.body)).run;
    expect(page).toMatchObject({
      id: run.runId,
      name: "Morning Run",
      effort: 6,
      note: "Easy one",
      day: "2026-10-25",
      distanceM: saved.run["distanceM"],
      durationS: saved.run["movingS"],
      elapsedS: 1260,
      splitsKm: saved.run["splitsKm"],
      splitsMi: saved.run["splitsMi"],
      trackStarts: saved.run["trackStarts"],
      polyline: saved.run["polyline"],
    });
    expect((await open(me.cookies, "not-a-run")).statusCode).toBe(404);
  });

  it("changes the name, how it felt and the note, and never the numbers; refuses what it cannot keep", async () => {
    const me = await makeUser("change");
    const run = body();
    expect((await save(me.cookies, run)).statusCode).toBe(201);
    const before = await sql`SELECT distance_m, duration_s, elapsed_s, kcal_point, polyline, splits FROM runs WHERE id = ${run.runId}`;

    const res = await change(me.cookies, run.runId, { name: "  Hill repeats ", effort: 9, note: "Legs heavy" });
    expect(res.statusCode, res.body).toBe(200);
    expect(runDetailResponseSchema.parse(JSON.parse(res.body)).run).toMatchObject({ name: "Hill repeats", effort: 9, note: "Legs heavy" });
    // Each field left out stays; how it felt can be cleared; an empty note is no note.
    expect(runDetailResponseSchema.parse(JSON.parse((await change(me.cookies, run.runId, { effort: null, note: "" })).body)).run).toMatchObject({ name: "Hill repeats", effort: null, note: null });
    expect(await sql`SELECT name, effort, note FROM runs WHERE id = ${run.runId}`).toEqual([{ name: "Hill repeats", effort: null, note: null }]);
    expect(await sql`SELECT distance_m, duration_s, elapsed_s, kcal_point, polyline, splits FROM runs WHERE id = ${run.runId}`).toEqual(before);

    for (const bad of [{}, { name: "" }, { name: "x".repeat(61) }, { effort: 11 }, { effort: 0 }, { note: "x".repeat(1001) }, { distanceM: 42195 }, { name: "Fine", polyline: "abc" }]) {
      expect((await change(me.cookies, run.runId, bad)).statusCode, JSON.stringify(bad)).toBe(400);
    }
    expect(await sql`SELECT name FROM runs WHERE id = ${run.runId}`).toEqual([{ name: "Hill repeats" }]);
  });

  it("deleting a run takes its streak week and its XP with it, and its route for good", async () => {
    const me = await makeUser("delete");
    const run = body({ startedAt: new Date(Date.now() - 3_600_000).toISOString() });
    expect((await save(me.cookies, run)).statusCode).toBe(201);
    const xp = await xpOf(me.id);
    expect((await sql<{ current: number }[]>`SELECT current FROM streaks WHERE user_id = ${me.id}`)[0]?.current).toBe(1);

    expect((await remove(me.cookies, run.runId)).statusCode).toBe(204);
    expect(await xpOf(me.id)).toBe(xp - 50 - 30);
    expect((await sql<{ current: number }[]>`SELECT current FROM streaks WHERE user_id = ${me.id}`)[0]?.current).toBe(0);
    expect(await sql`SELECT 1 FROM runs WHERE id = ${run.runId}`).toHaveLength(0);
    expect(await sql`SELECT user_id FROM run_removed_ids WHERE id = ${run.runId}`).toEqual([{ user_id: me.id }]);
    const after = await list(me.cookies);
    expect(after.items).toEqual([]);
    expect(after.total).toEqual({ runs: 0, distanceM: 0 });
  });

  it("the calendar's month: each day ran, in the person's own time zone, and the day of the first run", async () => {
    const me = await makeUser("calendar");
    const runs = [
      body({ startedAt: "2026-10-31T20:00:00.000Z" }), // 1 November in Guwahati
      body({ startedAt: "2026-11-03T01:00:00.000Z" }),
      body({ startedAt: "2026-11-03T12:00:00.000Z" }),
      body({ startedAt: "2026-09-02T01:00:00.000Z" }),
    ];
    for (const run of runs) expect((await save(me.cookies, run)).statusCode).toBe(201);
    const metres = Object.fromEntries((await sql<{ id: string; distance_m: number }[]>`SELECT id, distance_m FROM runs WHERE user_id = ${me.id}`).map((r) => [r.id, r.distance_m]));
    const of = (i: number) => metres[runs[i]?.runId ?? ""] ?? -1;
    const res = await inject({ method: "GET", url: "/v1/geo/runs/days?month=2026-11", cookies: me.cookies });
    expect(res.statusCode).toBe(200);
    expect(runDaysResponseSchema.parse(JSON.parse(res.body))).toEqual({
      month: "2026-11",
      days: [
        { day: "2026-11-01", runs: 1, distanceM: of(0) },
        { day: "2026-11-03", runs: 2, distanceM: of(1) + of(2) },
      ],
      first: "2026-09-02",
    });
    expect(runDaysResponseSchema.parse(JSON.parse((await inject({ method: "GET", url: "/v1/geo/runs/days?month=2026-10", cookies: me.cookies })).body)).days).toEqual([]);
    for (const bad of ["", "?month=2026-13", "?month=2026-1", "?month=11-2026", "?month=2026-11&x=1"]) {
      expect((await inject({ method: "GET", url: `/v1/geo/runs/days${bad}`, cookies: me.cookies })).statusCode, bad).toBe(400);
    }
  });

  it("37o, the hunt's E1: a run keeps the day of the zone it was run in after the person moves; one saved with none follows theirs; a zone Postgres does not know is kept as none", async () => {
    // 23:30 on 10 June in London; in Kolkata it is already 04:00 on 11 June.
    const me = await makeUser("moved", "Europe/London");
    const late = body({ startedAt: "2026-06-10T22:30:00.000Z" });
    expect((await save(me.cookies, late)).statusCode).toBe(201);
    expect((await sql<{ time_zone: string | null }[]>`SELECT time_zone FROM runs WHERE id = ${late.runId}`)[0]?.time_zone).toBe("Europe/London");
    // One saved before runs kept a zone: 20:00 UTC on 20 June, 01:30 on 21 June in Kolkata.
    const old = body({ startedAt: "2026-06-20T20:00:00.000Z" });
    expect((await save(me.cookies, old)).statusCode).toBe(201);
    await sql`UPDATE runs SET time_zone = NULL WHERE id = ${old.runId}`;
    await sql`UPDATE users SET timezone = 'Asia/Kolkata' WHERE id = ${me.id}`;

    const days = Object.fromEntries((await list(me.cookies)).items.map((r) => [r.id, r.day]));
    expect(days[late.runId]).toBe("2026-06-10");
    expect(days[old.runId]).toBe("2026-06-21");
    const opened = await open(me.cookies, late.runId);
    expect(opened.statusCode).toBe(200);
    expect(runDetailResponseSchema.parse(JSON.parse(opened.body)).run.day).toBe("2026-06-10");
    const month = runDaysResponseSchema.parse(JSON.parse((await inject({ method: "GET", url: "/v1/geo/runs/days?month=2026-06", cookies: me.cookies })).body));
    expect(month.days.map((d) => d.day)).toEqual(["2026-06-10", "2026-06-21"]);
    expect(month.first).toBe("2026-06-10");
    // Up to a day: the run of 10 June is in it, though in Kolkata it began on the 11th.
    expect((await list(me.cookies, "?upTo=2026-06-10")).items.map((r) => r.id)).toEqual([late.runId]);
    const page = await list(me.cookies);
    expect(page.months.find((m) => m.month === "2026-06")?.runs).toBe(2);

    const lost = await makeUser("nowhere", "Mars/Olympus_Mons");
    const run = body();
    expect((await save(lost.cookies, run)).statusCode).toBe(201);
    expect((await sql<{ time_zone: string | null }[]>`SELECT time_zone FROM runs WHERE id = ${run.runId}`)[0]?.time_zone).toBeNull();
  });

  it.each<[string, string, string, string, string]>([
    // 00:30 on 1 November at UTC+14, read by a person now at UTC−11: 25 hours apart (round one, L1).
    ["the first of a month", "Pacific/Kiritimati", "2026-10-31T10:30:00.000Z", "Pacific/Pago_Pago", "2026-11-01"],
    // 23:30 on 31 October at UTC−11, read by a person now at UTC+14.
    ["the last day of a month", "Pacific/Pago_Pago", "2026-11-01T10:30:00.000Z", "Pacific/Kiritimati", "2026-10-31"],
  ])("37o, round one L1: a run on %s in a zone a day from the person's now stays on its own day, in its month and on its calendar", async (_name, ranIn, at, nowIn, day) => {
    const me = await makeUser(`far-${ranIn.slice(8, 12).toLowerCase()}`, ranIn);
    const run = body({ startedAt: at });
    expect((await save(me.cookies, run)).statusCode).toBe(201);
    await sql`UPDATE users SET timezone = ${nowIn} WHERE id = ${me.id}`;
    const month = day.slice(0, 7);
    const calendar = runDaysResponseSchema.parse(JSON.parse((await inject({ method: "GET", url: `/v1/geo/runs/days?month=${month}`, cookies: me.cookies })).body));
    expect(calendar.days.map((d) => d.day)).toEqual([day]);
    expect((await list(me.cookies, `?upTo=${day}`)).items.map((r) => [r.id, r.day])).toEqual([[run.runId, day]]);
    expect((await list(me.cookies)).months.find((m) => m.month === month)?.runs).toBe(1);
  });

  describe("37u, the second running hunt's G2: a run keeps the zone it was run in, whenever it is sent", () => {
    it("just after midnight in Kolkata, sent once the account's zone was London: on its own day in the list, its page, the calendar and its records", async () => {
      // 18:45 UTC on 10 June: 00:15 on 11 June in Kolkata, where it was run; 19:45 on 10 June in London.
      const me = await makeUser("flew", "Europe/London");
      const run = body({ startedAt: "2026-06-10T18:45:00.000Z", timeZone: "Asia/Kolkata" });
      expect((await save(me.cookies, run)).statusCode).toBe(201);
      expect((await sql<{ time_zone: string | null }[]>`SELECT time_zone FROM runs WHERE id = ${run.runId}`)[0]?.time_zone).toBe("Asia/Kolkata");
      expect((await list(me.cookies)).items.find((r) => r.id === run.runId)?.day).toBe("2026-06-11");
      expect(runDetailResponseSchema.parse(JSON.parse((await open(me.cookies, run.runId)).body)).run.day).toBe("2026-06-11");
      const month = runDaysResponseSchema.parse(JSON.parse((await inject({ method: "GET", url: "/v1/geo/runs/days?month=2026-06", cookies: me.cookies })).body));
      expect(month.days.map((d) => d.day)).toEqual(["2026-06-11"]);
      const records = runRecordsSchema.parse(JSON.parse((await inject({ method: "GET", url: "/v1/geo/runs/records", cookies: me.cookies })).body));
      expect(records.longest?.day).toBe("2026-06-11");
      // The plan's tick reads the same day: the days the run plan counts, in the account's zone of today.
      expect((await getRunPlanDays(sql, me.id, "Europe/London", "2026-06-01")).map((d) => d.day)).toEqual(["2026-06-11"]);
    });

    it("a zone the database does not know, or one that is no place, falls back to the account's; none sent at all: the account's, as before", async () => {
      const me = await makeUser("fallback", "Europe/London");
      // `localtime`, `posixrules` and `Factory` are on the database's list and are no place (round one, L2).
      const odd = ["Mars/Olympus_Mons", "localtime", "posixrules", "Factory"].map((timeZone) => body({ timeZone }));
      const none = body();
      for (const run of [...odd, none]) expect((await save(me.cookies, run)).statusCode).toBe(201);
      const zones = await sql<{ id: string; time_zone: string | null }[]>`SELECT id, time_zone FROM runs WHERE user_id = ${me.id}`;
      for (const run of [...odd, none]) expect(zones.find((r) => r.id === run.runId)?.time_zone, run.timeZone).toBe("Europe/London");
    });

    it("a zone sent by an old name is kept by the name every database knows, on every continent (item 42)", async () => {
      const me = await makeUser("old-names", "Europe/London");
      const sentAs = { "Asia/Calcutta": "Asia/Kolkata", "Europe/Kiev": "Europe/Kyiv", "US/Eastern": "America/New_York", "America/Buenos_Aires": "America/Argentina/Buenos_Aires" };
      const runs = Object.keys(sentAs).map((timeZone) => body({ timeZone }));
      for (const run of runs) expect((await save(me.cookies, run)).statusCode).toBe(201);
      const zones = await sql<{ id: string; time_zone: string | null }[]>`SELECT id, time_zone FROM runs WHERE user_id = ${me.id}`;
      expect(runs.map((run) => zones.find((r) => r.id === run.runId)?.time_zone)).toEqual(Object.values(sentAs));
    });

    it("an account whose zone was kept by an old name, before the change, still reads its runs on its own days", async () => {
      // 18:45 UTC on 10 June: 00:15 on 11 June in Kolkata.
      const me = await makeUser("old-account", "Asia/Calcutta");
      const run = body({ startedAt: "2026-06-10T18:45:00.000Z" });
      expect((await save(me.cookies, run)).statusCode).toBe(201);
      expect((await sql<{ time_zone: string | null }[]>`SELECT time_zone FROM runs WHERE id = ${run.runId}`)[0]?.time_zone).toBe("Asia/Kolkata");
      expect((await list(me.cookies)).items.find((r) => r.id === run.runId)?.day).toBe("2026-06-11");
      const month = runDaysResponseSchema.parse(JSON.parse((await inject({ method: "GET", url: "/v1/geo/runs/days?month=2026-06", cookies: me.cookies })).body));
      expect(month.days.map((d) => d.day)).toEqual(["2026-06-11"]);
    });

    it("a run sent again with another zone is answered from its row, unchanged", async () => {
      const me = await makeUser("resent", "Europe/London");
      const run = body({ timeZone: "Asia/Kolkata" });
      expect((await save(me.cookies, run)).statusCode).toBe(201);
      expect((await save(me.cookies, { ...run, timeZone: "America/New_York" })).statusCode).toBe(200);
      expect((await sql<{ time_zone: string | null }[]>`SELECT time_zone FROM runs WHERE id = ${run.runId}`)[0]?.time_zone).toBe("Asia/Kolkata");
    });

    it("a zone name longer than 64 is refused, and nothing is kept", async () => {
      const me = await makeUser("longzone");
      const run = body({ timeZone: "A".repeat(65) });
      expect((await save(me.cookies, run)).statusCode).toBe(400);
      expect(await sql`SELECT 1 FROM runs WHERE id = ${run.runId}`).toHaveLength(0);
    });
  });

  it("37u, the second running hunt's G4: an account zone Node knows and the database does not: every reader answers", async () => {
    // Node still takes "US/Pacific-New"; Postgres 16's list has dropped it, and AT TIME ZONE refuses it. It is read as the
    // zone Node names it, America/Los_Angeles (item 42).
    const me = await makeUser("pacific-new", "US/Pacific-New");
    const run = body({ startedAt: "2026-06-10T23:30:00.000Z" });
    expect((await save(me.cookies, run)).statusCode).toBe(201);
    const page = await inject({ method: "GET", url: "/v1/geo/runs", cookies: me.cookies });
    expect(page.statusCode, page.body).toBe(200);
    expect(runPageSchema.parse(JSON.parse(page.body)).items.map((r) => r.day)).toEqual(["2026-06-10"]);
    const opened = await open(me.cookies, run.runId);
    expect(opened.statusCode, opened.body).toBe(200);
    for (const url of ["/v1/geo/runs/days?month=2026-06", "/v1/geo/runs/records", "/v1/geo/run-plan", "/v1/geo/runs?upTo=2026-06-10"]) {
      const res = await inject({ method: "GET", url, cookies: me.cookies });
      expect(res.statusCode, `${url}: ${res.body}`).toBe(200);
    }
    const changed = await inject({ method: "PATCH", url: `/v1/geo/runs/${run.runId}`, body: { effort: 3 }, cookies: me.cookies });
    expect(changed.statusCode, changed.body).toBe(200);
    expect((await remove(me.cookies, run.runId)).statusCode).toBe(204);

    // And no account takes such a zone from now on: the phone's zone is kept only where the database knows it, by the
    // name every database knows (item 42: "US/Pacific-New" is America/Los_Angeles); one that is no zone, or an offset,
    // is not kept, and the zone the person had stays.
    const phone = await makeUser("pacific-new-phone", "Europe/London");
    const zoneNow = async () => (await sql<{ timezone: string | null }[]>`SELECT timezone FROM users WHERE id = ${phone.id}`)[0]?.timezone;
    for (const odd of ["Mars/Olympus_Mons", "+05:30"]) {
      expect((await inject({ method: "PATCH", url: "/v1/users/me", body: { timezone: odd }, cookies: phone.cookies })).statusCode, odd).toBe(200);
      expect(await zoneNow(), odd).toBe("Europe/London");
    }
    expect((await inject({ method: "PATCH", url: "/v1/users/me", body: { timezone: "US/Pacific-New" }, cookies: phone.cookies })).statusCode).toBe(200);
    expect(await zoneNow()).toBe("America/Los_Angeles");
    expect((await inject({ method: "PATCH", url: "/v1/users/me", body: { timezone: "asia/kolkata" }, cookies: phone.cookies })).statusCode).toBe(200);
    expect(await zoneNow()).toBe("Asia/Kolkata");
  });

  it("37o, round one L2: a zone written in other letters is kept as Postgres names it", async () => {
    const me = await makeUser("letters", "asia/kolkata");
    const run = body();
    expect((await save(me.cookies, run)).statusCode).toBe(201);
    expect((await sql<{ time_zone: string | null }[]>`SELECT time_zone FROM runs WHERE id = ${run.runId}`)[0]?.time_zone).toBe("Asia/Kolkata");
  });

  it("thirty changes or deletes a minute for a person; somebody else at the same address goes on", async () => {
    const me = await makeUser("limit");
    const other = await makeUser("limit-other");
    // One gym's wi-fi: both people at one address, a fresh one for each run of the test.
    const gym = `198.51.${String(Math.floor(Math.random() * 250))}.${String(Math.floor(Math.random() * 250) + 1)}`;
    const run = body();
    expect((await save(me.cookies, run)).statusCode).toBe(201);
    for (let i = 0; i < 30; i++) expect((await change(me.cookies, run.runId, { effort: (i % 10) + 1 }, gym)).statusCode).toBe(200);
    expect((await change(me.cookies, run.runId, { effort: 5 }, gym)).statusCode).toBe(429);
    expect((await remove(me.cookies, run.runId, gym)).statusCode).toBe(429);
    const theirs = body();
    expect((await save(other.cookies, theirs)).statusCode).toBe(201);
    expect((await change(other.cookies, theirs.runId, { effort: 5 }, gym)).statusCode).toBe(200);
    expect((await remove(other.cookies, theirs.runId, gym)).statusCode).toBe(204);
  });
});
