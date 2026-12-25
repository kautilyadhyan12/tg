// A GYM'S LEADS (spec Part 3 §16.3; ROADMAP Stage 2 item 20c-i). Mirrors
// `0046_gym_leads.sql` and `0047_lead_follow_ups.sql`, which are the record.
//
// People who asked about the gym and have not joined. Held for the gym, like the
// member list: the only user link is which member of staff added the lead, so the
// table is on `USER_LINKED_NOT_PURGED_TABLES`, and a closed gym's leads are deleted
// with its list (`archiveSweep.ts`).
import { sql } from "drizzle-orm";
import { boolean, check, date, foreignKey, index, integer, jsonb, pgTable, primaryKey, smallint, text, timestamp, unique, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { citext, createdAt } from "./common.js";
import { users } from "./identity.js";
import { gyms } from "./tenancy.js";

export const gymLeads = pgTable(
  "gym_leads",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    gymId: uuid("gym_id")
      .notNull()
      .references(() => gyms.id, { onDelete: "cascade" }),
    fullName: text("full_name").notNull(),
    email: citext("email"),
    phoneE164: text("phone_e164"),
    source: text("source").notNull(),
    status: text("status").notNull().default("new"),
    notes: text("notes").notNull().default(""),
    /** When staff ticked "Happy to hear from us"; only with an email. */
    emailOkAt: timestamp("email_ok_at", { withTimezone: true }),
    /** The member record a joined lead is on the list as. Set only with "joined";
     *  a record deleted later leaves the lead joined with no link. The foreign key is
     *  `(gym_id, entry_id)` → the record's `(gym_id, id)`, ON DELETE SET NULL
     *  (entry_id) — written in `0046_gym_leads.sql`, which Drizzle's builder cannot
     *  express. */
    entryId: uuid("entry_id"),
    addedBy: uuid("added_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    statusChangedAt: timestamp("status_changed_at", { withTimezone: true }).notNull().defaultNow(),
    /** Follow-up emails staff have marked as sent from the gym's own mailbox (20c-ii,
     *  `0047_lead_follow_ups.sql`), and when the last one was. */
    followUpsSent: smallint("follow_ups_sent").notNull().default(0),
    followUpLastAt: timestamp("follow_up_last_at", { withTimezone: true }),
    /** The gym's day the next one is due (`followUpDueOn`); null when none is. */
    followUpDueOn: date("follow_up_due_on", { mode: "string" }),
    /** When the person last sent the gym page's form (20c-iv-a). */
    enquiredAt: timestamp("enquired_at", { withTimezone: true }),
    /** The address under the invitations' key (20c-v-b), for the list's email problems. */
    emailHmac: text("email_hmac"),
    /** Made by the gym's page form (0055): the form stops at 1,000 of these still New. */
    fromPage: boolean("from_page").notNull().default(false),
    /** "Happy to hear from us" ticked by the person on the page form, not by staff (0055). */
    emailOkByPage: boolean("email_ok_by_page").notNull().default(false),
    /** The member whose invite link the lead came by, and when (20e-ii-a, `0117`). Written
     *  only when the form makes a new lead. */
    referredBy: uuid("referred_by").references(() => users.id, { onDelete: "set null" }),
    referredAt: timestamp("referred_at", { withTimezone: true }),
    /** What the person last asked for with Join on the gym's page, and when (0271; Q1): `join` or `trial`, the
     *  membership's name then, and the membership while the gym still has it. The foreign key is `(gym_id,
     *  wants_type_id)` → the type's `(gym_id, id)`, ON DELETE SET NULL (wants_type_id), written in the migration.
     *  `wantsFullName`: the name typed with that Join, which may not be the lead's own. */
    wants: text("wants"),
    wantsTypeId: uuid("wants_type_id"),
    wantsName: text("wants_name"),
    wantsAt: timestamp("wants_at", { withTimezone: true }),
    wantsFullName: text("wants_full_name"),
  },
  (t) => [
    check(
      "gym_leads_wants_check",
      sql`(${t.wants} IS NULL AND ${t.wantsTypeId} IS NULL AND ${t.wantsName} IS NULL AND ${t.wantsAt} IS NULL AND ${t.wantsFullName} IS NULL) OR (${t.wants} IN ('join','trial') AND char_length(${t.wantsName}) BETWEEN 1 AND 80 AND ${t.wantsAt} IS NOT NULL AND char_length(${t.wantsFullName}) BETWEEN 1 AND 120)`,
    ),
    index("gym_leads_wants_idx").on(t.gymId).where(sql`${t.wants} IS NOT NULL`),
    check("gym_leads_name_len_check", sql`char_length(${t.fullName}) BETWEEN 1 AND 120`),
    check("gym_leads_contact_check", sql`${t.email} IS NOT NULL OR ${t.phoneE164} IS NOT NULL`),
    check("gym_leads_source_check", sql`${t.source} IN ('walk_in','website','social','friend','other')`),
    check("gym_leads_status_check", sql`${t.status} IN ('new','contacted','on_trial','joined','lost')`),
    check("gym_leads_notes_len_check", sql`char_length(${t.notes}) <= 2000`),
    check("gym_leads_email_ok_check", sql`${t.emailOkAt} IS NULL OR ${t.email} IS NOT NULL`),
    check("gym_leads_entry_check", sql`${t.entryId} IS NULL OR ${t.status} = 'joined'`),
    check("gym_leads_email_ok_by_page_check", sql`NOT ${t.emailOkByPage} OR ${t.emailOkAt} IS NOT NULL`),
    index("gym_leads_page_new_idx").on(t.gymId).where(sql`${t.fromPage} AND ${t.status} = 'new'`),
    check("gym_leads_email_hmac_check", sql`${t.emailHmac} IS NULL OR (${t.email} IS NOT NULL AND ${t.emailHmac} ~ '^[0-9a-f]{64}$')`),
    index("gym_leads_email_hmac_idx").on(t.emailHmac).where(sql`${t.emailHmac} IS NOT NULL`),
    uniqueIndex("gym_leads_gym_email_uq").on(t.gymId, t.email).where(sql`${t.email} IS NOT NULL`),
    uniqueIndex("gym_leads_gym_phone_uq").on(t.gymId, t.phoneE164).where(sql`${t.phoneE164} IS NOT NULL`),
    index("gym_leads_gym_created_idx").on(t.gymId, t.createdAt, t.id),
    index("gym_leads_gym_status_created_idx").on(t.gymId, t.status, t.createdAt, t.id),
    index("gym_leads_entry_idx").on(t.entryId).where(sql`${t.entryId} IS NOT NULL`),
    check("gym_leads_follow_ups_sent_check", sql`${t.followUpsSent} BETWEEN 0 AND 3`),
    check("gym_leads_follow_up_last_check", sql`(${t.followUpsSent} = 0) = (${t.followUpLastAt} IS NULL)`),
    check(
      "gym_leads_follow_up_due_check",
      sql`${t.followUpDueOn} IS NULL OR (${t.status} = 'new' AND ${t.emailOkAt} IS NOT NULL AND ${t.followUpsSent} < 3)`,
    ),
    index("gym_leads_follow_up_due_order_idx").on(t.gymId, t.followUpDueOn, t.createdAt, t.id).where(sql`${t.followUpDueOn} IS NOT NULL`),
    uniqueIndex("gym_leads_gym_id_uq").on(t.gymId, t.id),
    check("gym_leads_referred_check", sql`${t.referredBy} IS NULL OR ${t.referredAt} IS NOT NULL`),
    index("gym_leads_referred_by_idx").on(t.gymId, t.referredBy).where(sql`${t.referredBy} IS NOT NULL`),
  ],
);

/** "Send them for me" (20c-v; `0051_lead_emails_sent_for_you.sql`): the gym's switch, and
 *  where replies go, since the app's sending address has no inbox. */
export const gymLeadEmailSettings = pgTable(
  "gym_lead_email_settings",
  {
    gymId: uuid("gym_id")
      .primaryKey()
      .references(() => gyms.id, { onDelete: "cascade" }),
    sendForMe: boolean("send_for_me").notNull().default(false),
    replyTo: citext("reply_to"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("gym_lead_email_settings_reply_to_check", sql`${t.replyTo} IS NULL OR length(${t.replyTo}) BETWEEN 3 AND 254`),
    check("gym_lead_email_settings_on_check", sql`NOT ${t.sendForMe} OR ${t.replyTo} IS NOT NULL`),
  ],
);

/** Each follow-up the app takes (20c-v): one row per lead, tick and step, whatever
 *  became of it. The foreign key `(gym_id, lead_id)` → the lead, ON DELETE SET NULL
 *  (lead_id), is written in `0051_lead_emails_sent_for_you.sql`. The address is kept
 *  only while the email is being sent (a CHECK); its HMAC stays for the unsubscribe
 *  link. */
export const gymLeadSends = pgTable(
  "gym_lead_sends",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    gymId: uuid("gym_id")
      .notNull()
      .references(() => gyms.id, { onDelete: "cascade" }),
    leadId: uuid("lead_id"),
    okAt: timestamp("ok_at", { withTimezone: true }).notNull(),
    step: smallint("step").notNull(),
    month: text("month").notNull(),
    counted: boolean("counted").notNull(),
    /** To a lead the page ticked (0055): its reports count apart, never against invitations. */
    fromPage: boolean("from_page").notNull().default(false),
    email: citext("email"),
    emailHmac: text("email_hmac").notNull(),
    state: text("state").notNull().default("sending"),
    reason: text("reason"),
    attempts: integer("attempts").notNull().default(1),
    notBefore: timestamp("not_before", { withTimezone: true }).notNull(),
    leaseUntil: timestamp("lease_until", { withTimezone: true }),
    maybeSentAt: timestamp("maybe_sent_at", { withTimezone: true }),
    providerId: text("provider_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    /** What Resend reported about an email that went, once confirmed (20c-v-b). */
    result: text("result"),
    resultAt: timestamp("result_at", { withTimezone: true }),
  },
  (t) => [
    uniqueIndex("gym_lead_sends_step_uq").on(t.leadId, t.okAt, t.step),
    uniqueIndex("gym_lead_sends_open_step_uq").on(t.leadId, t.step).where(sql`${t.state} IN ('queued','sending')`),
    index("gym_lead_sends_lead_idx").on(t.gymId, t.leadId, t.okAt),
    index("gym_lead_sends_due_idx").on(t.notBefore, t.id).where(sql`${t.state} IN ('queued','sending')`),
    index("gym_lead_sends_month_idx").on(t.gymId, t.month).where(sql`${t.counted}`),
    index("gym_lead_sends_sent_idx").on(t.finishedAt).where(sql`${t.state} = 'sent'`),
    index("gym_lead_sends_gym_sent_idx").on(t.gymId, t.finishedAt).where(sql`${t.state} = 'sent'`),
    index("gym_lead_sends_provider_idx").on(t.providerId).where(sql`${t.providerId} IS NOT NULL`),
    check("gym_lead_sends_step_check", sql`${t.step} BETWEEN 1 AND 3`),
    check("gym_lead_sends_month_check", sql`${t.month} ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'`),
    check("gym_lead_sends_email_hmac_check", sql`${t.emailHmac} ~ '^[0-9a-f]{64}$'`),
    check("gym_lead_sends_state_check", sql`${t.state} IN ('queued','sending','sent','skipped','failed')`),
    check("gym_lead_sends_email_check", sql`${t.state} IN ('queued','sending') OR ${t.email} IS NULL`),
    check("gym_lead_sends_email_length_check", sql`${t.email} IS NULL OR length(${t.email}) <= 254`),
    check("gym_lead_sends_lease_check", sql`(${t.state} = 'sending') = (${t.leaseUntil} IS NOT NULL)`),
    check("gym_lead_sends_finished_check", sql`(${t.state} IN ('sent','skipped','failed')) = (${t.finishedAt} IS NOT NULL)`),
    check("gym_lead_sends_reason_check", sql`(${t.state} IN ('skipped','failed')) = (${t.reason} IS NOT NULL)`),
    check("gym_lead_sends_reason_shape_check", sql`${t.reason} IS NULL OR ${t.reason} ~ '^[a-z_]{1,40}$'`),
    check("gym_lead_sends_provider_check", sql`${t.providerId} IS NULL OR (${t.state} = 'sent' AND length(${t.providerId}) <= 100)`),
    check("gym_lead_sends_attempts_check", sql`${t.attempts} >= 0`),
    check("gym_lead_sends_result_check", sql`${t.result} IS NULL OR ${t.result} IN ('delivered','bounced','complained','failed','refused')`),
    check("gym_lead_sends_result_state_check", sql`${t.result} IS NULL OR ${t.state} = 'sent'`),
    check("gym_lead_sends_result_at_check", sql`(${t.result} IS NULL) = (${t.resultAt} IS NULL)`),
    check(
      "gym_lead_sends_counted_check",
      sql`NOT ${t.counted} OR ${t.state} IN ('queued','sending','sent') OR ${t.reason} = 'send_unknown'`,
    ),
  ],
);

/** A gym's own page (20c-iv-a): off until the gym switches it on. */
export const gymPages = pgTable(
  "gym_pages",
  {
    gymId: uuid("gym_id")
      .primaryKey()
      .references(() => gyms.id, { onDelete: "cascade" }),
    shown: boolean("shown").notNull().default(false),
    about: text("about").notNull().default(""),
    facilities: text("facilities").array().notNull().default(sql`'{}'`),
    ownFacilities: text("own_facilities").array().notNull().default(sql`'{}'`),
    /** The page's look and colour, picked from fixed lists, the parts it shows in its order, and its headline (0272; Q3). */
    look: text("look").notNull().default("clean"),
    colour: text("colour").notNull().default("orange"),
    parts: text("parts").array().notNull().default(sql`'{about,highlights,memberships,classes,facilities,coaches,faq,hours}'`),
    headline: text("headline").notNull().default(""),
    /** Whether the page shows the address, phone and email Settings keeps, and that the phone is on WhatsApp: every tick off
     *  until the business presses it, and its links, each its service's own address (0273; Q9-a). */
    showAddress: boolean("show_address").notNull().default(false),
    showPhone: boolean("show_phone").notNull().default(false),
    phoneWhatsapp: boolean("phone_whatsapp").notNull().default(false),
    showEmail: boolean("show_email").notNull().default(false),
    instagram: text("instagram"),
    facebook: text("facebook"),
    tiktok: text("tiktok"),
    youtube: text("youtube"),
    website: text("website"),
    /** Why choose us (up to four), the questions and answers (up to eight), and the special offer: its title and last day
     *  together or neither (0274; Q9-b). */
    highlights: jsonb("highlights").notNull().default(sql`'[]'::jsonb`),
    questions: jsonb("questions").notNull().default(sql`'[]'::jsonb`),
    offerTitle: text("offer_title"),
    offerLine: text("offer_line").notNull().default(""),
    offerEnds: date("offer_ends"),
    /** When KWAZO took the website offline from the admin page (0277; Q6), or null. Set, nobody sees it. */
    takenDownAt: timestamp("taken_down_at", { withTimezone: true }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("gym_pages_about_len_check", sql`char_length(${t.about}) <= 1000`),
    check("gym_pages_look_check", sql`${t.look} IN ('clean','bold','photo','calm','comic','xray','cutouts','liquid','pull','flyover','gallery','dots','showroom','drive')`),
    check("gym_pages_colour_check", sql`${t.colour} IN ('orange','red','pink','purple','blue','teal','green','yellow','black')`),
    // The six named parts and the business's own sections by their ids, each once, at most twelve: the function is
    // `0275_page_own_sections.sql`'s (a CHECK takes no subquery).
    check("gym_pages_parts_check", sql`gym_page_parts_ok(${t.parts})`),
    check("gym_pages_highlights_check", sql`jsonb_typeof(${t.highlights}) = 'array' AND jsonb_array_length(${t.highlights}) <= 4`),
    check("gym_pages_questions_check", sql`jsonb_typeof(${t.questions}) = 'array' AND jsonb_array_length(${t.questions}) <= 8`),
    check(
      "gym_pages_offer_check",
      sql`(${t.offerTitle} IS NULL) = (${t.offerEnds} IS NULL) AND char_length(${t.offerTitle}) <= 60 AND char_length(${t.offerLine}) <= 200 AND (${t.offerTitle} IS NOT NULL OR ${t.offerLine} = '')`,
    ),
    check("gym_pages_headline_check", sql`char_length(${t.headline}) <= 80`),
    check("gym_pages_facilities_check", sql`cardinality(${t.facilities}) <= 40`),
    check("gym_pages_own_facilities_check", sql`cardinality(${t.ownFacilities}) <= 10`),
    check("gym_pages_whatsapp_check", sql`NOT ${t.phoneWhatsapp} OR ${t.showPhone}`),
    check("gym_pages_instagram_check", sql`${t.instagram} IS NULL OR ${t.instagram} ~ '^https://www\\.instagram\\.com/(?=[A-Za-z0-9._]{1,30}/$)(?=[^/]*[A-Za-z0-9])[A-Za-z0-9_]+(\\.[A-Za-z0-9_]+)*/$'`),
    check(
      "gym_pages_facebook_check",
      sql`${t.facebook} IS NULL OR (char_length(${t.facebook}) <= 300 AND ${t.facebook} ~ '^https://www\\.facebook\\.com/(profile\\.php\\?id=[0-9]{5,20}|([A-Za-z0-9._/-]|%[89A-Fa-f][0-9A-Fa-f])+)$' AND ${t.facebook} ~ '[A-Za-z0-9][^/]*/?$')`,
    ),
    check("gym_pages_tiktok_check", sql`${t.tiktok} IS NULL OR ${t.tiktok} ~ '^https://((vm|vt)\\.tiktok\\.com/[A-Za-z0-9]{5,20}/|www\\.tiktok\\.com/t/[A-Za-z0-9]{5,20}/|www\\.tiktok\\.com/@(?=[A-Za-z0-9._]*[A-Za-z0-9])[A-Za-z0-9._]{0,23}[A-Za-z0-9_])$'`),
    check(
      "gym_pages_youtube_check",
      sql`${t.youtube} IS NULL OR (char_length(${t.youtube}) <= 300 AND ${t.youtube} ~ '^https://(www\\.youtube\\.com|youtu\\.be)/(([A-Za-z0-9.@_/-]|%[89A-Fa-f][0-9A-Fa-f])+|watch\\?v=[A-Za-z0-9_-]{11})$' AND ${t.youtube} ~ '[A-Za-z0-9][^/]*/?$')`,
    ),
    check("gym_pages_website_check", sql`${t.website} IS NULL OR (char_length(${t.website}) <= 300 AND ${t.website} ~ '^https://[a-z0-9.-]+\\.[a-z0-9-]+/[^[:space:]?#]*$')`),
  ],
);

/** Each message a person sent through the gym page's form, kept on their lead (the
 *  newest 20). Deleted with the lead. */
export const gymLeadEnquiries = pgTable(
  "gym_lead_enquiries",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    gymId: uuid("gym_id").notNull(),
    leadId: uuid("lead_id").notNull(),
    fullName: text("full_name").notNull(),
    email: citext("email"),
    phoneE164: text("phone_e164"),
    source: text("source"),
    message: text("message").notNull().default(""),
    mayEmail: boolean("may_email").notNull().default(false),
    /** Sent with Join on the gym's page (0271; Q1): `join` or `trial`, and the membership's name then. */
    ask: text("ask"),
    askName: text("ask_name"),
    createdAt: createdAt(),
  },
  (t) => [
    foreignKey({ name: "gym_lead_enquiries_lead_fk", columns: [t.gymId, t.leadId], foreignColumns: [gymLeads.gymId, gymLeads.id] }).onDelete(
      "cascade",
    ),
    check("gym_lead_enquiries_name_len_check", sql`char_length(${t.fullName}) BETWEEN 1 AND 120`),
    check("gym_lead_enquiries_contact_check", sql`${t.email} IS NOT NULL OR ${t.phoneE164} IS NOT NULL`),
    check("gym_lead_enquiries_source_check", sql`${t.source} IS NULL OR ${t.source} IN ('walk_in','website','social','friend','other')`),
    check(
      "gym_lead_enquiries_ask_check",
      sql`(${t.ask} IS NULL AND ${t.askName} IS NULL) OR (${t.ask} IN ('join','trial') AND char_length(${t.askName}) BETWEEN 1 AND 80)`,
    ),
    check("gym_lead_enquiries_message_len_check", sql`char_length(${t.message}) <= 1000`),
    index("gym_lead_enquiries_lead_idx").on(t.gymId, t.leadId, t.createdAt.desc(), t.id),
  ],
);

/** The photos on a gym's page (20c-iv-b; `0050_gym_page_photos.sql`, which is the
 *  record — its position constraint is DEFERRABLE there, which Drizzle cannot say). The
 *  file is in the photo store under `storage_key`. */
export const gymPagePhotos = pgTable(
  "gym_page_photos",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    gymId: uuid("gym_id")
      .notNull()
      .references(() => gyms.id, { onDelete: "cascade" }),
    storageKey: text("storage_key").notNull(),
    contentType: text("content_type").notNull(),
    byteSize: integer("byte_size").notNull(),
    width: integer("width").notNull(),
    height: integer("height").notNull(),
    position: smallint("position").notNull(),
    uploadKey: uuid("upload_key").notNull(),
    /** Where it sits on the page: the big one at the top, or one of a part's three (0272; Q3), or one of a section's three,
     *  'own' (0275; Q10). */
    place: text("place").notNull(),
    /** The business's own section it is in, with place 'own'; one of the same business's, and it goes with it (0275; Q10). */
    sectionId: uuid("section_id"),
    /** The coach it is the photo of, with place 'coach'; one of the same business's, one photo each, and it goes with them
     *  (0276; Q11). */
    coachId: uuid("coach_id"),
    /** Its small copy, beside it under its key with `-small` (0277; Q6): type and size, or all three null. */
    smallType: text("small_type"),
    smallWidth: integer("small_width"),
    smallHeight: integer("small_height"),
    addedBy: uuid("added_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [
    unique("gym_page_photos_storage_key_uq").on(t.storageKey),
    unique("gym_page_photos_position_uq").on(t.gymId, t.position),
    unique("gym_page_photos_upload_key_uq").on(t.gymId, t.uploadKey),
    check("gym_page_photos_type_check", sql`${t.contentType} IN ('image/jpeg','image/png','image/webp')`),
    check("gym_page_photos_size_check", sql`${t.byteSize} BETWEEN 1 AND 2097152`),
    check(
      "gym_page_photos_small_check",
      sql`(${t.smallType} IS NULL AND ${t.smallWidth} IS NULL AND ${t.smallHeight} IS NULL) OR (${t.smallType} IN ('image/jpeg','image/png','image/webp') AND ${t.smallWidth} BETWEEN 1 AND 1200 AND ${t.smallHeight} BETWEEN 1 AND 1200 AND ${t.smallWidth} <= ${t.width} AND ${t.smallHeight} <= ${t.height})`,
    ),
    check("gym_page_photos_width_check", sql`${t.width} BETWEEN 1 AND 8000`),
    check("gym_page_photos_height_check", sql`${t.height} BETWEEN 1 AND 8000`),
    check("gym_page_photos_position_check", sql`${t.position} BETWEEN 0 AND 52`),
    check(
      "gym_page_photos_place_check",
      sql`${t.place} IN ('main','about','memberships','facilities','faq','wheel','own','coach') AND (${t.place} = 'own') = (${t.sectionId} IS NOT NULL) AND (${t.place} = 'coach') = (${t.coachId} IS NOT NULL)`,
    ),
    uniqueIndex("gym_page_photos_one_main").on(t.gymId).where(sql`${t.place} = 'main'`),
    foreignKey({ name: "gym_page_photos_section_fk", columns: [t.gymId, t.sectionId], foreignColumns: [gymPageSections.gymId, gymPageSections.id] }).onDelete(
      "cascade",
    ),
    index("gym_page_photos_section_idx").on(t.gymId, t.sectionId).where(sql`${t.sectionId} IS NOT NULL`),
    foreignKey({ name: "gym_page_photos_coach_fk", columns: [t.gymId, t.coachId], foreignColumns: [gymPageCoaches.gymId, gymPageCoaches.id] }).onDelete(
      "cascade",
    ),
    uniqueIndex("gym_page_photos_one_per_coach").on(t.gymId, t.coachId).where(sql`${t.coachId} IS NOT NULL`),
  ],
);

/** The business's own sections on its website, such as Kids classes: up to six, each a title and its words, its photos in
 *  `gym_page_photos` (0275; Q10). The id is the browser's, made when the section is added. */
export const gymPageSections = pgTable(
  "gym_page_sections",
  {
    id: uuid("id").primaryKey(),
    gymId: uuid("gym_id")
      .notNull()
      .references(() => gyms.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    words: text("words").notNull().default(""),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("gym_page_sections_gym_uq").on(t.gymId, t.id),
    check("gym_page_sections_title_check", sql`char_length(${t.title}) BETWEEN 1 AND 40`),
    check("gym_page_sections_words_check", sql`char_length(${t.words}) <= 1000`),
  ],
);

/** The business's coaches on its website: up to twelve, each a name, a role and a few lines, in the website's order, its photo
 *  in `gym_page_photos` (0276; Q11). One is a member of the business's staff, or a name typed for somebody without an account.
 *  `agreed_at` is when the business ticked that they agreed to be on its website; until then nobody sees them. */
export const gymPageCoaches = pgTable(
  "gym_page_coaches",
  {
    id: uuid("id").primaryKey(),
    gymId: uuid("gym_id")
      .notNull()
      .references(() => gyms.id, { onDelete: "cascade" }),
    /** A user row is never deleted (an erasure anonymises it), so the cascade is a backstop: never a typed coach left behind. */
    staffUserId: uuid("staff_user_id").references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    role: text("role").notNull().default(""),
    words: text("words").notNull().default(""),
    position: smallint("position").notNull(),
    agreedAt: timestamp("agreed_at", { withTimezone: true }),
    /** When the staff membership the tick was given in began: one begun since (they left and came back) voids the tick. */
    agreedStaffSince: timestamp("agreed_staff_since", { withTimezone: true }),
    /** Counted up each time the coach is changed; a Save naming an older one is refused. */
    version: integer("version").notNull().default(1),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("gym_page_coaches_gym_uq").on(t.gymId, t.id),
    check("gym_page_coaches_name_check", sql`char_length(${t.name}) BETWEEN 1 AND 60`),
    check("gym_page_coaches_role_check", sql`char_length(${t.role}) <= 40`),
    check("gym_page_coaches_words_check", sql`char_length(${t.words}) <= 300`),
    check("gym_page_coaches_position_check", sql`${t.position} BETWEEN 0 AND 11`),
    check("gym_page_coaches_version_check", sql`${t.version} >= 1`),
    check(
      "gym_page_coaches_agreed_staff_check",
      sql`${t.agreedStaffSince} IS NULL OR (${t.agreedAt} IS NOT NULL AND ${t.staffUserId} IS NOT NULL)`,
    ),
    uniqueIndex("gym_page_coaches_staff_uq").on(t.gymId, t.staffUserId).where(sql`${t.staffUserId} IS NOT NULL`),
    index("gym_page_coaches_gym_idx").on(t.gymId, t.position),
  ],
);

/** Report this page (0277; Q6): what a visitor chose and wrote about a business's website, for Kd's admin page. Nobody is
 *  asked who they are; no address or device is kept. It goes with its business. */
export const websiteReports = pgTable(
  "website_reports",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    gymId: uuid("gym_id")
      .notNull()
      .references(() => gyms.id, { onDelete: "cascade" }),
    reason: text("reason").notNull(),
    details: text("details").notNull().default(""),
    createdAt: createdAt(),
    /** When Kd marked it done on the admin page, or null. */
    handledAt: timestamp("handled_at", { withTimezone: true }),
  },
  (t) => [
    check("website_reports_reason_check", sql`${t.reason} IN ('scam','false','not_theirs','illegal','other')`),
    check("website_reports_details_check", sql`char_length(${t.details}) <= 1000`),
    index("website_reports_open_idx").on(t.createdAt.desc(), t.id).where(sql`${t.handledAt} IS NULL`),
    index("website_reports_gym_idx").on(t.gymId),
  ],
);

/** Where a business's website visitors came from (0286; Q4 with Q5): a number a day for each source, the business's own day.
 *  Nothing about a person is kept. It goes with its business. */
export const websiteVisitDays = pgTable(
  "website_visit_days",
  {
    gymId: uuid("gym_id")
      .notNull()
      .references(() => gyms.id, { onDelete: "cascade" }),
    day: date("day", { mode: "string" }).notNull(),
    source: text("source").notNull(),
    opened: integer("opened").notNull().default(0),
    asked: integer("asked").notNull().default(0),
  },
  (t) => [
    primaryKey({ name: "website_visit_days_pk", columns: [t.gymId, t.day, t.source] }),
    check("website_visit_days_source_check", sql`${t.source} IN ('print','post','link','other')`),
    check("website_visit_days_counts_check", sql`${t.opened} >= 0 AND ${t.asked} >= 0`),
  ],
);
