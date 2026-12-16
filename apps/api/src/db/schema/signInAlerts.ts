// An email when an account signs in on a new browser or phone (migration 0267; rulings/2026-12-06-new-sign-in-alert.md):
// the browsers each account has used, by the SHA-256 of the browser's own random key, and each alert sent, with the
// SHA-256 of its link.
import { sql } from "drizzle-orm";
import { check, index, pgTable, primaryKey, smallint, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { citext, createdAt } from "./common.js";
import { users } from "./identity.js";

export const knownBrowsers = pgTable(
  "known_browsers",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    keyHash: text("key_hash").notNull(),
    firstSeenAt: timestamp("first_seen_at", { withTimezone: true }).notNull().defaultNow(),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.keyHash] }),
    check("known_browsers_key_hash_check", sql`${t.keyHash} ~ '^[0-9a-f]{64}$'`),
    index("known_browsers_last_seen_idx").on(t.lastSeenAt),
  ],
);

export const signInAlerts = pgTable(
  "sign_in_alerts",
  {
    id: uuid("id").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** The browser or phone it is about, so No can forget it. */
    keyHash: text("key_hash").notNull(),
    client: text("client").notNull(),
    method: text("method").notNull(),
    device: text("device"),
    /** The address the account had when it signed in, where the email goes. */
    sentTo: citext("sent_to"),
    tokenHash: text("token_hash").notNull().unique(),
    tries: smallint("tries").notNull().default(0),
    nextTryAt: timestamp("next_try_at", { withTimezone: true }),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    linkUntil: timestamp("link_until", { withTimezone: true }).notNull(),
    stoppedAt: timestamp("stopped_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    check("sign_in_alerts_client_check", sql`${t.client} IN ('web','phone')`),
    check("sign_in_alerts_method_check", sql`${t.method} IN ('code','google','apple')`),
    check("sign_in_alerts_device_check", sql`${t.device} IS NULL OR length(${t.device}) <= 80`),
    check("sign_in_alerts_tries_check", sql`${t.tries} >= 0`),
    index("sign_in_alerts_next_try_idx").on(t.nextTryAt).where(sql`${t.nextTryAt} IS NOT NULL`),
    index("sign_in_alerts_user_idx").on(t.userId, t.createdAt),
    index("sign_in_alerts_created_idx").on(t.createdAt),
  ],
);
