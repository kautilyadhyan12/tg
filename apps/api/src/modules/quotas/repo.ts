// Each counted use of a metered feature, kept with when (ROADMAP Stage 2 item 14a-ii, migration
// 0227): the admin page reads a person's meal scans and route plans day by day from here, since the
// quota's Redis counter forgets each day.
import type { Sql } from "postgres";
import type { MeteredFeatureName } from "./schemas.js";

export async function recordUse(sql: Sql, feature: MeteredFeatureName, userId: string, at: Date): Promise<string> {
  const rows = await sql<{ id: string }[]>`
    INSERT INTO metered_uses (user_id, feature, at) VALUES (${userId}, ${feature}, ${at}) RETURNING id`;
  const row = rows[0];
  if (row === undefined) throw new Error("metered_uses insert returned no row");
  return row.id;
}

class NotGivenBack extends Error {}

/** Takes out a use, and only then runs `giveBack`, in one transaction: the row stays unless the
 *  count was given back too, and a use already taken out gives nothing back. The person's own id
 *  keeps it to their row. true = taken out and given back. */
export async function unrecordUse(sql: Sql, userId: string, useId: string, giveBack: () => Promise<boolean>): Promise<boolean> {
  return await sql.begin(async (tx) => {
    const gone = await tx`DELETE FROM metered_uses WHERE id = ${useId} AND user_id = ${userId} RETURNING 1`;
    if (gone.length === 0) return false;
    if (!(await giveBack())) throw new NotGivenBack();
    return true;
  }).catch((err: unknown) => {
    if (err instanceof NotGivenBack) return false;
    throw err;
  });
}

/** A business's name, for a member told that its free trial's scans are used (4a-i); null when it has gone. */
export async function gymNameOf(sql: Sql, gymId: string): Promise<string | null> {
  const rows = await sql<{ name: string }[]>`SELECT name FROM gyms WHERE id = ${gymId}`;
  return rows[0]?.name ?? null;
}

/** What a member of a business on its free trial is told beside the trial's scans (4a-i): the business's name, and
 *  the currency of its price list, whose own number a day starts with its plan (4b-i: read from the list as it is
 *  now, never from the row the trial began on, which may be a retired one, or another country's: 4c). Null when the
 *  trial or its business has gone. */
export async function trialShown(sql: Sql, subscriptionId: string): Promise<{ gymName: string; currency: string } | null> {
  const rows = await sql<{ name: string; currency: string }[]>`
    SELECT g.name, g.currency_display AS currency
    FROM subscriptions s JOIN gyms g ON g.id = s.owner_id
    WHERE s.id = ${subscriptionId} AND s.owner_type = 'gym'`;
  const row = rows[0];
  return row === undefined ? null : { gymName: row.name, currency: row.currency };
}
