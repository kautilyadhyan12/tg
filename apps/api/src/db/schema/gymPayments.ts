import { sql } from "drizzle-orm";
import { boolean, check, date, foreignKey, index, integer, jsonb, pgTable, primaryKey, text, timestamp, unique, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { citext, createdAt } from "./common.js";
import { users } from "./identity.js";
import { gymMemberListEntries } from "./memberList.js";
import { gymHeldMemberships, gymMemberPayments } from "./memberships.js";
import { gymDiscounts, gymSales } from "./register.js";
import { gyms } from "./tenancy.js";

/** A gym's own payment company (0142; ROADMAP 18d-i): Square today, one row a gym and
 *  company. `account_id` is Square's merchant id. The tokens are locked under
 *  `PAYMENT_TOKENS_KEY` (`tokenBox.ts`) and held only while `state` is `connected`;
 *  `removed` keeps the business's name to say the gym took the app off inside Square. A
 *  connected row with no `location_id` is waiting for the owner to pick one of
 *  `location_choices`. `scopes` (0147): what the gym allowed on Square's page; a row made
 *  before a permission was added is asked to connect again. */
export const gymPaymentConnections = pgTable(
  "gym_payment_connections",
  {
    gymId: uuid("gym_id")
      .notNull()
      .references(() => gyms.id, { onDelete: "cascade" }),
    provider: text("provider").notNull(),
    environment: text("environment").notNull(),
    state: text("state").notNull(),
    accountId: text("account_id").notNull(),
    businessName: text("business_name").notNull(),
    country: text("country").notNull(),
    currency: text("currency").notNull(),
    locationId: text("location_id"),
    locationName: text("location_name"),
    locationChoices: jsonb("location_choices"),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    accessExpiresAt: timestamp("access_expires_at", { withTimezone: true }),
    /** When the worker next renews the tokens; pushed on while a renewal is under way. */
    refreshDueAt: timestamp("refresh_due_at", { withTimezone: true }),
    /** When the worker last read this connection's refunds (0184; 18d-iv-d-i). */
    refundsReadAt: timestamp("refunds_read_at", { withTimezone: true }),
    /** When the worker last read this connection's chargebacks (0187; 18d-iv-e-i). */
    disputesReadAt: timestamp("disputes_read_at", { withTimezone: true }),
    connectedBy: uuid("connected_by").references(() => users.id, { onDelete: "set null" }),
    connectedAt: timestamp("connected_at", { withTimezone: true }).notNull(),
    removedAt: timestamp("removed_at", { withTimezone: true }),
    scopes: text("scopes").array().notNull().default(sql`'{}'::text[]`),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ name: "gym_payment_connections_pk", columns: [t.gymId, t.provider] }),
    check("gym_payment_connections_provider_check", sql`${t.provider} IN ('square')`),
    check("gym_payment_connections_environment_check", sql`${t.environment} IN ('sandbox','production')`),
    check("gym_payment_connections_state_check", sql`${t.state} IN ('connected','removed')`),
    check(
      "gym_payment_connections_tokens_check",
      sql`(${t.state} = 'connected') = (${t.accessToken} IS NOT NULL AND ${t.refreshToken} IS NOT NULL AND ${t.accessExpiresAt} IS NOT NULL AND ${t.refreshDueAt} IS NOT NULL AND ${t.removedAt} IS NULL)`,
    ),
    check("gym_payment_connections_location_check", sql`(${t.locationId} IS NULL) = (${t.locationName} IS NULL) AND (${t.locationId} IS NULL OR ${t.locationChoices} IS NULL)`),
    check("gym_payment_connections_country_check", sql`${t.country} ~ '^[A-Z]{2}$' AND ${t.currency} ~ '^[A-Z]{3}$'`),
    index("gym_payment_connections_account_idx").on(t.provider, t.accountId),
    index("gym_payment_connections_refresh_idx").on(t.refreshDueAt).where(sql`${t.state} = 'connected'`),
  ],
);

/** A press of Connect Square waiting for Square's answer (0142): the one-time value Square
 *  hands back, kept as its SHA-256, for the owner who pressed it, at this gym, once, for
 *  `SQUARE_CONNECT_MINUTES`. */
export const gymPaymentConnectStarts = pgTable(
  "gym_payment_connect_starts",
  {
    stateHash: text("state_hash").primaryKey(),
    gymId: uuid("gym_id")
      .notNull()
      .references(() => gyms.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    provider: text("provider").notNull(),
    environment: text("environment").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    check("gym_payment_connect_starts_provider_check", sql`${t.provider} IN ('square')`),
    check("gym_payment_connect_starts_environment_check", sql`${t.environment} IN ('sandbox','production')`),
    check("gym_payment_connect_starts_hash_check", sql`${t.stateHash} ~ '^[0-9a-f]{64}$'`),
    index("gym_payment_connect_starts_expires_idx").on(t.expiresAt),
  ],
);

/** Tokens Square is still to be told to stop (0142): written in the same step that lets
 *  them go (Disconnect, or a connection refused), and sent by the worker until Square says
 *  so. `whole_account`: end the app's whole access to the account, which only happens when
 *  no other gym here holds it. The token stays locked under the gym it came from. */
export const gymPaymentRevokes = pgTable(
  "gym_payment_revokes",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    gymId: uuid("gym_id").notNull(),
    provider: text("provider").notNull(),
    environment: text("environment").notNull(),
    accountId: text("account_id").notNull(),
    accessToken: text("access_token").notNull(),
    wholeAccount: boolean("whole_account").notNull(),
    tries: integer("tries").notNull().default(0),
    notBefore: timestamp("not_before", { withTimezone: true }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    check("gym_payment_revokes_provider_check", sql`${t.provider} IN ('square')`),
    check("gym_payment_revokes_environment_check", sql`${t.environment} IN ('sandbox','production')`),
    check("gym_payment_revokes_tries_check", sql`${t.tries} >= 0`),
    index("gym_payment_revokes_due_idx").on(t.notBefore),
  ],
);

/** The person a record is in a gym's Square account (0144; ROADMAP 18d-ii): made the first
 *  time a card is saved for them, once. `making_key` stands for Square's id while Square is
 *  asked to make it: every save meanwhile asks with that key, so Square makes one. */
export const gymSquareCustomers = pgTable(
  "gym_square_customers",
  {
    gymId: uuid("gym_id").notNull(),
    entryId: uuid("entry_id").notNull(),
    environment: text("environment").notNull(),
    accountId: text("account_id").notNull(),
    customerId: text("customer_id"),
    makingKey: uuid("making_key"),
    /** Linked to a customer Square already had (0166; ROADMAP 18d-iii-b-ii-b-i, or a merge since), not one the app made. */
    joinedAt: timestamp("joined_at", { withTimezone: true }),
    /** The reference id the app gave the customer when it made it (0171; ROADMAP 18d-iii-b-ii-b-ii-b-ii): the record's id then.
     *  Null for a customer Square already had. A customer Square shows with another reference id is not the one the app made. */
    madeAs: uuid("made_as"),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ name: "gym_square_customers_pk", columns: [t.gymId, t.entryId, t.environment, t.accountId] }),
    check("gym_square_customers_environment_check", sql`${t.environment} IN ('sandbox','production')`),
    check("gym_square_customers_ids_check", sql`${t.accountId} ~ '^[A-Za-z0-9_-]{1,64}$' AND (${t.customerId} IS NULL OR ${t.customerId} ~ '^[A-Za-z0-9_-]{1,64}$')`),
    check("gym_square_customers_made_check", sql`(${t.customerId} IS NULL) = (${t.makingKey} IS NOT NULL)`),
    // A customer Square names in a message (a merge, 18d-iii-b-ii-b-ii-a), found (0164).
    index("gym_square_customers_customer_idx").on(t.environment, t.accountId, t.customerId).where(sql`${t.customerId} IS NOT NULL`),
    foreignKey({ name: "gym_square_customers_entry_fk", columns: [t.gymId, t.entryId], foreignColumns: [gymMemberListEntries.gymId, gymMemberListEntries.id] }).onDelete("cascade"),
  ],
);

/** Customers Square is still to be told to delete (0171; ROADMAP 18d-iii-b-ii-b-ii-b-ii): written in the step that deletes a
 *  record for good, sent by the worker until Square says so. Square's id and the reference id the customer was made with,
 *  never a name, an email or a phone. `customer_id` null: the answer to making it was lost; found by its reference id. */
export const gymSquareCustomerDeletes = pgTable(
  "gym_square_customer_deletes",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    gymId: uuid("gym_id")
      .notNull()
      .references(() => gyms.id, { onDelete: "cascade" }),
    environment: text("environment").notNull(),
    accountId: text("account_id").notNull(),
    customerId: text("customer_id"),
    referenceId: uuid("reference_id").notNull(),
    tries: integer("tries").notNull().default(0),
    notBefore: timestamp("not_before", { withTimezone: true }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    check("gym_square_customer_deletes_environment_check", sql`${t.environment} IN ('sandbox','production')`),
    check("gym_square_customer_deletes_ids_check", sql`${t.accountId} ~ '^[A-Za-z0-9_-]{1,64}$' AND (${t.customerId} IS NULL OR ${t.customerId} ~ '^[A-Za-z0-9_-]{1,64}$')`),
    check("gym_square_customer_deletes_tries_check", sql`${t.tries} >= 0`),
    uniqueIndex("gym_square_customer_deletes_reference_uq").on(t.gymId, t.environment, t.accountId, t.referenceId),
    index("gym_square_customer_deletes_due_idx").on(t.notBefore),
  ],
);

/** What the person agreed to when a card was saved (0144): the words shown, when, and on whose
 *  screen (`desk`: staff's, `app`: the member's own, `terminal`: the gym's Square Terminal,
 *  0148). It outlives a removed card. A record
 *  deleted for good lets go of it with the day (`record_deleted_at`); its link to the record is
 *  checked when the transaction commits, so it is not declared here (as `0108`'s is not). */
export const gymCardAgreements = pgTable(
  "gym_card_agreements",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    gymId: uuid("gym_id")
      .notNull()
      .references(() => gyms.id, { onDelete: "cascade" }),
    entryId: uuid("entry_id"),
    recordDeletedAt: timestamp("record_deleted_at", { withTimezone: true }),
    words: text("words").notNull(),
    screen: text("screen").notNull(),
    screenUserId: uuid("screen_user_id").references(() => users.id, { onDelete: "set null" }),
    /** `terminal` (0148): the Square Terminal the person tapped I agree on. */
    deviceId: text("device_id"),
    brand: text("brand").notNull(),
    last4: text("last4").notNull(),
    agreedAt: timestamp("agreed_at", { withTimezone: true }).notNull(),
    /** The membership it was kept for, when kept from a Terminal payment (18d-vi-c). */
    heldMembershipId: uuid("held_membership_id"),
  },
  (t) => [
    check("gym_card_agreements_words_check", sql`char_length(${t.words}) BETWEEN 20 AND 1000`),
    check(
      "gym_card_agreements_screen_check",
      sql`${t.screen} IN ('desk','app','terminal') AND (${t.screen} = 'terminal') = (${t.deviceId} IS NOT NULL) AND (${t.deviceId} IS NULL OR ${t.deviceId} ~ '^[A-Za-z0-9:_-]{1,100}$')`,
    ),
    check("gym_card_agreements_card_check", sql`${t.brand} ~ '^[A-Z_]{1,40}$' AND ${t.last4} ~ '^[0-9]{4}$'`),
    check("gym_card_agreements_deleted_day_check", sql`${t.entryId} IS NOT NULL OR ${t.recordDeletedAt} IS NOT NULL`),
    index("gym_card_agreements_entry_idx").on(t.gymId, t.entryId),
    index("gym_card_agreements_membership_idx").on(t.gymId, t.heldMembershipId).where(sql`${t.heldMembershipId} IS NOT NULL`),
    index("gym_card_agreements_deleted_idx").on(t.recordDeletedAt).where(sql`${t.entryId} IS NULL`),
  ],
);

/** A record's card on file (0144): one a record, in the Square account it names. The card
 *  number never reaches us: Square's ids and what a screen shows of the card. */
export const gymMemberCards = pgTable(
  "gym_member_cards",
  {
    gymId: uuid("gym_id").notNull(),
    entryId: uuid("entry_id").notNull(),
    environment: text("environment").notNull(),
    accountId: text("account_id").notNull(),
    customerId: text("customer_id").notNull(),
    cardId: text("card_id").notNull(),
    brand: text("brand").notNull(),
    last4: text("last4").notNull(),
    expMonth: integer("exp_month").notNull(),
    expYear: integer("exp_year").notNull(),
    savedFrom: text("saved_from").notNull(),
    savedBy: uuid("saved_by").references(() => users.id, { onDelete: "set null" }),
    agreementId: uuid("agreement_id")
      .notNull()
      .references(() => gymCardAgreements.id),
    savedAt: timestamp("saved_at", { withTimezone: true }).notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull(),
    /** Staff pressed Remove card and Square is being told to stop it (0236; 18k-iv round one's re-check, N1): Buy in the app
     *  does not charge it meanwhile. Cleared if Square refuses; past five minutes it no longer counts. */
    removingSince: timestamp("removing_since", { withTimezone: true }),
    /** Square merged the card's customer into somebody of another name (0167; ROADMAP 18d-iii-b-ii-b-ii-a): the
     *  card is charged through that customer, which never links to this record. */
    mergedAwayAt: timestamp("merged_away_at", { withTimezone: true }),
  },
  (t) => [
    primaryKey({ name: "gym_member_cards_pk", columns: [t.gymId, t.entryId] }),
    unique("gym_member_cards_card_uq").on(t.environment, t.accountId, t.cardId),
    check("gym_member_cards_environment_check", sql`${t.environment} IN ('sandbox','production')`),
    check(
      "gym_member_cards_ids_check",
      sql`${t.accountId} ~ '^[A-Za-z0-9_-]{1,64}$' AND ${t.customerId} ~ '^[A-Za-z0-9_-]{1,64}$' AND ${t.cardId} ~ '^[A-Za-z0-9:_-]{1,192}$'`,
    ),
    check(
      "gym_member_cards_card_check",
      sql`${t.brand} ~ '^[A-Z_]{1,40}$' AND ${t.last4} ~ '^[0-9]{4}$' AND ${t.expMonth} BETWEEN 1 AND 12 AND ${t.expYear} BETWEEN 2000 AND 2200`,
    ),
    check("gym_member_cards_saved_from_check", sql`${t.savedFrom} IN ('desk','app','terminal')`),
    index("gym_member_cards_customer_idx").on(t.environment, t.accountId, t.customerId),
    foreignKey({ name: "gym_member_cards_entry_fk", columns: [t.gymId, t.entryId], foreignColumns: [gymMemberListEntries.gymId, gymMemberListEntries.id] }).onDelete("cascade"),
  ],
);

/** Cards Square is still to be told to stop (0144): replaced by a newer card, or their record
 *  deleted for good or joined to another. Sent by the worker with the gym's own connection to
 *  that account until Square says so. */
export const gymCardDisables = pgTable(
  "gym_card_disables",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    gymId: uuid("gym_id")
      .notNull()
      .references(() => gyms.id, { onDelete: "cascade" }),
    environment: text("environment").notNull(),
    accountId: text("account_id").notNull(),
    cardId: text("card_id").notNull(),
    tries: integer("tries").notNull().default(0),
    notBefore: timestamp("not_before", { withTimezone: true }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    check("gym_card_disables_environment_check", sql`${t.environment} IN ('sandbox','production')`),
    check("gym_card_disables_ids_check", sql`${t.accountId} ~ '^[A-Za-z0-9_-]{1,64}$' AND ${t.cardId} ~ '^[A-Za-z0-9:_-]{1,192}$'`),
    check("gym_card_disables_tries_check", sql`${t.tries} >= 0`),
    index("gym_card_disables_due_idx").on(t.notBefore),
  ],
);

/** A press of Save card (0257; ROADMAP item 27, M8), written before Square is asked and taken away by the transaction that
 *  keeps its card: one left behind is a press whose card Square may have saved with nobody told. The worker looks a quarter
 *  of an hour later for a card marked with that press that no record holds, and owes it its stop.
 *  `request_key` is the press's own key, which the card is marked with at Square; nothing about the person or the card is
 *  kept. `looked_at`: looked, kept a week so that the same press sent again later is not kept as a card Square was told to
 *  stop (`stopped`). */
export const gymCardSaveChecks = pgTable(
  "gym_card_save_checks",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    gymId: uuid("gym_id")
      .notNull()
      .references(() => gyms.id, { onDelete: "cascade" }),
    environment: text("environment").notNull(),
    accountId: text("account_id").notNull(),
    requestKey: uuid("request_key").notNull(),
    pressedAt: timestamp("pressed_at", { withTimezone: true }).notNull(),
    tries: integer("tries").notNull().default(0),
    notBefore: timestamp("not_before", { withTimezone: true }).notNull(),
    lookedAt: timestamp("looked_at", { withTimezone: true }),
    stopped: boolean("stopped").notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [
    unique("gym_card_save_checks_press_key").on(t.gymId, t.requestKey),
    check("gym_card_save_checks_environment_check", sql`${t.environment} IN ('sandbox','production')`),
    check("gym_card_save_checks_account_check", sql`${t.accountId} ~ '^[A-Za-z0-9_-]{1,64}$'`),
    check("gym_card_save_checks_tries_check", sql`${t.tries} >= 0`),
    check("gym_card_save_checks_stopped_check", sql`NOT ${t.stopped} OR ${t.lookedAt} IS NOT NULL`),
    index("gym_card_save_checks_due_idx").on(t.environment, t.notBefore).where(sql`${t.lookedAt} IS NULL`),
  ],
);

/** A gym's Square Terminals (0147; ROADMAP 18d-ii-b-i), in the Square account they were paired
 *  in. `pairing`: Square's code waits for a Terminal to sign in with it until `pair_by`; the
 *  code itself is never kept. `paired`: `device_id` is the Terminal's id at Square, the serial
 *  number under it; one row a Terminal in a Square account, whichever gym. `practice`: one of
 *  Square's simulated Terminals, in its sandbox only. */
export const gymSquareTerminals = pgTable(
  "gym_square_terminals",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    gymId: uuid("gym_id")
      .notNull()
      .references(() => gyms.id, { onDelete: "cascade" }),
    environment: text("environment").notNull(),
    accountId: text("account_id").notNull(),
    state: text("state").notNull(),
    deviceCodeId: text("device_code_id"),
    deviceId: text("device_id"),
    practice: text("practice"),
    pairBy: timestamp("pair_by", { withTimezone: true }),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    pairedAt: timestamp("paired_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    check("gym_square_terminals_environment_check", sql`${t.environment} IN ('sandbox','production')`),
    check("gym_square_terminals_state_check", sql`${t.state} IN ('pairing','paired')`),
    check(
      "gym_square_terminals_ids_check",
      sql`${t.accountId} ~ '^[A-Za-z0-9_-]{1,64}$' AND (${t.deviceCodeId} IS NULL OR ${t.deviceCodeId} ~ '^[A-Za-z0-9_-]{1,64}$') AND (${t.deviceId} IS NULL OR ${t.deviceId} ~ '^[A-Za-z0-9:_-]{1,100}$')`,
    ),
    check(
      "gym_square_terminals_pairing_check",
      sql`(${t.state} = 'pairing') = (${t.deviceCodeId} IS NOT NULL AND ${t.pairBy} IS NOT NULL AND ${t.deviceId} IS NULL AND ${t.pairedAt} IS NULL)`,
    ),
    check("gym_square_terminals_paired_check", sql`(${t.state} = 'paired') = (${t.deviceId} IS NOT NULL AND ${t.pairedAt} IS NOT NULL AND ${t.pairBy} IS NULL)`),
    check(
      "gym_square_terminals_practice_check",
      sql`${t.practice} IS NULL OR (${t.practice} IN ('saves','declines','cancels','times_out','offline','interac') AND ${t.environment} = 'sandbox' AND ${t.state} = 'paired' AND ${t.deviceCodeId} IS NULL)`,
    ),
    uniqueIndex("gym_square_terminals_device_uq").on(t.environment, t.accountId, t.deviceId).where(sql`${t.deviceId} IS NOT NULL`),
    uniqueIndex("gym_square_terminals_pairing_uq").on(t.gymId, t.environment).where(sql`${t.state} = 'pairing'`),
  ],
);

/** Save card on Terminal (0148; ROADMAP 18d-ii-b-ii): one press, while the person agrees on the
 *  gym's Square Terminal (`agreeing`) and inserts or swipes their card (`saving`), then `saved`
 *  or `not_saved` with why, kept a day. The key each Square action is asked with is kept, so
 *  asking again gives back the same action. A record deleted for good or joined lets go of
 *  `entry_id` alone (`ON DELETE SET NULL ("entry_id")`, which Drizzle cannot write, so that
 *  link is not declared here): whatever the Terminal then saves is stopped at Square. */
export const gymTerminalCardSaves = pgTable(
  "gym_terminal_card_saves",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    gymId: uuid("gym_id")
      .notNull()
      .references(() => gyms.id, { onDelete: "cascade" }),
    entryId: uuid("entry_id"),
    environment: text("environment").notNull(),
    accountId: text("account_id").notNull(),
    deviceId: text("device_id").notNull(),
    customerId: text("customer_id").notNull(),
    requestKey: uuid("request_key").notNull(),
    state: text("state").notNull(),
    outcome: text("outcome"),
    words: text("words").notNull(),
    confirmKey: uuid("confirm_key").notNull(),
    confirmActionId: text("confirm_action_id"),
    pickedUp: boolean("picked_up").notNull().default(false),
    agreedAt: timestamp("agreed_at", { withTimezone: true }),
    saveKey: uuid("save_key").notNull(),
    saveActionId: text("save_action_id"),
    /** The first moment Square named the card step (0255, M6): Square's own five minutes count from about then. */
    saveAskedAt: timestamp("save_asked_at", { withTimezone: true }),
    cardId: text("card_id"),
    startedBy: uuid("started_by").references(() => users.id, { onDelete: "set null" }),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull(),
    checkingUntil: timestamp("checking_until", { withTimezone: true }),
    checkedAt: timestamp("checked_at", { withTimezone: true }).notNull(),
    cancelWantedAt: timestamp("cancel_wanted_at", { withTimezone: true }),
    cancelTooLate: boolean("cancel_too_late").notNull().default(false),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
  },
  (t) => [
    check("gym_terminal_card_saves_environment_check", sql`${t.environment} IN ('sandbox','production')`),
    check(
      "gym_terminal_card_saves_ids_check",
      sql`${t.accountId} ~ '^[A-Za-z0-9_-]{1,64}$' AND ${t.deviceId} ~ '^[A-Za-z0-9:_-]{1,100}$' AND ${t.customerId} ~ '^[A-Za-z0-9_-]{1,64}$' AND (${t.confirmActionId} IS NULL OR ${t.confirmActionId} ~ '^[A-Za-z0-9:_-]{1,255}$') AND (${t.saveActionId} IS NULL OR ${t.saveActionId} ~ '^[A-Za-z0-9:_-]{1,255}$') AND (${t.cardId} IS NULL OR ${t.cardId} ~ '^[A-Za-z0-9:_-]{1,192}$')`,
    ),
    check("gym_terminal_card_saves_state_check", sql`${t.state} IN ('agreeing','saving','saved','not_saved')`),
    check(
      "gym_terminal_card_saves_outcome_check",
      sql`(${t.state} IN ('agreeing','saving')) = (${t.outcome} IS NULL AND ${t.finishedAt} IS NULL) AND (${t.outcome} IS NULL OR ${t.outcome} IN ('saved','not_agreed','cancelled_on_terminal','timed_out','no_answer','cancelled','refused','gone','merged_away'))`,
    ),
    check(
      "gym_terminal_card_saves_saved_check",
      sql`(${t.state} = 'saved') = (${t.outcome} IS NOT DISTINCT FROM 'saved') AND (${t.state} <> 'saved' OR (${t.cardId} IS NOT NULL AND ${t.agreedAt} IS NOT NULL))`,
    ),
    check("gym_terminal_card_saves_agreed_check", sql`${t.state} NOT IN ('saving','saved') OR ${t.agreedAt} IS NOT NULL`),
    check("gym_terminal_card_saves_asked_check", sql`${t.saveAskedAt} IS NULL OR ${t.saveActionId} IS NOT NULL`),
    check("gym_terminal_card_saves_words_check", sql`char_length(${t.words}) BETWEEN 20 AND 600`),
    uniqueIndex("gym_terminal_card_saves_request_uq").on(t.gymId, t.requestKey),
    uniqueIndex("gym_terminal_card_saves_device_uq").on(t.environment, t.accountId, t.deviceId).where(sql`${t.state} IN ('agreeing','saving')`),
    uniqueIndex("gym_terminal_card_saves_entry_uq").on(t.gymId, t.entryId).where(sql`${t.state} IN ('agreeing','saving') AND ${t.entryId} IS NOT NULL`),
    index("gym_terminal_card_saves_open_idx").on(t.checkedAt).where(sql`${t.state} IN ('agreeing','saving')`),
    index("gym_terminal_card_saves_done_idx").on(t.finishedAt).where(sql`${t.finishedAt} IS NOT NULL`),
  ],
);

/** Take payment on Terminal (0149; ROADMAP 18d-vi-a): one press, while the amount waits on the
 *  gym's Square Terminal (`waiting`), then `done` with why, kept a day; one whose money Square
 *  took but could not be recorded (`not_recorded`) is kept. The checkout's key is kept, so asking
 *  again gives back the same checkout. `held_membership_id` has no link: the payment is recorded
 *  on whichever record holds the membership when Square answers. A record deleted for good lets
 *  go of `entry_id` alone (`ON DELETE SET NULL ("entry_id")`, in the migration only). */
export const gymTerminalPayments = pgTable(
  "gym_terminal_payments",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    gymId: uuid("gym_id")
      .notNull()
      .references(() => gyms.id, { onDelete: "cascade" }),
    entryId: uuid("entry_id"),
    /** Null for a basket at Sell (0153; 18d-vi-b-ii). */
    heldMembershipId: uuid("held_membership_id"),
    periodIndex: integer("period_index"),
    /** A fee of the membership (18d-vi-b-i), in place of a period. */
    feeBillId: uuid("fee_bill_id"),
    /** A basket at Sell (0153; 18d-vi-b-ii), as priced at the press, in place of a membership. */
    sale: jsonb("sale"),
    /** The sale's receipt, once Square took the money and the sale is recorded. */
    saleReceiptNumber: integer("sale_receipt_number"),
    amountMinor: integer("amount_minor").notNull(),
    currency: text("currency").notNull(),
    environment: text("environment").notNull(),
    accountId: text("account_id").notNull(),
    locationId: text("location_id").notNull(),
    deviceId: text("device_id").notNull(),
    requestKey: uuid("request_key").notNull(),
    state: text("state").notNull(),
    outcome: text("outcome"),
    checkoutKey: uuid("checkout_key").notNull(),
    checkoutId: text("checkout_id"),
    pickedUp: boolean("picked_up").notNull().default(false),
    squarePaymentId: text("square_payment_id"),
    memberPaymentId: uuid("member_payment_id"),
    startedBy: uuid("started_by").references(() => users.id, { onDelete: "set null" }),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull(),
    checkingUntil: timestamp("checking_until", { withTimezone: true }),
    checkedAt: timestamp("checked_at", { withTimezone: true }).notNull(),
    cancelWantedAt: timestamp("cancel_wanted_at", { withTimezone: true }),
    cancelTooLate: boolean("cancel_too_late").notNull().default(false),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    /** Keeping the card it is paid with (18d-vi-c): the words the Terminal shows, and how far it got. */
    cardWords: text("card_words"),
    cardStep: text("card_step"),
    confirmKey: uuid("confirm_key"),
    confirmActionId: text("confirm_action_id"),
    /** Square's time of the person's answer on the Terminal. */
    cardAnsweredAt: timestamp("card_answered_at", { withTimezone: true }),
    cardKey: uuid("card_key"),
    cardBrand: text("card_brand"),
    cardLast4: text("card_last4"),
  },
  (t) => [
    check("gym_terminal_payments_card_check", sql`(${t.cardStep} IS NULL) = (${t.cardWords} IS NULL) AND (${t.cardStep} IS NULL OR ${t.cardStep} IN ('agreeing','paying','declined','keeping','saved','not_saved','square_refused'))`),
    index("gym_terminal_payments_keeping_idx").on(t.checkedAt).where(sql`${t.cardStep} = 'keeping'`),
    check("gym_terminal_payments_environment_check", sql`${t.environment} IN ('sandbox','production')`),
    check(
      "gym_terminal_payments_ids_check",
      sql`${t.accountId} ~ '^[A-Za-z0-9_-]{1,64}$' AND ${t.locationId} ~ '^[A-Za-z0-9_-]{1,64}$' AND ${t.deviceId} ~ '^[A-Za-z0-9:_-]{1,100}$' AND (${t.checkoutId} IS NULL OR ${t.checkoutId} ~ '^[A-Za-z0-9:_-]{1,255}$') AND (${t.squarePaymentId} IS NULL OR ${t.squarePaymentId} ~ '^[A-Za-z0-9_-]{1,192}$')`,
    ),
    check("gym_terminal_payments_amount_check", sql`${t.amountMinor} BETWEEN 1 AND 99999999 AND ${t.currency} ~ '^[A-Z]{3}$' AND (${t.periodIndex} IS NULL OR ${t.periodIndex} >= 0)`),
    check("gym_terminal_payments_bill_check", sql`num_nonnulls(${t.periodIndex}, ${t.feeBillId}, ${t.sale}) = 1 AND (${t.heldMembershipId} IS NULL) = (${t.sale} IS NOT NULL)`),
    check("gym_terminal_payments_state_check", sql`${t.state} IN ('waiting','done')`),
    check(
      "gym_terminal_payments_outcome_check",
      sql`(${t.state} = 'waiting') = (${t.outcome} IS NULL AND ${t.finishedAt} IS NULL) AND (${t.outcome} IS NULL OR ${t.outcome} IN ('paid','cancelled_on_terminal','timed_out','no_answer','cancelled','refused','gone','not_recorded'))`,
    ),
    check(
      "gym_terminal_payments_paid_check",
      sql`((${t.outcome} IS NOT DISTINCT FROM 'paid') = (${t.memberPaymentId} IS NOT NULL OR ${t.saleReceiptNumber} IS NOT NULL)) AND (${t.memberPaymentId} IS NULL OR ${t.saleReceiptNumber} IS NULL) AND (${t.outcome} NOT IN ('paid','not_recorded') OR ${t.squarePaymentId} IS NOT NULL)`,
    ),
    uniqueIndex("gym_terminal_payments_request_uq").on(t.gymId, t.requestKey),
    uniqueIndex("gym_terminal_payments_device_uq").on(t.environment, t.accountId, t.deviceId).where(sql`${t.state} = 'waiting'`),
    uniqueIndex("gym_terminal_payments_membership_uq").on(t.gymId, t.heldMembershipId).where(sql`${t.state} = 'waiting'`),
    uniqueIndex("gym_terminal_payments_square_payment_uq").on(t.environment, t.accountId, t.squarePaymentId).where(sql`${t.squarePaymentId} IS NOT NULL`),
    index("gym_terminal_payments_sale_idx").on(t.gymId).where(sql`${t.state} = 'waiting' AND ${t.sale} IS NOT NULL`),
    index("gym_terminal_payments_entry_idx").on(t.gymId, t.entryId).where(sql`${t.state} = 'waiting'`),
    index("gym_terminal_payments_open_idx").on(t.checkedAt).where(sql`${t.state} = 'waiting'`),
    index("gym_terminal_payments_done_idx").on(t.finishedAt).where(sql`${t.finishedAt} IS NOT NULL`),
  ],
);

/** The saved card charged (0158; ROADMAP 18d-iii-i): the app's own charge of a renewing
 *  membership's bill or a freeze fee on its date (`by_schedule`), or staff pressing Charge card on
 *  file. `payment_key` is Square's idempotency key (the bill's id for the app's, the row's own for a
 *  press), so asking again gives back the same payment. While `charging`, nothing else pays, voids
 *  or cancels that membership's bills. Kept: a bill reads "declined" from its newest one. The
 *  record links (`entry_id`, `payer_entry_id`, each `ON DELETE SET NULL` of that column alone) are
 *  in the migration only, as `gym_terminal_payments`' is. */
export const gymCardCharges = pgTable(
  "gym_card_charges",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    gymId: uuid("gym_id")
      .notNull()
      .references(() => gyms.id, { onDelete: "cascade" }),
    entryId: uuid("entry_id"),
    heldMembershipId: uuid("held_membership_id").notNull(),
    /** Null only for a press paying a period whose bill is not open yet. */
    billId: uuid("bill_id"),
    /** Null for a fee. */
    periodIndex: integer("period_index"),
    /** Whose card: the person's own, or the record that pays for them (18i). */
    payerEntryId: uuid("payer_entry_id"),
    environment: text("environment").notNull(),
    accountId: text("account_id").notNull(),
    locationId: text("location_id").notNull(),
    customerId: text("customer_id").notNull(),
    cardId: text("card_id").notNull(),
    brand: text("brand").notNull(),
    last4: text("last4").notNull(),
    amountMinor: integer("amount_minor").notNull(),
    currency: text("currency").notNull(),
    bySchedule: boolean("by_schedule").notNull(),
    requestKey: uuid("request_key").notNull(),
    paymentKey: text("payment_key").notNull(),
    state: text("state").notNull(),
    outcome: text("outcome"),
    /** Square's code for a decline or a refusal. */
    declineCode: text("decline_code"),
    squarePaymentId: text("square_payment_id"),
    memberPaymentId: uuid("member_payment_id"),
    startedBy: uuid("started_by").references(() => users.id, { onDelete: "set null" }),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull(),
    checkingUntil: timestamp("checking_until", { withTimezone: true }),
    checkedAt: timestamp("checked_at", { withTimezone: true }).notNull(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    /** On a decline the app tries again by itself (0160; 18d-iii-ii-a), the gym day it does. */
    nextTryOn: date("next_try_on"),
  },
  (t) => [
    check("gym_card_charges_environment_check", sql`${t.environment} IN ('sandbox','production')`),
    check(
      "gym_card_charges_ids_check",
      sql`${t.accountId} ~ '^[A-Za-z0-9_-]{1,64}$' AND ${t.locationId} ~ '^[A-Za-z0-9_-]{1,64}$' AND ${t.customerId} ~ '^[A-Za-z0-9_-]{1,64}$' AND ${t.cardId} ~ '^[A-Za-z0-9:_-]{1,192}$' AND (${t.squarePaymentId} IS NULL OR ${t.squarePaymentId} ~ '^[A-Za-z0-9_-]{1,192}$') AND char_length(${t.paymentKey}) BETWEEN 1 AND 45`,
    ),
    check("gym_card_charges_card_check", sql`${t.brand} ~ '^[A-Z_]{1,40}$' AND ${t.last4} ~ '^[0-9]{4}$'`),
    check("gym_card_charges_amount_check", sql`${t.amountMinor} BETWEEN 1 AND 99999999 AND ${t.currency} ~ '^[A-Z]{3}$' AND (${t.periodIndex} IS NULL OR ${t.periodIndex} >= 0)`),
    check("gym_card_charges_by_check", sql`NOT ${t.bySchedule} OR (${t.startedBy} IS NULL AND ${t.billId} IS NOT NULL)`),
    check("gym_card_charges_bill_check", sql`${t.billId} IS NOT NULL OR ${t.periodIndex} IS NOT NULL`),
    check(
      "gym_card_charges_state_check",
      sql`${t.state} IN ('charging','done') AND (${t.state} = 'charging') = (${t.outcome} IS NULL AND ${t.finishedAt} IS NULL) AND (${t.outcome} IS NULL OR ${t.outcome} IN ('paid','declined','refused','not_recorded','gone'))`,
    ),
    check(
      "gym_card_charges_paid_check",
      sql`((${t.outcome} IS NOT DISTINCT FROM 'paid') = (${t.memberPaymentId} IS NOT NULL)) AND (${t.outcome} NOT IN ('paid','not_recorded') OR ${t.squarePaymentId} IS NOT NULL)`,
    ),
    check(
      "gym_card_charges_decline_check",
      sql`(${t.declineCode} IS NULL OR (${t.outcome} IN ('declined','refused') AND ${t.declineCode} ~ '^[A-Z0-9_]{1,60}$')) AND (${t.outcome} IS DISTINCT FROM 'declined' OR ${t.declineCode} IS NOT NULL)`,
    ),
    uniqueIndex("gym_card_charges_request_uq").on(t.gymId, t.requestKey),
    uniqueIndex("gym_card_charges_payment_key_uq").on(t.environment, t.accountId, t.paymentKey),
    check("gym_card_charges_next_try_check", sql`${t.nextTryOn} IS NULL OR ${t.outcome} = 'declined'`),
    uniqueIndex("gym_card_charges_schedule_uq").on(t.gymId, t.paymentKey).where(sql`${t.bySchedule}`),
    uniqueIndex("gym_card_charges_membership_uq").on(t.gymId, t.heldMembershipId).where(sql`${t.state} = 'charging'`),
    uniqueIndex("gym_card_charges_square_payment_uq").on(t.environment, t.accountId, t.squarePaymentId).where(sql`${t.squarePaymentId} IS NOT NULL`),
    index("gym_card_charges_bill_idx").on(t.gymId, t.billId, t.startedAt),
    index("gym_card_charges_period_idx").on(t.gymId, t.heldMembershipId, t.periodIndex).where(sql`${t.billId} IS NULL`),
    index("gym_card_charges_open_idx").on(t.checkedAt).where(sql`${t.state} = 'charging'`),
    index("gym_card_charges_card_idx").on(t.gymId, t.cardId).where(sql`${t.outcome} = 'declined'`),
    index("gym_card_charges_retry_idx").on(t.nextTryOn).where(sql`${t.nextTryOn} IS NOT NULL`),
  ],
);

/** A chargeback on a payment this gym holds (0187; 18d-iv-e-i): Square's own record, one row a dispute at a gym. */
export const gymSquareDisputes = pgTable(
  "gym_square_disputes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    gymId: uuid("gym_id")
      .notNull()
      .references(() => gyms.id, { onDelete: "cascade" }),
    environment: text("environment").notNull(),
    accountId: text("account_id").notNull(),
    squareDisputeId: text("square_dispute_id").notNull(),
    squarePaymentId: text("square_payment_id").notNull(),
    amountMinor: integer("amount_minor").notNull(),
    currency: text("currency").notNull(),
    state: text("state").notNull(),
    reason: text("reason"),
    dueAt: timestamp("due_at", { withTimezone: true }),
    brand: text("brand"),
    last4: text("last4"),
    squareUpdatedAt: timestamp("square_updated_at", { withTimezone: true }),
    lostWrittenAt: timestamp("lost_written_at", { withTimezone: true }),
    chargesRestartedAt: timestamp("charges_restarted_at", { withTimezone: true }),
    chargesRestartedBy: uuid("charges_restarted_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    changedAt: timestamp("changed_at", { withTimezone: true }).notNull(),
  },
  (t) => [
    uniqueIndex("gym_square_disputes_one_idx").on(t.gymId, t.environment, t.squareDisputeId),
    index("gym_square_disputes_payment_idx").on(t.gymId, t.squarePaymentId),
    index("gym_square_disputes_stops_idx").on(t.gymId, t.squarePaymentId).where(sql`${t.state} NOT IN ('WON','INQUIRY_CLOSED')`),
    check("gym_square_disputes_state_check", sql`${t.state} IN ('INQUIRY_EVIDENCE_REQUIRED','INQUIRY_PROCESSING','INQUIRY_CLOSED','EVIDENCE_REQUIRED','PROCESSING','WON','LOST','ACCEPTED','UNKNOWN')`),
    check("gym_square_disputes_amount_check", sql`${t.amountMinor} >= 0`),
  ],
);

/** One press of Refund to card (0177; ROADMAP 18d-iv-a), kept. `id` is the key Square is asked with. `asking`: Square has
 *  not answered, at most one on a payment. Once Square takes it up, `member_refund_id` is the row of `gym_member_refunds` that
 *  holds the money as given back; `look_at` is when the worker next reads Square while it is `pending`. `outcome`: `refused`
 *  (Square said no: no money went), `failed` (Square took it up, then said it failed), `lost` (never answered: checked in
 *  Square). */
export const gymSquareRefunds = pgTable(
  "gym_square_refunds",
  {
    id: uuid("id").primaryKey(),
    gymId: uuid("gym_id")
      .notNull()
      .references(() => gyms.id, { onDelete: "cascade" }),
    paymentId: uuid("payment_id"),
    memberRefundId: uuid("member_refund_id"),
    /** A sale (0180; 18d-iv-b-ii), in place of a member's payment: one product, with how many go back on the shelf; or all
     *  of the sale, with `parts`, what each product takes, and `saleId` its first. */
    saleId: uuid("sale_id"),
    restock: integer("restock").notNull().default(0),
    parts: jsonb("parts"),
    environment: text("environment").notNull(),
    accountId: text("account_id").notNull(),
    squarePaymentId: text("square_payment_id").notNull(),
    squareRefundId: text("square_refund_id"),
    amountMinor: integer("amount_minor").notNull(),
    currency: text("currency").notNull(),
    reason: text("reason").notNull(),
    brand: text("brand"),
    last4: text("last4"),
    requestKey: uuid("request_key").notNull(),
    state: text("state").notNull(),
    outcome: text("outcome"),
    code: text("code"),
    looks: integer("looks").notNull().default(0),
    lookAt: timestamp("look_at", { withTimezone: true }),
    startedBy: uuid("started_by").references(() => users.id, { onDelete: "set null" }),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull(),
    checkedAt: timestamp("checked_at", { withTimezone: true }).notNull(),
    checkingUntil: timestamp("checking_until", { withTimezone: true }),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    /** A refund that failed or that Square never answered, which staff said needs none (0181; 18d-iv-b-iii): when and who. */
    noRefundAt: timestamp("no_refund_at", { withTimezone: true }),
    noRefundBy: uuid("no_refund_by").references(() => users.id, { onDelete: "set null" }),
    /** A refund on the Terminal (0182; 18d-iv-c), where Square needs the card present: the Terminal, Square's own id for the
     *  request, and how it stands there. */
    deviceId: text("device_id"),
    terminalRefundId: text("terminal_refund_id"),
    pickedUp: boolean("picked_up").notNull().default(false),
    cancelWantedAt: timestamp("cancel_wanted_at", { withTimezone: true }),
    cancelTooLate: boolean("cancel_too_late").notNull().default(false),
    /** Square's own record of a refund made inside Square, which no press made (0184; 18d-iv-d-i). */
    fromSquare: boolean("from_square").notNull().default(false),
    /** Square refunded part of a basket and names no product (0186; 18d-iv-d-ii): no refund row holds the money until staff say which. */
    toPlace: boolean("to_place").notNull().default(false),
    /** Staff said which product, and so answered the shelf question. */
    chosen: boolean("chosen").notNull().default(false),
  },
  (t) => [
    unique("gym_square_refunds_request_uq").on(t.gymId, t.requestKey),
    check("gym_square_refunds_environment_check", sql`${t.environment} IN ('sandbox','production')`),
    check("gym_square_refunds_amount_check", sql`${t.amountMinor} BETWEEN 1 AND 99999999 AND ${t.currency} ~ '^[A-Z]{3}$'`),
    check("gym_square_refunds_reason_check", sql`${t.reason} IN ('paid_twice','charged_too_much','leaving','other','returned','faulty','chargeback')`),
    check("gym_square_refunds_for_check", sql`num_nonnulls(${t.paymentId}, ${t.saleId}) = 1 AND (${t.saleId} IS NOT NULL OR (${t.restock} = 0 AND ${t.parts} IS NULL)) AND (${t.paymentId} IS NOT NULL OR ${t.memberRefundId} IS NULL)`),
    check("gym_square_refunds_restock_check", sql`${t.restock} BETWEEN 0 AND 99`),
    check("gym_square_refunds_card_check", sql`(${t.brand} IS NULL OR ${t.brand} ~ '^[A-Z_]{1,40}$') AND (${t.last4} IS NULL OR ${t.last4} ~ '^[0-9]{4}$') AND (${t.brand} IS NULL) = (${t.last4} IS NULL)`),
    check("gym_square_refunds_ids_check", sql`${t.squarePaymentId} ~ '^[A-Za-z0-9_-]{1,192}$' AND (${t.squareRefundId} IS NULL OR ${t.squareRefundId} ~ '^[A-Za-z0-9_-]{1,255}$')`),
    check("gym_square_refunds_state_check", sql`${t.state} IN ('asking','pending','done')`),
    check("gym_square_refunds_outcome_check", sql`(${t.state} = 'done') = (${t.outcome} IS NOT NULL) AND (${t.outcome} IS NULL OR ${t.outcome} IN ('completed','failed','refused','lost','cancelled'))`),
    check("gym_square_refunds_taken_up_check", sql`(${t.reason} = 'chargeback' AND ${t.state} = 'done' AND ${t.outcome} = 'completed' AND ${t.squareRefundId} IS NULL) OR (${t.reason} <> 'chargeback' AND (${t.state} = 'pending' OR COALESCE(${t.outcome} IN ('completed','failed'), false)) = (${t.squareRefundId} IS NOT NULL))`),
    check("gym_square_refunds_code_check", sql`${t.code} IS NULL OR ${t.code} ~ '^[A-Z0-9_]{1,60}$'`),
    foreignKey({ name: "gym_square_refunds_payment_fk", columns: [t.gymId, t.paymentId], foreignColumns: [gymMemberPayments.gymId, gymMemberPayments.id] }).onDelete("cascade"),
    uniqueIndex("gym_square_refunds_asking_uq").on(t.gymId, t.paymentId).where(sql`${t.state} = 'asking'`),
    foreignKey({ name: "gym_square_refunds_sale_fk", columns: [t.gymId, t.saleId], foreignColumns: [gymSales.gymId, gymSales.id] }).onDelete("cascade"),
    uniqueIndex("gym_square_refunds_sale_asking_uq").on(t.gymId, t.squarePaymentId).where(sql`${t.state} = 'asking' AND ${t.saleId} IS NOT NULL`),
    index("gym_square_refunds_sale_idx").on(t.gymId, t.saleId).where(sql`${t.saleId} IS NOT NULL`),
    uniqueIndex("gym_square_refunds_refund_uq").on(t.environment, t.squareRefundId).where(sql`${t.squareRefundId} IS NOT NULL`),
    index("gym_square_refunds_payment_idx").on(t.gymId, t.paymentId),
    index("gym_square_refunds_lost_look_idx").on(t.lookAt).where(sql`${t.outcome} = 'lost' AND ${t.lookAt} IS NOT NULL`),
    check("gym_square_refunds_terminal_check", sql`(${t.deviceId} IS NOT NULL OR (${t.terminalRefundId} IS NULL AND ${t.outcome} IS DISTINCT FROM 'cancelled')) AND (${t.terminalRefundId} IS NULL OR ${t.terminalRefundId} ~ '^[A-Za-z0-9:_-]{1,255}$')`),
    index("gym_square_refunds_terminal_idx").on(t.environment, t.accountId, t.deviceId).where(sql`${t.state} = 'asking' AND ${t.deviceId} IS NOT NULL`),
    check("gym_square_refunds_no_refund_check", sql`${t.noRefundAt} IS NULL OR ${t.outcome} IN ('failed','lost')`),
    index("gym_square_refunds_review_idx").on(t.gymId, t.startedAt).where(sql`${t.noRefundAt} IS NULL AND (${t.state} = 'pending' OR ${t.outcome} IN ('failed','lost'))`),
    index("gym_square_refunds_member_refund_idx").on(t.gymId, t.memberRefundId).where(sql`${t.memberRefundId} IS NOT NULL`),
    check("gym_square_refunds_to_place_check", sql`NOT ${t.toPlace} OR (${t.saleId} IS NOT NULL AND ${t.fromSquare} AND ${t.parts} IS NULL)`),
    index("gym_square_refunds_to_place_idx").on(t.gymId, t.saleId).where(sql`${t.toPlace}`),
    index("gym_square_refunds_open_idx").on(t.environment, t.state, t.lookAt).where(sql`${t.state} <> 'done'`),
  ],
);

/** The email telling a cardholder their payment did not go through (0160; 18d-iii-ii-a): one a
 *  period of a membership (`bill_id` null; a press paying ahead has no bill yet) or one a fee (by its
 *  bill), written with its first decline. The address is kept only while it waits to go. The record
 *  link (`entry_id`, `ON DELETE SET NULL` of that column alone) is in the migration only. */
export const gymCardDeclineNotices = pgTable(
  "gym_card_decline_notices",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    gymId: uuid("gym_id")
      .notNull()
      .references(() => gyms.id, { onDelete: "cascade" }),
    heldMembershipId: uuid("held_membership_id").notNull(),
    /** The period it is about; null for a fee. */
    periodIndex: integer("period_index"),
    /** The fee it is about; null for a period. */
    billId: uuid("bill_id"),
    chargeId: uuid("charge_id")
      .notNull()
      .references(() => gymCardCharges.id, { onDelete: "cascade" }),
    /** The cardholder's record: the person's own, or whoever pays for them. */
    entryId: uuid("entry_id"),
    email: citext("email"),
    state: text("state").notNull(),
    reason: text("reason"),
    attempts: integer("attempts").notNull().default(0),
    notBefore: timestamp("not_before", { withTimezone: true }).notNull(),
    leaseUntil: timestamp("lease_until", { withTimezone: true }),
    maybeSentAt: timestamp("maybe_sent_at", { withTimezone: true }),
    providerId: text("provider_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
  },
  (t) => [
    check("gym_card_decline_notices_target_check", sql`(${t.periodIndex} IS NULL) = (${t.billId} IS NOT NULL) AND (${t.periodIndex} IS NULL OR ${t.periodIndex} >= 0)`),
    check("gym_card_decline_notices_state_check", sql`${t.state} IN ('queued','sending','sent','skipped','failed')`),
    check("gym_card_decline_notices_email_check", sql`(${t.state} IN ('queued','sending') OR ${t.email} IS NULL) AND (${t.email} IS NULL OR length(${t.email}) <= 254)`),
    check("gym_card_decline_notices_waiting_check", sql`${t.state} NOT IN ('queued','sending') OR ${t.email} IS NOT NULL`),
    check("gym_card_decline_notices_lease_check", sql`(${t.state} = 'sending') = (${t.leaseUntil} IS NOT NULL)`),
    check("gym_card_decline_notices_finished_check", sql`(${t.state} IN ('sent','skipped','failed')) = (${t.finishedAt} IS NOT NULL)`),
    check("gym_card_decline_notices_reason_check", sql`((${t.state} IN ('skipped','failed')) = (${t.reason} IS NOT NULL)) AND (${t.reason} IS NULL OR ${t.reason} ~ '^[a-z_]{1,40}$')`),
    check("gym_card_decline_notices_provider_check", sql`${t.providerId} IS NULL OR (${t.state} = 'sent' AND length(${t.providerId}) <= 100)`),
    check("gym_card_decline_notices_attempts_check", sql`${t.attempts} >= 0`),
    uniqueIndex("gym_card_decline_notices_period_uq").on(t.gymId, t.heldMembershipId, t.periodIndex).where(sql`${t.periodIndex} IS NOT NULL`),
    uniqueIndex("gym_card_decline_notices_fee_uq").on(t.gymId, t.billId).where(sql`${t.billId} IS NOT NULL`),
    index("gym_card_decline_notices_due_idx").on(t.notBefore, t.id).where(sql`${t.state} IN ('queued','sending')`),
    index("gym_card_decline_notices_sent_idx").on(t.finishedAt).where(sql`${t.state} = 'sent'`),
  ],
);

/** The email reminding a cardholder that their card on file expires this month (0163; 18d-iii-c):
 *  one a card and expiry date, for a gym that switched it on. The address is kept only while it
 *  waits to go. The record link (`entry_id`, `ON DELETE SET NULL` of that column alone) is in the
 *  migration only. */
export const gymCardExpiryNotices = pgTable(
  "gym_card_expiry_notices",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    gymId: uuid("gym_id")
      .notNull()
      .references(() => gyms.id, { onDelete: "cascade" }),
    /** The cardholder's record. */
    entryId: uuid("entry_id"),
    environment: text("environment").notNull(),
    accountId: text("account_id").notNull(),
    cardId: text("card_id").notNull(),
    expMonth: integer("exp_month").notNull(),
    expYear: integer("exp_year").notNull(),
    email: citext("email"),
    state: text("state").notNull(),
    reason: text("reason"),
    attempts: integer("attempts").notNull().default(0),
    notBefore: timestamp("not_before", { withTimezone: true }).notNull(),
    leaseUntil: timestamp("lease_until", { withTimezone: true }),
    maybeSentAt: timestamp("maybe_sent_at", { withTimezone: true }),
    providerId: text("provider_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
  },
  (t) => [
    check("gym_card_expiry_notices_environment_check", sql`${t.environment} IN ('sandbox','production')`),
    check("gym_card_expiry_notices_ids_check", sql`${t.accountId} ~ '^[A-Za-z0-9_-]{1,64}$' AND ${t.cardId} ~ '^[A-Za-z0-9:_-]{1,192}$'`),
    check("gym_card_expiry_notices_expiry_check", sql`${t.expMonth} BETWEEN 1 AND 12 AND ${t.expYear} BETWEEN 2000 AND 2200`),
    check("gym_card_expiry_notices_state_check", sql`${t.state} IN ('queued','sending','sent','skipped','failed')`),
    check("gym_card_expiry_notices_email_check", sql`(${t.state} IN ('queued','sending') OR ${t.email} IS NULL) AND (${t.email} IS NULL OR length(${t.email}) <= 254)`),
    check("gym_card_expiry_notices_waiting_check", sql`${t.state} NOT IN ('queued','sending') OR ${t.email} IS NOT NULL`),
    check("gym_card_expiry_notices_lease_check", sql`(${t.state} = 'sending') = (${t.leaseUntil} IS NOT NULL)`),
    check("gym_card_expiry_notices_finished_check", sql`(${t.state} IN ('sent','skipped','failed')) = (${t.finishedAt} IS NOT NULL)`),
    check("gym_card_expiry_notices_reason_check", sql`((${t.state} IN ('skipped','failed')) = (${t.reason} IS NOT NULL)) AND (${t.reason} IS NULL OR ${t.reason} ~ '^[a-z_]{1,40}$')`),
    check("gym_card_expiry_notices_provider_check", sql`${t.providerId} IS NULL OR (${t.state} = 'sent' AND length(${t.providerId}) <= 100)`),
    check("gym_card_expiry_notices_attempts_check", sql`${t.attempts} >= 0`),
    uniqueIndex("gym_card_expiry_notices_card_uq").on(t.gymId, t.environment, t.accountId, t.cardId, t.expYear, t.expMonth),
    index("gym_card_expiry_notices_due_idx").on(t.notBefore, t.id).where(sql`${t.state} IN ('queued','sending')`),
    index("gym_card_expiry_notices_entry_idx").on(t.gymId, t.entryId),
  ],
);

/** The email reminding whoever pays for a membership that it renews soon, or that its minimum term ends soon
 *  (0204; 18v-iv): one a membership and occasion, for a line that asks for it. The address is kept only while it
 *  waits to go. Its links to the membership and to the record (`entry_id`, `ON DELETE SET NULL` of that
 *  column alone) are in the migration only. */
export const gymRenewalReminders = pgTable(
  "gym_renewal_reminders",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    gymId: uuid("gym_id")
      .notNull()
      .references(() => gyms.id, { onDelete: "cascade" }),
    heldMembershipId: uuid("held_membership_id").notNull(),
    /** Whoever pays for it: the record emailed. */
    entryId: uuid("entry_id"),
    occasion: text("occasion").notNull(),
    what: text("what").notNull(),
    aboutOn: date("about_on").notNull(),
    email: citext("email"),
    state: text("state").notNull(),
    reason: text("reason"),
    attempts: integer("attempts").notNull().default(0),
    notBefore: timestamp("not_before", { withTimezone: true }).notNull(),
    leaseUntil: timestamp("lease_until", { withTimezone: true }),
    maybeSentAt: timestamp("maybe_sent_at", { withTimezone: true }),
    providerId: text("provider_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
  },
  (t) => [
    check("gym_renewal_reminders_occasion_check", sql`${t.occasion} ~ '^(renew:[0-9]{1,5}|term|price:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$'`),
    check("gym_renewal_reminders_what_check", sql`${t.what} IN ('renews','term_renews','ends','price')`),
    check("gym_renewal_reminders_state_check", sql`${t.state} IN ('queued','sending','sent','skipped','failed')`),
    check("gym_renewal_reminders_email_check", sql`(${t.state} IN ('queued','sending') OR ${t.email} IS NULL) AND (${t.email} IS NULL OR length(${t.email}) <= 254)`),
    check("gym_renewal_reminders_waiting_check", sql`${t.state} NOT IN ('queued','sending') OR ${t.email} IS NOT NULL`),
    check("gym_renewal_reminders_lease_check", sql`(${t.state} = 'sending') = (${t.leaseUntil} IS NOT NULL)`),
    check("gym_renewal_reminders_finished_check", sql`(${t.state} IN ('sent','skipped','failed')) = (${t.finishedAt} IS NOT NULL)`),
    check("gym_renewal_reminders_reason_check", sql`((${t.state} IN ('skipped','failed')) = (${t.reason} IS NOT NULL)) AND (${t.reason} IS NULL OR ${t.reason} ~ '^[a-z_]{1,40}$')`),
    check("gym_renewal_reminders_provider_check", sql`${t.providerId} IS NULL OR (${t.state} = 'sent' AND length(${t.providerId}) <= 100)`),
    check("gym_renewal_reminders_attempts_check", sql`${t.attempts} >= 0`),
    uniqueIndex("gym_renewal_reminders_occasion_uq").on(t.gymId, t.heldMembershipId, t.occasion),
    index("gym_renewal_reminders_due_idx").on(t.notBefore, t.id).where(sql`${t.state} IN ('queued','sending')`),
    index("gym_renewal_reminders_entry_idx").on(t.gymId, t.entryId),
  ],
);

/** A membership's price raised by staff for members already on its line (0215; 18w): the price it goes to and the days
 *  of notice. `from_period`, `from_on` and `sent_on` are written once its email has gone, and only then is anything
 *  charged at it. One a membership. Its link to the membership is in the migration only. */
export const gymPriceRaises = pgTable(
  "gym_price_raises",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    gymId: uuid("gym_id")
      .notNull()
      .references(() => gyms.id, { onDelete: "cascade" }),
    heldMembershipId: uuid("held_membership_id").notNull(),
    priceMinor: integer("price_minor").notNull(),
    noticeDays: integer("notice_days").notNull(),
    raisedBy: uuid("raised_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
    fromPeriod: integer("from_period"),
    fromOn: date("from_on"),
    sentOn: date("sent_on"),
  },
  (t) => [
    check("gym_price_raises_price_check", sql`${t.priceMinor} BETWEEN 1 AND 99999999`),
    check("gym_price_raises_notice_check", sql`${t.noticeDays} IN (7,14,30)`),
    check(
      "gym_price_raises_sent_check",
      sql`(${t.fromPeriod} IS NULL) = (${t.fromOn} IS NULL) AND (${t.fromPeriod} IS NULL) = (${t.sentOn} IS NULL) AND (${t.fromPeriod} IS NULL OR ${t.fromPeriod} >= 1)`,
    ),
    uniqueIndex("gym_price_raises_held_uq").on(t.gymId, t.heldMembershipId),
    index("gym_price_raises_waiting_idx").on(t.gymId).where(sql`${t.fromPeriod} IS NULL`),
    index("gym_price_raises_raised_by_idx").on(t.raisedBy).where(sql`${t.raisedBy} IS NOT NULL`),
  ],
);

/** Pause automatic payments (0191; ROADMAP 18d-iv-f): staff paused the app charging this record's saved card by itself, for every
 *  membership it pays for. One open pause a record at most; Resume closes it, and the row stays to say when it stood. */
export const gymAutopayPauses = pgTable(
  "gym_autopay_pauses",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    gymId: uuid("gym_id")
      .notNull()
      .references(() => gyms.id, { onDelete: "cascade" }),
    entryId: uuid("entry_id").notNull(),
    pausedAt: timestamp("paused_at", { withTimezone: true }).notNull(),
    pausedBy: uuid("paused_by").references(() => users.id, { onDelete: "set null" }),
    resumedAt: timestamp("resumed_at", { withTimezone: true }),
    resumedBy: uuid("resumed_by").references(() => users.id, { onDelete: "set null" }),
  },
  (t) => [
    uniqueIndex("gym_autopay_pauses_open_idx").on(t.gymId, t.entryId).where(sql`${t.resumedAt} IS NULL`),
    index("gym_autopay_pauses_entry_idx").on(t.gymId, t.entryId),
    check("gym_autopay_pauses_order_check", sql`${t.resumedAt} IS NULL OR ${t.resumedAt} >= ${t.pausedAt}`),
    foreignKey({ name: "gym_autopay_pauses_entry_fk", columns: [t.gymId, t.entryId], foreignColumns: [gymMemberListEntries.gymId, gymMemberListEntries.id] }).onDelete("cascade"),
  ],
);

/** Pay what they owe in the app (0217; ROADMAP 18k-ii-a): one row a member's press, while Square's own payment page for
 *  a membership's bill, or one of its fees (0219; 18k-ii-b), is open (`open`), then `done` with why. `link_key` is the key Square made the page with, so asking
 *  again gives back the same page. While open, nothing else is paid, voided or changed on that membership; the page is
 *  closed at Square (its order CANCELED, so it can no longer be paid) when the member leaves it, staff close it, or
 *  `closes_at` passes, and the row stays open until Square says so. A paid row is kept, for the card it names; a closed one
 *  is forgotten a day after. `held_membership_id` has no link: the payment is recorded on whichever record holds the
 *  membership when Square answers. A record deleted for good lets go of `entry_id` alone (`ON DELETE SET NULL
 *  ("entry_id")`, in the migration only). */
export const gymAppPayments = pgTable(
  "gym_app_payments",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    gymId: uuid("gym_id")
      .notNull()
      .references(() => gyms.id, { onDelete: "cascade" }),
    entryId: uuid("entry_id"),
    /** The membership paid; for a line bought (0221; 18k-iii-a), the one given, once Square says it is paid. */
    heldMembershipId: uuid("held_membership_id"),
    periodIndex: integer("period_index"),
    /** A fee of the membership (0219; 18k-ii-b), in place of a period. */
    feeBillId: uuid("fee_bill_id"),
    /** A line of the price list bought in the app (0221; 18k-iii-a), in place of a membership's bill or fee. */
    membershipTypeId: uuid("membership_type_id"),
    /** What the screen showed of the line bought, as the server worked it out, and the signature until it is written. */
    bought: jsonb("bought"),
    amountMinor: integer("amount_minor").notNull(),
    currency: text("currency").notNull(),
    environment: text("environment").notNull(),
    accountId: text("account_id").notNull(),
    locationId: text("location_id").notNull(),
    requestKey: uuid("request_key").notNull(),
    /** The member's account that pressed Pay. */
    openedBy: uuid("opened_by").references(() => users.id, { onDelete: "set null" }),
    openedAt: timestamp("opened_at", { withTimezone: true }).notNull(),
    closesAt: timestamp("closes_at", { withTimezone: true }).notNull(),
    /** Square's payment page; all four empty for a purchase charged to the card saved in the app (0236; 18k-iv). */
    linkKey: uuid("link_key"),
    linkId: text("link_id"),
    orderId: text("order_id"),
    url: text("url"),
    /** The card a purchase of a repeating line is charged to, and the customer it is saved on (0236; 18k-iv). */
    cardId: text("card_id"),
    cardCustomerId: text("card_customer_id"),
    /** Why Square did not take a card purchase, where it said (0236): the same press sent again is told the same. */
    chargeCode: text("charge_code"),
    state: text("state").notNull(),
    outcome: text("outcome"),
    /** Somebody asked for it closed: the next look at Square deletes the page first. */
    closeWantedAt: timestamp("close_wanted_at", { withTimezone: true }),
    closeWantedBy: text("close_wanted_by"),
    /** The member of staff who pressed Close payment page. */
    closedByStaff: uuid("closed_by_staff").references(() => users.id, { onDelete: "set null" }),
    checkingUntil: timestamp("checking_until", { withTimezone: true }),
    checkedAt: timestamp("checked_at", { withTimezone: true }).notNull(),
    squarePaymentId: text("square_payment_id"),
    memberPaymentId: uuid("member_payment_id"),
    cardBrand: text("card_brand"),
    cardLast4: text("card_last4"),
    /** What Square took, in the page's money, where it named it in that money. */
    takenMinor: integer("taken_minor"),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    /** A purchase Square took money for that could not be given, marked checked by staff (0221). */
    clearedAt: timestamp("cleared_at", { withTimezone: true }),
    clearedBy: uuid("cleared_by").references(() => users.id, { onDelete: "set null" }),
    /** Paid with the member not asking (0237; 20h): owed one Payment received notification, until sent or read. */
    pushDueAt: timestamp("push_due_at", { withTimezone: true }),
    pushClaimedAt: timestamp("push_claimed_at", { withTimezone: true }),
    /** The discount a purchase is bought with (0239; 18k-v): while it is open, it keeps one use of it. */
    discountId: uuid("discount_id"),
    /** The sha256 of Square's pass a card purchase was charged with (0241; 20i-ii), kept after the pass itself is wiped:
     *  Square charges a pass again under a new key, so each is taken once. */
    cardPassHash: text("card_pass_hash"),
    /** Opened from the business's website (0278; Q7), not by a member in the app: nobody's account opened it, and who is
     *  buying is `bought.buyer` until it ends. `invited`: once paid, whether the invitation to the app was queued. */
    via: text("via").notNull().default("app"),
    invited: boolean("invited"),
  },
  (t) => [
    check("gym_app_payments_taken_check", sql`${t.takenMinor} IS NULL OR ${t.takenMinor} BETWEEN 0 AND 99999999`),
    check("gym_app_payments_environment_check", sql`${t.environment} IN ('sandbox','production')`),
    check(
      "gym_app_payments_ids_check",
      sql`${t.accountId} ~ '^[A-Za-z0-9_-]{1,64}$' AND ${t.locationId} ~ '^[A-Za-z0-9_-]{1,64}$' AND (${t.linkId} IS NULL OR ${t.linkId} ~ '^[A-Za-z0-9_-]{1,64}$') AND (${t.orderId} IS NULL OR ${t.orderId} ~ '^[A-Za-z0-9_-]{1,192}$') AND (${t.url} IS NULL OR char_length(${t.url}) <= 300) AND (${t.squarePaymentId} IS NULL OR ${t.squarePaymentId} ~ '^[A-Za-z0-9_-]{1,192}$') AND (${t.cardId} IS NULL OR ${t.cardId} ~ '^[A-Za-z0-9_:-]{1,192}$') AND (${t.cardCustomerId} IS NULL OR ${t.cardCustomerId} ~ '^[A-Za-z0-9_-]{1,192}$')`,
    ),
    check(
      "gym_app_payments_way_check",
      sql`CASE WHEN ${t.cardId} IS NULL
        THEN ${t.cardCustomerId} IS NULL AND ${t.linkKey} IS NOT NULL AND ${t.linkId} IS NOT NULL AND ${t.orderId} IS NOT NULL AND ${t.url} IS NOT NULL
        ELSE ${t.cardCustomerId} IS NOT NULL AND ${t.membershipTypeId} IS NOT NULL AND ${t.cardBrand} IS NOT NULL
          AND ${t.linkKey} IS NULL AND ${t.linkId} IS NULL AND ${t.orderId} IS NULL AND ${t.url} IS NULL
      END`,
    ),
    check(
      "gym_app_payments_amount_check",
      sql`${t.amountMinor} BETWEEN 1 AND 99999999 AND ${t.currency} ~ '^[A-Z]{3}$' AND (${t.periodIndex} IS NULL OR ${t.periodIndex} >= 0) AND ${t.closesAt} > ${t.openedAt}`,
    ),
    check(
      "gym_app_payments_bill_check",
      sql`CASE WHEN ${t.membershipTypeId} IS NULL
        THEN num_nonnulls(${t.periodIndex}, ${t.feeBillId}) = 1 AND ${t.heldMembershipId} IS NOT NULL AND ${t.bought} IS NULL AND ${t.clearedAt} IS NULL
        ELSE ${t.periodIndex} IS NULL AND ${t.feeBillId} IS NULL AND ${t.bought} IS NOT NULL
          AND ((${t.outcome} IS NOT DISTINCT FROM 'paid') = (${t.heldMembershipId} IS NOT NULL))
          AND (${t.clearedAt} IS NULL OR ${t.outcome} IN ('not_recorded','gone','no_answer'))
      END`,
    ),
    check("gym_app_payments_push_check", sql`(${t.pushDueAt} IS NULL OR ${t.outcome} = 'paid') AND (${t.pushClaimedAt} IS NULL OR ${t.pushDueAt} IS NOT NULL)`),
    check("gym_app_payments_charge_code_check", sql`${t.chargeCode} IS NULL OR (${t.cardId} IS NOT NULL AND ${t.chargeCode} ~ '^[A-Z0-9_]{1,60}$')`),
    check("gym_app_payments_cleared_check", sql`${t.clearedBy} IS NULL OR ${t.clearedAt} IS NOT NULL`),
    check("gym_app_payments_state_check", sql`${t.state} IN ('open','done')`),
    foreignKey({ name: "gym_app_payments_discount_fk", columns: [t.gymId, t.discountId], foreignColumns: [gymDiscounts.gymId, gymDiscounts.id] }),
    check("gym_app_payments_discount_check", sql`${t.discountId} IS NULL OR ${t.membershipTypeId} IS NOT NULL`),
    check("gym_app_payments_card_pass_check", sql`${t.cardPassHash} IS NULL OR (${t.cardId} IS NOT NULL AND ${t.cardPassHash} ~ '^[0-9a-f]{64}$')`),
    uniqueIndex("gym_app_payments_card_pass_uq")
      .on(t.gymId, t.cardPassHash)
      .where(sql`${t.cardPassHash} IS NOT NULL`),
    index("gym_app_payments_discount_idx")
      .on(t.gymId, t.discountId)
      .where(sql`${t.state} = 'open' AND ${t.discountId} IS NOT NULL`),
    check(
      "gym_app_payments_outcome_check",
      sql`(${t.state} = 'open') = (${t.outcome} IS NULL AND ${t.finishedAt} IS NULL) AND (${t.outcome} IS NULL OR ${t.outcome} IN ('paid','closed','not_recorded','gone','no_answer'))`,
    ),
    check(
      "gym_app_payments_paid_check",
      sql`((${t.outcome} IS NOT DISTINCT FROM 'paid') = (${t.memberPaymentId} IS NOT NULL)) AND (${t.outcome} NOT IN ('paid','not_recorded') OR ${t.squarePaymentId} IS NOT NULL)`,
    ),
    check("gym_app_payments_close_check", sql`(${t.closeWantedAt} IS NULL) = (${t.closeWantedBy} IS NULL) AND (${t.closeWantedBy} IS NULL OR ${t.closeWantedBy} IN ('member','staff','expired','removed'))`),
    check("gym_app_payments_card_check", sql`(${t.cardBrand} IS NULL) = (${t.cardLast4} IS NULL) AND (${t.cardLast4} IS NULL OR ${t.cardLast4} ~ '^[0-9]{4}$') AND (${t.cardBrand} IS NULL OR char_length(${t.cardBrand}) <= 40)`),
    uniqueIndex("gym_app_payments_request_uq").on(t.gymId, t.requestKey),
    uniqueIndex("gym_app_payments_membership_uq").on(t.gymId, t.heldMembershipId).where(sql`${t.state} = 'open'`),
    uniqueIndex("gym_app_payments_link_uq").on(t.environment, t.accountId, t.linkId),
    check(
      "gym_app_payments_via_check",
      sql`${t.via} IN ('app','website') AND (${t.via} = 'app' OR (${t.openedBy} IS NULL AND ${t.membershipTypeId} IS NOT NULL AND ${t.cardId} IS NULL)) AND (${t.invited} IS NULL OR (${t.via} = 'website' AND ${t.outcome} = 'paid'))`,
    ),
    uniqueIndex("gym_app_payments_square_payment_uq").on(t.environment, t.accountId, t.squarePaymentId).where(sql`${t.squarePaymentId} IS NOT NULL`),
    index("gym_app_payments_entry_idx").on(t.gymId, t.entryId).where(sql`${t.state} = 'open'`),
    index("gym_app_payments_open_idx").on(t.checkedAt).where(sql`${t.state} = 'open'`),
    index("gym_app_payments_member_payment_idx").on(t.gymId, t.memberPaymentId).where(sql`${t.memberPaymentId} IS NOT NULL`),
    index("gym_app_payments_push_due_idx").on(t.pushDueAt).where(sql`${t.pushDueAt} IS NOT NULL`),
    index("gym_app_payments_done_idx").on(t.finishedAt).where(sql`${t.finishedAt} IS NOT NULL AND ${t.outcome} = 'closed'`),
    index("gym_app_payments_check_idx").on(t.gymId, t.heldMembershipId).where(sql`${t.outcome} IN ('not_recorded','gone','no_answer')`),
    uniqueIndex("gym_app_payments_purchase_uq").on(t.gymId, t.entryId).where(sql`${t.state} = 'open' AND ${t.membershipTypeId} IS NOT NULL`),
    // A member not on the list yet: one page open for their account (0223; 18k-iii-b).
    uniqueIndex("gym_app_payments_purchase_account_uq")
      .on(t.gymId, t.openedBy)
      .where(sql`${t.state} = 'open' AND ${t.membershipTypeId} IS NOT NULL AND ${t.entryId} IS NULL`),
    index("gym_app_payments_type_open_idx").on(t.gymId, t.membershipTypeId).where(sql`${t.state} = 'open' AND ${t.membershipTypeId} IS NOT NULL`),
    index("gym_app_payments_purchase_check_idx")
      .on(t.gymId, t.entryId)
      .where(sql`${t.membershipTypeId} IS NOT NULL AND ${t.outcome} IN ('not_recorded','gone','no_answer') AND ${t.clearedAt} IS NULL`),
  ],
);

/** A membership cancelled in the app (0231; ROADMAP 18l): what the gym is told. The membership itself changes as the
 *  front desk's Cancel changes it. `by_entry_id` is the record of whoever pressed it (the member, or whoever pays for
 *  them); a record deleted for good lets go of it alone (`ON DELETE SET NULL ("by_entry_id")`, in the migration only).
 *  The membership going takes the row with it. */
export const gymAppCancels = pgTable(
  "gym_app_cancels",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    gymId: uuid("gym_id")
      .notNull()
      .references(() => gyms.id, { onDelete: "cascade" }),
    heldMembershipId: uuid("held_membership_id").notNull(),
    byEntryId: uuid("by_entry_id"),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    requestKey: uuid("request_key").notNull(),
    when: text("when").notNull(),
    endsOn: date("ends_on").notNull(),
    cancelledOn: date("cancelled_on").notNull(),
    reason: text("reason"),
    reasonAt: timestamp("reason_at", { withTimezone: true }),
    emailedAt: timestamp("emailed_at", { withTimezone: true }),
    /** What the box said, for a confirmation sent again: the choice's sentences and the notes under it. */
    said: jsonb("said").notNull(),
    createdAt: createdAt(),
    /** The bookings the cancel ended, which a keep does not book again (18l-ii-a). */
    endedClasses: integer("ended_classes").notNull().default(0),
    endedSessions: integer("ended_sessions").notNull().default(0),
    /** Keep my membership (18l-ii-a): when, the gym's day, by whom (`kept_by_entry_id` lets go as `by_entry_id` does,
     *  in the migration only), the press, what the box said, and when its confirmation went. */
    keptAt: timestamp("kept_at", { withTimezone: true }),
    keptOn: date("kept_on"),
    keptByEntryId: uuid("kept_by_entry_id"),
    keptByUserId: uuid("kept_by_user_id").references(() => users.id, { onDelete: "set null" }),
    keepRequestKey: uuid("keep_request_key"),
    keepSaid: jsonb("keep_said"),
    keepEmailedAt: timestamp("keep_emailed_at", { withTimezone: true }),
  },
  (t) => [
    check("gym_app_cancels_ended_check", sql`${t.endedClasses} >= 0 AND ${t.endedSessions} >= 0`),
    check(
      "gym_app_cancels_kept_check",
      sql`(${t.keptAt} IS NULL) = (${t.keptOn} IS NULL) AND (${t.keptAt} IS NULL) = (${t.keepRequestKey} IS NULL) AND (${t.keptAt} IS NULL) = (${t.keepSaid} IS NULL) AND (${t.keptAt} IS NOT NULL OR (${t.keptByEntryId} IS NULL AND ${t.keptByUserId} IS NULL AND ${t.keepEmailedAt} IS NULL)) AND (${t.keptOn} IS NULL OR ${t.keptOn} >= ${t.cancelledOn})`,
    ),
    check("gym_app_cancels_when_check", sql`${t.when} IN ('cooling_off','period_end','today','notice','contract_end','leave_early')`),
    check(
      "gym_app_cancels_reason_check",
      sql`(${t.reason} IS NULL) = (${t.reasonAt} IS NULL) AND (${t.reason} IS NULL OR ${t.reason} IN ('moving','cost','not_using','other_gym','service','other'))`,
    ),
    check("gym_app_cancels_days_check", sql`${t.endsOn} >= ${t.cancelledOn}`),
    foreignKey({ name: "gym_app_cancels_held_fk", columns: [t.gymId, t.heldMembershipId], foreignColumns: [gymHeldMemberships.gymId, gymHeldMemberships.id] }).onDelete("cascade"),
    uniqueIndex("gym_app_cancels_request_uq").on(t.gymId, t.requestKey),
    // One open cancel a membership; kept, it can be cancelled in the app again (18l-ii-a).
    uniqueIndex("gym_app_cancels_held_uq").on(t.gymId, t.heldMembershipId).where(sql`${t.keptAt} IS NULL`),
    uniqueIndex("gym_app_cancels_keep_request_uq").on(t.gymId, t.keepRequestKey).where(sql`${t.keepRequestKey} IS NOT NULL`),
    index("gym_app_cancels_recent_idx").on(t.gymId, t.createdAt),
  ],
);

/** A membership the front desk cancelled to end on a later day (0234; ROADMAP 18l-ii-b), so staff can undo it until then:
 *  who pressed it, every way it was cancelled (`ways`), the soonest last day it was given (null where it was frozen), and
 *  the bookings it ended. Undone, when, the gym's day, by whom and the press. The membership going takes the row with it. */
export const gymDeskCancels = pgTable(
  "gym_desk_cancels",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    gymId: uuid("gym_id")
      .notNull()
      .references(() => gyms.id, { onDelete: "cascade" }),
    heldMembershipId: uuid("held_membership_id").notNull(),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    ways: text("ways").array().notNull(),
    endsOn: date("ends_on"),
    cancelledOn: date("cancelled_on").notNull(),
    endedClasses: integer("ended_classes").notNull().default(0),
    endedSessions: integer("ended_sessions").notNull().default(0),
    undoneAt: timestamp("undone_at", { withTimezone: true }),
    undoneOn: date("undone_on"),
    undoneByUserId: uuid("undone_by_user_id").references(() => users.id, { onDelete: "set null" }),
    undoRequestKey: uuid("undo_request_key"),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("gym_desk_cancels_ways_check", sql`cardinality(${t.ways}) BETWEEN 1 AND 4 AND ${t.ways} <@ ARRAY['period_end','notice','contract_end','leave_early']::text[]`),
    check("gym_desk_cancels_ended_check", sql`${t.endedClasses} >= 0 AND ${t.endedSessions} >= 0`),
    check("gym_desk_cancels_days_check", sql`${t.endsOn} IS NULL OR ${t.endsOn} >= ${t.cancelledOn}`),
    check(
      "gym_desk_cancels_undone_check",
      sql`(${t.undoneAt} IS NULL) = (${t.undoneOn} IS NULL) AND (${t.undoneAt} IS NULL) = (${t.undoRequestKey} IS NULL) AND (${t.undoneAt} IS NOT NULL OR ${t.undoneByUserId} IS NULL) AND (${t.undoneOn} IS NULL OR ${t.undoneOn} >= ${t.cancelledOn})`,
    ),
    foreignKey({ name: "gym_desk_cancels_held_fk", columns: [t.gymId, t.heldMembershipId], foreignColumns: [gymHeldMemberships.gymId, gymHeldMemberships.id] }).onDelete("cascade"),
    // One open cancel a membership; undone, it can be cancelled again.
    uniqueIndex("gym_desk_cancels_held_uq").on(t.gymId, t.heldMembershipId).where(sql`${t.undoneAt} IS NULL`),
    uniqueIndex("gym_desk_cancels_undo_request_uq").on(t.gymId, t.undoRequestKey).where(sql`${t.undoRequestKey} IS NOT NULL`),
  ],
);

/** The email sent with a card request (0240; 18d-vii): one a record and press, to the address on the record,
 *  kept only while it waits to go. Its link to the record (`entry_id`, `ON DELETE SET NULL` of that column
 *  alone) is in the migration only. */
export const gymCardRequestEmails = pgTable(
  "gym_card_request_emails",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    gymId: uuid("gym_id")
      .notNull()
      .references(() => gyms.id, { onDelete: "cascade" }),
    entryId: uuid("entry_id"),
    /** `card:<the press's key>`, as the inbox message's. */
    occasion: text("occasion").notNull(),
    email: citext("email"),
    state: text("state").notNull(),
    reason: text("reason"),
    attempts: integer("attempts").notNull().default(0),
    notBefore: timestamp("not_before", { withTimezone: true }).notNull(),
    leaseUntil: timestamp("lease_until", { withTimezone: true }),
    maybeSentAt: timestamp("maybe_sent_at", { withTimezone: true }),
    providerId: text("provider_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
  },
  (t) => [
    check("gym_card_request_emails_occasion_check", sql`${t.occasion} ~ '^card:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'`),
    check("gym_card_request_emails_state_check", sql`${t.state} IN ('queued','sending','sent','skipped','failed')`),
    check("gym_card_request_emails_email_check", sql`(${t.state} IN ('queued','sending') OR ${t.email} IS NULL) AND (${t.email} IS NULL OR length(${t.email}) <= 254)`),
    check("gym_card_request_emails_waiting_check", sql`${t.state} NOT IN ('queued','sending') OR ${t.email} IS NOT NULL`),
    check("gym_card_request_emails_lease_check", sql`(${t.state} = 'sending') = (${t.leaseUntil} IS NOT NULL)`),
    check("gym_card_request_emails_finished_check", sql`(${t.state} IN ('sent','skipped','failed')) = (${t.finishedAt} IS NOT NULL)`),
    check("gym_card_request_emails_reason_check", sql`((${t.state} IN ('skipped','failed')) = (${t.reason} IS NOT NULL)) AND (${t.reason} IS NULL OR ${t.reason} ~ '^[a-z_]{1,40}$')`),
    check("gym_card_request_emails_provider_check", sql`${t.providerId} IS NULL OR (${t.state} = 'sent' AND length(${t.providerId}) <= 100)`),
    check("gym_card_request_emails_attempts_check", sql`${t.attempts} >= 0`),
    uniqueIndex("gym_card_request_emails_occasion_uq").on(t.gymId, t.entryId, t.occasion),
    index("gym_card_request_emails_due_idx").on(t.notBefore, t.id).where(sql`${t.state} IN ('queued','sending')`),
    index("gym_card_request_emails_entry_idx").on(t.gymId, t.entryId),
  ],
);
