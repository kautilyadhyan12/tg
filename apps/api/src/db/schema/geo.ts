// Part 4 §3.9 — Geo & runs (mobile-first). Mirrors the DDL 1:1.
// GPS polylines: most sensitive data in the app — org-invisible (Part 3 §2.4),
// excluded from all exports except the user's own DPDP export, deleted in §5.2.
import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { createdAt } from "./common.js";
import { users } from "./identity.js";
import { gyms } from "./tenancy.js";

export const runs = pgTable(
  "runs",
  {
    id: uuid("id").primaryKey(), // client-generated, same idempotency pattern as workouts
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull(),
    durationS: integer("duration_s").notNull(),
    distanceM: integer("distance_m").notNull(),
    polyline: text("polyline"),
    routeName: text("route_name"),
    splits: jsonb("splits"),
    kcalPoint: integer("kcal_point"),
    kcalCalcVersion: smallint("kcal_calc_version"),
    source: text("source").notNull().default("mobile"),
    legacyMongoId: text("legacy_mongo_id").unique(),
    createdAt: createdAt(),
    // 0211 (ROADMAP 37a): what the person gave it, and the numbers worked out beside duration_s
    // (the moving time) by the rules of runMaths.ts's run_calc_version.
    name: text("name"),
    effort: smallint("effort"),
    note: text("note"),
    elapsedS: integer("elapsed_s"),
    leftOutM: integer("left_out_m"),
    leftOutS: integer("left_out_s"),
    runCalcVersion: smallint("run_calc_version"),
    // 0218 (ROADMAP 37b-ii): the elevation gain from the server's height map, and where it stands.
    climbM: integer("climb_m"),
    climbState: text("climb_state"),
    // 0222 (ROADMAP 37c-i): the route made small for its picture in Your runs (`runShape.ts`).
    shape: text("shape"),
    // 0223 (ROADMAP 37c-ii): the run's fastest 1 km, mile, 5 km and 10 km, whole seconds (`fastestStretch`).
    best1kS: integer("best_1k_s"),
    bestMileS: integer("best_mile_s"),
    best5kS: integer("best_5k_s"),
    best10kS: integer("best_10k_s"),
    // 0235 (ROADMAP 37f-i): the average and highest heart rate from a strap or watch (`heartSums`).
    heartAvg: smallint("heart_avg"),
    heartMax: smallint("heart_max"),
    // 0247 (ROADMAP 37o): the person's time zone when the run was saved, a name Postgres knows, so a past run's day
    // never moves with a later zone; null where none was known (the zone they have now is used).
    timeZone: text("time_zone"),
    // 0248 (ROADMAP 37q): a run indoors, with no GPS: the steps the phone counted, the distance they made from the
    // person's height alone (what a treadmill's distance teaches their step from), and a treadmill's distance typed
    // after Finish, kept only when it was taken (`indoorRun.ts`). All three empty outdoors.
    kind: text("kind").notNull().default("outdoor"),
    steps: integer("steps"),
    stepsM: integer("steps_m"),
    treadmillM: integer("treadmill_m"),
    // 0250 (ROADMAP 37u): the height `steps_m` was worked out with, so a treadmill's lesson is read at the height the
    // person has now; empty outdoors and on indoor runs saved before it.
    stepsHeightCm: numeric("steps_height_cm"),
    // 0256 (ROADMAP 40a): a run from a watch through Health Connect: the app it came from, by the name the phone showed
    // and by its Android package name; both empty for a run recorded in KWAZO. Its source is 'health_connect'.
    fromApp: text("from_app"),
    fromPackage: text("from_package"),
    // 0300 (ROADMAP 40f): the start its phone sent, kept only where the run was moved back because that phone's clock was
    // ahead (`startedAtKept`): two runs are weighed as one by the starts sent. And whether the person named it themselves.
    sentStartedAt: timestamp("sent_started_at", { withTimezone: true }),
    renamed: boolean("renamed").notNull().default(false),
  },
  (t) => [
    index("runs_user_started_idx").on(t.userId, t.startedAt.desc()),
    index("runs_created_idx").on(t.createdAt), // 0242: By day (14a-iii)
    index("runs_user_created_idx").on(t.userId, t.createdAt), // 0242: a person's days
    check("runs_effort_check", sql`${t.effort} BETWEEN 1 AND 10`),
    check("runs_name_check", sql`char_length(${t.name}) BETWEEN 1 AND 60`),
    check("runs_note_check", sql`char_length(${t.note}) BETWEEN 1 AND 1000`),
    check(
      "runs_numbers_check",
      sql`${t.durationS} >= 0 AND ${t.distanceM} >= 0 AND ${t.elapsedS} >= ${t.durationS} AND ${t.leftOutM} >= 0 AND ${t.leftOutS} >= 0`,
    ),
    check(
      "runs_climb_check",
      sql`(${t.climbState} IS NULL AND ${t.climbM} IS NULL) OR (${t.climbState} = 'done' AND ${t.climbM} >= 0) OR (${t.climbState} IN ('none', 'waiting') AND ${t.climbM} IS NULL)`,
    ),
    index("runs_climb_waiting_idx").on(t.createdAt).where(sql`${t.climbState} = 'waiting'`),
    check("runs_shape_check", sql`char_length(${t.shape}) BETWEEN 1 AND 4000`),
    check("runs_bests_check", sql`${t.best1kS} > 0 AND ${t.bestMileS} > 0 AND ${t.best5kS} > 0 AND ${t.best10kS} > 0`),
    check("runs_kind_check", sql`${t.kind} IN ('outdoor', 'indoor')`),
    check(
      "runs_indoor_check",
      sql`(${t.kind} = 'outdoor' AND ${t.steps} IS NULL AND ${t.stepsM} IS NULL AND ${t.treadmillM} IS NULL) OR (${t.kind} = 'indoor' AND ${t.steps} IS NOT NULL AND ${t.steps} >= 0 AND ${t.stepsM} IS NOT NULL AND ${t.stepsM} >= 0 AND (${t.treadmillM} IS NULL OR ${t.treadmillM} > 0) AND ${t.polyline} IS NULL AND ${t.shape} IS NULL AND ${t.best1kS} IS NULL AND ${t.bestMileS} IS NULL AND ${t.best5kS} IS NULL AND ${t.best10kS} IS NULL)`,
    ),
    index("runs_user_treadmill_idx").on(t.userId, t.startedAt.desc()).where(sql`${t.treadmillM} IS NOT NULL`),
    check("runs_steps_height_check", sql`${t.stepsHeightCm} IS NULL OR ${t.stepsHeightCm} > 0`),
    check(
      "runs_from_app_check",
      sql`(${t.fromApp} IS NULL AND ${t.fromPackage} IS NULL) OR (char_length(${t.fromApp}) BETWEEN 1 AND 60 AND char_length(${t.fromPackage}) BETWEEN 3 AND 255 AND ${t.kind} = 'outdoor')`,
    ),
    check(
      "runs_heart_check",
      sql`(${t.heartAvg} IS NULL AND ${t.heartMax} IS NULL) OR (${t.heartAvg} BETWEEN 30 AND 240 AND ${t.heartMax} BETWEEN 30 AND 240 AND ${t.heartAvg} <= ${t.heartMax})`,
    ),
  ],
);

/** A deleted run's id, kept for its owner (0222; ROADMAP 37c-i): a late save of it keeps nothing. */
export const runRemovedIds = pgTable(
  "run_removed_ids",
  {
    id: uuid("id").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    removedAt: timestamp("removed_at", { withTimezone: true }).notNull().defaultNow(),
    // 0300 (ROADMAP 40f): when the deleted run began and ended, and whether it counted (`RUN_COUNTS_FROM_M`), so another
    // app's copy of it never comes back; all empty for a copy a KWAZO run took the place of, and for one deleted before.
    startedAt: timestamp("started_at", { withTimezone: true }),
    endedAt: timestamp("ended_at", { withTimezone: true }),
    counted: boolean("counted"),
  },
  (t) => [
    index("run_removed_ids_user_started_idx").on(t.userId, t.startedAt), // 0300, in place of the person alone
    check(
      "run_removed_ids_times_check",
      sql`(${t.startedAt} IS NULL AND ${t.endedAt} IS NULL AND ${t.counted} IS NULL) OR (${t.startedAt} IS NOT NULL AND ${t.endedAt} IS NOT NULL AND ${t.endedAt} >= ${t.startedAt} AND ${t.counted} IS NOT NULL)`,
    ),
  ],
);

export const savedRoutes = pgTable("saved_routes", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  polyline: text("polyline").notNull(),
  distanceM: integer("distance_m").notNull(),
  legacyMongoId: text("legacy_mongo_id").unique(),
  createdAt: createdAt(),
});

export const runSchedules = pgTable("run_schedules", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  rule: jsonb("rule").notNull(),
  active: boolean("active").notNull().default(true),
  legacyMongoId: text("legacy_mongo_id").unique(),
  createdAt: createdAt(),
});

export const geoCache = pgTable(
  "geo_cache", // persistent layer under the Redis geo cache (v1 §6.1)
  {
    lat3: numeric("lat3", { precision: 7, scale: 3 }).notNull(),
    lng3: numeric("lng3", { precision: 7, scale: 3 }).notNull(),
    name: text("name").notNull(),
    provider: text("provider").notNull(),
    cachedAt: timestamp("cached_at", { withTimezone: true }).notNull().defaultNow(),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.lat3, t.lng3] })],
);

// 0230 (ROADMAP 37d-i): the running questions' answers, read through `runPlanAnswersSchema`; the plan is
// worked out from them and the runs recorded each time it is read, never kept.
export const runPlans = pgTable(
  "run_plans",
  {
    userId: uuid("user_id")
      .primaryKey()
      .references(() => users.id, { onDelete: "cascade" }),
    answers: jsonb("answers").notNull(),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull(),
    raceAt: timestamp("race_at", { withTimezone: true }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [check("run_plans_answers_check", sql`jsonb_typeof(${t.answers}) = 'object'`)],
);

// 0232 (ROADMAP 37d-iii-b): Suggested or My plan, and the person's own week, read through `ownWeekSchema`.
export const ownRunPlans = pgTable(
  "own_run_plans",
  {
    userId: uuid("user_id")
      .primaryKey()
      .references(() => users.id, { onDelete: "cascade" }),
    choice: text("choice"),
    // The gym whose run plan is picked (migration 0252, ROADMAP Stage 5 37w); a gym deleted leaves the pick naming none.
    gymId: uuid("gym_id").references(() => gyms.id, { onDelete: "set null" }),
    days: jsonb("days"),
    daysSavedAt: timestamp("days_saved_at", { withTimezone: true }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("own_run_plans_choice_check", sql`${t.choice} IN ('suggested', 'mine', 'gym')`),
    check("own_run_plans_gym_check", sql`${t.gymId} IS NULL OR ${t.choice} = 'gym'`),
    index("own_run_plans_gym_idx").on(t.gymId),
    check("own_run_plans_days_check", sql`jsonb_typeof(${t.days}) = 'array'`),
  ],
);

// 0238 (ROADMAP 37f-ii-a): the person's own maximum heart rate, which the heart rate zones are worked from.
export const userHeartMax = pgTable(
  "user_heart_max",
  {
    userId: uuid("user_id")
      .primaryKey()
      .references(() => users.id, { onDelete: "cascade" }),
    bpm: smallint("bpm").notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [check("user_heart_max_bpm_check", sql`${t.bpm} BETWEEN 100 AND 230`)],
);

/** A person's steps on one of their own days, as Google Health Connect totalled them on their phone (ROADMAP Stage 5
 *  item 40b, migration 0258): the phone's own steps and a watch's, each step once. One number a person and day: the
 *  reading taken last on the phone (`read_at`, its clock) wins, so a total that went down (a watch's steps taking the
 *  phone's place) is kept as it is now, and a reading that arrives late never takes a newer one's place. `zone` is the
 *  phone's time zone, in which the day was counted; `source` says how the steps were measured. */
export const stepDays = pgTable(
  "step_days",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    day: date("day").notNull(),
    steps: integer("steps").notNull(),
    source: text("source").notNull(),
    zone: text("zone").notNull(),
    readAt: timestamp("read_at", { withTimezone: true }).notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.day] }),
    check("step_days_steps_check", sql`${t.steps} BETWEEN 0 AND 300000`),
    check("step_days_source_check", sql`${t.source} IN ('health_connect')`),
  ],
);
