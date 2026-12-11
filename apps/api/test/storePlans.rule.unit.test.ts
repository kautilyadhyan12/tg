// The one rule for a person's store plan (ROADMAP Stage 5 21e-i), a table over every class of case
// BEFORE review (CLAUDE.md §4: a rule that thresholds). The answers are in RevenueCat's own shape
// (revenuecat.com/docs/api-v1/customer-info-model, read 2026-12-11), and the first case is that
// page's own sample, word for word: a customer whose entitlement is another app's grants nothing here.
import { revenueCatCustomerSchema, storeUsersNamed, revenueCatWebhookBodySchema, type RevenueCatCustomer } from "@app/shared";
import { describe, expect, it } from "vitest";
import { decideStoreRow, ownerOf, readStorePlan, type Reading, type StoreRow } from "../src/modules/storePlans/rule.js";

/** RevenueCat's own sample answer (the customer info model page), verbatim. */
const REVENUECAT_SAMPLE = {
  request_date: "2019-07-26T17:40:10Z",
  request_date_ms: 1564162810884,
  subscriber: {
    entitlements: {
      pro_cat: { expires_date: null, grace_period_expires_date: null, product_identifier: "onetime", purchase_date: "2019-04-05T21:52:45Z" },
    },
    first_seen: "2019-02-21T00:08:41Z",
    management_url: "https://apps.apple.com/account/subscriptions",
    non_subscriptions: { onetime: [{ id: "cadba0c81b", is_sandbox: true, purchase_date: "2019-04-05T21:52:45Z", store: "app_store" }] },
    original_app_user_id: "XXX-XXXXX-XXXXX-XX",
    original_application_version: "1.0",
    original_purchase_date: "2019-01-30T23:54:10Z",
    other_purchases: {},
    subscriptions: {
      annual: {
        auto_resume_date: null,
        billing_issues_detected_at: null,
        expires_date: "2019-08-14T21:07:40Z",
        grace_period_expires_date: null,
        is_sandbox: true,
        original_purchase_date: "2019-02-21T00:42:05Z",
        ownership_type: "PURCHASED",
        period_type: "normal",
        purchase_date: "2019-07-14T20:07:40Z",
        refunded_at: null,
        store: "play_store",
        store_transaction_id: "GPA.6801-7988-0152-76034..5",
        unsubscribe_detected_at: "2019-07-17T22:48:38Z",
      },
      onemonth: {
        auto_resume_date: null,
        billing_issues_detected_at: null,
        expires_date: "2019-06-17T22:47:55Z",
        grace_period_expires_date: null,
        is_sandbox: true,
        original_purchase_date: "2019-02-21T00:42:05Z",
        ownership_type: "PURCHASED",
        period_type: "normal",
        purchase_date: "2019-06-17T22:42:55Z",
        refunded_at: null,
        store: "app_store",
        store_transaction_id: 1000000652379790,
        unsubscribe_detected_at: "2019-06-17T22:48:38Z",
      },
      rc_promo_pro_cat_monthly: {
        auto_resume_date: null,
        billing_issues_detected_at: null,
        expires_date: "2019-08-26T01:02:16Z",
        grace_period_expires_date: null,
        is_sandbox: false,
        original_purchase_date: "2019-07-26T01:02:16Z",
        ownership_type: "FAMILY_SHARED",
        period_type: "normal",
        purchase_date: "2019-07-26T01:02:16Z",
        refunded_at: null,
        store: "promotional",
        store_transaction_id: "a42db3af39530cb82b17eaf9c6576393",
        unsubscribe_detected_at: null,
      },
    },
  },
};

const NOW = Date.parse("2026-12-11T10:00:00Z");
/** The person every answer below is about: its first owner at RevenueCat. */
const ME = "5f0c7c0e-6a3b-4f7e-9a51-2d3b4c5d6e7f";
const iso = (ms: number) => new Date(ms).toISOString();
const DAY = 24 * 60 * 60 * 1000;

/** One person's answer: entitlement `pro` from `product`, its subscription with these fields. */
function answer(
  product: string | null,
  sub: Record<string, unknown> = {},
  opts: { at?: number; entitlementExpires?: string | null; grace?: string | null; owner?: string } = {},
): RevenueCatCustomer {
  const expires = opts.entitlementExpires === undefined ? iso(NOW + 20 * DAY) : opts.entitlementExpires;
  const raw = {
    request_date_ms: opts.at ?? NOW,
    subscriber: {
      original_app_user_id: opts.owner ?? ME,
      entitlements:
        product === null
          ? {}
          : { pro: { expires_date: expires, grace_period_expires_date: opts.grace ?? null, product_identifier: product, purchase_date: iso(NOW - 10 * DAY) } },
      subscriptions:
        product === null
          ? {}
          : {
              [product]: {
                expires_date: expires,
                grace_period_expires_date: opts.grace ?? null,
                billing_issues_detected_at: null,
                unsubscribe_detected_at: null,
                refunded_at: null,
                is_sandbox: false,
                store: "play_store",
                period_type: "normal",
                ...sub,
              },
            },
    },
  };
  return revenueCatCustomerSchema.parse(raw);
}

describe("what RevenueCat's answer says a person has", () => {
  const plan = (r: Reading) => (r.kind === "plan" ? r.plan : null);

  it("RevenueCat's own sample answer: another app's entitlement is no plan here", () => {
    expect(readStorePlan(revenueCatCustomerSchema.parse(REVENUECAT_SAMPLE)).kind).toBe("none");
  });

  // Whose record it is, as RevenueCat really answered on Kd's project (round one and its re-check): asked about
  // Leo, held as an alias of Maya, the record of Maya (`original_app_user_id` hers); asked about Ana, who signed in
  // after the phone had used RevenueCat, a record first known by RevenueCat's anonymous id.
  it.each([
    // name, asked about, the record's first id, who holds it already, may this person claim it, the owner
    ["a record first known by the person themselves", ME, ME, null, false, ME],
    ["a record first known by another of ours (Leo held as Maya's alias)", ME, "0d1e2f3a-4b5c-4d6e-8f70-81a2b3c4d5e6", null, true, "0d1e2f3a-4b5c-4d6e-8f70-81a2b3c4d5e6"],
    ["...even if somebody else claimed it before", ME, "0d1e2f3a-4b5c-4d6e-8f70-81a2b3c4d5e6", "77777777-4b5c-4d6e-8f70-81a2b3c4d5e6", true, "0d1e2f3a-4b5c-4d6e-8f70-81a2b3c4d5e6"],
    ["an anonymous record nobody has yet, read for its buyer (Ana, signed in after the phone used RevenueCat)", ME, "$RCAnonymousID:87c6049c58069238dce29853916d624c", null, true, ME],
    ["...read for somebody else it names, before the wait is over: nobody's yet", ME, "$RCAnonymousID:87c6049c58069238dce29853916d624c", null, false, null],
    ["an anonymous record the person has already", ME, "$RCAnonymousID:87c6049c58069238dce29853916d624c", ME, false, ME],
    ["an anonymous record another of ours has", ME, "$RCAnonymousID:87c6049c58069238dce29853916d624c", "0d1e2f3a-4b5c-4d6e-8f70-81a2b3c4d5e6", true, "0d1e2f3a-4b5c-4d6e-8f70-81a2b3c4d5e6"],
    ["our id in capitals is not ours: as anonymous, its buyer's", ME, ME.toUpperCase(), null, true, ME],
  ])("%s", (_name, askedFor, recordId, claimedBy, mayClaim, owner) => {
    const recordIsOurs = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(recordId);
    expect(ownerOf({ recordId, askedFor, claimedBy, recordIsOurs, mayClaim })).toBe(owner);
  });

  it.each([
    ["a new customer, nothing bought (RevenueCat's 201)", answer(null), "none"],
    ["the monthly plan", answer("kwazo_pro:monthly"), "plan"],
    ["the yearly plan", answer("kwazo_pro:yearly"), "plan"],
    ["a product we do not sell, under our entitlement", answer("com.subscription.weekly"), "unsold"],
    ["RevenueCat's sample products under our entitlement", answer("annual"), "unsold"],
    ["our subscription without its base plan", answer("kwazo_pro"), "unsold"],
    ["the base plan in capitals", answer("kwazo_pro:MONTHLY"), "unsold"],
    ["an App Store product (41l's, not sold yet)", answer("kwazo_pro_monthly", { store: "app_store" }), "unsold"],
    ["Kd's monthly gift from the dashboard", answer("rc_promo_pro_monthly", { store: "promotional" }), "plan"],
    ["Kd's yearly gift", answer("rc_promo_pro_yearly", { store: "promotional" }), "plan"],
    // What RevenueCat really answered on 2026-12-11 for a gift given with an end date (21e-i's run on Kd's project).
    ["Kd's gift with an end date, as RevenueCat really names it", answer("rc_promo_pro_custom", { store: "promotional" }), "plan"],
    ["a lifetime gift: no end", answer("rc_promo_pro_lifetime", { store: "promotional" }, { entitlementExpires: null }), "unknown"],
    ["another entitlement's gift", answer("rc_promo_premium_monthly", { store: "promotional" }), "unsold"],
  ])("%s", (_name, customer, kind) => {
    const reading = readStorePlan(customer);
    // "unsold": its dates are read, its plan is none of ours, and the product is named for the error log.
    if (kind === "unsold") {
      expect(reading.kind === "plan" ? [reading.plan.planCode, reading.plan.unknownProduct] : reading.kind).toEqual([null, customer.subscriber.entitlements["pro"]?.product_identifier]);
    } else {
      expect(reading.kind).toBe(kind);
      if (reading.kind === "plan") expect(reading.plan.unknownProduct).toBeNull();
    }
  });

  it.each([
    // name, answer, status, plan, cancel at the end, period end
    ["paid, renewing", answer("kwazo_pro:monthly"), "active", "pro_us_m", false, NOW + 20 * DAY],
    ["yearly, paid", answer("kwazo_pro:yearly"), "active", "pro_us_y", false, NOW + 20 * DAY],
    ["cancelled in the store: paid to the end", answer("kwazo_pro:monthly", { unsubscribe_detected_at: iso(NOW - DAY) }), "active", "pro_us_m", true, NOW + 20 * DAY],
    ["its paid time over", answer("kwazo_pro:monthly", {}, { entitlementExpires: iso(NOW - 1000) }), "expired", "pro_us_m", false, NOW - 1000],
    ["ending the very moment RevenueCat answers", answer("kwazo_pro:monthly", {}, { entitlementExpires: iso(NOW) }), "expired", "pro_us_m", false, NOW],
    ["cancelled and over", answer("kwazo_pro:monthly", { unsubscribe_detected_at: iso(NOW - 9 * DAY) }, { entitlementExpires: iso(NOW - DAY) }), "expired", "pro_us_m", false, NOW - DAY],
    [
      "a failed payment in Google's grace: still on, marked",
      answer("kwazo_pro:monthly", { billing_issues_detected_at: iso(NOW - DAY) }, { entitlementExpires: iso(NOW - DAY), grace: iso(NOW + 6 * DAY) }),
      "past_due",
      "pro_us_m",
      false,
      NOW + 6 * DAY,
    ],
    [
      "the grace over and still unpaid",
      answer("kwazo_pro:monthly", { billing_issues_detected_at: iso(NOW - 8 * DAY) }, { entitlementExpires: iso(NOW - 8 * DAY), grace: iso(NOW - DAY) }),
      "expired",
      "pro_us_m",
      false,
      NOW - DAY,
    ],
    ["a failed payment with time still paid", answer("kwazo_pro:monthly", { billing_issues_detected_at: iso(NOW - DAY) }), "past_due", "pro_us_m", false, NOW + 20 * DAY],
    ["refunded: over at once, whatever the date", answer("kwazo_pro:monthly", { refunded_at: iso(NOW - 1000) }), "expired", "pro_us_m", false, NOW + 20 * DAY],
    ["a gift", answer("rc_promo_pro_monthly", { store: "promotional" }), "active", "pro_us_m", false, NOW + 20 * DAY],
    ["a gift with an end date (rc_promo_pro_custom)", answer("rc_promo_pro_custom", { store: "promotional" }), "active", "pro_us_m", false, NOW + 20 * DAY],
  ])("%s", (_name, customer, status, planCode, cancel, end) => {
    const p = plan(readStorePlan(customer));
    expect(p?.status).toBe(status);
    expect(p?.planCode).toBe(planCode);
    expect(p?.cancelAtPeriodEnd).toBe(cancel);
    expect(p?.periodEnd.getTime()).toBe(end);
    expect(p?.answeredAt.getTime()).toBe(NOW);
  });

  it("a store tester's purchase is a plan, marked as a test", () => {
    expect(plan(readStorePlan(answer("kwazo_pro:monthly", { is_sandbox: true })))?.sandbox).toBe(true);
    expect(plan(readStorePlan(answer("kwazo_pro:monthly")))?.sandbox).toBe(false);
  });

  it("an entitlement whose subscription is not in the answer is read from the entitlement alone", () => {
    const raw = answer("kwazo_pro:monthly");
    const customer = revenueCatCustomerSchema.parse({ ...raw, subscriber: { ...raw.subscriber, subscriptions: {} } });
    const p = plan(readStorePlan(customer));
    expect(p).toMatchObject({ status: "active", planCode: "pro_us_m", cancelAtPeriodEnd: false, sandbox: false, store: null });
  });
});

describe("what is written", () => {
  const T = (ms: number) => new Date(ms);
  const read = (customer: RevenueCatCustomer) => readStorePlan(customer);
  const another = (owner: string): Reading => ({ kind: "another", owner, answeredAt: T(NOW) });
  const row = (over: Partial<StoreRow> = {}): StoreRow => ({
    status: "active",
    planCode: "pro_us_m",
    periodEnd: T(NOW + 20 * DAY),
    cancelAtPeriodEnd: false,
    answeredAt: T(NOW - DAY),
    ...over,
  });
  const decide = (r: StoreRow | null, reading: Reading, otherLive = false) => decideStoreRow({ row: r, reading, otherLive });
  const kindOf = (d: ReturnType<typeof decide>) => (d.kind === "ignore" ? `ignore:${d.reason}` : `${d.kind}:${d.event}`);

  it.each([
    ["nothing bought, nothing held", null, read(answer(null)), false, "ignore:nothing"],
    ["a first purchase", null, read(answer("kwazo_pro:monthly")), false, "insert:activated"],
    ["a first answer already over: nothing to grant", null, read(answer("kwazo_pro:monthly", {}, { entitlementExpires: iso(NOW - DAY) })), false, "ignore:nothing"],
    ["a first purchase beside another plan of the person's own", null, read(answer("kwazo_pro:monthly")), true, "ignore:beside_other"],
    ["the same answer again", row({ answeredAt: T(NOW) }), read(answer("kwazo_pro:monthly")), false, "ignore:unchanged"],
    ["a newer answer saying the same", row(), read(answer("kwazo_pro:monthly")), false, "ignore:unchanged"],
    ["renewed: the paid time moves on", row({ periodEnd: T(NOW - DAY) }), read(answer("kwazo_pro:monthly")), false, "update:renewed"],
    ["cancelled in the store", row(), read(answer("kwazo_pro:monthly", { unsubscribe_detected_at: iso(NOW - DAY) })), false, "update:cancel_scheduled"],
    ["the cancel taken back", row({ cancelAtPeriodEnd: true }), read(answer("kwazo_pro:monthly")), false, "update:cancel_withdrawn"],
    [
      "a payment failed",
      row(),
      read(answer("kwazo_pro:monthly", { billing_issues_detected_at: iso(NOW - DAY) }, { entitlementExpires: iso(NOW - DAY), grace: iso(NOW + 6 * DAY) })),
      false,
      "update:payment_failed",
    ],
    ["the payment then made", row({ status: "past_due", periodEnd: T(NOW + 6 * DAY) }), read(answer("kwazo_pro:monthly")), false, "update:recovered"],
    ["monthly to yearly", row(), read(answer("kwazo_pro:yearly")), false, "update:plan_changed"],
    ["over", row(), read(answer("kwazo_pro:monthly", {}, { entitlementExpires: iso(NOW - 1000) })), false, "update:ended"],
    ["refunded", row(), read(answer("kwazo_pro:monthly", { refunded_at: iso(NOW - 1000) })), false, "update:ended"],
    ["no plan at RevenueCat any more (moved to another account)", row(), read(answer(null)), false, "update:ended"],
    ["no plan and ours already over", row({ status: "expired" }), read(answer(null)), false, "ignore:nothing"],
    ["bought again after it ended", row({ status: "expired", periodEnd: T(NOW - 30 * DAY) }), read(answer("kwazo_pro:monthly")), false, "update:reactivated"],
    ["bought again beside another plan of the person's own", row({ status: "expired" }), read(answer("kwazo_pro:monthly")), true, "ignore:beside_other"],
    ["still over, the same", row({ status: "expired", periodEnd: T(NOW - 1000) }), read(answer("kwazo_pro:monthly", {}, { entitlementExpires: iso(NOW - 1000) })), false, "ignore:unchanged"],
    ["still over, a later end", row({ status: "expired", periodEnd: T(NOW - DAY) }), read(answer("kwazo_pro:monthly", {}, { entitlementExpires: iso(NOW - 1000) })), false, "update:updated"],
    ["an older answer after a newer one", row({ answeredAt: T(NOW + 1000) }), read(answer("kwazo_pro:monthly", {}, { entitlementExpires: iso(NOW - 1000) })), false, "ignore:stale"],
    ["an older 'nothing' after a newer plan", row({ answeredAt: T(NOW + 1000) }), read(answer(null)), false, "ignore:stale"],
    ["a product this server does not sell keeps a live plan on while the store says so", row(), read(answer("com.subscription.weekly")), false, "ignore:unchanged"],
    ["...and ends it when the store says it has ended", row(), read(answer("com.subscription.weekly", {}, { entitlementExpires: iso(NOW - 1000) })), false, "update:ended"],
    ["...and moves its date on, keeping its plan", row({ periodEnd: T(NOW - DAY) }), read(answer("com.subscription.weekly")), false, "update:renewed"],
    ["a product this server does not sell grants nothing anew", null, read(answer("com.subscription.weekly")), false, "ignore:unknown"],
    ["...nor brings an ended plan back", row({ status: "expired", periodEnd: T(NOW - 30 * DAY) }), read(answer("com.subscription.weekly")), false, "ignore:unknown"],
    ["a lifetime gift changes nothing", row(), read(answer("rc_promo_pro_lifetime", { store: "promotional" }, { entitlementExpires: null })), false, "ignore:unknown"],
    ["a record another of ours holds ends this person's live plan", row(), another("0d1e2f3a-4b5c-4d6e-8f70-81a2b3c4d5e6"), false, "update:ended"],
    ["a record another of ours holds gives this person nothing", null, another("0d1e2f3a-4b5c-4d6e-8f70-81a2b3c4d5e6"), false, "ignore:nothing"],
    ["...nor an older answer of it", row({ answeredAt: T(NOW + 1000) }), another("0d1e2f3a-4b5c-4d6e-8f70-81a2b3c4d5e6"), false, "ignore:stale"],
  ])("%s", (_name, r, reading, otherLive, expected) => {
    expect(kindOf(decide(r, reading, otherLive))).toBe(expected);
  });

  it("an ended plan keeps its plan when RevenueCat no longer names one", () => {
    const d = decide(row(), read(answer(null)));
    expect(d.kind === "update" ? d.to : null).toMatchObject({ status: "expired", planCode: null, periodEnd: T(NOW + 20 * DAY) });
  });

  it("what is written is RevenueCat's, field by field", () => {
    const d = decide(row(), read(answer("kwazo_pro:yearly", { unsubscribe_detected_at: iso(NOW - DAY) })));
    expect(d.kind === "update" ? d.to : null).toEqual({
      status: "active",
      planCode: "pro_us_y",
      periodEnd: T(NOW + 20 * DAY),
      cancelAtPeriodEnd: true,
      answeredAt: T(NOW),
    });
  });
});

describe("the people a webhook names (RevenueCat's own sample events)", () => {
  const ours = "5f0c7c0e-6a3b-4f7e-9a51-2d3b4c5d6e7f";
  const other = "0d1e2f3a-4b5c-4d6e-8f70-81a2b3c4d5e6";
  const named = (event: Record<string, unknown>) => storeUsersNamed(revenueCatWebhookBodySchema.parse({ api_version: "1.0", event: { id: "x", type: "INITIAL_PURCHASE", ...event } }).event);

  it.each([
    // RevenueCat's trial sample: a number and anonymous ids, none ours.
    ["RevenueCat's sample buyer", { app_user_id: "1234567890", aliases: ["$RCAnonymousID:8069238d6049ce87cc529853916d624c"], original_app_user_id: "$RCAnonymousID:87c6049c58069238dce29853916d624c" }, []],
    // RevenueCat's transfer sample: ids in capitals, never ours (RevenueCat's ids are case-sensitive).
    ["RevenueCat's sample transfer", { type: "TRANSFER", transferred_from: ["00005A1C-6091-4F81-BE77-F0A83A271AB6"], transferred_to: ["4BEDB450-8EF2-11E9-B475-0800200C9A66"] }, []],
    ["one of ours, with an anonymous alias", { app_user_id: ours, original_app_user_id: "$RCAnonymousID:87c6", aliases: [ours, "$RCAnonymousID:87c6"] }, [ours]],
    ["ours in capitals is not ours", { app_user_id: ours.toUpperCase() }, []],
    ["a transfer between two of ours", { type: "TRANSFER", transferred_from: [ours], transferred_to: [other] }, [ours, other]],
    ["an event that names nobody", {}, []],
    ["an id with spaces", { app_user_id: ` ${ours}` }, []],
  ])("%s", (_name, event, expected) => {
    expect(named(event)).toEqual(expected);
  });
});
