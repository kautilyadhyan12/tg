// Receipts (spec Part 3 §14.3; ROADMAP 18g-i). A receipt names a person and what they
// paid, so it is read only by staff of the gym who may record payments (`billing.members`,
// the notebook's own tick). A stranger gets `requireStaff`'s 404.
import type { Sql } from "postgres";
import { RECEIPT_WORDS, receiptFromRow, receiptSchema, type LinkedPaper, type Receipt, type ReceiptLinks, type RefundReceiptRow } from "@app/shared";
import { OrgsError, requireStaff } from "../service.js";
import { taxDetailsOnReceipt } from "../taxDetails/repo.js";
import * as repo from "./repo.js";

export interface ReceiptDeps {
  sql: Sql;
}

export async function requireReceiptReader(deps: ReceiptDeps, userId: string, gymId: string): Promise<void> {
  const { privileges } = await requireStaff(deps, gymId, userId);
  if (!privileges.includes("billing.members")) throw new OrgsError(403, "forbidden", RECEIPT_WORDS.no_receipts);
}

export async function getReceipt(deps: ReceiptDeps, gymId: string, number: number): Promise<Receipt> {
  const [row, gym, tax] = await Promise.all([
    repo.readReceipt(deps.sql, gymId, number),
    repo.gymOnReceipt(deps.sql, gymId),
    taxDetailsOnReceipt(deps.sql, gymId, number),
  ]);
  if (row === null || gym === null) throw new OrgsError(404, "receipt_not_found", RECEIPT_WORDS.receipt_not_found);
  return receiptSchema.parse(receiptFromRow(row, gym, tax, await linksOf(deps.sql, gymId, row)));
}

/** THE PAPERS THIS ONE NAMES, each with the business as it was on its own day, so each is called what its own paper is
 *  headed: for a refund the sale or payment it gives back for, for a sale or a payment each refund recorded on it. */
async function linksOf(sql: Sql, gymId: string, row: repo.ReceiptRow): Promise<ReceiptLinks> {
  const paper = async (number: number) => {
    const [linked, tax] = await Promise.all([repo.readReceipt(sql, gymId, number), taxDetailsOnReceipt(sql, gymId, number)]);
    return linked === null ? null : { row: linked, tax };
  };
  if (row.kind === "refund") {
    const original = await paper(row.forReceipt);
    return { original: original === null || original.row.kind === "refund" ? null : { row: original.row, tax: original.tax } };
  }
  const refunds = new Map<number, LinkedPaper<RefundReceiptRow>>();
  const read = await Promise.all(row.refunds.map(async (noted) => ({ number: noted.number, linked: await paper(noted.number) })));
  for (const { number, linked } of read) {
    if (linked !== null && linked.row.kind === "refund") refunds.set(number, { row: linked.row, tax: linked.tax });
  }
  return { refunds };
}
