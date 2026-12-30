// Part 4 §5.2 Day-14 hard delete — the only file in the repo that
// irreversibly destroys user data. Every statement is literal SQL naming its
// table, never a built identifier: a table name cannot be parameterised, and
// this repo has no dynamic-identifier precedent in `src` (T3 F9: the claim
// used to say "anywhere", which the Day-14 round-1 review had already narrowed
// to src — two TEST files use sql(t) over a frozen const array).
// The lists in tables.ts are the reviewable claim; these are the statements
// that honour it, and the purge test asserts every listed table ends empty,
// so the two cannot drift apart silently.
//
// Every statement is keyed by the owning userId (R3.2). The whole set runs
// inside ONE transaction per user (§5.2), supplied by the caller.
import { UNUSED_CODE_NOTE_KEEP_DAYS } from "../../retention.js";
import type { Sql, TransactionSql } from "postgres";
import { BLOCKED_SIGN_IN_KEEP_DAYS, WEBSITE_REPORT_KEEP_DAYS } from "@app/shared";
import { blockedEmailHash, blockedLinkHash, keepSignInsBlocked } from "../auth/blockedKeys.js";

type SqlOrTx = Sql | TransactionSql;

/** §5.2's tombstone display name, and the value written over a purged user's
 *  name inside leaderboard snapshots so the two agree. */
export const TOMBSTONE_DISPLAY_NAME = "Deleted user";

export interface DueUser {
  id: string;
  deletedAt: Date;
}

/** Accounts past the window that have not already been purged.
 *
 *  The "already purged" marker is an `audit_log` row rather than a new
 *  column (Kd ruling 2026-07-22) — no migration, and §5.2 keeps audit_log
 *  precisely so a tombstoned user's history stays narratable (Part 8).
 *
 *  `at >= u.deleted_at` is NOT decoration: audit_log has no index on
 *  `action`/`target_id` (only `(gym_id, at)` btree and a BRIN on `at`,
 *  verified 2026-07-22), so an unbounded NOT EXISTS would seq-scan the
 *  fastest-growing table in the schema. A purge can never predate its own
 *  deletion, so the bound is free and lets the BRIN prune.
 *
 *  This is a best-effort CANDIDATE list on the pooled connection — NO row
 *  locking. Round 2 added `FOR UPDATE … SKIP LOCKED` here; round 3 probed it
 *  inert (the implicit transaction commits and drops the locks before the
 *  per-user loop even begins, so two runners took the same user and wrote two
 *  markers). The authoritative single-runner guard is `lockDueUserForPurge`,
 *  taken inside each user's own transaction. */
export async function selectDueUsers(
  sql: SqlOrTx,
  cutoff: Date,
  limit: number,
): Promise<DueUser[]> {
  const rows = await sql<{ id: string; deleted_at: Date }[]>`
    SELECT u.id, u.deleted_at
    FROM users u
    WHERE u.status = 'deleted'
      AND u.deleted_at IS NOT NULL
      AND u.deleted_at <= ${cutoff}
      AND NOT EXISTS (
        SELECT 1 FROM audit_log a
        WHERE a.action = 'user.purged'
          AND a.target_type = 'user'
          AND a.target_id = u.id::text
          AND a.at >= u.deleted_at
      )
    ORDER BY u.deleted_at
    LIMIT ${limit}`;
  return rows.map((r) => ({ id: r.id, deletedAt: r.deleted_at }));
}

/** Purges take turns, to the end of the transaction. What a person's reports helped hide is shown again when nobody else's report
 *  of it is waiting: two reporters purged at once would each still see the other's, and it would stay hidden with nothing left
 *  for the staff to answer. Asked first, with nothing else held. */
export async function takePurgeTurn(tx: TransactionSql): Promise<void> {
  await tx`SELECT pg_advisory_xact_lock(hashtext('purge'))`;
}

/** Holds the posts and comments this person wrote as a member or reported, and the posts those comments are on, before what
 *  hangs on them is deleted. A removal or a Keep takes the post or the comment first too, so one waits for the other and
 *  neither waits for good. */
async function holdPostsAndComments(tx: TransactionSql, userId: string): Promise<void> {
  const comments = tx`
    SELECT id FROM gym_post_comments WHERE author_user_id = ${userId} AND by_member
    UNION SELECT comment_id FROM gym_post_comment_reports WHERE user_id = ${userId}`;
  await tx`
    SELECT 1 FROM gym_posts WHERE id IN (
      SELECT id FROM gym_posts WHERE author_user_id = ${userId} AND by_member
      UNION SELECT post_id FROM gym_post_reports WHERE user_id = ${userId}
      UNION SELECT post_id FROM gym_post_comments WHERE id IN (${comments}))
    ORDER BY gym_id, id FOR UPDATE`;
  await tx`SELECT 1 FROM gym_post_comments WHERE id IN (${comments}) ORDER BY gym_id, id FOR UPDATE`;
}

/** §5.2's DELETE list. Order is unconstrained — all 38 FK constraints were
 *  parsed (2026-07-22): nothing outside the list references anything inside
 *  it, and the only intra-list links are ON DELETE CASCADE parent→child. The
 *  order below simply mirrors the spec sentence so the two read alike.
 *
 *  meal_log_corrections is absent BY DESIGN — it carries no user_id and is
 *  collected by cascade from meal_logs. */
export async function deleteUserOwnedRows(tx: TransactionSql, userId: string): Promise<void> {
  await tx`DELETE FROM meal_logs WHERE user_id = ${userId}`; // +corrections, CASCADE
  await tx`DELETE FROM meal_removed_ids WHERE user_id = ${userId}`;
  await tx`DELETE FROM email_changes WHERE user_id = ${userId}`;
  await tx`DELETE FROM person_blocks WHERE user_id = ${userId}`;
  await tx`DELETE FROM user_dishware WHERE user_id = ${userId}`;
  await tx`DELETE FROM member_label_foods WHERE user_id = ${userId}`;
  await tx`DELETE FROM runs WHERE user_id = ${userId}`;
  await tx`DELETE FROM run_removed_ids WHERE user_id = ${userId}`;
  await tx`DELETE FROM run_plans WHERE user_id = ${userId}`;
  await tx`DELETE FROM own_run_plans WHERE user_id = ${userId}`;
  await tx`DELETE FROM gym_run_plan_starts WHERE user_id = ${userId}`;
  await tx`DELETE FROM user_heart_max WHERE user_id = ${userId}`;
  await tx`DELETE FROM usage_limits WHERE user_id = ${userId}`;
  await tx`DELETE FROM admin_passwords WHERE user_id = ${userId}`;
  await tx`DELETE FROM app_minutes WHERE user_id = ${userId}`;
  await tx`DELETE FROM step_days WHERE user_id = ${userId}`;
  await tx`DELETE FROM app_workouts WHERE user_id = ${userId}`;
  await tx`DELETE FROM app_workout_removed_ids WHERE user_id = ${userId}`;
  await tx`DELETE FROM scan_pack_uses WHERE user_id = ${userId}`;
  await tx`DELETE FROM metered_uses WHERE user_id = ${userId}`;
  await tx`DELETE FROM store_people WHERE user_id = ${userId}`;
  await tx`DELETE FROM refresh_tokens WHERE user_id = ${userId}`;
  await tx`DELETE FROM one_time_tokens WHERE user_id = ${userId}`;
  await tx`DELETE FROM known_browsers WHERE user_id = ${userId}`;
  await tx`DELETE FROM sign_in_alerts WHERE user_id = ${userId}`;
  await tx`DELETE FROM saved_routes WHERE user_id = ${userId}`;
  await tx`DELETE FROM run_schedules WHERE user_id = ${userId}`;
  await tx`DELETE FROM body_measurements WHERE user_id = ${userId}`;
  await tx`DELETE FROM body_measurement_removed_ids WHERE user_id = ${userId}`;
  await tx`DELETE FROM workout_templates WHERE user_id = ${userId}`;
  // 61c: their sets go by the cascade from saved_workouts (tables.ts).
  await tx`DELETE FROM saved_workouts WHERE user_id = ${userId}`;
  await tx`DELETE FROM saved_workout_removed_ids WHERE user_id = ${userId}`;
  await tx`DELETE FROM own_exercise_sets WHERE user_id = ${userId}`;
  // workout_sets is deliberately NOT deleted by its user_id here. That column
  // is a DENORMALISED copy; the set's true owner is whoever owns its workout
  // (workout_id -> workouts, ON DELETE cascade). Round 1 added a standalone
  // `DELETE FROM workout_sets WHERE user_id = $1` as "defence in depth", and
  // round 2's T3 (F6) proved it was the OPPOSITE — probed on Neon: a set
  // whose workout belongs to an ACTIVE user but whose denormalised user_id
  // points at the purged user was DESTROYED, a cross-tenant deletion (R3.2).
  // The statement is redundant exactly when the invariant holds and
  // cross-tenant exactly when it does not, so it can only ever fire when it
  // is wrong. The cascade from workouts is ownership-correct BY CONSTRUCTION
  // (probed: A's own sets go, B's mislabelled set survives), so deleting
  // workouts is the whole and correct mechanism. workout_sets therefore moves
  // to CASCADE_COLLECTED_TABLES in tables.ts and is still asserted empty.
  await tx`DELETE FROM workouts WHERE user_id = ${userId}`;
  await tx`DELETE FROM user_achievements WHERE user_id = ${userId}`;
  await tx`DELETE FROM streaks WHERE user_id = ${userId}`;
  await tx`DELETE FROM user_xp WHERE user_id = ${userId}`; // Kd-authorised XP store (DECISIONS 2026-07-24)
  await tx`DELETE FROM challenge_participants WHERE user_id = ${userId}`;
  await tx`DELETE FROM auth_identities WHERE user_id = ${userId}`;
  // push_tokens is inside §5.2's own Day-0 sentence ("push tokens deleted"),
  // so re-deleting it here is not a widening under R0.2 — it is the same
  // defence-in-depth argument already applied to workout_sets above. T3 F5
  // was right that omitting it while keeping that one was inconsistent, and
  // probe-confirmed a row present at Day 14 survived the purge.
  await tx`DELETE FROM push_tokens WHERE user_id = ${userId}`;
  // Health data (age, gender, height; the free-text notes column was dropped
  // by 0029) — DECISIONS 2026-07-15/16 made this the condition on which the
  // onboarding-storage card was merged.
  await tx`DELETE FROM user_fitness_profiles WHERE user_id = ${userId}`;
  // The health screening — the same footing (tables.ts, 2026-09-09).
  await tx`DELETE FROM user_health_screenings WHERE user_id = ${userId}`;
  // The rings' own numbers — the same footing (tables.ts, 2026-09-17).
  await tx`DELETE FROM user_nutrition_targets WHERE user_id = ${userId}`;
  // The person's goals (tables.ts, 0099).
  await tx`DELETE FROM user_goals WHERE user_id = ${userId}`;
  // The person's own diet plan (tables.ts, 0106).
  await tx`DELETE FROM diet_plans WHERE user_id = ${userId}`;
  // Which plan Recommended For You shows (tables.ts, 0200).
  await tx`DELETE FROM recommended_choices WHERE user_id = ${userId}`;
  await tx`DELETE FROM training_reminders WHERE user_id = ${userId}`;
  // Each day's food targets (tables.ts, 0110).
  await tx`DELETE FROM food_day_targets WHERE user_id = ${userId}`;
  // The weekly challenges picked for the person (tables.ts, 0111).
  await tx`DELETE FROM weekly_challenges WHERE user_id = ${userId}`;
  await tx`DELETE FROM training_weeks WHERE user_id = ${userId}`;
  await holdPostsAndComments(tx, userId);
  // The person's reactions to their gym's posts (tables.ts, 0071).
  await tx`DELETE FROM gym_post_reactions WHERE user_id = ${userId}`;
  // Their reports of posts and a gym's stop on their posting (tables.ts, 0072).
  // A post their report helped hide stays hidden for staff to decide (0077), unless no
  // other report of it is waiting: then nothing is left on the staff's list to answer.
  await tx`
    WITH gone AS (DELETE FROM gym_post_reports WHERE user_id = ${userId} RETURNING gym_id, post_id)
    UPDATE gym_posts p SET hidden_at = NULL
    FROM gone
    WHERE p.gym_id = gone.gym_id AND p.id = gone.post_id AND p.hidden_at IS NOT NULL
      AND NOT EXISTS (
        SELECT 1 FROM gym_post_reports r
        WHERE r.gym_id = p.gym_id AND r.post_id = p.id AND r.closed_at IS NULL AND r.user_id <> ${userId})`;
  await tx`DELETE FROM gym_post_stops WHERE user_id = ${userId}`;
  // Their own picture (tables.ts, 0291), every report of it and its being hidden, and their reports of others', as above.
  await tx`DELETE FROM user_pictures WHERE user_id = ${userId}`;
  await tx`DELETE FROM user_picture_keys WHERE user_id = ${userId}`;
  await tx`DELETE FROM user_picture_reports WHERE person_user_id = ${userId}`;
  await tx`DELETE FROM user_picture_holds WHERE user_id = ${userId}`;
  await tx`
    WITH gone AS (DELETE FROM user_picture_reports WHERE user_id = ${userId} RETURNING gym_id, person_user_id)
    DELETE FROM user_picture_holds h USING gone
    WHERE h.gym_id = gone.gym_id AND h.user_id = gone.person_user_id
      AND NOT EXISTS (
        SELECT 1 FROM user_picture_reports r
        WHERE r.gym_id = h.gym_id AND r.person_user_id = h.user_id AND r.closed_at IS NULL AND r.user_id <> ${userId})`;
  // Their reactions to comments and reports of them (tables.ts, 0179), the reports as above.
  await tx`DELETE FROM gym_post_comment_reactions WHERE user_id = ${userId}`;
  // The comments they were owed or sent as phone notifications (tables.ts, 0196).
  await tx`DELETE FROM gym_post_comment_notices WHERE user_id = ${userId}`;
  await tx`
    WITH gone AS (DELETE FROM gym_post_comment_reports WHERE user_id = ${userId} RETURNING gym_id, comment_id)
    UPDATE gym_post_comments c SET hidden_at = NULL
    FROM gone
    WHERE c.gym_id = gone.gym_id AND c.id = gone.comment_id AND c.hidden_at IS NOT NULL
      AND NOT EXISTS (
        SELECT 1 FROM gym_post_comment_reports r
        WHERE r.gym_id = c.gym_id AND r.comment_id = c.id AND r.closed_at IS NULL AND r.user_id <> ${userId})`;
  // The comments and replies they wrote as a member, with the replies under them by cascade.
  await tx`DELETE FROM gym_post_comments WHERE author_user_id = ${userId} AND by_member`;
  // Who they blocked, and anybody's block of them (tables.ts, 0074).
  await tx`DELETE FROM gym_post_blocks WHERE user_id = ${userId} OR blocked_user_id = ${userId}`;
  // The challenges they joined (tables.ts, 0082).
  await tx`DELETE FROM gym_challenge_people WHERE user_id = ${userId}`;
  await tx`DELETE FROM gym_challenge_scores WHERE user_id = ${userId}`;
  await tx`DELETE FROM gym_challenge_finishes WHERE user_id = ${userId}`;
  await tx`DELETE FROM gym_challenge_team_people WHERE user_id = ${userId}`;
  // The messages their gyms sent them (tables.ts, 0088).
  await tx`DELETE FROM gym_member_messages WHERE user_id = ${userId}`;
  // The kinds of message they switched off (tables.ts, 0092).
  await tx`DELETE FROM gym_member_messages_off WHERE user_id = ${userId}`;
  // Their own invite links (tables.ts, 0117). A link stops working at Day 0 already: an
  // invite is read only for an active account.
  await tx`DELETE FROM gym_referral_links WHERE user_id = ${userId}`;
  // The posts they made as a MEMBER, with their photos' rows, reactions and reports by
  // cascade. A post made as staff is the gym's and stays (tables.ts, gym_posts). The
  // photos' files are listed to remove before this (`queueMemberPostPhotoFiles`) and
  // removed by the caller, `purgeDueUsers`.
  await tx`DELETE FROM gym_posts WHERE author_user_id = ${userId} AND by_member`;
}

/** The store keys of the photos on the posts this person made as a member, and of their own
 *  picture (44d): the files the purge removes once their rows are gone. */
export async function selectMemberPostPhotoKeys(sql: SqlOrTx, userId: string): Promise<string[]> {
  const rows = await sql<{ storage_key: string }[]>`
    SELECT ph.storage_key FROM gym_post_photos ph
    JOIN gym_posts p ON p.gym_id = ph.gym_id AND p.id = ph.post_id
    WHERE p.author_user_id = ${userId} AND p.by_member
    UNION ALL
    SELECT storage_key FROM user_pictures WHERE user_id = ${userId}`;
  return rows.map((row) => row.storage_key);
}

/** Lists those files to remove (`photo_files_to_remove`), in the purge's own step: a file
 *  that will not go is still known once its row has. */
export async function queueMemberPostPhotoFiles(tx: TransactionSql, userId: string): Promise<void> {
  await tx`
    INSERT INTO photo_files_to_remove (storage_key)
    SELECT ph.storage_key FROM gym_post_photos ph
    JOIN gym_posts p ON p.gym_id = ph.gym_id AND p.id = ph.post_id
    WHERE p.author_user_id = ${userId} AND p.by_member
    UNION ALL
    SELECT storage_key FROM user_pictures WHERE user_id = ${userId}
    ON CONFLICT (storage_key) DO NOTHING`;
}

/** A blocked person's address, and each Google or Apple account linked to theirs, kept as hashes for a year from the deletion
 *  (14e), so that none of them starts a new account: nothing for anybody else. An address nobody proved for the account is not
 *  known to be theirs, and is not kept. */
export async function keepBlockedSignIns(tx: TransactionSql, userId: string): Promise<void> {
  await keepSignInsBlocked(
    tx,
    userId,
    tx`
      SELECT 'email' AS kind, ${blockedEmailHash(tx, tx`u.email::text`)} AS key_hash FROM users u
      WHERE u.id = ${userId} AND u.email IS NOT NULL
        AND EXISTS (SELECT 1 FROM one_time_tokens t WHERE t.user_id = u.id AND t.purpose = 'verify_email' AND t.used_at IS NOT NULL)
      UNION ALL
      SELECT i.provider, ${blockedLinkHash(tx, tx`i.provider`, tx`i.subject`)} FROM auth_identities i WHERE i.user_id = ${userId} AND i.provider IN ('google','apple')`,
    tx`(SELECT COALESCE(d.deleted_at, now()) FROM users d WHERE d.id = ${userId}) + make_interval(days => ${BLOCKED_SIGN_IN_KEEP_DAYS})`,
  );
}

/** Those kept until a day that has passed. */
export async function deleteExpiredBlockedSignIns(sql: Sql, now: Date): Promise<number> {
  const rows = await sql<{ id: string }[]>`DELETE FROM blocked_sign_ins WHERE expires_at <= ${now} RETURNING id`;
  return rows.length;
}

/** Rows keyed on the person's ADDRESS rather than their id — `sign_in_codes`
 *  (migration 0023) has no user_id and no foreign key, because a code is sent
 *  to an address that may have no account yet. §5.2 nulls `users.email` at
 *  Day 14 precisely to remove the address, so anything still holding it must
 *  go in the same transaction, and it must go BEFORE the tombstone, which is
 *  the only place the address can still be read from. The list in tables.ts
 *  (`ADDRESS_KEYED_PURGE_TABLES`) is the reviewable claim; this is the
 *  statement that honours it. */
export async function deleteAddressKeyedRows(tx: TransactionSql, userId: string): Promise<void> {
  await tx`
    DELETE FROM sign_in_codes
    WHERE email = (SELECT email FROM users WHERE id = ${userId})`;
  // A change-email code (0206) is kept under the NEW address the person asked for, with their id:
  // the address above does not find it, the id does.
  await tx`DELETE FROM sign_in_codes WHERE user_id = ${userId}`;
  // A second-trial code (2e-i) keeps the SHA-256 of the address's trial key, which a guess
  // of the address can be checked against. An unused one goes; a used one stays, as the
  // record of the trial it started, with its own id's hash in place of the address's, and without
  // the note Kd wrote beside it (14d), which may name them.
  await tx`
    DELETE FROM second_trial_codes
    WHERE used_at IS NULL
      AND person_hash = encode(sha256(convert_to((SELECT trial_person_key FROM users WHERE id = ${userId}), 'UTF8')), 'hex')`;
  await tx`
    UPDATE second_trial_codes SET note = '', person_hash = encode(sha256(convert_to(id::text, 'UTF8')), 'hex')
    WHERE person_hash = encode(sha256(convert_to((SELECT trial_person_key FROM users WHERE id = ${userId}), 'UTF8')), 'hex')`;
  // The note on any code that started a free trial of theirs goes too: Kd may have written their name in it (14d).
  await tx`
    UPDATE second_trial_codes c SET note = ''
    FROM subscriptions s
    WHERE s.id = c.subscription_id AND s.trial_started_by = ${userId}`;
  // And on any closing of a business of theirs (14b), with their place among the owners it was emailed to.
  await tx`UPDATE admin_closures c SET note = '' FROM gyms g WHERE g.id = c.gym_id AND g.owner_user_id = ${userId} AND c.note <> ''`;
  await tx`UPDATE admin_closures SET told_user_ids = array_remove(told_user_ids, ${userId}::uuid) WHERE ${userId}::uuid = ANY(told_user_ids)`;
}

/** §5.2: "anonymize `users` row to a tombstone (email→null, display_name→
 *  'Deleted user', weight→null; row kept so FKs from audit/invoices
 *  resolve)". The row is NOT deleted and `status` stays 'deleted'. The
 *  weight has no column any more (migration 0027): it lives only in
 *  body_measurements, which this same transaction deletes.
 *
 *  Exactly the fields the spec names are cleared. Everything else on
 *  the row is LEFT — §5.2 is silent on it and inventing scrub targets is
 *  R0.2 territory; recorded as a SPEC GAP for Kd instead. Login is already
 *  blocked by status='deleted'. The full list, completed at T3 round 2
 *  because a gap list Kd is asked to rule on has to be exhaustive by this
 *  card's own standard: `password_hash` + `hash_algo` (credential material),
 *  `timezone`, `legacy_mongo_id`, and — missed at first writing —
 *  `locale`, `units`, `leaderboard_opt_out` and `last_active_at`. The last
 *  four are low-sensitivity preferences, which is a reason for Kd to rule
 *  them out of scope, not a reason to omit them from the question. */
export async function anonymizeUser(tx: TransactionSql, userId: string): Promise<void> {
  await tx`
    UPDATE users
    SET email = NULL, display_name = ${TOMBSTONE_DISPLAY_NAME}, date_of_birth = NULL, blocked_at = NULL
    WHERE id = ${userId}`;
}

/** §5.2: "scrub display_name from `leaderboard_snapshots.entries`".
 *
 *  entries is `[{user_id, display_name, value, rank}]` (Part 4 §3.8 DDL
 *  comment) — the ONE documented shape, and the only shape any writer
 *  produces (leaderboards are P4.x, deferred; this table is EMPTY today).
 *  §5.2 says "scrub" without saying to what: the name is REPLACED with the
 *  same tombstone the users row gets, so the two representations agree and
 *  readers keep a well-formed shape. WITH ORDINALITY preserves entry order.
 *
 *  This UPDATE is element-wise and structural — it rewrites EVERY element
 *  whose `user_id` matches, so a snapshot listing the user twice is fully
 *  scrubbed. For the documented shape it cannot leave a name behind, which
 *  is why there is no per-user "did it work?" probe here any more (see the
 *  three failed attempts at one in the git history / DECISIONS T3 sections).
 *  Whether a snapshot is IN the documented shape at all is a separate,
 *  table-level question answered ONCE per run by countNonConformingSnapshots
 *  below — not guessed per user with a text heuristic. The jsonb_typeof guard
 *  keeps jsonb_array_elements from raising on a non-array during the P4 window
 *  where a drifted shape might exist; the conformance gate makes that loud. */
export async function scrubLeaderboardEntries(tx: TransactionSql, userId: string): Promise<void> {
  await tx`
    UPDATE leaderboard_snapshots s
    SET entries = (
      SELECT coalesce(jsonb_agg(
               CASE WHEN e->>'user_id' = ${userId}
                    THEN jsonb_set(e, '{display_name}', ${tx.json(TOMBSTONE_DISPLAY_NAME)})
                    ELSE e END
               ORDER BY ord), '[]'::jsonb)
      FROM jsonb_array_elements(s.entries) WITH ORDINALITY AS t(e, ord)
    )
    WHERE jsonb_typeof(s.entries) = 'array'
      AND s.entries @> ${tx.json([{ user_id: userId }])}`;
}

/** Count snapshots that are NOT the documented `[{user_id, display_name,…}]`
 *  shape — a run-level schema tripwire, checked ONCE, not a per-user guess.
 *
 *  WHY THIS EXISTS, and why the three per-user heuristics before it were
 *  wrong: "does this arbitrary jsonb still contain person X's name?" is
 *  undecidable without knowing the shape, and every text heuristic that
 *  tried it was defeated by the NEXT shape (round 1 non-array; round 2
 *  differently-keyed array; round 3 `displayName` key AND nested names AND
 *  false alarms on a uuid in a note). The scrub above is CORRECT for the
 *  documented shape and provably complete for it. The only remaining risk is
 *  that a future P4 leaderboard writer ships a DIFFERENT shape that the scrub
 *  silently misses — so instead of guessing per user, this asks the decidable
 *  structural question "is every snapshot the shape the scrub understands?"
 *  If not, the run fails LOUDLY (purge.ts throws) rather than certify an
 *  erasure it cannot guarantee. Probed: the documented shape and `[]` count 0;
 *  a `{userId,displayName}` array and a `{note,rows}` object are non-conforming.
 *
 *  ITS LIMIT, stated precisely (T3 round 4, V2 — the round-3 comment here
 *  OVERCLAIMED that "an unknown identity-bearing shape is caught"): this gate
 *  catches elements that DROP or RENAME the required keys — every shape rounds
 *  1-3 were defeated by. It does NOT catch a strict SUPERSET: an element that
 *  has `user_id` + `display_name` (so it conforms) PLUS an extra name-bearing
 *  key like `nickname` — the scrub rewrites `display_name` only, leaving
 *  `nickname` readable, and this gate passes it (probed 2026-07-23). Detecting
 *  a retained name in an arbitrary added field is the SAME undecidable problem
 *  the per-user heuristics failed at; it is not solved here and not solvable
 *  per-user. Latent only (table empty; leaderboards are P4.x). The real
 *  defence is the standing requirement below.
 *
 *  THE STANDING REQUIREMENT this encodes (recorded for the P4 card): whoever
 *  builds leaderboards MUST keep the writer's entry shape in step with this
 *  scrub, pinned by a test shipped WITH that card — and if that shape ever
 *  carries a name in a field other than `display_name`, either the scrub
 *  covers it or this gate is tightened to REJECT unexpected keys (a decision
 *  for that card, R0.2 — the final shape is not yet built, so pinning an exact
 *  key set now would be inventing it). This gate is the backstop, not the
 *  primary defence. */
export async function countNonConformingSnapshots(sql: SqlOrTx): Promise<number> {
  const rows = await sql<{ n: number }[]>`
    SELECT count(*)::int AS n
    FROM leaderboard_snapshots s
    WHERE jsonb_typeof(s.entries) <> 'array'
       OR EXISTS (
         SELECT 1 FROM jsonb_array_elements(
           CASE WHEN jsonb_typeof(s.entries) = 'array' THEN s.entries ELSE '[]'::jsonb END
         ) AS e
         WHERE jsonb_typeof(e) <> 'object'
            OR NOT (e ? 'user_id')
            OR NOT (e ? 'display_name')
       )`;
  return rows[0]?.n ?? 0;
}

/** The per-user concurrency guard — the authoritative single-runner lock,
 *  taken INSIDE each user's own transaction (round 2's `SKIP LOCKED` on the
 *  pooled `selectDueUsers` was inert; round 3 moved a lock here but kept the
 *  bug below; round 4 fixes it for real).
 *
 *  IT MUST BE TWO STATEMENTS, and this is the whole subtlety (T3 round 4, F3,
 *  reproduced by probe: one statement → two markers, two statements → one).
 *  Under READ COMMITTED a correlated `NOT EXISTS (marker)` folded into the
 *  same statement as `FOR UPDATE` is evaluated against that statement's
 *  ORIGINAL snapshot — taken before the row lock was granted — so a second
 *  runner that blocked on the lock, then unblocked when the first COMMITTED
 *  its marker, still does not see that marker and writes a duplicate.
 *  Splitting the marker check into its own statement gives it a FRESH
 *  snapshot (a new statement re-snapshots under READ COMMITTED), which sees
 *  the just-committed marker. So:
 *    (1) lock the users row if it still qualifies (status + window);
 *    (2) SEPARATELY re-check no marker exists as of its deleted_at.
 *  Returns false = a racer already purged it, or it was restored → skip. */
export async function lockDueUserForPurge(
  // MUST be a transaction context. On a pooled `Sql` the statement
  // autocommits and the row lock is released IMMEDIATELY, which silently
  // reverts to the inert-lock double-marker bug this card has now fixed four
  // times over. Typed `SqlOrTx` rather than `TransactionSql` only so the
  // concurrency test can drive it on two explicitly-ordered reserved
  // connections — that widening REMOVED the compile-time guard, and it is
  // worth knowing exactly what is left holding the line (T3 round 5):
  //   · no type check     — `Sql` now satisfies this parameter;
  //   · no DB backstop    — audit_log has only (gym_id,at) btree + a BRIN on
  //                         at, NO unique index on (action,target_id), so a
  //                         duplicate marker raises no 23505 to catch it;
  //   · so the single-marker guarantee rests SOLELY on the one production
  //     call site — purgeUser, which passes a real `deps.sql.begin` tx.
  // A future caller that passes a pooled handle reintroduces the bug with a
  // fully green suite. Closing that properly (revert to `TransactionSql` and
  // adapt the test, or a partial unique index that still permits a legitimate
  // re-deletion — a naive one on (action,target_id) would break the
  // `at >= deleted_at` re-delete case) is recorded on OWED.md, not done here.
  tx: SqlOrTx,
  userId: string,
  cutoff: Date,
): Promise<boolean> {
  // (1) Blocks on a concurrent runner's row lock; releases only when that
  //     runner's transaction (marker included) has committed or aborted.
  const locked = await tx<{ deleted_at: Date }[]>`
    SELECT u.deleted_at
    FROM users u
    WHERE u.id = ${userId}
      AND u.status = 'deleted'
      AND u.deleted_at IS NOT NULL
      AND u.deleted_at <= ${cutoff}
    FOR UPDATE OF u`;
  const row = locked[0];
  if (row === undefined) return false; // restored, deleted for real, or not due
  // (2) Fresh statement → fresh snapshot → the racer's committed marker is
  //     now visible. `at >= deleted_at` matches selectDueUsers' own bound.
  const marked = await tx<{ one: number }[]>`
    SELECT 1 AS one FROM audit_log a
    WHERE a.action = 'user.purged'
      AND a.target_type = 'user'
      AND a.target_id = ${userId}
      AND a.at >= ${row.deleted_at}`;
  return marked.length === 0;
}

/** The consent log's own, later expiry (retention.ts CONSENT_PROOF_RETENTION_
 *  DAYS): rows whose account was deleted before `cutoff` go. Run-level, not
 *  per user: the accounts concerned were purged years earlier and are no
 *  longer in selectDueUsers' batch. Returns how many rows went.
 *
 *  TWO conditions guard a live account, deliberately, because they fail
 *  differently. `deleted_at IS NOT NULL` is the one restoreUser satisfies
 *  today (it nulls the column, users/repo.ts) — so a restored account keeps
 *  its rows even if the status clause were dropped. `status = 'deleted'` is
 *  the belt: any future path that flips a person back to active while leaving
 *  an old deleted_at behind would otherwise silently destroy their consent
 *  proof. A test pins that row shape — an ACTIVE user carrying a stale
 *  deleted_at — so the clause cannot be deleted as dead weight. */
export async function deleteExpiredConsentProof(sql: Sql, cutoff: Date): Promise<number> {
  const rows = await sql<{ id: string }[]>`
    DELETE FROM consent_log c
    USING users u
    WHERE u.id = c.user_id
      AND u.status = 'deleted'
      AND u.deleted_at IS NOT NULL
      AND u.deleted_at <= ${cutoff}
    RETURNING c.id`;
  return rows.length;
}

/** A gym's signed waiver, on the consent log's footing (Kd, rulings/2026-10-13-3e-i.md and
 *  rulings/2026-10-14-3e-ii.md): an app signature goes six years after its account was
 *  deleted, with the same two guards as deleteExpiredConsentProof; a desk signature six
 *  years after its record was deleted for good (`record_deleted_at`, written by the record's
 *  deletion). A signature whose person still has an account, or whose record is still on
 *  the list, has no day to count from and stays. Returns how many went. */
export async function deleteExpiredWaiverSignatures(sql: Sql, cutoff: Date): Promise<number> {
  return sql.begin(async (tx) => {
    const app = await tx<{ id: string }[]>`
      DELETE FROM gym_waiver_signatures s
      USING users u
      WHERE u.id = s.user_id
        AND u.status = 'deleted'
        AND u.deleted_at IS NOT NULL
        AND u.deleted_at <= ${cutoff}
      RETURNING s.id`;
    const desk = await tx<{ id: string }[]>`
      DELETE FROM gym_waiver_desk_signatures
      WHERE entry_id IS NULL
        AND record_deleted_at IS NOT NULL
        AND record_deleted_at <= ${cutoff}
      RETURNING id`;
    // A membership agreement signed at the desk (18u-i), on the desk waiver's footing: six
    // years after its record was deleted for good.
    const agreements = await tx<{ id: string }[]>`
      DELETE FROM gym_agreement_signatures
      WHERE record_deleted_at IS NOT NULL
        AND record_deleted_at <= ${cutoff}
      RETURNING id`;
    return app.length + desk.length + agreements.length;
  });
}

/** Reports made with Report this page (Q6), WEBSITE_REPORT_KEEP_DAYS after each was sent, looked at or not. Nobody's
 *  account is behind one, so no person's purge reaches it: this is its only delete. */
export async function deleteExpiredWebsiteReports(sql: Sql, now: Date): Promise<number> {
  const rows = await sql<{ id: string }[]>`
    DELETE FROM website_reports
    WHERE created_at <= ${now}::timestamptz - make_interval(days => ${WEBSITE_REPORT_KEEP_DAYS})
    RETURNING id`;
  return rows.length;
}

/** The note on a free trial code nobody used (14d), UNUSED_CODE_NOTE_KEEP_DAYS after it was cancelled or its last day passed, and the
 *  code itself where it ran out. A used code's note goes with the account whose free trial it started
 *  (`deleteAddressKeyedRows`). */
export async function emptyOldCodeNotes(sql: Sql, now: Date): Promise<number> {
  const rows = await sql<{ id: string }[]>`
    UPDATE second_trial_codes SET note = '', code_locked = NULL
    WHERE used_at IS NULL AND (note <> '' OR code_locked IS NOT NULL)
      AND LEAST(cancelled_at, expires_at) <= ${now}::timestamptz - make_interval(days => ${UNUSED_CODE_NOTE_KEEP_DAYS})
    RETURNING id`;
  return rows.length;
}

/** What a person agreed to when their card was saved (18d-ii), kept as the gym's proof after
 *  their record is deleted for good: removed once a year has passed since that day and three
 *  since it was agreed, the longer of the two that California's automatic renewal law keeps a
 *  consent for. An agreement whose record is still on the list has no day and stays. */
export async function deleteExpiredCardAgreements(sql: Sql, now: Date): Promise<number> {
  const rows = await sql<{ id: string }[]>`
    DELETE FROM gym_card_agreements
    WHERE entry_id IS NULL
      AND record_deleted_at IS NOT NULL
      AND record_deleted_at <= ${now}::timestamptz - interval '1 year'
      AND agreed_at <= ${now}::timestamptz - interval '3 years'
    RETURNING id`;
  return rows.length;
}

/** The purge marker AND the ops record (Part 8: a user's life should be
 *  narratable from audit_log). actor_user_id is NULL — the sweep is the
 *  system acting on a schedule, not a person. `meta` carries counts only,
 *  never a value from a deleted row (R3.10). */
export async function recordPurge(
  tx: SqlOrTx, // transaction context in production; broadened only for the
  // concurrency test's reserved connections, as lockDueUserForPurge above.
  userId: string,
  meta: { deletedAt: Date; retentionDays: number },
): Promise<void> {
  await tx`
    INSERT INTO audit_log (actor_user_id, action, target_type, target_id, meta)
    VALUES (NULL, 'user.purged', 'user', ${userId}, ${tx.json({
      deletedAt: meta.deletedAt.toISOString(),
      retentionDays: meta.retentionDays,
    })})`;
}
