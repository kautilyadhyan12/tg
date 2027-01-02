// Part 4 §5.2 — the READ side of the privacy module: the user's data export.
// Kept beside repo.ts (the delete side) because §5.2's two rights walk the
// same table list, and a reviewer must be able to check that they agree.
//
// Every statement is literal SQL naming its table — no built identifiers, the
// same rule the delete side follows. Every statement is keyed by the OWNING
// user (R3.2).
//
// THE OWNERSHIP TRAP, inherited from the delete side and mirrored here.
// Two tables cannot be safely read by a `user_id` column:
//   · meal_log_corrections has NO user_id at all;
//   · workout_sets HAS one, but it is a DENORMALISED copy — the Day-14 card's
//     round-3 review proved on Neon that trusting it deletes another user's
//     row (a set can sit in user B's workout while carrying user A's id).
// Read by that column and this endpoint hands one user another user's rows —
// the same bug, pointed the other way. Both therefore join to their
// PARENT and filter on the parent's owner, which is ownership-true by
// construction. The cross-tenant test exists to pin exactly this.
import type { Sql } from "postgres";
import type { ExportedTable } from "./tables.js";

type Row = Record<string, unknown>;

/** The users-row view for the export. ENUMERATED, never `SELECT *` — a
 *  deliberate fail-closed choice (Kd-ruled 2026-07-23): if someone adds a
 *  column to `users` later, this export MISSES it rather than leaking it. A
 *  user missing one field is recoverable; a password hash inside a file they
 *  can download and email around is not. password_hash and hash_algo are
 *  therefore absent by construction, not by filtering, and legacy_mongo_id is
 *  omitted as an internal migration id that means nothing to the user. */
export async function selectExportUser(sql: Sql, userId: string): Promise<Row | null> {
  const rows = await sql<Row[]>`
    SELECT id, email, display_name, locale, units, timezone, date_of_birth::text AS date_of_birth,
           leaderboard_opt_out, leaderboard_shown_at, push_gym_messages, push_places, push_comments, push_payments, push_streak, push_badges, push_summary, ai_food_photos_allowed, ai_community_photos_allowed, recent_pushes, nudge_day, summary_week, starter_goals_at, status, last_active_at, created_at
    FROM users
    WHERE id = ${userId}`;
  return rows[0] ?? null;
}

/** One reader per exported table, keyed by the table's real name so the
 *  export's `data` keys and this map cannot drift. `SELECT *` is correct for
 *  these — they hold the user's own content and the export exists to be
 *  COMPLETE, so a column added later should flow to them automatically.
 *  (`users` and `auth_identities` are the two that enumerate instead; see
 *  above and below.) Ordered by a stable key so repeat exports are diffable.
 *
 *  NB `runs.polyline` / `saved_routes.polyline` ARE included: Part 4 §3.9
 *  says GPS polylines are "excluded from all exports except the user's own
 *  DPDP export" — this is that export, and they are the user's own route. */
export const EXPORT_READERS: Record<ExportedTable, (sql: Sql, userId: string) => Promise<Row[]>> = {
  meal_logs: (sql, u) =>
    sql<Row[]>`SELECT * FROM meal_logs WHERE user_id = ${u} ORDER BY taken_at, id`,

  // No user_id — owned through its meal.
  meal_log_corrections: (sql, u) => sql<Row[]>`
    SELECT c.* FROM meal_log_corrections c
    JOIN meal_logs m ON m.id = c.meal_log_id
    WHERE m.user_id = ${u}
    ORDER BY c.created_at, c.id`,

  meal_removed_ids: (sql, u) =>
    sql<Row[]>`SELECT * FROM meal_removed_ids WHERE user_id = ${u} ORDER BY removed_at, id`,

  email_changes: (sql, u) =>
    sql<Row[]>`SELECT * FROM email_changes WHERE user_id = ${u} ORDER BY created_at, id`,
  person_blocks: (sql, u) =>
    sql<Row[]>`SELECT reason, blocked_at, ended_at FROM person_blocks WHERE user_id = ${u} ORDER BY blocked_at, id`,

  member_label_foods: (sql, u) =>
    sql<Row[]>`SELECT * FROM member_label_foods WHERE user_id = ${u} ORDER BY created_at, id`,
  user_dishware: (sql, u) =>
    sql<Row[]>`SELECT * FROM user_dishware WHERE user_id = ${u} ORDER BY created_at, id`,

  runs: (sql, u) => sql<Row[]>`SELECT * FROM runs WHERE user_id = ${u} ORDER BY started_at, id`,
  run_removed_ids: (sql, u) =>
    sql<Row[]>`SELECT * FROM run_removed_ids WHERE user_id = ${u} ORDER BY removed_at, id`,
  run_plans: (sql, u) => sql<Row[]>`SELECT * FROM run_plans WHERE user_id = ${u}`,
  own_run_plans: (sql, u) => sql<Row[]>`SELECT * FROM own_run_plans WHERE user_id = ${u}`,
  gym_run_plan_starts: (sql, u) => sql<Row[]>`SELECT * FROM gym_run_plan_starts WHERE user_id = ${u} ORDER BY gym_id`,
  user_heart_max: (sql, u) => sql<Row[]>`SELECT * FROM user_heart_max WHERE user_id = ${u}`,
  usage_limits: (sql, u) =>
    sql<Row[]>`SELECT meal_scans_a_day, route_plans_a_day, updated_at FROM usage_limits WHERE user_id = ${u}`,
  app_minutes: (sql, u) => sql<Row[]>`SELECT day::text AS day, minutes, zone FROM app_minutes WHERE user_id = ${u} ORDER BY day`,
  metered_uses: (sql, u) => sql<Row[]>`SELECT feature, at FROM metered_uses WHERE user_id = ${u} ORDER BY at, id`,
  scan_pack_uses: (sql, u) => sql<Row[]>`SELECT at FROM scan_pack_uses WHERE user_id = ${u} ORDER BY at, metered_use_id`,
  store_people: (sql, u) => sql<Row[]>`SELECT store_id, answered_at, created_at FROM store_people WHERE user_id = ${u}`,
  step_days: (sql, u) => sql<Row[]>`SELECT day::text AS day, steps, source, zone, read_at FROM step_days WHERE user_id = ${u} ORDER BY day`,
  app_workouts: (sql, u) => sql<Row[]>`SELECT * FROM app_workouts WHERE user_id = ${u} ORDER BY started_at, id`,
  app_workout_removed_ids: (sql, u) => sql<Row[]>`SELECT * FROM app_workout_removed_ids WHERE user_id = ${u} ORDER BY removed_at, id`,

  saved_routes: (sql, u) =>
    sql<Row[]>`SELECT * FROM saved_routes WHERE user_id = ${u} ORDER BY created_at, id`,

  run_schedules: (sql, u) =>
    sql<Row[]>`SELECT * FROM run_schedules WHERE user_id = ${u} ORDER BY created_at, id`,

  body_measurements: (sql, u) =>
    sql<Row[]>`SELECT * FROM body_measurements WHERE user_id = ${u} ORDER BY measured_at, id`,
  body_measurement_removed_ids: (sql, u) =>
    sql<Row[]>`SELECT * FROM body_measurement_removed_ids WHERE user_id = ${u} ORDER BY removed_at, id`,

  workout_templates: (sql, u) =>
    sql<Row[]>`SELECT * FROM workout_templates WHERE user_id = ${u} ORDER BY created_at, id`,

  saved_workouts: (sql, u) =>
    sql<Row[]>`SELECT * FROM saved_workouts WHERE user_id = ${u} ORDER BY created_at, id`,

  // No user_id — owned through its saved workout (0245).
  saved_workout_sets: (sql, u) => sql<Row[]>`
    SELECT s.* FROM saved_workout_sets s
    JOIN saved_workouts w ON w.id = s.saved_workout_id
    WHERE w.user_id = ${u}
    ORDER BY w.created_at, s.saved_workout_id, s.exercise_place, s.set_place`,

  saved_workout_removed_ids: (sql, u) =>
    sql<Row[]>`SELECT * FROM saved_workout_removed_ids WHERE user_id = ${u} ORDER BY removed_at, id`,
  own_exercise_sets: (sql, u) => sql<Row[]>`
    SELECT e.slug AS exercise, o.measured_in, o.sets, o.edited_at, o.updated_at, o.created_at
    FROM own_exercise_sets o JOIN exercises e ON e.id = o.exercise_id
    WHERE o.user_id = ${u} ORDER BY e.slug`,

  workouts: (sql, u) =>
    sql<Row[]>`SELECT * FROM workouts WHERE user_id = ${u} ORDER BY started_at, id`,

  // HAS a user_id, deliberately NOT used — see the ownership trap above.
  workout_sets: (sql, u) => sql<Row[]>`
    SELECT s.* FROM workout_sets s
    JOIN workouts w ON w.id = s.workout_id
    WHERE w.user_id = ${u}
    ORDER BY s.started_at, s.set_index, s.id`,

  user_achievements: (sql, u) =>
    sql<Row[]>`SELECT * FROM user_achievements WHERE user_id = ${u} ORDER BY code`,

  streaks: (sql, u) => sql<Row[]>`SELECT * FROM streaks WHERE user_id = ${u}`,

  // The user's own lifetime XP — their own game score, SELECT * like streaks.
  user_xp: (sql, u) => sql<Row[]>`SELECT * FROM user_xp WHERE user_id = ${u}`,

  challenge_participants: (sql, u) =>
    sql<Row[]>`SELECT * FROM challenge_participants WHERE user_id = ${u} ORDER BY challenge_id`,

  // ENUMERATED, not SELECT *: this is the one exported table that is
  // credential-ADJACENT. `provider` + `subject` say "this Google account is
  // linked", which is the user's own identity data and belongs in an export;
  // enumerating means a future token/secret column here cannot join it.
  auth_identities: (sql, u) => sql<Row[]>`
    SELECT id, user_id, provider, subject, created_at
    FROM auth_identities WHERE user_id = ${u} ORDER BY provider, id`,

  user_fitness_profiles: (sql, u) =>
    sql<Row[]>`SELECT * FROM user_fitness_profiles WHERE user_id = ${u}`,

  user_health_screenings: (sql, u) =>
    sql<Row[]>`SELECT * FROM user_health_screenings WHERE user_id = ${u}`,

  user_nutrition_targets: (sql, u) =>
    sql<Row[]>`SELECT * FROM user_nutrition_targets WHERE user_id = ${u}`,

  user_goals: (sql, u) => sql<Row[]>`SELECT * FROM user_goals WHERE user_id = ${u} ORDER BY created_at, id`,

  diet_plans: (sql, u) => sql<Row[]>`SELECT * FROM diet_plans WHERE user_id = ${u}`,

  recommended_choices: (sql, u) => sql<Row[]>`SELECT * FROM recommended_choices WHERE user_id = ${u} ORDER BY kind`,
  training_reminders: (sql, u) => sql<Row[]>`SELECT * FROM training_reminders WHERE user_id = ${u} ORDER BY kind`,

  food_day_targets: (sql, u) => sql<Row[]>`SELECT * FROM food_day_targets WHERE user_id = ${u} ORDER BY day`,

  weekly_challenges: (sql, u) =>
    sql<Row[]>`SELECT * FROM weekly_challenges WHERE user_id = ${u} ORDER BY week_start`,
  training_weeks: (sql, u) => sql<Row[]>`SELECT * FROM training_weeks WHERE user_id = ${u} ORDER BY week_start`,

  gym_post_reactions: (sql, u) =>
    sql<Row[]>`SELECT * FROM gym_post_reactions WHERE user_id = ${u} ORDER BY created_at, post_id`,

  gym_post_reports: (sql, u) =>
    sql<Row[]>`SELECT * FROM gym_post_reports WHERE user_id = ${u} ORDER BY created_at, id`,

  // Where its file is kept is the server's own.
  user_pictures: (sql, u) =>
    sql<Row[]>`SELECT id, content_type, byte_size, width, height, asked_at, created_at FROM user_pictures WHERE user_id = ${u}`,

  // Without whose picture it is: that is another person.
  user_picture_reports: (sql, u) =>
    sql<Row[]>`SELECT id, gym_id, picture_id, reason, note, created_at, closed_at FROM user_picture_reports WHERE user_id = ${u} ORDER BY created_at, id`,

  user_picture_holds: (sql, u) =>
    sql<Row[]>`SELECT gym_id, created_at FROM user_picture_holds WHERE user_id = ${u} ORDER BY created_at, gym_id`,

  gym_post_comment_reactions: (sql, u) =>
    sql<Row[]>`SELECT * FROM gym_post_comment_reactions WHERE user_id = ${u} ORDER BY created_at, comment_id`,

  gym_post_comment_reports: (sql, u) =>
    sql<Row[]>`SELECT * FROM gym_post_comment_reports WHERE user_id = ${u} ORDER BY created_at, id`,

  gym_post_stops: (sql, u) =>
    sql<Row[]>`SELECT * FROM gym_post_stops WHERE user_id = ${u} ORDER BY created_at, gym_id`,

  // Explicit columns: `blocked_user_id` names somebody else. A block OF this person by
  // somebody else is not theirs to read.
  gym_post_blocks: (sql, u) =>
    sql<Row[]>`SELECT id, gym_id, user_id, created_at FROM gym_post_blocks WHERE user_id = ${u} ORDER BY created_at, id`,

  gym_member_messages: (sql, u) =>
    sql<Row[]>`SELECT * FROM gym_member_messages WHERE user_id = ${u} ORDER BY sent_at, id`,

  gym_member_messages_off: (sql, u) =>
    sql<Row[]>`SELECT * FROM gym_member_messages_off WHERE user_id = ${u} ORDER BY created_at, gym_id, kind`,

  gym_referral_links: (sql, u) =>
    sql<Row[]>`SELECT * FROM gym_referral_links WHERE user_id = ${u} ORDER BY created_at, gym_id`,

  gym_challenge_people: (sql, u) =>
    sql<Row[]>`SELECT * FROM gym_challenge_people WHERE user_id = ${u} ORDER BY joined_at, challenge_id`,

  gym_challenge_scores: (sql, u) =>
    sql<Row[]>`SELECT * FROM gym_challenge_scores WHERE user_id = ${u} ORDER BY updated_at, challenge_id`,
  gym_challenge_finishes: (sql, u) =>
    sql<Row[]>`SELECT * FROM gym_challenge_finishes WHERE user_id = ${u} ORDER BY created_at, challenge_id`,

  gym_challenge_team_people: (sql, u) =>
    sql<Row[]>`SELECT * FROM gym_challenge_team_people WHERE user_id = ${u} ORDER BY updated_at, challenge_id`,
};

/** How many of a person's posts or comments the download reads at a time. It reads them all: a person's
 *  own words are never left out. */
const MEMBER_WRITING_PAGE = 1000;

/** Every page, newest first, by the exact stored time, then without the columns only the pages needed. */
async function allPages(read: (after: { at: string; id: string } | null) => Promise<(Row & { cursor_at?: string })[]>): Promise<Row[]> {
  const all: Row[] = [];
  let after: { at: string; id: string } | null = null;
  for (;;) {
    const page = await read(after);
    const last = page[page.length - 1];
    for (const row of page) {
      const kept = { ...row };
      delete kept.cursor_at;
      all.push(kept);
    }
    if (last === undefined || page.length < MEMBER_WRITING_PAGE) return all;
    after = { at: String(last.cursor_at), id: String(last["id"]) };
  }
}

/** The posts the person made as a MEMBER of a gym (tables.ts, gym_posts): their own words,
 *  newest first, with how many photos each carries. A post made as staff is the gym's and
 *  is not here. Explicit columns: `removed_by_user_id` names somebody else. */
export async function selectExportMemberPosts(sql: Sql, userId: string): Promise<Row[]> {
  return await allPages(
    (after) => sql<Row[]>`
      SELECT p.id, p.gym_id, p.body, p.created_at, p.removed_at, p.photos_asked_at, p.created_at::text AS cursor_at,
             (SELECT count(*)::int FROM gym_post_photos ph WHERE ph.post_id = p.id) AS photos
      FROM gym_posts p
      WHERE p.author_user_id = ${userId} AND p.by_member
        ${after === null ? sql`` : sql`AND (p.created_at, p.id) < (${after.at}::text::timestamptz, ${after.id}::uuid)`}
      ORDER BY p.created_at DESC, p.id DESC
      LIMIT ${MEMBER_WRITING_PAGE}`,
  );
}

/** The comments and replies the person wrote as a MEMBER, newest first. Explicit columns:
 *  `removed_by_user_id` names somebody else. */
export async function selectExportMemberComments(sql: Sql, userId: string): Promise<Row[]> {
  return await allPages(
    (after) => sql<Row[]>`
      SELECT c.id, c.gym_id, c.post_id, c.parent_id, c.body, c.created_at, c.removed_at, c.created_at::text AS cursor_at
      FROM gym_post_comments c
      WHERE c.author_user_id = ${userId} AND c.by_member
        ${after === null ? sql`` : sql`AND (c.created_at, c.id) < (${after.at}::text::timestamptz, ${after.id}::uuid)`}
      ORDER BY c.created_at DESC, c.id DESC
      LIMIT ${MEMBER_WRITING_PAGE}`,
  );
}

/** The most consent rows one export carries. Thirty taps an hour is the route's
 *  ceiling (users/routes.ts), so an honest account never gets near this; it
 *  exists so a runaway client cannot turn the export — which holds the
 *  process's only connection (export.ts) — into an unbounded read. */
export const CONSENT_EXPORT_LIMIT = 1000;

/** The person's signatures of their gyms' waivers, each with the words they agreed to and
 *  who typed the name, they or their parent or guardian (tables.ts): theirs to read, though
 *  the gym keeps them after a purge. */
export async function selectExportWaiverSignatures(sql: Sql, userId: string): Promise<Row[]> {
  return await sql<Row[]>`
    SELECT s.id, g.name AS gym_name, w.version AS waiver_version, w.body AS waiver_text, s.signed_name, s.signer, s.signed_at
    FROM gym_waiver_signatures s
    JOIN gym_waivers w ON w.gym_id = s.gym_id AND w.id = s.waiver_id
    JOIN gyms g ON g.id = s.gym_id
    WHERE s.user_id = ${userId}
    ORDER BY s.signed_at, s.id`;
}

/** The consent log is NOT on the Day-14 delete list (tables.ts: kept as proof
 *  for six years, like audit_log) but it IS the person's own record of what they agreed to, so the
 *  export carries it beside the PII tables. Read here, keyed on the owner.
 *
 *  It is not an ExportedTable, so `stripInternal` never sees it and no
 *  INTERNAL_COLUMNS_BY_TABLE entry can ever cover it: THE EXPLICIT COLUMN LIST
 *  BELOW IS THE GUARD. Never widen it to `SELECT *`.
 *
 *  ONE STATEMENT, NEWEST FIRST — the list route's read (users/repo.ts
 *  listConsents) in both respects, and both of them matter:
 *
 *   · `count(*) OVER ()` is computed BEFORE the LIMIT, so the rows and the
 *     total come from one snapshot. Counted in a second round trip they could
 *     not: a disclaimer tap landing between the two (1000 read, 1001 counted)
 *     would make the file announce a cut that never happened — the same false
 *     statement `truncated` exists to prevent. One statement also spares the
 *     export's single connection (export.ts) a nineteenth trip.
 *   · DESC keeps the person's MOST RECENT taps — the wording they agreed to
 *     last — when the cap bites. `truncated` says how many rows were cut, never
 *     which end, so the end that survives has to be the useful one, and it must
 *     be the end the list route shows or the two answers disagree.
 *
 *  The cap must never let a short file pass for the whole record: an export
 *  that quietly drops rows is the one place where "here is your data" would be
 *  false. `export.ts` says so in the file. */
export async function selectExportConsents(
  sql: Sql,
  userId: string,
): Promise<{ rows: Row[]; total: number }> {
  const counted = await sql<(Row & { total: number })[]>`
    SELECT id, purpose, wording_version, wording, app_version, recorded_at,
           (count(*) OVER ())::int AS total
    FROM consent_log WHERE user_id = ${userId}
    ORDER BY recorded_at DESC, id DESC
    LIMIT ${CONSENT_EXPORT_LIMIT}`;
  // `total` carries the window's answer, not the person's data — it is dropped
  // before the rows reach the file (the export test asserts the exact key set
  // of an exported row, so neither this filter nor the SELECT can drift). No
  // `Math.max` guard any more: one statement cannot report a total below the
  // rows it just returned.
  const rows: Row[] = counted.map((r) =>
    Object.fromEntries(Object.entries(r).filter(([column]) => column !== "total")),
  );
  return { rows, total: counted[0]?.total ?? 0 };
}
