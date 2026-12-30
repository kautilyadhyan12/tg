// Kd closes a business and opens it again, and the "have a look" warnings on his page (0306; ROADMAP Stage 2 item 14b).
import { sql } from "drizzle-orm";
import { check, index, jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { subscriptions } from "./money.js";
import { gyms } from "./tenancy.js";

/** Each time Kd closed this business: `gyms.status` is 'archived' while the live one (`opened_at` null) stands. */
export const adminClosures = pgTable(
  "admin_closures",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    gymId: uuid("gym_id")
      .notNull()
      .references(() => gyms.id, { onDelete: "cascade" }),
    /** What its owners are told. */
    reason: text("reason").notNull(),
    /** Kd's own; emptied when the owner's account is purged, whom it may name. */
    note: text("note").notNull().default(""),
    closedAt: timestamp("closed_at", { withTimezone: true }).notNull(),
    openedAt: timestamp("opened_at", { withTimezone: true }),
    /** When the email with the reason had reached every owner; null: it has not, and Kd can send it again. */
    toldAt: timestamp("told_at", { withTimezone: true }),
    /** The owners it reached, so that sending it again never emails one twice. */
    toldUserIds: uuid("told_user_ids").array().notNull().default(sql`'{}'`),
    /** The paid plan this closing set to end, which opening again takes back; null once that is settled, and where there was none. */
    stoppedSubscriptionId: uuid("stopped_subscription_id").references(() => subscriptions.id, { onDelete: "set null" }),
    /** Since when Paddle has been asked to cancel it and has not answered: written before it is asked, null once it answers. */
    cancelAskedAt: timestamp("cancel_asked_at", { withTimezone: true }),
  },
  (t) => [
    check("admin_closures_reason_check", sql`${t.reason} IN ('fraud','second_trial','messages','illegal','terms')`),
    check("admin_closures_note_check", sql`char_length(${t.note}) <= 300`),
    check("admin_closures_opened_check", sql`${t.openedAt} IS NULL OR ${t.openedAt} >= ${t.closedAt}`),
    uniqueIndex("admin_closures_live_uq").on(t.gymId).where(sql`${t.openedAt} IS NULL`),
    index("admin_closures_gym_idx").on(t.gymId, t.closedAt),
    index("admin_closures_to_settle_idx").on(t.openedAt).where(sql`${t.openedAt} IS NOT NULL AND ${t.stoppedSubscriptionId} IS NOT NULL`),
  ],
);

/** The free trials with a clue that they are an older business opening again, as the worker last worked them out
 *  (`orgs/trialLook/keep.ts`): the page reads them here, never by comparing every business inside a request. */
export const trialLooks = pgTable(
  "trial_looks",
  {
    gymId: uuid("gym_id")
      .primaryKey()
      .references(() => gyms.id, { onDelete: "cascade" }),
    /** `[{ kind, gymId }]`, the strongest first. */
    clues: jsonb("clues").notNull(),
    trialStartedAt: timestamp("trial_started_at", { withTimezone: true }).notNull(),
    foundAt: timestamp("found_at", { withTimezone: true }).notNull(),
    /** When Kd cleared it, and every clue he has seen on it: it comes back only for one he has not. */
    clearedAt: timestamp("cleared_at", { withTimezone: true }),
    clearedClues: jsonb("cleared_clues").notNull().default(sql`'[]'::jsonb`),
  },
  (t) => [index("trial_looks_open_idx").on(t.trialStartedAt).where(sql`${t.clearedAt} IS NULL`)],
);
