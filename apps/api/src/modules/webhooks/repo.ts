// `webhook_events`: every provider event kept once by its own id (Part 4 §3.3), so a
// webhook answers at once and the worker acts on each event, however often it arrives.
import { paddleSubscriptionIdSchema, razorpaySubscriptionIdSchema, resendEmailEventTypeSchema, squareCardIdSchema, squareObjectIdSchema, squareDisputeIdSchema, squareRefundIdSchema, storeIdSchema } from "@app/shared";
import type { Sql, TransactionSql } from "postgres";
import { z } from "zod";

type SqlOrTx = Sql | TransactionSql;

/** What is kept of a Resend event: never the address or the subject. `sendId` is the
 *  invitation tag's value, the row in `gym_invite_sends` the email was sent for;
 *  `leadSendId` the lead follow-up tag's, a row in `gym_lead_sends` (20c-v-b; events
 *  kept before it have none); `staffSendId` a staff invitation's, a row in
 *  `gym_staff_invite_sends` (4a-i). */
export const storedResendEventSchema = z
  .object({
    type: resendEmailEventTypeSchema,
    emailId: z.string().min(1).max(100),
    sendId: z.uuid().nullable(),
    leadSendId: z.uuid().nullable().default(null),
    staffSendId: z.uuid().nullable().default(null),
    bounceType: z.string().max(40).nullable(),
    bounceSubType: z.string().max(40).nullable(),
  })
  .strict();
export type StoredResendEvent = z.infer<typeof storedResendEventSchema>;

/** Keep an event. The same event id again is ignored (the unique key). */
export async function keepEvent(
  sql: SqlOrTx,
  event: { provider: "resend"; eventId: string; payload: StoredResendEvent },
): Promise<void> {
  await sql`
    INSERT INTO webhook_events (provider, event_id, payload)
    VALUES (${event.provider}, ${event.eventId}, ${sql.json(event.payload)})
    ON CONFLICT (provider, event_id) DO NOTHING`;
}

export interface ClaimedEvent {
  id: string;
  /** The claim's own number: every write that finishes it names it. */
  attempts: number;
  /** Tries at confirming it with Resend so far, this one not counted. */
  tries: number;
  receivedAt: Date;
  /** Null when the kept payload no longer parses. */
  payload: StoredResendEvent | null;
}

/** Take the next Resend event that is due and hold it for `leaseMs`: a second worker
 *  skips it until then, and a worker that dies leaves it to be taken again. `eventIds`:
 *  only these events, for a test that shares its database with other suites; production
 *  passes null. */
export async function claimDueEvent(
  sql: Sql,
  now: Date,
  leaseMs: number,
  eventIds: readonly string[] | null = null,
): Promise<ClaimedEvent | null> {
  const row = await claimDue(sql, "resend", now, leaseMs, eventIds);
  if (row === null) return null;
  const payload = storedResendEventSchema.safeParse(row.payload);
  return { ...row, payload: payload.success ? payload.data : null };
}

async function claimDue(
  sql: Sql,
  provider: "resend" | "paddle" | "razorpay" | "square" | "revenuecat",
  now: Date,
  leaseMs: number,
  eventIds: readonly string[] | null = null,
): Promise<{ id: string; attempts: number; tries: number; receivedAt: Date; payload: unknown } | null> {
  const rows = await sql<{ id: string; attempts: number; tries: number; received_at: Date; payload: unknown }[]>`
    WITH next AS (
      SELECT id FROM webhook_events
      WHERE provider = ${provider} AND status = 'pending' AND not_before <= ${now}
        AND (${eventIds === null}::boolean OR event_id = ANY(${[...(eventIds ?? [])]}::text[]))
      ORDER BY not_before, received_at, id
      LIMIT 1
      FOR UPDATE SKIP LOCKED
    )
    UPDATE webhook_events e
    SET attempts = e.attempts + 1, not_before = ${new Date(now.getTime() + leaseMs)}
    FROM next WHERE e.id = next.id
    RETURNING e.id, e.attempts, e.tries, e.received_at, e.payload`;
  const row = rows[0];
  if (row === undefined) return null;
  return { id: row.id, attempts: row.attempts, tries: row.tries, receivedAt: row.received_at, payload: row.payload };
}

/** What is kept of a Paddle event: its type and the subscription it points at. The
 *  worker asks Paddle for the subscription itself before acting (Part 5 §0). */
export const storedPaddleEventSchema = z
  .object({ type: z.string().min(1).max(100), subscriptionId: paddleSubscriptionIdSchema })
  .strict();
export type StoredPaddleEvent = z.infer<typeof storedPaddleEventSchema>;

export async function keepPaddleEvent(sql: SqlOrTx, event: { eventId: string; payload: StoredPaddleEvent }): Promise<void> {
  await sql`
    INSERT INTO webhook_events (provider, event_id, payload)
    VALUES ('paddle', ${event.eventId}, ${sql.json(event.payload)})
    ON CONFLICT (provider, event_id) DO NOTHING`;
}

export interface ClaimedPaddleEvent {
  id: string;
  attempts: number;
  tries: number;
  receivedAt: Date;
  payload: StoredPaddleEvent | null;
}

export async function claimDuePaddleEvent(sql: Sql, now: Date, leaseMs: number): Promise<ClaimedPaddleEvent | null> {
  const row = await claimDue(sql, "paddle", now, leaseMs);
  if (row === null) return null;
  const payload = storedPaddleEventSchema.safeParse(row.payload);
  return { ...row, payload: payload.success ? payload.data : null };
}

/** Forget Paddle's finished events after 90 days (Part 4 §5.1). */
export async function forgetOldPaddleEvents(sql: SqlOrTx, before: Date, limit: number): Promise<number> {
  const rows = await sql<{ id: string }[]>`
    DELETE FROM webhook_events
    WHERE id IN (
      SELECT id FROM webhook_events
      WHERE provider = 'paddle' AND status <> 'pending' AND processed_at < ${before}
      LIMIT ${limit})
    RETURNING id`;
  return rows.length;
}

/** What is kept of a Razorpay event: its type and the subscription it names. The worker
 *  asks Razorpay for the subscription itself before acting (Part 5 §0). */
export const storedRazorpayEventSchema = z
  .object({ type: z.string().min(1).max(100), subscriptionId: razorpaySubscriptionIdSchema })
  .strict();
export type StoredRazorpayEvent = z.infer<typeof storedRazorpayEventSchema>;

export async function keepRazorpayEvent(sql: SqlOrTx, event: { eventId: string; payload: StoredRazorpayEvent }): Promise<void> {
  await sql`
    INSERT INTO webhook_events (provider, event_id, payload)
    VALUES ('razorpay', ${event.eventId}, ${sql.json(event.payload)})
    ON CONFLICT (provider, event_id) DO NOTHING`;
}

export interface ClaimedRazorpayEvent {
  id: string;
  attempts: number;
  tries: number;
  receivedAt: Date;
  payload: StoredRazorpayEvent | null;
}

export async function claimDueRazorpayEvent(sql: Sql, now: Date, leaseMs: number): Promise<ClaimedRazorpayEvent | null> {
  const row = await claimDue(sql, "razorpay", now, leaseMs);
  if (row === null) return null;
  const payload = storedRazorpayEventSchema.safeParse(row.payload);
  return { ...row, payload: payload.success ? payload.data : null };
}

/** Forget Razorpay's finished events after 90 days (Part 4 §5.1). */
export async function forgetOldRazorpayEvents(sql: SqlOrTx, before: Date, limit: number): Promise<number> {
  const rows = await sql<{ id: string }[]>`
    DELETE FROM webhook_events
    WHERE id IN (
      SELECT id FROM webhook_events
      WHERE provider = 'razorpay' AND status <> 'pending' AND processed_at < ${before}
      LIMIT ${limit})
    RETURNING id`;
  return rows.length;
}

/** What is kept of a Square event (ROADMAP 18d-i): its type and the Square account it is
 *  about, and for a card's message which card, for a customer's which customer (18d-ii). The
 *  worker asks Square itself before acting. `paymentId`: only on a payment's message kept before
 *  18d-iii-b-v, which the worker finishes with nothing to do. */
export const storedSquareEventSchema = z
  .object({
    type: z.string().min(1).max(100),
    accountId: squareObjectIdSchema,
    cardId: squareCardIdSchema.optional(),
    customerId: squareObjectIdSchema.optional(),
    refundId: squareRefundIdSchema.optional(),
    disputeId: squareDisputeIdSchema.optional(),
    paymentId: z.string().max(192).optional(),
  })
  .strict();
export type StoredSquareEvent = z.infer<typeof storedSquareEventSchema>;

export async function keepSquareEvent(sql: SqlOrTx, event: { eventId: string; payload: StoredSquareEvent }): Promise<void> {
  await sql`
    INSERT INTO webhook_events (provider, event_id, payload)
    VALUES ('square', ${event.eventId}, ${sql.json(event.payload)})
    ON CONFLICT (provider, event_id) DO NOTHING`;
}

export interface ClaimedSquareEvent {
  id: string;
  attempts: number;
  tries: number;
  receivedAt: Date;
  payload: StoredSquareEvent | null;
}

/** `eventIds`: only these events, for a test that shares its database with other suites;
 *  production passes null. */
export async function claimDueSquareEvent(sql: Sql, now: Date, leaseMs: number, eventIds: readonly string[] | null = null): Promise<ClaimedSquareEvent | null> {
  const row = await claimDue(sql, "square", now, leaseMs, eventIds);
  if (row === null) return null;
  const payload = storedSquareEventSchema.safeParse(row.payload);
  return { ...row, payload: payload.success ? payload.data : null };
}

/** Forget Square's finished events after 90 days (Part 4 §5.1). */
export async function forgetOldSquareEvents(sql: SqlOrTx, before: Date, limit: number): Promise<number> {
  const rows = await sql<{ id: string }[]>`
    DELETE FROM webhook_events
    WHERE id IN (
      SELECT id FROM webhook_events
      WHERE provider = 'square' AND status <> 'pending' AND processed_at < ${before}
      LIMIT ${limit})
    RETURNING id`;
  return rows.length;
}

/** What is kept of a RevenueCat event (ROADMAP Stage 5 21e-i): its type and our people it names, by
 *  their store ids (`store_people`), and, for a purchase made now, the one of ours who made it (`buyer`), who alone
 *  may claim a record nobody holds at once. The worker asks RevenueCat for each person's plan before acting; the event's own words
 *  (its prices, its country, the person's attributes) are never kept. */
export const storedRevenueCatEventSchema = z
  .object({
    type: z.string().min(1).max(60),
    storeIds: z.array(storeIdSchema).min(1).max(100),
    buyer: storeIdSchema.optional(),
  })
  .strict();
export type StoredRevenueCatEvent = z.infer<typeof storedRevenueCatEventSchema>;

/** Keep an event; the same id again is ignored. `notBefore`: not acted on before then (the worker's
 *  own next-day check, 21e-i round one's L4). */
export async function keepRevenueCatEvent(
  sql: SqlOrTx,
  event: { eventId: string; payload: StoredRevenueCatEvent; notBefore?: Date },
): Promise<void> {
  await sql`
    INSERT INTO webhook_events (provider, event_id, payload, not_before)
    VALUES ('revenuecat', ${event.eventId}, ${sql.json(event.payload)}, COALESCE(${event.notBefore ?? null}::timestamptz, now()))
    ON CONFLICT (provider, event_id) DO NOTHING`;
}

/** Keep an event, or, when one with its id was finished (done or given up) more than `quietMs` ago,
 *  take it up again from its first try: a plan past its end is asked about until RevenueCat answers,
 *  never given up for good (21e-i round one's H2). One still pending is left as it is. */
export async function keepOrRearmRevenueCatEvent(
  sql: SqlOrTx,
  event: { eventId: string; payload: StoredRevenueCatEvent; now: Date; quietMs: number },
): Promise<void> {
  await sql`
    INSERT INTO webhook_events (provider, event_id, payload, not_before)
    VALUES ('revenuecat', ${event.eventId}, ${sql.json(event.payload)}, ${event.now})
    ON CONFLICT (provider, event_id) DO UPDATE
      SET status = 'pending', tries = 0, not_before = ${event.now}, processed_at = NULL
      WHERE webhook_events.status <> 'pending'
        AND webhook_events.processed_at < ${new Date(event.now.getTime() - event.quietMs)}`;
}

export interface ClaimedRevenueCatEvent {
  id: string;
  attempts: number;
  tries: number;
  receivedAt: Date;
  payload: StoredRevenueCatEvent | null;
}

/** `eventIds`: only these events, for a test that shares its database with other suites;
 *  production passes null. */
export async function claimDueRevenueCatEvent(sql: Sql, now: Date, leaseMs: number, eventIds: readonly string[] | null = null): Promise<ClaimedRevenueCatEvent | null> {
  const row = await claimDue(sql, "revenuecat", now, leaseMs, eventIds);
  if (row === null) return null;
  const payload = storedRevenueCatEventSchema.safeParse(row.payload);
  return { ...row, payload: payload.success ? payload.data : null };
}

/** Forget RevenueCat's finished events after 90 days (Part 4 §5.1). */
export async function forgetOldRevenueCatEvents(sql: SqlOrTx, before: Date, limit: number): Promise<number> {
  const rows = await sql<{ id: string }[]>`
    DELETE FROM webhook_events
    WHERE id IN (
      SELECT id FROM webhook_events
      WHERE provider = 'revenuecat' AND status <> 'pending' AND processed_at < ${before}
      LIMIT ${limit})
    RETURNING id`;
  return rows.length;
}

/** Finish an event, done or given up. False when the claim was no longer this run's. */
export async function finishEvent(sql: SqlOrTx, event: { id: string; attempts: number }, status: "done" | "failed", at: Date): Promise<boolean> {
  const rows = await sql<{ id: string }[]>`
    UPDATE webhook_events SET status = ${status}, processed_at = ${at}
    WHERE id = ${event.id} AND status = 'pending' AND attempts = ${event.attempts}
    RETURNING id`;
  return rows.length === 1;
}

/** Try an event again at `notBefore`. `countTry`: Resend's record was read and did not
 *  confirm it yet. Waiting on anything else (the key, the rate, the email's own row)
 *  spends no try. */
export async function deferEvent(sql: SqlOrTx, event: { id: string; attempts: number }, notBefore: Date, countTry: boolean): Promise<void> {
  await sql`
    UPDATE webhook_events
    SET not_before = ${notBefore}, tries = tries + CASE WHEN ${countTry}::boolean THEN 1 ELSE 0 END
    WHERE id = ${event.id} AND status = 'pending' AND attempts = ${event.attempts}`;
}

/** Forget Resend's finished events after 90 days (Part 4 §5.1). Other providers'
 *  events are their own jobs' to keep or forget. */
export async function forgetOldResendEvents(sql: SqlOrTx, before: Date, limit: number): Promise<number> {
  const rows = await sql<{ id: string }[]>`
    DELETE FROM webhook_events
    WHERE id IN (
      SELECT id FROM webhook_events
      WHERE provider = 'resend' AND status <> 'pending' AND processed_at < ${before}
      LIMIT ${limit})
    RETURNING id`;
  return rows.length;
}
