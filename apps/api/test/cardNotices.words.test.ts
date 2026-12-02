// The email telling a cardholder their card was declined (ROADMAP 18d-iii-ii-a), as M3 words it: a card stopped as not
// valid or not accepted says so, never "no reason"; a decline nobody named never says the card cannot be charged again.
// No database.
import { describe, expect, it } from "vitest";
import { noticeLines } from "../src/modules/orgs/payments/cardNotices.js";

const gym = { country: "US", contactEmail: null, contactPhone: null };
const bill = { fee: null, ahead: false };
const charge = (code: string | null) => ({
  amountMinor: 2500,
  currency: "USD",
  brand: "VISA",
  last4: "1111",
  code,
  on: "2026-12-01",
  nextTryOn: null,
  newer: false,
  holderName: "Gina Ortiz",
  forName: null,
});

describe("the decline email's reason and next step, by Square's answer", () => {
  it.each([
    ["PAN_FAILURE", "Your Visa ending in 1111 was declined on December 1. The card is not valid or not accepted.", "This card cannot be charged again."],
    ["UNSUPPORTED_CARD_BRAND", "Your Visa ending in 1111 was declined on December 1. The card is not valid or not accepted.", "This card cannot be charged again."],
    ["CARD_EXPIRED", "Your Visa ending in 1111 was declined on December 1. The card has expired.", "This card cannot be charged again."],
    [
      "SOMETHING_SQUARE_ADDED",
      "Your Visa ending in 1111 was declined on December 1. Your bank did not provide a reason for the decline, so we recommend contacting your bank for more information.",
      "We will not automatically retry this payment.",
    ],
    [
      null,
      "Your Visa ending in 1111 was declined on December 1. Your bank did not provide a reason for the decline, so we recommend contacting your bank for more information.",
      "We will not automatically retry this payment.",
    ],
    ["CARDHOLDER_INSUFFICIENT_PERMISSIONS", "Your Visa ending in 1111 was declined on December 1. Your bank has asked you to contact them.", "We will not automatically retry this payment."],
  ])("%s", (code, why, next) => {
    const lines = noticeLines("Iron Gym", gym, bill, charge(code));
    expect(lines.why).toBe(why);
    expect(lines.next).toBe(next);
  });
});
