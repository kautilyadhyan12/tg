// The gamification repo: the only file that writes streaks, user_xp, user_achievements, training_weeks and
// weekly_challenges, and the reads over the person's own history that their rules need. Every query is keyed by the person.
import type { Sql, TransactionSql } from "postgres";
import type { StreakState } from "./streak.js";
import { EMPTY_STREAK } from "./streak.js";
import { EARLY_BIRD_BEFORE_HOUR, FORM_MASTER_FROM, NIGHT_OWL_FROM_HOUR, PERFECT_FORM_FROM, RUN_COUNTS_FROM_M, WORKOUT_COUNTS_FROM_MS } from "@app/shared";
import { STEP_XP_MOST_A_DAY, WORKOUTS_PAID_A_DAY } from "./xp.js";
import { shown as shownAppWorkout } from "../appWorkouts/repo.js";

// A pooled handle OR a transaction: safe for plain reads. A lock is typed TransactionSql: on a pooled handle it would be
// released at once and hold nothing.
type SqlOrTx = Sql | TransactionSql;

/** SQL: a workout that counts (`WORKOUT_COUNTS_FROM_MS`), of a table named `w`; and a run that counts, named `r`. */
export const workoutCounts = (sql: SqlOrTx) => sql`coalesce(w.duration_ms, 0) >= ${WORKOUT_COUNTS_FROM_MS}`;
const runCounts = (sql: SqlOrTx) => sql`r.distance_m >= ${RUN_COUNTS_FROM_M} AND r.run_calc_version IS NOT NULL`;

/** One settling of a person at a time (`settle`): the streak, badges and XP are read and written together. Held whether
 *  or not they have any row yet, so two first saves at once cannot lose one another's. */
export async function lockPerson(tx: TransactionSql, userId: string): Promise<void> {
  await tx`SELECT pg_advisory_xact_lock(hashtext(${`xp:${userId}`}))`;
}

export async function getStreak(sql: SqlOrTx, userId: string): Promise<StreakState> {
  const [r] = await sql<{ current: number; longest: number; last_week: string | null; freezes_available: number }[]>`
    SELECT current, longest, last_week::text, freezes_available FROM streaks WHERE user_id = ${userId}`;
  return r === undefined ? EMPTY_STREAK : { current: r.current, longest: r.longest, lastWeek: r.last_week, freezesAvailable: r.freezes_available };
}

export async function upsertStreak(tx: TransactionSql, userId: string, state: StreakState): Promise<void> {
  await tx`
    INSERT INTO streaks (user_id, current, longest, last_week, freezes_available, updated_at)
    VALUES (${userId}, ${state.current}, ${state.longest}, ${state.lastWeek}, ${state.freezesAvailable}, now())
    ON CONFLICT (user_id) DO UPDATE SET
      current = EXCLUDED.current, longest = EXCLUDED.longest, last_week = EXCLUDED.last_week,
      freezes_available = EXCLUDED.freezes_available, updated_at = now()
    WHERE (streaks.current, streaks.longest, streaks.last_week, streaks.freezes_available)
      IS DISTINCT FROM (EXCLUDED.current, EXCLUDED.longest, EXCLUDED.last_week, EXCLUDED.freezes_available)`;
}

export interface EarnedRow {
  code: string;
  earnedAt: Date;
}

export async function listEarned(sql: SqlOrTx, userId: string): Promise<EarnedRow[]> {
  const rows = await sql<{ code: string; earned_at: Date }[]>`
    SELECT code, earned_at FROM user_achievements
    WHERE user_id = ${userId} ORDER BY earned_at ASC, code ASC`;
  return rows.map((r) => ({ code: r.code, earnedAt: r.earned_at }));
}

/** Gives these stages, once each: a second time keeps the first day. A stage the table does not have yet (an update
 *  before its seed) waits for the next save or read. */
export async function awardAchievements(tx: TransactionSql, userId: string, codes: readonly string[]): Promise<void> {
  if (codes.length === 0) return;
  await tx`
    INSERT INTO user_achievements (user_id, code)
    SELECT ${userId}, a.code FROM achievements a WHERE a.code = ANY(${[...codes]}::text[])
    ON CONFLICT (user_id, code) DO NOTHING`;
}

/** The time zone the person's total was last worked out in; null before it first was. */
export async function workedOutZone(tx: TransactionSql, userId: string): Promise<string | null> {
  const [row] = await tx<{ zone: string | null }[]>`SELECT worked_out_zone AS zone FROM user_xp WHERE user_id = ${userId}`;
  return row?.zone ?? null;
}

/** What a settling follows: something deleted; the person's days read on another clock; or null, a save or a read. */
export type Change = "deleted" | "moved" | null;

/** Keeps the total. `now` is the total as the person's history gives it, and `worked_out_xp` the most it has given since the
 *  last deletion or move. What they have can differ from both, and never falls by itself:
 *  - a save or a read adds what the history gained, and leaves a drop alone: it may be a deletion whose own settling comes next;
 *  - a deletion takes what the history has lost since the last one, never past what the rest of it still gives;
 *  - a move to another time zone, which puts the same history on other days, adds nothing and takes nothing. */
export async function upsertXp(tx: TransactionSql, userId: string, now: number, timeZone: string, change: Change): Promise<number> {
  const rows = await tx<{ total_xp: number }[]>`
    INSERT INTO user_xp (user_id, total_xp, worked_out_xp, worked_out_zone, updated_at) VALUES (${userId}, ${now}, ${now}, ${timeZone}, now())
    ON CONFLICT (user_id) DO UPDATE SET
      total_xp = CASE ${change ?? "none"}::text
        WHEN 'moved' THEN user_xp.total_xp
        WHEN 'deleted' THEN greatest(user_xp.total_xp + EXCLUDED.worked_out_xp - user_xp.worked_out_xp, least(user_xp.total_xp, EXCLUDED.worked_out_xp))
        ELSE user_xp.total_xp + greatest(EXCLUDED.worked_out_xp - user_xp.worked_out_xp, 0) END,
      worked_out_xp = CASE WHEN ${change === null} THEN greatest(user_xp.worked_out_xp, EXCLUDED.worked_out_xp) ELSE EXCLUDED.worked_out_xp END,
      worked_out_zone = EXCLUDED.worked_out_zone, updated_at = now()
    RETURNING total_xp`;
  return rows[0]?.total_xp ?? now;
}

/** SQL: everything that makes a day a training day, as (day, saved, id), `saved` being when the server got it: a workout that counts (its id), a run that counts,
 *  a visit to any gym (Kd, 2026-09-01), and a gym workout from a watch that the screens show (Kd, 2026-12-04). A visit's
 *  day is the day the gym wrote, as both saw it on screen; the others' are the person's own. */
const trainingItemsSql = (sql: SqlOrTx, userId: string, timeZone: string) => sql`
  SELECT (w.started_at AT TIME ZONE ${timeZone})::date AS day, w.created_at AS saved, w.id
  FROM workouts w WHERE w.user_id = ${userId} AND ${workoutCounts(sql)}
  UNION ALL
  SELECT (r.started_at AT TIME ZONE ${timeZone})::date, r.created_at, NULL::uuid
  FROM runs r WHERE r.user_id = ${userId} AND ${runCounts(sql)}
  UNION ALL
  SELECT g.day, g.created_at, NULL::uuid
  FROM gym_attendance g WHERE g.user_id = ${userId}
  UNION ALL
  SELECT (a.started_at AT TIME ZONE ${timeZone})::date, a.created_at, NULL::uuid
  FROM app_workouts a WHERE a.user_id = ${userId} AND ${shownAppWorkout(sql)}`;

/** The person's training days, once each, oldest first: the streak, a perfect week and a month all read this one list.
 *  `timeZone` is one Postgres knows, bound as a value, here and below. */
export async function trainingDays(sql: SqlOrTx, userId: string, timeZone: string): Promise<string[]> {
  const rows = await sql<{ day: string }[]>`SELECT DISTINCT t.day::text AS day FROM (${trainingItemsSql(sql, userId, timeZone)}) t ORDER BY 1`;
  return rows.map((r) => r.day);
}

/** The same list, from one day to another. */
export async function trainingDaysBetween(sql: SqlOrTx, userId: string, timeZone: string, from: string, to: string): Promise<string[]> {
  const rows = await sql<{ day: string }[]>`
    SELECT DISTINCT t.day::text AS day FROM (${trainingItemsSql(sql, userId, timeZone)}) t WHERE t.day BETWEEN ${from}::date AND ${to}::date ORDER BY 1`;
  return rows.map((r) => r.day);
}

/** The training days from one day to another as they stood just before this workout of the person's was saved. */
export async function daysBeforeWorkout(sql: SqlOrTx, userId: string, timeZone: string, from: string, to: string, workoutId: string): Promise<string[]> {
  const rows = await sql<{ day: string }[]>`
    SELECT DISTINCT t.day::text AS day
    FROM (${trainingItemsSql(sql, userId, timeZone)}) t
    JOIN workouts own ON own.id = ${workoutId} AND own.user_id = ${userId}
    WHERE t.day BETWEEN ${from}::date AND ${to}::date AND t.id IS DISTINCT FROM own.id
      AND (t.saved, coalesce(t.id::text, '')) < (own.created_at, own.id::text)`;
  return rows.map((r) => r.day);
}

/** Whether the stored streak has reached the week of `day`: false for a visit the streak was never worked out for. */
export async function streakHasWeek(sql: Sql, userId: string, day: string): Promise<boolean> {
  const rows = await sql`SELECT 1 FROM streaks WHERE user_id = ${userId} AND last_week >= date_trunc('week', ${day}::date)::date`;
  return rows.length > 0;
}

/** SQL: the workouts that count, each with its place among the person's of its day, the first saved first: the place never
 *  changes when a workout is saved later, so what one was told it earned stays true. */
const placedWorkouts = (sql: SqlOrTx, userId: string, timeZone: string) => sql`
  SELECT w.id, w.avg_form_score, w.kcal_point, w.duration_ms, w.started_at AT TIME ZONE ${timeZone} AS local,
         row_number() OVER (PARTITION BY (w.started_at AT TIME ZONE ${timeZone})::date ORDER BY w.created_at, w.id) AS place
  FROM workouts w WHERE w.user_id = ${userId} AND ${workoutCounts(sql)}`;

export interface WorkoutFigures {
  workouts: number;
  trainedMs: number;
  kcal: number;
  perfectForm: number;
  form90: number;
  morning: number;
  night: number;
  paid: number;
  paidExcellent: number;
  paidPerfect: number;
}

/** The person's workouts that count, added up; `paid…` are the ones that earn XP. */
export async function workoutFigures(sql: SqlOrTx, userId: string, timeZone: string): Promise<WorkoutFigures> {
  const [r] = await sql<Record<keyof WorkoutFigures, string>[]>`
    SELECT count(*) AS workouts, coalesce(sum(p.duration_ms), 0) AS "trainedMs", coalesce(sum(p.kcal_point), 0) AS kcal,
           count(*) FILTER (WHERE p.avg_form_score >= ${PERFECT_FORM_FROM}) AS "perfectForm",
           count(*) FILTER (WHERE p.avg_form_score >= ${FORM_MASTER_FROM}) AS form90,
           count(*) FILTER (WHERE extract(hour FROM p.local) < ${EARLY_BIRD_BEFORE_HOUR}) AS morning,
           count(*) FILTER (WHERE extract(hour FROM p.local) >= ${NIGHT_OWL_FROM_HOUR}) AS night,
           count(*) FILTER (WHERE p.place <= ${WORKOUTS_PAID_A_DAY}) AS paid,
           count(*) FILTER (WHERE p.place <= ${WORKOUTS_PAID_A_DAY} AND p.avg_form_score BETWEEN 80 AND 99) AS "paidExcellent",
           count(*) FILTER (WHERE p.place <= ${WORKOUTS_PAID_A_DAY} AND p.avg_form_score >= 100) AS "paidPerfect"
    FROM (${placedWorkouts(sql, userId, timeZone)}) p`;
  const n = (key: keyof WorkoutFigures): number => Number(r?.[key] ?? 0);
  return {
    workouts: n("workouts"),
    trainedMs: n("trainedMs"),
    kcal: n("kcal"),
    perfectForm: n("perfectForm"),
    form90: n("form90"),
    morning: n("morning"),
    night: n("night"),
    paid: n("paid"),
    paidExcellent: n("paidExcellent"),
    paidPerfect: n("paidPerfect"),
  };
}

/** One workout's place among its day's, from 1; null for one that does not count, or is not theirs. */
export async function workoutPlace(sql: SqlOrTx, userId: string, timeZone: string, workoutId: string): Promise<number | null> {
  const [r] = await sql<{ place: string }[]>`SELECT p.place FROM (${placedWorkouts(sql, userId, timeZone)}) p WHERE p.id = ${workoutId}`;
  return r === undefined ? null : Number(r.place);
}

export interface OtherFigures {
  exerciseFamilies: number;
  runs: number;
  runMetres: number;
  runSeconds: number;
  meals: number;
  photoMeals: number;
  foodDays: number;
  steps: number;
  stepThousands: number;
  classesAttended: number;
  gymChallenges: number;
}

/** Everything else the badges and XP count, from the person's own rows. */
export async function otherFigures(sql: SqlOrTx, userId: string, timeZone: string, now: Date): Promise<OtherFigures> {
  const [families, runs, meals, steps, classes, challenges] = await Promise.all([
    sql<{ n: number }[]>`
      SELECT count(DISTINCT e.family)::int AS n
      FROM workout_sets s JOIN exercises e ON e.id = s.exercise_id JOIN workouts w ON w.id = s.workout_id
      WHERE s.user_id = ${userId} AND ${workoutCounts(sql)}`,
    sql<{ n: number; metres: string; seconds: string }[]>`
      SELECT count(*)::int AS n, coalesce(sum(r.distance_m), 0) AS metres, coalesce(sum(r.duration_s), 0) AS seconds
      FROM runs r WHERE r.user_id = ${userId} AND ${runCounts(sql)}`,
    sql<{ n: number; photos: number; days: number }[]>`
      SELECT count(*)::int AS n, count(*) FILTER (WHERE origin = 'photo')::int AS photos,
             count(DISTINCT (taken_at AT TIME ZONE ${timeZone})::date)::int AS days
      FROM meal_logs WHERE user_id = ${userId}`,
    sql<{ steps: string; thousands: string }[]>`
      SELECT coalesce(sum(steps), 0) AS steps, coalesce(sum(least(steps / 1000, ${STEP_XP_MOST_A_DAY}::int)), 0) AS thousands
      FROM step_days WHERE user_id = ${userId}`,
    sql<{ n: number }[]>`
      SELECT count(*)::int AS n FROM gym_class_bookings b
      JOIN gym_class_sessions s ON s.gym_id = b.gym_id AND s.id = b.session_id
      WHERE b.user_id = ${userId} AND b.status = 'attended' AND s.starts_at <= ${now}`,
    sql<{ n: number }[]>`SELECT count(*)::int AS n FROM gym_challenge_finishes WHERE user_id = ${userId}`,
  ]);
  return {
    exerciseFamilies: families[0]?.n ?? 0,
    runs: runs[0]?.n ?? 0,
    runMetres: Number(runs[0]?.metres ?? 0),
    runSeconds: Number(runs[0]?.seconds ?? 0),
    meals: meals[0]?.n ?? 0,
    photoMeals: meals[0]?.photos ?? 0,
    foodDays: meals[0]?.days ?? 0,
    steps: Number(steps[0]?.steps ?? 0),
    stepThousands: Number(steps[0]?.thousands ?? 0),
    classesAttended: classes[0]?.n ?? 0,
    gymChallenges: challenges[0]?.n ?? 0,
  };
}

/** Whether the person is a member of any business now. */
export async function atAGym(sql: SqlOrTx, userId: string): Promise<boolean> {
  return (await sql`SELECT 1 FROM gym_members WHERE user_id = ${userId} AND removed_at IS NULL LIMIT 1`).length > 0;
}

/** The training days a week the person had planned, by the Monday of each week kept; null where they had answered none. */
export async function keptPlannedDays(sql: SqlOrTx, userId: string): Promise<Map<string, number | null>> {
  const rows = await sql<{ week: string; planned: number | null }[]>`
    SELECT week_start::text AS week, planned_days AS planned FROM training_weeks WHERE user_id = ${userId}`;
  return new Map(rows.map((r) => [r.week, r.planned]));
}

export async function keepPlannedDays(tx: TransactionSql, userId: string, weeks: readonly (readonly [week: string, planned: number | null])[]): Promise<void> {
  if (weeks.length === 0) return;
  await tx`
    INSERT INTO training_weeks (user_id, week_start, planned_days)
    SELECT ${userId}, t.week, t.planned
    FROM jsonb_to_recordset(${tx.json(weeks.map(([week, planned]) => ({ week, planned })))}::jsonb) AS t(week date, planned smallint)
    ON CONFLICT (user_id, week_start) DO UPDATE SET planned_days = EXCLUDED.planned_days`;
}

/** These stages are had, and never told on the phone: what Safe mode pauses, and what the switch to new rules brings. */
export async function markTold(sql: SqlOrTx, userId: string, codes: readonly string[] | null): Promise<void> {
  await sql`
    UPDATE user_achievements SET told_at = now()
    WHERE user_id = ${userId} AND told_at IS NULL ${codes === null ? sql`` : sql`AND code = ANY(${[...codes]}::text[])`}`;
}

// ── Weekly challenges (ROADMAP 35b) ─────────────────────────────────────────

export interface WeekPicksRow {
  weekStart: string; // 'YYYY-MM-DD', a Monday
  /** The zone the week was picked in; its days are read in it. */
  timeZone: string;
  codes: string[];
  /** Paused by Safe mode in this week. */
  heldCodes: string[];
}

interface WeekPicksDbRow {
  week_start: string;
  time_zone: string;
  codes: string[];
  held_codes: string[];
}

const toWeekPicks = (r: WeekPicksDbRow): WeekPicksRow => ({
  weekStart: r.week_start,
  timeZone: r.time_zone,
  codes: r.codes,
  heldCodes: r.held_codes,
});

/** The week's challenges, kept; null when none were picked for it. */
export async function getWeekPicks(sql: SqlOrTx, userId: string, weekStart: string): Promise<WeekPicksRow | null> {
  const rows = await sql<WeekPicksDbRow[]>`
    SELECT week_start::text AS week_start, time_zone, codes, held_codes FROM weekly_challenges
    WHERE user_id = ${userId} AND week_start = ${weekStart}::date`;
  const row = rows[0];
  return row === undefined ? null : toWeekPicks(row);
}

/** Keeps the week's challenges unless another request kept some first: the first pick
 *  stands. True when this call kept them. */
export async function insertWeekPicks(
  sql: SqlOrTx,
  userId: string,
  weekStart: string,
  timeZone: string,
  codes: readonly string[],
): Promise<boolean> {
  const rows = await sql`
    INSERT INTO weekly_challenges (user_id, week_start, time_zone, codes)
    VALUES (${userId}, ${weekStart}::date, ${timeZone}, ${sql.array([...codes])}::text[])
    ON CONFLICT (user_id, week_start) DO NOTHING
    RETURNING 1`;
  return rows.length > 0;
}

/** A week whose kept challenges the app no longer has gets new ones, unless another
 *  request replaced them first. */
export async function replaceWeekPicks(
  sql: SqlOrTx,
  userId: string,
  weekStart: string,
  was: readonly string[],
  timeZone: string,
  codes: readonly string[],
): Promise<void> {
  await sql`
    UPDATE weekly_challenges
    SET time_zone = ${timeZone}, codes = ${sql.array([...codes])}::text[], held_codes = '{}'
    WHERE user_id = ${userId} AND week_start = ${weekStart}::date AND codes = ${sql.array([...was])}::text[]`;
}

/** The week's challenges Safe mode has paused (`codesToHold`), written under the XP lock. */
export async function setHeldCodes(tx: TransactionSql, userId: string, weekStart: string, held: readonly string[]): Promise<void> {
  await tx`
    UPDATE weekly_challenges SET held_codes = ${tx.array([...held])}::text[]
    WHERE user_id = ${userId} AND week_start = ${weekStart}::date`;
}

export async function listWeekPicks(sql: SqlOrTx, userId: string): Promise<WeekPicksRow[]> {
  const rows = await sql<WeekPicksDbRow[]>`
    SELECT week_start::text AS week_start, time_zone, codes, held_codes FROM weekly_challenges
    WHERE user_id = ${userId} ORDER BY week_start`;
  return rows.map(toWeekPicks);
}

/** The week's challenges this workout could have finished: picked before it was saved, for a week it may be in. */
export async function weekPicksBefore(sql: SqlOrTx, userId: string, workoutId: string, weekStarts: readonly string[]): Promise<WeekPicksRow[]> {
  const rows = await sql<WeekPicksDbRow[]>`
    SELECT c.week_start::text AS week_start, c.time_zone, c.codes, c.held_codes
    FROM weekly_challenges c JOIN workouts own ON own.id = ${workoutId} AND own.user_id = c.user_id
    WHERE c.user_id = ${userId} AND c.week_start = ANY(${[...weekStarts]}::date[]) AND c.created_at <= own.created_at`;
  return rows.map(toWeekPicks);
}

/** Whether the camera scored any of the person's workouts from `since` up to `until`. */
export async function usedCameraBetween(sql: SqlOrTx, userId: string, since: Date, until: Date): Promise<boolean> {
  const rows = await sql`
    SELECT 1 FROM workouts
    WHERE user_id = ${userId} AND started_at >= ${since} AND started_at <= ${until}
      AND avg_form_score IS NOT NULL LIMIT 1`;
  return rows.length > 0;
}

export interface WeekFactsRow {
  weekStart: string;
  trainingDays: number;
  kcalBurned: number;
  trainingMinutes: number;
  form80Workouts: number;
  form90Workouts: number;
  families: number;
  foodDays: number;
}

/** SQL: only the workouts, of a table named `w`, saved before this one, or up to and with it. */
const savedUpTo = (sql: SqlOrTx, upTo: { workoutId: string; withIt: boolean } | undefined) =>
  upTo === undefined
    ? sql``
    : sql`AND ((w.created_at, w.id) < (SELECT own.created_at, own.id FROM workouts own WHERE own.id = ${upTo.workoutId}) OR (${upTo.withIt} AND w.id = ${upTo.workoutId}))`;

/** Each named week's facts from the person's own workouts that count, their sets, and their meals, bucketed by
 *  the Monday of the person's time zone. timeZone is a validated IANA name
 *  (safeTimeZone), bound as a value. A week with nothing in it is absent. */
export async function weekFacts(
  sql: SqlOrTx,
  userId: string,
  timeZone: string,
  weekStarts: readonly string[],
  upTo?: { workoutId: string; withIt: boolean },
): Promise<WeekFactsRow[]> {
  if (weekStarts.length === 0) return [];
  // A range the index can use: a day either side covers every time zone. Weeks inside it
  // that were not asked for are dropped below.
  const sorted = [...weekStarts].sort();
  const from = new Date(Date.parse(`${sorted[0] ?? ""}T00:00:00Z`) - 86_400_000);
  const to = new Date(Date.parse(`${sorted[sorted.length - 1] ?? ""}T00:00:00Z`) + 8 * 86_400_000);
  const asked = new Set(weekStarts);
  const workouts = await sql<
    { week: string; days: string; kcal: string; ms: string; form80: string; form90: string }[]
  >`
    SELECT date_trunc('week', started_at AT TIME ZONE ${timeZone})::date::text AS week,
           count(DISTINCT (started_at AT TIME ZONE ${timeZone})::date) AS days,
           coalesce(sum(kcal_point), 0) AS kcal,
           coalesce(sum(duration_ms), 0) AS ms,
           count(*) FILTER (WHERE avg_form_score >= 80) AS form80,
           count(*) FILTER (WHERE avg_form_score >= 90) AS form90
    FROM workouts w
    WHERE user_id = ${userId} AND ${workoutCounts(sql)} ${savedUpTo(sql, upTo)}
      AND started_at >= ${from} AND started_at < ${to}
    GROUP BY 1`;
  const families = await sql<{ week: string; families: string }[]>`
    SELECT date_trunc('week', s.started_at AT TIME ZONE ${timeZone})::date::text AS week,
           count(DISTINCT e.family) AS families
    FROM workout_sets s JOIN exercises e ON e.id = s.exercise_id JOIN workouts w ON w.id = s.workout_id
    WHERE s.user_id = ${userId} AND ${workoutCounts(sql)} ${savedUpTo(sql, upTo)}
      AND s.started_at >= ${from} AND s.started_at < ${to}
    GROUP BY 1`;
  const food = await sql<{ week: string; days: string }[]>`
    SELECT date_trunc('week', taken_at AT TIME ZONE ${timeZone})::date::text AS week,
           count(DISTINCT (taken_at AT TIME ZONE ${timeZone})::date) AS days
    FROM meal_logs
    WHERE user_id = ${userId}
      AND taken_at >= ${from} AND taken_at < ${to}
    GROUP BY 1`;
  const out = new Map<string, WeekFactsRow>();
  const row = (week: string): WeekFactsRow => {
    const found = out.get(week);
    if (found !== undefined) return found;
    const fresh: WeekFactsRow = {
      weekStart: week,
      trainingDays: 0,
      kcalBurned: 0,
      trainingMinutes: 0,
      form80Workouts: 0,
      form90Workouts: 0,
      families: 0,
      foodDays: 0,
    };
    out.set(week, fresh);
    return fresh;
  };
  for (const w of workouts) {
    const r = row(w.week);
    r.trainingDays = Number(w.days);
    r.kcalBurned = Number(w.kcal);
    r.trainingMinutes = Math.floor(Number(w.ms) / 60_000);
    r.form80Workouts = Number(w.form80);
    r.form90Workouts = Number(w.form90);
  }
  for (const f of families) row(f.week).families = Number(f.families);
  for (const f of food) row(f.week).foodDays = Number(f.days);
  return [...out.values()].filter((r) => asked.has(r.weekStart));
}
