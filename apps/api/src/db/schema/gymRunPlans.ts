// The run plans a gym gives its members (migration 0251; ROADMAP Stage 2 24c). A plan is the gym's:
// who wrote it and who changed it last are `ON DELETE set null`, as `gym_meal_plans`' are, so both
// tables are on `USER_LINKED_NOT_PURGED_TABLES`.
import { sql } from "drizzle-orm";
import { check, date, foreignKey, index, integer, jsonb, pgTable, primaryKey, text, timestamp, unique, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { gymMemberListEntries, gymMemberTags } from "./memberList.js";
import { gymMembershipTypes } from "./memberships.js";
import { createdAt } from "./common.js";
import { users } from "./identity.js";
import { gyms } from "./tenancy.js";

export const gymRunPlans = pgTable(
  "gym_run_plans",
  {
    // The browser's own id for the plan: a new plan sent twice is one plan.
    id: uuid("id").primaryKey(),
    gymId: uuid("gym_id")
      .notNull()
      .references(() => gyms.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    units: text("units").notNull(),
    // 1 to 24 weeks of seven days, Monday first: undecided (null), a rest day or a run (`gymRunWeeksSchema`).
    weeks: jsonb("weeks").notNull(),
    // Counts up each time a week is added or taken out: a day saved from a screen older than that is refused.
    layout: integer("layout").notNull().default(0),
    // The ids of the last changes made, newest first: a change sent twice is made once.
    recentChanges: uuid("recent_changes").array().notNull().default(sql`'{}'::uuid[]`),
    writtenByUserId: uuid("written_by_user_id").references(() => users.id, { onDelete: "set null" }),
    changedByUserId: uuid("changed_by_user_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("gym_run_plans_gym_id_uq").on(t.gymId, t.id),
    check("gym_run_plans_units_check", sql`${t.units} IN ('metric', 'imperial')`),
    check("gym_run_plans_weeks_check", sql`jsonb_typeof(${t.weeks}) = 'array' AND jsonb_array_length(${t.weeks}) BETWEEN 1 AND 24`),
    check("gym_run_plans_name_check", sql`char_length(${t.name}) BETWEEN 1 AND 60`),
    check("gym_run_plans_layout_check", sql`${t.layout} >= 0`),
    uniqueIndex("gym_run_plans_gym_name_uq").on(t.gymId, sql`lower(${t.name})`),
    index("gym_run_plans_written_by_idx").on(t.writtenByUserId),
    index("gym_run_plans_changed_by_idx").on(t.changedByUserId),
  ],
);

// Who gets a run plan: one row a group, each group one run plan, as `gym_meal_plan_audiences`.
// `gymMealPlanAudienceRepo.ts` is the only file that reads or writes it.
export const gymRunPlanAudiences = pgTable(
  "gym_run_plan_audiences",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    gymId: uuid("gym_id")
      .notNull()
      .references(() => gyms.id, { onDelete: "cascade" }),
    planId: uuid("plan_id").notNull(),
    kind: text("kind").notNull(),
    membershipTypeId: uuid("membership_type_id"),
    tagId: uuid("tag_id"),
    entryId: uuid("entry_id"),
    givenByUserId: uuid("given_by_user_id").references(() => users.id, { onDelete: "set null" }),
    givenAt: timestamp("given_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check(
      "gym_run_plan_audiences_kind_check",
      sql`(${t.kind} = 'everyone' AND ${t.membershipTypeId} IS NULL AND ${t.tagId} IS NULL AND ${t.entryId} IS NULL)
        OR (${t.kind} = 'membership_type' AND ${t.membershipTypeId} IS NOT NULL AND ${t.tagId} IS NULL AND ${t.entryId} IS NULL)
        OR (${t.kind} = 'tag' AND ${t.tagId} IS NOT NULL AND ${t.membershipTypeId} IS NULL AND ${t.entryId} IS NULL)
        OR (${t.kind} = 'member' AND ${t.entryId} IS NOT NULL AND ${t.membershipTypeId} IS NULL AND ${t.tagId} IS NULL)`,
    ),
    foreignKey({ name: "gym_run_plan_audiences_plan_fk", columns: [t.gymId, t.planId], foreignColumns: [gymRunPlans.gymId, gymRunPlans.id] }).onDelete("cascade"),
    foreignKey({ name: "gym_run_plan_audiences_type_fk", columns: [t.gymId, t.membershipTypeId], foreignColumns: [gymMembershipTypes.gymId, gymMembershipTypes.id] }).onDelete("cascade"),
    foreignKey({ name: "gym_run_plan_audiences_tag_fk", columns: [t.gymId, t.tagId], foreignColumns: [gymMemberTags.gymId, gymMemberTags.id] }).onDelete("cascade"),
    foreignKey({ name: "gym_run_plan_audiences_entry_fk", columns: [t.gymId, t.entryId], foreignColumns: [gymMemberListEntries.gymId, gymMemberListEntries.id] }).onDelete("cascade"),
    index("gym_run_plan_audiences_plan_idx").on(t.gymId, t.planId),
    index("gym_run_plan_audiences_given_by_idx").on(t.givenByUserId),
    uniqueIndex("gym_run_plan_audiences_everyone_uq").on(t.gymId).where(sql`${t.kind} = 'everyone'`),
    uniqueIndex("gym_run_plan_audiences_type_uq").on(t.gymId, t.membershipTypeId).where(sql`${t.kind} = 'membership_type'`),
    uniqueIndex("gym_run_plan_audiences_tag_uq").on(t.gymId, t.tagId).where(sql`${t.kind} = 'tag'`),
    uniqueIndex("gym_run_plan_audiences_entry_uq").on(t.gymId, t.entryId).where(sql`${t.kind} = 'member'`),
  ],
);

// The day a gym's run plan first reached each member (migration 0252; ROADMAP Stage 5 37w): their week 1
// starts on the Monday after it. One row a member and gym; a different plan from the gym replaces it, so that
// plan starts again at week 1. The member's own record, deleted and exported with them.
export const gymRunPlanStarts = pgTable(
  "gym_run_plan_starts",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    gymId: uuid("gym_id")
      .notNull()
      .references(() => gyms.id, { onDelete: "cascade" }),
    planId: uuid("plan_id").notNull(),
    reachedOn: date("reached_on").notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ name: "gym_run_plan_starts_user_id_gym_id_pk", columns: [t.userId, t.gymId] }),
    foreignKey({ name: "gym_run_plan_starts_plan_fk", columns: [t.gymId, t.planId], foreignColumns: [gymRunPlans.gymId, gymRunPlans.id] }).onDelete("cascade"),
    index("gym_run_plan_starts_plan_idx").on(t.gymId, t.planId),
  ],
);
