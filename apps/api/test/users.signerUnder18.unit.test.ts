// Who signs a business's agreement for a person in the app (14e-i-b): a parent or guardian when the person is under 18 by
// their own date of birth or a business's list, or by the record the agreement is for; the younger wins. Every class of
// person against every class of record, each answer written out by hand, never worked out by the rule under test.
import { describe, expect, it } from "vitest";
import { signerUnder18 } from "../src/modules/users/age.js";

// The business's day.
const TODAY = "2026-12-06";

const RECORDS = [
  ["no date of birth on the list", null],
  ["17 on the list", "2009-06-01"],
  ["17 on the list, 18 tomorrow", "2008-12-07"],
  ["18 today on the list", "2008-12-06"],
  ["an adult on the list", "1990-01-01"],
  ["a date the list cannot read", "x-01-01"],
] as const;

// The person's own answer, as `personAge` gives it on their own day.
const PEOPLE = [
  ["no account", null],
  ["no date of birth, no business list says under 18", { dateOfBirth: null, under18: false }],
  ["no date of birth, another business's list says under 18", { dateOfBirth: null, under18: true }],
  ["17 by their own date of birth", { dateOfBirth: "2009-06-01", under18: true }],
  ["an adult by their own date of birth", { dateOfBirth: "1990-01-01", under18: false }],
  ["18 today by their own date of birth", { dateOfBirth: "2008-12-06", under18: false }],
  ["18 on their own day already, 17 still on the business's day", { dateOfBirth: "2008-12-07", under18: false }],
] as const;

// One row a person, one column a record, in the orders above: true = a parent or guardian signs, false = they sign
// themselves, null = the record has no date of birth, so they choose. A person's own adult date of birth never makes it
// false: a parent's account can hold a child's record (round one H1).
const EXPECTED: readonly (readonly (boolean | null)[])[] = [
  [null, true, true, false, false, null],
  [null, true, true, false, false, null],
  [true, true, true, true, true, true],
  [true, true, true, true, true, true],
  [null, true, true, false, false, null],
  [null, true, true, false, false, null],
  [true, true, true, true, true, true],
];

describe("who signs a business's agreement in the app: every person against every record", () => {
  const cases = PEOPLE.flatMap(([who, person], i) =>
    RECORDS.map(([record, dateOfBirth], j) => ({ who, person, record, dateOfBirth, expected: EXPECTED[i]?.[j] })),
  );

  it("covers every person and every record", () => {
    expect(cases).toHaveLength(42);
    expect(cases.every((c) => c.expected !== undefined)).toBe(true);
  });

  it.each(cases)("$who, $record", ({ person, dateOfBirth, expected }) => {
    expect(signerUnder18(person, dateOfBirth, TODAY)).toBe(expected);
  });

  it("the younger wins both ways: 17 by their own and an adult on the list, or an adult by their own and 17 on the list", () => {
    expect(signerUnder18({ dateOfBirth: "2009-06-01", under18: true }, "1990-01-01", TODAY)).toBe(true);
    expect(signerUnder18({ dateOfBirth: "1990-01-01", under18: false }, "2009-06-01", TODAY)).toBe(true);
  });
});
