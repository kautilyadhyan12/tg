import type { PhotoScansLeft, ScanPacksView } from "@app/shared";
import type { ProNow } from "../pro/ProState";
import { MONTH_NAMES } from "./day";

// 100 extra photo scans for ₹49 (ROADMAP Stage 5 21i-ii; Kd, rulings/2026-12-09-business-prices-plan.md and
// rulings/2026-12-15-21i-ii.md): what the camera says under its picture, and when it offers them. The server says who may
// buy them (`offered`, a member of a business on India's price list) and how many are left; the phone only shows it.

/** The price as Kd set it in Google Play, said on the camera's button before the store is asked; the box shows the
 *  store's own (`PackPriceAnswer`), which is what is charged. */
export const PACK_PRICE = "₹49";

export const PACK_WORDS = {
  button: `Get 100 more photo scans · ${PACK_PRICE}`,
  title: "100 more photo scans",
  paidOnce: "paid once",
  noExpiry: "They don’t expire",
  notNow: "Not now",
  loading: "Loading the price…",
  none: "Extra scans can’t be bought on this phone.",
  offline: "You’re offline. Connect and try again.",
  priceFailed: "Couldn’t load the price. Try again.",
  tryAgain: "Try again",
  buyFailed: "The purchase didn’t go through. Try again.",
  notAllowed: "Purchases aren’t allowed on this phone.",
  addedTitle: "Scans added",
  scanMeal: "Scan a meal",
  receivedTitle: "Payment received",
  receivedText: "Google Play has your payment. Your scans can take a minute to show here.",
  pendingTitle: "Payment pending",
  pendingText: "Your scans are added once Google Play has your payment.",
  /** Google holds a purchase of the scans that is not finished yet: a second one is not sold until it is. */
  finishing: "Google Play is still finishing your last purchase. Check again in a minute.",
  notYet: "Not there yet. Check again in a minute.",
  checkAgain: "Check again",
  testTitle: "Test purchase",
  testText: "This was RevenueCat's Test Store, which sells for nothing. No scans are added for it.",
} as const;

/** "Used after your 3 daily scans": the person's own number, as the server says it. */
export const afterOwnWords = (ownADay: number | null): string => (ownADay === null ? "Used after your daily scans" : `Used after your ${String(ownADay)} daily scans`);
export const mostADayWords = (most: number): string => `Up to ${String(most)} scans a day in total`;
export const buyWords = (price: string): string => `Buy for ${price}`;
export const addedWords = (left: number): string => `You now have ${extraScans(left)}.`;
/** "Paid through Google Play.": the store this copy sells through, by its own name (a laptop's copy, the Test Store). */
export const throughWords = (storeName: string): string => `Paid through ${storeName}.`;

/** "₹49.00" as "₹49": a price of whole rupees is said without its paise, as the camera's button says it. */
export function wholePrice(priceText: string): string {
  return /\d[.,]00$/.test(priceText) ? priceText.slice(0, -3) : priceText;
}

const extraScans = (n: number): string => `${String(n)} extra photo ${n === 1 ? "scan" : "scans"}`;
const windowWords = (window: PhotoScansLeft["window"]): string => (window === "day" ? "today" : "this month");

/** When more scans come, by the phone's own calendar: tomorrow, or the first of next month. */
function moreWords(window: PhotoScansLeft["window"], now: Date): string {
  if (window === "day") return "More tomorrow.";
  return `More on 1 ${MONTH_NAMES[(now.getMonth() + 1) % 12] ?? ""}.`;
}

/** What the camera's foot holds for photos: its line, and the one thing it offers under it. */
export interface ScanFoot {
  line: string | null;
  offer: "none" | "buy" | "see_pro";
}

/** The camera's line and offer, from the day's own scans (`GET /v1/nutrition/photo-scans`), the extra ones
 *  (`GET /v1/nutrition/scan-packs`, null from a server before 21i or not read), whether the person pays for KWAZO Pro or
 *  gets it through a business, and whether this phone sells anything.
 *
 *  - Extra scans are named only while they can be used: never for a person Kd set the scans of himself (the server's
 *    `usableToday` 0 and no offer), whose own number holds.
 *  - The pack is offered once the day's own scans and the extra ones are both used, never while extra ones are left.
 *  - KWAZO Pro is offered to a person on the free plan alone; a member of a business is never sent to it (rulings
 *    2026-12-13). */
export function scanFoot(scans: PhotoScansLeft | null, packs: ScanPacksView | null, pro: ProNow, sells: boolean, now: Date): ScanFoot {
  const extra = packs !== null && packs.left > 0 && (packs.usableToday > 0 || packs.offered) ? packs : null;
  if (scans === null || scans.left === null) {
    return { line: extra !== null && extra.usableToday > 0 ? `${extraScans(extra.left)} left.` : null, offer: "none" };
  }
  if (scans.left > 0) {
    const own = `${String(scans.left)} of ${String(scans.limit)} photo scans left ${windowWords(scans.window)}`;
    return { line: extra === null ? `${own}.` : `${own} · ${String(extra.left)} extra ${extra.left === 1 ? "scan" : "scans"}.`, offer: "none" };
  }
  if (extra !== null && extra.usableToday > 0) return { line: `${extraScans(extra.left)} left.`, offer: "none" };
  if (extra !== null) {
    return {
      line: `You’ve reached ${String(extra.mostADay)} scans today, the daily maximum. Your ${String(extra.left)} extra ${extra.left === 1 ? "scan is" : "scans are"} saved for tomorrow.`,
      offer: "none",
    };
  }
  const line = `No photo scans left ${windowWords(scans.window)}. ${moreWords(scans.window, now)}`;
  if (packs?.offered === true && sells) return { line, offer: "buy" };
  return { line, offer: pro === "free" ? "see_pro" : "none" };
}

/** Whether a photo, of a meal or a label, can be scanned now: a count not read never stops one. */
export const canScanPhoto = (scans: PhotoScansLeft | null, packs: ScanPacksView | null): boolean =>
  scans?.left !== 0 || (packs?.usableToday ?? 0) > 0;

/** Said under "Photo of the label": what it costs, before it is pressed. */
export function labelCostWords(scans: PhotoScansLeft | null, packs: ScanPacksView | null): string {
  if (scans === null || scans.left === null) return "Uses 1 photo scan.";
  if (scans.left === 0 && packs !== null && packs.usableToday > 0) return `Uses 1 of your ${extraScans(packs.left)}.`;
  return `Uses 1 photo scan. ${String(scans.left)} of ${String(scans.limit)} left ${windowWords(scans.window)}.`;
}
