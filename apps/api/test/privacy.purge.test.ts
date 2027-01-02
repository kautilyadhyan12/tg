// Part 4 §5.2 Day-14 hard delete, against REAL Postgres (R9.2 — no SQL mocks).
// DATABASE_URL-gated; requires migrations 0001-0007 applied and seed.ts run
// (exercises + achievements are FK targets).
//
// This is the only code in the repo that irreversibly destroys user data, so
// the suite is weighted toward proving who is NOT touched: the 13-day user,
// the restored user, and the bystander whose every table is asserted intact
// one by one. "It deleted the right rows" is the easy half.
//
// ⚠ READ BEFORE POINTING THIS AT A DATABASE YOU CARE ABOUT.
// purgeDueUsers() selects EVERY account past the window — that is the
// product behaviour, not a test shortcut — so running this suite purges any
// due soft-deleted account in the target DB, not only its own fixtures.
// Observed on the dev Neon branch 2026-07-22: the first green run purged 8
// pre-existing soft-deleted rows, all @example.com fixtures left by earlier
// suites. Harmless there, and irrelevant on prod (which starts EMPTY, and
// where the worker does this on a schedule anyway) — but a suite that
// silently destroys data outside its own fixtures must say so out loud.
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import postgres from "postgres";
import { createDiskPhotoStore } from "../src/modules/orgs/gymPage/photoStore.js";
import {
  purgeDueUsers,
  purgeShortfall,
  purgeUser,
  type PurgeResult,
} from "../src/modules/privacy/purge.js";
import { deleteEntry, deleteListForGym } from "../src/modules/orgs/memberList/repo.js";
import { deleteExpiredWaiverSignatures, lockDueUserForPurge, recordPurge } from "../src/modules/privacy/repo.js";
import {
  ADDRESS_KEYED_PURGE_TABLES,
  CASCADE_COLLECTED_TABLES,
  DIRECT_DELETE_TABLES,
  PII_TABLES,
  USER_LINKED_NOT_PURGED_TABLES,
} from "../src/modules/privacy/tables.js";
import { CONSENT_PROOF_RETENTION_DAYS, DPDP_RETENTION_DAYS, UNUSED_CODE_NOTE_KEEP_DAYS } from "../src/retention.js";
import { WEBSITE_REPORT_KEEP_DAYS } from "@app/shared";

const url = process.env["DATABASE_URL"];
const d = describe.skipIf(url === undefined || url === "");

const DAY_MS = 24 * 60 * 60 * 1000;

// Fixture identifiers must be unique per run (the suite re-runs against the
// same Neon branch) and `users.email` is UNIQUE.
let seq = 0;
const uniq = (): string => `${String(Date.now())}-${String(seq++)}`;
const uniqEmail = (prefix: string): string => `${prefix}-${uniq()}@example.com`;

/** Structural match for FastifyBaseLogger — the worker passes the real pino
 *  logger; the tests pass this. No `as` cast anywhere (R2.2). */
interface TestLogger {
  lines: { level: string; obj: Record<string, unknown> }[];
  info(o: object, m?: string): void;
  warn(o: object, m?: string): void;
  error(o: object, m?: string): void;
}

function testLogger(): TestLogger {
  const lines: { level: string; obj: Record<string, unknown> }[] = [];
  const push = (level: string) => (o: object) => {
    lines.push({ level, obj: { ...o } });
  };
  return { lines, info: push("info"), warn: push("warn"), error: push("error") };
}

/** A photo store for the tests that purge nobody with photos: it removes whatever it is asked to. */
const noPhotos = { remove: (): Promise<boolean> => Promise.resolve(true), get: (): Promise<Uint8Array | null> => Promise.resolve(null) };

/** Did a run emit this event anywhere? The warn/error paths are behaviour and
 *  were shipped untested through rounds 1-2, which is how their findings
 *  survived (R9). */
const anyEvent = (log: TestLogger, event: string): boolean =>
  log.lines.some((l) => l.obj["event"] === event);

d("DPDP Day-14 purge (real Postgres)", () => {
  const sql = postgres(url ?? "", { max: 4 });
  let exerciseId = "";
  let challengeId = "";
  let postOwnerId = "";
  let postGymId = "";
  let postId = "";
  const madeUsers: string[] = [];
  const madeEmails: string[] = [];

  beforeAll(async () => {
    const ex = await sql<{ id: string }[]>`SELECT id FROM exercises WHERE slug = 'squat' LIMIT 1`;
    const found = ex[0];
    if (found === undefined) throw new Error("seed.ts must run first (exercises)");
    exerciseId = found.id;
    // challenges is NOT seeded (verified 2026-07-22) — challenge_participants
    // needs a parent, so the fixture makes its own.
    const ch = await sql<{ id: string }[]>`
      INSERT INTO challenges (scope, template_code, starts_on, ends_on)
      VALUES ('global', 'dpdp_test_fixture', current_date, current_date + 7)
      RETURNING id`;
    challengeId = ch[0]?.id ?? "";
    // A gym's post for the fixtures to react to (gym_post_reactions, ROADMAP 19b-i).
    const postOwner = await sql<{ id: string }[]>`INSERT INTO users (display_name) VALUES ('DPDP post fixture owner') RETURNING id`;
    postOwnerId = postOwner[0]?.id ?? "";
    const postGym = await sql<{ id: string }[]>`
      INSERT INTO gyms (slug, name, owner_user_id) VALUES (${`dpdp-post-${randomUUID()}`}, 'DPDP post fixture', ${postOwnerId}) RETURNING id`;
    postGymId = postGym[0]?.id ?? "";
    const post = await sql<{ id: string }[]>`
      INSERT INTO gym_posts (gym_id, author_user_id, post_key, body) VALUES (${postGymId}, ${postOwnerId}, gen_random_uuid(), 'fixture post') RETURNING id`;
    postId = post[0]?.id ?? "";
  });

  afterAll(async () => {
    // Fixtures only: never a blanket DELETE.
    if (madeUsers.length > 0) {
      await sql`DELETE FROM audit_log WHERE target_id = ANY(${madeUsers})`;
      // The removal keeps a deletion at RevenueCat for each person (21e-ii); a worker started later with the real key would
      // otherwise send it to Kd's project (21e-ii round one's L3).
      await sql`DELETE FROM webhook_events WHERE provider = 'revenuecat' AND event_id = ANY(${madeUsers.map((id) => `forget:${storeIdFor(id)}`)})`;
      await sql`DELETE FROM leaderboard_snapshots WHERE board LIKE 'dpdp_test_%'`;
      for (const t of DIRECT_DELETE_TABLES) {
        await sql`DELETE FROM ${sql(t)} WHERE user_id = ANY(${madeUsers})`;
      }
      await sql`DELETE FROM sign_in_codes WHERE email = ANY(${madeEmails})`;
      await sql`DELETE FROM consent_log WHERE user_id = ANY(${madeUsers})`; // no cascade: kept as proof
      await sql`DELETE FROM users WHERE id = ANY(${madeUsers})`;
    }
    if (challengeId !== "") await sql`DELETE FROM challenges WHERE id = ${challengeId}`;
    if (postGymId !== "") await sql`DELETE FROM gyms WHERE id = ${postGymId}`;
    if (postOwnerId !== "") await sql`DELETE FROM users WHERE id = ${postOwnerId}`;
    await sql.end();
  });

  /** A user plus one row in every table §5.2 requires to be gone.
   *  `deletedDaysAgo: null` = an active account. */
  async function makeUser(
    email: string,
    deletedDaysAgo: number | null,
  ): Promise<{ userId: string; mealCorrectionId: string; savedWorkoutId: string }> {
    const deletedAt = deletedDaysAgo === null ? null : new Date(Date.now() - deletedDaysAgo * DAY_MS);
    const status = deletedDaysAgo === null ? "active" : "deleted";
    const rows = await sql<{ id: string }[]>`
      INSERT INTO users (email, display_name, status, deleted_at, date_of_birth)
      VALUES (${email}, 'Fixture Person', ${status}, ${deletedAt}, '1994-04-21')
      RETURNING id`;
    const userId = rows[0]?.id ?? "";
    madeUsers.push(userId);
    madeEmails.push(email);

    // Keyed on the ADDRESS, not the id, and with no foreign key — the table
    // the FK walk below cannot see (tables.ts, ADDRESS_KEYED_PURGE_TABLES).
    await sql`INSERT INTO sign_in_codes (email, purpose, code_hash, expires_at)
              VALUES (${email}, 'sign_in', ${"h-" + userId}, now() + interval '10 minutes')`;
    await sql`INSERT INTO auth_identities (user_id, provider, subject)
              VALUES (${userId}, 'google', ${"sub-" + userId})`;
    await sql`INSERT INTO user_fitness_profiles (user_id, gender, height_cm, preferred_workout_time)
              VALUES (${userId}, 'female', 165, 'morning')`;
    await sql`INSERT INTO user_health_screenings (user_id, has_condition, check_first)
              VALUES (${userId}, true, 'not_yet')`;
    // The rings' own numbers (7a-iv-e): deleted at Day 14 like the profile.
    await sql`INSERT INTO user_nutrition_targets (user_id, source, kcal, protein_g, carbs_g, fat_g)
              VALUES (${userId}, 'own', 2100, 150, 200, 70)`;
    // A goal of their own (30a).
    await sql`INSERT INTO user_goals (id, user_id, kind, period, target) VALUES (gen_random_uuid(), ${userId}, 'training_days', 'week', 3)`;
    // Their own diet plan (34e-i).
    await sql`INSERT INTO diet_plans (user_id, days) VALUES (${userId}, '[[],[],[],[],[],[],[]]'::jsonb)`;
    // Their pick for Recommended For You (31f).
    await sql`INSERT INTO recommended_choices (user_id, kind, choice) VALUES (${userId}, 'food', 'suggested')`;
    await sql`INSERT INTO training_reminders (user_id, kind, is_on, minute) VALUES (${userId}, 'workout', true, 1080)`;
    // A day's food targets (34f-i).
    await sql`INSERT INTO food_day_targets (user_id, day, kcal, protein_g, carbs_g, fat_g) VALUES (${userId}, '2026-10-01', 1800, 120, 200, 60)`;
    await sql`INSERT INTO weekly_challenges (user_id, week_start, time_zone, codes) VALUES (${userId}, '2026-09-28', 'UTC', ARRAY['train_days_3'])`;
    await sql`INSERT INTO training_weeks (user_id, week_start, planned_days) VALUES (${userId}, '2026-09-28', 3)`;
    // A reaction to a gym's post (19b-i): the person's own tap.
    await sql`INSERT INTO gym_post_reactions (gym_id, post_id, user_id, reaction) VALUES (${postGymId}, ${postId}, ${userId}, 'like')`;
    // A report of a post and a gym's stop on their posting (19b-ii-a): about the person.
    await sql`INSERT INTO gym_post_reports (gym_id, post_id, user_id, reason) VALUES (${postGymId}, ${postId}, ${userId}, 'spam')`;
    await sql`INSERT INTO gym_post_stops (gym_id, user_id) VALUES (${postGymId}, ${userId})`;
    // Their own photo, and their report of the owner's (44d).
    for (const who of [postOwnerId, userId])
      await sql`
        INSERT INTO user_pictures (id, user_id, picture_key, storage_key, content_type, byte_size, width, height)
        VALUES (gen_random_uuid(), ${who}, gen_random_uuid(), ${"person-picture/" + who + "/" + who + ".webp"}, 'image/webp', 10, 1, 1) ON CONFLICT (user_id) DO NOTHING`;
    await sql`INSERT INTO user_picture_keys (user_id, picture_key) SELECT user_id, picture_key FROM user_pictures WHERE user_id = ${userId}`;
    await sql`
      INSERT INTO user_picture_reports (gym_id, person_user_id, picture_id, user_id, reason)
      VALUES (${postGymId}, ${postOwnerId}, (SELECT id FROM user_pictures WHERE user_id = ${postOwnerId}), ${userId}, 'spam')`;
    await sql`INSERT INTO user_picture_holds (gym_id, user_id) VALUES (${postGymId}, ${userId})`;
    const onComment = await sql<{ id: string }[]>`
      INSERT INTO gym_post_comments (gym_id, post_id, author_user_id, by_member, comment_key, body)
      VALUES (${postGymId}, ${postId}, ${postOwnerId}, false, gen_random_uuid(), 'fixture comment') RETURNING id`;
    await sql`INSERT INTO gym_post_comment_reactions (gym_id, comment_id, user_id, reaction) VALUES (${postGymId}, ${onComment[0]?.id ?? ""}, ${userId}, 'fire')`;
    await sql`INSERT INTO gym_post_comment_reports (gym_id, comment_id, user_id, reason) VALUES (${postGymId}, ${onComment[0]?.id ?? ""}, ${userId}, 'spam')`;
    // A comment they are owed as a phone notification (18b-ii-b).
    await sql`INSERT INTO gym_post_comment_notices (gym_id, comment_id, user_id) VALUES (${postGymId}, ${onComment[0]?.id ?? ""}, ${userId})`;
    // Who they blocked on a gym's Updates (19b-ii-b), and somebody's block of them.
    await sql`INSERT INTO gym_post_blocks (gym_id, user_id, blocked_user_id) SELECT ${postGymId}, ${userId}, owner_user_id FROM gyms WHERE id = ${postGymId}`;
    await sql`INSERT INTO gym_post_blocks (gym_id, user_id, blocked_user_id) SELECT ${postGymId}, owner_user_id, ${userId} FROM gyms WHERE id = ${postGymId}`;
    // A challenge of the gym's that they joined (19d-i): the person's own choice.
    await sql`
      WITH c AS (
        INSERT INTO gym_challenges (gym_id, challenge_key, name, subject, measure, counted_by, starts_on, ends_on, who)
        VALUES (${postGymId}, gen_random_uuid(), 'fixture challenge', 'gym_visits', 'days', 'app', current_date, current_date + 7, 'joined') RETURNING id
      )
      INSERT INTO gym_challenge_people (gym_id, challenge_id, user_id) SELECT ${postGymId}, c.id, ${userId} FROM c`;
    // A message their gym sent them in the app (20a).
    await sql`
      INSERT INTO gym_member_messages (gym_id, user_id, kind, occasion, body, gym_day, expires_at)
      VALUES (${postGymId}, ${userId}, 'welcome', 'joined:fixture', 'Welcome.', current_date, now() + interval '30 days')`;
    // A kind of message they switched off at that gym (20f-i).
    await sql`INSERT INTO gym_member_messages_off (gym_id, user_id, kind) VALUES (${postGymId}, ${userId}, 'group')`;
    // Their own invite link at that gym (20e-ii-a): 16 of a-z2-7, made from their id.
    await sql`
      INSERT INTO gym_referral_links (gym_id, user_id, code)
      VALUES (${postGymId}, ${userId}, translate(substr(replace(${userId}::text, '-', ''), 1, 16), '0189', 'abcd'))`;
    await sql`
      WITH c AS (
        INSERT INTO gym_challenges (gym_id, challenge_key, name, subject, counted_by, unit, starts_on, ends_on, who)
        VALUES (${postGymId}, gen_random_uuid(), 'fixture own challenge', 'own', 'staff', 'push-ups', current_date, current_date + 7, 'everyone') RETURNING id
      ), f AS (
        INSERT INTO gym_challenge_finishes (gym_id, challenge_id, user_id) SELECT ${postGymId}, c.id, ${userId} FROM c
      )
      INSERT INTO gym_challenge_scores (gym_id, challenge_id, user_id, value) SELECT ${postGymId}, c.id, ${userId}, 40 FROM c`;
    // A team of a challenge that they are in (19d-ii-a).
    await sql`
      WITH c AS (
        INSERT INTO gym_challenges (gym_id, challenge_key, name, subject, measure, counted_by, starts_on, ends_on, who, teams)
        VALUES (${postGymId}, gen_random_uuid(), 'fixture team challenge', 'gym_visits', 'days', 'app', current_date, current_date + 7, 'everyone', 'staff') RETURNING id
      ), t AS (
        INSERT INTO gym_challenge_teams (gym_id, challenge_id, name, position) SELECT ${postGymId}, c.id, 'Red', 0 FROM c RETURNING id, challenge_id
      )
      INSERT INTO gym_challenge_team_people (gym_id, challenge_id, team_id, user_id) SELECT ${postGymId}, t.challenge_id, t.id, ${userId} FROM t`;
    // Kept after the purge, as proof (tables.ts) — asserted to survive below.
    await sql`INSERT INTO consent_log (user_id, purpose, wording_version, wording, app_version)
              VALUES (${userId}, 'sign_up', 'v1', 'fixture wording', 'test')`;
    // workouts.id and runs.id have NO default — they are client-generated by
    // design (Part 4 §1: "client-generated only where the spec says").
    const w = await sql<{ id: string }[]>`
      INSERT INTO workouts (id, user_id, started_at, platform, engine_version)
      VALUES (gen_random_uuid(), ${userId}, now(), 'web', '1.0.0') RETURNING id`;
    const workoutId = w[0]?.id ?? "";
    await sql`INSERT INTO workout_sets
              (workout_id, user_id, exercise_id, started_at, set_index, duration_ms,
               engine_version, definition_version)
              VALUES (${workoutId}, ${userId}, ${exerciseId}, now(), 0, 60000, '1.0.0', 1)`;
    await sql`INSERT INTO workout_templates (user_id, name, items)
              VALUES (${userId}, 'Fixture template', ${sql.json([])})`;
    // A saved workout with one set, and a deleted one's id (61c). Its set has no user_id: checked by its parent's id.
    const savedWorkoutId = randomUUID();
    await sql`INSERT INTO saved_workouts (id, user_id, name, edited_at) VALUES (${savedWorkoutId}, ${userId}, 'Fixture saved', now())`;
    await sql`INSERT INTO saved_workout_sets (saved_workout_id, exercise_place, set_place, exercise_id, measured_in, target)
              VALUES (${savedWorkoutId}, 0, 0, ${exerciseId}, 'reps', 12)`;
    await sql`INSERT INTO saved_workout_removed_ids (id, user_id) VALUES (gen_random_uuid(), ${userId})`;
    // An exercise's own numbers (63g).
    await sql`INSERT INTO own_exercise_sets (user_id, exercise_id, measured_in, sets, edited_at)
              VALUES (${userId}, ${exerciseId}, 'reps', ${sql.json([{ target: 8, weightGrams: 20000, restSeconds: 90 }])}, now())`;
    await sql`INSERT INTO body_measurements (user_id, measured_at, weight_kg)
              VALUES (${userId}, now(), 72.50)`;
    const meal = await sql<{ id: string }[]>`
      INSERT INTO meal_logs (user_id, taken_at, items, kcal_point, kcal_low, kcal_high,
                             portion_source, nutrition_sources, calc_version)
      VALUES (${userId}, now(), ${sql.json([])}, 300, 250, 350, 'default',
              ${sql.array(["curated"])}, 1)
      RETURNING id`;
    const mealId = meal[0]?.id ?? "";
    const corr = await sql<{ id: string }[]>`
      INSERT INTO meal_log_corrections (meal_log_id, field, original, corrected)
      VALUES (${mealId}, 'grams', ${sql.json({ g: 100 })}, ${sql.json({ g: 120 })})
      RETURNING id`;
    await sql`INSERT INTO meal_removed_ids (id, user_id) VALUES (gen_random_uuid(), ${userId})`;
    // Blocked once and let back in (14e): the note is Kd's own.
    await sql`INSERT INTO person_blocks (user_id, reason, note, blocked_at, ended_at) VALUES (${userId}, 'spam', 'a note of Kd''s', now() - interval '2 days', now())`;
    await sql`INSERT INTO email_changes (id, user_id, old_email, new_email, token_hash, expires_at) VALUES (gen_random_uuid(), ${userId}, ${`old-purge-${userId}@example.com`}, ${`new-purge-${userId}@example.com`}, md5(random()::text), now() + interval '14 days')`;
    await sql`INSERT INTO body_measurement_removed_ids (id, user_id) VALUES (gen_random_uuid(), ${userId})`;
    await sql`INSERT INTO run_removed_ids (id, user_id) VALUES (gen_random_uuid(), ${userId})`;
    await sql`INSERT INTO run_plans (user_id, answers, started_at) VALUES (${userId}, '{"doesRun":"no"}'::jsonb, now())`;
    await sql`INSERT INTO own_run_plans (user_id, choice, days) VALUES (${userId}, 'mine', '[null,null,null,null,null,null,null]'::jsonb)`;
    const runPlan = await sql<{ id: string }[]>`
      INSERT INTO gym_run_plans (id, gym_id, name, units, weeks) VALUES (gen_random_uuid(), ${postGymId}, ${`fixture ${randomUUID()}`}, 'metric', '[[null,null,null,null,null,null,null]]'::jsonb) RETURNING id`;
    await sql`INSERT INTO gym_run_plan_starts (user_id, gym_id, plan_id, reached_on) VALUES (${userId}, ${postGymId}, ${runPlan[0]?.id ?? ""}, current_date)`;
    await sql`INSERT INTO user_heart_max (user_id, bpm) VALUES (${userId}, 187)`;
    await sql`INSERT INTO usage_limits (user_id, meal_scans_a_day) VALUES (${userId}, 15)`;
    await sql`INSERT INTO admin_passwords (user_id, password_hash, hash_algo) VALUES (${userId}, 'not-a-real-hash', 'argon2id')`;
    await sql`INSERT INTO app_minutes (user_id, day, minutes, zone) VALUES (${userId}, current_date, 12, 'Asia/Kolkata')`;
    await sql`INSERT INTO step_days (user_id, day, steps, source, zone, read_at) VALUES (${userId}, current_date, 6240, 'health_connect', 'Asia/Kolkata', now())`;
    await sql`INSERT INTO app_workouts (id, user_id, kind, name, started_at, ended_at, moving_s, from_app, from_package)
              VALUES (gen_random_uuid(), ${userId}, 70, 'Strength training', now() - interval '1 hour', now(), 3600, 'Garmin Connect', 'com.garmin.android.apps.connectmobile')`;
    await sql`INSERT INTO app_workout_removed_ids (id, user_id, started_at, ended_at) VALUES (gen_random_uuid(), ${userId}, now() - interval '1 day', now() - interval '23 hours')`;
    // The id RevenueCat knows them by (0297, 21e-v): gone with the account, once RevenueCat is asked to forget it.
    await sql`INSERT INTO store_people (user_id, store_id) VALUES (${userId}, ${storeIdFor(userId)})`;
    await sql`INSERT INTO metered_uses (user_id, feature) VALUES (${userId}, 'meal_scan')`;
    // An extra photo scan bought in the app and used (0280, 21i-i): beside its scan's row, gone with the account.
    await sql`INSERT INTO scan_pack_uses (metered_use_id, user_id) SELECT id, user_id FROM metered_uses WHERE user_id = ${userId}`;
    // A sign-in with its address and device, and an undo link (21b-i): gone with the account.
    await sql`INSERT INTO refresh_tokens (user_id, family_id, token_hash, expires_at, revoked_at, ip, user_agent, client)
              VALUES (${userId}, gen_random_uuid(), md5(random()::text), now() + interval '30 days', now(), '203.0.113.7', 'Fixture phone', 'phone')`;
    await sql`INSERT INTO one_time_tokens (user_id, purpose, token_hash, expires_at)
              VALUES (${userId}, 'restore_account', md5(random()::text), now() + interval '14 days')`;
    // A browser the account has used and a new sign-in alert (0267): gone with the account.
    await sql`INSERT INTO known_browsers (user_id, key_hash) VALUES (${userId}, md5(random()::text) || md5(random()::text))`;
    await sql`INSERT INTO sign_in_alerts (id, user_id, key_hash, client, method, device, token_hash, link_until)
              VALUES (gen_random_uuid(), ${userId}, md5(random()::text) || md5(random()::text), 'web', 'code', 'Chrome on Windows', md5(random()::text), now() + interval '7 days')`;
    await sql`INSERT INTO member_label_foods (id, user_id, name, unit, kcal, protein_g, carbs_g, fat_g) VALUES (gen_random_uuid(), ${userId}, 'Fixture label', 'g', 100, 1, 1, 1)`;
    await sql`INSERT INTO user_dishware (user_id, label, container_class, volume_ml)
              VALUES (${userId}, 'Fixture katori', 'katori', 175)`;
    await sql`INSERT INTO runs (id, user_id, started_at, duration_s, distance_m)
              VALUES (gen_random_uuid(), ${userId}, now(), 1800, 5000)`;
    await sql`INSERT INTO saved_routes (user_id, name, polyline, distance_m)
              VALUES (${userId}, 'Fixture route', 'abc123', 5000)`;
    await sql`INSERT INTO run_schedules (user_id, rule) VALUES (${userId}, ${sql.json({})})`;
    await sql`INSERT INTO user_achievements (user_id, code) VALUES (${userId}, 'first_workout')`;
    await sql`INSERT INTO streaks (user_id, current, longest) VALUES (${userId}, 3, 5)`;
    await sql`INSERT INTO user_xp (user_id, total_xp) VALUES (${userId}, 123)`;
    await sql`INSERT INTO challenge_participants (challenge_id, user_id)
              VALUES (${challengeId}, ${userId})`;
    // Day 0 deletes push tokens; this row stands in for one that outlived it
    // (a failed Day-0 write, or a later writer) — T3 F5.
    await sql`INSERT INTO push_tokens (user_id, token, platform, family_id)
              VALUES (${userId}, ${"tok-" + userId}, 'android', gen_random_uuid())`;

    return {
      userId,
      mealCorrectionId: corr[0]?.id ?? "",
      savedWorkoutId,
    };
  }

  // Every PII table that carries a user_id column, so emptiness can be
  // asserted by owner regardless of whether the row is deleted directly or
  // by cascade. workout_sets is cascade-collected (F6) but keeps a
  // denormalised user_id, so it is checkable here too; the two truly
  // ownerless table (meal_log_corrections) is checked by seeded id in the
  // test.
  const USER_ID_TABLES = [...DIRECT_DELETE_TABLES, "workout_sets"] as const;

  /** Rows still held for this user in each user-keyed table. */
  async function directCounts(userId: string): Promise<Record<string, number>> {
    const out: Record<string, number> = {};
    for (const t of USER_ID_TABLES) {
      const r = await sql<{ n: number }[]>`
        SELECT count(*)::int AS n FROM ${sql(t)} WHERE user_id = ${userId}`;
      out[t] = r[0]?.n ?? -1;
    }
    return out;
  }

  const run = (opts: { now?: Date; dryRun?: boolean; limit?: number } = {}) =>
    purgeDueUsers({ sql, log: testLogger(), photos: noPhotos }, opts);

  /** Same run, but the log is inspectable — the warn paths are behaviour. */
  async function runLogged(opts: { limit?: number } = {}) {
    const log = testLogger();
    const result = await purgeDueUsers({ sql, log, photos: noPhotos }, opts);
    return { result, log };
  }

  const markersFor = async (userId: string): Promise<number> =>
    (
      await sql<{ n: number }[]>`
        SELECT count(*)::int AS n FROM audit_log
        WHERE action = 'user.purged' AND target_id = ${userId}`
    )[0]?.n ?? -1;

  it("purges at the window and NOT before (fake clock)", { timeout: 60_000 }, async () => {
    const early = await makeUser(uniqEmail("dpdp-early"), 13);
    const due = await makeUser(uniqEmail("dpdp-due"), DPDP_RETENTION_DAYS);
    const old = await makeUser(uniqEmail("dpdp-old"), 20);

    await run();

    expect((await directCounts(early.userId))["streaks"]).toBe(1);
    expect((await directCounts(due.userId))["streaks"]).toBe(0);
    expect((await directCounts(old.userId))["streaks"]).toBe(0);
    // The sign-ins (address and device) go with the account, and only with the purged one's (21b-i).
    for (const t of ["refresh_tokens", "one_time_tokens"]) {
      expect({ t, early: (await directCounts(early.userId))[t], due: (await directCounts(due.userId))[t] }).toEqual({ t, early: 1, due: 0 });
    }
  });

  it("KEEPS the consent log through a purge (proof of the tap, RULINGS 2026-09-09) while the screening goes", { timeout: 60_000 }, async () => {
    const u = await makeUser(uniqEmail("dpdp-consent"), 20);
    const before = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM consent_log WHERE user_id = ${u.userId}`;
    expect(before[0]?.n).toBe(1);
    await run();
    expect((await directCounts(u.userId))["user_health_screenings"]).toBe(0);
    const after = await sql<{ n: number; wording: string }[]>`
      SELECT count(*)::int AS n, min(wording) AS wording FROM consent_log WHERE user_id = ${u.userId}`;
    expect(after[0]).toEqual({ n: 1, wording: "fixture wording" });
  });

  it("removes the consent log six years after the account was deleted, and not a day before (fake clock)", { timeout: 60_000 }, async () => {
    const expired = await makeUser(uniqEmail("dpdp-consent-old"), CONSENT_PROOF_RETENTION_DAYS + 1);
    const nearly = await makeUser(uniqEmail("dpdp-consent-nearly"), CONSENT_PROOF_RETENTION_DAYS - 1);
    const live = await makeUser(uniqEmail("dpdp-consent-live"), null);
    const count = async (id: string) =>
      (await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM consent_log WHERE user_id = ${id}`)[0]?.n ?? -1;
    // A dry run touches nothing.
    const dry = await run({ dryRun: true });
    expect(dry.consentProofExpired).toBe(0);
    expect(await count(expired.userId)).toBe(1);
    const result = await run();
    expect(result.consentProofExpired).toBeGreaterThanOrEqual(1);
    expect(await count(expired.userId)).toBe(0);
    expect(await count(nearly.userId)).toBe(1);
    expect(await count(live.userId)).toBe(1);
    // Two days later the nearly-due one goes; the live account's never does.
    const later = await run({ now: new Date(Date.now() + 2 * DAY_MS) });
    expect(later.consentProofExpired).toBeGreaterThanOrEqual(1);
    expect(await count(nearly.userId)).toBe(0);
    expect(await count(live.userId)).toBe(1);
  });

  it(`deletes a report made with Report this page ${String(WEBSITE_REPORT_KEEP_DAYS)} days after it was sent, looked at or not, and not a day before (fake clock)`, { timeout: 60_000 }, async () => {
    const at = (days: number) => new Date(Date.now() - days * DAY_MS);
    const made = await sql<{ id: string; label: string }[]>`
      INSERT INTO website_reports (gym_id, reason, details, created_at, handled_at)
      VALUES (${postGymId}, 'scam', 'due, open', ${at(WEBSITE_REPORT_KEEP_DAYS + 1)}, NULL),
             (${postGymId}, 'false', 'due, done', ${at(WEBSITE_REPORT_KEEP_DAYS + 1)}, ${at(WEBSITE_REPORT_KEEP_DAYS)}),
             (${postGymId}, 'other', 'nearly', ${at(WEBSITE_REPORT_KEEP_DAYS - 1)}, ${at(1)})
      RETURNING id, details AS label`;
    const left = async () =>
      (await sql<{ details: string }[]>`SELECT details FROM website_reports WHERE id = ANY(${made.map((r) => r.id)}::uuid[]) ORDER BY details`).map((r) => r.details);
    expect((await run({ dryRun: true })).websiteReportsExpired).toBe(0);
    expect(await left()).toEqual(["due, done", "due, open", "nearly"]);
    const result = await run();
    expect(result.websiteReportsExpired).toBeGreaterThanOrEqual(2);
    expect(await left()).toEqual(["nearly"]);
    await run({ now: new Date(Date.now() + 2 * DAY_MS) });
    expect(await left()).toEqual([]);
  });

  it(`empties the note on a free trial code nobody used, ${String(UNUSED_CODE_NOTE_KEEP_DAYS)} days after it was cancelled or ran out, and not a day before (fake clock)`, { timeout: 60_000 }, async () => {
    const at = (days: number) => new Date(Date.now() - days * DAY_MS);
    const K = UNUSED_CODE_NOTE_KEEP_DAYS;
    const code = async (note: string, expires: Date, cancelled: Date | null): Promise<string> => {
      const rows = await sql<{ id: string }[]>`
        INSERT INTO second_trial_codes (code_hash, code_locked, trial_days, note, created_at, expires_at, cancelled_at)
        VALUES (md5(random()::text) || md5(random()::text), ${cancelled === null ? "v1.locked" : null}, 60, ${note}, ${at(200)}, ${expires}, ${cancelled}) RETURNING id`;
      return rows[0]?.id ?? "";
    };
    const ids = [
      await code("ran out, due", at(K + 1), null),
      await code("cancelled, due, with days of use left", at(-20), at(K + 1)),
      await code("ran out, nearly", at(K - 1), null),
      await code("cancelled, nearly", at(-20), at(K - 1)),
      await code("still to be used", at(-20), null),
    ];
    const notes = async () => (await sql<{ note: string; locked: boolean }[]>`
      SELECT note, code_locked IS NOT NULL AS locked FROM second_trial_codes JOIN unnest(${ids}::uuid[]) WITH ORDINALITY AS o(id, n) USING (id) ORDER BY o.n`).map((r) => [r.note, r.locked]);
    try {
      expect((await run({ dryRun: true })).codeNotesEmptied).toBe(0);
      expect((await notes()).map(([note]) => note)).not.toContain("");
      expect((await run()).codeNotesEmptied).toBeGreaterThanOrEqual(2);
      const kept = [["ran out, nearly", true], ["cancelled, nearly", false], ["still to be used", true]];
      expect(await notes()).toEqual([["", false], ["", false], ...kept]);
      // Nothing left to empty for the same rows on the next night.
      await run();
      expect(await notes()).toEqual([["", false], ["", false], ...kept]);
      await run({ now: new Date(Date.now() + 2 * DAY_MS) });
      expect(await notes()).toEqual([["", false], ["", false], ["", false], ["", false], ["still to be used", true]]);
    } finally {
      await sql`DELETE FROM second_trial_codes WHERE id = ANY(${ids}::uuid[])`;
    }
  });

  /** Consent rows still held for this user. */
  const consentRows = async (userId: string): Promise<number> =>
    (
      await sql<{ n: number }[]>`
        SELECT count(*)::int AS n FROM consent_log WHERE user_id = ${userId}`
    )[0]?.n ?? -1;

  it("keeps the proof of an ACTIVE account carrying a stale deleted_at — the row shape `status = 'deleted'` is there for", { timeout: 60_000 }, async () => {
    // restoreUser nulls deleted_at (users/repo.ts), so with only that path in
    // mind the status clause in the expiry statement looks like dead weight and
    // deleting it leaves every test green. This is the row it exists for: back
    // to active, old timestamp never cleared. Without the clause its six years
    // of proof would be destroyed on the next sweep.
    const restored = await makeUser(uniqEmail("dpdp-consent-restored"), CONSENT_PROOF_RETENTION_DAYS + 1);
    await sql`UPDATE users SET status = 'active' WHERE id = ${restored.userId}`;

    await run();

    expect(await consentRows(restored.userId)).toBe(1);
    // ...and the account itself is untouched, being active again.
    expect((await directCounts(restored.userId))["streaks"]).toBe(1);
  });

  it("counts a failed consent-log expiry as its OWN step, never as a member's purge", { timeout: 60_000 }, async () => {
    const u = await makeUser(uniqEmail("dpdp-consent-boom"), CONSENT_PROOF_RETENTION_DAYS + 1);
    // A client that throws for the expiry statement and hands every other
    // statement to the real database — so the run genuinely purges the user
    // while that one step fails, which is the pair being counted apart. The
    // handler takes the client's own argument types, so there is no cast.
    const failing = new Proxy(sql, {
      apply(_target, _thisArg, args: Parameters<typeof sql>) {
        if (args[0].join("").includes("DELETE FROM consent_log")) {
          throw new Error("injected failure: consent-log expiry");
        }
        return sql(...args);
      },
    });

    const result = await purgeDueUsers({ sql: failing, log: testLogger(), photos: noPhotos }, {});

    // The message an operator wakes up to is built from these two: before the
    // split, this run read as "1 failed" — a member whose purge never failed.
    expect({ errors: result.errors, expiryFailed: result.consentProofExpiryFailed }).toEqual({
      errors: 0,
      expiryFailed: true,
    });
    expect(result.consentProofExpired).toBe(0);
    // The member's own cascade still ran; the proof row is untouched, so the
    // next run simply tries again.
    expect((await directCounts(u.userId))["streaks"]).toBe(0);
    expect(await consentRows(u.userId)).toBe(1);
  });

  it("leaves NO row in any §5.2 table, cascades included", { timeout: 60_000 }, async () => {
    const u = await makeUser(uniqEmail("dpdp-all"), 20);

    // Every table starts populated — otherwise a green test proves nothing.
    const before = await directCounts(u.userId);
    for (const t of USER_ID_TABLES) expect({ t, n: before[t] }).toEqual({ t, n: 1 });

    await run();

    const after = await directCounts(u.userId);
    for (const t of USER_ID_TABLES) expect({ t, n: after[t] }).toEqual({ t, n: 0 });
    // Somebody else's block of them names them too, in a column of its own.
    const blockedBy = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM gym_post_blocks WHERE blocked_user_id = ${u.userId}`;
    expect(blockedBy[0]?.n).toBe(0);

    // meal_log_corrections carries no user_id, so it is checked by the exact
    // row id seeded for this user.
    const corr = await sql<{ n: number }[]>`
      SELECT count(*)::int AS n FROM meal_log_corrections WHERE id = ${u.mealCorrectionId}`;
    expect({ corrections: corr[0]?.n }).toEqual({ corrections: 0 });
    const savedSets = await sql<{ n: number }[]>`
      SELECT count(*)::int AS n FROM saved_workout_sets WHERE saved_workout_id = ${u.savedWorkoutId}`;
    expect({ savedSets: savedSets[0]?.n }).toEqual({ savedSets: 0 });

    // Guard: the assertion above must cover the whole compliance list.
    expect(PII_TABLES.length).toBe(DIRECT_DELETE_TABLES.length + CASCADE_COLLECTED_TABLES.length);
  });

  it("removes the ADDRESS from every address-keyed table, before the tombstone nulls it", { timeout: 60_000 }, async () => {
    // sign_in_codes holds the email with no user_id and no FK, so the id-keyed
    // purge and the FK walk both miss it on their own, and §5.2's whole point
    // at Day 14 is that the address is gone.
    const email = uniqEmail("dpdp-addr");
    const u = await makeUser(email, 20);
    const bystanderEmail = uniqEmail("dpdp-addr-bystander");
    const bystander = await makeUser(bystanderEmail, 1);

    for (const t of ADDRESS_KEYED_PURGE_TABLES) {
      const before = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM ${sql(t)} WHERE email = ${email}`;
      expect({ t, n: before[0]?.n }).toEqual({ t, n: 1 });
    }
    // A change-email code (0206) under the new address the person asked for, which is not theirs yet,
    // and the bystander's own one: only the purged person's goes.
    const asked = uniqEmail("dpdp-addr-asked");
    await sql`INSERT INTO sign_in_codes (email, purpose, code_hash, expires_at, user_id)
              VALUES (${asked}, 'change_email', ${"c-" + u.userId}, now() + interval '10 minutes', ${u.userId}),
                     (${asked}, 'change_email', ${"c-" + bystander.userId}, now() + interval '10 minutes', ${bystander.userId})`;

    await run();

    const changeCodes = await sql<{ user_id: string }[]>`SELECT user_id FROM sign_in_codes WHERE email = ${asked}`;
    expect(changeCodes.map((r) => r.user_id)).toEqual([bystander.userId]);
    await sql`DELETE FROM sign_in_codes WHERE email = ${asked}`;

    for (const t of ADDRESS_KEYED_PURGE_TABLES) {
      const after = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM ${sql(t)} WHERE email = ${email}`;
      expect({ t, n: after[0]?.n }).toEqual({ t, n: 0 });
      const kept = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM ${sql(t)} WHERE email = ${bystanderEmail}`;
      expect({ t, bystander: kept[0]?.n }).toEqual({ t, bystander: 1 });
    }
    expect((await directCounts(u.userId))["streaks"]).toBe(0);
    expect((await directCounts(bystander.userId))["streaks"]).toBe(1);
  });

  it("anonymizes the users row to a tombstone and KEEPS it", { timeout: 60_000 }, async () => {
    const u = await makeUser(uniqEmail("dpdp-tomb"), 20);
    await run();
    const row = (
      await sql<
        { email: string | null; display_name: string; status: string; date_of_birth: string | null }[]
      >`SELECT email, display_name, status, date_of_birth::text AS date_of_birth FROM users WHERE id = ${u.userId}`
    )[0];
    // The date of birth goes with the address and the name (14e-i).
    expect(row).toEqual({
      email: null,
      display_name: "Deleted user",
      status: "deleted",
      date_of_birth: null,
    });
    // The spec's "weight->null" is the history's job now: body weight has no
    // users column (migration 0027) and the purge deleted every weigh-in.
    const weighIns = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM body_measurements WHERE user_id = ${u.userId}`;
    expect(weighIns[0]?.n).toBe(0);
  });

  it("tombstones TWO users in one run (multiple NULL emails)", { timeout: 60_000 }, async () => {
    // users.email is UNIQUE. Postgres permits many NULLs under a unique
    // constraint; if that were ever not true, the second purge in a batch
    // would fail and this is the test that says so.
    const a = await makeUser(uniqEmail("dpdp-two-a"), 20);
    const b = await makeUser(uniqEmail("dpdp-two-b"), 20);
    const res = await run();
    expect(res.errors).toBe(0);
    const rows = await sql<{ email: string | null }[]>`
      SELECT email FROM users WHERE id IN (${a.userId}, ${b.userId})`;
    expect(rows.map((r) => r.email)).toEqual([null, null]);
  });

  it("purging one user leaves a bystander's every table intact", { timeout: 60_000 }, async () => {
    // The tenancy proof for a batch mutation — this job has no HTTP surface,
    // so this IS its cross-tenant denial case (R3.2/R9.2).
    const victim = await makeUser(uniqEmail("dpdp-victim"), 20);
    const bystander = await makeUser(uniqEmail("dpdp-bystander"), 1);

    await run();

    const left = await directCounts(bystander.userId);
    for (const t of DIRECT_DELETE_TABLES) expect({ t, n: left[t] }).toEqual({ t, n: 1 });
    const corr = await sql<{ n: number }[]>`
      SELECT count(*)::int AS n FROM meal_log_corrections WHERE id = ${bystander.mealCorrectionId}`;
    expect(corr[0]?.n).toBe(1);
    const savedSets = await sql<{ n: number }[]>`
      SELECT count(*)::int AS n FROM saved_workout_sets WHERE saved_workout_id = ${bystander.savedWorkoutId}`;
    expect(savedSets[0]?.n).toBe(1);
    const still = (
      await sql<{ email: string | null }[]>`SELECT email FROM users WHERE id = ${bystander.userId}`
    )[0];
    expect(still?.email).not.toBeNull();
    expect((await directCounts(victim.userId))["streaks"]).toBe(0);
  });

  it("is idempotent: a second run purges nobody again", { timeout: 60_000 }, async () => {
    const u = await makeUser(uniqEmail("dpdp-idem"), 20);
    const first = await run();
    expect(first.purged).toBeGreaterThanOrEqual(1);
    const second = await run();
    expect({ purged: second.purged, errors: second.errors }).toEqual({ purged: 0, errors: 0 });
    const marks = await sql<{ n: number }[]>`
      SELECT count(*)::int AS n FROM audit_log
      WHERE action = 'user.purged' AND target_id = ${u.userId}`;
    expect(marks[0]?.n).toBe(1);
  });

  it(
    "scrubs display_name for the purged user only, EVERY matching element",
    { timeout: 60_000 },
    async () => {
      const victim = await makeUser(uniqEmail("dpdp-lb-v"), 20);
      const other = await makeUser(uniqEmail("dpdp-lb-o"), 1);
      const board = `dpdp_test_${uniq()}`;
      // The victim appears TWICE (two boards/periods folded into one snapshot).
      // Round 2's DETECTOR counted rows, not elements, so a second surviving
      // element read as clean (F2). The scrub is element-wise, so both go.
      await sql`
        INSERT INTO leaderboard_snapshots (board, period, entries)
        VALUES (${board}, '2026-07', ${sql.json([
          { user_id: victim.userId, display_name: "Victim Name", value: 90, rank: 1 },
          { user_id: other.userId, display_name: "Other Name", value: 80, rank: 2 },
          { user_id: victim.userId, display_name: "Victim Again", value: 70, rank: 3 },
        ])})`;

      await run();

      const snap = (
        await sql<{ entries: { user_id: string; display_name: string; rank: number }[] }[]>`
          SELECT entries FROM leaderboard_snapshots WHERE board = ${board}`
      )[0];
      expect(snap?.entries).toEqual([
        { user_id: victim.userId, display_name: "Deleted user", value: 90, rank: 1 },
        { user_id: other.userId, display_name: "Other Name", value: 80, rank: 2 },
        { user_id: victim.userId, display_name: "Deleted user", value: 70, rank: 3 },
      ]);
    },
  );

  // T3 round 3, F1/F2/F5 — the class, not the case. Rounds 1-3 each tried a
  // per-user TEXT heuristic to answer "did any name survive?" and each was
  // defeated by the next shape. The redesign asks the DECIDABLE structural
  // question "is every snapshot the documented shape?" once per run; any
  // other shape is drift → fail-closed (no markers) + a loud run failure.
  // Parameterised over the exact shapes that beat the previous rounds.
  for (const [label, entries] of [
    ["array with a foreign name key (userId/displayName)", [{ userId: "X", displayName: "N" }]],
    ["a non-array object with a nested name", { note: "rebuilt", rows: [{ display_name: "N" }] }],
  ] as const) {
    it(`a snapshot in a shape the scrub cannot certify (${label}) fails the run closed`, {
      timeout: 60_000,
    }, async () => {
      const u = await makeUser(uniqEmail("dpdp-drift"), 20);
      const board = `dpdp_test_${uniq()}`;
      await sql`INSERT INTO leaderboard_snapshots (board, period, entries)
                VALUES (${board}, '2026-07', ${sql.json(entries)})`;

      const { result, log } = await runLogged();

      // The run cannot certify: drift detected, loudly, and NO marker written.
      expect(result.schemaDriftSnapshots).toBeGreaterThanOrEqual(1);
      expect(anyEvent(log, "dpdp.purge.schema_drift")).toBe(true);
      expect(result.purged).toBe(0);
      expect(await markersFor(u.userId)).toBe(0);
      // Fail-closed does NOT mean fail-to-erase: the data is still destroyed.
      expect((await directCounts(u.userId))["streaks"]).toBe(0);
      // And the user is still due next run — a persistent loud failure until
      // the P4 scrub is fixed, never a silent write-off.
      const second = await runLogged();
      expect(second.result.schemaDriftSnapshots).toBeGreaterThanOrEqual(1);

      await sql`DELETE FROM leaderboard_snapshots WHERE board = ${board}`;
    });
  }

  it("empty and other-user-only snapshots are NOT drift", { timeout: 60_000 }, async () => {
    const u = await makeUser(uniqEmail("dpdp-nodrift"), 20);
    const b1 = `dpdp_test_${uniq()}`;
    const b2 = `dpdp_test_${uniq()}`;
    await sql`INSERT INTO leaderboard_snapshots (board, period, entries)
              VALUES (${b1}, '2026-07', ${sql.json([])}),
                     (${b2}, '2026-07', ${sql.json([{ user_id: "someone-else", display_name: "N", value: 1, rank: 1 }])})`;
    const { result } = await runLogged();
    expect(result.schemaDriftSnapshots).toBe(0);
    expect(await markersFor(u.userId)).toBe(1);
    await sql`DELETE FROM leaderboard_snapshots WHERE board IN (${b1}, ${b2})`;
  });

  // T3 round 3, F6 — the standalone workout_sets delete was cross-tenant.
  it("does NOT delete a set whose workout belongs to another, active user", {
    timeout: 60_000,
  }, async () => {
    const victim = await makeUser(uniqEmail("dpdp-f6-v"), 20);
    const bystander = await makeUser(uniqEmail("dpdp-f6-b"), null); // active
    // A set inside the BYSTANDER's workout, but carrying the victim's id in
    // its denormalised user_id column — the exact poison row round 3 probed.
    const wId = randomUUID();
    await sql`INSERT INTO workouts (id, user_id, started_at, platform, engine_version)
              VALUES (${wId}, ${bystander.userId}, now(), 'web', '1.0.0')`;
    await sql`INSERT INTO workout_sets
              (workout_id, user_id, exercise_id, started_at, set_index, duration_ms,
               engine_version, definition_version)
              VALUES (${wId}, ${victim.userId}, ${exerciseId}, now(), 0, 1, '1.0.0', 1)`;

    await run();

    const survived = await sql<{ n: number }[]>`
      SELECT count(*)::int AS n FROM workout_sets WHERE workout_id = ${wId}`;
    expect(survived[0]?.n).toBe(1); // the bystander's set is untouched
    // and the victim's own data is gone
    expect((await directCounts(victim.userId))["streaks"]).toBe(0);

    await sql`DELETE FROM workout_sets WHERE workout_id = ${wId}`;
    await sql`DELETE FROM workouts WHERE id = ${wId}`;
  });

  // T3 round 4, F3/V1 — the concurrency guard, contended by TWO LIVE
  // transactions, not replayed sequentially. Round 3's test ran the second
  // attempt AFTER the first had committed (the easy post-commit path), which
  // is exactly why a guard that fails a true race passed it. This drives the
  // race: A locks the users row and holds it; B's guard blocks on that lock;
  // A writes the marker and commits; B unblocks and MUST see the marker and
  // return "skipped" — so exactly one marker exists. Reproduced on Neon that
  // the single-statement guard writes TWO here; the two-statement guard, one.
  it("two concurrent runners write exactly ONE marker (real race)", {
    timeout: 60_000,
  }, async () => {
    const u = await makeUser(uniqEmail("dpdp-race"), 20);
    const cutoff = new Date(Date.now() - DPDP_RETENTION_DAYS * 24 * 60 * 60 * 1000);

    const cA = await sql.reserve();
    const cB = await sql.reserve();
    try {
      await cA`begin`;
      await cB`begin`;

      // A takes the lock and (would) purge — guard true, marker not yet committed.
      const aProceed = await lockDueUserForPurge(cA, u.userId, cutoff);
      expect(aProceed).toBe(true);

      // B's guard starts now and BLOCKS on A's row lock — do not await yet.
      const bProceedP = lockDueUserForPurge(cB, u.userId, cutoff);

      // A commits its marker while B is blocked.
      await recordPurge(cA, u.userId, { deletedAt: new Date(), retentionDays: DPDP_RETENTION_DAYS });
      await cA`commit`;

      // B unblocks; the fresh-snapshot marker check must now see A's marker.
      const bProceed = await bProceedP;
      expect(bProceed).toBe(false);
      if (bProceed) {
        await recordPurge(cB, u.userId, { deletedAt: new Date(), retentionDays: DPDP_RETENTION_DAYS });
      }
      await cB`commit`;
    } finally {
      cA.release();
      cB.release();
    }

    expect(await markersFor(u.userId)).toBe(1);
  });

  // The guard also skips a user already fully purged in a prior run, and a
  // restored one — the ordinary (non-race) paths, kept as their own case.
  it("the guard skips an already-purged or restored user", { timeout: 60_000 }, async () => {
    const purged = await makeUser(uniqEmail("dpdp-done"), 20);
    await run();
    expect(await markersFor(purged.userId)).toBe(1);
    const cutoff = new Date(Date.now() - DPDP_RETENTION_DAYS * 24 * 60 * 60 * 1000);
    expect(await sql.begin((tx) => purgeUser(tx, purged.userId, cutoff))).toBe("skipped");
    expect(await markersFor(purged.userId)).toBe(1);

    const restored = await makeUser(uniqEmail("dpdp-back"), 20);
    await sql`UPDATE users SET status = 'active', deleted_at = NULL WHERE id = ${restored.userId}`;
    expect(await sql.begin((tx) => purgeUser(tx, restored.userId, cutoff))).toBe("skipped");
  });

  it("warns when a batch comes back full", { timeout: 60_000 }, async () => {
    await makeUser(uniqEmail("dpdp-batch"), 20);
    const { log } = await runLogged({ limit: 1 });
    expect(anyEvent(log, "dpdp.purge.batch_full")).toBe(true);
  });

  it("never purges an account restored inside the window", { timeout: 60_000 }, async () => {
    const u = await makeUser(uniqEmail("dpdp-restored"), 20);
    // What restoreUser does: status back to active, deleted_at cleared.
    await sql`UPDATE users SET status = 'active', deleted_at = NULL WHERE id = ${u.userId}`;
    await run();
    expect((await directCounts(u.userId))["streaks"]).toBe(1);
  });

  it("dry run reports the work and writes nothing", { timeout: 60_000 }, async () => {
    const u = await makeUser(uniqEmail("dpdp-dry"), 20);
    const res = await run({ dryRun: true });
    expect(res.dryRun).toBe(true);
    expect(res.scanned).toBeGreaterThanOrEqual(1);
    expect(res.purged).toBe(0);
    expect((await directCounts(u.userId))["streaks"]).toBe(1);
    const marks = await sql<{ n: number }[]>`
      SELECT count(*)::int AS n FROM audit_log
      WHERE action = 'user.purged' AND target_id = ${u.userId}`;
    expect(marks[0]?.n).toBe(0);
  });

  it("deletes the posts a person made as a MEMBER with their photo files, and keeps the gym's own", { timeout: 60_000 }, async () => {
    // `gym_posts` is not on the delete list as a table: a staff post is the gym's. A
    // member's own post (0072) is the person's, and goes by a statement of its own.
    const u = await makeUser(uniqEmail("dpdp-posts"), 20);
    const bystander = await makeUser(uniqEmail("dpdp-posts-bystander"), 1);
    const post = async (userId: string, byMember: boolean): Promise<{ id: string; key: string }> => {
      const rows = await sql<{ id: string }[]>`
        INSERT INTO gym_posts (gym_id, author_user_id, post_key, body, by_member)
        VALUES (${postGymId}, ${userId}, gen_random_uuid(), 'a member fixture post', ${byMember}) RETURNING id`;
      const id = rows[0]?.id ?? "";
      const key = `gym-post/${postGymId}/${randomUUID()}.jpg`;
      await sql`
        INSERT INTO gym_post_photos (gym_id, post_id, storage_key, content_type, byte_size, width, height, position)
        VALUES (${postGymId}, ${id}, ${key}, 'image/jpeg', 10, 1, 1, 0)`;
      await sql`INSERT INTO gym_post_reactions (gym_id, post_id, user_id, reaction) VALUES (${postGymId}, ${id}, ${bystander.userId}, 'fire')`;
      return { id, key };
    };
    const mine = await post(u.userId, true);
    const asStaff = await post(u.userId, false);
    const theirs = await post(bystander.userId, true);
    const removed: string[] = [];

    await purgeDueUsers({ sql, log: testLogger(), photos: { ...noPhotos, remove: (key) => Promise.resolve(removed.push(key) > 0) } }, {});

    const left = await sql<{ id: string }[]>`SELECT id FROM gym_posts WHERE id = ANY(${[mine.id, asStaff.id, theirs.id]}) ORDER BY id`;
    expect(left.map((r) => r.id)).toEqual([asStaff.id, theirs.id].sort());
    const photos = await sql<{ post_id: string }[]>`SELECT post_id FROM gym_post_photos WHERE post_id = ANY(${[mine.id, asStaff.id, theirs.id]}) ORDER BY post_id`;
    expect(photos.map((r) => r.post_id)).toEqual([asStaff.id, theirs.id].sort());
    const reactions = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM gym_post_reactions WHERE post_id = ${mine.id}`;
    expect(reactions[0]?.n).toBe(0);
    // The purged person's own files, their photo's with them (44d), and nobody else's.
    expect(removed.filter((key) => key.startsWith("gym-post/"))).toEqual([mine.key]);
    expect(removed.filter((key) => key.includes(u.userId))).toEqual([`person-picture/${u.userId}/${u.userId}.webp`]);
    expect(removed.some((key) => key.includes(bystander.userId))).toBe(false);
  });

  it("deletes the comments a person wrote as a MEMBER with the replies under them, and keeps the gym's own", { timeout: 60_000 }, async () => {
    const u = await makeUser(uniqEmail("dpdp-comments"), 20);
    const bystander = await makeUser(uniqEmail("dpdp-comments-bystander"), 1);
    const write = async (userId: string, byMember: boolean, parentId: string | null): Promise<string> => {
      const rows = await sql<{ id: string }[]>`
        INSERT INTO gym_post_comments (gym_id, post_id, parent_id, author_user_id, by_member, comment_key, body)
        VALUES (${postGymId}, ${postId}, ${parentId}, ${userId}, ${byMember}, gen_random_uuid(), 'words') RETURNING id`;
      return rows[0]?.id ?? "";
    };
    const mine = await write(u.userId, true, null);
    const underMine = await write(bystander.userId, true, mine);
    const theirs = await write(bystander.userId, true, null);
    const myReply = await write(u.userId, true, theirs);
    const asStaff = await write(u.userId, false, null);
    // Hidden by reports with the person's own the only one still waiting: it comes back.
    await sql`UPDATE gym_post_comments SET hidden_at = now() WHERE id = ${theirs}`;
    await sql`INSERT INTO gym_post_comment_reports (gym_id, comment_id, user_id, reason) VALUES (${postGymId}, ${theirs}, ${u.userId}, 'spam')`;

    await purgeDueUsers({ sql, log: testLogger(), photos: noPhotos }, {});

    const left = await sql<{ id: string; hidden_at: Date | null; author_user_id: string | null }[]>`
      SELECT id, hidden_at, author_user_id FROM gym_post_comments WHERE id = ANY(${[mine, underMine, theirs, myReply, asStaff]})`;
    expect(left.map((r) => r.id).sort()).toEqual([theirs, asStaff].sort());
    expect(left.find((r) => r.id === theirs)?.hidden_at).toBeNull();
  });

  it("a comment others are still waiting on stays hidden when one of its reporters is purged", { timeout: 60_000 }, async () => {
    const u = await makeUser(uniqEmail("dpdp-comments-hide"), 20);
    const other = await makeUser(uniqEmail("dpdp-comments-hide-other"), 1);
    const rows = await sql<{ id: string }[]>`
      INSERT INTO gym_post_comments (gym_id, post_id, author_user_id, by_member, comment_key, body, hidden_at)
      VALUES (${postGymId}, ${postId}, ${postOwnerId}, false, gen_random_uuid(), 'words', now()) RETURNING id`;
    const id = rows[0]?.id ?? "";
    await sql`INSERT INTO gym_post_comment_reports (gym_id, comment_id, user_id, reason) VALUES (${postGymId}, ${id}, ${u.userId}, 'spam'), (${postGymId}, ${id}, ${other.userId}, 'spam')`;
    await purgeDueUsers({ sql, log: testLogger(), photos: noPhotos }, {});
    const left = await sql<{ hidden_at: Date | null }[]>`SELECT hidden_at FROM gym_post_comments WHERE id = ${id}`;
    expect(left[0]?.hidden_at).not.toBeNull();
  });

  /** Which of these keys are still written down as files to remove. */
  const listed = async (keys: string[]): Promise<string[]> =>
    (await sql<{ storage_key: string }[]>`SELECT storage_key FROM photo_files_to_remove WHERE storage_key = ANY(${keys}) ORDER BY storage_key`).map((r) => r.storage_key);

  it("a restored person's photo files are never listed to remove", { timeout: 60_000 }, async () => {
    // Deleted fifteen days ago and restored since: the purge skips them, and their photos stay.
    const u = await makeUser(uniqEmail("dpdp-posts-restored"), 20);
    const rows = await sql<{ id: string }[]>`
      INSERT INTO gym_posts (gym_id, author_user_id, post_key, body, by_member)
      VALUES (${postGymId}, ${u.userId}, gen_random_uuid(), 'a member fixture post', true) RETURNING id`;
    const key = `gym-post/${postGymId}/${randomUUID()}.jpg`;
    await sql`
      INSERT INTO gym_post_photos (gym_id, post_id, storage_key, content_type, byte_size, width, height, position)
      VALUES (${postGymId}, ${rows[0]?.id ?? ""}, ${key}, 'image/jpeg', 10, 1, 1, 0)`;
    const removed: string[] = [];
    await purgeDueUsers(
      {
        sql,
        log: testLogger(),
        photos: { ...noPhotos, remove: (k) => Promise.resolve(removed.push(k) > 0) },
        // Restored between the scan and their turn.
        purgeOne: async (tx, userId, cutoff) => {
          if (userId === u.userId) await tx`UPDATE users SET status = 'active', deleted_at = NULL WHERE id = ${userId}`;
          return await purgeUser(tx, userId, cutoff);
        },
      },
      {},
    );
    expect(removed).not.toContain(key);
    expect(await listed([key])).toEqual([]);
    expect((await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM gym_post_photos WHERE storage_key = ${key}`)[0]?.n).toBe(1);
    await sql`DELETE FROM gym_posts WHERE id = ${rows[0]?.id ?? ""}`;
  });

  it("on the real disk: removes the file from the store the api wrote it to, and says so when its store holds no such file", { timeout: 60_000 }, async () => {
    // The worker builds a store of its own. One rooted where the api's photos are not
    // finds nothing to remove; that must read as a file LEFT, never as a clean purge.
    const apiFolder = await mkdtemp(join(tmpdir(), "aihg-purge-api-"));
    const otherFolder = await mkdtemp(join(tmpdir(), "aihg-purge-other-"));
    const apiStore = createDiskPhotoStore(apiFolder);
    try {
      const seed = async (label: string): Promise<{ userId: string; key: string }> => {
        const u = await makeUser(uniqEmail(label), 20);
        // The one file here is their post's.
        await sql`DELETE FROM user_pictures WHERE user_id = ${u.userId}`;
        const rows = await sql<{ id: string }[]>`
          INSERT INTO gym_posts (gym_id, author_user_id, post_key, body, by_member)
          VALUES (${postGymId}, ${u.userId}, gen_random_uuid(), 'a member fixture post', true) RETURNING id`;
        const key = `gym-post/${postGymId}/${randomUUID()}.jpg`;
        await sql`
          INSERT INTO gym_post_photos (gym_id, post_id, storage_key, content_type, byte_size, width, height, position)
          VALUES (${postGymId}, ${rows[0]?.id ?? ""}, ${key}, 'image/jpeg', 10, 1, 1, 0)`;
        await apiStore.put(key, new Uint8Array([1, 2, 3]));
        return { userId: u.userId, key };
      };

      const wrong = await seed("dpdp-photo-wrong");
      const wrongLog = testLogger();
      await purgeDueUsers({ sql, log: wrongLog, photos: createDiskPhotoStore(otherFolder) }, {});
      expect(await apiStore.get(wrong.key)).not.toBeNull();
      expect(wrongLog.lines.filter((l) => l.obj["event"] === "dpdp.purge.photo_files_left").map((l) => [l.level, l.obj["userId"], l.obj["count"]])).toEqual([
        ["error", wrong.userId, 1],
      ]);
      // The person's rows are gone and the file is not: its key is still written down, the
      // run says it fell short, and a later run with the api's own store removes the file.
      expect(await listed([wrong.key])).toEqual([wrong.key]);
      await sql`UPDATE photo_files_to_remove SET created_at = now() - interval '2 hours' WHERE storage_key = ${wrong.key}`;
      const again = await purgeDueUsers({ sql, log: testLogger(), photos: createDiskPhotoStore(otherFolder) }, {});
      expect(again.photoFilesLeft).toBeGreaterThanOrEqual(1);
      expect(purgeShortfall(again)).toBe(true);
      expect(await listed([wrong.key])).toEqual([wrong.key]);
      await purgeDueUsers({ sql, log: testLogger(), photos: apiStore }, {});
      expect(await apiStore.get(wrong.key)).toBeNull();
      expect(await listed([wrong.key])).toEqual([]);

      const right = await seed("dpdp-photo-right");
      const rightLog = testLogger();
      await purgeDueUsers({ sql, log: rightLog, photos: apiStore }, {});
      expect(await apiStore.get(right.key)).toBeNull();
      expect(await listed([right.key])).toEqual([]);
      expect(anyEvent(rightLog, "dpdp.purge.photo_files_left")).toBe(false);
    } finally {
      await rm(apiFolder, { recursive: true, force: true });
      await rm(otherFolder, { recursive: true, force: true });
    }
  });

  it("says so when a purged person's photo files could not be removed", { timeout: 60_000 }, async () => {
    const u = await makeUser(uniqEmail("dpdp-posts-left"), 20);
    const rows = await sql<{ id: string }[]>`
      INSERT INTO gym_posts (gym_id, author_user_id, post_key, body, by_member)
      VALUES (${postGymId}, ${u.userId}, gen_random_uuid(), 'a member fixture post', true) RETURNING id`;
    const key = `gym-post/${postGymId}/${randomUUID()}.jpg`;
    await sql`
      INSERT INTO gym_post_photos (gym_id, post_id, storage_key, content_type, byte_size, width, height, position)
      VALUES (${postGymId}, ${rows[0]?.id ?? ""}, ${key}, 'image/jpeg', 10, 1, 1, 0)`;
    const log = testLogger();
    const result = await purgeDueUsers({ sql, log, photos: { ...noPhotos, remove: () => Promise.reject(new Error("disk full")) } }, {});
    // The person is purged all the same: the rows are gone, so nothing can show the file.
    expect(result.errors).toBe(0);
    expect((await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM gym_posts WHERE author_user_id = ${u.userId}`)[0]?.n).toBe(0);
    expect(anyEvent(log, "dpdp.purge.photo_files_left")).toBe(true);
    // The file's key is kept for the next run, and this run is not a clean one.
    expect(await listed([key])).toEqual([key]);
    expect(result.photoFilesLeft).toBeGreaterThanOrEqual(1);
    expect(purgeShortfall(result)).toBe(true);
    await sql`DELETE FROM photo_files_to_remove WHERE storage_key = ${key} OR storage_key LIKE ${`person-picture/${u.userId}/%`}`;
  });

  it("one failing user does not stop the others", { timeout: 60_000 }, async () => {
    const bad = await makeUser(uniqEmail("dpdp-bad"), 20);
    const good = await makeUser(uniqEmail("dpdp-good"), 20);
    const res = await purgeDueUsers(
      {
        sql,
        log: testLogger(),
        photos: noPhotos,
        // Test-only seam (the buildApp overrides precedent): the loop's error
        // isolation is the behaviour under test, and no FK in the schema can
        // block a delete (verified), so a real failure has to be injected.
        purgeOne: async (tx, userId, cutoff) => {
          if (userId === bad.userId) throw new Error("injected failure");
          return await purgeUser(tx, userId, cutoff);
        },
      },
      {},
    );
    expect(res.errors).toBeGreaterThanOrEqual(1);
    expect((await directCounts(good.userId))["streaks"]).toBe(0);
    expect((await directCounts(bad.userId))["streaks"]).toBe(1);
  });

  /** THE PERMANENT GUARD FOR A CLASS THAT HAS NOW HAPPENED TWICE (:5348 rule
   *  5). `gym_join_applications` joined the SPEC-GAP list a card late in
   *  2026-08-19, `gym_attendance` a card late in 2026-09-02, and both were
   *  found by a person reading `tables.ts` — the second one by a reviewer
   *  rather than by the card that created the table. The enumeration method
   *  IS the failure mode: it only runs when somebody remembers to run it.
   *
   *  So the database is asked instead, and the question is deliberately the
   *  weakest one that still bites: not "is this table purged" — that is the
   *  ruling nobody has made yet — but **"has anybody LOOKED at it"**. A new
   *  table carrying a user id is red on the day it is created, and the fix is
   *  one line on whichever list its author decides it belongs to.
   *
   *  **WHAT IT CANNOT SEE, so no future round reads it as a completeness
   *  proof** (:27659): it walks FOREIGN KEYS, so it is blind to exactly what
   *  `tables.ts`'s own hand scan was blind to — `subscriptions.owner_id` is
   *  polymorphic and carries none — and blind to identity stored inside jsonb.
   *  It narrows the gap; it does not close it. */
  it("every table with a foreign key to users is on one of the privacy lists", async () => {
    const linked = await sql<{ tbl: string; col: string }[]>`
      SELECT c.conrelid::regclass::text AS tbl, a.attname AS col
      FROM pg_constraint c
      JOIN unnest(c.conkey) WITH ORDINALITY AS k(attnum, ord) ON true
      JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = k.attnum
      WHERE c.contype = 'f' AND c.confrelid = 'users'::regclass
      ORDER BY 1, 2`;

    // POSITIVE CONTROL FIRST: an empty or broken scan would satisfy the real
    // assertion below with nothing to say (:7104's PG1). A floor rather than a
    // count, because this number only ever grows and an equality here would be
    // the brittle assertion this test exists to replace.
    expect(linked.length).toBeGreaterThan(20);
    expect(linked.map((r) => r.tbl)).toContain("workouts");

    const accounted = new Set<string>([...PII_TABLES, ...USER_LINKED_NOT_PURGED_TABLES, ...ADDRESS_KEYED_PURGE_TABLES]);
    const unaccounted = [...new Set(linked.map((r) => r.tbl))]
      .filter((t) => !accounted.has(t))
      .sort();
    expect(unaccounted).toEqual([]);
  });

  /** THE OTHER DIRECTION, and it is the one that rots quietly: a list of names
   *  nothing checks can outlive the tables it names, and a renamed table would
   *  leave the check above passing while the entry protects nothing. */
  it("no name on the not-purged list has gone stale", async () => {
    const rows = await sql<{ tbl: string }[]>`
      SELECT c.relname AS tbl
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relkind = 'r'`;
    const real = new Set(rows.map((r) => r.tbl));
    expect(USER_LINKED_NOT_PURGED_TABLES.filter((t) => !real.has(t))).toEqual([]);
  });
});

// UNGATED — no SQL, so CI runs it, and that is the entire point.
//
// Nothing tested either entrypoint's shortfall decision: neither src/worker.ts
// nor tools/dpdp-purge.ts is imported by any test (measured: a grep for both
// paths across apps/api/test returned nothing). Each spelled the condition out
// for itself, so deleting `|| result.consentProofExpiryFailed` from BOTH left
// the whole suite green — and a run whose six-year retention delete failed
// would then have been acked COMPLETED: no failed set, no DLQ tail, no Sentry,
// exit 0 for the cron. The condition now lives once, in `purgeShortfall`, and
// these two tests are what stand behind it.
describe("purge shortfall (no database)", () => {
  const certified: PurgeResult = {
    scanned: 3,
    purged: 3,
    skipped: 0,
    errors: 0,
    schemaDriftSnapshots: 0,
    consentProofExpired: 2,
    waiverSignaturesExpired: 1,
    cardAgreementsExpired: 0,
    websiteReportsExpired: 0,
    codeNotesEmptied: 0,
    blockedSignInsExpired: 0,
    consentProofExpiryFailed: false,
    photoFilesLeft: 0,
    dryRun: false,
  };

  it("a fully certified run is not a shortfall", () => {
    expect(purgeShortfall(certified)).toBe(false);
    // ...and neither is a run that simply had nothing to do.
    expect(purgeShortfall({ ...certified, scanned: 0, purged: 0, consentProofExpired: 0 })).toBe(
      false,
    );
    // A skipped user is a concurrent runner or a restored account — not a failure.
    expect(purgeShortfall({ ...certified, purged: 2, skipped: 1 })).toBe(false);
  });

  it("EVERY way a run can fall short is one, taken alone", () => {
    // Alone, so dropping any single term from the condition turns this red —
    // which is exactly what an inline copy in two files could hide.
    expect(purgeShortfall({ ...certified, errors: 1 })).toBe(true);
    expect(purgeShortfall({ ...certified, schemaDriftSnapshots: 1 })).toBe(true);
    expect(purgeShortfall({ ...certified, consentProofExpiryFailed: true })).toBe(true);
    expect(purgeShortfall({ ...certified, photoFilesLeft: 1 })).toBe(true);
  });

  // The other half: the function can be right and still not be CALLED. Both
  // entrypoints are scripts (a BullMQ worker, a CLI that calls process.exit),
  // so neither can be imported into a test — the source is what is assertable,
  // the idiom orgs.cheers/orgs.nudges already use for repo.ts.
  it("both entrypoints ask this function, and neither keeps its own copy", () => {
    for (const path of ["../src/worker.ts", "../tools/dpdp-purge.ts"]) {
      const src = readFileSync(new URL(path, import.meta.url), "utf8");
      expect({ path, calls: src.includes("purgeShortfall(result)") }).toEqual({
        path,
        calls: true,
      });
      // The inline condition each used to carry. Re-introducing it is how the
      // two would silently disagree again.
      expect({ path, inlineCopy: src.includes("result.errors > 0") }).toEqual({
        path,
        inlineCopy: false,
      });
    }
  });
});

// A SIGNED WAIVER, REMOVED SIX YEARS AFTER ITS PERSON IS GONE (ROADMAP Stage 2 item 3e-iii;
// needs migration 0108). In this file, not its own, because the expiry is one statement over
// every gym: another file's purge run at the same moment would remove these fixtures under
// the assertions. The first test is the worst thing the job could do to a real person
// (CLAUDE.md §2.1): remove a gym's proof too early — while the person still has an account,
// while their record is still on the gym's list, or before the six years are up.
const DOMAIN = "wret-t.example.com";
/** A fixture person's store id: made from their own, so the clean-up finds the deletion kept for it. */
function storeIdFor(userId: string): string {
  return `5708e000${userId.slice(8)}`;
}

const daysAgo = (n: number): Date => new Date(Date.now() - n * DAY_MS);

const quiet = { info: () => undefined, warn: () => undefined, error: () => undefined };

d("a signed waiver removed six years after its person is gone (real Postgres)", () => {
  const sql = postgres(url ?? "", { prepare: false, max: 4 });
  const gymIds: string[] = [];
  /** Everybody this group made, found by id once the removal has taken their address (21e-ii's re-check, L3). */
  const people: string[] = [];
  let made = 0;

  const mine = () => sql`SELECT id FROM gyms WHERE owner_user_id IN (SELECT id FROM users WHERE email LIKE ${`%@${DOMAIN}`})`;
  const cleanup = async () => {
    await sql`DELETE FROM webhook_events WHERE provider = 'revenuecat' AND event_id = ANY(${people.map((id) => `forget:${id}`)})`;
    await sql`DELETE FROM gym_waiver_desk_signatures WHERE gym_id IN (${mine()})`;
    await sql`DELETE FROM gym_waiver_signatures WHERE gym_id IN (${mine()})`;
    await sql`DELETE FROM gym_waivers WHERE gym_id IN (${mine()})`;
    await sql`DELETE FROM gym_member_list_entries WHERE gym_id IN (${mine()})`;
    await sql`DELETE FROM gym_member_lists WHERE gym_id IN (${mine()})`;
    await sql`DELETE FROM gyms WHERE id IN (${mine()})`;
    await sql`DELETE FROM audit_log WHERE target_id IN (SELECT id::text FROM users WHERE email LIKE ${`%@${DOMAIN}`})`;
    await sql`DELETE FROM users WHERE email LIKE ${`%@${DOMAIN}`}`;
  };

  beforeAll(cleanup, 60_000);
  afterAll(async () => {
    await cleanup();
    await sql.end();
  }, 60_000);

  /** An account; `deletedDaysAgo` null is a live one. */
  async function person(deletedDaysAgo: number | null, status?: "active"): Promise<string> {
    const deletedAt = deletedDaysAgo === null ? null : daysAgo(deletedDaysAgo);
    const rows = await sql<{ id: string }[]>`
      INSERT INTO users (email, display_name, status, deleted_at)
      VALUES (${`p${String(made++)}-${randomUUID()}@${DOMAIN}`}, 'Waiver Person', ${status ?? (deletedAt === null ? "active" : "deleted")}, ${deletedAt})
      RETURNING id`;
    const id = rows[0]?.id;
    if (id === undefined) throw new Error("no user");
    people.push(id);
    return id;
  }

  async function gymWithWaiver(): Promise<{ gymId: string; waiverId: string }> {
    const owner = await person(null);
    const gym = await sql<{ id: string }[]>`
      INSERT INTO gyms (slug, name, owner_user_id) VALUES (${`wret-${randomUUID()}`}, 'Waiver Retention Gym', ${owner}) RETURNING id`;
    const gymId = gym[0]?.id ?? "";
    gymIds.push(gymId);
    const waiver = await sql<{ id: string }[]>`
      INSERT INTO gym_waivers (gym_id, version, body) VALUES (${gymId}, 1, 'I take part at my own risk.') RETURNING id`;
    return { gymId, waiverId: waiver[0]?.id ?? "" };
  }

  async function record(gymId: string): Promise<string> {
    const rows = await sql<{ id: string }[]>`
      INSERT INTO gym_member_list_entries (gym_id, full_name, email, identity_key, source)
      VALUES (${gymId}, 'Desk Person', ${`r${String(made++)}-${randomUUID()}@${DOMAIN}`}, encode(sha256(${randomUUID()}::bytea), 'hex'), 'typed')
      RETURNING id`;
    return rows[0]?.id ?? "";
  }

  async function appSignature(gymId: string, waiverId: string, userId: string): Promise<string> {
    const rows = await sql<{ id: string }[]>`
      INSERT INTO gym_waiver_signatures (gym_id, waiver_id, user_id, signed_name, signed_at)
      VALUES (${gymId}, ${waiverId}, ${userId}, 'Waiver Person', ${daysAgo(CONSENT_PROOF_RETENTION_DAYS + 400)})
      RETURNING id`;
    return rows[0]?.id ?? "";
  }

  /** A desk signature; `recordDeletedDaysAgo` null is one whose record is still on the list. */
  async function deskSignature(gymId: string, waiverId: string, recordDeletedDaysAgo: number | null): Promise<string> {
    const entryId = recordDeletedDaysAgo === null ? await record(gymId) : null;
    const rows = await sql<{ id: string }[]>`
      INSERT INTO gym_waiver_desk_signatures (gym_id, waiver_id, entry_id, signer, signed_name, signed_at, record_deleted_at)
      VALUES (${gymId}, ${waiverId}, ${entryId}, 'person', 'Desk Person', ${daysAgo(CONSENT_PROOF_RETENTION_DAYS + 400)},
              ${recordDeletedDaysAgo === null ? null : daysAgo(recordDeletedDaysAgo)})
      RETURNING id`;
    return rows[0]?.id ?? "";
  }

  const appLeft = async (ids: string[]): Promise<string[]> =>
    (await sql<{ id: string }[]>`SELECT id FROM gym_waiver_signatures WHERE id = ANY(${ids})`).map((r) => r.id);
  const deskLeft = async (ids: string[]): Promise<string[]> =>
    (await sql<{ id: string }[]>`SELECT id FROM gym_waiver_desk_signatures WHERE id = ANY(${ids})`).map((r) => r.id);
  const cutoffAt = (now: Date): Date => new Date(now.getTime() - CONSENT_PROOF_RETENTION_DAYS * DAY_MS);

  it("WORST THING: keeps every signature whose person is still here or whose six years are not up", { timeout: 60_000 }, async () => {
    const { gymId, waiverId } = await gymWithWaiver();
    // Kept: all of these, signed more than six years ago.
    const live = await appSignature(gymId, waiverId, await person(null));
    const nearly = await appSignature(gymId, waiverId, await person(CONSENT_PROOF_RETENTION_DAYS - 5));
    // Back to active with an old deleted_at never cleared: a person with an account.
    const restored = await appSignature(gymId, waiverId, await person(CONSENT_PROOF_RETENTION_DAYS + 30, "active"));
    const onTheList = await deskSignature(gymId, waiverId, null);
    const deskNearly = await deskSignature(gymId, waiverId, CONSENT_PROOF_RETENTION_DAYS - 5);
    // A signature can never lose its record with no day kept (it would be kept for ever):
    // letting go without the day, or deleting the record without letting go, is refused.
    const noDay = await deskSignature(gymId, waiverId, null);
    await expect(sql`UPDATE gym_waiver_desk_signatures SET entry_id = NULL WHERE id = ${noDay}`).rejects.toThrow(/deleted_day_check/);
    await expect(
      sql.begin((tx) => tx`DELETE FROM gym_member_list_entries WHERE id = (SELECT entry_id FROM gym_waiver_desk_signatures WHERE id = ${noDay})`),
    ).rejects.toThrow(/gym_waiver_desk_signatures_entry_fk/);
    // Removed: past six years.
    const gone = await appSignature(gymId, waiverId, await person(CONSENT_PROOF_RETENTION_DAYS + 1));
    const deskGone = await deskSignature(gymId, waiverId, CONSENT_PROOF_RETENTION_DAYS + 1);

    const removed = await deleteExpiredWaiverSignatures(sql, cutoffAt(new Date()));

    expect(removed).toBeGreaterThanOrEqual(2);
    expect((await appLeft([live, nearly, restored, gone])).sort()).toEqual([live, nearly, restored].sort());
    expect((await deskLeft([onTheList, deskNearly, noDay, deskGone])).sort()).toEqual([onTheList, deskNearly, noDay].sort());

    // Six days later the nearly-due two go; the live, restored and listed never do.
    await deleteExpiredWaiverSignatures(sql, cutoffAt(new Date(Date.now() + 6 * DAY_MS)));
    expect((await appLeft([live, nearly, restored])).sort()).toEqual([live, restored].sort());
    expect((await deskLeft([onTheList, deskNearly, noDay])).sort()).toEqual([onTheList, noDay].sort());
  });

  it("a record deleted for good keeps its desk signature with the day it was deleted", { timeout: 60_000 }, async () => {
    const { gymId, waiverId } = await gymWithWaiver();
    const kept = await deskSignature(gymId, waiverId, null);
    const deleted = await deskSignature(gymId, waiverId, null);
    const at = new Date("2027-03-04T05:06:07.000Z");
    const deletedEntry = (await sql<{ entry_id: string }[]>`SELECT entry_id FROM gym_waiver_desk_signatures WHERE id = ${deleted}`)[0]?.entry_id ?? "";

    await sql.begin((tx) => deleteEntry(tx, gymId, deletedEntry, at));

    const rows = await sql<{ id: string; entry_id: string | null; record_deleted_at: Date | null }[]>`
      SELECT id, entry_id, record_deleted_at FROM gym_waiver_desk_signatures WHERE id IN (${kept}, ${deleted})`;
    const byId = new Map(rows.map((r) => [r.id, r]));
    expect(byId.get(kept)?.entry_id).not.toBeNull();
    expect(byId.get(kept)?.record_deleted_at).toBeNull();
    expect(byId.get(deleted)?.entry_id).toBeNull();
    // The run's own clock, never the database's.
    expect(byId.get(deleted)?.record_deleted_at).toEqual(at);
  });

  it("a gym's whole list deleted with the gym keeps each desk signature with that day", { timeout: 60_000 }, async () => {
    const { gymId, waiverId } = await gymWithWaiver();
    const other = await gymWithWaiver();
    const a = await deskSignature(gymId, waiverId, null);
    const b = await deskSignature(gymId, waiverId, null);
    const elsewhere = await deskSignature(other.gymId, other.waiverId, null);

    const at = new Date("2027-03-04T05:06:07.000Z");
    await sql.begin((tx) => deleteListForGym(tx, gymId, at));

    const rows = await sql<{ id: string; gone: boolean; dated: boolean }[]>`
      SELECT id, entry_id IS NULL AS gone, record_deleted_at IS NOT DISTINCT FROM ${at} AS dated
      FROM gym_waiver_desk_signatures WHERE id IN (${a}, ${b}, ${elsewhere}) ORDER BY id`;
    expect(rows.map((r) => ({ id: r.id, gone: r.gone, dated: r.dated }))).toEqual(
      [
        { id: a, gone: true, dated: true },
        { id: b, gone: true, dated: true },
        { id: elsewhere, gone: false, dated: false },
      ].sort((x, y) => (x.id < y.id ? -1 : 1)),
    );
  });

  it("the nightly purge runs it: counted, nothing on a dry run, and a failure is a shortfall", { timeout: 60_000 }, async () => {
    const { gymId, waiverId } = await gymWithWaiver();
    const app = await appSignature(gymId, waiverId, await person(CONSENT_PROOF_RETENTION_DAYS + 1));
    const desk = await deskSignature(gymId, waiverId, CONSENT_PROOF_RETENTION_DAYS + 1);

    const dry = await purgeDueUsers({ sql, log: quiet, photos: noPhotos }, { dryRun: true });
    expect(dry.waiverSignaturesExpired).toBe(0);
    expect(await appLeft([app])).toEqual([app]);
    expect(await deskLeft([desk])).toEqual([desk]);

    // A client that throws for the waiver statement only: the run says it fell short and
    // nothing of the waivers is removed (one transaction), so the next run tries again.
    const failing = new Proxy(sql, {
      apply(_target, _thisArg, args: Parameters<typeof sql>) {
        if (args[0].join("").includes("DELETE FROM gym_waiver_desk_signatures")) throw new Error("injected failure: waiver expiry");
        return sql(...args);
      },
      get(target, prop, receiver) {
        const value: unknown = Reflect.get(target, prop, receiver);
        if (prop !== "begin") return value;
        return (fn: (tx: postgres.TransactionSql) => Promise<unknown>) =>
          sql.begin((tx) =>
            fn(
              new Proxy(tx, {
                apply(_t, _a, args: Parameters<typeof tx>) {
                  if (args[0].join("").includes("DELETE FROM gym_waiver_desk_signatures")) throw new Error("injected failure: waiver expiry");
                  return tx(...args);
                },
              }),
            ),
          );
      },
    });
    const failed = await purgeDueUsers({ sql: failing, log: quiet, photos: noPhotos }, {});
    expect(failed.consentProofExpiryFailed).toBe(true);
    expect(purgeShortfall(failed)).toBe(true);
    expect(await appLeft([app])).toEqual([app]);
    expect(await deskLeft([desk])).toEqual([desk]);

    const result = await purgeDueUsers({ sql, log: quiet, photos: noPhotos }, {});
    expect(result.consentProofExpiryFailed).toBe(false);
    expect(result.waiverSignaturesExpired).toBeGreaterThanOrEqual(2);
    expect(await appLeft([app])).toEqual([]);
    expect(await deskLeft([desk])).toEqual([]);
  });
});
