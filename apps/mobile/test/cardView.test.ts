import { describe, expect, it } from "vitest";
import { MEMBER_CARD_WORDS, cardAgreementWords, myCardViewSchema, type MyCardView } from "@app/shared";
import { askedCardStep, cardBox, cardExpiryLine, cardFact, cardsNotSavedLine, cardReadyToSave, cardRefusalLine, cardRemovedLine, cardSavedLine, removeCardLine, removeCardTitle, removeRefusalLine } from "../src/screens/gym/cardView";

// Card on file on My membership (20d): what the box shows for every answer the server can send. Each answer is read
// through the server's own shape.

const FORM = {
  environment: "sandbox",
  applicationId: "sandbox-sq0idb-AbCdEfGhIjKlMnOp",
  locationId: "LOCATIONIRON01",
  contact: { givenName: "Tara", familyName: "Shah", email: null, countryCode: "US" },
};
const CARD = {
  brand: "VISA",
  last4: "1111",
  expMonth: 12,
  expYear: 2028,
  expired: false,
  expiresThisMonth: false,
  expiryReminder: null,
  expiryReminderOn: null,
  savedAt: "2026-11-10T10:00:00.000Z",
  savedFrom: "app",
};

const view = (over: Record<string, unknown> = {}): MyCardView =>
  myCardViewSchema.parse({
    record: "own",
    state: "ready",
    card: null,
    earlierCard: null,
    paidBy: null,
    canSave: true,
    gymName: "Iron House",
    agreement: cardAgreementWords("Iron House"),
    form: FORM,
    ...over,
  });

describe("what the box shows", () => {
  it.each<[string, Record<string, unknown>, ReturnType<typeof cardBox>]>([
    ["no card, Square ready: Add card", {}, { kind: "none", line: null, button: "Add card" }],
    ["a card the server gives no word on: Update card, and ask the desk", { card: CARD }, { kind: "card", name: "Visa ending 1111", brand: "Visa", last4: "1111", expiry: "Expires 12/2028", expired: false, button: "Update card", remove: false, line: "To remove this card, ask the front desk." }],
    [
      "a card nothing is charged to: Update card and Remove card",
      { card: CARD, canRemove: true },
      { kind: "card", name: "Visa ending 1111", brand: "Visa", last4: "1111", expiry: "Expires 12/2028", expired: false, button: "Update card", remove: true, line: null },
    ],
    [
      "a membership renews on it: why it stays, no Remove card",
      { card: CARD, stays: "renews" },
      { kind: "card", name: "Visa ending 1111", brand: "Visa", last4: "1111", expiry: "Expires 12/2028", expired: false, button: "Update card", remove: false, line: "Your membership renews on this card, so it stays on file. Use Update card to change it, or ask the front desk." },
    ],
    [
      "a payment still to make: why it stays",
      { card: CARD, stays: "owed" },
      { kind: "card", name: "Visa ending 1111", brand: "Visa", last4: "1111", expiry: "Expires 12/2028", expired: false, button: "Update card", remove: false, line: "You have a payment still to make, so this card stays on file. Use Update card to change it, or ask the front desk." },
    ],
    [
      "it pays for one other person: named",
      { card: CARD, stays: "pays_for", paysFor: { names: ["Aarav Sharma"], more: 0 } },
      { kind: "card", name: "Visa ending 1111", brand: "Visa", last4: "1111", expiry: "Expires 12/2028", expired: false, button: "Update card", remove: false, line: "This card also pays for Aarav Sharma, so it stays on file. Use Update card to change it, or ask the front desk." },
    ],
    [
      "it pays for two: both named",
      { card: CARD, stays: "pays_for", paysFor: { names: ["Aarav Sharma", "Meera Sharma"], more: 0 } },
      { kind: "card", name: "Visa ending 1111", brand: "Visa", last4: "1111", expiry: "Expires 12/2028", expired: false, button: "Update card", remove: false, line: "This card also pays for Aarav Sharma and Meera Sharma, so it stays on file. Use Update card to change it, or ask the front desk." },
    ],
    [
      "it pays for five: two named, and how many more",
      { card: CARD, stays: "pays_for", paysFor: { names: ["Aarav Sharma", "Meera Sharma"], more: 3 } },
      { kind: "card", name: "Visa ending 1111", brand: "Visa", last4: "1111", expiry: "Expires 12/2028", expired: false, button: "Update card", remove: false, line: "This card also pays for Aarav Sharma, Meera Sharma and 3 more, so it stays on file. Use Update card to change it, or ask the front desk." },
    ],
    [
      "a card that stays where it cannot be updated in the app: the desk alone",
      { card: CARD, stays: "renews", canSave: false, form: null },
      { kind: "card", name: "Visa ending 1111", brand: "Visa", last4: "1111", expiry: "Expires 12/2028", expired: false, button: null, remove: false, line: "Your membership renews on this card, so it stays on file. Ask the front desk." },
    ],
    [
      "can remove, though a reason came with it: the reason wins",
      { card: CARD, canRemove: true, stays: "owed" },
      { kind: "card", name: "Visa ending 1111", brand: "Visa", last4: "1111", expiry: "Expires 12/2028", expired: false, button: "Update card", remove: false, line: "You have a payment still to make, so this card stays on file. Use Update card to change it, or ask the front desk." },
    ],
    [
      "an expired card: Expired, and Update card",
      { card: { ...CARD, expYear: 2025, expired: true } },
      { kind: "card", name: "Visa ending 1111", brand: "Visa", last4: "1111", expiry: "Expired 12/2025", expired: true, button: "Update card", remove: false, line: "To remove this card, ask the front desk." },
    ],
    [
      "a card saved on the gym's earlier Square account: add it again",
      { earlierCard: { brand: "MASTERCARD", last4: "4444" } },
      { kind: "none", line: "Mastercard ending 4444 was saved with the Square account Iron House used before. Add the card again.", button: "Add card" },
    ],
    ["somebody else pays: their card, no button", { paidBy: "Priya Sharma", canSave: false, form: null }, { kind: "paid_by", line: "Priya Sharma pays for you, so Priya Sharma’s card is used." }],
    ["a card, the gym no longer taking cards in the app: the card, no button", { card: CARD, canSave: false, form: null }, { kind: "card", name: "Visa ending 1111", brand: "Visa", last4: "1111", expiry: "Expires 12/2028", expired: false, button: null, remove: false, line: "To remove this card, ask the front desk." }],
    ["Square not connected yet: no box", { state: "connect", canSave: false, form: null }, null],
    ["the owner still choosing a location: no box", { state: "choose_location", canSave: false, form: null }, null],
    ["the gym not on a paid plan: no box", { canSave: false, form: null }, null],
    ["not one of Square's countries: no box", { state: "not_offered", canSave: false, form: null }, null],
    ["a record shared with somebody else: no box", { record: "shared", canSave: false, form: null }, null],
    ["no record on the list: no box", { record: "none", canSave: false, form: null }, null],
    ["a form missing though the server says yes: no Add card", { form: null }, null],
  ])("%s", (_name, over, expected) => {
    expect(cardBox(view(over))).toEqual(expected);
  });
});

describe("the box after Remove card", () => {
  it("stays on screen, with no button, to say the card went where cards cannot be added in the app", () => {
    expect(cardBox(view({ canSave: false, form: null }), true)).toEqual({ kind: "none", line: null, button: null });
    expect(cardBox(view({ canSave: false, form: null }), false)).toBeNull();
  });
});

describe("a refusal said to the member", () => {
  const GYM = "Iron House can’t save cards in the app right now. Ask at the front desk.";
  // Every code the save can answer (cards.ts, `cardRefusalOf` and its own refusals), with the server's words.
  it.each<[string, keyof typeof MEMBER_CARD_WORDS | "paid", string]>([
    ["card_not_ready", "not_ready", GYM],
    ["card_connection_refused", "connection_refused", GYM],
    ["card_processing_off", "processing_off", GYM],
    ["card_not_taken", "not_taken", GYM],
    ["card_contact_refused", "contact_refused", "Square didn’t accept the email address or phone number the gym has for you. Ask at the front desk to check them."],
    ["card_customer_gone", "customer_gone", "Square didn’t save this card. Type the card again."],
    ["card_merged_away", "merged_away", "Square didn’t save this card. Type the card again."],
    ["card_paid_by_payer", "paid", "Somebody else pays for you now, so their card is used."],
    ["card_declined", "declined", MEMBER_CARD_WORDS.declined],
    ["card_invalid", "invalid", MEMBER_CARD_WORDS.invalid],
    ["card_expired", "expired", MEMBER_CARD_WORDS.expired],
    ["card_not_supported", "not_supported", MEMBER_CARD_WORDS.not_supported],
    ["card_verification", "verification", MEMBER_CARD_WORDS.verification],
    ["card_form_expired", "form_expired", MEMBER_CARD_WORDS.form_expired],
    ["card_not_saved", "not_saved", MEMBER_CARD_WORDS.not_saved],
    ["card_square_unavailable", "square_unavailable", MEMBER_CARD_WORDS.square_unavailable],
    ["card_agreement_changed", "agreement_changed", MEMBER_CARD_WORDS.agreement_changed],
    ["card_not_your_record", "not_your_card", MEMBER_CARD_WORDS.not_your_card],
  ])("%s", (code, key, expected) => {
    const server = key === "paid" ? "Somebody else on your list pays for this person, so their card is used." : MEMBER_CARD_WORDS[key];
    const said = cardRefusalLine(code, server, "Iron House");
    expect(said).toBe(expected);
    // Nothing a member is told sends them to the desk's own screens.
    expect(said).not.toMatch(/\bEdit\b|Settings|your customers|Your Square location|The owner/);
  });
});

describe("Remove card (20e)", () => {
  it("asks about the card shown, and says it went", () => {
    expect(removeCardTitle({ brand: "VISA", last4: "1111" })).toBe("Remove Visa ending 1111?");
    expect(removeCardLine("Iron House")).toBe("Iron House won’t be able to charge it. You can add a card again at any time.");
    expect(cardRemovedLine({ brand: "MASTERCARD", last4: "5100" })).toBe("Card removed: Mastercard ending 5100.");
  });

  it.each<[string, string, { line: string; final: boolean }]>([
    ["card_stays", "This card also pays for Aarav Sharma, so it stays on file. Ask the front desk.", { line: "This card also pays for Aarav Sharma, so it stays on file. Ask the front desk.", final: true }],
    ["card_changed", MEMBER_CARD_WORDS.card_changed, { line: MEMBER_CARD_WORDS.card_changed, final: true }],
    ["card_not_connected", "Iron House can’t change cards in the app right now. Ask the front desk.", { line: "Iron House can’t change cards in the app right now. Ask the front desk.", final: true }],
    ["card_paid_by_payer", "Priya Sharma pays for this person, so Priya Sharma's card is used.", { line: "Somebody else pays for you now, so their card is used.", final: true }],
    ["card_not_your_record", MEMBER_CARD_WORDS.not_your_card, { line: MEMBER_CARD_WORDS.not_your_card, final: true }],
    ["rate_limited", "Too many requests. Try again later.", { line: "Too many requests. Try again later.", final: false }],
  ])("a refusal %s", (code, server, expected) => {
    expect(removeRefusalLine(code, server, "Iron House")).toEqual(expected);
  });
});

describe("its words", () => {
  it("names the card saved and its expiry", () => {
    expect(cardSavedLine({ brand: "AMERICAN_EXPRESS", last4: "0005" })).toBe("Card saved: American Express ending 0005.");
    expect(cardSavedLine({ brand: "SOMETHING_NEW", last4: "1234" })).toBe("Card saved: Card ending 1234.");
    expect(cardExpiryLine({ expMonth: 3, expYear: 2027, expired: false })).toBe("Expires 03/2027");
  });

  it("Save card waits for Square's boxes, the tick, and nothing on its way", () => {
    expect(cardReadyToSave(true, true, false)).toBe(true);
    expect(cardReadyToSave(false, true, false)).toBe(false);
    expect(cardReadyToSave(true, false, false)).toBe(false);
    expect(cardReadyToSave(true, true, true)).toBe(false);
  });
});

describe("a card request's Add card (20l): what My membership does once the card is read", () => {
  // Every class of answer: Add card opens only where the box itself would offer it.
  const cases: [string, Record<string, unknown>, "add" | "box" | "off"][] = [
    ["no card, can save", {}, "add"],
    ["no card, a card kept for the place's earlier Square account", { earlierCard: { brand: "VISA", last4: "4242" } }, "add"],
    ["a card on file", { card: CARD }, "box"],
    ["an expired card on file", { card: { ...CARD, expired: true } }, "box"],
    ["somebody else pays", { paidBy: "Priya Sharma", canSave: false, form: null }, "box"],
    ["somebody else pays, though saving is offered", { paidBy: "Priya Sharma" }, "box"],
    ["the place takes no cards in the app", { state: "not_offered", canSave: false, form: null }, "off"],
    ["Square not connected yet", { state: "connect", canSave: false, form: null }, "off"],
    ["Square's location not chosen yet", { state: "choose_location", canSave: false, form: null }, "off"],
    ["saving switched off, no card", { canSave: false }, "off"],
    ["no form to draw, no card", { form: null }, "off"],
    ["a shared record", { record: "shared", canSave: false, form: null }, "box"],
    ["no record of their own", { record: "none", canSave: false, form: null }, "box"],
  ];
  it.each(cases)("%s", (_name, over, step) => {
    expect(askedCardStep(view(over))).toBe(step);
  });

  it("the line where none can be added", () => {
    expect(cardsNotSavedLine("Iron House")).toBe("Iron House can’t save cards in the app right now. Ask at the front desk.");
    expect(cardRefusalLine("card_not_ready", "Square isn't ready", "Iron House")).toBe(cardsNotSavedLine("Iron House"));
  });
});

describe("the Card line's one fact on My membership (44b)", () => {
  it.each<[string, Record<string, unknown>, ReturnType<typeof cardFact>]>([
    ["a card on file", { card: CARD }, { text: "Visa ending 1111", waits: false }],
    ["an expired one waits for the person", { card: { ...CARD, expired: true } }, { text: "Visa ending 1111 · expired", waits: true }],
    ["none yet", {}, { text: "None", waits: false }],
    ["one saved in the business's earlier Square account is to add again", { earlierCard: { brand: "VISA", last4: "4242" } }, { text: "None", waits: true }],
    ["somebody else's card is used: Payments says who pays, so no line", { paidBy: "Priya Sharma" }, null],
    ["the business takes no cards here: no line", { state: "not_offered", canSave: false, form: null }, null],
    ["a record that is not theirs alone: no line", { record: "shared" }, null],
  ])("%s", (_name, over, fact) => {
    expect(cardFact(view(over))).toEqual(fact);
  });
});
