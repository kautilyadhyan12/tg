// Each counted use of a metered feature, kept with when (ROADMAP Stage 2 item 14a-ii, migration
// 0227): the admin page reads a person's meal scans and route plans day by day from here, since the
// quota's Redis counter forgets each day. It is also the count itself when Redis has lost its own (21e-v).
import type { Sql } from "postgres";
import { lockPacks, ownInPlaceOfExtra } from "../scanPacks/repo.js";
import type { MeteredFeatureName } from "./schemas.js";

/** `countedIn`: the window the use's limit counts it in (`countedIn` of the service). */
export async function recordUse(sql: Sql, feature: MeteredFeatureName, userId: string, at: Date, countedIn: string): Promise<string> {
  const rows = await sql<{ id: string }[]>`
    INSERT INTO metered_uses (user_id, feature, at, counted_in) VALUES (${userId}, ${feature}, ${at}, ${countedIn}) RETURNING id`;
  const row = rows[0];
  if (row === undefined) throw new Error("metered_uses insert returned no row");
  return row.id;
}

/** How many uses are written down in one window of a person's limit: what its Redis count holds, unless Redis lost it. */
export async function usesIn(sql: Sql, feature: MeteredFeatureName, userId: string, countedIn: string): Promise<number> {
  const rows = await sql<{ n: number }[]>`
    SELECT count(*)::int AS n FROM metered_uses WHERE user_id = ${userId} AND feature = ${feature} AND counted_in = ${countedIn}`;
  return rows[0]?.n ?? 0;
}

/** Takes out a use, whatever Redis holds: a use already taken out is null, and gives nothing back. An extra photo scan
 *  goes back to its pack with it; one of the plan's own gives its place to an extra spent after it in the same window
 *  (`ownInPlaceOfExtra`). The person's own id keeps it to their row. */
export async function unrecordUse(sql: Sql, userId: string, useId: string): Promise<"own" | "extra" | null> {
  return await sql.begin(async (tx) => {
    await lockPacks(tx, userId);
    const gone = await tx<{ feature: string; counted_in: string | null; extra: boolean }[]>`
      DELETE FROM metered_uses m WHERE m.id = ${useId} AND m.user_id = ${userId}
      RETURNING m.feature, m.counted_in, EXISTS (SELECT 1 FROM scan_pack_uses u WHERE u.metered_use_id = m.id) AS extra`;
    const use = gone[0];
    if (use === undefined) return null;
    if (use.extra) return "extra";
    if (use.feature === "meal_scan" && use.counted_in !== null) await ownInPlaceOfExtra(tx, { userId, countedIn: use.counted_in });
    return "own";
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
