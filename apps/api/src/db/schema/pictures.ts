// A PERSON'S OWN PICTURE (ROADMAP Stage 5 items 44d, 44e). Mirrors `0291_person_pictures.sql`, `0294_photo_check.sql` and
// `0295_picture_keys.sql`, which are the record.
//
// The picture is the person's, one each, and is shown at every business they belong to. A report of it, and its being
// hidden while the staff decide, are one business's: another's members go on seeing it.
import { sql } from "drizzle-orm";
import { check, index, integer, pgTable, primaryKey, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import { createdAt } from "./common.js";
import { users } from "./identity.js";
import { gyms } from "./tenancy.js";

export const userPictures = pgTable(
  "user_pictures",
  {
    id: uuid("id").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** The phone's key for the picture: sent twice, it is one picture. */
    pictureKey: uuid("picture_key").notNull(),
    storageKey: text("storage_key").notNull(),
    contentType: text("content_type").notNull(),
    byteSize: integer("byte_size").notNull(),
    width: integer("width").notNull(),
    height: integer("height").notNull(),
    /** When its person asked the staff about it, the check having refused it (44e): shown at a business only once its own
     *  staff allow it (`userPictureAllows`). Null for one the check passed. */
    askedAt: timestamp("asked_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    unique("user_pictures_user_uq").on(t.userId),
    unique("user_pictures_storage_key_uq").on(t.storageKey),
    check("user_pictures_type_check", sql`${t.contentType} IN ('image/jpeg','image/png','image/webp')`),
    check("user_pictures_size_check", sql`${t.byteSize} BETWEEN 1 AND 204800`),
    check("user_pictures_width_check", sql`${t.width} BETWEEN 1 AND 512`),
    check("user_pictures_height_check", sql`${t.height} BETWEEN 1 AND 512`),
  ],
);

/** The phone's key of every picture a person has had, one since removed too: a late copy of the request that added it does not
 *  bring it back. */
export const userPictureKeys = pgTable(
  "user_picture_keys",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    pictureKey: uuid("picture_key").notNull(),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ name: "user_picture_keys_pk", columns: [t.userId, t.pictureKey] })],
);

/** One report a person a picture at one business: open until its staff keep the picture or remove it. Kept by whose picture it
 *  is, so that it stands when they change it; `pictureId` is the one that was reported, which may be gone. */
export const userPictureReports = pgTable(
  "user_picture_reports",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    gymId: uuid("gym_id")
      .notNull()
      .references(() => gyms.id, { onDelete: "cascade" }),
    personUserId: uuid("person_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    pictureId: uuid("picture_id").notNull(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    reason: text("reason").notNull(),
    note: text("note"),
    createdAt: createdAt(),
    closedAt: timestamp("closed_at", { withTimezone: true }),
  },
  (t) => [
    unique("user_picture_reports_one_each_uq").on(t.gymId, t.pictureId, t.userId),
    check("user_picture_reports_reason_check", sql`${t.reason} IN ('unkind','photo_of_someone','nudity','spam','other')`),
    check("user_picture_reports_note_check", sql`char_length(${t.note}) BETWEEN 1 AND 300`),
    index("user_picture_reports_open_idx").on(t.gymId, t.personUserId).where(sql`${t.closedAt} IS NULL`),
    index("user_picture_reports_person_idx").on(t.personUserId),
    index("user_picture_reports_user_idx").on(t.userId),
  ],
);

/** A business whose staff have allowed a picture the check refused. */
export const userPictureAllows = pgTable(
  "user_picture_allows",
  {
    gymId: uuid("gym_id")
      .notNull()
      .references(() => gyms.id, { onDelete: "cascade" }),
    pictureId: uuid("picture_id")
      .notNull()
      .references(() => userPictures.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ name: "user_picture_allows_pk", columns: [t.gymId, t.pictureId] }), index("user_picture_allows_picture_idx").on(t.pictureId)],
);

/** A person whose picture enough of a business's members have reported: hidden from them, whichever picture it is now, until
 *  its staff decide. */
export const userPictureHolds = pgTable(
  "user_picture_holds",
  {
    gymId: uuid("gym_id")
      .notNull()
      .references(() => gyms.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ name: "user_picture_holds_pk", columns: [t.gymId, t.userId] }), index("user_picture_holds_user_idx").on(t.userId)],
);
