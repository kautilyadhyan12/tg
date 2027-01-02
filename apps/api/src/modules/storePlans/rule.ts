// THE ONE RULE for a person's own plan bought through a store (ROADMAP Stage 5 21e-i; spec Part 5
// §4.3: "we mirror state and never compute money for IAP"). Pure: given RevenueCat's answer about a
// person, and what our row says, it decides what to write. It never reads a webhook's payload, and
// it has no clock of its own: whether a plan has ended is judged at the moment RevenueCat answered.
//
// What a person gets (the plan told to Kd, 2026-12-11): paid until the date the store says; a
// cancel keeps the plan to that date; while the store retries a failed payment (Google's grace) the
// plan stays on, marked past_due; when the store gives up, or refunds, the plan ends. Every date is
// the store's, through RevenueCat: our own 2-day grace for a business's plan never touches these.
import {
  COUNTED_STORES,
  countedStoreSchema,
  type CountedStore,
  STORE_ENTITLEMENT,
  storePlanCode,
  type RevenueCatCustomer,
  type StorePlanCode,
} from "@app/shared";

export type { StorePlanCode };
export type StoreStatus = "active" | "past_due" | "expired";

export interface StorePlan {
  /** Null for a product this server does not sell: a plan we already hold then follows the store's
   *  dates and keeps its own plan, and no plan is granted anew from it. */
  planCode: StorePlanCode | null;
  /** The product, when it is not one this server sells (logged as an error: Kd must look). */
  unknownProduct: string | null;
  status: StoreStatus;
  /** The end of what is paid for, or of the store's grace while it retries a payment. */
  periodEnd: Date;
  cancelAtPeriodEnd: boolean;
  /** A store tester's purchase (Google's test cards): it grants the plan, and takes no money. */
  sandbox: boolean;
  store: string | null;
  /** When RevenueCat answered: an older answer never overwrites a newer one. */
  answeredAt: Date;
}

export type Reading =
  | { kind: "plan"; plan: StorePlan }
  /** RevenueCat holds no plan for the person, now or ever. */
  | { kind: "none"; answeredAt: Date }
  /** The record RevenueCat answered with belongs to another of our people (`ownerOf`): the person asked
   *  about holds nothing of it; one purchase is one person's. Made by the caller, never by `readStorePlan`. */
  | { kind: "another"; owner: string; answeredAt: Date }
  /** A plan with no end: neither store sells one, and it changes nothing. */
  | { kind: "unknown"; why: "no_end"; productId: string; answeredAt: Date };

const later = (a: Date, b: Date | null): Date => (b !== null && b.getTime() > a.getTime() ? b : a);
const at = (iso: string | null | undefined): Date | null => (iso === null || iso === undefined ? null : new Date(iso));

/** Which of our people a RevenueCat record belongs to (21e-i round one's H1 and its re-check's H5, both
 *  run on Kd's project). RevenueCat answers an id it holds as an alias with the record of the customer it
 *  was first known as, `original_app_user_id`; that first id is a person's store id when the person was signed in
 *  from the start, or RevenueCat's own anonymous id when the phone used RevenueCat before sign-in. So:
 *  a record first known by one of our people is that person's; any other record is the first of our people
 *  it was read for (`claimedBy`, kept on the row as `provider_ref`, unique), or the person asking when
 *  nobody has it yet. One purchase is one person's. */
export function ownerOf(input: {
  askedFor: string;
  /** The person whose store id the record was first known by, when it is one of ours. */
  firstKnownAs: string | null;
  claimedBy: string | null;
  /** The person asked about may claim a record nobody holds: the buyer a purchase's message names, or anybody
   *  once the wait for the buyer is over (the re-check's L6: two of ours in one anonymous record). */
  mayClaim: boolean;
}): string | null {
  if (input.firstKnownAs !== null) return input.firstKnownAs;
  if (input.claimedBy !== null) return input.claimedBy;
  // Null: nobody holds it yet, and this person waits for its buyer to claim it.
  return input.mayClaim ? input.askedFor : null;
}

/** When RevenueCat answered, whatever the reading. */
export const answeredAtOf = (reading: Reading): Date => (reading.kind === "plan" ? reading.plan.answeredAt : reading.answeredAt);

const COUNTED = new Set<string>(COUNTED_STORES);

/** The store, when it is one whose purchases count. */
export const countedStoreOf = (store: string | null): CountedStore | null => countedStoreSchema.safeParse(store).data ?? null;

/** What RevenueCat's record says its owner has (`ownerOf` says who that is). Only a purchase from a
 *  store that counts gives anything (21e-ii): when the entitlement's product was bought from another
 *  (RevenueCat's Test Store, which any copy of the app holding its key buys from for nothing), the
 *  plan is read from the person's counted purchases alone, and none means no plan. */
export function readStorePlan(customer: RevenueCatCustomer): Reading {
  const answeredAt = new Date(customer.request_date_ms);
  const entitlement = customer.subscriber.entitlements[STORE_ENTITLEMENT];
  if (entitlement === undefined) return { kind: "none", answeredAt };
  const subscription = customer.subscriber.subscriptions[entitlement.product_identifier];
  // A product missing from the record's purchases (a one-time purchase, a shape this rule does not know) is read the
  // same way: only what a counted store sold, so an unknown shape gives nothing (round one's L1).
  if (subscription === undefined || !COUNTED.has(subscription.store)) return readCountedOnly(customer, answeredAt);
  return readPlan({
    productId: entitlement.product_identifier,
    basePlan: entitlement.product_plan_identifier ?? subscription.product_plan_identifier,
    expiresDate: entitlement.expires_date,
    graceDate: entitlement.grace_period_expires_date ?? subscription.grace_period_expires_date,
    subscription,
    answeredAt,
  });
}

/** The latest-ending purchase of ours bought from a store that counts, read as the entitlement would be. */
function readCountedOnly(customer: RevenueCatCustomer, answeredAt: Date): Reading {
  let best: { productId: string; end: number } | null = null;
  for (const [productId, subscription] of Object.entries(customer.subscriber.subscriptions)) {
    if (!COUNTED.has(subscription.store)) continue;
    if (storePlanCode(subscription.store, productId, subscription.product_plan_identifier) === null) continue;
    const expires = at(subscription.expires_date);
    if (expires === null) continue;
    const end = later(expires, at(subscription.grace_period_expires_date)).getTime();
    if (best === null || end > best.end) best = { productId, end };
  }
  if (best === null) return { kind: "none", answeredAt };
  const subscription = customer.subscriber.subscriptions[best.productId];
  return readPlan({
    productId: best.productId,
    basePlan: subscription?.product_plan_identifier,
    expiresDate: subscription?.expires_date ?? null,
    graceDate: subscription?.grace_period_expires_date,
    subscription,
    answeredAt,
  });
}

function readPlan(input: {
  productId: string;
  /** Google Play's base plan, sent apart from the product (`storePlanCode`). */
  basePlan: string | null | undefined;
  expiresDate: string | null;
  graceDate: string | null | undefined;
  subscription: RevenueCatCustomer["subscriber"]["subscriptions"][string] | undefined;
  answeredAt: Date;
}): Reading {
  const { productId, subscription, answeredAt } = input;
  // By the name its own store sells it under (41l): Google's name said to be sold by the App Store is no product of ours.
  const planCode = storePlanCode(subscription?.store, productId, input.basePlan);
  const expires = at(input.expiresDate);
  if (expires === null) return { kind: "unknown", why: "no_end", productId, answeredAt };
  const grace = at(input.graceDate);
  const periodEnd = later(expires, grace);
  const refunded = at(subscription?.refunded_at) !== null;
  const ended = refunded || answeredAt.getTime() >= periodEnd.getTime();
  const billingIssue = at(subscription?.billing_issues_detected_at) !== null;
  const status: StoreStatus = ended ? "expired" : billingIssue ? "past_due" : "active";
  return {
    kind: "plan",
    plan: {
      planCode,
      unknownProduct: planCode === null ? (input.basePlan === null || input.basePlan === undefined ? productId : `${productId}:${input.basePlan}`) : null,
      status,
      periodEnd,
      cancelAtPeriodEnd: status !== "expired" && at(subscription?.unsubscribe_detected_at) !== null,
      sandbox: subscription?.is_sandbox ?? false,
      store: subscription?.store ?? null,
      answeredAt,
    },
  };
}

/** Our row for the person's store plan, as `repo.ts` reads it. */
export interface StoreRow {
  status: "trialing" | "active" | "past_due" | "canceled" | "expired";
  planCode: string;
  periodEnd: Date | null;
  cancelAtPeriodEnd: boolean;
  /** A store's test purchase, which takes no money. */
  sandbox: boolean;
  answeredAt: Date | null;
}

export type StoreEvent =
  | "activated"
  | "reactivated"
  | "renewed"
  | "payment_failed"
  | "recovered"
  | "plan_changed"
  | "cancel_scheduled"
  | "cancel_withdrawn"
  | "ended"
  | "updated";

export interface StoreTarget {
  status: StoreStatus;
  planCode: StorePlanCode | null;
  periodEnd: Date | null;
  cancelAtPeriodEnd: boolean;
  answeredAt: Date;
  /** The store that sold it, when it is one that counts; null keeps the row's. */
  store: CountedStore | null;
  /** Whether what the plan comes from is a store's test purchase; null keeps the row's. */
  sandbox: boolean | null;
}

export type StoreDecision =
  | { kind: "insert"; plan: StorePlan & { planCode: StorePlanCode }; event: "activated" }
  | { kind: "update"; to: StoreTarget; event: StoreEvent }
  | {
      kind: "ignore";
      reason:
        | "stale"
        | "unchanged"
        /** No plan, and nothing of ours to end. */
        | "nothing"
        /** The person already has a live plan of another kind (one live plan a person, `subs_one_live_uq`). */
        | "beside_other"
        | "unknown";
    };

const LIVE = new Set<StoreRow["status"]>(["trialing", "active", "past_due"]);

/** `otherLive`: the person holds a live plan of their own that is not this store row. */
export function decideStoreRow(input: { row: StoreRow | null; reading: Reading; otherLive: boolean }): StoreDecision {
  const { row, reading, otherLive } = input;
  if (reading.kind === "unknown") return { kind: "ignore", reason: "unknown" };
  const answeredAt = reading.kind === "plan" ? reading.plan.answeredAt : reading.answeredAt;
  if (row !== null && row.answeredAt !== null && answeredAt.getTime() < row.answeredAt.getTime()) {
    return { kind: "ignore", reason: "stale" };
  }
  const rowLive = row !== null && LIVE.has(row.status);

  if (reading.kind === "none" || reading.kind === "another") {
    if (row === null || !rowLive) return { kind: "ignore", reason: "nothing" };
    return {
      kind: "update",
      to: { status: "expired", planCode: null, periodEnd: row.periodEnd, cancelAtPeriodEnd: false, answeredAt, store: null, sandbox: null },
      event: "ended",
    };
  }

  const plan = reading.plan;
  const wantLive = plan.status !== "expired";
  if (row === null) {
    if (!wantLive) return { kind: "ignore", reason: "nothing" };
    // A product this server does not sell grants nothing anew.
    if (plan.planCode === null) return { kind: "ignore", reason: "unknown" };
    if (otherLive) return { kind: "ignore", reason: "beside_other" };
    return { kind: "insert", plan: { ...plan, planCode: plan.planCode }, event: "activated" };
  }
  if (!rowLive && wantLive && plan.planCode === null) return { kind: "ignore", reason: "unknown" };
  if (!rowLive && wantLive && otherLive) return { kind: "ignore", reason: "beside_other" };

  const to: StoreTarget = {
    status: plan.status,
    planCode: plan.planCode,
    periodEnd: plan.periodEnd,
    cancelAtPeriodEnd: plan.cancelAtPeriodEnd,
    answeredAt,
    store: countedStoreOf(plan.store),
    sandbox: plan.sandbox,
  };
  const event = change(row, rowLive, to);
  return event === null ? { kind: "ignore", reason: "unchanged" } : { kind: "update", to, event };
}

function change(row: StoreRow, rowLive: boolean, to: StoreTarget): StoreEvent | null {
  const wantLive = to.status !== "expired";
  if (!rowLive && wantLive) return "reactivated";
  if (rowLive && !wantLive) return "ended";
  const sameEnd = (row.periodEnd?.getTime() ?? null) === (to.periodEnd?.getTime() ?? null);
  const same =
    (row.status === to.status || (row.status === "trialing" && to.status === "active")) &&
    (to.planCode === null || row.planCode === to.planCode) &&
    sameEnd &&
    row.cancelAtPeriodEnd === to.cancelAtPeriodEnd &&
    (to.sandbox === null || row.sandbox === to.sandbox);
  if (same) return null;
  if (!wantLive) return "updated";
  if (row.status !== "past_due" && to.status === "past_due") return "payment_failed";
  if (row.status === "past_due" && to.status === "active") return "recovered";
  if (to.planCode !== null && row.planCode !== to.planCode) return "plan_changed";
  if (!row.cancelAtPeriodEnd && to.cancelAtPeriodEnd) return "cancel_scheduled";
  if (row.cancelAtPeriodEnd && !to.cancelAtPeriodEnd) return "cancel_withdrawn";
  const was = row.periodEnd?.getTime() ?? null;
  const now = to.periodEnd?.getTime() ?? null;
  if (was !== null && now !== null && now > was) return "renewed";
  return "updated";
}
