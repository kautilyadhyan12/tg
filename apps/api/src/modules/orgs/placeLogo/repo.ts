// A business's logo as the people of the app see it (ROADMAP Stage 5 item 44a): the one it already adds on its website
// (`gyms.logo_key`, Q2), read by its members, by somebody it lately removed and by somebody it has invited.
import type { Sql, TransactionSql } from "postgres";
import { readLogoKey } from "../gymPage/photoStore.js";
import { DECIDED_VISIBLE_DAYS } from "../repo.js";

type SqlOrTx = Sql | TransactionSql;

/** Each of these businesses' logo id; a business with none has no entry. Which businesses may be asked about is the
 *  caller's to say: the person's own places, or those that invited them. */
export async function placeLogosOf(sql: SqlOrTx, gymIds: readonly string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (gymIds.length === 0) return out;
  const rows = await sql<{ id: string; logo_key: string }[]>`
    SELECT id, logo_key FROM gyms WHERE id = ANY(${[...new Set(gymIds)]}::uuid[]) AND logo_key IS NOT NULL`;
  for (const row of rows) {
    const read = readLogoKey(row.logo_key);
    if (read !== null) out.set(row.id, read.id);
  }
  return out;
}

/** Whether this person belongs to the business, or was removed so lately that the app still names it to them
 *  (`listFormerOrgsForUser`'s own window). */
export async function belongsOrLately(sql: SqlOrTx, gymId: string, userId: string): Promise<boolean> {
  const rows = await sql<{ one: number }[]>`
    SELECT 1 AS one FROM gym_members m
    WHERE m.gym_id = ${gymId} AND m.user_id = ${userId}
      AND (m.removed_at IS NULL OR m.removed_at > now() - (${DECIDED_VISIBLE_DAYS} * INTERVAL '1 day'))
    LIMIT 1`;
  return rows.length > 0;
}
