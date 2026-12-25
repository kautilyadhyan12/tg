// Extra photo scans bought in the app (ROADMAP Stage 5 21i-i): given from RevenueCat's record inside the store
// plan's own write (`storePlans/service.ts`), spent by the scan counter once the day's own scans are used
// (`quotas/service.ts`), and shown to the person (`GET /v1/nutrition/scan-packs`).
import { MOST_SCANS_A_DAY, SCAN_PACK_ON_SALE, type RevenueCatCustomer, type ScanPacksView } from "@app/shared";
import type { Sql, TransactionSql } from "postgres";
import type { RedisLike } from "../../redis.js";
import { getEntitlements } from "../entitlements/service.js";
import * as repo from "./repo.js";
import { decidePacks, readScanPacks, scansLeft, unusedByPack, usableToday } from "./rule.js";

export interface PackLog {
  info(obj: object, msg: string): void;
  error(obj: object, msg: string): void;
}

/** Writes what RevenueCat's record says the person bought: each pack once, a refund taking back what that pack has
 *  unused, a reversed refund giving it back, and a pack restored here from another of our people moved with what it has
 *  unused. Runs inside the store plan's transaction, after its record and person
 *  locks, for the record's owner alone. True when anything changed. */
export async function applyScanPacks(
  tx: TransactionSql,
  input: { userId: string; recordId: string; customer: RevenueCatCustomer; now: Date; log: PackLog },
): Promise<boolean> {
  const { userId, recordId, now, log } = input;
  const reading = readScanPacks(input.customer);
  if (!reading.whole) {
    log.error({ event: "scan_pack.unreadable" }, "a purchase of extra scans in RevenueCat's record could not be read; those that read are given, and nothing is taken back");
  }
  // Somebody may have paid for something this server does not know how many scans to give for: Kd must look.
  if (reading.unknownProducts.length > 0) {
    log.error({ event: "scan_pack.unknown_product", productIds: reading.unknownProducts }, "a one-time purchase of a product this server does not know; nothing given or taken back for it");
  }
  // The purchases' locks, then the packs' of everybody who holds one of them, each in one order: two people's records
  // read at once give or move one purchase in turn.
  const refs = reading.packs.map((p) => p.purchaseRef);
  await repo.lockPurchases(tx, refs);
  for (const id of [userId, ...(await repo.otherHolders(tx, userId, refs))].sort()) await repo.lockPacks(tx, id);
  const held = await repo.heldPacks(tx, userId);
  const decision = decidePacks({ held, elsewhere: await repo.packsElsewhere(tx, userId, refs), reading, recordId });
  let changed = false;
  for (const { from, purchase } of decision.move) {
    // What a refund already took back is what it had unused; otherwise it is counted now, oldest pack first.
    const unused = from.refunded !== null ? from.takenBack : (unusedByPack(await repo.heldPacks(tx, from.userId), await repo.usedCount(tx, from.userId)).get(from.id) ?? 0);
    if (unused === 0) continue;
    const id = await repo.movePack(tx, { from: { id: from.id, userId: from.userId }, unused, to: { userId, recordId, pack: { ...purchase, scans: unused } }, answeredAt: reading.answeredAt, now });
    await repo.notePack(tx, { packId: from.id, event: "moved_away", scans: unused, sandbox: null });
    await repo.notePack(tx, { packId: id, event: "moved_here", scans: unused, sandbox: purchase.sandbox });
    log.info({ event: "scan_pack.moved" }, "a pack's unused scans moved with its purchase to another account");
    changed = true;
  }
  for (const pack of decision.give) {
    const id = await repo.givePack(tx, { userId, recordId, pack, answeredAt: reading.answeredAt });
    if (id === null) {
      // One purchase is one person's: it is already another of ours. Kd must look.
      log.error({ event: "scan_pack.held_by_another" }, "a pack's purchase is already another person's");
      continue;
    }
    await repo.notePack(tx, { packId: id, event: "bought", scans: pack.scans, sandbox: pack.sandbox });
    log.info({ event: "scan_pack.bought" }, "extra scans given");
    changed = true;
  }
  if (decision.refund.length > 0 || decision.restore.length > 0) {
    for (const pack of decision.restore) {
      if (await repo.restorePack(tx, { id: pack.id, userId })) {
        await repo.notePack(tx, { packId: pack.id, event: "restored", scans: pack.takenBack, sandbox: null });
        log.error({ event: "scan_pack.restored" }, "a refunded pack is in RevenueCat's record again; its scans are given back");
        changed = true;
      }
    }
    // What each pack has unused, read after the restores. A refund leaves its pack exactly the scans it had spent, so
    // it moves no other pack's: one reading serves every refund in this answer.
    const unused = unusedByPack(await repo.heldPacks(tx, userId), await repo.usedCount(tx, userId));
    for (const pack of decision.refund) {
      const takeBack = unused.get(pack.id) ?? 0;
      if (await repo.refundPack(tx, { id: pack.id, userId, takeBack, answeredAt: reading.answeredAt, now })) {
        await repo.notePack(tx, { packId: pack.id, event: "refunded", scans: takeBack, sandbox: null });
        log.info({ event: "scan_pack.refunded" }, "a refunded pack's unused scans taken back");
        changed = true;
      }
    }
  }
  return changed;
}

/** Spends one extra scan for a scan the day's own did not cover: the use's id, or null when there is none to spend or
 *  `MOST_SCANS_A_DAY` scans were made today. */
export async function takeExtraScan(sql: Sql, input: { userId: string; now: Date; scannedBefore: number | null; countedIn: string }): Promise<string | null> {
  return await repo.spendScan(sql, input);
}

/** How many extra scans the person can still use today: none where Kd set their scans himself. */
export async function extraUsableToday(sql: Sql, userId: string, now: Date): Promise<number> {
  const [packs, used, today, setByKd] = await Promise.all([
    repo.heldPacks(sql, userId),
    repo.usedCount(sql, userId),
    repo.scannedToday(sql, userId, now),
    repo.scansSetByKd(sql, userId),
  ]);
  return setByKd ? 0 : usableToday(scansLeft(packs, used), today);
}

/** What `GET /v1/nutrition/scan-packs` answers: the person's own, from their own session, and what is on sale. Offered to
 *  a member of a paying business in any country who has fewer than `MOST_SCANS_A_DAY` scans a day of their own (Kd,
 *  2026-12-25: a person on KWAZO Pro has 15 a day already, and a person with neither is offered KWAZO Pro), and never
 *  where Kd set their scans himself: then none are usable either. */
export async function scanPackView(deps: { sql: Sql; redis: RedisLike }, userId: string, now: Date): Promise<ScanPacksView> {
  const [packs, used, today, member, setByKd, { entitlements }] = await Promise.all([
    repo.heldPacks(deps.sql, userId),
    repo.usedCount(deps.sql, userId),
    repo.scannedToday(deps.sql, userId, now),
    repo.memberOfPayingBusiness(deps.sql, userId),
    repo.scansSetByKd(deps.sql, userId),
    getEntitlements(deps, userId),
  ]);
  const own = entitlements.meal_scan;
  const ownAtMost = own.window === "day" && own.limit >= MOST_SCANS_A_DAY;
  const left = scansLeft(packs, used);
  return {
    offered: member && !ownAtMost && !setByKd,
    onSale: { productId: SCAN_PACK_ON_SALE.productId, scans: SCAN_PACK_ON_SALE.scans },
    left,
    usableToday: setByKd ? 0 : usableToday(left, today),
    mostADay: MOST_SCANS_A_DAY,
  };
}
