// WHAT A PAPER IS CALLED AND NUMBERED BY (spec Part 3 §14.9; ROADMAP Stage 2 item 30a-ii).
//
// The worst thing this job could do to a real person: hand a member a tax paper that is wrong, a credit note that
// names the wrong invoice or the wrong tax, which their employer then claims against. The numbers themselves (none
// twice, none skipped) are proved on the database, in the server's `receipts.routes.test.ts`; here, the rules that
// say which run a paper belongs to, what it is called, and how much tax is in a part of its money.
import { describe, expect, it } from "vitest";
import {
  COMPOSITION_LINE,
  NO_TAX_DETAILS,
  paperLabel,
  paperLabelSchema,
  paperSeriesFor,
  placeOfSupply,
  readTaxDetails,
  receiptForPhone,
  receiptFromRow,
  receiptSchema,
  taxDetailsSent,
  taxDetailsSentSchema,
  taxesInPart,
  type PaperBusiness,
  type PaymentReceiptRow,
  type ReceiptLinks,
  type RefundReceiptRow,
  type SaleReceiptRow,
  type TaxDetails,
} from "../src/index.js";

const GSTIN = "27AAACI4798L3ZW";
const gstin = { kind: "gstin", label: null, value: GSTIN, taxRateId: null } as const;
const india = (registration: PaperBusiness["registration"], hasOwnNumber = true): PaperBusiness => ({ country: "IN", registration, hasOwnNumber });
const taken = (chargesTax: boolean) => ({ what: "taken", chargesTax }) as const;
const back = (of: "INV" | "BOS" | "CN" | "F" | "R" | null) => ({ what: "back", of }) as const;

describe("the run a paper takes its number from", () => {
  it("India: a registered business's taxed paper is a tax invoice, its untaxed one a bill of supply, and only a tax invoice's refund is a credit note", () => {
    expect(paperSeriesFor(india("registered"), taken(true))).toBe("INV");
    expect(paperSeriesFor(india("registered"), taken(false))).toBe("BOS");
    expect(paperSeriesFor(india("registered"), back("INV"))).toBe("CN");
    expect(paperSeriesFor(india("registered"), back("BOS"))).toBeNull();
    // A receipt from before the business picked has no run, and neither has its refund.
    expect(paperSeriesFor(india("registered"), back(null))).toBeNull();
  });

  it("India: a composition business never gives a tax invoice, whatever it charged", () => {
    expect(paperSeriesFor(india("composition"), taken(true))).toBe("BOS");
    expect(paperSeriesFor(india("composition"), taken(false))).toBe("BOS");
    expect(paperSeriesFor(india("composition"), back("BOS"))).toBeNull();
    // A tax invoice given while it was registered is still given back for by a credit note.
    expect(paperSeriesFor(india("composition"), back("INV"))).toBe("CN");
  });

  it("India: no pick, not registered, or no GSTIN: a plain receipt with the business's one count", () => {
    for (const business of [india(null), india("not_registered"), india("not_registered", false), india("registered", false), india("composition", false)]) {
      for (const paper of [taken(true), taken(false), back("INV"), back(null)]) expect(paperSeriesFor(business, paper), JSON.stringify([business, paper])).toBeNull();
    }
  });

  it("Spain: receipts and refunds each count by themselves once the business has its NIF", () => {
    const spain = (hasOwnNumber: boolean): PaperBusiness => ({ country: "es", registration: null, hasOwnNumber });
    expect(paperSeriesFor(spain(true), taken(true))).toBe("F");
    expect(paperSeriesFor(spain(true), taken(false))).toBe("F");
    expect(paperSeriesFor(spain(true), back("F"))).toBe("R");
    expect(paperSeriesFor(spain(true), back(null))).toBeNull();
    expect(paperSeriesFor(spain(false), taken(true))).toBeNull();
  });

  it("every other country, and no country: nothing but the one count, whatever is typed", () => {
    for (const country of ["US", "CA", "GB", "IE", "FR", "AU", "JP", "DE", "", null]) {
      for (const registration of [null, "registered", "composition"] as const) {
        for (const paper of [taken(true), taken(false), back("INV"), back("F")]) expect(paperSeriesFor({ country, registration, hasOwnNumber: true }, paper), String(country)).toBeNull();
      }
    }
  });

  it("a number is written in sixteen characters at most, as Rule 46 asks", () => {
    expect(paperLabel("INV", 12)).toBe("INV-12");
    expect(paperLabel("CN", 2_147_483_647)).toBe("CN-2147483647");
    for (const label of ["INV-1", "BOS-40", "CN-2147483647", "F-7", "R-1"]) expect(paperLabelSchema.safeParse(label).success, label).toBe(true);
    for (const label of ["INV-0", "INV-01", "inv-1", "INV1", "INV-", "INV-1 ", "INVOICE-1", "INV-12345678901"]) expect(paperLabelSchema.safeParse(label).success, label).toBe(false);
  });
});

describe("the tax in a part of a paper's money", () => {
  const cgst = { name: "CGST", pcm: 2500, included: false, minor: 5000 };
  const sgst = { name: "SGST", pcm: 2500, included: false, minor: 5000 };

  it("all of it back is all of each tax; half is half; nothing is none", () => {
    // ₹2,000 + CGST ₹50 + SGST ₹50 = ₹2,100.
    expect(taxesInPart([cgst, sgst], 210_000, 210_000)).toEqual([cgst, sgst]);
    expect(taxesInPart([cgst, sgst], 210_000, 105_000)).toEqual([{ ...cgst, minor: 2500 }, { ...sgst, minor: 2500 }]);
    expect(taxesInPart([cgst, sgst], 210_000, 0)).toEqual([]);
    expect(taxesInPart([], 210_000, 105_000)).toEqual([]);
  });

  it("more than the whole is the whole, and a paper with no total has no tax in it", () => {
    expect(taxesInPart([cgst], 210_000, 999_999)).toEqual([cgst]);
    expect(taxesInPart([cgst], 0, 100)).toEqual([]);
    expect(taxesInPart([cgst], -5, 100)).toEqual([]);
    expect(taxesInPart([cgst], 210_000, -1)).toEqual([]);
    expect(taxesInPart([cgst], 210_000, 1.5)).toEqual([]);
  });

  it("each tax is rounded to the nearest unit, half up, and a tax too small to show is left out", () => {
    // Canada: $50.00 + 5% GST $2.50 = $52.50; $10.00 back holds 250 × 1000 / 5250 = 47.6 cents of GST.
    expect(taxesInPart([{ name: "GST", pcm: 5000, included: false, minor: 250 }], 5250, 1000)).toEqual([{ name: "GST", pcm: 5000, included: false, minor: 48 }]);
    // Exactly half a unit rounds up.
    expect(taxesInPart([{ name: "T", pcm: 1000, included: true, minor: 1 }], 2, 1)).toEqual([{ name: "T", pcm: 1000, included: true, minor: 1 }]);
    expect(taxesInPart([{ name: "T", pcm: 1000, included: true, minor: 1 }], 1000, 1)).toEqual([]);
    expect(taxesInPart([{ name: "Zero", pcm: 1000, included: true, minor: 0 }], 1000, 1000)).toEqual([]);
  });

  it("a part told that more went before it than the whole has room for still holds its own tax", () => {
    const taxIn = (part: number, before: number) => taxesInPart([{ name: "GST", pcm: 18_000, included: true, minor: 18_000 }], 118_000, part, before)[0]?.minor ?? 0;
    // All of it back, with a refund voided at the same instant counted before it: all the tax, never none.
    expect(taxIn(118_000, 118_000)).toBe(18_000);
    expect(taxIn(59_000, 118_000)).toBe(9000);
    // What truly went before is untouched.
    expect([taxIn(59_000, 0), taxIn(59_000, 59_000)]).toEqual([9000, 9000]);
  });

  it("the parts of a whole add up to exactly its tax, each taken after the parts before it", () => {
    const taxIn = (tax: number, total: number, part: number, before: number) => taxesInPart([{ name: "GST", pcm: 5000, included: true, minor: tax }], total, part, before)[0]?.minor ?? 0;
    for (const [total, tax] of [[210_000, 10_000], [5413, 413], [999, 91], [100_001, 4762], [118_000, 9000]] as const) {
      for (const count of [2, 3, 7, 12]) {
        const each = Math.floor(total / count);
        const parts = [...Array.from({ length: count - 1 }, () => each), total - each * (count - 1)];
        let before = 0;
        let sum = 0;
        for (const part of parts) {
          sum += taxIn(tax, total, part, before);
          before += part;
        }
        expect(sum, `${String(total)} ${String(tax)} in ${String(count)}`).toBe(tax);
      }
    }
    // CGST of 90.00 on 1,180.00, given back as 393.40, 393.40 and 393.20: 30.01, 30.00 and 29.99, never 90.01.
    expect([taxIn(9000, 118_000, 39_340, 0), taxIn(9000, 118_000, 39_340, 39_340), taxIn(9000, 118_000, 39_320, 78_680)]).toEqual([3001, 3000, 2999]);
    // A part by itself, with nothing before it, is as it was; and a part before nothing is refused.
    expect(taxIn(250, 5250, 1000, 0)).toBe(48);
    expect(taxesInPart([{ name: "GST", pcm: 5000, included: true, minor: 100 }], 1000, 100, -1)).toEqual([]);
  });
});

describe("the place of supply", () => {
  // The States as a published copy of the GST system's code list prints them, by real companies' published GSTINs
  // (the same ones the GSTIN's own test uses).
  it.each([
    ["27AAACI4798L3ZW", "Maharashtra (27)"],
    ["08AAACI4798L3ZW", "Rajasthan (08)"],
    ["09AAACI4798L1ZW", "Uttar Pradesh (09)"],
    ["24AAACR4849R1ZR", "Gujarat (24)"],
    ["21AAACI4798L2Z9", "Odisha (21)"],
    ["33AAACI4798L3Z3", "Tamil Nadu (33)"],
    ["17AAACR4849R1ZM", "Meghalaya (17)"],
    ["04AAACI4798L2Z5", "Chandigarh (04)"],
    ["11AAACR4849R1ZY", "Sikkim (11)"],
    ["06AAACI4798L2Z1", "Haryana (06)"],
    ["32AAACR4849R1ZU", "Kerala (32)"],
    ["37AAACR4849R2ZJ", "Andhra Pradesh (37)"],
    ["18ABCDE1234F1Z5", "Assam (18)"],
    ["38ABCDE1234F1Z5", "Ladakh (38)"],
    ["26ABCDE1234F1Z5", "Dadra and Nagar Haveli and Daman and Diu (26)"],
    ["97ABCDE1234F1Z5", "Other Territory (97)"],
  ])("%s is %s", (number, place) => {
    expect(placeOfSupply(number)).toBe(place);
  });

  it("a code that is no State's names no place", () => {
    for (const number of ["28AAACI4798L1ZW", "00AAACI4798L1ZW", "40AAACI4798L1ZW", "99AAACI4798L1ZW", "", "A", null, undefined]) expect(placeOfSupply(number), String(number)).toBeNull();
  });
});

describe("India's pick is saved only where it fits the GSTIN", () => {
  const held: TaxDetails = { registeredName: null, numbers: [gstin], gstRegistration: null };
  const read = (typed: Parameters<typeof readTaxDetails>[0], country: string, was: TaxDetails = NO_TAX_DETAILS) => {
    const r = readTaxDetails(typed, country, was);
    return r.ok ? r.details.gstRegistration : r.problem;
  };

  it("Registered and Composition scheme need the GSTIN; Not registered has none", () => {
    expect(read({ registeredName: null, numbers: [gstin], gstRegistration: "registered" }, "IN")).toBe("registered");
    expect(read({ registeredName: null, numbers: [gstin], gstRegistration: "composition" }, "IN")).toBe("composition");
    expect(read({ registeredName: null, numbers: [], gstRegistration: "not_registered" }, "IN")).toBe("not_registered");
    expect(read({ registeredName: null, numbers: [], gstRegistration: "registered" }, "IN")).toBe("gstin_needed");
    expect(read({ registeredName: null, numbers: [], gstRegistration: "composition" }, "IN")).toBe("gstin_needed");
    expect(read({ registeredName: null, numbers: [gstin], gstRegistration: "not_registered" }, "IN")).toBe("gstin_not_registered");
    // A licence number is no GSTIN.
    expect(read({ registeredName: null, numbers: [{ kind: "other", label: "FSSAI licence", value: "10012011000001", taxRateId: null }], gstRegistration: "registered" }, "IN")).toBe("gstin_needed");
  });

  it("a form that does not ask the pick leaves it as it is, and a pick that no longer fits goes with the GSTIN", () => {
    const registered: TaxDetails = { ...held, gstRegistration: "registered" };
    expect(read({ registeredName: "Iron Temple Pvt Ltd", numbers: [gstin] }, "IN", registered)).toBe("registered");
    expect(read({ registeredName: null, numbers: [] }, "IN", registered)).toBeNull();
    expect(read({ registeredName: null, numbers: [gstin] }, "IN", { ...NO_TAX_DETAILS, gstRegistration: "not_registered" })).toBeNull();
    expect(read({ registeredName: null, numbers: [gstin] }, "IN", held)).toBeNull();
    expect(read({ registeredName: null, numbers: [gstin], gstRegistration: null }, "IN", registered)).toBeNull();
  });

  it("no other country keeps one", () => {
    for (const country of ["US", "CA", "GB", "AU", "ES", "JP"]) {
      expect(read({ registeredName: null, numbers: [], gstRegistration: "registered" }, country), country).toBeNull();
      expect(read({ registeredName: null, numbers: [] }, country, { ...NO_TAX_DETAILS, gstRegistration: "composition" }), country).toBeNull();
    }
  });
});

// ── The receipt, from its row ──

const NO_RUN = { series: null, paperNumber: null } as const;
const common = { number: 57, on: "2026-12-26", person: "Ravi Das", personDeleted: false, paidBy: null, paidByDeleted: false, currency: "INR", cancelled: false } as const;
const CGST = { name: "CGST", pcm: 2500, included: false, minor: 5000 };
const SGST = { name: "SGST", pcm: 2500, included: false, minor: 5000 };
const payment = (over: Partial<PaymentReceiptRow> = {}): PaymentReceiptRow => ({
  ...common,
  ...NO_RUN,
  kind: "payment",
  item: { name: "Monthly membership", covers: { from: "2026-12-26", to: "2027-01-25" }, part: false },
  amounts: { listedMinor: 200_000, discount: null, taxes: [CGST, SGST], totalMinor: 210_000 },
  joiningFeeMinor: 0,
  changeCredit: null,
  paidMinor: 210_000,
  method: "cash",
  balance: null,
  refunds: [],
  ...over,
});
const sale = (taxes: (typeof CGST)[], over: Partial<SaleReceiptRow> = {}): SaleReceiptRow => ({
  ...common,
  ...NO_RUN,
  kind: "sale",
  lines: [{ name: "Protein bar", quantity: 1, unitPriceMinor: 10_000, amounts: { listedMinor: 10_000, discount: null, taxes, totalMinor: 10_000 + taxes.reduce((n, t) => n + t.minor, 0) } }],
  totalMinor: 10_000 + taxes.reduce((n, t) => n + t.minor, 0),
  method: "cash",
  refunds: [],
  ...over,
});
const refund = (over: Partial<RefundReceiptRow> = {}): RefundReceiptRow => ({
  ...common,
  ...NO_RUN,
  number: 58,
  kind: "refund",
  forReceipt: 57,
  forOn: "2026-12-26",
  forSeries: null,
  forPaperNumber: null,
  item: { name: "Monthly membership", covers: null },
  refundedMinor: 105_000,
  method: "cash",
  taxes: [{ ...CGST, minor: 2500 }, { ...SGST, minor: 2500 }],
  ...over,
});
const GYM = { name: "Iron Temple", address: "GS Road, Guwahati" };
const registered: TaxDetails = { registeredName: "Iron Temple Fitness Pvt Ltd", numbers: [gstin], gstRegistration: "registered" };
const read = (row: Parameters<typeof receiptFromRow>[0], country: string | null, tax: TaxDetails = NO_TAX_DETAILS, links: ReceiptLinks = {}) => receiptSchema.parse(receiptFromRow(row, { ...GYM, country }, tax, links));
/** A sale or a payment and one refund of it, each read as its own receipt with the other linked, as the server reads
 *  them: what each paper is called at its own top, and what the other calls it. */
function pairOf(taken: { row: SaleReceiptRow | PaymentReceiptRow; tax: TaxDetails }, back: { row: RefundReceiptRow; tax: TaxDetails }, country: string) {
  const noted = { number: back.row.number, on: back.row.on, amountMinor: back.row.refundedMinor, series: back.row.series, paperNumber: back.row.paperNumber };
  const row = taken.row.kind === "sale" ? { ...taken.row, refunds: [{ ...noted, item: null }] } : { ...taken.row, refunds: [noted] };
  const first = read(row, country, taken.tax, { refunds: new Map([[back.row.number, back]]) });
  const second = read(back.row, country, back.tax, { original: { row, tax: taken.tax } });
  if (first.kind === "refund" || second.kind !== "refund") throw new Error("not a pair");
  return { taken: first.document, back: second.document, takenSaysBack: first.refunds[0]?.document, backSaysTaken: second.forDocument, backTaxes: second.taxes };
}

describe("the receipt, named and numbered as its country's law says", () => {
  it("India: a tax invoice by its own number, with the State of the GSTIN it was given under", () => {
    const paper = read(payment({ series: "INV", paperNumber: 12 }), "IN", registered);
    expect(paper).toMatchObject({ document: "tax_invoice", paper: "INV-12", number: 57, paidTaxes: [] });
    expect(paper.gym).toEqual({ ...GYM, registeredName: "Iron Temple Fitness Pvt Ltd", taxNumbers: [{ label: "GSTIN", value: GSTIN }], placeOfSupply: "Maharashtra (27)", note: null });
  });

  it("India: a bill of supply carries the law's sentence only for a composition business", () => {
    expect(read(sale([], { series: "BOS", paperNumber: 3 }), "IN", registered)).toMatchObject({ document: "bill_of_supply", paper: "BOS-3", gym: { note: null, placeOfSupply: "Maharashtra (27)" } });
    expect(read(sale([], { series: "BOS", paperNumber: 4 }), "IN", { ...registered, gstRegistration: "composition" })).toMatchObject({ document: "bill_of_supply", paper: "BOS-4", gym: { note: COMPOSITION_LINE } });
  });

  it("India: a credit note names the invoice it gives back for, its day, and the tax given back", () => {
    const note = read(refund({ series: "CN", paperNumber: 3, forSeries: "INV", forPaperNumber: 12 }), "IN", registered);
    expect(note).toMatchObject({ document: "credit_note", paper: "CN-3", forReceipt: 57, forDocument: "tax_invoice", forPaper: "INV-12", forOn: "2026-12-26", refundedMinor: 105_000 });
    if (note.kind !== "refund") throw new Error("not a refund");
    expect(note.taxes).toEqual([{ ...CGST, minor: 2500 }, { ...SGST, minor: 2500 }]);
    // The invoice notes it by the same name and number.
    const invoice = read(payment({ series: "INV", paperNumber: 12, refunds: [{ number: 58, on: "2026-12-27", amountMinor: 105_000, series: "CN", paperNumber: 3 }] }), "IN", registered);
    if (invoice.kind !== "payment") throw new Error("not a payment");
    expect(invoice.refunds).toEqual([{ number: 58, on: "2026-12-27", amountMinor: 105_000, document: "credit_note", paper: "CN-3" }]);
  });

  it("India: a paper with no run is a receipt as before, whatever the business is now, and its refund shows no tax", () => {
    expect(read(payment(), "IN", registered)).toMatchObject({ document: "receipt", paper: null, gym: { placeOfSupply: null, note: null } });
    expect(read(refund(), "IN", registered)).toMatchObject({ document: "receipt", paper: null, forDocument: "receipt", forPaper: null, taxes: [] });
  });

  it("India: each payment of a bill paid in parts says the tax inside its own money", () => {
    const part = read(payment({ series: "INV", paperNumber: 13, paidMinor: 105_000, balance: { paidBeforeMinor: 0, leftMinor: 105_000 } }), "IN", registered);
    if (part.kind !== "payment") throw new Error("not a payment");
    expect(part.paidTaxes).toEqual([{ ...CGST, minor: 2500 }, { ...SGST, minor: 2500 }]);
    // A bill of supply, and a tax invoice paid in one, say none.
    expect(read(payment({ series: "BOS", paperNumber: 1, paidMinor: 105_000, balance: { paidBeforeMinor: 0, leftMinor: 105_000 } }), "IN", registered)).toMatchObject({ paidTaxes: [] });
  });

  const HST = { name: "HST", pcm: 13_000, included: false, minor: 260 };
  const GST10 = { name: "GST", pcm: 10_000, included: true, minor: 100 };
  const abn: TaxDetails = { registeredName: null, numbers: [{ kind: "abn", label: null, value: "51 824 753 556", taxRateId: null }], gstRegistration: null };

  it("Canada: a refund that gives tax back is a credit note that shows it; one that gives none back stays a refund receipt", () => {
    const gst = [{ name: "GST", pcm: 5000, included: false, minor: 48 }];
    expect(read(refund({ taxes: gst, refundedMinor: 1000 }), "CA")).toMatchObject({ document: "credit_note", paper: null, taxes: gst, forDocument: "receipt", forOn: "2026-12-26" });
    expect(read(refund({ taxes: [] }), "CA")).toMatchObject({ document: "receipt", taxes: [] });
  });

  it("Australia: money back on a tax invoice, GST in it, by a business with its ABN, is an adjustment note", () => {
    const invoice = { row: sale([GST10]), tax: abn };
    expect(pairOf(invoice, { row: refund({ taxes: [GST10] }), tax: abn }, "AU")).toEqual({ taken: "tax_invoice", back: "adjustment_note", takenSaysBack: "adjustment_note", backSaysTaken: "tax_invoice", backTaxes: [GST10] });
    // No ABN on the refund's day, a tax that is not GST, or none: a refund receipt, with no tax said.
    expect(pairOf(invoice, { row: refund({ taxes: [GST10] }), tax: NO_TAX_DETAILS }, "AU")).toMatchObject({ back: "receipt", takenSaysBack: "receipt", backSaysTaken: "tax_invoice", backTaxes: [] });
    expect(pairOf(invoice, { row: refund({ taxes: [{ name: "Levy", pcm: 1000, included: true, minor: 10 }] }), tax: abn }, "AU")).toMatchObject({ back: "receipt", takenSaysBack: "receipt" });
    expect(pairOf(invoice, { row: refund({ taxes: [] }), tax: abn }, "AU")).toMatchObject({ back: "receipt", takenSaysBack: "receipt" });
  });

  // THE WORST THING HERE: one paper called two names, an adjustment note "for tax invoice #1" where #1 is headed
  // Receipt. Each case reads BOTH papers and expects what each is headed and what the other calls it to agree.
  it.each([
    // Australia: the sale was taken before the ABN was saved, and refunded after it.
    ["AU, a sale from before the ABN", "AU", { row: sale([GST10]), tax: NO_TAX_DETAILS }, { row: refund({ taxes: [GST10] }), tax: abn }, "receipt", "receipt"],
    // Australia: the first of two payments on a bill is a receipt (the one that finishes the bill is the tax invoice).
    ["AU, a part payment", "AU", { row: payment({ amounts: { listedMinor: 1100, discount: null, taxes: [GST10], totalMinor: 1100 }, paidMinor: 500, balance: { paidBeforeMinor: 0, leftMinor: 600 } }), tax: abn }, { row: refund({ taxes: [GST10] }), tax: abn }, "receipt", "receipt"],
    ["AU, the payment that finished the bill", "AU", { row: payment({ amounts: { listedMinor: 1100, discount: null, taxes: [GST10], totalMinor: 1100 }, paidMinor: 600, balance: { paidBeforeMinor: 500, leftMinor: 0 } }), tax: abn }, { row: refund({ taxes: [GST10] }), tax: abn }, "tax_invoice", "adjustment_note"],
    // Australia: the ABN was taken off between the sale and the refund.
    ["AU, the ABN taken off since", "AU", { row: sale([GST10]), tax: abn }, { row: refund({ taxes: [GST10] }), tax: NO_TAX_DETAILS }, "tax_invoice", "receipt"],
    // Canada: a towel with HST and an untaxed bar in one sale; the bar is given back, so no tax goes back.
    ["CA, the untaxed product of a taxed sale", "CA", { row: sale([HST], { lines: [...sale([HST]).lines, ...sale([]).lines] }), tax: NO_TAX_DETAILS }, { row: refund({ taxes: [] }), tax: NO_TAX_DETAILS }, "receipt", "receipt"],
    ["CA, the taxed product of that sale", "CA", { row: sale([HST], { lines: [...sale([HST]).lines, ...sale([]).lines] }), tax: NO_TAX_DETAILS }, { row: refund({ taxes: [HST] }), tax: NO_TAX_DETAILS }, "receipt", "credit_note"],
    // Australia: towel with GST and untaxed water; the water is given back.
    ["AU, the untaxed product of a tax invoice", "AU", { row: sale([GST10], { lines: [...sale([GST10]).lines, ...sale([]).lines] }), tax: abn }, { row: refund({ taxes: [] }), tax: abn }, "tax_invoice", "receipt"],
    ["IN, a credit note for a tax invoice", "IN", { row: sale([CGST], { series: "INV", paperNumber: 4 }), tax: registered }, { row: refund({ series: "CN", paperNumber: 2, forSeries: "INV", forPaperNumber: 4 }), tax: registered }, "tax_invoice", "credit_note"],
    // India: the business answered No since; money back on its tax invoice is a refund receipt that still says what it is for.
    ["IN, a tax invoice refunded once not registered", "IN", { row: sale([CGST], { series: "INV", paperNumber: 4 }), tax: registered }, { row: refund({ forSeries: "INV", forPaperNumber: 4 }), tax: NO_TAX_DETAILS }, "tax_invoice", "receipt"],
    ["US", "US", { row: sale([HST]), tax: NO_TAX_DETAILS }, { row: refund({ taxes: [HST] }), tax: NO_TAX_DETAILS }, "receipt", "receipt"],
  ] as const)("a paper has one name, at its own top and on the paper that names it: %s", (_name, country, taken, back, takenIs, backIs) => {
    const pair = pairOf(taken, back, country);
    expect([pair.taken, pair.back]).toEqual([takenIs, backIs]);
    expect(pair.takenSaysBack).toBe(pair.back);
    expect(pair.backSaysTaken).toBe(pair.taken);
  });

  it("a paper read with no other row beside it (the member's app) is named by the run its row keeps", () => {
    expect(read(refund({ taxes: [GST10] }), "AU", abn)).toMatchObject({ document: "receipt", forDocument: "receipt" });
    const sold = read(sale([GST10], { refunds: [{ number: 58, on: "2026-12-27", amountMinor: 500, item: null, ...NO_RUN }] }), "AU", abn);
    expect(sold).toMatchObject({ document: "tax_invoice", refunds: [{ document: "receipt" }] });
  });

  it("the United States, the United Kingdom, Ireland, France and Japan: a receipt and a refund receipt, with no tax said on the refund", () => {
    for (const country of ["US", "GB", "IE", "FR", "JP", null]) {
      expect(read(payment(), country), String(country)).toMatchObject({ document: "receipt", paper: null, paidTaxes: [], gym: { placeOfSupply: null, note: null } });
      expect(read(refund(), country), String(country)).toMatchObject({ document: "receipt", paper: null, taxes: [], forDocument: "receipt" });
    }
  });

  it("Spain: a receipt and its refund keep their names and carry their own numbers", () => {
    expect(read(sale([], { series: "F", paperNumber: 9 }), "ES")).toMatchObject({ document: "receipt", paper: "F-9" });
    expect(read(refund({ series: "R", paperNumber: 2, forSeries: "F", forPaperNumber: 9 }), "ES")).toMatchObject({ document: "receipt", paper: "R-2", forPaper: "F-9", forDocument: "receipt", taxes: [] });
  });
});

describe("the member's app reads the receipt it always has", () => {
  // The fields a build already on a phone knows: it refuses a receipt holding any other.
  const COMMON = ["kind", "number", "gym", "on", "person", "personDeleted", "paidBy", "paidByDeleted", "by", "currency", "cancelled"];
  const sorted = (keys: string[]) => [...keys].sort();

  it("the business's tax details go out in the shape it knows, with India's answer never inside them", () => {
    // An app built since 30a-i reads this object strictly: one more field and it refuses its whole list of businesses.
    expect(sorted(Object.keys(taxDetailsSent(registered)))).toEqual(["numbers", "registeredName"]);
    expect(taxDetailsSentSchema.safeParse(taxDetailsSent(registered)).success).toBe(true);
    expect(taxDetailsSentSchema.safeParse(registered).success).toBe(false);
  });

  it("nothing 30a-ii added reaches it: a tax invoice, a credit note and a sale with a refund", () => {
    const invoice = receiptForPhone(read(payment({ series: "INV", paperNumber: 12, paidMinor: 105_000, balance: { paidBeforeMinor: 0, leftMinor: 105_000 }, refunds: [{ number: 58, on: "2026-12-27", amountMinor: 1000, series: "CN", paperNumber: 3 }] }), "IN", registered));
    expect(sorted(Object.keys(invoice))).toEqual(sorted([...COMMON, "item", "amounts", "joiningFeeMinor", "changeCredit", "paidMinor", "method", "balance", "refunds"]));
    expect(invoice.gym).toEqual(GYM);
    expect(invoice.kind === "payment" ? invoice.refunds : null).toEqual([{ number: 58, on: "2026-12-27", amountMinor: 1000 }]);

    const note = receiptForPhone(read(refund({ series: "CN", paperNumber: 3, forSeries: "INV", forPaperNumber: 12 }), "IN", registered));
    expect(sorted(Object.keys(note))).toEqual(sorted([...COMMON, "forReceipt", "item", "refundedMinor", "method"]));

    const sold = receiptForPhone(read(sale([CGST], { series: "INV", paperNumber: 14, refunds: [{ number: 59, on: "2026-12-27", amountMinor: 500, item: "Protein bar", series: "CN", paperNumber: 4 }] }), "IN", registered));
    expect(sorted(Object.keys(sold))).toEqual(sorted([...COMMON, "lines", "totalMinor", "method", "refunds"]));
    expect(sold.kind === "sale" ? sold.refunds : null).toEqual([{ number: 59, on: "2026-12-27", amountMinor: 500, item: "Protein bar" }]);
  });
});
