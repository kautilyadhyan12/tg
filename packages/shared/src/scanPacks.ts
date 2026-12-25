// Extra photo scans: 100 for ₹49, paid once through the store (ROADMAP Stage 5 21i; Kd, 2026-12-09,
// rulings/2026-12-09-business-prices-plan.md, and 2026-12-15, rulings/2026-12-15-21i-i.md). Sold to a member of
// a business on India's price list alone: a person on KWAZO Pro already has the most scans a day, and a person
// with neither is offered KWAZO Pro. The extra scans are used after the day's own, are kept until they are used,
// and nobody scans more than `mostADay` photos in a day. RevenueCat reads the store for us, as for KWAZO Pro
// (`storePlans.ts`); the server asks RevenueCat for the person's purchases and never acts on a message's words.
import { z } from "zod";

export const SCAN_PACK = {
  /** The one-time product in Google Play (and later the App Store, 41l). */
  productId: "kwazo_scans_100",
  scans: 100,
  /** Nobody scans more than this many photos in a day, the day's own scans and the extra ones together: the
   *  most KWAZO Pro gives (Kd, 2026-12-09). */
  mostADay: 15,
} as const;

/** The stores whose one-time purchases give extra scans. RevenueCat's Test Store, which any copy of the app
 *  holding its key buys from for nothing, gives none; nor does a gift from RevenueCat's dashboard, which is an
 *  entitlement and never a purchase of scans. */
export const SCAN_PACK_STORES = ["play_store", "app_store"] as const;
export type ScanPackStore = (typeof SCAN_PACK_STORES)[number];
export const scanPackStoreSchema = z.enum(SCAN_PACK_STORES);

const date = z.iso.datetime({ offset: true });

/** One purchase in a RevenueCat record's `non_subscriptions` (revenuecat.com/docs/api-v1/customer-info-model,
 *  read 2026-12-15): `{ id, is_sandbox, purchase_date, store }`, keyed by the product. `id` is RevenueCat's own
 *  for the purchase. That a refunded one is taken out of the list is UNVERIFIED (its documents do not say), proved by
 *  21i-iii on release day, before any tester can buy. */
export const revenueCatOneTimePurchaseSchema = z
  .object({
    id: z.string().min(1).max(200),
    is_sandbox: z.boolean(),
    purchase_date: date,
    store: z.string().min(1).max(40),
  })
  .loose();

/** The `non_subscriptions` object, keyed by product. Read apart from the rest of the record (`storePlans.ts` keeps it
 *  as unknown), and only our own product's list is read whole: a shape this does not know gives no scans and takes
 *  none back, and never stops KWAZO Pro, or another product's, being read. */
export const revenueCatOneTimePurchasesSchema = z.record(z.string().max(200), z.unknown());
/** Whether a key of `non_subscriptions` is the extra scans': the product's id, alone or with one of Google Play's
 *  purchase options after a colon, as its subscriptions carry a base plan (21e-v). */
export const isScanPackProduct = (key: string): boolean => key === SCAN_PACK.productId || key.startsWith(`${SCAN_PACK.productId}:`);
export const revenueCatPackPurchasesSchema = z.array(revenueCatOneTimePurchaseSchema).max(10_000);

/** `GET /v1/nutrition/scan-packs`: the signed-in person's extra scans. */
export const scanPacksViewSchema = z
  .object({
    /** The person may be offered a pack: a member of a business on India's price list with fewer than
     *  `mostADay` scans a day of their own. */
    offered: z.boolean(),
    /** Extra scans bought and not yet used. */
    left: z.number().int().nonnegative(),
    /** How many of them can still be used today: none once `mostADay` scans have been made today. */
    usableToday: z.number().int().nonnegative(),
    mostADay: z.number().int().positive(),
  })
  .strict();
export type ScanPacksView = z.infer<typeof scanPacksViewSchema>;
