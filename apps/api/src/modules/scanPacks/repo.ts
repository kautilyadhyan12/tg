// The only file of extra photo scans that touches the database (ROADMAP Stage 5 21i-i). Every write to a person's
// packs, and every extra scan spent, holds the person's scan-pack lock, so what is left is read and changed in turn:
// two scans sent at once never spend one extra scan twice, and a refund reads every scan spent so far. The worker takes
// it after the RevenueCat record's lock and the person's store-plan lock, always in that order; a scan takes it alone.
// A scan given back (a failed scan, `quotas/repo.ts` `unrecordUse`) takes its row with its use's, under the same lock:
// one spent while its pack was refunded, then given back, still gives back one scan more than the pack had left (round
// one's L2; one scan, and the store has refunded the money).
import type { Sql, TransactionSql } from "postgres";
import { SCAN_PACK } from "@app/shared";
import type { HeldPack, PackElsewhere, PackInOrder, PackPurchase } from "./rule.js";

type SqlOrTx = Sql | TransactionSql;

/** Held to the end of the transaction. */
export async function lockPacks(tx: TransactionSql, userId: string): Promise<void> {
  await tx`SELECT pg_advisory_xact_lock(hashtext(${`scan-pack:${userId}`}))`;
}

/** Each purchase's lock, held to the end of the transaction, in one order whoever asks. */
export async function lockPurchases(tx: TransactionSql, refs: readonly string[]): Promise<void> {
  for (const ref of [...new Set(refs)].sort()) await tx`SELECT pg_advisory_xact_lock(hashtext(${`scan-purchase:${ref}`}))`;
}

interface PackRow {
  id: string;
  user_id: string;
  purchase_ref: string;
  record_id: string;
  scans: number;
  taken_back: number;
  answered_at: Date;
  refund_answered_at: Date | null;
}

const packOf = (r: PackRow): PackElsewhere & PackInOrder => ({
  id: r.id,
  userId: r.user_id,
  purchaseRef: r.purchase_ref,
  recordId: r.record_id,
  scans: r.scans,
  takenBack: r.taken_back,
  answeredAt: r.answered_at,
  refunded: r.refund_answered_at === null ? null : { answeredAt: r.refund_answered_at },
});

/** Every pack of the person's, oldest we learned of first (packs learned of in one answer, in the order they were
 *  bought): the order its scans are spent in. */
export async function heldPacks(sql: SqlOrTx, userId: string): Promise<(HeldPack & PackInOrder)[]> {
  const rows = await sql<PackRow[]>`
    SELECT id, user_id, purchase_ref, record_id, scans, taken_back, answered_at, refund_answered_at
    FROM scan_packs WHERE user_id = ${userId}
    ORDER BY created_at, bought_at, purchase_ref, id`;
  return rows.map(packOf);
}

/** Who else of our people holds one of these purchases. */
export async function otherHolders(tx: TransactionSql, userId: string, refs: readonly string[]): Promise<string[]> {
  if (refs.length === 0) return [];
  const rows = await tx<{ user_id: string }[]>`
    SELECT DISTINCT user_id FROM scan_packs WHERE provider = 'revenuecat' AND purchase_ref = ANY(${[...refs]}::text[]) AND user_id <> ${userId}`;
  return rows.map((r) => r.user_id);
}

/** Those people's packs of these purchases. */
export async function packsElsewhere(tx: TransactionSql, userId: string, refs: readonly string[]): Promise<PackElsewhere[]> {
  if (refs.length === 0) return [];
  const rows = await tx<PackRow[]>`
    SELECT id, user_id, purchase_ref, record_id, scans, taken_back, answered_at, refund_answered_at
    FROM scan_packs WHERE provider = 'revenuecat' AND purchase_ref = ANY(${[...refs]}::text[]) AND user_id <> ${userId}
    ORDER BY purchase_ref, id`;
  return rows.map(packOf);
}

/** Moves a purchase to another of our people with what it has unused (21e-v): the one it leaves keeps a row of exactly
 *  the scans they had spent, under a name of its own so that the purchase stays one person's, and the one it comes to
 *  gets a pack of the rest. Under both people's locks. The new pack's id. */
export async function movePack(
  tx: TransactionSql,
  input: { from: { id: string; userId: string }; unused: number; to: { userId: string; recordId: string; pack: PackPurchase }; answeredAt: Date; now: Date },
): Promise<string> {
  const { from, to } = input;
  const left = await tx<{ id: string }[]>`
    UPDATE scan_packs SET purchase_ref = purchase_ref || '#' || id::text, taken_back = ${input.unused},
      refunded_at = COALESCE(refunded_at, ${input.now}), refund_answered_at = COALESCE(refund_answered_at, ${input.answeredAt})
    WHERE id = ${from.id} AND user_id = ${from.userId}
    RETURNING id`;
  if (left.length === 0) throw new Error("the pack to move changed under its lock");
  const id = await givePack(tx, { userId: to.userId, recordId: to.recordId, pack: to.pack, answeredAt: input.answeredAt });
  if (id === null) throw new Error("the moved pack was not written");
  return id;
}

/** How many extra scans the person has used. */
export async function usedCount(sql: SqlOrTx, userId: string): Promise<number> {
  const rows = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM scan_pack_uses WHERE user_id = ${userId}`;
  return rows[0]?.n ?? 0;
}

/** How many photo scans the person made today (the day as the scan counter keeps it, in UTC), own and extra. */
export async function scannedToday(sql: SqlOrTx, userId: string, now: Date): Promise<number> {
  const from = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const rows = await sql<{ n: number }[]>`
    SELECT count(*)::int AS n FROM metered_uses
    WHERE user_id = ${userId} AND feature = 'meal_scan' AND at >= ${from}`;
  return rows[0]?.n ?? 0;
}

/** Gives a pack once: false when its purchase is already somebody's (this person's, or another's). */
export async function givePack(
  tx: TransactionSql,
  input: { userId: string; recordId: string; pack: PackPurchase; answeredAt: Date },
): Promise<string | null> {
  const { pack } = input;
  const rows = await tx<{ id: string }[]>`
    INSERT INTO scan_packs (user_id, provider, purchase_ref, record_id, product_id, store, sandbox, scans, bought_at, answered_at)
    VALUES (${input.userId}, 'revenuecat', ${pack.purchaseRef}, ${input.recordId}, ${pack.productId}, ${pack.store},
            ${pack.sandbox}, ${pack.scans}, ${pack.boughtAt}, ${input.answeredAt})
    ON CONFLICT (provider, purchase_ref) DO NOTHING
    RETURNING id`;
  return rows[0]?.id ?? null;
}

export async function refundPack(tx: TransactionSql, input: { id: string; userId: string; takeBack: number; answeredAt: Date; now: Date }): Promise<boolean> {
  const rows = await tx<{ id: string }[]>`
    UPDATE scan_packs SET refunded_at = ${input.now}, refund_answered_at = ${input.answeredAt}, taken_back = ${input.takeBack}
    WHERE id = ${input.id} AND user_id = ${input.userId} AND refunded_at IS NULL
    RETURNING id`;
  return rows.length > 0;
}

export async function restorePack(tx: TransactionSql, input: { id: string; userId: string }): Promise<boolean> {
  const rows = await tx<{ id: string }[]>`
    UPDATE scan_packs SET refunded_at = NULL, refund_answered_at = NULL, taken_back = 0
    WHERE id = ${input.id} AND user_id = ${input.userId} AND refunded_at IS NOT NULL
    RETURNING id`;
  return rows.length > 0;
}

/** What happened to a pack, for the person's history; nobody's hand, so no actor. */
export async function notePack(tx: TransactionSql, input: { packId: string; event: "bought" | "refunded" | "restored" | "moved_away" | "moved_here"; scans: number; sandbox: boolean | null }): Promise<void> {
  await tx`
    INSERT INTO audit_log (actor_user_id, gym_id, action, target_type, target_id, meta)
    VALUES (NULL, NULL, ${`scan_pack.${input.event}`}, 'scan_pack', ${input.packId},
            ${tx.json({ scans: input.scans, sandbox: input.sandbox === null ? null : String(input.sandbox) })})`;
}

/** Who of our people holds this RevenueCat record through a pack, if anybody. */
export async function packRecordClaim(sql: SqlOrTx, recordId: string): Promise<string | null> {
  const rows = await sql<{ user_id: string }[]>`
    SELECT user_id FROM scan_packs WHERE record_id = ${recordId} ORDER BY created_at, id LIMIT 1`;
  return rows[0]?.user_id ?? null;
}

/** Kd set this person's photo scans a day on the admin page (`usage_limits`, ROADMAP Stage 2 item 14a-i): what he sets
 *  is what they get (Kd, 2026-11-08), so no extra scan is spent and no pack offered (21i-i round one's H1). */
export async function scansSetByKd(sql: SqlOrTx, userId: string): Promise<boolean> {
  const rows = await sql<{ one: number }[]>`SELECT 1 AS one FROM usage_limits WHERE user_id = ${userId} AND meal_scans_a_day IS NOT NULL`;
  return rows.length > 0;
}

/** Spends one extra scan, with the scan's own row in metered_uses, when the person has one left, has made fewer than
 *  `mostADay` scans today, and Kd has not set their scans himself: the use's id, or null. `scannedBefore`: today's
 *  scans before this one, when the caller's counter holds the day (a plan counted by the day, its count one atomic Redis
 *  step), null when it does not (the month's, a free trial's). The larger of it and the day's rows in metered_uses is
 *  today's count: a counter that began in the middle of the day, as on the day a business's free trial becomes its plan,
 *  does not know the scans before it (4c). An own scan is written
 *  without this lock, so on the month's count the cap could pass by one only were an own scan and an extra one sent
 *  together with 14 made today; an own scan is one of the month's first 3, so that needs the month's Redis count lost
 *  (round one's L3). */
export async function spendScan(sql: Sql, input: { userId: string; now: Date; scannedBefore: number | null; countedIn: string }): Promise<string | null> {
  return await sql.begin(async (tx) => {
    await lockPacks(tx, input.userId);
    if (await scansSetByKd(tx, input.userId)) return null;
    const today = Math.max(input.scannedBefore ?? 0, await scannedToday(tx, input.userId, input.now));
    if (today >= SCAN_PACK.mostADay) return null;
    const rows = await tx<{ left: number }[]>`
      SELECT (COALESCE((SELECT sum(scans - taken_back) FROM scan_packs WHERE user_id = ${input.userId}), 0)
            - (SELECT count(*) FROM scan_pack_uses WHERE user_id = ${input.userId}))::int AS left`;
    if ((rows[0]?.left ?? 0) <= 0) return null;
    const used = await tx<{ id: string }[]>`
      INSERT INTO metered_uses (user_id, feature, at, counted_in) VALUES (${input.userId}, 'meal_scan', ${input.now}, ${input.countedIn}) RETURNING id`;
    const useId = used[0]?.id;
    if (useId === undefined) throw new Error("metered_uses insert returned no row");
    await tx`INSERT INTO scan_pack_uses (metered_use_id, user_id, at) VALUES (${useId}, ${input.userId}, ${input.now})`;
    return useId;
  });
}

/** One of the plan's own scans was given back: when an extra one was spent in the same window, it was spent only because
 *  that one was still counted, so it becomes one of the plan's own and the extra is the person's again (21e-v). Under
 *  the person's lock. */
export async function ownInPlaceOfExtra(tx: TransactionSql, input: { userId: string; countedIn: string }): Promise<void> {
  await tx`
    DELETE FROM scan_pack_uses WHERE metered_use_id = (
      SELECT m.id FROM metered_uses m JOIN scan_pack_uses u ON u.metered_use_id = m.id
      WHERE m.user_id = ${input.userId} AND m.feature = 'meal_scan' AND m.counted_in = ${input.countedIn}
      ORDER BY m.at, m.id LIMIT 1)`;
}

/** A member of a business on India's price list: a live membership of a business whose live plan is in rupees. */
export async function memberOfIndianBusiness(sql: SqlOrTx, userId: string): Promise<boolean> {
  const rows = await sql<{ one: number }[]>`
    SELECT 1 AS one
    FROM gym_members m
    JOIN subscriptions s ON s.owner_type = 'gym' AND s.owner_id = m.gym_id AND s.status IN ('trialing','active','past_due')
    JOIN plans p ON p.id = s.plan_id
    WHERE m.user_id = ${userId} AND m.removed_at IS NULL AND p.currency = 'INR'
    LIMIT 1`;
  return rows.length > 0;
}

/** The person's packs as Download my data gives them. */
export async function exportPacks(sql: SqlOrTx, userId: string): Promise<Record<string, unknown>[]> {
  return await sql<Record<string, unknown>[]>`
    SELECT product_id, store, sandbox, scans, taken_back, bought_at, refunded_at
    FROM scan_packs WHERE user_id = ${userId} ORDER BY created_at, id`;
}
