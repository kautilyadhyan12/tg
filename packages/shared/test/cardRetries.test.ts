// A declined card tried again (ROADMAP 18d-iii-ii-a), and stopped only when the card itself is finished (the money bugs'
// M3; Kd, 2026-11-20). The codes come from OUTSIDE this code: every error Square's CreatePayment page lists
// (developer.squareup.com/reference/square/payments-api/create-payment, read 2026-12-02 at API version 2026-11-18: 36
// codes), the four declines its ErrorCode page adds, each with Square's own sentence, and codes Square has never sent (a
// new one, Stripe's words, nothing). A card is stopped only for a named answer that says the card is finished; an answer
// that is not about the card never touches it; every other answer, one never seen before among them, lets staff try
// again and never the app by itself.
import { describe, expect, it } from "vitest";
import { CARD_RETRY, appCardRetry, appRetryDue, cardDeclineClassOf, staffCardRetry, type CardChargeTry, type CardDeclineClass } from "../src/index.js";

/** Square's sentence for each code; "…" where its sentence goes on. */
const SQUARE: readonly (readonly [string, string, CardDeclineClass])[] = [
  // A later try may cure it: the app tries again by itself.
  ["INSUFFICIENT_FUNDS", "The funding source has insufficient funds to cover the payment.", "later"],
  ["TRANSACTION_LIMIT", "The card issuer has determined the payment amount is either too high or too low. …", "later"],
  // The card itself is finished: no later try cures it.
  ["CARD_EXPIRED", "The card issuer declined the request because the card is expired.", "new_card"],
  ["EXPIRATION_FAILURE", "The card expiration date is either invalid or indicates that the card is expired.", "new_card"],
  ["INVALID_EXPIRATION", "The expiration date for the payment card is invalid. For example, it indicates a date in the past.", "new_card"],
  ["BAD_EXPIRATION", "The card expiration date is either missing or incorrectly formatted.", "new_card"],
  ["INVALID_ACCOUNT", "The issuer was not able to locate the account on record.", "new_card"],
  ["PAN_FAILURE", "The specified card number is invalid. For example, it is of incorrect length or is incorrectly formatted.", "new_card"],
  ["INVALID_CARD", "The credit card cannot be validated based on the provided details.", "new_card"],
  ["INVALID_CARD_DATA", "Generic error - the provided card data is invalid.", "new_card"],
  ["CARD_NOT_SUPPORTED", "The card is not supported either in the geographic region or by the merchant category code (MCC).", "new_card"],
  // Not about the card: the business's Square account or location, or what the app sent.
  ["CARD_PROCESSING_NOT_ENABLED", "The location provided in the API call is not enabled for credit card processing.", "not_card"],
  ["INSUFFICIENT_PERMISSIONS", "The Square account does not have the permissions to accept this payment. …", "not_card"],
  ["INVALID_LOCATION", "The Square account cannot take payments in the specified region. …", "not_card"],
  ["PAYMENT_LIMIT_EXCEEDED", "Square declined the request because the payment amount exceeded the processing limit for this merchant.", "not_card"],
  ["PAYMENT_SOURCE_NOT_ENABLED_FOR_TARGET", "The provided merchant or location is not enabled to accept the requested payment source.", "not_card"],
  ["CARD_TOKEN_EXPIRED", "The provided card token (nonce) has expired.", "not_card"],
  ["CARD_TOKEN_USED", "The provided card token (nonce) was already used to process the payment or refund.", "not_card"],
  ["INVALID_EMAIL_ADDRESS", "The provided email address is invalid.", "not_card"],
  ["INVALID_FEES", "The app_fee_money on a payment is too high.", "not_card"],
  ["INVALID_PHONE_NUMBER", "The provided phone number is invalid.", "not_card"],
  ["PAYMENT_AMOUNT_MISMATCH", "The payment was declined because there was a payment amount mismatch. …", "not_card"],
  // Everything else: the cardholder may clear it with their bank, so staff may try again; the app never by itself.
  ["GENERIC_DECLINE", "Square received a decline without any additional information. …", "bank"],
  ["CARDHOLDER_INSUFFICIENT_PERMISSIONS", "The card issuer has declined the transaction due to restrictions on where the card can be used.", "bank"],
  ["CARD_DECLINED_VERIFICATION_REQUIRED", "The payment card was declined with a request for additional verification.", "bank"],
  ["VOICE_FAILURE", "The card issuer declined the request because the issuer requires voice authorization from the cardholder.", "bank"],
  ["CVV_FAILURE", "The card issuer declined the request because the CVV value is invalid.", "bank"],
  ["ADDRESS_VERIFICATION_FAILURE", "The card issuer declined the request because the postal code is invalid.", "bank"],
  ["INVALID_POSTAL_CODE", "The postal code is incorrectly formatted.", "bank"],
  ["GIFT_CARD_AVAILABLE_AMOUNT", "Provides the available balance on a Square gift card when a gift card payment fails due to insufficient funds.", "bank"],
  // Card-present codes a card on file should never see: not named, so staff's to try.
  ["APPLE_TTP_PIN_TOKEN", "The payment was declined by the card issuer during an Apple Tap to Pay (TTP) transaction with a request for the card's PIN.", "bank"],
  ["INVALID_PIN", "The card issuer declined the request because the PIN is invalid.", "bank"],
  ["MANUALLY_ENTERED_PAYMENT_NOT_SUPPORTED", "The card must be swiped, tapped, or dipped. Payments attempted by manually entering the card number are declined.", "bank"],
  ["ALLOWABLE_PIN_TRIES_EXCEEDED", "The card has exhausted its available pin entry retries set by the card issuer. …", "bank"],
  ["CHIP_INSERTION_REQUIRED", "The card issuer requires that the card be read using a chip reader.", "bank"],
  // Square's own fault, sent as a 503, which the app asks again before any code is read; were it ever filed as a card
  // problem, it is still not the card's.
  ["TEMPORARY_ERROR", "A temporary internal error occurred. You can safely retry your call using the same idempotency key.", "not_card"],
];

/** Declines on Square's ErrorCode page that its CreatePayment page does not list. */
const ERROR_CODE_PAGE: readonly (readonly [string, string, CardDeclineClass])[] = [
  ["ACCOUNT_UNUSABLE", "The account provided cannot carry out transactions.", "new_card"],
  ["UNSUPPORTED_CARD_BRAND", "The credit card provided is not from a supported issuer.", "new_card"],
  ["CARD_DECLINED", "The card was declined.", "bank"],
  ["CARD_DECLINED_CALL_ISSUER", "The payment card was declined with a request for the card holder to call the issuer.", "bank"],
];

/** Never named by the rule: staff's to try, never the app's, never a stop. */
const NEVER_SEEN: readonly (readonly [string, string, CardDeclineClass])[] = [
  ["UNKNOWN", "(what the app keeps for a FAILED payment with no code, or a code it could not read)", "bank"],
  ["SOMETHING_SQUARE_ADDED", "(a code Square might add)", "bank"],
  ["CARD_DECLINED_TEMPORARILY", "(another code Square might add)", "bank"],
  ["lost_card", "(Stripe's word, not Square's)", "bank"],
  ["READER_DECLINED", "(Square's card reader, never a card on file)", "bank"],
  ["BUYER_REFUSED_PAYMENT", "(a bank account, never a card)", "bank"],
  ["", "(nothing)", "bank"],
];

describe("cardDeclineClassOf: Square's own list of answers", () => {
  it("covers every code CreatePayment lists", () => {
    expect(SQUARE).toHaveLength(36);
    expect(new Set(SQUARE.map(([code]) => code)).size).toBe(36);
  });
  it.each([...SQUARE, ...ERROR_CODE_PAGE, ...NEVER_SEEN])("%s (%s) → %s", (code, _meaning, expected) => {
    expect(cardDeclineClassOf(code)).toBe(expected);
  });
});

const CARD = "ccof:card-a";
const NEW_CARD = "ccof:card-b";
const at = (iso: string) => new Date(iso);
const declined = (iso: string, day: string, code: string, over: Partial<CardChargeTry> = {}): CardChargeTry => ({
  cardId: CARD,
  outcome: "declined",
  code,
  bySchedule: true,
  startedAt: at(iso),
  day,
  ...over,
});

describe("what follows each kind of answer, for every code", () => {
  // One decline on 23 Oct at 11:00; staff look an hour later and two days later. A `not_card` answer is ended as refused
  // by the charge itself and never kept as a decline (`cardCharges.ts`); one kept so before 2026-12-02 is staff's.
  const one = (code: string) => [declined("2026-10-23T11:00:00Z", "2026-10-23", code)];
  const soon = at("2026-10-23T12:00:00Z");
  const later = at("2026-10-25T12:00:00Z");
  it.each([...SQUARE, ...ERROR_CODE_PAGE, ...NEVER_SEEN])("%s (%s): what %s allows", (code, _meaning, kind) => {
    const app = appCardRetry(one(code), CARD, false);
    const staffSoon = staffCardRetry(one(code), CARD, false, soon);
    const staffLater = staffCardRetry(one(code), CARD, false, later);
    switch (kind) {
      case "later":
        expect(app).toEqual({ kind: "on", day: "2026-10-26", notBefore: at("2026-10-24T11:00:00Z") });
        expect(staffSoon).toEqual({ kind: "wait", from: at("2026-10-24T11:00:00Z") });
        expect(staffLater).toEqual({ kind: "yes" });
        break;
      case "new_card":
        expect(app).toEqual({ kind: "no", why: "new_card" });
        expect(staffLater).toEqual({ kind: "no", why: "new_card" });
        break;
      case "bank":
      case "not_card":
        expect(app).toEqual({ kind: "no", why: "bank" });
        expect(staffSoon).toEqual({ kind: "wait", from: at("2026-10-24T11:00:00Z") });
        expect(staffLater).toEqual({ kind: "yes" });
        break;
    }
  });
});

describe("appCardRetry: when the app charges a declined card by itself", () => {
  it("a bill never charged is the first try", () => {
    expect(appCardRetry([], CARD, false)).toEqual({ kind: "first" });
  });

  it("not enough money: tried again 3 days after the first decline, then 7, then never", () => {
    const one = [declined("2026-10-23T11:00:00Z", "2026-10-23", "INSUFFICIENT_FUNDS")];
    expect(appCardRetry(one, CARD, false)).toEqual({ kind: "on", day: "2026-10-26", notBefore: at("2026-10-24T11:00:00Z") });
    const two = [...one, declined("2026-10-26T11:00:00Z", "2026-10-26", "INSUFFICIENT_FUNDS")];
    expect(appCardRetry(two, CARD, false)).toEqual({ kind: "on", day: "2026-10-30", notBefore: at("2026-10-27T11:00:00Z") });
    const three = [...two, declined("2026-10-30T11:00:00Z", "2026-10-30", "INSUFFICIENT_FUNDS")];
    expect(appCardRetry(three, CARD, false)).toEqual({ kind: "no", why: "tried_out" });
  });

  it("a staff press counts among the three", () => {
    const tries = [
      declined("2026-10-23T11:00:00Z", "2026-10-23", "INSUFFICIENT_FUNDS"),
      declined("2026-10-24T15:00:00Z", "2026-10-24", "INSUFFICIENT_FUNDS", { bySchedule: false }),
      declined("2026-10-26T11:00:00Z", "2026-10-26", "INSUFFICIENT_FUNDS"),
    ];
    expect(appCardRetry(tries, CARD, false)).toEqual({ kind: "no", why: "tried_out" });
  });

  it.each([
    ["GENERIC_DECLINE", "bank"],
    ["CARD_DECLINED_CALL_ISSUER", "bank"],
    ["CARD_EXPIRED", "new_card"],
    ["INVALID_ACCOUNT", "new_card"],
    ["CARD_DECLINED_TEMPORARILY", "bank"],
    ["PAYMENT_LIMIT_EXCEEDED", "bank"],
  ])("after %s the app never tries again (%s)", (code, why) => {
    expect(appCardRetry([declined("2026-10-23T11:00:00Z", "2026-10-23", code)], CARD, false)).toEqual({ kind: "no", why });
  });

  it("after a later decline that the bank says is for good, never again, even if an earlier one could have been", () => {
    const tries = [declined("2026-10-23T11:00:00Z", "2026-10-23", "CARD_EXPIRED"), declined("2026-10-24T15:00:00Z", "2026-10-24", "INSUFFICIENT_FUNDS")];
    expect(appCardRetry(tries, CARD, false)).toEqual({ kind: "no", why: "new_card" });
  });

  it("a card stopped by another bill's decline is never tried, not even for a bill's first try", () => {
    expect(appCardRetry([declined("2026-10-23T11:00:00Z", "2026-10-23", "INSUFFICIENT_FUNDS")], CARD, true)).toEqual({ kind: "no", why: "new_card" });
    expect(appCardRetry([], CARD, true)).toEqual({ kind: "no", why: "new_card" });
  });

  it("a card saved since the decline is staff's to charge, not the app's", () => {
    expect(appCardRetry([declined("2026-10-23T11:00:00Z", "2026-10-23", "INSUFFICIENT_FUNDS")], NEW_CARD, false)).toEqual({ kind: "no", why: "card_changed" });
  });

  it.each([
    ["charging", null],
    ["refused", "refused"],
    ["unanswered", "gone"],
    ["taken but not recorded", "not_recorded"],
    ["paid", "paid"],
  ] as const)("a newest charge %s ends the app's own tries", (_what, outcome) => {
    const tries = [
      declined("2026-10-23T11:00:00Z", "2026-10-23", "INSUFFICIENT_FUNDS"),
      { ...declined("2026-10-24T15:00:00Z", "2026-10-24", "INSUFFICIENT_FUNDS"), outcome, code: null },
    ];
    expect(appCardRetry(tries, CARD, false)).toEqual({ kind: "no", why: "not_declined" });
  });

  it("is due from its day and a whole day after the last decline, never sooner", () => {
    const retry = appCardRetry([declined("2026-10-23T11:00:00Z", "2026-10-23", "INSUFFICIENT_FUNDS")], CARD, false);
    expect(appRetryDue(retry, "2026-10-25", at("2026-10-25T18:00:00Z"))).toBe(false);
    expect(appRetryDue(retry, "2026-10-26", at("2026-10-26T12:00:00Z"))).toBe(true);
    // A staff press late on the 25th: the app waits a whole day after it.
    const pressed = appCardRetry(
      [declined("2026-10-23T11:00:00Z", "2026-10-23", "INSUFFICIENT_FUNDS"), declined("2026-10-26T03:00:00Z", "2026-10-25", "INSUFFICIENT_FUNDS", { bySchedule: false })],
      CARD,
      false,
    );
    expect(pressed).toEqual({ kind: "on", day: "2026-10-30", notBefore: at("2026-10-27T03:00:00Z") });
    expect(appRetryDue({ kind: "first" }, "2026-10-26", at("2026-10-26T12:00:00Z"))).toBe(false);
  });
});

describe("staffCardRetry: when staff may charge a declined card again", () => {
  const now = at("2026-10-25T12:00:00Z");
  it("never charged, or declined more than a day ago for a reason the bank can clear: yes", () => {
    expect(staffCardRetry([], CARD, false, now)).toEqual({ kind: "yes" });
    expect(staffCardRetry([declined("2026-10-23T11:00:00Z", "2026-10-23", "GENERIC_DECLINE")], CARD, false, now)).toEqual({ kind: "yes" });
    expect(staffCardRetry([declined("2026-10-23T11:00:00Z", "2026-10-23", "INSUFFICIENT_FUNDS")], CARD, false, now)).toEqual({ kind: "yes" });
  });
  it("declined less than a day ago: from a day after it", () => {
    expect(staffCardRetry([declined("2026-10-25T02:00:00Z", "2026-10-24", "GENERIC_DECLINE")], CARD, false, now)).toEqual({ kind: "wait", from: at("2026-10-26T02:00:00Z") });
  });
  it.each(["CARD_EXPIRED", "INVALID_ACCOUNT", "PAN_FAILURE", "UNSUPPORTED_CARD_BRAND"])("after %s: never this card", (code) => {
    expect(staffCardRetry([declined("2026-10-20T11:00:00Z", "2026-10-20", code)], CARD, false, now)).toEqual({ kind: "no", why: "new_card" });
  });
  it.each(["CARDHOLDER_INSUFFICIENT_PERMISSIONS", "CARD_DECLINED_TEMPORARILY", "UNKNOWN", "INVALID_LOCATION"])("after %s: yes, a day on (problem 2: contact the bank, then charge again)", (code) => {
    expect(staffCardRetry([declined("2026-10-20T11:00:00Z", "2026-10-20", code)], CARD, false, now)).toEqual({ kind: "yes" });
  });
  it("a decline kept with no code at all is staff's, never a stop", () => {
    expect(staffCardRetry([declined("2026-10-20T11:00:00Z", "2026-10-20", "", { code: null })], CARD, false, now)).toEqual({ kind: "yes" });
    expect(appCardRetry([declined("2026-10-20T11:00:00Z", "2026-10-20", "INSUFFICIENT_FUNDS"), declined("2026-10-21T11:00:00Z", "2026-10-21", "", { code: null })], CARD, false)).toEqual({
      kind: "no",
      why: "not_declined",
    });
  });
  it("a refusal (not about the card) is not a decline: staff may charge at once, and it counts against nothing", () => {
    const refused: CardChargeTry = { ...declined("2026-10-25T11:30:00Z", "2026-10-25", "PAYMENT_LIMIT_EXCEEDED"), outcome: "refused" };
    expect(staffCardRetry([refused, refused, refused], CARD, false, now)).toEqual({ kind: "yes" });
  });
  it("three declines of this card for this bill: no more; another card starts again", () => {
    const tries = ["2026-10-20", "2026-10-21", "2026-10-22"].map((day) => declined(`${day}T11:00:00Z`, day, "GENERIC_DECLINE", { bySchedule: false }));
    expect(tries).toHaveLength(CARD_RETRY.tries);
    expect(staffCardRetry(tries, CARD, false, now)).toEqual({ kind: "no", why: "tried_out" });
    expect(staffCardRetry(tries, NEW_CARD, false, now)).toEqual({ kind: "yes" });
  });
  it("a card stopped by another bill: never", () => {
    expect(staffCardRetry([], CARD, true, now)).toEqual({ kind: "no", why: "new_card" });
  });
});
