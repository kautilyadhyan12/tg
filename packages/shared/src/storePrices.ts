// What the stores charge for what the app sells (Kd, 2026-12-25, rulings/2026-12-25-india-pro-price-plan.md; ROADMAP
// Stage 5 21l). Google Play and the App Store charge the person, and the app shows the store's own price: these numbers
// are never shown to anybody and nothing is worked out from them for a sale. They are the one written list the stores
// are set up from and read back against (RUNBOOK/google-play.md, RUNBOOK/app-store.md), and what
// `apps/api/test/priceList.unit.test.ts` holds to Kd's worst case: whoever lowers a price meets that test first.
import { SCAN_PACK_ON_SALE } from "./scanPacks.js";

/** Whole numbers of the smallest coin. `usd` is the price in the United States, from which each store sets every other
 *  country's but India's and, for KWAZO Pro, those of `LOCAL_PRO_PRICES`; `inr` is India's own, typed in by hand (Kd,
 *  2026-12-25, the scans' in rulings/2026-12-25-21l.md). */
export const STORE_PRICES = {
  proMonthly: { usd: 799, inr: 19_900 },
  proYearly: { usd: 6_999, inr: 149_900 },
  /** `SCAN_PACK_ON_SALE`'s product. */
  scanPack: { productId: SCAN_PACK_ON_SALE.productId, scans: SCAN_PACK_ON_SALE.scans, usd: 199, inr: 9_900 },
} as const;

/** KWAZO Pro's own prices in 17 more countries (Kd, 2026-12-31, rulings/2026-12-31-app-store-selling.md), where the price
 *  a store works out from the dollar one was about 1.5 times Strava's or more: about Strava's price there, by the
 *  country's three letters as Apple writes them. Every price is in hundredths of its own money, whole numbers, those of a
 *  money with no smaller coin (VND, CLP) too, so that one rule reads them all. Set at the App Store the same day; Google
 *  Play gets the same ones when KWAZO Pro is made there (RUNBOOK/google-play.md). The extra scans have none. */
export const LOCAL_PRO_PRICES = {
  BRA: { currency: "BRL", month: 2_490, year: 18_990 },
  MEX: { currency: "MXN", month: 11_900, year: 89_900 },
  COL: { currency: "COP", month: 1_990_000, year: 14_990_000 },
  PER: { currency: "PEN", month: 1_990, year: 14_990 },
  CHL: { currency: "CLP", month: 549_000, year: 4_199_000 },
  ARG: { currency: "USD", month: 499, year: 3_799 },
  IDN: { currency: "IDR", month: 5_900_000, year: 44_900_000 },
  PHL: { currency: "PHP", month: 22_900, year: 179_000 },
  VNM: { currency: "VND", month: 12_900_000, year: 99_000_000 },
  THA: { currency: "THB", month: 17_900, year: 139_000 },
  KAZ: { currency: "KZT", month: 249_000, year: 1_899_000 },
  POL: { currency: "PLN", month: 2_499, year: 18_999 },
  HUN: { currency: "HUF", month: 229_000, year: 1_799_000 },
  UKR: { currency: "USD", month: 499, year: 3_799 },
  ZAF: { currency: "ZAR", month: 8_999, year: 69_999 },
  NGA: { currency: "NGN", month: 290_000, year: 2_290_000 },
  KEN: { currency: "USD", month: 499, year: 3_799 },
} as const;
