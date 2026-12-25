// What the stores charge for what the app sells (Kd, 2026-12-25, rulings/2026-12-25-india-pro-price-plan.md; ROADMAP
// Stage 5 21l). Google Play and the App Store charge the person, and the app shows the store's own price: these numbers
// are never shown to anybody and nothing is worked out from them for a sale. They are the one written list the stores
// are set up from and read back against (RUNBOOK/google-play.md, RUNBOOK/app-store.md), and what
// `apps/api/test/priceList.unit.test.ts` holds to Kd's worst case: whoever lowers a price meets that test first.
import { SCAN_PACK_ON_SALE } from "./scanPacks.js";

/** Whole numbers of the smallest coin. `usd` is the price in the United States, from which each store sets every other
 *  country's; `inr` is India's own, typed in by hand, null where India's is the store's own conversion too. */
export const STORE_PRICES = {
  proMonthly: { usd: 799, inr: 19_900 },
  proYearly: { usd: 6_999, inr: 149_900 },
  /** `SCAN_PACK_ON_SALE`'s product: $1.99 the whole world over, each store saying it in its country's money. */
  scanPack: { productId: SCAN_PACK_ON_SALE.productId, scans: SCAN_PACK_ON_SALE.scans, usd: 199, inr: null },
} as const;
