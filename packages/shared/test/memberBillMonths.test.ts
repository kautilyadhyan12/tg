// A membership's bills as a year of months (ROADMAP 33e-ii; spec Part 3 §17.15).
//
// THE WORST THING THIS COULD DO TO A REAL PERSON: a month says Paid while a bill in it is still owed, so nobody asks them
// for it, or staff tell them they are paid up when they are not. The first tests put a bill still owed in a month beside
// every other kind, in every order.
import { describe, expect, it } from "vitest";
import { CHARGEBACK_STATES, MEMBER_BILL_READS, billMonth, billMonths, billReads, billedOnceAYear, paymentAsks, type ChargebackState, type MemberBillRead } from "../src/index.js";

type Facts = Parameters<typeof billMonths>[0][number];
const refund = (reason: string, state: string | null = null) => ({ reason, square: state === null ? null : { state } });
const bill = (from: string, over: Partial<Facts> = {}): Facts => ({ covers: { from, to: from }, dueOn: from, state: "paid", refundedMinor: 0, payments: [{ refunds: [] }], ...over });

/** A bill of every kind a gym can have, as the server knows it, and the word it must say. */
const KINDS: { name: string; over: Partial<Facts>; reads: MemberBillRead; owed: boolean }[] = [
  { name: "paid", over: {}, reads: "paid", owed: false },
  { name: "due, nothing paid", over: { state: "due", payments: [] }, reads: "due", owed: true },
  { name: "due, part paid", over: { state: "due" }, reads: "due", owed: true },
  { name: "overdue, nothing paid", over: { state: "overdue", payments: [] }, reads: "overdue", owed: true },
  { name: "overdue, part paid", over: { state: "overdue" }, reads: "overdue", owed: true },
  // Square can give back part of a payment on a bill the rest of which was never paid.
  { name: "due, and the part paid is being refunded", over: { state: "due", refundedMinor: 2000, payments: [{ refunds: [refund("other", "pending")] }] }, reads: "due", owed: true },
  { name: "overdue, and the part paid went back", over: { state: "overdue", refundedMinor: 2000, payments: [{ refunds: [refund("other", "completed")] }] }, reads: "overdue", owed: true },
  { name: "overdue, and the part paid was lost to a chargeback", over: { state: "overdue", refundedMinor: 2000, payments: [{ refunds: [refund("chargeback")] }] }, reads: "overdue", owed: true },
  { name: "part refunded", over: { refundedMinor: 1000, payments: [{ refunds: [refund("charged_too_much")] }] }, reads: "part_refunded", owed: false },
  { name: "part refunded, on its way", over: { refundedMinor: 1000, payments: [{ refunds: [refund("other", "pending")] }] }, reads: "refund_pending", owed: false },
  { name: "refunded in full", over: { state: "refunded", refundedMinor: 4500, payments: [{ refunds: [refund("leaving")] }] }, reads: "refunded", owed: false },
  { name: "refunded in full, on its way", over: { state: "refunded", refundedMinor: 4500, payments: [{ refunds: [refund("leaving", "pending")] }] }, reads: "refund_pending", owed: false },
  { name: "chargeback lost", over: { state: "refunded", refundedMinor: 4500, payments: [{ refunds: [refund("chargeback")] }] }, reads: "chargeback_lost", owed: false },
  { name: "voided", over: { state: "void", payments: [] }, reads: "void", owed: false },
];
const OWED: MemberBillRead[] = ["due", "overdue"];

describe("the worst thing: a month never hides a bill that is still owed", () => {
  for (const owed of KINDS.filter((k) => k.owed)) {
    for (const other of KINDS) {
      it(`${owed.name}, beside: ${other.name}`, () => {
        const pair = [bill("2026-12-07", owed.over), bill("2026-12-14", other.over)];
        for (const bills of [pair, [...pair].reverse(), [bill("2026-12-01"), ...pair, bill("2026-12-21"), bill("2026-12-28")]]) {
          const [month, ...rest] = billMonths(bills);
          expect(rest).toEqual([]);
          expect(month?.bills).toBe(bills.length);
          expect(OWED).toContain(month?.reads);
        }
      });
    }
  }

  it("the other way round: a month says a bill is owed only where one is", () => {
    const settled = KINDS.filter((k) => !k.owed).map((k, i) => bill(`2026-12-${String(i + 1).padStart(2, "0")}`, k.over));
    expect(OWED).not.toContain(billMonths(settled)[0]?.reads);
  });
});

describe("what a bill says", () => {
  for (const kind of KINDS) {
    it(`${kind.name}: ${kind.reads}`, () => {
      expect(billReads(bill("2026-12-10", kind.over))).toBe(kind.reads);
      // Alone in its month, the month says the same.
      expect(billMonths([bill("2026-12-10", kind.over)])).toEqual([{ month: "2026-12", bills: 1, reads: kind.reads, of: 1 }]);
    });
  }

  it("every word a bill can say is in the table above", () => {
    expect(new Set(KINDS.map((k) => k.reads))).toEqual(new Set(MEMBER_BILL_READS));
  });
});

describe("a month with several", () => {
  const says = (...overs: Partial<Facts>[]) => billMonths(overs.map((over, i) => bill(`2026-11-0${String(i + 1)}`, over)))[0];
  it("counts the ones to act on first", () => {
    expect(says({}, {}, {}, {})).toEqual({ month: "2026-11", bills: 4, reads: "paid", of: 4 });
    expect(says({}, {}, {}, { state: "due" })).toEqual({ month: "2026-11", bills: 4, reads: "due", of: 1 });
    expect(says({ state: "overdue" }, { state: "due" }, { state: "overdue" }, {})).toEqual({ month: "2026-11", bills: 4, reads: "overdue", of: 2 });
    expect(says({}, { state: "refunded", refundedMinor: 1 }, {})).toEqual({ month: "2026-11", bills: 3, reads: "refunded", of: 1 });
    // A voided bill asks for nothing: three paid and one voided is "3 paid", and the voided one is in the month's list.
    expect(says({}, {}, {}, { state: "void" })).toEqual({ month: "2026-11", bills: 4, reads: "paid", of: 3 });
    expect(says({ state: "void" }, { state: "void" })).toEqual({ month: "2026-11", bills: 2, reads: "void", of: 2 });
  });
});

describe("the month a bill stands in", () => {
  it("is the one its days start in, whatever day it is due", () => {
    // A year's end: 10 Dec to 9 Jan is December's, and a week from 29 December too.
    expect(billMonth({ covers: { from: "2026-12-10", to: "2027-01-09" }, dueOn: "2026-12-10" })).toBe("2026-12");
    expect(billMonth({ covers: { from: "2026-12-29", to: "2027-01-04" }, dueOn: "2026-12-29" })).toBe("2026-12");
    expect(billMonth({ covers: { from: "2027-01-01", to: "2027-01-31" }, dueOn: "2026-12-31" })).toBe("2027-01");
    // The part month before the business's own billing day (18y), and the whole one after it, in one month.
    const joined = [bill("2026-12-28", { covers: { from: "2026-12-28", to: "2027-01-04" } }), bill("2027-01-05", { covers: { from: "2027-01-05", to: "2027-02-04" } })];
    expect(billMonths(joined).map((m) => m.month)).toEqual(["2026-12", "2027-01"]);
    // One bill for a whole membership has no days: the day it is due.
    expect(billMonth({ covers: null, dueOn: "2026-03-02" })).toBe("2026-03");
  });

  it("the months come oldest first, whatever order the bills are in, and one with no bill is not sent", () => {
    const months = billMonths([bill("2027-01-05"), bill("2025-11-05"), bill("2026-03-05"), bill("2025-02-05")]);
    expect(months.map((m) => m.month)).toEqual(["2025-02", "2025-11", "2026-03", "2027-01"]);
    expect(billMonths([])).toEqual([]);
  });
});

describe("a payment that still asks something of staff, on a bill that says Paid", () => {
  const chargeback = (state: ChargebackState, stops: boolean) => ({ id: "c", amountMinor: 1, currency: "GBP", state, reason: null, dueOn: null, duePassed: false, card: null, stops, chargesStartedOn: null, stillPaused: false, staffPaused: false });
  type CardRefund = NonNullable<Parameters<typeof paymentAsks>[0]["cardRefund"]>;
  const refund = (over: Partial<CardRefund> = {}): CardRefund => ({ amountMinor: 1, on: "2026-10-01", lost: false, ...over }) as CardRefund;

  it("every chargeback, while it stops charges or has not been decided for the gym", () => {
    const says = (stops: boolean) => Object.fromEntries(CHARGEBACK_STATES.map((state) => [state, paymentAsks({ cardRefund: null, chargebacks: [chargeback(state, stops)] })]));
    expect(says(true)).toEqual({
      INQUIRY_EVIDENCE_REQUIRED: "chargeback",
      INQUIRY_PROCESSING: "chargeback",
      INQUIRY_CLOSED: null,
      EVIDENCE_REQUIRED: "chargeback",
      PROCESSING: "chargeback",
      WON: null,
      LOST: "chargeback",
      ACCEPTED: "chargeback",
      UNKNOWN: "chargeback",
    });
    // Lost, and automatic charges resumed: nothing is left to do.
    expect(Object.entries(says(false)).filter(([, asks]) => asks === null).map(([state]) => state)).toEqual(["INQUIRY_CLOSED", "WON", "LOST", "ACCEPTED"]);
    expect(paymentAsks({ cardRefund: null, chargebacks: [chargeback("WON", false), chargeback("PROCESSING", true)] })).toBe("chargeback");
  });

  it("a refund Square has not answered or could not make, until staff say none is needed", () => {
    expect(paymentAsks({ cardRefund: refund(), chargebacks: [] })).toBe("refund");
    expect(paymentAsks({ cardRefund: refund({ lost: true }), chargebacks: [] })).toBe("refund");
    expect(paymentAsks({ cardRefund: refund({ lost: true, decided: { on: "2026-10-02", by: "Sam" } }), chargebacks: [] })).toBeNull();
    expect(paymentAsks({ cardRefund: null, chargebacks: [] })).toBeNull();
  });
});

describe("a short list in place of twelve boxes", () => {
  const term = (kind: string, termCount: number | null, termUnit: string | null) => ({ kind, termCount, termUnit }) as Parameters<typeof billedOnceAYear>[0];
  it.each([
    [term("recurring", 1, "week"), false],
    [term("recurring", 2, "week"), false],
    [term("recurring", 4, "week"), false],
    [term("recurring", 1, "month"), false],
    [term("recurring", 3, "month"), false],
    [term("recurring", 6, "month"), false],
    [term("recurring", 12, "month"), true],
    [term("recurring", 52, "week"), true],
    [term("recurring", 1, "year"), true],
    [term("recurring", 2, "year"), true],
    [term("one_time", 1, "month"), true],
    [term("one_time", 30, "day"), true],
    [term("pack", null, null), true],
  ])("%j: %s", (type, once) => {
    expect(billedOnceAYear(type)).toBe(once);
  });
});
