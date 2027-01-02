// What Settings, the KWAZO Pro page and Delete account read about a person's subscription (ROADMAP Stage 5
// 21e-ii). Every read is the signed-in person's own, by their id; nothing here writes.
import type { Sql } from "postgres";

export interface OwnPlanRow {
  provider: string;
  interval: string;
  status: string;
  periodEnd: Date | null;
  cancelAtPeriodEnd: boolean;
  store: string | null;
}

/** The person's own live plan (one at most: `subs_one_live_uq`). */
export async function ownLivePlan(sql: Sql, userId: string): Promise<OwnPlanRow | null> {
  const rows = await sql<{ provider: string; interval: string; status: string; current_period_end: Date | null; cancel_at_period_end: boolean; store: string | null }[]>`
    SELECT s.provider, p.interval, s.status, s.current_period_end, s.cancel_at_period_end, s.store
    FROM subscriptions s JOIN plans p ON p.id = s.plan_id
    WHERE s.owner_type = 'user' AND s.owner_id = ${userId} AND s.status IN ('trialing','active','past_due')
    ORDER BY s.created_at DESC, s.id
    LIMIT 1`;
  const row = rows[0];
  if (row === undefined) return null;
  return {
    provider: row.provider,
    interval: row.interval,
    status: row.status,
    periodEnd: row.current_period_end,
    cancelAtPeriodEnd: row.cancel_at_period_end,
    store: row.store,
  };
}

/** The businesses whose live plan gives this person the app: the same two joins the entitlements read
 *  (`entitlements/repo.ts` `getCandidates`), so what Settings says is what the person gets. `may_end`: on its free trial,
 *  cancelled and running out, or with a payment not taken. */
export async function businessesGiving(sql: Sql, userId: string): Promise<{ id: string; name: string; may_end: boolean }[]> {
  return await sql<{ id: string; name: string; may_end: boolean }[]>`
    SELECT g.id, g.name, bool_and(s.status <> 'active' OR s.cancel_at_period_end) AS may_end
    FROM gym_members m
    JOIN gyms g ON g.id = m.gym_id AND g.status = 'active'
    JOIN subscriptions s ON s.owner_type = 'gym' AND s.owner_id = m.gym_id AND s.status IN ('trialing','active','past_due')
    WHERE m.user_id = ${userId} AND m.removed_at IS NULL
    GROUP BY g.id, g.name
    ORDER BY g.name, g.id
    LIMIT 50`;
}

/** Every plan of the person's own, as Download my data gives them. */
export async function exportOwnPlans(sql: Sql, userId: string): Promise<Record<string, unknown>[]> {
  return await sql<Record<string, unknown>[]>`
    SELECT p.code AS plan, p.interval, s.store, s.status, s.created_at AS started_at, s.current_period_end AS paid_until,
      s.cancel_at_period_end AS ends_without_renewing, s.past_due_since, s.ended_at
    FROM subscriptions s JOIN plans p ON p.id = s.plan_id
    WHERE s.owner_type = 'user' AND s.owner_id = ${userId} ORDER BY s.created_at, s.id`;
}
