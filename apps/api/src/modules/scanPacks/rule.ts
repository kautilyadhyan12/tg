// THE ONE RULE for extra photo scans bought in the app (ROADMAP Stage 5 21i-i). Pure: given what RevenueCat's
// record says the person bought, and the packs we already hold for them, it decides what to write. It never reads a
// webhook's words, and has no clock of its own: every judgement is at the moment RevenueCat answered.
//
// What a person gets (Kd, 2026-12-09 and 2026-12-15): each pack's scans once, by RevenueCat's own id for the purchase;
// a refund takes back what is unused of that pack, never more, and never what was used; extra scans are spent oldest
// pack first. A purchase gone from RevenueCat's list is read as refunded: UNVERIFIED (a community answer of RevenueCat's
// staff, seen in a search's summary; its documents do not say), proved by 21i-iii with a licence tester's purchase,
// consumed and refunded, on release day before any tester can buy. A purchase that does not read
// gives nothing, and while one does not, nothing is taken back. An answer older than the one that gave a pack never takes it back, and one older than the one
// that found it gone never brings it back (a refund the store reverses comes back with a newer answer).
//
// A purchase follows RevenueCat's record, as KWAZO Pro does: restored on another account of ours, what the pack has
// unused moves there with it, whichever of the two is read first, and what was spent stays spent (21e-v).
//
// A purchase gives its OWN product's scans (21l), and a pack is refunded only when its purchase is nowhere in the record,
// under any product: one the record lists under a product this server does not know gives nothing, takes nothing back,
// and is logged, since somebody paid for it.
import {
  MOST_SCANS_A_DAY,
  revenueCatOneTimePurchasesSchema,
  revenueCatOneTimePurchaseSchema,
  revenueCatPurchaseIdSchema,
  revenueCatPurchaseListSchema,
  scanPackProduct,
  scanPackStoreSchema,
  type RevenueCatCustomer,
  type RevenueCatOneTimePurchase,
  type ScanPackStore,
} from "@app/shared";

/** One pack the record holds now. */
export interface PackPurchase {
  purchaseRef: string;
  productId: string;
  store: ScanPackStore;
  sandbox: boolean;
  scans: number;
  boughtAt: Date;
}

/** The record's one-time purchases, read purchase by purchase. */
export interface PackReading {
  /** The packs a store that counts sold. */
  packs: PackPurchase[];
  /** The id of every purchase listed, whatever its product. */
  listed: ReadonlySet<string>;
  /** The products a store sold, or may have, that this server does not know. */
  unknownProducts: string[];
  /** Every purchase of ours was read. When one was not, the others are given all the same, nothing is taken back on this
   *  answer (the one that did not read may be a pack we hold), and Sentry hears of it. */
  whole: boolean;
  answeredAt: Date;
}

/** One product's list, each purchase by itself: one that does not read never hides the others (21l's round one, L1). */
function readList(list: unknown): { purchases: RevenueCatOneTimePurchase[]; ids: string[]; whole: boolean } {
  const entries = revenueCatPurchaseListSchema.safeParse(list);
  if (!entries.success) return { purchases: [], ids: [], whole: false };
  const purchases: RevenueCatOneTimePurchase[] = [];
  const ids: string[] = [];
  let whole = true;
  for (const entry of entries.data) {
    const named = revenueCatPurchaseIdSchema.safeParse(entry);
    if (named.success) ids.push(named.data.id);
    const purchase = revenueCatOneTimePurchaseSchema.safeParse(entry);
    if (purchase.success) purchases.push(purchase.data);
    else whole = false;
  }
  return { purchases, ids, whole };
}

/** What RevenueCat's record says its owner bought. A purchase of another product, or from a store whose purchases
 *  do not count (RevenueCat's Test Store), is not a pack. No list at all is a record with no one-time purchase. */
export function readScanPacks(customer: RevenueCatCustomer): PackReading {
  const answeredAt = new Date(customer.request_date_ms);
  const raw = customer.subscriber.non_subscriptions;
  const packs: PackPurchase[] = [];
  const listed = new Set<string>();
  const unknownProducts: string[] = [];
  if (raw === undefined || raw === null) return { packs, listed, unknownProducts, whole: true, answeredAt };
  const byProduct = revenueCatOneTimePurchasesSchema.safeParse(raw);
  if (!byProduct.success) return { packs, listed, unknownProducts, whole: false, answeredAt };
  let whole = true;
  for (const [key, list] of Object.entries(byProduct.data)) {
    const read = readList(list);
    for (const id of read.ids) listed.add(id);
    const sold = read.purchases.flatMap((purchase) => {
      const store = scanPackStoreSchema.safeParse(purchase.store);
      return store.success ? [{ purchase, store: store.data }] : [];
    });
    const product = scanPackProduct(key);
    if (product === null) {
      if (sold.length > 0 || !read.whole) unknownProducts.push(key);
      continue;
    }
    if (!read.whole) whole = false;
    for (const { purchase, store } of sold) {
      packs.push({
        purchaseRef: purchase.id,
        productId: product.productId,
        store,
        sandbox: purchase.is_sandbox,
        scans: product.scans,
        boughtAt: new Date(purchase.purchase_date),
      });
    }
  }
  return { packs, listed, unknownProducts, whole, answeredAt };
}

/** A pack we hold, as `repo.ts` reads it. */
export interface HeldPack {
  id: string;
  purchaseRef: string;
  /** The RevenueCat record it was read from. */
  recordId: string;
  scans: number;
  takenBack: number;
  /** When RevenueCat answered the read that gave it. */
  answeredAt: Date;
  refunded: { answeredAt: Date } | null;
}

/** A pack another of our people holds, whose purchase the record read now lists. */
export interface PackElsewhere extends HeldPack {
  userId: string;
}

export interface PackDecision {
  /** Packs the record holds that nobody of ours does: each given once (its purchase is unique). */
  give: PackPurchase[];
  /** Packs another of our people holds, that the record has now: what each has unused comes here. */
  move: { from: PackElsewhere; purchase: PackPurchase }[];
  /** Packs of this record whose purchase it no longer lists under any product: refunded. */
  refund: HeldPack[];
  /** Refunded packs the record holds again (a refund the store reversed). */
  restore: HeldPack[];
}

/** `held`: every pack of the person's; `elsewhere`: other people's packs whose purchases the record lists. Only packs read from this same record are ever refunded or restored: a
 *  person's purchases read from another record (they bought signed in somewhere else first) are not that record's to
 *  take back. */
export function decidePacks(input: { held: readonly HeldPack[]; elsewhere: readonly PackElsewhere[]; reading: PackReading; recordId: string }): PackDecision {
  const { held, elsewhere, reading, recordId } = input;
  const inRecord = new Set(reading.packs.map((p) => p.purchaseRef));
  const heldRefs = new Set([...held, ...elsewhere].map((p) => p.purchaseRef));
  const after = (a: Date, b: Date): boolean => a.getTime() > b.getTime();
  // One purchase listed twice in one answer is one purchase (round one's L1).
  const listed = [...new Map(reading.packs.map((p) => [p.purchaseRef, p])).values()];
  return {
    give: listed.filter((p) => !heldRefs.has(p.purchaseRef)),
    // Later than the answer that gave it to them: an older one, from before a purchase came back, never takes it.
    move: elsewhere.flatMap((from) => {
      const purchase = listed.find((p) => p.purchaseRef === from.purchaseRef);
      return purchase !== undefined && after(reading.answeredAt, from.answeredAt) ? [{ from, purchase }] : [];
    }),
    refund: reading.whole ? held.filter((p) => p.recordId === recordId && p.refunded === null && !reading.listed.has(p.purchaseRef) && after(reading.answeredAt, p.answeredAt)) : [],
    restore: held.filter((p) => p.recordId === recordId && p.refunded !== null && inRecord.has(p.purchaseRef) && after(reading.answeredAt, p.refunded.answeredAt)),
  };
}

/** One pack in the order its scans are spent: the oldest we learned of first. */
export interface PackInOrder {
  id: string;
  scans: number;
  takenBack: number;
}

/** How many scans each pack has unused, spending `used` oldest pack first. A refunded pack keeps exactly the scans it
 *  had spent (its scans less what was taken back), so later spending never moves onto it. */
export function unusedByPack(packs: readonly PackInOrder[], used: number): Map<string, number> {
  const unused = new Map<string, number>();
  let toSpend = Math.max(0, used);
  for (const pack of packs) {
    const has = Math.max(0, pack.scans - pack.takenBack);
    const spent = Math.min(has, toSpend);
    toSpend -= spent;
    unused.set(pack.id, has - spent);
  }
  return unused;
}

/** What a person has left: every pack's scans, less what refunds took back, less what was used. Never below nothing. */
export function scansLeft(packs: readonly PackInOrder[], used: number): number {
  const has = packs.reduce((sum, p) => sum + Math.max(0, p.scans - p.takenBack), 0);
  return Math.max(0, has - Math.max(0, used));
}

/** How many extra scans can still be used today: none once `MOST_SCANS_A_DAY` scans have been made today, whatever is left. */
export function usableToday(left: number, scannedToday: number): number {
  return Math.max(0, Math.min(left, MOST_SCANS_A_DAY - scannedToday));
}
