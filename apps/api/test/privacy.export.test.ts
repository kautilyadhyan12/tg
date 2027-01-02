// Part 4 §5.2 — the data-export right, against REAL Postgres (R9.2, no SQL
// mocks). DATABASE_URL-gated; needs migrations 0001-0007 + seed.ts.
//
// The weight of this suite is on what must NEVER appear in the file: another
// user's rows (the export is the mirror of the delete side's cross-tenant
// bug — three tables cannot be safely read by a user_id column) and any
// credential. "It returned my data" is the easy half.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import postgres from "postgres";
import { dpdpExportSchema } from "@app/shared";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { buildUserExport } from "../src/modules/privacy/export.js";
import { CONSENT_EXPORT_LIMIT, EXPORT_READERS } from "../src/modules/privacy/exportRepo.js";
import {
  CONSENT_PROOF_RETENTION_DAYS,
  CONSENT_PROOF_RETENTION_YEARS,
} from "../src/retention.js";
import { getTableColumns } from "drizzle-orm";
import { emailChanges } from "../src/db/schema/identity.js";
import { bodyMeasurements } from "../src/db/schema/trust.js";
import { workouts } from "../src/db/schema/training.js";
import {
  INTERNAL_COLUMNS_BY_TABLE,
  INTERNAL_COLUMNS_EVERYWHERE,
} from "../src/modules/privacy/export.js";
import {
  DIRECT_DELETE_TABLES,
  EXPORT_EXCLUDED_TABLES,
  EXPORTED_TABLES,
  PII_TABLES,
} from "../src/modules/privacy/tables.js";

const url = process.env["DATABASE_URL"];
const d = describe.skipIf(url === undefined || url === "");

d("DPDP data export (real Postgres)", () => {
  const sql = postgres(url ?? "", { max: 4 });
  let exerciseId = "";
  let challengeId = "";
  let postOwnerId = "";
  let postGymId = "";
  let postId = "";
  const madeUsers: string[] = [];

  beforeAll(async () => {
    const ex = await sql<{ id: string }[]>`SELECT id FROM exercises WHERE slug = 'squat' LIMIT 1`;
    const found = ex[0];
    if (found === undefined) throw new Error("seed.ts must run first (exercises)");
    exerciseId = found.id;
    const ch = await sql<{ id: string }[]>`
      INSERT INTO challenges (scope, template_code, starts_on, ends_on)
      VALUES ('global', 'dpdp_export_fixture', current_date, current_date + 7)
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
    if (madeUsers.length > 0) {
      // Children first — these tables' rows hang off parents we delete below.
      await sql`DELETE FROM workout_sets WHERE user_id = ANY(${madeUsers})`;
      await sql`DELETE FROM workouts WHERE user_id = ANY(${madeUsers})`;
      await sql`DELETE FROM meal_logs WHERE user_id = ANY(${madeUsers})`;
      // Drive the REAL list, never a copy of it (T3 F4). The literal that used
      // to sit here silently missed `user_xp` when that table was added, and
      // only the FK cascade from the `users` delete below covered it — i.e. it
      // worked by accident. This is the exact drift DIRECT_DELETE_TABLES exists
      // to kill, and privacy.purge.test.ts already loops it. Re-deleting the
      // four handled above is a harmless no-op.
      for (const t of DIRECT_DELETE_TABLES) {
        await sql`DELETE FROM ${sql(t)} WHERE user_id = ANY(${madeUsers})`;
      }
      await sql`DELETE FROM consent_log WHERE user_id = ANY(${madeUsers})`; // no cascade: kept as proof
      await sql`DELETE FROM users WHERE id = ANY(${madeUsers})`;
    }
    if (challengeId !== "") await sql`DELETE FROM challenges WHERE id = ${challengeId}`;
    if (postGymId !== "") await sql`DELETE FROM gyms WHERE id = ${postGymId}`;
    if (postOwnerId !== "") await sql`DELETE FROM users WHERE id = ${postOwnerId}`;
    await sql.end();
  });

  const uniq = () => `${String(Date.now())}-${Math.random().toString(36).slice(2, 8)}`;

  /** A user with one row in every exported table, so an assertion that a
   *  table came back EMPTY can never pass by accident. */
  async function makeUser(label: string): Promise<{ userId: string; name: string }> {
    const name = `Export Fixture ${label}`;
    const rows = await sql<{ id: string }[]>`
      INSERT INTO users (email, display_name, password_hash, hash_algo, date_of_birth)
      VALUES (${`dpdp-exp-${label}-${uniq()}@example.com`}, ${name},
              ${"$2a$10$fixtureHashNotARealPassword000000000000000000000000000"}, 'bcrypt', '1994-04-21')
      RETURNING id`;
    const userId = rows[0]?.id ?? "";
    madeUsers.push(userId);

    await sql`INSERT INTO auth_identities (user_id, provider, subject)
              VALUES (${userId}, 'google', ${"sub-" + userId})`;
    await sql`INSERT INTO user_fitness_profiles (user_id, gender, height_cm, preferred_workout_time)
              VALUES (${userId}, 'female', 165, 'morning')`;
    await sql`INSERT INTO user_health_screenings (user_id, has_condition, check_first)
              VALUES (${userId}, true, 'cleared')`;
    // The rings' own numbers (7a-iv-e): the person's own daily targets.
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
    await sql`
      INSERT INTO user_picture_reports (gym_id, person_user_id, picture_id, user_id, reason)
      VALUES (${postGymId}, ${postOwnerId}, (SELECT id FROM user_pictures WHERE user_id = ${postOwnerId}), ${userId}, 'spam')`;
    await sql`INSERT INTO user_picture_holds (gym_id, user_id) VALUES (${postGymId}, ${userId})`;
    const onComment = await sql<{ id: string }[]>`
      INSERT INTO gym_post_comments (gym_id, post_id, author_user_id, by_member, comment_key, body)
      VALUES (${postGymId}, ${postId}, ${postOwnerId}, false, gen_random_uuid(), 'fixture comment') RETURNING id`;
    await sql`INSERT INTO gym_post_comment_reactions (gym_id, comment_id, user_id, reaction) VALUES (${postGymId}, ${onComment[0]?.id ?? ""}, ${userId}, 'fire')`;
    await sql`INSERT INTO gym_post_comment_reports (gym_id, comment_id, user_id, reason) VALUES (${postGymId}, ${onComment[0]?.id ?? ""}, ${userId}, 'spam')`;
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
    // A post made as a MEMBER is the person's own and exported; one made as staff is the gym's.
    await sql`INSERT INTO gym_posts (gym_id, author_user_id, post_key, body, by_member) VALUES (${postGymId}, ${userId}, gen_random_uuid(), ${`member-post-${label}`}, true)`;
    await sql`INSERT INTO gym_posts (gym_id, author_user_id, post_key, body, by_member) VALUES (${postGymId}, ${userId}, gen_random_uuid(), ${`staff-post-${label}`}, false)`;
    await sql`INSERT INTO gym_post_comments (gym_id, post_id, author_user_id, by_member, comment_key, body) VALUES (${postGymId}, ${postId}, ${userId}, true, gen_random_uuid(), ${`member-comment-${label}`})`;
    await sql`INSERT INTO gym_post_comments (gym_id, post_id, author_user_id, by_member, comment_key, body) VALUES (${postGymId}, ${postId}, ${userId}, false, gen_random_uuid(), ${`staff-comment-${label}`})`;
    await sql`INSERT INTO consent_log (user_id, purpose, wording_version, wording, app_version)
              VALUES (${userId}, 'health_step', 'v1', ${`wording-${label}`}, 'test')`;
    const wId = randomUUID();
    await sql`INSERT INTO workouts (id, user_id, started_at, platform, engine_version, quality_flags)
              VALUES (${wId}, ${userId}, now(), 'web', '1.0.0', ${sql.array(["anticheat-marker"])})`;
    await sql`INSERT INTO workout_sets
              (workout_id, user_id, exercise_id, started_at, set_index, duration_ms,
               engine_version, definition_version)
              VALUES (${wId}, ${userId}, ${exerciseId}, now(), 0, 60000, '1.0.0', 1)`;
    await sql`INSERT INTO workout_templates (user_id, name, items)
              VALUES (${userId}, ${`Template ${label}`}, ${sql.json([])})`;
    // A saved workout with one set, and a deleted one's id (61c).
    const savedId = randomUUID();
    await sql`INSERT INTO saved_workouts (id, user_id, name, edited_at) VALUES (${savedId}, ${userId}, ${`Saved ${label}`}, now())`;
    await sql`INSERT INTO saved_workout_sets (saved_workout_id, exercise_place, set_place, exercise_id, measured_in, target)
              VALUES (${savedId}, 0, 0, ${exerciseId}, 'reps', 12)`;
    await sql`INSERT INTO saved_workout_removed_ids (id, user_id) VALUES (gen_random_uuid(), ${userId})`;
    // An exercise's own numbers (63g).
    await sql`INSERT INTO own_exercise_sets (user_id, exercise_id, measured_in, sets, edited_at)
              VALUES (${userId}, ${exerciseId}, 'reps', ${sql.json([{ target: 8, weightGrams: 20000, restSeconds: 90 }])}, now())`;
    // legacy_mongo_id is set on a NON-users table on purpose: the strip must
    // apply everywhere, which is the contradiction T3 F5 found.
    await sql`INSERT INTO body_measurements (user_id, measured_at, weight_kg, legacy_mongo_id)
              VALUES (${userId}, now(), 71.50, ${`legacy-${label}-${uniq()}`})`;
    const meal = await sql<{ id: string }[]>`
      INSERT INTO meal_logs (user_id, taken_at, items, kcal_point, kcal_low, kcal_high,
                             portion_source, nutrition_sources, calc_version)
      VALUES (${userId}, now(), ${sql.json([])}, 300, 250, 350, 'default',
              ${sql.array(["curated"])}, 1)
      RETURNING id`;
    await sql`INSERT INTO meal_log_corrections (meal_log_id, field, original, corrected)
              VALUES (${meal[0]?.id ?? ""}, ${`grams-${label}`}, ${sql.json({ g: 100 })}, ${sql.json({ g: 120 })})`;
    await sql`INSERT INTO meal_removed_ids (id, user_id) VALUES (gen_random_uuid(), ${userId})`;
    // Blocked once and let back in (14e): the note is Kd's own.
    await sql`INSERT INTO person_blocks (user_id, reason, note, blocked_at, ended_at) VALUES (${userId}, 'spam', 'a note of Kd''s', now() - interval '2 days', now())`;
    await sql`INSERT INTO email_changes (id, user_id, old_email, new_email, token_hash, expires_at) VALUES (gen_random_uuid(), ${userId}, ${`old-export-${userId}@example.com`}, ${`new-export-${userId}@example.com`}, md5(random()::text), now() + interval '14 days')`;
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
    await sql`INSERT INTO metered_uses (user_id, feature) VALUES (${userId}, 'meal_scan')`;
    await sql`INSERT INTO store_people (user_id) VALUES (${userId})`;
    // KWAZO Pro they paid for themselves (21e-i): theirs, in their file (21e-v).
    await sql`INSERT INTO subscriptions (owner_type, owner_id, plan_id, status, provider, provider_ref, store, current_period_end)
              SELECT 'user', ${userId}, id, 'active', 'revenuecat', ${`export-${userId}`}, 'play_store', '2027-01-25T10:00:00Z' FROM plans WHERE code = 'pro_us_m'`;
    // An extra photo scan bought in the app and used (0280, 21i-i): beside its scan's row, gone with the account.
    await sql`INSERT INTO scan_pack_uses (metered_use_id, user_id) SELECT id, user_id FROM metered_uses WHERE user_id = ${userId}`;
    await sql`INSERT INTO member_label_foods (id, user_id, name, unit, kcal, protein_g, carbs_g, fat_g) VALUES (${randomUUID()}, ${userId}, ${`Label ${label}`}, 'g', 100, 1, 1, 1)`;
    await sql`INSERT INTO user_dishware (user_id, label, container_class, volume_ml)
              VALUES (${userId}, ${`Katori ${label}`}, 'katori', 175)`;
    // runs.id and workouts.id are client-generated (no DB default) — the only
    // two such tables in the export list.
    await sql`INSERT INTO runs (id, user_id, started_at, duration_s, distance_m)
              VALUES (${randomUUID()}, ${userId}, now(), 1800, 5000)`;
    await sql`INSERT INTO saved_routes (user_id, name, polyline, distance_m)
              VALUES (${userId}, ${`Route ${label}`}, ${`polyline-${label}`}, 5000)`;
    await sql`INSERT INTO run_schedules (user_id, rule) VALUES (${userId}, ${sql.json({})})`;
    await sql`INSERT INTO user_achievements (user_id, code) VALUES (${userId}, 'first_workout')`;
    await sql`INSERT INTO streaks (user_id, current, longest) VALUES (${userId}, 3, 5)`;
    await sql`INSERT INTO user_xp (user_id, total_xp) VALUES (${userId}, 456)`;
    await sql`INSERT INTO challenge_participants (challenge_id, user_id)
              VALUES (${challengeId}, ${userId})`;
    await sql`INSERT INTO push_tokens (user_id, token, platform, family_id)
              VALUES (${userId}, ${"tok-" + userId}, 'android', gen_random_uuid())`;
    return { userId, name };
  }

  it("exports every listed table, and the envelope parses", { timeout: 60_000 }, async () => {
    const u = await makeUser("all");
    const out = await buildUserExport({ sql }, u.userId);

    // The contract, not a hand-rolled shape check.
    expect(() => dpdpExportSchema.parse(out)).not.toThrow();
    // Every exported table present AND non-empty — the fixture seeded each.
    for (const t of EXPORTED_TABLES) {
      expect({ t, n: out.data[t]?.length ?? -1 }).toEqual({ t, n: 1 });
    }
    expect(out.user["display_name"]).toBe(u.name);
    // Each time they were blocked, with the reason they were told; Kd's own note about it is his (14e).
    expect(out.data["person_blocks"]).toEqual([expect.objectContaining({ reason: "spam" })]);
    expect(JSON.stringify(out.data["person_blocks"])).not.toContain("note");
    // The date of birth given on Before you start (14e-i) is the person's own, and comes with the rest.
    expect(out.user["date_of_birth"]).toBe("1994-04-21");
    // The notification switches they set in Settings (19d).
    expect(out.user).toMatchObject({ push_gym_messages: true, push_places: true, push_comments: true });
    // The plan they pay for: which, from which store, until when, and whether it renews; no id of the store's.
    expect(out.data["subscriptions"]).toEqual([
      expect.objectContaining({ plan: "pro_us_m", interval: "month", store: "play_store", status: "active", ends_without_renewing: false }),
    ]);
    expect(JSON.stringify(out.data["subscriptions"])).not.toContain("export-");
    // The consent log rides beside the PII tables (kept after a purge, still
    // the person's own record) — present, and carrying the words verbatim.
    expect(out.data["consent_log"]).toHaveLength(1);
    expect(out.data["consent_log"]?.[0]).toMatchObject({ purpose: "health_step", wording: "wording-all" });
    // Their own posts as a member, and not the gym's post they wrote as staff.
    expect(out.data["gym_posts"]?.map((row) => [row["body"], row["photos"]])).toEqual([["member-post-all", 0]]);
    expect(Object.keys(out.data["gym_posts"]?.[0] ?? {}).sort()).toEqual(["body", "created_at", "gym_id", "id", "photos", "photos_asked_at", "removed_at"]);
    // Their own comments as a member, not one they wrote as staff, and nobody else's id.
    expect(out.data["gym_post_comments"]?.map((row) => row["body"])).toEqual(["member-comment-all"]);
    expect(Object.keys(out.data["gym_post_comments"]?.[0] ?? {}).sort()).toEqual(["body", "created_at", "gym_id", "id", "parent_id", "post_id", "removed_at"]);
    // Who they blocked: their own block alone (never somebody's block OF them), and without
    // the other person's id.
    expect(out.data["gym_post_blocks"]?.map((row) => row["user_id"])).toEqual([u.userId]);
    expect(Object.keys(out.data["gym_post_blocks"]?.[0] ?? {}).sort()).toEqual(["created_at", "gym_id", "id", "user_id"]);
    // Nothing was cut, and the envelope says so out loud rather than by an
    // absent key (the same reason every table keeps an empty array).
    expect(out.truncated).toEqual({});

    // T3 round 2, F6: the `now` seam's doc claimed "so exportedAt is
    // assertable" while no caller or test ever passed one — a claim with
    // nothing behind it. It is asserted now, so the sentence is true.
    const fixed = new Date("2026-07-23T09:15:00.000Z");
    const stamped = await buildUserExport({ sql, now: () => fixed }, u.userId);
    expect(stamped.exportedAt).toBe("2026-07-23T09:15:00.000Z");
  });

  // The consent read is the ONE capped read in the export, so it is the one
  // that can hand a person less than they have. Before this test the cap was
  // silent: deleting `LIMIT ${CONSENT_EXPORT_LIMIT}` left the whole suite green
  // (measured at the 3b re-check), because no fixture ever had two consent
  // rows. Three things are asserted — the file stops at the cap, it says how
  // many rows exist, and WHICH rows survived — so neither the ceiling, the
  // count nor the ordering can be dropped.
  it("caps the consent log, SAYS the file is short, and keeps the NEWEST taps", { timeout: 90_000 }, async () => {
    const u = await makeUser("capped");
    // makeUser seeded one, and it must be the NEWEST row of the set. Add
    // exactly the ceiling below it, so one row cannot fit and the cap has to
    // choose an end to drop.
    //
    // STAMPED FROM THE FIXTURE'S OWN ROW, not from `now()`. `now()` is the
    // statement's transaction time, and makeUser runs ~20 inserts before this
    // one: on a loaded database that took over a second, which put `now() - 1s`
    // AFTER the fixture's row and made "the newest" ambiguous. Green scoped,
    // red in the full suite — the fixture must not depend on how fast the
    // database is.
    await sql`
      INSERT INTO consent_log (user_id, purpose, wording_version, wording, app_version, recorded_at)
      SELECT ${u.userId}, 'plan_screen', 'v1', 'older-' || g::text, 'test',
             (SELECT c.recorded_at FROM consent_log c WHERE c.user_id = ${u.userId})
               - (g * interval '1 second')
      FROM generate_series(1, ${CONSENT_EXPORT_LIMIT}) AS g`;

    const out = await buildUserExport({ sql }, u.userId);
    expect(() => dpdpExportSchema.parse(out)).not.toThrow();
    expect(out.data["consent_log"]).toHaveLength(CONSENT_EXPORT_LIMIT);
    expect(out.truncated["consent_log"]).toEqual({
      returned: CONSENT_EXPORT_LIMIT,
      total: CONSENT_EXPORT_LIMIT + 1,
    });

    // WHICH thousand came back. The counts above pass whichever end is cut, and
    // the envelope never says which — so the export must keep the person's most
    // recent taps (the wording they agreed to last), the same end the list route
    // shows. Ordered oldest-first, this suite stayed green while silently
    // dropping makeUser's own row, the newest one of all.
    const wordings = (out.data["consent_log"] ?? []).map((r) => r["wording"]);
    expect(wordings[0]).toBe("wording-capped"); // the newest, first in the file
    expect(wordings).toContain("older-1"); // the second-newest survives
    expect(wordings).not.toContain(`older-${String(CONSENT_EXPORT_LIMIT)}`); // the oldest is the one cut
    // ...and the row carries EXACTLY the six columns the read enumerates: not
    // `total`, the carrier the count now rides in, and not a seventh column
    // added to the SELECT and forgotten by the filter that drops it.
    expect(Object.keys((out.data["consent_log"] ?? [])[0] ?? {}).sort()).toEqual([
      "app_version",
      "id",
      "purpose",
      "recorded_at",
      "wording",
      "wording_version",
    ]);
  });

  it("NEVER includes credentials or excluded tables", { timeout: 60_000 }, async () => {
    const u = await makeUser("creds");
    const out = await buildUserExport({ sql }, u.userId);
    const serialized = JSON.stringify(out);

    // The absolute rule: no password material anywhere in the file.
    expect(Object.keys(out.user)).not.toContain("password_hash");
    expect(Object.keys(out.user)).not.toContain("hash_algo");
    expect(serialized).not.toContain("$2a$"); // the fixture's bcrypt prefix
    expect(serialized).not.toContain("fixtureHashNotARealPassword");
    // legacy_mongo_id is an internal id, deliberately omitted.
    expect(Object.keys(out.user)).not.toContain("legacy_mongo_id");
    // Excluded tables never appear as keys, and their values never leak.
    for (const t of Object.keys(EXPORT_EXCLUDED_TABLES)) {
      expect(Object.keys(out.data)).not.toContain(t);
    }
    expect(serialized).not.toContain(`tok-${u.userId}`); // the push token

    // INTERNAL COLUMNS, stripped from every table (T3 F5/F6/F7). Mutation
    // testing proved the assertions above could NOT see these: removing the
    // strip left this test green, the same blindness the review caught in the
    // rate-limit test. Each value below is seeded by the fixture, so a green
    // here means the strip ran — not that the column was never there.
    expect(serialized).not.toContain("legacy-"); // legacy_mongo_id, ALL tables
    expect(serialized).not.toContain("anticheat-marker"); // workouts.quality_flags
    // ...and the user's own words are UNTOUCHED by the strip.
    expect(serialized).toContain("Katori creds");
  });

  it("contains NO row belonging to another user", { timeout: 60_000 }, async () => {
    // The tenancy proof (R3.2/R9.2). It matters most for the three tables the
    // delete side proved cannot be read by a user_id column.
    const mine = await makeUser("mine");
    const theirs = await makeUser("theirs");

    // THE POISON ROW — without it this test cannot catch the bug it is named
    // for. Both users' rows are otherwise well-formed, so reading
    // workout_sets by its denormalised user_id would return exactly the right
    // rows and the test would pass with the defect live. This is a set that
    // BELONGS to `theirs` (it is in their workout) but carries `mine`'s id in
    // the denormalised column — the shape the Day-14 card's F6 proved real.
    // Ownership-true reading must leave it out of my export.
    const theirWorkout = await sql<{ id: string }[]>`
      SELECT id FROM workouts WHERE user_id = ${theirs.userId} LIMIT 1`;
    await sql`INSERT INTO workout_sets
              (workout_id, user_id, exercise_id, started_at, set_index, duration_ms,
               engine_version, definition_version)
              VALUES (${theirWorkout[0]?.id ?? ""}, ${mine.userId}, ${exerciseId}, now(),
                      99, 12345, 'poison-marker', 1)`;

    const out = await buildUserExport({ sql }, mine.userId);
    const serialized = JSON.stringify(out);

    // The poison row is theirs, and must not appear in my export.
    expect(serialized).not.toContain("poison-marker");

    // Nothing of theirs, by identity or by any seeded value.
    expect(serialized).not.toContain(theirs.userId);
    expect(serialized).not.toContain("theirs");
    // And every table returned exactly the one row that is mine.
    for (const t of EXPORTED_TABLES) {
      expect({ t, n: out.data[t]?.length ?? -1 }).toEqual({ t, n: 1 });
    }
  });

  it("a user with no data gets every key, empty — never a missing key", {
    timeout: 60_000,
  }, async () => {
    const rows = await sql<{ id: string }[]>`
      INSERT INTO users (email, display_name) VALUES (${`dpdp-exp-empty-${uniq()}@example.com`}, 'Empty')
      RETURNING id`;
    const userId = rows[0]?.id ?? "";
    madeUsers.push(userId);

    const out = await buildUserExport({ sql }, userId);
    for (const t of EXPORTED_TABLES) {
      // Present and empty — "no data" must be distinguishable from "not exported".
      expect({ t, rows: out.data[t] }).toEqual({ t, rows: [] });
    }
  });

});

// ── the route (fastify.inject): authn, the download header, the rate cap ────
d("GET /v1/users/me/export (route)", () => {
  const PASSWORD = "a-Perfectly-fine-pw-1"; // dummy fixture, gitleaks:allow
  const sql = postgres(url ?? "", { prepare: false, max: 5 });
  let app: Awaited<ReturnType<typeof buildApp>> | undefined;
  let ipCounter = 0;
  const nextIp = () => `10.7.${String(Math.floor(ipCounter / 250))}.${String((ipCounter++ % 250) + 1)}`;

  const api = () => {
    if (app === undefined) throw new Error("beforeAll did not build the app");
    return app;
  };
  const inject = (o: { method: "GET" | "POST"; url: string; body?: unknown; cookies?: Record<string, string> }) =>
    api().inject({
      method: o.method,
      url: o.url,
      remoteAddress: nextIp(),
      headers: o.body !== undefined ? { "content-type": "application/json" } : {},
      cookies: o.cookies ?? {},
      ...(o.body !== undefined ? { payload: JSON.stringify(o.body) } : {}),
    });

  beforeAll(async () => {
    await sql`DELETE FROM users WHERE email LIKE 'dpdp-exproute-%@example.com'`;
    app = await buildApp(
      loadConfig({
        NODE_ENV: "test",
        DATABASE_URL: url ?? "",
        WEB_ORIGIN: "http://localhost:5173",
        JWT_SECRET: "export-test-secret-0123456789abcdef-32", // dummy test value, gitleaks:allow
        LOG_LEVEL: "error",
      }),
    );
  }, 60_000);

  afterAll(async () => {
    if (app !== undefined) await app.close();
    await sql`DELETE FROM users WHERE email LIKE 'dpdp-exproute-%@example.com'`;
    await sql.end({ timeout: 5 });
  });

  const signIn = async (email: string) => {
    const reg = await inject({
      method: "POST",
      url: "/v1/auth/register",
      body: { email, password: PASSWORD, displayName: "Export Route" },
    });
    expect(reg.statusCode).toBe(201);
    const login = await inject({ method: "POST", url: "/v1/auth/login", body: { email, password: PASSWORD } });
    expect(login.statusCode).toBe(200);
    return Object.fromEntries(login.cookies.map((c) => [c.name, c.value]));
  };

  it("401s without a session", { timeout: 30_000 }, async () => {
    const res = await inject({ method: "GET", url: "/v1/users/me/export" });
    expect(res.statusCode).toBe(401);
  });

  it("returns the envelope as a download", { timeout: 60_000 }, async () => {
    const cookies = await signIn(`dpdp-exproute-ok-${String(Date.now())}@example.com`);
    const res = await inject({ method: "GET", url: "/v1/users/me/export", cookies });
    expect(res.statusCode).toBe(200);
    expect(res.headers["content-disposition"]).toMatch(/^attachment; filename="aihomegym-export-\d{4}-\d{2}-\d{2}\.json"$/);
    // Parsed through the REAL contract, over the real HTTP path.
    const parsed = dpdpExportSchema.safeParse(JSON.parse(res.body));
    expect(parsed.success).toBe(true);
    expect(res.body).not.toContain("password_hash");
  });

  // T3 F2 — the case the first version of this suite was DELIBERATELY blind
  // to. It gave every request a fresh IP "so the per-USER dimension is being
  // proven", which meant nothing exercised two members behind one address —
  // and the shipped limiter counted an IP bucket, so user B's FIRST EVER
  // export returned 429 because user A had spent three. A gym on one
  // connection is the literal pilot deployment (P6). Same failure the tenancy
  // test nearly had: a test that cannot see the bug it is named for.
  it("one member's exports do NOT lock out another on the same IP", {
    timeout: 90_000,
  }, async () => {
    const sharedIp = "203.0.113.77";
    const injectFrom = (cookies: Record<string, string>) =>
      api().inject({ method: "GET", url: "/v1/users/me/export", remoteAddress: sharedIp, cookies });

    const a = await signIn(`dpdp-exproute-nat-a-${String(Date.now())}@example.com`);
    const b = await signIn(`dpdp-exproute-nat-b-${String(Date.now())}@example.com`);

    // A spends their whole allowance from the shared address.
    for (let i = 0; i < 3; i++) expect((await injectFrom(a)).statusCode).toBe(200);
    // B has exported nothing. They must still be served.
    expect((await injectFrom(b)).statusCode).toBe(200);
  });

  it("caps exports per user (Kd-ruled 3/hour)", { timeout: 90_000 }, async () => {
    const cookies = await signIn(`dpdp-exproute-cap-${String(Date.now())}@example.com`);
    const codes: number[] = [];
    for (let i = 0; i < 4; i++) {
      // Each from a DIFFERENT IP, so it is the per-USER dimension being
      // proven, not the per-IP one.
      const res = await inject({ method: "GET", url: "/v1/users/me/export", cookies });
      codes.push(res.statusCode);
    }
    expect(codes.slice(0, 3)).toEqual([200, 200, 200]);
    expect(codes[3]).toBe(429);
  });
});

// T3 round 2, F2 — LIFTED OUT of the DATABASE_URL-gated describe above.
// This guard touches no SQL: it compares the export list against the delete
// list. Gated, it ran NOWHERE, because CI's test job supplies no
// DATABASE_URL — and it is the guard standing between a list that drifted
// and a broken DPDP export. Ungated, it runs on every merge TODAY.
describe("DPDP export list (no database)", () => {
  // R3-F1. Round 1 typed EXPORT_READERS' key; round 2 typed this map's key;
  // round 3 found the VALUES still bare strings — the same defect one level
  // down, inside its own fix, three times. A column name cannot be typed, so
  // it is asserted against the REAL drizzle schema. Probed by the reviewer:
  // "cost_micro" -> "cost_micros" passed tsc AND passed everything CI runs,
  // while shipping our per-request cost in every user's download. This runs
  // WITHOUT a database, so unlike the rest of the suite CI executes it.
  it("every stripped column actually exists on its table", () => {
    const columnsOf = (t: Parameters<typeof getTableColumns>[0]): string[] =>
      Object.values(getTableColumns(t)).map((c) => c.name);
    const byTable: Record<string, string[]> = {
      workouts: columnsOf(workouts),
      // carries legacy_mongo_id, so the everywhere-list has a real table to
      // be checked against (the guard caught its absence immediately).
      body_measurements: columnsOf(bodyMeasurements),
      email_changes: columnsOf(emailChanges),
    };
    for (const [table, cols] of Object.entries(INTERNAL_COLUMNS_BY_TABLE)) {
      const real = byTable[table] ?? [];
      expect({ table, known: real.length > 0 }).toEqual({ table, known: true });
      for (const col of cols) {
        // A name that is not a real column strips nothing and ships the data.
        expect({ table, col, exists: real.includes(col) }).toEqual({
          table,
          col,
          exists: true,
        });
      }
    }
    // The everywhere-list must be real on at least one table, or it is a typo.
    for (const col of INTERNAL_COLUMNS_EVERYWHERE) {
      const anywhere = Object.values(byTable).some((cols) => cols.includes(col));
      expect({ col, exists: anywhere }).toEqual({ col, exists: true });
    }
  });

  it("the export list and the delete list cannot drift apart", () => {
    // The structural guard (the Day-14 card's lesson): a table added to the
    // §5.2 delete list must be either exported or explicitly excluded, so
    // adding one forces a decision about BOTH rights.
    // Widened deliberately: the compiler already proves an excluded table
    // cannot be in EXPORTED_TABLES (it narrows the type), which is a guarantee
    // worth having — but this guard has to run at RUNTIME over the whole list.
    const exported: readonly string[] = EXPORTED_TABLES;
    for (const t of PII_TABLES) {
      const decided = exported.includes(t) || t in EXPORT_EXCLUDED_TABLES;
      expect({ t, decided }).toEqual({ t, decided: true });
    }
    // "Every exported table has a reader" is now enforced by the COMPILER
    // (EXPORT_READERS is keyed by ExportedTable — T3 F3), so the old runtime
    // `!== undefined` check is provably dead and lint rejects it. What is
    // still worth asserting at runtime is that the two sets are the same
    // SIZE, which catches a reader map that drifted in either direction.
    expect(Object.keys(EXPORT_READERS).length).toBe(EXPORTED_TABLES.length);
    expect(EXPORTED_TABLES.length + Object.keys(EXPORT_EXCLUDED_TABLES).length).toBe(
      PII_TABLES.length,
    );
  });
});

// Ungated for the same reason as the block above: no SQL, and CI runs it.
describe("consent-proof retention window (no database)", () => {
  // The window is a legal promise — "six years from the deletion date" — kept
  // as a whole number of DAYS, and the rounding may only ever err long. The
  // plain `6 * 365` this shipped with erred SHORT by two days for a 2026
  // deletion (2190 against 2192), which no route test, type or migration could
  // see: the constant is only ever compared with itself. Real dates instead.
  it("is never shorter than six calendar years, wherever the leap days fall", () => {
    const spanDays = (isoDay: string): number => {
      const from = new Date(`${isoDay}T00:00:00.000Z`);
      const to = new Date(from);
      to.setUTCFullYear(to.getUTCFullYear() + CONSENT_PROOF_RETENTION_YEARS);
      return Math.round((to.getTime() - from.getTime()) / 86_400_000);
    };
    // Six-year spans hold one or two 29 Februaries: 2191 or 2192 days.
    const spans = ["2025-01-01", "2026-03-01", "2026-09-09", "2027-07-15", "2030-11-30"].map(spanDays);
    const longest = Math.max(...spans);
    expect(longest).toBe(2192); // the fixture itself must cover the long case
    expect(CONSENT_PROOF_RETENTION_DAYS).toBeGreaterThanOrEqual(longest);
    // ...and not generously long either: at most a day past the promise.
    expect(CONSENT_PROOF_RETENTION_DAYS - longest).toBeLessThanOrEqual(1);
  });
});
