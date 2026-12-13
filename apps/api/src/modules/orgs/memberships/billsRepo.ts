// A gym's notebook: recording a payment, taking one back, cancelling a bill, noting a
// refund, and the run that opens the bills that have fallen due (spec Part 3 §14.2;
// ROADMAP 18a-i and 18a-ii).
//
// Every write takes the gym's row and then the record's, as `heldRepo.ts` does, and
// asks the rules in `@app/shared` on the rows as they are under those locks: which
// period can be paid (`memberPayTarget`), which payment can be taken back
// (`memberUndoTarget`), and which bills a membership is owed (`billsToOpen`). The count
// of paid periods moves only through `moveHeldMembership`.
import type { Sql, TransactionSql } from "postgres";
import {
  billsToOpen,
  periodListedMinor,
  raisedListedMinor,
  countAfterGap,
  countAfterPayment,
  countAfterUndo,
  memberCancelTarget,
  memberPayTarget,
  memberUndoTarget,
  moveHeldMembership,
  paidThroughSquare,
  payMemberBill,
  refundMemberPayment,
  type BillCancelReason,
  type HeldMembership,
  type MemberPaymentByHand,
  type MemberPaymentMethod,
  type MemberRefundMethod,
  type PaymentVoidReason,
  type RefundReason,
  type RefundReasonKept,
  type RefundVoidReason,
} from "@app/shared";
import { dayInTz } from "../../gamification/streak.js";
import { insertAudit } from "../repo.js";
import { friendPaymentGone, giftsOntoOpenBills, giftUseUndone, giveMemberGift } from "../referrals/memberGiftRepo.js";
import { lockGym } from "../memberList/repo.js";
import { freezeFeeOf, setFreezeFee } from "./freezeFees.js";
import { remindersOn, setReminders } from "../payments/cardExpiryRepo.js";
import {
  billDayOf,
  billOf,
  billsFor,
  cancelBill,
  insertBills,
  insertPayment,
  insertRefund,
  overdueDaysOf,
  paymentsFor,
  refundAskingOnBill,
  refundTargetOf,
  setBillDay,
  setBillStatus,
  setOverdueDays,
  squareMoneyOut,
  type NewBill,
  type RefundTarget,
} from "./billsSql.js";
import { listHeldMembership, lockedEntry, lockedHeld, periodPriceMinor, settle, writeCountsAfterGap, writePaidPeriods, type CountMove, type ListHeldColumns } from "./heldRepo.js";
import { appliedOf, heldTaxesSql, ratesOfJson } from "./taxesSql.js";

export type BillWriteOutcome =
  | { kind: "ok" }
  | { kind: "refund_in_square"; amountMinor: number; currency: string }
  | { kind: "entry_not_found" }
  | { kind: "membership_not_found" }
  | { kind: "payment_not_found" }
  | { kind: "bill_not_found" }
  | { kind: "refund_not_found" }
  | { kind: "past_member" }
  /** A cancel of a bill that has a payment standing on it. */
  | { kind: "bill_has_payment" }
  /** A refund for a payment whose bill is not settled. */
  | { kind: "refund_not_settled" }
  /** More than is left of the payment to give back. */
  | { kind: "refund_too_much"; leftMinor: number; currency: string }
  /** The key of this request already recorded a payment on another membership. */
  | { kind: "request_reused" }
  /** The membership or its bills are not as the screen was shown them. */
  | { kind: "not_allowed" }
  /** More than what is left to pay for the period. */
  | { kind: "too_much"; leftMinor: number; currency: string }
  /** A payment for this membership is waiting on the gym's Square Terminal (18d-vi-a). */
  | { kind: "terminal_waiting" }
  /** The card on file is being charged for this membership (18d-iii-i). */
  | { kind: "card_charging" }
  /** A member has Square's own payment page open for this membership (18k-ii-a). */
  | { kind: "app_paying" }
  /** Paid in the app (18k-ii-a): refunded in Square, never voided here. */
  | { kind: "app_payment" }
  /** A payment taken on the Terminal: Square holds the money, so it is refunded there. */
  | { kind: "terminal_payment" }
  /** The same, charged to the card on file (18d-iii-i). */
  | { kind: "card_payment" }
  /** A refund to the card is waiting for Square's answer on this bill (18d-iv-a). */
  | { kind: "refund_waiting" }
  /** A refund sent to the card: the money has gone, so it is never voided here (18d-iv-a). */
  | { kind: "card_refund" };

export interface RecordPaymentInput {
  gymId: string;
  entryId: string;
  membershipId: string;
  requestKey: string;
  /** The period the screen was shown. */
  periodIndex: number;
  amountMinor: number;
  method: MemberPaymentMethod;
  /** A payment company's own id for this payment (18d): the same one twice is one row. */
  provider?: { name: string; paymentId: string };
  /** The gym's own day. */
  today: string;
  actorUserId: string | null;
  now: Date;
}

export async function recordPayment(sql: Sql, input: RecordPaymentInput): Promise<BillWriteOutcome> {
  return await sql.begin(async (tx): Promise<BillWriteOutcome> => {
    const done = await recordPaymentIn(tx, input);
    return done.kind === "recorded" ? { kind: "ok" } : done;
  });
}

/** `recordPayment` inside a transaction of the caller's: the Terminal's payment (18d-vi-a) is
 *  recorded in the same one that marks it paid. Refuses before writing anything. */
export async function recordPaymentIn(tx: TransactionSql, input: RecordPaymentInput): Promise<BillWriteOutcome | { kind: "recorded"; paymentId: string }> {
  const entry = await lockedEntry(tx, input.gymId, input.entryId);
  if (entry === null) return { kind: "entry_not_found" };

  // The same request, or the same payment of a company's, again: the one recorded
  // stands and nothing is added.
  // The same key with anything else in it, or after its payment was taken back, is not
  // the same request: it is refused, never answered as recorded.
  // A fee's payment (18h-i) has no period, so its key is never this request's.
  const [byKey] = await tx<{ id: string; held_membership_id: string; period_index: number | null; amount_minor: number; undone: boolean }[]>`
    SELECT p.id, b.held_membership_id, b.period_index, p.amount_minor, p.undone_at IS NOT NULL AS undone
    FROM gym_member_payments p
    JOIN gym_member_bills b ON b.gym_id = p.gym_id AND b.id = p.bill_id
    WHERE p.gym_id = ${input.gymId} AND p.request_key = ${input.requestKey}`;
  if (byKey !== undefined) {
    const same =
      byKey.held_membership_id === input.membershipId && byKey.period_index === input.periodIndex && byKey.amount_minor === input.amountMinor && !byKey.undone;
    return same ? { kind: "recorded", paymentId: byKey.id } : { kind: "request_reused" };
  }
  if (input.provider !== undefined) {
    // One voided no longer holds the company's payment.
    const [byCompany] = await tx<{ id: string }[]>`
      SELECT id FROM gym_member_payments
      WHERE gym_id = ${input.gymId} AND provider = ${input.provider.name} AND provider_payment_id = ${input.provider.paymentId} AND undone_at IS NULL`;
    if (byCompany !== undefined) return { kind: "recorded", paymentId: byCompany.id };
  }

  // What the clock has done is written first, then the membership is read. A past
  // member's memberships are not in use and are left as they stand.
  if (!entry.past) await settle(tx, input.gymId, input.entryId, input.today, input.now);
  const row = await lockedHeld(tx, input.gymId, input.entryId, input.membershipId);
  if (row === null) return { kind: "membership_not_found" };
  // Recorded by hand while the Terminal waits or the card on file is charged: both would be taken.
  // Square's own answer is recorded while its row still waits.
  if (!paidThroughSquare(input.method)) {
    const out = await squareMoneyOut(tx, input.gymId, row.id);
    if (out !== null) return out;
  }

  const bills = await billsFor(tx, input.gymId, [row.id]);
  const target = memberPayTarget(row.membership, row.nextBillMinor, input.today, bills, entry.past);
  if (target === null || target.periodIndex !== input.periodIndex) return { kind: "not_allowed" };
  if (input.amountMinor > target.leftMinor) return { kind: "too_much", leftMinor: target.leftMinor, currency: row.currency };

  // Everything that can refuse is asked before anything is written: a refusal leaves no
  // bill behind.
  const found = bills.find((b) => b.periodIndex === target.periodIndex);
  // A period with no bill yet is opened as the bill run would open it today, its tax in.
  const opening = billOf(periodListedMinor(row.membership, target.periodIndex, periodPriceMinor(row, target.periodIndex)), row.taxApplied);
  const paid = payMemberBill(found ?? { status: "open", amountMinor: opening.amountMinor, paidMinor: 0 }, input.amountMinor);
  if (!paid.ok) return { kind: "not_allowed" };
  // The count of paid periods moves with the payment that settles the bill, or not at all.
  let paidPeriods: number | null = null;
  if (paid.status === "paid") {
    const count = countAfterPayment(row.membership, target, input.today);
    if (!count.ok) return { kind: "not_allowed" };
    paidPeriods = count.paidPeriods;
  }

  let bill = found;
  if (bill === undefined) {
    const [opened] = await insertBills(
      tx,
      input.gymId,
      [{ membershipId: row.id, periodIndex: target.periodIndex, amountMinor: opening.amountMinor, taxes: opening.taxes, currency: row.currency, dueOn: target.dueOn, covers: target.covers }],
      input.now,
    );
    if (opened === undefined) throw new Error("a bill to pay was not opened under the gym's lock");
    bill = { id: opened.id, membershipId: row.id, periodIndex: target.periodIndex, amountMinor: opening.amountMinor, taxes: opening.taxes, joiningFeeMinor: 0, changeCreditMinor: 0, movedMinor: 0, currency: row.currency, dueOn: target.dueOn, covers: target.covers, status: "open", paidMinor: 0, refundedMinor: 0, cancelled: null };
  }

  const recorded = await insertPayment(
    tx,
    {
      gymId: input.gymId,
      billId: bill.id,
      amountMinor: input.amountMinor,
      currency: bill.currency,
      method: input.method,
      requestKey: input.requestKey,
      paidOn: input.today,
      recordedBy: input.actorUserId,
      provider: input.provider ?? null,
    },
    input.now,
  );
  if (recorded === null) throw new Error("a payment was not recorded under the gym's lock");
  const paymentId = recorded.id;
  if (paid.status === "paid") await setBillStatus(tx, input.gymId, bill.id, "paid", input.now);
  if (paidPeriods !== null) await writePaidPeriods(tx, input.gymId, input.entryId, row.id, paidPeriods, input.now);
  // A friend a member invited has paid: the member's Refer a friend gift (20e-ii-b-ii-a).
  await giveMemberGift(tx, { gymId: input.gymId, friendEntryId: input.entryId, by: { paymentId }, today: input.today, now: input.now });

  await insertAudit(tx, {
    actorUserId: input.actorUserId,
    gymId: input.gymId,
    action: "org.member_payment_recorded",
    targetType: "gym_member_payment",
    targetId: paymentId,
    meta: {
      entryId: input.entryId,
      membershipId: row.id,
      billId: bill.id,
      period: String(bill.periodIndex),
      amountMinor: String(input.amountMinor),
      currency: bill.currency,
      method: input.method,
      billSettled: String(paid.status === "paid"),
      ...(recorded.paidByEntryId === null ? {} : { paidByEntryId: recorded.paidByEntryId }),
    },
  });
  return { kind: "recorded", paymentId };
}

/** Voids the newest payment on a membership (18o): recorded by mistake. Its row is kept,
 *  marked with who, when and why; the bill is owed again, and where it had settled the
 *  newest paid period the count of paid periods goes back by one. */
export async function voidPayment(
  sql: Sql,
  input: { gymId: string; entryId: string; membershipId: string; paymentId: string; reason: PaymentVoidReason; today: string; actorUserId: string; now: Date },
): Promise<BillWriteOutcome> {
  return await sql.begin(async (tx): Promise<BillWriteOutcome> => {
    const entry = await lockedEntry(tx, input.gymId, input.entryId);
    if (entry === null) return { kind: "entry_not_found" };
    if (!entry.past) await settle(tx, input.gymId, input.entryId, input.today, input.now);
    const row = await lockedHeld(tx, input.gymId, input.entryId, input.membershipId);
    if (row === null) return { kind: "membership_not_found" };

    const [payment] = await tx<{ undone: boolean; bill_id: string; amount_minor: number; currency: string; period_index: number; method: string }[]>`
      SELECT p.undone_at IS NOT NULL AS undone, p.bill_id, p.amount_minor, p.currency, b.period_index, p.method
      FROM gym_member_payments p
      JOIN gym_member_bills b ON b.gym_id = p.gym_id AND b.id = p.bill_id
      WHERE p.gym_id = ${input.gymId} AND p.id = ${input.paymentId} AND b.held_membership_id = ${row.id} AND b.period_index IS NOT NULL`;
    if (payment === undefined) return { kind: "payment_not_found" };
    if (payment.undone) return { kind: "ok" };
    if (entry.past) return { kind: "past_member" };
    // Square holds that money: voided here, the bill would be owed again with the card charged.
    if (payment.method === "terminal") return { kind: "terminal_payment" };
    if (payment.method === "company") return { kind: "card_payment" };
    // Paid on Square's own page, in the app or on the website (Q7).
    if (payment.method === "app" || payment.method === "online" || payment.method === "cash_app") return { kind: "app_payment" };
    const out = await squareMoneyOut(tx, input.gymId, row.id);
    if (out !== null) return out;
    // No refund row yet, so the rule below cannot see it: voided now, the refund would land on a bill owed again.
    if (await refundAskingOnBill(tx, input.gymId, payment.bill_id)) return { kind: "refund_waiting" };

    const bills = await billsFor(tx, input.gymId, [row.id]);
    const payments = await paymentsFor(tx, input.gymId, [row.id]);
    const target = memberUndoTarget(row.membership, input.today, bills, payments);
    if (target === null || target.paymentId !== input.paymentId) return { kind: "not_allowed" };

    const count = countAfterUndo(row.membership, target.goesBack, input.today);
    if (!count.ok) return { kind: "not_allowed" };
    const paidPeriods = count.paidPeriods;

    await tx`
      UPDATE gym_member_payments SET undone_at = ${input.now}, undone_by = ${input.actorUserId}, void_reason = ${input.reason}
      WHERE gym_id = ${input.gymId} AND id = ${input.paymentId} AND undone_at IS NULL`;
    if (target.reopens) await setBillStatus(tx, input.gymId, payment.bill_id, "open", input.now);
    if (paidPeriods !== null) await writePaidPeriods(tx, input.gymId, input.entryId, row.id, paidPeriods, input.now);
    // Where this was a friend's payment that gave a member their Refer a friend gift.
    await friendPaymentGone(tx, { gymId: input.gymId, by: { paymentId: input.paymentId }, why: "voided", today: input.today, now: input.now });

    await insertAudit(tx, {
      actorUserId: input.actorUserId,
      gymId: input.gymId,
      action: "org.member_payment_undone",
      targetType: "gym_member_payment",
      targetId: input.paymentId,
      meta: {
        entryId: input.entryId,
        membershipId: row.id,
        billId: payment.bill_id,
        period: String(payment.period_index),
        amountMinor: String(payment.amount_minor),
        currency: payment.currency,
        reason: input.reason,
      },
    });
    return { kind: "ok" };
  });
}

/** Takes back a mark that has no payment behind it: one made before bills were kept, or
 *  staff's word for a person taken from the gym's own list. `paidPeriods` is the count
 *  to go back to. A period with a recorded payment is voided through `voidPayment`. */
export async function undoMark(
  sql: Sql,
  input: { gymId: string; entryId: string; membershipId: string; paidPeriods: number; today: string; actorUserId: string; now: Date },
): Promise<BillWriteOutcome> {
  return await sql.begin(async (tx): Promise<BillWriteOutcome> => {
    const entry = await lockedEntry(tx, input.gymId, input.entryId);
    if (entry === null) return { kind: "entry_not_found" };
    if (!entry.past) await settle(tx, input.gymId, input.entryId, input.today, input.now);
    const row = await lockedHeld(tx, input.gymId, input.entryId, input.membershipId);
    if (row === null) return { kind: "membership_not_found" };
    if (entry.past) return { kind: "past_member" };
    const out = await squareMoneyOut(tx, input.gymId, row.id);
    if (out !== null) return out;

    const before = row.membership.paidPeriods;
    // Only ever back, and only by the rule's one step.
    if (input.paidPeriods > before) return { kind: "not_allowed" };
    const move = moveHeldMembership(row.membership, { type: "paid", paidPeriods: input.paidPeriods }, input.today);
    if (!move.ok) return { kind: "not_allowed" };
    if (!move.changed || move.membership.paidPeriods === before) return { kind: "ok" };
    const bills = await billsFor(tx, input.gymId, [row.id]);
    // A period settled by a bill (paid, cancelled or refunded) is not a bare mark.
    if (bills.some((b) => b.periodIndex === input.paidPeriods && b.status !== "open")) return { kind: "not_allowed" };

    await writePaidPeriods(tx, input.gymId, input.entryId, row.id, input.paidPeriods, input.now);
    await insertAudit(tx, {
      actorUserId: input.actorUserId,
      gymId: input.gymId,
      action: "org.held_membership_paid",
      targetType: "gym_held_membership",
      targetId: row.id,
      meta: { entryId: input.entryId, type: row.typeName, on: input.today, paidBefore: String(before), paidAfter: String(input.paidPeriods) },
    });
    return { kind: "ok" };
  });
}

/** Staff cancel one bill: the person no longer owes it. Only the bill a payment would be
 *  taken for next, with nothing paid on it (`memberCancelTarget`); it settles its period
 *  as a payment does, so the count of paid periods moves with it. The bill is kept,
 *  marked. Pressed twice, it is cancelled once. */
export async function cancelMemberBill(
  sql: Sql,
  input: { gymId: string; entryId: string; membershipId: string; billId: string; reason: BillCancelReason; today: string; actorUserId: string; now: Date },
): Promise<BillWriteOutcome> {
  return await sql.begin(async (tx): Promise<BillWriteOutcome> => {
    const entry = await lockedEntry(tx, input.gymId, input.entryId);
    if (entry === null) return { kind: "entry_not_found" };
    if (!entry.past) await settle(tx, input.gymId, input.entryId, input.today, input.now);
    const row = await lockedHeld(tx, input.gymId, input.entryId, input.membershipId);
    if (row === null) return { kind: "membership_not_found" };

    const bills = await billsFor(tx, input.gymId, [row.id]);
    const bill = bills.find((b) => b.id === input.billId);
    if (bill === undefined) return { kind: "bill_not_found" };
    if (bill.status === "void" && bill.cancelled !== null) return { kind: "ok" };
    if (bill.status === "open" && bill.paidMinor > 0) return { kind: "bill_has_payment" };
    const out = await squareMoneyOut(tx, input.gymId, row.id);
    if (out !== null) return out;
    const target = memberCancelTarget(row.membership, row.nextBillMinor, input.today, bills, entry.past);
    if (target === null || target.periodIndex !== bill.periodIndex) return { kind: "not_allowed" };
    const count = countAfterPayment(row.membership, target, input.today);
    if (!count.ok) return { kind: "not_allowed" };

    const done = await cancelBill(tx, { gymId: input.gymId, billId: bill.id, reason: input.reason, on: input.today, by: input.actorUserId, now: input.now });
    if (!done) throw new Error("a bill to cancel was not open under the gym's lock");
    // A Refer a friend gift taken off it waits for the next bill.
    await giftUseUndone(tx, input.gymId, { billIds: [bill.id] }, input.today, input.now);
    if (count.paidPeriods !== null) await writePaidPeriods(tx, input.gymId, input.entryId, row.id, count.paidPeriods, input.now);

    await insertAudit(tx, {
      actorUserId: input.actorUserId,
      gymId: input.gymId,
      action: "org.member_bill_cancelled",
      targetType: "gym_member_bill",
      targetId: bill.id,
      meta: {
        entryId: input.entryId,
        membershipId: row.id,
        period: String(bill.periodIndex),
        amountMinor: String(bill.amountMinor),
        currency: bill.currency,
        reason: input.reason,
        paidBefore: String(row.membership.paidPeriods),
        paidAfter: String(count.paidPeriods ?? row.membership.paidPeriods),
      },
    });
    return { kind: "ok" };
  });
}

/** One payment of one membership, a period's or a fee's, with its bill, under the gym's lock; null
 *  where it is not that membership's. */
async function paymentOf(
  tx: TransactionSql,
  gymId: string,
  membershipId: string,
  paymentId: string,
): Promise<{ undone: boolean; bill_id: string; amount_minor: number; currency: string; period_index: number | null } | null> {
  const [payment] = await tx<{ undone: boolean; bill_id: string; amount_minor: number; currency: string; period_index: number | null }[]>`
    SELECT p.undone_at IS NOT NULL AS undone, p.bill_id, p.amount_minor, p.currency, b.period_index
    FROM gym_member_payments p
    JOIN gym_member_bills b ON b.gym_id = p.gym_id AND b.id = p.bill_id
    WHERE p.gym_id = ${gymId} AND p.id = ${paymentId} AND b.held_membership_id = ${membershipId}`;
  return payment ?? null;
}

/** Notes that the gym gave money back for a payment: all of it or part. The app moves no
 *  money, and nothing else moves either: no date and no count (`refundMemberPayment`).
 *  The same request twice is one refund; two members of staff at one instant are taken
 *  one after the other under the gym's lock, so together they never note more than was
 *  paid. A past member's payment can be refunded too. */
export async function noteRefund(
  sql: Sql,
  input: {
    gymId: string;
    entryId: string;
    membershipId: string;
    paymentId: string;
    requestKey: string;
    amountMinor: number;
    method: MemberPaymentByHand;
    reason: RefundReason;
    today: string;
    actorUserId: string;
    now: Date;
  },
): Promise<BillWriteOutcome> {
  return await sql.begin(async (tx): Promise<BillWriteOutcome> => {
    const entry = await lockedEntry(tx, input.gymId, input.entryId);
    if (entry === null) return { kind: "entry_not_found" };
    const row = await lockedHeld(tx, input.gymId, input.entryId, input.membershipId);
    if (row === null) return { kind: "membership_not_found" };

    // The same key with anything else in it, or after its refund was taken back, is not
    // the same request: it is refused, never answered as noted.
    const [byKey] = await tx<{ payment_id: string; amount_minor: number; method: string; reason: string; undone: boolean }[]>`
      SELECT payment_id, amount_minor, method, reason, undone_at IS NOT NULL AS undone
      FROM gym_member_refunds
      WHERE gym_id = ${input.gymId} AND request_key = ${input.requestKey}`;
    if (byKey !== undefined) {
      const same =
        byKey.payment_id === input.paymentId &&
        byKey.amount_minor === input.amountMinor &&
        byKey.method === input.method &&
        byKey.reason === input.reason &&
        !byKey.undone;
      return same ? { kind: "ok" } : { kind: "request_reused" };
    }

    const payment = await paymentOf(tx, input.gymId, row.id, input.paymentId);
    if (payment === null || payment.undone) return { kind: "payment_not_found" };
    if (await refundAskingOnBill(tx, input.gymId, payment.bill_id)) return { kind: "refund_waiting" };
    const target = await refundTargetOf(tx, input.gymId, row.id, input.paymentId);
    if (target === null) return { kind: "payment_not_found" };
    const { bill, payment: standing } = target;
    // A fee paid by hand is voided, not refunded: its payment takes no refund to stand behind.
    if (bill.fee !== null && !paidThroughSquare(standing.method)) return { kind: "not_allowed" };

    // A card refund noted over one Square already showed here would count that money twice (18d-iv-d-i): more than Square gave back is another refund.
    if (input.method === "card_at_desk") {
      const [inSquare] = await tx<{ total: number }[]>`
        SELECT COALESCE(sum(r.amount_minor), 0)::int AS total
        FROM gym_square_refunds q JOIN gym_member_refunds r ON r.gym_id = q.gym_id AND r.id = q.member_refund_id AND r.undone_at IS NULL
        WHERE q.gym_id = ${input.gymId} AND q.payment_id = ${input.paymentId} AND q.square_refund_id IS NOT NULL AND q.outcome IS DISTINCT FROM 'failed'`;
      // What the app crossed out and staff note again, up to that amount, is staff saying it is another refund.
      const [crossedOut] = await tx<{ left: number }[]>`
        SELECT (COALESCE(sum(amount_minor) FILTER (WHERE void_reason = 'in_square'), 0)
              - COALESCE(sum(amount_minor) FILTER (WHERE undone_at IS NULL AND method = 'card_at_desk'), 0))::int AS left
        FROM gym_member_refunds WHERE gym_id = ${input.gymId} AND payment_id = ${input.paymentId}`;
      if (input.amountMinor > (crossedOut?.left ?? 0) && input.amountMinor <= (inSquare?.total ?? 0)) return { kind: "refund_in_square", amountMinor: inSquare?.total ?? 0, currency: payment.currency };
    }

    const refund = refundMemberPayment(bill, standing, input.amountMinor);
    if (!refund.ok) {
      if (refund.reason === "too_much") return { kind: "refund_too_much", leftMinor: refund.leftMinor, currency: payment.currency };
      return refund.reason === "not_settled" ? { kind: "refund_not_settled" } : { kind: "not_allowed" };
    }

    await writeRefund(tx, {
      gymId: input.gymId,
      entryId: input.entryId,
      membershipId: row.id,
      bill,
      standing,
      paymentId: input.paymentId,
      requestKey: input.requestKey,
      amountMinor: input.amountMinor,
      currency: payment.currency,
      method: input.method,
      reason: input.reason,
      today: input.today,
      actorUserId: input.actorUserId,
      now: input.now,
      action: "org.member_refund_noted",
      card: null,
    });
    return { kind: "ok" };
  });
}

/** A refund written on a payment, with all it moves: its row and receipt number, the bill once everything paid on it has gone
 *  back, a friend's payment for a member's gift, and the gym's record. Under the gym's lock; a refund noted by hand and one
 *  sent to the card (18d-iv-a) are the same write. Answers the refund's id. */
export async function writeRefund(
  tx: TransactionSql,
  r: {
    gymId: string;
    /** Null once the record was deleted for good. */
    entryId: string | null;
    membershipId: string;
    bill: RefundTarget["bill"];
    standing: RefundTarget["payment"];
    paymentId: string;
    requestKey: string;
    amountMinor: number;
    currency: string;
    method: MemberRefundMethod;
    reason: RefundReasonKept;
    today: string;
    actorUserId: string | null;
    now: Date;
    action: "org.member_refund_noted" | "org.member_refund_sent" | "org.member_refund_in_square" | "org.member_refund_chargeback";
    /** The card it went back to, for the gym's record. */
    card: { brand: string; last4: string } | null;
  },
): Promise<string> {
  const refundId = await insertRefund(
    tx,
    {
      gymId: r.gymId,
      paymentId: r.paymentId,
      amountMinor: r.amountMinor,
      currency: r.currency,
      method: r.method,
      reason: r.reason,
      requestKey: r.requestKey,
      refundedOn: r.today,
      recordedBy: r.actorUserId,
    },
    r.now,
  );
  if (refundId === null) throw new Error("a refund was not written under the gym's lock");
  const refunded = r.bill.refundedMinor + r.amountMinor >= r.bill.paidMinor;
  if (refunded && r.bill.status === "paid") await setBillStatus(tx, r.gymId, r.bill.id, "refunded", r.now);
  // A friend's payment refunded in full no longer stands for a member's Refer a friend gift.
  if (r.standing.refundedMinor + r.amountMinor >= r.standing.amountMinor) {
    await friendPaymentGone(tx, { gymId: r.gymId, by: { paymentId: r.paymentId }, why: "refunded", today: r.today, now: r.now });
  }

  await insertAudit(tx, {
    actorUserId: r.actorUserId,
    gymId: r.gymId,
    action: r.action,
    targetType: "gym_member_refund",
    targetId: refundId,
    meta: {
      ...(r.entryId === null ? {} : { entryId: r.entryId }),
      membershipId: r.membershipId,
      billId: r.bill.id,
      paymentId: r.paymentId,
      ...(r.bill.fee === null ? { period: String(r.bill.periodIndex) } : { fee: r.bill.fee }),
      amountMinor: String(r.amountMinor),
      currency: r.currency,
      method: r.method,
      reason: r.reason,
      billRefunded: String(refunded),
      ...(r.card === null ? {} : { brand: r.card.brand, last4: r.card.last4 }),
    },
  });
  return refundId;
}

/** Voids a refund noted by mistake (18o): its row is kept, marked with who, when and why,
 *  and a bill that read Refunded reads Paid again. Nothing else moves. */
export async function voidRefund(
  sql: Sql,
  input: { gymId: string; entryId: string; membershipId: string; paymentId: string; refundId: string; reason: RefundVoidReason; today: string; actorUserId: string; now: Date },
): Promise<BillWriteOutcome> {
  return await sql.begin(async (tx): Promise<BillWriteOutcome> => {
    const entry = await lockedEntry(tx, input.gymId, input.entryId);
    if (entry === null) return { kind: "entry_not_found" };
    const row = await lockedHeld(tx, input.gymId, input.entryId, input.membershipId);
    if (row === null) return { kind: "membership_not_found" };
    const payment = await paymentOf(tx, input.gymId, row.id, input.paymentId);
    if (payment === null) return { kind: "payment_not_found" };

    const [refund] = await tx<{ undone: boolean; amount_minor: number; currency: string; to_card: boolean }[]>`
      SELECT undone_at IS NOT NULL AS undone, amount_minor, currency, method IN ('company','terminal','app','online','cash_app') AS to_card
      FROM gym_member_refunds
      WHERE gym_id = ${input.gymId} AND id = ${input.refundId} AND payment_id = ${input.paymentId}`;
    if (refund === undefined) return { kind: "refund_not_found" };
    if (refund.undone) return { kind: "ok" };
    if (refund.to_card) return { kind: "card_refund" };

    await tx`
      UPDATE gym_member_refunds SET undone_at = ${input.now}, undone_by = ${input.actorUserId}, void_reason = ${input.reason}
      WHERE gym_id = ${input.gymId} AND id = ${input.refundId} AND undone_at IS NULL`;
    // Less than everything paid is now given back: the bill is Paid, not Refunded. Refunds still standing may cover it all: Square's beside a note as cash.
    const after = await refundTargetOf(tx, input.gymId, row.id, input.paymentId);
    if (after === null || after.bill.refundedMinor < after.bill.paidMinor) {
      await tx`
        UPDATE gym_member_bills SET status = 'paid', updated_at = ${input.now}
        WHERE gym_id = ${input.gymId} AND id = ${payment.bill_id} AND status = 'refunded'`;
    }
    // The payment stands again: a friend's payment gives the member's gift where none stands. A fee's never does.
    if (!payment.undone && payment.period_index !== null && (after === null || after.payment.refundedMinor < after.payment.amountMinor)) await giveMemberGift(tx, { gymId: input.gymId, friendEntryId: input.entryId, by: { paymentId: input.paymentId }, today: input.today, now: input.now });

    await insertAudit(tx, {
      actorUserId: input.actorUserId,
      gymId: input.gymId,
      action: "org.member_refund_undone",
      targetType: "gym_member_refund",
      targetId: input.refundId,
      meta: {
        entryId: input.entryId,
        membershipId: row.id,
        billId: payment.bill_id,
        paymentId: input.paymentId,
        amountMinor: String(refund.amount_minor),
        currency: refund.currency,
        reason: input.reason,
      },
    });
    return { kind: "ok" };
  });
}

/** The gym's settings for bills, under its lock, which every membership given takes too: the days
 *  before an unpaid bill reads Overdue, the day of the month it bills everyone on (18y), the freeze
 *  fee (18z) and whether cardholders are emailed before their card expires (18d-iii-c).
 *  Each change is a line of the gym's activity; nothing written where nothing changed. A setting left
 *  out stays as it is, so one person's Save never puts back another's. Answers them as they now stand. */
export async function saveBillSettings(
  sql: Sql,
  input: { gymId: string; days: number | undefined; billDay: number | null | undefined; freezeFeeMinor: number | undefined; cardExpiryReminders: boolean | undefined; actorUserId: string },
): Promise<{ overdueAfterDays: number; billDay: number | null; freezeFeeMinor: number; cardExpiryReminders: boolean }> {
  return await sql.begin(async (tx) => {
    await lockGym(tx, input.gymId);
    const days = await overdueDaysOf(tx, input.gymId);
    const billDay = await billDayOf(tx, input.gymId);
    const freezeFee = await freezeFeeOf(tx, input.gymId);
    const reminders = await remindersOn(tx, input.gymId);
    if (input.cardExpiryReminders !== undefined && reminders !== input.cardExpiryReminders) {
      await setReminders(tx, input.gymId, input.cardExpiryReminders);
      await insertAudit(tx, {
        actorUserId: input.actorUserId,
        gymId: input.gymId,
        action: "org.card_expiry_reminders_changed",
        targetType: "gym",
        targetId: input.gymId,
        meta: { cardExpiryReminders: input.cardExpiryReminders ? "on" : "off" },
      });
    }
    // A new freeze fee is charged on freezes from now on; one already frozen keeps its own (18z).
    if (input.freezeFeeMinor !== undefined && freezeFee !== input.freezeFeeMinor) {
      await setFreezeFee(tx, input.gymId, input.freezeFeeMinor);
      await insertAudit(tx, {
        actorUserId: input.actorUserId,
        gymId: input.gymId,
        action: "org.freeze_fee_changed",
        targetType: "gym",
        targetId: input.gymId,
        meta: { freezeFeeMinor: String(input.freezeFeeMinor), freezeFeeBefore: String(freezeFee) },
      });
    }
    if (input.days !== undefined && days !== input.days) {
      await setOverdueDays(tx, input.gymId, input.days);
      await insertAudit(tx, {
        actorUserId: input.actorUserId,
        gymId: input.gymId,
        action: "org.bill_settings_changed",
        targetType: "gym",
        targetId: input.gymId,
        meta: { overdueAfterDays: String(input.days) },
      });
    }
    if (input.billDay !== undefined && billDay !== input.billDay) {
      await setBillDay(tx, input.gymId, input.billDay);
      await insertAudit(tx, {
        actorUserId: input.actorUserId,
        gymId: input.gymId,
        action: "org.bill_day_changed",
        targetType: "gym",
        targetId: input.gymId,
        meta: input.billDay === null ? { billDay: "off" } : { billDay: String(input.billDay) },
      });
    }
    return {
      overdueAfterDays: input.days ?? days,
      billDay: input.billDay === undefined ? billDay : input.billDay,
      freezeFeeMinor: input.freezeFeeMinor ?? freezeFee,
      cardExpiryReminders: input.cardExpiryReminders ?? reminders,
    };
  });
}

// ── The run that opens the bills that have fallen due ───────────────────────

type Owing = ListHeldColumns & {
  gym_id: string;
  entry_id: string;
  timezone: string;
  price_minor: number;
  currency: string;
  /** The rates the membership was sold with, as each is now, in order (18b-iii; 18b-v-b). */
  taxes: unknown;
  tax_included: boolean | null;
  /** Its raise's price and the first period charged at it, once its email has gone (18w). */
  raise_price: number | null;
  raise_from: number | null;
};

/** The memberships that may be owed a bill: stored active, with a price, of a current
 *  record of a gym that is open, and either repeating and renewing or never paid. Which
 *  of them is owed one today is `billsToOpen`'s to say. */
const owing = (sql: Sql | TransactionSql, gymIds: readonly string[] | null) => sql<Owing[]>`
  SELECT h.id, t.name AS type_name, h.kind, h.term_count, h.term_unit, h.pack_classes, h.pack_days,
         (h.price_minor = 0) AS free, h.starts_on::text AS starts_on, h.frozen_days, h.gift_days, h.gift_from, h.status,
         h.frozen_on::text AS frozen_on, h.cancelled_on::text AS cancelled_on,
         h.paid_periods, h.paid_floor, h.renews, h.classes_left, h.from_list, h.full_from::text AS full_from, h.contract_periods, h.contract_then,
         h.notice_days, h.stops_after, h.gym_id, h.entry_id, g.timezone, h.price_minor, h.currency,
         ${heldTaxesSql(sql)} AS taxes, h.tax_included, rz.price_minor AS raise_price, rz.from_period AS raise_from
  FROM gym_held_memberships h
  JOIN gyms g ON g.id = h.gym_id AND g.status = 'active'
  LEFT JOIN gym_price_raises rz ON rz.gym_id = h.gym_id AND rz.held_membership_id = h.id
  JOIN gym_membership_types t ON t.gym_id = h.gym_id AND t.id = h.membership_type_id
  JOIN gym_member_list_entries e ON e.gym_id = h.gym_id AND e.id = h.entry_id AND e.former_at IS NULL
  WHERE h.status = 'active' AND h.price_minor > 0
    AND ((h.kind = 'recurring' AND h.renews) OR (h.kind <> 'recurring' AND h.paid_periods = 0))
    AND (${gymIds === null ? null : [...gymIds]}::uuid[] IS NULL OR h.gym_id = ANY(${gymIds === null ? null : [...gymIds]}::uuid[]))`;

/** The periods that have a bill, of any status, from each running membership's count on:
 *  what `countAfterGap` and `billsToOpen` ask about. A plain read beside the one above
 *  (asked inside it, one membership at a time, the same answer took 3.8 s for 8,000
 *  memberships on a table with no statistics yet: `tools/measure-member-bills-cost.ts`).
 *  Bills before the count are settled history and are not read, so the read stays the
 *  size of what is owed however long a gym has been billing. */
async function billedFromCount(sql: Sql | TransactionSql, gymIds: readonly string[] | null): Promise<Map<string, Set<number>>> {
  const ids = gymIds === null ? null : [...gymIds];
  const rows = await sql<{ held_membership_id: string; period_index: number }[]>`
    SELECT b.held_membership_id, b.period_index
    FROM gym_member_bills b
    JOIN gym_held_memberships h ON h.gym_id = b.gym_id AND h.id = b.held_membership_id
    WHERE h.status = 'active' AND b.period_index >= h.paid_periods
      AND (${ids}::uuid[] IS NULL OR b.gym_id = ANY(${ids}::uuid[]))`;
  const have = new Map<string, Set<number>>();
  for (const row of rows) {
    const set = have.get(row.held_membership_id);
    if (set === undefined) have.set(row.held_membership_id, new Set([row.period_index]));
    else set.add(row.period_index);
  }
  return have;
}

const NONE: ReadonlySet<number> = new Set();

/** What one gym's run has to write: counts to move over periods nobody was asked for
 *  (`countAfterGap`), and the bills then owed. */
interface GymWork {
  today: string;
  counts: CountMove[];
  bills: NewBill[];
}

function owed(rows: readonly Owing[], billed: ReadonlyMap<string, ReadonlySet<number>>, now: Date): Map<string, GymWork> {
  const byGym = new Map<string, GymWork>();
  const workOf = (row: Owing): GymWork => {
    let work = byGym.get(row.gym_id);
    if (work === undefined) {
      work = { today: dayInTz(now, row.timezone), counts: [], bills: [] };
      byGym.set(row.gym_id, work);
    }
    return work;
  };
  for (const row of rows) {
    const work = workOf(row);
    const have = billed.get(row.id) ?? NONE;
    let membership: HeldMembership = listHeldMembership(row);
    const count = countAfterGap(membership, work.today, have);
    if (count !== null) {
      work.counts.push({ entryId: row.entry_id, row: { id: row.id, typeName: row.type_name, membership }, count });
      membership = { ...membership, paidPeriods: count, paidFloor: count };
    }
    const opens = billsToOpen(membership, work.today, have);
    if (opens.length === 0) continue;
    // Each bill charges the rates its membership was sold with, at each one's percentage today.
    const tax = appliedOf(ratesOfJson(row.taxes), row.tax_included ?? false);
    for (const due of opens) {
      // The part month's share where it is the first period of one billed from the gym's day (18y).
      const raise = row.raise_price === null ? null : { priceMinor: row.raise_price, fromPeriod: row.raise_from };
      const bill = billOf(periodListedMinor(membership, due.periodIndex, raisedListedMinor(row.price_minor, raise, due.periodIndex)), tax);
      work.bills.push({ membershipId: row.id, periodIndex: due.periodIndex, amountMinor: bill.amountMinor, taxes: bill.taxes, currency: row.currency, dueOn: due.dueOn, covers: due.covers });
    }
  }
  for (const [gymId, work] of byGym) if (work.counts.length === 0 && work.bills.length === 0) byGym.delete(gymId);
  return byGym;
}

export interface OpenBillsDeps {
  sql: Sql;
  log: { info: (obj: object, msg: string) => void; error: (obj: object, msg: string) => void };
}

/** Opens every bill that has fallen due, on each gym's own day. A plain read finds the
 *  gyms with something to open; each of those is then one transaction under its lock,
 *  which reads its memberships again, so a membership cancelled a moment before is not
 *  billed. Safe to run twice and at once: a period has one bill. A gym that fails is
 *  logged and tried on the next run. `gymIds` is for tests on a shared database. */
export async function openDueBills(deps: OpenBillsDeps, opts: { now?: Date; gymIds?: readonly string[] } = {}): Promise<{ opened: number; gyms: number; failed: number }> {
  const now = opts.now ?? new Date();
  const first = owed(await owing(deps.sql, opts.gymIds ?? null), await billedFromCount(deps.sql, opts.gymIds ?? null), now);
  let opened = 0;
  let gyms = 0;
  let failed = 0;
  for (const gymId of first.keys()) {
    try {
      const made = await deps.sql.begin(async (tx) => {
        await lockGym(tx, gymId);
        const work = owed(await owing(tx, [gymId]), await billedFromCount(tx, [gymId]), now).get(gymId);
        if (work === undefined) return 0;
        await writeCountsAfterGap(tx, { gymId, moves: work.counts, today: work.today, now });
        const rows = await insertBills(tx, gymId, work.bills, now);
        // A member's Refer a friend gift waiting for their next bill comes off it.
        if (rows.length > 0) await giftsOntoOpenBills(tx, gymId, now);
        if (rows.length > 0) {
          await insertAudit(tx, {
            actorUserId: null,
            gymId,
            action: "org.member_bills_opened",
            targetType: "gym",
            targetId: gymId,
            meta: { bills: String(rows.length) },
          });
        }
        return rows.length;
      });
      if (made > 0) gyms += 1;
      opened += made;
    } catch (err) {
      failed += 1;
      deps.log.error({ event: "member_bills.gym_failed", gymId, err }, "opening a gym's bills failed");
    }
  }
  if (opened > 0) deps.log.info({ event: "member_bills.opened", opened, gyms }, "member bills opened");
  return { opened, gyms, failed };
}
