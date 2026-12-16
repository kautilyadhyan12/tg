import { scanPacksViewSchema, subscriptionCheckSchema, type PhotoScansLeft, type ScanPacksView } from "@app/shared";
import type { Session } from "../../session/session";
import type { ProNow } from "../pro/ProState";
import { againWords, trialUsedWords } from "./photo";

// 100 extra photo scans for ₹49 (ROADMAP Stage 5 21i-ii; Kd, rulings/2026-12-09-business-prices-plan.md and
// rulings/2026-12-15-21i-ii.md): what the camera says under its picture, and when it offers them. The server says who may
// buy them (`offered`, a member of a business on India's price list) and how many are left; the phone only shows it.

/** The price as Kd set it in Google Play, said on the camera's button until the store has been asked; after that the
 *  button says the store's own (`PackPriceAnswer`), which is what is charged, as the box does. */
export const PACK_PRICE = "₹49";

/** "Get 100 more photo scans · ₹49", with the store's price once it has been read. */
export const buttonWords = (price: string | null): string => `Get 100 more photo scans · ${price ?? PACK_PRICE}`;

export const PACK_WORDS = {
  title: "100 more photo scans",
  paidOnce: "paid once",
  noExpiry: "They don’t expire",
  notNow: "Not now",
  loading: "Loading the price…",
  /** The store sells this Google account nothing: Google Play's own country is not India, or the product is not set up. */
  none: "Extra scans aren’t sold to this Google Play account.",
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

/** "Used after your 3 daily scans": the person's own number, as the server says it; "Used after your 5 free-trial scans"
 *  for a member of a business on its free trial (4a-i). */
export const afterOwnWords = (ownADay: number | null, trialScans: number | null = null): string =>
  trialScans !== null
    ? `Used after your ${String(trialScans)} free-trial scans`
    : ownADay === null
      ? "Used after your daily scans"
      : `Used after your ${String(ownADay)} daily scans`;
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
/** A limit counted afresh: by the day or the month. A business's free trial is counted once, for the whole trial. */
type Window = "day" | "month";
const windowWords = (window: Window): string => (window === "day" ? "today" : "this month");

/** A member of a business on its free trial (4a-i; Kd, 2026-12-16, rulings/2026-12-16-4a-i.md): the trial's scans, the
 *  business's name and its plan's number a day. Its words never say who pays or what is owed. */
type TrialScans = Extract<PhotoScansLeft, { window: "trial" }>;
const isTrial = (scans: PhotoScansLeft | null): scans is TrialScans => scans?.window === "trial";

/** "You have KWAZO through Iron Temple: 5 photo scans during its free trial, then 7 a day once its plan starts." */
export function trialNote(scans: TrialScans): string {
  const then = scans.afterADay === null ? "" : `, then ${String(scans.afterADay)} a day once its plan starts`;
  return `You have KWAZO through ${scans.gymName}: ${String(scans.limit)} photo scans during its free trial${then}.`;
}

/** "You've used the 5 photo scans in Iron Temple's free trial. Members get 7 a day once its plan starts." */
function trialUsedNote(scans: TrialScans): string {
  const then = scans.afterADay === null ? "" : ` Members get ${String(scans.afterADay)} a day once its plan starts.`;
  return `${trialUsedWords(scans.limit, scans.gymName)}${then}`;
}

/** When the server counts afresh (21i-ii round one, H2): its day and its month are UTC's (`quotas/service.ts` `resetsAt`),
 *  so in India they turn at 5:30 in the morning, never at the phone's own midnight. */
export function scansComeBackAt(window: Window, now: Date): Date {
  return new Date(
    window === "day"
      ? Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1)
      : Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1),
  );
}

/** "later today", "tomorrow" or "on 1 January": when the server counts afresh, said on the phone's own calendar. */
const againAt = (window: Window, now: Date): string => againWords(scansComeBackAt(window, now).toISOString(), now) ?? "soon";

/** "More tomorrow.", "More later today." or "More on 1 January.". */
const moreWords = (window: Window, now: Date): string => `More ${againAt(window, now)}.`;

/** What the camera's foot holds for photos: its line, the sentence under it (a business's free trial, 4a-i), and the one
 *  thing it offers under them. */
export interface ScanFoot {
  line: string | null;
  note: string | null;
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
    return { line: extra !== null && extra.usableToday > 0 ? `${extraScans(extra.left)} left.` : null, note: null, offer: "none" };
  }
  // A business's free trial names whose trial it is, under the line, until its scans and any extra ones are used.
  const note = isTrial(scans) ? (scans.left > 0 ? trialNote(scans) : trialUsedNote(scans)) : null;
  if (scans.left > 0) {
    const own = `${String(scans.left)} of ${String(scans.limit)} photo scans left${isTrial(scans) ? "" : ` ${windowWords(scans.window)}`}`;
    return { line: extra === null ? `${own}.` : `${own} · ${String(extra.left)} extra ${extra.left === 1 ? "scan" : "scans"}.`, note, offer: "none" };
  }
  if (extra !== null && extra.usableToday > 0) return { line: `${extraScans(extra.left)} left.`, note, offer: "none" };
  if (extra !== null) {
    return {
      line: `You’ve reached ${String(extra.mostADay)} scans today, the daily maximum. Your ${String(extra.left)} extra ${extra.left === 1 ? "scan is" : "scans are"} saved for ${savedFor(now)}.`,
      note: null,
      offer: "none",
    };
  }
  const line = isTrial(scans) ? "No photo scans left." : `No photo scans left ${windowWords(scans.window)}. ${moreWords(scans.window, now)}`;
  if (packs?.offered === true && sells) return { line, note, offer: "buy" };
  return { line, note, offer: pro === "free" ? "see_pro" : "none" };
}

/** "tomorrow" or "later today": when the most a day is counted afresh, by the server's UTC day. */
function savedFor(now: Date): string {
  const at = againAt("day", now);
  return at.startsWith("on ") ? at.slice(3) : at;
}

/** Whether a photo, of a meal or a label, can be scanned now: a count not read never stops one. */
export const canScanPhoto = (scans: PhotoScansLeft | null, packs: ScanPacksView | null): boolean =>
  scans?.left !== 0 || (packs?.usableToday ?? 0) > 0;

/** Said under "Photo of the label": what it costs, before it is pressed. */
export function labelCostWords(scans: PhotoScansLeft | null, packs: ScanPacksView | null): string {
  if (scans === null || scans.left === null) return "Uses 1 photo scan.";
  if (scans.left === 0 && packs !== null && packs.usableToday > 0) return `Uses 1 of your ${extraScans(packs.left)}.`;
  if (isTrial(scans)) return `Uses 1 photo scan. ${String(scans.left)} of ${String(scans.limit)} left in ${scans.gymName}’s free trial.`;
  return `Uses 1 photo scan. ${String(scans.left)} of ${String(scans.limit)} left ${windowWords(scans.window)}.`;
}

/** Extra scans paid for that the server has not counted yet: said on the camera, with Check again, for the person who paid
 *  alone. `before` is their count of extra scans before the purchase; `at` is when it was paid (`Date.now()`). */
export interface PackWaiting {
  userId: string;
  kind: "received" | "pending";
  before: number;
  at: number;
}

/** How long the camera keeps saying a PENDING payment is on its way (21i-ii round one, H1): a payment Google never
 *  completes (a UPI or bank payment not finished, or cancelled) must not hold the camera for ever. After it, the camera
 *  offers the scans again, and Google itself refuses a second purchase while the first is still pending
 *  (`PACK_WORDS.finishing`). As long as CLAUDE.md lets a page check while waiting on someone. A payment Google has TAKEN
 *  never lapses (the re-check's L4): offered again, a consumed product can be bought, and paid for, twice. */
export const PACK_WAIT_MS = 15 * 60_000;

/** The waiting payment still said for this person now, or null: a pending one for PACK_WAIT_MS, a taken one until the
 *  server counts it (or the app is closed). */
export function packWaitingFor(waiting: PackWaiting | null, userId: string | null, nowMs: number): PackWaiting | null {
  if (waiting === null || userId === null || waiting.userId !== userId) return null;
  if (waiting.kind === "received") return waiting;
  return nowMs - waiting.at < PACK_WAIT_MS ? waiting : null;
}

/** Asks the server to read the person's purchases at RevenueCat, then reads their extra scans: null where either was not
 *  answered, or anybody but `userId` is signed in by then. */
export async function readPacksAfterPaying(session: Session, userId: string): Promise<ScanPacksView | null> {
  await session.signedIn({ method: "POST", path: "/v1/subscription/check" }, subscriptionCheckSchema);
  const answer = await session.signedIn({ method: "GET", path: "/v1/nutrition/scan-packs" }, scanPacksViewSchema);
  const now = session.state();
  if (now.kind !== "in" || now.user.id !== userId) return null;
  return answer.kind === "ok" ? answer.data : null;
}
