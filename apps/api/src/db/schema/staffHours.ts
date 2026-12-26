// The hours staff worked (spec Part 3 §19; ROADMAP Stage 2 item 32a-i). Mirrors `0303_staff_hours.sql`.
import { sql } from "drizzle-orm";
import { boolean, check, date, index, pgTable, timestamp, unique, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { createdAt } from "./common.js";
import { users } from "./identity.js";
import { gyms } from "./tenancy.js";

export const gymStaffHours = pgTable(
  "gym_staff_hours",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    gymId: uuid("gym_id")
      .notNull()
      .references(() => gyms.id, { onDelete: "cascade" }),
    /** The person, not their staff row: the hours stay for the owner when they leave the staff. */
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    /** The day it began in the business's time zone, written once. */
    workDay: date("work_day").notNull(),
    clockedInAt: timestamp("clocked_in_at", { withTimezone: true }).notNull(),
    /** Null while it has no clock-out: it counts no hours. */
    clockedOutAt: timestamp("clocked_out_at", { withTimezone: true }),
    /** The finish was typed afterwards. */
    addedLater: boolean("added_later").notNull().default(false),
    /** One press of Clock in: sent twice, it starts one entry. */
    clockInKey: uuid("clock_in_key").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    unique("gym_staff_hours_key_uq").on(t.gymId, t.userId, t.clockInKey),
    uniqueIndex("gym_staff_hours_open_uq")
      .on(t.gymId, t.userId)
      .where(sql`${t.clockedOutAt} IS NULL`),
    check("gym_staff_hours_span_check", sql`${t.clockedOutAt} IS NULL OR ${t.clockedOutAt} >= ${t.clockedInAt}`),
    check("gym_staff_hours_later_check", sql`NOT ${t.addedLater} OR ${t.clockedOutAt} IS NOT NULL`),
    index("gym_staff_hours_day_idx").on(t.gymId, t.workDay),
    index("gym_staff_hours_person_idx").on(t.userId, t.gymId, t.workDay),
  ],
);
