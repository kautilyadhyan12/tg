// A GYM'S MESSAGES TO A MEMBER (spec Part 3 §16.1; ROADMAP 20a). Mirrors
// `0088_gym_member_messages.sql`, which is the record.
//
// About the person: deleted with their account (`DIRECT_DELETE_TABLES`) and exported.
// `gym_group_messages` and `gym_member_messages_off` mirror `0092_group_messages.sql`;
// `gym_message_settings` mirrors `0095_gym_message_settings.sql`. `0096_class_reminder.sql`
// adds the `class_reminder` kind to each list and `hours` to a gym's settings;
// `0113_review_message.sql` the `review` kind, `visits` and `link` to a gym's settings, and
// `link` to a message; `0240_card_requests.sql` the `card_request` kind; `0284_ready_made_messages.sql` a group
// message's `kind` and `gym_ready_made_messages`.
import { sql } from "drizzle-orm";
import { boolean, check, date, index, integer, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { users } from "./identity.js";
import { gyms } from "./tenancy.js";

export const gymMemberMessages = pgTable(
  "gym_member_messages",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    gymId: uuid("gym_id")
      .notNull()
      .references(() => gyms.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    /** One message is ever sent for (gym, person, kind, occasion). */
    occasion: text("occasion").notNull(),
    /** The words as sent. */
    body: text("body").notNull(),
    /** Where its button goes: the gym's review link, as it was when sent. */
    link: text("link"),
    /** The gym's own date it was sent on. */
    gymDay: date("gym_day").notNull(),
    sentAt: timestamp("sent_at", { withTimezone: true }).notNull().defaultNow(),
    readAt: timestamp("read_at", { withTimezone: true }),
    /** Out of the inbox from here on; the row stays, so the occasion is not sent again. */
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    /** 0192: when it was handed to the phone notifications, or needed none. */
    pushDoneAt: timestamp("push_done_at", { withTimezone: true }),
    /** 0198: a run took it and has not finished; past `PUSH_CLAIM_MINUTES` the next run takes it again. */
    pushClaimedAt: timestamp("push_claimed_at", { withTimezone: true }),
  },
  (t) => [
    index("gym_member_messages_push_idx").on(t.sentAt).where(sql`${t.pushDoneAt} IS NULL`),
    uniqueIndex("gym_member_messages_occasion_uq").on(t.gymId, t.userId, t.kind, t.occasion),
    index("gym_member_messages_inbox_idx").on(t.userId, t.gymId, t.sentAt.desc()),
    check(
      "gym_member_messages_kind_check",
      sql`${t.kind} IN ('payment_overdue','membership_ending','trial_ending','trial_check_in','welcome','birthday','milestone','miss_you','review','class_reminder','group','referral_gift','card_request')`,
    ),
    check("gym_member_messages_occasion_check", sql`length(${t.occasion}) BETWEEN 1 AND 80`),
    check("gym_member_messages_body_check", sql`length(${t.body}) BETWEEN 1 AND 500`),
    check("gym_member_messages_expires_check", sql`${t.expiresAt} > ${t.sentAt}`),
    check(
      "gym_member_messages_link_check",
      sql`${t.link} IS NULL OR (${t.kind} = 'review' AND length(${t.link}) BETWEEN 9 AND 500 AND ${t.link} LIKE 'https://%')`,
    ),
  ],
);

/** A message staff typed for the people they chose (ROADMAP 20f-i). Each person's copy is a
 *  `gym_member_messages` row of kind `group` whose occasion is this row's id. */
export const gymGroupMessages = pgTable(
  "gym_group_messages",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    gymId: uuid("gym_id")
      .notNull()
      .references(() => gyms.id, { onDelete: "cascade" }),
    /** The gym's record of who sent it, kept when their account goes. */
    sentBy: uuid("sent_by").references(() => users.id, { onDelete: "set null" }),
    body: text("body").notNull(),
    gymDay: date("gym_day").notNull(),
    sentAt: timestamp("sent_at", { withTimezone: true }).notNull().defaultNow(),
    people: integer("people").notNull(),
    /** Written to one person from the At risk list (0098): not one of the day's messages
     *  to groups. */
    onePerson: boolean("one_person").notNull().default(false),
    /** Made once for the box it was sent from: the same press again sends nothing more. */
    sendKey: uuid("send_key").notNull(),
    /** A `notice` always goes; `news` (an offer or greeting) counts towards a member's three
     *  a week from this gym (0284). NULL for a message sent before 0284: counted as news, shown
     *  with no kind. */
    kind: text("kind"),
  },
  (t) => [
    uniqueIndex("gym_group_messages_key_uq").on(t.gymId, t.sendKey),
    index("gym_group_messages_day_idx").on(t.gymId, t.gymDay),
    check("gym_group_messages_body_check", sql`length(${t.body}) BETWEEN 1 AND 500`),
    check("gym_group_messages_people_check", sql`${t.people} >= 1`),
    check("gym_group_messages_kind_check", sql`${t.kind} IN ('notice','news')`),
  ],
);

/** A business's own ready-made message (0284; ROADMAP 28c): words saved under a title, with
 *  their kind, for the Send message box. One title once a business. */
export const gymReadyMadeMessages = pgTable(
  "gym_ready_made_messages",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    gymId: uuid("gym_id")
      .notNull()
      .references(() => gyms.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    kind: text("kind").notNull(),
    body: text("body").notNull(),
    /** The business's record of who saved it, kept when their account goes. */
    savedBy: uuid("saved_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("gym_ready_made_messages_kind_check", sql`${t.kind} IN ('notice','news')`),
    check("gym_ready_made_messages_title_check", sql`char_length(${t.title}) BETWEEN 1 AND 60`),
    check("gym_ready_made_messages_body_check", sql`char_length(${t.body}) BETWEEN 1 AND 500`),
    uniqueIndex("gym_ready_made_messages_title_uq").on(t.gymId, sql`lower(${t.title})`),
  ],
);

/** A kind of message a person has switched off at one gym. About the person: deleted with
 *  their account and exported. */
export const gymMemberMessagesOff = pgTable(
  "gym_member_messages_off",
  {
    gymId: uuid("gym_id")
      .notNull()
      .references(() => gyms.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ name: "gym_member_messages_off_pk", columns: [t.gymId, t.userId, t.kind] }),
    check(
      "gym_member_messages_off_kind_check",
      sql`${t.kind} IN ('membership_ending','trial_ending','trial_check_in','welcome','birthday','milestone','miss_you','review','class_reminder','group')`,
    ),
  ],
);

/** The last day, on the gym's own calendar, on which the sender read everybody in the gym
 *  (ROADMAP 20b-i). Removed when the gym changes its settings. */
export const gymMessageDays = pgTable("gym_message_days", {
  gymId: uuid("gym_id")
    .primaryKey()
    .references(() => gyms.id, { onDelete: "cascade" }),
  day: date("day").notNull(),
});

/** A gym's own settings for one kind of automatic message (ROADMAP 20b-i). The gym's, not
 *  about a person. A kind with no row has its starting values. */
export const gymMessageSettings = pgTable(
  "gym_message_settings",
  {
    gymId: uuid("gym_id")
      .notNull()
      .references(() => gyms.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    isOn: boolean("is_on").notNull().default(true),
    /** The gym's one line of its own under this kind's fixed words. */
    ownLine: text("own_line"),
    days: integer("days"),
    milestones: integer("milestones").array(),
    /** The class reminder's number: hours before the start. */
    hours: integer("hours"),
    /** Ask for a review: the visits before it asks, and the gym's review link. */
    visits: integer("visits"),
    link: text("link"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ name: "gym_message_settings_pk", columns: [t.gymId, t.kind] }),
    check(
      "gym_message_settings_kind_check",
      sql`${t.kind} IN ('payment_overdue','membership_ending','trial_ending','trial_check_in','welcome','birthday','milestone','miss_you','review','class_reminder')`,
    ),
    check("gym_message_settings_own_line_check", sql`${t.ownLine} IS NULL OR length(${t.ownLine}) BETWEEN 1 AND 140`),
    check("gym_message_settings_days_check", sql`${t.days} IS NULL OR ${t.days} BETWEEN 1 AND 90`),
    check("gym_message_settings_hours_check", sql`${t.hours} IS NULL OR ${t.hours} BETWEEN 1 AND 48`),
    check("gym_message_settings_visits_check", sql`${t.visits} IS NULL OR (${t.kind} = 'review' AND ${t.visits} BETWEEN 1 AND 1000)`),
    check(
      "gym_message_settings_link_check",
      sql`${t.link} IS NULL OR (${t.kind} = 'review' AND length(${t.link}) BETWEEN 9 AND 500 AND ${t.link} LIKE 'https://%')`,
    ),
    check(
      "gym_message_settings_milestones_check",
      sql`${t.milestones} IS NULL OR (cardinality(${t.milestones}) BETWEEN 1 AND 10 AND 1 <= ALL (${t.milestones}))`,
    ),
  ],
);
