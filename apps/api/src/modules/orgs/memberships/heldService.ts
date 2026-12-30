// A person's memberships (spec Part 3 §13.2; ROADMAP 17a-ii).
//
// Reading them needs `members.confirm`, the tick the person's page itself needs, so
// what somebody owes is shown to nobody who cannot open that page. Giving one and
// changing one need the same tick through `requireWritablePrivilege`: a gym with no
// live plan reads them and cannot change them.
//
// Every date is worked out on the gym's own day: the server's clock read in the
// gym's time zone, never the caller's.
import type { ChargeStop, ChargebackSeen } from "@app/shared";
import type { Sql } from "postgres";
import type { CardRefundOpen } from "@app/shared";
import {
  CARD_CHARGE_WORDS,
  paidThroughSquare,
  TERMINAL_PAYMENT_WORDS,
  APP_PAYMENT_STAFF_WORDS,
  DISCOUNT_WORDS,
  FRIEND_GIFT_WORDS,
  MEMBER_GIFT_WORDS,
  BILLS_SHOWN,
  BILL_OVERDUE_DAYS_MAX,
  HELD_EARLIER_PAGE,
  MEMBERSHIP_CHANGE_WORDS,
  changeFrom,
  MEMBER_LIST_BY_HAND_WORDS,
  billSettingsResponseSchema,
  CARD_EXPIRY_LAST_DAY,
  type CardExpiryOutcome,
  type CardExpiryPreview,
  countAfterGap,
  discountNothingOffWords,
  discountRefusalWords,
  addTerms,
  billMonths,
  billedOnceAYear,
  formatMinor,
  freezeFeeApplies,
  heldMembershipView,
  memberCurrencyForCountry,
  heldMembershipsResponseSchema,
  memberBillState,
  memberBillsYearResponseSchema,
  paymentAsks,
  memberCancelTarget,
  memberPayTarget,
  memberUndoTarget,
  paymentRefundableMinor,
  daysBetween,
  CARD_REFUND_LIMITS,
  CARD_REFUND_WORDS,
  type BillSettings,
  type BillSettingsResponse,
  type CancelMemberBillRequest,
  type ChangeHeldMembershipRequest,
  type ClassBookingsEnding,
  type GiveHeldMembershipRequest,
  type HeldMembership,
  type HeldMembershipEvent,
  type HeldMembershipShown,
  type HeldMembershipView,
  type HeldMembershipsResponse,
  type MemberBill,
  type MemberBilling,
  type MemberBillsYearQuery,
  type MemberBillsYearResponse,
  type MemberFee,
  type MemberPayment,
  type MemberPaymentByHand,
  type RecordMemberFeePaymentRequest,
  type NoteMemberRefundRequest,
  type RecordMemberPaymentRequest,
  type VoidMemberPaymentRequest,
  type VoidMemberRefundRequest,
} from "@app/shared";
import { dayInTz } from "../../gamification/streak.js";
import { OrgsError, requirePrivilege, requireWritablePrivilege } from "../service.js";
import { refuseMethodElsewhere } from "../paymentMethods.js";
import { endMembershipBookings, membershipBookingsAsk } from "../classes/bookingChanges.js";
import { endingPerson, type BookingsAnswer } from "../classes/service.js";
import { remindersOfRecord } from "./renewalReminders.js";
import { keepOldPrice as keepRaise, raisesOfRecord } from "./priceRaises.js";
import * as repo from "./heldRepo.js";
import * as billsRepo from "./billsRepo.js";
import * as changeRepo from "./changeRepo.js";
import { membershipDiscounts } from "../register/discountsRepo.js";
import { friendGiftOffer } from "../referrals/friendGift.js";
import { giftDaysOn, giftsOnBills, waitingGiftFor } from "../referrals/memberGiftRepo.js";
import { billDayOf, overdueDaysOf, readYearOfBills, type BillRow, type PaymentRow, type RefundRow, type VoidedPaymentRow, type VoidedRefundRow } from "./billsSql.js";
import * as feesRepo from "./feesRepo.js";
import * as agreementRepo from "../agreement/repo.js";
import { signsInApp } from "../agreement/toSign.js";
import { recordStopped, unsignedStopsRecord } from "../classes/bookingStops.js";
import { freezeFeeOf } from "./freezeFees.js";
import { chargesOfBills } from "../payments/cardChargesRepo.js";
import { newerOf, periodEndsOf, periodKey, terminalEndsOfBills, type PeriodEnds } from "../payments/squareEndsRepo.js";
import { appCancelsOf } from "../myMembership/cancelRepo.js";
import { openDeskCancelsOf } from "./deskCancelsRepo.js";
import { billCheckKey, checksOnMemberships, openOnMemberships, type AppCheckRow, type OpenPage } from "../payments/appPaymentsRepo.js";
import { openPurchaseOf, purchaseChecksOf } from "../payments/appPurchasesRepo.js";
import { openPressesOf } from "../payments/cardRefundsRepo.js";
import { chargeStopsOfBills } from "../payments/cardChargesRepo.js";
import { chargebacksOfPayments } from "../payments/chargebacksRepo.js";
import { blockedOf, expiringCards, remindersOn, type ExpiringCard } from "../payments/cardExpiryRepo.js";
import { emailHmac } from "../invites/address.js";
import { type FeePaymentRow, type FeeRow } from "./feesRepo.js";

export interface HeldDeps {
  sql: Sql;
  now: () => Date;
  /** The key the app's email addresses are kept by (`emailHmac`), for the card reminders' list
   *  (18d-iii-c); null or left out: no address is read as bounced. */
  emailKey?: Buffer | null;
}

const notFound = (): OrgsError => new OrgsError(404, "entry_not_found", MEMBER_LIST_BY_HAND_WORDS.entry_not_found);

type Charges = Awaited<ReturnType<typeof chargesOfBills>>;
const NO_CHARGES: Charges = { declined: new Map(), refused: new Map(), unchecked: new Map(), notRecorded: new Map(), charging: new Set(), cardOfPayment: new Map() };
type TerminalEnds = Awaited<ReturnType<typeof terminalEndsOfBills>>;
const NO_TERMINAL_ENDS: TerminalEnds = { notRecorded: new Map(), unchecked: new Map() };
const NO_PERIOD_ENDS: PeriodEnds = { notRecorded: null, cardDeclined: null, cardRefused: null, cardUnchecked: null, terminalUnchecked: null };

/** In use first, then the ones that are over; newest start first within each. */
const ORDER: Record<HeldMembershipShown, number> = { active: 0, frozen: 0, upcoming: 1, ended: 2, cancelled: 2 };

/** What each bill and payment says besides its own row, by its id: read once for all of them. */
interface BillContext {
  today: string;
  overdueAfterDays: number;
  gifts: ReadonlyMap<string, { offMinor: number; currency: string; friendName: string | null }>;
  charges: Charges;
  /** Each bill's and fee's payments on the Terminal that Square took and could not record, or never answered (M5). */
  terminal: TerminalEnds;
  presses: Awaited<ReturnType<typeof openPressesOf>>;
  chargebacks: Map<string, ChargebackSeen[]>;
  chargeStops: Map<string, ChargeStop>;
}

const refundSeen = (r: RefundRow, today: string) => ({
  id: r.id,
  amountMinor: r.amountMinor,
  method: r.method,
  refundedOn: r.refundedOn,
  reason: r.reason,
  by: r.by,
  receiptNumber: r.receiptNumber,
  square:
    r.square === null
      ? null
      : { state: r.square.state, card: r.square.card, late: r.square.state === "pending" && daysBetween(r.square.startedOn, today) > CARD_REFUND_LIMITS.pendingDays, pressId: r.square.pressId, inSquare: r.square.inSquare, shelfAsked: false },
});

/** One bill as a person's page draws it, with its payments, its refunds and those staff voided. `part`: the membership's
 *  first bill is for the part month before the gym's billing day (18y). */
function billSeen(
  b: BillRow,
  part: boolean,
  payments: readonly PaymentRow[],
  refunds: readonly RefundRow[],
  voided: { payments: readonly VoidedPaymentRow[]; refunds: readonly VoidedRefundRow[] },
  ctx: BillContext,
): MemberBill {
  const refundsOf = (paymentId: string) => refunds.filter((r) => r.paymentId === paymentId).map((r) => refundSeen(r, ctx.today));
  const voidedRefundsOf = (paymentId: string) => voided.refunds.filter((r) => r.paymentId === paymentId).map((r) => ({ ...refundSeen(r, ctx.today), voided: r.voided }));
  return {
    id: b.id,
    periodIndex: b.periodIndex,
    covers: b.covers,
    part: b.periodIndex === 0 && part,
    amountMinor: b.amountMinor,
    taxes: b.taxes,
    joiningFeeMinor: b.joiningFeeMinor,
    changeCreditMinor: b.changeCreditMinor,
    movedMinor: b.movedMinor,
    paidMinor: b.paidMinor,
    dueOn: b.dueOn,
    state: memberBillState(b, ctx.today, ctx.overdueAfterDays),
    refundedMinor: b.refundedMinor,
    cancelled: b.cancelled,
    gift: ctx.gifts.get(b.id) ?? null,
    payments: payments
      .filter((p) => p.billId === b.id)
      .map((p) => ({
        id: p.id,
        amountMinor: p.amountMinor,
        method: p.method,
        paidOn: p.paidOn,
        by: p.by,
        refunds: refundsOf(p.id),
        voidedRefunds: voidedRefundsOf(p.id),
        refundableMinor: paymentRefundableMinor(b, p),
        cardRefund: ctx.presses.get(p.id) ?? null,
        chargebacks: ctx.chargebacks.get(p.id) ?? [],
        receiptNumber: p.receiptNumber,
        card: ctx.charges.cardOfPayment.get(p.id) ?? null,
      })),
    voidedPayments: voided.payments
      .filter((p) => p.billId === b.id)
      .map((p) => ({
        id: p.id,
        amountMinor: p.amountMinor,
        method: p.method,
        paidOn: p.paidOn,
        by: p.by,
        voidedRefunds: voidedRefundsOf(p.id),
        receiptNumber: p.receiptNumber,
        card: ctx.charges.cardOfPayment.get(p.id) ?? null,
        voided: p.voided,
      })),
    chargeStop: ctx.chargeStops.get(b.id) ?? null,
    // A decline is said while the bill is still owed (18d-iii-i).
    cardDeclined: b.status === "open" ? (ctx.charges.declined.get(b.id) ?? null) : null,
    cardUnchecked: b.status === "open" ? (ctx.charges.unchecked.get(b.id) ?? null) : null,
    // A refusal, and money Square took that is not on it, are said while it is owed too (M5).
    cardRefused: b.status === "open" ? (ctx.charges.refused.get(b.id) ?? null) : null,
    notRecorded: b.status === "open" ? newerOf(ctx.charges.notRecorded.get(b.id) ?? null, ctx.terminal.notRecorded.get(b.id) ?? null) : null,
    terminalUnchecked: b.status === "open" ? (ctx.terminal.unchecked.get(b.id) ?? null) : null,
    charging: ctx.charges.charging.has(b.id),
  };
}

/** Every month with a bill (33e-ii), from all of a membership's bills, the refunds on each found once. */
function monthsOf(bills: readonly BillRow[], payments: readonly PaymentRow[], refunds: readonly RefundRow[], ctx: Pick<BillContext, "today" | "overdueAfterDays">): MemberBilling["months"] {
  const billOfPayment = new Map(payments.map((p) => [p.id, p.billId]));
  const onBill = new Map<string, RefundRow[]>();
  for (const r of refunds) {
    const billId = billOfPayment.get(r.paymentId);
    if (billId !== undefined) onBill.set(billId, [...(onBill.get(billId) ?? []), r]);
  }
  return billMonths(
    bills.map((b) => ({
      covers: b.covers,
      dueOn: b.dueOn,
      state: memberBillState(b, ctx.today, ctx.overdueAfterDays),
      refundedMinor: b.refundedMinor,
      payments: [{ refunds: onBill.get(b.id) ?? [] }],
    })),
  );
}

/** One membership's bills, newest first, and the one payment that can be recorded or
 *  taken back now, the one bill that can be cancelled and what each payment can still be
 *  refunded: what the write will be decided by, worked out by the same rules. */
function billingOf(
  row: { id: string; nextBillMinor: number; membership: HeldMembership },
  bills: readonly BillRow[],
  payments: readonly PaymentRow[],
  refunds: readonly RefundRow[],
  voided: { payments: readonly VoidedPaymentRow[]; refunds: readonly VoidedRefundRow[] },
  fees: { fees: readonly FeeRow[]; payments: readonly FeePaymentRow[] },
  ctx: BillContext & {
    past: boolean;
    /** For the person's page, not the member's own view (`readOwnHeld`), which lists only the newest payments. */
    staffPage: boolean;
    /** What a period with no bill yet says, by `periodKey` (M5): said with `pay` where it is that period. */
    periodEnds: Map<string, PeriodEnds>;
    /** A member's payment page open on each membership (18k-ii-a), for its bill or one of its fees (18k-ii-b). */
    appOpen: Map<string, OpenPage>;
    /** The newest page on each membership's bills, and on each fee, that ended with money Square may have taken and that is
     *  not on it. */
    appChecks: { bills: Map<string, AppCheckRow>; fees: Map<string, AppCheckRow> };
  },
): Omit<MemberBilling, "change"> {
  const view = heldMembershipView(row.membership, ctx.today);
  const pay = memberPayTarget(row.membership, row.nextBillMinor, ctx.today, bills, ctx.past);
  const cancel = memberCancelTarget(row.membership, row.nextBillMinor, ctx.today, bills, ctx.past);
  const cancelBill = cancel === null ? undefined : bills.find((b) => b.periodIndex === cancel.periodIndex);
  const newestBack = ctx.past ? null : memberUndoTarget(row.membership, ctx.today, bills, payments);
  // A payment taken on the Terminal or charged to the card on file is refunded in Square, never
  // voided here (18d-vi-a, 18d-iii-i).
  const back = newestBack !== null && payments.some((p) => p.id === newestBack.paymentId && paidThroughSquare(p.method)) ? null : newestBack;
  // A mark with no payment behind it: taken back as it always was. A period a bill
  // settled (paid, cancelled or refunded) is not one.
  const settledAt = (index: number): boolean => bills.some((b) => b.periodIndex === index && b.status !== "open");
  // The newest bills, and always the one a payment is taken for, however old: what can be
  // paid or cancelled is never left off the page. Billed at most once a year, staff are sent all of them: they are drawn as a list.
  const newest = ctx.staffPage && billedOnceAYear(row.membership) ? [...bills] : bills.slice(0, BILLS_SHOWN);
  const owedBill = pay === null ? undefined : bills.find((b) => b.periodIndex === pay.periodIndex);
  const coolingOffRefund = coolingOffRefundOf(row.membership, view, bills, payments);
  // Every bill with money of its cooling-off refund left on it, however old, as the bill owed is: Overview's Refund
  // opens each of those payments here (18v-iii; round one, L2).
  const refundBills = coolingOffRefund === null ? [] : bills.filter((b) => payments.some((p) => p.billId === b.id && paymentRefundableMinor(b, p) > 0));
  // And every one with something to see to that its month does not say: a payment to check in Square on a bill still owed, a
  // chargeback, a refund not answered. Overview opens this page on each.
  const asking = new Set(payments.filter((p) => paymentAsks({ cardRefund: ctx.presses.get(p.id) ?? null, chargebacks: ctx.chargebacks.get(p.id) ?? [] }) !== null).map((p) => p.billId));
  const unanswered = [ctx.charges.unchecked, ctx.charges.notRecorded, ctx.terminal.unchecked, ctx.terminal.notRecorded];
  const toCheck = ctx.staffPage ? bills.filter((b) => asking.has(b.id) || (b.status === "open" && unanswered.some((found) => found.has(b.id)))) : [];
  const sent = [owedBill, ...refundBills, ...toCheck].reduce<BillRow[]>((list, b) => (b === undefined || list.includes(b) ? list : [...list, b]), newest);
  const mark = !ctx.past && newestBack === null && view.can.undoPaid !== null && !settledAt(view.can.undoPaid.paidPeriods) ? view.can.undoPaid : null;
  const refundsOf = (paymentId: string) => refunds.filter((r) => r.paymentId === paymentId).map((r) => refundSeen(r, ctx.today));
  const voidedRefundsOf = (paymentId: string) => voided.refunds.filter((r) => r.paymentId === paymentId).map((r) => ({ ...refundSeen(r, ctx.today), voided: r.voided }));
  return {
    bills: sent.map((b) => billSeen(b, row.membership.fullFrom !== null, payments, refunds, voided, ctx)),
    billsNotShown: bills.length - sent.length,
    months: monthsOf(bills, payments, refunds, ctx),
    pay:
      pay === null
        ? null
        : {
            periodIndex: pay.periodIndex,
            covers: pay.covers,
            leftMinor: pay.leftMinor,
            dueOn: pay.dueOn,
            state: memberBillState({ status: "open", dueOn: pay.dueOn }, ctx.today, ctx.overdueAfterDays) === "overdue" ? "overdue" : "due",
            // A period with no bill yet says here what its bill would (M5).
            ...((owedBill === undefined ? ctx.periodEnds.get(periodKey(row.id, pay.periodIndex)) : undefined) ?? NO_PERIOD_ENDS),
          },
    cancel: cancelBill === undefined ? null : { billId: cancelBill.id },
    undo: back !== null ? { kind: "payment", paymentId: back.paymentId } : mark !== null ? { kind: "mark", paidPeriods: mark.paidPeriods } : null,
    fees: fees.fees.map((f) => feeOf(f, fees.payments, { ...ctx, app: { open: ctx.appOpen.get(row.id), checks: ctx.appChecks.fees } }, { refunds: refundsOf, voided: voidedRefundsOf })),
    coolingOffRefund,
    // A page for one of its fees is said under that fee.
    appPayment: appPaymentOn(ctx.appOpen.get(row.id), null),
    // Said while that bill is still the one owed: once it is paid or cancelled, staff have dealt with it.
    appCheck: appCheckOn(pay === null ? undefined : ctx.appChecks.bills.get(billCheckKey(row.id, pay.periodIndex)), pay?.periodIndex ?? null),
  };
}

/** A membership in use as the next write will find it: its count moved over the periods nobody was asked for
 *  (`countAfterGap`), which `settle` then writes. */
function readAsOfToday<R extends { id: string; membership: HeldMembership }>(row: R, bills: readonly BillRow[], today: string): R {
  const have = new Set(bills.filter((b) => b.membershipId === row.id).map((b) => b.periodIndex));
  const count = countAfterGap(row.membership, today, have);
  return count === null ? row : { ...row, membership: { ...row.membership, paidPeriods: count, paidFloor: count } };
}

/** The period a payment can be taken for now on this membership, read as the person's page reads it: a page in the app
 *  that ended needing a check is said under its bill while its period is this one (`appCheckOn`). Overview's Payments to
 *  check in Square (18k-vi) asks it of each membership with one. `bills`: the membership's own. */
export function owedPeriodOf(row: repo.HeldRow, bills: readonly BillRow[], today: string, past: boolean): number | null {
  return owedTargetOf(row, bills, today, past)?.periodIndex ?? null;
}

/** That period and the day its payment is due, as the page's `pay` says it (M5: Payments to review names the day where the
 *  period has no bill yet). */
export function owedTargetOf(row: repo.HeldRow, bills: readonly BillRow[], today: string, past: boolean): { periodIndex: number; dueOn: string } | null {
  const inUse = row.membership.status === "active" || row.membership.status === "frozen";
  const read = past || !inUse ? row : readAsOfToday(row, bills, today);
  const target = memberPayTarget(read.membership, read.nextBillMinor, today, bills, past);
  return target === null ? null : { periodIndex: target.periodIndex, dueOn: target.dueOn };
}

const checkView = (check: AppCheckRow): NonNullable<MemberBilling["appCheck"]> => ({ why: check.why, amountMinor: check.amountMinor, on: check.on, payerName: check.payerName });

const appCheckOn = (check: AppCheckRow | undefined, owedPeriod: number | null): MemberBilling["appCheck"] =>
  check === undefined || check.periodIndex === null || owedPeriod !== check.periodIndex ? null : checkView(check);

const feeCheckOn = (check: AppCheckRow | undefined): MemberFee["appCheck"] => (check === undefined ? null : checkView(check));

/** The page open on the membership, where it pays this: its bill (`feeId` null), or that fee. */
const appPaymentOn = (open: OpenPage | undefined, feeId: string | null): MemberBilling["appPayment"] =>
  open === undefined || open.feeBillId !== feeId ? null : { id: open.id, payerName: open.payerName, closesAt: open.closesAt.toISOString() };

/** WHAT A FULL REFUND GIVES BACK (18v-iii): while its cooling-off period is open, or once it was cancelled in it,
 *  what was paid on its bills and is not given back yet, each bill capped as a refund on it is
 *  (`paymentRefundableMinor`), and the newest payment with some of it left. Null otherwise, and once nothing is left. */
export function coolingOffRefundOf(
  m: HeldMembership,
  view: HeldMembershipView,
  bills: readonly BillRow[],
  payments: readonly PaymentRow[],
): { leftMinor: number; paymentId: string } | null {
  if (view.can.coolingOff === null && m.changedMind !== true) return null;
  let leftMinor = 0;
  let newest: PaymentRow | null = null;
  for (const b of bills) {
    let onBill = 0;
    for (const p of payments) {
      if (p.billId !== b.id) continue;
      const left = paymentRefundableMinor(b, p);
      if (left <= 0) continue;
      onBill += left;
      if (newest === null || p.seq > newest.seq) newest = p;
    }
    leftMinor += Math.min(onBill, Math.max(0, b.paidMinor - b.refundedMinor - b.movedMinor));
  }
  return leftMinor > 0 && newest !== null ? { leftMinor, paymentId: newest.id } : null;
}

/** Where a freeze today would charge the gym's fee (18z): today, or a month on where a fee of an
 *  earlier freeze, still owed or waived, covers today (`freezeFees.ts` opens none for those days).
 *  Null where it would charge none. */
function freezeFeeFirstOn(row: { id: string; membership: HeldMembership }, gymFee: number, fees: readonly FeeRow[], today: string): string | null {
  if (gymFee === 0 || !freezeFeeApplies(row.membership) || !heldMembershipView(row.membership, today).can.freeze) return null;
  const covered = fees.some(
    (f) => f.membershipId === row.id && f.fee === "freeze" && f.stillOwed && (f.status !== "void" || f.waived !== null) && f.on <= today && f.to !== null && f.to >= today,
  );
  return covered ? addTerms(today, 1, "month", 1) : today;
}

/** One fee as a person's page draws it (18h-i): paid all at once or waived while it is owed,
 *  and its payment voided while it stands; a member paying it in the app (18k-ii-b). */
function feeOf(
  f: FeeRow,
  payments: readonly FeePaymentRow[],
  ctx: {
    today: string;
    overdueAfterDays: number;
    charges: Charges;
    terminal: TerminalEnds;
    presses: Awaited<ReturnType<typeof openPressesOf>>;
    chargebacks: Map<string, ChargebackSeen[]>;
    chargeStops: Map<string, ChargeStop>;
    /** The page open on its membership, and the fees' pages that ended needing a check. */
    app: { open: OpenPage | undefined; checks: Map<string, AppCheckRow> };
  },
  back: { refunds: (paymentId: string) => MemberPayment["refunds"]; voided: (paymentId: string) => MemberPayment["voidedRefunds"] },
): MemberFee {
  const mine = payments.filter((p) => p.billId === f.id);
  const standing = mine.filter((p) => p.voided === null);
  const owed = f.status === "open";
  const refundedOf = (paymentId: string): number => back.refunds(paymentId).reduce((n, r) => n + r.amountMinor, 0);
  const refundedMinor = standing.reduce((n, p) => n + refundedOf(p.id), 0);
  const whole = { status: f.status, paidMinor: standing.reduce((n, p) => n + p.amountMinor, 0), refundedMinor };
  const paymentOf = (p: FeePaymentRow) => ({ id: p.id, amountMinor: p.amountMinor, method: p.method, paidOn: p.paidOn, by: p.by, receiptNumber: p.receiptNumber, card: ctx.charges.cardOfPayment.get(p.id) ?? null });
  return {
    id: f.id,
    fee: f.fee,
    of: f.of,
    forName: f.forName,
    on: f.on,
    to: f.to,
    amountMinor: f.amountMinor,
    taxes: f.taxes,
    dueOn: f.dueOn,
    state:
      f.waived !== null
        ? "waived"
        : f.status === "void"
          ? "removed"
          : owed
            ? memberBillState({ status: "open", dueOn: f.dueOn }, ctx.today, ctx.overdueAfterDays) === "overdue"
              ? "overdue"
              : "due"
            : f.status === "refunded"
              ? "refunded"
              : "paid",
    waived: f.waived,
    stillOwed: f.stillOwed,
    kept: f.kept,
    refundedMinor,
    // Only a payment taken through Square is refunded: one by hand is voided, as it always was.
    payments: standing.map((p) => ({
      ...paymentOf(p),
      refunds: back.refunds(p.id),
      voidedRefunds: back.voided(p.id),
      refundableMinor: paidThroughSquare(p.method) ? paymentRefundableMinor(whole, { amountMinor: p.amountMinor, refundedMinor: refundedOf(p.id) }) : 0,
      cardRefund: ctx.presses.get(p.id) ?? null,
      chargebacks: ctx.chargebacks.get(p.id) ?? [],
    })),
    voidedPayments: mine.flatMap((p) => (p.voided === null ? [] : [{ ...paymentOf(p), voidedRefunds: [], voided: p.voided }])),
    chargeStop: ctx.chargeStops.get(f.id) ?? null,
    cardDeclined: owed ? (ctx.charges.declined.get(f.id) ?? null) : null,
    cardUnchecked: owed ? (ctx.charges.unchecked.get(f.id) ?? null) : null,
    cardRefused: owed ? (ctx.charges.refused.get(f.id) ?? null) : null,
    notRecorded: owed ? newerOf(ctx.charges.notRecorded.get(f.id) ?? null, ctx.terminal.notRecorded.get(f.id) ?? null) : null,
    charging: ctx.charges.charging.has(f.id),
    terminalWaiting: f.terminalWaiting,
    terminalUnchecked: owed ? f.terminalUnchecked : null,
    appPayment: appPaymentOn(ctx.app.open, f.id),
    // Said while the fee is owed: once it is paid or waived, staff have dealt with it.
    appCheck: owed ? feeCheckOn(ctx.app.checks.get(f.id)) : null,
    // A payment taken on the Terminal or charged to the card on file is refunded in Square, never
    // voided here (18d-vi-b-i, 18d-iii-i).
    // Not while a member's payment page in the app is open on the membership (18k-ii-b): only Close payment page is
    // offered then. A fee its booking or session no longer owes takes no payment; it is waived once Square is checked.
    can: {
      pay: owed && f.stillOwed && ctx.app.open === undefined,
      waive: owed && ctx.app.open === undefined,
      voidPaymentId:
        f.status === "paid" && standing[0] !== undefined && !paidThroughSquare(standing[0].method) ? standing[0].id : null,
    },
  };
}

/** The membership as the rule reads it, with ONE day for what is owed: the day its OLDEST
 *  open bill fell due, where it has one at or before the first unpaid period. That is the
 *  bill a payment is taken for first, so the line above the bills and the oldest bill
 *  under it say the same day; a freeze moves the membership's own dates and never a
 *  bill's; and every reader is sent the same day.
 *
 *  A past member's memberships are not in use, so their own clock says nothing true of
 *  money: for them a payment is due where a bill of that membership is still open, since
 *  its oldest, and nothing is said otherwise. */
function viewOf(row: { id: string; membership: HeldMembership }, bills: readonly BillRow[], fees: readonly FeeRow[], today: string, past: boolean): HeldMembershipView {
  const view = heldMembershipView(row.membership, today);
  // An unpaid fee that has fallen due is a payment due on its membership too, as the
  // Members list reads it (18h-i).
  const fee = fees.filter((f) => f.membershipId === row.id && f.status === "open" && f.dueOn <= today).sort((a, b) => (a.dueOn < b.dueOn ? -1 : a.dueOn > b.dueOn ? 1 : 0))[0];
  if (past) {
    const left = bills.filter((b) => b.membershipId === row.id && b.status === "open").sort((a, b) => a.periodIndex - b.periodIndex)[0];
    const since = left === undefined ? fee?.dueOn : fee === undefined || left.dueOn <= fee.dueOn ? left.dueOn : fee.dueOn;
    return { ...view, payment: since === undefined ? null : { state: "due", since } };
  }
  if (fee !== undefined && view.payment?.state !== "due") return { ...view, payment: { state: "due", since: fee.dueOn } };
  if (view.payment === null || view.payment.state !== "due" || view.payment.since === null) return view;
  const owed = bills
    .filter((b) => b.membershipId === row.id && b.status === "open" && b.periodIndex <= row.membership.paidPeriods)
    .sort((a, b) => a.periodIndex - b.periodIndex)[0];
  return owed === undefined ? view : { ...view, payment: { state: "due", since: owed.dueOn } };
}

/** `offers`: what the Add form fills in (discounts and Refer a friend's gifts), read for
 *  staff who take payments and never for the member's own view (`readOwnHeld`). */
export async function readOr404(deps: HeldDeps, gymId: string, entryId: string, today: string, canBill: boolean, offers = canBill): Promise<HeldMembershipsResponse> {
  // A discount and its promo code are read and used by whoever takes payments, as on Sell.
  const [list, offered, friendGift] = await Promise.all([
    repo.readHeld(deps.sql, gymId, entryId),
    offers ? membershipDiscounts(deps.sql, gymId) : [],
    // Refer a friend's gift, for the friend it is for (20e-ii-b-i): filled in on Add.
    offers ? friendGiftOffer(deps.sql, gymId, entryId, today) : null,
  ]);
  if (list === null) throw notFound();
  // A member's own Refer a friend gift (20e-ii-b-ii-a): what it took off a bill, and the one
  // waiting, filled in on Add.
  // One off a membership is the one Add membership fills in; one off products waits for Sell,
  // and the page says both (round one, L3).
  const [gifts, memberGift, memberGiftAtSell, freeDays, bookingsStopped] = await Promise.all([
    canBill ? giftsOnBills(deps.sql, gymId, list.bills.map((b) => b.id)) : new Map<string, { offMinor: number; currency: string; friendName: string | null }>(),
    offers && !list.past ? waitingGiftFor(deps.sql, gymId, entryId, "membership") : null,
    offers && !list.past ? waitingGiftFor(deps.sql, gymId, entryId, "products") : null,
    // Refer a friend's free days on each (20e-ii-b-ii-b): why its dates moved.
    giftDaysOn(deps.sql, gymId, [...list.inUse, ...list.over].map((row) => row.id)),
    // No new bookings while a payment is overdue (17i): said beside the bill, to who takes payments.
    canBill && !list.past ? recordStopped(deps.sql, gymId, entryId, deps.now()) : false,
  ]);
  // What the card on file did on each bill and fee (18d-iii-i), for staff who take payments.
  const charges: Charges = canBill
    ? await chargesOfBills(deps.sql, gymId, [...list.bills.map((b) => b.id), ...list.fees.map((f) => f.id)], [...list.payments.map((p) => p.id), ...list.feePayments.map((p) => p.id)], deps.now())
    : NO_CHARGES;
  const terminal = canBill ? await terminalEndsOfBills(deps.sql, gymId, [...list.bills.map((b) => b.id), ...list.fees.map((f) => f.id)]) : NO_TERMINAL_ENDS;
  // Each membership's period a payment is taken for now, where it has no bill yet (M5): what its bill would say is read for it.
  const billLess = canBill
    ? [...list.inUse.map((row) => (list.past ? row : readAsOfToday(row, list.bills, today))), ...list.over].flatMap((row) => {
        const mine = list.bills.filter((b) => b.membershipId === row.id);
        const pay = memberPayTarget(row.membership, row.nextBillMinor, today, mine, list.past);
        return pay === null || mine.some((b) => b.periodIndex === pay.periodIndex) ? [] : [{ membershipId: row.id, periodIndex: pay.periodIndex }];
      })
    : [];
  const periodEnds = await periodEndsOf(deps.sql, gymId, billLess);
  const presses = canBill ? await openPressesOf(deps.sql, gymId, [...list.payments, ...list.feePayments.filter((p) => p.voided === null)].map((p) => p.id)) : new Map<string, CardRefundOpen>();
  const chargebacks = canBill ? await chargebacksOfPayments(deps.sql, gymId, [...list.payments, ...list.feePayments.filter((p) => p.voided === null)].map((p) => p.id), deps.now()) : new Map<string, ChargebackSeen[]>();
  const chargeStops = canBill ? await chargeStopsOfBills(deps.sql, gymId, [...list.bills.map((b) => b.id), ...list.fees.map((f) => f.id)], deps.now()) : new Map<string, ChargeStop>();
  const heldIds = [...list.inUse, ...list.over].map((row) => row.id);
  const appOpen = canBill ? await openOnMemberships(deps.sql, gymId, heldIds) : new Map<string, OpenPage>();
  const appChecks = canBill ? await checksOnMemberships(deps.sql, gymId, heldIds) : { bills: new Map<string, AppCheckRow>(), fees: new Map<string, AppCheckRow>() };
  // A member buying a line in the app for this record (18k-iii-a), and purchases that gave nothing, for who takes payments.
  const [appBuying, appBuyChecks] = canBill ? await Promise.all([openPurchaseOf(deps.sql, gymId, entryId), purchaseChecksOf(deps.sql, gymId, entryId)]) : [null, []];
  const ctx = { today, past: list.past, staffPage: offers, overdueAfterDays: list.overdueAfterDays, gifts, charges, terminal, periodEnds, presses, chargebacks, chargeStops, appOpen, appChecks };
  // The page reads a membership as the next write will find it: with its count moved
  // over the periods nobody was asked for (`countAfterGap`), which `settle` then writes.
  const asOfToday = (row: repo.HeldRow): repo.HeldRow => (list.past ? row : readAsOfToday(row, list.bills, today));
  // Change membership (18x): worked out by the rule the write uses, for each one in use.
  const replaced = new Set(list.changes.filter((c) => c.newStatus !== "cancelled").map((c) => c.oldId));
  const changeOf = (row: repo.HeldRow): MemberBilling["change"] => {
    if (list.past || !list.inUse.some((r) => r.id === row.id)) return null;
    if (replaced.has(row.id)) return { ok: false, reason: "changed_already" };
    const from = changeFrom(row.membership, (index) => repo.periodPriceMinor(row, index), list.bills.filter((b) => b.membershipId === row.id).map(changeRepo.changeBillFacts), today);
    return from.ok ? { ok: true, creditMinor: from.creditMinor, daysLeft: from.daysLeft, nextOn: from.nextOn } : { ok: false, reason: from.reason };
  };
  const changedTo = (id: string) => list.changes.find((c) => c.oldId === id && c.newStatus !== "cancelled");
  const changedFrom = (id: string) => list.changes.find((c) => c.newId === id);
  const all = [...list.inUse.map(asOfToday), ...list.over]
    .map((row) => ({
      billing: canBill
        ? {
            ...billingOf(
            row,
            list.bills.filter((b) => b.membershipId === row.id),
            list.payments.filter((p) => p.membershipId === row.id),
            list.refunds.filter((r) => r.membershipId === row.id),
            {
              payments: list.voidedPayments.filter((p) => p.membershipId === row.id),
              refunds: list.voidedRefunds.filter((r) => r.membershipId === row.id),
            },
            { fees: list.fees.filter((f) => f.membershipId === row.id), payments: list.feePayments },
            ctx,
          ),
            change: changeOf(row),
          }
        : null,
      id: row.id,
      typeId: row.typeId,
      typeName: row.typeName,
      kind: row.membership.kind,
      // A raise is its price once its first payment's day has come (18w); before it the page says it is to come.
      priceMinor: repo.priceNowMinor(row, today),
      currency: row.currency,
      termCount: row.membership.termCount,
      termUnit: row.membership.termUnit,
      packClasses: row.membership.packClasses,
      packDays: row.membership.packDays,
      startsOn: row.membership.startsOn,
      fullFrom: row.membership.fullFrom,
      frozenOn: row.membership.frozenOn,
      // While frozen, what its freeze charges; else what a freeze today would (18z).
      freezeFeeMinor:
        row.membership.status === "frozen"
          ? row.freezeFeeMinor
          : heldMembershipView(row.membership, today).can.freeze && freezeFeeApplies(row.membership)
            ? list.freezeFee
            : 0,
      freezeFeeFirstOn: freezeFeeFirstOn(row, list.freezeFee, list.fees, today),
      classesLeft: row.membership.classesLeft,
      contractPeriods: row.membership.contractPeriods ?? null,
      release: row.contractRelease,
      noticeWaived: row.noticeWaived,
      leaveFeeMinor: row.membership.leaveFeeMinor ?? null,
      leftEarly: row.membership.leftEarly === true,
      coolingOffDays: row.membership.coolingOffDays ?? null,
      changedMind: row.membership.changedMind === true,
      fromList: row.fromList,
      notCharged: list.bills.some((b) => b.membershipId === row.id && b.cancelled !== null && b.periodIndex === row.membership.paidPeriods - 1),
      refundedInFull: list.bills.some((b) => b.membershipId === row.id && b.status === "refunded" && b.periodIndex === row.membership.paidPeriods - 1),
      refundPending: list.bills.some(
        (b) =>
          b.membershipId === row.id &&
          b.status === "refunded" &&
          b.periodIndex === row.membership.paidPeriods - 1 &&
          list.refunds.some((r) => r.square?.state === "pending" && list.payments.some((p) => p.id === r.paymentId && p.billId === b.id)),
      ),
      discount: row.discount,
      freeDays: freeDays.get(row.id) ?? [],
      taxes: row.taxes,
      view: viewOf(row, list.bills, list.fees, today, list.past),
      changedFrom: ((c) => (c === undefined ? null : { typeName: c.oldName, stopped: c.stopped }))(changedFrom(row.id)),
      changedTo: ((c) => (c === undefined ? null : { typeName: c.newName, startsOn: c.startsOn }))(changedTo(row.id)),
    }))
    .sort(
      (a, b) =>
        ORDER[a.view.status] - ORDER[b.view.status] ||
        (a.startsOn < b.startsOn ? 1 : a.startsOn > b.startsOn ? -1 : 0),
      // The same start day keeps the reads' order (a stable sort; 20i-i): within each of the two reads, in use and
      // over, the one added last first.
    );
  // Every one in use, and a page of the ones that are over: the ones the clock has
  // ended since the last write come first among those, being the newest.
  const inUse = all.filter((m) => ORDER[m.view.status] < 2);
  const over = all.filter((m) => ORDER[m.view.status] === 2);
  // And any older one with a payment in the app to review on it (18k-vi, round one L1).
  const shown = over.filter((m, i) => i < HELD_EARLIER_PAGE || (m.billing !== null && (m.billing.appCheck !== null || m.billing.fees.some((f) => f.appCheck !== null))));
  const stored = list.overTotal - list.over.length;
  // The membership agreements (18u-i, 18u-ii-a): which memberships' lines of the price list
  // ask for one, and which were signed.
  const listed = [...inUse, ...shown].map((m) => m.id);
  const [anyAsked, asked, agreementSigned, agreementLinks, unsignedStops, appCancels, deskCancels] = await Promise.all([
    agreementRepo.anyInUse(deps.sql, gymId),
    agreementRepo.askedFor(deps.sql, gymId, listed),
    agreementRepo.signedAtOf(deps.sql, gymId, listed),
    // The emailed links to sign that work now (18u-ii-b).
    agreementRepo.workingLinksOf(deps.sql, gymId, listed, deps.now()),
    // No new bookings until it is signed (18u-iv): said under a membership not signed.
    list.past ? false : unsignedStopsRecord(deps.sql, gymId, entryId),
    // Cancelled by the member in the app (18l): when, by whom and why.
    appCancelsOf(deps.sql, gymId, listed),
    // Cancelled at the front desk to end on a later day (18l-ii-b): staff may undo it.
    openDeskCancelsOf(deps.sql, gymId, listed),
  ]);
  return heldMembershipsResponseSchema.parse({
    today,
    past: list.past,
    memberships: [...inUse, ...shown].map((m) => ({
      ...m,
      agreement: ((at) => (at === undefined ? null : { at: at.toISOString() }))(agreementSigned.get(m.id)),
      agreementAsked: asked.has(m.id),
      agreementLink: ((l) => (l === undefined ? null : { sentAt: l.sentAt.toISOString(), expiresAt: l.expiresAt.toISOString() }))(agreementLinks.get(m.id)),
      appCancel: appCancels.get(m.id) ?? null,
      // Never on one the member cancelled in the app that stands: only the member starts those charges again.
      undoCancel: deskCancels.has(m.id) && !appCancelStands(appCancels.get(m.id)) && (m.view.status === "active" || m.view.status === "frozen"),
    })),
    agreementInUse: anyAsked,
    unsignedStopsBookings: anyAsked && unsignedStops,
    // Read only while one of them waits to be signed.
    agreementInApp:
      !list.past && listed.some((id) => asked.has(id) && !agreementSigned.has(id))
        ? await signsInApp(deps.sql, { gymId, entryId, today, now: deps.now() })
        : "no",
    renewalReminders: list.past ? [] : await remindersOfRecord(deps.sql, deps.emailKey ?? null, gymId, entryId, today),
    priceRaises: list.past ? [] : await raisesOfRecord(deps.sql, deps.emailKey ?? null, gymId, entryId, today),
    earlierNotShown: over.length - shown.length + stored,
    types: list.types,
    listed: list.listed,
    canBill,
    taxIncluded: list.taxIncluded,
    billDay: list.billDay,
    bookingsStopped,
    discounts: offered.map((d) => ({ ...d, archivedAt: d.archivedAt === null ? null : d.archivedAt.toISOString(), updatedAt: d.updatedAt.toISOString() })),
    friendGift: list.past ? null : friendGift,
    memberGift,
    memberGiftAtSell,
    appBuying,
    appBuyChecks,
  });
}

/** A cancel in the app not kept: the member's to undo, never staff's (18l-ii-b). */
const appCancelStands = (c: { keptOn: string | null } | undefined): boolean => c !== undefined && c.keptOn === null;

export function throwOnFailure(outcome: repo.HeldWriteOutcome): void {
  switch (outcome.kind) {
    case "ok":
      return;
    case "entry_not_found":
      throw notFound();
    case "membership_not_found":
      throw new OrgsError(404, "held_membership_not_found", "That membership was not found.");
    case "type_not_found":
      throw new OrgsError(
        409,
        "membership_type_not_found",
        "That membership type is no longer on your price list. Pick another.",
      );
    case "past_member":
      throw new OrgsError(409, "past_member", "This is a past member. Put them back on your list first.");
    case "too_many":
      throw new OrgsError(
        409,
        "too_many_held_memberships",
        `One person can have ${String(outcome.cap)} memberships running at once. Cancel one they no longer use first.`,
      );
    case "start_out_of_range":
      throw new OrgsError(400, "start_out_of_range", "Pick a start date no more than a year from today.");
    case "already_over":
      throw new OrgsError(
        409,
        "membership_already_over",
        "With that start date this membership would already be over. Pick a later start date.",
      );
    case "already_held":
      throw new OrgsError(
        409,
        "membership_already_held",
        outcome.ends
          ? `They already have ${outcome.typeName}. Cancel that one first, or pick a start date after it ends.`
          : `They already have ${outcome.typeName}. Cancel that one first.`,
      );
    case "request_reused":
      throw new OrgsError(409, "request_reused", "That was already saved for somebody else. Open the form again.");
    case "method_needed":
      throw new OrgsError(400, "payment_method_needed", "Pick how they paid.");
    case "price_changed":
      throw new OrgsError(409, "membership_price_changed", "The price of this membership changed while this was open. Nothing was saved: check the total and press again.");
    case "minimum_term_changed":
      throw new OrgsError(409, "membership_minimum_term_changed", "The minimum term of this membership changed while this was open. Nothing was saved: check it and press again.");
    case "notice_changed":
      throw new OrgsError(409, "membership_notice_changed", "The notice to cancel of this membership changed while this was open. Nothing was saved: check it and press again.");
    case "bill_day_changed":
      throw new OrgsError(409, "membership_bill_day_changed", "Your gym's billing day changed while this was open. Nothing was saved: check the total and press again.");
    case "leave_fee_changed":
      throw new OrgsError(409, "membership_leave_fee_changed", "The early cancellation fee of this membership changed while this was open. Nothing was saved: check it and press again.");
    case "cooling_off_changed":
      throw new OrgsError(409, "membership_cooling_off_changed", "The cooling-off period of this membership changed while this was open. Nothing was saved: check it and press again.");
    case "cooling_off_over":
      throw new OrgsError(409, "cooling_off_over", "The cooling-off period of this membership is over, so it can't be cancelled with a full refund. Nothing was changed.");
    case "cooling_off_part_paid":
      throw new OrgsError(
        409,
        "cooling_off_part_paid",
        "Part of a bill of this membership is paid and the rest is still owed. Void that payment first, then cancel with a full refund.",
      );
    case "freeze_fee_changed":
      throw new OrgsError(409, "membership_freeze_fee_changed", "Your gym's freeze fee changed while this was open. Nothing was saved: check the fee and press Freeze again.");
    case "discount_not_found":
      throw new OrgsError(409, "discount_not_available", DISCOUNT_WORDS.membership_not_available);
    case "discount_refused":
      throw new OrgsError(409, `discount_${outcome.reason}`, discountRefusalWords(outcome.name, outcome.reason, "membership"));
    case "discount_nothing_off":
      throw new OrgsError(409, "discount_takes_nothing_off", discountNothingOffWords(outcome.name, "membership"));
    case "discount_nothing_to_pay":
      throw new OrgsError(409, "discount_nothing_to_pay", DISCOUNT_WORDS.membership_nothing_to_pay);
    case "discount_changed":
      throw new OrgsError(409, "membership_discount_changed", DISCOUNT_WORDS.membership_discount_changed);
    case "friend_gift_not_theirs":
      throw new OrgsError(409, "friend_gift_not_theirs", FRIEND_GIFT_WORDS.not_theirs);
    case "member_gift_not_theirs":
      throw new OrgsError(409, "member_gift_not_theirs", MEMBER_GIFT_WORDS.not_theirs);
    case "member_gift_changed":
      throw new OrgsError(409, "member_gift_changed", MEMBER_GIFT_WORDS.changed);
    case "terminal_waiting":
      throw new OrgsError(409, "terminal_payment_waiting", TERMINAL_PAYMENT_WORDS.waiting);
    case "card_charging":
      throw new OrgsError(409, "card_charge_waiting", CARD_CHARGE_WORDS.charging);
    case "app_paying":
      throw new OrgsError(409, "app_payment_open", APP_PAYMENT_STAFF_WORDS.paying);
    case "leave_fee_paid":
      // Only Keep my membership is refused so (18l-ii-a); staff never keep a member's cancel.
      throw new OrgsError(409, "leave_fee_paid", "The early cancellation fee is paid. Refund it first.");
    case "early_payment":
      throw new OrgsError(
        409,
        "early_payment_stands",
        "A payment is recorded for a month after its last day. Void that payment first, then cancel.",
      );
    case "release_needed":
      throw new OrgsError(
        409,
        "contract_release_needed",
        "They are still in their minimum term. Pick why you are releasing them early.",
      );
    case "not_allowed":
      throw new OrgsError(
        409,
        "held_membership_changed",
        "This membership has changed since you opened it. Nothing was saved: check it and try again.",
      );
    default: {
      const never: never = outcome;
      throw new Error(`unhandled held membership outcome: ${JSON.stringify(never)}`);
    }
  }
}

export async function getHeldMemberships(
  deps: HeldDeps,
  userId: string,
  gymId: string,
  entryId: string,
): Promise<HeldMembershipsResponse> {
  const { org, privileges } = await requirePrivilege(deps, gymId, userId, "members.confirm");
  return await readOr404(deps, gymId, entryId, dayInTz(deps.now(), org.timezone), privileges.includes(BILLING));
}

/** One year of a membership's bills (33e-ii), each as the person's page draws it, for staff who may record payments:
 *  `readOr404` sends the newest, and what every month says. */
export async function getMembershipBillsOfYear(
  deps: HeldDeps,
  userId: string,
  gymId: string,
  entryId: string,
  membershipId: string,
  asked: MemberBillsYearQuery,
): Promise<MemberBillsYearResponse> {
  const { org, privileges } = await requirePrivilege(deps, gymId, userId, "members.confirm");
  if (!privileges.includes(BILLING)) throw new OrgsError(403, "forbidden", NO_BILLING);
  const now = deps.now();
  const read = await readYearOfBills(deps.sql, gymId, entryId, membershipId, asked);
  if (read === null) throw new OrgsError(404, "held_membership_not_found", "That membership was not found.");
  const billIds = read.bills.map((b) => b.id);
  const paymentIds = read.payments.map((p) => p.id);
  const [gifts, charges, terminal, presses, chargebacks, chargeStops] = await Promise.all([
    giftsOnBills(deps.sql, gymId, billIds),
    chargesOfBills(deps.sql, gymId, billIds, paymentIds, now),
    terminalEndsOfBills(deps.sql, gymId, billIds),
    openPressesOf(deps.sql, gymId, paymentIds),
    chargebacksOfPayments(deps.sql, gymId, paymentIds, now),
    chargeStopsOfBills(deps.sql, gymId, billIds, now),
  ]);
  const ctx: BillContext = { today: dayInTz(now, org.timezone), overdueAfterDays: read.overdueAfterDays, gifts, charges, terminal, presses, chargebacks, chargeStops };
  const voided = { payments: read.voidedPayments, refunds: read.voidedRefunds };
  return memberBillsYearResponseSchema.parse({ membershipId, year: read.year, bills: read.bills.map((b) => billSeen(b, read.part, read.payments, read.refunds, voided, ctx)) });
}

/** One record's memberships with their bills, as staff who take payments read them, for the
 *  member's own view (18j), which is the caller's to check is theirs. */
export async function readOwnHeld(deps: HeldDeps, gymId: string, entryId: string, today: string): Promise<HeldMembershipsResponse> {
  return await readOr404(deps, gymId, entryId, today, true, false);
}

export async function giveHeldMembership(
  deps: HeldDeps,
  userId: string,
  gymId: string,
  entryId: string,
  req: GiveHeldMembershipRequest,
): Promise<HeldMembershipsResponse> {
  const { org, privileges } = await requireWritablePrivilege(deps, gymId, userId, "members.confirm");
  const canBill = privileges.includes(BILLING);
  // Saying it is paid records a payment, which is the notebook's own tick; so is using a
  // discount, which is taken where payments are (18b-ii-a), paid or not.
  if (req.paid && !canBill) throw new OrgsError(403, "forbidden", NO_BILLING);
  if ((req.discountId !== undefined || req.memberGiftId !== undefined) && !canBill) throw new OrgsError(403, "forbidden", NO_DISCOUNTS);
  refuseMethodElsewhere(org.country, req.method ?? null);
  const now = deps.now();
  const today = dayInTz(now, org.timezone);
  throwOnFailure(
    await repo.giveHeld(deps.sql, {
      gymId,
      entryId,
      typeId: req.typeId,
      requestKey: req.requestKey,
      startsOn: req.startsOn,
      paid: req.paid,
      method: req.method ?? null,
      shownPriceMinor: req.priceMinor ?? null,
      shownTotalMinor: req.totalMinor ?? null,
      joiningFeeMinor: req.joiningFeeMinor ?? null,
      // A screen that showed a price and said nothing of a part month showed none (18y).
      ...(req.priceMinor === undefined && req.fullFrom === undefined ? {} : { shownFullFrom: req.fullFrom ?? null }),
      ...(req.minimumTerm === undefined ? {} : { shownMinimumTerm: req.minimumTerm }),
      ...(req.noticeDays === undefined ? {} : { shownNoticeDays: req.noticeDays }),
      ...(req.coolingOffDays === undefined ? {} : { shownCoolingOffDays: req.coolingOffDays }),
      // Leaving the fee off is waiving it, which is where payments are taken, as a discount is.
      mayWaiveJoiningFee: canBill,
      discount: req.discountId === undefined || req.discountMinor === undefined ? null : { id: req.discountId, shownOffMinor: req.discountMinor },
      memberGift: req.memberGiftId === undefined || req.memberGiftMinor === undefined ? null : { id: req.memberGiftId, shownOffMinor: req.memberGiftMinor },
      today,
      actorUserId: userId,
      now,
    }),
  );
  return await readOr404(deps, gymId, entryId, today, canBill);
}

export const CANCEL_BOOKINGS = { ask: membershipBookingsAsk, end: endMembershipBookings };

export async function moveHeldMembership(
  deps: HeldDeps,
  userId: string,
  gymId: string,
  entryId: string,
  membershipId: string,
  event: HeldMembershipEvent,
  confirmBookings: string | null = null,
  confirmPtSessions: string | null = null,
  freezeFeeMinor = 0,
  /** Leaving early (18v-ii-b): the early cancellation fee the screen showed. */
  leaveFeeMinor?: number,
): Promise<BookingsAnswer<HeldMembershipsResponse>> {
  const { org, privileges } = await requireWritablePrivilege(deps, gymId, userId, "members.confirm");
  const now = deps.now();
  const today = dayInTz(now, org.timezone);
  const outcome = await repo.moveHeld(deps.sql, CANCEL_BOOKINGS, {
    gymId,
    entryId,
    membershipId,
    event,
    today,
    confirmBookings,
    confirmPtSessions,
    freezeFeeMinor,
    // Freezing with no fee where the gym charges one is a waiver: staff who record payments only.
    mayWaiveFreezeFee: privileges.includes(BILLING),
    ...(leaveFeeMinor === undefined ? {} : { leaveFeeMinor }),
    actorUserId: userId,
    now,
  });
  if (outcome.kind === "has_bookings") {
    const ending: ClassBookingsEnding = { ...outcome.ending, people: outcome.ending.people.map(endingPerson) };
    // `ptSessions` rides along as it is: the sessions booked on this membership.
    return { kind: "bookings", ending };
  }
  throwOnFailure(outcome);
  return { kind: "ok", body: await readOr404(deps, gymId, entryId, today, privileges.includes(BILLING)) };
}

/** CHANGE MEMBERSHIP (18x): moves money, so it needs `billing.members` as well as the person's
 *  page. Classes booked on the old one that the new one does not cover end once confirmed. */
export async function changeHeldMembership(
  deps: HeldDeps,
  userId: string,
  gymId: string,
  entryId: string,
  membershipId: string,
  req: ChangeHeldMembershipRequest,
): Promise<BookingsAnswer<HeldMembershipsResponse>> {
  const { today, now } = await requireBilling(deps, userId, gymId, req.method ?? null);
  const outcome = await changeRepo.changeHeld(deps.sql, CANCEL_BOOKINGS, {
    gymId,
    entryId,
    membershipId,
    typeId: req.typeId,
    when: req.when,
    requestKey: req.requestKey,
    shownPriceMinor: req.priceMinor,
    shownCreditMinor: req.creditMinor,
    shownTotalMinor: req.totalMinor,
    shownStartsOn: req.startsOn,
    shownFullFrom: req.fullFrom ?? null,
    ...(req.minimumTerm === undefined ? {} : { shownMinimumTerm: req.minimumTerm }),
    ...(req.noticeDays === undefined ? {} : { shownNoticeDays: req.noticeDays }),
    paid: req.paid,
    method: req.method ?? null,
    confirmBookings: req.confirmBookings ?? null,
    confirmPtSessions: req.confirmPtSessions ?? null,
    today,
    actorUserId: userId,
    now,
  });
  if (outcome.kind === "has_bookings") {
    return { kind: "bookings", ending: { ...outcome.ending, people: outcome.ending.people.map(endingPerson) } };
  }
  if (outcome.kind === "change_refused") throw new OrgsError(409, `membership_change_${outcome.reason}`, MEMBERSHIP_CHANGE_WORDS[outcome.reason]);
  if (outcome.kind === "credit_changed") throw new OrgsError(409, "membership_change_credit_changed", MEMBERSHIP_CHANGE_WORDS.credit_changed);
  if (outcome.kind === "refund_waiting") throw new OrgsError(409, "card_refund_waiting", CARD_REFUND_WORDS.waiting_membership);
  throwOnFailure(outcome);
  return { kind: "ok", body: await readOr404(deps, gymId, entryId, today, true) };
}

// ── Bills and payments (spec Part 3 §14.2; ROADMAP 18a-i) ────────────────────
//
// Reading a person's bills, recording a payment and taking one back need
// `billing.members`, and the person's page they are drawn on needs `members.confirm`:
// both are asked.

const BILLING = "billing.members";
const NO_BILLING = "Recording payments isn't part of your role. Ask the owner to turn on \"Record members' payments\" for you.";
const NO_DISCOUNTS = "Using a discount isn't part of your role. Add the membership without one, or ask the owner to turn on \"Record members' payments\" for you.";

async function requireBilling(deps: HeldDeps, userId: string, gymId: string, method: MemberPaymentByHand | null = null): Promise<{ today: string; now: Date }> {
  const { org, privileges } = await requireWritablePrivilege(deps, gymId, userId, "members.confirm");
  if (!privileges.includes(BILLING)) throw new OrgsError(403, "forbidden", NO_BILLING);
  refuseMethodElsewhere(org.country, method);
  const now = deps.now();
  return { today: dayInTz(now, org.timezone), now };
}

function throwOnBillFailure(outcome: billsRepo.BillWriteOutcome): void {
  switch (outcome.kind) {
    case "ok":
      return;
    case "entry_not_found":
      throw notFound();
    case "membership_not_found":
      throw new OrgsError(404, "held_membership_not_found", "That membership was not found.");
    case "payment_not_found":
      throw new OrgsError(404, "member_payment_not_found", "That payment was not found.");
    case "bill_not_found":
      throw new OrgsError(404, "member_bill_not_found", "That bill was not found.");
    case "refund_not_found":
      throw new OrgsError(404, "member_refund_not_found", "That refund was not found.");
    case "past_member":
      throw new OrgsError(409, "past_member", "This is a past member. Put them back on your list first.");
    case "request_reused":
      throw new OrgsError(409, "request_reused", "That form was already used. Open it again.");
    case "bill_has_payment":
      throw new OrgsError(
        409,
        "bill_has_payment",
        "A payment is recorded on this bill. Void it first, or record the rest.",
      );
    case "refund_not_settled":
      throw new OrgsError(
        409,
        "refund_not_settled",
        "This bill isn't fully paid, so there is nothing to refund yet. If a payment was recorded by mistake, void it.",
      );
    case "refund_in_square":
      throw new OrgsError(
        409,
        "refund_in_square",
        `${formatMinor(outcome.amountMinor, outcome.currency)} of this payment was refunded through Square and is already shown here, so it does not need noting. If you gave more back another way, pick how you gave it.`,
      );
    case "refund_too_much":
      throw new OrgsError(
        409,
        "refund_too_much",
        outcome.leftMinor === 0
          ? "All of that payment has already been refunded."
          : `That is more than is left of that payment. ${formatMinor(outcome.leftMinor, outcome.currency)} can still be refunded.`,
      );
    case "too_much":
      throw new OrgsError(
        409,
        "payment_too_much",
        `That is more than is due. ${formatMinor(outcome.leftMinor, outcome.currency)} is due.`,
      );
    case "not_allowed":
      throw new OrgsError(
        409,
        "held_membership_changed",
        "This membership has changed since you opened it. Nothing was saved: check it and try again.",
      );
    case "terminal_waiting":
      throw new OrgsError(409, "terminal_payment_waiting", TERMINAL_PAYMENT_WORDS.waiting);
    case "card_charging":
      throw new OrgsError(409, "card_charge_waiting", CARD_CHARGE_WORDS.charging);
    case "app_paying":
      throw new OrgsError(409, "app_payment_open", APP_PAYMENT_STAFF_WORDS.paying);
    case "terminal_payment":
      throw new OrgsError(409, "terminal_payment_void", TERMINAL_PAYMENT_WORDS.void_terminal);
    case "card_payment":
      throw new OrgsError(409, "card_payment_void", CARD_CHARGE_WORDS.void_card);
    case "app_payment":
      throw new OrgsError(409, "app_payment_void", APP_PAYMENT_STAFF_WORDS.void_app);
    case "refund_waiting":
      throw new OrgsError(409, "card_refund_waiting", CARD_REFUND_WORDS.waiting);
    case "card_refund":
      throw new OrgsError(409, "card_refund_void", "This refund went to the card through Square, so it can't be voided.");
    default: {
      const never: never = outcome;
      throw new Error(`unhandled bill outcome: ${JSON.stringify(never)}`);
    }
  }
}

export async function recordMemberPayment(
  deps: HeldDeps,
  userId: string,
  gymId: string,
  entryId: string,
  membershipId: string,
  req: RecordMemberPaymentRequest,
): Promise<HeldMembershipsResponse> {
  const { today, now } = await requireBilling(deps, userId, gymId, req.method);
  throwOnBillFailure(
    await billsRepo.recordPayment(deps.sql, {
      gymId,
      entryId,
      membershipId,
      requestKey: req.requestKey,
      periodIndex: req.periodIndex,
      amountMinor: req.amountMinor,
      method: req.method,
      today,
      actorUserId: userId,
      now,
    }),
  );
  return await readOr404(deps, gymId, entryId, today, true);
}

export async function voidMemberPayment(
  deps: HeldDeps,
  userId: string,
  gymId: string,
  entryId: string,
  membershipId: string,
  paymentId: string,
  req: VoidMemberPaymentRequest,
): Promise<HeldMembershipsResponse> {
  const { today, now } = await requireBilling(deps, userId, gymId);
  throwOnBillFailure(await billsRepo.voidPayment(deps.sql, { gymId, entryId, membershipId, paymentId, reason: req.reason, today, actorUserId: userId, now }));
  return await readOr404(deps, gymId, entryId, today, true);
}

/** Staff cancel one bill of a membership: the person no longer owes it. */
export async function cancelMemberBill(
  deps: HeldDeps,
  userId: string,
  gymId: string,
  entryId: string,
  membershipId: string,
  billId: string,
  req: CancelMemberBillRequest,
): Promise<HeldMembershipsResponse> {
  const { today, now } = await requireBilling(deps, userId, gymId);
  throwOnBillFailure(await billsRepo.cancelMemberBill(deps.sql, { gymId, entryId, membershipId, billId, reason: req.reason, today, actorUserId: userId, now }));
  return await readOr404(deps, gymId, entryId, today, true);
}

/** Notes that the gym gave money back for one payment. */
export async function noteMemberRefund(
  deps: HeldDeps,
  userId: string,
  gymId: string,
  entryId: string,
  membershipId: string,
  paymentId: string,
  req: NoteMemberRefundRequest,
): Promise<HeldMembershipsResponse> {
  const { today, now } = await requireBilling(deps, userId, gymId, req.method);
  throwOnBillFailure(
    await billsRepo.noteRefund(deps.sql, {
      gymId,
      entryId,
      membershipId,
      paymentId,
      requestKey: req.requestKey,
      amountMinor: req.amountMinor,
      method: req.method,
      reason: req.reason,
      today,
      actorUserId: userId,
      now,
    }),
  );
  return await readOr404(deps, gymId, entryId, today, true);
}

export async function voidMemberRefund(
  deps: HeldDeps,
  userId: string,
  gymId: string,
  entryId: string,
  membershipId: string,
  paymentId: string,
  refundId: string,
  req: VoidMemberRefundRequest,
): Promise<HeldMembershipsResponse> {
  const { today, now } = await requireBilling(deps, userId, gymId);
  throwOnBillFailure(await billsRepo.voidRefund(deps.sql, { gymId, entryId, membershipId, paymentId, refundId, reason: req.reason, today, actorUserId: userId, now }));
  return await readOr404(deps, gymId, entryId, today, true);
}

// ── A late cancel or no-show fee (18h-i): the payments' own tick ──

function throwOnFeeFailure(outcome: feesRepo.FeeWriteOutcome): void {
  switch (outcome.kind) {
    case "ok":
      return;
    case "entry_not_found":
      throw notFound();
    case "fee_not_found":
      throw new OrgsError(404, "member_fee_not_found", "That fee was not found.");
    case "payment_not_found":
      throw new OrgsError(404, "member_payment_not_found", "That payment was not found.");
    case "request_reused":
      throw new OrgsError(409, "request_reused", "That form was already used. Open it again.");
    case "past_member":
      throw new OrgsError(409, "past_member", "This is a past member. Put them back on your list first.");
    case "fee_changed":
      throw new OrgsError(409, "member_fee_changed", "This fee has changed since you opened it. Nothing was saved: check it and try again.");
    case "terminal_waiting":
      throw new OrgsError(409, "terminal_payment_waiting", TERMINAL_PAYMENT_WORDS.waiting);
    case "card_charging":
      throw new OrgsError(409, "card_charge_waiting", CARD_CHARGE_WORDS.charging);
    case "app_paying":
      throw new OrgsError(409, "app_payment_open", APP_PAYMENT_STAFF_WORDS.paying);
    case "terminal_payment":
      throw new OrgsError(409, "terminal_payment_void", TERMINAL_PAYMENT_WORDS.void_terminal);
    case "card_payment":
      throw new OrgsError(409, "card_payment_void", CARD_CHARGE_WORDS.void_card);
    case "app_payment":
      throw new OrgsError(409, "app_payment_void", APP_PAYMENT_STAFF_WORDS.void_app);
    default: {
      const never: never = outcome;
      throw new Error(`unhandled fee outcome: ${JSON.stringify(never)}`);
    }
  }
}

/** Staff record that a fee was paid, all of it. */
export async function recordMemberFeePayment(
  deps: HeldDeps,
  userId: string,
  gymId: string,
  entryId: string,
  membershipId: string,
  billId: string,
  req: RecordMemberFeePaymentRequest,
): Promise<HeldMembershipsResponse> {
  const { today, now } = await requireBilling(deps, userId, gymId, req.method);
  throwOnFeeFailure(
    await feesRepo.recordFeePayment(deps.sql, { gymId, entryId, membershipId, billId, requestKey: req.requestKey, amountMinor: req.amountMinor, method: req.method, today, actorUserId: userId, now }),
  );
  return await readOr404(deps, gymId, entryId, today, true);
}

/** Staff waive an unpaid fee. */
export async function waiveMemberFee(deps: HeldDeps, userId: string, gymId: string, entryId: string, membershipId: string, billId: string): Promise<HeldMembershipsResponse> {
  const { today, now } = await requireBilling(deps, userId, gymId);
  throwOnFeeFailure(await feesRepo.waiveFee(deps.sql, { gymId, entryId, membershipId, billId, today, actorUserId: userId, now }));
  return await readOr404(deps, gymId, entryId, today, true);
}

/** Staff void the payment of a fee, recorded by mistake: the fee is owed again. */
export async function voidMemberFeePayment(
  deps: HeldDeps,
  userId: string,
  gymId: string,
  entryId: string,
  membershipId: string,
  billId: string,
  paymentId: string,
  req: VoidMemberPaymentRequest,
): Promise<HeldMembershipsResponse> {
  const { today, now } = await requireBilling(deps, userId, gymId);
  throwOnFeeFailure(await feesRepo.voidFeePayment(deps.sql, { gymId, entryId, membershipId, billId, paymentId, reason: req.reason, actorUserId: userId, now }));
  return await readOr404(deps, gymId, entryId, today, true);
}

/** Keep the old price (18w): the raise of one of their memberships is taken off, while nothing has been charged at it
 *  and its email is not on its way. Whoever may change the price list, on a person's page. */
export async function keepOldPrice(deps: HeldDeps, userId: string, gymId: string, entryId: string, membershipId: string): Promise<HeldMembershipsResponse> {
  const { org, privileges } = await requireWritablePrivilege(deps, gymId, userId, "members.confirm");
  if (!privileges.includes("memberships.manage")) throw new OrgsError(403, "forbidden", "Your role doesn't allow that.");
  const now = deps.now();
  const kept = await keepRaise(deps.sql, { gymId, entryId, heldId: membershipId, now });
  if (kept.kind === "not_found") throw new OrgsError(404, "price_raise_not_found", "That price change was not found. It may have started already.");
  if (kept.kind === "emailing") throw new OrgsError(409, "price_raise_emailing", "The email about the new price is being sent right now, so the new price stays.");
  return await readOr404(deps, gymId, entryId, dayInTz(now, org.timezone), privileges.includes(BILLING));
}

/** Takes back a mark that has no payment behind it. A count that would go up is
 *  refused: a period is paid by recording its payment. */
export async function undoPaidMark(
  deps: HeldDeps,
  userId: string,
  gymId: string,
  entryId: string,
  membershipId: string,
  paidPeriods: number,
): Promise<HeldMembershipsResponse> {
  const { today, now } = await requireBilling(deps, userId, gymId);
  throwOnBillFailure(await billsRepo.undoMark(deps.sql, { gymId, entryId, membershipId, paidPeriods, today, actorUserId: userId, now }));
  return await readOr404(deps, gymId, entryId, today, true);
}

/** What happens this month to each card that expires this month (18d-iii-c), by the worker's rule:
 *  `blocked`, its holder's address bounced or was refused; `late`, past the last day one is written. */
function expiryOutcome(card: ExpiringCard, blocked: boolean, late: boolean): CardExpiryOutcome {
  const notice = card.notice;
  // Skipped for an address that can be emailed now: the worker writes it again within the minute.
  const revived = notice !== null && notice.state === "skipped" && ADDRESS_REASONS.includes(notice.reason ?? "") && card.email !== null && !blocked;
  if (notice !== null && !revived) {
    if (notice.state === "sent") return "emailed";
    if (notice.state === "queued" || notice.state === "sending") return "sending";
    // Handed to the email service, which never confirmed it: it may have gone.
    if (notice.reason === "send_unknown") return "maybe_emailed";
    return "not_sent";
  }
  if (!card.renewing) return "not_renewing";
  if (card.email === null) return "no_email";
  if (blocked) return "not_sent";
  return late ? "too_late" : "will_email";
}
const ADDRESS_REASONS: readonly string[] = ["address_blocked", "address_invalid"];

/** The saved cards that expire this month, for staff with the payments tick at a gym connected to
 *  Square: who the reminder goes to, and who it doesn't and why. */
async function cardExpiryPreview(deps: HeldDeps, gymId: string, privileges: readonly string[]): Promise<CardExpiryPreview | null> {
  if (!privileges.includes(BILLING)) return null;
  const read = await expiringCards(deps.sql, { gymId, environment: null, now: deps.now() });
  if (read === null) return null;
  const key = deps.emailKey ?? null;
  const hmacOf = (email: string | null): string | null => (key === null || email === null ? null : emailHmac(key, email));
  const blocked = await blockedOf(
    deps.sql,
    read.cards.flatMap((card) => hmacOf(card.email) ?? []),
  );
  const late = Number(read.today.slice(8, 10)) > CARD_EXPIRY_LAST_DAY;
  return {
    month: read.today.slice(0, 7),
    people: read.cards.map((card) => ({
      entryId: card.entryId,
      name: card.name,
      brand: card.brand,
      last4: card.last4,
      outcome: expiryOutcome(card, blocked.has(hmacOf(card.email) ?? ""), late),
      on: card.notice?.state === "sent" ? card.notice.on : null,
    })),
  };
}

export async function getBillSettings(deps: HeldDeps, userId: string, gymId: string): Promise<BillSettingsResponse> {
  const { org, privileges } = await requirePrivilege(deps, gymId, userId, "members.read");
  return billSettingsResponseSchema.parse({
    overdueAfterDays: await overdueDaysOf(deps.sql, gymId),
    billDay: await billDayOf(deps.sql, gymId),
    freezeFeeMinor: await freezeFeeOf(deps.sql, gymId),
    cardExpiryReminders: await remindersOn(deps.sql, gymId),
    cardExpiry: await cardExpiryPreview(deps, gymId, privileges),
    currency: memberCurrencyForCountry(org.country),
    canChange: privileges.includes(BILLING),
  });
}

export async function saveBillSettings(deps: HeldDeps, userId: string, gymId: string, req: BillSettings): Promise<BillSettingsResponse> {
  const { org, privileges } = await requireWritablePrivilege(deps, gymId, userId, "members.read");
  if (!privileges.includes(BILLING)) throw new OrgsError(403, "forbidden", NO_BILLING);
  // Only what the person changed is sent; a setting left out stays as it is.
  const days = req.overdueAfterDays === undefined ? undefined : Math.min(BILL_OVERDUE_DAYS_MAX, Math.max(0, req.overdueAfterDays));
  const saved = await billsRepo.saveBillSettings(deps.sql, {
    gymId,
    days,
    billDay: req.billDay,
    freezeFeeMinor: req.freezeFeeMinor,
    cardExpiryReminders: req.cardExpiryReminders,
    actorUserId: userId,
  });
  return billSettingsResponseSchema.parse({
    ...saved,
    cardExpiry: await cardExpiryPreview(deps, gymId, privileges),
    currency: memberCurrencyForCountry(org.country),
    canChange: true,
  });
}
