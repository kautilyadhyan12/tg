// Gym workouts from a watch through Google Health Connect (ROADMAP Stage 5 item 40d): the only file that touches
// `app_workouts` and `app_workout_removed_ids`. Every query is keyed by the person.
//
// One workout told twice is kept once, the job's worst thing being one workout shown twice (`mostlyOverlaps` in
// packages/shared/src/appRuns.ts: two sessions are one where they share at least half of the longer one's time). On the
// way in, under one lock a person: a watch's workout that is the same as one the person already has (another app's copy
// kept before, a workout recorded in KWAZO, a run) is not kept, nor one they deleted, from any app. On the way out
// (`shown`): one recorded in KWAZO, or a run, saved AFTER the watch's copy takes its place, since KWAZO's own is the one
// with its sets.
import { APP_PLAIN_WORKOUT } from "@app/shared";
import type { Sql, TransactionSql } from "postgres";
import { RUN_COUNTS_FROM_M } from "../gamification/xp.js";

type Db = Sql | TransactionSql;

/** A watch's gym workout as kept. */
export interface AppWorkoutRow {
  id: string;
  kind: number;
  name: string;
  startedAt: Date;
  endedAt: Date;
  movingS: number;
  kcal: number | null;
  heartAvg: number | null;
  heartMax: number | null;
  fromApp: string;
}

interface DbRow {
  id: string;
  kind: number;
  name: string;
  started_at: Date;
  ended_at: Date;
  moving_s: number;
  kcal: number | null;
  heart_avg: number | null;
  heart_max: number | null;
  from_app: string;
}

const toRow = (r: DbRow): AppWorkoutRow => ({
  id: r.id,
  kind: r.kind,
  name: r.name,
  startedAt: r.started_at,
  endedAt: r.ended_at,
  movingS: r.moving_s,
  kcal: r.kcal,
  heartAvg: r.heart_avg,
  heartMax: r.heart_max,
  fromApp: r.from_app,
});

const columns = (sql: Db) => sql`a.id, a.kind, a.name, a.started_at, a.ended_at, a.moving_s, a.kcal, a.heart_avg, a.heart_max, a.from_app`;

/** How long before a watch's workout another session may begin and still mostly overlap it: twice the longest watch
 *  workout (6 hours). One that began X earlier and shares S of its time is at least X + S long, so S * 2 >= X + S needs
 *  S >= X, and S is at most the watch workout's own 6 hours. Lets the person's index answer. */
const BEFORE = "12 hours";

/** SQL, for the row `a` of `app_workouts`: no workout recorded in KWAZO and no run of the person's is the same session
 *  (`mostlyOverlaps`: their shared time is more than none and at least half of the longer one's). A KWAZO workout ends at
 *  `ended_at`, or its start and its length where it kept no end; a run at its start and its longer time. Only a run that
 *  counts (as the streak counts it: `RUN_COUNTS_FROM_M` and worked out) takes a gym workout's place: a run that counts
 *  nowhere would take the day out of the streak and the totals with it (round one, L1). A counting run the person deleted
 *  still stands for its copy saved with no kind of its own (`APP_PLAIN_WORKOUT`: Strava's plain "Workout" of a run), which
 *  is that run told again and never shows in its place (40f, H1); a strength session it hid shows again. */
export const shown = (sql: Db) => sql`
  NOT EXISTS (
    SELECT 1 FROM (
      SELECT w.started_at AS s, coalesce(w.ended_at, w.started_at + coalesce(w.duration_ms, 0) * interval '1 millisecond') AS e
      FROM workouts w
      WHERE w.user_id = a.user_id AND w.started_at > a.started_at - ${BEFORE}::interval AND w.started_at < a.ended_at
      UNION ALL
      SELECT r.started_at AS s, r.started_at + coalesce(greatest(r.elapsed_s, r.duration_s), r.duration_s) * interval '1 second' AS e
      FROM runs r
      WHERE r.user_id = a.user_id AND r.started_at > a.started_at - ${BEFORE}::interval AND r.started_at < a.ended_at
        AND r.distance_m >= ${RUN_COUNTS_FROM_M} AND r.run_calc_version IS NOT NULL
      UNION ALL
      SELECT d.started_at AS s, d.ended_at AS e
      FROM run_removed_ids d
      WHERE a.kind = ${APP_PLAIN_WORKOUT} AND d.user_id = a.user_id AND d.counted
        AND d.started_at > a.started_at - ${BEFORE}::interval AND d.started_at < a.ended_at
    ) o
    WHERE least(o.e, a.ended_at) > greatest(o.s, a.started_at)
      AND 2 * (least(o.e, a.ended_at) - greatest(o.s, a.started_at)) >= greatest(o.e - o.s, a.ended_at - a.started_at)
  )`;

/** One person's saves and deletes weighed against each other's times one at a time, so two copies of one workout sent at
 *  once can never both be kept. */
const lockTimes = async (tx: TransactionSql, userId: string): Promise<void> => {
  await tx`SELECT pg_advisory_xact_lock(hashtext(${`app-workout-times:${userId}`}))`;
};

export interface NewAppWorkout {
  id: string;
  kind: number;
  name: string;
  startedAt: Date;
  endedAt: Date;
  movingS: number;
  kcal: number | null;
  heart: { avg: number; max: number } | null;
  timeZone: string | null;
  fromApp: string;
  fromPackage: string;
}

/** What saving came to (`APP_WORKOUT_STATUSES`): "foreign" where the id is somebody else's, kept or deleted (the route
 *  answers as for an id that does not exist). */
export type SaveOutcome = { status: "added" | "had"; row: AppWorkoutRow } | { status: "same" | "removed" | "foreign" };

/** Whether [s, e) and the stored times are the same session (`mostlyOverlaps`), in SQL for the rows named `o`. */
const sameAs = (sql: Db, s: Date, e: Date) => sql`
  least(o.e, ${e}::timestamptz) > greatest(o.s, ${s}::timestamptz)
  AND 2 * (least(o.e, ${e}::timestamptz) - greatest(o.s, ${s}::timestamptz)) >= greatest(o.e - o.s, ${e}::timestamptz - ${s}::timestamptz)`;

export async function saveAppWorkout(sql: Sql, userId: string, w: NewAppWorkout): Promise<SaveOutcome> {
  return await sql.begin(async (tx) => {
    await lockTimes(tx, userId);
    // Deleted: kept nothing. Another person's deleted id is refused as it was while their workout stood.
    const removed = (await tx<{ user_id: string }[]>`SELECT user_id FROM app_workout_removed_ids WHERE id = ${w.id}`)[0];
    if (removed !== undefined) return { status: removed.user_id === userId ? ("removed" as const) : ("foreign" as const) };
    const had = (await tx<(DbRow & { user_id: string })[]>`SELECT ${columns(tx)}, a.user_id FROM app_workouts a WHERE a.id = ${w.id}`)[0];
    if (had !== undefined) return had.user_id === userId ? { status: "had" as const, row: toRow(had) } : { status: "foreign" as const };
    const from = new Date(w.startedAt.getTime() - 12 * 3_600_000);
    // The same workout as one the person deleted, from this app or another, or a plain "Workout" of a run they deleted:
    // never comes back.
    const gone = await tx`
      SELECT 1 FROM (SELECT started_at AS s, ended_at AS e FROM app_workout_removed_ids
                     WHERE user_id = ${userId} AND started_at > ${from} AND started_at < ${w.endedAt}
                     UNION ALL
                     SELECT started_at AS s, ended_at AS e FROM run_removed_ids
                     WHERE ${w.kind === APP_PLAIN_WORKOUT} AND user_id = ${userId} AND counted
                       AND started_at > ${from} AND started_at < ${w.endedAt}) o
      WHERE ${sameAs(tx, w.startedAt, w.endedAt)} LIMIT 1`;
    if (gone.length > 0) return { status: "removed" as const };
    // The same workout as one the person has: another app's copy kept before, a workout recorded in KWAZO, a run.
    const same = await tx`
      SELECT 1 FROM (
        SELECT started_at AS s, ended_at AS e FROM app_workouts
        WHERE user_id = ${userId} AND started_at > ${from} AND started_at < ${w.endedAt}
        UNION ALL
        SELECT started_at AS s, coalesce(ended_at, started_at + coalesce(duration_ms, 0) * interval '1 millisecond') AS e FROM workouts
        WHERE user_id = ${userId} AND started_at > ${from} AND started_at < ${w.endedAt}
        UNION ALL
        SELECT started_at AS s, started_at + coalesce(greatest(elapsed_s, duration_s), duration_s) * interval '1 second' AS e FROM runs
        WHERE user_id = ${userId} AND started_at > ${from} AND started_at < ${w.endedAt}
          AND distance_m >= ${RUN_COUNTS_FROM_M} AND run_calc_version IS NOT NULL
      ) o
      WHERE ${sameAs(tx, w.startedAt, w.endedAt)} LIMIT 1`;
    if (same.length > 0) return { status: "same" as const };
    await tx`
      INSERT INTO app_workouts (id, user_id, kind, name, started_at, ended_at, moving_s, kcal, heart_avg, heart_max,
                                time_zone, source, from_app, from_package)
      VALUES (${w.id}, ${userId}, ${w.kind}, ${w.name}, ${w.startedAt}, ${w.endedAt}, ${w.movingS}, ${w.kcal},
              ${w.heart?.avg ?? null}, ${w.heart?.max ?? null}, ${w.timeZone}, 'health_connect', ${w.fromApp}, ${w.fromPackage})
      ON CONFLICT (id) DO NOTHING`;
    // Whose it is is read from the row as it stands: two people's first sends of one id can never both pass.
    const row = (await tx<(DbRow & { user_id: string })[]>`SELECT ${columns(tx)}, a.user_id FROM app_workouts a WHERE a.id = ${w.id}`)[0];
    if (row === undefined || row.user_id !== userId) return { status: "foreign" as const };
    return { status: "added" as const, row: toRow(row) };
  });
}

/** The person's newest shown, the first `most`; none begun before the plan's `floor` (21e-iv-a). */
export async function listAppWorkouts(sql: Sql, userId: string, most: number, floor: Date | null): Promise<AppWorkoutRow[]> {
  const rows = await sql<DbRow[]>`
    SELECT ${columns(sql)} FROM app_workouts a
    WHERE a.user_id = ${userId} AND ${shown(sql)} AND (${floor === null} OR a.started_at >= ${floor})
    ORDER BY a.started_at DESC, a.id
    LIMIT ${most}`;
  return rows.map(toRow);
}

/** One of the person's own, shown; null for somebody else's, a deleted one, or one KWAZO's own took the place of. */
export async function getAppWorkout(sql: Sql, userId: string, id: string): Promise<AppWorkoutRow | null> {
  const rows = await sql<DbRow[]>`SELECT ${columns(sql)} FROM app_workouts a WHERE a.id = ${id} AND a.user_id = ${userId} AND ${shown(sql)}`;
  return rows[0] === undefined ? null : toRow(rows[0]);
}

/** Deletes one of the person's own and keeps its id and times, so neither it nor another app's copy comes back. False
 *  where they have none by that id. */
export async function deleteAppWorkout(sql: Sql, userId: string, id: string): Promise<boolean> {
  return await sql.begin(async (tx) => {
    await lockTimes(tx, userId);
    const gone = await tx<{ started_at: Date; ended_at: Date }[]>`
      DELETE FROM app_workouts WHERE id = ${id} AND user_id = ${userId} RETURNING started_at, ended_at`;
    const row = gone[0];
    if (row === undefined) return false;
    await tx`
      INSERT INTO app_workout_removed_ids (id, user_id, started_at, ended_at)
      VALUES (${id}, ${userId}, ${row.started_at}, ${row.ended_at}) ON CONFLICT (id) DO NOTHING`;
    return true;
  });
}

/** Whether this id was answered for the person before: kept (shown or not) or deleted. */
export async function answeredBefore(sql: Sql, userId: string, id: string): Promise<boolean> {
  const rows = await sql`
    SELECT 1 FROM app_workouts WHERE id = ${id} AND user_id = ${userId}
    UNION ALL
    SELECT 1 FROM app_workout_removed_ids WHERE id = ${id} AND user_id = ${userId}
    LIMIT 1`;
  return rows.length > 0;
}

/** Whether the person deleted this id before (a second Delete is answered as the first was). */
export async function wasDeleted(sql: Sql, userId: string, id: string): Promise<boolean> {
  return (await sql`SELECT 1 FROM app_workout_removed_ids WHERE id = ${id} AND user_id = ${userId}`).length > 0;
}

// ── Progress's Calendar (the days of 64a-v, and their workouts) ──────────────────────────────────

/** Each day from `from` to `to` (both "YYYY-MM-DD", both included) and how many shown on it, in the zone each was done in,
 *  or `fallbackZone`; none before `floor` (a free plan's window), as the Calendar counts KWAZO's own workouts. */
export async function appWorkoutDays(sql: Sql, userId: string, from: string, to: string, fallbackZone: string, floor: Date | null): Promise<{ day: string; n: number }[]> {
  return await sql<{ day: string; n: number }[]>`
    WITH d AS (
      SELECT (a.started_at AT TIME ZONE coalesce(a.time_zone, ${fallbackZone}))::date AS day
      FROM app_workouts a
      WHERE a.user_id = ${userId}
        AND a.started_at >= (${from}::date - 1)::timestamp AT TIME ZONE 'UTC'
        AND a.started_at < (${to}::date + 2)::timestamp AT TIME ZONE 'UTC'
        AND (${floor === null} OR a.started_at >= ${floor})
        AND ${shown(sql)})
    SELECT to_char(day, 'YYYY-MM-DD') AS day, count(*)::int AS n
    FROM d WHERE day BETWEEN ${from}::date AND ${to}::date
    GROUP BY day ORDER BY day`;
}

/** The day's shown, in the order they started, the first `most`. */
export async function appWorkoutsOfDay(sql: Sql, userId: string, day: string, fallbackZone: string, floor: Date | null, most: number): Promise<AppWorkoutRow[]> {
  const rows = await sql<DbRow[]>`
    SELECT ${columns(sql)} FROM app_workouts a
    WHERE a.user_id = ${userId}
      AND a.started_at >= (${day}::date - 1)::timestamp AT TIME ZONE 'UTC'
      AND a.started_at < (${day}::date + 2)::timestamp AT TIME ZONE 'UTC'
      AND (a.started_at AT TIME ZONE coalesce(a.time_zone, ${fallbackZone}))::date = ${day}::date
      AND (${floor === null} OR a.started_at >= ${floor})
      AND ${shown(sql)}
    ORDER BY a.started_at, a.id
    LIMIT ${most}`;
  return rows.map(toRow);
}
