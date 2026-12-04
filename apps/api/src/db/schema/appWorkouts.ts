// Gym workouts from a watch through Google Health Connect (migration 0262, ROADMAP Stage 5 item 40d). Apart from
// `workouts`, which holds the workouts recorded in KWAZO set by set and which XP, records and badges read: nothing that
// reads those ever counts one of these by mistake. The streak, Progress's Calendar and Today read these on purpose.
import { sql } from "drizzle-orm";
import { check, index, integer, pgTable, smallint, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { createdAt } from "./common.js";
import { users } from "./identity.js";

/** Health Connect's kinds that are gym workouts (`APP_GYM_KINDS` in packages/shared/src/appWorkouts.ts). */
const GYM_KINDS = sql.raw("0, 9, 10, 13, 25, 26, 36, 48, 54, 69, 70, 71, 81, 83");

export const appWorkouts = pgTable(
  "app_workouts",
  {
    // Made on the phone from the person and Health Connect's own id: the idempotency key.
    id: uuid("id").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    kind: smallint("kind").notNull(),
    name: text("name").notNull(),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull(),
    endedAt: timestamp("ended_at", { withTimezone: true }).notNull(),
    // Its time less its pauses.
    movingS: integer("moving_s").notNull(),
    kcal: integer("kcal"),
    heartAvg: smallint("heart_avg"),
    heartMax: smallint("heart_max"),
    // The person's time zone as it was sent, a name Postgres knows; null where none was known.
    timeZone: text("time_zone"),
    source: text("source").notNull().default("health_connect"),
    fromApp: text("from_app").notNull(),
    fromPackage: text("from_package").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index("app_workouts_user_started_idx").on(t.userId, t.startedAt.desc()),
    check("app_workouts_kind_check", sql`${t.kind} IN (${GYM_KINDS})`),
    check("app_workouts_name_check", sql`char_length(${t.name}) BETWEEN 1 AND 60`),
    check("app_workouts_times_check", sql`${t.endedAt} > ${t.startedAt} AND ${t.endedAt} - ${t.startedAt} <= interval '6 hours'`),
    check("app_workouts_moving_check", sql`${t.movingS} >= 0 AND ${t.movingS} <= 21600`),
    check("app_workouts_kcal_check", sql`${t.kcal} IS NULL OR ${t.kcal} >= 1`),
    check(
      "app_workouts_heart_check",
      sql`(${t.heartAvg} IS NULL AND ${t.heartMax} IS NULL) OR (${t.heartAvg} BETWEEN 30 AND 240 AND ${t.heartMax} BETWEEN 30 AND 240 AND ${t.heartAvg} <= ${t.heartMax})`,
    ),
    check("app_workouts_source_check", sql`${t.source} IN ('health_connect')`),
    check("app_workouts_from_check", sql`char_length(${t.fromApp}) BETWEEN 1 AND 60 AND char_length(${t.fromPackage}) BETWEEN 3 AND 255`),
  ],
);

/** A deleted gym workout from a watch, kept for its owner with its times: the same id never comes back, and neither does
 *  the same workout from another app (one whose time is mostly this one's). */
export const appWorkoutRemovedIds = pgTable(
  "app_workout_removed_ids",
  {
    id: uuid("id").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull(),
    endedAt: timestamp("ended_at", { withTimezone: true }).notNull(),
    removedAt: timestamp("removed_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("app_workout_removed_ids_user_started_idx").on(t.userId, t.startedAt)],
);
