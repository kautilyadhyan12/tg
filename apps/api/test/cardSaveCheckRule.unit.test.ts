// The rule that picks which cards a lost Save card press left switched on at Square (ROADMAP item 27, M8): a table over every
// class of card the follow-up can meet. THE WORST THING it could do is switch off the card a member uses; the first rows are
// that. The cases come from Square's own answer to ListCards in its test area (2026-12-03, `.cost/m8/probe-mark.mts`: a card
// with the press's mark, one with none, one with another press's mark) and from what a business does in its Dashboard.
import { describe, expect, it } from "vitest";
import type { SquareCard } from "@app/shared";
import { cardPressMark, cardsToStop } from "../src/modules/orgs/payments/cardSaveCheckRule.js";

const ACCOUNT = "MLPROBEACCOUNT1";
const PRESS_ID = "1c751125-26bf-4fb2-8689-e29a50de5bfc";
const MARK = cardPressMark(PRESS_ID);
const card = (id: string, over: Partial<SquareCard> = {}): SquareCard => ({
  id,
  card_brand: "VISA",
  last_4: "1111",
  exp_month: 12,
  exp_year: 2031,
  customer_id: "EQWHWD5TCN8WJ650VSBCR4FBTC",
  merchant_id: ACCOUNT,
  enabled: true,
  reference_id: MARK,
  ...over,
});
const none = new Set<string>();

describe("which cards a lost Save card press left on: switched off only when the press made them and nobody holds them", () => {
  it.each<[string, SquareCard[], ReadonlySet<string>, string[]]>([
    // The worst thing first: the card the member uses is never switched off.
    ["only the card on file, kept when the press was sent again", [card("ccof:kept")], new Set(["ccof:kept"]), []],
    ["the card on file and one the lost press made: the lost one alone", [card("ccof:kept", { reference_id: cardPressMark("0e9a3f43-8d1e-4b0f-9a52-7d1c2b3a4f5e") }), card("ccof:lost")], new Set(["ccof:kept"]), ["ccof:lost"]],
    ["the press's card, held by a record in another gym on the same Square account", [card("ccof:other-gym")], new Set(["ccof:other-gym"]), []],
    ["no cards: the press never reached Square", [], none, []],
    ["the press's card, nobody holds it", [card("ccof:lost")], none, ["ccof:lost"]],
    ["already switched off", [card("ccof:off", { enabled: false })], none, []],
    ["Square left out whether it is on: ListCards lists only cards that are on", [card("ccof:quiet", { enabled: undefined })], none, ["ccof:quiet"]],
    // Cards the press did not make.
    ["added by the business in its Square Dashboard a day earlier, with no mark", [card("ccof:dash", { reference_id: undefined })], none, []],
    ["made 16 minutes after the press by another press", [card("ccof:later", { reference_id: cardPressMark("6f1c0a2e-3b4d-4e5f-8a9b-0c1d2e3f4a5b") })], none, []],
    ["marked by the business's own system with the bare key, without our prefix", [card("ccof:bare", { reference_id: PRESS_ID })], none, []],
    ["marked with our prefix in other letters", [card("ccof:upper", { reference_id: MARK.toUpperCase() })], none, []],
    ["marked with the press's mark and more after it", [card("ccof:longer", { reference_id: `${MARK}-2` })], none, []],
    ["in another Square account", [card("ccof:elsewhere", { merchant_id: "MLSOMEONEELSE01" })], none, []],
    // Square merged the person's customer into another: the card is the member's, wherever Square has moved it.
    ["the press's card on the customer Square merged the person's into", [card("ccof:merged", { customer_id: "CMRGMERGEDINTO01" }), card("ccof:pat", { customer_id: "CMRGMERGEDINTO01", reference_id: undefined })], none, ["ccof:merged"]],
    // Square's own answer in its test area, 2026-12-03: three cards on one customer, one of them the press's.
    [
      "Square's test area: the press's card among one with no mark and one with another press's",
      [
        card("ccof:CA4SENJLrtQZh1CrLaoEj1-76KIoAg"),
        card("ccof:CA4SEMdahffu7bVB5Nb1axoFdhMoAg", { reference_id: undefined }),
        card("ccof:CA4SEDo47HRCGnwBkn5-OPp0SWIoAg", { reference_id: "kwazo-press:089a448e-69cf-41e1-bea7-64fad6c87635" }),
      ],
      none,
      ["ccof:CA4SENJLrtQZh1CrLaoEj1-76KIoAg"],
    ],
  ])("%s", (_name, listed, held, stopped) => {
    expect(cardsToStop(listed, { mark: MARK, accountId: ACCOUNT, held })).toEqual(stopped);
  });

  it("the mark is the press's own key, and fits Square's 128 characters", () => {
    expect(MARK).toBe(`kwazo-press:${PRESS_ID}`);
    expect(MARK.length).toBeLessThanOrEqual(128);
  });
});
