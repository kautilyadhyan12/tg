// Two pure rules for a gym's plan paid through Razorpay (ROADMAP Stage 3 item 1d-ii). No clock,
// no database, no Razorpay: the caller fetched the subscription and its invoices.
//
// Razorpay cannot take a cancel back, and a cancel at the end of the month leaves its record
// exactly as it was: `active`, the next charge still set, nothing scheduled (tried on the test
// account, 2026-10-01). So a cancel is our own record (`cancel_at_period_end`), sent to Razorpay
// in the hours before the paid month ends, and these rules read Razorpay's record against it.
import type { RazorpayInvoice, RazorpayPayment, RazorpaySubscription } from "@app/shared";
import type { LocalStatus } from "./machine.js";

/** Razorpay may charge a little after the moment a month ends; a period end this close to the
 *  one we hold is the same month. */
export const SAME_PERIOD_SLACK_MS = 60_000;

/** Invoices still owed: issued and not (fully) paid. */
export const RAZORPAY_OWED: ReadonlySet<string> = new Set(["issued", "partially_paid"]);

/** Our row of the plan, as the cancel rule needs it. */
export interface CancelRow {
  status: LocalStatus;
  cancelAtPeriodEnd: boolean;
  /** The end of the month the gym has paid for: the plan ends then when it is set to end. */
  currentPeriodEnd: Date | null;
  /** When the plan stopped being the gym's; null while live. */
  endedAt: Date | null;
  /** When the cancel went to Razorpay; for a plan whose payment was overdue, when Cancel was
   *  pressed, as it ends at once. Null until then. */
  cancelSentAt: Date | null;
}

export type CancelOutcome =
  /** No cancel of ours: Razorpay's record is read as it is. */
  | { kind: "none" }
  /** Set to end and the paid month still running: Razorpay's record, still set to end. */
  | { kind: "scheduled" }
  /** Razorpay has ended it for our cancel (a plan not yet charged can only be ended at once),
   *  but the gym paid to `currentPeriodEnd`: it stays the gym's, set to end, until then. */
  | { kind: "keep_live" }
  /** The paid month is over: the plan ends, whatever Razorpay says yet. */
  | { kind: "ended" }
  /** Razorpay took a payment for a month after the plan was to end: it is ended now and every
   *  payment from `after` on is refunded. */
  | { kind: "refund_after"; after: Date };

const LIVE: ReadonlySet<LocalStatus> = new Set(["trialing", "active", "past_due"]);
export const ENDED_AT_RAZORPAY: ReadonlySet<string> = new Set(["cancelled", "completed", "expired"]);

/** What Razorpay's record means for a plan our row holds. */
export function razorpayCancelOutcome(row: CancelRow | null, sub: RazorpaySubscription, askedAt: Date): CancelOutcome {
  if (row === null || !row.cancelAtPeriodEnd) return { kind: "none" };
  if (!LIVE.has(row.status)) {
    // Ended for our cancel: no later payment is the gym's to make, whatever Razorpay says of
    // the plan now (a bill can be paid from its own page after a cancel). The cut is the
    // earliest of the paid month's end, the cancel and the write that ended it: a payment
    // landing between them is still after the plan was to end.
    const after = earliest(row.currentPeriodEnd, row.cancelSentAt, row.endedAt);
    return after === null ? { kind: "none" } : { kind: "refund_after", after };
  }
  // A plan ended at once (its payment overdue) has no paid month left to run.
  if (row.status === "past_due") return { kind: "scheduled" };
  const end = row.currentPeriodEnd;
  if (end === null) return { kind: "scheduled" };
  if (sub.current_end !== null && sub.current_end * 1000 > end.getTime() + SAME_PERIOD_SLACK_MS) {
    return { kind: "refund_after", after: end };
  }
  if (askedAt.getTime() >= end.getTime()) return { kind: "ended" };
  if (ENDED_AT_RAZORPAY.has(sub.status)) return { kind: "keep_live" };
  return { kind: "scheduled" };
}

function earliest(...moments: (Date | null)[]): Date | null {
  let first: Date | null = null;
  for (const m of moments) if (m !== null && (first === null || m.getTime() < first.getTime())) first = m;
  return first;
}

/** Is a bill of this plan still unpaid? A payment that failed leaves its invoice owed, and a
 *  plan whose card was changed after it gave up (`halted`) goes `active` with those invoices
 *  still owed (Razorpay, "Payment Retries"). Paid only on Razorpay's own word: while Razorpay
 *  says a payment failed (`pending`, `halted`), the plan is paid only through the month its
 *  newest invoice, paid, covers (`razorpayPaidThrough`) — a halted plan is not charged again,
 *  so its next month is owed the moment that one ends — and an invoice in a state this code
 *  does not know never reads as paid. */
export function razorpayOwes(sub: RazorpaySubscription, invoices: readonly RazorpayInvoice[], askedAt: Date): boolean {
  const mine = invoices.filter((i) => i.subscription_id === sub.id);
  if (mine.some((i) => RAZORPAY_OWED.has(i.status))) return true;
  if (sub.status !== "pending" && sub.status !== "halted") return false;
  const through = razorpayPaidThrough(sub, mine);
  return through === null || askedAt.getTime() >= through.getTime();
}

/** The end of the month the newest invoice of this plan pays for, when that invoice is paid:
 *  its own billing period, else the plan's current month. Null when the newest is not paid. */
export function razorpayPaidThrough(sub: RazorpaySubscription, invoices: readonly RazorpayInvoice[]): Date | null {
  let newest: RazorpayInvoice | null = null;
  for (const invoice of invoices) {
    if (invoice.subscription_id !== sub.id) continue;
    if (newest === null || invoiceTime(invoice) > invoiceTime(newest)) newest = invoice;
  }
  if (newest?.status !== "paid") return null;
  const end = newest.billing_end ?? sub.current_end;
  return end === null ? null : new Date(end * 1000);
}

/** The oldest bill still owed, which Pay now opens: Razorpay keeps each month's bill, and a
 *  gym pays them in order. Null when nothing is owed. */
export function oldestOwedInvoice(subscriptionId: string, invoices: readonly RazorpayInvoice[]): RazorpayInvoice | null {
  let oldest: RazorpayInvoice | null = null;
  for (const invoice of invoices) {
    if (invoice.subscription_id !== subscriptionId || !RAZORPAY_OWED.has(invoice.status)) continue;
    if (oldest === null || invoiceTime(invoice) < invoiceTime(oldest)) oldest = invoice;
  }
  return oldest;
}

/** Razorpay's own clock may stamp a month's payment a little before that month's start; one paid longer before it than this
 *  (in seconds) is an earlier month's. */
const MONTH_START_SLACK_S = 60 * 60;

/** The newest bill this plan has paid: the payment behind it and when it was paid (Unix seconds), each null when the bill
 *  does not say; or null when no bill shows as paid. With `monthStart` (Unix seconds), a bill paid before that month began
 *  is not its payment: Razorpay may say the month is paid before it lists the bill, and last month's says nothing of it. */
export function newestPaidBill(
  subscriptionId: string,
  invoices: readonly RazorpayInvoice[],
  monthStart: number | null = null,
): { paymentRef: string | null; paidAt: number | null } | null {
  let newest: { paymentRef: string | null; paidAt: number | null; at: number } | null = null;
  for (const invoice of invoices) {
    if (invoice.subscription_id !== subscriptionId || invoice.status !== "paid") continue;
    if (monthStart !== null && invoice.paid_at != null && invoice.paid_at < monthStart - MONTH_START_SLACK_S) continue;
    const at = invoice.paid_at ?? invoiceTime(invoice);
    if (newest === null || at >= newest.at) newest = { paymentRef: invoice.payment_id ?? null, paidAt: invoice.paid_at ?? null, at };
  }
  return newest === null ? null : { paymentRef: newest.paymentRef, paidAt: newest.paidAt };
}

/** How many payments of this plan Razorpay's record says it took: its months (`paid_count`), at least one once it is
 *  `active`, and `addOn`, a bigger size's rest of the month, which Razorpay does not count among them. */
export function paymentsTaken(sub: Pick<RazorpaySubscription, "status" | "paid_count">, addOn: boolean): number {
  return Math.max(sub.paid_count, sub.status === "active" ? 1 : 0) + (addOn ? 1 : 0);
}

/** Where a payment came from, as Razorpay marks it: India's price list is paid only from India (Kd, RULINGS 2026-12-09;
 *  4b-ii). `abroad` when either mark says a card from outside India; `india` when Razorpay says it was not one (an Indian
 *  bank's Visa, Mastercard or RuPay, UPI, a bank account); `unsaid` when it says neither. */
export type PaidFrom = "india" | "abroad" | "unsaid";

export function razorpayPaidFrom(payment: Pick<RazorpayPayment, "international" | "card">): PaidFrom {
  const marks = [payment.international, payment.card?.international];
  if (marks.includes(true)) return "abroad";
  return marks.includes(false) ? "india" : "unsaid";
}

function invoiceTime(invoice: RazorpayInvoice): number {
  return invoice.created_at ?? invoice.paid_at ?? 0;
}

/** Razorpay takes no payment under ₹1 (its smallest amount, 100 paise). */
export const RAZORPAY_MIN_CHARGE_MINOR = 100;

export type UpgradeCharge =
  /** Taken as the window is paid: the difference for the rest of the month paid, in paise. */
  | { kind: "charge"; minor: number }
  /** Under ₹1, or the bigger size costs no more: nothing is taken now. */
  | { kind: "free" }
  /** The month paid is over (or has no length): there is no rest of it to price. */
  | { kind: "month_over" };

/** What a bigger size costs now on a plan paid through Razorpay: the difference between the two
 *  monthly prices for the share of the month paid that is still to run, to the second, rounded
 *  to the nearest paisa (Kd, RULINGS 2026-09-25: a bigger size is charged for the rest of the
 *  month at once, then the new price from the next bill). `periodStart` and `periodEnd` are the
 *  month Razorpay last charged (its `current_start` and `current_end`). */
export function upgradeCharge(input: { fromMinor: number; toMinor: number; periodStart: Date; periodEnd: Date; now: Date }): UpgradeCharge {
  const start = Math.floor(input.periodStart.getTime() / 1000);
  const end = Math.floor(input.periodEnd.getTime() / 1000);
  const now = Math.floor(input.now.getTime() / 1000);
  if (end <= start || now >= end) return { kind: "month_over" };
  const difference = input.toMinor - input.fromMinor;
  if (difference <= 0) return { kind: "free" };
  // A clock behind Razorpay's: the whole month is still to run, never more.
  const left = Math.min(end - now, end - start);
  // At most ₹10 lakh × 31 days in seconds: well inside a safe integer.
  const minor = Math.round((difference * left) / (end - start));
  if (!Number.isSafeInteger(minor)) throw new Error("upgrade charge out of range");
  return minor < RAZORPAY_MIN_CHARGE_MINOR ? { kind: "free" } : { kind: "charge", minor };
}
