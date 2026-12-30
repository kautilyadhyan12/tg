// BILLS AND PAYMENTS — Part 3 §14.2; ROADMAP Stage 2 items 18a-i and 18a-ii.
//
// The gym's notebook: a bill for each period of a held membership that is owed, and
// the payments recorded against it. The app holds nobody's money; a payment here is
// what staff say they were handed. This file is the words and the wire; the rules are
// in `memberBillRules.ts`.
//
// How it sits with `heldMemberships.ts`: `paidPeriods` is still the count of periods
// paid, and the one thing every date is worked out from. A bill is opened for a
// period at or after that count; a payment that settles the bill of period
// `paidPeriods` moves the count on by one, through `moveHeldMembership`. A period
// counted paid with no bill is one the gym's own list said was paid, or one marked
// before bills were kept.
import { z } from "zod";
import { SALES_TAX_PCM_MAX, TAX_RATES_MAX } from "./memberships.js";
import { cardDeclinedSchema, cardRefusedSchema, cardSeenSchema, cardUncheckedSchema, paymentNotRecordedSchema, terminalUncheckedSchema } from "./cardCharges.js";
import { chargeStopSchema, chargebackSeenSchema } from "./chargebacks.js";
import { appPaymentCheckSchema, appPaymentOpenSchema } from "./appPayments.js";

export const MEMBER_BILL_STATUSES = ["open", "paid", "void", "refunded"] as const;
export const memberBillStatusSchema = z.enum(MEMBER_BILL_STATUSES);
export type MemberBillStatus = z.infer<typeof memberBillStatusSchema>;

/** How a payment was made. `link` is the gym's own payment link (18c), `company` a
 *  connected payment company (18d), `terminal` a card on the gym's Square Terminal
 *  (18d-vi-a) and `app` the member paying on Square's own page from the app (18k-ii-a); staff record the
 *  others by hand. A payment taken in Square's own app is recorded
 *  by hand too, since Square Point of Sale was taken out (18d-iii-b-v). `upi` is paid to the gym's own UPI
 *  ID or QR code (18r), in India only. `online` is somebody joining on Square's own page from the business's website,
 *  and `cash_app` the same page paid with Cash App, in the United States (Q7). */
export const MEMBER_PAYMENT_METHODS = ["cash", "upi", "card_at_desk", "bank_transfer", "link", "company", "terminal", "app", "online", "cash_app"] as const;
export const memberPaymentMethodSchema = z.enum(MEMBER_PAYMENT_METHODS);
export type MemberPaymentMethod = z.infer<typeof memberPaymentMethodSchema>;

export const MEMBER_PAYMENT_BY_HAND = ["cash", "upi", "card_at_desk", "bank_transfer"] as const;
export const memberPaymentByHandSchema = z.enum(MEMBER_PAYMENT_BY_HAND);
export type MemberPaymentByHand = z.infer<typeof memberPaymentByHandSchema>;

/** The ways staff record by hand for a gym in this country: UPI in India alone (18r). */
export function paymentMethodsByHand(country: string | null): readonly MemberPaymentByHand[] {
  return MEMBER_PAYMENT_BY_HAND.filter((method) => method !== "upi" || country === "IN");
}

/** Whether a gym in this country records payments this way. Any method but UPI, anywhere. */
export function paymentMethodOffered(country: string | null, method: MemberPaymentMethod): boolean {
  return method !== "upi" || country === "IN";
}

/** The server's answer to UPI sent for a gym outside India. */
export const UPI_ONLY_IN_INDIA = "UPI can be recorded only by a gym in India. Choose another payment method.";

/** How a sale at the desk was paid: by hand, or on the gym's Square Terminal (18d-vi-b-ii). */
export const SALE_PAYMENT_METHODS = [...MEMBER_PAYMENT_BY_HAND, "terminal"] as const;
export const salePaymentMethodSchema = z.enum(SALE_PAYMENT_METHODS);
export type SalePaymentMethod = z.infer<typeof salePaymentMethodSchema>;

export const MEMBER_PAYMENT_METHOD_WORDS: Readonly<Record<MemberPaymentMethod, string>> = {
  cash: "Cash",
  upi: "UPI",
  card_at_desk: "Card at the desk",
  bank_transfer: "Bank transfer",
  link: "Payment link",
  company: "Card on file",
  terminal: "Card on Terminal",
  app: "In the app",
  online: "Online payment",
  cash_app: "Cash App",
};

/** Taken through Square, on the Terminal, from the card on file (18d-iii-i) or on Square's own page from the app
 *  (18k-ii-a): Square holds the money, so it is refunded there and never voided here. */
export function paidThroughSquare(method: MemberPaymentMethod): boolean {
  return method === "terminal" || method === "company" || method === "app" || method === "online" || method === "cash_app";
}

/** Why staff cancelled a bill: picked, never typed, so no sentence about a person is kept. */
export const BILL_CANCEL_REASONS = ["mistake", "not_charging", "other"] as const;
export const billCancelReasonSchema = z.enum(BILL_CANCEL_REASONS);
export type BillCancelReason = z.infer<typeof billCancelReasonSchema>;

export const BILL_CANCEL_REASON_WORDS: Readonly<Record<BillCancelReason, string>> = {
  mistake: "Billed by mistake",
  not_charging: "Not charging for this one",
  other: "Something else",
};

/** Why money was given back: picked, as above. */
export const REFUND_REASONS = ["paid_twice", "charged_too_much", "leaving", "other"] as const;
export const refundReasonSchema = z.enum(REFUND_REASONS);
export type RefundReason = z.infer<typeof refundReasonSchema>;

/** The picked reasons, and `chargeback`: the bank gave the money back and the gym lost (18d-iv-e-ii-a). The app writes it; nobody picks it. */
export const REFUND_REASONS_KEPT = [...REFUND_REASONS, "chargeback"] as const;
export const refundReasonKeptSchema = z.enum(REFUND_REASONS_KEPT);
export type RefundReasonKept = z.infer<typeof refundReasonKeptSchema>;

export const REFUND_REASON_WORDS: Readonly<Record<RefundReasonKept, string>> = {
  paid_twice: "Paid twice",
  charged_too_much: "Charged too much",
  leaving: "Leaving or cancelled",
  other: "Something else",
  chargeback: "Chargeback lost",
};

/** Why staff voided a payment (18o): picked, never typed. */
export const PAYMENT_VOID_REASONS = ["mistake", "wrong_amount", "wrong_person", "other"] as const;
/** The picked reasons, and `not_this_bill`: a payment taken in Square's own app taken off the bill it was put on
 *  (18d-iii-b-i), kept on payments voided so before Square Point of Sale was taken out (18d-iii-b-v); never asked for now. */
export const PAYMENT_VOID_REASONS_KEPT = [...PAYMENT_VOID_REASONS, "not_this_bill"] as const;
export const paymentVoidReasonSchema = z.enum(PAYMENT_VOID_REASONS_KEPT);
export type PaymentVoidReason = z.infer<typeof paymentVoidReasonSchema>;

export const PAYMENT_VOID_REASON_WORDS: Readonly<Record<PaymentVoidReason, string>> = {
  mistake: "Recorded by mistake",
  wrong_amount: "Wrong amount",
  wrong_person: "Wrong person",
  other: "Something else",
  not_this_bill: "Not this bill",
};

/** Why staff voided a refund (18o): picked, as above. */
export const REFUND_VOID_REASONS = ["mistake", "wrong_amount", "other"] as const;
export const refundVoidReasonSchema = z.enum(REFUND_VOID_REASONS);
export type RefundVoidReason = z.infer<typeof refundVoidReasonSchema>;

/** The picked reasons, `square_failed`: Square took a refund to the card up, then said it failed (18d-iv-a), and `in_square`: a refund
 *  noted by card that Square's own record of that money replaced (18d-iv-d-i). The app writes them; nobody picks them. */
export const REFUND_VOID_REASONS_KEPT = [...REFUND_VOID_REASONS, "square_failed", "in_square"] as const;
export const refundVoidKeptSchema = z.enum(REFUND_VOID_REASONS_KEPT);
export type RefundVoidKept = z.infer<typeof refundVoidKeptSchema>;

export const REFUND_VOID_REASON_WORDS: Readonly<Record<RefundVoidKept, string>> = {
  mistake: "Recorded by mistake",
  wrong_amount: "Wrong amount",
  other: "Something else",
  square_failed: "Square could not refund it",
  in_square: "Replaced by Square's own record. If more went back than Square shows, record it again",
};

/** How money went back: by hand, or to the card that paid, through Square (18d-iv-a), which reads as that payment's own
 *  way ("Card on Terminal", "Card on file", "In the app"). */
export const MEMBER_REFUND_METHODS = [...MEMBER_PAYMENT_BY_HAND, "company", "terminal", "app", "online", "cash_app"] as const;
export const memberRefundMethodSchema = z.enum(MEMBER_REFUND_METHODS);
export type MemberRefundMethod = z.infer<typeof memberRefundMethodSchema>;

/** A fee for a late cancel or a no-show (18h-i): a bill of the membership the booking
 *  used, of no period. It is the amount the gym set, its tax in, and it moves no date. A
 *  freeze fee (18z) is one for each month a renewing membership is frozen. An early cancellation
 *  fee (18v-ii-b) is one for a membership ended inside its minimum term. */
export const MEMBER_FEES = ["late_cancel", "no_show", "freeze", "leave_early"] as const;
export const memberFeeKindSchema = z.enum(MEMBER_FEES);
export type MemberFeeKind = z.infer<typeof memberFeeKindSchema>;

export const MEMBER_FEE_WORDS: Readonly<Record<MemberFeeKind, string>> = {
  late_cancel: "Late cancel fee",
  no_show: "No-show fee",
  freeze: "Freeze fee",
  leave_early: "Early cancellation fee",
};

/** What a fee is called on a receipt, in a download and in the day's takings. */
export function feeItemName(fee: MemberFeeKind, forName: string): string {
  return `${MEMBER_FEE_WORDS[fee]} · ${forName}`;
}

/** How many days after its due date an unpaid bill reads Overdue: the gym's own number. */
export const BILL_OVERDUE_DAYS_DEFAULT = 0;
export const BILL_OVERDUE_DAYS_MAX = 60;
/** How many of a membership's bills a person's page is sent at first, newest first. */
export const BILLS_SHOWN = 12;

export const MEMBER_BILL_STATES = ["paid", "due", "overdue", "void", "refunded"] as const;
export const memberBillStateSchema = z.enum(MEMBER_BILL_STATES);
export type MemberBillState = z.infer<typeof memberBillStateSchema>;

// ── The wire ────────────────────────────────────────────────────────────────

/** A receipt's number: the gym's own count of its payments, refunds and sales (18g-i). */
export const receiptNumberSchema = z.number().int().min(1).max(2_147_483_647);

const daySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const minorSchema = z.number().int().min(0).max(99_999_999);

/** One tax of a bill (18b-v-b), as it was opened: the rate's name and percentage then, whether
 *  the price held it, and how much it is. */
export const billTaxSchema = z
  .object({ name: z.string(), pcm: z.number().int().min(1).max(SALES_TAX_PCM_MAX), included: z.boolean(), minor: minorSchema })
  .strict();
export type BillTax = z.infer<typeof billTaxSchema>;
/** A bill's taxes, in the order charged; empty for none. */
export const billTaxesSchema = z.array(billTaxSchema).max(TAX_RATES_MAX);

/** A refund sent to the card through Square (18d-iv-a): where it stands there, and the card, where Square named it. `late`:
 *  still pending after Square's 14 days. `pressId`: the press it came from (`cardRefundResponseSchema`). */
export const squareRefundSeenSchema = z
  .object({ state: z.enum(["pending", "completed"]), card: cardSeenSchema.nullable(), late: z.boolean(), pressId: z.uuid().nullable().default(null), inSquare: z.boolean().default(false), shelfAsked: z.boolean().default(false) })
  .strict();
export type SquareRefundSeen = z.infer<typeof squareRefundSeenSchema>;

/** A refund staff noted against a payment: the gym gave the money back itself, and this
 *  is its note of that. The app moves no money. */
export const memberRefundSchema = z
  .object({
    id: z.uuid(),
    amountMinor: minorSchema,
    /** How the gym gave it back. */
    method: memberRefundMethodSchema,
    /** The gym's own day it was noted on. */
    refundedOn: daySchema,
    reason: refundReasonKeptSchema,
    by: z.string().nullable(),
    /** Its receipt's number, the gym's own (18g-i). */
    receiptNumber: receiptNumberSchema,
    /** Sent to the card through Square; null for one noted by hand. */
    square: squareRefundSeenSchema.nullable().default(null),
  })
  .strict();
export type MemberRefund = z.infer<typeof memberRefundSchema>;

/** Who voided a row, on the gym's own day, and why; the reason is null for one voided
 *  before reasons were kept, `by` where that member of staff has since left the app. */
const voidedBy = <T extends z.ZodType>(reason: T) => z.object({ reason: reason.nullable(), on: daySchema, by: z.string().nullable() }).strict();

/** A refund staff voided (18o): kept on the page, struck through, and counted in nothing. */
export const voidedMemberRefundSchema = memberRefundSchema.extend({ voided: voidedBy(refundVoidKeptSchema) }).strict();
export type VoidedMemberRefund = z.infer<typeof voidedMemberRefundSchema>;

/** A refund to the card with no answer, or none ever (`lost`), said under its payment. `decided`: staff said no refund is needed. */
export const cardRefundOpenSchema = z
  .object({ amountMinor: minorSchema, on: daySchema, lost: z.boolean(), noRecord: z.boolean().default(false), failedInSquare: z.boolean().default(false), onTerminal: z.boolean().default(false), decided: z.object({ on: daySchema, by: z.string().nullable() }).strict().nullable().default(null) })
  .strict();
export type CardRefundOpen = z.infer<typeof cardRefundOpenSchema>;

export const memberPaymentSchema = z
  .object({
    id: z.uuid(),
    amountMinor: minorSchema,
    method: memberPaymentMethodSchema,
    /** The gym's own day it was recorded on. */
    paidOn: daySchema,
    /** The member of staff who recorded it; null where they have since left the app. */
    by: z.string().nullable(),
    /** The refunds that stand against it, oldest first. */
    refunds: z.array(memberRefundSchema),
    /** The refunds against it that staff voided, oldest first: counted in nothing. */
    voidedRefunds: z.array(voidedMemberRefundSchema),
    /** What a refund can still be noted for; 0 where none can (`refundMemberPayment`). */
    refundableMinor: minorSchema,
    /** Its receipt's number, the gym's own (18g-i). */
    receiptNumber: receiptNumberSchema,
    /** The card on file it was charged to (18d-iii-i); null for every other way. */
    card: cardSeenSchema.nullable().default(null),
    /** A refund to the card Square has not answered (18d-iv-a): `lost`, never answered, so it is checked in Square. */
    cardRefund: cardRefundOpenSchema.nullable().default(null),
    /** The chargebacks on it, oldest first (18d-iv-e-i), for staff who may bill. */
    chargebacks: z.array(chargebackSeenSchema).default([]),
  })
  .strict();
export type MemberPayment = z.infer<typeof memberPaymentSchema>;

/** A payment staff voided (18o): kept on the page, struck through, and counted in nothing.
 *  A payment is voided only once no refund stands on it, so it carries voided ones alone. */
export const voidedMemberPaymentSchema = memberPaymentSchema
  .omit({ refunds: true, refundableMinor: true, cardRefund: true, chargebacks: true })
  .extend({ voided: voidedBy(paymentVoidReasonSchema) })
  .strict();
export type VoidedMemberPayment = z.infer<typeof voidedMemberPaymentSchema>;

export const memberBillSchema = z
  .object({
    id: z.uuid(),
    periodIndex: z.number().int().min(0),
    covers: z.object({ from: daySchema, to: daySchema }).strict().nullable(),
    /** The part month before the gym's billing day (18y): the first bill of one billed from it. */
    part: z.boolean().default(false),
    /** What the person pays for it, its tax in. */
    amountMinor: minorSchema,
    /** The taxes in `amountMinor` (18b-iii; 18b-v-b), as the bill was opened, in the order
     *  charged: each rate's name and percentage then, whether the price held it, and how much
     *  it is. Empty for none. */
    taxes: billTaxesSchema,
    /** The joining fee in `amountMinor`, before any tax added on top (18t): on the bill the
     *  membership was given with; 0 on every other. */
    joiningFeeMinor: minorSchema.default(0),
    /** A change's credit taken off it, before tax (18x): what the membership it replaced had
     *  paid for the days not yet used. Not inside `amountMinor`; 0 on every other bill. */
    changeCreditMinor: minorSchema.default(0),
    /** The money on it whose days a change moved to the membership that replaced this one (18x):
     *  never refunded from this bill. 0 on every other bill. */
    movedMinor: minorSchema.default(0),
    paidMinor: minorSchema,
    dueOn: daySchema,
    state: memberBillStateSchema,
    /** The refunds that stand against its payments, added up. */
    refundedMinor: minorSchema,
    /** Who cancelled it and why, where staff did; null for one cancelled with its
     *  membership, and for every bill that is not cancelled. */
    cancelled: z.object({ reason: billCancelReasonSchema, on: daySchema, by: z.string().nullable() }).strict().nullable(),
    /** What a member's Refer a friend gift took off it, before tax (20e-ii-b-ii-a); null for none. */
    gift: z
      .object({ offMinor: minorSchema, currency: z.string().regex(/^[A-Z]{3}$/), friendName: z.string().min(1).nullable().default(null) })
      .strict()
      .nullable()
      .default(null),
    payments: z.array(memberPaymentSchema),
    /** The payments on it that staff voided, in the order they were recorded. */
    voidedPayments: z.array(voidedMemberPaymentSchema),
    /** A chargeback stopped the app charging this by itself, or one since ended left it past the days the app charges (18d-iv-e-i). */
    chargeStop: chargeStopSchema.nullable().default(null),
    /** Its newest charge to a card on file was declined, and it is still owed (18d-iii-i). */
    cardDeclined: cardDeclinedSchema.nullable().default(null),
    /** Its newest charge to a card on file Square never answered, and it is still owed. */
    cardUnchecked: cardUncheckedSchema.nullable().default(null),
    /** Its newest charge to a card on file Square refused on the first ask, and it is still owed (M5): nothing was taken. */
    cardRefused: cardRefusedSchema.nullable().default(null),
    /** Money Square took for it from the card on file or on the Terminal that could not be recorded on it, while it is
     *  still owed (M5): the newest. */
    notRecorded: paymentNotRecordedSchema.nullable().default(null),
    /** Its newest payment on the Terminal that Square never answered, while it is still owed (M5). */
    terminalUnchecked: terminalUncheckedSchema.nullable().default(null),
    /** A card on file is being charged for it: Square has not answered yet. */
    charging: z.boolean().default(false),
  })
  .strict();
export type MemberBill = z.infer<typeof memberBillSchema>;

/** Where a fee stands: owed (due or overdue), paid, refunded in full (18d-iv-b-i), waived by staff,
 *  or taken off once its payment was voided after the booking stopped counting (marked came, or the
 *  class did not run). An unpaid fee taken off by itself, with no payment ever, is not sent. */
export const MEMBER_FEE_STATES = ["due", "overdue", "paid", "refunded", "waived", "removed"] as const;
export type MemberFeeState = (typeof MEMBER_FEE_STATES)[number];

/** One fee of a membership, and what staff can do about it now. */
export const memberFeeSchema = z
  .object({
    id: z.uuid(),
    fee: memberFeeKindSchema,
    /** A class's fee, a personal training session's (18h-ii), or the membership's own freeze fee (18z). */
    of: z.enum(["class", "pt", "membership"]).default("class"),
    /** The class it was for, as it was named then, or "Personal training with Ravi", and its day;
     *  a freeze fee's membership and the first day of the month it is for. */
    forName: z.string().min(1),
    on: daySchema,
    /** A freeze fee's last day of that month; null for every other fee. */
    to: daySchema.nullable().default(null),
    amountMinor: minorSchema,
    /** Its taxes, as on a bill (18b-v-b). */
    taxes: billTaxesSchema,
    dueOn: daySchema,
    state: z.enum(MEMBER_FEE_STATES),
    /** Who waived it, on the gym's own day; null where it was not waived. */
    waived: z.object({ on: daySchema, by: z.string().nullable() }).strict().nullable(),
    /** Its booking still counts as the late cancel or no-show it was opened for. False once
     *  staff marked them came, the class was cancelled, or the session is gone: a fee paid before that stays paid,
     *  and voiding its payment takes the fee off instead of making it owed again. */
    stillOwed: z.boolean().default(true),
    /** Staff kept it, no longer owed, rather than refund it (18d-iv-b-iii). */
    kept: z.object({ on: daySchema, by: z.string().nullable() }).strict().nullable().default(null),
    /** The refunds that stand against its payment (18d-iv-b-i). */
    refundedMinor: minorSchema.default(0),
    payments: z.array(memberPaymentSchema),
    voidedPayments: z.array(voidedMemberPaymentSchema),
    /** A chargeback stopped the app charging this by itself, or one since ended left it past the days the app charges (18d-iv-e-i). */
    chargeStop: chargeStopSchema.nullable().default(null),
    /** As a bill's (18d-iii-i). */
    cardDeclined: cardDeclinedSchema.nullable().default(null),
    cardUnchecked: cardUncheckedSchema.nullable().default(null),
    cardRefused: cardRefusedSchema.nullable().default(null),
    notRecorded: paymentNotRecordedSchema.nullable().default(null),
    charging: z.boolean().default(false),
    /** A payment for this fee waits on the Terminal (M4): a fee no longer owed is not taken off until it ends. */
    terminalWaiting: z.boolean().default(false),
    /** The last payment for this fee on the Terminal that Square never answered, while the fee is open (M4): the money may
     *  have been taken, so staff check Square first. `on`: the gym's own day it was sent. */
    terminalUnchecked: terminalUncheckedSchema.nullable().default(null),
    /** A member's payment page open on Square for this fee (18k-ii-b): nothing else is paid, voided or changed on the
     *  membership until it closes, and the fee is not taken off meanwhile. */
    appPayment: appPaymentOpenSchema.nullable().default(null),
    /** A member's page for this fee that ended with money Square may have taken and that is not on it, while it is owed. */
    appCheck: appPaymentCheckSchema.nullable().default(null),
    can: z
      .object({
        pay: z.boolean(),
        waive: z.boolean(),
        /** The payment that can be voided: the one that paid it. */
        voidPaymentId: z.uuid().nullable(),
      })
      .strict(),
  })
  .strict();
export type MemberFee = z.infer<typeof memberFeeSchema>;

/** What a bill says beside its amount, in the order a month with several reads them (33e-ii): one still to be paid before
 *  any money given back, then the ones that ask for nothing. `billReads` says which. */
export const MEMBER_BILL_READS = ["overdue", "due", "refund_pending", "chargeback_lost", "refunded", "part_refunded", "paid", "void"] as const;
export const memberBillReadSchema = z.enum(MEMBER_BILL_READS);
export type MemberBillRead = z.infer<typeof memberBillReadSchema>;

/** One month of a membership that has bills (`billMonths`): how many, what the one to act on first says, and how many say it. */
export const memberBillMonthSchema = z
  .object({ month: z.string().regex(/^\d{4}-\d{2}$/), bills: z.number().int().min(1), reads: memberBillReadSchema, of: z.number().int().min(1) })
  .strict();
export type MemberBillMonth = z.infer<typeof memberBillMonthSchema>;

/** A membership's bills and what staff can do about them, for a reader who holds the
 *  `billing.members` tick. `pay` is the one period a payment can be taken for; `undo`
 *  the one payment, or the one older mark with no payment behind it, that can be taken
 *  back. */
export const memberBillingSchema = z
  .object({
    /** The newest `BILLS_SHOWN`, newest first (every one where it is billed once a year or only once), and always the one `pay`
     *  is for. A year's others are read with `memberBillsYearResponseSchema`. */
    bills: z.array(memberBillSchema),
    billsNotShown: z.number().int().min(0),
    /** Every month that has a bill, oldest first, worked out from all of them, those not in `bills` too (33e-ii). */
    months: z.array(memberBillMonthSchema),
    pay: z
      .object({
        periodIndex: z.number().int().min(0),
        /** The days that period covers; null for a membership of one period. */
        covers: z.object({ from: daySchema, to: daySchema }).strict().nullable(),
        leftMinor: minorSchema,
        dueOn: daySchema,
        state: z.enum(["due", "overdue"]),
        /** A period with no bill yet (M5): money Square took for it that could not be recorded, how its newest charge to a
         *  card on file ended where it took nothing (declined, refused, or never answered), and its newest payment on the
         *  Terminal Square never answered, each said here as a bill would say it. On a period with a bill, the bill says
         *  them. A decline here has no retry day and no email: neither is known for a period with no bill. */
        notRecorded: paymentNotRecordedSchema.nullable().default(null),
        cardDeclined: cardDeclinedSchema.nullable().default(null),
        cardRefused: cardRefusedSchema.nullable().default(null),
        cardUnchecked: cardUncheckedSchema.nullable().default(null),
        terminalUnchecked: terminalUncheckedSchema.nullable().default(null),
      })
      .strict()
      .nullable(),
    /** The one bill staff can cancel now: the bill `pay` is for, where it is open with
     *  nothing paid on it. */
    cancel: z.object({ billId: z.uuid() }).strict().nullable(),
    undo: z
      .discriminatedUnion("kind", [
        z.object({ kind: z.literal("payment"), paymentId: z.uuid() }).strict(),
        z.object({ kind: z.literal("mark"), paidPeriods: z.number().int().min(0) }).strict(),
      ])
      .nullable(),
    /** Its late cancel and no-show fees, newest first (18h-i). */
    fees: z.array(memberFeeSchema).default([]),
    /** Change membership (18x, `changeFrom`): what a change today takes off its first bill and
     *  the first day of a change on the next payment date, or why it cannot be changed. Null
     *  for one that is over. */
    change: z
      .discriminatedUnion("ok", [
        z.object({ ok: z.literal(true), creditMinor: minorSchema, daysLeft: z.number().int().min(0), nextOn: daySchema.nullable() }).strict(),
        z.object({ ok: z.literal(false), reason: z.enum(["not_changeable", "frozen", "not_started", "unpaid", "changed_already"]) }).strict(),
      ])
      .nullable()
      .default(null),
    /** Its cooling-off period (18v-iii), while it is open or once it was cancelled in it: what was paid on its
     *  bills and is not given back yet, and the newest payment with some of it left, whose bill is always among
     *  `bills`. Null otherwise, and once nothing is left. */
    coolingOffRefund: z.object({ leftMinor: z.number().int().min(1), paymentId: z.uuid() }).strict().nullable().default(null),
    /** A member's payment page open on Square for `pay`'s bill (18k-ii-a): nothing else is paid, voided or changed on the
     *  membership until it closes. A page for one of its fees is that fee's (`memberFeeSchema.appPayment`). */
    appPayment: appPaymentOpenSchema.nullable().default(null),
    /** A member's page that ended with money Square may have taken and that is not on `pay`'s bill (18k-ii-a). */
    appCheck: appPaymentCheckSchema.nullable().default(null),
  })
  .strict();
export type MemberBilling = z.infer<typeof memberBillingSchema>;

/** One year of a membership's bills, newest first (33e-ii): those whose month (`billMonth`) is in it, for a reader who holds
 *  the `billing.members` tick. Asked for by the year, or by a payment on one of its bills, for a link that opens that payment. */
export const memberBillsYearQuerySchema = z.union([
  z.object({ year: z.string().regex(/^[12]\d{3}$/).transform(Number) }).strict(),
  z.object({ paymentId: z.uuid() }).strict(),
]);
export type MemberBillsYearQuery = z.infer<typeof memberBillsYearQuerySchema>;
export const memberBillsYearResponseSchema = z
  .object({ membershipId: z.uuid(), year: z.number().int(), bills: z.array(memberBillSchema) })
  .strict();
export type MemberBillsYearResponse = z.infer<typeof memberBillsYearResponseSchema>;

/** `requestKey` is made by the screen once a form: the same key twice is one payment.
 *  `periodIndex` is the period the screen was shown; a payment for any other is refused. */
export const recordMemberPaymentRequestSchema = z
  .object({
    requestKey: z.uuid(),
    periodIndex: z.number().int().min(0).max(100_000),
    amountMinor: z.number().int().min(1).max(99_999_999),
    method: memberPaymentByHandSchema,
  })
  .strict();
export type RecordMemberPaymentRequest = z.infer<typeof recordMemberPaymentRequestSchema>;

/** A fee is paid all at once: `amountMinor` is what the screen showed, refused where the
 *  fee is no longer that. */
export const recordMemberFeePaymentRequestSchema = z
  .object({
    requestKey: z.uuid(),
    amountMinor: z.number().int().min(1).max(99_999_999),
    method: memberPaymentByHandSchema,
  })
  .strict();
export type RecordMemberFeePaymentRequest = z.infer<typeof recordMemberFeePaymentRequestSchema>;

export const waiveMemberFeeRequestSchema = z.object({}).strict();

export const voidMemberPaymentRequestSchema = z.object({ reason: z.enum(PAYMENT_VOID_REASONS) }).strict();
export type VoidMemberPaymentRequest = z.infer<typeof voidMemberPaymentRequestSchema>;

export const voidMemberRefundRequestSchema = z.object({ reason: refundVoidReasonSchema }).strict();
export type VoidMemberRefundRequest = z.infer<typeof voidMemberRefundRequestSchema>;

export const cancelMemberBillRequestSchema = z.object({ reason: billCancelReasonSchema }).strict();
export type CancelMemberBillRequest = z.infer<typeof cancelMemberBillRequestSchema>;

/** `requestKey` is made by the screen once a form: the same key twice is one refund. */
export const noteMemberRefundRequestSchema = z
  .object({
    requestKey: z.uuid(),
    amountMinor: z.number().int().min(1).max(99_999_999),
    method: memberPaymentByHandSchema,
    reason: refundReasonSchema,
  })
  .strict();
export type NoteMemberRefundRequest = z.infer<typeof noteMemberRefundRequestSchema>;

/** `billDay`: the day of the month every new monthly or yearly membership is billed on, its
 *  first bill the part month up to it (18y); null bills each from the day it starts. 28 at most,
 *  so every month has it (`BILL_DAY_MAX` in `heldMemberships.ts`). Left out, it is as it was. */
const billDaySchema = z.number().int().min(1).max(28).nullable();
/** `freezeFeeMinor`: charged for each month a renewing membership is frozen (18z); 0 for none.
 *  Left out, it is as it was. */
const freezeFeeSchema = z.number().int().min(0).max(99_999_999);
/** `overdueAfterDays`: the days of grace before an unpaid bill reads Overdue. Left out, it is as it was. */
const overdueDaysSchema = z.number().int().min(0).max(BILL_OVERDUE_DAYS_MAX);
/** A Save sends only the settings the person changed, so it never puts back another person's change. */
export const billSettingsSchema = z
  .object({
    overdueAfterDays: overdueDaysSchema.optional(),
    billDay: billDaySchema.optional(),
    freezeFeeMinor: freezeFeeSchema.optional(),
    /** Email cardholders in the month their card on file expires (18d-iii-c). Left out, it is as
     *  it was. */
    cardExpiryReminders: z.boolean().optional(),
  })
  .strict();
export type BillSettings = z.infer<typeof billSettingsSchema>;

/** The last day of its month a reminder before a card expires is written (18d-iii-c): one written
 *  later could not reach the front desk before the card stops (review round one). */
export const CARD_EXPIRY_LAST_DAY = 25;

/** What happens this month to a card on file that expires this month (18d-iii-c), from the
 *  cardholder's side. `will_email`: emailed this month while reminders are on (from 6 in the
 *  morning, gym time, up to the `CARD_EXPIRY_LAST_DAY`); `sending`: on its way; `emailed` on
 *  `on`; `maybe_emailed`: handed to the email service, which never confirmed it; `no_email`: no
 *  email address on their record; `not_renewing`: the card pays for no membership that renews, so
 *  nothing is due on it; `not_sent`: an address that bounced or was refused, or the email service
 *  refused it; `too_late`: past the `CARD_EXPIRY_LAST_DAY` with none written. */
export const cardExpiryOutcomeSchema = z.enum(["will_email", "sending", "emailed", "maybe_emailed", "no_email", "not_renewing", "not_sent", "too_late"]);
export type CardExpiryOutcome = z.infer<typeof cardExpiryOutcomeSchema>;

export const cardExpiryPersonSchema = z
  .object({
    entryId: z.uuid(),
    name: z.string().max(120),
    brand: z.string().regex(/^[A-Z_]{1,40}$/),
    last4: z.string().regex(/^[0-9]{4}$/),
    outcome: cardExpiryOutcomeSchema,
    /** The gym's day it was emailed, for `emailed`. */
    on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  })
  .strict();
export type CardExpiryPerson = z.infer<typeof cardExpiryPersonSchema>;

/** The saved cards that expire this month, for the reminders' box: only where the gym is connected
 *  to Square and the reader holds the payments tick. `month`: "YYYY-MM", on the gym's clock. */
export const cardExpiryPreviewSchema = z
  .object({
    month: z.string().regex(/^\d{4}-\d{2}$/),
    people: z.array(cardExpiryPersonSchema).max(5000),
  })
  .strict();
export type CardExpiryPreview = z.infer<typeof cardExpiryPreviewSchema>;

/** The settings, and whether this reader may change them. `currency` is the gym's money, for
 *  the freeze fee's box. `cardExpiry`: null where the gym has no saved cards to remind about (not
 *  connected to Square) or the reader may not see cards. */
export const billSettingsResponseSchema = billSettingsSchema
  .extend({
    overdueAfterDays: overdueDaysSchema,
    billDay: billDaySchema,
    freezeFeeMinor: freezeFeeSchema,
    cardExpiryReminders: z.boolean(),
    cardExpiry: cardExpiryPreviewSchema.nullable(),
    currency: z.string().regex(/^[A-Z]{3}$/).nullable(),
    canChange: z.boolean(),
  })
  .strict();
export type BillSettingsResponse = z.infer<typeof billSettingsResponseSchema>;
