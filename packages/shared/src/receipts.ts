// RECEIPTS — Part 3 §14.3; ROADMAP Stage 2 item 18g-i.
//
// Every payment for a membership, every refund noted and every product sale is a receipt
// with the gym's own number: 1, 2, 3, one count across the three, never given twice. A
// receipt is read from the row it is for: what the person paid, what for, the tax, how,
// on which of the gym's days and who took it. A row taken back keeps its number, and its
// receipt says Cancelled. This file is the wire and the sums a receipt prints; the server
// writes nothing here.
import { z } from "zod";
import { memberRefundMethodSchema, memberPaymentMethodSchema, receiptNumberSchema, salePaymentMethodSchema } from "./memberBills.js";
import { MEMBERSHIP_PRICE_MINOR_MAX, SALES_TAX_PCM_MAX } from "./memberships.js";
import { SALE_LINES_MAX, SALE_QUANTITY_MAX } from "./register.js";
import { REGISTERED_NAME_MAX, TAX_NUMBERS_MAX, taxNumberLabel, type TaxDetails } from "./taxNumbers.js";

const daySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const minorSchema = z.number().int().min(0).max(99_999_999);
const currencySchema = z.string().regex(/^[A-Z]{3}$/);
/** A price before its discount: up to 99 of the dearest thing a gym can sell. */
const listedSchema = z.number().int().min(0).max(SALE_QUANTITY_MAX * MEMBERSHIP_PRICE_MINOR_MAX);

/** A tax a receipt names: the rate's name and percentage as they were, whether the price
 *  held it, and how much it is. `name` is null for a sale made before rates had names. */
const receiptTaxSchema = z
  .object({ name: z.string().nullable(), pcm: z.number().int().min(1).max(SALES_TAX_PCM_MAX), included: z.boolean(), minor: minorSchema })
  .strict();

/** What was paid for, and what it came to. `listedMinor` is the price before any discount,
 *  and before the tax where the tax is added on top; `totalMinor` is what it came to. */
const receiptAmountsSchema = z
  .object({
    listedMinor: listedSchema,
    discount: z.object({ name: z.string(), minor: listedSchema }).strict().nullable(),
    /** Each tax, in the order it was charged (18b-v-a); empty for none. */
    taxes: z.array(receiptTaxSchema).max(10),
    totalMinor: minorSchema,
  })
  .strict();

const receiptCommon = {
  number: receiptNumberSchema,
  gym: z
    .object({
      name: z.string(),
      /** Null where the gym has not typed one: the receipt asks for it. */
      address: z.string().nullable(),
      /** The name it was registered under on the receipt's day, and its tax numbers then (30a-i), each as a receipt
       *  prints it; none for a receipt from before it saved any. */
      registeredName: z.string().max(REGISTERED_NAME_MAX).nullable().default(null),
      taxNumbers: z.array(z.object({ label: z.string(), value: z.string() }).strict()).max(TAX_NUMBERS_MAX).default([]),
    })
    .strict(),
  /** What the paper is called: a tax invoice only where the country's law gives it that name (`receiptDocument`). */
  document: z.enum(["receipt", "tax_invoice"]).default("receipt"),
  /** The gym's own day it was taken, or given back. */
  on: daySchema,
  /** Who it is for, by the name on their record; null for a walk-in, or for somebody whose
   *  record was deleted for good since (`personDeleted`). */
  person: z.string().nullable(),
  personDeleted: z.boolean(),
  /** Who paid for them, where somebody else on the gym's list pays for this person (18i),
   *  by the name that record had when it was paid; '' for a record with no name. On a
   *  refund, who the money went back to. Null where they paid for themselves, and on a
   *  sale, which whoever stood at the desk paid. */
  paidBy: z.string().nullable().default(null),
  /** Somebody else paid, whose record was deleted for good since: "A deleted member". */
  paidByDeleted: z.boolean().default(false),
  /** Always null: no receipt names the member of staff (Kd, 2026-12-26); Sell's list and the payments download do. Kept
   *  because an app already on a phone refuses a receipt without it. */
  by: z.string().nullable(),
  currency: currencySchema,
  /** Staff took it back: the number stands, and the receipt says so. */
  cancelled: z.boolean(),
};

/** One product of a sale (18q), with its own discount and tax. */
const saleReceiptLineSchema = z
  .object({ name: z.string(), quantity: z.number().int().min(1).max(SALE_QUANTITY_MAX), unitPriceMinor: minorSchema, amounts: receiptAmountsSchema })
  .strict();

export const saleReceiptSchema = z
  .object({
    ...receiptCommon,
    kind: z.literal("sale"),
    /** Its products, in the order they were rung up (18q). */
    lines: z.array(saleReceiptLineSchema).min(1).max(SALE_LINES_MAX),
    /** What the whole sale came to: its lines' totals added up. */
    totalMinor: minorSchema,
    method: salePaymentMethodSchema,
    /** The refunds that stand against it, oldest first (18p); `item` names the product given
     *  back for, on a sale of more than one (18q), and is null on a sale of one. */
    refunds: z.array(z.object({ number: receiptNumberSchema, on: daySchema, amountMinor: minorSchema, item: z.string().nullable().default(null) }).strict()).default([]),
  })
  .strict();

export const paymentReceiptSchema = z
  .object({
    ...receiptCommon,
    kind: z.literal("payment"),
    /** The membership, by its type's name, and the days the bill is for (null for a
     *  membership of one period); `part` where they are the part month before the gym's billing day (18y). */
    item: z
      .object({ name: z.string(), covers: z.object({ from: daySchema, to: daySchema }).strict().nullable(), part: z.boolean().default(false) })
      .strict(),
    /** The bill this payment was for. */
    amounts: receiptAmountsSchema,
    /** The joining fee inside `amounts.listedMinor` (18t): printed as a line of its own. */
    joiningFeeMinor: minorSchema.default(0),
    /** A change's credit off this bill (18x), and the membership it came from: printed as a line
     *  of its own. Not inside `amounts`. Null for none. */
    changeCredit: z.object({ minor: minorSchema, fromName: z.string() }).strict().nullable().default(null),
    /** What this payment was. */
    paidMinor: minorSchema,
    method: memberPaymentMethodSchema,
    /** Where the bill was paid in parts: what earlier payments that stand paid, and what
     *  was left after this one. Null where this one payment paid the whole bill. */
    balance: z.object({ paidBeforeMinor: minorSchema, leftMinor: minorSchema }).strict().nullable(),
    /** The refunds that stand against it, oldest first. */
    refunds: z.array(z.object({ number: receiptNumberSchema, on: daySchema, amountMinor: minorSchema }).strict()),
  })
  .strict();

export const refundReceiptSchema = z
  .object({
    ...receiptCommon,
    kind: z.literal("refund"),
    /** The payment, or the sale (18p), the money was given back for. */
    forReceipt: receiptNumberSchema,
    item: z.object({ name: z.string(), covers: z.object({ from: daySchema, to: daySchema }).strict().nullable() }).strict(),
    refundedMinor: minorSchema,
    method: memberRefundMethodSchema,
  })
  .strict();

export const receiptSchema = z.discriminatedUnion("kind", [saleReceiptSchema, paymentReceiptSchema, refundReceiptSchema]);
export type Receipt = z.infer<typeof receiptSchema>;
export type SaleReceipt = z.infer<typeof saleReceiptSchema>;
export type PaymentReceipt = z.infer<typeof paymentReceiptSchema>;
export type RefundReceipt = z.infer<typeof refundReceiptSchema>;

/** A tax by a name Australia's GST goes by: "GST", "G.S.T. 10", "Goods and services tax". */
const isGst = (name: string | null): boolean => name !== null && /\b(?:gst|goods (?:and|&) services tax)\b/i.test(name.replace(/\./g, ""));

/** WHAT THE PAPER IS CALLED (spec Part 3 §14.9). In Australia, a sale or a payment that charges GST, at a business that
 *  had its ABN on that day, is a tax invoice. A bill paid in parts has one, the receipt that finished paying it: each
 *  part's receipt prints the whole bill's GST, and two tax invoices would let it be claimed twice. A refund never is. */
export function receiptDocument(
  receipt: Pick<SaleReceipt, "kind" | "lines"> | Pick<PaymentReceipt, "kind" | "amounts" | "balance"> | Pick<RefundReceipt, "kind">,
  tax: TaxDetails,
): Receipt["document"] {
  if (receipt.kind === "refund" || !tax.numbers.some((n) => n.kind === "abn")) return "receipt";
  if (receipt.kind === "payment" && receipt.balance !== null && receipt.balance.leftMinor > 0) return "receipt";
  const amounts = receipt.kind === "sale" ? receipt.lines.map((line) => line.amounts) : [receipt.amounts];
  return amounts.some((a) => a.taxes.some((t) => t.minor > 0 && isGst(t.name))) ? "tax_invoice" : "receipt";
}

/** The business's tax details as its receipt heads itself with them. */
export const taxOnReceipt = (tax: TaxDetails): Pick<Receipt["gym"], "registeredName" | "taxNumbers"> => ({
  registeredName: tax.registeredName,
  taxNumbers: tax.numbers.map((n) => ({ label: taxNumberLabel(n), value: n.value })),
});

/** A receipt as the member's app reads it. A build already on a phone refuses a receipt holding a field it does not
 *  know, so what 30a-i added is left out until the app shows it (Stage 5 item 16e). */
export type ReceiptForPhone = Omit<Receipt, "document" | "gym"> & { gym: Pick<Receipt["gym"], "name" | "address"> };
export function receiptForPhone(receipt: Receipt): ReceiptForPhone {
  const sent: Omit<Receipt, "document"> & { document?: Receipt["document"] } = { ...receipt };
  delete sent.document;
  return { ...sent, gym: { name: receipt.gym.name, address: receipt.gym.address } };
}

/** A receipt's number as a path segment: digits only, no leading 0. */
export const receiptParamsSchema = z
  .object({ gymId: z.uuid(), number: z.string().regex(/^[1-9][0-9]{0,9}$/) })
  .strict()
  .transform((p) => ({ gymId: p.gymId, number: Number(p.number) }))
  .pipe(z.object({ gymId: z.uuid(), number: receiptNumberSchema }).strict());

/** A bill's or a sale's amounts as a receipt prints them. Where the tax is added on top,
 *  the price listed is the total less the taxes; where the price holds them, the total. */
export function receiptAmounts(input: {
  totalMinor: number;
  listedMinor?: number;
  taxes: readonly { name: string | null; pcm: number; included: boolean; minor: number }[];
  discount: { name: string; minor: number } | null;
}): z.infer<typeof receiptAmountsSchema> {
  const taxes = input.taxes.filter((t) => t.pcm > 0);
  const onTop = taxes.filter((t) => !t.included).reduce((n, t) => n + t.minor, 0);
  const listedMinor = input.listedMinor ?? input.totalMinor - onTop;
  return { listedMinor, discount: input.discount, taxes, totalMinor: input.totalMinor };
}

/** What a payment paid toward its bill, where the bill was paid in parts: null where this
 *  one payment paid all of it. */
export function receiptBalance(billMinor: number, paidBeforeMinor: number, paidMinor: number): { paidBeforeMinor: number; leftMinor: number } | null {
  if (paidBeforeMinor === 0 && paidMinor >= billMinor) return null;
  return { paidBeforeMinor, leftMinor: Math.max(0, billMinor - paidBeforeMinor - paidMinor) };
}

export const RECEIPT_WORDS = {
  receipt_not_found: "That receipt was not found.",
  no_receipts: "Your role doesn't allow you to see payments.",
} as const;
