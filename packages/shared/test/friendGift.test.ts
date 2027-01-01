// REFER A FRIEND: THE FRIEND'S GIFT (spec Part 3 §16.3; ROADMAP 20e-ii-b-i): which state a
// friend's gift is in, over every class of case, and the line staff read on the lead. Every
// sentence here was written by hand from what happened to the person, not from the code.
import { describe, expect, it } from "vitest";
import { friendGiftLine, friendGiftState, leadMatchLine, type FriendGiftFacts } from "../src/index.js";

const MEMBERSHIPS = { forMemberships: true, forProducts: false, words: "20% off their first membership payment" };
const PRODUCTS = { forMemberships: false, forProducts: true, words: "10% off products sold at the desk" };
const BOTH = { forMemberships: true, forProducts: true, words: "15% off memberships and products" };
const facts = (over: Partial<FriendGiftFacts> = {}): FriendGiftFacts => ({ memberBefore: false, given: null, skipped: null, gift: MEMBERSHIPS, ...over });

describe("friendGiftState: every class of case", () => {
  const cases: [string, FriendGiftFacts, ReturnType<typeof friendGiftState>][] = [
    ["new friend, gift for memberships", facts(), { state: "to_give", ...MEMBERSHIPS, skipped: null }],
    ["new friend, gift for products", facts({ gift: PRODUCTS }), { state: "to_give", ...PRODUCTS, skipped: null }],
    [
      "new friend, a membership added without it",
      facts({ skipped: { on: "Gold Monthly", day: "2026-10-15", by: "Priya Desk" } }),
      { state: "to_give", ...MEMBERSHIPS, skipped: { on: "Gold Monthly", day: "2026-10-15", by: "Priya Desk" } },
    ],
    ["given once", facts({ given: { on: "Gold Monthly", day: "2026-10-15" } }), { state: "given", on: "Gold Monthly", day: "2026-10-15" }],
    // Given is said even where the offer has since lost its gift, or they were a member before.
    ["given, the gift gone since", facts({ given: { on: "Protein bar", day: "2026-10-16" }, gift: null }), { state: "given", on: "Protein bar", day: "2026-10-16" }],
    ["given, and a member before", facts({ given: { on: "Gold Monthly", day: "2026-10-15" }, memberBefore: true }), { state: "given", on: "Gold Monthly", day: "2026-10-15" }],
    ["a member before the invite", facts({ memberBefore: true }), { state: "member_before" }],
    ["a member before, and no gift", facts({ memberBefore: true, gift: null }), { state: "member_before" }],
    ["no gift that can be used today", facts({ gift: null }), { state: "no_gift" }],
  ];
  it.each(cases)("%s", (_name, input, want) => {
    expect(friendGiftState(input)).toEqual(want);
  });
});

describe("friendGiftLine: what staff read on the lead", () => {
  it.each([
    [{ state: "given", on: "Gold Monthly", day: "2026-10-05" } as const, "Friend's gift given on Gold Monthly, 5 Oct 2026."],
    [{ state: "member_before" } as const, "No friend's gift: Tara was already on your list before they were invited."],
    [{ state: "no_gift" } as const, "No friend's gift: Refer a friend has no friend's gift that can be used today."],
    [{ state: "to_give", ...MEMBERSHIPS, skipped: null } as const, "Friend's gift (20% off their first membership payment): filled in when Tara's membership is added."],
    [
      { state: "to_give", ...MEMBERSHIPS, skipped: { on: "Day pass", day: "2026-10-15", by: "Priya Desk" } } as const,
      "Tara has not had the friend's gift yet (20% off their first membership payment). It was not used when Priya Desk added Tara's Day pass on 15 Oct 2026. It will be filled in again when Tara's next membership is added.",
    ],
    [
      { state: "to_give", ...BOTH, skipped: { on: "Day pass", day: "2026-10-15", by: null } } as const,
      "Tara has not had the friend's gift yet (15% off memberships and products). It was not used when Tara's Day pass was added on 15 Oct 2026. It will be filled in again when Tara's next membership is added or they buy at Sell.",
    ],
    [{ state: "to_give", ...PRODUCTS, skipped: { on: "Day pass", day: "2026-10-15", by: null } } as const, "Friend's gift (10% off products sold at the desk): filled in when Tara buys something at Sell."],
    [{ state: "to_give", ...BOTH, skipped: null } as const, "Friend's gift (15% off memberships and products): filled in when Tara's membership is added or they buy at Sell."],
  ])("%j", (gift, line) => {
    expect(friendGiftLine(gift, "Tara")).toBe(line);
  });
});

describe("leadMatchLine: Add member's line about the lead", () => {
  const lead = { id: "11111111-1111-4111-8111-111111111111", fullName: "Tara Shah", sameName: true, invitedBy: null, friendGift: null };
  it.each([
    [lead, "Tara Shah is in Leads. Adding them marks them Joined."],
    [{ ...lead, invitedBy: { name: "Maya Patel", member: true } }, "Tara Shah is in Leads, invited by Maya Patel. Adding them marks them Joined."],
    [{ ...lead, invitedBy: { name: "Maya Patel", member: false } }, "Tara Shah is in Leads, invited by Maya Patel, who is no longer a member. Adding them marks them Joined."],
    [{ ...lead, invitedBy: { name: null, member: false } }, "Tara Shah is in Leads, invited by a member who has since deleted their account. Adding them marks them Joined."],
    [{ ...lead, fullName: "Tara", sameName: false }, "Tara in Leads has this email or phone."],
  ])("%#", (match, line) => {
    expect(leadMatchLine(match)).toBe(line);
    expect(leadMatchLine(match, "client")).toBe(line.replace("a member", "a client"));
  });
});
