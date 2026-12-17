// A test person with KWAZO Pro since 21e-iii: a live own plan of $7.99 a month, as a store purchase leaves it. The
// meal plan, What to eat's ideas, one's own daily numbers, the Nutrients page, the run plan, the pace chart and
// Progress's predictions are refused to everybody else (`proFeatures.routes.test.ts`), so a suite about one of
// them gives its people this first, before anything of theirs is read.
import type { Sql } from "postgres";

export async function givePro(sql: Sql, userId: string): Promise<void> {
  await sql`
    INSERT INTO subscriptions (owner_type, owner_id, plan_id, status, provider)
    SELECT 'user', ${userId}, id, 'active', 'pilot' FROM plans WHERE code = 'pro_us_m'`;
}

/** `givePro` for a person known by their address. */
export async function giveProByEmail(sql: Sql, email: string): Promise<void> {
  const [row] = await sql<{ id: string }[]>`SELECT id FROM users WHERE email = ${email}`;
  if (row === undefined) throw new Error(`no account for ${email}`);
  await givePro(sql, row.id);
}

/** The plans `givePro` gave the people whose addresses are like `pattern`, removed before the people themselves. */
export async function removePlans(sql: Sql, pattern: string): Promise<void> {
  await sql`DELETE FROM subscriptions WHERE owner_type = 'user' AND owner_id IN (SELECT id FROM users WHERE email LIKE ${pattern})`;
}
