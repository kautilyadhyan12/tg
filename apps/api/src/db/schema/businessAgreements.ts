// A business's acceptance of KWAZO's Business Terms and Data Processing Agreement (ROADMAP Stage 4 item 15c). Mirrors
// `0259_business_agreements.sql`.
//
// One row for each document and version a business accepted, with the owner who accepted it and when. The first
// acceptance of a version is the business's; the unique key keeps it.
import { sql } from "drizzle-orm";
import { check, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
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
