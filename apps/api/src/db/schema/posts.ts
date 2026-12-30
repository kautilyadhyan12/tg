// A GYM'S UPDATES (spec Part 3 §15.2, §15.3; ROADMAP 19b-i, 19b-ii-a). Mirrors
// `0071_gym_posts.sql` and `0072_member_posts.sql`, which are the record.
//
// A staff post is the gym's: its author and the member of staff who removed it are the
// only user links, both `ON DELETE set null`, so `gym_posts` is on
// `USER_LINKED_NOT_PURGED_TABLES`. A member's own post (`by_member`) is the person's and
// is deleted with their account by a statement of its own (`privacy/repo.ts`), as their
// reactions, reports and a stop on their posting are (`DIRECT_DELETE_TABLES`).
import { sql } from "drizzle-orm";
import { bigint, boolean, check, date, foreignKey, index, integer, pgTable, primaryKey, smallint, text, timestamp, unique, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { exercises } from "./catalog.js";
import { createdAt } from "./common.js";
import { users } from "./identity.js";
import { gyms } from "./tenancy.js";

export const gymPosts = pgTable(
  "gym_posts",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    gymId: uuid("gym_id")
      .notNull()
      .references(() => gyms.id, { onDelete: "cascade" }),
    authorUserId: uuid("author_user_id").references(() => users.id, { onDelete: "set null" }),
    /** The browser's key for the post: sent twice, it is one post. */
    postKey: uuid("post_key").notNull(),
    body: text("body").notNull(),
    pinnedAt: timestamp("pinned_at", { withTimezone: true }),
    createdAt: createdAt(),
    /** Removed by staff: gone for everyone, its photos and reactions deleted. */
    removedAt: timestamp("removed_at", { withTimezone: true }),
    removedByUserId: uuid("removed_by_user_id").references(() => users.id, { onDelete: "set null" }),
    /** A member's own post, as against one by the gym's staff. */
    byMember: boolean("by_member").notNull().default(false),
    /** How many photos it was made with, kept when it is removed (`0189_post_photo_count.sql`). */
    photoCount: integer("photo_count").notNull().default(0),
    /** When its fifth waiting report landed (`0077_post_hidden_at.sql`): hidden from
     *  members until staff keep or remove it. */
    hiddenAt: timestamp("hidden_at", { withTimezone: true }),
    /** When its writer asked the staff about a photo the check refused (`0294_photo_check.sql`): hidden from
     *  members until the staff allow it, whatever becomes of its reports. */
    photosAskedAt: timestamp("photos_asked_at", { withTimezone: true }),
    /** The challenge whose result this post is (`0087_challenge_result_post.sql`): who won is
     *  worked out each time it is read, never stored. One post a challenge, a removed one too. */
    challengeId: uuid("challenge_id"),
  },
  (t) => [
    unique("gym_posts_gym_id_uq").on(t.gymId, t.id),
    unique("gym_posts_post_key_uq").on(t.gymId, t.postKey),
    foreignKey({ name: "gym_posts_challenge_fk", columns: [t.gymId, t.challengeId], foreignColumns: [gymChallenges.gymId, gymChallenges.id] }).onDelete("cascade"),
    uniqueIndex("gym_posts_challenge_uq").on(t.gymId, t.challengeId).where(sql`${t.challengeId} IS NOT NULL`),
    check("gym_posts_challenge_gyms_check", sql`${t.challengeId} IS NULL OR NOT ${t.byMember}`),
    check("gym_posts_body_len_check", sql`char_length(${t.body}) <= 2000`),
    check("gym_posts_removed_not_pinned_check", sql`${t.removedAt} IS NULL OR ${t.pinnedAt} IS NULL`),
    index("gym_posts_feed_idx").on(t.gymId, t.createdAt.desc(), t.id.desc()).where(sql`${t.removedAt} IS NULL`),
    check("gym_posts_photos_asked_check", sql`${t.photosAskedAt} IS NULL OR ${t.byMember}`),
    index("gym_posts_photos_asked_idx").on(t.gymId, t.photosAskedAt).where(sql`${t.photosAskedAt} IS NOT NULL`),
    index("gym_posts_member_author_idx").on(t.authorUserId, t.gymId, t.createdAt.desc()).where(sql`${t.byMember}`),
  ],
);

/** A post's photos, in the order they are shown. The file is in the photo store under
 *  `storage_key`. */
export const gymPostPhotos = pgTable(
  "gym_post_photos",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    gymId: uuid("gym_id")
      .notNull()
      .references(() => gyms.id, { onDelete: "cascade" }),
    postId: uuid("post_id").notNull(),
    storageKey: text("storage_key").notNull(),
    contentType: text("content_type").notNull(),
    byteSize: integer("byte_size").notNull(),
    width: integer("width").notNull(),
    height: integer("height").notNull(),
    position: smallint("position").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    foreignKey({ name: "gym_post_photos_post_fk", columns: [t.gymId, t.postId], foreignColumns: [gymPosts.gymId, gymPosts.id] }).onDelete("cascade"),
    unique("gym_post_photos_storage_key_uq").on(t.storageKey),
    unique("gym_post_photos_position_uq").on(t.postId, t.position),
    check("gym_post_photos_type_check", sql`${t.contentType} IN ('image/jpeg','image/png','image/webp')`),
    check("gym_post_photos_size_check", sql`${t.byteSize} BETWEEN 1 AND 2097152`),
    check("gym_post_photos_width_check", sql`${t.width} BETWEEN 1 AND 8000`),
    check("gym_post_photos_height_check", sql`${t.height} BETWEEN 1 AND 8000`),
    check("gym_post_photos_position_check", sql`${t.position} BETWEEN 0 AND 3`),
  ],
);

/** One reaction a person a post; tapping another replaces it. */
export const gymPostReactions = pgTable(
  "gym_post_reactions",
  {
    gymId: uuid("gym_id")
      .notNull()
      .references(() => gyms.id, { onDelete: "cascade" }),
    postId: uuid("post_id").notNull(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    reaction: text("reaction").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ name: "gym_post_reactions_pk", columns: [t.postId, t.userId] }),
    foreignKey({ name: "gym_post_reactions_post_fk", columns: [t.gymId, t.postId], foreignColumns: [gymPosts.gymId, gymPosts.id] }).onDelete("cascade"),
    check("gym_post_reactions_reaction_check", sql`${t.reaction} IN ('like','love','strong','fire')`),
    index("gym_post_reactions_user_idx").on(t.userId),
  ],
);

/** One report a person a post: open until staff remove the post or keep it. */
export const gymPostReports = pgTable(
  "gym_post_reports",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    gymId: uuid("gym_id")
      .notNull()
      .references(() => gyms.id, { onDelete: "cascade" }),
    postId: uuid("post_id").notNull(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    reason: text("reason").notNull(),
    /** What the person typed beside their reason, if anything. */
    note: text("note"),
    createdAt: createdAt(),
    closedAt: timestamp("closed_at", { withTimezone: true }),
    outcome: text("outcome"),
  },
  (t) => [
    foreignKey({ name: "gym_post_reports_post_fk", columns: [t.gymId, t.postId], foreignColumns: [gymPosts.gymId, gymPosts.id] }).onDelete("cascade"),
    unique("gym_post_reports_one_each_uq").on(t.postId, t.userId),
    check("gym_post_reports_reason_check", sql`${t.reason} IN ('unkind','photo_of_someone','nudity','spam','other')`),
    check("gym_post_reports_note_check", sql`char_length(${t.note}) BETWEEN 1 AND 300`),
    check("gym_post_reports_outcome_check", sql`${t.outcome} IN ('removed','kept')`),
    check("gym_post_reports_closed_check", sql`(${t.closedAt} IS NULL) = (${t.outcome} IS NULL)`),
    index("gym_post_reports_open_idx").on(t.gymId, t.postId).where(sql`${t.closedAt} IS NULL`),
    index("gym_post_reports_user_idx").on(t.userId),
  ],
);

/** A comment on a post, or a reply one level under a comment (`0179_post_comments.sql`, which is
 *  the record). Staff's are the gym's (`ON DELETE set null`, on `USER_LINKED_NOT_PURGED_TABLES`);
 *  a member's is theirs, deleted with their account by a statement of its own (`privacy/repo.ts`). */
export const gymPostComments = pgTable(
  "gym_post_comments",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    gymId: uuid("gym_id")
      .notNull()
      .references(() => gyms.id, { onDelete: "cascade" }),
    postId: uuid("post_id").notNull(),
    parentId: uuid("parent_id"),
    replyToId: uuid("reply_to_id"),
    authorUserId: uuid("author_user_id").references(() => users.id, { onDelete: "set null" }),
    byMember: boolean("by_member").notNull(),
    commentKey: uuid("comment_key").notNull(),
    body: text("body").notNull(),
    createdAt: createdAt(),
    removedAt: timestamp("removed_at", { withTimezone: true }),
    removedByUserId: uuid("removed_by_user_id").references(() => users.id, { onDelete: "set null" }),
    hiddenAt: timestamp("hidden_at", { withTimezone: true }),
  },
  (t) => [
    unique("gym_post_comments_key_uq").on(t.gymId, t.commentKey),
    unique("gym_post_comments_gym_id_uq").on(t.gymId, t.id),
    unique("gym_post_comments_post_id_uq").on(t.gymId, t.postId, t.id),
    foreignKey({ name: "gym_post_comments_post_fk", columns: [t.gymId, t.postId], foreignColumns: [gymPosts.gymId, gymPosts.id] }).onDelete("cascade"),
    check("gym_post_comments_body_check", sql`char_length(${t.body}) BETWEEN 1 AND 1000`),
    check("gym_post_comments_reply_to_check", sql`${t.replyToId} IS NULL OR ${t.parentId} IS NOT NULL`),
    index("gym_post_comments_list_idx").on(t.gymId, t.postId, t.createdAt, t.id).where(sql`${t.parentId} IS NULL AND ${t.removedAt} IS NULL`),
    index("gym_post_comments_replies_idx").on(t.gymId, t.parentId, t.createdAt, t.id).where(sql`${t.parentId} IS NOT NULL AND ${t.removedAt} IS NULL`),
    index("gym_post_comments_parent_key_idx").on(t.gymId, t.postId, t.parentId).where(sql`${t.parentId} IS NOT NULL`),
    index("gym_post_comments_count_idx").on(t.gymId, t.postId).where(sql`${t.removedAt} IS NULL`),
    index("gym_post_comments_member_author_idx").on(t.authorUserId, t.gymId, t.createdAt).where(sql`${t.byMember}`),
    index("gym_post_comments_removed_by_idx").on(t.removedByUserId).where(sql`${t.removedByUserId} IS NOT NULL`),
    index("gym_post_comments_reply_to_idx").on(t.gymId, t.replyToId).where(sql`${t.replyToId} IS NOT NULL`),
  ],
);

/** One reaction a person a comment or reply. */
export const gymPostCommentReactions = pgTable(
  "gym_post_comment_reactions",
  {
    gymId: uuid("gym_id")
      .notNull()
      .references(() => gyms.id, { onDelete: "cascade" }),
    commentId: uuid("comment_id").notNull(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    reaction: text("reaction").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ name: "gym_post_comment_reactions_pk", columns: [t.commentId, t.userId] }),
    foreignKey({ name: "gym_post_comment_reactions_comment_fk", columns: [t.gymId, t.commentId], foreignColumns: [gymPostComments.gymId, gymPostComments.id] }).onDelete("cascade"),
    check("gym_post_comment_reactions_reaction_check", sql`${t.reaction} IN ('like','love','strong','fire')`),
    index("gym_post_comment_reactions_user_idx").on(t.userId),
  ],
);

/** One report a person a comment or reply: open until staff remove it or keep it. */
export const gymPostCommentReports = pgTable(
  "gym_post_comment_reports",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    gymId: uuid("gym_id")
      .notNull()
      .references(() => gyms.id, { onDelete: "cascade" }),
    commentId: uuid("comment_id").notNull(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    reason: text("reason").notNull(),
    note: text("note"),
    createdAt: createdAt(),
    closedAt: timestamp("closed_at", { withTimezone: true }),
    outcome: text("outcome"),
  },
  (t) => [
    foreignKey({ name: "gym_post_comment_reports_comment_fk", columns: [t.gymId, t.commentId], foreignColumns: [gymPostComments.gymId, gymPostComments.id] }).onDelete("cascade"),
    unique("gym_post_comment_reports_one_each_uq").on(t.commentId, t.userId),
    check("gym_post_comment_reports_reason_check", sql`${t.reason} IN ('unkind','nudity','spam','other')`),
    check("gym_post_comment_reports_note_check", sql`char_length(${t.note}) BETWEEN 1 AND 300`),
    check("gym_post_comment_reports_outcome_check", sql`${t.outcome} IN ('removed','kept')`),
    check("gym_post_comment_reports_closed_check", sql`(${t.closedAt} IS NULL) = (${t.outcome} IS NULL)`),
    index("gym_post_comment_reports_open_idx").on(t.gymId, t.commentId).where(sql`${t.closedAt} IS NULL`),
    index("gym_post_comment_reports_user_idx").on(t.userId),
  ],
);

/** A person a new comment is owed to as a phone notification (`0196_comment_notifications.sql`). */
export const gymPostCommentNotices = pgTable(
  "gym_post_comment_notices",
  {
    gymId: uuid("gym_id")
      .notNull()
      .references(() => gyms.id, { onDelete: "cascade" }),
    commentId: uuid("comment_id").notNull(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
    doneAt: timestamp("done_at", { withTimezone: true }),
    toldAt: timestamp("told_at", { withTimezone: true }),
    seenAt: timestamp("seen_at", { withTimezone: true }),
    /** 0198: a run took it and has not finished; past `PUSH_CLAIM_MINUTES` the next run takes it again. */
    claimedAt: timestamp("claimed_at", { withTimezone: true }),
  },
  (t) => [
    primaryKey({ name: "gym_post_comment_notices_pk", columns: [t.commentId, t.userId] }),
    foreignKey({ name: "gym_post_comment_notices_comment_fk", columns: [t.gymId, t.commentId], foreignColumns: [gymPostComments.gymId, gymPostComments.id] }).onDelete("cascade"),
    index("gym_post_comment_notices_due_idx").on(t.createdAt, t.userId, t.gymId).where(sql`${t.doneAt} IS NULL`),
    index("gym_post_comment_notices_told_idx").on(t.userId, t.gymId, t.toldAt).where(sql`${t.toldAt} IS NOT NULL`),
    index("gym_post_comment_notices_unseen_idx").on(t.userId, t.gymId).where(sql`${t.seenAt} IS NULL`),
    index("gym_post_comment_notices_done_idx").on(t.doneAt).where(sql`${t.doneAt} IS NOT NULL`),
  ],
);

/** A person the gym has stopped posting. */
export const gymPostStops = pgTable(
  "gym_post_stops",
  {
    gymId: uuid("gym_id")
      .notNull()
      .references(() => gyms.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ name: "gym_post_stops_pk", columns: [t.gymId, t.userId] }), index("gym_post_stops_user_idx").on(t.userId)],
);

/** One member has blocked another at this gym: `userId` no longer sees `blockedUserId`'s
 *  posts or reactions there. */
export const gymPostBlocks = pgTable(
  "gym_post_blocks",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    gymId: uuid("gym_id")
      .notNull()
      .references(() => gyms.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    blockedUserId: uuid("blocked_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (t) => [
    unique("gym_post_blocks_one_each_uq").on(t.gymId, t.userId, t.blockedUserId),
    check("gym_post_blocks_not_self_check", sql`${t.userId} <> ${t.blockedUserId}`),
    index("gym_post_blocks_user_idx").on(t.userId),
    index("gym_post_blocks_blocked_idx").on(t.blockedUserId),
  ],
);

/** Photo files still to be removed from the store (`0076_photo_files_to_remove.sql`): a
 *  key is here from the step that deletes its row until its file has gone. */
export const photoFilesToRemove = pgTable(
  "photo_files_to_remove",
  {
    storageKey: text("storage_key").primaryKey(),
    createdAt: createdAt(),
  },
  (t) => [index("photo_files_to_remove_created_idx").on(t.createdAt)],
);

/** A gym's events (`0078_gym_events.sql`, which is the record; spec Part 3 §15.4). The
 *  gym's own: who made one is its only user link, `ON DELETE set null`, so `gym_events` is
 *  on `USER_LINKED_NOT_PURGED_TABLES`. */
export const gymEvents = pgTable(
  "gym_events",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    gymId: uuid("gym_id")
      .notNull()
      .references(() => gyms.id, { onDelete: "cascade" }),
    /** The browser's key for the event: sent twice, it is one event. */
    eventKey: uuid("event_key").notNull(),
    name: text("name").notNull(),
    details: text("details").notNull().default(""),
    place: text("place").notNull().default(""),
    /** The gym's own clock. */
    startsOn: date("starts_on").notNull(),
    startMinute: smallint("start_minute").notNull(),
    endsOn: date("ends_on").notNull(),
    endMinute: smallint("end_minute").notNull(),
    /** The instants those were, in the gym's time zone, when the event was saved. */
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
    endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
    /** How many people fit; null is no limit. */
    places: integer("places"),
    posterId: uuid("poster_id"),
    posterKey: text("poster_key"),
    posterType: text("poster_type"),
    posterBytes: integer("poster_bytes"),
    posterWidth: integer("poster_width"),
    posterHeight: integer("poster_height"),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    createdByUserId: uuid("created_by_user_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("gym_events_gym_id_uq").on(t.gymId, t.id),
    unique("gym_events_event_key_uq").on(t.gymId, t.eventKey),
    unique("gym_events_poster_key_uq").on(t.posterKey),
    check("gym_events_name_check", sql`char_length(${t.name}) BETWEEN 1 AND 80`),
    check("gym_events_details_check", sql`char_length(${t.details}) <= 1000`),
    check("gym_events_place_check", sql`char_length(${t.place}) <= 120`),
    check("gym_events_minutes_check", sql`${t.startMinute} BETWEEN 0 AND 1439 AND ${t.endMinute} BETWEEN 0 AND 1439`),
    check("gym_events_order_check", sql`${t.endsAt} > ${t.startsAt}`),
    check("gym_events_places_check", sql`${t.places} IS NULL OR ${t.places} BETWEEN 1 AND 10000`),
    check(
      "gym_events_poster_whole_check",
      sql`num_nulls(${t.posterId}, ${t.posterKey}, ${t.posterType}, ${t.posterBytes}, ${t.posterWidth}, ${t.posterHeight}) IN (0, 6)`,
    ),
    check("gym_events_poster_type_check", sql`${t.posterType} IS NULL OR ${t.posterType} IN ('image/jpeg','image/png','image/webp')`),
    check("gym_events_poster_size_check", sql`${t.posterBytes} IS NULL OR ${t.posterBytes} BETWEEN 1 AND 2097152`),
    check("gym_events_poster_width_check", sql`${t.posterWidth} IS NULL OR ${t.posterWidth} BETWEEN 1 AND 8000`),
    check("gym_events_poster_height_check", sql`${t.posterHeight} IS NULL OR ${t.posterHeight} BETWEEN 1 AND 8000`),
    index("gym_events_coming_idx").on(t.gymId, t.endsAt),
  ],
);

/** One person's place at one event (`0080_gym_event_places.sql`, which is the record; spec
 *  Part 3 §15.4). The migration also holds `(gym_id, entry_id)` → the record, ON DELETE
 *  SET NULL (entry_id). `seq` is the waitlist's order. On `gym_class_bookings`' footing in
 *  `USER_LINKED_NOT_PURGED_TABLES`. */
export const gymEventPlaces = pgTable(
  "gym_event_places",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    seq: bigint("seq", { mode: "number" }).notNull().generatedAlwaysAsIdentity(),
    gymId: uuid("gym_id")
      .notNull()
      .references(() => gyms.id, { onDelete: "cascade" }),
    eventId: uuid("event_id").notNull(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    entryId: uuid("entry_id"),
    status: text("status").notNull(),
    requestKey: uuid("request_key").notNull(),
    /** The request that claimed the place from the waitlist, where a person did. */
    claimKey: uuid("claim_key"),
    createdAt: createdAt(),
    comingAt: timestamp("coming_at", { withTimezone: true }),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    /** 0194: what the person on this row is owed and not yet told on their phone (ROADMAP Stage 5
     *  18b-ii-a): `yours`, moved off the waitlist into the place, or `free`, a place is free to claim. */
    pushDue: text("push_due"),
    pushDueAt: timestamp("push_due_at", { withTimezone: true }),
    /** 0194: which free place the person was last owed a notice for, so one is never told twice. */
    pushOccasion: text("push_occasion"),
    /** 0194: when the person was last told about this class or event: a free place again within the hour is not told. */
    pushToldAt: timestamp("push_told_at", { withTimezone: true }),
    /** 0198: a run took the notice and has not finished; past `PUSH_CLAIM_MINUTES` the next run takes it again. */
    pushClaimedAt: timestamp("push_claimed_at", { withTimezone: true }),
  },
  (t) => [
    foreignKey({ name: "gym_event_places_event_fk", columns: [t.gymId, t.eventId], foreignColumns: [gymEvents.gymId, gymEvents.id] }).onDelete("cascade"),
    unique("gym_event_places_request_uq").on(t.gymId, t.requestKey),
    unique("gym_event_places_claim_uq").on(t.gymId, t.claimKey),
    check("gym_event_places_status_check", sql`${t.status} IN ('coming','waitlisted','cancelled')`),
    check("gym_event_places_coming_check", sql`${t.status} <> 'coming' OR ${t.comingAt} IS NOT NULL`),
    check("gym_event_places_cancelled_check", sql`(${t.status} = 'cancelled') = (${t.cancelledAt} IS NOT NULL)`),
    check("gym_event_places_push_due_check", sql`${t.pushDue} IS NULL OR (${t.pushDue} IN ('yours','free') AND ${t.pushDueAt} IS NOT NULL)`),
    index("gym_event_places_push_idx").on(t.pushDueAt).where(sql`${t.pushDue} IS NOT NULL`),
    uniqueIndex("gym_event_places_live_uq")
      .on(t.eventId, t.userId)
      .where(sql`${t.status} IN ('coming','waitlisted')`),
    index("gym_event_places_event_idx").on(t.gymId, t.eventId, t.status, t.seq),
    index("gym_event_places_user_idx").on(t.userId, t.gymId),
    index("gym_event_places_entry_idx").on(t.gymId, t.entryId).where(sql`${t.entryId} IS NOT NULL`),
  ],
);

/** A gym's challenges (`0082_gym_challenges.sql`, which is the record; spec Part 3 §15.6).
 *  The gym's own: who made one is its only user link, `ON DELETE set null`, so
 *  `gym_challenges` is on `USER_LINKED_NOT_PURGED_TABLES`. */
export const gymChallenges = pgTable(
  "gym_challenges",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    gymId: uuid("gym_id")
      .notNull()
      .references(() => gyms.id, { onDelete: "cascade" }),
    /** The browser's key for the challenge: sent twice, it is one challenge. */
    challengeKey: uuid("challenge_key").notNull(),
    name: text("name").notNull(),
    details: text("details").notNull().default(""),
    prize: text("prize").notNull().default(""),
    /** What it is about, from the list (`challengeSubjects.ts`; `0118`). */
    subject: text("subject").notNull(),
    /** The number the app counts for it; null where the staff count. */
    measure: text("measure"),
    /** 'app' · 'staff'. */
    countedBy: text("counted_by").notNull(),
    /** Days on the gym's own calendar, both counted. */
    startsOn: date("starts_on").notNull(),
    endsOn: date("ends_on").notNull(),
    /** The number to reach; null where the most wins. */
    target: integer("target"),
    who: text("who").notNull(),
    /** Where the staff count: its word for what is counted, and whether the lowest wins. */
    unit: text("unit").notNull().default(""),
    lowestWins: boolean("lowest_wins").notNull().default(false),
    /** 'none' alone · 'staff' the staff put people in teams · 'members' people pick (`0086`). */
    teams: text("teams").notNull().default("none"),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    /** When who reached the number, or came in the first three, was written down (`0307`); null until then. */
    finishersAt: timestamp("finishers_at", { withTimezone: true }),
    createdByUserId: uuid("created_by_user_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("gym_challenges_gym_id_uq").on(t.gymId, t.id),
    unique("gym_challenges_key_uq").on(t.gymId, t.challengeKey),
    check("gym_challenges_name_check", sql`char_length(${t.name}) BETWEEN 1 AND 80`),
    check("gym_challenges_details_check", sql`char_length(${t.details}) <= 500`),
    check("gym_challenges_prize_check", sql`char_length(${t.prize}) <= 120`),
    check("gym_challenges_subject_check", sql`${t.subject} ~ '^[a-z][a-z_]{0,39}$' AND (${t.measure} IS NULL OR ${t.measure} ~ '^[a-z][a-z_]{0,39}$')`),
    check("gym_challenges_counted_by_check", sql`${t.countedBy} IN ('app','staff') AND (${t.countedBy} = 'staff') = (${t.measure} IS NULL)`),
    check("gym_challenges_who_check", sql`${t.who} IN ('everyone','joined')`),
    check("gym_challenges_days_check", sql`${t.endsOn} >= ${t.startsOn} AND ${t.endsOn} - ${t.startsOn} < 366`),
    check(
      "gym_challenges_target_check",
      sql`${t.target} IS NULL OR (${t.target} BETWEEN 1 AND 1000000 AND (${t.measure} IS DISTINCT FROM 'days' OR ${t.teams} <> 'none' OR ${t.target} <= ${t.endsOn} - ${t.startsOn} + 1))`,
    ),
    check("gym_challenges_teams_check", sql`${t.teams} IN ('none','staff','members')`),
    check("gym_challenges_unit_check", sql`char_length(${t.unit}) <= 30 AND (${t.countedBy} = 'staff') = (${t.unit} <> '')`),
    check("gym_challenges_lowest_check", sql`NOT ${t.lowestWins} OR (${t.countedBy} = 'staff' AND ${t.target} IS NULL)`),
    index("gym_challenges_ends_idx").on(t.gymId, t.endsOn),
  ],
);

/** Who joined a challenge people join (`0082_gym_challenges.sql`). The person's own
 *  choice: deleted with their account (`DIRECT_DELETE_TABLES`). */
export const gymChallengePeople = pgTable(
  "gym_challenge_people",
  {
    gymId: uuid("gym_id")
      .notNull()
      .references(() => gyms.id, { onDelete: "cascade" }),
    challengeId: uuid("challenge_id").notNull(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    joinedAt: timestamp("joined_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ name: "gym_challenge_people_pk", columns: [t.challengeId, t.userId] }),
    foreignKey({ name: "gym_challenge_people_challenge_fk", columns: [t.gymId, t.challengeId], foreignColumns: [gymChallenges.gymId, gymChallenges.id] }).onDelete("cascade"),
    index("gym_challenge_people_user_idx").on(t.userId),
  ],
);

/** The exercise a challenge is about, picked from the library (`0120_challenge_exercises.sql`;
 *  spec Part 3 §15.10.2): one row a challenge about an exercise. The gym's own. */
export const gymChallengeExercises = pgTable(
  "gym_challenge_exercises",
  {
    gymId: uuid("gym_id").notNull(),
    challengeId: uuid("challenge_id").notNull(),
    exerciseId: uuid("exercise_id").notNull(),
  },
  (t) => [
    primaryKey({ name: "gym_challenge_exercises_pk", columns: [t.challengeId, t.exerciseId] }),
    foreignKey({ name: "gym_challenge_exercises_exercise_fk", columns: [t.exerciseId], foreignColumns: [exercises.id] }),
    foreignKey({ name: "gym_challenge_exercises_challenge_fk", columns: [t.gymId, t.challengeId], foreignColumns: [gymChallenges.gymId, gymChallenges.id] }).onDelete("cascade"),
  ],
);

/** A person's number in a challenge of the gym's own count, typed by staff
 *  (`0082_gym_challenges.sql`). About the person: deleted with their account
 *  (`DIRECT_DELETE_TABLES`). */
export const gymChallengeScores = pgTable(
  "gym_challenge_scores",
  {
    gymId: uuid("gym_id")
      .notNull()
      .references(() => gyms.id, { onDelete: "cascade" }),
    challengeId: uuid("challenge_id").notNull(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    value: integer("value").notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ name: "gym_challenge_scores_pk", columns: [t.challengeId, t.userId] }),
    foreignKey({ name: "gym_challenge_scores_challenge_fk", columns: [t.gymId, t.challengeId], foreignColumns: [gymChallenges.gymId, gymChallenges.id] }).onDelete("cascade"),
    check("gym_challenge_scores_value_check", sql`${t.value} BETWEEN 1 AND 1000000`),
    index("gym_challenge_scores_user_idx").on(t.userId),
  ],
);

/** Who reached the number, or finished in the first three, of a challenge that has ended (`0307_rewards.sql`; ROADMAP 45a):
 *  the person's Gym Challenges badge. About the person: deleted with their account (`DIRECT_DELETE_TABLES`). */
export const gymChallengeFinishes = pgTable(
  "gym_challenge_finishes",
  {
    gymId: uuid("gym_id")
      .notNull()
      .references(() => gyms.id, { onDelete: "cascade" }),
    challengeId: uuid("challenge_id").notNull(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ name: "gym_challenge_finishes_pk", columns: [t.challengeId, t.userId] }),
    foreignKey({ name: "gym_challenge_finishes_challenge_fk", columns: [t.gymId, t.challengeId], foreignColumns: [gymChallenges.gymId, gymChallenges.id] }).onDelete("cascade"),
    index("gym_challenge_finishes_user_idx").on(t.userId),
  ],
);

/** A challenge's teams, in the gym's order (`0086_challenge_teams.sql`, which is the
 *  record). The gym's own: no user link. */
export const gymChallengeTeams = pgTable(
  "gym_challenge_teams",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    gymId: uuid("gym_id")
      .notNull()
      .references(() => gyms.id, { onDelete: "cascade" }),
    challengeId: uuid("challenge_id").notNull(),
    name: text("name").notNull(),
    position: integer("position").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    foreignKey({ name: "gym_challenge_teams_challenge_fk", columns: [t.gymId, t.challengeId], foreignColumns: [gymChallenges.gymId, gymChallenges.id] }).onDelete("cascade"),
    unique("gym_challenge_teams_of_uq").on(t.challengeId, t.id),
    check("gym_challenge_teams_name_check", sql`char_length(${t.name}) BETWEEN 1 AND 160`),
    check("gym_challenge_teams_position_check", sql`${t.position} BETWEEN 0 AND 7`),
    index("gym_challenge_teams_challenge_idx").on(t.gymId, t.challengeId),
  ],
);

/** Who is in which team (`0086_challenge_teams.sql`). About the person: deleted with
 *  their account (`DIRECT_DELETE_TABLES`). */
export const gymChallengeTeamPeople = pgTable(
  "gym_challenge_team_people",
  {
    gymId: uuid("gym_id")
      .notNull()
      .references(() => gyms.id, { onDelete: "cascade" }),
    challengeId: uuid("challenge_id").notNull(),
    teamId: uuid("team_id").notNull(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ name: "gym_challenge_team_people_pk", columns: [t.challengeId, t.userId] }),
    foreignKey({ name: "gym_challenge_team_people_challenge_fk", columns: [t.gymId, t.challengeId], foreignColumns: [gymChallenges.gymId, gymChallenges.id] }).onDelete("cascade"),
    foreignKey({ name: "gym_challenge_team_people_team_fk", columns: [t.challengeId, t.teamId], foreignColumns: [gymChallengeTeams.challengeId, gymChallengeTeams.id] }).onDelete("cascade"),
    index("gym_challenge_team_people_user_idx").on(t.userId),
    index("gym_challenge_team_people_team_idx").on(t.teamId),
  ],
);
