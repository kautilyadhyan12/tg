import { describe, expect, it } from "vitest";
import { myMembershipSchema, receiptSchema, type MyMembership } from "@app/shared";
import {
  behindFact,
  classesText,
  datesText,
  daysText,
  dayText,
  feeText,
  feesFact,
  feesOf,
  frontAmong,
  frontOf,
  heldState,
  myReceiptPath,
  owedText,
  paidFor,
  paymentText,
  paymentsFact,
  paysForFact,
  personOf,
  purchasePaid,
  receiptHead,
  receiptLines,
  receiptNotes,
  receiptTitle,
  statusTag,
  stillThere,
  termsFact,
} from "../src/screens/gym/membershipView";

// My membership's words, every class of case: what the server says in, what the member reads out. Read through the
// server's own shape, so a case the server cannot send is not tested here.

const M1 = "11111111-1111-4111-8111-111111111111";
const held = (over: Partial<MyMembership> = {}): MyMembership =>
  myMembershipSchema.parse({
    id: M1,
    name: "Gold Monthly",
    kind: "recurring",
    priceMinor: 150_000,
    currency: "INR",
    status: "active",
    startsOn: "2026-10-04",
    fromList: false,
    endsOn: null,
    renewsOn: "2026-11-04",
    frozenOn: null,
    classesLeft: null,
    packClasses: null,
    owed: null,
    payments: [],
    olderPeriodsNotShown: 0,
    fees: [],
    ...over,
  });

const common = {
  gym: { name: "Iron House", address: null },
  on: "2026-10-04",
  person: "Ravi Kumar",
  personDeleted: false,
  paidBy: null,
  paidByDeleted: false,
  by: null,
  currency: "INR",
  cancelled: false,
};
const amounts = (over: object = {}) => ({ listedMinor: 150_000, discount: null, taxes: [], totalMinor: 150_000, ...over });
const payment = (over: object = {}) =>
  receiptSchema.parse({
    ...common,
    kind: "payment",
    number: 12,
    item: { name: "Gold Monthly", covers: { from: "2026-10-04", to: "2026-11-03" }, part: false },
    amounts: amounts(),
    joiningFeeMinor: 0,
    changeCredit: null,
    paidMinor: 150_000,
    method: "cash",
    balance: null,
    refunds: [],
    ...over,
  });
const line = (name: string, quantity: number, unit: number, over: object = {}) => ({
  name,
  quantity,
  unitPriceMinor: unit,
  amounts: amounts({ listedMinor: quantity * unit, totalMinor: quantity * unit, ...over }),
});
const sale = (lines: object[], totalMinor: number, over: object = {}) =>
  receiptSchema.parse({ ...common, kind: "sale", number: 20, lines, totalMinor, method: "card_at_desk", refunds: [], ...over });
const pairs = (r: ReturnType<typeof receiptLines>) => r.map((l) => [l.label, l.amount]);

describe("days", () => {
  it("a day, a span in one year and across two, and one that cannot be read", () => {
    expect(dayText("2026-10-04")).toBe("4 Oct 2026");
    expect(daysText({ from: "2026-10-04", to: "2026-11-03" })).toBe("4 Oct – 3 Nov 2026");
    expect(daysText({ from: "2026-12-15", to: "2027-01-14" })).toBe("15 Dec 2026 – 14 Jan 2027");
    expect(daysText({ from: "2026-10-04", to: "2026-10-04" })).toBe("4 Oct 2026");
    expect(dayText("not a day")).toBe("not a day");
  });

  it("a receipt's address names the place and the number", () => {
    expect(myReceiptPath("g/1", 12)).toBe("/v1/orgs/g%2F1/my-membership/receipts/12");
  });
});

describe("a membership", () => {
  it("each status is the gym list's own word, and only Active is green", () => {
    expect((["upcoming", "active", "frozen", "ended", "cancelled"] as const).map((status) => statusTag(held({ status })))).toEqual([
      { label: "Not started", tone: "orange" },
      { label: "Active", tone: "good" },
      { label: "Frozen", tone: "plain" },
      { label: "Ended", tone: "plain" },
      { label: "Cancelled", tone: "plain" },
    ]);
  });

  it("its dates, every class", () => {
    const cases: [Partial<MyMembership>, string | null][] = [
      [{}, "Started 4 Oct 2026 · Renews 4 Nov 2026"],
      [{ status: "upcoming", startsOn: "2026-11-01", renewsOn: "2026-12-01" }, "Starts 1 Nov 2026 · Renews 1 Dec 2026"],
      [{ renewsOn: null, endsOn: "2026-11-03" }, "Started 4 Oct 2026 · Ends 3 Nov 2026, won’t renew"],
      [{ kind: "pack", renewsOn: null, endsOn: "2027-01-04" }, "Started 4 Oct 2026 · Ends 4 Jan 2027"],
      [{ kind: "pack", renewsOn: null, endsOn: "2026-10-04" }, "For 4 Oct 2026 only"],
      [{ kind: "one_time", renewsOn: null, endsOn: null }, "Started 4 Oct 2026"],
      [{ status: "frozen", renewsOn: null, frozenOn: "2026-10-20" }, "Started 4 Oct 2026 · Frozen since 20 Oct 2026"],
      [{ status: "ended", renewsOn: null, endsOn: "2026-11-03" }, "4 Oct 2026 to 3 Nov 2026"],
      [{ status: "ended", renewsOn: null, endsOn: null }, "Started 4 Oct 2026"],
      [{ status: "ended", renewsOn: null, endsOn: "2026-10-04" }, "For 4 Oct 2026 only"],
      [{ status: "cancelled", renewsOn: null, endsOn: "2026-10-20" }, "Started 4 Oct 2026 · Cancelled 20 Oct 2026"],
      [{ status: "cancelled", renewsOn: null, endsOn: "2026-10-01" }, "Was to start 4 Oct 2026 · Cancelled 1 Oct 2026"],
      // From the gym's own list: its start day was worked back, and is never said.
      [{ fromList: true }, "Renews 4 Nov 2026"],
      [{ fromList: true, renewsOn: null, endsOn: "2026-11-03" }, "Ends 3 Nov 2026, won’t renew"],
      [{ fromList: true, status: "ended", renewsOn: null, endsOn: "2026-10-03" }, "Ended 3 Oct 2026"],
      [{ fromList: true, renewsOn: null }, null],
    ];
    for (const [over, words] of cases) expect([over, datesText(held(over))]).toEqual([over, words]);
  });

  it("a pack in use says what is left; a one-day pass, a pack over and any other kind say nothing", () => {
    expect(classesText(held({ kind: "pack", classesLeft: 7, packClasses: 10, renewsOn: null, endsOn: "2027-01-04" }))).toBe("7 of 10 classes left");
    expect(classesText(held({ kind: "pack", classesLeft: 1, packClasses: 1, renewsOn: null, endsOn: "2027-01-04" }))).toBe("1 of 1 class left");
    expect(classesText(held({ kind: "pack", classesLeft: 1, packClasses: 1, renewsOn: null, endsOn: "2026-10-04" }))).toBeNull();
    expect(classesText(held({ kind: "pack", classesLeft: 0, packClasses: 10, status: "ended", renewsOn: null, endsOn: "2026-10-20" }))).toBeNull();
    expect(classesText(held())).toBeNull();
  });

  it("what is owed, as billing apps say it: the next payment before its day, due from it, overdue in red, nothing where nothing is", () => {
    const owed = (dueOn: string, state: "due" | "overdue") => held({ owed: { amountMinor: 150_000, dueOn, state, periodIndex: 0, check: false } });
    expect(owedText(owed("2026-11-04", "due"), "2026-10-29")).toEqual({ text: "Next payment: ₹1,500.00 on 4 Nov 2026", tone: "plain" });
    expect(owedText(owed("2026-11-04", "due"), "2026-11-04")).toEqual({ text: "Payment due: ₹1,500.00", tone: "orange" });
    expect(owedText(owed("2026-11-04", "due"), "2026-11-06")).toEqual({ text: "Payment due: ₹1,500.00", tone: "orange" });
    expect(owedText(owed("2026-10-04", "overdue"), "2026-10-29")).toEqual({ text: "Overdue: ₹1,500.00 · due 4 Oct 2026", tone: "bad" });
    expect(owedText(held(), "2026-10-29")).toBeNull();
  });

  it("a payment with its days, and one for a membership of one period", () => {
    const p = { amountMinor: 150_000, method: "upi" as const, paidOn: "2026-10-04", covers: { from: "2026-10-04", to: "2026-11-03" }, receiptNumber: 12, refunds: [] };
    expect(paymentText(p, "INR")).toEqual({ title: "₹1,500.00 · UPI", line: "Paid 4 Oct 2026 · for 4 Oct – 3 Nov 2026" });
    expect(paymentText({ ...p, covers: null, method: "company" }, "USD")).toEqual({ title: "$1,500.00 · Card on file", line: "Paid 4 Oct 2026" });
  });
});

describe("fees", () => {
  const fee = (state: "due" | "overdue" | "paid" | "refunded" | "waived", over: object = {}) => ({
    id: "5d0f2f8e-6b0a-4c1e-9a43-2f6c1d9e7a02",
    fee: "late_cancel" as const,
    forName: "Spin at 6",
    on: "2026-10-20",
    amountMinor: 20_000,
    dueOn: "2026-10-21",
    state,
    refundedMinor: 0,
    refundPending: false,
    receiptNumber: state === "paid" || state === "refunded" ? 31 : null,
    stillOwed: true,
    check: false,
    ...over,
  });
  const item = (f: ReturnType<typeof fee>) => ({ fee: f, currency: "INR", membership: "Gold Monthly", membershipId: "11111111-1111-4111-8111-111111111111" });

  it("each state: only Paid is paid and only Paid has a receipt", () => {
    expect(feeText(item(fee("due")), "Iron House")).toEqual({
      title: "Late cancel fee · Spin at 6",
      tag: { label: "Payment due", tone: "orange" },
      line: "₹200.00 · 20 Oct 2026 · Gold Monthly",
      note: "Due 21 Oct 2026",
      receipt: null,
    });
    expect(feeText(item(fee("overdue")), "Iron House")).toMatchObject({ tag: { label: "Overdue", tone: "bad" }, note: "Due 21 Oct 2026", receipt: null });
    expect(feeText(item(fee("paid")), "Iron House")).toMatchObject({ tag: { label: "Paid", tone: "good" }, note: null, receipt: 31 });
    expect(feeText(item(fee("waived")), "Iron House")).toMatchObject({ tag: { label: "Waived", tone: "plain" }, note: "Iron House waived this fee.", receipt: null });
    expect(feeText(item(fee("refunded", { refundedMinor: 20_000 })), "Iron House")).toMatchObject({ tag: { label: "Refunded", tone: "plain" }, note: "Iron House refunded this fee.", receipt: 31 });
    expect(feeText(item(fee("paid", { refundedMinor: 5_000 })), "Iron House")).toMatchObject({ tag: { label: "Paid", tone: "good" }, note: "Iron House refunded ₹50.00 of this fee.", receipt: 31 });
    expect(feeText(item(fee("refunded", { refundedMinor: 20_000, refundPending: true })), "Iron House")).toMatchObject({ tag: { label: "Refund pending", tone: "plain" }, note: "Iron House is refunding this fee.", receipt: 31 });
  });

  it("a fee for the membership itself names it once, a class's fee says which membership it is on", () => {
    expect(feeText(item(fee("due", { fee: "leave_early", forName: "Gold Monthly" })), "Iron House").line).toBe("₹200.00 · 20 Oct 2026");
    expect(feeText(item(fee("due")), "Iron House").line).toBe("₹200.00 · 20 Oct 2026 · Gold Monthly");
  });

  it("a no-show and a freeze fee are named as the gym's list names them", () => {
    expect(feeText(item(fee("due", { fee: "no_show", forName: "Personal training with Sam" })), "Iron House").title).toBe("No-show fee · Personal training with Sam");
    expect(feeText(item(fee("due", { fee: "freeze", forName: "Gold Monthly" })), "Iron House").title).toBe("Freeze fee · Gold Monthly");
  });

  it("every membership's fees, newest day first, each with its own membership and money", () => {
    const a = held({ name: "Gold Monthly", fees: [fee("paid", { on: "2026-10-10" }), fee("due", { on: "2026-10-25" })] });
    const b = held({ id: "22222222-2222-4222-8222-222222222222", name: "Ten Classes", currency: "USD", fees: [fee("waived", { on: "2026-10-15" })] });
    expect(feesOf([a, b]).map((f) => [f.fee.on, f.membership, f.currency, f.membershipId])).toEqual([
      ["2026-10-25", "Gold Monthly", "INR", a.id],
      ["2026-10-15", "Ten Classes", "USD", b.id],
      ["2026-10-10", "Gold Monthly", "INR", a.id],
    ]);
  });
});

describe("a purchase", () => {
  it("how it was paid, in a sentence", () => {
    const p = { receiptNumber: 20, soldOn: "2026-10-22", method: "card_at_desk" as const, currency: "INR", totalMinor: 5_000, lines: [{ name: "Water", quantity: 1, totalMinor: 5_000 }], refunds: [] };
    expect(purchasePaid(p)).toBe("Paid by card at the desk · 22 Oct 2026");
    expect(purchasePaid({ ...p, method: "upi" })).toBe("Paid by UPI · 22 Oct 2026");
  });
});

describe("a receipt's lines, as the browser prints them", () => {
  it("a payment that paid the whole bill", () => {
    expect(receiptTitle(payment())).toBe("Receipt #12");
    expect(pairs(receiptLines(payment()))).toEqual([
      ["Gold Monthly, 4 Oct – 3 Nov 2026", "₹1,500.00"],
      ["Total", "₹1,500.00"],
      ["Paid by cash", "₹1,500.00"],
    ]);
  });

  it("a discount, a joining fee and a tax added on top", () => {
    const r = payment({
      amounts: amounts({ listedMinor: 200_000, discount: { name: "October offer", minor: 20_000 }, taxes: [{ name: "GST", pcm: 18000, included: false, minor: 32_400 }], totalMinor: 212_400 }),
      joiningFeeMinor: 50_000,
      paidMinor: 212_400,
    });
    expect(pairs(receiptLines(r))).toEqual([
      ["Gold Monthly, 4 Oct – 3 Nov 2026", "₹1,500.00"],
      ["Discount: October offer", "−₹200.00"],
      ["Joining fee", "₹500.00"],
      ["GST 18%", "₹324.00"],
      ["Total", "₹2,124.00"],
      ["Paid by cash", "₹2,124.00"],
    ]);
  });

  it("a tax inside the price, a part month, and a bill paid in parts", () => {
    const r = payment({
      item: { name: "Gold Monthly", covers: { from: "2026-10-20", to: "2026-10-31" }, part: true },
      amounts: amounts({ listedMinor: 60_000, taxes: [{ name: null, pcm: 5000, included: true, minor: 2_857 }], totalMinor: 60_000 }),
      paidMinor: 20_000,
      balance: { paidBeforeMinor: 10_000, leftMinor: 30_000 },
    });
    expect(pairs(receiptLines(r))).toEqual([
      ["Gold Monthly, 20 Oct – 31 Oct 2026 (part month)", "₹600.00"],
      ["Bill total", "₹600.00"],
      ["Includes Tax 5%", "₹28.57"],
      ["Paid before", "₹100.00"],
      ["Paid by cash", "₹200.00"],
      ["Left to pay", "₹300.00"],
    ]);
  });

  it("a change of membership's credit", () => {
    const r = payment({ amounts: amounts({ listedMinor: 120_000, totalMinor: 120_000 }), changeCredit: { minor: 30_000, fromName: "Silver Monthly" }, paidMinor: 120_000 });
    expect(pairs(receiptLines(r)).slice(0, 2)).toEqual([
      ["Gold Monthly, 4 Oct – 3 Nov 2026", "₹1,500.00"],
      ["Unused days of Silver Monthly", "−₹300.00"],
    ]);
  });

  it("a sale of one product and a basket of several with two taxes", () => {
    expect(pairs(receiptLines(sale([line("Water bottle", 2, 2_500)], 5_000)))).toEqual([
      ["2 × Water bottle at ₹25.00 each", "₹50.00"],
      ["Total", "₹50.00"],
      ["Paid by card at the desk", "₹50.00"],
    ]);
    const basket = sale(
      [
        line("Shaker", 1, 50_000, { taxes: [{ name: "GST", pcm: 18000, included: false, minor: 9_000 }], totalMinor: 59_000 }),
        line("Protein bar", 2, 8_000, { taxes: [{ name: "GST", pcm: 5000, included: true, minor: 762 }] }),
      ],
      75_000,
    );
    expect(pairs(receiptLines(basket))).toEqual([
      ["1 × Shaker", "₹500.00"],
      ["2 × Protein bar at ₹80.00 each", "₹160.00"],
      ["Subtotal", "₹660.00"],
      ["GST 18%", "₹90.00"],
      ["Total", "₹750.00"],
      ["Includes GST 5%", "₹7.62"],
      ["Paid by card at the desk", "₹750.00"],
    ]);
  });

  it("a refund receipt", () => {
    const r = receiptSchema.parse({
      ...common,
      kind: "refund",
      number: 14,
      forReceipt: 12,
      item: { name: "Gold Monthly", covers: { from: "2026-10-04", to: "2026-11-03" } },
      refundedMinor: 50_000,
      method: "bank_transfer",
    });
    expect(receiptTitle(r)).toBe("Refund receipt #14");
    expect(pairs(receiptLines(r))).toEqual([
      ["Refund for receipt #12", null],
      ["Gold Monthly, 4 Oct – 3 Nov 2026", null],
      ["Given back by bank transfer", "₹500.00"],
    ]);
    expect(receiptNotes(r)).toEqual([]);
  });

  it("its notes name each refund, with the product on a basket", () => {
    expect(receiptNotes(payment({ refunds: [{ number: 14, on: "2026-10-10", amountMinor: 50_000 }] }))).toEqual(["₹500.00 given back on 10 Oct 2026 (refund receipt #14)."]);
    expect(receiptNotes(sale([line("Water bottle", 1, 2_500)], 2_500, { refunds: [{ number: 21, on: "2026-10-23", amountMinor: 2_500, item: "Water bottle" }] }))).toEqual([
      "₹25.00 given back for Water bottle on 23 Oct 2026 (refund receipt #21).",
    ]);
  });

  it("its head: the day, who it is for, and who paid where somebody else did", () => {
    expect(receiptHead(payment())).toEqual([
      { label: "Date", value: "4 Oct 2026" },
      { label: "For", value: "Ravi Kumar" },
    ]);
    expect(receiptHead(payment({ person: "Aarav Sharma", paidBy: "Priya Sharma" })).at(-1)).toEqual({ label: "Paid by", value: "Priya Sharma" });
    expect(receiptHead(payment({ paidBy: " " })).at(-1)).toEqual({ label: "Paid by", value: "No name on their record" });
    expect(receiptHead(payment({ paidBy: null, paidByDeleted: true })).at(-1)).toEqual({ label: "Paid by", value: "A deleted member" });
  });
});

describe("My membership as one card and its lines (44b)", () => {
  const TODAY = "2026-10-29";
  const owes = (dueOn: string, state: "due" | "overdue", check = false) => ({ amountMinor: 150_000, dueOn, state, periodIndex: 0, check });
  const fee = (id: string, over: object = {}) => ({ id: `5d0f2f8e-6b0a-4c1e-9a43-2f6c1d9e7a${id}`, fee: "late_cancel" as const, forName: "Yoga Flow", on: "2026-10-12", amountMinor: 20_000, dueOn: "2026-10-13", state: "due" as const, refundedMinor: 0, refundPending: false, receiptNumber: null, stillOwed: true, check: false, ...over });
  const toSign = { state: "to_sign" as const, signedOn: null, signedName: null, view: false, why: null };
  const id = (n: number) => `${String(n).repeat(8)}-1111-4111-8111-111111111111`;

  it("the card is orange once a payment is due, red once it is overdue, grey once it is over, and never coloured before its day", () => {
    expect(heldState(held(), TODAY)).toBe("well");
    expect(heldState(held({ owed: owes("2026-11-04", "due") }), TODAY)).toBe("well");
    expect(heldState(held({ owed: owes("2026-10-29", "due") }), TODAY)).toBe("due");
    expect(heldState(held({ owed: owes("2026-10-04", "overdue") }), TODAY)).toBe("overdue");
    expect(heldState(held({ status: "ended" }), TODAY)).toBe("over");
    // Over, and money still owed on it: what is owed is said first.
    expect(heldState(held({ status: "cancelled", owed: owes("2026-10-04", "overdue") }), TODAY)).toBe("overdue");
  });

  it("one behind the card says what it waits for, or what it is once it is not in use", () => {
    expect(behindFact(held(), TODAY)).toBeNull();
    expect(behindFact(held({ owed: owes("2026-10-04", "overdue") }), TODAY)).toEqual({ text: "Overdue", waits: true });
    expect(behindFact(held({ owed: owes("2026-10-29", "due") }), TODAY)).toEqual({ text: "Payment due", waits: true });
    expect(behindFact(held({ agreement: toSign }), TODAY)).toEqual({ text: "Agreement to sign", waits: true });
    expect(behindFact(held({ status: "ended" }), TODAY)).toEqual({ text: "Ended", waits: false });
    // Paid, and the front desk has yet to check it: never asked for again.
    expect(behindFact(held({ owed: owes("2026-10-04", "overdue", true) }), TODAY)).toEqual({ text: "Payment pending", waits: true });
    expect(behindFact(held({ owed: owes("2026-10-29", "due", true) }), TODAY)).toEqual({ text: "Payment pending", waits: true });
    expect(behindFact(held({ status: "frozen" }), TODAY)).toEqual({ text: "Frozen", waits: false });
  });

  it("in front: the one asked for while it is held, then overdue, due, to sign, then the first", () => {
    const [plain, sign, due, late] = [held({ id: id(1) }), held({ id: id(2), agreement: toSign }), held({ id: id(3), owed: owes("2026-10-29", "due") }), held({ id: id(4), owed: owes("2026-10-04", "overdue") })];
    expect(frontOf([plain, sign, due, late], undefined, TODAY)?.id).toBe(late.id);
    expect(frontOf([plain, sign, due], undefined, TODAY)?.id).toBe(due.id);
    expect(frontOf([plain, sign], undefined, TODAY)?.id).toBe(sign.id);
    expect(frontOf([plain, held({ id: id(5) })], undefined, TODAY)?.id).toBe(plain.id);
    expect(frontOf([plain, sign, due, late], plain.id, TODAY)?.id).toBe(plain.id);
    // One no longer held is asked for by nobody.
    expect(frontOf([plain, late], id(9), TODAY)?.id).toBe(late.id);
    expect(frontOf([], plain.id, TODAY)).toBeNull();
    // Everybody's kept together: each list finds its own.
    expect(frontAmong([plain, sign, late], [due.id, sign.id], TODAY)?.id).toBe(sign.id);
    expect(frontAmong([plain, late], [due.id, sign.id], TODAY)?.id).toBe(late.id);
  });

  const paid = { amountMinor: 150_000, method: "cash" as const, paidOn: "2026-10-04", covers: null, receiptNumber: 12, refunds: [] };
  it("Payments: who pays, the last one, none yet; and no line where the app says nothing of payments", () => {
    expect(paymentsFact(held({ payments: [paid, { ...paid, paidOn: "2026-09-04", receiptNumber: 11 }] }), null)?.text).toBe("Last: ₹1,500.00 on 4 Oct 2026");
    // The server sends them by bill, the newest bill first: an older bill paid later is still the last payment.
    expect(paymentsFact(held({ payments: [paid, { ...paid, amountMinor: 80_000, paidOn: "2026-10-10", receiptNumber: 13 }, { ...paid, paidOn: "2026-09-04", receiptNumber: 11 }] }), null)?.text).toBe("Last: ₹800.00 on 10 Oct 2026");
    expect(paymentsFact(held({ priceMinor: null }), "Jordan Walker")?.text).toBe("Paid by Jordan Walker");
    expect(paymentsFact(held(), null)?.text).toBe("None yet");
    expect(paymentsFact(held({ olderPeriodsNotShown: 2 }), null)).toEqual({ text: "", waits: false });
    // From the place's own list it is paid in the place's other software, and a free one is never paid: nothing is said.
    expect(paymentsFact(held({ fromList: true }), null)).toBeNull();
    expect(paymentsFact(held({ priceMinor: 0 }), null)).toBeNull();
  });

  it("Terms: the notice, or the first of its terms; none, no line", () => {
    const notice = { key: "notice" as const, label: "Notice to cancel", value: "30 days" };
    const minimum = { key: "minimum_term" as const, label: "Minimum term", value: "12 months, to 3 Nov 2027" };
    const cooling = { key: "cooling_off" as const, label: "Cooling-off period", value: "until 7 Nov 2026, to cancel with a full refund" };
    expect(termsFact(held({ terms: [minimum, notice, cooling] }))?.text).toBe("Notice to cancel: 30 days");
    expect(termsFact(held({ terms: [minimum, cooling] }))?.text).toBe("Minimum term: 12 months, to 3 Nov 2027");
    expect(termsFact(held({ terms: [cooling] }))?.text).toBe("Cooling-off period");
    expect(termsFact(held())).toBeNull();
  });

  it("Fees: how many are to pay and what they come to; one the desk is checking is not asked for again; never Paid while one is owed", () => {
    const facts = (...fees: ReturnType<typeof fee>[]) => feesFact(feesOf([held({ fees })]));
    expect(facts()).toEqual({ text: "None", waits: false });
    expect(facts(fee("01"))).toEqual({ text: "1 payment due · ₹200.00", waits: true });
    expect(facts(fee("01"), fee("02", { state: "overdue", amountMinor: 30_000 }), fee("03", { state: "paid", receiptNumber: 3 }))).toEqual({ text: "2 payments due · ₹500.00", waits: true });
    expect(facts(fee("01", { check: true }))).toEqual({ text: "Payment pending", waits: true });
    expect(facts(fee("01", { check: true }), fee("02"))).toEqual({ text: "1 payment due · ₹200.00", waits: true });
    expect(facts(fee("01", { state: "paid", receiptNumber: 3 }), fee("02", { state: "waived" }))).toEqual({ text: "2", waits: false });
    // Memberships left off the answer may hold a fee: never "None" then.
    expect(feesFact([], true)).toEqual({ text: "", waits: false });
    // Two currencies have no one sum.
    expect(feesFact(feesOf([held({ fees: [fee("01")] }), held({ id: id(2), currency: "USD", fees: [fee("02")] })]))).toEqual({ text: "2 payments due", waits: true });
  });

  it("somebody the reader pays for: what waits to be paid for them is on their line", () => {
    expect(paysForFact([held()], TODAY)).toEqual({ text: "You pay for their membership", waits: false });
    expect(paysForFact([], TODAY)).toEqual({ text: "You pay for their membership", waits: false });
    expect(paysForFact([held(), held({ id: id(2), owed: owes("2026-10-04", "overdue") })], TODAY)).toEqual({ text: "Overdue", waits: true });
    expect(paysForFact([held({ owed: owes("2026-10-29", "due") })], TODAY)).toEqual({ text: "Payment due", waits: true });
    expect(paysForFact([held({ fees: [fee("01")] })], TODAY)).toEqual({ text: "Payment due", waits: true });
    // Being checked by the front desk is said, and never hides what is still to pay.
    expect(paysForFact([held({ fees: [fee("01", { check: true })] })], TODAY)).toEqual({ text: "Payment pending", waits: true });
    expect(paysForFact([held({ owed: owes("2026-10-04", "overdue", true) })], TODAY)).toEqual({ text: "Payment pending", waits: true });
    expect(paysForFact([held({ owed: owes("2026-10-04", "overdue", true), fees: [fee("01")] })], TODAY)).toEqual({ text: "Payment due", waits: true });
    expect(paysForFact([held({ fees: [fee("01", { state: "paid", receiptNumber: 3 })] })], TODAY)).toEqual({ text: "You pay for their membership", waits: false });
  });

  it("somebody the reader pays for is known by their name and memberships, never by their place in the list", () => {
    const person = (name: string, ...ids: number[]) => ({ name, memberships: ids.map((n) => held({ id: id(n) })), earlierNotShown: 0 });
    const [leo, maya] = [person("Leo Walker", 1, 2), person("Maya Walker", 3)];
    expect(stillThere([leo, maya], personOf(leo))).toBe(leo);
    expect(stillThere([maya, leo], personOf(leo))).toBe(leo);
    // Taken off: nobody, never whoever took their place.
    expect(stillThere([maya], personOf(leo))).toBeNull();
    expect(stillThere([], personOf(leo))).toBeNull();
    // One membership over and another begun is still them; the same name with none of theirs is somebody else.
    expect(stillThere([person("Leo Walker", 2, 4)], personOf(leo))?.name).toBe("Leo Walker");
    expect(stillThere([person("Leo Walker", 5)], personOf(leo))).toBeNull();
    // With no membership yet, only while they still have none.
    expect(stillThere([person("Leo Walker")], personOf(person("Leo Walker")))?.name).toBe("Leo Walker");
    expect(stillThere([leo], personOf(person("Leo Walker")))).toBeNull();
  });

  it("a payment about something not on the page is named: a membership, their own or somebody's they pay for, or a fee", () => {
    const teen = held({ id: id(2), name: "Teen Monthly", fees: [fee("07")] });
    const view = { memberships: [held({ id: id(1) })], paysFor: [{ name: "Aarav Sharma", memberships: [teen], earlierNotShown: 0 }] };
    expect(paidFor(`bill:${id(1)}:3`, view)).toBe("Gold Monthly");
    expect(paidFor(`bill:${id(2)}:0`, view)).toBe("Teen Monthly");
    expect(paidFor("fee:5d0f2f8e-6b0a-4c1e-9a43-2f6c1d9e7a07", view)).toBe("Late cancel fee · Yoga Flow");
    expect(paidFor(`bill:${id(9)}:0`, view)).toBeNull();
  });
});
