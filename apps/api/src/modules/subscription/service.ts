// A person's subscription as the phone shows it (ROADMAP Stage 5 21e-ii). `ownSubscriptionOf` is pure and
// decides what Settings says: where the plan is managed, whether it renews, and whether a payment failed.
import type { OwnSubscription, SubscriptionView } from "@app/shared";
import type { Sql } from "postgres";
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

export async function subscriptionView(sql: Sql, userId: string): Promise<SubscriptionView> {
  const [own, businesses] = await Promise.all([repo.ownLivePlan(sql, userId), repo.businessesGiving(sql, userId)]);
  return { own: own === null ? null : ownSubscriptionOf(own), businesses };
}
