// Extra photo scans bought in the app (ROADMAP Stage 5 21i-i, migration 0280). A ledger, never a bare number: a row
// for each pack bought (`scan_packs`, once by the store's purchase) and a row for each extra scan used
// (`scan_pack_uses`, beside the scan's own `metered_uses` row, which takes it with it when a failed scan is given
// back). What a person has left is the packs' scans, less what a refund took back, less the scans used.
import { sql } from "drizzle-orm";
import { boolean, check, index, integer, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import { createdAt } from "./common.js";
import { users } from "./identity.js";
import { meteredUses } from "./metering.js";

export const scanPacks = pgTable(
  "scan_packs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    provider: text("provider").notNull(),
    /** RevenueCat's own id for the purchase: one purchase gives its scans once. */
    purchaseRef: text("purchase_ref").notNull(),
    /** The RevenueCat record it was read from (its `original_app_user_id`): one record is one person's. */
    recordId: text("record_id").notNull(),
    productId: text("product_id").notNull(),
    store: text("store").notNull(),
    /** A store tester's purchase (Google's test cards): it gives the scans, and takes no money. */
    sandbox: boolean("sandbox").notNull(),
    scans: integer("scans").notNull(),
    /** Unused scans a refund took back; 0 while it is not refunded. */
    takenBack: integer("taken_back").notNull().default(0),
    boughtAt: timestamp("bought_at", { withTimezone: true }).notNull(),
    /** When RevenueCat answered the read that gave it: an older answer never takes it back. */
    answeredAt: timestamp("answered_at", { withTimezone: true }).notNull(),
    refundedAt: timestamp("refunded_at", { withTimezone: true }),
    /** When RevenueCat answered the read that found it gone: an older answer never brings it back. */
    refundAnsweredAt: timestamp("refund_answered_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    unique("scan_packs_purchase_uq").on(t.provider, t.purchaseRef),
    check("scan_packs_provider_check", sql`${t.provider} = 'revenuecat'`),
    check("scan_packs_store_check", sql`${t.store} IN ('play_store','app_store')`),
    check("scan_packs_scans_check", sql`${t.scans} > 0`),
    check("scan_packs_taken_back_check", sql`${t.takenBack} BETWEEN 0 AND ${t.scans}`),
    check(
      "scan_packs_refund_check",
      sql`(${t.refundedAt} IS NULL AND ${t.refundAnsweredAt} IS NULL AND ${t.takenBack} = 0) OR (${t.refundedAt} IS NOT NULL AND ${t.refundAnsweredAt} IS NOT NULL)`,
    ),
    index("scan_packs_user_idx").on(t.userId, t.createdAt),
    index("scan_packs_record_idx").on(t.recordId),
  ],
);

export const scanPackUses = pgTable(
  "scan_pack_uses",
  {
    meteredUseId: uuid("metered_use_id")
      .primaryKey()
      .references(() => meteredUses.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("scan_pack_uses_user_idx").on(t.userId)],
);
