// Owners told of risky changes (migration 0265; rulings/2026-12-05-owner-alerts.md): one alert for each kept note of a
// change the owners are told of, and each owner it was emailed to with the SHA-256 of their own link. A run of one
// person's changes is held and gathered into one email (migration 0268).
import { sql } from "drizzle-orm";
import { bigint, boolean, check, index, pgTable, primaryKey, smallint, text, timestamp, uuid, type AnyPgColumn } from "drizzle-orm/pg-core";
import { createdAt } from "./common.js";
import { users } from "./identity.js";
import { auditLog } from "./ops.js";
import { gyms } from "./tenancy.js";

export const ownerAlerts = pgTable(
  "owner_alerts",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    auditId: bigint("audit_id", { mode: "bigint" })
      .notNull()
      .unique()
      .references(() => auditLog.id, { onDelete: "cascade" }),
    gymId: uuid("gym_id")
      .notNull()
      .references(() => gyms.id, { onDelete: "cascade" }),
    actorUserId: uuid("actor_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    browser: text("browser"),
    tries: smallint("tries").notNull().default(0),
    nextTryAt: timestamp("next_try_at", { withTimezone: true }),
    linkUntil: timestamp("link_until", { withTimezone: true }).notNull(),
    stoppedAt: timestamp("stopped_at", { withTimezone: true }),
    stoppedBy: uuid("stopped_by").references(() => users.id, { onDelete: "set null" }),
    /** Made within 10 minutes of an earlier change by the same person at the business: emailed in a summary. */
    held: boolean("held").notNull().default(false),
    /** The alert whose email lists this one (itself, for that alert); null until a summary gathers it. */
    summaryOf: uuid("summary_of").references((): AnyPgColumn => ownerAlerts.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [
    check("owner_alerts_tries_check", sql`${t.tries} >= 0`),
    check("owner_alerts_stopped_check", sql`${t.stoppedBy} IS NULL OR ${t.stoppedAt} IS NOT NULL`),
    check("owner_alerts_browser_check", sql`${t.browser} IS NULL OR length(${t.browser}) <= 80`),
    check("owner_alerts_summary_check", sql`${t.summaryOf} IS NULL OR ${t.held}`),
    index("owner_alerts_next_try_idx").on(t.nextTryAt).where(sql`${t.nextTryAt} IS NOT NULL`),
    index("owner_alerts_unsent_actor_idx").on(t.actorUserId).where(sql`${t.tries} = 0`),
    index("owner_alerts_gym_idx").on(t.gymId),
    index("owner_alerts_created_idx").on(t.createdAt),
    index("owner_alerts_actor_recent_idx").on(t.gymId, t.actorUserId, t.createdAt),
    index("owner_alerts_summary_idx").on(t.summaryOf).where(sql`${t.summaryOf} IS NOT NULL`),
  ],
);

export const ownerAlertEmails = pgTable(
  "owner_alert_emails",
  {
    alertId: uuid("alert_id")
      .notNull()
      .references(() => ownerAlerts.id, { onDelete: "cascade" }),
    ownerUserId: uuid("owner_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull().unique(),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.alertId, t.ownerUserId] }), index("owner_alert_emails_owner_idx").on(t.ownerUserId)],
);
