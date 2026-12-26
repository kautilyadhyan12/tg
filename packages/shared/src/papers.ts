// WHAT A PAPER IS CALLED AND NUMBERED BY, WHERE A COUNTRY'S LAW SAYS (spec Part 3 §14.9; ROADMAP Stage 2 item 30a-ii).
//
// India (CGST Rules 46, 49 and 53): a registered business's paper that charges GST is a tax invoice, one that charges
// none a bill of supply, and so is every paper of a business in the composition scheme; a refund of a tax invoice is a
// credit note. Each has a run of numbers of its own with none skipped. Spain (Real Decreto 1619/2012, artículo 6.1.a):
// numbers in each run follow one another, and refunds have a run of their own. Canada (Credit Note and Debit Note
// Information (GST/HST) Regulations, section 3): a refund of tax is a credit note that says so and shows the tax.
// Australia: a refund of a tax invoice is an adjustment note. Everywhere else a receipt stays a receipt, with the
// business's one count. Pure: the server asks these as it writes a row and as it reads one.
import { z } from "zod";

export const GST_REGISTRATIONS = ["registered", "composition", "not_registered"] as const;
export const gstRegistrationSchema = z.enum(GST_REGISTRATIONS);
export type GstRegistration = z.infer<typeof gstRegistrationSchema>;

/** The three, as the Taxes box says them once answered: what the business is, and what its customers are given. */
export const GST_REGISTRATION_WORDS: Readonly<Record<GstRegistration, { name: string; line: string }>> = {
  registered: { name: "Registered for GST", line: "Your customers get a tax invoice." },
  composition: { name: "Registered for GST under the composition scheme", line: "Your customers get a bill of supply." },
  not_registered: { name: "Not registered for GST", line: "Your customers get a receipt." },
};

/** Printed at the top of a composition business's bill of supply (CGST Rule 5(1)(f)). */
export const COMPOSITION_LINE = "Composition taxable person, not eligible to collect tax on supplies";

/** A run of numbers: tax invoices, bills of supply, credit notes; Spain's receipts and its refunds. */
export const PAPER_SERIES = ["INV", "BOS", "CN", "F", "R"] as const;
export const paperSeriesSchema = z.enum(PAPER_SERIES);
export type PaperSeries = z.infer<typeof paperSeriesSchema>;

/** "INV-12": at most sixteen characters, letters, digits and a hyphen (Rule 46(b)). */
export const paperLabel = (series: PaperSeries, number: number): string => `${series}-${String(number)}`;
export const paperLabelSchema = z.string().regex(/^[A-Z]{1,3}-[1-9][0-9]{0,9}$/).max(16);

export interface PaperBusiness {
  country: string | null;
  /** India's pick; null where the business made none. */
  registration: GstRegistration | null;
  /** Whether it holds its own tax number (its GSTIN, its NIF). */
  hasOwnNumber: boolean;
}

/** THE RUN A NEW PAPER TAKES ITS NUMBER FROM, or null where it has only the business's one count.
 *  `taken`: a sale or a payment, and whether it charged any tax. `back`: a refund, and the run of the paper it gives
 *  back for (null where that had none). */
export function paperSeriesFor(business: PaperBusiness, paper: { what: "taken"; chargesTax: boolean } | { what: "back"; of: PaperSeries | null }): PaperSeries | null {
  const country = (business.country ?? "").trim().toUpperCase();
  if (country === "IN") {
    if (!business.hasOwnNumber || business.registration === null || business.registration === "not_registered") return null;
    if (paper.what === "back") return paper.of === "INV" ? "CN" : null;
    return business.registration === "registered" && paper.chargesTax ? "INV" : "BOS";
  }
  if (country === "ES") {
    if (paper.what === "back") return paper.of === "F" ? "R" : null;
    return business.hasOwnNumber ? "F" : null;
  }
  return null;
}

export const PAPER_DOCUMENTS = ["receipt", "tax_invoice", "bill_of_supply", "credit_note", "adjustment_note"] as const;
export type PaperDocument = (typeof PAPER_DOCUMENTS)[number];

/** What a paper is called, at its top. A refund with no name of its own is a refund receipt. */
export function paperDocumentName(document: PaperDocument, refund: boolean): string {
  if (document === "tax_invoice") return "Tax invoice";
  if (document === "bill_of_supply") return "Bill of supply";
  if (document === "credit_note") return "Credit note";
  if (document === "adjustment_note") return "Adjustment note";
  return refund ? "Refund receipt" : "Receipt";
}

/** A tax as a paper names it. */
export interface PaperTax {
  name: string | null;
  pcm: number;
  included: boolean;
  minor: number;
}

/** THE TAX IN A PART OF A PAPER'S MONEY: of a bill or a sale line that came to `totalMinor` with `taxes`, the share of
 *  each tax in `partMinor` of it, a refund or one payment of several. `beforeMinor` is the money of the parts before
 *  this one: a part holds the tax up to and including itself, less the tax up to the parts before it, each rounded to
 *  the nearest unit, half up. So the parts of a whole add up to exactly its tax, however many they are; all of it back
 *  is all of each tax, and nothing is none. The money before a part is never taken for more than the whole less that
 *  part: whatever the caller counted, this part's money is inside the whole. */
export function taxesInPart(taxes: readonly PaperTax[], totalMinor: number, partMinor: number, beforeMinor = 0): PaperTax[] {
  if (!Number.isSafeInteger(totalMinor) || !Number.isSafeInteger(partMinor) || !Number.isSafeInteger(beforeMinor) || totalMinor <= 0 || partMinor <= 0 || beforeMinor < 0) return [];
  const before = Math.min(beforeMinor, Math.max(0, totalMinor - partMinor));
  const upTo = (tax: number, money: number): number => Math.floor((2 * tax * Math.min(money, totalMinor) + totalMinor) / (2 * totalMinor));
  return taxes
    .filter((t) => t.minor > 0)
    .map((t) => ({ ...t, minor: upTo(t.minor, before + partMinor) - upTo(t.minor, before) }))
    .filter((t) => t.minor > 0);
}

/** India's States and Union Territories by the two digits a GSTIN begins with (the GST system's master codes; names
 *  checked against a published copy, 2026-12-26). 25 is Daman and Diu's from before 2020. 99, the Centre's, is no place. */
const GST_STATES: Readonly<Record<string, string>> = {
  "01": "Jammu and Kashmir",
  "02": "Himachal Pradesh",
  "03": "Punjab",
  "04": "Chandigarh",
  "05": "Uttarakhand",
  "06": "Haryana",
  "07": "Delhi",
  "08": "Rajasthan",
  "09": "Uttar Pradesh",
  "10": "Bihar",
  "11": "Sikkim",
  "12": "Arunachal Pradesh",
  "13": "Nagaland",
  "14": "Manipur",
  "15": "Mizoram",
  "16": "Tripura",
  "17": "Meghalaya",
  "18": "Assam",
  "19": "West Bengal",
  "20": "Jharkhand",
  "21": "Odisha",
  "22": "Chhattisgarh",
  "23": "Madhya Pradesh",
  "24": "Gujarat",
  "25": "Daman and Diu",
  "26": "Dadra and Nagar Haveli and Daman and Diu",
  "27": "Maharashtra",
  "29": "Karnataka",
  "30": "Goa",
  "31": "Lakshadweep",
  "32": "Kerala",
  "33": "Tamil Nadu",
  "34": "Puducherry",
  "35": "Andaman and Nicobar Islands",
  "36": "Telangana",
  "37": "Andhra Pradesh",
  "38": "Ladakh",
  "97": "Other Territory",
};

/** "Assam (18)": the State a GSTIN is registered in, where the business's service is given; null for none known. */
export function placeOfSupply(gstin: string | null | undefined): string | null {
  const code = (gstin ?? "").trim().slice(0, 2);
  return Object.hasOwn(GST_STATES, code) ? `${GST_STATES[code] ?? ""} (${code})` : null;
}
