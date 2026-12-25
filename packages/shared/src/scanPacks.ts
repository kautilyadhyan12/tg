// Extra photo scans: 150 for $1.99, ₹99 in India, paid once through the store (ROADMAP Stage 5 21i and 21l; Kd,
// 2026-12-25, rulings/2026-12-25-india-pro-price-plan.md and rulings/2026-12-25-21l.md). Sold to a member of a paying business: a person on KWAZO
// Pro already has the most scans a day, and a person with neither is offered KWAZO Pro. The extra scans are used after
// the day's own, are kept until they are used, and nobody scans more than `MOST_SCANS_A_DAY` photos in a day.
// RevenueCat reads the store for us, as for KWAZO Pro (`storePlans.ts`); the server asks RevenueCat for the person's
// purchases and never acts on a message's words.
import { z } from "zod";

/** Every one-time product that gives extra scans, the same id in Google Play and the App Store, with how many it
 *  gives. A product is NEVER taken off this list: a purchase of one that is not here gives its buyer nothing. The first
 *  is the one on sale; `kwazo_scans_100` was never on sale in either store and never will be. */
export const SCAN_PACK_PRODUCTS = [
  { productId: "kwazo_scans_150", scans: 150 },
  { productId: "kwazo_scans_100", scans: 100 },
] as const;

/** What the camera offers now. The phone is told it by the server and holds neither the id nor the number. */
export const SCAN_PACK_ON_SALE = SCAN_PACK_PRODUCTS[0];

/** Nobody scans more than this many photos in a day, the day's own scans and the extra ones together: the most
 *  KWAZO Pro gives (Kd, 2026-12-09). */
export const MOST_SCANS_A_DAY = 15;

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
export type RevenueCatOneTimePurchase = z.infer<typeof revenueCatOneTimePurchaseSchema>;

/** The `non_subscriptions` object, keyed by product. Read apart from the rest of the record (`storePlans.ts` keeps it
 *  as unknown), and purchase by purchase: one in a shape this does not know gives no scans, lets none be taken back on
 *  that answer, and never stops KWAZO Pro, or any other purchase, being read. */
export const revenueCatOneTimePurchasesSchema = z.record(z.string().max(200), z.unknown());
/** The product a key of `non_subscriptions` is: its id, alone or with one of Google Play's purchase options after a
 *  colon, as its subscriptions carry a base plan (21e-v); null for one that gives no scans we know of. */
export const scanPackProduct = (key: string): (typeof SCAN_PACK_PRODUCTS)[number] | null =>
  SCAN_PACK_PRODUCTS.find(({ productId }) => key === productId || key.startsWith(`${productId}:`)) ?? null;
/** One product's list, each purchase in it read apart. */
export const revenueCatPurchaseListSchema = z.array(z.unknown()).max(10_000);
/** Any purchase, of a product we do not know too: its id alone, by which a pack already held is known to be there still. */
export const revenueCatPurchaseIdSchema = z.object({ id: z.string().min(1) }).loose();

/** `GET /v1/nutrition/scan-packs`: the signed-in person's extra scans. Not strict: from 21i-iii the phone holding it is
 *  in people's hands, and a field added later must not hide the scans they paid for on a phone not yet updated. */
export const scanPacksViewSchema = z
  .object({
    /** The person may be offered a pack: a member of a paying business, in any country, with fewer than `mostADay`
     *  scans a day of their own. */
    offered: z.boolean(),
    /** What is on sale: the store's product to ask for, and how many scans it gives. Its price is the store's to say. */
    onSale: z.object({ productId: z.string().min(1).max(200), scans: z.number().int().positive() }),
    /** Extra scans bought and not yet used. */
    left: z.number().int().nonnegative(),
    /** How many of them can still be used today: none once `mostADay` scans have been made today. */
    usableToday: z.number().int().nonnegative(),
    mostADay: z.number().int().positive(),
  });
export type ScanPacksView = z.infer<typeof scanPacksViewSchema>;
