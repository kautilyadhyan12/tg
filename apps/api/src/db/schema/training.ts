// Part 4 §3.5 — Workouts & sets (partition-ready per §0.1). Mirrors the DDL 1:1.
// BRIN indexes are added as raw SQL in the migration (drizzle-kit cannot emit USING brin).
import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  json,
  jsonb,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { createdAt } from "./common.js";
import { exercises } from "./catalog.js";
import { users } from "./identity.js";

export const workouts = pgTable(
  "workouts",
  {
    id: uuid("id").primaryKey(), // CLIENT-generated (v1 §5.3): the PK is the idempotency key
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull(),
    endedAt: timestamp("ended_at", { withTimezone: true }),
    platform: text("platform").notNull(),
    engineVersion: text("engine_version").notNull(),
    bundleVersion: integer("bundle_version"),
    setsCount: smallint("sets_count").notNull().default(0),
    totalReps: integer("total_reps").notNull().default(0),
    avgFormScore: smallint("avg_form_score"), // null until a scored set exists
    durationMs: integer("duration_ms"),
    kcalPoint: integer("kcal_point"),
    kcalCalcVersion: smallint("kcal_calc_version"), // computed server-side at sync (2B §2.2)
    qualityFlags: text("quality_flags").array().notNull().default(sql`'{}'`),
    // 0244 (job 61a, spec Part 2 §13.5): what a workout saved from the phone keeps. Empty on every
    // workout the old save route wrote.
    name: text("name"),
    timeZone: text("time_zone"),
    startedFrom: text("started_from"),
    effort: smallint("effort"),
    heartAvg: smallint("heart_avg"),
    heartMax: smallint("heart_max"),
    // 0246 (job 64a-iii): the body weight the calories were worked out at, in grams, as it stood when the
    // workout was saved; empty where the person had given none (70 kg was used), and on every older workout.
    kcalWeightGrams: integer("kcal_weight_grams"),
    createdAt: createdAt(),
  },
  (t) => [
    check("workouts_platform_check", sql`${t.platform} IN ('web','android','ios')`),
    check("workouts_name_check", sql`${t.name} IS NULL OR char_length(${t.name}) BETWEEN 1 AND 60`),
    check("workouts_started_from_check", sql`${t.startedFrom} IN ('saved','app_plan','gym_plan','none')`),
    check("workouts_effort_check", sql`${t.effort} BETWEEN 1 AND 5`),
    check("workouts_kcal_weight_check", sql`${t.kcalWeightGrams} IS NULL OR ${t.kcalWeightGrams} BETWEEN 1 AND 999990`),
    check(
      "workouts_heart_check",
      sql`(${t.heartAvg} IS NULL AND ${t.heartMax} IS NULL) OR (${t.heartAvg} BETWEEN 30 AND 240 AND ${t.heartMax} BETWEEN 30 AND 240 AND ${t.heartAvg} <= ${t.heartMax})`,
    ),
    index("workouts_user_started_idx").on(t.userId, t.startedAt.desc()), // history screens, member drawer
    index("workouts_created_idx").on(t.createdAt), // 0242: By day (14a-iii)
    index("workouts_user_created_idx").on(t.userId, t.createdAt), // 0242: a person's days
  ],
);

export const workoutSets = pgTable(
  "workout_sets",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    workoutId: uuid("workout_id")
      .notNull()
      .references(() => workouts.id, { onDelete: "cascade" }),
    userId: uuid("user_id").notNull(), // denormalized on purpose: per-user set queries skip the join
    exerciseId: uuid("exercise_id")
      .notNull()
      .references(() => exercises.id),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull(), // copied from parent: partition-ready + BRIN-scannable alone
    setIndex: smallint("set_index").notNull(),
    view: text("view"),
    // Part 4 §3.5 declares this column and never its vocabulary. Filled in here
    // for the log-only card (Kd-ruled 2026-08-01): 'engine' = the engine
    // analysed this set; 'log_only' = the user counted it themselves (Part 6
    // §3.6's degradation floor, whose own copy promises "your workout still
    // counts"). NULLABLE, and null means UNKNOWN — every row written before
    // this migration predates the distinction and must not be back-claimed as
    // either. v1 §14's "verified entries only" reads this column.
    mode: text("mode"),
    reps: smallint("reps").notNull().default(0),
    holdMs: integer("hold_ms"),
    durationMs: integer("duration_ms").notNull(),
    // How much of the set the camera could actually watch (Kd-ruled payload
    // addition, 2026-08-14; migration 0010). NULLABLE, and null means NOBODY
    // TOLD US — every row written before this migration, and every set from a
    // client that predates it, plus every hand-counted set, where the question
    // has no answer. Distinct from 0, which is a client saying it watched
    // nothing. Server-clamped to `duration_ms` on write, never CHECKed: a
    // constraint violation is a 500 and the client retries a 500 forever.
    watchedMs: integer("watched_ms"),
    avgFormScore: smallint("avg_form_score"),
    repScores: smallint("rep_scores").array(), // Part 2 §2.4 verbatim; no rep_events table (v1 §7.1)
    faultCounts: jsonb("fault_counts").notNull().default(sql`'{}'`),
    tempoMsAvg: integer("tempo_ms_avg"),
    romStats: jsonb("rom_stats"),
    calibration: jsonb("calibration"),
    // NULLABLE as of the log-only card: a set the engine never ran on has no
    // engine version and no definition version. Writing a sentinel (0, 'none')
    // would put a value that reads real into a column meaning "which engine
    // scored this" — the fabrication class this project keeps deleting. The
    // CHECK below is what keeps them mandatory for engine sets.
    engineVersion: text("engine_version"),
    definitionVersion: integer("definition_version"),
    // 0244 (job 61a): how the set was counted, its unit and target, the weight and the rest after it.
    // Done reps stay in `reps` and time done in `hold_ms`, so the old readers read a new set unchanged.
    counted: text("counted"),
    measuredIn: text("measured_in"),
    target: integer("target"),
    weightGrams: integer("weight_grams"),
    restSeconds: integer("rest_seconds"),
    // 0249 (job 64b-i): a set counted by the camera keeps the camera's own count beside the set's (in the set's own
    // unit, as `target`), and whether the person left it to count the rest themselves or the camera stopped.
    cameraDone: integer("camera_done"),
    leftCamera: text("left_camera"),
    // 0298 (job 65i-b): each scored rep's numbers for the form report, as `setQualitySchema` checks them; null for a set
    // kept without them. json, not jsonb: read whole and never searched, it takes 459 bytes for 10 reps, not 1,176.
    quality: json("quality"),
    createdAt: createdAt(),
  },
  (t) => [
    check("workout_sets_counted_check", sql`${t.counted} IN ('camera','hand','timer')`),
    check("workout_sets_camera_done_check", sql`${t.cameraDone} >= 0`),
    check("workout_sets_left_camera_check", sql`${t.leftCamera} IN ('chosen','camera_stopped')`),
    // 0249: the camera's facts go with a camera set alone, and a camera set is always the engine's, with its own count.
    check(
      "workout_sets_camera_facts_check",
      sql`(${t.counted} IS DISTINCT FROM 'camera' AND ${t.cameraDone} IS NULL AND ${t.leftCamera} IS NULL)
          OR (${t.counted} = 'camera' AND ${t.cameraDone} IS NOT NULL AND ${t.mode} = 'engine' AND ${t.engineVersion} IS NOT NULL)`,
    ),
    // 0298: a rep's numbers go with a set the camera counted and scored, and with no other. `counted` is null on old rows, so
    // it is compared by IS NOT DISTINCT FROM: with `=` the null row would pass.
    check("workout_sets_quality_check", sql`${t.quality} IS NULL OR (${t.counted} IS NOT DISTINCT FROM 'camera' AND ${t.repScores} IS NOT NULL)`),
    // 0249: a set counted by hand or by timer is nobody's analysis.
    check("workout_sets_hand_is_log_only_check", sql`${t.counted} NOT IN ('hand','timer') OR ${t.mode} = 'log_only'`),
    check("workout_sets_measured_in_check", sql`${t.measuredIn} IN ('reps','time')`),
    check("workout_sets_target_check", sql`${t.target} > 0`),
    check("workout_sets_weight_grams_check", sql`${t.weightGrams} BETWEEN 1 AND 1000000`),
    check("workout_sets_rest_seconds_check", sql`${t.restSeconds} BETWEEN 0 AND 3600`),
    // Part 4 §3.5 sync contract: sets are "keyed (workout_id, set_index)" and
    // upserted — ON CONFLICT requires this uniqueness (migration 0002).
    uniqueIndex("workout_sets_workout_set_uq").on(t.workoutId, t.setIndex),
    check("workout_sets_mode_check", sql`${t.mode} IN ('engine','log_only')`),
    // T3 ROUND 1 F1 — THE FIRST VERSION OF THIS CONSTRAINT DID NOT HOLD THE LINE
    // IT WAS WRITTEN FOR. It read `mode IS DISTINCT FROM 'engine' OR (…)`, and
    // `mode` is nullable: Postgres confirms `NULL IS DISTINCT FROM 'engine'` is
    // TRUE, so ANY row omitting `mode` satisfied it with both provenance columns
    // NULL. Before 0009 the NOT NULL made a provenance-less scored set
    // impossible for every writer; that version made it impossible only for
    // writers that declare `mode='engine'` — a REGRESSION dressed as a guard,
    // and the commit claimed the opposite.
    //
    // Now the rule is about the DATA, not the discriminator: anything carrying
    // score evidence must say which engine produced it. Holds for every row
    // shape that exists or is intended — pre-0009 rows (provenance NOT NULL by
    // the old DDL), migrate-mongo rows ('legacy-py'/0, Part 4 §7), log-only rows
    // (no score evidence), and engine rows with no scored reps (repScores `[]`,
    // which is not NULL, so provenance is still required).
    // T3 ROUND 2 F3: `fault_counts` was missing from the first arm, so a row
    // with a FAULT LIST and no provenance was accepted — verified. A stored
    // fault list is an analyser output with nobody's name on it, and the
    // sibling constraint below already says so in words ("a log-only set cannot
    // carry faults — nothing analysed it"). Unreachable through the sync route
    // (the Zod union blocks it on both branches), but this CHECK exists exactly
    // because Zod is not the only writer: migrate-mongo inserts directly, and
    // P4.y's audit worker will.
    //
    // 0249 (job 64b-i) widens the first arm by one case and narrows nothing: a set the camera COUNTED for an exercise
    // with no camera file of its own carries no score evidence and no definition, and names the engine that counted it.
    // Anything carrying score evidence still names its engine AND its definition.
    check(
      "workout_sets_engine_provenance_check",
      sql`(${t.avgFormScore} IS NULL AND ${t.repScores} IS NULL AND ${t.faultCounts} = '{}'::jsonb
           AND (${t.mode} IS DISTINCT FROM 'engine' OR (${t.counted} = 'camera' AND ${t.engineVersion} IS NOT NULL)))
          OR (${t.engineVersion} IS NOT NULL AND ${t.definitionVersion} IS NOT NULL)`,
    ),
    // A log-only set is user-typed: nothing analysed it, so it can carry no form
    // score, no per-rep scores, no faults — AND no provenance.
    //
    // T3 ROUND 1 F2 — the provenance half was MISSING here, so "enforced twice"
    // was false for it: the DB would have stored `mode='log_only'` alongside
    // `engine_version='1.0.0'`, i.e. "nothing analysed this, and here is the
    // engine that analysed it". Verified against Postgres before fixing.
    check(
      "workout_sets_log_only_unscored_check",
      sql`${t.mode} IS DISTINCT FROM 'log_only'
          OR (${t.avgFormScore} IS NULL AND ${t.repScores} IS NULL
              AND ${t.faultCounts} = '{}'::jsonb
              AND ${t.engineVersion} IS NULL AND ${t.definitionVersion} IS NULL)`,
    ),
    index("workout_sets_workout_idx").on(t.workoutId),
    index("workout_sets_user_started_idx").on(t.userId, t.startedAt.desc()), // exercise-mix, form trend per member
    index("workout_sets_exercise_started_idx").on(t.exerciseId, t.startedAt.desc()), // Part 2 §9.4 per-definition telemetry
  ],
);

export const workoutTemplates = pgTable(
  "workout_templates", // existing WorkoutBuilder feature, kept (audit find)
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    items: jsonb("items").notNull(), // [{exercise_slug, target_sets, target_reps|hold_s}]
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    legacyMongoId: text("legacy_mongo_id").unique(),
    createdAt: createdAt(),
  },
);

// 0245 (job 61c, spec Part 2 §13.5): a person's saved workouts, in the one shape of a planned workout.
// Made fresh: the old `workout_templates` above is left as it is (no route reads it).
export const savedWorkouts = pgTable(
  "saved_workouts",
  {
    id: uuid("id").primaryKey(), // the phone's own id: a save sent twice is one
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    // When the person last changed it on the phone: an older change keeps nothing.
    editedAt: timestamp("edited_at", { withTimezone: true }).notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    createdAt: createdAt(),
  },
  (t) => [
    check("saved_workouts_name_check", sql`char_length(${t.name}) BETWEEN 1 AND 60`),
    index("saved_workouts_user_edited_idx").on(t.userId, t.editedAt.desc()),
  ],
);

/** Its sets, exercise by exercise. No user_id of its own: owned through its saved workout, and collected
 *  with it by the cascade (privacy/tables.ts, as workout_sets is). */
export const savedWorkoutSets = pgTable(
  "saved_workout_sets",
  {
    savedWorkoutId: uuid("saved_workout_id")
      .notNull()
      .references(() => savedWorkouts.id, { onDelete: "cascade" }),
    exercisePlace: smallint("exercise_place").notNull(),
    setPlace: smallint("set_place").notNull(),
    exerciseId: uuid("exercise_id")
      .notNull()
      .references(() => exercises.id),
    measuredIn: text("measured_in").notNull(),
    target: integer("target").notNull(),
    weightGrams: integer("weight_grams"),
    restSeconds: integer("rest_seconds"),
  },
  (t) => [
    primaryKey({ columns: [t.savedWorkoutId, t.exercisePlace, t.setPlace] }),
    check("saved_workout_sets_places_check", sql`${t.exercisePlace} BETWEEN 0 AND 49 AND ${t.setPlace} BETWEEN 0 AND 199`),
    check("saved_workout_sets_measured_in_check", sql`${t.measuredIn} IN ('reps','time')`),
    check("saved_workout_sets_target_check", sql`${t.target} BETWEEN 1 AND 14400`),
    check("saved_workout_sets_weight_grams_check", sql`${t.weightGrams} BETWEEN 1 AND 1000000`),
    check("saved_workout_sets_rest_seconds_check", sql`${t.restSeconds} BETWEEN 0 AND 3600`),
    index("saved_workout_sets_exercise_idx").on(t.exerciseId), // a publish asks whether a saved workout names an exercise
  ],
);

/** A deleted saved workout's id, kept with its owner, as `meal_removed_ids` is: a late save of it keeps nothing. */
export const savedWorkoutRemovedIds = pgTable(
  "saved_workout_removed_ids",
  {
    id: uuid("id").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    removedAt: timestamp("removed_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("saved_workout_removed_ids_user_idx").on(t.userId)],
);

/** A person's own numbers for an exercise (63g): one row a person and exercise, the newest change by `edited_at`. `sets`
 *  null with `measured_in` null is "the Library's numbers again", kept with its time so an older change on its way keeps
 *  nothing. The sets are read through `ownSetsPlanSchema` in packages/shared; the checks bound what any writer can keep. */
export const ownExerciseSets = pgTable(
  "own_exercise_sets",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    exerciseId: uuid("exercise_id")
      .notNull()
      .references(() => exercises.id),
    measuredIn: text("measured_in"),
    sets: jsonb("sets"),
    editedAt: timestamp("edited_at", { withTimezone: true }).notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.exerciseId] }),
    check("own_exercise_sets_measured_in_check", sql`${t.measuredIn} IN ('reps','time')`),
    check("own_exercise_sets_both_or_neither_check", sql`(${t.measuredIn} IS NULL) = (${t.sets} IS NULL)`),
    check(
      "own_exercise_sets_sets_check",
      sql`${t.sets} IS NULL OR CASE WHEN jsonb_typeof(${t.sets}) = 'array' THEN jsonb_array_length(${t.sets}) BETWEEN 1 AND 10 ELSE false END`,
    ),
  ],
);
