// NOBODY THE LIST SAYS IS UNDER THE APP'S AGE FOR THE BUSINESS'S COUNTRY IS INVITED (14e-ii; 18 everywhere from
// RULINGS 2026-09-24 until then).
//
// The worst thing this rule could do to a real person: email a child an invitation into the app, a 15-year-old at a
// business in the United States, or a 17-year-old at one in India. The ages below are written by hand from the laws
// 14e-i read (COPPA, the Privacy Commissioner's guidelines, UK GDPR Article 8, GDPR Article 8, India's DPDP Act 2023),
// never from the code's own table; the countries include ones a business can be in whose law nobody has read, one no
// business can pick, a country never asked, and a code written as no country is. The birthdays are the ones a
// business's export holds (a junior on a family plan, somebody turning 16 or 18 today or tomorrow, a leap-day
// birthday), read on the business's own calendar day, not the server's.
import { describe, expect, it } from "vitest";
import { SUPPORTED_COUNTRIES, turnsAgeOn } from "@app/shared";
import { businessAppAge, underAgeAt, underAgeOn } from "../src/modules/orgs/invites/age.js";

describe("businessAppAge — the age a business invites from, by its country", () => {
  const cases: [string, string | null, number][] = [
    ["the United States: COPPA's child is under 13, the app's lowest is 16", "US", 16],
    ["Canada: the Privacy Commissioner's guidelines say under 13", "CA", 16],
    ["the United Kingdom: UK GDPR Article 8 says 13", "GB", 16],
    ["Ireland: GDPR Article 8, at most 16", "IE", 16],
    ["France: GDPR Article 8, at most 16", "FR", 16],
    ["Spain: GDPR Article 8, at most 16", "ES", 16],
    ["Germany: GDPR Article 8, at most 16", "DE", 16],
    ["India: the DPDP Act's child has not completed 18", "IN", 18],
    ["Australia: a business can be there; nobody has read its law", "AU", 18],
    ["Japan: a business can be there; nobody has read its law", "JP", 18],
    ["New Zealand: no business can pick it, and nobody has read its law", "NZ", 18],
    ["Norway: in Europe but not the EU; its law was not read", "NO", 18],
    ["a business made before its country was asked", null, 18],
    ["a code in lower case is no country", "us", 18],
    ["an empty country", "", 18],
  ];
  for (const [name, country, age] of cases) {
    it(name, () => {
      expect(businessAppAge(country)).toBe(age);
    });
  }

  it("every country a business can pick has its age written in the cases above, so a new one is decided by a person", () => {
    const decided = new Map(cases.map(([, country, age]) => [country, age]));
    for (const country of SUPPORTED_COUNTRIES) expect([country, decided.has(country)]).toEqual([country, true]);
  });
});

describe("underAgeOn — the list's date of birth against the business's today and its age", () => {
  const cases: [string, string | null, string, number, boolean][] = [
    ["a junior on a family plan, 16, where the business invites from 18", "2010-03-14", "2026-09-25", 18, true],
    ["a junior on a family plan, 16, where it invites from 16", "2010-03-14", "2026-09-25", 16, false],
    ["15, the day before turning 16", "2010-09-26", "2026-09-25", 16, true],
    ["16 today", "2010-09-25", "2026-09-25", 16, false],
    ["17, the day before turning 18, where it invites from 18", "2008-09-26", "2026-09-25", 18, true],
    ["17, the day before turning 18, where it invites from 16", "2008-09-26", "2026-09-25", 16, false],
    ["18 today", "2008-09-25", "2026-09-25", 18, false],
    ["18 yesterday", "2008-09-24", "2026-09-25", 18, false],
    ["an adult parent", "1979-06-02", "2026-09-25", 18, false],
    // 18 years after a leap year is never a leap year, so the 29th is not there; 16 years after one always is.
    ["born 29 February: still 17 on 28 February", "2008-02-29", "2026-02-28", 18, true],
    ["born 29 February: 18 on 1 March", "2008-02-29", "2026-03-01", 18, false],
    ["born 29 February: 16 on 29 February, 16 years on", "2012-02-29", "2028-02-29", 16, false],
    ["born 29 February: still 15 on 28 February, 16 years on", "2012-02-29", "2028-02-28", 16, true],
    ["born 28 February: 18 on 28 February", "2008-02-28", "2026-02-28", 18, false],
    ["born 31 December, the day before", "2008-12-31", "2026-12-30", 18, true],
    ["born 31 December, 18 that day", "2008-12-31", "2026-12-31", 18, false],
    ["born 1 January, 16 that day", "2010-01-01", "2026-01-01", 16, false],
    ["a date of birth in the future (a typo) is not old enough", "2027-01-01", "2026-09-25", 16, true],
    ["a date of birth of today (a typo) is not old enough", "2026-09-25", "2026-09-25", 16, true],
    ["born in 1900", "1900-01-01", "2026-09-25", 18, false],
    ["no date of birth on the list: invited as before", null, "2026-09-25", 18, false],
    ["no date of birth on the list, where it invites from 16", null, "2026-09-25", 16, false],
    // The database writes ISO dates; any other shape (a changed DateStyle) cannot be judged.
    ["a date in another shape is not taken as old enough", "14/03/1990", "2026-09-25", 16, true],
    ["a date with a time on it is not taken as old enough", "1990-03-14 00:00:00", "2026-09-25", 16, true],
  ];
  for (const [name, dateOfBirth, today, age, under] of cases) {
    it(name, () => {
      expect(underAgeOn(dateOfBirth, today, age)).toBe(under);
    });
  }
});

describe("underAgeAt — the day is the BUSINESS's, not the server's, and the age its country's", () => {
  // 20:00 on 24 September in London is already 25 September in Auckland.
  const instant = new Date("2026-09-24T20:00:00Z");
  it("a business in Auckland (New Zealand, 18): the person turned 18 today", () => {
    expect(underAgeAt("2008-09-25", instant, { timezone: "Pacific/Auckland", country: "NZ" })).toBe(false);
  });
  it("a business in Los Angeles (the United States, 16): the person is still 15 there", () => {
    expect(underAgeAt("2010-09-25", instant, { timezone: "America/Los_Angeles", country: "US" })).toBe(true);
  });
  it("a business in Sydney (Australia, 18): 16 is too young", () => {
    expect(underAgeAt("2010-01-01", instant, { timezone: "Australia/Sydney", country: "AU" })).toBe(true);
  });
  it("a business in Kolkata (India, 18) and one with no country: 17 is too young; in London (16) it is not", () => {
    expect(underAgeAt("2009-01-01", instant, { timezone: "Asia/Kolkata", country: "IN" })).toBe(true);
    expect(underAgeAt("2009-01-01", instant, { timezone: "Europe/London", country: null })).toBe(true);
    expect(underAgeAt("2009-01-01", instant, { timezone: "Europe/London", country: "GB" })).toBe(false);
  });
});

describe("turnsAgeOn — the day Invite's page says someone can be invited from", () => {
  const cases: [string, string, number, string | null][] = [
    ["a junior on a family plan, at 18", "2010-03-14", 18, "2028-03-14"],
    ["a junior on a family plan, at 16", "2010-03-14", 16, "2026-03-14"],
    ["born 29 February: 1 March, 18 years on", "2008-02-29", 18, "2026-03-01"],
    ["born 29 February: 29 February, 16 years on", "2012-02-29", 16, "2028-02-29"],
    ["born 28 February", "2008-02-28", 18, "2026-02-28"],
    ["born 31 December", "2008-12-31", 18, "2026-12-31"],
    ["born 1 January", "2010-01-01", 16, "2026-01-01"],
    ["a date in another shape has no day", "14/03/1990", 16, null],
  ];
  for (const [name, dateOfBirth, age, day] of cases) {
    it(name, () => {
      expect(turnsAgeOn(dateOfBirth, age)).toBe(day);
    });
  }

  it("is the first day underAgeOn says old enough, for every birthday of a leap year, at 16 and at 18", () => {
    const dayOf = (at: Date) => at.toISOString().slice(0, 10);
    for (const age of [16, 18]) {
      for (let at = new Date("2008-01-01T00:00:00Z"); at.getUTCFullYear() === 2008; at = new Date(at.getTime() + 86_400_000)) {
        const born = dayOf(at);
        const from = turnsAgeOn(born, age);
        if (from === null) throw new Error(`no day for ${born}`);
        const before = dayOf(new Date(new Date(`${from}T00:00:00Z`).getTime() - 86_400_000));
        expect([born, age, underAgeOn(born, before, age), underAgeOn(born, from, age)]).toEqual([born, age, true, false]);
      }
    }
  });
});
