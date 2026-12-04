// A business's acceptance of KWAZO's Business Terms and Data Processing Agreement (ROADMAP Stage 4 item 15c). Mirrors
// `0259_business_agreements.sql`; and the emails about a new version (15d).
//
// One row for each document and version a business accepted, with the owner who accepted it and when. The first
// acceptance of a version is the business's; the unique key keeps it.
import { sql } from "drizzle-orm";
import { check, date, integer, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import { users } from "./identity.js";
import { gyms } from "./tenancy.js";

export const gymBusinessAgreements = pgTable(
  "gym_business_agreements",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    gymId: uuid("gym_id")
      .notNull()
      .references(() => gyms.id, { onDelete: "cascade" }),
    /** `business_terms` or `data_agreement` (`BUSINESS_DOCUMENTS` in `@app/shared`). */
    document: text("document").notNull(),
    version: text("version").notNull(),
    /** The owner who accepted. A deleted account is a tombstone, so the link stays. */
    acceptedBy: uuid("accepted_by")
      .notNull()
      .references(() => users.id),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("gym_business_agreements_version_key").on(t.gymId, t.document, t.version),
    check("gym_business_agreements_document_check", sql`${t.document} IN ('business_terms','data_agreement')`),
    check("gym_business_agreements_version_check", sql`${t.version} ~ '^[0-9]{1,4}(\.[0-9]{1,4})?$'`),
  ],
);

// The email to a business's owners about a new version of a document it accepted an earlier version of (ROADMAP Stage 4
// item 15d). Mirrors `0261_business_notices.sql`.
//
// One row for each business, document and version. A run claims the row before it emails, so a second run, or a retry,
// never emails again; an email that went to nobody gives the claim back. `takes_effect_on` is the day the email names:
// the new version applies to this business from then on.
export const gymBusinessNotices = pgTable(
  "gym_business_notices",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    gymId: uuid("gym_id")
      .notNull()
      .references(() => gyms.id, { onDelete: "cascade" }),
    document: text("document").notNull(),
    version: text("version").notNull(),
    /** When a run took it to send, by the database's clock. */
    claimedAt: timestamp("claimed_at", { withTimezone: true }).notNull(),
    /** The day the email names, in the business's own time zone. */
    takesEffectOn: date("takes_effect_on").notNull(),
    /** When the email went to at least one owner; null while it is being sent. */
    sentAt: timestamp("sent_at", { withTimezone: true }),
    /** How many owners it went to. The addresses are never kept. */
    recipients: integer("recipients"),
    /** The owners it did not reach while it reached another, by account id: emailed the same day by a later run while
     *  it is still 30 days or more away, then forgotten. */
    retryOwnerIds: uuid("retry_owner_ids").array().notNull().default(sql`'{}'`),
  },
  (t) => [
    unique("gym_business_notices_version_key").on(t.gymId, t.document, t.version),
    check("gym_business_notices_document_check", sql`${t.document} IN ('business_terms','data_agreement')`),
    check("gym_business_notices_version_check", sql`${t.version} ~ '^[0-9]{1,4}(\.[0-9]{1,4})?$'`),
    check("gym_business_notices_sent_check", sql`(${t.sentAt} IS NULL) = (${t.recipients} IS NULL) AND (${t.recipients} IS NULL OR ${t.recipients} > 0)`),
    check("gym_business_notices_retry_check", sql`${t.sentAt} IS NOT NULL OR cardinality(${t.retryOwnerIds}) = 0`),
  ],
);
