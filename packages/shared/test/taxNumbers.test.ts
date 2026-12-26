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
    expect(problem("US", "other", value)).toBe("nine_digits");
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
    const held: TaxDetails = { registeredName: null, numbers: [abn] };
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
    const both: TaxDetails = { registeredName: "Iron House Inc.", numbers: [gst, qst] };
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
    ["ES", "IVA", "VAT number"],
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
    expect(withNumberOfTax(two, "CA", hst, null)).toEqual([license, own(fee, "555")]);
    expect(withNumberOfTax(one, "CA", fee, "")).toEqual(one);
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
      expect([label, got]).toEqual([label, { ok: true, details: { registeredName: null, numbers: [plain(label, "555")] } }]);
      if (got.ok) expect(numberOfTax(got.details.numbers, "CA", fee), label).toBeNull();
    }
  });
  const typed = (over: Partial<TaxNumber>) => ({ registeredName: null, numbers: [{ ...own(fee, "555"), ...over }] });
  it("is called by the tax's name, whatever was sent, however long the name; one whose tax is gone is refused", () => {
    expect(readTaxDetails(typed({ label: "GSTIN" }), "CA", undefined, [fee])).toEqual({ ok: true, details: { registeredName: null, numbers: [own(fee, "555")] } });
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
  ])("in %s a tax number typed as a licence called %s is refused, so none is printed unchecked", (country, label, value) => {
    expect(readTaxDetails({ registeredName: null, numbers: [{ kind: "other", label, value }] }, country)).toMatchObject({ ok: false, index: 0, problem: "label_is_tax_number" });
  });

  it("one kept from before under such a name stays as it is", () => {
    const old = plain("GST number", "789789");
    expect(readTaxDetails({ registeredName: "Shakti Fitness Private Limited", numbers: [old] }, "IN", { registeredName: null, numbers: [old] })).toMatchObject({ ok: true, details: { numbers: [old] } });
  });

  it("each of ten taxes can have its own, with five licence numbers and no sixth", () => {
    const taxes = Array.from({ length: 10 }, (_, i) => tax(i, `Levy ${String(i)}`));
    const licences = Array.from({ length: LICENCE_NUMBERS_MAX }, (_, i) => ({ ...license, value: `L${String(i)}` }));
    const numbers = [...taxes.map((t, i) => own(t, String(i))), ...licences];
    expect(readTaxDetails({ registeredName: null, numbers }, "US", undefined, taxes)).toEqual({ ok: true, details: { registeredName: null, numbers } });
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
  const abn: TaxDetails = { registeredName: "Harbour Fitness Pty Ltd", numbers: [{ kind: "abn", label: null, value: "51 824 753 556", taxRateId: null }] };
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

  it("a wrong one is refused by the rule Settings uses, and one saved before that rule never stops another", () => {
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
