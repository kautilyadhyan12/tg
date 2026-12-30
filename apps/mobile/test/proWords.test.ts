// The words of KWAZO Pro (ROADMAP Stage 5 21e-ii; rulings/2026-12-13-21e-ii.md), case by case: what Settings says to a
// free person, a paying one, a member of a business, and what the Delete account box warns of.
import type { SubscriptionView } from "@app/shared";
import { describe, expect, it } from "vitest";
import {
  PRO_GIVES,
  continueLabel,
  dayText,
  deleteWarning,
  deleteWarningUnread,
  haveLine,
  namesLine,
  packStoreWords,
  proStoreWords,
  renewsLine,
  savingPercent,
  sellerName,
  sellerOfPhone,
  subscriptionLines,
} from "../src/purchases/words";

// Midday, so the day is the same on any phone's clock.
const END = "2027-12-13T12:00:00.000Z";
const own = (over: Partial<NonNullable<SubscriptionView["own"]>> = {}): SubscriptionView["own"] => ({
  interval: "year",
  from: "google_play",
  status: "active",
  renews: true,
  periodEnd: END,
  ...over,
});
const view = (o: SubscriptionView["own"], businesses: string[] = []): SubscriptionView => ({
  own: o,
  businesses: businesses.map((name, i) => ({ id: `00000000-0000-4000-8000-00000000000${String(i)}`, name })),
});
const PLAY = "https://play.google.com/store/account/subscriptions?sku=kwazo_pro&package=com.kwazo.app";

describe("Settings' Subscription part", () => {
  it.each([
    ["free", view(null), { plan: "Free", date: null, problem: null, note: null, action: { kind: "see_pro" } }],
    ["a member of one business", view(null, ["Iron Temple"]), { plan: "Included with Iron Temple", date: null, problem: null, note: null, action: null }],
    ["a member of two", view(null, ["Iron Temple", "FitHub"]), { plan: "Included with Iron Temple and FitHub", date: null, problem: null, note: null, action: null }],
    ["a member of three", view(null, ["Iron Temple", "FitHub", "Yoga Loft"]), { plan: "Included with Iron Temple and 2 more", date: null, problem: null, note: null, action: null }],
    [
      "yearly, renewing",
      view(own()),
      { plan: "KWAZO Pro · Yearly", date: { label: "Renews", value: "13 Dec 2027" }, problem: null, note: null, action: { kind: "manage", label: "Manage in Google Play", url: PLAY } },
    ],
    [
      "monthly, cancelled",
      view(own({ interval: "month", renews: false })),
      { plan: "KWAZO Pro · Monthly", date: { label: "Ends", value: "13 Dec 2027" }, problem: null, note: null, action: { kind: "manage", label: "Manage in Google Play", url: PLAY } },
    ],
    [
      "a payment Google could not take",
      view(own({ status: "past_due" })),
      {
        plan: "KWAZO Pro · Yearly",
        date: null,
        problem: "Google Play couldn’t take your last payment. Update it to keep KWAZO Pro.",
        note: null,
        action: { kind: "manage", label: "Fix in Google Play", url: PLAY },
      },
    ],
    [
      "bought outside the app stores",
      view(own({ from: "elsewhere" })),
      { plan: "KWAZO Pro · Yearly", date: { label: "Renews", value: "13 Dec 2027" }, problem: null, note: "Managed where you bought it.", action: null },
    ],
    [
      "the App Store",
      view(own({ from: "app_store" })),
      {
        plan: "KWAZO Pro · Yearly",
        date: { label: "Renews", value: "13 Dec 2027" },
        problem: null,
        note: null,
        action: { kind: "manage", label: "Manage in the App Store", url: "https://apps.apple.com/account/subscriptions" },
      },
    ],
    [
      "paying for themselves and a member of a business: their own plan, which only they can cancel, and that the business includes it (41n)",
      view(own(), ["Iron Temple"]),
      { plan: "KWAZO Pro · Yearly", date: { label: "Renews", value: "13 Dec 2027" }, problem: null, note: "Iron Temple includes KWAZO for its members. Your own plan renews until you cancel it.", action: { kind: "manage", label: "Manage in Google Play", url: PLAY } },
    ],
    ["no end date", view(own({ periodEnd: null })), { plan: "KWAZO Pro · Yearly", date: null, problem: null, note: null, action: { kind: "manage", label: "Manage in Google Play", url: PLAY } }],
  ])("%s", (_name, v, expected) => {
    expect(subscriptionLines(v)).toEqual(expected);
  });

  it("the line about a business that includes it: two, three, bought elsewhere, a payment not taken; never for a plan already cancelled or a business on its free trial", () => {
    const note = (v: SubscriptionView) => subscriptionLines(v).note;
    const RENEWS = "Your own plan renews until you cancel it.";
    expect(note(view(own(), ["Iron Temple", "FitHub"]))).toBe(`Iron Temple and FitHub include KWAZO for their members. ${RENEWS}`);
    expect(note(view(own(), ["Iron Temple", "FitHub", "Yoga Loft"]))).toBe(`Iron Temple and 2 more include KWAZO for their members. ${RENEWS}`);
    expect(note(view(own({ from: "elsewhere" }), ["Iron Temple"]))).toBe(`Iron Temple includes KWAZO for its members. ${RENEWS} Managed where you bought it.`);
    expect(note(view(own({ status: "past_due" }), ["Iron Temple"]))).toBe(`Iron Temple includes KWAZO for its members. ${RENEWS}`);
    expect(note(view(own({ renews: false }), ["Iron Temple"]))).toBeNull();
    const [iron, fit] = view(own(), ["Iron Temple", "FitHub"]).businesses;
    if (iron === undefined || fit === undefined) throw new Error("two businesses");
    expect(note({ own: own(), businesses: [{ ...iron, onTrial: true }] })).toBeNull();
    expect(note({ own: own(), businesses: [{ ...iron, onTrial: true }, fit] })).toBe(`FitHub includes KWAZO for its members. ${RENEWS}`);
  });

  it("a business's member is never told about KWAZO Pro, nor about scans (Kd, 2026-12-13)", () => {
    const words = JSON.stringify(subscriptionLines(view(null, ["Iron Temple"])));
    expect(words).not.toMatch(/Pro|scan|15|7 /);
  });
});

describe("the Delete account box", () => {
  it.each([
    ["renewing on Google Play", view(own()), "Deleting your account doesn’t cancel KWAZO Pro. Google Play keeps charging you until you cancel it there.", "Cancel in Google Play"],
    ["a payment being retried still charges", view(own({ status: "past_due" })), "Deleting your account doesn’t cancel KWAZO Pro. Google Play keeps charging you until you cancel it there.", "Cancel in Google Play"],
    ["renewing on the App Store", view(own({ from: "app_store" })), "Deleting your account doesn’t cancel KWAZO Pro. The App Store keeps charging you until you cancel it there.", "Cancel in the App Store"],
  ])("warns: %s", (_name, v, words, label) => {
    expect(deleteWarning(v)).toMatchObject({ words, label });
  });

  it.each([
    ["free", view(null)],
    ["a member of a business", view(null, ["Iron Temple"])],
    ["already cancelled: nothing more is charged", view(own({ renews: false }))],
    ["bought elsewhere", view(own({ from: "elsewhere" }))],
    ["not read", null],
  ])("says nothing: %s", (_name, v) => {
    expect(deleteWarning(v)).toBeNull();
  });
});

describe("the Delete account box, the plan not read (round one's H1)", () => {
  it.each([
    ["android", "If you pay for KWAZO Pro in Google Play, deleting your account doesn’t cancel it. Cancel it in Google Play first.", "Open Google Play"],
    ["ios", "If you pay for KWAZO Pro in the App Store, deleting your account doesn’t cancel it. Cancel it in the App Store first.", "Open the App Store"],
  ])("%s", (os, words, label) => {
    expect(deleteWarningUnread(os)).toMatchObject({ words, label });
  });
});

// Each store in its own words (41l): Apple's account is the "Apple Account" (renamed from Apple ID in 2024), and an App
// Store purchase that waits is one waiting to be approved (Ask to Buy); Google Play's words are 21e-ii's and 21i-ii's,
// unchanged.
describe("the words that name the store (41l)", () => {
  it("each phone's store", () => {
    expect([sellerOfPhone("android"), sellerOfPhone("ios")]).toEqual(["google_play", "app_store"]);
    expect([sellerName("google_play"), sellerName("app_store")]).toEqual(["Google Play", "the App Store"]);
    expect(renewsLine(sellerName("app_store"))).toBe("Renews by itself until you cancel it in the App Store.");
  });

  it("KWAZO Pro's", () => {
    expect(proStoreWords("google_play")).toEqual({
      already: "This Google Play account already has KWAZO Pro. Press Restore purchases.",
      restoredNone: "No KWAZO Pro was found on this Google Play account.",
      receivedText: "Google Play has your payment. KWAZO Pro can take a minute to show here.",
      pendingText: "Google Play is waiting for your payment to go through. KWAZO Pro starts once it does.",
    });
    expect(proStoreWords("app_store")).toEqual({
      already: "This Apple Account already has KWAZO Pro. Press Restore purchases.",
      restoredNone: "No KWAZO Pro was found on this Apple Account.",
      receivedText: "The App Store has your payment. KWAZO Pro can take a minute to show here.",
      pendingText: "The App Store is waiting for your purchase to be approved. KWAZO Pro starts once it is.",
    });
  });

  it("the extra photo scans'", () => {
    expect(packStoreWords("google_play")).toEqual({
      none: "Extra scans aren’t sold to this Google Play account.",
      receivedText: "Google Play has your payment. Your scans can take a minute to show here.",
      pendingText: "Your scans are added once Google Play has your payment.",
      finishing: "Google Play is still finishing your last purchase. Check again in a minute.",
    });
    expect(packStoreWords("app_store")).toEqual({
      none: "Extra scans aren’t sold to this Apple Account.",
      receivedText: "The App Store has your payment. Your scans can take a minute to show here.",
      pendingText: "Your scans are added once your purchase is approved.",
      finishing: "The App Store is still finishing your last purchase. Check again in a minute.",
    });
  });

  it("Settings' Subscription part for a plan bought on an iPhone: managed in the App Store, wherever it is read", () => {
    const apple = "https://apps.apple.com/account/subscriptions";
    expect(subscriptionLines(view(own({ from: "app_store" })))).toEqual({
      plan: "KWAZO Pro · Yearly",
      date: { label: "Renews", value: "13 Dec 2027" },
      problem: null,
      note: null,
      action: { kind: "manage", label: "Manage in the App Store", url: apple },
    });
    expect(subscriptionLines(view(own({ from: "app_store", status: "past_due" })))).toMatchObject({
      problem: "The App Store couldn’t take your last payment. Update it to keep KWAZO Pro.",
      action: { kind: "manage", label: "Fix in the App Store", url: apple },
    });
    expect(deleteWarning(view(own({ from: "app_store" })))).toEqual({
      words: "Deleting your account doesn’t cancel KWAZO Pro. The App Store keeps charging you until you cancel it there.",
      label: "Cancel in the App Store",
      url: apple,
    });
  });
});

describe("the KWAZO Pro page", () => {
  it("lists Kd's seven lines, in his order", () => {
    expect(PRO_GIVES.map((g) => g.words)).toEqual([
      "AI-powered exercise form analysis for every workout",
      "Personalized running plans, pace analysis, and race predictions",
      "Up to 15 meal photo scans per day",
      "Personalized meal plans and meal recommendations",
      "Personalized daily goals and comprehensive nutrient tracking",
      "Save up to 50 workouts",
      "Comprehensive workout history",
    ]);
  });

  it.each([
    // Kd's prices: $69.99 against twelve months of $7.99 ($95.88) saves 27.0%.
    ["Kd's prices", 7.99, 69.99, 27],
    // India's own, as Google might set them: never rounded up past the truth.
    ["rupees", 649, 5699, 26],
    ["no saving", 10, 120, null],
    ["a year dearer than twelve months", 5, 70, null],
    ["a price that does not read", 0, 69.99, null],
  ])("the saving: %s", (_name, monthly, yearly, expected) => {
    expect(savingPercent(monthly, yearly)).toBe(expected);
  });

  it("Continue says the price and how often", () => {
    expect(continueLabel({ interval: "year", price: 69.99, priceText: "$69.99", perMonthText: "$5.83" })).toBe("Continue · $69.99 a year");
    expect(continueLabel({ interval: "month", price: 649, priceText: "₹649.00", perMonthText: null })).toBe("Continue · ₹649.00 a month");
  });

  it.each([
    ["yearly, renewing", own(), "Yearly. Renews on 13 Dec 2027."],
    ["monthly, cancelled", own({ interval: "month", renews: false }), "Monthly. Ends on 13 Dec 2027."],
    ["no end date", own({ periodEnd: null }), "Yearly."],
  ])("under 'You have KWAZO Pro': %s", (_name, o, expected) => {
    if (o === null) throw new Error("a plan is needed here");
    expect(haveLine(o)).toBe(expected);
  });

  it("a day, and names", () => {
    expect(dayText(END)).toBe("13 Dec 2027");
    expect(dayText("not a date")).toBeNull();
    expect(namesLine([])).toBe("");
  });
});
