// A FEE FOR A LATE CANCEL OR A NO-SHOW (spec Part 3 §14.2; ROADMAP 18h-i, and 18h-ii for
// personal training).
//
// The worst thing this could do to a real person: put a fee on somebody who came, or on
// somebody else's bills. So a fee is opened only for a booking that IS late-cancelled or a
// no-show as the write that made it so commits (read again here, under the gym's lock that
// write holds), only on the membership that booking itself used, and it is taken off by
// itself, unpaid, when staff change the no-show to came or the class does not run. Whether
// it costs anything is `classFeeFor`'s to say. A personal training session is held to the
// same: a fee only for a session that IS late-cancelled or a no-show, on the membership the
// session itself used, taken off unpaid when staff mark them came, with the session's own
// two amounts (`openPtFees`, `removePtFees`).
//
// A fee is a bill of its own (`gym_member_bills`, no period, `0136`): paid all at once, with
// a receipt, or waived by staff. It never moves a membership's dates or its count of paid
// periods, and the period rules never read it (`billsFor` and the rest read periods alone).
// With `billsSql.ts` and `billsRepo.ts`, the only files that write the bills.
//
// A fee is paid on the gym's Square Terminal too (18d-vi-b-i): while that payment waits, nothing
// else pays or waives the fee, and a payment taken there is refunded in Square, never voided here.
// A member pays one in the app as well (18k-ii-b): while that page is open the same holds. A fee being
// paid any of the three ways is not taken off either (`feesBeingPaid`, M4).
//
// An early cancellation fee (18v-ii-b) is the membership's own: opened once, when staff end it inside
// its minimum term with the fee it was given (`openLeaveFee`), and owed until paid or waived.
import type { Sql, TransactionSql } from "postgres";
import {
  classFeeFor,
  memberBillStatusSchema,
  memberCurrencyForCountry,
  memberFeeKindSchema,
  memberPaymentMethodSchema,
  paidThroughSquare,
  paymentVoidReasonSchema,
  type ClassFees,
  type MemberBillStatus,
  type MemberFeeKind,
  type MemberPaymentByHand,
  type MemberPaymentMethod,
  type PaymentVoidReason,
  type BillTax,
} from "@app/shared";
import { dayInTz } from "../../gamification/streak.js";
import { fullName } from "../leaderboard/rank.js";
import { insertAudit } from "../repo.js";
import { lockedEntry } from "./heldRepo.js";
import { billOf, insertPayment, squareMoneyOut, type Voided } from "./billsSql.js";
import { appliedOf, heldTaxesSql, keptTaxes, ratesOfJson, taxColumns } from "./taxesSql.js";

/** A booking's or a session's own fee: a freeze fee (`freezeFees.ts`) and an early cancellation fee are the membership's. */
type BookingFeeKind = Exclude<MemberFeeKind, "freeze" | "leave_early">;
const STATUS_FOR: Record<BookingFeeKind, "late_cancelled" | "no_show"> = { late_cancel: "late_cancelled", no_show: "no_show" };

/** Whether a fee is the membership's own rather than a class's or a session's. */
export const membershipFee = (fee: string): boolean => fee === "freeze" || fee === "leave_early";

/** In a statement that names a fee's bill `b`: its booking is still the late cancel or the
 *  no-show it was opened for, in a class that runs, or its personal training session still
 *  is (18h-ii). False once staff marked them came, the class was cancelled or removed, or
 *  the booking or session is gone. A freeze fee (18z) is owed while its month began before the
 *  freeze ended (`freeze_stopped`, set by an unfreeze or a cancel). An early cancellation fee is owed
 *  for good (18v-ii-b): leaving early is never taken back, and staff waive it where they mean to. */
export const stillOwedSql = (sql: Sql | TransactionSql) => sql`
  ((b.fee = 'freeze' AND NOT b.freeze_stopped)
   OR b.fee = 'leave_early'
   OR EXISTS (SELECT 1 FROM gym_class_bookings k
           JOIN gym_class_sessions s ON s.gym_id = k.gym_id AND s.id = k.session_id
           WHERE k.gym_id = b.gym_id AND k.id = b.class_booking_id AND s.status = 'scheduled'
             AND k.status = CASE b.fee WHEN 'late_cancel' THEN 'late_cancelled' ELSE 'no_show' END)
   OR EXISTS (SELECT 1 FROM gym_pt_appointments a
              WHERE a.gym_id = b.gym_id AND a.id = b.pt_appointment_id
                AND a.status = CASE b.fee WHEN 'late_cancel' THEN 'late_cancelled' ELSE 'no_show' END))`;

/** In a statement that names a fee's bill `f`, with its `id`, `gym_id` and `status`: how its refunds stand: 'pending' while Square
 *  has not finished one, 'part' where some of it went back and it still reads paid, else null (18d-iv-b-i). */
export const feeRefundSql = (sql: Sql | TransactionSql) => sql`
  CASE WHEN EXISTS (SELECT 1 FROM gym_member_payments p
                    JOIN gym_square_refunds q ON q.gym_id = p.gym_id AND q.payment_id = p.id
                    WHERE p.gym_id = f.gym_id AND p.bill_id = f.id AND q.state = 'pending') THEN 'pending'
       WHEN f.status = 'paid' AND EXISTS (SELECT 1 FROM gym_member_payments p
                                          JOIN gym_member_refunds r ON r.gym_id = p.gym_id AND r.payment_id = p.id
                                          WHERE p.gym_id = f.gym_id AND p.bill_id = f.id AND p.undone_at IS NULL AND r.undone_at IS NULL) THEN 'part'
  END`;

/** In a statement that names a fee's bill `f`, with its `id` and `gym_id` (18k-ii-b): whether it is still owed, read on the
 *  bill itself by `stillOwedSql`, and whether it is being paid now: a member's payment page in the app open on it, a payment
 *  for it waiting on the Terminal, or the card on file being charged for it (M4). */
export const feeHeldSql = (sql: Sql | TransactionSql) => sql`
  (SELECT ${stillOwedSql(sql)} FROM gym_member_bills b WHERE b.gym_id = f.gym_id AND b.id = f.id) AS fee_still_owed,
  (EXISTS (SELECT 1 FROM gym_app_payments ap WHERE ap.gym_id = f.gym_id AND ap.fee_bill_id = f.id AND ap.state = 'open')
   OR EXISTS (SELECT 1 FROM gym_terminal_payments tp WHERE tp.gym_id = f.gym_id AND tp.fee_bill_id = f.id AND tp.state = 'waiting')
   OR EXISTS (SELECT 1 FROM gym_card_charges cc WHERE cc.gym_id = f.gym_id AND cc.bill_id = f.id AND cc.state = 'charging')) AS fee_paying`;

/** `held`: no longer owed, and it comes off once the payment being taken for it ends with nothing paid; `check`: no longer
 *  owed, and a payment for it ended with money Square may have taken, so staff check Square, then waive it (18k-ii-b, M4). */
export type FeeListState = "owed" | "paid" | "part_refunded" | "refund_pending" | "refunded" | "waived" | "held" | "check";

/** One answer about a fee on a class's list and a personal training session, as its bills read on the person's page. A fee
 *  still open that its booking or session no longer owes is one a payment being taken holds (`feesBeingPaid`). */
export function feeListState(r: {
  fee_waived: boolean | null;
  fee_status: string | null;
  fee_refund: string | null;
  fee_still_owed?: boolean | null;
  fee_paying?: boolean | null;
}): FeeListState {
  if (r.fee_waived === true) return "waived";
  if (r.fee_status === "open") return r.fee_still_owed === false ? (r.fee_paying === true ? "held" : "check") : "owed";
  if (r.fee_refund === "pending") return "refund_pending";
  if (r.fee_status === "refunded") return "refunded";
  return r.fee_refund === "part" ? "part_refunded" : "paid";
}

/** A fee is set in the gym's members' money, so it goes only on a membership sold in that
 *  money: none where the gym has no country it sells in (18s), nor on a membership from
 *  before it moved to another money. */
function feeMoneyMatches(row: { currency: string; country: string | null }): boolean {
  return row.currency === memberCurrencyForCountry(row.country);
}

/** The class fees of a gym, as the database holds them. */
export async function classFeesOf(sql: Sql | TransactionSql, gymId: string): Promise<ClassFees> {
  const [row] = await sql<{ late: number; no_show: number }[]>`
    SELECT class_late_cancel_fee_minor AS late, class_no_show_fee_minor AS no_show FROM gyms WHERE id = ${gymId}`;
  return row === undefined ? { lateCancelMinor: 0, noShowMinor: 0 } : { lateCancelMinor: row.late, noShowMinor: row.no_show };
}

export async function setClassFees(tx: TransactionSql, gymId: string, fees: ClassFees): Promise<void> {
  await tx`
    UPDATE gyms SET class_late_cancel_fee_minor = ${fees.lateCancelMinor}, class_no_show_fee_minor = ${fees.noShowMinor}
    WHERE id = ${gymId}`;
}

/** THESE BOOKINGS WERE JUST LATE-CANCELLED, OR MARKED NO-SHOW: each opens its fee where the
 *  rule says it costs something. In the caller's transaction, under the gym's lock, after
 *  the booking's own write. A booking already holding a fee that stands, or one staff
 *  waived, opens none: the same press twice, a run and a mark together, or a no-show
 *  marked again after a waive, are one fee or none. Answers how many it opened. */
export async function openClassFees(tx: TransactionSql, gymId: string, bookingIds: readonly string[], fee: BookingFeeKind, now: Date): Promise<number> {
  if (bookingIds.length === 0) return 0;
  const rows = await tx<
    {
      id: string;
      held_membership_id: string | null;
      pack_charged: boolean;
      currency: string;
      taxes: unknown;
      class_name: string;
      class_day: string;
      timezone: string;
      country: string | null;
      late: number;
      no_show: number;
    }[]
  >`
    SELECT b.id, b.held_membership_id, b.pack_charged, h.currency, ${heldTaxesSql(tx)} AS taxes,
           left(t.name, 80) AS class_name, s.local_date::text AS class_day, g.timezone, g.country,
           g.class_late_cancel_fee_minor AS late, g.class_no_show_fee_minor AS no_show
    FROM gym_class_bookings b
    JOIN gyms g ON g.id = b.gym_id
    JOIN gym_class_sessions s ON s.gym_id = b.gym_id AND s.id = b.session_id
    JOIN gym_class_types t ON t.gym_id = s.gym_id AND t.id = s.class_type_id
    JOIN gym_held_memberships h ON h.gym_id = b.gym_id AND h.id = b.held_membership_id AND h.entry_id IS NOT NULL
    WHERE b.gym_id = ${gymId} AND b.id = ANY(${[...bookingIds]}::uuid[]) AND b.status = ${STATUS_FOR[fee]}
      AND NOT EXISTS (SELECT 1 FROM gym_member_bills x
                      WHERE x.gym_id = b.gym_id AND x.class_booking_id = b.id AND (x.status <> 'void' OR x.void_reason = 'waived'))`;
  const opening = rows.flatMap((row) => {
    const minor = classFeeFor({ fee, heldMembershipId: row.held_membership_id, packCharged: row.pack_charged, fees: { lateCancelMinor: row.late, noShowMinor: row.no_show } });
    if (minor === 0 || row.held_membership_id === null || !feeMoneyMatches(row)) return [];
    // The amount the gym set is what the person pays: the membership's rate is inside it.
    const tax = appliedOf(ratesOfJson(row.taxes), true);
    const bill = billOf(minor, tax);
    return [
      {
        m: row.held_membership_id,
        b: row.id,
        a: bill.amountMinor,
        ...taxColumns(bill.taxes),
        c: row.currency,
        d: dayInTz(now, row.timezone),
        day: row.class_day,
        n: row.class_name,
      },
    ];
  });
  if (opening.length === 0) return 0;
  const opened = await tx<{ id: string }[]>`
    INSERT INTO gym_member_bills
      (gym_id, held_membership_id, period_index, fee, fee_for, class_booking_id, amount_minor, tax_minor, tax_pcm, taxes, tax_included,
       currency, due_on, covers_from, covers_to, created_at, updated_at)
    SELECT ${gymId}, r.m, NULL, ${fee}, r.n, r.b, r.a, r.tm, r.tb, r.tx, r.ti, r.c, r.d, r.day, r.day, ${now}, ${now}
    FROM jsonb_to_recordset(${tx.json(opening)}) AS r(m uuid, b uuid, a int, tm int, tb int, tx jsonb, ti boolean, c text, d date, day date, n text)
    ON CONFLICT (class_booking_id) WHERE class_booking_id IS NOT NULL AND status <> 'void' DO NOTHING
    RETURNING id`;
  if (opened.length > 0) {
    await insertAudit(tx, {
      actorUserId: null,
      gymId,
      action: "org.member_fees_opened",
      targetType: "gym",
      targetId: gymId,
      meta: { fee, bills: String(opened.length) },
    });
  }
  return opened.length;
}

/** A MEMBERSHIP ENDED INSIDE ITS MINIMUM TERM WITH ITS EARLY CANCELLATION FEE (18v-ii-b): its fee bill,
 *  due today. In the caller's transaction, under the membership's lock, after the write that set
 *  `left_early`: opened only for a membership stored so, at the fee it was given, its own tax rate inside
 *  it as a late cancel's is, and one a membership (`gym_member_bills_leave_fee_uq`, 0202). Answers
 *  whether it opened one. */
export async function openLeaveFee(tx: TransactionSql, gymId: string, membershipId: string, today: string, now: Date): Promise<boolean> {
  const [row] = await tx<{ id: string; fee: number | null; currency: string; type_name: string; taxes: unknown }[]>`
    SELECT h.id, h.leave_fee_minor AS fee, h.currency, left(t.name, 80) AS type_name, ${heldTaxesSql(tx)} AS taxes
    FROM gym_held_memberships h
    JOIN gym_membership_types t ON t.gym_id = h.gym_id AND t.id = h.membership_type_id
    WHERE h.gym_id = ${gymId} AND h.id = ${membershipId} AND h.left_early`;
  if (row === undefined || row.fee === null || row.fee <= 0) return false;
  const tax = appliedOf(ratesOfJson(row.taxes), true);
  const bill = billOf(row.fee, tax);
  const cols = taxColumns(bill.taxes);
  const opened = await tx<{ id: string }[]>`
    INSERT INTO gym_member_bills
      (gym_id, held_membership_id, period_index, fee, fee_for, amount_minor, tax_minor, tax_pcm, taxes, tax_included,
       currency, due_on, covers_from, covers_to, created_at, updated_at)
    VALUES (${gymId}, ${row.id}, NULL, 'leave_early', ${row.type_name}, ${bill.amountMinor}, ${cols.tm}, ${cols.tb},
            ${tx.json(cols.tx)}, ${cols.ti}, ${row.currency}, ${today}::date, ${today}::date, ${today}::date, ${now}, ${now})
    ON CONFLICT (held_membership_id) WHERE fee = 'leave_early' AND (status <> 'void' OR void_reason = 'waived') DO NOTHING
    RETURNING id`;
  if (opened.length > 0) {
    await insertAudit(tx, {
      actorUserId: null,
      gymId,
      action: "org.member_fees_opened",
      targetType: "gym",
      targetId: gymId,
      meta: { fee: "leave_early", bills: "1" },
    });
  }
  return opened.length > 0;
}

/** The unpaid fees of these bookings or sessions being paid right now through Square, which are not taken off meanwhile: a
 *  member's payment page in the app (18k-ii-b), asked closed; a payment waiting on the Terminal, asked stopped as Cancel asks
 *  it; the card on file being charged, which Square answers within seconds (M4); a fee of either is marked taken off
 *  (`remove_wanted_at`). Once Square says nothing was paid the fee comes off (`finish` in `appPaymentsRepo.ts`,
 *  `letGoOfFee`); paid meanwhile, it is paid, and as it is no longer owed it goes
 *  on Refunds to review. In the caller's transaction, under the gym's lock, which each payment's start and end take too.
 *  Answers the fees held. */
async function feesBeingPaid(tx: TransactionSql, gymId: string, of: { bookings: readonly string[] } | { sessions: readonly string[] }, now: Date): Promise<string[]> {
  const theirs = "bookings" in of ? tx`b.class_booking_id = ANY(${[...of.bookings]}::uuid[])` : tx`b.pt_appointment_id = ANY(${[...of.sessions]}::uuid[])`;
  const app = await tx<{ fee_bill_id: string }[]>`
    UPDATE gym_app_payments a SET close_wanted_at = COALESCE(a.close_wanted_at, ${now}), close_wanted_by = COALESCE(a.close_wanted_by, 'removed')
    FROM gym_member_bills b
    WHERE a.gym_id = ${gymId} AND a.state = 'open' AND b.gym_id = a.gym_id AND b.id = a.fee_bill_id AND b.status = 'open' AND ${theirs}
    RETURNING a.fee_bill_id`;
  const terminal = await tx<{ fee_bill_id: string }[]>`
    UPDATE gym_terminal_payments t SET cancel_wanted_at = COALESCE(t.cancel_wanted_at, ${now})
    FROM gym_member_bills b
    WHERE t.gym_id = ${gymId} AND t.state = 'waiting' AND b.gym_id = t.gym_id AND b.id = t.fee_bill_id AND b.status = 'open' AND ${theirs}
    RETURNING t.fee_bill_id`;
  const card = await tx<{ bill_id: string }[]>`
    SELECT c.bill_id FROM gym_card_charges c
    JOIN gym_member_bills b ON b.gym_id = c.gym_id AND b.id = c.bill_id
    WHERE c.gym_id = ${gymId} AND c.state = 'charging' AND c.period_index IS NULL AND b.fee IS NOT NULL AND b.status = 'open' AND ${theirs}`;
  const square = [...terminal.map((r) => r.fee_bill_id), ...card.map((r) => r.bill_id)];
  if (square.length > 0) {
    await tx`UPDATE gym_member_bills SET remove_wanted_at = COALESCE(remove_wanted_at, ${now}) WHERE gym_id = ${gymId} AND id = ANY(${square}::uuid[])`;
  }
  return [...app.map((r) => r.fee_bill_id), ...square];
}

/** In a statement that names a fee's bill `b`: a payment for it is still out through Square (on the Terminal, from the card on
 *  file, or on a member's payment page in the app). */
const feeOutSql = (sql: TransactionSql) => sql`
  (EXISTS (SELECT 1 FROM gym_terminal_payments t WHERE t.gym_id = b.gym_id AND t.fee_bill_id = b.id AND t.state = 'waiting')
   OR EXISTS (SELECT 1 FROM gym_card_charges c WHERE c.gym_id = b.gym_id AND c.bill_id = b.id AND c.state = 'charging')
   OR EXISTS (SELECT 1 FROM gym_app_payments a WHERE a.gym_id = b.gym_id AND a.fee_bill_id = b.id AND a.state = 'open'))`;

/** A FEE'S PAYMENT ON THE TERMINAL OR FROM THE CARD ON FILE ENDED WITH NOTHING TAKEN (M4): the fee, where staff took it off
 *  while it was being paid (`remove_wanted_at`, set by `feesBeingPaid`), comes off now, unpaid, as `removeClassFees` would
 *  have taken it; one owed again by then (marked a no-show again) stays, and is no longer marked. A fee nobody took off is never
 *  touched. Never while another payment for the fee is out. In the transaction that ends the payment, under the gym's lock,
 *  which a mark takes too, so a mark made meanwhile is read. True when it came off. */
export async function letGoOfFee(tx: TransactionSql, gymId: string, billId: string, after: "terminal_payment" | "card_charge", now: Date): Promise<boolean> {
  const off = await tx<{ id: string }[]>`
    UPDATE gym_member_bills b SET status = 'void', updated_at = ${now}
    WHERE b.gym_id = ${gymId} AND b.id = ${billId} AND b.fee IS NOT NULL AND b.status = 'open' AND b.remove_wanted_at IS NOT NULL
      AND NOT ${stillOwedSql(tx)} AND NOT ${feeOutSql(tx)}
    RETURNING b.id`;
  if (off.length === 0) {
    await tx`
      UPDATE gym_member_bills b SET remove_wanted_at = NULL
      WHERE b.gym_id = ${gymId} AND b.id = ${billId} AND b.status = 'open' AND b.remove_wanted_at IS NOT NULL AND NOT ${feeOutSql(tx)}`;
    return false;
  }
  await insertAudit(tx, { actorUserId: null, gymId, action: "org.member_fees_removed", targetType: "gym", targetId: gymId, meta: { bills: "1", after } });
  return true;
}

/** THESE BOOKINGS NO LONGER OWE A FEE: marked came after a no-show, or their class did not
 *  run. An unpaid fee is taken off, kept and marked; one paid stays paid, for staff to void
 *  its payment if they mean to; one being paid through Square waits for Square's answer
 *  (`feesBeingPaid`). In the caller's transaction, under the gym's lock. Answers how many it
 *  took off. */
export async function removeClassFees(tx: TransactionSql, gymId: string, bookingIds: readonly string[], now: Date): Promise<number> {
  if (bookingIds.length === 0) return 0;
  const paying = await feesBeingPaid(tx, gymId, { bookings: bookingIds }, now);
  const rows = await tx<{ id: string }[]>`
    UPDATE gym_member_bills SET status = 'void', updated_at = ${now}
    WHERE gym_id = ${gymId} AND class_booking_id = ANY(${[...bookingIds]}::uuid[]) AND status = 'open'
      AND NOT (id = ANY(${paying}::uuid[]))
    RETURNING id`;
  if (rows.length > 0) {
    await insertAudit(tx, {
      actorUserId: null,
      gymId,
      action: "org.member_fees_removed",
      targetType: "gym",
      targetId: gymId,
      meta: { bills: String(rows.length) },
    });
  }
  return rows.length;
}

// ── Personal training (18h-ii) ──────────────────────────────────────────────

/** Personal training's two fees of a gym, as the database holds them. */
export async function ptFeesOf(sql: Sql | TransactionSql, gymId: string): Promise<ClassFees> {
  const [row] = await sql<{ late: number; no_show: number }[]>`
    SELECT pt_late_cancel_fee_minor AS late, pt_no_show_fee_minor AS no_show FROM gyms WHERE id = ${gymId}`;
  return row === undefined ? { lateCancelMinor: 0, noShowMinor: 0 } : { lateCancelMinor: row.late, noShowMinor: row.no_show };
}

/** What a session's fee is called on the person's page, a receipt and a download:
 *  "Personal training with Ravi", or without a name where the trainer has none or is gone. */
export function ptFeeFor(trainer: { displayName: string | null; email: string | null } | null): string {
  const name = trainer === null || trainer.displayName === null ? null : fullName({ displayName: trainer.displayName, email: trainer.email, recordName: null }).name;
  return (name === null ? "Personal training" : `Personal training with ${name}`).slice(0, 80);
}

/** THESE SESSIONS WERE JUST LATE-CANCELLED, OR MARKED NO-SHOW: each opens its fee where the
 *  rule says it costs something, as `openClassFees` does for a class. In the caller's
 *  transaction, under the gym's lock, after the session's own write. A session already
 *  holding a fee that stands, or one staff waived, opens none. Answers how many it opened. */
export async function openPtFees(tx: TransactionSql, gymId: string, appointmentIds: readonly string[], fee: BookingFeeKind, now: Date): Promise<number> {
  if (appointmentIds.length === 0) return 0;
  const rows = await tx<
    {
      id: string;
      held_membership_id: string | null;
      pack_charged: boolean;
      currency: string;
      taxes: unknown;
      trainer_name: string | null;
      trainer_email: string | null;
      day: string;
      timezone: string;
      country: string | null;
      late: number;
      no_show: number;
    }[]
  >`
    SELECT a.id, a.held_membership_id, a.pack_charged, h.currency, ${heldTaxesSql(tx)} AS taxes,
           u.display_name AS trainer_name, u.email::text AS trainer_email, a.local_date::text AS day, g.timezone, g.country,
           g.pt_late_cancel_fee_minor AS late, g.pt_no_show_fee_minor AS no_show
    FROM gym_pt_appointments a
    JOIN gyms g ON g.id = a.gym_id
    JOIN gym_held_memberships h ON h.gym_id = a.gym_id AND h.id = a.held_membership_id AND h.entry_id IS NOT NULL
    LEFT JOIN users u ON u.id = a.trainer_user_id
    WHERE a.gym_id = ${gymId} AND a.id = ANY(${[...appointmentIds]}::uuid[]) AND a.status = ${STATUS_FOR[fee]}
      AND NOT EXISTS (SELECT 1 FROM gym_member_bills x
                      WHERE x.gym_id = a.gym_id AND x.pt_appointment_id = a.id AND (x.status <> 'void' OR x.void_reason = 'waived'))`;
  const opening = rows.flatMap((row) => {
    const minor = classFeeFor({ fee, heldMembershipId: row.held_membership_id, packCharged: row.pack_charged, fees: { lateCancelMinor: row.late, noShowMinor: row.no_show } });
    if (minor === 0 || row.held_membership_id === null || !feeMoneyMatches(row)) return [];
    // The amount the gym set is what the person pays: the membership's rate is inside it.
    const tax = appliedOf(ratesOfJson(row.taxes), true);
    const bill = billOf(minor, tax);
    return [
      {
        m: row.held_membership_id,
        s: row.id,
        a: bill.amountMinor,
        ...taxColumns(bill.taxes),
        c: row.currency,
        d: dayInTz(now, row.timezone),
        day: row.day,
        n: ptFeeFor(row.trainer_name === null ? null : { displayName: row.trainer_name, email: row.trainer_email }),
      },
    ];
  });
  if (opening.length === 0) return 0;
  const opened = await tx<{ id: string }[]>`
    INSERT INTO gym_member_bills
      (gym_id, held_membership_id, period_index, fee, fee_for, pt_appointment_id, amount_minor, tax_minor, tax_pcm, taxes, tax_included,
       currency, due_on, covers_from, covers_to, created_at, updated_at)
    SELECT ${gymId}, r.m, NULL, ${fee}, r.n, r.s, r.a, r.tm, r.tb, r.tx, r.ti, r.c, r.d, r.day, r.day, ${now}, ${now}
    FROM jsonb_to_recordset(${tx.json(opening)}) AS r(m uuid, s uuid, a int, tm int, tb int, tx jsonb, ti boolean, c text, d date, day date, n text)
    ON CONFLICT (pt_appointment_id) WHERE pt_appointment_id IS NOT NULL AND status <> 'void' DO NOTHING
    RETURNING id`;
  if (opened.length > 0) {
    await insertAudit(tx, {
      actorUserId: null,
      gymId,
      action: "org.member_fees_opened",
      targetType: "gym",
      targetId: gymId,
      meta: { fee, bills: String(opened.length), of: "pt" },
    });
  }
  return opened.length;
}

/** THESE SESSIONS NO LONGER OWE A FEE: marked came after a no-show. An unpaid fee is taken
 *  off, kept and marked; one paid stays paid, for staff to void its payment if they mean to;
 *  one being paid through Square waits for Square's answer (`feesBeingPaid`). */
export async function removePtFees(tx: TransactionSql, gymId: string, appointmentIds: readonly string[], now: Date): Promise<number> {
  if (appointmentIds.length === 0) return 0;
  const paying = await feesBeingPaid(tx, gymId, { sessions: appointmentIds }, now);
  const rows = await tx<{ id: string }[]>`
    UPDATE gym_member_bills SET status = 'void', updated_at = ${now}
    WHERE gym_id = ${gymId} AND pt_appointment_id = ANY(${[...appointmentIds]}::uuid[]) AND status = 'open'
      AND NOT (id = ANY(${paying}::uuid[]))
    RETURNING id`;
  if (rows.length > 0) {
    await insertAudit(tx, {
      actorUserId: null,
      gymId,
      action: "org.member_fees_removed",
      targetType: "gym",
      targetId: gymId,
      meta: { bills: String(rows.length), of: "pt" },
    });
  }
  return rows.length;
}

/** THESE CLASSES WILL NOT RUN: every unpaid fee of a booking of theirs comes off. */
export async function removeClassFeesOf(tx: TransactionSql, gymId: string, sessionIds: readonly string[], now: Date): Promise<number> {
  if (sessionIds.length === 0) return 0;
  const rows = await tx<{ id: string }[]>`
    SELECT b.id FROM gym_class_bookings b
    WHERE b.gym_id = ${gymId} AND b.session_id = ANY(${[...sessionIds]}::uuid[])`;
  return await removeClassFees(tx, gymId, rows.map((row) => row.id), now);
}

// ── A person's page ─────────────────────────────────────────────────────────

export interface FeeRow {
  id: string;
  membershipId: string;
  fee: MemberFeeKind;
  /** A class's fee, a personal training session's, or the membership's own freeze fee (18z). */
  of: "class" | "pt" | "membership";
  forName: string;
  on: string;
  /** A freeze fee's last day of its month; null for every other. */
  to: string | null;
  amountMinor: number;
  taxes: BillTax[];
  currency: string;
  dueOn: string;
  status: MemberBillStatus;
  waived: { on: string; by: string | null } | null;
  /** Its booking still counts as the late cancel or no-show it was opened for. */
  stillOwed: boolean;
  /** Staff kept it rather than refund it (18d-iv-b-iii). */
  kept: { on: string; by: string | null } | null;
  /** A payment for it waits on the Terminal (M4). */
  terminalWaiting: boolean;
  /** The last payment for it on the Terminal that Square never answered, on the gym's day it was sent (M4); null for none. */
  terminalUnchecked: { on: string } | null;
}

export interface FeePaymentRow {
  id: string;
  billId: string;
  amountMinor: number;
  method: MemberPaymentMethod;
  paidOn: string;
  by: string | null;
  receiptNumber: number;
  /** Null for one that stands. */
  voided: Voided<PaymentVoidReason> | null;
}

/** How many settled fees (paid or waived) a membership's box shows, newest first; every
 *  unpaid one is shown however many there are. */
export const SETTLED_FEES_SHOWN = 50;

/** The fees of the memberships named that a person's page shows, newest first: every
 *  unpaid one and the newest settled ones (`SETTLED_FEES_SHOWN`), with their payments,
 *  standing and voided. One taken off by itself is shown only where it ever had a payment. */
export async function feesFor(sql: Sql | TransactionSql, gymId: string, membershipIds: readonly string[]): Promise<{ fees: FeeRow[]; payments: FeePaymentRow[] }> {
  if (membershipIds.length === 0) return { fees: [], payments: [] };
  const ids = [...membershipIds];
  const fees = await sql<
    {
      id: string;
      held_membership_id: string;
      fee: string;
      fee_for: string;
      covers_from: string;
      covers_to: string | null;
      amount_minor: number;
      tax_minor: number;
      tax_pcm: number;
      taxes: unknown;
      tax_included: boolean | null;
      currency: string;
      due_on: string;
      status: string;
      void_reason: string | null;
      voided_on: string | null;
      voided_by_name: string | null;
      still_owed: boolean;
      of_pt: boolean;
      kept_on: string | null;
      kept_by: string | null;
      terminal_waiting: boolean;
      terminal_unchecked_on: string | null;
    }[]
  >`
    SELECT x.id, x.held_membership_id, x.fee, x.fee_for, x.of_pt, x.covers_from, x.covers_to, x.amount_minor, x.tax_minor, x.tax_pcm,
           x.taxes, x.tax_included, x.currency, x.due_on, x.status, x.void_reason, x.voided_on, v.display_name AS voided_by_name, x.still_owed,
           (x.fee_kept_at AT TIME ZONE g.timezone)::date::text AS kept_on, k.display_name AS kept_by,
           EXISTS (SELECT 1 FROM gym_terminal_payments t
                   WHERE t.gym_id = x.gym_id AND t.held_membership_id = x.held_membership_id AND t.state = 'waiting' AND t.fee_bill_id = x.id) AS terminal_waiting,
           (SELECT (t.started_at AT TIME ZONE g.timezone)::date::text FROM gym_terminal_payments t
            WHERE t.gym_id = x.gym_id AND t.held_membership_id = x.held_membership_id AND t.fee_bill_id = x.id AND t.outcome = 'gone'
            ORDER BY t.started_at DESC LIMIT 1) AS terminal_unchecked_on
    FROM (
      SELECT b.id, b.held_membership_id, b.fee, b.fee_for, b.covers_from::text AS covers_from,
             CASE WHEN b.fee = 'freeze' THEN b.covers_to::text END AS covers_to, b.amount_minor, b.tax_minor, b.tax_pcm,
             b.taxes, b.tax_included, b.currency, b.due_on::text AS due_on, b.status, b.void_reason, b.voided_on::text AS voided_on,
             b.voided_by, b.created_at, b.gym_id, b.fee_kept_at, b.fee_kept_by, ${stillOwedSql(sql)} AS still_owed, b.pt_appointment_id IS NOT NULL AS of_pt,
             row_number() OVER (PARTITION BY b.held_membership_id, b.status = 'open' ORDER BY b.created_at DESC, b.id) AS n
      FROM gym_member_bills b
      WHERE b.gym_id = ${gymId} AND b.held_membership_id = ANY(${ids}::uuid[]) AND b.fee IS NOT NULL
        AND (b.status <> 'void' OR b.void_reason = 'waived'
             OR EXISTS (SELECT 1 FROM gym_member_payments q WHERE q.gym_id = b.gym_id AND q.bill_id = b.id))
    ) x
    JOIN gyms g ON g.id = x.gym_id
    LEFT JOIN users v ON v.id = x.voided_by
    LEFT JOIN users k ON k.id = x.fee_kept_by
    WHERE x.status = 'open' OR x.n <= ${SETTLED_FEES_SHOWN}
    ORDER BY x.created_at DESC, x.id`;
  const billIds = fees.map((r) => r.id);
  type RawFeePayment = {
    id: string;
    bill_id: string;
    amount_minor: number;
    method: string;
    paid_on: string;
    by: string | null;
    receipt_number: number;
    undone: boolean;
    void_reason: string | null;
    voided_on: string | null;
    voided_by: string | null;
  };
  const payments =
    billIds.length === 0
      ? []
      : await sql<RawFeePayment[]>`
        SELECT p.id, p.bill_id, p.amount_minor, p.method, p.paid_on::text AS paid_on, u.display_name AS by, p.receipt_number,
               p.undone_at IS NOT NULL AS undone, p.void_reason, (p.undone_at AT TIME ZONE g.timezone)::date::text AS voided_on,
               v.display_name AS voided_by
        FROM gym_member_payments p
        JOIN gyms g ON g.id = p.gym_id
        LEFT JOIN users u ON u.id = p.recorded_by
        LEFT JOIN users v ON v.id = p.undone_by
        WHERE p.gym_id = ${gymId} AND p.bill_id = ANY(${billIds}::uuid[])
        ORDER BY p.seq`;
  return {
    fees: fees.map((r) => ({
      id: r.id,
      membershipId: r.held_membership_id,
      // Text under a CHECK: parsed, so a kind this build does not know fails here.
      fee: memberFeeKindSchema.parse(r.fee),
      of: membershipFee(r.fee) ? "membership" : r.of_pt ? "pt" : "class",
      forName: r.fee_for,
      on: r.covers_from,
      to: r.covers_to,
      amountMinor: r.amount_minor,
      taxes: keptTaxes(r),
      currency: r.currency,
      dueOn: r.due_on,
      status: memberBillStatusSchema.parse(r.status),
      waived: r.void_reason === "waived" && r.voided_on !== null ? { on: r.voided_on, by: r.voided_by_name } : null,
      stillOwed: r.still_owed,
      kept: r.kept_on === null ? null : { on: r.kept_on, by: r.kept_by },
      terminalWaiting: r.terminal_waiting,
      terminalUnchecked: r.terminal_unchecked_on === null ? null : { on: r.terminal_unchecked_on },
    })),
    payments: payments.map((r) => ({
      id: r.id,
      billId: r.bill_id,
      amountMinor: r.amount_minor,
      method: memberPaymentMethodSchema.parse(r.method),
      paidOn: r.paid_on,
      by: r.by,
      receiptNumber: r.receipt_number,
      voided:
        r.undone && r.voided_on !== null
          ? { reason: r.void_reason === null ? null : paymentVoidReasonSchema.parse(r.void_reason), on: r.voided_on, by: r.voided_by }
          : null,
    })),
  };
}

// ── Staff settle a fee ──────────────────────────────────────────────────────

export type FeeWriteOutcome =
  | { kind: "ok" }
  | { kind: "entry_not_found" }
  | { kind: "fee_not_found" }
  | { kind: "payment_not_found" }
  | { kind: "request_reused" }
  /** A past member's payment is voided only once they are back on the list, as a period's is. */
  | { kind: "past_member" }
  /** The fee is paid, waived or taken off, or is not the amount the screen showed. */
  | { kind: "fee_changed" }
  /** A payment for the membership waits on the Terminal (18d-vi-b-i). */
  | { kind: "terminal_waiting" }
  /** The card on file is being charged for the membership (18d-iii-i). */
  | { kind: "card_charging" }
  /** A member has Square's own payment page open for this membership (18k-ii-a). */
  | { kind: "app_paying" }
  /** Paid in the app (18k-ii-a): refunded in Square, never voided here. */
  | { kind: "app_payment" }
  /** Paid on the Terminal: refunded in Square, never voided here. */
  | { kind: "terminal_payment" }
  /** Charged to the card on file (18d-iii-i): refunded in Square, never voided here. */
  | { kind: "card_payment" };

/** One fee of one membership of one record, held to the commit; null where it is not theirs. */
async function lockedFee(
  tx: TransactionSql,
  input: { gymId: string; entryId: string; membershipId: string; billId: string },
): Promise<{ id: string; status: MemberBillStatus; amount_minor: number; currency: string; fee: string } | null> {
  const [row] = await tx<{ id: string; status: string; amount_minor: number; currency: string; fee: string }[]>`
    SELECT b.id, b.status, b.amount_minor, b.currency, b.fee
    FROM gym_member_bills b
    JOIN gym_held_memberships h ON h.gym_id = b.gym_id AND h.id = b.held_membership_id
    WHERE b.gym_id = ${input.gymId} AND b.id = ${input.billId} AND b.held_membership_id = ${input.membershipId}
      AND h.entry_id = ${input.entryId} AND b.fee IS NOT NULL
    FOR UPDATE OF b`;
  return row === undefined ? null : { ...row, status: memberBillStatusSchema.parse(row.status) };
}

export interface FeePaymentInput {
  gymId: string;
  entryId: string;
  membershipId: string;
  billId: string;
  requestKey: string;
  amountMinor: number;
  method: MemberPaymentMethod;
  /** The payment company's own id (the Terminal's, 18d-vi-b-i): the same one twice is one row. */
  provider?: { name: string; paymentId: string };
  today: string;
  actorUserId: string | null;
  now: Date;
}

/** Staff record that a fee was paid, all of it, with a receipt. The same request twice is
 *  one payment. */
export async function recordFeePayment(sql: Sql, input: FeePaymentInput & { method: MemberPaymentByHand; actorUserId: string }): Promise<FeeWriteOutcome> {
  return await sql.begin(async (tx): Promise<FeeWriteOutcome> => {
    const done = await recordFeePaymentIn(tx, input);
    return done.kind === "recorded" ? { kind: "ok" } : done;
  });
}

/** `recordFeePayment` inside a transaction of the caller's: the Terminal's payment (18d-vi-b-i) is
 *  recorded in the same one that marks it paid. Refuses before writing anything. */
export async function recordFeePaymentIn(tx: TransactionSql, input: FeePaymentInput): Promise<FeeWriteOutcome | { kind: "recorded"; paymentId: string }> {
  if ((await lockedEntry(tx, input.gymId, input.entryId)) === null) return { kind: "entry_not_found" };
  const [byKey] = await tx<{ id: string; bill_id: string; amount_minor: number; method: string; undone: boolean }[]>`
    SELECT id, bill_id, amount_minor, method, undone_at IS NOT NULL AS undone
    FROM gym_member_payments WHERE gym_id = ${input.gymId} AND request_key = ${input.requestKey}`;
  if (byKey !== undefined) {
    const same = byKey.bill_id === input.billId && byKey.amount_minor === input.amountMinor && byKey.method === input.method && !byKey.undone;
    return same ? { kind: "recorded", paymentId: byKey.id } : { kind: "request_reused" };
  }
  if (input.provider !== undefined) {
    const [byCompany] = await tx<{ id: string }[]>`
      SELECT id FROM gym_member_payments
      WHERE gym_id = ${input.gymId} AND provider = ${input.provider.name} AND provider_payment_id = ${input.provider.paymentId} AND undone_at IS NULL`;
    if (byCompany !== undefined) return { kind: "recorded", paymentId: byCompany.id };
  }
  const fee = await lockedFee(tx, input);
  if (fee === null) return { kind: "fee_not_found" };
  // Recorded by hand while the Terminal waits: both would be taken.
  if (!paidThroughSquare(input.method)) {
    const out = await squareMoneyOut(tx, input.gymId, input.membershipId);
    if (out !== null) return out;
  }
  if (fee.status !== "open" || fee.amount_minor !== input.amountMinor) return { kind: "fee_changed" };
  const recorded = await insertPayment(
    tx,
    {
      gymId: input.gymId,
      billId: fee.id,
      amountMinor: fee.amount_minor,
      currency: fee.currency,
      method: input.method,
      requestKey: input.requestKey,
      paidOn: input.today,
      recordedBy: input.actorUserId,
      provider: input.provider ?? null,
    },
    input.now,
  );
  if (recorded === null) throw new Error("a fee's payment was not recorded under the gym's lock");
  const paymentId = recorded.id;
  await tx`UPDATE gym_member_bills SET status = 'paid', updated_at = ${input.now} WHERE gym_id = ${input.gymId} AND id = ${fee.id}`;
  await insertAudit(tx, {
    actorUserId: input.actorUserId,
    gymId: input.gymId,
    action: "org.member_fee_paid",
    targetType: "gym_member_payment",
    targetId: paymentId,
    meta: {
      entryId: input.entryId,
      membershipId: input.membershipId,
      billId: fee.id,
      fee: fee.fee,
      amountMinor: String(fee.amount_minor),
      currency: fee.currency,
      method: input.method,
      ...(recorded.paidByEntryId === null ? {} : { paidByEntryId: recorded.paidByEntryId }),
    },
  });
  return { kind: "recorded", paymentId };
}

/** Staff waive an unpaid fee: the person no longer owes it. Kept, marked with who and when.
 *  Pressed twice, waived once. */
export async function waiveFee(
  sql: Sql,
  input: { gymId: string; entryId: string; membershipId: string; billId: string; today: string; actorUserId: string; now: Date },
): Promise<FeeWriteOutcome> {
  return await sql.begin(async (tx): Promise<FeeWriteOutcome> => {
    if ((await lockedEntry(tx, input.gymId, input.entryId)) === null) return { kind: "entry_not_found" };
    const fee = await lockedFee(tx, input);
    if (fee === null) return { kind: "fee_not_found" };
    const [waived] = await tx<{ waived: boolean }[]>`
      SELECT void_reason = 'waived' AS waived FROM gym_member_bills WHERE gym_id = ${input.gymId} AND id = ${fee.id}`;
    if (waived?.waived === true) return { kind: "ok" };
    if (fee.status !== "open") return { kind: "fee_changed" };
    // Waived while the person may be paying it on the Terminal.
    const out = await squareMoneyOut(tx, input.gymId, input.membershipId);
    if (out !== null) return out;
    await tx`
      UPDATE gym_member_bills
      SET status = 'void', void_reason = 'waived', voided_on = ${input.today}::date, voided_by = ${input.actorUserId}, updated_at = ${input.now}
      WHERE gym_id = ${input.gymId} AND id = ${fee.id} AND status = 'open'`;
    await insertAudit(tx, {
      actorUserId: input.actorUserId,
      gymId: input.gymId,
      action: "org.member_fee_waived",
      targetType: "gym_member_bill",
      targetId: fee.id,
      meta: { entryId: input.entryId, membershipId: input.membershipId, fee: fee.fee, amountMinor: String(fee.amount_minor), currency: fee.currency },
    });
    return { kind: "ok" };
  });
}

/** Staff void the payment of a fee, recorded by mistake: the fee is owed again, where its
 *  booking or session is still the late cancel or no-show it was for; where staff have since
 *  marked them came or the class did not run, it is taken off instead, so nobody who came owes it. The
 *  row is kept, marked with who, when and why. Pressed twice, voided once. */
export async function voidFeePayment(
  sql: Sql,
  input: { gymId: string; entryId: string; membershipId: string; billId: string; paymentId: string; reason: PaymentVoidReason; actorUserId: string; now: Date },
): Promise<FeeWriteOutcome> {
  return await sql.begin(async (tx): Promise<FeeWriteOutcome> => {
    const entry = await lockedEntry(tx, input.gymId, input.entryId);
    if (entry === null) return { kind: "entry_not_found" };
    const fee = await lockedFee(tx, input);
    if (fee === null) return { kind: "fee_not_found" };
    const [payment] = await tx<{ undone: boolean; amount_minor: number; method: string }[]>`
      SELECT undone_at IS NOT NULL AS undone, amount_minor, method FROM gym_member_payments
      WHERE gym_id = ${input.gymId} AND id = ${input.paymentId} AND bill_id = ${fee.id}`;
    if (payment === undefined) return { kind: "payment_not_found" };
    if (payment.undone) return { kind: "ok" };
    if (payment.method === "terminal") return { kind: "terminal_payment" };
    if (payment.method === "company") return { kind: "card_payment" };
    if (payment.method === "app" || payment.method === "online" || payment.method === "cash_app") return { kind: "app_payment" };
    if (entry.past) return { kind: "past_member" };
    const out = await squareMoneyOut(tx, input.gymId, input.membershipId);
    if (out !== null) return out;
    await tx`
      UPDATE gym_member_payments SET undone_at = ${input.now}, undone_by = ${input.actorUserId}, void_reason = ${input.reason}
      WHERE gym_id = ${input.gymId} AND id = ${input.paymentId} AND undone_at IS NULL`;
    await tx`
      UPDATE gym_member_bills b SET status = CASE WHEN ${stillOwedSql(tx)} THEN 'open' ELSE 'void' END, updated_at = ${input.now}
      WHERE b.gym_id = ${input.gymId} AND b.id = ${fee.id} AND b.status = 'paid'`;
    await insertAudit(tx, {
      actorUserId: input.actorUserId,
      gymId: input.gymId,
      action: "org.member_fee_payment_voided",
      targetType: "gym_member_payment",
      targetId: input.paymentId,
      meta: { entryId: input.entryId, membershipId: input.membershipId, billId: fee.id, fee: fee.fee, amountMinor: String(payment.amount_minor), currency: fee.currency, reason: input.reason },
    });
    return { kind: "ok" };
  });
}
