// The hours staff worked, their approvals and their corrections (spec Part 3 §19; ROADMAP Stage 2 items 32a-i and
// 32a-ii). Mirrors `0310_staff_hours.sql` and `0311_staff_hours_approval.sql`.
import { sql } from "drizzle-orm";
import { boolean, check, date, index, integer, pgTable, text, timestamp, unique, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { createdAt } from "./common.js";
import { users } from "./identity.js";
import { gyms } from "./tenancy.js";

/** One press of Approve: one person's hours, or everybody's when `userId` is null, for the days it named. */
export const gymStaffHoursApprovals = pgTable(
  "gym_staff_hours_approvals",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    gymId: uuid("gym_id")
      .notNull()
      .references(() => gyms.id, { onDelete: "cascade" }),
    key: uuid("key").notNull(),
    approvedBy: uuid("approved_by")
      .notNull()
      .references(() => users.id),
    userId: uuid("user_id").references(() => users.id),
    fromDay: date("from_day").notNull(),
    toDay: date("to_day").notNull(),
    people: integer("people").notNull(),
    entries: integer("entries").notNull(),
    minutes: integer("minutes").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
  },
  (t) => [
    unique("gym_staff_hours_approvals_key_uq").on(t.gymId, t.key),
    check("gym_staff_hours_approvals_days_check", sql`${t.fromDay} <= ${t.toDay}`),
    check("gym_staff_hours_approvals_counts_check", sql`${t.people} >= 1 AND ${t.entries} >= ${t.people} AND ${t.minutes} >= 0`),
  ],
);

/** Hours added, changed or removed by an owner or whoever they allow, with the reason. `entryId` is no foreign key: a
 *  removal deletes the entry and its line here stays. `workDay`: the day the hours are on after it, or were on. */
export const gymStaffHoursChanges = pgTable(
  "gym_staff_hours_changes",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    gymId: uuid("gym_id")
      .notNull()
      .references(() => gyms.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    entryId: uuid("entry_id").notNull(),
    kind: text("kind").notNull(),
    key: uuid("key").notNull(),
    changedBy: uuid("changed_by")
      .notNull()
      .references(() => users.id),
    reason: text("reason").notNull(),
    workDay: date("work_day").notNull(),
    wasIn: timestamp("was_in", { withTimezone: true }),
    wasOut: timestamp("was_out", { withTimezone: true }),
    nowIn: timestamp("now_in", { withTimezone: true }),
    nowOut: timestamp("now_out", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
  },
  (t) => [
    unique("gym_staff_hours_changes_key_uq").on(t.gymId, t.key),
    check("gym_staff_hours_changes_kind_check", sql`${t.kind} IN ('added','changed','removed')`),
    check("gym_staff_hours_changes_reason_check", sql`char_length(${t.reason}) BETWEEN 1 AND 200`),
    check(
      "gym_staff_hours_changes_times_check",
      sql`(${t.kind} = 'added') = (${t.wasIn} IS NULL) AND (${t.kind} = 'removed') = (${t.nowIn} IS NULL) AND (${t.nowIn} IS NULL) = (${t.nowOut} IS NULL) AND (${t.wasIn} IS NOT NULL OR ${t.wasOut} IS NULL)`,
    ),
    index("gym_staff_hours_changes_entry_idx").on(t.entryId, t.createdAt),
    index("gym_staff_hours_changes_removed_idx").on(t.gymId, t.userId, t.workDay).where(sql`${t.kind} = 'removed'`),
  ],
);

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
    /** The approval these times were in; null while they wait, and again once they are changed. */
    approvalId: uuid("approval_id").references(() => gymStaffHoursApprovals.id),
    createdAt: createdAt(),
  },
  (t) => [
    unique("gym_staff_hours_key_uq").on(t.gymId, t.userId, t.clockInKey),
    uniqueIndex("gym_staff_hours_open_uq")
      .on(t.gymId, t.userId)
      .where(sql`${t.clockedOutAt} IS NULL`),
    check("gym_staff_hours_span_check", sql`${t.clockedOutAt} IS NULL OR ${t.clockedOutAt} >= ${t.clockedInAt}`),
    check("gym_staff_hours_later_check", sql`NOT ${t.addedLater} OR ${t.clockedOutAt} IS NOT NULL`),
    check("gym_staff_hours_approved_check", sql`${t.approvalId} IS NULL OR ${t.clockedOutAt} IS NOT NULL`),
    // And `gym_staff_hours_no_overlap` (0311), which Drizzle has no word for: EXCLUDE USING gist, no two entries of one
    // person at one business sharing a moment.
    index("gym_staff_hours_approval_idx").on(t.approvalId).where(sql`${t.approvalId} IS NOT NULL`),
    index("gym_staff_hours_waiting_idx").on(t.gymId, t.workDay).where(sql`${t.approvalId} IS NULL`),
    index("gym_staff_hours_day_idx").on(t.gymId, t.workDay),
    index("gym_staff_hours_person_idx").on(t.userId, t.gymId, t.workDay),
  ],
);
