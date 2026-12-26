// A BUSINESS'S TAX NUMBERS AS THEY ARE TYPED (spec Part 3 §14.9; ROADMAP Stage 2 item 30a-i).
//
// The worst thing here: a person's Social Security number printed on every receipt. The numbers below come from outside
// the code: Social Security numbers the government itself has published as never valid (the 1938 wallet insert's and a
// Social Security Administration leaflet's), companies' EINs from their own yearly filings, and GSTINs that companies
// print on their own web pages.
import { describe, expect, it } from "vitest";
import {
  NO_TAX_DETAILS,
  SUPPORTED_COUNTRIES,
  TAX_DETAILS_WORDS,
  LICENCE_NUMBERS_MAX,
  TAX_NUMBERS_MAX,
  followTaxes,
  licenceNumbersOf,
  numbersOfNoTax,
  ownNumberKind,
  ownNumberOf,
  isGstin,
  numberKindOfTax,
  numberOfTax,
  readNumberOfTax,
  readTaxDetails,
  receiptDocument,
  receiptForPhone,
  receiptSchema,
  sameTaxDetails,
  taxNumberAskedIn,
  taxNumberKindsFor,
  taxNumberLabel,
  taxNumberNameFor,
  taxOnReceipt,
  withNumberOfTax,
  type NamedTax,
  type TaxDetails,
  type TaxNumber,
  type TaxNumberKind,
  nameHoldsSocialSecurity,
} from "../src/index.js";

const read = (country: string, kind: TaxNumberKind, value: string, label: string | null = kind === "other" ? "Permit" : null) =>
  readTaxDetails({ registeredName: null, numbers: [{ kind, label, value }] }, country);
const problem = (country: string, kind: TaxNumberKind, value: string, label?: string | null) => {
  const got = read(country, kind, value, label);
  return got.ok ? null : got.problem;
};
const kept = (country: string, kind: TaxNumberKind, value: string) => {
  const got = read(country, kind, value);
  return got.ok ? got.details.numbers[0]?.value : got.problem;
};

describe("a Social Security number never goes on a receipt", () => {
  it.each([
    ["the wallet's, as it is printed", "078-05-1120"],
    ["with spaces", "078 05 1120"],
    ["with long dashes, as a phone types them", "078–05–1120"],
    ["with dots", "219.09.9999"],
    ["with slashes", "219/09/9999"],
    ["with wide digits", "２１９-０９-９９９９"],
    ["with its name beside it", "SSN 078-05-1120"],
    ["with spaces around the hyphens", "078 - 05 - 1120"],
    ["an ITIN, written the same way", "912-70-1234"],
  ])("%s", (_what, value) => {
    for (const code of SUPPORTED_COUNTRIES) {
      expect(problem(code, "other", value), code).toBe("social_security");
    }
    expect(problem("US", "us_tax_id", value)).toBe("social_security");
  });

  it.each([
    ["in one run", "078051120"],
    ["cut before its last four", "07805-1120"],
    ["cut before its last four by a space", "07805 1120"],
  ])("nine digits a US business typed %s are asked for as an EIN", (_what, value) => {
    expect(problem("US", "us_tax_id", value)).toBe("nine_digits");
    // A licence is told how to type it, never to use an EIN.
    expect(problem("US", "other", value)).toBe("nine_digits_licence");
    expect(TAX_DETAILS_WORDS.nine_digits_licence).not.toContain("EIN");
  });

  // Round one, H1: the digits were looked for only in the number's own box.
  it.each([
    ["a sole trader's name with their number after it", "John Smith 078-05-1120"],
    ["the number alone", "078-05-1120"],
    ["with spaces", "J Smith 078 05 1120 LLC"],
    ["with dots", "Smith 219.09.9999"],
    ["with wide digits and long dashes", "Smith ０７８–０５–１１２０"],
  ])("in a registered name or a licence's name, %s is refused in every country", (_what, name) => {
    for (const code of SUPPORTED_COUNTRIES) {
      expect(readTaxDetails({ registeredName: name, numbers: [] }, code), code).toMatchObject({ ok: false, index: null, problem: "name_social_security" });
      expect(problem(code, "other", "4411", name), code).toBe("name_social_security");
      expect(nameHoldsSocialSecurity(name, code), code).toBe(true);
    }
  });

  it("nine digits in a run in a name are refused in the United States, and are a company's number elsewhere", () => {
    expect(readTaxDetails({ registeredName: "John Smith 078051120", numbers: [] }, "US")).toMatchObject({ ok: false, problem: "name_social_security" });
    expect(problem("US", "other", "John Smith", "078051120")).toBe("name_social_security");
    expect(readTaxDetails({ registeredName: "Harbour Ltd 123456789", numbers: [] }, "GB").ok).toBe(true);
    // Names real businesses are registered under hold digits and are kept.
    for (const name of ["24 Hour Fitness USA, LLC", "Studio 54 Inc.", "1-800-Flowers.com, Inc.", "Gym 2000 Ltd", "3M Company", "Route 66 Fitness LLC", "Fitness 19 CA 210 LLC"]) {
      expect(readTaxDetails({ registeredName: name, numbers: [] }, "US"), name).toMatchObject({ ok: true });
      expect(nameHoldsSocialSecurity(name, "US"), name).toBe(false);
    }
  });

  // The re-check, Low 1: the word beside digits cut another way.
  it.each(["John Smith SSN: 078 051 120", "John Smith SSN 07805-1120", "ITIN 9 1 2 7 0", "Social Security 0780"])("a name that says %s is refused", (name) => {
    expect(readTaxDetails({ registeredName: name, numbers: [] }, "GB")).toMatchObject({ ok: false, problem: "name_social_security" });
    expect(problem("GB", "other", "4411", name.slice(0, 30))).not.toBeNull();
  });

  // The re-check, Low 3: a name kept from before stops nothing, but for three digits, two and four.
  it("a registered name or licence name the business already had is not judged again for nine digits", () => {
    const lic = plain("Permit 123456789", "P-1");
    const was = { registeredName: "Harbour Ltd 123456789", numbers: [lic] };
    expect(readTaxDetails({ registeredName: "Harbour Ltd 123456789", numbers: [lic, { kind: "us_tax_id", label: null, value: "94-2404110" }] }, "US", was)).toMatchObject({ ok: true });
    expect(readTaxDetails({ registeredName: "Harbour Inc 123456789", numbers: [lic] }, "US", was)).toMatchObject({ ok: false, index: null, problem: "name_social_security" });
    const bad = { registeredName: "J Smith 078-05-1120", numbers: [] };
    expect(readTaxDetails({ ...bad, numbers: [{ kind: "us_tax_id", label: null, value: "94-2404110" }] }, "US", bad)).toMatchObject({ ok: false, problem: "name_social_security" });
  });

  // Round one, H7: a business that moved country could save nothing.
  it("a number the business already had is not judged again, so one from its old country never stops a new one", () => {
    const vat = of("vat", "123456789");
    const was = { registeredName: null, numbers: [vat] };
    const ein = { kind: "us_tax_id" as const, label: null, value: "94-2404110" };
    expect(readTaxDetails({ registeredName: null, numbers: [vat, ein] }, "US", was)).toMatchObject({ ok: true, details: { numbers: [vat, of("us_tax_id", "94-2404110")] } });
    expect(readTaxDetails({ registeredName: "Harbour Fitness LLC", numbers: [vat] }, "US", was)).toMatchObject({ ok: true });
    // New, the same number is still refused; and one that is certainly a Social Security number is, kept or not.
    expect(readTaxDetails({ registeredName: null, numbers: [of("vat", "GB 123 4567 89")] }, "US")).toMatchObject({ ok: false, problem: "kind_not_here" });
    expect(readTaxDetails({ registeredName: null, numbers: [{ kind: "us_tax_id", label: null, value: "123456789" }] }, "US", was)).toMatchObject({ ok: false, problem: "nine_digits" });
    const bad = plain("Permit", "078-05-1120");
    expect(readTaxDetails({ registeredName: null, numbers: [bad] }, "US", { registeredName: null, numbers: [bad] })).toMatchObject({ ok: false, problem: "social_security" });
  });

  it("a number called one is refused, whatever it is", () => {
    for (const label of ["SSN", "My ssn", "Social Security", "social  security no.", "ITIN"]) expect(problem("US", "other", "12-3456789", label), label).toBe("social_security");
    // A word that only holds the letters is not one.
    expect(problem("US", "other", "4411", "Session permit")).toBeNull();
    expect(problem("US", "other", "4411", "Businessn no.")).toBeNull();
  });

  it("the words say what to type instead", () => {
    expect(TAX_DETAILS_WORDS.social_security).toContain("EIN");
    expect(TAX_DETAILS_WORDS.nine_digits).toContain("12-3456789");
  });
});

describe("a real number is taken as it was typed", () => {
  it.each<[string, string, TaxNumberKind, string]>([
    ["Apple's EIN", "US", "us_tax_id", "94-2404110"],
    ["Microsoft's EIN", "US", "us_tax_id", "91-1144442"],
    ["a California seller's permit", "US", "us_tax_id", "102-345678"],
    ["a New Jersey tax number, with its slash", "US", "us_tax_id", "123-456-789/000"],
    ["a Texas taxpayer number of eleven digits", "US", "us_tax_id", "32012345678"],
    ["a Canadian business's GST/HST account", "CA", "gst_hst", "123456789 RT0001"],
    ["nine digits alone in Canada", "CA", "gst_hst", "123456789"],
    ["a QST number", "CA", "qst", "1234567890 TQ0001"],
    ["a British VAT number", "GB", "vat", "GB 123 4567 89"],
    ["nine digits alone in Britain", "GB", "vat", "123456789"],
    ["an Irish one", "IE", "vat", "IE1234567FA"],
    ["a French one", "FR", "vat", "FR 40 303 265 045"],
    ["a Spanish NIF", "ES", "nif", "B12345674"],
    ["an ABN, as it is printed", "AU", "abn", "51 824 753 556"],
    ["a Japanese registration number", "JP", "jp_registration", "T1234567890123"],
  ])("%s", (_what, country, kind, value) => {
    expect(kept(country, kind, value)).toBe(value);
  });

  it("only its spaces and dashes are tidied", () => {
    expect(kept("CA", "gst_hst", "  123456789\t RT0001 ")).toBe("123456789 RT0001");
    expect(kept("US", "us_tax_id", "94–2404110")).toBe("94-2404110");
  });

  it("what is not a number is refused", () => {
    expect(problem("GB", "vat", "  ")).toBe("number_missing");
    expect(problem("GB", "vat", "<b>123</b>")).toBe("number_characters");
    expect(problem("GB", "vat", "12🏋34")).toBe("number_characters");
    expect(problem("GB", "vat", "- - -")).toBe("number_characters");
    expect(problem("GB", "vat", "1".repeat(31))).toBe("number_characters");
    expect(problem("GB", "vat", "1".repeat(30))).toBeNull();
    expect(problem("GB", "other", "4411", " ")).toBe("label_missing");
    expect(problem("GB", "other", "4411", "x".repeat(31))).toBe("label_too_long");
  });
});

describe("India's GSTIN", () => {
  // Printed by Infosys, Reliance and others on their own pages, for their offices in different States.
  const REAL = [
    "08AAACI4798L3ZW", "09AAACI4798L1ZW", "24AAACR4849R1ZR", "27AAACI4798L3ZW", "21AAACI4798L2Z9", "33AAACI4798L3Z3", "17AAACR4849R1ZM", "04AAACI4798L2Z5",
    "24AAACR4849R3ZP", "11AAACR4849R1ZY", "06AAACI4798L2Z1", "06AAACR4849R1ZP", "09AAACR4849R3ZH", "32AAACR4849R1ZU", "37AAACR4849R2ZJ", "27AAACR4849R4ZI",
  ];
  it.each(REAL)("%s is taken", (gstin) => {
    expect(isGstin(gstin)).toBe(true);
    expect(kept("IN", "gstin", gstin.toLowerCase())).toBe(gstin);
    expect(kept("IN", "gstin", `${gstin.slice(0, 2)} ${gstin.slice(2, 12)} ${gstin.slice(12)}`)).toBe(gstin);
  });

  it("one wrong character anywhere is refused", () => {
    const letters = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
    let tried = 0;
    for (const gstin of REAL.slice(0, 4)) {
      for (let at = 0; at < 15; at += 1) {
        for (const ch of letters) {
          if (ch === gstin.charAt(at)) continue;
          tried += 1;
          expect(isGstin(gstin.slice(0, at) + ch + gstin.slice(at + 1)), `${gstin} with ${ch} at ${String(at)}`).toBe(false);
        }
      }
    }
    expect(tried).toBe(4 * 15 * 35);
  });

  it("two characters side by side, typed the wrong way round, are refused", () => {
    for (const gstin of REAL) {
      for (let at = 0; at < 14; at += 1) {
        const [a, b] = [gstin.charAt(at), gstin.charAt(at + 1)];
        if (a === b) continue;
        expect(problem("IN", "gstin", gstin.slice(0, at) + b + a + gstin.slice(at + 2)), `${gstin} at ${String(at)}`).toBe("gstin_wrong");
      }
    }
  });

  it("a State that does not exist, and a number too short or long", () => {
    for (const value of ["00AAACI4798L1ZW", "28AAACI4798L1ZW", "40AAACI4798L1ZW", "27AAACI4798L3Z", "27AAACI4798L3ZWW", "GSTIN"]) expect(problem("IN", "gstin", value), value).toBe("gstin_wrong");
  });
});

describe("what a business can have", () => {
  it("every country offers its own kinds and one it can name; only the United States asks for none", () => {
    const asked = Object.fromEntries(SUPPORTED_COUNTRIES.map((code) => [code, taxNumberAskedIn(code)]));
    expect(asked).toEqual({ US: null, IN: "gstin", CA: "gst_hst", GB: "vat", IE: "vat", FR: "vat", ES: "nif", AU: "abn", JP: "jp_registration" });
    for (const code of Object.keys(asked)) expect(taxNumberKindsFor(code).at(-1)).toBe("other");
    expect(taxNumberKindsFor("BR")).toEqual(["other"]);
    expect(taxNumberAskedIn(null)).toBeNull();
  });

  it("another country's kind is refused, but for one it already had", () => {
    const abn = { kind: "abn", label: null, value: "51 824 753 556", taxRateId: null } as const;
    const held: TaxDetails = { registeredName: null, numbers: [abn], gstRegistration: null };
    expect(readTaxDetails(held, "GB")).toMatchObject({ ok: false, index: 0, problem: "kind_not_here" });
    expect(readTaxDetails(held, "GB", held)).toEqual({ ok: true, details: held });
    expect(readTaxDetails({ registeredName: null, numbers: [{ ...abn, value: "53 004 085 616" }] }, "GB", held)).toMatchObject({ ok: false, problem: "kind_not_here" });
  });

  it("the same number twice, and a registered name past its length, are refused", () => {
    const qst = { kind: "qst", label: null, value: "1234567890 TQ0001" } as const;
    expect(readTaxDetails({ registeredName: null, numbers: [qst, { ...qst, value: " 1234567890  TQ0001" }] }, "CA")).toMatchObject({ ok: false, index: 1, problem: "number_twice" });
    expect(readTaxDetails({ registeredName: "x".repeat(121), numbers: [] }, "CA")).toMatchObject({ ok: false, index: null, problem: "registered_name" });
    expect(readTaxDetails({ registeredName: "  ", numbers: [] }, "CA")).toEqual({ ok: true, details: NO_TAX_DETAILS });
  });

  it("two sets are the same only with the same name and the same numbers in the same order", () => {
    const gst = { kind: "gst_hst", label: null, value: "123456789 RT0001", taxRateId: null } as const;
    const qst = { kind: "qst", label: null, value: "1234567890 TQ0001", taxRateId: null } as const;
    const both: TaxDetails = { registeredName: "Iron House Inc.", numbers: [gst, qst], gstRegistration: null };
    expect(sameTaxDetails(both, { ...both, numbers: [{ ...gst }, { ...qst }] })).toBe(true);
    expect(sameTaxDetails(both, { ...both, numbers: [qst, gst] })).toBe(false);
    expect(sameTaxDetails(both, { ...both, numbers: [gst] })).toBe(false);
    expect(sameTaxDetails(both, { ...both, registeredName: null })).toBe(false);
    expect(sameTaxDetails(both, { ...both, numbers: [gst, { ...qst, value: "1234567890 TQ0002" }] })).toBe(false);
  });
});

// ── A tax and its number (Kd, 2026-12-26) ────────────────────────────────────
const idOf = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const tax = (n: number, name: string): NamedTax => ({ id: idOf(n), name });
const of = (kind: TaxNumberKind, value: string): TaxNumber => ({ kind, label: null, value, taxRateId: null });
const own = (t: NamedTax, value: string): TaxNumber => ({ kind: "other", label: `${t.name} number`, value, taxRateId: t.id });
const plain = (label: string, value: string): TaxNumber => ({ kind: "other", label, value, taxRateId: null });
const license: TaxNumber = { kind: "other", label: "Business license", value: "4411", taxRateId: null };

describe("which number is a tax's", () => {
  // The names real invoices in each country print, and names nobody has listed.
  it.each<[string, string, string]>([
    ["CA", "HST", "GST/HST number"],
    ["CA", "GST", "GST/HST number"],
    ["CA", "gst 5%", "GST/HST number"],
    ["CA", "TPS", "GST/HST number"],
    ["CA", "TVH", "GST/HST number"],
    ["CA", "QST", "QST number"],
    ["CA", "TVQ", "QST number"],
    ["CA", "PST", "PST number"],
    ["CA", "RST", "PST number"],
    ["CA", "Bottle fee", "Bottle fee number"],
    ["CA", "kjgkjhk", "kjgkjhk number"],
    ["IN", "GST", "GSTIN"],
    ["IN", "CGST", "GSTIN"],
    ["IN", "SGST", "GSTIN"],
    ["IN", "IGST", "GSTIN"],
    ["IN", "UTGST", "GSTIN"],
    ["IN", "GST 18", "GSTIN"],
    ["IN", "Swachh Bharat cess", "Swachh Bharat cess number"],
    ["US", "Sales tax", "Tax ID"],
    ["US", "NY sales tax", "Tax ID"],
    ["US", "gst", "gst number"],
    ["US", "Amusement tax", "Amusement tax number"],
    ["GB", "VAT", "VAT number"],
    ["GB", "VAT (reduced)", "VAT number"],
    ["IE", "VAT", "VAT number"],
    ["FR", "TVA", "VAT number"],
    ["ES", "VAT", "NIF"],
    ["ES", "IVA", "NIF"],
    ["ES", "IGIC", "IGIC number"],
    ["AU", "GST", "ABN"],
    ["JP", "Consumption tax", "Registration number"],
    ["BR", "ICMS", "ICMS number"],
  ])("%s: %s has the %s", (country, name, label) => {
    expect(taxNumberNameFor(country, name)).toBe(label);
  });

  it("taxes of one registration share its number, any other has its own, and a license is no tax's", () => {
    const [cgst, sgst, cess] = [tax(1, "CGST"), tax(2, "SGST"), tax(3, "Cess")];
    const numbers = [of("gstin", "27AAACI4798L3ZW"), own(cess, "C-9"), license];
    expect(numberOfTax(numbers, "IN", cgst)?.value).toBe("27AAACI4798L3ZW");
    expect(numberOfTax(numbers, "IN", sgst)?.value).toBe("27AAACI4798L3ZW");
    expect(numberOfTax(numbers, "IN", cess)?.value).toBe("C-9");
    expect(numberOfTax(numbers, "IN", tax(4, "Business license"))).toBeNull();
    expect(numberOfTax([of("vat", "ESB1")], "ES", tax(5, "VAT"))?.value).toBe("ESB1");
    expect(numberOfTax([], "IN", cgst)).toBeNull();
  });

  it("typed beside a tax it is added, changed and taken off, for every tax that shares it and no other", () => {
    const [hst, fee] = [tax(1, "HST"), tax(2, "Bottle fee")];
    const one = withNumberOfTax([license], "CA", hst, "123456789 RT0001");
    expect(one).toEqual([license, of("gst_hst", "123456789 RT0001")]);
    const two = withNumberOfTax(one, "CA", fee, "555");
    expect(two).toEqual([license, of("gst_hst", "123456789 RT0001"), own(fee, "555")]);
    expect(withNumberOfTax(two, "CA", tax(3, "GST"), "987654321 RT0001")).toEqual([license, of("gst_hst", "987654321 RT0001"), own(fee, "555")]);
    expect(withNumberOfTax(two, "CA", fee, "  ")).toEqual(one);
    // Round one, H3: the business's own number is never taken off from a tax's form; a tax's own is.
    expect(withNumberOfTax(two, "CA", hst, null)).toEqual(two);
    expect(withNumberOfTax(two, "CA", hst, "  ")).toEqual(two);
    expect(readNumberOfTax(two, "CA", hst, "")).toEqual({ ok: true, numbers: two });
    const quebec = [...two, of("qst", "1234567890 TQ0001")];
    expect(withNumberOfTax(quebec, "CA", tax(7, "QST"), "")).toEqual(two);
    expect(withNumberOfTax(one, "CA", fee, "")).toEqual(one);
  });
});

// Round one, L3: the names real businesses give their taxes.
describe("which registration a tax is under, by the names real receipts use", () => {
  it.each<[string, string, string]>([
    ["GB", "V.A.T.", "vat"], ["GB", "VAT 20%", "vat"], ["GB", "Standard rate VAT", "vat"], ["GB", "Value Added Tax", "vat"],
    ["FR", "T.V.A.", "vat"], ["FR", "TVA 20 %", "vat"], ["ES", "I.V.A.", "nif"], ["ES", "IVA 21%", "nif"], ["IE", "VAT @ 23%", "vat"],
    ["IN", "G.S.T.", "gstin"], ["IN", "CGST", "gstin"], ["IN", "SGST 9%", "gstin"], ["IN", "IGST", "gstin"], ["IN", "GST 18", "gstin"], ["IN", "Goods and services tax", "gstin"],
    ["CA", "13% HST", "gst_hst"], ["CA", "Ontario HST", "gst_hst"], ["CA", "GST/HST", "gst_hst"], ["CA", "TPS", "gst_hst"], ["CA", "Harmonized Sales Tax", "gst_hst"],
    ["CA", "QST", "qst"], ["CA", "TVQ 9,975 %", "qst"], ["CA", "Quebec sales tax", "qst"], ["CA", "BC PST", "pst"], ["CA", "Provincial sales tax", "pst"],
    ["AU", "GST", "abn"], ["AU", "Goods and Services Tax", "abn"], ["JP", "消費税", "jp_registration"], ["JP", "JCT", "jp_registration"], ["JP", "Consumption tax 10%", "jp_registration"],
    ["US", "Sales tax", "us_tax_id"], ["US", "TX sales tax", "us_tax_id"], ["US", "State Sales Tax 6.25%", "us_tax_id"],
    // The re-check, N1: written with no space before the rate.
    ["IN", "GST18", "gstin"], ["IN", "GST18%", "gstin"], ["IN", "CGST9%", "gstin"], ["IN", "SGST9%", "gstin"], ["IN", "IGST18%", "gstin"],
    ["GB", "VAT20", "vat"], ["GB", "VAT20%", "vat"], ["GB", "VAT5%", "vat"], ["IE", "VAT23%", "vat"], ["FR", "TVA20%", "vat"], ["FR", "TVA5,5%", "vat"], ["ES", "IVA21%", "nif"],
    ["CA", "GST5%", "gst_hst"], ["CA", "HST13%", "gst_hst"], ["CA", "QST9.975%", "qst"], ["CA", "PST7%", "pst"], ["AU", "GST10", "abn"], ["AU", "GST10%", "abn"], ["JP", "消費税10%", "jp_registration"],
  ])("in %s %s is under %s", (country, name, kind) => {
    expect(numberKindOfTax(country, name)).toBe(kind);
  });

  it("the re-check, N1: a wrong GSTIN typed beside a tax called GST18% is refused, as beside GST 18%", () => {
    for (const name of ["GST18%", "GST 18%", "CGST9%"]) {
      expect(readNumberOfTax([], "IN", tax(1, name), "27AAACI4798L3ZX"), name).toMatchObject({ ok: false, problem: "gstin_wrong" });
      expect(numberOfTax([of("gstin", "27AAACI4798L3ZW")], "IN", tax(1, name))?.value, name).toBe("27AAACI4798L3ZW");
    }
  });

  it.each<[string, string]>([
    ["GB", "Number plate fee"], ["GB", "Levy"], ["JP", "Registration fee"], ["US", "ID check fee"], ["US", "Tax on towels"], ["US", "City tax"], ["US", "Bottle deposit"],
    ["IN", "Cess"], ["IN", "Service charge"], ["CA", "Bottle fee"], ["CA", "Eco fee"], ["AU", "Card surcharge"], ["FR", "Taxe de séjour"], ["ES", "Tasa turística"],
  ])("in %s %s has a number by its own name", (country, name) => {
    expect(numberKindOfTax(country, name)).toBe("other");
  });
});

describe("a tax renamed or removed takes its own number with it, and never the business's or a licence's", () => {
  const [hst, gst, qst, fee, levy] = [tax(1, "HST"), tax(2, "GST"), tax(3, "QST"), tax(4, "Bottle fee"), tax(5, "City levy")];
  const GST = of("gst_hst", "123456789 RT0001");
  it.each<[string, TaxNumber[], NamedTax[], NamedTax[], TaxNumber[]]>([
    ["nothing changed", [GST, own(fee, "5"), license], [hst, fee], [hst, fee], [GST, own(fee, "5"), license]],
    ["its own name follows it", [own(fee, "5"), license], [fee], [tax(4, "Can fee")], [own(tax(4, "Can fee"), "5"), license]],
    ["removed: its number goes, and the license stays", [own(fee, "5"), license], [fee], [], [license]],
    ["the last tax of the business's registration removed: its number stays", [GST, license], [hst], [], [GST, license]],
    ["one of two that share it removed", [GST, license], [hst, gst], [hst], [GST, license]],
    ["a country's tax renamed to one of its own: the business's number stays where it is", [GST, license], [hst], [tax(1, "City tax")], [GST, license]],
    ["one of two that share it renamed: the other keeps it", [GST, license], [hst, gst], [tax(1, "City tax"), gst], [GST, license]],
    ["renamed to the country's tax: its old number is never made the business's", [license, own(fee, "123456789 RT0001")], [fee], [tax(4, "GST")], [license]],
    ["renamed to one whose number is held already: that one stands", [own(fee, "5"), GST], [fee, hst], [tax(4, "GST"), hst], [GST]],
    ["renamed within one registration", [GST], [hst], [tax(1, "GST 5")], [GST]],
    ["a registration with no tax yet stays, whatever happens to another", [of("qst", "9"), own(fee, "5")], [fee], [], [of("qst", "9")]],
    ["a tax added changes nothing", [GST], [hst], [hst, levy], [GST]],
    ["a tax added by the name a licence number has: the licence stays a licence", [license, plain("city LEVY", "7")], [], [levy], [license, plain("city LEVY", "7")]],
    ["the same, the licence called \"City levy number\"", [plain("City levy number", "7")], [], [levy], [plain("City levy number", "7")]],
    ["a tax that has its own number does not take another of its name", [own(levy, "7"), plain("City levy", "8")], [levy], [levy], [own(levy, "7"), plain("City levy", "8")]],
    ["a name that only starts the same is another number", [plain("City levy exemption", "7")], [], [levy], [plain("City levy exemption", "7")]],
    ["the numbers of two removed at once", [GST, of("qst", "9"), own(levy, "7")], [hst, qst, levy], [qst], [GST, of("qst", "9")]],
    ["every tax removed: the second registration's number goes with its last tax", [GST, of("qst", "9"), license], [hst, qst], [], [GST, license]],
  ])("%s", (_what, numbers, before, after, want) => {
    expect(followTaxes(numbers, "CA", before, after)).toEqual(want);
  });

  it("every number kept is the business's own, a tax's or a licence's, whichever of the taxes are renamed and removed", () => {
    const names = ["HST", "GST", "QST", "PST", "Bottle fee", "City levy"];
    let tried = 0;
    for (const a of names) {
      for (const b of names) {
        if (a === b) continue;
        for (const next of [...names, null]) {
          if (next === b) continue;
          tried += 1;
          const before = [tax(1, a), tax(2, b)];
          const after = next === null ? [tax(2, b)] : [tax(1, next), tax(2, b)];
          const start = withNumberOfTax(withNumberOfTax([license], "CA", tax(1, a), "111"), "CA", tax(2, b), "222");
          const held = followTaxes(start, "CA", before, after);
          const what = `${a}, ${b} -> ${String(next)}: ${JSON.stringify(held)}`;
          expect(held.includes(license), what).toBe(true);
          for (const n of held) if (n !== license && n !== ownNumberOf(held, "CA")) expect(after.some((t) => numberOfTax(held, "CA", t) === n), what).toBe(true);
          // The business's own number is never changed by what happens to a tax.
          expect(ownNumberOf(held, "CA"), what).toEqual(ownNumberOf(start, "CA"));
          expect(numbersOfNoTax(held, "CA", after), what).toEqual([license]);
          expect(readTaxDetails({ registeredName: null, numbers: held }, "CA", undefined, after), what).toMatchObject({ ok: true, details: { numbers: held } });
        }
      }
    }
    expect(tried).toBe(180);
  });
});

describe("a tax's own number, as it is kept", () => {
  const fee = tax(4, "Bottle fee");
  it("a licence number is nobody's tax number, whatever it is called", () => {
    const typedAs = (label: string) => readTaxDetails({ registeredName: null, numbers: [{ kind: "other", label, value: "555", taxRateId: null }] }, "CA", undefined, [fee]);
    for (const label of ["Bottle fee", "Bottle fee number", "Bottle", "TEST", "Fee number", "FSSAI Licence No.", "Udyam Registration No.", "KNLKNLKN"]) {
      const got = typedAs(label);
      expect([label, got]).toEqual([label, { ok: true, details: { registeredName: null, numbers: [plain(label, "555")], gstRegistration: null } }]);
      if (got.ok) expect(numberOfTax(got.details.numbers, "CA", fee), label).toBeNull();
    }
  });
  const typed = (over: Partial<TaxNumber>) => ({ registeredName: null, numbers: [{ ...own(fee, "555"), ...over }] });
  it("is called by the tax's name, whatever was sent, however long the name; one whose tax is gone is refused", () => {
    expect(readTaxDetails(typed({ label: "GSTIN" }), "CA", undefined, [fee])).toEqual({ ok: true, details: { registeredName: null, numbers: [own(fee, "555")], gstRegistration: null } });
    const long = tax(4, "A tax with a name of thirty ch");
    expect(readTaxDetails(typed({}), "CA", undefined, [long])).toMatchObject({ ok: true, details: { numbers: [{ label: "A tax with a name of thirty ch number" }] } });
    expect(readTaxDetails(typed({}), "CA", undefined, [tax(5, "Bottle fee")])).toMatchObject({ ok: false, index: 0, problem: "tax_gone" });
    expect(readTaxDetails(typed({ value: "078-05-1120" }), "US", undefined, [fee])).toMatchObject({ ok: false, problem: "social_security" });
    expect(readTaxDetails(typed({}), "US", undefined, [tax(4, "SSN")])).toMatchObject({ ok: false, problem: "social_security" });
  });

  it("one registration has one number, and a tax one of its own", () => {
    const numbers = (...list: TaxNumber[]) => readTaxDetails({ registeredName: null, numbers: list }, "CA", undefined, [fee]);
    expect(numbers(of("gst_hst", "1"), of("gst_hst", "2"))).toMatchObject({ ok: false, index: 1, problem: "number_twice" });
    expect(numbers(own(fee, "1"), own(fee, "2"))).toMatchObject({ ok: false, index: 1, problem: "number_twice" });
    expect(numbers(license, { ...license, value: "4412" })).toMatchObject({ ok: true });
  });

  it.each<[string, string, string]>([
    ["US", "Sales tax number", "102-345678"],
    ["CA", "HST exemption number", "77"],
    ["IN", "Shop Act license", "MH/12"],
    ["IN", "PAN", "AAACI4798L"],
    ["IN", "FSSAI Licence No.", "10019011001234"],
    ["IN", "Udyam Registration No.", "UDYAM-AS-03-0012345"],
    ["US", "Business license", "2024-118345"],
  ])("in %s a licence number called %s is kept as typed", (country, label, value) => {
    expect(readTaxDetails({ registeredName: null, numbers: [{ kind: "other", label, value }] }, country)).toMatchObject({ ok: true, details: { numbers: [{ kind: "other", label, value, taxRateId: null }] } });
  });

  it.each<[string, string, string]>([
    ["IN", "GSTIN", "27AAACI4798L3ZW"],
    ["IN", "GST number", "27aaaci4798l3zw"],
    ["IN", "GST No.", "27AAACI4798L3ZX"],
    ["IN", "gst", "not a gstin"],
    ["CA", "HST number", "123456789 RT0001"],
    ["CA", "QST number", "1234567890 TQ0001"],
    ["GB", "VAT", "GB 123 4567 89"],
    ["AU", "ABN number", "51 824 753 556"],
    ["US", "Tax ID", "94-2404110"],
    // Round one, H2: the names printed on real receipts and certificates, not the app's own labels.
    ["GB", "VAT Reg No", "GB 123 4567 89"],
    ["GB", "VAT Reg. No.", "GB 123 4567 89"],
    ["GB", "VAT registration number", "GB123456789"],
    ["GB", "VAT ID", "GB123456789"],
    ["GB", "V.A.T. No.", "GB123456789"],
    ["IE", "VAT Reg. No.", "IE1234567WA"],
    ["IN", "GST Registration No.", "27AAACI4798L3ZX"],
    ["IN", "GST Reg No", "27AAACI4798L3ZW"],
    ["IN", "GST IN", "27AAACI4798L3ZW"],
    ["IN", "Goods and Services Tax No.", "27AAACI4798L3ZW"],
    ["AU", "Australian Business Number", "51 824 753 556"],
    ["AU", "A.B.N.", "51 824 753 556"],
    ["CA", "GST Registration No.", "123456789 RT0001"],
    ["CA", "TPS/TVH", "123456789 RT0001"],
    ["CA", "Business Number", "123456789"],
    ["FR", "N° TVA", "FR40303265045"],
    ["FR", "Numéro de TVA", "FR40303265045"],
    ["FR", "TVA intracommunautaire", "FR40303265045"],
    ["ES", "CIF", "B12345674"],
    ["ES", "NIF-IVA", "ESB12345674"],
    ["JP", "Invoice registration number", "T1234567890123"],
    ["JP", "Registration No.", "T1234567890123"],
    ["US", "EIN", "94-2404110"],
    ["US", "Federal Tax ID", "94-2404110"],
    ["US", "Tax ID number", "94-2404110"],
    ["US", "FEIN", "94-2404110"],
    // The re-check, H2: more names from real papers, in any order and with a country or a filler word among them.
    ["IN", "GSTIN/UIN", "27AAACI4798L3ZW"], ["IN", "GSTN", "27AAACI4798L3Z"], ["IN", "Our GST No", "27AAACI4798L3Z"], ["IN", "Company GSTIN", "27AAACI4798L3Z"],
    ["ES", "NIF/CIF", "B12345674"], ["ES", "NIF/NIE", "B12345674"], ["ES", "CIF/NIF", "B12345674"], ["ES", "NIF intracomunitario", "ESB12345674"],
    ["GB", "VAT/Tax No", "GB123456789"], ["GB", "UK VAT number", "GB123456789"], ["GB", "GB VAT", "123456789"], ["GB", "VRN", "123456789"],
    ["IE", "VAT/TIN", "IE1234567WA"], ["IE", "IE VAT No", "IE1234567WA"],
    ["FR", "N° TVA intracom.", "FR40303265045"], ["FR", "Numéro d'identification TVA", "FR40303265045"],
    ["CA", "GST/QST", "123456789 RT0001"], ["CA", "TPS/TVQ", "123456789 RT0001"], ["CA", "BN/GST", "123456789"], ["CA", "GST/HST account number", "123456789 RT0001"],
    ["AU", "ABN/GST", "51 824 753 556"], ["AU", "ABN / ACN", "51 824 753 556"],
    ["JP", "適格請求書発行事業者登録番号", "T1234567890123"],
    ["US", "Tax ID/EIN", "94-2404110"], ["US", "Federal EIN", "94-2404110"], ["US", "IRS EIN", "94-2404110"], ["US", "Employer Identification Number", "94-2404110"],
    // The second re-check, Low 4.
    ["US", "Federal ID", "94-2404110"], ["US", "Federal ID No.", "94-2404110"], ["US", "Fed ID", "94-2404110"], ["US", "Business Tax ID", "94-2404110"],
    ["GB", "VAT Nr", "GB123456789"], ["CA", "CRA Business Number", "123456789"], ["CA", "BC PST", "PST-1234-5678"], ["CA", "Ontario HST number", "123456789 RT0001"],
    ["FR", "TVA intra.", "FR40303265045"], ["FR", "Identifiant TVA", "FR40303265045"],
    ["IN", "Supplier GSTIN", "27AAACI4798L3Z"], ["IN", "GSTIN of supplier", "27AAACI4798L3Z"], ["IN", "Provisional GSTIN", "27AAACI4798L3Z"], ["JP", "インボイス番号", "T1234567890123"],
    // In India a number shaped as a GSTIN is one, whatever it is called, right or wrong.
    ["IN", "Licence", "27AAACI4798L3ZX"],
    ["IN", "Shop Act license", "27aaaci4798l3zw"],
  ])("in %s a tax number typed as a licence called %s is refused, so none is printed unchecked", (country, label, value) => {
    expect(readTaxDetails({ registeredName: null, numbers: [{ kind: "other", label, value }] }, country)).toMatchObject({ ok: false, index: 0, problem: "label_is_tax_number" });
  });

  // Names of real licences that hold the same words, and stay licences.
  it.each<[string, string, string]>([
    ["CA", "HST exemption number", "E-4411"],
    ["CA", "Business licence", "BL-2026-0042"],
    ["GB", "Company number", "01234567"],
    ["GB", "Companies House No.", "01234567"],
    ["IN", "Udyam Registration No.", "UDYAM-AS-03-0012345"],
    ["IN", "FSSAI Licence No.", "10019011001234"],
    ["IN", "Trade Licence No.", "GMC/TL/2026/1234"],
    ["IN", "PAN", "AAACI4798L"],
    ["AU", "Liquor licence", "LIQO660012345"],
    ["AU", "ACN", "004 085 616"],
    ["FR", "SIRET", "303 265 045 00016"],
    ["FR", "RCS Paris", "303 265 045"],
    ["ES", "Registro Mercantil", "T 1234 F 56"],
    ["JP", "古物商許可", "301234567890"],
    ["US", "Sales tax permit", "3-20123-4567-8"],
    ["US", "Seller's permit", "SR-AB-12-345678"],
    ["US", "Business license", "2024-118345"],
    ["US", "City tax number", "CT-0042118"],
    ["IE", "Company Reg. No.", "IE-123456"],
    ["GB", "Tax-free shopping permit", "TF-22"], ["CA", "GST exemption certificate", "E-1"], ["CA", "Liquor licence", "LL-9"], ["IN", "GST Suvidha Kendra ID", "GSK-1"],
    ["AU", "Business name certificate", "BR-7"], ["US", "State tax ID", "ST-0042118"], ["US", "Tax exempt certificate", "TX-EX-1"], ["FR", "TVA exonération", "EX-1"],
    // The second re-check, Low 5: a company's own number.
    ["AU", "Business registration number", "BR-7"], ["CA", "Business registration number", "BR-7"], ["CA", "Quebec registration number", "1160000000"],
    ["CA", "Provincial registration number", "PR-1"], ["JP", "Company registration number", "0100-01-123456"], ["US", "Employer account number", "EA-12-3456"],
    ["IN", "Shop Act Reg No", "SA-12"], ["GB", "Premises licence", "PL-0042"], ["JP", "Company number", "0100-01-123456"],
  ])("in %s a licence called %s is not taken for a tax number", (country, label, value) => {
    expect(readTaxDetails({ registeredName: null, numbers: [{ kind: "other", label, value }] }, country)).toMatchObject({ ok: true, details: { numbers: [{ kind: "other", label, value: value.trim(), taxRateId: null }] } });
  });

  // Round one, L1 and L2, sent straight to the route.
  it("Spain keeps one of its NIF and its VAT number, and a tax of the business's registration has no number by its own name", () => {
    expect(readTaxDetails({ registeredName: null, numbers: [{ kind: "nif", label: null, value: "B12345674" }, { kind: "vat", label: null, value: "ESB12345674" }] }, "ES")).toMatchObject({ ok: false, index: 1, problem: "number_twice" });
    const cgst = tax(1, "CGST");
    expect(readTaxDetails({ registeredName: null, numbers: [{ kind: "other", label: "x", value: "NOT A GSTIN", taxRateId: cgst.id }] }, "IN", NO_TAX_DETAILS, [cgst])).toMatchObject({ ok: false, problem: "label_is_tax_number" });
    const cess = tax(2, "Cess");
    expect(readTaxDetails({ registeredName: null, numbers: [{ kind: "other", label: "x", value: "C-9", taxRateId: cess.id }] }, "IN", NO_TAX_DETAILS, [cess]).ok).toBe(true);
  });

  it("one kept from before under such a name stays as it is", () => {
    const old = plain("GST number", "789789");
    expect(readTaxDetails({ registeredName: "Shakti Fitness Private Limited", numbers: [old] }, "IN", { registeredName: null, numbers: [old] })).toMatchObject({ ok: true, details: { numbers: [old] } });
  });

  it("each of ten taxes can have its own, with five licence numbers and no sixth", () => {
    const taxes = Array.from({ length: 10 }, (_, i) => tax(i, `Levy ${String(i)}`));
    const licences = Array.from({ length: LICENCE_NUMBERS_MAX }, (_, i) => ({ ...license, value: `L${String(i)}` }));
    const numbers = [...taxes.map((t, i) => own(t, String(i))), ...licences];
    expect(readTaxDetails({ registeredName: null, numbers }, "US", undefined, taxes)).toEqual({ ok: true, details: { registeredName: null, numbers, gstRegistration: null } });
    expect(readTaxDetails({ registeredName: null, numbers: [...numbers, { ...license, value: "L9" }] }, "US", undefined, taxes)).toMatchObject({ ok: false, problem: "too_many_licences" });
    // One who had more before the limit keeps them, and can add no more.
    const six = [...licences, { ...license, value: "L9" }];
    expect(readTaxDetails({ registeredName: null, numbers: six }, "US", { registeredName: null, numbers: six })).toMatchObject({ ok: true });
    expect(readTaxDetails({ registeredName: null, numbers: [...six, { ...license, value: "L10" }] }, "US", { registeredName: null, numbers: six })).toMatchObject({ ok: false, problem: "too_many_licences" });
    expect(numberKindOfTax("US", "Levy 1")).toBe("other");
  });
});

describe("the business's own number, the taxes' and the licences' are told apart", () => {
  const gstin = of("gstin", "27AAACI4798L3ZW");
  it("the own number is the country's first kind, with or without a tax", () => {
    expect(ownNumberOf([license, gstin], "IN")).toBe(gstin);
    expect(ownNumberOf([license], "IN")).toBeNull();
    expect(ownNumberOf([of("qst", "9")], "CA")).toBeNull();
    expect(ownNumberOf([of("vat", "ESB1")], "ES")?.value).toBe("ESB1");
    expect(ownNumberOf([of("us_tax_id", "74-1234567")], "US")?.value).toBe("74-1234567");
    expect(ownNumberOf([gstin], null)).toBeNull();
    expect(ownNumberKind("JP")).toBe("jp_registration");
  });
  it("what is left over is listed, so no number a receipt prints is missing from the page", () => {
    const [cgst, cess] = [tax(1, "CGST"), tax(2, "Cess")];
    const numbers = [gstin, own(cess, "C-9"), license, of("qst", "9")];
    expect(numbersOfNoTax(numbers, "IN", [cgst, cess])).toEqual([license, of("qst", "9")]);
    expect(licenceNumbersOf(numbers)).toEqual([license]);
    const shown = [ownNumberOf(numbers, "IN"), numberOfTax(numbers, "IN", cgst), numberOfTax(numbers, "IN", cess), ...numbersOfNoTax(numbers, "IN", [cgst, cess])];
    for (const n of numbers) expect(shown).toContain(n);
  });
});

describe("what the paper is called", () => {
  const abn: TaxDetails = { registeredName: "Harbour Fitness Pty Ltd", numbers: [{ kind: "abn", label: null, value: "51 824 753 556", taxRateId: null }], gstRegistration: null };
  const line = (taxes: { name: string | null; pcm: number; included: boolean; minor: number }[]) => ({ name: "Towel", quantity: 1, unitPriceMinor: 1100, amounts: { listedMinor: 1100, discount: null, taxes, totalMinor: 1100 } });
  const gst = (name: string, minor = 100) => ({ name, pcm: 10_000, included: true, minor });
  const sale = (...lines: ReturnType<typeof line>[]) => ({ kind: "sale" as const, lines });

  it.each(["GST", "gst", "G.S.T.", "GST 10%", "Goods and Services Tax", "Goods & services tax"])("a sale with a tax called %s, at a business with an ABN, is a tax invoice", (name) => {
    expect(receiptDocument(sale(line([gst(name)])), abn)).toBe("tax_invoice");
    expect(receiptDocument(sale(line([]), line([gst(name)])), abn)).toBe("tax_invoice");
  });

  it("no GST charged, another tax, or no ABN on that day: a receipt", () => {
    expect(receiptDocument(sale(line([])), abn)).toBe("receipt");
    expect(receiptDocument(sale(line([gst("GST", 0)])), abn)).toBe("receipt");
    expect(receiptDocument(sale(line([gst("Service charge"), gst("VAT"), gst("GSTAR levy")])), abn)).toBe("receipt");
    expect(receiptDocument(sale(line([{ ...gst("GST"), name: null }])), abn)).toBe("receipt");
    expect(receiptDocument(sale(line([gst("GST")])), NO_TAX_DETAILS)).toBe("receipt");
    // Canada's GST number, and India's until its own job, make no tax invoice.
    for (const kind of ["gst_hst", "gstin", "vat"] as const) expect(receiptDocument(sale(line([gst("GST")])), { registeredName: null, numbers: [{ kind, label: null, value: "1", taxRateId: null }] })).toBe("receipt");
  });

  it("a bill paid in parts has one, the payment that finishes it, and a refund none", () => {
    const amounts = line([gst("GST")]).amounts;
    const part = (leftMinor: number) => ({ kind: "payment" as const, amounts, balance: { paidBeforeMinor: 300, leftMinor } });
    expect(receiptDocument({ kind: "payment", amounts, balance: null }, abn)).toBe("tax_invoice");
    expect(receiptDocument(part(400), abn)).toBe("receipt");
    expect(receiptDocument(part(0), abn)).toBe("tax_invoice");
    expect(receiptDocument({ kind: "refund" }, abn)).toBe("receipt");
  });

  it("a number is printed under its own name", () => {
    expect(taxNumberLabel({ kind: "other", label: "Licence", value: "4411", taxRateId: null })).toBe("Licence");
    expect(taxOnReceipt(abn)).toEqual({ registeredName: "Harbour Fitness Pty Ltd", taxNumbers: [{ label: "ABN", value: "51 824 753 556" }] });
  });
});

describe("a number typed beside its tax, on Sell or Memberships", () => {
  const tax = (name: string): NamedTax => ({ id: `id-${name}`, name });
  const kept = (kind: TaxNumber["kind"], value: string, over: Partial<TaxNumber> = {}): TaxNumber => ({ kind, label: null, value, taxRateId: null, ...over });
  const own = (name: string, value: string) => kept("other", value, { label: `${name} number`, taxRateId: `id-${name}` });
  const license = kept("other", "4411", { label: "Business license" });

  it.each<[string, string, string, TaxNumber[], string | null, TaxNumber[]]>([
    ["the first, tidied", "CA", "HST", [license], " 123456789  RT0001 ", [license, kept("gst_hst", "123456789 RT0001")]],
    ["a tax of its own name", "US", "City tax", [], "TX-5512", [own("City tax", "TX-5512")]],
    ["changed for every tax that shares it", "IN", "SGST", [kept("gstin", "27AAACI4798L3ZW")], "18aabcu9603r1zm", [kept("gstin", "18AABCU9603R1ZM")]],
    ["emptied", "CA", "Levy", [license, own("Levy", "5")], "  ", [license]],
    ["taken off", "CA", "Levy", [own("Levy", "5"), license], null, [license]],
  ])("%s", (_, country, name, held, typed, after) => {
    expect(readNumberOfTax(held, country, tax(name), typed)).toEqual({ ok: true, numbers: after });
  });

  it("a wrong one is refused by the one rule, and one saved before that rule never stops another", () => {
    const refused = (country: string, name: string, typed: string) => {
      const read = readNumberOfTax([], country, tax(name), typed);
      return read.ok ? null : read.problem;
    };
    expect(refused("US", "Sales tax", "078-05-1120")).toBe("social_security");
    expect(refused("US", "City tax", "078-05-1120")).toBe("social_security");
    expect(refused("IN", "CGST", "27AAACI4798L3ZX")).toBe("gstin_wrong");
    const old = kept("gstin", "NOT-A-GSTIN");
    expect(readNumberOfTax([old], "IN", tax("Cess"), "C-1")).toEqual({ ok: true, numbers: [old, own("Cess", "C-1")] });
    const full = Array.from({ length: TAX_NUMBERS_MAX }, (_, i) => kept("other", String(i), { label: `Permit ${String(i)}` }));
    expect(readNumberOfTax(full, "CA", tax("Levy"), "5")).toEqual({ ok: false, problem: "too_many_numbers" });
  });
});

describe("the member's app reads the receipt it always has", () => {
  it("nothing 30a-i added reaches it, and everything else does", () => {
    const old = {
      kind: "sale", number: 7, gym: { name: "Harbour Fitness", address: "1 Quay St" }, on: "2026-12-25", person: "Ana", personDeleted: false, by: null, currency: "AUD", cancelled: false,
      lines: [{ name: "Towel", quantity: 1, unitPriceMinor: 1100, amounts: { listedMinor: 1100, discount: null, taxes: [], totalMinor: 1100 } }],
      totalMinor: 1100, method: "cash", refunds: [],
    };
    const before = receiptForPhone(receiptSchema.parse(old));
    const now = receiptSchema.parse({ ...old, document: "tax_invoice", gym: { ...old.gym, registeredName: "Harbour Pty Ltd", taxNumbers: [{ label: "ABN", value: "51 824 753 556" }] } });
    expect(receiptForPhone(now)).toEqual(before);
    expect(Object.keys(before)).not.toContain("document");
    expect(before.gym).toEqual({ name: "Harbour Fitness", address: "1 Quay St" });
  });
});
