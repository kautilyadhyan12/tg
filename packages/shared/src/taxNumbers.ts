// A BUSINESS'S OWN TAX NUMBERS ON ITS RECEIPTS (spec Part 3 §14.9; ROADMAP Stage 2 item 30a-i).
//
// Up to three, each of a kind its country has, typed in Settings beside the postal address, with the name the
// business is registered under where that is not the name on its door. A receipt keeps the ones the business had on
// its day (`gym_tax_details`). A number is printed as it was typed: only India's GSTIN is judged, by its State and its
// check character, since a rule nobody has verified would refuse a real number. A person's Social Security number is
// refused, so it is never printed on a receipt (Kd, 2026-12-25).
import { z } from "zod";
import type { SupportedCountry } from "./orgs.js";
import { VISIBLE_TEXT } from "./visibleText.js";

/** How many a business can have: Canada's three, with room for no more on a receipt. */
export const TAX_NUMBERS_MAX = 3;
export const TAX_NUMBER_MAX = 30;
export const TAX_NUMBER_LABEL_MAX = 30;
export const REGISTERED_NAME_MAX = 120;

export const TAX_NUMBER_KINDS = ["us_tax_id", "gst_hst", "qst", "pst", "vat", "nif", "abn", "jp_registration", "gstin", "other"] as const;
export type TaxNumberKind = (typeof TAX_NUMBER_KINDS)[number];

/** Each kind as a receipt and Settings name it; `other` has the name the business typed. */
const KIND_LABELS: Readonly<Record<Exclude<TaxNumberKind, "other">, string>> = {
  us_tax_id: "Tax ID",
  gst_hst: "GST/HST number",
  qst: "QST number",
  pst: "PST number",
  vat: "VAT number",
  nif: "NIF",
  abn: "ABN",
  jp_registration: "Registration number",
  gstin: "GSTIN",
};

/** What a business in each country picks from, the usual one first. A total Record: a country added to the list
 *  without its own does not compile. */
const COUNTRY_KINDS: Readonly<Record<SupportedCountry, readonly TaxNumberKind[]>> = {
  US: ["us_tax_id", "other"],
  CA: ["gst_hst", "qst", "pst", "other"],
  GB: ["vat", "other"],
  IE: ["vat", "other"],
  FR: ["vat", "other"],
  ES: ["nif", "vat", "other"],
  AU: ["abn", "other"],
  JP: ["jp_registration", "other"],
  IN: ["gstin", "other"],
};

const isServed = (code: string): code is SupportedCountry => Object.hasOwn(COUNTRY_KINDS, code);
const countryOf = (country: string | null | undefined): SupportedCountry | null => {
  const code = (country ?? "").trim().toUpperCase();
  return isServed(code) ? code : null;
};

export function taxNumberKindsFor(country: string | null | undefined): readonly TaxNumberKind[] {
  const known = countryOf(country);
  return known === null ? ["other"] : COUNTRY_KINDS[known];
}

/** The number a receipt that charges tax should show in this country, or null where the law asks for none: the
 *  United States has no national sales tax and no number a receipt must print. */
export function taxNumberAskedIn(country: string | null | undefined): Exclude<TaxNumberKind, "other"> | null {
  const known = countryOf(country);
  if (known === null || known === "US") return null;
  const [first] = COUNTRY_KINDS[known];
  return first === undefined || first === "other" ? null : first;
}

export const taxNumberKindLabel = (kind: TaxNumberKind): string => (kind === "other" ? "Another number" : KIND_LABELS[kind]);

/** "your GSTIN", "your registration number": a kind inside a sentence. */
export const taxNumberInSentence = (kind: Exclude<TaxNumberKind, "other">): string =>
  kind === "jp_registration" ? "registration number" : KIND_LABELS[kind];

/** One number as it is kept: `label` is the business's own name for one of another kind, and null for the rest. */
export const taxNumberSchema = z
  .object({
    kind: z.enum(TAX_NUMBER_KINDS),
    label: z.string().min(1).max(TAX_NUMBER_LABEL_MAX).regex(VISIBLE_TEXT).nullable(),
    value: z.string().min(1).max(TAX_NUMBER_MAX).regex(VISIBLE_TEXT),
  })
  .strict()
  .refine((n) => (n.kind === "other") === (n.label !== null), "label_only_for_other");
export type TaxNumber = z.infer<typeof taxNumberSchema>;

export const taxDetailsSchema = z
  .object({
    /** The name the business is registered under; null where it typed none. */
    registeredName: z.string().min(1).max(REGISTERED_NAME_MAX).regex(VISIBLE_TEXT).nullable(),
    numbers: z.array(taxNumberSchema).max(TAX_NUMBERS_MAX),
  })
  .strict();
export type TaxDetails = z.infer<typeof taxDetailsSchema>;
export const NO_TAX_DETAILS: TaxDetails = { registeredName: null, numbers: [] };

/** As they are sent: loose, so what is wrong with one is said in a sentence (`readTaxDetails`). */
export const taxDetailsRequestSchema = z
  .object({
    registeredName: z.string().max(REGISTERED_NAME_MAX * 2).nullable(),
    numbers: z
      .array(z.object({ kind: z.enum(TAX_NUMBER_KINDS), label: z.string().max(TAX_NUMBER_LABEL_MAX * 2).nullable(), value: z.string().max(TAX_NUMBER_MAX * 2) }).strict())
      .max(TAX_NUMBERS_MAX),
  })
  .strict();
export type TaxDetailsRequest = z.infer<typeof taxDetailsRequestSchema>;

/** A number as a receipt prints it: "GST/HST number 123456789 RT0001". */
export const taxNumberLabel = (n: TaxNumber): string => (n.kind === "other" ? (n.label ?? "") : KIND_LABELS[n.kind]);

// ── What is refused ─────────────────────────────────────────────────────────

/** One line, plain hyphens and digits: a number copied from a certificate can carry a long dash or a wide digit. */
const oneLine = (text: string): string =>
  text
    .normalize("NFKC")
    .replace(/[\u2010-\u2015\u2212]/g, "-")
    .replace(/\s+/gu, " ")
    .trim();

/** The States and Territories a GSTIN can begin with, from the government's own list
 *  (einvoice1.gst.gov.in, Master Codes, read 2026-12-25), and 99, the Centre's. */
const GSTIN_STATES: ReadonlySet<string> = new Set([
  ...Array.from({ length: 38 }, (_, i) => String(i + 1).padStart(2, "0")).filter((code) => code !== "28"),
  "97",
  "99",
]);
const GSTIN_CHARACTERS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";

/** A GSTIN's last character, worked out from the fourteen before it: each times 1 and 2 in turn, its quotient and
 *  remainder by 36 added up, and what is left to the next 36 (checked against companies' published numbers). */
function gstinCheckCharacter(first14: string): string | null {
  let sum = 0;
  for (const [i, ch] of Array.from(first14).entries()) {
    const value = GSTIN_CHARACTERS.indexOf(ch);
    if (value < 0) return null;
    const product = value * (i % 2 === 0 ? 1 : 2);
    sum += Math.floor(product / 36) + (product % 36);
  }
  return GSTIN_CHARACTERS[(36 - (sum % 36)) % 36] ?? null;
}

export function isGstin(text: string): boolean {
  if (!/^[0-9A-Z]{15}$/.test(text)) return false;
  return GSTIN_STATES.has(text.slice(0, 2)) && gstinCheckCharacter(text.slice(0, 14)) === text.charAt(14);
}

/** A Social Security number (or an ITIN, which is written the same way): three digits, two, four. */
const THREE_TWO_FOUR = /(?<!\d)\d{3}[ ./-]+\d{2}[ ./-]+\d{4}(?!\d)/;
/** Nine digits in one run, or cut only where a Social Security number's last cut is. */
const NINE_DIGITS = /^\D*(?:\d{9}|\d{5}[ ./-]+\d{4})\D*$/;
const SOCIAL_SECURITY_WORDS = /(?<![a-z])(?:ssn|itin|social\s+security)(?![a-z])/i;

/** Whether this could be a person's Social Security number. In the United States nine digits in one run could be, or
 *  an EIN: an EIN is typed with its hyphen, 12-3456789. Elsewhere nine digits are a VAT or business number. */
function couldBeSocialSecurity(label: string, value: string, country: string | null | undefined): "is" | "nine" | null {
  if (THREE_TWO_FOUR.test(value) || SOCIAL_SECURITY_WORDS.test(`${label} ${value}`)) return "is";
  return countryOf(country) === "US" && NINE_DIGITS.test(value) ? "nine" : null;
}

export type TaxDetailsProblem =
  | "registered_name"
  | "number_missing"
  | "label_missing"
  | "label_too_long"
  | "number_characters"
  | "gstin_wrong"
  | "social_security"
  | "nine_digits"
  | "number_twice"
  | "kind_not_here";

export const TAX_DETAILS_WORDS: Readonly<Record<TaxDetailsProblem, string>> = {
  registered_name: `Your registered name can have up to ${String(REGISTERED_NAME_MAX)} characters.`,
  number_missing: "Type the number, or remove it.",
  label_missing: "Type what this number is called, for example Business license.",
  label_too_long: `The name of a number can have up to ${String(TAX_NUMBER_LABEL_MAX)} characters.`,
  number_characters: `A tax number can have up to ${String(TAX_NUMBER_MAX)} letters and numbers. Spaces, hyphens, full stops and slashes are fine.`,
  gstin_wrong: "This GSTIN isn't right. Check all 15 letters and numbers against your GST certificate.",
  social_security: "This looks like a Social Security number. It must never be on a receipt. Use your EIN, for example 12-3456789, or leave this out.",
  nine_digits: "Nine digits with no hyphen could be a Social Security number. Type your EIN with its hyphen, for example 12-3456789, or leave this out.",
  number_twice: "You've added this number twice. Remove one of them.",
  kind_not_here: "That kind of number isn't used in your country. Choose another.",
};

/** WHAT WAS TYPED, AS IT IS KEPT, or what is wrong with it: `index` is the number it is about, null for the
 *  registered name. `held`: what the business has now, so a number of another country's kind saved before it changed
 *  country can stay. The page asks this before it saves, and the server asks it again. */
export function readTaxDetails(
  typed: TaxDetailsRequest,
  country: string | null | undefined,
  held: TaxDetails = NO_TAX_DETAILS,
): { ok: true; details: TaxDetails } | { ok: false; index: number | null; problem: TaxDetailsProblem } {
  const registeredName = typed.registeredName === null ? "" : oneLine(typed.registeredName);
  if (Array.from(registeredName).length > REGISTERED_NAME_MAX || !VISIBLE_TEXT.test(registeredName)) return { ok: false, index: null, problem: "registered_name" };
  const kinds = taxNumberKindsFor(country);
  const numbers: TaxNumber[] = [];
  for (const [index, n] of typed.numbers.entries()) {
    const wrong = (problem: TaxDetailsProblem) => ({ ok: false, index, problem }) as const;
    const label = n.kind === "other" ? oneLine(n.label ?? "") : "";
    // A GSTIN is one word, in capitals: a space or a hyphen in it was only for reading.
    const value = n.kind === "gstin" ? oneLine(n.value).replace(/[ -]/g, "").toUpperCase() : oneLine(n.value);
    if (n.kind === "other" && label === "") return wrong("label_missing");
    if (Array.from(label).length > TAX_NUMBER_LABEL_MAX || !VISIBLE_TEXT.test(label)) return wrong("label_too_long");
    if (value === "") return wrong("number_missing");
    if (value.length > TAX_NUMBER_MAX || !/^[A-Za-z0-9 ./-]+$/.test(value) || !/[A-Za-z0-9]/.test(value)) return wrong("number_characters");
    const social = couldBeSocialSecurity(label, value, country);
    if (social !== null) return wrong(social === "is" ? "social_security" : "nine_digits");
    if (n.kind === "gstin" && !isGstin(value)) return wrong("gstin_wrong");
    const kept: TaxNumber = { kind: n.kind, label: n.kind === "other" ? label : null, value };
    if (!kinds.includes(n.kind) && !held.numbers.some((h) => sameNumber(h, kept))) return wrong("kind_not_here");
    if (numbers.some((other) => sameNumber(other, kept))) return wrong("number_twice");
    numbers.push(kept);
  }
  return { ok: true, details: { registeredName: registeredName === "" ? null : registeredName, numbers } };
}

const sameNumber = (a: TaxNumber, b: TaxNumber): boolean => a.kind === b.kind && a.label === b.label && a.value === b.value;

export const sameTaxDetails = (a: TaxDetails, b: TaxDetails): boolean =>
  a.registeredName === b.registeredName &&
  a.numbers.length === b.numbers.length &&
  a.numbers.every((n, i) => {
    const other = b.numbers[i];
    return other !== undefined && sameNumber(n, other);
  });
