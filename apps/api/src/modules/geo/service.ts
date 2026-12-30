// P2.6b — geo service: route generation orchestration + saved_routes/runs read
// seams. Route generation is fail-closed (v1 §9.3): no ORS key or an ORS blip →
// typed 503, NEVER a mock fallback (the salvage's mock generator is
// deliberately not ported — DECISIONS 2026-07-13). Scoring + weather are
// deferred to @app/engine / P5 (v1 §12); this returns normalized ORS
// candidates only.
import type { FastifyBaseLogger } from "fastify";
import type { Sql } from "postgres";
import { appDistanceTaken, appKcalTaken, cleanPauses, kcalOfRun, INDOOR_CALC_VERSION, SAVED_ROUTES_MOST, indoorSumsInSlices, stepBasisOf, RUN_CALC_VERSION, GYM_MEAL_PLAN_GIVING_WORDS, RUN_CHOICES, choiceBefore37w, hasOwnRun, ownCapOf, ownPlanOf, ownWeekSchema, planDayPlus, restartsPlan, runPickOf, runPlanAnswersSchema, runPlanOf, runsFrom, sameRace, climbFromHeights, climbSamples, heartLineFrom, heartLineSchema, heartMaxOf, heartStretches, heartSumsFrom, heartZoneSecondsFrom, heartZonesSchema, type HeartMaxResponse, type HeartZones, decodePolyline, encodePolyline, hillLineOf, hillLineSchema, paceLineSchema, routeShape, runSplitSchema, runSumsInSlices } from "@app/shared";
import type {
  GenerateRoutesRequest,
  RouteCandidate,
  RunClimb,
  RunClimbRequest,
  SavedRoute,
  SavedRouteCreate,
  ChangeRunRequest,
  RunDaysResponse,
  RunDetail,
  RunDistanceFrom,
  RunMonthTotal,
  RunSums,
  RunRecord,
  RunRecordKind,
  OwnWeek,
  RunPick,
  RunPlanAnswers,
  RunPlanResponse,
  RunRecords,
  RunSummary,
  AppRunRefused,
  AppRunRouteRefused,
  AppRunRouteRequest,
  SaveAppRunRequest,
  SaveRunRequest,
  SavedRun,
  StepLength,
} from "@app/shared";
import { z } from "zod";
import { onWorkoutSynced } from "../gamification/service.js";
import { dayInTz } from "../gamification/streak.js";
import { proFeaturesOf } from "../entitlements/service.js";
import { isLiveMemberOf, memberGymRunPlans } from "../nutrition/gymRunPlanService.js";
import { knownTimeZone } from "../timeZones/repo.js";
import { getUserPlanAndCutRules, getUserSyncContext } from "../users/service.js";
import { GeoError } from "./errors.js";
import type { HeightAsker, HeightMap } from "./heights.adapter.js";
import type { RunWork } from "./runWork.js";
import type { RouteProvider } from "./ors.adapter.js";
import * as repo from "./repo.js";
import { personAge } from "../users/repo.js";

export interface GeoDeps {
  sql: Sql;
  /** null = ORS_API_KEY unset → route generation 503s cleanly (fail-closed). */
  routeProvider: RouteProvider | null;
  log: FastifyBaseLogger;
}
type ReadDeps = Pick<GeoDeps, "sql">;

// Per-request seeds ported verbatim from routing_provider.py:239 — reproducible
// distinct candidates within one request.
const routeSeeds = (count: number): number[] => Array.from({ length: count }, (_, i) => 11 + i * 37);

/** One api_cost_events row per SUCCESSFUL ORS call (v1 §9.3; CORRECTION 2). A
 *  network/parse failure returns no completion → no row, matching the P2.6a
 *  vision ledger ruling (DECISIONS 2026-07-12). getLiveGymId + insert run as
 *  two statements — same accepted residual class (outbox owed with billing). */
async function routeLedger(deps: GeoDeps, userId: string): Promise<void> {
  await repo.insertRouteGenCostEvent(deps.sql, {
    userId,
    gymId: await repo.getLiveGymId(deps.sql, userId),
  });
}

export async function generateRoutes(
  deps: GeoDeps,
  userId: string,
  input: GenerateRoutesRequest,
): Promise<{ routes: RouteCandidate[] }> {
  if (deps.routeProvider === null) {
    throw new GeoError(503, "route_unavailable", "Route generation is temporarily unavailable.");
  }
  const provider = deps.routeProvider;
  const routes: RouteCandidate[] = [];
  for (const seed of routeSeeds(input.count)) {
    let candidate: RouteCandidate;
    try {
      candidate = await provider.generate({ lat: input.lat, lng: input.lng, targetKm: input.targetKm, seed });
    } catch (err) {
      // Fail-closed: no mock fallback. Log the cause (event + error name only,
      // R3.10 — never the coordinates/polyline) and surface a typed 503.
      deps.log.warn(
        { event: "geo.ors_failed", userId, errName: err instanceof Error ? err.name : typeof err },
        "ORS route generation failed",
      );
      throw new GeoError(503, "route_unavailable", "Route generation is temporarily unavailable. Please try again shortly.");
    }
    await routeLedger(deps, userId);
    routes.push(candidate);
  }
  return { routes };
}

// ── saved_routes CRUD (thin seams — a place for future authz/entitlement
//    hooks, matching the nutrition module's boundary) ─────────────────────────

const asSavedRoute = (r: repo.SavedRouteRow): SavedRoute => ({
  id: r.id,
  name: r.name,
  polyline: r.polyline,
  distanceM: r.distanceM,
  createdAt: r.createdAt.toISOString(),
});

/** The route kept, or "full" when the person keeps SAVED_ROUTES_MOST already. */
export async function createSavedRoute(deps: ReadDeps, userId: string, input: SavedRouteCreate): Promise<SavedRoute | "full"> {
  const row = await repo.createSavedRoute(deps.sql, userId, input, SAVED_ROUTES_MOST);
  return row === "full" ? row : asSavedRoute(row);
}

export async function listSavedRoutes(
  deps: ReadDeps,
  userId: string,
  limit: number,
  cursor: { at: Date; id: string } | null,
): Promise<{ items: SavedRoute[]; next: repo.SavedRouteRow | null }> {
  const rows = await repo.listSavedRoutes(deps.sql, userId, limit, cursor);
  const page = rows.slice(0, limit);
  return { items: page.map(asSavedRoute), next: rows.length > limit ? (page.at(-1) ?? null) : null };
}

export async function getSavedRoute(deps: ReadDeps, userId: string, id: string): Promise<SavedRoute | null> {
  const row = await repo.getSavedRoute(deps.sql, userId, id);
  return row === null ? null : asSavedRoute(row);
}

export async function deleteSavedRoute(deps: ReadDeps, userId: string, id: string): Promise<boolean> {
  return await repo.deleteSavedRoute(deps.sql, userId, id);
}

// ── runs read (record/sync = P5) ─────────────────────────────────────────────

const asRunSummary = (r: repo.RunRow): RunSummary => ({
  id: r.id,
  startedAt: r.startedAt.toISOString(),
  durationS: r.durationS,
  distanceM: r.distanceM,
  routeName: r.routeName,
  kcalPoint: r.kcalPoint,
  source: r.source,
  name: r.name ?? r.routeName ?? "Run",
  day: r.day,
  elapsedS: Math.max(r.elapsedS ?? r.durationS, r.durationS),
  climbM: r.climbM,
  shape: r.shape,
  indoor: r.indoor,
  fromApp: r.fromApp,
});

/** Where a run's distance is from (37q): the GPS outdoors; indoors, a treadmill's own where one was taken, else the steps;
 *  for a run from another app with no route (40a), the distance its app wrote. */
const distanceFromOf = (indoor: boolean, treadmillM: number | null, fromApp: string | null = null, polyline: string | null = null): RunDistanceFrom =>
  fromApp !== null && polyline === null ? "app" : !indoor ? "gps" : treadmillM !== null ? "treadmill" : "steps";

/** A zone as the database names it: one it does not know reads as UTC (37u, the second running hunt's G4: a name
 *  Node knew and the database did not failed every list of runs, and the streak's work at a save). */
const dbZone = async (sql: Sql, zone: string | null): Promise<string> => (await knownTimeZone(sql, zone)) ?? "UTC";
/** The person's own time zone, for days and months. */
const zoneOf = async (deps: ReadDeps, userId: string): Promise<string> => await dbZone(deps.sql, (await getUserSyncContext(deps.sql, userId)).timezone);

/** Where each stretch of a saved line begins, as its splits keep them. */
const startsOf = (splits: unknown): number[] => {
  const kept = splitsStoredSchema.safeParse(splits);
  return kept.success ? (kept.data.starts ?? [0]) : [0];
};

/** The old app's path (`tools/migrate-mongo` keeps it as its JSON): [lat, lng] pairs or {lat, lng}
 *  points. Read through its shape: anything else is no route at all, never a made-up one. */
const legacyPointSchema = z.union([
  z.tuple([z.number().min(-90).max(90), z.number().min(-180).max(180)]).rest(z.unknown()),
  z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) }).transform((p): [number, number] => [p.lat, p.lng]),
  z.object({ lat: z.number().min(-90).max(90), lon: z.number().min(-180).max(180) }).transform((p): [number, number] => [p.lat, p.lon]),
]);
const legacyPathSchema = z.array(legacyPointSchema).min(2);

/** A saved line's points: the coded line this app saves, or an old app's path read through its shape;
 *  null where an old app's path cannot be read. */
export function lineOf(polyline: string, legacy: boolean): [number, number][] | null {
  if (!legacy) return decodePolyline(polyline);
  let raw: unknown;
  try {
    raw = JSON.parse(polyline);
  } catch {
    return null;
  }
  const read = legacyPathSchema.safeParse(raw);
  return read.success ? read.data.map((p): [number, number] => [p[0], p[1]]) : null;
}

/** A run saved before 37c-i has no shape: made from its saved line once, and kept. */
async function withShape<T extends repo.RunRow>(deps: ReadDeps, userId: string, row: T): Promise<T> {
  if (row.shape !== null || row.shapeFrom === null) return row;
  const line = lineOf(row.shapeFrom.polyline, row.legacy);
  if (line === null) return row;
  const shape = routeShape(line, row.legacy ? [0] : startsOf(row.shapeFrom.splits));
  if (shape === null) return row;
  await repo.keepRunShape(deps.sql, userId, row.id, shape);
  return { ...row, shape };
}

/** A page of the person's runs, newest first, from the cursor or from the end of the day `upTo`; with
 *  each month the page touches, whole, and every run they have counted. A plan's `floor` (21e-iv-a) leaves out the
 *  runs begun before it, from the page, the months and the count alike: what is counted is what can be read. */
export async function listRuns(
  deps: ReadDeps,
  userId: string,
  limit: number,
  cursor: { at: Date; id: string } | null,
  upTo: string | null,
  floor: Date | null,
): Promise<{ items: RunSummary[]; next: repo.RunRow | null; months: RunMonthTotal[]; total: { runs: number; distanceM: number } }> {
  const timeZone = await zoneOf(deps, userId);
  const rows = await repo.listRuns(deps.sql, userId, limit, cursor, timeZone, upTo, floor);
  const page = rows.slice(0, limit);
  const shaped: repo.RunRow[] = [];
  for (const row of page) shaped.push(await withShape(deps, userId, row));
  const months = [...new Set(page.map((r) => r.day.slice(0, 7)))];
  const [totals, total] = await Promise.all([repo.getRunMonths(deps.sql, userId, timeZone, months, floor), repo.getRunCount(deps.sql, userId, floor)]);
  return {
    items: shaped.map(asRunSummary),
    next: rows.length > limit ? (page.at(-1) ?? null) : null,
    months: months.flatMap((m) => totals.filter((t) => t.month === m)),
    total,
  };
}

/** The calendar's month: each day the person ran, and the day of their first run; both from the plan's `floor` on
 *  (21e-iv-a), so the calendar goes back no further than the plan reads. */
export async function runCalendar(deps: ReadDeps, userId: string, month: string, floor: Date | null): Promise<RunDaysResponse> {
  const timeZone = await zoneOf(deps, userId);
  const [days, first] = await Promise.all([repo.getRunCalendar(deps.sql, userId, timeZone, month, floor), repo.getFirstRunDay(deps.sql, userId, timeZone, floor)]);
  return { month, days, first };
}

export async function runTotals(deps: ReadDeps, userId: string, since: Date | null) {
  return repo.getRunTotals(deps.sql, userId, since);
}

export async function runDays(deps: ReadDeps, userId: string, since: Date | null, timeZone: string) {
  return repo.getRunDays(deps.sql, userId, since, timeZone);
}

/** A run's heart rate zones as kept (37f-ii-a); none for a run with no heart rate. */
const zonesOf = (row: { splits: unknown; heart: repo.RunHeart | null }): HeartZones | null => {
  if (row.heart === null) return null;
  const splits = splitsStoredSchema.safeParse(row.splits);
  return splits.success ? (splits.data.zones ?? null) : null;
};

const asRunDetail = (row: repo.RunDetailRow): RunDetail => {
  const splits = splitsStoredSchema.safeParse(row.splits);
  // The phone draws a coded line: an old app's path is sent as one, or not at all where it cannot be read.
  const line = row.polyline === null ? null : lineOf(row.polyline, row.legacy);
  return {
    ...asRunSummary(row),
    polyline: line === null || row.polyline === null ? null : row.legacy ? encodePolyline(line) : row.polyline,
    distanceFrom: distanceFromOf(row.indoor, row.treadmillM, row.fromApp, row.polyline),
    steps: row.steps,
    trackStarts: row.legacy ? [0] : splits.success ? (splits.data.starts ?? [0]) : [0],
    splitsKm: splits.success ? splits.data.km : [],
    splitsMi: splits.success ? splits.data.mi : [],
    paceLine: splits.success && !row.legacy ? (splits.data.pace ?? []) : [],
    paceLocked: false,
    hillLine: splits.success && !row.legacy ? (splits.data.hills ?? []) : [],
    heartLine: splits.success && !row.legacy && row.heart !== null ? (splits.data.heart ?? []) : [],
    heartZones: zonesOf(row),
    effort: row.effort,
    note: row.note,
    leftOutM: row.leftOutM ?? 0,
    leftOutS: row.leftOutS ?? 0,
    bests: row.bests,
    records: [],
    heartAvg: row.heart?.avg ?? null,
    heartMax: row.heart?.max ?? null,
  };
};

/** A run's page as the person's plan shows it: the pace chart is KWAZO Pro's (ROADMAP 21e-iii), so
 *  without it the line is not sent, and the page says it is locked where the run has one. */
const paceForPlan = (detail: RunDetail, pro: boolean): RunDetail =>
  pro || detail.paceLine.length === 0 ? detail : { ...detail, paceLine: [], paceLocked: true };

/** The records this run holds now, from the person's records (37c-ii). */
const heldBy = (records: readonly repo.RunRecordRow[], runId: string): RunRecordKind[] =>
  records.filter((r) => r.runId === runId).map((r) => r.kind);

export async function getRun(deps: ReadDeps, userId: string, id: string): Promise<RunDetail | null> {
  const timeZone = await zoneOf(deps, userId);
  // The run and the records it holds, read at one moment: a run being changed or deleted as it is read never shows its
  // numbers from before and its records from after (39e's integrity pass, L8).
  const read = await deps.sql.begin("isolation level repeatable read read only", async (tx) => {
    const row = await repo.getRun(tx, userId, id, timeZone);
    return row === null ? null : { row, records: await repo.getRunRecords(tx, userId, timeZone, null) };
  });
  // Detail includes the polyline (owner-only — the route WHERE already bound it
  // to userId; it is never logged or returned to any other user).
  if (read === null) return null;
  const [shaped, pro] = await Promise.all([withShape(deps, userId, read.row), proFeaturesOf(deps.sql, userId)]);
  return paceForPlan({ ...asRunDetail(shaped), records: heldBy(read.records, id) }, pro);
}

/** The person's running records (37c-ii): each null while not set. On a plan with a `floor` (21e-iv-a), from the runs
 *  it reads back alone, as the workouts' records are; a run's own page still says what it holds of all of them
 *  (`getRun`), as a workout's "New record" does. */
export async function runRecords(deps: ReadDeps, userId: string, floor: Date | null): Promise<RunRecords> {
  const timeZone = await zoneOf(deps, userId);
  const [rows, all] = await Promise.all([repo.getRunRecords(deps.sql, userId, timeZone, floor), floor === null ? null : repo.getRunRecords(deps.sql, userId, timeZone, null)]);
  const of = (kind: RunRecordKind): RunRecord | null => {
    const r = rows.find((x) => x.kind === kind);
    return r === undefined ? null : { runId: r.runId, name: r.name ?? "Run", startedAt: r.startedAt.toISOString(), day: r.day, value: r.value, before: r.before };
  };
  const records = { k1: of("k1"), mile: of("mile"), k5: of("k5"), k10: of("k10"), longest: of("longest") };
  if (all === null) return records;
  const value = (kind: RunRecordKind): number | null => all.find((x) => x.kind === kind)?.value ?? null;
  return { ...records, allTime: { k1: value("k1"), mile: value("mile"), k5: value("k5"), k10: value("k10"), longest: value("longest") } };
}

/** The person changes their own run's name, how it felt or its note (37c-i); its numbers never. Null
 *  when they have no run by this id. */
export async function changeRun(deps: ReadDeps, userId: string, id: string, input: ChangeRunRequest): Promise<RunDetail | null> {
  const note = input.note === undefined ? undefined : input.note === null || input.note === "" ? null : input.note;
  const timeZone = await zoneOf(deps, userId);
  // The change holds the run until its records are read, so nothing else changes its numbers between the two (as `getRun`).
  const changed = await deps.sql.begin(async (tx) => {
    const row = await repo.changeRun(tx, userId, id, { name: input.name, effort: input.effort, note }, timeZone);
    return row === null ? null : { row, records: await repo.getRunRecords(tx, userId, timeZone, null) };
  });
  if (changed === null) return null;
  const pro = await proFeaturesOf(deps.sql, userId);
  return paceForPlan({ ...asRunDetail(changed.row), records: heldBy(changed.records, id) }, pro);
}

/** The person deletes their own run (37c-i): it and its route go for good, and the streak, badges and
 *  XP are worked out again from what is left, as after any sync. False: no run of theirs by this id.
 *  The run is gone once deleted, whatever that work does: a fault there is logged and the delete still answered,
 *  and a delete of a run already deleted works them out again, so a press that failed heals on the next (the two
 *  extra passes over running, integrity 5: a failure there left XP and the streak counting the deleted run). */
export async function deleteRun(deps: ReadDeps & { log: Pick<FastifyBaseLogger, "error"> }, userId: string, id: string): Promise<boolean> {
  const removed = await repo.removeRun(deps.sql, userId, id);
  if (!removed && !(await repo.wasRunRemoved(deps.sql, userId, id))) return false;
  try {
    await onWorkoutSynced({ sql: deps.sql }, userId, await zoneOf(deps, userId), { removed: true });
  } catch (err) {
    deps.log.error({ event: "geo.run_delete_heal_failed", userId, errName: err instanceof Error ? err.name : typeof err }, "streak, badges and XP not worked out again");
  }
  return removed;
}

// ── Record a run (ROADMAP 37a) ─────────────────────────────────────────────────────────────────

/** A saved run's splits, and where each stretch of its line begins (a pause, a stretch left out):
 *  whatever draws it later starts the line again there, never across the gap. */
const splitsStoredSchema = z.object({
  km: z.array(runSplitSchema),
  mi: z.array(runSplitSchema),
  starts: z.array(z.number().int().nonnegative()).optional(),
  /** The pace chart's two lines (37c-iii); a run saved before it has neither. */
  pace: paceLineSchema.optional(),
  hills: hillLineSchema.optional(),
  /** The heart rate chart and the five zones (37f-ii-a); a run with no heart rate, or saved before, has
   *  neither. Read through their schemas, so a line or zones that do not read are none. */
  heart: heartLineSchema.optional().catch(undefined),
  zones: heartZonesSchema.optional().catch(undefined),
});

const asSavedRun = (r: repo.SavedRunRow): SavedRun => {
  const splits = splitsStoredSchema.safeParse(r.splits);
  return {
    id: r.id,
    startedAt: r.startedAt.toISOString(),
    name: r.name ?? "Run",
    effort: r.effort,
    note: r.note,
    distanceM: r.distanceM,
    movingS: r.movingS,
    elapsedS: r.elapsedS ?? r.movingS,
    leftOutM: r.leftOutM ?? 0,
    leftOutS: r.leftOutS ?? 0,
    kcal: r.kcal ?? 0,
    splitsKm: splits.success ? splits.data.km : [],
    splitsMi: splits.success ? splits.data.mi : [],
    polyline: r.polyline ?? "",
    trackStarts: splits.success ? (splits.data.starts ?? [0]) : [0],
    climbM: r.climbM,
    heartAvg: r.heart?.avg ?? null,
    heartMax: r.heart?.max ?? null,
    heartZones: zonesOf(r),
    indoor: r.indoor !== null,
    distanceFrom: distanceFromOf(r.indoor !== null, r.indoor?.treadmillM ?? null, r.fromApp, r.polyline),
    steps: r.indoor?.steps ?? null,
  };
};

// ── A run's elevation gain (ROADMAP 37b-ii) ─────────────────────────────────────────────────────

/** How long saving a run waits for a piece of the height map it does not have yet; past it, the run is
 *  saved waiting and the worker works the climb out once the piece is here. */
export const SAVE_CLIMB_WAIT_MS = 10_000;
/** How long the summary's ask waits: the phone shows "--" meanwhile, and asks again past it. */
export const ASK_CLIMB_WAIT_MS = 25_000;

/** The metres climbed along a run's saved line (as `encodePolyline` keeps it, so the summary's ask,
 *  the save and the worker read the very same places), from the server's height map; with the hills
 *  behind its pace chart at `places` places (the pace line's length). */
export async function climbOfLine(heights: HeightMap, polyline: string, starts: readonly number[], waitMs: number, asker: HeightAsker, places: number): Promise<RunClimb> {
  const line = decodePolyline(polyline);
  if (line.length < 2) return { state: "done", m: 0, hills: [] };
  const samples = climbSamples(line, starts);
  const got = await heights.heightsAt(samples.at, waitMs, asker);
  if (got === "waiting") return { state: "waiting" };
  const m = climbFromHeights(got, samples.apart);
  return m === null ? { state: "none" } : { state: "done", m, hills: hillLineOf(got, samples.apart, places) };
}

/** The summary's ask: the run's line worked out as saving it would, its climb read, nothing kept. The maths is worked
 *  out a slice at a time, in the turn the request took (`runWork.ts`). */
export async function askClimb(deps: ReadDeps & { heights: HeightMap; work: RunWork; mathsDone: () => void }, input: RunClimbRequest, userId: string): Promise<RunClimb> {
  const sums = await deps.work.slices(() => runSumsInSlices(input.points, input.pauses, input.elapsedMs, 0, input.still));
  const line = encodePolyline(sums.track);
  // Done with the maths: the turn goes to the next run before the height map is waited for.
  deps.mathsDone();
  const asker = { id: userId, inGym: await repo.isInGym(deps.sql, userId) };
  return await climbOfLine(deps.heights, line, sums.trackStarts, ASK_CLIMB_WAIT_MS, asker, sums.paceLine.length);
}

/** A run still waiting this long after it was saved gives up: its map never came. */
export const CLIMB_GIVE_UP_DAYS = 3;

/** The runs whose climb waited for the height map, worked out again now: up to `limit` of them, newest
 *  first, for `mostMs` at most (the worker's queue is shared), each kept only while it still waits, so
 *  two workers at once change nothing twice. Runs waiting past CLIMB_GIVE_UP_DAYS have none. */
export async function workOutWaitingClimbs(
  deps: { sql: Sql; heights: HeightMap; log: Pick<FastifyBaseLogger, "error">; now?: () => number },
  opts: { limit: number; waitMs: number; mostMs: number },
): Promise<{ looked: number; kept: number; stillWaiting: number; gaveUp: number }> {
  const now = deps.now ?? Date.now;
  const until = now() + opts.mostMs;
  const gaveUp = await repo.giveUpOldClimbs(deps.sql, CLIMB_GIVE_UP_DAYS);
  const runs = await repo.listWaitingClimbs(deps.sql, opts.limit);
  let kept = 0;
  let stillWaiting = 0;
  for (const run of runs) {
    if (now() >= until) {
      stillWaiting++;
      continue;
    }
    const splits = splitsStoredSchema.safeParse(run.splits);
    let climb: RunClimb;
    try {
      const places = splits.success ? (splits.data.pace?.length ?? 0) : 0;
      climb = run.polyline === null ? { state: "done", m: 0, hills: [] } : await climbOfLine(deps.heights, run.polyline, splits.success ? (splits.data.starts ?? [0]) : [0], opts.waitMs, { id: run.userId, inGym: run.inGym }, places);
    } catch (err) {
      deps.log.error({ event: "geo.climb_failed", runId: run.id, errName: err instanceof Error ? err.name : typeof err }, "elevation gain not worked out");
      climb = { state: "waiting" };
    }
    if (climb.state === "waiting") {
      stillWaiting++;
      continue;
    }
    if (await repo.keepWaitingClimb(deps.sql, run, climb)) kept++;
  }
  return { looked: runs.length, kept, stillWaiting, gaveUp };
}

/** A run this person has already saved under this id, read before any of its points are: a send
 *  repeated is answered from the row at no cost (round one of 37a, H2). null when there is none. */
/** A run sent again: as saved, "removed" when the person deleted it, null when it is new. */
export async function savedRunIfAny(
  deps: ReadDeps & { log: Pick<FastifyBaseLogger, "error">; repeat?: () => void },
  userId: string,
  runId: string,
): Promise<SavedRun | "removed" | null> {
  const row = await repo.getSavedRun(deps.sql, userId, runId);
  if (row !== null) {
    // Told at once that this is a repeat, before the work below (the run's turn, `runWork.ts`).
    deps.repeat?.();
    // A run sent again is the one way its streak, badges and XP heal after a failure just after it was stored
    // (the hunt's E2): they are worked out again from history, as a workout's repeat does. Its points are not. The
    // run's answer is its row whatever that work does (round one, H4): a fault there never makes a stored run fail.
    try {
      await onWorkoutSynced({ sql: deps.sql }, userId, await zoneOf(deps, userId));
    } catch (err) {
      deps.log.error({ event: "geo.run_repeat_heal_failed", userId, errName: err instanceof Error ? err.name : typeof err }, "streak, badges and XP not worked out again");
    }
    // Read again once that work is done, under the lock a delete takes: a delete or a change made meanwhile is what the
    // phone is told, never the run as it stood before (the two extra passes over running, integrity 4).
    const now = await repo.getSavedRunHeld(deps.sql, userId, runId);
    if (now !== null) return asSavedRun(now);
  }
  if (!(await repo.wasRunRemoved(deps.sql, userId, runId))) return null;
  deps.repeat?.();
  return "removed";
}

/** A run sent after the person deleted it: nothing is kept (37c-i). */
export class RemovedRunError extends Error {
  constructor() {
    super("the run was deleted");
    this.name = "RemovedRunError";
  }
}

/** A phone's clock can be fast. A run that seems to end after the server's own now is moved back
 *  to end now: the run is kept, never refused (round one of 37a, H1). */
export function startedAtKept(sent: Date, elapsedMs: number, now: Date): Date {
  return sent.getTime() + elapsedMs > now.getTime() ? new Date(now.getTime() - elapsedMs) : sent;
}

/** What an indoor run's steps are measured with (37q): the person's height and what their treadmill runs taught, as
 *  the next indoor run will be saved with them. */
export async function stepLength(deps: ReadDeps, userId: string): Promise<StepLength> {
  const kept = await repo.getStepLessons(deps.sql, userId);
  const basis = stepBasisOf(kept.heightCm, kept.lessons);
  return { heightCm: basis.heightCm, heightKnown: basis.heightKnown, factor: basis.factor, learnedFrom: basis.learnedFrom };
}

/** Works every number out from the points with the shared rules and saves the run once. The
 *  person's weight is the one they keep (70 kg when there is none), as workouts' calories are. An indoor run (37q)
 *  is worked out from its step counts instead, with no route, no climb and no best efforts. The maths is worked out a
 *  slice at a time, in the turn the request took (`runWork.ts`). */
export async function saveRun(
  deps: ReadDeps & { now: () => Date; heights: HeightMap; work: RunWork; mathsDone: () => void; log: Pick<FastifyBaseLogger, "error"> },
  userId: string,
  input: SaveRunRequest,
): Promise<{ status: "created" | "duplicate"; run: SavedRun }> {
  const startedAt = startedAtKept(new Date(input.startedAt), input.elapsedMs, deps.now());
  const ctx = await getUserSyncContext(deps.sql, userId);
  const kg = ctx.weightKg ?? 0;
  let sums: RunSums;
  let polyline: string | null;
  let calcVersion = RUN_CALC_VERSION;
  let indoor: repo.NewRun["indoor"] = null;
  if (input.indoor === undefined) {
    sums = await deps.work.slices(() => runSumsInSlices(input.points, input.pauses, input.elapsedMs, kg, input.still));
    polyline = encodePolyline(sums.track);
  } else {
    // The basis the phone showed the run with, read again here: the server's own numbers are the ones kept.
    const kept = await repo.getStepLessons(deps.sql, userId);
    const { counts, treadmillM } = input.indoor;
    const basis = stepBasisOf(kept.heightCm, kept.lessons);
    const counted = await deps.work.slices(() => indoorSumsInSlices(counts, input.pauses, input.elapsedMs, kg, basis, treadmillM));
    sums = counted;
    polyline = null;
    calcVersion = INDOOR_CALC_VERSION;
    // The height the distance from the height alone was worked out with is kept beside it (37u, G1).
    indoor = { steps: counted.steps, plainM: counted.plainM, heightCm: basis.heightCm, treadmillM: counted.distanceFrom === "treadmill" ? input.indoor.treadmillM : null };
  }
  const note = input.note === null || input.note === "" ? null : input.note;
  const kept = await keepRun(deps, userId, ctx, { input, startedAt, sentStartedAt: new Date(input.startedAt), sums, polyline, calcVersion, indoor, note, kcal: sums.kcal, from: null });
  if (kept.status === "overlaps") throw new Error("a run recorded in KWAZO is never refused as another's copy");
  return kept;
}

type SaveDeps = ReadDeps & { now: () => Date; heights: HeightMap; work: RunWork; mathsDone: () => void; log: Pick<FastifyBaseLogger, "error"> };

/** What both saves share once the run's numbers are worked out: its heart rate, its climb, the row, and the streak,
 *  badges and XP worked out again. */
async function keepRun(
  deps: SaveDeps,
  userId: string,
  ctx: Awaited<ReturnType<typeof getUserSyncContext>>,
  run: {
    input: { runId: string; name: string; effort: number | null; pauses: readonly (readonly [number, number])[]; elapsedMs: number; heart?: readonly (readonly [number, number])[] | undefined; timeZone?: string | undefined };
    startedAt: Date;
    /** The start the phone sent, before `startedAtKept`. */
    sentStartedAt: Date;
    sums: RunSums;
    polyline: string | null;
    calcVersion: number;
    indoor: NonNullable<repo.NewRun["indoor"]> | null;
    note: string | null;
    kcal: number;
    from: NonNullable<repo.NewRun["from"]> | null;
  },
): Promise<{ status: "created" | "duplicate"; run: SavedRun } | { status: "overlaps"; runId: string }> {
  const { input, startedAt, sums, polyline, calcVersion, indoor, note } = run;
  // The heart rate chart and the zones (37f-ii-a), worked out here from the readings and the person's
  // maximum as it is now, and kept as they were on the day; the readings themselves are not kept.
  // The readings are put in order and cut at the pauses once, for all three.
  const stretches = heartStretches(input.heart ?? [], input.pauses, input.elapsedMs);
  const heart = heartSumsFrom(stretches);
  const heartLine = heart === null ? [] : heartLineFrom(stretches, sums.paceSpans);
  const maxNow = heart === null ? null : await heartMaxNow(deps.sql, userId);
  const zoneSeconds = maxNow === null ? null : heartZoneSecondsFrom(stretches, maxNow);
  const shape = polyline === null ? null : routeShape(sums.track, sums.trackStarts);
  // Done with the maths: the turn goes to the next run before the height map and the database are waited for.
  deps.mathsDone();
  // The run is saved whatever the height map does: anything wrong there leaves its climb waiting. Indoors there is
  // no ground under it to read.
  let climb: RunClimb = { state: "none" };
  if (polyline !== null) {
    try {
      climb = await climbOfLine(deps.heights, polyline, sums.trackStarts, SAVE_CLIMB_WAIT_MS, { id: userId, inGym: await repo.isInGym(deps.sql, userId) }, sums.paceLine.length);
    } catch (err) {
      deps.log.error({ event: "geo.climb_failed", errName: err instanceof Error ? err.name : typeof err }, "elevation gain not worked out");
      climb = { state: "waiting" };
    }
  }
  const saved = await repo.insertRun(deps.sql, userId, {
    id: input.runId,
    startedAt,
    sentStartedAt: run.sentStartedAt,
    // The zone the run was run in, as the phone kept it at Start (37u, G2), where Node and the database both know it,
    // by today's name (item 42), as the account's zone is kept (never `localtime` or `Factory`, round one L2); else the
    // person's zone as the run arrives (37o).
    timeZone: (await knownTimeZone(deps.sql, input.timeZone)) ?? (await knownTimeZone(deps.sql, ctx.timezone)),
    name: input.name,
    effort: input.effort,
    note,
    distanceM: sums.distanceM,
    movingS: sums.movingS,
    elapsedS: sums.elapsedS,
    leftOutM: sums.leftOutM,
    leftOutS: sums.leftOutS,
    kcal: run.kcal,
    splits: {
      km: sums.splitsKm,
      mi: sums.splitsMi,
      starts: sums.trackStarts,
      pace: sums.paceLine,
      hills: climb.state === "done" ? climb.hills : [],
      ...(heartLine.length > 0 ? { heart: heartLine } : {}),
      ...(zoneSeconds === null || maxNow === null ? {} : { zones: { max: maxNow, seconds: zoneSeconds } }),
    },
    polyline,
    calcVersion,
    climb,
    shape,
    bests: sums.bests,
    // Worked out here from the readings, never taken from the phone; the readings are not kept.
    heart,
    indoor,
    from: run.from,
  });
  if (saved === "removed") throw new RemovedRunError();
  if ("overlaps" in saved) return { status: "overlaps", runId: saved.overlaps };
  // On every send, as a workout's sync does: the streak, badges and XP are worked out again from history. A
  // repeat is answered before this, by savedRunIfAny, which works them out again too: a send whose first try
  // failed here heals on the next.
  await onWorkoutSynced({ sql: deps.sql }, userId, await dbZone(deps.sql, ctx.timezone));
  return { status: saved.created ? "created" : "duplicate", run: asSavedRun(saved.row) };
}

// ── A run from another app, through Health Connect (ROADMAP 40a) ────────────────────────────────

/** A run from another app with no distance anybody could have run: not saved, and the phone says why beside it. */
export class AppRunRefusedError extends Error {
  constructor(readonly reason: AppRunRefused) {
    super(`a run from another app was not saved: ${reason}`);
    this.name = "AppRunRefusedError";
  }
}

/** The numbers of a run with no route: the distance its app wrote, over the time less its pauses, with no splits, line
 *  or best efforts (so it never sets a fastest record), and calories from its average pace. */
function sumsWithoutRoute(input: SaveAppRunRequest, kg: number): RunSums {
  const pausedMs = cleanPauses(input.pauses, input.elapsedMs).reduce((sum, [from, to]) => sum + (to - from), 0);
  const movingS = Math.round(Math.max(0, input.elapsedMs - pausedMs) / 1000);
  if (input.distanceM === null || input.distanceM === 0) throw new AppRunRefusedError("no_distance");
  // Paused from start to end: no pace at all, never "faster than anyone" (round one, L2).
  if (movingS === 0) throw new AppRunRefusedError("no_moving_time");
  if (!appDistanceTaken(input.distanceM, movingS)) throw new AppRunRefusedError("too_fast");
  const distanceM = input.distanceM;
  return {
    distanceM,
    elapsedS: Math.round(input.elapsedMs / 1000),
    movingS,
    stillS: 0,
    leftOutM: 0,
    leftOutS: 0,
    kcal: Math.round(kcalOfRun([], movingS, distanceM, 0, kg)),
    splitsKm: [],
    splitsMi: [],
    track: [],
    trackStarts: [0],
    bests: { k1: null, mile: null, k5: null, k10: null },
    paceLine: [],
    paceSpans: [],
  };
}

/** Saves a run another app put into Health Connect (40a), once. With its route, every number is worked out from the
 *  route as for a run recorded in KWAZO; with none, from the distance its app wrote, where somebody could have run it.
 *  Its calories are its app's where nobody burns more, else from its pace. Not kept where the person already has the
 *  same run (`mostlyOverlaps`): "overlaps", with the run kept. */
export async function saveAppRun(deps: SaveDeps, userId: string, input: SaveAppRunRequest): Promise<{ status: "created" | "duplicate"; run: SavedRun } | { status: "overlaps"; runId: string }> {
  const startedAt = startedAtKept(new Date(input.startedAt), input.elapsedMs, deps.now());
  const ctx = await getUserSyncContext(deps.sql, userId);
  const kg = ctx.weightKg ?? 0;
  const routed = input.points.length >= 2 ? await deps.work.slices(() => runSumsInSlices(input.points, input.pauses, input.elapsedMs, kg)) : null;
  // A route that counted nothing (every place too unsure) is no route: the app's own distance is read instead.
  const useRoute = routed !== null && routed.distanceM > 0 && routed.track.length >= 2;
  const sums = useRoute ? routed : sumsWithoutRoute(input, kg);
  return await keepRun(deps, userId, ctx, {
    input: { ...input, effort: null },
    startedAt,
    sentStartedAt: new Date(input.startedAt),
    sums,
    polyline: useRoute ? encodePolyline(sums.track) : null,
    calcVersion: RUN_CALC_VERSION,
    indoor: null,
    note: null,
    kcal: appKcalTaken(input.kcal, sums.movingS) ? input.kcal : sums.kcal,
    from: { app: input.app.name, package: input.app.id },
  });
}

// ── A watch run's map, asked for on its page (ROADMAP 40a-ii) ────────────────────────────────────

/** A route that cannot be added to this run: not added, and the run's page says why. */
export class AppRunRouteRefusedError extends Error {
  constructor(readonly reason: AppRunRouteRefused) {
    super(`a route was not added: ${reason}`);
    this.name = "AppRunRouteRefusedError";
  }
}

/** How long saving a run with no route may take from its first moment to its row (no route maths, no height map's
 *  wait): only a run saved within this of its end can have had its start moved back. */
const SAVE_TAKES_MOST_MS = 10_000;
/** How far ahead of the server's clock a phone's or watch's may run and its run still take its route. */
const CLOCK_AHEAD_MOST_MS = 24 * 3_600_000;

/** The run the route was read for: started at the same moment (to the second, as it was saved), as long, and from the
 *  same app. A route read for another run, of this person's or anybody's, never lands on this one. A run that came in
 *  ending after the server's own time had its start moved back as it was saved (`startedAtKept`): it was kept ending at
 *  the save's first moment, a little before its row was written, and its app's own start, later than the kept one, is
 *  the same run's. */
export function sameAppRun(run: Pick<repo.RunForRoute, "startedAt" | "elapsedS" | "fromPackage" | "createdAt">, input: Pick<AppRunRouteRequest, "startedAt" | "elapsedMs" | "app">): boolean {
  if (run.fromPackage === null || run.fromPackage !== input.app.id || run.elapsedS !== Math.round(input.elapsedMs / 1000)) return false;
  const kept = run.startedAt.getTime();
  const sent = Date.parse(input.startedAt);
  if (Math.abs(kept - sent) < 1000) return true;
  const savedFrom = kept + input.elapsedMs;
  const rowAt = run.createdAt.getTime();
  // The database's clock and the server's may differ by a moment.
  return sent > kept && sent - kept <= CLOCK_AHEAD_MOST_MS && savedFrom <= rowAt + 2000 && rowAt - savedFrom <= SAVE_TAKES_MOST_MS;
}

/** Adds its route to a run brought in from another app with none (40a-ii): the person pressed Show map on the run's page
 *  and allowed it in Android's own box. Every number the route gives is worked out from it, as for a run whose route
 *  came with it (`saveAppRun`): its distance, moving time, splits, pace chart, best efforts, climb, the heart rate line
 *  along it, and its calories where its app's are not taken. Its name, how it felt, its note, its heart rate and its
 *  zones stay as saved. Only the person's own run, only once, and only the run the route was read for (`sameAppRun`).
 *  Null: they have no run by this id. */
export async function addAppRunRoute(deps: SaveDeps, userId: string, runId: string, input: AppRunRouteRequest): Promise<{ status: "added" | "had"; run: RunDetail } | null> {
  const run = await repo.getRunForRoute(deps.sql, userId, runId);
  if (run === null) return null;
  if (run.fromPackage === null || run.indoor) throw new AppRunRouteRefusedError("not_from_app");
  if (run.hasRoute) return await routeHad(deps, userId, runId);
  if (!sameAppRun(run, input)) throw new AppRunRouteRefusedError("not_this_run");
  const ctx = await getUserSyncContext(deps.sql, userId);
  const sums = await deps.work.slices(() => runSumsInSlices(input.points, input.pauses, input.elapsedMs, ctx.weightKg ?? 0));
  // A route that counted nothing (every place too unsure) is no route: the run stays as it is (`saveAppRun`'s rule).
  if (!(sums.distanceM > 0) || sums.track.length < 2) throw new AppRunRouteRefusedError("unreadable");
  const kept = splitsStoredSchema.safeParse(run.splits);
  const zones = kept.success ? kept.data.zones : undefined;
  const heartLine = run.heart ? heartLineFrom(heartStretches(input.heart ?? [], input.pauses, input.elapsedMs), sums.paceSpans) : [];
  const polyline = encodePolyline(sums.track);
  const shape = routeShape(sums.track, sums.trackStarts);
  deps.mathsDone();
  let climb: RunClimb;
  try {
    climb = await climbOfLine(deps.heights, polyline, sums.trackStarts, SAVE_CLIMB_WAIT_MS, { id: userId, inGym: await repo.isInGym(deps.sql, userId) }, sums.paceLine.length);
  } catch (err) {
    deps.log.error({ event: "geo.climb_failed", errName: err instanceof Error ? err.name : typeof err }, "elevation gain not worked out");
    climb = { state: "waiting" };
  }
  const added = await repo.addRunRoute(deps.sql, userId, runId, (now) => !now.indoor && sameAppRun(now, input), {
    distanceM: sums.distanceM,
    movingS: sums.movingS,
    leftOutM: sums.leftOutM,
    leftOutS: sums.leftOutS,
    kcal: appKcalTaken(input.kcal, sums.movingS) ? input.kcal : sums.kcal,
    splits: {
      km: sums.splitsKm,
      mi: sums.splitsMi,
      starts: sums.trackStarts,
      pace: sums.paceLine,
      hills: climb.state === "done" ? climb.hills : [],
      ...(heartLine.length > 0 ? { heart: heartLine } : {}),
      ...(zones === undefined ? {} : { zones }),
    },
    polyline,
    climb,
    shape,
    bests: sums.bests,
  });
  if (added === null) return null;
  if (added === "changed") throw new AppRunRouteRefusedError("not_this_run");
  if (added === "had") return await routeHad(deps, userId, runId);
  // Its distance and best efforts changed: the streak, badges and XP are worked out again from history, as after a save.
  // A failure here is answered as one (the phone sends again), and the send that follows heals it (`routeHad`).
  await onWorkoutSynced({ sql: deps.sql }, userId, await dbZone(deps.sql, ctx.timezone));
  const detail = await getRun(deps, userId, runId);
  return detail === null ? null : { status: "added", run: detail };
}

/** A run that has its route already: as it stands, its streak, badges and XP worked out again first, so a send whose
 *  first try failed after the route was kept heals here. */
async function routeHad(deps: SaveDeps, userId: string, runId: string): Promise<{ status: "had"; run: RunDetail } | null> {
  deps.mathsDone();
  try {
    await onWorkoutSynced({ sql: deps.sql }, userId, await zoneOf(deps, userId));
  } catch (err) {
    deps.log.error({ event: "geo.run_route_heal_failed", userId, errName: err instanceof Error ? err.name : typeof err }, "streak, badges and XP not worked out again");
  }
  const detail = await getRun(deps, userId, runId);
  return detail === null ? null : { status: "had", run: detail };
}

// ── The maximum heart rate the zones are worked from (ROADMAP 37f-ii-a) ───────────────────────────

/** The person's own maximum heart rate, the one from their age, and the one the zones use now. */
export async function heartMax(deps: ReadDeps, userId: string): Promise<HeartMaxResponse> {
  const [kept, person] = await Promise.all([repo.getHeartMax(deps.sql, userId), personAge(deps.sql, userId)]);
  return { own: kept.own, fromAge: heartMaxOf(null, person.age), max: heartMaxOf(kept.own, person.age) };
}

async function heartMaxNow(sql: Sql, userId: string): Promise<number | null> {
  const [kept, person] = await Promise.all([repo.getHeartMax(sql, userId), personAge(sql, userId)]);
  return heartMaxOf(kept.own, person.age);
}

/** The person's own maximum, or none to go back to the one from their age. Runs already saved keep the
 *  zones they were saved with. */
export async function setHeartMax(deps: ReadDeps & { now: () => Date }, userId: string, own: number | null): Promise<HeartMaxResponse> {
  await repo.putHeartMax(deps.sql, userId, own, deps.now());
  return await heartMax(deps, userId);
}

// ── The run plan (ROADMAP 37d-i) ──────────────────────────────────────────────────────────────

/** Answers kept before a rule changed and no longer read are treated as none: the person answers again. */
const answersOf = (stored: unknown): RunPlanAnswers | null => {
  const parsed = runPlanAnswersSchema.safeParse(stored);
  return parsed.success ? parsed.data : null;
};

/** A week kept before a rule changed and no longer read is treated as none: the person writes it again. */
const ownWeekOf = (stored: unknown): OwnWeek | null => {
  const parsed = ownWeekSchema.safeParse(stored);
  return parsed.success ? parsed.data : null;
};
/** The pick kept: a gym's names its gym, and a gym deleted since leaves no pick. */
const pickOf = (row: repo.OwnRunPlanRow | null): RunPick | null => {
  if (row === null) return null;
  if (row.choice === "gym") return row.gymId === null ? null : { choice: "gym", gymId: row.gymId };
  const choice = RUN_CHOICES.find((c) => c === row.choice);
  return choice === undefined ? null : { choice };
};

/** The person's answers and the plan from them and from the runs they recorded, their pick, their own week
 *  and each gym's run plan for them. Safe mode makes no plan of any kind, answered or not, and says so. */
export async function runPlan(deps: ReadDeps & { now: () => Date }, userId: string, canShow = false): Promise<RunPlanResponse> {
  const [row, ownRow, ctx, rules, pro] = await Promise.all([
    repo.getRunPlan(deps.sql, userId),
    repo.getOwnRunPlan(deps.sql, userId),
    getUserSyncContext(deps.sql, userId),
    getUserPlanAndCutRules(deps.sql, userId, null),
    proFeaturesOf(deps.sql, userId),
  ]);
  const safeMode = rules.answers.health?.safeMode === true;
  const answers = row === null ? null : answersOf(row.answers);
  const week = ownRow === null ? null : ownWeekOf(ownRow.days);
  const picked = pickOf(ownRow);
  const choice = choiceBefore37w(picked, hasOwnRun(week));
  // As the database names it, as every reader of runs (37u, G4).
  const timeZone = await dbZone(deps.sql, ctx.timezone);
  const today = dayInTz(deps.now(), timeZone);
  // No gym's plan is read or marked as reached: it reaches the member once they can see it.
  if (safeMode) return { answers, plan: { kind: "none", why: "safe_mode" }, today, choice, own: null, capM: null, gymChoice: null, gyms: [] };
  // Safe mode first: nobody is asked to pay for a plan they cannot run yet. Then the run plan is KWAZO Pro's
  // (ROADMAP 21e-iii), a business's included: a free person's answers and weeks are kept, and nothing is sent.
  if (!pro) return { answers: null, plan: { kind: "none", why: "pro_only" }, today, choice: "suggested", own: null, capM: null, gymChoice: null, gyms: [] };
  const startDay = row === null || answers === null ? null : dayInTz(row.startedAt, timeZone);
  const planFrom = startDay !== null && answers !== null && answers.doesRun !== "no" ? runsFrom(startDay, today) : null;
  // The last 30 days, for the 10 % line beside a run of one's own. The suggested plan's own window starts 30
  // days before its start or today, whichever is earlier, so it is never later than these 30 days: it reads
  // exactly the runs it read before one's own plan existed.
  const runs = await repo.getRunPlanDays(deps.sql, userId, timeZone, planFrom ?? planDayPlus(today, -30), ownRow?.daysSavedAt ?? null);
  // Runs started since the week was saved, their longest that day: the only ones that may fill another day.
  const after = runs.flatMap((x) => (x.longestAfterM > 0 ? [{ ...x, longestM: x.longestAfterM }] : []));
  const own = hasOwnRun(week) ? { week, days: ownPlanOf({ week, today, runs, after }) } : null;
  const capM = ownCapOf({ today, runs, answeredLongest: startDay !== null && answers?.longestM != null ? { day: startDay, m: answers.longestM } : null });
  // A gym's plan reaches the member when an app that shows it asks with it shown (`canShow`, the query's gyms=1).
  const { gyms, shown } = await memberGymRunPlans({ sql: deps.sql, now: deps.now }, userId, {
    today, runs, capM, canShow, pick: (given) => runPickOf(picked, given, hasOwnRun(week)),
  });
  const ofGyms = { gymChoice: shown.choice === "gym" ? shown.gymId : null, gyms };
  if (row === null || answers === null || startDay === null) return { answers: null, plan: null, today, choice, own, capM, ...ofGyms };
  const raceDay = row.raceAt === null ? null : dayInTz(row.raceAt, timeZone);
  return { answers, plan: runPlanOf({ answers, startDay, raceDay, today, safeMode, runs: planFrom === null ? [] : runs }), today, choice, own, capM, ...ofGyms };
}

export async function setRunPlan(deps: ReadDeps & { now: () => Date }, userId: string, answers: RunPlanAnswers, canShow = false): Promise<RunPlanResponse> {
  const now = deps.now();
  await repo.changeRunPlan(
    deps.sql,
    userId,
    (before) => {
      const kept = before === null ? null : answersOf(before.answers);
      // Its weeks are kept unless what the plan starts from changed; a race time keeps the day it was given.
      const startedAt = before !== null && kept !== null && !restartsPlan(kept, answers) ? before.startedAt : now;
      const raceAt = answers.race === null ? null : before !== null && kept !== null && sameRace(kept.race, answers.race) ? (before.raceAt ?? now) : now;
      return { answers, startedAt, raceAt };
    },
    now,
  );
  return runPlan(deps, userId, canShow);
}

/** Suggested, My plan or a gym's plan, kept on the server so every screen and phone shows the same. A gym the
 *  person is not a live member of is refused, as Food's pick of a gym is (31g). */
export async function setRunChoice(deps: ReadDeps & { now: () => Date }, userId: string, pick: RunPick, canShow = false): Promise<RunPlanResponse> {
  if (pick.choice === "gym" && !(await isLiveMemberOf({ sql: deps.sql }, pick.gymId, userId))) {
    throw new GeoError(404, "not_member", GYM_MEAL_PLAN_GIVING_WORDS.not_member);
  }
  await repo.putRunChoice(deps.sql, userId, pick, deps.now());
  return runPlan(deps, userId, canShow);
}

/** The person's own week, the whole of it each time; writing it picks My plan. */
export async function setOwnRunPlan(deps: ReadDeps & { now: () => Date }, userId: string, days: OwnWeek, canShow = false): Promise<RunPlanResponse> {
  await repo.putOwnWeek(deps.sql, userId, days, deps.now());
  return runPlan(deps, userId, canShow);
}

/** The metres a person has run, all time, for their profile (38b): a sum and nothing else of a run, so the business's
 *  own code, which shows it to other members, never reads the runs table itself. */
export async function metresRunAllTime(sql: Sql, userId: string): Promise<number> {
  return (await repo.getRunCount(sql, userId, null)).distanceM;
}
