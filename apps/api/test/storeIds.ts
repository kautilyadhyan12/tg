// Test people as RevenueCat knows them (21e-v). A suite writes its messages and RevenueCat's answers with each person's
// KWAZO id, as is easiest to read; `sent` turns them into the store ids that really cross the wire, and `person` turns
// one back. A KWAZO id sent as it is, as somebody who saw it on a board would send it, must reach nobody.
import type { Sql } from "postgres";

export function storeIdsOf(sql: Sql) {
  const stores = new Map<string, string>();
  return {
    /** Gives a person their store id, as opening KWAZO Pro does. */
    async give(userId: string): Promise<string> {
      const rows = await sql<{ store_id: string }[]>`
        INSERT INTO store_people (user_id) VALUES (${userId}) ON CONFLICT (user_id) DO UPDATE SET user_id = EXCLUDED.user_id RETURNING store_id`;
      const storeId = rows[0]?.store_id;
      if (storeId === undefined) throw new Error("no store id");
      stores.set(userId, storeId);
      return storeId;
    },
    of(userId: string): string {
      const storeId = stores.get(userId);
      if (storeId === undefined) throw new Error("this person was given no store id");
      return storeId;
    },
    sent: (text: string): string => [...stores].reduce((t, [userId, storeId]) => t.replaceAll(userId, storeId), text),
    person: (storeId: string): string => [...stores].find(([, s]) => s === storeId)?.[0] ?? storeId,
  };
}

/** A product as RevenueCat's ANSWER sends it: Google Play's base plan apart from it ("kwazo_pro" and "monthly"), though
 *  its messages join the two ("kwazo_pro:monthly"). Its event fields page, read 2026-12-25. */
export function asAnswered(product: string): { id: string; plan: { product_plan_identifier?: string } } {
  const at = product.indexOf(":");
  return at < 0 ? { id: product, plan: {} } : { id: product.slice(0, at), plan: { product_plan_identifier: product.slice(at + 1) } };
}
