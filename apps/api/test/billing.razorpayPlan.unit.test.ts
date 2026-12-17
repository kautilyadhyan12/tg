// The two rules for a plan paid through Razorpay (ROADMAP Stage 3 item 1d-ii): what Razorpay's
// record means for a plan set to end, and whether a bill is still owed. Every class of case,
// and Razorpay's own replies from the test account (2026-10-01): a plan cancelled at the end
// of its month reads exactly as one never cancelled. No database.
import { readFileSync } from "node:fs";
import {
  razorpayInvoiceListSchema,
  razorpayPaymentSchema,
  razorpayPayLinkSchema,
  razorpaySubscriptionSchema,
  type RazorpayInvoice,
  type RazorpaySubscription,
} from "@app/shared";
import { describe, expect, it } from "vitest";
import {
  newestPaidBill,
  paymentsTaken,
  oldestOwedInvoice,
  razorpayCancelOutcome,
  razorpayOwes,
  razorpayPaidFrom,
  razorpayPaidThrough,
  type CancelOutcome,
  type CancelRow,
} from "../src/modules/billing/razorpayPlan.js";

const fixture = (name: string): unknown => JSON.parse(readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8"));

const END = new Date("2026-11-01T00:00:00Z");
const END_S = END.getTime() / 1000;
const MONTH_S = 30 * 24 * 60 * 60;
const BEFORE = new Date("2026-10-20T00:00:00Z");
const AFTER = new Date("2026-11-01T00:05:00Z");

const sub = (over: Partial<RazorpaySubscription>): RazorpaySubscription => ({
  id: "sub_ThrbKTOqIAPlzK",
  entity: "subscription",
  plan_id: "plan_ThrbJtE8RBqR7l",
  customer_id: "cust_ThvM0iDsFAQ3Wu",
  status: "active",
  current_start: END_S - MONTH_S,
  current_end: END_S,
  ended_at: null,
  charge_at: END_S,
  start_at: END_S - MONTH_S,
  quantity: 1,
  total_count: 120,
  paid_count: 1,
  notes: { app: "aihg" },
  created_at: END_S - MONTH_S,
  ...over,
});

const row = (over: Partial<CancelRow>): CancelRow => ({
  status: "active",
  cancelAtPeriodEnd: true,
  currentPeriodEnd: END,
  endedAt: null,
  cancelSentAt: null,
  ...over,
});

describe("what Razorpay's record means for a plan set to end", () => {
  const table: [string, CancelRow | null, Partial<RazorpaySubscription>, Date, CancelOutcome][] = [
    ["no row of ours", null, {}, BEFORE, { kind: "none" }],
    ["not set to end, active", row({ cancelAtPeriodEnd: false }), {}, BEFORE, { kind: "none" }],
    ["not set to end, Razorpay cancelled it", row({ cancelAtPeriodEnd: false }), { status: "cancelled" }, BEFORE, { kind: "none" }],
    ["not set to end, renewed", row({ cancelAtPeriodEnd: false }), { current_end: END_S + MONTH_S }, AFTER, { kind: "none" }],
    // THE WORST THING: the gym keeps what it paid for until the month ends.
    ["set to end, month running, Razorpay still active", row({}), {}, BEFORE, { kind: "scheduled" }],
    ["set to end, month running, Razorpay already ended it", row({}), { status: "cancelled", ended_at: END_S - 100 }, BEFORE, { kind: "keep_live" }],
    ["set to end, month running, Razorpay completed it", row({}), { status: "completed" }, BEFORE, { kind: "keep_live" }],
    ["set to end, month running, Razorpay expired it", row({}), { status: "expired" }, BEFORE, { kind: "keep_live" }],
    ["set to end, one second before the end", row({}), {}, new Date(END.getTime() - 1000), { kind: "scheduled" }],
    ["set to end, at the end exactly", row({}), {}, END, { kind: "ended" }],
    ["set to end, month over, Razorpay not yet flipped", row({}), {}, AFTER, { kind: "ended" }],
    ["set to end, month over, Razorpay cancelled", row({}), { status: "cancelled" }, AFTER, { kind: "ended" }],
    ["set to end, Razorpay charged the next month anyway", row({}), { current_end: END_S + MONTH_S }, AFTER, { kind: "refund_after", after: END }],
    ["set to end, next month charged before the end was asked", row({}), { current_end: END_S + MONTH_S }, BEFORE, { kind: "refund_after", after: END }],
    ["set to end, Razorpay's period end 30 s later is the same month", row({}), { current_end: END_S + 30 }, BEFORE, { kind: "scheduled" }],
    ["set to end, Razorpay's period end 2 min later is a new month", row({}), { current_end: END_S + 120 }, BEFORE, { kind: "refund_after", after: END }],
    ["paid trial set to end, not yet charged", row({ status: "trialing" }), { status: "authenticated", current_end: null, current_start: null }, BEFORE, { kind: "scheduled" }],
    ["paid trial set to end, Razorpay ended it at once", row({ status: "trialing" }), { status: "cancelled", current_end: null }, BEFORE, { kind: "keep_live" }],
    ["paid trial set to end, trial over", row({ status: "trialing" }), { status: "cancelled", current_end: null }, AFTER, { kind: "ended" }],
    ["paid trial set to end, first month charged anyway", row({ status: "trialing" }), { status: "active", current_end: END_S + MONTH_S }, AFTER, { kind: "refund_after", after: END }],
    ["overdue plan ended at once", row({ status: "past_due" }), { status: "cancelled" }, BEFORE, { kind: "scheduled" }],
    ["set to end, no period end held", row({ currentPeriodEnd: null }), {}, AFTER, { kind: "scheduled" }],
    // Round one H2: whatever Razorpay says now, and from the earliest of the paid end, the
    // cancel and the write, so a payment landing between them is refunded too.
    ["ended for our cancel, Razorpay charged after", row({ status: "expired", endedAt: AFTER }), { current_end: END_S + MONTH_S }, AFTER, { kind: "refund_after", after: END }],
    ["ended for our cancel, Razorpay retrying a charge", row({ status: "expired", endedAt: AFTER }), { status: "pending" }, AFTER, { kind: "refund_after", after: END }],
    ["ended for our cancel, Razorpay halted", row({ status: "expired", endedAt: AFTER }), { status: "halted" }, AFTER, { kind: "refund_after", after: END }],
    ["ended for our cancel, no end time held: the paid month's end", row({ status: "expired", endedAt: null }), {}, AFTER, { kind: "refund_after", after: END }],
    ["ended for our cancel, Razorpay cancelled too: a bill paid from its page after", row({ status: "expired", endedAt: AFTER }), { status: "cancelled" }, AFTER, { kind: "refund_after", after: END }],
    ["an overdue plan ended at once: from the moment Cancel was pressed", row({ status: "expired", endedAt: AFTER, cancelSentAt: BEFORE, currentPeriodEnd: AFTER }), { status: "cancelled" }, AFTER, { kind: "refund_after", after: BEFORE }],
    ["ended for our cancel, the write before the paid end", row({ status: "expired", endedAt: BEFORE }), { status: "cancelled" }, AFTER, { kind: "refund_after", after: BEFORE }],
    ["ended for our cancel, nothing held at all", row({ status: "expired", endedAt: null, currentPeriodEnd: null }), { status: "active" }, AFTER, { kind: "none" }],
    ["ended unpaid (grace), not set to end", row({ status: "expired", cancelAtPeriodEnd: false, endedAt: AFTER }), { status: "halted" }, AFTER, { kind: "none" }],
  ];
  it.each(table)("%s", (_name, ourRow, over, askedAt, expected) => {
    expect(razorpayCancelOutcome(ourRow, sub(over), askedAt)).toEqual(expected);
  });

  it("Razorpay's own reply after a cancel at the end of the month reads as still set to end, never as kept or ended", () => {
    // Fetched from the test account after `cancel_at_cycle_end: 1` was accepted: `active`, the
    // next charge still set, nothing scheduled. Its id and links are replaced (a public repo).
    const real = razorpaySubscriptionSchema.parse(fixture("razorpay-subscription-cancel-at-cycle-end.json"));
    expect(real.status).toBe("active");
    expect(real.charge_at).toBe(real.current_end);
    const end = new Date((real.current_end ?? 0) * 1000);
    const ours = row({ currentPeriodEnd: end });
    expect(razorpayCancelOutcome(ours, real, new Date(end.getTime() - 24 * 60 * 60 * 1000))).toEqual({ kind: "scheduled" });
    expect(razorpayCancelOutcome(ours, real, end)).toEqual({ kind: "ended" });
    // The same record with no cancel of ours is a plan that renews.
    expect(razorpayCancelOutcome({ ...ours, cancelAtPeriodEnd: false }, real, end)).toEqual({ kind: "none" });
  });
});

describe("is a bill of this plan still owed", () => {
  const SUB = "sub_ThrbKTOqIAPlzK";
  const inv = (status: string, created: number, over: Partial<RazorpayInvoice> = {}): RazorpayInvoice => ({
    id: `inv_${String(created).padStart(14, "0").slice(-14)}`,
    entity: "invoice",
    status,
    subscription_id: SUB,
    payment_id: null,
    amount_paid: status === "paid" ? 750000 : 0,
    amount_due: status === "paid" ? 0 : 750000,
    paid_at: status === "paid" ? created + 60 : null,
    created_at: created,
    billing_end: END_S + MONTH_S,
    short_url: `https://rzp.io/rzp/x${String(created)}`,
    ...over,
  });
  const table: [string, RazorpaySubscription["status"], RazorpayInvoice[], boolean][] = [
    ["active, every bill paid", "active", [inv("paid", 1), inv("paid", 2)], false],
    ["active, no bills listed", "active", [], false],
    ["active, an old bill issued (card changed after it halted)", "active", [inv("issued", 1), inv("paid", 2)], true],
    ["active, a bill partly paid", "active", [inv("partially_paid", 1)], true],
    ["pending, the failed bill issued", "pending", [inv("paid", 1), inv("issued", 2)], true],
    ["pending, the failed bill paid from its page", "pending", [inv("paid", 1), inv("paid", 2)], false],
    ["halted, the bill paid from its page", "halted", [inv("paid", 1), inv("paid", 2)], false],
    ["halted, two months unpaid", "halted", [inv("paid", 1), inv("issued", 2), inv("issued", 3)], true],
    // A state this code does not know never reads as paid while Razorpay says a payment failed.
    ["halted, newest bill expired", "halted", [inv("paid", 1), inv("expired", 2)], true],
    ["halted, newest bill cancelled", "halted", [inv("paid", 1), inv("cancelled", 2)], true],
    ["halted, newest bill in a new state", "halted", [inv("paid", 1), inv("on_hold", 2)], true],
    ["halted, no bills listed", "halted", [], true],
    ["pending, an older cancelled bill and the newest paid", "pending", [inv("cancelled", 1), inv("paid", 2)], false],
    ["active, another plan's bill issued", "active", [inv("issued", 1, { subscription_id: "sub_OtherOtherOthe" })], false],
    ["halted, the only paid bill is another plan's", "halted", [inv("paid", 3, { subscription_id: "sub_OtherOtherOthe" }), inv("issued", 2, { status: "expired" })], true],
    ["halted, newest by payment time when Razorpay sent no creation time", "halted", [inv("expired", 1), inv("paid", 0, { created_at: undefined, paid_at: 5 })], false],
  ];
  it.each(table)("%s", (_name, status, invoices, owed) => {
    expect(razorpayOwes(sub({ id: SUB, status }), invoices, BEFORE)).toBe(owed);
  });

  it("round one H1: a plan Razorpay has stopped charging is paid only through the month its newest paid bill covers", () => {
    const paidTo = END_S + MONTH_S;
    const bills = [inv("paid", 1), inv("paid", 2, { billing_end: paidTo })];
    const asked = (s: number) => new Date(s * 1000);
    for (const status of ["halted", "pending"] as const) {
      expect(razorpayOwes(sub({ id: SUB, status }), bills, asked(paidTo - 1))).toBe(false);
      expect(razorpayOwes(sub({ id: SUB, status }), bills, asked(paidTo))).toBe(true);
      expect(razorpayOwes(sub({ id: SUB, status }), bills, asked(paidTo + MONTH_S))).toBe(true);
    }
    // A plan Razorpay still charges by itself is paid while nothing is owed, whenever asked.
    expect(razorpayOwes(sub({ id: SUB, status: "active" }), bills, asked(paidTo + MONTH_S))).toBe(false);
    // No billing month on the bill: the plan's own month.
    const noPeriod = [inv("paid", 2, { billing_end: null })];
    expect(razorpayOwes(sub({ id: SUB, status: "halted", current_end: END_S }), noPeriod, asked(END_S - 1))).toBe(false);
    expect(razorpayOwes(sub({ id: SUB, status: "halted", current_end: END_S }), noPeriod, asked(END_S))).toBe(true);
    expect(razorpayOwes(sub({ id: SUB, status: "halted", current_end: null }), noPeriod, asked(1))).toBe(true);
    expect(razorpayPaidThrough(sub({ id: SUB, status: "halted" }), bills)).toEqual(asked(paidTo));
    expect(razorpayPaidThrough(sub({ id: SUB, status: "halted" }), [...bills, inv("expired", 3)])).toBeNull();
  });

  it("Pay now opens the oldest bill owed, of this plan only", () => {
    const list = [inv("paid", 1), inv("issued", 3), inv("issued", 2), inv("issued", 0, { subscription_id: "sub_OtherOtherOthe" })];
    expect(oldestOwedInvoice(SUB, list)?.created_at).toBe(2);
    expect(oldestOwedInvoice(SUB, [inv("paid", 1)])).toBeNull();
    expect(oldestOwedInvoice(SUB, [inv("partially_paid", 4)])?.created_at).toBe(4);
  });

  it("Razorpay's own paid bill reads as paid, and its page is a link the console may open", () => {
    const real = razorpayInvoiceListSchema.parse(fixture("razorpay-invoices-paid.json")).items;
    const first = real[0];
    expect(first?.status).toBe("paid");
    expect(typeof first?.created_at).toBe("number");
    const paidEnd = new Date((first?.billing_end ?? 0) * 1000);
    expect(paidEnd.getTime()).toBeGreaterThan((first?.created_at ?? 0) * 1000);
    expect(razorpayOwes(sub({ id: "sub_FixtureCancel0", status: "active" }), real, paidEnd)).toBe(false);
    expect(razorpayOwes(sub({ id: "sub_FixtureCancel0", status: "halted" }), real, new Date(paidEnd.getTime() - 1000))).toBe(false);
    expect(razorpayOwes(sub({ id: "sub_FixtureCancel0", status: "halted" }), real, paidEnd)).toBe(true);
    expect(razorpayPayLinkSchema.safeParse(first?.short_url).success).toBe(true);
  });
});

describe("a Razorpay page link", () => {
  const table: [string, boolean][] = [
    ["https://rzp.io/rzp/MUp0Qi83", true],
    ["https://rzp.io/i/abc", true],
    ["https://razorpay.com/invoices/x", true],
    ["https://api.razorpay.com/v1/t/invoices/inv_x", true],
    ["http://rzp.io/rzp/MUp0Qi83", false],
    ["https://rzp.io.evil.example/rzp/x", false],
    ["https://evilrazorpay.com/x", false],
    ["https://user:pw@rzp.io/x", false],
    ["https://rzp.io:8443/x", false],
    ["javascript:alert(1)", false],
    ["//rzp.io/x", false],
    ["", false],
  ];
  it.each(table)("%s → %s", (link, ok) => {
    expect(razorpayPayLinkSchema.safeParse(link).success).toBe(ok);
  });
});

// India's prices are paid only from India (4b-ii). The real answers are Razorpay's own, from the test account on
// 2026-12-17: an Indian bank's Visa, its ₹5 check, UPI, and a foreign test card refused at Subscribe and at a changed card.
describe("where a payment came from", () => {
  const real = fixture("razorpay-payment-origins.json") as Record<string, Record<string, unknown>>;
  const read = (payment: unknown) => razorpayPaidFrom(razorpayPaymentSchema.parse(payment));
  const card = real["indianCard"] ?? {};
  const table: [string, unknown, "india" | "abroad" | "unsaid"][] = [
    ["an Indian bank's Visa", real["indianCard"], "india"],
    ["an Indian bank's Visa, its ₹5 check given back", real["indianCardCheck"], "india"],
    ["UPI, which has no card", real["upi"], "india"],
    ["a foreign card at Subscribe, whose bank Razorpay names as an Indian one", real["foreignCardAtSubscribe"], "abroad"],
    ["a foreign card at a changed card", real["foreignCardAtCardChange"], "abroad"],
    ["an Indian bank's Mastercard", { ...card, card: { network: "MasterCard", issuer: "HDFC", international: false } }, "india"],
    ["an Indian bank's RuPay", { ...card, card: { network: "RuPay", issuer: "SBIN", international: false } }, "india"],
    // Razorpay's documents: "This attribute will not be set for the card issued by a foreign bank" (HSBC India, Amex India).
    ["an Indian card of a foreign bank, with no bank named", { ...card, card: { network: "American Express", issuer: null, international: false } }, "india"],
    ["a bank account (e-mandate), which has no card", { ...card, method: "emandate", card: undefined }, "india"],
    ["only the card marked foreign", { ...card, international: false, card: { international: true } }, "abroad"],
    ["only the payment marked foreign", { ...card, international: true, card: { international: false } }, "abroad"],
    ["only the payment marked, and the card not shown", { ...card, international: true, card: null }, "abroad"],
    ["neither mark there", { ...card, international: undefined, card: undefined }, "unsaid"],
    ["both marks null", { ...card, international: null, card: { international: null } }, "unsaid"],
    ["marks that are no yes or no", { ...card, international: "no", card: { international: 0 } }, "unsaid"],
    ["no mark on the payment, an Indian card", { ...card, international: undefined }, "india"],
  ];
  it.each(table)("%s", (_name, payment, from) => {
    expect(read(payment)).toBe(from);
  });

  it("a mark Razorpay sends in a new shape never stops a payment being read, so a refund is never held up", () => {
    expect(razorpayPaymentSchema.safeParse({ ...card, international: "yes", card: "hidden" }).success).toBe(true);
  });

  it("the newest paid bill's payment is the one asked about: never another plan's, an unpaid one's, or an older month's", () => {
    const mine = "sub_ThrbKTOqIAPlzK";
    const bill = (over: Partial<RazorpayInvoice>): RazorpayInvoice => ({ id: "inv_ThvJuDTjESSOx9", entity: "invoice", status: "paid", subscription_id: mine, payment_id: "pay_AAAAAAAAAAAAAA", paid_at: 100, created_at: 90, ...over });
    expect(newestPaidBill(mine, [])).toBeNull();
    expect(newestPaidBill(mine, [bill({ status: "issued", payment_id: null, paid_at: null })])).toBeNull();
    expect(newestPaidBill(mine, [bill({ subscription_id: "sub_BBBBBBBBBBBBBB" })])).toBeNull();
    // Paid, and the bill names no payment: not the same as no bill paid (round one, H1).
    expect(newestPaidBill(mine, [bill({ payment_id: null })])).toEqual({ paymentRef: null, paidAt: 100 });
    expect(newestPaidBill(mine, [bill({ payment_id: "pay_OLDOLDOLDOLDOL", paid_at: 50 }), bill({ payment_id: null, paid_at: 200 })])).toEqual({ paymentRef: null, paidAt: 200 });
    const older = bill({ payment_id: "pay_OLDOLDOLDOLDOL", paid_at: 50 });
    const newer = bill({ payment_id: "pay_NEWNEWNEWNEWNE", paid_at: 200 });
    const owed = bill({ payment_id: null, status: "issued", paid_at: null, created_at: 300 });
    expect(newestPaidBill(mine, [newer, owed, older])).toEqual({ paymentRef: "pay_NEWNEWNEWNEWNE", paidAt: 200 });
    expect(newestPaidBill(mine, [older, newer, owed])).toEqual({ paymentRef: "pay_NEWNEWNEWNEWNE", paidAt: 200 });
    // A bill with no time of payment is placed by when it was made.
    expect(newestPaidBill(mine, [older, bill({ payment_id: "pay_MADEMADEMADEMA", paid_at: null, created_at: 60 })])).toEqual({ paymentRef: "pay_MADEMADEMADEMA", paidAt: null });
    // Asked about one month (4c): a bill paid before it began is an earlier month's, but for Razorpay's clock being a little
    // early; one that says no time of payment may be this month's, so it is asked about.
    const start = 1_000_000;
    const at = (paid: number | null, ref: string) => bill({ payment_id: ref, paid_at: paid, created_at: 60 });
    expect(newestPaidBill(mine, [at(start - 30 * 86_400, "pay_OLDOLDOLDOLDOL")], start)).toBeNull();
    expect(newestPaidBill(mine, [at(start - 3_601, "pay_OLDOLDOLDOLDOL")], start)).toBeNull();
    for (const paid of [start - 3_600, start, start + 2 * 86_400]) expect(newestPaidBill(mine, [at(paid, "pay_NEWNEWNEWNEWNE")], start)).toEqual({ paymentRef: "pay_NEWNEWNEWNEWNE", paidAt: paid });
    expect(newestPaidBill(mine, [at(null, "pay_MADEMADEMADEMA")], start)).toEqual({ paymentRef: "pay_MADEMADEMADEMA", paidAt: null });
  });

  it("how many payments a plan took, by Razorpay's own record (4c)", () => {
    const cases = [
      ["created", 0, false, 0],
      ["authenticated", 0, false, 0],
      ["authenticated", 0, true, 1], // a bigger size's rest of the month, which Razorpay does not count
      ["active", 0, false, 1], // its word that one was taken, before it counts it
      ["active", 1, false, 1],
      ["active", 2, true, 3],
      ["pending", 1, false, 1],
      ["halted", 3, false, 3],
      ["cancelled", 0, false, 0],
      ["cancelled", 1, false, 1],
      ["expired", 0, false, 0],
      ["completed", 120, false, 120],
    ] as const;
    for (const [status, paid_count, addOn, taken] of cases) expect(paymentsTaken({ status, paid_count }, addOn), `${status} ${String(paid_count)} ${String(addOn)}`).toBe(taken);
  });
});
