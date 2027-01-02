// THE PRICE LIST STILL LEAVES MONEY (Kd, 2026-12-09, `rulings/2026-12-09-business-prices-plan.md`: *"make a price list so
// that even in worst case we can profit even in 4x"*; ROADMAP Stage 3 4a-ii). Every business size the seed sells is
// held here to the worst month there is: every member uses every photo scan every day of a 30-day month, each scan
// costing four times what it was measured at, after the payment company's fee and the size's share of the app's fixed
// bills. Whoever lowers a price or raises a member's scans meets this first. Read from the seed's own rows, never a
// copy of them.
//
// An estimate held to a rule, not money handled: nothing here is charged or stored, so the sums are plain numbers.
import { describe, expect, it } from "vitest";
import { LOCAL_PRO_PRICES, STORE_PRICES } from "@app/shared";
import { z } from "zod";
import { RETIRED_PLAN_CODES, consumerRows, orgRows } from "../src/db/seed.js";

/** One photo scan, measured 2026-10-28 on OpenAI's GPT-6 Luna at high detail (`rulings/2026-10-28-33a.md`). */
const SCAN_COST_USD = 0.000176;
/** Kd's margin of safety on the scan's price (2026-12-09). */
const SCAN_COST_TIMES = 4;
const MONTH_DAYS = 30;
/** The app's fixed bills a month on Hetzner, about $31, shared by the launch shape of 20 businesses (RULINGS
 *  2026-09-20; `handoff/2026-12-09-business-prices-plan.md`). */
const FIXED_SHARE_USD = 31 / 20;
/** Rupees a dollar, as the rupee list was priced (2026-12-09). */
const INR_PER_USD = 94.9;

/** What the payment company keeps of one month's price, in the price's own money: Paddle 5 % + 50¢ a payment (spec
 *  Part 5, amended 2026-09-22, Paddle's page that day); Razorpay 2.9 % on a card with 18 % GST on the fee (RULINGS
 *  2026-09-29). A currency with no fee known here fails the guard rather than passing unpriced. */
const FEES: Record<string, { rate: number; fixed: number; perUsd: number }> = {
  USD: { rate: 0.05, fixed: 0.5, perUsd: 1 },
  INR: { rate: 0.029 * 1.18, fixed: 0, perUsd: INR_PER_USD },
};

/** What Google Play and the App Store sell (ROADMAP Stage 5 21l), held to the worst case Kd was shown on 2026-12-25
 *  (`rulings/2026-12-25-india-pro-price-plan.md`), everything at once: every scan used every day, in a month of 31 days
 *  and a year of 366, each at four times what it was measured at; tax inside the price; the store's fee; RevenueCat's 1 %. */
const STORE_FEE = { "Google Play": 0.15, "the App Store": 0.3 } as const;
type StoreName = keyof typeof STORE_FEE;
/** India's GST, inside the price and on the store's fee; the highest sales tax of any country, inside the price. */
const GST = 1.18;
const HIGHEST_TAX = 1.27;
const REVENUECAT = 0.01;

/** What is left in India, in rupees, of a thing sold for `price` rupees that gives `scans` scans. */
const leftInIndia = (price: number, scans: number, store: StoreName): number =>
  price / GST - price * STORE_FEE[store] * GST - scans * SCAN_COST_USD * SCAN_COST_TIMES * INR_PER_USD - price * REVENUECAT;
/** What is left outside India, in dollars, of a thing sold for `price` dollars. */
const leftElsewhere = (price: number, scans: number, store: StoreName): number =>
  (price / HIGHEST_TAX) * (1 - STORE_FEE[store]) - scans * SCAN_COST_USD * SCAN_COST_TIMES - price * REVENUECAT;

const { proMonthly, proYearly, scanPack } = STORE_PRICES;
/** How much of each money a dollar was on 2026-12-31, the day Kd was shown the 17 countries' own prices (open.er-api.com). */
const PER_USD: Record<string, number> = {
  BRL: 5.69, MXN: 19.99, COP: 3417.35, PEN: 3.5, CLP: 1027.24, USD: 1, IDR: 18498.62, PHP: 64.32, VND: 25947.58,
  THB: 33.99, KZT: 452.53, PLN: 4.19, HUF: 343.03, ZAR: 17.95, NGN: 1387.99,
};
const LOCAL = Object.entries(LOCAL_PRO_PRICES).map(([country, price]) => ({ country, ...price }));
/** One of `LOCAL_PRO_PRICES` in dollars; a money with no rate here is no number, and fails every rule below. */
const localInUsd = (hundredths: number, currency: string): number => hundredths / 100 / (PER_USD[currency] ?? Number.NaN);
const STORES = ["Google Play", "the App Store"] as const;

const memberScans = z.object({ meal_scan: z.object({ window: z.literal("day"), limit: z.number().int().positive() }) });
/** KWAZO Pro's scans a day, read from its plan's own row in the seed, as the business sizes' are: more given there is
 *  counted here (21l's round one, T1). */
const proScansADay = (code: string): number => memberScans.parse(consumerRows.find((row) => row.code === code)?.entitlements).meal_scan.limit;
const MONTH_OF_SCANS = proScansADay("pro_us_m") * 31;
const YEAR_OF_SCANS = proScansADay("pro_us_y") * 366;

interface Size {
  code: string;
  currency: string;
  seatCap: number;
  price: number;
  scansADay: number;
  trialDays: number;
}

const sizes: Size[] = orgRows.map((row) => {
  if (row.seatCap === null || row.seatCap === undefined) throw new Error(`${row.code}: a business size with no member limit`);
  return {
    code: row.code,
    currency: row.currency,
    seatCap: row.seatCap,
    price: row.priceMinor / 100,
    scansADay: memberScans.parse(row.memberEntitlements).meal_scan.limit,
    trialDays: row.trialDays ?? 0,
  };
});

/** What is left of one month's price when every member scans every time, every day, at `times` the scan's price. */
function leftInWorstMonth(size: Size, times: number): number {
  const fee = FEES[size.currency];
  if (fee === undefined) throw new Error(`${size.code}: no payment fee known for ${size.currency}`);
  const scans = size.seatCap * size.scansADay * MONTH_DAYS * SCAN_COST_USD * times * fee.perUsd;
  return size.price - (size.price * fee.rate + fee.fixed) - FIXED_SHARE_USD * fee.perUsd - scans;
}

describe("the business price list leaves money in the worst month (Kd, 2026-12-09)", () => {
  it("sells the dollar sizes Kd priced, the two smaller ones included", () => {
    expect(sizes.filter((s) => s.currency === "USD").map((s) => [s.seatCap, s.price])).toEqual([
      [50, 39],
      [100, 59],
      [200, 79],
      [500, 129],
      [1000, 199],
      [1500, 279],
      [2000, 379],
    ]);
  });

  it("sells India's own list as Kd priced it, to 1,000 members, with 3 photo scans a day (Kd, 2026-12-09)", () => {
    expect(sizes.filter((s) => s.currency === "INR").map((s) => [s.seatCap, s.price, s.scansADay])).toEqual([
      [50, 799, 3],
      [100, 1099, 3],
      [200, 1499, 3],
      [500, 3499, 3],
      [1000, 6499, 3],
    ]);
  });

  it.each(sizes)("$code leaves money with every member scanning every day at four times the scan's price", (size) => {
    expect(leftInWorstMonth(size, SCAN_COST_TIMES), `${size.code}, ${String(size.seatCap)} members`).toBeGreaterThan(0);
  });

  it("reproduces what Kd was shown for the dollar list on 2026-12-09, at the price and at four times", () => {
    const shown: Record<string, [number, number]> = {
      org_s50_us_m: [33.15, 27.61],
      org_s100_us_m: [50.3, 39.22],
      org_b1_us_m: [65.61, 43.43],
      org_b2_us_m: [102.02, 46.58],
      org_b3_us_m: [150.04, 39.16],
      org_b4_us_m: [207.56, 41.24],
      org_b5_us_m: [284.08, 62.32],
    };
    const cents = (n: number) => Math.round(n * 100) / 100;
    for (const size of sizes.filter((s) => s.currency === "USD")) {
      expect([cents(leftInWorstMonth(size, 1)), cents(leftInWorstMonth(size, SCAN_COST_TIMES))], size.code).toEqual(shown[size.code]);
    }
  });

  it("reproduces what Kd was shown for India's list on 2026-12-09, at the price and at four times, to within ₹3", () => {
    // Kd's figures, whole rupees, from the planning terminal (`rulings/2026-12-09-business-prices-plan.md`). Its
    // rounding is not on record: the sum here gives ₹2,480.56 for ₹2,480, ₹225.74 for ₹225 and ₹116.65 for ₹114, so
    // each is held within ₹3 of what he read. Every one of them is above nothing, which is the rule.
    const shown: Record<string, [number, number]> = {
      org_s50_in_m: [549, 324],
      org_s100_in_m: [764, 313],
      org_s200_in_m: [1000, 98],
      org_s500_in_m: [2480, 225],
      org_s1000_in_m: [4626, 114],
    };
    const india = sizes.filter((s) => s.currency === "INR");
    expect(india.map((s) => s.code).sort()).toEqual(Object.keys(shown).sort());
    for (const size of india) {
      const [atPrice, atFour] = shown[size.code] ?? [Number.NaN, Number.NaN];
      expect(Math.abs(leftInWorstMonth(size, 1) - atPrice), `${size.code} at the price`).toBeLessThanOrEqual(3);
      expect(Math.abs(leftInWorstMonth(size, SCAN_COST_TIMES) - atFour), `${size.code} at four times`).toBeLessThanOrEqual(3);
    }
  });

  it.each(["USD", "INR"])("in %s every size gives its members the same photo scans a day, which a free trial's members are told before a size is chosen", (currency) => {
    const list = sizes.filter((s) => s.currency === currency);
    expect(new Set(list.map((s) => s.scansADay)).size, currency).toBe(1);
  });

  it.each(["USD", "INR"])("in %s a bigger size always costs more, no two sizes share a limit, and the biggest size offers the free trial (where `trialPlanFor` puts it)", (currency) => {
    const list = sizes.filter((s) => s.currency === currency).sort((a, b) => a.seatCap - b.seatCap);
    expect(list.length).toBeGreaterThan(0);
    for (const [i, size] of list.entries()) {
      const next = list[i + 1];
      if (next === undefined) continue;
      expect(next.seatCap, `${next.code} after ${size.code}`).toBeGreaterThan(size.seatCap);
      expect(next.price, `${next.code} after ${size.code}`).toBeGreaterThan(size.price);
    }
    expect(list.at(-1)?.trialDays).toBeGreaterThan(0);
  });

  it("switches off every size of the 2026-09-23 rupee list, and none it sells (4b-i)", () => {
    // Written from the old list's own codes, never read from the seed: GitHub's fresh database never held those rows, so
    // a test that reads the database cannot see their retirement; the live one holds them switched on until the seed runs.
    const retired = new Set<string>(RETIRED_PLAN_CODES);
    for (const code of ["org_b1_in_m", "org_b2_in_m", "org_b3_in_m", "org_b4_in_m", "org_b5_in_m"]) {
      expect(retired.has(code), `${code} switched off`).toBe(true);
    }
    expect(orgRows.filter((row) => retired.has(row.code)).map((row) => row.code)).toEqual([]);
  });

  it("the stores charge what Kd decided (2026-12-05 and 2026-12-25)", () => {
    expect(proMonthly).toEqual({ usd: 799, inr: 19900 }); // $7.99, ₹199
    expect(proYearly).toEqual({ usd: 6999, inr: 149900 }); // $69.99, ₹1,499
    expect(scanPack).toEqual({ productId: "kwazo_scans_150", scans: 150, usd: 199, inr: 9900 }); // $1.99, ₹99
  });

  it("KWAZO Pro has its own price in the 17 countries Kd said yes to, each as he was shown it (2026-12-31)", () => {
    // Typed from the table he answered, month and year, in the country's own money: never worked out from the list.
    const shown: Record<string, [number, number]> = {
      BRA: [24.9, 189.9], MEX: [119, 899], COL: [19900, 149900], PER: [19.9, 149.9], CHL: [5490, 41990], ARG: [4.99, 37.99],
      IDN: [59000, 449000], PHL: [229, 1790], VNM: [129000, 990000], THA: [179, 1390], KAZ: [2490, 18990], POL: [24.99, 189.99],
      HUN: [2290, 17990], UKR: [4.99, 37.99], ZAF: [89.99, 699.99], NGA: [2900, 22900], KEN: [4.99, 37.99],
    };
    expect(Object.fromEntries(LOCAL.map((p) => [p.country, [p.month / 100, p.year / 100]]))).toEqual(shown);
  });

  it.each(LOCAL)("$country's own price leaves money in the worst case, even if its money loses half its worth, and is lower than the dollar one", ({ currency, month, year }) => {
    for (const store of STORES) {
      expect(leftElsewhere(localInUsd(month, currency) / 2, MONTH_OF_SCANS, store), `a month, ${store}`).toBeGreaterThan(0);
      expect(leftElsewhere(localInUsd(year, currency) / 2, YEAR_OF_SCANS, store), `a year, ${store}`).toBeGreaterThan(0);
    }
    expect(localInUsd(month, currency)).toBeLessThan(proMonthly.usd / 100);
    expect(localInUsd(year, currency)).toBeLessThan(proYearly.usd / 100);
    expect(year, "a year costs less than twelve months").toBeLessThan(month * 12);
  });

  it.each(STORES)("everything sold through %s leaves money in the worst case, in India and everywhere else", (store) => {
    const left: Record<string, number> = {
      "KWAZO Pro in India, a month": leftInIndia(proMonthly.inr / 100, MONTH_OF_SCANS, store),
      "KWAZO Pro in India, a year": leftInIndia(proYearly.inr / 100, YEAR_OF_SCANS, store),
      "KWAZO Pro elsewhere, a month": leftElsewhere(proMonthly.usd / 100, MONTH_OF_SCANS, store),
      "KWAZO Pro elsewhere, a year": leftElsewhere(proYearly.usd / 100, YEAR_OF_SCANS, store),
      "extra scans in India": leftInIndia(scanPack.inr / 100, scanPack.scans, store),
      "extra scans elsewhere": leftElsewhere(scanPack.usd / 100, scanPack.scans, store),
    };
    for (const [what, money] of Object.entries(left)) expect(money, what).toBeGreaterThan(0);
  });

  it("reproduces the figures Kd was shown for the stores on 2026-12-25, the scans' ₹99 in India among them", () => {
    const shown: [string, (store: StoreName) => number, number, [number, number]][] = [
      ["₹199 a month", (s) => leftInIndia(proMonthly.inr / 100, MONTH_OF_SCANS, s), 1, [100.4, 65.1]],
      ["₹1,499 a year", (s) => leftInIndia(proYearly.inr / 100, YEAR_OF_SCANS, s), 0, [623, 358]],
      ["150 scans in India at ₹99", (s) => leftInIndia(scanPack.inr / 100, scanPack.scans, s), 0, [55, 38]],
      ["150 scans in India at $1.99's ₹189, which ₹99 replaced", (s) => leftInIndia(1.99 * INR_PER_USD, scanPack.scans, s), 1, [114.7, 81.3]],
      ["150 scans elsewhere", (s) => leftElsewhere(scanPack.usd / 100, scanPack.scans, s), 2, [1.21, 0.97]],
    ];
    for (const [what, left, places, want] of shown) {
      expect(STORES.map((s) => Number(left(s).toFixed(places))), what).toEqual(want);
    }
  });

  it("is a guard that can fail: ₹60 a month in India, or eleven times the scans for $1.99, leaves nothing", () => {
    expect(leftInIndia(60, MONTH_OF_SCANS, "the App Store")).toBeLessThan(0);
    expect(leftElsewhere(1.99, 1650, "the App Store")).toBeLessThan(0);
    expect(leftElsewhere(localInUsd(80_000, "NGN"), MONTH_OF_SCANS, "the App Store")).toBeLessThan(0); // ₦800 a month in Nigeria
  });

  it("refuses a size it cannot price, rather than passing it", () => {
    expect(() => leftInWorstMonth({ code: "x", currency: "EUR", seatCap: 1, price: 1, scansADay: 1, trialDays: 0 }, 1)).toThrow("no payment fee");
  });
});
