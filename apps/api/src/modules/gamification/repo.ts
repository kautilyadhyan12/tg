// P2.3 — gamification repo: the ONLY file that touches streaks /
// user_achievements, plus the read-side stats aggregates over the workout
// tables that the badge evaluator needs (reads only — workout writes stay in
// the workouts repo). Every query keyed by userId (R3.2).
import type { Sql, TransactionSql } from "postgres";
import type { StreakState } from "./streak.js";
import { EMPTY_STREAK } from "./streak.js";
import { RUN_COUNTS_FROM_M } from "./xp.js";
import { shown as shownAppWorkout } from "../appWorkouts/repo.js";

// A pooled handle OR a transaction context — safe for plain reads. The FOR
// UPDATE lock below is typed TransactionSql (NOT this), because on a pooled
// handle FOR UPDATE autocommits and releases the lock immediately (the DPDP
// round-5 lesson, DECISIONS 2026-07-23).
type SqlOrTx = Sql | TransactionSql;

interface StreakDbRow {
  current: number;
  longest: number;
  last_activity_date: string | null; // date column → 'YYYY-MM-DD'
  freezes_available: number;
}

const toState = (r: StreakDbRow | undefined): StreakState =>
  r === undefined
    ? EMPTY_STREAK
    : {
        current: r.current,
        longest: r.longest,
        lastActivityDate: r.last_activity_date,
        freezesAvailable: r.freezes_available,
      };

/** Locked read inside the caller's transaction: two concurrent syncs of the
 *  same user serialize here — no lost streak increments. The advisory lock
 *  covers a first sync, when there is no row for FOR UPDATE to lock. */
export async function getStreakForUpdate(tx: TransactionSql, userId: string): Promise<StreakState> {
  await tx`SELECT pg_advisory_xact_lock(hashtext(${`streak:${userId}`}))`;
  const rows = await tx<StreakDbRow[]>`
    SELECT current, longest, last_activity_date::text, freezes_available
    FROM streaks WHERE user_id = ${userId} FOR UPDATE`;
  return toState(rows[0]);
}

export async function upsertStreak(
  tx: TransactionSql,
  userId: string,
  state: StreakState,
): Promise<void> {
  await tx`
    INSERT INTO streaks (user_id, current, longest, last_activity_date, freezes_available, updated_at)
    VALUES (${userId}, ${state.current}, ${state.longest}, ${state.lastActivityDate},
            ${state.freezesAvailable}, now())
    ON CONFLICT (user_id) DO UPDATE SET
      current = EXCLUDED.current,
      longest = EXCLUDED.longest,
      last_activity_date = EXCLUDED.last_activity_date,
      freezes_available = EXCLUDED.freezes_available,
      updated_at = now()`;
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

/** Idempotent award (R3.5): a retried sync re-inserting the same codes is a
 *  no-op; earned_at keeps the FIRST earn. */
export async function awardAchievements(sql: Sql, userId: string, codes: string[]): Promise<void> {
  for (const code of codes) {
    await sql`
      INSERT INTO user_achievements (user_id, code)
      VALUES (${userId}, ${code})
      ON CONFLICT (user_id, code) DO NOTHING`;
  }
}

/** Serialize XP recompute for ONE user across concurrent syncs, via an advisory
 *  TRANSACTION lock. It serializes whether or not the user_xp row exists yet —
 *  unlike `SELECT … FOR UPDATE`, which locks NOTHING on a first-ever sync (no
 *  row to lock) and let two first-syncs race to a lost update (T3 F1). The XP
 *  value is not read here: recompute derives it in full from committed rows, so
 *  the lock only has to make the read-then-upsert atomic against another sync.
 *
 *  Typed TransactionSql, NOT SqlOrTx (T3 F2). The lock is TRANSACTION-scoped:
 *  on a POOLED handle it would be taken and released inside one implicit
 *  transaction and serialize NOTHING. Round 1 of this card widened the type so
 *  a reserved-connection test could drive it and left a COMMENT in place of the
 *  guard — which is precisely the trade the DPDP round-5 review flagged as a
 *  silent footgun (DECISIONS 2026-07-23). The type makes the misuse
 *  unrepresentable instead; the test drives two real `sql.begin` transactions. */
export async function lockXpForUser(tx: TransactionSql, userId: string): Promise<void> {
  await tx`SELECT pg_advisory_xact_lock(hashtext(${`xp:${userId}`}))`;
}

export async function upsertXp(tx: TransactionSql, userId: string, totalXp: number): Promise<void> {
  await tx`
    INSERT INTO user_xp (user_id, total_xp, updated_at)
    VALUES (${userId}, ${totalXp}, now())
    ON CONFLICT (user_id) DO UPDATE SET total_xp = EXCLUDED.total_xp, updated_at = now()`;
}

/** Read total_xp (no lock) for the /me read; 0 when the user has never synced. */
export async function getXp(sql: SqlOrTx, userId: string): Promise<number> {
  const rows = await sql<{ total_xp: number }[]>`
    SELECT total_xp FROM user_xp WHERE user_id = ${userId}`;
  return rows[0]?.total_xp ?? 0;
}

/** Workout-side XP accrual counts (base + form bonuses), badges.py-faithful:
 *  avg_form_score >= 100 → perfect (+50), 80..99 → excellent (+20), mutually
 *  exclusive (workouts.py:222-225). A NULL score counts toward the base but
 *  earns no bonus (matches the old form_accuracy default of 0). */
export async function getXpAccrualCounts(
  sql: SqlOrTx,
  userId: string,
): Promise<{ workoutCount: number; runCount: number; perfectFormWorkouts: number; excellentFormWorkouts: number }> {
  const [r] = await sql<{ workout_count: string; run_count: string; perfect: string; excellent: string }[]>`
    SELECT count(*) AS workout_count,
           (SELECT count(*) FROM runs WHERE user_id = ${userId} AND distance_m >= ${RUN_COUNTS_FROM_M} AND run_calc_version IS NOT NULL) AS run_count,
           count(*) FILTER (WHERE avg_form_score >= 100) AS perfect,
           count(*) FILTER (WHERE avg_form_score >= 80 AND avg_form_score < 100) AS excellent
    FROM workouts WHERE user_id = ${userId}`;
  return {
    workoutCount: Number(r?.workout_count ?? 0),
    runCount: Number(r?.run_count ?? 0),
    perfectFormWorkouts: Number(r?.perfect ?? 0),
    excellentFormWorkouts: Number(r?.excellent ?? 0),
  };
}

/** Distinct qualifying-activity days ('YYYY-MM-DD', user TZ) — the §3.5
 *  replay input. Today: workouts; runs/F12 sessions join the UNION when
 *  their modules land. timeZone is safeTimeZone-validated, bound as a value.
 *
 *  **THIS IS THE XP LIST AND IT IS DELIBERATELY NOT THE STREAK LIST — read
 *  `getStreakDays` below before touching either.** Kd ruled on 2026-09-01
 *  (:27900 §3) that going to the gym keeps a STREAK alive; he did not rule that
 *  it pays XP, and until that day these two questions shared this one function.
 *  Merging them back would pay XP for a button tap, silently, to everybody. */
export async function getActivityDays(
  tx: TransactionSql,
  userId: string,
  timeZone: string,
): Promise<string[]> {
  const rows = await tx<{ day: string }[]>`
    SELECT to_char(started_at AT TIME ZONE ${timeZone}, 'YYYY-MM-DD') AS day
    FROM workouts WHERE user_id = ${userId}
    UNION
    SELECT to_char(started_at AT TIME ZONE ${timeZone}, 'YYYY-MM-DD') AS day
    FROM runs WHERE user_id = ${userId} AND distance_m >= ${RUN_COUNTS_FROM_M} AND run_calc_version IS NOT NULL
    ORDER BY day ASC`;
  return rows.map((r) => r.day);
}

/** DAYS THAT KEEP A STREAK ALIVE — workout days UNION gym-attendance days.
 *
 *  **KD RULED THIS AND HE RULED ONLY THIS** (:27900 §3, at the attendance card's
 *  plan gate, overruling the recommendation to defer it): coming to the gym
 *  keeps a streak alive. **He did not rule that it pays XP, and the two used to
 *  read one function** — so this exists as a SECOND reader rather than as a
 *  widened `getActivityDays`, and the difference is pinned by a test rather than
 *  by this comment. A single union would let somebody level up without
 *  training, which contradicts the distinction Kd's own manual-versus-QR ruling
 *  rests on: a tap can be sent from home.
 *
 *  **THE ATTENDANCE DAY IS TAKEN AS STORED AND IS NOT RE-BUCKETED, AND THAT IS
 *  A DELIBERATE INCONSISTENCY WITH THE WORKOUT PATH.** A workout's day is
 *  computed here in the USER's zone; an attendance's day was computed at the tap
 *  in the GYM's zone and stored (:26469 §5). Re-bucketing it would credit a day
 *  the member never saw — `users.timezone` is captured nowhere (:618, still
 *  owed) so every user buckets as UTC, and a 9pm visit in Assam is the NEXT UTC
 *  day. **"The day you went to the gym" is the day both the member and the gym
 *  saw on screen**, so `a.day` is used verbatim and no `AT TIME ZONE` touches
 *  it. That is why this cannot be one query with a shared expression.
 *
 *  The 🔥 badges become reachable by attendance as a direct consequence
 *  (`badges.ts` fires `streak_3/7/30/100` off `current_streak`). That IS the
 *  ruling, not a leak.
 *
 *  **A GYM WORKOUT FROM A WATCH KEEPS IT TOO, ON THE SAME FOOTING** (Kd, 2026-12-04,
 *  ROADMAP 40d): a day trained with the watch recording keeps the streak and its
 *  badges, as a gym visit does, and pays no XP of its own (it is not in
 *  `getActivityDays` or the XP counts). Only one the screens show counts
 *  (`shownAppWorkout`): a watch's copy of a workout recorded in KWAZO, or of a run, is
 *  the same day once already. */
/** Whether the stored streak has reached `day`: false for a gym visit whose day the
 *  streak was never recomputed for. */
export async function streakHasDay(sql: Sql, userId: string, day: string): Promise<boolean> {
  const rows = await sql`SELECT 1 FROM streaks WHERE user_id = ${userId} AND last_activity_date >= ${day}::date`;
  return rows.length > 0;
}

export async function getStreakDays(
  tx: TransactionSql,
  userId: string,
  timeZone: string,
): Promise<string[]> {
  const rows = await tx<{ day: string }[]>`
    SELECT to_char(started_at AT TIME ZONE ${timeZone}, 'YYYY-MM-DD') AS day
    FROM workouts WHERE user_id = ${userId}
    UNION
    SELECT to_char(started_at AT TIME ZONE ${timeZone}, 'YYYY-MM-DD') AS day
    FROM runs WHERE user_id = ${userId} AND distance_m >= ${RUN_COUNTS_FROM_M} AND run_calc_version IS NOT NULL
    UNION
    SELECT day::text AS day
    FROM gym_attendance WHERE user_id = ${userId}
    UNION
    SELECT to_char(a.started_at AT TIME ZONE ${timeZone}, 'YYYY-MM-DD') AS day
    FROM app_workouts a WHERE a.user_id = ${userId} AND ${shownAppWorkout(tx)}
    ORDER BY day ASC`;
  return rows.map((r) => r.day);
}

/** Badge-evaluator stats from PG (badges.py stats keys, SQL-derived).
 *  timeZone is a validated IANA name (safeTimeZone) — parameterized value,
 *  used only for the §3.1 user-local day/hour bucketing. */
export async function getStats(
  sql: Sql,
  userId: string,
  timeZone: string,
): Promise<Record<string, number>> {
  const [agg] = await sql<
    {
      total_workouts: string;
      scored_workouts: string;
      total_kcal: string;
      perfect_form_count: string;
      morning_workouts: string;
      night_workouts: string;
    }[]
  >`
    SELECT count(*) AS total_workouts,
           count(*) FILTER (WHERE avg_form_score IS NOT NULL) AS scored_workouts,
           coalesce(sum(kcal_point), 0) AS total_kcal,
           count(*) FILTER (WHERE avg_form_score = 100) AS perfect_form_count,
           -- badges.py:129 "before 8am" / :137 "after 9pm" (R0.4)
           count(*) FILTER (WHERE extract(hour FROM started_at AT TIME ZONE ${timeZone}) < 8)
             AS morning_workouts,
           count(*) FILTER (WHERE extract(hour FROM started_at AT TIME ZONE ${timeZone}) >= 21)
             AS night_workouts
    FROM workouts WHERE user_id = ${userId}`;
  const [form] = await sql<{ avg_form_last5: string | null }[]>`
    SELECT avg(avg_form_score) AS avg_form_last5 FROM (
      SELECT avg_form_score FROM workouts
      WHERE user_id = ${userId} AND avg_form_score IS NOT NULL
      ORDER BY started_at DESC LIMIT 5) last5`;
  const [fam] = await sql<{ families_tried: string }[]>`
    SELECT count(DISTINCT e.family) AS families_tried
    FROM workout_sets s JOIN exercises e ON e.id = s.exercise_id
    WHERE s.user_id = ${userId}`;
  const [meals] = await sql<{ total_meals: string; photo_meals_logged: string }[]>`
    SELECT count(*) AS total_meals,
           count(*) FILTER (WHERE origin = 'photo') AS photo_meals_logged
    FROM meal_logs WHERE user_id = ${userId}`;
  return {
    total_workouts: Number(agg?.total_workouts ?? 0),
    scored_workouts: Number(agg?.scored_workouts ?? 0),
    total_kcal: Number(agg?.total_kcal ?? 0),
    perfect_form_count: Number(agg?.perfect_form_count ?? 0),
    morning_workouts: Number(agg?.morning_workouts ?? 0),
    night_workouts: Number(agg?.night_workouts ?? 0),
    avg_form_last5: form?.avg_form_last5 === null || form === undefined ? 0 : Number(form.avg_form_last5),
    families_tried: Number(fam?.families_tried ?? 0),
    total_meals: Number(meals?.total_meals ?? 0),
    photo_meals_logged: Number(meals?.photo_meals_logged ?? 0),
  };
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

/** Each named week's facts from the person's own workouts, sets and meals, bucketed by
 *  the Monday of the person's time zone. timeZone is a validated IANA name
 *  (safeTimeZone), bound as a value. A week with nothing in it is absent. */
export async function weekFacts(
  sql: SqlOrTx,
  userId: string,
  timeZone: string,
  weekStarts: readonly string[],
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
    FROM workouts
    WHERE user_id = ${userId}
      AND started_at >= ${from} AND started_at < ${to}
    GROUP BY 1`;
  const families = await sql<{ week: string; families: string }[]>`
    SELECT date_trunc('week', s.started_at AT TIME ZONE ${timeZone})::date::text AS week,
           count(DISTINCT e.family) AS families
    FROM workout_sets s JOIN exercises e ON e.id = s.exercise_id
    WHERE s.user_id = ${userId}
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
