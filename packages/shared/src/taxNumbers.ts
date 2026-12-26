// A BUSINESS'S OWN TAX NUMBERS ON ITS RECEIPTS (spec Part 3 §14.9; ROADMAP Stage 2 item 30a-i).
//
// THREE KINDS OF NUMBER, AND NO OTHER (Kd, 2026-12-26). The business's own tax number (`ownNumberOf`): one, of its
// country's kind, with or without a tax, at the top of every receipt. A tax's number (`numberOfTax`): the business's own
// where the country puts the tax under that registration (India's CGST and SGST have one GSTIN), else one by the tax's
// own name, which goes with the tax when it is renamed or removed (`followTaxes`). A licence number
// (`licenceNumbersOf`): a name and a number that are no tax's and stay so whatever they are called. Beside them, the
// name the business is registered under where that is not the name on its door. A receipt keeps the
// ones the business had on its day (`gym_tax_details`). A number is printed as it was typed: only India's GSTIN is
// judged, by its State and its check character, since a rule nobody has verified would refuse a real number. A person's
// Social Security number is refused, so it is never printed on a receipt (Kd, 2026-12-25).
import { z } from "zod";
import type { SupportedCountry } from "./orgs.js";
import { gstRegistrationSchema, type GstRegistration } from "./papers.js";
import { VISIBLE_TEXT } from "./visibleText.js";

/** How many a business can keep in all: more than its own, one for each of its ten taxes and its licence numbers. */
export const TAX_NUMBERS_MAX = 20;
export const LICENCE_NUMBERS_MAX = 5;
export const TAX_NUMBER_MAX = 30;
/** The longest name typed for a number. A tax's own is its name and " number", so one kept can be longer. */
export const TAX_NUMBER_LABEL_MAX = 30;
const KEPT_LABEL_MAX = 40;
export const REGISTERED_NAME_MAX = 120;

export const TAX_NUMBER_KINDS = ["us_tax_id", "gst_hst", "qst", "pst", "vat", "nif", "abn", "jp_registration", "gstin", "other"] as const;
export type TaxNumberKind = (typeof TAX_NUMBER_KINDS)[number];

/** Each kind as a receipt and the Taxes box name it; `other` has the name the business typed. */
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

/** The tax a business in each country charges, by the name its tax office uses (18b-iv):
 *  what the tax box suggests, never a rate. A total Record, so a country added to the list
 *  without its tax name does not compile. */
const COUNTRY_TAX_NAME: Readonly<Record<SupportedCountry, string>> = {
  US: "Sales tax",
  GB: "VAT",
  IE: "VAT",
  FR: "VAT",
  ES: "VAT",
  IN: "GST",
  AU: "GST",
  CA: "GST",
  JP: "Consumption tax",
};

const isServed = (code: string): code is SupportedCountry => Object.hasOwn(COUNTRY_KINDS, code);
const countryOf = (country: string | null | undefined): SupportedCountry | null => {
  const code = (country ?? "").trim().toUpperCase();
  return isServed(code) ? code : null;
};

/** The tax name a gym in this country is offered; null with no country, or one not served. */
export function taxNameForCountry(country: string | null): string | null {
  const known = countryOf(country);
  return known === null ? null : COUNTRY_TAX_NAME[known];
}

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

/** "your GSTIN", "your registration number": a kind inside a sentence. */
export const taxNumberInSentence = (kind: Exclude<TaxNumberKind, "other">): string =>
  kind === "jp_registration" ? "registration number" : KIND_LABELS[kind];

/** One number as it is kept: `label` is what one of another kind is called, and null for the rest. `taxRateId`: the one tax
 *  whose own number this is, called by that tax's name; null for a kind of the country's and for a number that is no
 *  tax's. */
export const taxNumberSchema = z
  .object({
    kind: z.enum(TAX_NUMBER_KINDS),
    label: z.string().min(1).max(KEPT_LABEL_MAX).regex(VISIBLE_TEXT).nullable(),
    value: z.string().min(1).max(TAX_NUMBER_MAX).regex(VISIBLE_TEXT),
    taxRateId: z.uuid().nullable().default(null),
  })
  .strict()
  .refine((n) => (n.kind === "other") === (n.label !== null), "label_only_for_other")
  .refine((n) => n.kind === "other" || n.taxRateId === null, "tax_only_for_other");
export type TaxNumber = z.infer<typeof taxNumberSchema>;

export const taxDetailsSchema = z
  .object({
    /** The name the business is registered under; null where it typed none. */
    registeredName: z.string().min(1).max(REGISTERED_NAME_MAX).regex(VISIBLE_TEXT).nullable(),
    numbers: z.array(taxNumberSchema).max(TAX_NUMBERS_MAX),
    /** India only (30a-ii): how the business is registered for GST, which names and numbers its papers; null where it
     *  has not said, and everywhere else. */
    gstRegistration: gstRegistrationSchema.nullable().default(null),
  })
  .strict();
export type TaxDetails = z.infer<typeof taxDetailsSchema>;
/** AS THEY ARE SENT to a console or a phone, in the shape 30a-i gave them. An app already on a phone reads this object
 *  strictly and refuses one with a field it does not know, so India's pick is sent beside it (`gstRegistration` on the
 *  business), never inside it. */
export const taxDetailsSentSchema = z
  .object({ registeredName: z.string().min(1).max(REGISTERED_NAME_MAX).regex(VISIBLE_TEXT).nullable(), numbers: z.array(taxNumberSchema).max(TAX_NUMBERS_MAX) })
  .strict();
export type TaxDetailsSent = z.infer<typeof taxDetailsSentSchema>;
export const taxDetailsSent = (details: TaxDetails): TaxDetailsSent => ({ registeredName: details.registeredName, numbers: details.numbers });
export const NO_TAX_DETAILS: TaxDetails = { registeredName: null, numbers: [], gstRegistration: null };
/** Tax details as they are compared and judged against: with no pick said, none. */
export type HeldTaxDetails = Pick<TaxDetails, "registeredName" | "numbers"> & { gstRegistration?: GstRegistration | null };

/** As they are typed: loose, so what is wrong with one is said in a sentence (`readTaxDetails`). */
const typedNumberSchema = z
  .object({
    kind: z.enum(TAX_NUMBER_KINDS),
    label: z.string().max(TAX_NUMBER_LABEL_MAX * 2).nullable(),
    value: z.string().max(TAX_NUMBER_MAX * 2),
    taxRateId: z.uuid().nullable().default(null),
  })
  .strict();
const typedDetailsSchema = z
  .object({
    registeredName: z.string().max(REGISTERED_NAME_MAX * 2).nullable(),
    numbers: z.array(typedNumberSchema).max(TAX_NUMBERS_MAX),
    /** Left out by a form that does not ask it: what the business has stays. */
    gstRegistration: gstRegistrationSchema.nullable().optional(),
  })
  .strict();
export type TypedTaxDetails = z.input<typeof typedDetailsSchema>;

/** As they are sent: all of them as they are to be, with `was`, the ones the page was showing. They are typed on three
 *  pages, so a save from a page that had not seen the newest is refused and never puts older ones back. */
export const taxDetailsRequestSchema = typedDetailsSchema.extend({ was: taxDetailsSchema }).strict();
export type TaxDetailsRequest = z.infer<typeof taxDetailsRequestSchema>;

/** A number as a receipt prints it: "GST/HST number 123456789 RT0001". */
export const taxNumberLabel = (n: TaxNumber): string => (n.kind === "other" ? (n.label ?? "") : KIND_LABELS[n.kind]);

// ── A tax and its number ────────────────────────────────────────────────────

/** A tax rate, as far as its number goes. */
export interface NamedTax {
  id: string;
  name: string;
}

const lower = (words: string): string => words.trim().toLowerCase();
/** A name as it is compared: small letters, no accents, "V.A.T." as "vat", and only its letters and digits, in words;
 *  a rate written against the name is a word of its own ("GST18%" is "gst" and "18"). */
const plain = (name: string): string[] =>
  name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/(?<=\p{L})\.(?=\p{L}|\s|$)/gu, "")
    .replace(/(?<=\p{L})(?=\d)|(?<=\d)(?=\p{L})/gu, " ")
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w !== "");
/** The words a tax of each registration is called by, on its own or among others ("13% HST", "Ontario HST"), and its
 *  full names. A tax called none of these has a number by its own name. */
const TAX_WORDS: Readonly<Record<Exclude<TaxNumberKind, "other">, { words: readonly string[]; names: readonly string[] }>> = {
  us_tax_id: { words: [], names: ["sales tax", "sales and use tax"] },
  gst_hst: { words: ["gst", "hst", "tps", "tvh"], names: ["goods and services tax", "harmonized sales tax", "harmonised sales tax"] },
  qst: { words: ["qst", "tvq"], names: ["quebec sales tax"] },
  pst: { words: ["pst", "rst", "tvp"], names: ["provincial sales tax", "retail sales tax"] },
  vat: { words: ["vat", "tva", "iva"], names: ["value added tax", "taxe sur la valeur ajoutee", "impuesto sobre el valor anadido"] },
  nif: { words: [], names: [] },
  abn: { words: ["gst"], names: ["goods and services tax"] },
  jp_registration: { words: ["jct", "消費税"], names: ["consumption tax"] },
  gstin: { words: ["gst", "cgst", "sgst", "igst", "utgst"], names: ["goods and services tax"] },
};
const holdsWords = (all: readonly string[], phrase: string): boolean => ` ${all.join(" ")} `.includes(` ${phrase} `);

/** The number one tax goes with in this country: the registration whose tax it is called by ("CGST" and "GST 18" in
 *  India, "13% HST" and "Ontario HST" in Canada, "V.A.T." in the United Kingdom), and otherwise `other`, one by its own
 *  name. A second registration's is looked for first, so "Quebec sales tax" is QST's. */
export function numberKindOfTax(country: string | null | undefined, taxName: string): TaxNumberKind {
  const words = plain(taxName);
  const kinds = taxNumberKindsFor(country).filter((kind): kind is Exclude<TaxNumberKind, "other"> => kind !== "other");
  const is = (kind: Exclude<TaxNumberKind, "other">): boolean => words.some((w) => TAX_WORDS[kind].words.includes(w)) || TAX_WORDS[kind].names.some((n) => holdsWords(words, n));
  const found = [...kinds.slice(1), ...kinds.slice(0, 1)].find(is);
  const [own] = kinds;
  if (found === undefined) return "other";
  // Spain's IVA is under its NIF, the business's own number there.
  return own !== undefined && oneOf(found) === oneOf(own) ? own : found;
}

const ownNumberLabel = (taxName: string): string => `${taxName.trim()} number`;
/** What a tax's number is called on a receipt: "GSTIN", "Bottle fee number". */
export function taxNumberNameFor(country: string | null | undefined, taxName: string): string {
  const kind = numberKindOfTax(country, taxName);
  return kind === "other" ? ownNumberLabel(taxName) : KIND_LABELS[kind];
}

/** Spain's VAT number is its NIF with the country's letters before it. */
const oneOf = (kind: TaxNumberKind): TaxNumberKind => (kind === "nif" ? "vat" : kind);
const goesWith = (n: TaxNumber, country: string | null | undefined, tax: NamedTax): boolean =>
  n.taxRateId === null ? n.kind !== "other" && oneOf(n.kind) === oneOf(numberKindOfTax(country, tax.name)) : n.taxRateId === tax.id;

/** THE ONE ANSWER TO WHICH NUMBER IS A TAX'S, or null where it has none. */
export const numberOfTax = (numbers: readonly TaxNumber[], country: string | null | undefined, tax: NamedTax): TaxNumber | null =>
  numbers.find((n) => n.taxRateId === tax.id) ?? numbers.find((n) => goesWith(n, country, tax)) ?? null;

const isLicence = (n: TaxNumber): boolean => n.kind === "other" && n.taxRateId === null;
/** A business's licence numbers: each a name and a number of its own, never a tax's. */
export const licenceNumbersOf = (numbers: readonly TaxNumber[]): TaxNumber[] => numbers.filter(isLicence);

/** The kind of the business's own tax number in this country ("gstin"), or null where the country is not served. */
export function ownNumberKind(country: string | null | undefined): Exclude<TaxNumberKind, "other"> | null {
  const [first] = taxNumberKindsFor(country);
  return first === undefined || first === "other" ? null : first;
}
const isOwn = (n: TaxNumber, country: string | null | undefined): boolean => {
  const own = ownNumberKind(country);
  return own !== null && n.taxRateId === null && n.kind !== "other" && oneOf(n.kind) === oneOf(own);
};
/** THE BUSINESS'S OWN TAX NUMBER, or null where it has none. */
export const ownNumberOf = (numbers: readonly TaxNumber[], country: string | null | undefined): TaxNumber | null => numbers.find((n) => isOwn(n, country)) ?? null;

/** Every number kept that is neither the business's own nor a tax's: its licence numbers, and one of a kind no tax here
 *  uses (kept from before the business changed country). With the own number and the taxes' rows, a page that lists these
 *  shows every number a receipt does. */
export function numbersOfNoTax(numbers: readonly TaxNumber[], country: string | null | undefined, taxes: readonly NamedTax[]): TaxNumber[] {
  const used = taxes.map((tax) => numberOfTax(numbers, country, tax));
  return numbers.filter((n) => !isOwn(n, country) && !used.includes(n));
}

/** A tax's number as it is to be kept, before its value is read. */
const numberFor = (country: string | null | undefined, tax: NamedTax, value: string): TaxNumber => {
  const kind = numberKindOfTax(country, tax.name);
  return kind === "other" ? { kind, label: ownNumberLabel(tax.name), value, taxRateId: tax.id } : { kind, label: null, value, taxRateId: null };
};

/** The numbers with one tax's set to what was typed, or taken off where that is null or empty; `readTaxDetails` then
 *  judges them. One shared with another tax changes for both. The business's own number is never taken off from a tax:
 *  emptied there, it stays as it is. */
export function withNumberOfTax(numbers: readonly TaxNumber[], country: string | null | undefined, tax: NamedTax, typed: string | null): TaxNumber[] {
  const held = numberOfTax(numbers, country, tax);
  if (typed === null || typed.trim() === "") return held !== null && isOwn(held, country) ? [...numbers] : numbers.filter((n) => n !== held);
  if (held === null) return [...numbers, numberFor(country, tax, typed)];
  return numbers.map((n) => (n === held ? { ...n, value: typed } : n));
}

/** The same, with what was typed judged first: only that one, so a number saved long ago never stops a new one. */
export function readNumberOfTax(
  numbers: readonly TaxNumber[],
  country: string | null | undefined,
  tax: NamedTax,
  typed: string | null,
): { ok: true; numbers: TaxNumber[] } | { ok: false; problem: TaxDetailsProblem } {
  const next = withNumberOfTax(numbers, country, tax, typed);
  if (typed === null || typed.trim() === "") return { ok: true, numbers: next };
  if (next.length > TAX_NUMBERS_MAX) return { ok: false, problem: "too_many_numbers" };
  const mine = numberOfTax(next, country, tax);
  const read = readTaxDetails({ registeredName: null, numbers: mine === null ? [] : [mine] }, country, { ...NO_TAX_DETAILS, numbers: [...numbers] }, [tax]);
  if (!read.ok) return { ok: false, problem: read.problem };
  return { ok: true, numbers: next.flatMap((n) => (n === mine ? read.details.numbers : [n])) };
}

/** THE NUMBERS AFTER A TAX WAS ADDED, RENAMED OR REMOVED: each goes on with the taxes it was the number of, by their new names,
 *  and one whose taxes are all gone goes with them. The business's own number and its licence numbers never move and never
 *  go: they are no tax's to take. Where a renamed tax comes to share a number the business already has ("HST" beside its
 *  GST/HST number), that one stands. */
export function followTaxes(numbers: readonly TaxNumber[], country: string | null | undefined, before: readonly NamedTax[], after: readonly NamedTax[]): TaxNumber[] {
  const kept: TaxNumber[] = [];
  const moved: { at: number; number: TaxNumber }[] = [];
  for (const n of numbers) {
    const owners = isOwn(n, country) ? [] : before.filter((tax) => goesWith(n, country, tax));
    if (owners.length === 0) {
      kept.push(n);
      continue;
    }
    const left = after.filter((tax) => owners.some((o) => o.id === tax.id));
    if (left.some((tax) => goesWith(n, country, tax) && sameTarget(n, numberFor(country, tax, n.value)))) kept.push(n);
    for (const tax of left) {
      const next = numberFor(country, tax, n.value);
      if (!sameTarget(n, next)) moved.push({ at: kept.length, number: next });
    }
  }
  // Put where the number they came from was, so a receipt's lines keep their order.
  let added = 0;
  for (const { at, number } of moved) {
    // A tax renamed into the business's own registration shows that number; its old one is never made the business's
    // (the form says it comes off).
    if (isOwn(number, country)) continue;
    if (kept.some((n) => (number.kind === "other" ? n.taxRateId === number.taxRateId : oneOf(n.kind) === oneOf(number.kind)))) continue;
    kept.splice(at + added, 0, number);
    added += 1;
  }
  return kept;
}

const sameTarget = (a: TaxNumber, b: TaxNumber): boolean => oneOf(a.kind) === oneOf(b.kind) && a.taxRateId === b.taxRateId && (a.kind !== "other" || a.label === b.label);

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

/** Nine digits standing alone inside a name. */
const NINE_IN_WORDS = /(?<!\d)\d{9}(?!\d)/;
/** Whether a NAME printed on a receipt (the registered name, a licence's name, a tax's name) holds what could be a
 *  person's Social Security number: three digits, two and four anywhere in it, any digit beside the words for one, and
 *  in the United States nine in a run. `kept`: the business already had this name, so only what is certainly one is
 *  looked for (a name from the country it was in before never stops a save). */
export function nameHoldsSocialSecurity(name: string, country: string | null | undefined, kept = false): boolean {
  const text = oneLine(name);
  if (THREE_TWO_FOUR.test(text) || (SOCIAL_SECURITY_WORDS.test(text) && /\d/.test(text))) return true;
  return !kept && countryOf(country) === "US" && NINE_IN_WORDS.test(text);
}
export const NAME_SOCIAL_SECURITY = "This looks like a Social Security number. It must never be on a receipt. Take it out of the name.";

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
  | "nine_digits_licence"
  | "name_social_security"
  | "number_twice"
  | "label_is_tax_number"
  | "too_many_licences"
  | "kind_not_here"
  | "tax_gone"
  | "too_many_numbers"
  | "gstin_needed"
  | "gstin_not_registered";

export const TAX_DETAILS_WORDS: Readonly<Record<TaxDetailsProblem, string>> = {
  registered_name: `Your registered name can have up to ${String(REGISTERED_NAME_MAX)} characters.`,
  number_missing: "Type the number, or remove it.",
  label_missing: "Type the name your receipts should show for this number, for example Business license.",
  label_too_long: `The name of a number can have up to ${String(TAX_NUMBER_LABEL_MAX)} characters.`,
  number_characters: `A tax number can have up to ${String(TAX_NUMBER_MAX)} letters and numbers. Spaces, hyphens, full stops and slashes are fine.`,
  gstin_wrong: "This GSTIN isn't right. Check all 15 letters and numbers against your GST certificate.",
  social_security: "This looks like a Social Security number. It must never be on a receipt. Use your EIN, for example 12-3456789, or leave this out.",
  nine_digits: "Nine digits with no hyphen could be a Social Security number. Type your EIN with its hyphen, for example 12-3456789, or leave this out.",
  nine_digits_licence:
    "Nine digits with no hyphen could be a Social Security number, which must never be on a receipt. If this is your licence number, type it with the letters or hyphens printed on the licence.",
  name_social_security: NAME_SOCIAL_SECURITY,
  number_twice: "You've added this number twice. Remove one of them.",
  label_is_tax_number: "That is a tax number, not a licence number. Add it as your business's tax number, or with the tax it belongs to.",
  too_many_licences: `Your receipts can show ${String(LICENCE_NUMBERS_MAX)} licence numbers. Remove one first.`,
  kind_not_here: "That kind of number isn't used in your country. Remove it, or add it under another name.",
  tax_gone: "One of your taxes was removed while this page was open. Reload the page and try again.",
  too_many_numbers: `Your receipts can show ${String(TAX_NUMBERS_MAX)} numbers. Remove one first.`,
  gstin_needed: "A business registered for GST must show its GSTIN. Type your GSTIN, or answer No.",
  gstin_not_registered: "A business with a GSTIN is registered for GST. Answer Yes, or remove the GSTIN.",
};
/** Said where the numbers changed on another page after this one was opened: this one now shows the newest. */
export const TAX_NUMBERS_MOVED_ON = "Your tax numbers were changed on another page. Check them here, then save again.";

/** A name typed for a licence number that is one of the country's own tax numbers ("GST number" in India is a GSTIN), or
 *  null. Such a name is refused: a tax number is typed where it is checked, never as a licence. In the United States
 *  "Sales tax number" stays as the business wrote it: its own kind there is only "Tax ID". */
function kindCalled(country: string | null | undefined, label: string): TaxNumberKind | null {
  const kinds = taxNumberKindsFor(country).filter((kind): kind is Exclude<TaxNumberKind, "other"> => kind !== "other");
  const same = kinds.find((kind) => lower(KIND_LABELS[kind]) === lower(label));
  if (same !== undefined) return same;
  // The words left once the ones every such name carries are gone. A list of whole names always misses some, so it is
  // judged by its words: a tax number's name is made of nothing but the words of the country's registrations, in any
  // order ("VAT/Tax No", "TPS/TVQ", "UK VAT number", "Federal EIN"). "HST exemption number" and "Sales tax permit" keep
  // a word that is none of them, and stay licences.
  const all = plain(label);
  const left = all.filter((w) => !NUMBER_WORDS.has(w));
  // "Registration No." alone is Japan's own; "Company number" and "Company registration number" name no tax.
  if (left.length === 0) return all.includes("registration") && !all.includes("company") ? (kinds.find((kind) => kind === "jp_registration") ?? null) : null;
  const sure = (w: string) => (ANY_TAX_WORDS.has(w) ? kinds[0] : kinds.find((kind) => NUMBER_NAMES[kind].sure.includes(w)));
  const maybe = (w: string) => kinds.find((kind) => NUMBER_NAMES[kind].maybe.includes(w));
  if (!left.every((w) => sure(w) !== undefined || maybe(w) !== undefined)) return null;
  const certain = left.map(sure).find((kind) => kind !== undefined);
  if (certain !== undefined) return certain;
  // Only words a company's own number carries too ("business", "provincial", "employer"): beside "registration" or
  // "account" it is that company's number ("Business registration number"), but for Japan, whose tax number is called so.
  const kind = left.map(maybe).find((k) => k !== undefined) ?? null;
  return kind !== "jp_registration" && all.some((w) => w === "registration" || w === "account" || w === "reg") ? null : kind;
}
/** The words a tax number's name carries beside the registration's own: "number", "No.", "Reg", "ID", a place, "our". */
const NUMBER_WORDS: ReadonlySet<string> = new Set([
  ...["number", "no", "nr", "n", "num", "numero", "de", "d", "reg", "regn", "registration", "registered", "id", "identification", "identifiant", "code", "account"],
  ...["our", "company", "the", "and", "of", "for", "intracom", "intra", "intracommunautaire", "intracomunitario", "acn", "cra", "supplier", "provisional"],
  ...["uk", "gb", "ie", "fr", "es", "eu", "in", "au", "ca", "us", "usa", "jp", "india", "indian", "australian", "canadian", "irish", "french", "spanish", "japanese"],
  ...["bc", "british", "columbia", "ontario", "manitoba", "saskatchewan", "alberta"],
]);
/** A word that is a tax number's in every country. */
const ANY_TAX_WORDS: ReadonlySet<string> = new Set(["tax", "taxpayer", "tin"]);
/** The words each registration's number is called by on real receipts and certificates: `sure` names the tax itself;
 *  `maybe` is a word a company's own number carries too. */
const NUMBER_NAMES: Readonly<Record<Exclude<TaxNumberKind, "other">, { sure: readonly string[]; maybe: readonly string[] }>> = {
  us_tax_id: { sure: ["ein", "fein", "irs"], maybe: ["federal", "fed", "employer", "business"] },
  gst_hst: { sure: ["gst", "hst", "tps", "tvh", "bn"], maybe: ["goods", "services", "harmonized", "harmonised", "sales", "business"] },
  qst: { sure: ["qst", "tvq"], maybe: ["quebec"] },
  pst: { sure: ["pst", "rst", "tvp"], maybe: ["provincial", "retail"] },
  vat: { sure: ["vat", "tva", "iva", "vies", "vrn"], maybe: ["value", "added"] },
  nif: { sure: ["nif", "cif", "nie"], maybe: ["fiscal"] },
  abn: { sure: ["abn", "gst"], maybe: ["business", "goods", "services"] },
  jp_registration: { sure: ["jct", "登録番号", "適格請求書発行事業者登録番号", "適格請求書発行事業者", "インボイス番号"], maybe: ["invoice", "qualified", "issuer", "issuers", "t", "consumption"] },
  gstin: { sure: ["gst", "gstin", "gstn", "uin"], maybe: ["goods", "services"] },
};
/** Fifteen characters shaped as a GSTIN is, right or wrong. */
const GSTIN_SHAPED = /^\d{2}[A-Z]{5}\d{4}[A-Z][0-9A-Z]Z[0-9A-Z]$/;

/** WHAT WAS TYPED, AS IT IS KEPT, or what is wrong with it: `index` is the number it is about, null for the
 *  registered name. `held`: what the business has now, so a number of another country's kind saved before it changed
 *  country can stay. `taxes`: the taxes it charges, which name their own numbers. The page asks this before it saves,
 *  and the server asks it again. */
export function readTaxDetails(
  typed: TypedTaxDetails,
  country: string | null | undefined,
  held: HeldTaxDetails = NO_TAX_DETAILS,
  taxes: readonly NamedTax[] = [],
): { ok: true; details: TaxDetails } | { ok: false; index: number | null; problem: TaxDetailsProblem } {
  const registeredName = typed.registeredName === null ? "" : oneLine(typed.registeredName);
  if (Array.from(registeredName).length > REGISTERED_NAME_MAX || !VISIBLE_TEXT.test(registeredName)) return { ok: false, index: null, problem: "registered_name" };
  if (nameHoldsSocialSecurity(registeredName, country, registeredName === (held.registeredName ?? ""))) return { ok: false, index: null, problem: "name_social_security" };
  const kinds = taxNumberKindsFor(country);
  const numbers: TaxNumber[] = [];
  for (const [index, n] of typed.numbers.entries()) {
    const wrong = (problem: TaxDetailsProblem) => ({ ok: false, index, problem }) as const;
    const taxRateId = n.taxRateId ?? null;
    const tax = taxRateId === null ? null : taxes.find((t) => t.id === taxRateId);
    if (tax === undefined) return wrong("tax_gone");
    const label = n.kind !== "other" ? "" : tax !== null ? ownNumberLabel(tax.name) : oneLine(n.label ?? "");
    const kind = n.kind;
    // A GSTIN is one word, in capitals: a space or a hyphen in it was only for reading.
    const value = kind === "gstin" ? oneLine(n.value).replace(/[ -]/g, "").toUpperCase() : oneLine(n.value);
    const kept: TaxNumber = { kind, label: kind === "other" ? label : null, value, taxRateId: kind === "other" ? taxRateId : null };
    // One the business already has, unchanged, is judged again only for what is certainly a Social Security number: a
    // number kept from before a rule, or from the country it was in before, never stops another being saved.
    const had = held.numbers.some((h) => sameNumber(h, kept));
    if (kind === "other" && label === "") return wrong("label_missing");
    if (tax === null && (Array.from(label).length > TAX_NUMBER_LABEL_MAX || !VISIBLE_TEXT.test(label))) return wrong("label_too_long");
    if (value === "") return wrong("number_missing");
    if (value.length > TAX_NUMBER_MAX || !/^[A-Za-z0-9 ./-]+$/.test(value) || !/[A-Za-z0-9]/.test(value)) return wrong("number_characters");
    if (kind === "other" && nameHoldsSocialSecurity(label, country, had)) return wrong("name_social_security");
    const social = couldBeSocialSecurity(label, value, country);
    if (social === "is") return wrong("social_security");
    if (social === "nine" && !had) return wrong(kind === "other" && tax === null ? "nine_digits_licence" : "nine_digits");
    // A tax number is typed where it is checked, never as a licence: by its name, or in India by its shape.
    if (kind === "other" && tax === null && !had) {
      if (kindCalled(country, label) !== null) return wrong("label_is_tax_number");
      if (countryOf(country) === "IN" && GSTIN_SHAPED.test(value.replace(/[ -]/g, "").toUpperCase())) return wrong("label_is_tax_number");
    }
    // A tax of the business's own registration shows the business's number, and has none by its own name.
    if (kind === "other" && tax !== null && !had && numberKindOfTax(country, tax.name) !== "other") return wrong("label_is_tax_number");
    if (kind === "gstin" && !had && !isGstin(value)) return wrong("gstin_wrong");
    if (!kinds.includes(kind) && !had) return wrong("kind_not_here");
    // One registration has one number (Spain's NIF and VAT number are one), and a tax has one of its own.
    if (numbers.some((other) => sameNumber(other, kept) || (kind !== "other" ? oneOf(other.kind) === oneOf(kind) : kept.taxRateId !== null && other.taxRateId === kept.taxRateId))) return wrong("number_twice");
    numbers.push(kept);
    if (numbers.filter(isLicence).length > Math.max(LICENCE_NUMBERS_MAX, held.numbers.filter(isLicence).length)) return wrong("too_many_licences");
  }
  // India's pick goes with its GSTIN: a registered business has one, and one that is not registered has none. A form
  // that does not ask the pick leaves it as it is, and where that form took the GSTIN off or put one on, the pick that
  // no longer fits goes: its papers are plain receipts until the business picks again.
  let gstRegistration: GstRegistration | null = null;
  if (countryOf(country) === "IN") {
    const asked = typed.gstRegistration !== undefined;
    gstRegistration = typed.gstRegistration === undefined ? (held.gstRegistration ?? null) : typed.gstRegistration;
    const hasGstin = numbers.some((n) => n.kind === "gstin");
    const fits = gstRegistration === null || (gstRegistration === "not_registered") !== hasGstin;
    if (!fits && asked) return { ok: false, index: null, problem: hasGstin ? "gstin_not_registered" : "gstin_needed" };
    if (!fits) gstRegistration = null;
  }
  return { ok: true, details: { registeredName: registeredName === "" ? null : registeredName, numbers, gstRegistration } };
}

/** India's pick beside numbers changed by a form that does not ask it: one that no longer fits the GSTIN goes. */
export function fitGstRegistration(details: TaxDetails, country: string | null | undefined): TaxDetails {
  if (countryOf(country) !== "IN") return details.gstRegistration === null ? details : { ...details, gstRegistration: null };
  const hasGstin = details.numbers.some((n) => n.kind === "gstin");
  const fits = details.gstRegistration === null || (details.gstRegistration === "not_registered") !== hasGstin;
  return fits ? details : { ...details, gstRegistration: null };
}

const sameNumber = (a: TaxNumber, b: TaxNumber): boolean => a.kind === b.kind && a.label === b.label && a.value === b.value && a.taxRateId === b.taxRateId;

export const sameTaxDetails = (a: HeldTaxDetails, b: HeldTaxDetails): boolean =>
  a.registeredName === b.registeredName &&
  (a.gstRegistration ?? null) === (b.gstRegistration ?? null) &&
  a.numbers.length === b.numbers.length &&
  a.numbers.every((n, i) => {
    const other = b.numbers[i];
    return other !== undefined && sameNumber(n, other);
  });
