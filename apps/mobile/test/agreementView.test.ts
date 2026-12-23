// The Membership agreement page's words (ROADMAP Stage 5 item 20c): what My membership, the copy and the desk say.
import { describe, expect, it } from "vitest";
import { MY_AGREEMENTS_TO_SIGN_MAX, MY_AGREEMENT_WORDS, myAgreementResponseSchema } from "@app/shared";
import { agreementFact, agreementNotRead, agreementsAskLine, copyLine, notInAppLine, termsHeading } from "../src/screens/gym/agreementView";
import { dayText } from "../src/screens/gym/membershipView";

const page = (over: Record<string, unknown>) =>
  myAgreementResponseSchema.parse({
    gymId: "1c2d3e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f",
    membershipId: "11111111-1111-4111-8111-111111111111",
    gymName: "Iron House",
    timezone: "Europe/London",
    membershipName: "Gold Monthly",
    state: "none",
    why: null,
    agreement: null,
    facts: null,
    factsKey: null,
    signed: null,
    ...over,
  });

describe("My membership's agreement line", () => {
  const row = (over: Partial<Parameters<typeof agreementFact>[0]>) => agreementFact({ state: "to_sign", signedOn: null, signedName: null, view: false, why: null, ...over }, dayText);
  it("one fact a state, opening its page to sign only where it can be signed here, and to read only where it may be read", () => {
    expect(row({ state: "signed", signedOn: "2026-11-07", signedName: "Maya Patel", view: true })).toEqual({ text: "Signed 7 Nov 2026", waits: false, opens: "View" });
    // Not opened here: who signed it is said on the line.
    expect(row({ state: "signed", signedOn: "2026-11-07", signedName: "Maya Patel", view: false })).toEqual({ text: "Signed 7 Nov 2026 as Maya Patel", waits: false, opens: null });
    expect(row({ state: "to_sign" })).toEqual({ text: "To sign", waits: true, opens: "Sign" });
    expect(row({ state: "at_desk" })).toEqual({ text: "Sign it at the front desk.", waits: true, opens: null });
  });

  it("a membership signed at the front desk says why where the app knows it", () => {
    expect(row({ state: "at_desk", why: "minor" }).text).toBe(MY_AGREEMENT_WORDS.minor);
    expect(row({ state: "at_desk", why: "paid_by_other" }).text).toBe(MY_AGREEMENT_WORDS.paid_by_other);
  });
});

describe("the page's other words", () => {
  it("says what became of the copy", () => {
    expect(copyLine("sent", "Iron House")).toBe("A copy was emailed to you.");
    expect(copyLine("no_email", "Iron House")).toBe("Iron House has no email address for you, so no copy was emailed.");
    expect(copyLine("blocked", "Iron House")).toBe("Your copy couldn't be emailed. Ask Iron House to send it to you.");
    expect(copyLine("failed", "Iron House")).toBe("Your copy couldn't be emailed. Ask Iron House to send it to you.");
  });

  it("says why there is nothing to sign here", () => {
    expect(notInAppLine(page({ state: "at_desk", why: "paid_by_other" }))).toBe(MY_AGREEMENT_WORDS.paid_by_other);
    expect(notInAppLine(page({ state: "at_desk", why: "minor" }))).toBe(MY_AGREEMENT_WORDS.minor);
    expect(notInAppLine(page({ state: "none" }))).toBe("There is nothing to sign for this membership.");
  });

  it("the card's one ask for several names the first and the rest", () => {
    expect(agreementsAskLine("Iron House", ["Gold Monthly", "Day pass"])).toBe("Iron House asks you to sign the agreements for Gold Monthly and Day pass.");
    expect(agreementsAskLine("Iron House", ["Gold Monthly", "Day pass", "10-class pack"])).toBe("Iron House asks you to sign the agreements for Gold Monthly and 2 more.");
    // The server sends ten at most: past that the true number is not known.
    const ten = Array.from({ length: MY_AGREEMENTS_TO_SIGN_MAX }, (_, i) => `Plan ${String(i + 1)}`);
    expect(agreementsAskLine("Iron House", ten)).toBe("Iron House asks you to sign the agreements for Plan 1 and more.");
  });

  it("names the terms by the agreement's own name where it has one", () => {
    expect(termsHeading("Iron House", null)).toBe("Iron House’s terms");
    expect(termsHeading("Iron House", "Class pass terms")).toBe("Class pass terms");
  });

  it("a page it could not read: no Try again where the membership is not theirs", () => {
    expect(agreementNotRead(404)).toBe("We couldn't find this membership.");
    expect(agreementNotRead(null)).toBe("We couldn't load the agreement. Check your connection and try again.");
    expect(agreementNotRead("other")).toBe("We couldn't load the agreement. Please try again.");
  });
});
