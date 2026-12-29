// A person's subscription as the phone shows it (ROADMAP Stage 5 21e-ii). `ownSubscriptionOf` is pure and
// decides what Settings says: where the plan is managed, whether it renews, and whether a payment failed.
import type { OwnSubscription, SubscriptionView } from "@app/shared";
import type { Sql } from "postgres";
import { giftUntil } from "../proGifts/repo.js";
import * as repo from "./repo.js";

/** Where a plan is managed, by who sold it: a store plan by its store (null: written before the store was kept,
 *  when Google Play was the only one); Kd's gift nowhere; any other provider outside the app. */
function fromOf(row: repo.OwnPlanRow): OwnSubscription["from"] {
  if (row.provider !== "revenuecat") return "elsewhere";
  if (row.store === "promotional") return "gift";
  if (row.store === "app_store") return "app_store";
  return "google_play";
}

/** Pure; exported for its table test. Null for a row this app cannot describe (an interval it does not sell). */
export function ownSubscriptionOf(row: repo.OwnPlanRow): OwnSubscription | null {
  if (row.interval !== "month" && row.interval !== "year") return null;
  const from = fromOf(row);
  return {
    interval: row.interval,
    from,
    status: row.status === "past_due" ? "past_due" : "active",
    // A gift ends at its date; anything else renews unless it was cancelled.
    renews: from !== "gift" && !row.cancelAtPeriodEnd,
    periodEnd: row.periodEnd === null ? null : row.periodEnd.toISOString(),
  };
}

/** What the person is told of their own KWAZO Pro when Kd has given them some free (14c, until `giftEnds`): a plan they
 *  bought that still renews, is waiting for a payment, or runs at least as long is theirs to manage and is shown; otherwise
 *  the gift, whose end is when they stop having it. Phones since 21e-ii draw a gift as "KWAZO Pro" and the day it ends, with
 *  no price period, no store and nothing to manage, so `interval` is not read. Pure; exported for its table test. */
export function shownOwn(own: OwnSubscription | null, giftEnds: Date | null): OwnSubscription | null {
  if (giftEnds === null) return own;
  if (own !== null && (own.renews || own.status === "past_due" || own.periodEnd === null || new Date(own.periodEnd) >= giftEnds)) return own;
  return { interval: "month", from: "gift", status: "active", renews: false, periodEnd: giftEnds.toISOString() };
}

export async function subscriptionView(sql: Sql, userId: string): Promise<SubscriptionView> {
  const [own, giftEnds, businesses] = await Promise.all([repo.ownLivePlan(sql, userId), giftUntil(sql, userId), repo.businessesGiving(sql, userId)]);
  return { own: shownOwn(own === null ? null : ownSubscriptionOf(own), giftEnds), businesses };
}
