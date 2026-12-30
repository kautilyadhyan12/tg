// The moment staff may try a declined card again: on the business's own calendar and in the clock it chose (33f-i).
import { describe, expect, it } from "vitest";
import { cardWaitWords } from "../src/modules/orgs/payments/cardCharges.js";

const from = (iso: string): { from: Date; brand: string; last4: string } => ({ from: new Date(iso), brand: "VISA", last4: "1111" });
const at = (iso: string, zone: string, clock: "12h" | "24h"): string | undefined =>
  /It can be charged from (.+)\. Nothing was charged\.$/.exec(cardWaitWords(from(iso), zone, clock))?.[1];

describe("when a declined card can be charged again", () => {
  it.each([
    ["the evening", "2026-10-24T23:15:00Z", "America/Chicago", "6:15 PM on 24 Oct", "18:15 on 24 Oct"],
    ["midnight is the new day", "2026-10-25T05:00:00Z", "America/Chicago", "12:00 AM on 25 Oct", "00:00 on 25 Oct"],
    ["noon", "2026-10-24T11:00:00Z", "Europe/London", "12:00 PM on 24 Oct", "12:00 on 24 Oct"],
    ["already tomorrow in India", "2026-10-24T18:45:00Z", "Asia/Kolkata", "12:15 AM on 25 Oct", "00:15 on 25 Oct"],
    ["the last minute of a year", "2027-01-01T05:59:00Z", "America/Chicago", "11:59 PM on 31 Dec", "23:59 on 31 Dec"],
  ])("%s", (_what, iso, zone, twelve, twentyFour) => {
    expect(at(iso, zone, "12h")).toBe(twelve);
    expect(at(iso, zone, "24h")).toBe(twentyFour);
  });

  it("the whole sentence", () => {
    expect(cardWaitWords(from("2026-10-24T23:15:00Z"), "America/Chicago", "12h")).toBe(
      "Visa ending 1111 was declined less than a day ago. Square recommends waiting 24 hours before retrying. It can be charged from 6:15 PM on 24 Oct. Nothing was charged.",
    );
  });
});
