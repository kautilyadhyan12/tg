// Part 4 §3.3 — Plans, subscriptions, billing. Mirrors the DDL 1:1.
import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { createdAt } from "./common.js";

export const plans = pgTable(
  "plans",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    code: text("code").unique().notNull(),
    audience: text("audience").notNull(),
    orgTypes: text("org_types").array(), // null = all org types (org plans only)
    nameKey: text("name_key").notNull(),
    priceMinor: integer("price_minor").notNull(),
    currency: text("currency").notNull(),
    interval: text("interval").notNull(),
    seatCap: integer("seat_cap"), // org plans; every live membership counts, the owner's and staff's included (§10.4)
    trialDays: smallint("trial_days").notNull().default(0), // a gym plan: GYM_TRIAL_DAYS (15); 0 for an individual
    rank: smallint("rank").notNull(), // resolver precedence: free=0, pro=10, org member_entitlements=10
    entitlements: jsonb("entitlements").notNull(), // what the SUBSCRIBER gets
    memberEntitlements: jsonb("member_entitlements"), // org plans: what each MEMBER gets (Pro-level per v1 §9.2)
    active: boolean("active").notNull().default(true),
    /** The Paddle price this plan is sold at (`pri_…`), per environment (`tools/paddle-prices.ts`). */
    paddlePriceId: text("paddle_price_id").unique("plans_paddle_price_id_uq"),
    /** The Razorpay plan an Indian gym plan is sold at (`plan_…`), per account (`tools/razorpay-plans.ts`). */
    razorpayPlanId: text("razorpay_plan_id").unique("plans_razorpay_plan_id_uq"),
    createdAt: createdAt(),
  },
  (t) => [
    check("plans_audience_check", sql`${t.audience} IN ('consumer','org')`),
    check("plans_interval_check", sql`${t.interval} IN ('month','year')`),
  ],
);

export const subscriptions = pgTable(
  "subscriptions",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    ownerType: text("owner_type").notNull(),
    ownerId: uuid("owner_id").notNull(),
    planId: uuid("plan_id")
      .notNull()
      .references(() => plans.id),
    status: text("status").notNull(),
    trialEndsAt: timestamp("trial_ends_at", { withTimezone: true }),
    /** WHEN THIS SUBSCRIPTION STOPPED BEING LIVE — the moment the row left
     *  §4.1's granting set, written by whatever moved it (`trialSweep.ts` today;
     *  dunning and cancellation when Part 5 §8 lands).
     *
     *  **IT EXISTS BECAUSE THE PRODUCT WAS THROWING THAT MOMENT AWAY, and one
     *  thing needs it: Kd's ruling of 2026-08-31 that a gym is ARCHIVED four
     *  months after its plan ends.** A clock has to start somewhere and every
     *  date already on this row answers a different question. `trial_ends_at` is
     *  when a trial was DUE to end — the nightly job acts on it up to 24 hours
     *  later, and nothing ever clears it, so a gym that converts to paying and
     *  lapses a year later still carries a date from its trial. An archive clock
     *  keyed on it would close that gym the same night it stopped paying, which
     *  is `gymHasLivePlan`'s recorded warning (:21580 rule (c)) arriving in a
     *  different reader.
     *
     *  **NULLABLE, AND NOT BACKFILLED (R4.4 expand-then-contract).** Nothing
     *  honest can be written onto the rows that expired before this column
     *  existed: the only record of when they moved is an `audit_log` row, and
     *  an ops table is not a place product behaviour should read from. A NULL
     *  here means "we do not know when this ended", and the archive sweep's
     *  comparison filters it out by itself — so those gyms keep their console
     *  until somebody acts, which is the safe direction.
     *
     *  It is NOT `status`'s twin and must not be read as one: a row can be
     *  `expired` with a NULL here (pre-migration), and the STATUS is what every
     *  live/not-live decision asks (:23711 §2(b)). This answers only "when". */
    endedAt: timestamp("ended_at", { withTimezone: true }),
    currentPeriodEnd: timestamp("current_period_end", { withTimezone: true }),
    cancelAtPeriodEnd: boolean("cancel_at_period_end").notNull().default(false),
    provider: text("provider").notNull(),
    providerRef: text("provider_ref"),
    /** The provider's own `updated_at` for the record this row was last written from
     *  (migration `0041`): an older answer never overwrites a newer one. */
    providerUpdatedAt: timestamp("provider_updated_at", { withTimezone: true }),
    /** The provider's customer id (Paddle `ctm_…`, Razorpay `cust_…`). */
    providerCustomerRef: text("provider_customer_ref"),
    /** When this row last became past_due (migration `0043`); the worker ends the
     *  grace `PAID_PLAN_GRACE_DAYS` after it. Kept on the row the grace expired. */
    pastDueSince: timestamp("past_due_since", { withTimezone: true }),
    /** A trial the gym paid for keeps its free trial's member limit until the first
     *  payment (migration `0044`); null on every other row. */
    trialSeatCap: integer("trial_seat_cap"),
    /** The photo scans each member has for the whole of a business's free trial, kept when the trial starts
     *  (`GYM_TRIAL_SCANS`, Kd 2026-12-16, ROADMAP Stage 3 4a-i); null on every other row, and on a trial begun
     *  before, whose members keep its plan's number a day. */
    trialMemberScans: smallint("trial_member_scans"),
    /** A smaller size the gym chose (migration `0045`), due when its paid month ends
     *  (`pendingFrom`); the gym keeps its whole size until then. */
    pendingPlanId: uuid("pending_plan_id").references(() => plans.id),
    pendingFrom: timestamp("pending_from", { withTimezone: true }),
    /** The size asked for, while a bigger one the members fit is made instead. */
    pendingRequestedPlanId: uuid("pending_requested_plan_id").references(() => plans.id),
    /** When the smaller size's limit started to hold for joins: as its switch begins. */
    pendingHeldAt: timestamp("pending_held_at", { withTimezone: true }),
    /** When billing staff were emailed that the gym has too many members for it. */
    pendingWarnedAt: timestamp("pending_warned_at", { withTimezone: true }),
    /** A smaller size through Razorpay (migration `0061`): the subscription the gym approved
     *  for it, which takes the place of this plan when the paid month ends. */
    pendingSubscriptionRef: text("pending_subscription_ref"),
    cancelReason: text("cancel_reason"),
    /** When our server told the provider to end a plan set to end (migration `0058`): Razorpay
     *  cannot take a cancel back, so it is sent in the hours before the paid month ends. */
    cancelSentAt: timestamp("cancel_sent_at", { withTimezone: true }),
    /** When Razorpay answered that it took that cancel (migration `0146`): `cancel_sent_at` is
     *  claimed before Razorpay is asked, and put back when it does not take it, so only this says
     *  a handed-over plan will not renew, and its next plan may be chosen (4b-vi-b). */
    cancelTakenAt: timestamp("cancel_taken_at", { withTimezone: true }),
    /** The first time this subscription was paid for, written by a trigger (migration `0131`):
     *  a gym that never paid has none on any of its rows (Stage 3 item 2d). */
    paidAt: timestamp("paid_at", { withTimezone: true }),
    /** What the first-people check decided about this free trial (2d): `ended` or `look`, the
     *  gym its first people came from, and when. All three or none (`0131`). */
    trialCheck: text("trial_check"),
    trialCheckGymId: uuid("trial_check_gym_id"),
    trialCheckedAt: timestamp("trial_checked_at", { withTimezone: true }),
    /** The SHA-256 of the browser mark that started this free trial (2c, migration `0133`):
     *  one device, one trial. Never the mark itself. */
    trialDeviceHash: text("trial_device_hash"),
    /** Who started this free trial: the gym's owner then (4b-ii, migration `0139`, by a trigger).
     *  A gym handed over stays counted against them. */
    trialStartedBy: uuid("trial_started_by"),
    /** When Kd last set this free trial's last day on his admin page (14d, migration `0304`): he has looked at the business,
     *  so the first-people check leaves its trial alone. Null on every other row. */
    trialGivenAt: timestamp("trial_given_at", { withTimezone: true }),
    /** Handed to another owner (4b-iii-a, migration `0141`): the plan stops renewing and stays
     *  paid to the end of its month. Who paid for it, and when Paddle confirmed it ends. */
    handedOverAt: timestamp("handed_over_at", { withTimezone: true }),
    handedOverFrom: uuid("handed_over_from"),
    handedOverEndSentAt: timestamp("handed_over_end_sent_at", { withTimezone: true }),
    /** A plan set to end is reminded 7 days and 1 day before (4b-iv, migration `0143`): the end
     *  date each reminder was sent for, so it goes once for that end. */
    endWeekRemindedFor: timestamp("end_week_reminded_for", { withTimezone: true }),
    endDayRemindedFor: timestamp("end_day_reminded_for", { withTimezone: true }),
    /** A new owner's plan chosen before the handed-over plan it follows ended (4b-vi-a, migration
     *  `0145`): its first payment is at that plan's end, which then ends in our records. */
    followsSubscriptionId: uuid("follows_subscription_id"),
    /** Which store sold a plan bought in the app (21e-ii, migration `0279`): Google Play or the App
     *  Store, the only two that do (`0303`). Null on every other row. The phone says where it is
     *  managed by it. */
    store: text("store"),
    /** A test payment, which gives the plan and takes no money: a store's (migration `0303`), or a business's while Paddle or
     *  Razorpay is in its test mode (14d). The admin page never counts it as paying. */
    sandbox: boolean("sandbox").notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [
    check("subscriptions_owner_type_check", sql`${t.ownerType} IN ('user','gym')`),
    check("subscriptions_store_check", sql`${t.store} IS NULL OR (${t.provider} = 'revenuecat' AND ${t.store} IN ('play_store','app_store'))`),
    check(
      "subscriptions_status_check",
      sql`${t.status} IN ('trialing','active','past_due','canceled','expired')`,
    ),
    // `none` = card-less trial, nobody is charging this owner (Part 5 §6.1, and
    // the value list is §0 addendum A's verbatim). Widened by `0015`; the rest
    // of that addendum belongs to the billing card that reads it.
    check(
      "subscriptions_provider_check",
      sql`${t.provider} IN ('none','pilot','razorpay','stripe','revenuecat','paddle')`,
    ),
    uniqueIndex("subscriptions_provider_ref_uq")
      .on(t.provider, t.providerRef)
      .where(sql`${t.providerRef} IS NOT NULL`),
    // Exactly one live sub per owner — double-charging is unrepresentable.
    uniqueIndex("subs_one_live_uq")
      .on(t.ownerType, t.ownerId)
      .where(sql`${t.status} IN ('trialing','active','past_due')`),
    index("subscriptions_status_period_idx").on(t.status, t.currentPeriodEnd), // dunning & expiry sweeps
    check(
      "subscriptions_past_due_since_check",
      sql`${t.pastDueSince} IS NULL OR ${t.status} IN ('past_due','expired')`,
    ),
    check("subscriptions_trial_seat_cap_check", sql`${t.trialSeatCap} IS NULL OR ${t.trialSeatCap} > 0`),
    check("subscriptions_trial_member_scans_check", sql`${t.trialMemberScans} IS NULL OR ${t.trialMemberScans} > 0`),
    check("subscriptions_trial_check_check", sql`${t.trialCheck} IS NULL OR ${t.trialCheck} IN ('ended','look')`),
    check("subscriptions_trial_device_hash_check", sql`${t.trialDeviceHash} IS NULL OR ${t.trialDeviceHash} ~ '^[0-9a-f]{64}$'`),
    index("subscriptions_trial_device_idx").on(t.trialDeviceHash).where(sql`${t.trialDeviceHash} IS NOT NULL`),
    index("subscriptions_owner_idx").on(t.ownerType, t.ownerId),
    index("subscriptions_trial_started_by_idx").on(t.trialStartedBy).where(sql`${t.trialEndsAt} IS NOT NULL`),
    index("subscriptions_handed_over_idx")
      .on(t.handedOverAt)
      .where(sql`${t.handedOverAt} IS NOT NULL AND ${t.status} IN ('trialing','active','past_due')`),
    check(
      "subscriptions_handed_over_check",
      sql`${t.handedOverAt} IS NOT NULL OR (${t.handedOverFrom} IS NULL AND ${t.handedOverEndSentAt} IS NULL)`,
    ),
    check(
      "subscriptions_trial_check_pairing_check",
      sql`(${t.trialCheck} IS NULL) = (${t.trialCheckGymId} IS NULL) AND (${t.trialCheck} IS NULL) = (${t.trialCheckedAt} IS NULL)`,
    ),
    index("subscriptions_trial_look_idx").on(t.trialCheckedAt).where(sql`${t.trialCheck} = 'look'`),
    index("subscriptions_grace_idx").on(t.pastDueSince).where(sql`${t.status} = 'past_due'`),
    check(
      "subscriptions_pending_plan_check",
      sql`(${t.pendingPlanId} IS NULL) = (${t.pendingFrom} IS NULL) AND (${t.pendingPlanId} IS NOT NULL OR (${t.pendingHeldAt} IS NULL AND ${t.pendingWarnedAt} IS NULL AND ${t.pendingRequestedPlanId} IS NULL))`,
    ),
    index("subscriptions_pending_plan_idx").on(t.pendingFrom).where(sql`${t.pendingPlanId} IS NOT NULL`),
    check(
      "subscriptions_pending_ref_check",
      sql`${t.pendingSubscriptionRef} IS NULL OR (${t.pendingPlanId} IS NOT NULL AND ${t.provider} = 'razorpay')`,
    ),
    uniqueIndex("subscriptions_pending_ref_uq")
      .on(t.pendingSubscriptionRef)
      .where(sql`${t.pendingSubscriptionRef} IS NOT NULL`),
    check("subscriptions_cancel_sent_check", sql`${t.cancelSentAt} IS NULL OR ${t.cancelAtPeriodEnd}`),
    index("subscriptions_cancel_due_idx")
      .on(t.currentPeriodEnd)
      .where(sql`${t.cancelAtPeriodEnd} AND ${t.provider} = 'razorpay' AND ${t.status} IN ('trialing','active','past_due')`),
    index("subscriptions_replaced_uncancelled_idx")
      .on(t.endedAt)
      .where(sql`${t.cancelReason} = 'replaced' AND ${t.cancelSentAt} IS NULL`),
    foreignKey({ name: "subscriptions_follows_subscription_fk", columns: [t.followsSubscriptionId], foreignColumns: [t.id] }),
    index("subscriptions_set_to_end_idx")
      .on(t.currentPeriodEnd)
      .where(sql`${t.cancelAtPeriodEnd} AND ${t.status} IN ('trialing','active')`),
  ],
);

/** The free trial codes Kd makes, each used once: a second free trial for a real owner of two gyms (Stage 3 item 2e-i,
 *  migration `0134`; `person_hash`, the hash of their `trial_person_key`), or a longer first free trial for whichever business
 *  types it (14d, migration `0304`; `trial_days`). A typed code is looked up by its hash. The code itself is kept locked
 *  (`modules/admin/codeBox.ts`) until it is used or cancelled, so that his page can show it; `first_letters` and the note are how
 *  he knows it after that, and the batch is the press that made it. */
export const secondTrialCodes = pgTable(
  "second_trial_codes",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    codeHash: text("code_hash").notNull(),
    personHash: text("person_hash"),
    trialDays: smallint("trial_days"),
    codeLocked: text("code_locked"),
    firstLetters: text("first_letters"),
    note: text("note").notNull().default(""),
    createdAt: createdAt(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    batchId: uuid("batch_id"),
    batchNumber: smallint("batch_number"),
    subscriptionId: uuid("subscription_id").references(() => subscriptions.id),
  },
  (t) => [
    unique("second_trial_codes_code_hash_uq").on(t.codeHash),
    unique("second_trial_codes_subscription_uq").on(t.subscriptionId),
    check("second_trial_codes_code_hash_check", sql`${t.codeHash} ~ '^[0-9a-f]{64}$'`),
    check("second_trial_codes_person_hash_check", sql`${t.personHash} ~ '^[0-9a-f]{64}$'`),
    check("second_trial_codes_expires_check", sql`${t.expiresAt} > ${t.createdAt}`),
    check("second_trial_codes_used_check", sql`(${t.usedAt} IS NULL) = (${t.subscriptionId} IS NULL)`),
    check("second_trial_codes_kind_check", sql`(${t.personHash} IS NULL) <> (${t.trialDays} IS NULL)`),
    check("second_trial_codes_trial_days_check", sql`${t.trialDays} IS NULL OR ${t.trialDays} BETWEEN 1 AND 365`),
    check("second_trial_codes_note_check", sql`char_length(${t.note}) <= 100`),
    check("second_trial_codes_cancelled_check", sql`${t.cancelledAt} IS NULL OR ${t.usedAt} IS NULL`),
    check("second_trial_codes_batch_check", sql`(${t.batchId} IS NULL) = (${t.batchNumber} IS NULL)`),
    unique("second_trial_codes_batch_uq").on(t.batchId, t.batchNumber),
    index("second_trial_codes_newest_idx").on(t.createdAt.desc(), t.id.desc()),
  ],
);

export const invoices = pgTable(
  "invoices",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    subscriptionId: uuid("subscription_id")
      .notNull()
      .references(() => subscriptions.id),
    amountMinor: integer("amount_minor").notNull(),
    currency: text("currency").notNull(),
    status: text("status").notNull(),
    providerRef: text("provider_ref").unique(),
    issuedAt: timestamp("issued_at", { withTimezone: true }).notNull(),
    pdfKey: text("pdf_key"),
    createdAt: createdAt(),
  },
  (t) => [
    check("invoices_status_check", sql`${t.status} IN ('paid','failed','refunded','void')`),
  ],
);

export const webhookEvents = pgTable(
  "webhook_events",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    provider: text("provider").notNull(),
    eventId: text("event_id").notNull(),
    payload: jsonb("payload").notNull(),
    receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
    processedAt: timestamp("processed_at", { withTimezone: true }),
    status: text("status").notNull().default("pending"),
    createdAt: createdAt(),
    /** The claim's number, the tries at confirming the event, and when the next may be
     *  made (migration `0039`). */
    attempts: integer("attempts").notNull().default(0),
    tries: integer("tries").notNull().default(0),
    notBefore: timestamp("not_before", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("webhook_events_status_check", sql`${t.status} IN ('pending','done','failed')`),
    check("webhook_events_attempts_check", sql`${t.attempts} >= 0`),
    check("webhook_events_tries_check", sql`${t.tries} >= 0`),
    index("webhook_events_due_idx").on(t.provider, t.notBefore).where(sql`${t.status} = 'pending'`),
    index("webhook_events_processed_idx").on(t.processedAt).where(sql`${t.status} <> 'pending'`),
    unique("webhook_events_provider_event_uq").on(t.provider, t.eventId), // the dedupe that makes v1 §10's enqueue-then-ack safe
  ],
);
