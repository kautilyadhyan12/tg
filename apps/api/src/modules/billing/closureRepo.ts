// The plan of a business Kd closes, and opens again, in the database (ROADMAP Stage 2 item 14b; Kd, 2026-12-30: no more charges, the
// month already paid runs out, and opening again before then carries the plan on). `admin_closures.stopped_subscription_id` is the
// plan the closing set to end: opening again takes back that cancel and no other, never one the business asked for itself.
import type { Sql, TransactionSql } from "postgres";
import { lockOrgRow } from "../orgs/repo.js";
import { GRACE_EXPIRED } from "./cancelReasons.js";
import type { PayProvider } from "./repo.js";

type SqlOrTx = Sql | TransactionSql;

const providerOf = (text: string): PayProvider | null => (text === "paddle" || text === "razorpay" ? text : null);

/** A closed business's running plan through Razorpay set to end with the month paid for, which is ours alone to say until the hours
 *  before. A smaller size it had chosen for its next month waits on beside it, so that opening again brings that back too; it goes
 *  when the cancel does (`claimCancelsToSend`). */
async function setToEndWhileClosed(tx: TransactionSql, input: { gymId: string; rowId: string }): Promise<void> {
  await tx`
    UPDATE subscriptions SET cancel_at_period_end = true
    WHERE id = ${input.rowId} AND owner_type = 'gym' AND owner_id = ${input.gymId} AND provider = 'razorpay' AND status IN ('trialing','active')`;
}

/** In the closing's own step, under the business's lock, which every writer of a plan takes: payment windows still open are closed,
 *  so one paid from here on is set aside and refunded (`applySnapshot`), and a running plan through Razorpay is set to end, since
 *  that is ours alone to say. Paddle is told after, by the caller. `stoppedRowId`: the plan that opening again may carry on: one
 *  that was renewing, or ends only by an earlier closing not yet taken back, and whose payments had not failed. `windows`: to
 *  cancel at their company. */
export async function closePlan(tx: TransactionSql, gymId: string): Promise<{ stoppedRowId: string | null; windows: { provider: PayProvider; ref: string }[] }> {
  const windows = await tx<{ provider: string; provider_ref: string | null }[]>`
    UPDATE billing_checkouts SET state = 'superseded', updated_at = now()
    WHERE gym_id = ${gymId} AND state IN ('creating','open')
    RETURNING provider, provider_ref`;
  const live = (
    await tx<{ id: string; provider: string; status: string; cancel_at_period_end: boolean; ours: boolean }[]>`
      SELECT id, provider, status, cancel_at_period_end,
             EXISTS (SELECT 1 FROM admin_closures c WHERE c.gym_id = ${gymId} AND c.stopped_subscription_id = subscriptions.id) AS ours
      FROM subscriptions
      WHERE owner_type = 'gym' AND owner_id = ${gymId} AND status IN ('trialing','active','past_due')
        AND provider IN ('paddle','razorpay') AND provider_ref IS NOT NULL
      FOR UPDATE`
  )[0];
  const running = live !== undefined && (live.status === "trialing" || live.status === "active");
  const renewing = running && !live.cancel_at_period_end;
  if (renewing && live.provider === "razorpay") await setToEndWhileClosed(tx, { gymId, rowId: live.id });
  return {
    stoppedRowId: renewing || (running && live.ours) ? live.id : null,
    windows: windows.flatMap((w) => {
      const provider = providerOf(w.provider);
      return provider === null || w.provider_ref === null ? [] : [{ provider, ref: w.provider_ref }];
    }),
  };
}

export interface ClosedPlan {
  rowId: string;
  gymId: string;
  provider: PayProvider;
  subscriptionRef: string;
  /** A payment of it failed, and its company may still try it: ended now, not with its month. */
  overdue: boolean;
  closedAt: Date;
}

/** The plans of closed businesses that could still be charged: one that would renew, one whose payment failed, and one whose grace
 *  ran out while its company still tries. `gymId`: that business's only. */
export async function closedPlansToStop(sql: SqlOrTx, input: { provider: PayProvider | null; gymId: string | null; limit: number }): Promise<ClosedPlan[]> {
  const rows = await sql<{ id: string; owner_id: string; provider: string; provider_ref: string; overdue: boolean; closed_at: Date }[]>`
    SELECT s.id, s.owner_id, s.provider, s.provider_ref, (s.status = 'past_due' OR s.cancel_reason = ${GRACE_EXPIRED}) IS TRUE AS overdue,
           COALESCE(c.closed_at, g.archived_at, now()) AS closed_at
    FROM gyms g
    JOIN subscriptions s ON s.owner_type = 'gym' AND s.owner_id = g.id AND s.provider IN ('paddle','razorpay') AND s.provider_ref IS NOT NULL
    LEFT JOIN admin_closures c ON c.gym_id = g.id AND c.opened_at IS NULL
    WHERE g.status = 'archived'
      AND (${input.gymId}::uuid IS NULL OR g.id = ${input.gymId}::uuid)
      AND (${input.provider}::text IS NULL OR s.provider = ${input.provider}::text)
      AND ((s.status IN ('trialing','active') AND NOT s.cancel_at_period_end)
           OR s.status = 'past_due'
           OR (s.status = 'expired' AND s.cancel_reason = ${GRACE_EXPIRED}))
    -- In no fixed order: a plan its company keeps refusing never holds the others back.
    ORDER BY random()
    LIMIT ${input.limit}`;
  return rows.flatMap((r) => {
    const provider = providerOf(r.provider);
    return provider === null ? [] : [{ rowId: r.id, gymId: r.owner_id, provider, subscriptionRef: r.provider_ref, overdue: r.overdue, closedAt: r.closed_at }];
  });
}

/** The plan of a business that is open and renews through Paddle, by Paddle's id for it. */
export async function renewingAtPaddle(sql: SqlOrTx, gymId: string): Promise<string | null> {
  const rows = await sql<{ provider_ref: string }[]>`
    SELECT s.provider_ref FROM subscriptions s JOIN gyms g ON g.id = s.owner_id AND g.status = 'active'
    WHERE s.owner_type = 'gym' AND s.owner_id = ${gymId} AND s.provider = 'paddle' AND s.provider_ref IS NOT NULL
      AND s.status IN ('trialing','active') AND NOT s.cancel_at_period_end
    LIMIT 1`;
  return rows[0]?.provider_ref ?? null;
}

/** Paddle says the plan ends with its month, or (`over`) is over or gone there: written here, while the business is closed. One
 *  over whose payment had failed owes nothing more, so it is asked about once and the business can choose a plan again. */
export async function planStopped(sql: Sql, input: { gymId: string; rowId: string; over: boolean; now: Date }): Promise<void> {
  await sql.begin(async (tx) => {
    await lockOrgRow(tx, input.gymId); // the lock Open again takes too
    const closed = await tx`SELECT 1 FROM gyms WHERE id = ${input.gymId} AND status = 'archived'`;
    if (closed.length === 0) return;
    await tx`
      UPDATE subscriptions SET cancel_at_period_end = true
      WHERE id = ${input.rowId} AND owner_type = 'gym' AND owner_id = ${input.gymId} AND status IN ('trialing','active')`;
    if (!input.over) return;
    await tx`
      UPDATE subscriptions SET status = 'expired', ended_at = COALESCE(ended_at, ${input.now}), cancel_reason = NULL
      WHERE id = ${input.rowId} AND owner_type = 'gym' AND owner_id = ${input.gymId}
        AND (status = 'past_due' OR (status = 'expired' AND cancel_reason = ${GRACE_EXPIRED}))`;
  });
}

/** Whether Kd still has the business closed, once nobody is changing it. */
export async function stillClosed(sql: Sql, gymId: string): Promise<boolean> {
  return await sql.begin(async (tx) => {
    await lockOrgRow(tx, gymId); // the lock Open again takes too
    return (await tx`SELECT 1 FROM gyms WHERE id = ${gymId} AND status = 'archived'`).length > 0;
  });
}

/** Well past the longest we wait for Paddle's answer (`PADDLE_TIMEOUT_MS`): a cancel asked for longer ago has landed or never will. */
const ASK_SECONDS = 120;

/** Written before Paddle is asked to end a plan, with its month or at once, only while its business is closed and no other cancel is
 *  on its way: the plan is then the one opening takes back, and every opening from here on sees the cancel coming. `owes`: a payment
 *  of it had failed, and opening never takes back the end of such a plan. `closureId` null: closed before closings were kept. */
export async function startAsking(sql: Sql, input: { gymId: string; rowId: string; owes: boolean }): Promise<{ go: boolean; closureId: string | null }> {
  return await sql.begin(async (tx) => {
    await lockOrgRow(tx, input.gymId);
    const rows = await tx<{ closed: boolean; closure_id: string | null; asking: boolean }[]>`
      SELECT g.status = 'archived' AS closed, c.id AS closure_id, (c.cancel_asked_at > now() - ${ASK_SECONDS} * interval '1 second') IS TRUE AS asking
      FROM gyms g LEFT JOIN admin_closures c ON c.gym_id = g.id AND c.opened_at IS NULL WHERE g.id = ${input.gymId}`;
    const now = rows[0];
    if (now === undefined || !now.closed || now.asking) return { go: false, closureId: null };
    if (now.closure_id !== null) {
      await tx`
        UPDATE admin_closures SET stopped_subscription_id = CASE WHEN ${input.owes} THEN stopped_subscription_id ELSE ${input.rowId}::uuid END, cancel_asked_at = now()
        WHERE id = ${now.closure_id}`;
    }
    return { go: true, closureId: now.closure_id };
  });
}

/** Paddle answered: no cancel of that closing is on its way any more. */
export async function askAnswered(sql: SqlOrTx, closureId: string): Promise<void> {
  await sql`UPDATE admin_closures SET cancel_asked_at = NULL WHERE id = ${closureId}`;
}

/** A running plan through Razorpay set to end, for one the closing's own step did not see running: opening again carries it on, as it
 *  does any other. */
export async function planSetToEnd(sql: Sql, input: { gymId: string; rowId: string }): Promise<void> {
  await sql.begin(async (tx) => {
    await lockOrgRow(tx, input.gymId);
    const closed = await tx`SELECT 1 FROM gyms WHERE id = ${input.gymId} AND status = 'archived'`;
    if (closed.length === 0) return;
    await setToEndWhileClosed(tx, input);
    await tx`UPDATE admin_closures SET stopped_subscription_id = ${input.rowId} WHERE gym_id = ${input.gymId} AND opened_at IS NULL`;
  });
}

/** A plan through Razorpay whose grace had run out, now ended there: it owes nothing more, so the business can choose a plan again
 *  once it is open. */
export async function overdueSettled(sql: SqlOrTx, input: { gymId: string; rowId: string }): Promise<void> {
  await sql`
    UPDATE subscriptions SET cancel_reason = NULL
    WHERE id = ${input.rowId} AND owner_type = 'gym' AND owner_id = ${input.gymId} AND status = 'expired' AND cancel_reason = ${GRACE_EXPIRED}`;
}

/** A plan set to end by a closing that has been opened again, not yet carried on. */
export interface PlanToCarryOn {
  closureId: string;
  gymId: string;
  rowId: string;
  provider: string;
  subscriptionRef: string;
  timezone: string;
  /** Still running, and still its owner's to keep: else its month ended while the business was closed. */
  running: boolean;
  openedAt: Date;
  /** A cancel of ours was on its way to Paddle when this was read: what Paddle says next may be from before it lands. */
  asking: boolean;
}

export async function plansToCarryOn(sql: SqlOrTx, input: { provider: PayProvider | null; gymId: string | null; limit: number }): Promise<PlanToCarryOn[]> {
  return await sql<PlanToCarryOn[]>`
    SELECT c.id AS "closureId", c.gym_id AS "gymId", s.id AS "rowId", s.provider, s.provider_ref AS "subscriptionRef", g.timezone,
           s.status IN ('trialing','active') AND s.handed_over_at IS NULL AS running, c.opened_at AS "openedAt",
           (c.cancel_asked_at > now() - ${ASK_SECONDS} * interval '1 second') IS TRUE AS asking
    FROM admin_closures c
    JOIN gyms g ON g.id = c.gym_id AND g.status = 'active'
    JOIN subscriptions s ON s.id = c.stopped_subscription_id AND s.owner_type = 'gym' AND s.owner_id = c.gym_id
    WHERE c.opened_at IS NOT NULL AND s.provider_ref IS NOT NULL
      AND (${input.gymId}::uuid IS NULL OR c.gym_id = ${input.gymId}::uuid)
      AND (${input.provider}::text IS NULL OR s.provider = ${input.provider}::text)
    ORDER BY random()
    LIMIT ${input.limit}`;
}

/** The opened business's plan carries on, or cannot any more: nothing is left to take back. */
export async function carriedOn(sql: SqlOrTx, closureId: string): Promise<void> {
  await sql`UPDATE admin_closures SET stopped_subscription_id = NULL WHERE id = ${closureId} AND opened_at IS NOT NULL`;
}
