// Part 4 §3.8 — Gamification. Mirrors the DDL 1:1.
import { sql } from "drizzle-orm";
import {
  check,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { createdAt } from "./common.js";
import { gyms } from "./tenancy.js";
import { users } from "./identity.js";

export const streaks = pgTable("streaks", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  current: integer("current").notNull().default(0),
  longest: integer("longest").notNull().default(0),
  // The Monday of the last week that counted, or that a freeze covered (0307): the streak is in weeks.
  lastWeek: date("last_week"),
  freezesAvailable: smallint("freezes_available").notNull().default(0),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  createdAt: createdAt(),
}, (t) => [check("streaks_last_week_check", sql`${t.lastWeek} IS NULL OR extract(isodow FROM ${t.lastWeek}) = 1`)]);

// Kd-authorised XP storage (beyond-spec; DECISIONS 2026-07-24 "XP/levels KEEP,
// add storage"). 1:1 with users, mirrors `streaks`: total_xp is RECOMPUTED from
// full history and upserted at every sync (idempotent, retry-safe — never an
// $inc, which the old backend used and which double-counts on a retried sync).
// `level` is a pure function of total_xp and is DERIVED on read, never stored.
// On DPDP purge/export it is covered by adding "user_xp" to privacy/tables.ts
// (the sibling `streaks`/`user_achievements` precedent).
export const userXp = pgTable("user_xp", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  totalXp: integer("total_xp").notNull().default(0),
  // The total as the person's own history gives it (0307): what they have above it was earned, and is kept.
  workedOutXp: integer("worked_out_xp").notNull().default(0),
  // The time zone it was read in; null until it first is.
  workedOutZone: text("worked_out_zone"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  createdAt: createdAt(),
});

export const achievements = pgTable("achievements", {
  // seeded from badges.py port
  code: text("code").primaryKey(),
  nameKey: text("name_key").notNull(),
  criteria: jsonb("criteria").notNull(),
  icon: text("icon"),
  createdAt: createdAt(),
});

export const userAchievements = pgTable(
  "user_achievements",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    code: text("code")
      .notNull()
      .references(() => achievements.code),
    earnedAt: timestamp("earned_at", { withTimezone: true }).notNull().defaultNow(),
    // When its notification went (0214, 19e-ii); null is not told yet.
    toldAt: timestamp("told_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.code] }),
    index("user_achievements_untold_idx").on(t.userId).where(sql`${t.toldAt} IS NULL`),
  ],
);

export const challenges = pgTable(
  "challenges", // v1.1 (Part 3 §2.3); tables now, screens later
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    scope: text("scope").notNull(),
    gymId: uuid("gym_id").references(() => gyms.id),
    templateCode: text("template_code").notNull(),
    startsOn: date("starts_on").notNull(),
    endsOn: date("ends_on").notNull(),
    config: jsonb("config").notNull().default(sql`'{}'`),
    status: text("status").notNull().default("active"),
    createdAt: createdAt(),
  },
  (t) => [
    check("challenges_scope_check", sql`${t.scope} IN ('user','org','global')`),
    check("challenges_status_check", sql`${t.status} IN ('active','ended','canceled')`),
  ],
);

export const challengeParticipants = pgTable(
  "challenge_participants",
  {
    challengeId: uuid("challenge_id")
      .notNull()
      .references(() => challenges.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    progress: jsonb("progress").notNull().default(sql`'{}'`),
    joinedAt: timestamp("joined_at", { withTimezone: true }).notNull().defaultNow(),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.challengeId, t.userId] })],
);

export const leaderboardSnapshots = pgTable(
  "leaderboard_snapshots", // weekly persistence of Redis ZSETs (v1 §7.2); Redis stays rebuildable
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    gymId: uuid("gym_id").references(() => gyms.id), // null = global board
    board: text("board").notNull(),
    period: text("period").notNull(), // '2026-07'
    entries: jsonb("entries").notNull(), // [{user_id, display_name, value, rank}] — display_name scrubbed on account deletion (§5.2)
    createdAt: createdAt(),
  },
  (t) => [unique("leaderboard_snapshots_gym_board_period_uq").on(t.gymId, t.board, t.period)],
);

// The training days a week a person had planned, in each week they trained (migration 0307; ROADMAP 45a): a week stays
// perfect, or not, by the number it had.
export const trainingWeeks = pgTable(
  "training_weeks",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    // The week's Monday, in the person's own time zone.
    weekStart: date("week_start").notNull(),
    // Null: no number answered when the week was trained.
    plannedDays: smallint("planned_days"),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ name: "training_weeks_pkey", columns: [t.userId, t.weekStart] }),
    check("training_weeks_monday_check", sql`extract(isodow FROM ${t.weekStart}) = 1`),
    check("training_weeks_planned_check", sql`${t.plannedDays} BETWEEN 1 AND 7`),
  ],
);

// Each person's weekly challenges (migration 0111; ROADMAP 35b): the ones picked for a
// week, kept so they stay the same until Sunday. Progress and XP are worked out on read.
export const weeklyChallenges = pgTable(
  "weekly_challenges",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    // The week's Monday, in the person's own time zone.
    weekStart: date("week_start").notNull(),
    // The zone the week was picked in; its days are always read in it.
    timeZone: text("time_zone").notNull(),
    codes: text("codes").array().notNull(),
    // The week's challenges Safe mode paused: they pay nothing for that week.
    heldCodes: text("held_codes").array().notNull().default(sql`'{}'`),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ name: "weekly_challenges_pkey", columns: [t.userId, t.weekStart] }),
    check("weekly_challenges_monday_check", sql`extract(isodow FROM ${t.weekStart}) = 1`),
    check("weekly_challenges_codes_check", sql`cardinality(${t.codes}) BETWEEN 1 AND 3`),
    check("weekly_challenges_held_codes_check", sql`${t.heldCodes} <@ ${t.codes}`),
  ],
);
