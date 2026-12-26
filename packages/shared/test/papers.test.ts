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
  taxesInPart,
  type PaperBusiness,
  type PaymentReceiptRow,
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

  it("the parts of a bill paid in three never hold more tax than the bill, within a unit a part", () => {
    for (const [total, tax] of [[210_000, 10_000], [5413, 413], [999, 91], [100_001, 4762]] as const) {
      const parts = [Math.floor(total / 3), Math.floor(total / 3), total - 2 * Math.floor(total / 3)];
      const sum = parts.reduce((n, part) => n + (taxesInPart([{ name: "GST", pcm: 5000, included: true, minor: tax }], total, part)[0]?.minor ?? 0), 0);
      expect(Math.abs(sum - tax), `${String(total)} ${String(tax)}`).toBeLessThanOrEqual(1);
    }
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
const read = (row: Parameters<typeof receiptFromRow>[0], country: string | null, tax: TaxDetails = NO_TAX_DETAILS) => receiptSchema.parse(receiptFromRow(row, { ...GYM, country }, tax));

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

  it("Canada: a refund that gives tax back is a credit note that shows it; one that gives none back stays a refund receipt", () => {
    const gst = [{ name: "GST", pcm: 5000, included: false, minor: 48 }];
    expect(read(refund({ taxes: gst, refundedMinor: 1000 }), "CA")).toMatchObject({ document: "credit_note", paper: null, taxes: gst, forDocument: "receipt", forOn: "2026-12-26" });
    expect(read(refund({ taxes: [] }), "CA")).toMatchObject({ document: "receipt", taxes: [] });
    // The receipt it was given back for calls it the same.
    const original = read(sale([{ name: "GST", pcm: 5000, included: false, minor: 500 }], { refunds: [{ number: 58, on: "2026-12-27", amountMinor: 1000, item: null, ...NO_RUN }] }), "CA");
    if (original.kind !== "sale") throw new Error("not a sale");
    expect(original.refunds[0]).toMatchObject({ document: "credit_note", paper: null });
    const untaxed = read(sale([], { refunds: [{ number: 58, on: "2026-12-27", amountMinor: 1000, item: null, ...NO_RUN }] }), "CA");
    if (untaxed.kind !== "sale") throw new Error("not a sale");
    expect(untaxed.refunds[0]).toMatchObject({ document: "receipt" });
  });

  it("Australia: a refund of GST by a business with its ABN is an adjustment note for a tax invoice", () => {
    const abn: TaxDetails = { registeredName: null, numbers: [{ kind: "abn", label: null, value: "51 824 753 556", taxRateId: null }], gstRegistration: null };
    const gst = [{ name: "GST", pcm: 10_000, included: true, minor: 100 }];
    expect(read(refund({ taxes: gst }), "AU", abn)).toMatchObject({ document: "adjustment_note", forDocument: "tax_invoice", taxes: gst });
    expect(read(refund({ taxes: gst }), "AU")).toMatchObject({ document: "receipt", taxes: [] });
    expect(read(refund({ taxes: [{ name: "Levy", pcm: 1000, included: true, minor: 10 }] }), "AU", abn)).toMatchObject({ document: "receipt", taxes: [] });
    const original = read(sale(gst, { refunds: [{ number: 58, on: "2026-12-27", amountMinor: 500, item: null, ...NO_RUN }] }), "AU", abn);
    if (original.kind !== "sale") throw new Error("not a sale");
    expect(original).toMatchObject({ document: "tax_invoice", refunds: [{ document: "adjustment_note" }] });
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
