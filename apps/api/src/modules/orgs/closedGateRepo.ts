// Whether Kd has a business closed (`closedGate.ts`), read by its key on every request to it.
import type { Sql } from "postgres";

export async function isClosed(sql: Sql, gymId: string): Promise<boolean> {
  const rows = await sql<{ closed: boolean }[]>`SELECT status <> 'active' AS closed FROM gyms WHERE id = ${gymId}`;
  return rows[0]?.closed === true;
}

export async function worksThere(sql: Sql, gymId: string, userId: string): Promise<boolean> {
  const rows = await sql<{ one: number }[]>`SELECT 1 AS one FROM gym_staff WHERE gym_id = ${gymId} AND user_id = ${userId} LIMIT 1`;
  return rows.length > 0;
}

/** When the business was closed and the reason its owners were told; null where it is open. */
export async function closureOf(sql: Sql, gymId: string): Promise<{ closedAt: Date; reason: string | null } | null> {
  const rows = await sql<{ closedAt: Date; reason: string | null }[]>`
    SELECT COALESCE(c.closed_at, g.archived_at, g.created_at) AS "closedAt", c.reason
    FROM gyms g LEFT JOIN admin_closures c ON c.gym_id = g.id AND c.opened_at IS NULL
    WHERE g.id = ${gymId} AND g.status = 'archived'`;
  return rows[0] ?? null;
}
