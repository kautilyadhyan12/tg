// The only file of the store plans that touches the database. A person's store plan is ONE row of
// `subscriptions`: `owner_type` 'user', `owner_id` the person, `provider` 'revenuecat', and `provider_ref`
// the RevenueCat record it comes from (its `original_app_user_id`, `rule.ts` `ownerOf`); the unique
// (provider, provider_ref) keeps one record one person's. Every write runs under the record's lock and
// then the person's, always in that order, so two workers reading RevenueCat at once write in turn, and
// the older answer is refused (`rule.ts`).
import type { Sql, TransactionSql } from "postgres";
import { DPDP_RETENTION_DAYS } from "../../retention.js";
import { TOMBSTONE_DISPLAY_NAME } from "../privacy/repo.js";
import { packRecordClaim } from "../scanPacks/repo.js";
import { keepRevenueCatEvent } from "../webhooks/repo.js";
import { countedStoreOf, type StorePlan, type StorePlanCode, type StoreRow, type StoreTarget } from "./rule.js";

type SqlOrTx = Sql | TransactionSql;

/** Held to the end of the transaction; taken before the person's. */
export async function lockRecord(tx: TransactionSql, recordId: string): Promise<void> {
  await tx`SELECT pg_advisory_xact_lock(hashtext(${`store-record:${recordId}`}))`;
}

/** Held to the end of the transaction. */
export async function lockPerson(tx: TransactionSql, userId: string): Promise<void> {
  await tx`SELECT pg_advisory_xact_lock(hashtext(${`store-plan:${userId}`}))`;
}

/** An account here, or one deleted less than the days it can be brought back in (21e-ii): one past them is removed for
 *  good, its RevenueCat record with it, and RevenueCat is never asked about it again (asking makes the record anew). */
const hereSql = (sql: SqlOrTx, now: Date) => {
  const gone = new Date(now.getTime() - DPDP_RETENTION_DAYS * 24 * 60 * 60 * 1000);
  return sql`(u.deleted_at IS NULL OR u.deleted_at > ${gone})
      AND NOT (u.deleted_at IS NOT NULL AND u.email IS NULL AND u.display_name = ${TOMBSTONE_DISPLAY_NAME})`;
};

/** The person a store id is, when it is one of ours and their account is still here. */
export async function personOf(sql: SqlOrTx, storeId: string, now: Date): Promise<string | null> {
  const rows = await sql<{ user_id: string }[]>`
    SELECT p.user_id FROM store_people p JOIN users u ON u.id = p.user_id
    WHERE p.store_id = ${storeId} AND ${hereSql(sql, now)}`;
  return rows[0]?.user_id ?? null;
}

/** Holds the person's account to the end of the transaction: true while it is here. The purge takes the same row for
 *  itself, so an account is removed before a plan is written for it, or after, never in between (21e-v). */
export async function holdAccount(tx: TransactionSql, userId: string, now: Date): Promise<boolean> {
  const rows = await tx<{ id: string }[]>`SELECT u.id FROM users u WHERE u.id = ${userId} AND ${hereSql(tx, now)} FOR SHARE OF u`;
  return rows.length > 0;
}

/** The person's store id; null for somebody who never opened anything the app sells, whom RevenueCat does not know. */
export async function storeIdOf(sql: SqlOrTx, userId: string): Promise<string | null> {
  const rows = await sql<{ store_id: string }[]>`SELECT store_id FROM store_people WHERE user_id = ${userId}`;
  return rows[0]?.store_id ?? null;
}

/** The person's store id, made now if they have none; the same one however often, and however many at once, it is asked. */
export async function makeStoreId(sql: Sql, userId: string): Promise<string> {
  await sql`INSERT INTO store_people (user_id) VALUES (${userId}) ON CONFLICT (user_id) DO NOTHING`;
  const storeId = await storeIdOf(sql, userId);
  if (storeId === null) throw new Error("the store id was not written");
  return storeId;
}

/** Whether a store id is still somebody's: the purge takes its row, and only then is its RevenueCat record deleted. */
export async function storeIdHeld(sql: SqlOrTx, storeId: string): Promise<boolean> {
  const rows = await sql<{ one: number }[]>`SELECT 1 AS one FROM store_people WHERE store_id = ${storeId}`;
  return rows.length > 0;
}

/** Keeps when RevenueCat answered about this person, in one step: false when an answer given later was acted on
 *  already, and then nothing of this one may be written. Kept even when the answer changes nothing: a newer "nothing
 *  here" must still stop an older "paid" that lands after it, or one purchase would be two people's (21e-v). */
export async function noteAnswer(tx: TransactionSql, userId: string, answeredAt: Date): Promise<boolean> {
  const rows = await tx<{ one: number }[]>`
    UPDATE store_people SET answered_at = ${answeredAt}
    WHERE user_id = ${userId} AND (answered_at IS NULL OR answered_at <= ${answeredAt})
    RETURNING 1 AS one`;
  return rows.length > 0;
}

/** Inside the purge's own transaction, as the account is removed for good: its live store plan ends (the person
 *  can no longer use it, and a live plan would be asked about again), the row itself kept as money's record is. */
export async function endStorePlanOfRemoved(tx: TransactionSql, userId: string): Promise<void> {
  await tx`
    UPDATE subscriptions SET status = 'expired', ended_at = COALESCE(ended_at, now()), cancel_at_period_end = false
    WHERE owner_type = 'user' AND owner_id = ${userId} AND provider = 'revenuecat'
      AND status IN ('trialing','active','past_due')`;
}

export interface StoreRowRead extends StoreRow {
  id: string;
}

export async function readStoreRow(sql: SqlOrTx, userId: string): Promise<StoreRowRead | null> {
  const rows = await sql<
    {
      id: string;
      status: StoreRow["status"];
      code: string;
      current_period_end: Date | null;
      cancel_at_period_end: boolean;
      sandbox: boolean;
      provider_updated_at: Date | null;
    }[]
  >`
    SELECT s.id, s.status, p.code, s.current_period_end, s.cancel_at_period_end, s.sandbox, s.provider_updated_at
    FROM subscriptions s JOIN plans p ON p.id = s.plan_id
    WHERE s.owner_type = 'user' AND s.owner_id = ${userId} AND s.provider = 'revenuecat'
    ORDER BY s.created_at DESC, s.id
    LIMIT 1`;
  const row = rows[0];
  if (row === undefined) return null;
  return {
    id: row.id,
    status: row.status,
    planCode: row.code,
    periodEnd: row.current_period_end,
    cancelAtPeriodEnd: row.cancel_at_period_end,
    sandbox: row.sandbox,
    answeredAt: row.provider_updated_at,
  };
}

/** Who of our people holds this RevenueCat record already, if anybody: by a plan read from it, or else by extra photo
 *  scans bought in it (21i-i). */
export async function recordClaim(sql: SqlOrTx, recordId: string): Promise<string | null> {
  const rows = await sql<{ owner_id: string }[]>`
    SELECT owner_id FROM subscriptions
    WHERE provider = 'revenuecat' AND provider_ref = ${recordId} AND owner_type = 'user'`;
  return rows[0]?.owner_id ?? (await packRecordClaim(sql, recordId));
}

/** A live plan of the person's own that is not their store plan. */
export async function otherLiveOwnPlan(sql: SqlOrTx, userId: string): Promise<boolean> {
  const rows = await sql<{ one: number }[]>`
    SELECT 1 AS one FROM subscriptions
    WHERE owner_type = 'user' AND owner_id = ${userId} AND provider <> 'revenuecat'
      AND status IN ('trialing','active','past_due')
    LIMIT 1`;
  return rows.length > 0;
}

async function planId(tx: TransactionSql, code: string): Promise<string> {
  const rows = await tx<{ id: string }[]>`SELECT id FROM plans WHERE code = ${code} AND audience = 'consumer'`;
  const id = rows[0]?.id;
  if (id === undefined) throw new Error(`the consumer plan ${code} is not in the database: run the seed`);
  return id;
}

export async function insertStoreRow(
  tx: TransactionSql,
  input: { userId: string; recordId: string; plan: StorePlan & { planCode: StorePlanCode }; now: Date },
): Promise<string> {
  const { plan } = input;
  const rows = await tx<{ id: string }[]>`
    INSERT INTO subscriptions
      (owner_type, owner_id, plan_id, status, current_period_end, cancel_at_period_end,
       provider, provider_ref, provider_updated_at, past_due_since, store, sandbox)
    VALUES
      ('user', ${input.userId}, ${await planId(tx, plan.planCode)}, ${plan.status}, ${plan.periodEnd},
       ${plan.cancelAtPeriodEnd}, 'revenuecat', ${input.recordId}, ${plan.answeredAt},
       ${plan.status === "past_due" ? input.now : null}, ${countedStoreOf(plan.store)}, ${plan.sandbox})
    RETURNING id`;
  const id = rows[0]?.id;
  if (id === undefined) throw new Error("the store plan row was not written");
  return id;
}

/** Writes the target onto the row. `ended_at` is when the plan stopped granting (set as it ends,
 *  cleared as it starts again); `past_due_since` when the store began retrying a payment. `recordId`:
 *  the RevenueCat record the plan now comes from, when it is the person's own (null keeps the row's). */
export async function updateStoreRow(
  tx: TransactionSql,
  input: { rowId: string; userId: string; to: StoreTarget; now: Date; recordId: string | null },
): Promise<boolean> {
  const { to } = input;
  const plan = to.planCode === null ? null : await planId(tx, to.planCode);
  const rows = await tx<{ id: string }[]>`
    UPDATE subscriptions SET
      status = ${to.status},
      plan_id = COALESCE(${plan}::uuid, plan_id),
      provider_ref = COALESCE(${input.recordId}::text, provider_ref),
      current_period_end = ${to.periodEnd},
      cancel_at_period_end = ${to.cancelAtPeriodEnd},
      provider_updated_at = ${to.answeredAt},
      store = COALESCE(${to.store}::text, store),
      sandbox = COALESCE(${to.sandbox}::boolean, sandbox),
      past_due_since = CASE
        WHEN ${to.status} = 'past_due' THEN COALESCE(past_due_since, ${input.now})
        WHEN ${to.status} = 'expired' THEN past_due_since
        ELSE NULL END,
      ended_at = CASE
        WHEN ${to.status} = 'expired' THEN COALESCE(ended_at, ${input.now})
        ELSE NULL END
    WHERE id = ${input.rowId} AND owner_type = 'user' AND owner_id = ${input.userId} AND provider = 'revenuecat'
    RETURNING id`;
  return rows.length > 0;
}

/** What happened to the plan, for the person's history; nobody's hand, so no actor. */
export async function noteChange(
  tx: TransactionSql,
  input: { rowId: string; event: string; planCode: string | null; status: string; sandbox: boolean | null },
): Promise<void> {
  await tx`
    INSERT INTO audit_log (actor_user_id, gym_id, action, target_type, target_id, meta)
    VALUES (NULL, NULL, ${`store_plan.${input.event}`}, 'subscription', ${input.rowId},
            ${tx.json({ plan: input.planCode, status: input.status, sandbox: input.sandbox === null ? null : String(input.sandbox) })})`;
}

/** Live store plans whose paid time ended more than `slackMs` ago and that RevenueCat has not been
 *  asked about since: each is asked again, so a missed message never leaves a plan on. */
export async function overdueStorePlans(sql: SqlOrTx, input: { now: Date; slackMs: number; limit: number }): Promise<{ storeId: string; periodEnd: Date }[]> {
  const cutoff = new Date(input.now.getTime() - input.slackMs);
  const rows = await sql<{ store_id: string; current_period_end: Date }[]>`
    SELECT p.store_id, s.current_period_end FROM subscriptions s JOIN store_people p ON p.user_id = s.owner_id
    WHERE s.provider = 'revenuecat' AND s.owner_type = 'user'
      AND s.status IN ('trialing','active','past_due')
      AND s.current_period_end < ${cutoff}
      AND (s.provider_updated_at IS NULL OR s.provider_updated_at < s.current_period_end + ${`${String(input.slackMs)} milliseconds`}::interval)
    ORDER BY s.current_period_end, s.owner_id
    LIMIT ${input.limit}`;
  return rows.map((r) => ({ storeId: r.store_id, periodEnd: r.current_period_end }));
}

/** The kept event's type for a person removed for good (21e-ii): the worker asks RevenueCat to delete their
 *  record. A type RevenueCat never sends, kept only here, by the purge. */
export const STORE_FORGET_TYPE = "KWAZO_FORGET";

/** Inside the purge's own transaction, before the person's store id goes: once it commits, the worker deletes their
 *  RevenueCat record, bought or not. Somebody with no store id was never named to RevenueCat, so nothing is asked. */
export async function queueStoreForget(tx: TransactionSql, userId: string): Promise<void> {
  const storeId = await storeIdOf(tx, userId);
  if (storeId !== null) await keepRevenueCatEvent(tx, { eventId: `forget:${storeId}`, payload: { type: STORE_FORGET_TYPE, storeIds: [storeId] } });
}

/** The account was removed while RevenueCat was being asked about it, and asking makes the customer anew: its record is
 *  deleted once more, as an event of its own, since the first may be done already or half way (21e-v). */
export async function queueStoreForgetAgain(tx: TransactionSql, storeId: string, answeredAt: Date): Promise<void> {
  await keepRevenueCatEvent(tx, { eventId: `forget:${storeId}:${String(answeredAt.getTime())}`, payload: { type: STORE_FORGET_TYPE, storeIds: [storeId] } });
}
