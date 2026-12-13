// The words of KWAZO Pro on the phone (ROADMAP Stage 5 21e-ii; rulings/2026-12-13-21e-ii.md): the page, Settings'
// Subscription part and the Delete account box. Pure; `test/proWords.test.ts` reads every case.
import type { SubscriptionView } from "@app/shared";
import type { IconName } from "../look/Icon";
import type { Interval, StorePrice } from "./port";

export const PRO = "KWAZO Pro";

/** What KWAZO Pro gives, in Kd's own words and order (2026-12-13): each line's first words bold and the rest under them
 *  (Kd, at his click-through: "looking like article words and words all over"). `words` is the whole line, read aloud. */
export const PRO_GIVES: readonly { icon: IconName; lead: string; rest: string | null; words: string }[] = [
  { icon: "dumbbell", lead: "AI-powered exercise form analysis", rest: "for every workout", words: "AI-powered exercise form analysis for every workout" },
  { icon: "footprints", lead: "Personalized running plans", rest: "pace analysis, and race predictions", words: "Personalized running plans, pace analysis, and race predictions" },
  { icon: "camera", lead: "Up to 15 meal photo scans", rest: "per day", words: "Up to 15 meal photo scans per day" },
  { icon: "utensils", lead: "Personalized meal plans", rest: "and meal recommendations", words: "Personalized meal plans and meal recommendations" },
  { icon: "target", lead: "Personalized daily goals", rest: "and comprehensive nutrient tracking", words: "Personalized daily goals and comprehensive nutrient tracking" },
  { icon: "folder", lead: "Save up to 50 workouts", rest: null, words: "Save up to 50 workouts" },
  { icon: "calendar", lead: "Comprehensive workout history", rest: null, words: "Comprehensive workout history" },
];

/** Where a store plan is managed, by its store's own address. */
export const MANAGE_URL = {
  google_play: "https://play.google.com/store/account/subscriptions?sku=kwazo_pro&package=com.kwazo.app",
  app_store: "https://apps.apple.com/account/subscriptions",
} as const;
const STORE_NAME = { google_play: "Google Play", app_store: "the App Store" } as const;

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "13 Dec 2027", on the phone's own calendar; null for a date that does not read. */
export function dayText(iso: string): string | null {
  const at = new Date(iso);
  const month = MONTHS[at.getMonth()];
  if (Number.isNaN(at.getTime()) || month === undefined) return null;
  return `${String(at.getDate())} ${month} ${String(at.getFullYear())}`;
}

/** How much less a year costs than twelve months, in whole percent, rounded down so it is never more than true;
 *  null when the store's prices give no saving. */
export function savingPercent(monthly: number, yearly: number): number | null {
  if (!(monthly > 0) || !(yearly > 0)) return null;
  const saved = Math.floor((1 - yearly / (monthly * 12)) * 100);
  return saved >= 1 ? saved : null;
}

export const intervalWord = (interval: Interval): string => (interval === "year" ? "Yearly" : "Monthly");

/** "KWAZO Pro · Yearly"; a gift is neither monthly nor yearly, so it is "KWAZO Pro" alone. */
export const planWords = (own: NonNullable<SubscriptionView["own"]>): string => (own.from === "gift" ? PRO : `${PRO} · ${intervalWord(own.interval)}`);

/** The line under "You have KWAZO Pro": "Yearly. Renews on 13 Dec 2027."; a gift, "Ends on 13 Dec 2027." */
export function haveLine(own: NonNullable<SubscriptionView["own"]>): string {
  const day = own.periodEnd === null ? null : dayText(own.periodEnd);
  const when = day === null ? null : `${own.renews ? "Renews" : "Ends"} on ${day}.`;
  if (own.from === "gift") return when ?? "";
  return when === null ? `${intervalWord(own.interval)}.` : `${intervalWord(own.interval)}. ${when}`;
}

export function continueLabel(price: StorePrice): string {
  return `Continue · ${price.priceText} ${price.interval === "year" ? "a year" : "a month"}`;
}

/** Under the two prices: how it renews and where it is cancelled. */
export const renewsLine = (storeName: string): string => `Renews by itself until you cancel it in ${storeName}.`;

/** A list of names: "Iron Temple", "Iron Temple and FitHub", "Iron Temple and 2 more". */
export function namesLine(names: readonly string[]): string {
  const [first, second] = names;
  if (first === undefined) return "";
  if (second === undefined) return first;
  return names.length === 2 ? `${first} and ${second}` : `${first} and ${String(names.length - 1)} more`;
}

export type ManageAction = { label: string; url: string };

export interface SubscriptionLines {
  /** The Plan row's value. */
  plan: string;
  /** The date row, when there is one: renews or ends. */
  date: { label: "Renews" | "Ends"; value: string } | null;
  /** A red line: the store could not take a payment. */
  problem: string | null;
  /** A plain line under the rows. */
  note: string | null;
  /** The part's one button: to the KWAZO Pro page, or to the store that manages the plan. */
  action: { kind: "see_pro" } | ({ kind: "manage" } & ManageAction) | null;
}

/** Settings' Subscription part. A person who pays for themselves is told about their own plan; a member of a business
 *  without one, only that the business includes the app, never set against KWAZO Pro (Kd, 2026-12-13). */
export function subscriptionLines(view: SubscriptionView): SubscriptionLines {
  const own = view.own;
  if (own === null) {
    if (view.businesses.length > 0) {
      return { plan: `Included with ${namesLine(view.businesses.map((b) => b.name))}`, date: null, problem: null, note: null, action: null };
    }
    return { plan: "Free", date: null, problem: null, note: null, action: { kind: "see_pro" } };
  }
  const day = own.periodEnd === null ? null : dayText(own.periodEnd);
  const date = day === null ? null : { label: own.renews ? ("Renews" as const) : ("Ends" as const), value: day };
  const plan = planWords(own);
  if (own.from === "gift") return { plan, date, problem: null, note: null, action: null };
  if (own.from === "elsewhere") return { plan, date, problem: null, note: "Managed where you bought it.", action: null };
  const store = STORE_NAME[own.from];
  const url = MANAGE_URL[own.from];
  if (own.status === "past_due") {
    return {
      plan,
      date: null,
      problem: `${capital(store)} couldn’t take your last payment. Update it to keep ${PRO}.`,
      note: null,
      action: { kind: "manage", label: `Fix in ${store}`, url },
    };
  }
  return { plan, date, problem: null, note: null, action: { kind: "manage", label: `Manage in ${store}`, url } };
}

const capital = (words: string): string => words.charAt(0).toUpperCase() + words.slice(1);

/** In the Delete account box: a plan the store will keep charging for, unless it is cancelled there. Null otherwise
 *  (no plan of their own, a gift, a plan already cancelled, or one bought elsewhere). */
export function deleteWarning(view: SubscriptionView | null): ({ words: string } & ManageAction) | null {
  const own = view?.own ?? null;
  if (own === null || (own.from !== "google_play" && own.from !== "app_store") || !own.renews) return null;
  const store = STORE_NAME[own.from];
  return {
    words: `Deleting your account doesn’t cancel ${PRO}. ${capital(store)} keeps charging you until you cancel it there.`,
    label: `Cancel in ${store}`,
    url: MANAGE_URL[own.from],
  };
}

/** In the Delete account box while the person's plan is not read (still on its way, or the read failed): said to everybody,
 *  since it may be true (round one's H1), with the way to this phone's store. */
export function deleteWarningUnread(os: string): { words: string } & ManageAction {
  const from = os === "ios" ? "app_store" : "google_play";
  const store = STORE_NAME[from];
  return {
    words: `If you pay for ${PRO} in ${store}, deleting your account doesn’t cancel it. Cancel it in ${store} first.`,
    label: `Open ${store}`,
    url: MANAGE_URL[from],
  };
}
