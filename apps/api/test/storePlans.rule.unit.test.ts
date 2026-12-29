// The one rule for a person's store plan (ROADMAP Stage 5 21e-i), a table over every class of case
// BEFORE review (CLAUDE.md §4: a rule that thresholds). The answers are in RevenueCat's own shape
// (revenuecat.com/docs/api-v1/customer-info-model, read 2026-12-11), and the first case is that
// page's own sample, word for word: a customer whose entitlement is another app's grants nothing here.
import { revenueCatCustomerSchema, storeIdsNamed, revenueCatWebhookBodySchema, type RevenueCatCustomer } from "@app/shared";
import { describe, expect, it } from "vitest";
import { asAnswered } from "./storeIds.js";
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

/** One person's answer: entitlement `pro` from `product`, its subscription with these fields; Google Play's base plan,
 *  written here after a colon, sent apart as RevenueCat's answer sends it (`asAnswered`). */
function answer(
  product: string | null,
  sub: Record<string, unknown> = {},
  opts: { at?: number; entitlementExpires?: string | null; grace?: string | null; owner?: string } = {},
): RevenueCatCustomer {
  const expires = opts.entitlementExpires === undefined ? iso(NOW + 20 * DAY) : opts.entitlementExpires;
  const named = asAnswered(product ?? "");
  const raw = {
    request_date_ms: opts.at ?? NOW,
    subscriber: {
      original_app_user_id: opts.owner ?? ME,
      entitlements:
        product === null
          ? {}
          : { pro: { expires_date: expires, grace_period_expires_date: opts.grace ?? null, product_identifier: named.id, ...named.plan, purchase_date: iso(NOW - 10 * DAY) } },
      subscriptions:
        product === null
          ? {}
          : {
              [named.id]: {
                ...named.plan,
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
    const firstKnownAs = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(recordId) ? recordId : null;
    expect(ownerOf({ askedFor, firstKnownAs, claimedBy, mayClaim })).toBe(owner);
  });

  it.each([
    ["a new customer, nothing bought (RevenueCat's 201)", answer(null), "none"],
    ["the monthly plan", answer("kwazo_pro:monthly"), "plan"],
    ["the yearly plan", answer("kwazo_pro:yearly"), "plan"],
    ["a product we do not sell, under our entitlement", answer("com.subscription.weekly"), "unsold"],
    ["RevenueCat's sample products under our entitlement", answer("annual"), "unsold"],
    ["our subscription without its base plan", answer("kwazo_pro"), "unsold"],
    ["the base plan in capitals", answer("kwazo_pro:MONTHLY"), "unsold"],
    ["the App Store's monthly (41l)", answer("kwazo_pro_monthly", { store: "app_store" }), "plan"],
    ["the App Store's yearly (41l)", answer("kwazo_pro_yearly", { store: "app_store" }), "plan"],
    ["a product with no end: neither store sells one", answer("kwazo_pro:monthly", {}, { entitlementExpires: null }), "unknown"],
  ])("%s", (_name, customer, kind) => {
    const reading = readStorePlan(customer);
    // "unsold": its dates are read, its plan is none of ours, and the product is named for the error log.
    if (kind === "unsold") {
      const entitled = customer.subscriber.entitlements["pro"];
      const name = [entitled?.product_identifier, entitled?.product_plan_identifier].filter((part) => typeof part === "string").join(":");
      expect(reading.kind === "plan" ? [reading.plan.planCode, reading.plan.unknownProduct] : reading.kind).toEqual([null, name]);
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

  it("an entitlement whose subscription is not in the answer gives nothing: no store said it was sold (21e-ii round one's L1)", () => {
    const raw = answer("kwazo_pro:monthly");
    const customer = revenueCatCustomerSchema.parse({ ...raw, subscriber: { ...raw.subscriber, subscriptions: {} } });
    expect(readStorePlan(customer).kind).toBe("none");
  });
});

/** One person's answer with several purchases: entitlement `pro` points at `entitled`, as RevenueCat
 *  points it at the purchase that ends last, whatever store sold it. */
function several(entitled: string, subs: Record<string, { store: string; ends: number; grace?: number }>): RevenueCatCustomer {
  const end = subs[entitled]?.ends ?? NOW;
  const named = asAnswered(entitled);
  // Google Play's two base plans share one entry, "the purchase with the furthest-out expiration date": it comes last here.
  const inOrder = Object.entries(subs).sort(([, a], [, b]) => Math.max(a.ends, a.grace ?? 0) - Math.max(b.ends, b.grace ?? 0));
  return revenueCatCustomerSchema.parse({
    request_date_ms: NOW,
    subscriber: {
      original_app_user_id: ME,
      entitlements: { pro: { expires_date: iso(end), grace_period_expires_date: null, product_identifier: named.id, ...named.plan, purchase_date: iso(NOW - DAY) } },
      subscriptions: Object.fromEntries(
        inOrder.map(([product, s]) => [
          asAnswered(product).id,
          {
            ...asAnswered(product).plan,
            expires_date: iso(s.ends),
            grace_period_expires_date: s.grace === undefined ? null : iso(s.grace),
            billing_issues_detected_at: null,
            unsubscribe_detected_at: null,
            refunded_at: null,
            is_sandbox: s.store !== "play_store" && s.store !== "app_store" ? true : false,
            store: s.store,
          },
        ]),
      ),
    },
  });
}

// WORST THING (21e-ii): RevenueCat's Test Store sells for nothing to any copy of the app holding its key, and
// its purchases "behave like real purchases" (RevenueCat, "Test purchases with Test Store", read 2026-12-13).
// Only Google Play and the App Store give KWAZO Pro, and a purchase from anywhere else neither gives it, nor
// keeps it on, nor moves its end. A plan given in RevenueCat's dashboard is one of those since 14c: a person has
// KWAZO Pro by buying it in the app, and no other way (Kd, 2026-12-29).
describe("WORST THING: only a store that counts gives KWAZO Pro", () => {
  const plan = (r: Reading) => (r.kind === "plan" ? r.plan : null);
  const live = { status: "active" as const, planCode: "pro_us_m", periodEnd: new Date(NOW + 5 * DAY), cancelAtPeriodEnd: false, sandbox: false, answeredAt: new Date(NOW - DAY) };
  const kindOf = (d: ReturnType<typeof decideStoreRow>) => (d.kind === "ignore" ? `ignore:${d.reason}` : `${d.kind}:${d.event}`);

  it.each([
    // Our own product's name, bought from the Test Store: the name is not what counts.
    ["the Test Store, our own product's name", answer("kwazo_pro:monthly", { store: "test_store", is_sandbox: true }), "none"],
    ["the Test Store, RevenueCat's default test product", answer("monthly", { store: "test_store", is_sandbox: true }), "none"],
    // Stores RevenueCat names that this app does not sell through (the customer info model page).
    ["Amazon", answer("kwazo_pro:monthly", { store: "amazon" }), "none"],
    ["Stripe", answer("kwazo_pro:yearly", { store: "stripe" }), "none"],
    ["RevenueCat's web billing", answer("kwazo_pro:yearly", { store: "rc_billing" }), "none"],
    ["a store RevenueCat adds later", answer("kwazo_pro:yearly", { store: "some_new_store" }), "none"],
    // A one-time purchase sits in non_subscriptions, not subscriptions: no store's word that it was sold as a plan.
    [
      "a product the record does not list among its subscriptions (round one's L1)",
      revenueCatCustomerSchema.parse({ ...answer("kwazo_pro:monthly"), subscriber: { ...answer("kwazo_pro:monthly").subscriber, subscriptions: {} } }),
      "none",
    ],
    // Given in RevenueCat's dashboard, by each name it gives one; `rc_promo_pro_custom` is what it really answered on
    // 2026-12-11 for one with an end date (21e-i's run on Kd's project).
    ["given for a month in RevenueCat's dashboard", answer("rc_promo_pro_monthly", { store: "promotional" }), "none"],
    ["given for a year there", answer("rc_promo_pro_yearly", { store: "promotional" }), "none"],
    ["given until a day there", answer("rc_promo_pro_custom", { store: "promotional" }), "none"],
    ["given for life there", answer("rc_promo_pro_lifetime", { store: "promotional" }, { entitlementExpires: null }), "none"],
    // The two that count.
    ["Google Play", answer("kwazo_pro:monthly", { store: "play_store" }), "pro_us_m"],
    ["the App Store", answer("kwazo_pro_yearly", { store: "app_store" }), "pro_us_y"],
  ])("%s", (_name, customer, expected) => {
    const read = readStorePlan(customer);
    expect(read.kind === "plan" ? read.plan.planCode : read.kind).toBe(expected);
  });

  it("a Test Store purchase beside a Play one: the Play one is read, its end not moved", () => {
    const customer = several("monthly", {
      "kwazo_pro:monthly": { store: "play_store", ends: NOW + 5 * DAY },
      monthly: { store: "test_store", ends: NOW + 300 * DAY },
    });
    expect(plan(readStorePlan(customer))).toMatchObject({ planCode: "pro_us_m", status: "active", store: "play_store", periodEnd: new Date(NOW + 5 * DAY) });
    expect(kindOf(decideStoreRow({ row: live, reading: readStorePlan(customer), otherLive: false }))).toBe("ignore:unchanged");
  });

  it("a plan given in RevenueCat's dashboard beside a bought one: the bought one is read, its own end kept, and the given one adds nothing after it", () => {
    const bought = several("rc_promo_pro_yearly", {
      kwazo_pro_monthly: { store: "app_store", ends: NOW + 5 * DAY },
      rc_promo_pro_yearly: { store: "promotional", ends: NOW + 300 * DAY },
    });
    expect(plan(readStorePlan(bought))).toMatchObject({ planCode: "pro_us_m", status: "active", store: "app_store", periodEnd: new Date(NOW + 5 * DAY) });
    expect(kindOf(decideStoreRow({ row: live, reading: readStorePlan(bought), otherLive: false }))).toBe("ignore:unchanged");
    const over = several("rc_promo_pro_yearly", {
      "kwazo_pro:monthly": { store: "play_store", ends: NOW - DAY },
      rc_promo_pro_yearly: { store: "promotional", ends: NOW + 300 * DAY },
    });
    expect(plan(readStorePlan(over))).toMatchObject({ planCode: "pro_us_m", status: "expired" });
    // Alone, it ends a live row (one written before 14c) and gives nobody anything.
    const alone = answer("rc_promo_pro_custom", { store: "promotional" });
    expect(kindOf(decideStoreRow({ row: live, reading: readStorePlan(alone), otherLive: false }))).toBe("update:ended");
    expect(kindOf(decideStoreRow({ row: null, reading: readStorePlan(alone), otherLive: false }))).toBe("ignore:nothing");
  });

  it("a Play plan that has ended stays ended beside a live Test Store purchase", () => {
    const customer = several("yearly", {
      "kwazo_pro:monthly": { store: "play_store", ends: NOW - DAY },
      yearly: { store: "test_store", ends: NOW + 300 * DAY },
    });
    expect(plan(readStorePlan(customer))).toMatchObject({ planCode: "pro_us_m", status: "expired" });
    expect(kindOf(decideStoreRow({ row: live, reading: readStorePlan(customer), otherLive: false }))).toBe("update:ended");
  });

  it("a live Test Store purchase alone ends a live plan, and gives none to somebody without one", () => {
    const customer = answer("kwazo_pro:monthly", { store: "test_store", is_sandbox: true });
    expect(kindOf(decideStoreRow({ row: live, reading: readStorePlan(customer), otherLive: false }))).toBe("update:ended");
    expect(kindOf(decideStoreRow({ row: null, reading: readStorePlan(customer), otherLive: false }))).toBe("ignore:nothing");
  });

  it("the latest-ending counted purchase is read, its grace included", () => {
    const customer = several("monthly", {
      "kwazo_pro:monthly": { store: "play_store", ends: NOW - DAY, grace: NOW + 6 * DAY },
      "kwazo_pro:yearly": { store: "play_store", ends: NOW + 2 * DAY },
      monthly: { store: "test_store", ends: NOW + 300 * DAY },
    });
    expect(plan(readStorePlan(customer))).toMatchObject({ planCode: "pro_us_m", periodEnd: new Date(NOW + 6 * DAY) });
  });
});

// WORST THING (21e-v): a real Google Play purchase gives nothing. RevenueCat's answer sends Google's base plan apart from
// the product, and Google's two plans share one entry of `subscriptions`; its messages join them. Every shape the page
// names, and what a person does between the two plans.
describe("WORST THING (21e-v): Google Play's plans as RevenueCat's answer sends them", () => {
  /** An answer written out in full: what the entitlement says, and what the one subscription entry says. */
  const google = (entitled: Record<string, unknown>, sub: Record<string, unknown>, key = "kwazo_pro") =>
    revenueCatCustomerSchema.parse({
      request_date_ms: NOW,
      subscriber: {
        original_app_user_id: ME,
        entitlements: { pro: { expires_date: iso(NOW + 20 * DAY), grace_period_expires_date: null, product_identifier: "kwazo_pro", purchase_date: iso(NOW - DAY), ...entitled } },
        subscriptions: {
          [key]: { expires_date: iso(NOW + 20 * DAY), grace_period_expires_date: null, billing_issues_detected_at: null, unsubscribe_detected_at: null, refunded_at: null, is_sandbox: false, store: "play_store", ...sub },
        },
      },
    });
  const M = { product_plan_identifier: "monthly" };
  const Y = { product_plan_identifier: "yearly" };
  const read = (c: RevenueCatCustomer) => {
    const r = readStorePlan(c);
    return r.kind === "plan" ? [r.plan.planCode, r.plan.status] : r.kind;
  };

  it.each<[string, RevenueCatCustomer, unknown]>([
    ["the monthly", google(M, M), ["pro_us_m", "active"]],
    ["the yearly", google(Y, Y), ["pro_us_y", "active"]],
    ["the plan on the subscription alone", google({}, Y), ["pro_us_y", "active"]],
    ["the plan on the entitlement alone", google(M, {}), ["pro_us_m", "active"]],
    ["null where there is no plan identifier: no plan of ours", google({ product_plan_identifier: null }, { product_plan_identifier: null }), [null, "active"]],
    ["moved up from the monthly: the one entry is the yearly now", google(Y, { ...Y, expires_date: iso(NOW + 365 * DAY) }), ["pro_us_y", "active"]],
    ["moved down from the yearly: the one entry is the monthly now", google(M, M), ["pro_us_m", "active"]],
    ["the yearly refunded, nothing after it", google(Y, { ...Y, refunded_at: iso(NOW - 1000) }), ["pro_us_y", "expired"]],
    ["a base plan we do not sell", google({ product_plan_identifier: "weekly" }, { product_plan_identifier: "weekly" }), [null, "active"]],
    ["another product's base plan of the same name", google({ ...M, product_identifier: "other_sub" }, M, "other_sub"), [null, "active"]],
    ["the same shape from the Test Store gives nothing", google(M, { ...M, store: "test_store" }), "none"],
    ["the App Store's own product is known by its id, whatever stands beside it", google({ product_identifier: "kwazo_pro_yearly", ...M }, { store: "app_store", ...M }, "kwazo_pro_yearly"), ["pro_us_y", "active"]],
  ])("%s", (_name, customer, want) => {
    expect(read(customer)).toEqual(want);
  });
});

// WORST THING (41l): Ravi pays Apple on his iPhone and stays free, or somebody gets KWAZO Pro nobody paid for. The App
// Store names a plan by its own product id (App Store Connect's, which has no base plans: `kwazo_pro_monthly`), never
// Google's `kwazo_pro:monthly`; a product counts only from the store that sells it. The outside cases: RevenueCat's own
// sample answer's App Store subscription, word for word, and the shapes RevenueCat's customer info model page names
// for the App Store (its `mac_app_store`, `ownership_type` FAMILY_SHARED, Apple's sandbox for TestFlight and App Review).
describe("WORST THING (41l): the App Store's plans count only as the App Store sold them", () => {
  const plan = (r: Reading) => (r.kind === "plan" ? r.plan : null);
  const planCode = (r: Reading) => (r.kind === "plan" ? (r.plan.planCode ?? "unsold") : r.kind);

  it.each([
    ["the monthly, bought on an iPhone", answer("kwazo_pro_monthly", { store: "app_store" }), "pro_us_m"],
    ["the yearly", answer("kwazo_pro_yearly", { store: "app_store" }), "pro_us_y"],
    // TestFlight's testers and Apple's own reviewers buy in Apple's sandbox, for nothing, as Google's testers do with its test cards.
    ["a TestFlight tester's or Apple's reviewer's purchase", answer("kwazo_pro_monthly", { store: "app_store", is_sandbox: true }), "pro_us_m"],
    // Family Sharing is never switched on for KWAZO Pro; were it, the family's organiser paid for it.
    ["shared by Apple's Family Sharing", answer("kwazo_pro_yearly", { store: "app_store", ownership_type: "FAMILY_SHARED" }), "pro_us_y"],
    // A name the other store sells is no product of this one.
    ["Google Play's name, said to be sold by the App Store", answer("kwazo_pro:monthly", { store: "app_store" }), "unsold"],
    ["the App Store's name, said to be sold by Google Play", answer("kwazo_pro_yearly", { store: "play_store" }), "unsold"],
    ["the App Store's name, bought from RevenueCat's Test Store", answer("kwazo_pro_yearly", { store: "test_store", is_sandbox: true }), "none"],
    ["the Mac App Store: KWAZO has no Mac app", answer("kwazo_pro_yearly", { store: "mac_app_store" }), "none"],
    ["the App Store's name in capitals", answer("KWAZO_PRO_MONTHLY", { store: "app_store" }), "unsold"],
    ["a word every object knows, as a product", answer("constructor", { store: "app_store" }), "unsold"],
    ["...and another", answer("toString", { store: "play_store" }), "unsold"],
  ])("%s", (_name, customer, expected) => {
    expect(planCode(readStorePlan(customer))).toBe(expected);
  });

  it("RevenueCat's own sample answer's App Store subscription, word for word, under our product's name: read, sandbox, ended", () => {
    const sub = REVENUECAT_SAMPLE.subscriber.subscriptions.onemonth;
    const customer = revenueCatCustomerSchema.parse({
      ...REVENUECAT_SAMPLE,
      subscriber: {
        ...REVENUECAT_SAMPLE.subscriber,
        entitlements: { pro: { expires_date: sub.expires_date, grace_period_expires_date: null, product_identifier: "kwazo_pro_monthly", purchase_date: sub.purchase_date } },
        subscriptions: { kwazo_pro_monthly: sub },
      },
    });
    expect(plan(readStorePlan(customer))).toMatchObject({
      planCode: "pro_us_m",
      status: "expired",
      store: "app_store",
      sandbox: true,
      periodEnd: new Date("2019-06-17T22:47:55Z"),
    });
  });

  it.each([
    // name, answer, status, plan, cancel at the end, period end
    ["auto-renew turned off in the iPhone's settings: paid to the end", answer("kwazo_pro_monthly", { store: "app_store", unsubscribe_detected_at: iso(NOW - DAY) }), "active", "pro_us_m", true, NOW + 20 * DAY],
    [
      "Apple retrying a failed payment with its Billing Grace Period on: still on, marked",
      answer("kwazo_pro_monthly", { store: "app_store", billing_issues_detected_at: iso(NOW - DAY) }, { entitlementExpires: iso(NOW - DAY), grace: iso(NOW + 15 * DAY) }),
      "past_due",
      "pro_us_m",
      false,
      NOW + 15 * DAY,
    ],
    [
      "Apple retrying with no grace period: off at the end of what was paid",
      answer("kwazo_pro_monthly", { store: "app_store", billing_issues_detected_at: iso(NOW - DAY) }, { entitlementExpires: iso(NOW - DAY) }),
      "expired",
      "pro_us_m",
      false,
      NOW - DAY,
    ],
    ["refunded by Apple: over at once", answer("kwazo_pro_yearly", { store: "app_store", refunded_at: iso(NOW - 1000) }), "expired", "pro_us_y", false, NOW + 20 * DAY],
  ])("%s", (_name, customer, status, code, cancel, end) => {
    const p = plan(readStorePlan(customer));
    expect(p).toMatchObject({ status, planCode: code, cancelAtPeriodEnd: cancel, store: "app_store" });
    expect(p?.periodEnd.getTime()).toBe(end);
  });

  it("moved up to the yearly in the App Store: the yearly is read, and the row's plan changes", () => {
    const customer = several("kwazo_pro_yearly", {
      kwazo_pro_monthly: { store: "app_store", ends: NOW - 1000 },
      kwazo_pro_yearly: { store: "app_store", ends: NOW + 365 * DAY },
    });
    expect(plan(readStorePlan(customer))).toMatchObject({ planCode: "pro_us_y", status: "active", store: "app_store" });
    const live = { status: "active" as const, planCode: "pro_us_m", periodEnd: new Date(NOW - 1000), cancelAtPeriodEnd: false, sandbox: false, answeredAt: new Date(NOW - DAY) };
    expect(decideStoreRow({ row: live, reading: readStorePlan(customer), otherLive: false })).toMatchObject({ kind: "update", event: "plan_changed" });
  });

  it("an App Store product that is not ours, on a person with no plan, gives nothing", () => {
    expect(decideStoreRow({ row: null, reading: readStorePlan(answer("kwazo_pro:yearly", { store: "app_store" })), otherLive: false })).toEqual({ kind: "ignore", reason: "unknown" });
    expect(decideStoreRow({ row: null, reading: readStorePlan(answer("constructor", { store: "app_store" })), otherLive: false })).toEqual({ kind: "ignore", reason: "unknown" });
  });

  it("paying on both phones: the later-ending is read, whichever store sold it", () => {
    const customer = several("kwazo_pro_yearly", {
      "kwazo_pro:monthly": { store: "play_store", ends: NOW + 5 * DAY },
      kwazo_pro_yearly: { store: "app_store", ends: NOW + 300 * DAY },
    });
    expect(plan(readStorePlan(customer))).toMatchObject({ planCode: "pro_us_y", store: "app_store", periodEnd: new Date(NOW + 300 * DAY) });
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
    sandbox: false,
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
    ["a product with no end changes nothing", row(), read(answer("kwazo_pro:monthly", {}, { entitlementExpires: null })), false, "ignore:unknown"],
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
      store: "play_store",
      sandbox: false,
    });
  });

  it("a store's test purchase is kept as one, on a first purchase, on a later one of either kind, and through an ending", () => {
    const testOf = (d: ReturnType<typeof decide>) => (d.kind === "update" ? d.to.sandbox : d.kind === "insert" ? d.plan.sandbox : d.reason);
    const test = read(answer("kwazo_pro:monthly", { is_sandbox: true }));
    const real = read(answer("kwazo_pro:monthly", { is_sandbox: false }));
    expect(testOf(decide(null, test))).toBe(true);
    expect(testOf(decide(null, real))).toBe(false);
    // The same plan to the same day, a test before and real now, or the other way: written, never passed over as unchanged.
    expect(testOf(decide(row({ sandbox: true }), real))).toBe(false);
    expect(testOf(decide(row({ sandbox: false }), test))).toBe(true);
    expect(testOf(decide(row({ sandbox: true }), test))).toBe("unchanged");
    // Ended with no purchase left to say: the row keeps what it was.
    expect(testOf(decide(row({ sandbox: true }), read(answer(null))))).toBeNull();
  });

  it("the store that sold it is written only when it counts, and an ending keeps the row's", () => {
    const storeOf = (d: ReturnType<typeof decide>) => (d.kind === "update" ? d.to.store : d.kind === "insert" ? d.plan.store : "none");
    expect(storeOf(decide(row(), read(answer("kwazo_pro_yearly", { store: "app_store" }))))).toBe("app_store");
    expect(storeOf(decide(row(), read(answer(null))))).toBeNull();
    expect(storeOf(decide(null, read(answer("kwazo_pro:monthly"))))).toBe("play_store");
  });
});

describe("the people a webhook names (RevenueCat's own sample events)", () => {
  const ours = "5f0c7c0e-6a3b-4f7e-9a51-2d3b4c5d6e7f";
  const other = "0d1e2f3a-4b5c-4d6e-8f70-81a2b3c4d5e6";
  const named = (event: Record<string, unknown>) => storeIdsNamed(revenueCatWebhookBodySchema.parse({ api_version: "1.0", event: { id: "x", type: "INITIAL_PURCHASE", ...event } }).event);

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
