// A business's registered name and tax numbers (spec Part 3 §14.9; ROADMAP Stage 2 item 30a-i): the only file that
// reads or writes `gym_tax_details`. A save adds a row and never changes one, so a receipt that keeps an earlier row
// goes on showing what the business had that day. Every read carries the gym in its WHERE, and the database's own keys
// refuse a receipt that points at another gym's row.
import type { Sql, TransactionSql } from "postgres";
import { NO_TAX_DETAILS, licenceNumbersOf, taxDetailsSchema, taxNumberLabel, type NamedTax, type TaxDetails, type TaxNumber } from "@app/shared";

interface RawTaxDetails {
  registered_name: string | null;
  numbers: unknown;
  gst_registration: string | null;
}

/** Kept JSON, parsed as any outside value is. */
const detailsOf = (row: RawTaxDetails | undefined): TaxDetails =>
  row === undefined ? NO_TAX_DETAILS : taxDetailsSchema.parse({ registeredName: row.registered_name, numbers: row.numbers, gstRegistration: row.gst_registration });

/** What the gym's next receipt will show; none until it saves some. */
export async function taxDetailsNow(sql: Sql | TransactionSql, gymId: string): Promise<TaxDetails> {
  const [row] = await sql<RawTaxDetails[]>`
    SELECT d.registered_name, d.numbers, d.gst_registration
    FROM gyms g JOIN gym_tax_details d ON d.gym_id = g.id AND d.id = g.tax_details_id
    WHERE g.id = ${gymId}`;
  return detailsOf(row);
}

/** The gym's taxes by name, which name their own numbers. */
export async function taxNames(sql: Sql | TransactionSql, gymId: string): Promise<NamedTax[]> {
  const rows = await sql<{ id: string; name: string }[]>`SELECT id, name FROM gym_tax_rates WHERE gym_id = ${gymId} ORDER BY lower(name), id`;
  return rows.map((r) => ({ id: r.id, name: r.name }));
}

/** What the gym had when this receipt was written; none for one from before it saved any. */
export async function taxDetailsOnReceipt(sql: Sql, gymId: string, number: number): Promise<TaxDetails> {
  const [row] = await sql<RawTaxDetails[]>`
    SELECT d.registered_name, d.numbers, d.gst_registration
    FROM gym_tax_details d
    WHERE d.gym_id = ${gymId} AND d.id IN (
      SELECT tax_details_id FROM gym_sales WHERE gym_id = ${gymId} AND receipt_number = ${number}
      UNION ALL SELECT tax_details_id FROM gym_member_payments WHERE gym_id = ${gymId} AND receipt_number = ${number}
      UNION ALL SELECT tax_details_id FROM gym_member_refunds WHERE gym_id = ${gymId} AND receipt_number = ${number}
      UNION ALL SELECT tax_details_id FROM gym_sale_refunds WHERE gym_id = ${gymId} AND receipt_number = ${number})`;
  return detailsOf(row);
}

const sameList = (a: readonly TaxNumber[], b: readonly TaxNumber[]): boolean => JSON.stringify(a) === JSON.stringify(b);
/** Which of the four changed, for the sentence Staff activity and the owners' email say: the registered name, the
 *  licence numbers, the tax numbers, India's answer about GST, joined with "+". */
export function taxDetailsChanged(before: TaxDetails, after: TaxDetails): string {
  const [licBefore, licAfter] = [licenceNumbersOf(before.numbers), licenceNumbersOf(after.numbers)];
  const taxOnly = (all: readonly TaxNumber[], licences: readonly TaxNumber[]) => all.filter((n) => !licences.includes(n));
  return [
    before.registeredName === after.registeredName ? null : "registered_name",
    sameList(licBefore, licAfter) ? null : "licences",
    sameList(taxOnly(before.numbers, licBefore), taxOnly(after.numbers, licAfter)) ? null : "tax_numbers",
    before.gstRegistration === after.gstRegistration ? null : "gst_registration",
  ]
    .filter((part) => part !== null)
    .join("+");
}

/** The note kept of a change, since every owner is emailed about it: a receipt with a wrong number is a paper somebody
 *  else claims tax against. It names the kinds, never a number. */
export const taxDetailsNote = (gymId: string, actorUserId: string, before: TaxDetails, after: TaxDetails) => ({
  actorUserId,
  gymId,
  action: "org.tax_numbers_changed",
  targetType: "gyms",
  targetId: gymId,
  meta: {
    changed: taxDetailsChanged(before, after),
    before: before.numbers.map(taxNumberLabel),
    after: after.numbers.map(taxNumberLabel),
  },
});

/** Saves them as the gym's own from now on, under the gym's row lock the caller holds: a receipt taken at the same
 *  instant waits for that lock in `nextReceipt`, and has either all of the old ones or all of the new. */
export async function saveTaxDetails(tx: TransactionSql, gymId: string, details: TaxDetails): Promise<void> {
  if (details.registeredName === null && details.numbers.length === 0 && details.gstRegistration === null) {
    await tx`UPDATE gyms SET tax_details_id = NULL WHERE id = ${gymId}`;
    return;
  }
  await tx`
    WITH d AS (
      INSERT INTO gym_tax_details (gym_id, registered_name, numbers, gst_registration)
      VALUES (${gymId}, ${details.registeredName}, ${tx.json(details.numbers)}, ${details.gstRegistration})
      RETURNING id)
    UPDATE gyms SET tax_details_id = d.id FROM d WHERE gyms.id = ${gymId}`;
}
