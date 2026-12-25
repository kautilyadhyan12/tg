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
  isGstin,
  readTaxDetails,
  receiptDocument,
  receiptForPhone,
  receiptSchema,
  sameTaxDetails,
  taxNumberAskedIn,
  taxNumberKindsFor,
  taxNumberLabel,
  taxOnReceipt,
  type TaxDetails,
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
    const abn = { kind: "abn", label: null, value: "51 824 753 556" } as const;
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
    const gst = { kind: "gst_hst", label: null, value: "123456789 RT0001" } as const;
    const qst = { kind: "qst", label: null, value: "1234567890 TQ0001" } as const;
    const both: TaxDetails = { registeredName: "Iron House Inc.", numbers: [gst, qst] };
    expect(sameTaxDetails(both, { ...both, numbers: [{ ...gst }, { ...qst }] })).toBe(true);
    expect(sameTaxDetails(both, { ...both, numbers: [qst, gst] })).toBe(false);
    expect(sameTaxDetails(both, { ...both, numbers: [gst] })).toBe(false);
    expect(sameTaxDetails(both, { ...both, registeredName: null })).toBe(false);
    expect(sameTaxDetails(both, { ...both, numbers: [gst, { ...qst, value: "1234567890 TQ0002" }] })).toBe(false);
  });
});

describe("what the paper is called", () => {
  const abn: TaxDetails = { registeredName: "Harbour Fitness Pty Ltd", numbers: [{ kind: "abn", label: null, value: "51 824 753 556" }] };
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
    for (const kind of ["gst_hst", "gstin", "vat"] as const) expect(receiptDocument(sale(line([gst("GST")])), { registeredName: null, numbers: [{ kind, label: null, value: "1" }] })).toBe("receipt");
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
    expect(taxNumberLabel({ kind: "other", label: "Licence", value: "4411" })).toBe("Licence");
    expect(taxOnReceipt(abn)).toEqual({ registeredName: "Harbour Fitness Pty Ltd", taxNumbers: [{ label: "ABN", value: "51 824 753 556" }] });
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
