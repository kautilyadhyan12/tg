// The "have a look" warnings on the admin page, as the worker last kept them (`orgs/trialLook/keep.ts`; ROADMAP Stage 2 item 14b).
import type { Sql } from "postgres";
import type { AdminClueStands } from "@app/shared";
import { lookCluesSchema, type LookClue } from "../orgs/trialLook/keep.js";

export interface LookRow {
  gymId: string;
  trialStartedOn: string;
  ownerEmail: string | null;
  clues: LookClue[];
}

/** Those Kd has not cleared, of businesses still open and still on our free trial, the newest free trial first; and how many. */
export async function openLooks(sql: Sql, limit: number): Promise<{ looks: LookRow[]; total: number }> {
  const rows = await sql<{ gym_id: string; started_on: string; owner_email: string | null; clues: unknown; total: number }[]>`
    SELECT l.gym_id, (l.trial_started_at AT TIME ZONE g.timezone)::date::text AS started_on, u.email::text AS owner_email, l.clues,
           count(*) OVER ()::int AS total
    FROM trial_looks l
    JOIN gyms g ON g.id = l.gym_id AND g.status = 'active'
    JOIN LATERAL (
      SELECT s.trial_started_by FROM subscriptions s
      WHERE s.owner_type = 'gym' AND s.owner_id = g.id AND s.status = 'trialing' AND s.provider IN ('none','pilot')
      ORDER BY s.created_at DESC LIMIT 1
    ) t ON true
    LEFT JOIN users u ON u.id = COALESCE(t.trial_started_by, g.owner_user_id) AND u.status = 'active'
    WHERE l.cleared_at IS NULL
    ORDER BY l.trial_started_at DESC, l.gym_id
    LIMIT ${limit}`;
  return {
    looks: rows.map((r) => ({ gymId: r.gym_id, trialStartedOn: r.started_on, ownerEmail: r.owner_email, clues: lookCluesSchema.parse(r.clues) })),
    total: rows[0]?.total ?? 0,
  };
}

/** What each other business is called, and where it stands: closed by Kd before anything else, or how it stands with paying us. */
export async function otherBusinesses(sql: Sql, ids: readonly string[]): Promise<Map<string, { name: string; plan: AdminClueStands }>> {
  if (ids.length === 0) return new Map();
  const rows = await sql<{ id: string; name: string; plan: AdminClueStands }[]>`
    SELECT g.id, g.name,
      CASE WHEN g.status = 'archived' THEN 'closed'
           WHEN bool_or(s.paid_at IS NOT NULL) THEN 'paid'
           WHEN bool_or(s.status = 'trialing' AND s.provider IN ('none','pilot')) THEN 'trial'
           WHEN bool_or(s.trial_ends_at IS NOT NULL) THEN 'trial_ended'
           ELSE 'none' END AS plan
    FROM gyms g LEFT JOIN subscriptions s ON s.owner_type = 'gym' AND s.owner_id = g.id
    WHERE g.id = ANY(${[...ids]}::uuid[])
    GROUP BY g.id`;
  return new Map(rows.map((r) => [r.id, { name: r.name, plan: r.plan }]));
}

/** Clears one, with the clues the page showed; one cleared already is left as it is. */
export async function clearLook(sql: Sql, input: { gymId: string; adminId: string; clues: readonly LookClue[]; now: Date }): Promise<void> {
  await sql`
    WITH done AS (
      UPDATE trial_looks SET cleared_at = ${input.now}, cleared_clues = cleared_clues || ${sql.json([...input.clues])}
      WHERE gym_id = ${input.gymId} AND cleared_at IS NULL
      RETURNING gym_id
    )
    INSERT INTO audit_log (actor_user_id, action, target_type, target_id)
    SELECT ${input.adminId}, 'admin.look_cleared', 'gym', done.gym_id::text FROM done`;
}
