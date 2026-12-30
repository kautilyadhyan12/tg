// P2.6b — geo repo: the ONLY file that touches runs / saved_routes / geo_cache
// (v1 §6.2, R4.6). Every tenant query is keyed by the owning userId (R3.2) —
// runs/saved_routes hold GPS polylines, the most sensitive data the app holds
// (Part 4 §3.9): own-user-only, never fetched by id alone. api_cost_events and
// the gym_members spend-time lookup are metering/tenancy tables with no owning
// module; written here like the nutrition/coach tasks' disclosed crossings
// (getLiveGymId duplicated from nutrition/repo.ts — a cross-module repo import
// would violate R7.1).
import { mostlyOverlaps, namedByHour, stepBasisOf, type HeartZones, type OwnWeek, type RunBests, type RunClimb, type RunPick, type RunPlanAnswers, type RunRecordKind, type StepLesson } from "@app/shared";
import type { PendingQuery, Row, Sql, TransactionSql } from "postgres";
import { RUN_COUNTS_FROM_M } from "../gamification/xp.js";
import { ORS_ROUTE_COST_MICRO } from "./cost.js";

const DAY_MS = 86_400_000;

export interface RunRow {
  id: string;
  startedAt: Date;
  durationS: number;
  distanceM: number;
  routeName: string | null;
  kcalPoint: number | null;
  source: string;
  polyline: string | null;
  // ROADMAP 37c-i.
  name: string | null;
  elapsedS: number | null;
  climbM: number | null;
  shape: string | null;
  /** The day it began in the person's own time zone, YYYY-MM-DD. */
  day: string;
  /** What the shape is made from while it has none yet: the saved line and its splits' starts. */
  shapeFrom: { polyline: string; splits: unknown } | null;
  /** Brought over from the old app (`tools/migrate-mongo`): its line is that app's JSON path, not a coded line. */
  legacy: boolean;
  /** Run indoors (37q), with no route. */
  indoor: boolean;
  /** The app it came from through Health Connect (40a), by its name; null for a run recorded in KWAZO. */
  fromApp: string | null;
}

/** A run's own page: the summary's row and what its page shows besides. */
export interface RunDetailRow extends RunRow {
  splits: unknown;
  effort: number | null;
  note: string | null;
  leftOutM: number | null;
  leftOutS: number | null;
  bests: RunBests;
  /** Heart rate from a strap or watch (37f-i); null for a run with none. */
  heart: RunHeart | null;
  /** Indoors (37q): the steps counted, and the treadmill's distance where it was taken; null outdoors. */
  steps: number | null;
  treadmillM: number | null;
}

/** A run's average and highest heart rate, beats a minute. */
export interface RunHeart {
  avg: number;
  max: number;
}

const heartOf = (avg: number | null, max: number | null): RunHeart | null => (avg === null || max === null ? null : { avg, max });

export interface SavedRouteRow {
  id: string;
  name: string;
  polyline: string;
  distanceM: number;
  createdAt: Date;
}

interface RunDbRow {
  id: string;
  started_at: Date;
  duration_s: number;
  distance_m: number;
  route_name: string | null;
  kcal_point: number | null;
  source: string;
  polyline: string | null;
  name: string | null;
  elapsed_s: number | null;
  climb_m: number | null;
  shape: string | null;
  day: string;
  shape_polyline: string | null;
  shape_splits: unknown;
  legacy: boolean;
  kind: string;
  from_app: string | null;
}

interface RunDetailDbRow extends RunDbRow {
  splits: unknown;
  effort: number | null;
  note: string | null;
  left_out_m: number | null;
  left_out_s: number | null;
  best_1k_s: number | null;
  best_mile_s: number | null;
  best_5k_s: number | null;
  best_10k_s: number | null;
  heart_avg: number | null;
  heart_max: number | null;
  steps: number | null;
  treadmill_m: number | null;
}

interface SavedRouteDbRow {
  id: string;
  name: string;
  polyline: string;
  distance_m: number;
  created_at: Date;
}

const toRun = (r: RunDbRow): RunRow => ({
  id: r.id,
  startedAt: r.started_at,
  durationS: r.duration_s,
  distanceM: r.distance_m,
  routeName: r.route_name,
  kcalPoint: r.kcal_point,
  source: r.source,
  polyline: r.polyline,
  name: r.name,
  elapsedS: r.elapsed_s,
  climbM: r.climb_m,
  shape: r.shape,
  day: r.day,
  shapeFrom: r.shape === null && r.shape_polyline !== null ? { polyline: r.shape_polyline, splits: r.shape_splits } : null,
  legacy: r.legacy,
  indoor: r.kind === "indoor",
  fromApp: r.from_app,
});

const toRunDetail = (r: RunDetailDbRow): RunDetailRow => ({
  ...toRun(r),
  splits: r.splits,
  effort: r.effort,
  note: r.note,
  leftOutM: r.left_out_m,
  leftOutS: r.left_out_s,
  bests: { k1: r.best_1k_s, mile: r.best_mile_s, k5: r.best_5k_s, k10: r.best_10k_s },
  heart: heartOf(r.heart_avg, r.heart_max),
  steps: r.steps,
  treadmillM: r.treadmill_m,
});

const toSavedRoute = (r: SavedRouteDbRow): SavedRouteRow => ({
  id: r.id,
  name: r.name,
  polyline: r.polyline,
  distanceM: r.distance_m,
  createdAt: r.created_at,
});

// ── runs (read-only; record/sync = P5) ──────────────────────────────────────

/** A run's start on the clock of the zone it was run in (37o, E1), or of the person's zone now (`timeZone`, a
 *  safeTimeZone-validated IANA name, always a parameterized value) for a run saved with none. */
const runLocal = (sql: Sql | TransactionSql, timeZone: string) => sql`(started_at AT TIME ZONE coalesce(time_zone, ${timeZone}))`;
/** Coarse bounds for the index; the run's own day is the test. Zones lie up to 26 hours apart (UTC−12 to UTC+14), so a
 *  day of the run's own zone can begin 26 hours either side of that day in `timeZone`: two days' margin holds it (round
 *  one, L1). `dayEarly`: two days before `day` begins; `monthLate`: two days after the month from `first` ends. */
const dayEarly = (sql: Sql, day: string, timeZone: string) => sql`((${day}::date - 2)::timestamp AT TIME ZONE ${timeZone})`;
const monthLate = (sql: Sql, first: string, timeZone: string) => sql`((${first}::date + interval '1 month 2 days')::timestamp AT TIME ZONE ${timeZone})`;

/** A page of the person's runs, newest first, from the cursor, or from the end of the day `upTo` of
 *  their own time zone (`timeZone`, a safeTimeZone-validated IANA name, always a parameterized value); none begun before
 *  the plan's `floor` (21e-iv-a). */
export async function listRuns(
  sql: Sql,
  userId: string,
  limit: number,
  cursor: { at: Date; id: string } | null,
  timeZone: string,
  upTo: string | null,
  floor: Date | null,
): Promise<RunRow[]> {
  // Summary read: the saved line is never sent, only read here to make a shape for a run that has none
  // yet (saved before 37c-i), once.
  const rows = await sql<RunDbRow[]>`
    SELECT id, started_at, duration_s, distance_m, route_name, kcal_point, source, NULL AS polyline,
           name, elapsed_s, climb_m, shape, to_char(${runLocal(sql, timeZone)}, 'YYYY-MM-DD') AS day,
           CASE WHEN shape IS NULL THEN polyline END AS shape_polyline,
           CASE WHEN shape IS NULL THEN splits END AS shape_splits,
           legacy_mongo_id IS NOT NULL AS legacy, kind, from_app
    FROM runs
    WHERE user_id = ${userId}
      AND (${cursor === null} OR (started_at, id) < (${cursor?.at ?? null}, ${cursor?.id ?? null}))
      AND (${upTo === null} OR (started_at < ((${upTo}::date + 3)::timestamp AT TIME ZONE ${timeZone}) AND ${runLocal(sql, timeZone)}::date <= ${upTo}::date))
      AND (${floor === null} OR started_at >= ${floor})
    ORDER BY started_at DESC, id DESC
    LIMIT ${limit + 1}`;
  return rows.map(toRun);
}

/** Every run the person has from the plan's `floor` (21e-iv-a), counted, and its metres. */
export async function getRunCount(sql: Sql, userId: string, floor: Date | null): Promise<{ runs: number; distanceM: number }> {
  const [r] = await sql<{ n: string; m: string }[]>`
    SELECT count(*) AS n, coalesce(sum(distance_m), 0) AS m FROM runs WHERE user_id = ${userId} AND (${floor === null} OR started_at >= ${floor})`;
  return { runs: Number(r?.n ?? 0), distanceM: Number(r?.m ?? 0) };
}

/** Each named month's runs and metres, whole, in the person's own time zone (YYYY-MM); from the plan's `floor` on. */
export async function getRunMonths(sql: Sql, userId: string, timeZone: string, months: readonly string[], floor: Date | null): Promise<{ month: string; runs: number; distanceM: number }[]> {
  if (months.length === 0) return [];
  const sorted = [...months].sort();
  const from = `${sorted[0] ?? ""}-01`;
  const rows = await sql<{ month: string; n: string; m: string }[]>`
    SELECT to_char(${runLocal(sql, timeZone)}, 'YYYY-MM') AS month, count(*) AS n, coalesce(sum(distance_m), 0) AS m
    FROM runs
    WHERE user_id = ${userId}
      AND started_at >= ${dayEarly(sql, from, timeZone)}
      AND started_at < ${monthLate(sql, `${sorted[sorted.length - 1] ?? ""}-01`, timeZone)}
      AND (${floor === null} OR started_at >= ${floor})
    GROUP BY month`;
  const wanted = new Set(months);
  return rows.filter((r) => wanted.has(r.month)).map((r) => ({ month: r.month, runs: Number(r.n), distanceM: Number(r.m) }));
}

/** The days of one month the person ran, in their own time zone, with each day's runs and metres; from the plan's
 *  `floor` on. */
export async function getRunCalendar(sql: Sql, userId: string, timeZone: string, month: string, floor: Date | null): Promise<{ day: string; runs: number; distanceM: number }[]> {
  const first = `${month}-01`;
  const rows = await sql<{ day: string; n: string; m: string }[]>`
    SELECT to_char(${runLocal(sql, timeZone)}, 'YYYY-MM-DD') AS day, count(*) AS n, coalesce(sum(distance_m), 0) AS m
    FROM runs
    WHERE user_id = ${userId}
      AND started_at >= ${dayEarly(sql, first, timeZone)}
      AND started_at < ${monthLate(sql, first, timeZone)}
      AND ${runLocal(sql, timeZone)}::date >= ${first}::date
      AND ${runLocal(sql, timeZone)}::date < (${first}::date + interval '1 month')::date
      AND (${floor === null} OR started_at >= ${floor})
    GROUP BY day ORDER BY day`;
  return rows.map((r) => ({ day: r.day, runs: Number(r.n), distanceM: Number(r.m) }));
}

/** The day of the person's first run from the plan's `floor` on, in their own time zone; null with none. */
export async function getFirstRunDay(sql: Sql, userId: string, timeZone: string, floor: Date | null): Promise<string | null> {
  const [r] = await sql<{ day: string | null }[]>`
    SELECT to_char(min(${runLocal(sql, timeZone)}), 'YYYY-MM-DD') AS day FROM runs WHERE user_id = ${userId} AND (${floor === null} OR started_at >= ${floor})`;
  return r?.day ?? null;
}

/** A run's shape, kept the first time the list makes it; never over one already kept. */
export async function keepRunShape(sql: Sql, userId: string, id: string, shape: string): Promise<void> {
  await sql`UPDATE runs SET shape = ${shape} WHERE id = ${id} AND user_id = ${userId} AND shape IS NULL`;
}

/** Progress's numbers (ROADMAP 31a): the person's runs since `since`, counted and summed. */
export async function getRunTotals(
  sql: Sql,
  userId: string,
  since: Date | null,
): Promise<{ count: number; durationMs: number; kcal: number }> {
  const [r] = await sql<{ n: string; dur: string; kcal: string }[]>`
    SELECT count(*) AS n, coalesce(sum(duration_s), 0) AS dur, coalesce(sum(kcal_point), 0) AS kcal
    FROM runs
    WHERE user_id = ${userId} AND (${since === null} OR started_at >= ${since})`;
  return { count: Number(r?.n ?? 0), durationMs: Number(r?.dur ?? 0) * 1000, kcal: Number(r?.kcal ?? 0) };
}

/** The days with a run since `since`, in the person's own time zone (a safeTimeZone-validated IANA
 *  name, always a parameterized value), oldest first. */
export async function getRunDays(
  sql: Sql,
  userId: string,
  since: Date | null,
  timeZone: string,
): Promise<{ date: string; runs: number }[]> {
  const rows = await sql<{ day: string; n: string }[]>`
    SELECT to_char(${runLocal(sql, timeZone)}, 'YYYY-MM-DD') AS day, count(*) AS n
    FROM runs
    WHERE user_id = ${userId} AND (${since === null} OR started_at >= ${since})
    GROUP BY day ORDER BY day ASC`;
  return rows.map((r) => ({ date: r.day, runs: Number(r.n) }));
}

const runDetailColumns = (sql: Sql | TransactionSql, timeZone: string) => sql`
  id, started_at, duration_s, distance_m, route_name, kcal_point, source, polyline, name, elapsed_s, climb_m, shape,
  to_char(${runLocal(sql, timeZone)}, 'YYYY-MM-DD') AS day,
  CASE WHEN shape IS NULL THEN polyline END AS shape_polyline, CASE WHEN shape IS NULL THEN splits END AS shape_splits,
  splits, effort, note, left_out_m, left_out_s, legacy_mongo_id IS NOT NULL AS legacy,
  best_1k_s, best_mile_s, best_5k_s, best_10k_s, heart_avg, heart_max, kind, steps, treadmill_m, from_app`;

export async function getRun(sql: Sql | TransactionSql, userId: string, id: string, timeZone: string): Promise<RunDetailRow | null> {
  const rows = await sql<RunDetailDbRow[]>`
    SELECT ${runDetailColumns(sql, timeZone)}
    FROM runs
    WHERE id = ${id} AND user_id = ${userId}`;
  return rows[0] === undefined ? null : toRunDetail(rows[0]);
}

/** What the person changes of their own run: each field given, the others as they are. Null when they
 *  have no run by this id. */
export async function changeRun(
  sql: Sql | TransactionSql,
  userId: string,
  id: string,
  change: { name?: string | undefined; effort?: number | null | undefined; note?: string | null | undefined },
  timeZone: string,
): Promise<RunDetailRow | null> {
  const rows = await sql<RunDetailDbRow[]>`
    UPDATE runs SET
      renamed = renamed OR (${change.name !== undefined} AND ${change.name ?? null}::text IS DISTINCT FROM name),
      name = CASE WHEN ${change.name !== undefined} THEN ${change.name ?? null}::text ELSE name END,
      effort = CASE WHEN ${change.effort !== undefined} THEN ${change.effort ?? null}::smallint ELSE effort END,
      note = CASE WHEN ${change.note !== undefined} THEN ${change.note ?? null}::text ELSE note END
    WHERE id = ${id} AND user_id = ${userId}
    RETURNING ${runDetailColumns(sql, timeZone)}`;
  return rows[0] === undefined ? null : toRunDetail(rows[0]);
}

const lockRunId = async (tx: TransactionSql, id: string): Promise<void> => {
  await tx`SELECT pg_advisory_xact_lock(hashtext(${`run:${id}`}))`;
};

/** SQL: how long a run took, seconds, whichever of its two times is longer. */
const runLength = (sql: Sql | TransactionSql) => sql`coalesce(greatest(elapsed_s, duration_s), duration_s)`;
/** SQL: a run that counts, as the streak and XP count it. */
const runCounts = (sql: Sql | TransactionSql) => sql`(distance_m >= ${RUN_COUNTS_FROM_M} AND run_calc_version IS NOT NULL)`;

/** Deletes the person's run, its route with it, and keeps its id for them under the lock a save of that
 *  id takes, so a save of it still on its way keeps nothing (`insertRun`). When it began and ended is kept too, under the
 *  lock the saves weigh each other's times with, so another app's copy of it never comes back (40f, H1). False: none of
 *  theirs by it. */
export async function removeRun(sql: Sql, userId: string, id: string): Promise<boolean> {
  return await sql.begin(async (tx) => {
    await lockRunId(tx, id);
    await lockRunTimes(tx, userId);
    const rows = await tx<{ started_at: Date; len_s: number; counted: boolean }[]>`
      DELETE FROM runs WHERE id = ${id} AND user_id = ${userId}
      RETURNING coalesce(sent_started_at, started_at) AS started_at, ${runLength(tx)} AS len_s, ${runCounts(tx)} AS counted`;
    const gone = rows[0];
    if (gone === undefined) return false;
    await tx`
      INSERT INTO run_removed_ids (id, user_id, started_at, ended_at, counted)
      VALUES (${id}, ${userId}, ${gone.started_at}, ${new Date(gone.started_at.getTime() + gone.len_s * 1000)}, ${gone.counted})
      ON CONFLICT (id) DO NOTHING`;
    return true;
  });
}

/** Whether this person deleted a run by this id. */
export async function wasRunRemoved(sql: Sql, userId: string, id: string): Promise<boolean> {
  const rows = await sql`SELECT 1 FROM run_removed_ids WHERE id = ${id} AND user_id = ${userId}`;
  return rows.length > 0;
}

// ── Running records (ROADMAP 37c-ii) ─────────────────────────────────────────────────────────────

/** Runs from this long count for the longest run: the streak's and XP's own line. */
export const LONGEST_RUN_FROM_M = 200;

export interface RunRecordRow {
  kind: RunRecordKind;
  runId: string;
  name: string | null;
  startedAt: Date;
  day: string;
  value: number;
  before: number | null;
}

/** The person's records, from their own runs that this app recorded (`run_calc_version`, as XP
 *  counts them) outdoors: each distance's fastest time, the longest run from LONGEST_RUN_FROM_M, a tie held by
 *  the run that set it first; and the best before that run, from the runs begun earlier. An indoor run (37q) is the
 *  phone's guess from steps or the person's own word, so it sets none. */
export async function getRunRecords(sql: Sql | TransactionSql, userId: string, timeZone: string, floor: Date | null): Promise<RunRecordRow[]> {
  const rows = await sql<{ kind: RunRecordKind; id: string; name: string | null; started_at: Date; day: string; value: number; before: number | null }[]>`
    WITH mine AS (
      SELECT id, name, started_at, distance_m, best_1k_s, best_mile_s, best_5k_s, best_10k_s,
             to_char(${runLocal(sql, timeZone)}, 'YYYY-MM-DD') AS day
      FROM runs WHERE user_id = ${userId} AND run_calc_version IS NOT NULL AND kind = 'outdoor'
        AND (${floor === null} OR started_at >= ${floor})
    ), fastest AS (
      SELECT m.id, m.name, m.started_at, m.day, k.kind,
             CASE k.kind WHEN 'k1' THEN m.best_1k_s WHEN 'mile' THEN m.best_mile_s
                         WHEN 'k5' THEN m.best_5k_s ELSE m.best_10k_s END AS value
      FROM mine m CROSS JOIN (VALUES ('k1'), ('mile'), ('k5'), ('k10')) AS k(kind)
    ), held AS (
      SELECT DISTINCT ON (kind) * FROM fastest WHERE value IS NOT NULL ORDER BY kind, value, started_at, id
    ), longest AS (
      SELECT id, name, started_at, day, distance_m AS value FROM mine
      WHERE distance_m >= ${LONGEST_RUN_FROM_M} ORDER BY distance_m DESC, started_at, id LIMIT 1
    )
    SELECT h.kind, h.id, h.name, h.started_at, h.day, h.value,
           (SELECT min(f.value) FROM fastest f
            WHERE f.kind = h.kind AND f.value IS NOT NULL AND (f.started_at, f.id) < (h.started_at, h.id)) AS before
    FROM held h
    UNION ALL
    SELECT 'longest', l.id, l.name, l.started_at, l.day, l.value,
           (SELECT max(m.distance_m) FROM mine m
            WHERE m.distance_m >= ${LONGEST_RUN_FROM_M} AND (m.started_at, m.id) < (l.started_at, l.id)) AS before
    FROM longest l`;
  return rows.map((r) => ({ kind: r.kind, runId: r.id, name: r.name, startedAt: r.started_at, day: r.day, value: r.value, before: r.before }));
}

// ── saved_routes CRUD ────────────────────────────────────────────────────────

/** Keeps a route for the person, or "full" when they keep `most` already: counted and kept under one lock of theirs, so
 *  two saves at once can never both pass the count (the two extra passes over running, security H2). */
export async function createSavedRoute(
  sql: Sql,
  userId: string,
  input: { name: string; polyline: string; distanceM: number },
  most: number,
): Promise<SavedRouteRow | "full"> {
  return await sql.begin(async (tx) => {
    await tx`SELECT pg_advisory_xact_lock(hashtext(${`saved_routes:${userId}`}))`;
    const kept = await tx<{ n: number }[]>`SELECT count(*)::int AS n FROM saved_routes WHERE user_id = ${userId}`;
    if ((kept[0]?.n ?? 0) >= most) return "full" as const;
    const rows = await tx<SavedRouteDbRow[]>`
      INSERT INTO saved_routes (user_id, name, polyline, distance_m)
      VALUES (${userId}, ${input.name}, ${input.polyline}, ${input.distanceM})
      RETURNING id, name, polyline, distance_m, created_at`;
    const row = rows[0];
    if (row === undefined) throw new Error("saved_route insert returned no row");
    return toSavedRoute(row);
  });
}

export async function listSavedRoutes(
  sql: Sql,
  userId: string,
  limit: number,
  cursor: { at: Date; id: string } | null,
): Promise<SavedRouteRow[]> {
  const rows = await sql<SavedRouteDbRow[]>`
    SELECT id, name, polyline, distance_m, created_at
    FROM saved_routes
    WHERE user_id = ${userId}
      AND (${cursor === null} OR (created_at, id) < (${cursor?.at ?? null}, ${cursor?.id ?? null}))
    ORDER BY created_at DESC, id DESC
    LIMIT ${limit + 1}`;
  return rows.map(toSavedRoute);
}

export async function getSavedRoute(sql: Sql, userId: string, id: string): Promise<SavedRouteRow | null> {
  const rows = await sql<SavedRouteDbRow[]>`
    SELECT id, name, polyline, distance_m, created_at
    FROM saved_routes
    WHERE id = ${id} AND user_id = ${userId}`;
  return rows[0] === undefined ? null : toSavedRoute(rows[0]);
}

export async function deleteSavedRoute(sql: Sql, userId: string, id: string): Promise<boolean> {
  const rows = await sql<{ id: string }[]>`
    DELETE FROM saved_routes WHERE id = ${id} AND user_id = ${userId} RETURNING id`;
  return rows.length > 0;
}

// ── geo_cache (persistent floor under the Redis geocode cache) ───────────────

export async function geoCacheGet(
  sql: Sql,
  lat3: number,
  lng3: number,
): Promise<{ name: string; provider: string } | null> {
  const rows = await sql<{ name: string; provider: string }[]>`
    SELECT name, provider FROM geo_cache WHERE lat3 = ${lat3} AND lng3 = ${lng3}`;
  return rows[0] ?? null;
}

export async function geoCacheUpsert(
  sql: Sql,
  lat3: number,
  lng3: number,
  name: string,
  provider: string,
): Promise<void> {
  await sql`
    INSERT INTO geo_cache (lat3, lng3, name, provider, cached_at)
    VALUES (${lat3}, ${lng3}, ${name}, ${provider}, now())
    ON CONFLICT (lat3, lng3) DO UPDATE
      SET name = EXCLUDED.name, provider = EXCLUDED.provider, cached_at = now()`;
}

// ── metering (v1 §9.3: every external API call writes an api_cost_events row) ─

/** One ledger row per successful ORS call. cost_micro travels as text→::bigint
 *  (postgres.js doesn't parameterize JS bigint); units=1, ORS free/OSM tier has
 *  no per-call price so cost_micro=0 (the row is the CALL-COUNT requirement, not
 *  a dollar charge — DECISIONS 2026-07-13). */
export async function insertRouteGenCostEvent(
  sql: Sql,
  input: { userId: string; gymId: string | null },
): Promise<void> {
  await sql`
    INSERT INTO api_cost_events (user_id, gym_id, feature, provider, units, unit_type, cost_micro)
    VALUES (${input.userId}, ${input.gymId}, 'route_gen', 'ors', 1, 'route',
            ${ORS_ROUTE_COST_MICRO.toString()}::bigint)`;
}

/** Live gym at spend time (§3.10: null for direct consumers). Duplicated from
 *  nutrition/repo.ts — module-local by R7.1. */
export async function getLiveGymId(sql: Sql, userId: string): Promise<string | null> {
  const rows = await sql<{ gym_id: string }[]>`
    SELECT m.gym_id FROM gym_members m
    JOIN gyms g ON g.id = m.gym_id AND g.status = 'active'
    JOIN subscriptions s ON s.owner_type = 'gym' AND s.owner_id = m.gym_id
                         AND s.status IN ('trialing','active','past_due')
    WHERE m.user_id = ${userId} AND m.removed_at IS NULL
    LIMIT 1`;
  return rows[0]?.gym_id ?? null;
}

// ── Record a run (ROADMAP 37a) ─────────────────────────────────────────────────────────────────

/** The run's id is already another person's: refused as if it were not there. */
export class ForeignRunError extends Error {
  constructor() {
    super("run does not belong to the authenticated user");
    this.name = "ForeignRunError";
  }
}

export interface NewRun {
  id: string;
  startedAt: Date;
  /** The person's time zone as the run is saved (37o, E1), as Postgres names it (`knownTimeZone`); null for none. */
  timeZone: string | null;
  name: string;
  effort: number | null;
  note: string | null;
  distanceM: number;
  movingS: number;
  elapsedS: number;
  leftOutM: number;
  leftOutS: number;
  kcal: number;
  splits: { km: { m: number; s: number }[]; mi: { m: number; s: number }[]; starts: number[]; pace: number[]; hills: number[] };
  polyline: string | null;
  calcVersion: number;
  climb: RunClimb;
  /** The route made small for Your runs (37c-i); null with no route. */
  shape: string | null;
  /** Its fastest 1 km, mile, 5 km and 10 km (37c-ii). */
  bests: RunBests;
  /** Its average and highest heart rate (37f-i); none for a run without it. */
  heart?: RunHeart | null;
  /** Indoors (37q): the steps counted, the distance from the height alone and the height it was worked out with (37u),
   *  and the treadmill's distance where it was taken; null outdoors. Its polyline and shape are then null. */
  indoor?: { steps: number; plainM: number; heightCm: number; treadmillM: number | null } | null;
  /** From another app through Health Connect (40a): its name as the phone showed it and its package name; none for a
   *  run recorded in KWAZO. */
  from?: { app: string; package: string } | null;
  /** The start its phone sent, where the run may have been moved back (`startedAtKept`); none: it was not. */
  sentStartedAt?: Date;
}

export interface SavedRunRow {
  id: string;
  startedAt: Date;
  name: string | null;
  effort: number | null;
  note: string | null;
  distanceM: number;
  movingS: number;
  elapsedS: number | null;
  leftOutM: number | null;
  leftOutS: number | null;
  kcal: number | null;
  splits: unknown;
  polyline: string | null;
  climbM: number | null;
  heart: RunHeart | null;
  /** Indoors (37q): the steps counted, and the treadmill's distance where it was taken; null outdoors. */
  indoor: { steps: number; treadmillM: number | null } | null;
  /** The app it came from through Health Connect (40a); null for a run recorded in KWAZO. */
  fromApp: string | null;
}

interface SavedRunDbRow {
  id: string;
  started_at: Date;
  name: string | null;
  effort: number | null;
  note: string | null;
  distance_m: number;
  duration_s: number;
  elapsed_s: number | null;
  left_out_m: number | null;
  left_out_s: number | null;
  kcal_point: number | null;
  splits: unknown;
  polyline: string | null;
  climb_m: number | null;
  heart_avg: number | null;
  heart_max: number | null;
  kind: string;
  steps: number | null;
  treadmill_m: number | null;
  from_app: string | null;
}

const toSavedRun = (r: SavedRunDbRow): SavedRunRow => ({
  id: r.id,
  startedAt: r.started_at,
  name: r.name,
  effort: r.effort,
  note: r.note,
  distanceM: r.distance_m,
  movingS: r.duration_s,
  elapsedS: r.elapsed_s,
  leftOutM: r.left_out_m,
  leftOutS: r.left_out_s,
  kcal: r.kcal_point,
  splits: r.splits,
  polyline: r.polyline,
  climbM: r.climb_m,
  heart: heartOf(r.heart_avg, r.heart_max),
  indoor: r.kind === "indoor" ? { steps: r.steps ?? 0, treadmillM: r.treadmill_m } : null,
  fromApp: r.from_app,
});

/** When a run was: the start its phone sent, the start kept (moved back where that phone's clock was ahead), how long it
 *  took, and whether it counts (`RUN_COUNTS_FROM_M`). */
export interface RunTime {
  sentMs: number;
  keptMs: number;
  lenMs: number;
  counts: boolean;
}

/** Whether two of a person's runs are one run told twice (`mostlyOverlaps`), by the starts their phones sent: two copies
 *  from one phone whose clock is ahead are ahead alike, and two runs of an hour apart are not made one by both being moved
 *  back to end now (40f, H5). Where only one of the two was moved, the other's clock may have been right: then the start
 *  kept is weighed as well. */
export function sameRun(a: RunTime, b: RunTime): boolean {
  const over = (aMs: number, bMs: number) => mostlyOverlaps(aMs, aMs + a.lenMs, bMs, bMs + b.lenMs);
  if (over(a.sentMs, b.sentMs)) return true;
  return (a.sentMs !== a.keptMs) !== (b.sentMs !== b.keptMs) && over(a.keptMs, b.keptMs);
}

/** Of two runs that are one, whether `one` may stand for `other`: a run that does not count (the phone left in a locker,
 *  58 m in an hour) never takes the place of one that does, nor keeps it out (40f, H2; gym workouts since 40d). */
export const standsFor = (one: Pick<RunTime, "counts">, other: Pick<RunTime, "counts">): boolean => one.counts || !other.counts;

interface RunNear extends RunTime {
  id: string;
  fromApp: boolean;
}

/** The person's runs that are the run being saved, told before, oldest first: a run is a day long at most, so none began
 *  more than a day before; `except` is the run being saved. Under `lockRunTimes`. */
async function sameRuns(tx: TransactionSql, userId: string, run: RunTime, except: string): Promise<RunNear[]> {
  const from = new Date(Math.min(run.sentMs, run.keptMs) - DAY_MS);
  const to = new Date(Math.max(run.sentMs, run.keptMs) + run.lenMs);
  const rows = await tx<{ id: string; started_at: Date; sent_started_at: Date | null; len_s: number; counts: boolean; from_package: string | null }[]>`
    SELECT id, started_at, sent_started_at, ${runLength(tx)} AS len_s, ${runCounts(tx)} AS counts, from_package
    FROM runs
    WHERE user_id = ${userId} AND id <> ${except}
      AND ((started_at > ${from} AND started_at < ${to}) OR (sent_started_at > ${from} AND sent_started_at < ${to}))
    ORDER BY started_at, id`;
  return rows
    .map((r) => ({ id: r.id, sentMs: (r.sent_started_at ?? r.started_at).getTime(), keptMs: r.started_at.getTime(), lenMs: r.len_s * 1000, counts: r.counts, fromApp: r.from_package !== null }))
    .filter((r) => sameRun(run, r));
}

/** Whether the person deleted this very run, from this app or another. */
async function deletedBefore(tx: TransactionSql, userId: string, run: RunTime): Promise<boolean> {
  const rows = await tx<{ started_at: Date; ended_at: Date; counted: boolean }[]>`
    SELECT started_at, ended_at, counted FROM run_removed_ids
    WHERE user_id = ${userId} AND started_at > ${new Date(Math.min(run.sentMs, run.keptMs) - DAY_MS)}
      AND started_at < ${new Date(Math.max(run.sentMs, run.keptMs) + run.lenMs)}`;
  return rows.some((r) => {
    const at = r.started_at.getTime();
    const gone = { sentMs: at, keptMs: at, lenMs: r.ended_at.getTime() - at, counts: r.counted };
    return standsFor(gone, run) && sameRun(run, gone);
  });
}

/** One person's saves weighed against each other's times one at a time (40a), so two runs that are one run, sent at
 *  once, can never both be kept. Taken after the run id's own lock, always in that order. */
const lockRunTimes = async (tx: TransactionSql, userId: string): Promise<void> => {
  await tx`SELECT pg_advisory_xact_lock(hashtext(${`run-times:${userId}`}))`;
};

/** Takes copies of a run away, the run having taken their place: their ids are kept as deleted, so they never come back.
 *  Answers what the person had put on them, which stays with the run where it says nothing of it (40f, L12): the name they
 *  gave one themselves, how it felt, a note. */
async function dropCopies(tx: TransactionSql, userId: string, ids: string[]): Promise<{ named: string | null; effort: number | null; note: string | null }> {
  if (ids.length === 0) return { named: null, effort: null, note: null };
  const gone = await tx<{ name: string | null; effort: number | null; note: string | null; renamed: boolean }[]>`
    DELETE FROM runs WHERE user_id = ${userId} AND id IN ${tx(ids)} RETURNING name, effort, note, renamed`;
  await tx`INSERT INTO run_removed_ids ${tx(ids.map((id) => ({ id, user_id: userId })))} ON CONFLICT (id) DO NOTHING`;
  return {
    named: gone.find((c) => c.renamed && c.name !== null)?.name ?? null,
    effort: gone.find((c) => c.effort !== null)?.effort ?? null,
    note: gone.find((c) => c.note !== null)?.note ?? null,
  };
}

/** Saves a run once: a second send of the same id changes nothing and reads back what the first
 *  saved. Whose it is is checked on the row as it stands after the insert, so two people's first
 *  sends of one id can never both pass. */
export async function insertRun(sql: Sql, userId: string, run: NewRun): Promise<{ created: boolean; row: SavedRunRow } | "removed" | { overlaps: string }> {
  return await sql.begin(async (tx) => {
    await lockRunId(tx, run.id);
    // Deleted while its send was on its way: kept nothing (37c-i). Another person's deleted id is refused as it
    // was while their run stood (404), so a stranger learns nothing and no run ever shares a deleted id.
    const removed = await tx<{ user_id: string }[]>`SELECT user_id FROM run_removed_ids WHERE id = ${run.id}`;
    if (removed[0] !== undefined) {
      if (removed[0].user_id !== userId) throw new ForeignRunError();
      return "removed" as const;
    }
    // The same run told twice (40a, `sameRun`): a run from another app is not kept where the person already has one at that
    // time, whichever way it came, or deleted it; a run recorded in KWAZO is always kept, and a copy from another app already
    // kept gives way to it, its id kept as deleted so it never comes back. Only a run that counts stands for one that does
    // (`standsFor`): otherwise both are kept. Asked only of a run not saved before.
    await lockRunTimes(tx, userId);
    const time: RunTime = {
      sentMs: (run.sentStartedAt ?? run.startedAt).getTime(),
      keptMs: run.startedAt.getTime(),
      lenMs: Math.max(run.elapsedS, run.movingS) * 1000,
      counts: run.distanceM >= RUN_COUNTS_FROM_M,
    };
    const already = (await tx<{ user_id: string }[]>`SELECT user_id FROM runs WHERE id = ${run.id}`)[0];
    const same = already === undefined ? await sameRuns(tx, userId, time, run.id) : [];
    if (run.from && already === undefined) {
      const kept = same.find((r) => standsFor(r, time));
      if (kept !== undefined) return { overlaps: kept.id };
      if (await deletedBefore(tx, userId, time)) return "removed" as const;
    }
    const copies = run.from ? [] : same.filter((r) => r.fromApp && standsFor(time, r)).map((r) => r.id);
    const said = await dropCopies(tx, userId, copies);
    const renamed = said.named !== null && namedByHour(run.name);
    const name = renamed ? said.named : run.name;
    const effort = run.effort ?? said.effort;
    const note = run.note ?? said.note;
    const inserted = await tx`
      INSERT INTO runs (id, user_id, started_at, duration_s, distance_m, polyline, splits, kcal_point,
                        kcal_calc_version, source, name, effort, note, elapsed_s, left_out_m, left_out_s,
                        run_calc_version, climb_m, climb_state, shape, best_1k_s, best_mile_s, best_5k_s, best_10k_s,
                        heart_avg, heart_max, time_zone, kind, steps, steps_m, steps_height_cm, treadmill_m,
                        from_app, from_package, sent_started_at, renamed)
      VALUES (${run.id}, ${userId}, ${run.startedAt}, ${run.movingS}, ${run.distanceM}, ${run.polyline},
              ${tx.json(run.splits)}, ${run.kcal}, ${run.calcVersion}, ${run.from ? "health_connect" : "mobile"}, ${name}, ${effort},
              ${note}, ${run.elapsedS}, ${run.leftOutM}, ${run.leftOutS}, ${run.calcVersion},
              ${run.climb.state === "done" ? run.climb.m : null}, ${run.climb.state}, ${run.shape},
              ${run.bests.k1}, ${run.bests.mile}, ${run.bests.k5}, ${run.bests.k10},
              ${run.heart?.avg ?? null}, ${run.heart?.max ?? null},
              ${run.timeZone}, ${run.indoor ? "indoor" : "outdoor"}, ${run.indoor?.steps ?? null}, ${run.indoor?.plainM ?? null},
              ${run.indoor?.heightCm ?? null}, ${run.indoor?.treadmillM ?? null},
              ${run.from?.app ?? null}, ${run.from?.package ?? null},
              ${time.sentMs === time.keptMs ? null : new Date(time.sentMs)}, ${renamed})
      ON CONFLICT (id) DO NOTHING`;
    const rows = await tx<(SavedRunDbRow & { user_id: string })[]>`
      SELECT id, user_id, started_at, name, effort, note, distance_m, duration_s, elapsed_s, left_out_m,
             left_out_s, kcal_point, splits, polyline, climb_m, heart_avg, heart_max, kind, steps, treadmill_m, from_app
      FROM runs WHERE id = ${run.id}`;
    const row = rows[0];
    if (row === undefined || row.user_id !== userId) throw new ForeignRunError();
    return { created: inserted.count === 1, row: toSavedRun(row) };
  });
}

/** `getSavedRun` under the lock a delete of that id takes: a delete under way ends before it is read (the two extra
 *  passes over running, integrity 4). */
export async function getSavedRunHeld(sql: Sql, userId: string, id: string): Promise<SavedRunRow | null> {
  return await sql.begin(async (tx) => {
    await lockRunId(tx, id);
    const rows = await tx<SavedRunDbRow[]>`
      SELECT id, started_at, name, effort, note, distance_m, duration_s, elapsed_s, left_out_m, left_out_s,
             kcal_point, splits, polyline, climb_m, heart_avg, heart_max, kind, steps, treadmill_m, from_app
      FROM runs WHERE id = ${id} AND user_id = ${userId}`;
    return rows[0] === undefined ? null : toSavedRun(rows[0]);
  });
}

/** A run of this person's by its id, as saved; null when they have none by it. */
export async function getSavedRun(sql: Sql, userId: string, id: string): Promise<SavedRunRow | null> {
  const rows = await sql<SavedRunDbRow[]>`
    SELECT id, started_at, name, effort, note, distance_m, duration_s, elapsed_s, left_out_m, left_out_s,
           kcal_point, splits, polyline, climb_m, heart_avg, heart_max, kind, steps, treadmill_m, from_app
    FROM runs WHERE id = ${id} AND user_id = ${userId}`;
  return rows[0] === undefined ? null : toSavedRun(rows[0]);
}

// ── A watch run's map, asked for on its page (ROADMAP 40a-ii) ────────────────────────────────────

/** A person's run as its route is about to be added: when it began, how long it was, the app it came from (null for a
 *  run recorded in KWAZO), whether it has a route already, and what its heart rate and zones were saved with. */
export interface RunForRoute {
  startedAt: Date;
  elapsedS: number | null;
  /** When its row was written: a run whose start was moved back as it was saved (`startedAtKept`) ends just before. */
  createdAt: Date;
  fromPackage: string | null;
  hasRoute: boolean;
  indoor: boolean;
  /** Saved with a heart rate (37f-i): only then is a heart rate line drawn along the route. */
  heart: boolean;
  splits: unknown;
}

interface RunForRouteDbRow {
  started_at: Date;
  elapsed_s: number | null;
  created_at: Date;
  from_package: string | null;
  has_route: boolean;
  kind: string;
  heart: boolean;
  splits: unknown;
}

const toRunForRoute = (r: RunForRouteDbRow): RunForRoute => ({
  startedAt: r.started_at,
  elapsedS: r.elapsed_s,
  createdAt: r.created_at,
  fromPackage: r.from_package,
  hasRoute: r.has_route,
  indoor: r.kind === "indoor",
  heart: r.heart,
  splits: r.splits,
});

const runForRouteColumns = (sql: Sql | TransactionSql) => sql`
  started_at, elapsed_s, created_at, from_package, polyline IS NOT NULL AS has_route, kind, heart_avg IS NOT NULL AS heart, splits`;

/** The person's own run by its id, as its route is about to be added; null where they have none by it. */
export async function getRunForRoute(sql: Sql, userId: string, id: string): Promise<RunForRoute | null> {
  const rows = await sql<RunForRouteDbRow[]>`SELECT ${runForRouteColumns(sql)} FROM runs WHERE id = ${id} AND user_id = ${userId}`;
  return rows[0] === undefined ? null : toRunForRoute(rows[0]);
}

/** Everything a route gives a run, worked out from it (`addAppRunRoute`). */
export interface RunRouteSums {
  distanceM: number;
  movingS: number;
  leftOutM: number;
  leftOutS: number;
  kcal: number;
  splits: NewRun["splits"] & { heart?: number[]; zones?: HeartZones };
  polyline: string;
  climb: RunClimb;
  shape: string | null;
  bests: RunBests;
}

/** Adds its route to the person's own run, once, under the lock a save and a delete of that id take: "added"; "had" where
 *  it has a route already (sent again, or from another phone); "changed" where the run is no longer the one `expect`
 *  describes (`same` says, read under the lock); null where the person has no run by this id (deleted meanwhile, or
 *  never theirs). Its name, how it felt, its note and its heart rate stay as they are. Where the route makes it a run that
 *  counts, another app's copy of it that was kept beside it (its own app had said 150 m) gives way to it, so one run never
 *  counts twice (the re-check of 40f, N1). */
export async function addRunRoute(
  sql: Sql,
  userId: string,
  id: string,
  same: (run: RunForRoute) => boolean,
  route: RunRouteSums,
): Promise<"added" | "had" | "changed" | null> {
  return await sql.begin(async (tx) => {
    await lockRunId(tx, id);
    await lockRunTimes(tx, userId);
    const rows = await tx<RunForRouteDbRow[]>`SELECT ${runForRouteColumns(tx)} FROM runs WHERE id = ${id} AND user_id = ${userId}`;
    const row = rows[0];
    if (row === undefined) return null;
    const run = toRunForRoute(row);
    if (run.hasRoute) return "had" as const;
    if (!same(run)) return "changed" as const;
    const done = await tx`
      UPDATE runs SET
        distance_m = ${route.distanceM}, duration_s = ${route.movingS}, left_out_m = ${route.leftOutM},
        left_out_s = ${route.leftOutS}, kcal_point = ${route.kcal}, splits = ${tx.json(route.splits)},
        polyline = ${route.polyline}, climb_m = ${route.climb.state === "done" ? route.climb.m : null},
        climb_state = ${route.climb.state}, shape = ${route.shape}, best_1k_s = ${route.bests.k1},
        best_mile_s = ${route.bests.mile}, best_5k_s = ${route.bests.k5}, best_10k_s = ${route.bests.k10}
      WHERE id = ${id} AND user_id = ${userId} AND polyline IS NULL`;
    if (done.count !== 1) return "had" as const;
    if (route.distanceM >= RUN_COUNTS_FROM_M) {
      const [now] = await tx<{ kept: Date; sent: Date; len_s: number }[]>`
        SELECT started_at AS kept, coalesce(sent_started_at, started_at) AS sent, ${runLength(tx)} AS len_s FROM runs WHERE id = ${id}`;
      if (now !== undefined) {
        const time = { sentMs: now.sent.getTime(), keptMs: now.kept.getTime(), lenMs: now.len_s * 1000, counts: true };
        const copies = (await sameRuns(tx, userId, time, id)).filter((r) => r.fromApp && r.counts).map((r) => r.id);
        const said = await dropCopies(tx, userId, copies);
        if (copies.length > 0) {
          await tx`
            UPDATE runs SET name = CASE WHEN renamed THEN name ELSE coalesce(${said.named}, name) END,
                            renamed = renamed OR ${said.named !== null},
                            effort = coalesce(effort, ${said.effort}), note = coalesce(note, ${said.note})
            WHERE id = ${id} AND user_id = ${userId}`;
        }
      }
    }
    return "added" as const;
  });
}

// ── What an indoor run's steps are measured with (ROADMAP 37q) ──────────────────────────────────

/** Indoor runs whose lessons are read: more than the newest LEARN_RUNS, as some teach nothing (`learnsFrom`). */
const LESSON_ROWS = 20;

/** The person's height, from their own answers (null where they gave none), and their newest indoor runs with a
 *  treadmill's distance, newest first. Their own rows alone. A run's distance from the height alone is read at the
 *  height the person has now (37u, the second running hunt's G1): it is in straight proportion to the height it was
 *  worked out with (`stepLengthAt`), so after a height put right the lesson is the same share of the new height's
 *  step. A run saved before the height was kept with it is read as it was saved. */
export async function getStepLessons(sql: Sql, userId: string): Promise<{ heightCm: number | null; lessons: StepLesson[] }> {
  const [height, lessons] = await Promise.all([
    sql<{ height_cm: string | null }[]>`SELECT height_cm FROM user_fitness_profiles WHERE user_id = ${userId}`,
    sql<{ treadmill_m: number; steps_m: number; steps_height_cm: string | null }[]>`
      SELECT treadmill_m, steps_m, steps_height_cm FROM runs
      WHERE user_id = ${userId} AND treadmill_m IS NOT NULL AND kind = 'indoor'
      ORDER BY started_at DESC, id DESC
      LIMIT ${LESSON_ROWS}`,
  ]);
  const cm = height[0]?.height_cm ?? null;
  const heightCm = cm === null ? null : Number(cm);
  // The height a run saved now is measured with: the same number the save keeps.
  const now = stepBasisOf(heightCm, []).heightCm;
  return {
    heightCm,
    lessons: lessons.map((r) => {
      const was = r.steps_height_cm === null ? null : Number(r.steps_height_cm);
      return { treadmillM: r.treadmill_m, plainM: was !== null && was > 0 ? r.steps_m * (now / was) : r.steps_m };
    }),
  };
}

// ── A run's elevation gain, worked out again later (ROADMAP 37b-ii) ──────────────────────────────

export interface WaitingClimb {
  id: string;
  userId: string;
  /** Its runner is a member of a gym that is open (`isInGym`). */
  inGym: boolean;
  polyline: string | null;
  splits: unknown;
}

/** Runs whose elevation gain waits for a piece of the height map, the newest first: one that never
 *  stops waiting can hold up none saved after it (round one of 37b-ii, L3). */
export async function listWaitingClimbs(sql: Sql, limit: number): Promise<WaitingClimb[]> {
  const rows = await sql<{ id: string; user_id: string; polyline: string | null; splits: unknown; in_gym: boolean }[]>`
    SELECT r.id, r.user_id, r.polyline, r.splits, ${inGymOf(sql, sql`r.user_id`)} AS in_gym FROM runs r
    WHERE r.climb_state = 'waiting'
    ORDER BY r.created_at DESC, r.id
    LIMIT ${limit}`;
  return rows.map((r) => ({ id: r.id, userId: r.user_id, inGym: r.in_gym, polyline: r.polyline, splits: r.splits }));
}

/** Whether the person is a member of a gym that is open: a gym let them in (the height map's share of new squares,
 *  the two extra passes over running, security M1). */
const inGymOf = (sql: Sql, userId: PendingQuery<Row[]>): PendingQuery<Row[]> =>
  sql`EXISTS (SELECT 1 FROM gym_members m JOIN gyms g ON g.id = m.gym_id WHERE m.user_id = ${userId} AND m.removed_at IS NULL AND g.status = 'active')`;

/** `inGymOf` for one person. */
export async function isInGym(sql: Sql, userId: string): Promise<boolean> {
  const rows = await sql<{ in_gym: boolean }[]>`SELECT ${inGymOf(sql, sql`${userId}::uuid`)} AS in_gym`;
  return rows[0]?.in_gym === true;
}

/** Runs still waiting this many days after they were saved have no number: their map never came. */
export async function giveUpOldClimbs(sql: Sql, days: number): Promise<number> {
  const done = await sql`
    UPDATE runs SET climb_state = 'none'
    WHERE climb_state = 'waiting' AND created_at < now() - ${days} * interval '1 day'`;
  return done.count;
}

/** Keeps a run's elevation gain once it is known, only while it still waits: a second worker, or the
 *  same one twice, changes nothing. True when this call kept it. */
export async function keepWaitingClimb(sql: Sql, run: { id: string; userId: string }, climb: Exclude<RunClimb, { state: "waiting" }>): Promise<boolean> {
  const done = await sql`
    UPDATE runs SET climb_m = ${climb.state === "done" ? climb.m : null}, climb_state = ${climb.state},
      splits = CASE WHEN jsonb_typeof(splits) = 'object'
                    THEN splits || jsonb_build_object('hills', ${sql.json(climb.state === "done" ? climb.hills : [])}::jsonb)
                    ELSE splits END
    WHERE id = ${run.id} AND user_id = ${run.userId} AND climb_state = 'waiting'`;
  return done.count === 1;
}

// ── The run plan (ROADMAP 37d-i) ──────────────────────────────────────────────────────────────

export interface RunPlanRow {
  answers: unknown;
  startedAt: Date;
  raceAt: Date | null;
}

/** The person's own answers, by their own id only. */
export async function getRunPlan(sql: Sql, userId: string): Promise<RunPlanRow | null> {
  const rows = await sql<{ answers: unknown; started_at: Date; race_at: Date | null }[]>`
    SELECT answers, started_at, race_at FROM run_plans WHERE user_id = ${userId}`;
  const row = rows[0];
  return row === undefined ? null : { answers: row.answers, startedAt: row.started_at, raceAt: row.race_at };
}

/** The person's answers changed as `change` works them out from those kept, read and written under one lock of theirs:
 *  two changes at once are made one after the other, each from what the other left (the two extra passes over
 *  running, integrity 3: a change of the days alone, made at the same instant as a new weekly distance, kept the
 *  plan's old start). */
export async function changeRunPlan(
  sql: Sql,
  userId: string,
  change: (before: RunPlanRow | null) => { answers: RunPlanAnswers; startedAt: Date; raceAt: Date | null },
  at: Date,
): Promise<void> {
  await sql.begin(async (tx) => {
    await tx`SELECT pg_advisory_xact_lock(hashtext(${`run_plan:${userId}`}))`;
    const rows = await tx<{ answers: unknown; started_at: Date; race_at: Date | null }[]>`
      SELECT answers, started_at, race_at FROM run_plans WHERE user_id = ${userId}`;
    const row = rows[0];
    const next = change(row === undefined ? null : { answers: row.answers, startedAt: row.started_at, raceAt: row.race_at });
    await tx`
      INSERT INTO run_plans (user_id, answers, started_at, race_at, updated_at)
      VALUES (${userId}, ${tx.json(next.answers)}, ${next.startedAt}, ${next.raceAt}, ${at})
      ON CONFLICT (user_id) DO UPDATE SET answers = EXCLUDED.answers, started_at = EXCLUDED.started_at, race_at = EXCLUDED.race_at, updated_at = EXCLUDED.updated_at`;
  });
}

/** One row a day of the person's runs that this app recorded (as XP and the records count them), in
 *  their own time zone, from `fromDay`: the day's distance, its longest run, its longest moving time and
 *  how its longest run felt (a short extra jog rated hard says nothing of the planned run). */
export async function getRunPlanDays(
  sql: Sql,
  userId: string,
  timeZone: string,
  fromDay: string,
  after: Date | null = null,
): Promise<{ day: string; distanceM: number; longestM: number; movingS: number; effort: number | null; longestAfterM: number }[]> {
  // longest_after: the day's longest run started at or after `after` (one's own week saved, 37d-iii-b).
  const rows = await sql<{ day: string; m: string; longest: number; moving: number; effort: number | null; longest_after: number | null }[]>`
    SELECT to_char(${runLocal(sql, timeZone)}, 'YYYY-MM-DD') AS day,
           sum(distance_m) AS m, max(distance_m) AS longest, max(duration_s) AS moving, (array_agg(effort ORDER BY distance_m DESC, started_at))[1] AS effort,
           max(distance_m) FILTER (WHERE ${after}::timestamptz IS NULL OR started_at >= ${after}::timestamptz) AS longest_after
    FROM runs
    WHERE user_id = ${userId} AND run_calc_version IS NOT NULL
      AND started_at >= ${dayEarly(sql, fromDay, timeZone)}
      AND ${runLocal(sql, timeZone)}::date >= ${fromDay}::date
    GROUP BY 1 ORDER BY 1`;
  return rows.map((r) => ({ day: r.day, distanceM: Number(r.m), longestM: r.longest, movingS: r.moving, effort: r.effort, longestAfterM: r.longest_after ?? 0 }));
}

// ── Your own run plan (ROADMAP 37d-iii-b) ─────────────────────────────────────────────────────

export interface OwnRunPlanRow {
  choice: string | null;
  /** The gym of a gym's pick (37w); null where a deleted gym took it with it. */
  gymId: string | null;
  days: unknown;
  /** When the week last changed; null before any. */
  daysSavedAt: Date | null;
}

/** The person's own maximum heart rate (37f-ii-a), by their own id only; null while they have not given one. The
 *  age it is worked from otherwise is the date of birth's (users/repo.ts `personAge`, 14e-i). */
export async function getHeartMax(sql: Sql, userId: string): Promise<{ own: number | null }> {
  const rows = await sql<{ own: number | null }[]>`
    SELECT (SELECT bpm FROM user_heart_max WHERE user_id = ${userId}) AS own`;
  return { own: rows[0]?.own ?? null };
}

/** The person's own maximum heart rate, one statement; none deletes it. The same sent twice leaves the
 *  same row. */
export async function putHeartMax(sql: Sql, userId: string, own: number | null, at: Date): Promise<void> {
  if (own === null) {
    await sql`DELETE FROM user_heart_max WHERE user_id = ${userId}`;
    return;
  }
  await sql`
    INSERT INTO user_heart_max (user_id, bpm, updated_at) VALUES (${userId}, ${own}, ${at})
    ON CONFLICT (user_id) DO UPDATE SET bpm = EXCLUDED.bpm, updated_at = EXCLUDED.updated_at`;
}

/** The person's pick and own week, by their own id only. */
export async function getOwnRunPlan(sql: Sql, userId: string): Promise<OwnRunPlanRow | null> {
  const rows = await sql<{ choice: string | null; gym_id: string | null; days: unknown; days_saved_at: Date | null }[]>`
    SELECT choice, gym_id, days, days_saved_at FROM own_run_plans WHERE user_id = ${userId}`;
  const row = rows[0];
  return row === undefined ? null : { choice: row.choice, gymId: row.gym_id, days: row.days, daysSavedAt: row.days_saved_at };
}

/** The pick alone, a gym's with its gym (37w): one statement, the week left as it is. */
export async function putRunChoice(sql: Sql, userId: string, pick: RunPick, at: Date): Promise<void> {
  const gymId = pick.choice === "gym" ? pick.gymId : null;
  await sql`
    INSERT INTO own_run_plans (user_id, choice, gym_id, updated_at) VALUES (${userId}, ${pick.choice}, ${gymId}, ${at})
    ON CONFLICT (user_id) DO UPDATE SET choice = EXCLUDED.choice, gym_id = EXCLUDED.gym_id, updated_at = EXCLUDED.updated_at`;
}

/** The whole week, and My plan picked with it: one statement, so two at once leave the newer. When it was
 *  saved moves only when the week changed, so the same week sent twice leaves the same row. */
export async function putOwnWeek(sql: Sql, userId: string, days: OwnWeek, at: Date): Promise<void> {
  await sql`
    INSERT INTO own_run_plans (user_id, choice, days, days_saved_at, updated_at) VALUES (${userId}, 'mine', ${sql.json(days)}, ${at}, ${at})
    ON CONFLICT (user_id) DO UPDATE SET choice = 'mine', gym_id = NULL, days = EXCLUDED.days,
      days_saved_at = CASE WHEN own_run_plans.days IS NOT DISTINCT FROM EXCLUDED.days THEN own_run_plans.days_saved_at ELSE EXCLUDED.days_saved_at END,
      updated_at = EXCLUDED.updated_at`;
}
