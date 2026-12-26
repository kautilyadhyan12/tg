// WHAT A GYM SELLS (Part 3 §13.1; ROADMAP Stage 2 item 17a-i). Mirrors
// `0069_membership_types.sql`, `0070_held_memberships.sql` and
// `0073_membership_word_links.sql` 1:1, and `0075_class_bookings.sql`'s bookings; the
// migrations carry the reasoning. `0112_tax_rates.sql` adds the tax rate columns; `0209` the rates a type and a membership charge.
import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  date,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { createdAt } from "./common.js";
import { gymClassTypes } from "./classes.js";
import { gymMemberListEntries } from "./memberList.js";
import { gymTaxDetails, gymTaxRates } from "./tax.js";
import { gyms } from "./tenancy.js";
import { users } from "./identity.js";

/** One line of a gym's price list. `price_minor` is whole minor units of
 *  `currency`, stamped by the server from the gym's country. */
export const gymMembershipTypes = pgTable(
  "gym_membership_types",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    gymId: uuid("gym_id")
      .notNull()
      .references(() => gyms.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    description: text("description"),
    kind: text("kind").notNull(),
    priceMinor: integer("price_minor").notNull(),
    currency: text("currency").notNull(),
    termCount: integer("term_count"),
    termUnit: text("term_unit"),
    packClasses: integer("pack_classes"),
    packDays: integer("pack_days"),
    access: text("access").notNull(),
    bookingsLimit: integer("bookings_limit"),
    bookingsPeriod: text("bookings_period"),
    coversAllClasses: boolean("covers_all_classes").notNull().default(true),
    includesPt: boolean("includes_pt").notNull().default(false),
    ptLimit: integer("pt_limit"),
    ptPeriod: text("pt_period"),
    /** Charged on the first bill of a membership given from it (0150; 18t); 0 for none. */
    joiningFeeMinor: integer("joining_fee_minor").notNull().default(0),
    /** The business's agreement a membership given from it is signed with (0161; 18u-ii-a);
     *  null for its main one. The key to `gym_agreement_documents` is in `0161`: `agreement.ts`
     *  already reads this file. */
    agreementDocumentId: uuid("agreement_document_id"),
    /** Its contract (0199; 18v-i): so many payments, then it renews or ends. Both null for none. */
    contractPeriods: integer("contract_periods"),
    contractThen: text("contract_then"),
    /** Its notice to cancel in days (0201; 18v-ii-a); null for none. */
    noticeDays: integer("notice_days"),
    /** Its minimum term's early cancellation fee (0202; 18v-ii-b); null for none. */
    leaveFeeMinor: integer("leave_fee_minor"),
    /** Its cooling-off period in days (0203; 18v-iii); null for none. */
    coolingOffDays: integer("cooling_off_days"),
    /** Its reminders (0204; 18v-iv): so many days before every renewal, and before its minimum term ends; null for
     *  none. Read as they are now: never copied to a membership. */
    renewalReminderDays: integer("renewal_reminder_days"),
    termReminderDays: integer("term_reminder_days"),
    /** Members may buy it in the app (0216; 18k-i): a membership or a pack with a price, never a trial. */
    soldInApp: boolean("sold_in_app").notNull().default(false),
    /** Listed on the business's own page with Join (0271; Q1): any kind, a trial as a trial. */
    shownOnPage: boolean("shown_on_page").notNull().default(false),
    // Visitors may pay for it online when they join from the business's website (Q4; Kd, 2026-12-19): set on Your website,
    // apart from Sell in the app.
    paidOnWebsite: boolean("paid_on_website").notNull().default(false),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("gym_membership_types_name_len_check", sql`char_length(${t.name}) BETWEEN 1 AND 80`),
    check(
      "gym_membership_types_description_len_check",
      sql`${t.description} IS NULL OR char_length(${t.description}) BETWEEN 1 AND 300`,
    ),
    check("gym_membership_types_kind_check", sql`${t.kind} IN ('recurring','one_time','pack','trial')`),
    check("gym_membership_types_price_check", sql`${t.priceMinor} BETWEEN 0 AND 99999999`),
    check(
      "gym_membership_types_joining_fee_check",
      sql`${t.joiningFeeMinor} BETWEEN 0 AND 99999999 AND (${t.joiningFeeMinor} = 0 OR (${t.kind} IN ('recurring','one_time') AND ${t.priceMinor} > 0))`,
    ),
    check("gym_membership_types_currency_check", sql`${t.currency} ~ '^[A-Z]{3}$'`),
    check(
      "gym_membership_types_contract_check",
      sql`(${t.contractPeriods} IS NULL) = (${t.contractThen} IS NULL) AND (${t.contractPeriods} IS NULL OR (${t.kind} = 'recurring' AND ${t.priceMinor} > 0 AND ${t.contractPeriods} BETWEEN 1 AND 156 AND ${t.contractThen} IN ('renews','ends')))`,
    ),
    check(
      "gym_membership_types_notice_check",
      sql`${t.noticeDays} IS NULL OR (${t.kind} = 'recurring' AND ${t.priceMinor} > 0 AND ${t.noticeDays} BETWEEN 1 AND 90 AND ${t.contractThen} IS DISTINCT FROM 'ends')`,
    ),
    check(
      "gym_membership_types_leave_fee_check",
      sql`${t.leaveFeeMinor} IS NULL OR (${t.contractPeriods} IS NOT NULL AND ${t.leaveFeeMinor} BETWEEN 1 AND 99999999)`,
    ),
    check("gym_membership_types_cooling_off_check", sql`${t.coolingOffDays} IS NULL OR (${t.priceMinor} > 0 AND ${t.coolingOffDays} BETWEEN 1 AND 30)`),
    check(
      "gym_membership_types_renewal_reminder_check",
      sql`(${t.renewalReminderDays} IS NULL OR (${t.renewalReminderDays} IN (3,7,14,30,45,60) AND ${t.kind} = 'recurring' AND ${t.priceMinor} > 0)) AND (${t.termReminderDays} IS NULL OR (${t.termReminderDays} IN (3,7,14,30,45,60) AND ${t.contractPeriods} IS NOT NULL))`,
    ),
    check("gym_membership_types_sold_in_app_check", sql`NOT ${t.soldInApp} OR (${t.kind} IN ('recurring','one_time','pack') AND ${t.priceMinor} > 0)`),
    check("gym_membership_types_paid_on_website_check", sql`NOT ${t.paidOnWebsite} OR (${t.kind} IN ('recurring','one_time','pack') AND ${t.priceMinor} > 0)`),
    check("gym_membership_types_access_check", sql`${t.access} IN ('all_classes','limited','gym_only')`),
    check(
      "gym_membership_types_limit_check",
      sql`(${t.access} = 'limited') = (${t.bookingsLimit} IS NOT NULL) AND (${t.access} = 'limited') = (${t.bookingsPeriod} IS NOT NULL) AND (${t.bookingsLimit} IS NULL OR ${t.bookingsLimit} BETWEEN 1 AND 200) AND (${t.bookingsPeriod} IS NULL OR ${t.bookingsPeriod} IN ('week','month'))`,
    ),
    check(
      "gym_membership_types_pt_limit_check",
      sql`(${t.ptLimit} IS NULL) = (${t.ptPeriod} IS NULL) AND (${t.ptLimit} IS NULL OR (${t.includesPt} AND ${t.kind} <> 'pack' AND ${t.ptLimit} BETWEEN 1 AND 200 AND ${t.ptPeriod} IN ('week','month')))`,
    ),
    check(
      "gym_membership_types_shape_check",
      sql`CASE WHEN ${t.kind} = 'pack' THEN
        ${t.packClasses} IS NOT NULL AND ${t.packClasses} BETWEEN 1 AND 500
        AND ${t.packDays} IS NOT NULL AND ${t.packDays} BETWEEN 1 AND 730
        AND ${t.termCount} IS NULL AND ${t.termUnit} IS NULL AND ${t.access} = 'all_classes'
      ELSE
        ${t.termCount} IS NOT NULL AND ${t.termCount} BETWEEN 1 AND 365
        AND ${t.termUnit} IS NOT NULL AND ${t.termUnit} IN ('day','week','month','year')
        AND NOT (${t.kind} = 'recurring' AND ${t.termUnit} = 'day')
        AND ${t.packClasses} IS NULL AND ${t.packDays} IS NULL
      END`,
    ),
    // What a held membership's type key points at, with its gym (0070).
    unique("gym_membership_types_gym_id_uq").on(t.gymId, t.id),
    index("gym_membership_types_gym_idx").on(t.gymId, t.archivedAt),
    uniqueIndex("gym_membership_types_live_name_uq")
      .on(t.gymId, sql`lower(${t.name})`)
      .where(sql`${t.archivedAt} IS NULL`),
    index("gym_membership_types_agreement_idx")
      .on(t.gymId, t.agreementDocumentId)
      .where(sql`${t.agreementDocumentId} IS NOT NULL`),
  ],
);

/** The gym's tax rates a membership type charges (0209; 18b-v-b), in the order they were picked, each once. */
export const gymMembershipTypeTaxRates = pgTable(
  "gym_membership_type_tax_rates",
  {
    gymId: uuid("gym_id").notNull(),
    membershipTypeId: uuid("membership_type_id").notNull(),
    taxRateId: uuid("tax_rate_id").notNull(),
    position: integer("position").notNull(),
  },
  (t) => [
    primaryKey({ name: "gym_membership_type_tax_rates_pk", columns: [t.membershipTypeId, t.taxRateId] }),
    foreignKey({
      name: "gym_membership_type_tax_rates_type_fk",
      columns: [t.gymId, t.membershipTypeId],
      foreignColumns: [gymMembershipTypes.gymId, gymMembershipTypes.id],
    }).onDelete("cascade"),
    foreignKey({ name: "gym_membership_type_tax_rates_rate_fk", columns: [t.gymId, t.taxRateId], foreignColumns: [gymTaxRates.gymId, gymTaxRates.id] }).onDelete("cascade"),
    check("gym_membership_type_tax_rates_position_check", sql`${t.position} >= 1`),
    index("gym_membership_type_tax_rates_rate_idx").on(t.gymId, t.taxRateId),
  ],
);

/** The classes a type covers, where `covers_all_classes` is false. */
export const gymMembershipTypeClasses = pgTable(
  "gym_membership_type_classes",
  {
    membershipTypeId: uuid("membership_type_id")
      .notNull()
      .references(() => gymMembershipTypes.id, { onDelete: "cascade" }),
    classTypeId: uuid("class_type_id")
      .notNull()
      .references(() => gymClassTypes.id, { onDelete: "cascade" }),
    gymId: uuid("gym_id")
      .notNull()
      .references(() => gyms.id, { onDelete: "cascade" }),
  },
  (t) => [
    primaryKey({ name: "gym_membership_type_classes_pk", columns: [t.membershipTypeId, t.classTypeId] }),
    index("gym_membership_type_classes_gym_idx").on(t.gymId),
    index("gym_membership_type_classes_class_idx").on(t.classTypeId),
  ],
);

/** One membership a gym's record of a person holds (§13.2). The kind, price and term are
 *  the type's as they were when it was given; what it is on a given day is worked out by
 *  `heldMembershipView` in `@app/shared`, never read off `status` alone. */
export const gymHeldMemberships = pgTable(
  "gym_held_memberships",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    gymId: uuid("gym_id")
      .notNull()
      .references(() => gyms.id, { onDelete: "cascade" }),
    /** Null once its record was deleted for good with a payment on it (0116): kept for the
     *  gym's takings, with no name. */
    entryId: uuid("entry_id"),
    membershipTypeId: uuid("membership_type_id").notNull(),
    requestKey: uuid("request_key").notNull(),
    kind: text("kind").notNull(),
    priceMinor: integer("price_minor").notNull(),
    currency: text("currency").notNull(),
    termCount: integer("term_count"),
    termUnit: text("term_unit"),
    packClasses: integer("pack_classes"),
    packDays: integer("pack_days"),
    startsOn: date("starts_on").notNull(),
    frozenDays: integer("frozen_days").notNull().default(0),
    /** Refer a friend's free days (20e-ii-b-ii-b), added to period `giftFrom` and after. */
    giftDays: integer("gift_days").notNull().default(0),
    giftFrom: integer("gift_from").notNull().default(0),
    status: text("status").notNull().default("active"),
    frozenOn: date("frozen_on"),
    cancelledOn: date("cancelled_on"),
    paidPeriods: integer("paid_periods").notNull().default(0),
    paidFloor: integer("paid_floor").notNull().default(0),
    renews: boolean("renews").notNull(),
    /** Its contract as it was given (0199; 18v-i); `contract_then` becomes `ends` where staff
     *  set it to end with the contract. */
    contractPeriods: integer("contract_periods"),
    contractThen: text("contract_then"),
    /** Why the member was let out of the contract, where staff cancelled it inside one. */
    contractRelease: text("contract_release"),
    /** Its notice to cancel as it was given (0201; 18v-ii-a); null for none. */
    noticeDays: integer("notice_days"),
    /** Notice given: the periods it renews and is paid for, the part month among them, then stops. */
    stopsAfter: integer("stops_after"),
    /** Why it was ended before its notice allowed, outside a minimum term. */
    noticeWaived: text("notice_waived"),
    /** Its minimum term's early cancellation fee as it was given (0202; 18v-ii-b); null for none. */
    leaveFeeMinor: integer("leave_fee_minor"),
    /** Ended inside its minimum term with that fee: the fee is a bill of it (`fee` 'leave_early'). */
    leftEarly: boolean("left_early").notNull().default(false),
    /** Its cooling-off period as it was given (0203; 18v-iii); null for none. */
    coolingOffDays: integer("cooling_off_days"),
    /** The gym's day it was given, kept with its cooling-off days, which count from it. */
    coolingOffAdded: date("cooling_off_added"),
    /** Cancelled inside its cooling-off period with a full refund. */
    changedMind: boolean("changed_mind").notNull().default(false),
    classesLeft: integer("classes_left"),
    fromList: boolean("from_list").notNull().default(false),
    /** The discount it was given with (`0107`). Its key to `gym_discounts` is the
     *  migration's: declaring it here would import `register.ts`, which imports this file. */
    discountId: uuid("discount_id"),
    discountName: text("discount_name"),
    discountMinor: integer("discount_minor").notNull().default(0),
    discountPayments: text("discount_payments"),
    /** Whether its price held its taxes when it was sold (0112): kept, so a gym changing how
     *  it charges tax later moves nobody's total. Set wherever it has a rate
     *  (`gym_held_membership_tax_rates`, 0209). */
    taxIncluded: boolean("tax_included"),
    /** When its record was deleted for good (0116); set exactly when `entry_id` is null. */
    recordDeletedAt: timestamp("record_deleted_at", { withTimezone: true }),
    /** The membership this one replaced when staff changed one for the other (0152; 18x). */
    replacesId: uuid("replaces_id"),
    /** The change set the one it replaced to stop at the end of what is paid (0152): cancelling
     *  this one before it starts sets that one renewing again. */
    replacedStopped: boolean("replaced_stopped").notNull().default(false),
    /** Given while the gym billed everyone on one day (0154; 18y): the first of those days after
     *  the start, from which its full periods count; its first period is the part month before. */
    fullFrom: date("full_from"),
    /** What its freeze charges a month (0156; 18z): the gym's freeze fee when it was frozen, or 0
     *  where staff froze it with no fee. Read only while it is frozen. */
    freezeFeeMinor: integer("freeze_fee_minor").notNull().default(0),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check(
      "gym_held_memberships_record_deleted_check",
      sql`(${t.entryId} IS NULL) = (${t.recordDeletedAt} IS NOT NULL) AND (${t.entryId} IS NOT NULL OR ${t.status} IN ('ended','cancelled'))`,
    ),
    check("gym_held_memberships_freeze_fee_check", sql`${t.freezeFeeMinor} BETWEEN 0 AND 99999999`),
    check("gym_held_memberships_replaces_check", sql`${t.replacesId} IS NULL OR ${t.replacesId} <> ${t.id}`),
    check(
      "gym_held_memberships_full_from_check",
      sql`${t.fullFrom} IS NULL OR (${t.kind} = 'recurring' AND ${t.termUnit} IN ('month','year') AND ${t.fullFrom} > ${t.startsOn} AND ${t.fullFrom} <= ${t.startsOn} + 31)`,
    ),
    // `0152` clears only `replaces_id` when that row goes; Drizzle cannot say which column.
    foreignKey({
      name: "gym_held_memberships_replaces_fk",
      columns: [t.gymId, t.replacesId],
      foreignColumns: [t.gymId, t.id],
    }),
    index("gym_held_memberships_replaces_idx")
      .on(t.gymId, t.replacesId)
      .where(sql`${t.replacesId} IS NOT NULL`),
    unique("gym_held_memberships_request_uq").on(t.gymId, t.requestKey),
    // What a bill's key points at, with its gym (0093).
    unique("gym_held_memberships_gym_id_uq").on(t.gymId, t.id),
    check("gym_held_memberships_kind_check", sql`${t.kind} IN ('recurring','one_time','pack','trial')`),
    check("gym_held_memberships_price_check", sql`${t.priceMinor} BETWEEN 0 AND 99999999`),
    check("gym_held_memberships_currency_check", sql`${t.currency} ~ '^[A-Z]{3}$'`),
    check("gym_held_memberships_status_check", sql`${t.status} IN ('active','frozen','ended','cancelled')`),
    check(
      "gym_held_memberships_shape_check",
      sql`CASE WHEN ${t.kind} = 'pack' THEN
        ${t.packClasses} IS NOT NULL AND ${t.packClasses} BETWEEN 1 AND 500
        AND ${t.packDays} IS NOT NULL AND ${t.packDays} BETWEEN 1 AND 730
        AND ${t.termCount} IS NULL AND ${t.termUnit} IS NULL
        AND ${t.classesLeft} IS NOT NULL AND ${t.classesLeft} BETWEEN 0 AND ${t.packClasses}
      ELSE
        ${t.termCount} IS NOT NULL AND ${t.termCount} BETWEEN 1 AND 365
        AND ${t.termUnit} IS NOT NULL AND ${t.termUnit} IN ('day','week','month','year')
        AND NOT (${t.kind} = 'recurring' AND ${t.termUnit} = 'day')
        AND ${t.packClasses} IS NULL AND ${t.packDays} IS NULL AND ${t.classesLeft} IS NULL
      END`,
    ),
    check("gym_held_memberships_frozen_days_check", sql`${t.frozenDays} BETWEEN 0 AND 36500`),
    check("gym_held_memberships_gift_days_check", sql`${t.giftDays} BETWEEN 0 AND 36500 AND ${t.giftFrom} >= 0`),
    check("gym_held_memberships_frozen_check", sql`(${t.status} = 'frozen') = (${t.frozenOn} IS NOT NULL)`),
    check("gym_held_memberships_cancelled_check", sql`(${t.status} = 'cancelled') = (${t.cancelledOn} IS NOT NULL)`),
    check(
      "gym_held_memberships_paid_check",
      sql`${t.paidFloor} >= 0 AND ${t.paidPeriods} >= ${t.paidFloor} AND (${t.kind} = 'recurring' OR (${t.paidPeriods} <= 1 AND ${t.paidFloor} = 0)) AND (${t.priceMinor} > 0 OR ${t.paidPeriods} = 0)`,
    ),
    check("gym_held_memberships_renews_check", sql`${t.kind} = 'recurring' OR NOT ${t.renews}`),
    check(
      "gym_held_memberships_contract_check",
      sql`(${t.contractPeriods} IS NULL) = (${t.contractThen} IS NULL) AND (${t.contractPeriods} IS NULL OR (${t.kind} = 'recurring' AND ${t.contractPeriods} BETWEEN 1 AND 156 AND ${t.contractThen} IN ('renews','ends')))`,
    ),
    check(
      "gym_held_memberships_contract_release_check",
      sql`${t.contractRelease} IS NULL OR (${t.contractRelease} IN ('moved','medical','death','other') AND ${t.contractPeriods} IS NOT NULL AND (${t.status} = 'cancelled' OR NOT ${t.renews}))`,
    ),
    check(
      "gym_held_memberships_notice_check",
      sql`(${t.noticeDays} IS NULL OR (${t.kind} = 'recurring' AND ${t.noticeDays} BETWEEN 1 AND 90)) AND (${t.stopsAfter} IS NULL OR (${t.noticeDays} IS NOT NULL AND ${t.stopsAfter} >= 1)) AND (${t.noticeWaived} IS NULL OR (${t.noticeWaived} IN ('moved','medical','death','other') AND ${t.noticeDays} IS NOT NULL AND (${t.status} = 'cancelled' OR NOT ${t.renews})))`,
    ),
    check(
      "gym_held_memberships_leave_fee_check",
      sql`(${t.leaveFeeMinor} IS NULL OR (${t.contractPeriods} IS NOT NULL AND ${t.leaveFeeMinor} BETWEEN 1 AND 99999999)) AND (NOT ${t.leftEarly} OR (${t.leaveFeeMinor} IS NOT NULL AND (${t.status} IN ('cancelled','ended') OR NOT ${t.renews} OR ${t.stopsAfter} IS NOT NULL)))`,
    ),
    check(
      "gym_held_memberships_cooling_off_check",
      sql`(${t.coolingOffDays} IS NULL OR (${t.priceMinor} > 0 AND ${t.coolingOffDays} BETWEEN 1 AND 30)) AND ((${t.coolingOffDays} IS NULL) = (${t.coolingOffAdded} IS NULL)) AND (NOT ${t.changedMind} OR (${t.coolingOffDays} IS NOT NULL AND ${t.status} = 'cancelled'))`,
    ),
    check(
      "gym_held_memberships_discount_check",
      sql`(${t.discountId} IS NULL) = (${t.discountName} IS NULL) AND (${t.discountId} IS NULL) = (${t.discountPayments} IS NULL) AND CASE WHEN ${t.discountId} IS NULL THEN ${t.discountMinor} = 0 ELSE ${t.discountMinor} BETWEEN 1 AND 99999999 AND ${t.discountPayments} IN ('first','every') AND (${t.discountPayments} = 'every' OR ${t.kind} = 'recurring') END`,
    ),
    foreignKey({
      name: "gym_held_memberships_entry_fk",
      columns: [t.gymId, t.entryId],
      foreignColumns: [gymMemberListEntries.gymId, gymMemberListEntries.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "gym_held_memberships_type_fk",
      columns: [t.gymId, t.membershipTypeId],
      foreignColumns: [gymMembershipTypes.gymId, gymMembershipTypes.id],
    }),
    index("gym_held_memberships_entry_idx").on(t.gymId, t.entryId),
    index("gym_held_memberships_changed_mind_idx").on(t.gymId).where(sql`${t.changedMind}`),
    index("gym_held_memberships_type_idx").on(t.gymId, t.membershipTypeId),
    index("gym_held_memberships_discount_idx")
      .on(t.gymId, t.discountId)
      .where(sql`${t.discountId} IS NOT NULL`),
  ],
);

/** The gym's tax rates a held membership was sold with (0209; 18b-v-b), in its type's order then. */
export const gymHeldMembershipTaxRates = pgTable(
  "gym_held_membership_tax_rates",
  {
    gymId: uuid("gym_id").notNull(),
    heldMembershipId: uuid("held_membership_id").notNull(),
    taxRateId: uuid("tax_rate_id").notNull(),
    position: integer("position").notNull(),
  },
  (t) => [
    primaryKey({ name: "gym_held_membership_tax_rates_pk", columns: [t.heldMembershipId, t.taxRateId] }),
    foreignKey({
      name: "gym_held_membership_tax_rates_held_fk",
      columns: [t.gymId, t.heldMembershipId],
      foreignColumns: [gymHeldMemberships.gymId, gymHeldMemberships.id],
    }).onDelete("cascade"),
    foreignKey({ name: "gym_held_membership_tax_rates_rate_fk", columns: [t.gymId, t.taxRateId], foreignColumns: [gymTaxRates.gymId, gymTaxRates.id] }).onDelete("cascade"),
    check("gym_held_membership_tax_rates_position_check", sql`${t.position} >= 1`),
    index("gym_held_membership_tax_rates_rate_idx").on(t.gymId, t.taxRateId),
  ],
);

/** One bill of a gym's notebook (§14.2; 18a-i): one period of one held membership.
 *  Mirrors `0093_member_bills.sql` and `0094`'s three columns for a bill staff
 *  cancelled. Whether it reads Due or Overdue is worked out by `memberBillState` in
 *  `@app/shared`, never stored. */
export const gymMemberBills = pgTable(
  "gym_member_bills",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    gymId: uuid("gym_id")
      .notNull()
      .references(() => gyms.id, { onDelete: "cascade" }),
    heldMembershipId: uuid("held_membership_id").notNull(),
    /** Null on a fee alone (0136; 18h-i). */
    periodIndex: integer("period_index"),
    amountMinor: integer("amount_minor").notNull(),
    currency: text("currency").notNull(),
    dueOn: date("due_on").notNull(),
    /** The days it is for, as they were when it was opened; null for one period. */
    coversFrom: date("covers_from"),
    coversTo: date("covers_to"),
    status: text("status").notNull().default("open"),
    /** Set together where staff cancelled it; null on one cancelled with its membership. */
    voidReason: text("void_reason"),
    voidedOn: date("voided_on"),
    voidedBy: uuid("voided_by").references(() => users.id, { onDelete: "set null" }),
    /** The tax inside `amount_minor`, as the bill was opened (0112): how much and the rates'
     *  percentage, each added up, and whether the price held it. 0 and null for none. */
    taxMinor: integer("tax_minor").notNull().default(0),
    taxPcm: integer("tax_pcm").notNull().default(0),
    taxIncluded: boolean("tax_included"),
    /** Each tax, `{ name, pcm, minor }`, in the order charged (0209; 18b-v-b). */
    taxes: jsonb("taxes").notNull().default(sql`'[]'`),
    /** A fee for a late cancel or a no-show (0136; 18h-i): which, the class's name, and the
     *  booking while it stands. The class's day is `covers_from` and `covers_to`. */
    fee: text("fee"),
    feeFor: text("fee_for"),
    classBookingId: uuid("class_booking_id"),
    /** A personal training session's fee (0138; 18h-ii): the session while it stands. */
    ptAppointmentId: uuid("pt_appointment_id"),
    /** The type's joining fee inside `amount_minor`, before any tax added on top (0150; 18t):
     *  on the bill opened when the membership was given; 0 on every other. */
    joiningFeeMinor: integer("joining_fee_minor").notNull().default(0),
    /** What the membership it replaced had paid for the days not yet used, before tax, taken off
     *  this first bill (0152; 18x): not inside `amount_minor`; 0 on every other. */
    changeCreditMinor: integer("change_credit_minor").notNull().default(0),
    /** On a bill of a membership changed for another (0152; 18x): the money whose days moved to
     *  the new one, never refunded from this bill. 0 on every other. */
    movedMinor: integer("moved_minor").notNull().default(0),
    /** A freeze fee whose month began on or after the day its freeze ended (0156; 18z): never owed,
     *  paid or not. False on every other bill. */
    freezeStopped: boolean("freeze_stopped").notNull().default(false),
    /** A fee no longer owed that staff kept rather than refund (0181; 18d-iv-b-iii): when and who. */
    feeKeptAt: timestamp("fee_kept_at", { withTimezone: true }),
    feeKeptBy: uuid("fee_kept_by").references(() => users.id, { onDelete: "set null" }),
    /** A fee staff took off (marked came, or the class or session not running) while it was being paid on the Terminal or
     *  from the card on file (0254; M4): it comes off once Square says nothing was taken, if it is still not owed then. */
    removeWantedAt: timestamp("remove_wanted_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check(
      "gym_member_bills_joining_fee_check",
      sql`${t.joiningFeeMinor} >= 0 AND ${t.joiningFeeMinor} <= ${t.amountMinor} AND (${t.joiningFeeMinor} = 0 OR ${t.periodIndex} IS NOT NULL)`,
    ),
    check("gym_member_bills_freeze_stopped_check", sql`NOT ${t.freezeStopped} OR ${t.fee} = 'freeze'`),
    check("gym_member_bills_fee_kept_check", sql`${t.feeKeptAt} IS NULL OR ${t.fee} IS NOT NULL`),
    check("gym_member_bills_remove_wanted_check", sql`${t.removeWantedAt} IS NULL OR ${t.fee} IS NOT NULL`),
    index("gym_member_bills_fee_review_idx").on(t.gymId).where(sql`${t.fee} IS NOT NULL AND ${t.status} = 'paid' AND ${t.feeKeptAt} IS NULL`),
    check("gym_member_bills_moved_check", sql`${t.movedMinor} BETWEEN 0 AND ${t.amountMinor}`),
    check(
      "gym_member_bills_change_credit_check",
      sql`${t.changeCreditMinor} BETWEEN 0 AND 99999999 AND (${t.changeCreditMinor} = 0 OR ${t.periodIndex} IS NOT NULL)`,
    ),
    check(
      "gym_member_bills_fee_check",
      sql`(${t.periodIndex} IS NULL) = (${t.fee} IS NOT NULL) AND (${t.fee} IS NULL OR (${t.fee} IN ('late_cancel','no_show','freeze','leave_early') AND char_length(${t.feeFor}) BETWEEN 1 AND 80 AND ${t.coversFrom} IS NOT NULL)) AND (${t.fee} IS NOT NULL OR ${t.feeFor} IS NULL) AND (${t.classBookingId} IS NULL OR ${t.fee} IS NOT NULL) AND (${t.fee} NOT IN ('freeze','leave_early') OR (${t.classBookingId} IS NULL AND ${t.ptAppointmentId} IS NULL))`,
    ),
    // `0136` holds its foreign key, which sets the booking to null when it goes.
    // One freeze fee a month of a membership (0156; 18z); a waived one counts.
    uniqueIndex("gym_member_bills_freeze_fee_uq")
      .on(t.heldMembershipId, t.coversFrom)
      .where(sql`${t.fee} = 'freeze' AND (${t.status} <> 'void' OR ${t.voidReason} = 'waived')`),
    // One early cancellation fee a membership (0202; 18v-ii-b); a waived one counts.
    uniqueIndex("gym_member_bills_leave_fee_uq")
      .on(t.heldMembershipId)
      .where(sql`${t.fee} = 'leave_early' AND (${t.status} <> 'void' OR ${t.voidReason} = 'waived')`),
    uniqueIndex("gym_member_bills_class_fee_uq").on(t.classBookingId).where(sql`${t.classBookingId} IS NOT NULL AND ${t.status} <> 'void'`),
    // `0138` holds the session's foreign key, which sets it to null when the session goes.
    check("gym_member_bills_pt_fee_check", sql`(${t.ptAppointmentId} IS NULL OR ${t.fee} IS NOT NULL) AND (${t.ptAppointmentId} IS NULL OR ${t.classBookingId} IS NULL)`),
    uniqueIndex("gym_member_bills_pt_fee_uq").on(t.ptAppointmentId).where(sql`${t.ptAppointmentId} IS NOT NULL AND ${t.status} <> 'void'`),
    index("gym_member_bills_pt_appointment_idx").on(t.ptAppointmentId).where(sql`${t.ptAppointmentId} IS NOT NULL`),
    check(
      "gym_member_bills_tax_check",
      sql`${t.taxPcm} BETWEEN 0 AND 30000 AND (${t.taxIncluded} IS NULL) = (${t.taxPcm} = 0) AND ${t.taxMinor} >= 0 AND ${t.taxMinor} < ${t.amountMinor} AND (${t.taxPcm} > 0 OR ${t.taxMinor} = 0) AND jsonb_typeof(${t.taxes}) = 'array' AND jsonb_array_length(${t.taxes}) <= 10 AND (${t.taxPcm} > 0) = (jsonb_array_length(${t.taxes}) > 0)`,
    ),
    unique("gym_member_bills_period_uq").on(t.heldMembershipId, t.periodIndex),
    check(
      "gym_member_bills_void_check",
      sql`(${t.voidReason} IS NULL) = (${t.voidedOn} IS NULL) AND (${t.voidReason} IS NOT NULL OR ${t.voidedBy} IS NULL) AND (${t.voidReason} IS NULL OR (${t.status} = 'void' AND ${t.voidReason} IN ('mistake','not_charging','other','waived'))) AND (${t.voidReason} <> 'waived' OR ${t.fee} IS NOT NULL)`,
    ),
    unique("gym_member_bills_gym_id_uq").on(t.gymId, t.id),
    check("gym_member_bills_period_check", sql`${t.periodIndex} BETWEEN 0 AND 100000`),
    check("gym_member_bills_amount_check", sql`${t.amountMinor} BETWEEN 1 AND 99999999`),
    check("gym_member_bills_currency_check", sql`${t.currency} ~ '^[A-Z]{3}$'`),
    check("gym_member_bills_status_check", sql`${t.status} IN ('open','paid','void','refunded')`),
    check(
      "gym_member_bills_covers_check",
      sql`(${t.coversFrom} IS NULL) = (${t.coversTo} IS NULL) AND (${t.coversFrom} IS NULL OR ${t.coversTo} >= ${t.coversFrom})`,
    ),
    foreignKey({
      name: "gym_member_bills_membership_fk",
      columns: [t.gymId, t.heldMembershipId],
      foreignColumns: [gymHeldMemberships.gymId, gymHeldMemberships.id],
    }).onDelete("cascade"),
    index("gym_member_bills_open_idx").on(t.gymId, t.dueOn).where(sql`${t.status} = 'open'`),
    index("gym_member_bills_staff_void_idx").on(t.gymId).where(sql`${t.status} = 'void' AND ${t.voidReason} IS NOT NULL`),
    index("gym_member_bills_refunded_idx").on(t.gymId).where(sql`${t.status} = 'refunded'`),
  ],
);

/** One payment recorded against a bill. `seq` is the order they were recorded in (an
 *  identity column in `0093`); a payment taken back keeps its row, with `undone_at`. */
export const gymMemberPayments = pgTable(
  "gym_member_payments",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    gymId: uuid("gym_id")
      .notNull()
      .references(() => gyms.id, { onDelete: "cascade" }),
    billId: uuid("bill_id").notNull(),
    seq: bigint("seq", { mode: "number" }).generatedAlwaysAsIdentity().notNull(),
    amountMinor: integer("amount_minor").notNull(),
    currency: text("currency").notNull(),
    method: text("method").notNull(),
    provider: text("provider"),
    providerPaymentId: text("provider_payment_id"),
    requestKey: uuid("request_key").notNull(),
    paidOn: date("paid_on").notNull(),
    recordedBy: uuid("recorded_by").references(() => users.id, { onDelete: "set null" }),
    undoneAt: timestamp("undone_at", { withTimezone: true }),
    undoneBy: uuid("undone_by").references(() => users.id, { onDelete: "set null" }),
    /** Why staff voided it, picked from a list (0126; 18o); null for one voided before. */
    voidReason: text("void_reason"),
    /** Its receipt's number, the gym's own (0114; 18g-i). */
    receiptNumber: integer("receipt_number").notNull(),
    /** Who paid, as their record was named when it was recorded, where somebody else on the
     *  gym's list pays for this person (0140; 18i); null where they paid for themselves. */
    paidByName: text("paid_by_name"),
    /** That record while it is on the list (0140): a join moves it, and a record deleted for good
     *  blanks the name first and marks `paidByDeleted`, as a payment's own person deleted reads. */
    paidByEntryId: uuid("paid_by_entry_id"),
    paidByDeleted: boolean("paid_by_deleted").notNull().default(false),
    /** The business's tax numbers when it was written (0300; 30a-i); null where it had none. */
    taxDetailsId: uuid("tax_details_id"),
    /** Its own number in a run the law asks for (0302; 30a-ii); both null where it has only the receipt's. */
    paperSeries: text("paper_series"),
    paperNumber: integer("paper_number"),
    createdAt: createdAt(),
  },
  (t) => [
    foreignKey({ name: "gym_member_payments_tax_details_fk", columns: [t.gymId, t.taxDetailsId], foreignColumns: [gymTaxDetails.gymId, gymTaxDetails.id] }),
    check("gym_member_payments_paper_check", sql`(${t.paperSeries} IS NULL) = (${t.paperNumber} IS NULL) AND (${t.paperSeries} IS NULL OR (${t.paperSeries} IN ('INV', 'BOS', 'F') AND ${t.paperNumber} >= 1))`),
    unique("gym_member_payments_paper_uq").on(t.gymId, t.paperSeries, t.paperNumber),
    check("gym_member_payments_paid_by_name_check", sql`${t.paidByName} IS NULL OR char_length(${t.paidByName}) <= 120`),
    check("gym_member_payments_paid_by_check", sql`NOT ${t.paidByDeleted} OR (${t.paidByName} IS NULL AND ${t.paidByEntryId} IS NULL)`),
    // Its `(gym_id, paid_by_entry_id)` key to the gym's list, ON DELETE SET NULL (paid_by_entry_id),
    // is in `0140_member_payers.sql` alone: Drizzle's builder cannot say a column list.
    index("gym_member_payments_paid_by_idx").on(t.gymId, t.paidByEntryId).where(sql`${t.paidByEntryId} IS NOT NULL`),
    check(
      "gym_member_payments_void_reason_check",
      sql`${t.voidReason} IS NULL OR (${t.undoneAt} IS NOT NULL AND ${t.voidReason} IN ('mistake','wrong_amount','wrong_person','other','not_this_bill'))`,
    ),
    unique("gym_member_payments_receipt_uq").on(t.gymId, t.receiptNumber),
    check("gym_member_payments_receipt_check", sql`${t.receiptNumber} >= 1`),
    unique("gym_member_payments_request_uq").on(t.gymId, t.requestKey),
    unique("gym_member_payments_gym_id_uq").on(t.gymId, t.id),
    check("gym_member_payments_amount_check", sql`${t.amountMinor} BETWEEN 1 AND 99999999`),
    check("gym_member_payments_currency_check", sql`${t.currency} ~ '^[A-Z]{3}$'`),
    check("gym_member_payments_method_check", sql`${t.method} IN ('cash','upi','card_at_desk','bank_transfer','link','company','terminal','app','online','cash_app')`),
    check(
      "gym_member_payments_provider_check",
      sql`(${t.method} IN ('company','terminal','app','online','cash_app')) = (${t.provider} IS NOT NULL) AND (${t.provider} IS NULL) = (${t.providerPaymentId} IS NULL) AND (${t.provider} IS NULL OR (char_length(${t.provider}) BETWEEN 1 AND 40 AND char_length(${t.providerPaymentId}) BETWEEN 1 AND 200))`,
    ),
    foreignKey({
      name: "gym_member_payments_bill_fk",
      columns: [t.gymId, t.billId],
      foreignColumns: [gymMemberBills.gymId, gymMemberBills.id],
    }).onDelete("cascade"),
    // A voided payment no longer holds its company's id.
    uniqueIndex("gym_member_payments_provider_uq").on(t.gymId, t.provider, t.providerPaymentId).where(sql`${t.provider} IS NOT NULL AND ${t.undoneAt} IS NULL`),
    index("gym_member_payments_bill_idx").on(t.gymId, t.billId),
  ],
);

/** One refund noted against a payment (§14.2; 18a-ii): the gym's note that it gave
 *  money back. Mirrors `0094_member_refunds.sql`; one taken back keeps its row. */
export const gymMemberRefunds = pgTable(
  "gym_member_refunds",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    gymId: uuid("gym_id")
      .notNull()
      .references(() => gyms.id, { onDelete: "cascade" }),
    paymentId: uuid("payment_id").notNull(),
    amountMinor: integer("amount_minor").notNull(),
    currency: text("currency").notNull(),
    method: text("method").notNull(),
    reason: text("reason").notNull(),
    requestKey: uuid("request_key").notNull(),
    refundedOn: date("refunded_on").notNull(),
    recordedBy: uuid("recorded_by").references(() => users.id, { onDelete: "set null" }),
    undoneAt: timestamp("undone_at", { withTimezone: true }),
    undoneBy: uuid("undone_by").references(() => users.id, { onDelete: "set null" }),
    /** Why staff voided it, picked from a list (0126; 18o); null for one voided before. */
    voidReason: text("void_reason"),
    /** Its receipt's number, the gym's own (0114; 18g-i). */
    receiptNumber: integer("receipt_number").notNull(),
    /** The business's tax numbers when it was written (0300; 30a-i); null where it had none. */
    taxDetailsId: uuid("tax_details_id"),
    /** Its own number in a run the law asks for (0302; 30a-ii); both null where it has only the receipt's. */
    paperSeries: text("paper_series"),
    paperNumber: integer("paper_number"),
    createdAt: createdAt(),
  },
  (t) => [
    foreignKey({ name: "gym_member_refunds_tax_details_fk", columns: [t.gymId, t.taxDetailsId], foreignColumns: [gymTaxDetails.gymId, gymTaxDetails.id] }),
    check("gym_member_refunds_paper_check", sql`(${t.paperSeries} IS NULL) = (${t.paperNumber} IS NULL) AND (${t.paperSeries} IS NULL OR (${t.paperSeries} IN ('CN', 'R') AND ${t.paperNumber} >= 1))`),
    unique("gym_member_refunds_paper_uq").on(t.gymId, t.paperSeries, t.paperNumber),
    check(
      "gym_member_refunds_void_reason_check",
      sql`${t.voidReason} IS NULL OR (${t.undoneAt} IS NOT NULL AND ${t.voidReason} IN ('mistake','wrong_amount','other','square_failed','in_square'))`,
    ),
    unique("gym_member_refunds_receipt_uq").on(t.gymId, t.receiptNumber),
    check("gym_member_refunds_receipt_check", sql`${t.receiptNumber} >= 1`),
    unique("gym_member_refunds_request_uq").on(t.gymId, t.requestKey),
    check("gym_member_refunds_amount_check", sql`${t.amountMinor} BETWEEN 1 AND 99999999`),
    check("gym_member_refunds_currency_check", sql`${t.currency} ~ '^[A-Z]{3}$'`),
    check("gym_member_refunds_method_check", sql`${t.method} IN ('cash','upi','card_at_desk','bank_transfer','company','terminal','app','online','cash_app')`),
    check("gym_member_refunds_reason_check", sql`${t.reason} IN ('paid_twice','charged_too_much','leaving','other','chargeback')`),
    foreignKey({
      name: "gym_member_refunds_payment_fk",
      columns: [t.gymId, t.paymentId],
      foreignColumns: [gymMemberPayments.gymId, gymMemberPayments.id],
    }).onDelete("cascade"),
    index("gym_member_refunds_payment_idx").on(t.gymId, t.paymentId),
  ],
);

/** One person's booking of one class (§13.4; 17c-i). Mirrors `0075_class_bookings.sql`,
 *  which holds the two foreign keys Drizzle's builder cannot express: `(gym_id,
 *  session_id)` → the class, and `(gym_id, entry_id)` → the record, ON DELETE SET NULL
 *  (entry_id). `seq` is the waitlist's order. */
export const gymClassBookings = pgTable(
  "gym_class_bookings",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    seq: bigint("seq", { mode: "number" }).notNull().generatedAlwaysAsIdentity(),
    gymId: uuid("gym_id")
      .notNull()
      .references(() => gyms.id, { onDelete: "cascade" }),
    sessionId: uuid("session_id").notNull(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    entryId: uuid("entry_id"),
    heldMembershipId: uuid("held_membership_id").references(() => gymHeldMemberships.id, { onDelete: "set null" }),
    status: text("status").notNull(),
    packCharged: boolean("pack_charged").notNull().default(false),
    requestKey: uuid("request_key").notNull(),
    /** The request that claimed the place from the waitlist, where a person did. */
    claimKey: uuid("claim_key"),
    createdAt: createdAt(),
    bookedAt: timestamp("booked_at", { withTimezone: true }),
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
    check("gym_class_bookings_push_due_check", sql`${t.pushDue} IS NULL OR (${t.pushDue} IN ('yours','free') AND ${t.pushDueAt} IS NOT NULL)`),
    index("gym_class_bookings_push_idx").on(t.pushDueAt).where(sql`${t.pushDue} IS NOT NULL`),
    unique("gym_class_bookings_request_uq").on(t.gymId, t.requestKey),
    unique("gym_class_bookings_claim_uq").on(t.gymId, t.claimKey),
    check(
      "gym_class_bookings_status_check",
      sql`${t.status} IN ('booked','waitlisted','cancelled','late_cancelled','attended','no_show')`,
    ),
    check(
      "gym_class_bookings_booked_check",
      sql`${t.status} NOT IN ('booked','attended','no_show','late_cancelled') OR ${t.bookedAt} IS NOT NULL`,
    ),
    check(
      "gym_class_bookings_cancelled_check",
      sql`(${t.status} IN ('cancelled','late_cancelled')) = (${t.cancelledAt} IS NOT NULL)`,
    ),
    check("gym_class_bookings_pack_check", sql`NOT ${t.packCharged} OR ${t.bookedAt} IS NOT NULL`),
    uniqueIndex("gym_class_bookings_live_uq")
      .on(t.sessionId, t.userId)
      .where(sql`${t.status} IN ('booked','waitlisted','attended','no_show')`),
    index("gym_class_bookings_session_idx").on(t.gymId, t.sessionId, t.status, t.seq),
    index("gym_class_bookings_user_idx").on(t.userId, t.gymId),
    index("gym_class_bookings_entry_idx").on(t.gymId, t.entryId).where(sql`${t.entryId} IS NOT NULL`),
    index("gym_class_bookings_held_idx").on(t.heldMembershipId).where(sql`${t.heldMembershipId} IS NOT NULL`),
  ],
);

/** Which type a gym linked one of its list's membership words to (§13.2; 17a-iii). */
export const gymMembershipWordLinks = pgTable(
  "gym_membership_word_links",
  {
    gymId: uuid("gym_id")
      .notNull()
      .references(() => gyms.id, { onDelete: "cascade" }),
    wordKey: text("word_key").notNull(),
    word: text("word").notNull(),
    membershipTypeId: uuid("membership_type_id").notNull(),
    linkedBy: uuid("linked_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ name: "gym_membership_word_links_pk", columns: [t.gymId, t.wordKey] }),
    check("gym_membership_word_links_word_check", sql`char_length(${t.word}) BETWEEN 1 AND 40`),
    check("gym_membership_word_links_key_check", sql`${t.wordKey} = lower(${t.word})`),
    foreignKey({
      name: "gym_membership_word_links_type_fk",
      columns: [t.gymId, t.membershipTypeId],
      foreignColumns: [gymMembershipTypes.gymId, gymMembershipTypes.id],
    }).onDelete("cascade"),
    index("gym_membership_word_links_type_idx").on(t.gymId, t.membershipTypeId),
    index("gym_membership_word_links_linked_by_idx").on(t.linkedBy),
  ],
);
