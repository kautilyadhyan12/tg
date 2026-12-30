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
import { COMPOSITION_LINE, PAPER_DOCUMENTS, paperLabel, paperLabelSchema, placeOfSupply, taxesInPart, type PaperDocument, type PaperSeries, type PaperTax } from "./papers.js";
import { REGISTERED_NAME_MAX, TAX_NUMBERS_MAX, taxNumberLabel, type HeldTaxDetails, type TaxDetails } from "./taxNumbers.js";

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
      /** India (30a-ii): "Assam (18)", the State of the business's GSTIN, on a paper its law names. */
      placeOfSupply: z.string().nullable().default(null),
      /** A sentence the law puts at the top of the paper (a composition business's bill of supply). */
      note: z.string().nullable().default(null),
    })
    .strict(),
  /** What the paper is called, where the country's law gives it a name of its own (`receiptDocument`). */
  document: z.enum(PAPER_DOCUMENTS).default("receipt"),
  /** Its number in the run the law asks for ("INV-12"); null where it has only `number`, the business's one count. */
  paper: paperLabelSchema.nullable().default(null),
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

/** A refund that stands against a sale or a payment, as that paper notes it. */
const refundNoted = {
  number: receiptNumberSchema,
  on: daySchema,
  amountMinor: minorSchema,
  document: z.enum(PAPER_DOCUMENTS).default("receipt"),
  paper: paperLabelSchema.nullable().default(null),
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
    refunds: z.array(z.object({ ...refundNoted, item: z.string().nullable().default(null) }).strict()).default([]),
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
    refunds: z.array(z.object(refundNoted).strict()),
    /** India (30a-ii): the tax inside this one payment of a bill paid in parts, on a tax invoice; else none. */
    paidTaxes: z.array(receiptTaxSchema).max(10).default([]),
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
    /** The paper it gives back for (30a-ii): its day, its name and its own number where it has one. */
    forOn: daySchema.nullable().default(null),
    forDocument: z.enum(PAPER_DOCUMENTS).default("receipt"),
    forPaper: paperLabelSchema.nullable().default(null),
    /** The tax given back, on a credit note or an adjustment note; else none. */
    taxes: z.array(receiptTaxSchema).max(10).default([]),
  })
  .strict();

export const receiptSchema = z.discriminatedUnion("kind", [saleReceiptSchema, paymentReceiptSchema, refundReceiptSchema]);
export type Receipt = z.infer<typeof receiptSchema>;
export type SaleReceipt = z.infer<typeof saleReceiptSchema>;
export type PaymentReceipt = z.infer<typeof paymentReceiptSchema>;
export type RefundReceipt = z.infer<typeof refundReceiptSchema>;

/** A tax by a name Australia's GST goes by: "GST", "G.S.T. 10", "Goods and services tax". */
const isGst = (name: string | null): boolean => name !== null && /\b(?:gst|goods (?:and|&) services tax)\b/i.test(name.replace(/\./g, ""));

/** A row's own number in a run the law asks for, as its row keeps it. */
interface Run {
  series: PaperSeries | null;
  paperNumber: number | null;
}
const labelOf = (run: Run): string | null => (run.series === null || run.paperNumber === null ? null : paperLabel(run.series, run.paperNumber));
/** What a paper numbered in each run is called. Spain's runs name nothing: its papers stay receipts. */
const SERIES_DOCUMENT: Readonly<Record<PaperSeries, PaperDocument>> = { INV: "tax_invoice", BOS: "bill_of_supply", CN: "credit_note", F: "receipt", R: "receipt" };

type RefundNotedRow<T> = Omit<T, "document" | "paper"> & Run;
/** A receipt as its row holds it: the business it is headed with, what the paper is called and `by` are worked out
 *  (`receiptFromRow`). A refund's `taxes` are all the tax in what it gave back. */
export type SaleReceiptRow = Omit<SaleReceipt, "gym" | "document" | "by" | "paper" | "refunds"> & Run & { refunds: RefundNotedRow<SaleReceipt["refunds"][number]>[] };
export type PaymentReceiptRow = Omit<PaymentReceipt, "gym" | "document" | "by" | "paper" | "refunds" | "paidTaxes"> & Run & { refunds: RefundNotedRow<PaymentReceipt["refunds"][number]>[] };
export type RefundReceiptRow = Omit<RefundReceipt, "gym" | "document" | "by" | "paper" | "forDocument" | "forPaper"> & Run & { forSeries: PaperSeries | null; forPaperNumber: number | null };
export type ReceiptRow = SaleReceiptRow | PaymentReceiptRow | RefundReceiptRow;

const chargesTax = (receipt: Pick<SaleReceipt, "kind" | "lines"> | Pick<PaymentReceipt, "kind" | "amounts">, only: (name: string | null) => boolean = () => true): boolean =>
  (receipt.kind === "sale" ? receipt.lines.map((line) => line.amounts) : [receipt.amounts]).some((a) => a.taxes.some((t) => t.minor > 0 && only(t.name)));

/** WHAT THE PAPER IS CALLED (spec Part 3 §14.9). A paper numbered in one of India's runs is what that run holds: a tax
 *  invoice, a bill of supply, a credit note. In Australia, a sale or a payment that charges GST, at a business that
 *  had its ABN on that day, is a tax invoice. A bill paid in parts has one, the receipt that finished paying it: each
 *  part's receipt prints the whole bill's GST, and two tax invoices would let it be claimed twice. A refund that gives
 *  GST back there on a tax invoice (`where.of`, what the paper it gives back for is called) is an adjustment note, and
 *  in Canada a refund that gives tax back is a credit note. */
export function receiptDocument(
  receipt: Pick<SaleReceipt, "kind" | "lines"> | Pick<PaymentReceipt, "kind" | "amounts" | "balance"> | (Pick<RefundReceipt, "kind"> & { taxes?: readonly PaperTax[] }),
  tax: HeldTaxDetails,
  where: { country: string | null; series: PaperSeries | null; of?: PaperDocument } = { country: null, series: null },
): PaperDocument {
  if (where.series !== null) return SERIES_DOCUMENT[where.series];
  const hasAbn = tax.numbers.some((n) => n.kind === "abn");
  if (receipt.kind === "refund") {
    const back = (receipt.taxes ?? []).filter((t) => t.minor > 0);
    if ((where.country ?? "").trim().toUpperCase() === "CA" && back.length > 0) return "credit_note";
    // An adjustment note adjusts a tax invoice: money back on a paper that was a plain receipt is a refund receipt.
    return hasAbn && where.of === "tax_invoice" && back.some((t) => isGst(t.name)) ? "adjustment_note" : "receipt";
  }
  if (!hasAbn) return "receipt";
  if (receipt.kind === "payment" && receipt.balance !== null && receipt.balance.leftMinor > 0) return "receipt";
  return chargesTax(receipt, isGst) ? "tax_invoice" : "receipt";
}

/** The business's tax details as its receipt heads itself with them. */
export const taxOnReceipt = (tax: HeldTaxDetails): Pick<Receipt["gym"], "registeredName" | "taxNumbers"> => ({
  registeredName: tax.registeredName,
  taxNumbers: tax.numbers.map((n) => ({ label: taxNumberLabel(n), value: n.value })),
});

/** A paper another paper names: its own row, and the business as it was on its own day. */
export interface LinkedPaper<R> {
  row: R;
  tax: HeldTaxDetails;
}
/** The papers a receipt names: for a refund, the sale or the payment it gives back for; for a sale or a payment, each
 *  refund recorded on it, by its number. */
export interface ReceiptLinks {
  original?: LinkedPaper<SaleReceiptRow | PaymentReceiptRow> | null;
  refunds?: ReadonlyMap<number, LinkedPaper<RefundReceiptRow>>;
}

/** THE RECEIPT, FROM ITS ROW: headed with the business as it was on the row's day (`tax`), named and numbered as its
 *  country's law says. A PAPER HAS ONE NAME: each is named from its OWN row and the business on its OWN day
 *  (`receiptDocument`), wherever it is said: at its own top, on the paper it gives back for, on the refund that names
 *  it. `links` holds those other rows; without one, a paper is named by the run its row keeps, else a receipt. */
export function receiptFromRow(row: ReceiptRow, gym: { name: string; address: string | null; country: string | null }, tax: TaxDetails, links: ReceiptLinks = {}): z.input<typeof receiptSchema> {
  const country = (gym.country ?? "").trim().toUpperCase();
  const where = { country, series: row.series };
  const byRun = (series: PaperSeries | null): PaperDocument => (series === null ? "receipt" : SERIES_DOCUMENT[series]);
  const takenName = (paper: LinkedPaper<SaleReceiptRow | PaymentReceiptRow>): PaperDocument => receiptDocument(paper.row, paper.tax, { country, series: paper.row.series });
  const backName = (paper: LinkedPaper<RefundReceiptRow>, of: PaperDocument): PaperDocument => receiptDocument(paper.row, paper.tax, { country, series: paper.row.series, of });
  const head = (document: PaperDocument) => ({
    name: gym.name,
    address: gym.address,
    ...taxOnReceipt(tax),
    placeOfSupply: country === "IN" && document !== "receipt" ? placeOfSupply(tax.numbers.find((n) => n.kind === "gstin")?.value) : null,
    note: document === "bill_of_supply" && tax.gstRegistration === "composition" ? COMPOSITION_LINE : null,
  });
  if (row.kind === "refund") {
    const { forSeries, forPaperNumber } = row;
    const rest: Less<RefundReceiptRow, "series" | "paperNumber" | "forSeries" | "forPaperNumber"> = { ...row };
    delete rest.series;
    delete rest.paperNumber;
    delete rest.forSeries;
    delete rest.forPaperNumber;
    const forDocument = links.original === undefined || links.original === null ? byRun(forSeries) : takenName(links.original);
    const document = backName({ row, tax }, forDocument);
    const named = document === "credit_note" || document === "adjustment_note";
    return { ...rest, by: null, gym: head(document), document, paper: labelOf(row), forDocument, forPaper: labelOf({ series: forSeries, paperNumber: forPaperNumber }), taxes: named ? rest.taxes : [] };
  }
  const document = receiptDocument(row, tax, where);
  // A refund recorded on this paper is called what its own paper is: named from its own row.
  const refundDocument = (noted: Run & { number: number }): PaperDocument => {
    const linked = links.refunds?.get(noted.number);
    return linked === undefined ? byRun(noted.series) : backName(linked, document);
  };
  const common = { by: null, gym: head(document), document, paper: labelOf(row) };
  if (row.kind === "sale") {
    const rest: Less<SaleReceiptRow, "series" | "paperNumber"> = { ...row };
    delete rest.series;
    delete rest.paperNumber;
    return { ...rest, ...common, refunds: row.refunds.map(({ series, paperNumber, ...f }) => ({ ...f, document: refundDocument({ series, paperNumber, number: f.number }), paper: labelOf({ series, paperNumber }) })) };
  }
  const rest: Less<PaymentReceiptRow, "series" | "paperNumber"> = { ...row };
  delete rest.series;
  delete rest.paperNumber;
  return {
    ...rest,
    ...common,
    refunds: row.refunds.map(({ series, paperNumber, ...f }) => ({ ...f, document: refundDocument({ series, paperNumber, number: f.number }), paper: labelOf({ series, paperNumber }) })),
    // India: each payment of a bill paid in parts is a tax invoice for its own money, and says the tax inside it: the
    // tax up to and including this payment, less the tax up to the ones before, so the parts add up to the bill's.
    paidTaxes: row.series === "INV" && row.balance !== null ? taxesInPart(row.amounts.taxes, row.amounts.totalMinor, row.paidMinor, row.balance.paidBeforeMinor) : [],
  };
}

/** A receipt as the member's app reads it. A build already on a phone refuses a receipt holding a field it does not
 *  know, so what 30a-i and 30a-ii added is left out until the app shows it (Stage 5 item 16e). */
type NotedForPhone<T> = Omit<T, "document" | "paper">;
/** `T` with `K` free to be taken off. */
type Less<T, K extends keyof T> = Omit<T, K> & Partial<Pick<T, K>>;
/** A refund recorded on a paper, as the phone knows it. */
function notedForPhone<T extends { document: PaperDocument; paper: string | null }>(noted: T): NotedForPhone<T> {
  const left: Less<T, "document" | "paper"> = { ...noted };
  delete left.document;
  delete left.paper;
  return left;
}
type GymForPhone = { gym: Pick<Receipt["gym"], "name" | "address"> };
export type ReceiptForPhone =
  | (Omit<SaleReceipt, "document" | "paper" | "gym" | "refunds"> & GymForPhone & { refunds: NotedForPhone<SaleReceipt["refunds"][number]>[] })
  | (Omit<PaymentReceipt, "document" | "paper" | "gym" | "refunds" | "paidTaxes"> & GymForPhone & { refunds: NotedForPhone<PaymentReceipt["refunds"][number]>[] })
  | (Omit<RefundReceipt, "document" | "paper" | "gym" | "forOn" | "forDocument" | "forPaper" | "taxes"> & GymForPhone);
export function receiptForPhone(receipt: Receipt): ReceiptForPhone {
  const gym = { name: receipt.gym.name, address: receipt.gym.address };
  if (receipt.kind === "refund") {
    const rest: Less<RefundReceipt, "document" | "paper" | "forOn" | "forDocument" | "forPaper" | "taxes"> = { ...receipt };
    delete rest.document;
    delete rest.paper;
    delete rest.forOn;
    delete rest.forDocument;
    delete rest.forPaper;
    delete rest.taxes;
    return { ...rest, gym };
  }
  if (receipt.kind === "sale") {
    const rest: Less<SaleReceipt, "document" | "paper"> = { ...receipt };
    delete rest.document;
    delete rest.paper;
    return { ...rest, gym, refunds: receipt.refunds.map(notedForPhone) };
  }
  const rest: Less<PaymentReceipt, "document" | "paper" | "paidTaxes"> = { ...receipt };
  delete rest.document;
  delete rest.paper;
  delete rest.paidTaxes;
  return { ...rest, gym, refunds: receipt.refunds.map(notedForPhone) };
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
