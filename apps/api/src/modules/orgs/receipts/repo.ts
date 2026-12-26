// RECEIPTS (spec Part 3 §14.3; ROADMAP 18g-i): the gym's own numbers, and one receipt read
// from the row it is for. Every read carries the gym in its WHERE.
import type { PendingQuery, Sql, TransactionSql } from "postgres";
import {
  billAmounts,
  saleRefundMethodSchema,
  memberRefundMethodSchema,
  membershipKindSchema,
  membershipTermUnitSchema,
  salePaymentMethodSchema,
  memberPaymentMethodSchema,
  ownNumberOf,
  paperSeriesFor,
  paperSeriesSchema,
  partMinor,
  partPeriod,
  receiptAmounts,
  receiptBalance,
  saleTaxSchema,
  taxDetailsSchema,
  taxesInPart,
  type PaperSeries,
  type ReceiptRow,
} from "@app/shared";
import { z } from "zod";
import { billItemSql } from "../memberships/billsSql.js";
import { appliedOf, keptTaxes } from "../memberships/taxesSql.js";

/** The gym's next receipt number, as the CTE `n` (`number`) of the statement that writes
 *  the payment, refund or sale it is for: the count and the row move together or not at
 *  all, and the gym's row lock takes two at one instant one after the other. THE ONE DOOR:
 *  the database keeps a number once in each of the four tables, not across them, so every
 *  writer of a payment, a refund or a sale takes its number here. `tax_details_id` is the
 *  gym's registered name and tax numbers at that moment (30a-i), read under the same lock:
 *  the writer keeps it on its row, and the receipt shows those and no later ones. */
export function nextReceipt(tx: TransactionSql, gymId: string): PendingQuery<{ number: number; tax_details_id: string | null }[]> {
  return tx<{ number: number; tax_details_id: string | null }[]>`UPDATE gyms SET receipts_issued = receipts_issued + 1 WHERE id = ${gymId} RETURNING receipts_issued AS number, tax_details_id`;
}

/** A record with no name typed is still somebody: the receipt says so. */
const NO_NAME = "No name on their record";
const personName = (name: string | null): string => (name === null || name.trim() === "" ? NO_NAME : name);

export type { ReceiptRow };

/** A row that has just taken its receipt number, by the table it is in. A sale is every line under its number. */
export type NumberedRow =
  | { table: "gym_member_payments" | "gym_member_refunds" | "gym_sale_refunds"; id: string }
  | { table: "gym_sales"; receiptNumber: number };

/** THE PAPER'S OWN NUMBER, where the business's country asks for a run with none skipped (30a-ii): India's tax invoices,
 *  bills of supply and credit notes, Spain's receipts and refunds. Called in the transaction that has just written the
 *  row with `nextReceipt`, so the business's row lock is held: two at one instant take two numbers one after the other,
 *  the business's country, pick and numbers are the ones the row itself kept, and a transaction rolled back gives its
 *  number back. Never called for a request that wrote no row, so a press sent twice takes one number. THE ONE DOOR to
 *  `gym_paper_counts`. `taken`: a payment or a sale, and whether it charged tax; `back`: a refund, of the row named. */
export async function numberPaper(
  tx: TransactionSql,
  gymId: string,
  row: NumberedRow,
  paper: { what: "taken"; chargesTax: boolean } | { what: "back"; of: { table: "gym_member_payments" | "gym_sales"; id: string } },
): Promise<void> {
  const [g] = await tx<{ country: string | null; gst_registration: string | null; numbers: unknown }[]>`
    SELECT g.country, d.gst_registration, d.numbers
    FROM gyms g LEFT JOIN gym_tax_details d ON d.gym_id = g.id AND d.id = g.tax_details_id
    WHERE g.id = ${gymId}`;
  if (g === undefined) throw new Error("a paper for a business that is not there");
  const details = taxDetailsSchema.parse({ registeredName: null, numbers: g.numbers ?? [], gstRegistration: g.gst_registration });
  const business = { country: g.country, registration: details.gstRegistration, hasOwnNumber: ownNumberOf(details.numbers, g.country) !== null };
  let series: PaperSeries | null;
  if (paper.what === "taken") {
    series = paperSeriesFor(business, paper);
  } else {
    const [of] =
      paper.of.table === "gym_sales"
        ? await tx<{ paper_series: string | null }[]>`SELECT paper_series FROM gym_sales WHERE gym_id = ${gymId} AND id = ${paper.of.id}`
        : await tx<{ paper_series: string | null }[]>`SELECT paper_series FROM gym_member_payments WHERE gym_id = ${gymId} AND id = ${paper.of.id}`;
    series = paperSeriesFor(business, { what: "back", of: paperSeriesSchema.nullable().parse(of?.paper_series ?? null) });
  }
  if (series === null) return;
  const [count] = await tx<{ issued: number }[]>`
    INSERT INTO gym_paper_counts (gym_id, series, issued) VALUES (${gymId}, ${series}, 1)
    ON CONFLICT (gym_id, series) DO UPDATE SET issued = gym_paper_counts.issued + 1
    RETURNING issued`;
  if (count === undefined) throw new Error("a paper's number returned no row");
  const written =
    row.table === "gym_sales"
      ? await tx`UPDATE gym_sales SET paper_series = ${series}, paper_number = ${count.issued} WHERE gym_id = ${gymId} AND receipt_number = ${row.receiptNumber} AND paper_series IS NULL`
      : row.table === "gym_member_payments"
        ? await tx`UPDATE gym_member_payments SET paper_series = ${series}, paper_number = ${count.issued} WHERE gym_id = ${gymId} AND id = ${row.id} AND paper_series IS NULL`
        : row.table === "gym_member_refunds"
          ? await tx`UPDATE gym_member_refunds SET paper_series = ${series}, paper_number = ${count.issued} WHERE gym_id = ${gymId} AND id = ${row.id} AND paper_series IS NULL`
          : await tx`UPDATE gym_sale_refunds SET paper_series = ${series}, paper_number = ${count.issued} WHERE gym_id = ${gymId} AND id = ${row.id} AND paper_series IS NULL`;
  if (written.count === 0) throw new Error("a paper's number was given to no row");
}

/** A row's run and its number in it, as its columns keep them. */
const runOf = (r: { paper_series: string | null; paper_number: number | null }) => ({ series: paperSeriesSchema.nullable().parse(r.paper_series), paperNumber: r.paper_number });

/** A sale line's taxes (18b-v-a), each as it was sold: parsed, as a column of kept JSON. */
const saleTaxesOf = (r: { taxes: unknown; tax_included: boolean }) =>
  z.array(saleTaxSchema).parse(r.taxes).map((t) => ({ ...t, included: r.tax_included }));

const coversOf = (r: { covers_from: string | null; covers_to: string | null }) =>
  r.covers_from === null || r.covers_to === null ? null : { from: r.covers_from, to: r.covers_to };

/** A sale (18q): every line of it under its one number. */
async function saleReceipt(sql: Sql, gymId: string, number: number): Promise<ReceiptRow | null> {
  const rows = await sql<
    {
      id: string;
      item_name: string;
      quantity: number;
      unit_price_minor: number;
      total_minor: number;
      taxes: unknown;
      tax_included: boolean;
      discount_name: string | null;
      discount_minor: number;
      currency: string;
      method: string;
      sold_on: string;
      entry_id: string | null;
      full_name: string | null;
      for_member: boolean;
      cancelled: boolean;
      paper_series: string | null;
      paper_number: number | null;
    }[]
  >`
    SELECT s.paper_series, s.paper_number, s.id, s.for_member, s.item_name, s.quantity, s.unit_price_minor, s.total_minor, s.taxes, s.tax_included,
           s.discount_name, s.discount_minor, s.currency, s.method, s.sold_on::text AS sold_on,
           s.entry_id, e.full_name, s.undone_at IS NOT NULL AS cancelled
    FROM gym_sales s
    LEFT JOIN gym_member_list_entries e ON e.gym_id = s.gym_id AND e.id = s.entry_id
    WHERE s.gym_id = ${gymId} AND s.receipt_number = ${number}
    ORDER BY s.line_no`;
  const r = rows[0];
  if (r === undefined) return null;
  const refunds = await sql<{ receipt_number: number; refunded_on: string; amount_minor: number; item_name: string; paper_series: string | null; paper_number: number | null }[]>`
    SELECT f.receipt_number, f.refunded_on::text AS refunded_on, f.amount_minor, s.item_name, f.paper_series, f.paper_number
    FROM gym_sale_refunds f
    JOIN gym_sales s ON s.gym_id = f.gym_id AND s.id = f.sale_id
    WHERE f.gym_id = ${gymId} AND f.sale_id = ANY(${rows.map((line) => line.id)}::uuid[]) AND f.undone_at IS NULL
    ORDER BY f.receipt_number`;
  return {
    kind: "sale",
    number,
    ...runOf(r),
    on: r.sold_on,
    person: r.entry_id === null ? null : personName(r.full_name),
    // Sold to somebody whose record was deleted for good since: theirs, and nobody named.
    personDeleted: r.entry_id === null && r.for_member,
    paidBy: null,
    paidByDeleted: false,
    currency: r.currency,
    cancelled: r.cancelled,
    lines: rows.map((line) => ({
      name: line.item_name,
      quantity: line.quantity,
      unitPriceMinor: line.unit_price_minor,
      amounts: receiptAmounts({
        totalMinor: line.total_minor,
        listedMinor: line.unit_price_minor * line.quantity,
        taxes: saleTaxesOf(line),
        discount: line.discount_name === null ? null : { name: line.discount_name, minor: line.discount_minor },
      }),
    })),
    totalMinor: rows.reduce((n, line) => n + line.total_minor, 0),
    // Text under a CHECK: parsed, so a method this build does not know fails here.
    method: salePaymentMethodSchema.parse(r.method),
    refunds: refunds.map((f) => ({ number: f.receipt_number, on: f.refunded_on, amountMinor: f.amount_minor, item: rows.length > 1 ? f.item_name : null, ...runOf(f) })),
  };
}

/** A refund of a sale at the desk (18p): what went back, for which sale's receipt. */
async function saleRefundReceipt(sql: Sql, gymId: string, number: number): Promise<ReceiptRow | null> {
  const [r] = await sql<
    {
      amount_minor: number;
      currency: string;
      method: string;
      refunded_on: string;
      cancelled: boolean;
      entry_id: string | null;
      full_name: string | null;
      for_member: boolean;
      item_name: string;
      for_receipt: number;
      paper_series: string | null;
      paper_number: number | null;
      for_series: string | null;
      for_number: number | null;
      for_on: string;
      total_minor: number;
      taxes: unknown;
      tax_included: boolean;
      back_before: number;
    }[]
  >`
    SELECT (SELECT COALESCE(sum(q.amount_minor), 0) FROM gym_sale_refunds q
            WHERE q.gym_id = f.gym_id AND q.sale_id = f.sale_id AND q.receipt_number < f.receipt_number
              AND (q.undone_at IS NULL OR q.undone_at > f.created_at))::int AS back_before,
           f.paper_series, f.paper_number, s.paper_series AS for_series, s.paper_number AS for_number, s.sold_on::text AS for_on,
           s.total_minor, s.taxes, s.tax_included, f.amount_minor, f.currency, f.method, f.refunded_on::text AS refunded_on,
           (f.undone_at IS NOT NULL OR s.undone_at IS NOT NULL) AS cancelled,
           s.entry_id, e.full_name, s.for_member, s.item_name, s.receipt_number AS for_receipt
    FROM gym_sale_refunds f
    JOIN gym_sales s ON s.gym_id = f.gym_id AND s.id = f.sale_id
    LEFT JOIN gym_member_list_entries e ON e.gym_id = s.gym_id AND e.id = s.entry_id
    WHERE f.gym_id = ${gymId} AND f.receipt_number = ${number}`;
  if (r === undefined) return null;
  return {
    kind: "refund",
    number,
    on: r.refunded_on,
    person: r.entry_id === null ? null : personName(r.full_name),
    personDeleted: r.entry_id === null && r.for_member,
    paidBy: null,
    paidByDeleted: false,
    currency: r.currency,
    cancelled: r.cancelled,
    ...runOf(r),
    forReceipt: r.for_receipt,
    forOn: r.for_on,
    forSeries: paperSeriesSchema.nullable().parse(r.for_series),
    forPaperNumber: r.for_number,
    // The tax in what went back, of the product it was given back for: after the refunds of it that stood when this
    // one was given. One voided before then gave nothing back; one voided later still counts, so no paper changes.
    taxes: taxesInPart(saleTaxesOf(r), r.total_minor, r.amount_minor, r.back_before),
    item: { name: r.item_name, covers: null },
    refundedMinor: r.amount_minor,
    method: saleRefundMethodSchema.parse(r.method),
  };
}

/** A membership bill's amounts as its receipt prints them. A membership sold with a discount
 *  (18b-ii-b) prints its full price and the discount on each bill the discount came off: with
 *  "every" its kept price is already after it, so the full price is that and the discount;
 *  with "first" its kept price is the full one, and the bill that came to the price less the
 *  discount, at the bill's own tax, is the one it came off. A bill opened at the full price
 *  prints no discount. A part month's bill (18y) prints the price and the discount for its days,
 *  as the Add box showed them (round one, Low-2). */
function billReceiptAmounts(r: {
  bill_minor: number;
  joining_fee: number;
  taxes: unknown;
  tax_included: boolean | null;
  held_price: number;
  discount_name: string | null;
  discount_minor: number;
  discount_payments: string | null;
}, part: { days: number; fullDays: number } | null) {
  // Each tax the bill was opened with (18b-iii; 18b-v-b), in the order charged.
  const taxes = keptTaxes(r);
  const plain = receiptAmounts({ totalMinor: r.bill_minor, taxes, discount: null });
  if (r.discount_name === null || r.discount_minor <= 0 || r.discount_payments === null) return plain;
  const share = (minor: number): number => (part === null ? minor : partMinor(minor, part));
  // The full price and the price after the discount, for the bill's days.
  const full = share(r.discount_payments === "every" ? r.held_price + r.discount_minor : r.held_price);
  const off = full - share(r.discount_payments === "every" ? r.held_price : r.held_price - r.discount_minor);
  // A joining fee (18t) is listed with the membership's price, and no discount comes off it.
  const listed = full + r.joining_fee;
  const came = billAmounts(listed - off, r.tax_included === null ? null : appliedOf(taxes, r.tax_included));
  if (off <= 0 || !came.ok || came.totalMinor !== r.bill_minor) return plain;
  return receiptAmounts({ totalMinor: r.bill_minor, listedMinor: listed, taxes, discount: { name: r.discount_name, minor: off } });
}

/** The part month's days of the membership a part bill is for (18y), by the one rule. */
function partOfRow(r: { kind: string; term_count: number | null; term_unit: string | null; starts_on: string; full_from: string | null }) {
  const kind = membershipKindSchema.parse(r.kind);
  const termUnit = r.term_unit === null ? null : membershipTermUnitSchema.parse(r.term_unit);
  return partPeriod({ kind, termCount: r.term_count, termUnit, packDays: null, startsOn: r.starts_on, fullFrom: r.full_from });
}

async function paymentReceipt(sql: Sql, gymId: string, number: number): Promise<ReceiptRow | null> {
  const [r] = await sql<
    {
      id: string;
      amount_minor: number;
      currency: string;
      method: string;
      paid_on: string;
      cancelled: boolean;
      full_name: string | null;
      person_deleted: boolean;
      paid_by_name: string | null;
      paid_by_deleted: boolean;
      type_name: string;
      bill_minor: number;
      joining_fee: number;
      change_credit: number;
      change_from: string | null;
      covers_from: string | null;
      covers_to: string | null;
      part: boolean;
      kind: string;
      term_count: number | null;
      term_unit: string | null;
      starts_on: string;
      full_from: string | null;
      taxes: unknown;
      tax_included: boolean | null;
      paid_before: number;
      held_price: number;
      discount_name: string | null;
      discount_minor: number;
      discount_payments: string | null;
      paper_series: string | null;
      paper_number: number | null;
    }[]
  >`
    SELECT p.paper_series, p.paper_number, CASE WHEN rz.from_period IS NOT NULL AND b.fee IS NULL AND b.period_index >= rz.from_period THEN rz.price_minor ELSE h.price_minor END AS held_price, CASE WHEN b.fee IS NULL THEN h.discount_name END AS discount_name, h.discount_minor, h.discount_payments, p.id, p.amount_minor, p.currency, p.method, p.paid_on::text AS paid_on, p.undone_at IS NOT NULL AS cancelled,
           e.full_name, (h.entry_id IS NULL) AS person_deleted, p.paid_by_name, p.paid_by_deleted, ${billItemSql(sql)} AS type_name,
           b.amount_minor AS bill_minor, b.joining_fee_minor AS joining_fee, b.change_credit_minor AS change_credit,
           (SELECT ot.name FROM gym_held_memberships o JOIN gym_membership_types ot ON ot.gym_id = o.gym_id AND ot.id = o.membership_type_id
            WHERE o.gym_id = h.gym_id AND o.id = h.replaces_id) AS change_from,
           b.covers_from::text AS covers_from, b.covers_to::text AS covers_to, COALESCE(b.period_index = 0 AND h.full_from IS NOT NULL, false) AS part,
           h.kind, h.term_count, h.term_unit, h.starts_on::text AS starts_on, h.full_from::text AS full_from,
           b.taxes, b.tax_included,
           COALESCE((SELECT sum(q.amount_minor) FROM gym_member_payments q
                     WHERE q.gym_id = p.gym_id AND q.bill_id = p.bill_id AND q.undone_at IS NULL AND q.seq < p.seq), 0)::int AS paid_before
    FROM gym_member_payments p
    JOIN gym_member_bills b ON b.gym_id = p.gym_id AND b.id = p.bill_id
    JOIN gym_held_memberships h ON h.gym_id = b.gym_id AND h.id = b.held_membership_id
    JOIN gym_membership_types t ON t.gym_id = h.gym_id AND t.id = h.membership_type_id
    -- A bill at a raised price (18w) prints its discount from that price.
    LEFT JOIN gym_price_raises rz ON rz.gym_id = h.gym_id AND rz.held_membership_id = h.id
    LEFT JOIN gym_member_list_entries e ON e.gym_id = h.gym_id AND e.id = h.entry_id
    WHERE p.gym_id = ${gymId} AND p.receipt_number = ${number}`;
  if (r === undefined) return null;
  const refunds = await sql<{ receipt_number: number; refunded_on: string; amount_minor: number; paper_series: string | null; paper_number: number | null }[]>`
    SELECT receipt_number, refunded_on::text AS refunded_on, amount_minor, paper_series, paper_number
    FROM gym_member_refunds
    WHERE gym_id = ${gymId} AND payment_id = ${r.id} AND undone_at IS NULL
    ORDER BY created_at, id`;
  return {
    kind: "payment",
    number,
    ...runOf(r),
    on: r.paid_on,
    person: r.person_deleted ? null : personName(r.full_name),
    personDeleted: r.person_deleted,
    paidBy: r.paid_by_name,
    paidByDeleted: r.paid_by_deleted,
    currency: r.currency,
    cancelled: r.cancelled,
    item: { name: r.type_name, covers: coversOf(r), part: r.part },
    amounts: billReceiptAmounts(r, r.part ? partOfRow(r) : null),
    joiningFeeMinor: r.joining_fee,
    // A change of membership (18x): the days already paid for under the one before.
    changeCredit: r.change_credit > 0 ? { minor: r.change_credit, fromName: r.change_from ?? "their earlier membership" } : null,
    paidMinor: r.amount_minor,
    method: memberPaymentMethodSchema.parse(r.method),
    balance: receiptBalance(r.bill_minor, r.paid_before, r.amount_minor),
    refunds: refunds.map((f) => ({ number: f.receipt_number, on: f.refunded_on, amountMinor: f.amount_minor, ...runOf(f) })),
  };
}

async function refundReceipt(sql: Sql, gymId: string, number: number): Promise<ReceiptRow | null> {
  const [r] = await sql<
    {
      amount_minor: number;
      currency: string;
      method: string;
      refunded_on: string;
      cancelled: boolean;
      full_name: string | null;
      person_deleted: boolean;
      paid_by_name: string | null;
      paid_by_deleted: boolean;
      type_name: string;
      covers_from: string | null;
      covers_to: string | null;
      for_receipt: number;
      paper_series: string | null;
      paper_number: number | null;
      for_series: string | null;
      for_number: number | null;
      for_on: string;
      bill_minor: number;
      taxes: unknown;
      tax_included: boolean | null;
      back_before: number;
    }[]
  >`
    SELECT (SELECT COALESCE(sum(q.amount_minor), 0) FROM gym_member_refunds q
            JOIN gym_member_payments qp ON qp.gym_id = q.gym_id AND qp.id = q.payment_id
            WHERE q.gym_id = r.gym_id AND qp.bill_id = p.bill_id AND q.receipt_number < r.receipt_number
              AND (q.undone_at IS NULL OR q.undone_at > r.created_at))::int AS back_before,
           r.paper_series, r.paper_number, p.paper_series AS for_series, p.paper_number AS for_number, p.paid_on::text AS for_on,
           b.amount_minor AS bill_minor, b.taxes, b.tax_included, r.amount_minor, r.currency, r.method, r.refunded_on::text AS refunded_on,
           (r.undone_at IS NOT NULL OR p.undone_at IS NOT NULL) AS cancelled,
           e.full_name, (h.entry_id IS NULL) AS person_deleted, p.paid_by_name, p.paid_by_deleted, ${billItemSql(sql)} AS type_name,
           b.covers_from::text AS covers_from, b.covers_to::text AS covers_to, p.receipt_number AS for_receipt
    FROM gym_member_refunds r
    JOIN gym_member_payments p ON p.gym_id = r.gym_id AND p.id = r.payment_id
    JOIN gym_member_bills b ON b.gym_id = p.gym_id AND b.id = p.bill_id
    JOIN gym_held_memberships h ON h.gym_id = b.gym_id AND h.id = b.held_membership_id
    JOIN gym_membership_types t ON t.gym_id = h.gym_id AND t.id = h.membership_type_id
    LEFT JOIN gym_member_list_entries e ON e.gym_id = h.gym_id AND e.id = h.entry_id
    WHERE r.gym_id = ${gymId} AND r.receipt_number = ${number}`;
  if (r === undefined) return null;
  return {
    kind: "refund",
    number,
    on: r.refunded_on,
    person: r.person_deleted ? null : personName(r.full_name),
    personDeleted: r.person_deleted,
    // Given back to whoever paid it.
    paidBy: r.paid_by_name,
    paidByDeleted: r.paid_by_deleted,
    currency: r.currency,
    cancelled: r.cancelled,
    ...runOf(r),
    forReceipt: r.for_receipt,
    forOn: r.for_on,
    forSeries: paperSeriesSchema.nullable().parse(r.for_series),
    forPaperNumber: r.for_number,
    // The tax in what went back, of the bill the payment was for, after the refunds on that bill that stood when
    // this one was given.
    taxes: taxesInPart(keptTaxes(r), r.bill_minor, r.amount_minor, r.back_before),
    item: { name: r.type_name, covers: coversOf(r) },
    refundedMinor: r.amount_minor,
    method: memberRefundMethodSchema.parse(r.method),
  };
}

/** The gym as its receipts head it: its name and the postal address it typed. */
export async function gymOnReceipt(sql: Sql, gymId: string): Promise<{ name: string; address: string | null; country: string | null } | null> {
  const [g] = await sql<{ name: string; postal_address: string | null; country: string | null }[]>`SELECT name, postal_address, country FROM gyms WHERE id = ${gymId}`;
  return g === undefined ? null : { name: g.name, address: g.postal_address, country: g.country };
}

/** One of the gym's receipts by its number, or null where the gym has none by it. A number
 *  is one row's in the gym: the four reads ask the four tables, and one answers. */
export async function readReceipt(sql: Sql, gymId: string, number: number): Promise<ReceiptRow | null> {
  const found = await Promise.all([
    saleReceipt(sql, gymId, number),
    paymentReceipt(sql, gymId, number),
    refundReceipt(sql, gymId, number),
    saleRefundReceipt(sql, gymId, number),
  ]);
  const rows = found.filter((r): r is ReceiptRow => r !== null);
  if (rows.length > 1) throw new Error("one receipt number is on two rows");
  return rows[0] ?? null;
}
