// Part 4 §3.1 — Identity & auth. Mirrors the DDL 1:1.
import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  index,
  inet,
  integer,
  numeric,
  pgTable,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { citext, createdAt } from "./common.js";

export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    email: citext("email").unique(), // null allowed: OAuth-only accounts
    // One person for trial counting across spellings (0127; `trialPersonKey` in shared).
    trialPersonKey: text("trial_person_key").generatedAlwaysAs(sql`trial_person_key(email::text)`),
    passwordHash: text("password_hash"),
    hashAlgo: text("hash_algo"),
    displayName: text("display_name").notNull(), // leaderboard identity; profanity-filtered at write
    leaderboardOptOut: boolean("leaderboard_opt_out").notNull().default(false), // Part 3 §4.4
    // When the person chose Show me; an under-18 stays off every board until then (§15.5).
    leaderboardShownAt: timestamp("leaderboard_shown_at", { withTimezone: true }),
    // 0208: the phone notifications the person lets the app send (Stage 5 19d); each on by default.
    pushGymMessages: boolean("push_gym_messages").notNull().default(true),
    pushPlaces: boolean("push_places").notNull().default(true),
    pushComments: boolean("push_comments").notNull().default(true),
    // 0237: Payment received (20h); on by default.
    pushPayments: boolean("push_payments").notNull().default(true),
    // 0214: the streak reminder, badges and the Sunday summary (19e-ii); each on by default. When the newest
    // three notifications reached the phone, the day one of the three last went, the week summed up last.
    pushStreak: boolean("push_streak").notNull().default(true),
    pushBadges: boolean("push_badges").notNull().default(true),
    pushSummary: boolean("push_summary").notNull().default(true),
    recentPushes: timestamp("recent_pushes", { withTimezone: true }).array().notNull().default(sql`'{}'`),
    nudgeDay: date("nudge_day"),
    summaryWeek: date("summary_week"),
    locale: text("locale").notNull().default("en"),
    units: text("units").notNull().default("metric"),
    timezone: text("timezone"), // recaps only; quotas stay UTC (v1)
    // 0266 (14e-i): given once on Before you start, never changed in the app; the age is worked out from it.
    dateOfBirth: date("date_of_birth"),
    // 0309 (41n): AI Photo Analysis: the person agrees, now, to this use of their photos by OpenAI. `consent_log` keeps each change.
    aiFoodPhotosAllowed: boolean("ai_food_photos_allowed").notNull().default(false),
    aiCommunityPhotosAllowed: boolean("ai_community_photos_allowed").notNull().default(false),
    // Body weight is NOT here: it lives only in body_measurements (RULINGS
    // 2026-09-10; the cache column was dropped by migration 0027).
    status: text("status").notNull().default("active"),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    // 0305 (14e): set while Kd has them blocked; the account stays 'active' (`personBlocks` holds why).
    blockedAt: timestamp("blocked_at", { withTimezone: true }),
    legacyMongoId: text("legacy_mongo_id").unique(), // migration traceability (§7); drop after 6 months
    lastActiveAt: timestamp("last_active_at", { withTimezone: true }),
    // When the app's starter goals were given; they are given once (0100).
    starterGoalsAt: timestamp("starter_goals_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    check("users_hash_algo_check", sql`${t.hashAlgo} IN ('bcrypt','argon2id')`),
    check("users_status_check", sql`${t.status} IN ('active','deleted')`),
    check("users_recent_pushes_check", sql`cardinality(${t.recentPushes}) <= 3`),
    check("users_date_of_birth_check", sql`${t.dateOfBirth} IS NULL OR ${t.dateOfBirth} >= DATE '1900-01-01'`),
    index("users_trial_person_key_idx").on(t.trialPersonKey).where(sql`${t.trialPersonKey} IS NOT NULL`),
    index("users_blocked_idx").on(t.trialPersonKey).where(sql`${t.blockedAt} IS NOT NULL`),
  ],
);

/** Each time Kd blocked this person (14e, 0305): the reason they are told, his own note, and when it ended. */
export const personBlocks = pgTable(
  "person_blocks",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    reason: text("reason").notNull(),
    note: text("note").notNull().default(""),
    blockedAt: timestamp("blocked_at", { withTimezone: true }).notNull(),
    endedAt: timestamp("ended_at", { withTimezone: true }),
    /** When the email with the reason went; null: it did not, and Kd can send it again. */
    toldAt: timestamp("told_at", { withTimezone: true }),
  },
  (t) => [
    check("person_blocks_reason_check", sql`${t.reason} IN ('abuse','nudity','spam','illegal','terms')`),
    check("person_blocks_note_check", sql`char_length(${t.note}) <= 300`),
    check("person_blocks_ended_check", sql`${t.endedAt} IS NULL OR ${t.endedAt} >= ${t.blockedAt}`),
    uniqueIndex("person_blocks_live_uq").on(t.userId).where(sql`${t.endedAt} IS NULL`),
    index("person_blocks_user_idx").on(t.userId, t.blockedAt),
  ],
);

/** The sign-ins a blocked person's account has let go of (14e, 0305), by its deletion's purge or an Undo this change: the same
 *  address, Google account or Apple Account starts no new account until `expires_at`. A hash of each and why, and no name. */
export const blockedSignIns = pgTable(
  "blocked_sign_ins",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    /** The block they were kept for: lifted together. */
    blockId: uuid("block_id").notNull(),
    kind: text("kind").notNull(),
    keyHash: text("key_hash").notNull(),
    reason: text("reason").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  },
  (t) => [
    check("blocked_sign_ins_kind_check", sql`${t.kind} IN ('email','google','apple')`),
    check("blocked_sign_ins_reason_check", sql`${t.reason} IN ('abuse','nudity','spam','illegal','terms')`),
    unique("blocked_sign_ins_key_uq").on(t.kind, t.keyHash),
    index("blocked_sign_ins_block_idx").on(t.blockId),
    index("blocked_sign_ins_expires_idx").on(t.expiresAt),
  ],
);

export const authIdentities = pgTable(
  "auth_identities", // Google, and Apple since 41k-i (0283)
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    provider: text("provider").notNull(),
    subject: text("subject").notNull(),
    createdAt: createdAt(),
    /** Apple's refresh token for this sign-in, locked (auth/appleTokenBox.ts): what tells Apple to forget KWAZO when
     *  the account is deleted (0283). Apple's links alone; never exported, never logged. */
    sealedRefreshToken: text("sealed_refresh_token"),
    /** 0299: when the sign-in that token came from was made, so a late one never replaces a newer one's. */
    tokenAt: timestamp("token_at", { withTimezone: true }),
  },
  (t) => [
    unique("auth_identities_provider_subject_uq").on(t.provider, t.subject),
    check("auth_identities_sealed_token_check", sql`${t.provider} = 'apple' OR ${t.sealedRefreshToken} IS NULL`),
  ],
);

/** Sign-ins an outside company is still to be told to forget (0283; Apple's rule for Sign in with Apple): written in the
 *  same step that lets a link go (the account deleted, the link dropped) and sent by the worker until Apple says so. Only
 *  the locked token is kept, with no account and no person: nothing here says whose it was. */
export const signInRevokes = pgTable(
  "sign_in_revokes",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    provider: text("provider").notNull(),
    sealedToken: text("sealed_token").notNull(),
    tries: integer("tries").notNull().default(0),
    notBefore: timestamp("not_before", { withTimezone: true }).notNull().defaultNow(),
    createdAt: createdAt(),
  },
  (t) => [
    check("sign_in_revokes_provider_check", sql`${t.provider} IN ('apple')`),
    check("sign_in_revokes_tries_check", sql`${t.tries} >= 0`),
    index("sign_in_revokes_due_idx").on(t.notBefore),
  ],
);

// P2.1 GAP-3 (DECISIONS 2026-07-11): storage for hashed one-time tokens
// (email verification, password reset — R3.7: stored as SHA-256, raw token
// only ever in the email link). Part 4 §3.1 had no columns for these; the
// old Mongo User model did. Approved migration 0003.
export const oneTimeTokens = pgTable(
  "one_time_tokens",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    purpose: text("purpose").notNull(),
    tokenHash: text("token_hash").notNull().unique(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    check("one_time_tokens_purpose_check", sql`${t.purpose} IN ('verify_email','password_reset','restore_account')`),
    index("one_time_tokens_user_purpose_idx").on(t.userId, t.purpose),
  ],
);

// Sign-in by 6-digit email code (Kd 2026-09-07; migration 0023). Keyed on the
// ADDRESS, not a user: the account is created when the code is proved. The
// stored value is an HMAC under a server secret, never the code. Rows are
// pruned two days after creation on every send — see the migration.
export const signInCodes = pgTable(
  "sign_in_codes",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    email: citext("email").notNull(),
    purpose: text("purpose").notNull(),
    codeHash: text("code_hash").notNull(),
    attempts: integer("attempts").notNull().default(0),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
    createdAt: createdAt(),
    // A change-email code is the account's as well as the address's (0206); the others are the address's alone.
    userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
    // The sign-in that typed a confirm code (0265): only that sign-in is fresh with it.
    familyId: uuid("family_id"),
  },
  (t) => [
    check("sign_in_codes_purpose_check", sql`${t.purpose} IN ('sign_in','delete_account','delete_account_web','change_email','confirm','website_join')`),
    check("sign_in_codes_user_check", sql`(${t.purpose} IN ('change_email','delete_account','confirm')) = (${t.userId} IS NOT NULL)`),
    check("sign_in_codes_family_check", sql`${t.familyId} IS NULL OR (${t.purpose} = 'confirm' AND ${t.usedAt} IS NOT NULL)`),
    index("sign_in_codes_confirmed_idx").on(t.userId, t.usedAt).where(sql`${t.familyId} IS NOT NULL`),
    check("sign_in_codes_attempts_check", sql`${t.attempts} >= 0`),
    index("sign_in_codes_email_purpose_created_idx").on(t.email, t.purpose, t.createdAt.desc()),
    index("sign_in_codes_created_idx").on(t.createdAt),
  ],
);

/** Each Change email (19c), kept for the 14 days its Undo link works (item 19's two extra passes,
 *  migration 0218): the note to the old address and its tries, and the link's SHA-256 (the token is
 *  worked out again from the id and the server's secret, never stored). */
export const emailChanges = pgTable(
  "email_changes",
  {
    id: uuid("id").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    oldEmail: citext("old_email").notNull(),
    newEmail: citext("new_email").notNull(),
    tokenHash: text("token_hash").notNull().unique(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    undoneAt: timestamp("undone_at", { withTimezone: true }),
    /** Ended by a later undo of the same account. */
    endedAt: timestamp("ended_at", { withTimezone: true }),
    noteTries: smallint("note_tries").notNull().default(0),
    /** Null once the note is sent, or given up on. */
    noteNextTryAt: timestamp("note_next_try_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    check("email_changes_note_tries_check", sql`${t.noteTries} >= 0`),
    index("email_changes_user_idx").on(t.userId),
    index("email_changes_old_email_idx").on(t.oldEmail),
    index("email_changes_note_next_try_idx").on(t.noteNextTryAt).where(sql`${t.noteNextTryAt} IS NOT NULL`),
    index("email_changes_expires_idx").on(t.expiresAt),
  ],
);

export const refreshTokens = pgTable(
  "refresh_tokens", // rotation + reuse detection (v1 §6.1)
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    familyId: uuid("family_id").notNull(), // a login session; reuse of a revoked member kills the family
    tokenHash: text("token_hash").notNull().unique(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    replacedBy: uuid("replaced_by"),
    ip: inet("ip"),
    userAgent: text("user_agent"),
    createdAt: createdAt(),
    // 0105 (spec Part 3 §10.5): where the sign-in was made, and why it was ended.
    client: text("client").notNull().default("web"),
    revokedReason: text("revoked_reason"),
    // 0264 (Kd, 2026-12-04): a browser sign-in made on a shared computer, and when it was last used; the server
    // refuses it once nobody has used it for SHARED_COMPUTER_RULES.idleMinutes.
    sharedComputer: boolean("shared_computer").notNull().default(false),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
  },
  (t) => [
    index("refresh_tokens_user_family_idx").on(t.userId, t.familyId),
    check("refresh_tokens_client_check", sql`${t.client} IN ('web','phone')`),
    check(
      "refresh_tokens_shared_check",
      sql`NOT ${t.sharedComputer} OR (${t.client} = 'web' AND ${t.lastUsedAt} IS NOT NULL)`,
    ),
    check(
      "refresh_tokens_revoked_reason_check",
      sql`${t.revokedReason} IS NULL OR (${t.revokedAt} IS NOT NULL AND ${t.revokedReason} IN ('signed_in_elsewhere','blocked'))`,
    ),
  ],
);

// onboarding-storage card (DECISIONS 2026-07-15): the onboarding/fitness
// profile. v1 §6.1:442 assigns "onboarding data" to the `users` module but
// Part 4 defines NO storage for it, so the P2.7 migration DROPped these Mongo
// fields (tools/migrate-mongo/INVENTORY.md:45) and Part 2B §4.1:358's scorer
// (goal 40 · difficulty 20 · equipment 20 · duration 10) has nothing to read.
// This table is that storage. Kd-approved shape; every value set is PORTED
// verbatim from the salvage source (backend-auth/src/models/User.js:44-98) —
// none re-derived (R0.2).
//
// 1:1 with users (user_id is the PK, not a surrogate id). ON DELETE CASCADE is
// FLAGGED per Part 4 §1's deletion policy: a fitness profile is meaningless
// without its user. NOTE it is defense-in-depth ONLY, never the DPDP mechanism:
// §5.2 ANONYMIZES the users row to a tombstone rather than deleting it, so this
// cascade never fires on account deletion. This table MUST be added to the
// §5.2 Day-14 explicit DELETE list and to the JSON-export list — both owned by
// the queued Day-14/export worker card (DECISIONS 2026-07-11). It holds
// gender and height (the age is the date of birth's since 0266), which are health data, sensitive under DPDP. It no longer
// holds free-text medical notes: `medical_conditions` was dropped with
// everything typed in it by migration 0029 (RULINGS 2026-09-09 — the app asks
// ONE yes-or-no health question and stores nothing else, `user_health_screenings`).
//
// Units are normalized to metric at the boundary (the INVENTORY.md:45 XFORM
// convention); users.units drives display. Body weight is NOT here: it lives
// only in body_measurements (RULINGS 2026-09-10).
export const userFitnessProfiles = pgTable(
  "user_fitness_profiles",
  {
    userId: uuid("user_id")
      .primaryKey()
      .references(() => users.id, { onDelete: "cascade" }),
    gender: text("gender"),
    heightCm: numeric("height_cm", { precision: 5, scale: 2 }),
    targetWeightKg: numeric("target_weight_kg", { precision: 5, scale: 2 }),
    fitnessLevel: text("fitness_level"), // NULL until answered — unanswered is not 'beginner' (Kd-approved)
    fitnessGoals: text("fitness_goals").array(), // screen 1's "also work on"; value set CHECKed since 0028
    exerciseFrequency: integer("exercise_frequency"), // days per week
    availableEquipment: text("available_equipment").array(), // value set CHECKed since 0028, "none" alone; things only since 0168; more of them since 0269
    trainingPlaces: text("training_places").array(), // where the person trains (0168; Kd 2026-10-27)
    sessionDurationMin: integer("session_duration_min"), // minutes
    preferredWorkoutTime: text("preferred_workout_time"),
    onboardingCompleted: boolean("onboarding_completed").notNull().default(false),
    // Onboarding v2 (migrations 0026 and 0028; ROADMAP 4a). Screen 1's ONE
    // weight choice, stored as the direction the plan maths works in (lose ·
    // maintain · gain) and never derived from another goal (RULINGS
    // 2026-09-10); `fitnessGoals` above is the "also work on" list beside it.
    // Settings asks the same two questions and writes the same two columns.
    // Training days and session minutes are NOT duplicated here: they are
    // `exerciseFrequency` and `sessionDurationMin`.
    weightGoal: text("weight_goal"),
    pace: text("pace"),
    dayActivity: text("day_activity"),
    // Screen 5's two checks; NULL when skipped ("I'll rate myself"). Never an
    // input to the calorie plan — the plan builder (6a) reads them.
    pushUpsMax: smallint("push_ups_max"),
    plankHoldSeconds: smallint("plank_hold_seconds"),
    // Screen 9's two answers (migration 0030; ROADMAP 4b-ii). What a person
    // eats and how many sittings it is split across. The diet is read by the
    // meal ideas after a workout; both will be read by the meal suggestions
    // (7a), and neither by the calorie maths. No cuisine column: Kd ruled
    // cuisine out entirely (RULINGS 2026-09-12).
    diet: text("diet"),
    mealsPerDay: smallint("meals_per_day"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    createdAt: createdAt(),
  },
  (t) => [
    // Part 4 §1: enums are text + CHECK, never PG enums. NULL passes each CHECK
    // (IN yields NULL, not false) — deliberate: the wizard may be partial.
    check("user_fitness_profiles_gender_check", sql`${t.gender} IN ('male','female','other','prefer_not_to_say')`),
    check("user_fitness_profiles_fitness_level_check", sql`${t.fitnessLevel} IN ('beginner','intermediate','advanced')`),
    check(
      "user_fitness_profiles_preferred_workout_time_check",
      sql`${t.preferredWorkoutTime} IN ('morning','afternoon','evening')`,
    ),
    check("user_fitness_profiles_weight_goal_check", sql`${t.weightGoal} IN ('lose','maintain','gain')`),
    check(
      "user_fitness_profiles_fitness_goals_check",
      sql`${t.fitnessGoals} <@ ARRAY['muscle_gain','strength','general_fitness','endurance','flexibility','posture','balance','stress_relief','stay_healthy']::text[]`,
    ),
    check(
      "user_fitness_profiles_available_equipment_check",
      sql`${t.availableEquipment} <@ ARRAY['none','dumbbells','barbell','kettlebells','bench','pull_up_bar','resistance_bands','cable_machine','machine','smith_machine','jump_rope','mat','cardio_machines']::text[] AND NOT ('none' = ANY (${t.availableEquipment}) AND cardinality(${t.availableEquipment}) > 1)`,
    ),
    check(
      "user_fitness_profiles_training_places_check",
      sql`${t.trainingPlaces} <@ ARRAY['home','gym','yoga_studio','pilates_studio','crossfit_box','personal_trainer','outdoors']::text[]`,
    ),
    check("user_fitness_profiles_pace_check", sql`${t.pace} IN ('gentle','steady','brisk')`),
    check(
      "user_fitness_profiles_day_activity_check",
      sql`${t.dayActivity} IN ('sitting','on_feet','active','very_active')`,
    ),
    check("user_fitness_profiles_push_ups_max_check", sql`${t.pushUpsMax} >= 0 AND ${t.pushUpsMax} <= 500`),
    check(
      "user_fitness_profiles_plank_hold_seconds_check",
      sql`${t.plankHoldSeconds} >= 0 AND ${t.plankHoldSeconds} <= 3600`,
    ),
    check("user_fitness_profiles_diet_check", sql`${t.diet} IN ('vegetarian','vegetarian_eggs','non_vegetarian','vegan')`),
    check("user_fitness_profiles_meals_per_day_check", sql`${t.mealsPerDay} BETWEEN 2 AND 6`),
  ],
);

// Health screening (migration 0025; Kd 2026-09-07 / 2026-09-09). ONE general
// question, never a named condition: `has_condition` is the yes/no, and
// `check_first` the choice a yes opens. Safe mode and "no calorie cut" are
// derived in code (@app/shared `deriveHealthFlags`), never stored. Health data
// in the broad sense: on the Day-14 delete list and in the export.
export const userHealthScreenings = pgTable(
  "user_health_screenings",
  {
    userId: uuid("user_id")
      .primaryKey()
      .references(() => users.id, { onDelete: "cascade" }),
    hasCondition: boolean("has_condition").notNull(),
    checkFirst: text("check_first"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    createdAt: createdAt(),
  },
  (t) => [
    check("user_health_screenings_check_first_check", sql`${t.checkFirst} IN ('cleared','not_yet')`),
    check(
      "user_health_screenings_check_first_required",
      sql`(${t.hasCondition} AND ${t.checkFirst} IS NOT NULL) OR (NOT ${t.hasCondition} AND ${t.checkFirst} IS NULL)`,
    ),
  ],
);

// The rings' numbers (migration 0032; RULINGS 2026-09-17, ROADMAP 7a-iv-e).
// One row per person, written only once they touch the switch over the macro
// rings: `source` is the set they picked, and the four columns are the numbers
// they typed for themselves. Switching back to the app's plan keeps them, which
// is why the numbers are not cleared when `source` goes back to 'app'.
//
// THE NUMBERS ARE NOT THE RULE. The calorie floor and "no cut below what keeps
// your weight" are computed on every read against the person's own plan
// (nutrition/targets.ts, `ownTargetsHeld`) — the answers under them change, so
// a CHECK that froze today's rule into the table would be a second, staler
// answer. The CHECKs below are rails: the range a day of eating can occupy at
// all, and the four numbers standing or falling together.
export const userNutritionTargets = pgTable(
  "user_nutrition_targets",
  {
    userId: uuid("user_id")
      .primaryKey()
      .references(() => users.id, { onDelete: "cascade" }),
    source: text("source").notNull().default("app"),
    kcal: integer("kcal"),
    proteinG: integer("protein_g"),
    carbsG: integer("carbs_g"),
    fatG: integer("fat_g"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    createdAt: createdAt(),
  },
  (t) => [
    check("user_nutrition_targets_source_check", sql`${t.source} IN ('app','own')`),
    // All four or none: three numbers and a gap is no set of targets, and the
    // rings would have to invent the fourth.
    check(
      "user_nutrition_targets_numbers_together_check",
      sql`(${t.kcal} IS NULL AND ${t.proteinG} IS NULL AND ${t.carbsG} IS NULL AND ${t.fatG} IS NULL)
          OR (${t.kcal} IS NOT NULL AND ${t.proteinG} IS NOT NULL AND ${t.carbsG} IS NOT NULL AND ${t.fatG} IS NOT NULL)`,
    ),
    // 'own' is a choice of numbers, so it cannot be stored without them.
    check("user_nutrition_targets_own_needs_numbers_check", sql`${t.source} <> 'own' OR ${t.kcal} IS NOT NULL`),
    check("user_nutrition_targets_kcal_check", sql`${t.kcal} BETWEEN 0 AND 20000`),
    check(
      "user_nutrition_targets_macros_check",
      sql`${t.proteinG} BETWEEN 0 AND 2000 AND ${t.carbsG} BETWEEN 0 AND 2000 AND ${t.fatG} BETWEEN 0 AND 2000`,
    ),
  ],
);

// The consent log (migration 0025; RULINGS 2026-09-07): one append-only row per
// disclaimer tap, wording copied verbatim. Kept after a purge like audit_log
// (no name, address or health fact on the row); exported.
export const consentLog = pgTable(
  "consent_log",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    purpose: text("purpose").notNull(),
    wordingVersion: text("wording_version").notNull(),
    wording: text("wording").notNull(),
    appVersion: text("app_version").notNull(),
    recordedAt: timestamp("recorded_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("consent_log_purpose_check", sql`${t.purpose} IN ('sign_up','health_step','plan_screen','terms','privacy','parent','ai_food','ai_food_off','ai_community','ai_community_off')`),
    index("consent_log_user_recorded_idx").on(t.userId, t.recordedAt.desc()),
  ],
);
