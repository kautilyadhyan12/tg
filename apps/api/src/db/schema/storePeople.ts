// A person as RevenueCat knows them (ROADMAP Stage 5 21e-v, migration 0296): one row a person, made the first time they
// open something the app sells. `store_id` is random and shown to nobody else: with RevenueCat's public key, which is
// inside every copy of the app, whoever knows a customer's id can read and write that customer's record, and other
// members of a business see a person's KWAZO id.
import { pgTable, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import { createdAt } from "./common.js";
import { users } from "./identity.js";

export const storePeople = pgTable(
  "store_people",
  {
    userId: uuid("user_id")
      .primaryKey()
      .references(() => users.id, { onDelete: "cascade" }),
    storeId: uuid("store_id").notNull().defaultRandom(),
    /** RevenueCat's newest answer about this person that was acted on, whether or not it changed anything: an older one
     *  arriving after it is never believed. */
    answeredAt: timestamp("answered_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [unique("store_people_store_id_uq").on(t.storeId)],
);
