// The app's age (14e-i). The cases come from outside the code: the laws as read on 2026-12-05
// (appAge.ts names each), the time zones Android phones report, and the language tags they
// send, including countries and shapes the table has never heard of.
import { describe, expect, it } from "vitest";
import {
  ADULT_AGE,
  APP_AGE_LAWS,
  APP_AGE_LOWEST,
  APP_AGE_ZONES,
  START_VERSION,
  startMarkCovers,
  START_WORDS,
  phoneKeptSessionSchema,
  ageOn,
  appAgeFor,
  countryOfLocale,
  countryOfTimeZone,
  dateBoxOrder,
  dateOfBirthSchema,
  dateOfBirthText,
  startRequestSchema,
  typedDateOfBirth,
  daysInMonth,
  birthYears,
  MONTH_SHORT,
  AGREEMENT_WORDING,
  under18On,
  adultOnlyByUs,
  dateOfBirthChangeSchema,
} from "../src/index.js";

describe("which age a phone gets", () => {
  // [time zone, language tag, the app's age, why]
  const phones: [string | null, string | null, number, string][] = [
    ["America/New_York", "en-US", 16, "COPPA's age is 13; the app's lowest is 16"],
    ["America/Los_Angeles", "es-US", 16, "a Spanish-speaking phone in California"],
    ["Pacific/Honolulu", "en-US", 16, "Hawaii is the United States"],
    ["America/Toronto", "fr-CA", 16, "Canada: a parent agrees under 13"],
    ["Europe/London", "en-GB", 16, "UK GDPR says 13"],
    ["Europe/Berlin", "de-DE", 16, "GDPR: 16 at most"],
    ["Europe/Dublin", "ga-IE", 16, "Ireland, in Irish"],
    ["Atlantic/Canary", "es-ES", 16, "the Canary Islands are Spain"],
    ["Asia/Kolkata", "en-IN", 18, "India: a child is under 18"],
    ["Asia/Calcutta", "hi-IN", 18, "India's old zone name, which older phones still send"],
    ["Asia/Kolkata", "en-US", 18, "an Indian phone left on English (United States): the zone wins"],
    ["America/New_York", "en-IN", 18, "an Indian phone in New York: India's age is the higher"],
    ["Europe/Zurich", "de-CH", 18, "Switzerland is not in the EU and its law has not been read"],
    ["Europe/Oslo", "nb-NO", 18, "Norway: GDPR through the EEA, not read yet"],
    ["America/Sao_Paulo", "pt-BR", 18, "Brazil, not read"],
    ["Australia/Sydney", "en-AU", 18, "Australia, not read"],
    ["Asia/Tokyo", "ja-JP", 18, "Japan, not read"],
    ["Asia/Dubai", "ar-AE", 18, "the United Arab Emirates, said to be 18"],
    ["Asia/Riyadh", "ar-SA", 18, "Saudi Arabia, said to be 18"],
    ["UTC", "en-US", 18, "a phone on UTC says nowhere"],
    ["Etc/GMT+5", "en-US", 18, "a fixed offset says nowhere"],
    ["America/New_York", "en", 18, "a tag with no region says nowhere"],
    ["America/New_York", "es-419", 18, "Latin America's region number is not a country"],
    [null, "en-US", 18, "no time zone"],
    ["America/New_York", null, 18, "no language tag"],
    [null, null, 18, "nothing known"],
  ];
  it.each(phones)("%s with %s is %d: %s", (zone, tag, age) => {
    expect(appAgeFor([countryOfTimeZone(zone), countryOfLocale(tag)])).toBe(age);
  });

  it("is never under the app's lowest age, and 18 for a country nobody has read", () => {
    expect(appAgeFor([])).toBe(ADULT_AGE);
    expect(appAgeFor(["XX"])).toBe(ADULT_AGE);
    expect(appAgeFor(["CH"])).toBe(ADULT_AGE);
    for (const [country, law] of Object.entries(APP_AGE_LAWS)) {
      expect(law.age, country).toBeGreaterThanOrEqual(APP_AGE_LOWEST);
      expect(law.source, country).toMatch(/^https:\/\//);
      expect(law.law.length, country).toBeGreaterThan(10);
    }
    expect(APP_AGE_LAWS["IN"]?.age).toBe(18);
  });

  it("every time zone in the table is one the platform knows", () => {
    const zones = ["America/Indiana/Tell_City", "Europe/Busingen", "Asia/Famagusta", "America/St_Johns"];
    for (const zone of zones) expect(countryOfTimeZone(zone), zone).not.toBeNull();
    // A typo would never match a real phone: each one must be a zone Intl accepts, of a country read at 16.
    for (const [country, list] of Object.entries(APP_AGE_ZONES)) {
      expect(appAgeFor([country]), country).toBe(16);
      for (const zone of list) expect(() => new Intl.DateTimeFormat("en-US", { timeZone: zone }), zone).not.toThrow();
    }
    expect(Object.keys(APP_AGE_ZONES).sort()).toEqual(Object.keys(APP_AGE_LAWS).filter((c) => c !== "IN").sort());
  });

  it("reads the region from the language tags phones send", () => {
    const tags: [string, string | null][] = [
      ["en-US", "US"], ["en_GB", "GB"], ["hi-IN", "IN"], ["zh-Hant-TW", "TW"], ["sr-Latn-RS", "RS"],
      ["en-US-u-fw-mon", "US"], ["de-DE-u-co-phonebk", "DE"], ["en", null], ["es-419", null], ["en-u-ca-gregory", null], ["", null],
    ];
    for (const [tag, region] of tags) expect(countryOfLocale(tag), tag).toBe(region);
  });
});

describe("the age from a date of birth", () => {
  const ages: [string, string, number | null][] = [
    ["2010-12-05", "2026-12-05", 16], // the 16th birthday itself
    ["2010-12-05", "2026-12-04", 15], // the day before
    ["2008-12-06", "2026-12-05", 17], // one day short of 18
    ["2008-12-05", "2026-12-05", 18],
    ["2008-02-29", "2026-02-28", 17], // a leap day's birthday is 1 March in other years
    ["2008-02-29", "2026-03-01", 18],
    ["2008-02-29", "2028-02-29", 20],
    ["1926-12-05", "2026-12-05", 100],
    ["2026-12-06", "2026-12-05", null], // after today
    ["2026-12-05", "2026-12-05", 0],
    ["2010-1-5", "2026-12-05", null],
  ];
  it.each(ages)("born %s, on %s: %s", (dob, today, age) => {
    expect(ageOn(dob, today)).toBe(age);
  });

  it("under 18 is the day before the 18th birthday, and not the day itself", () => {
    expect(under18On("2008-12-06", "2026-12-05")).toBe(true);
    expect(under18On("2008-12-05", "2026-12-05")).toBe(false);
    expect(under18On("2026-12-06", "2026-12-05")).toBe(false);
  });

  it("takes only a real date from 1900 on", () => {
    const ok = (v: string) => dateOfBirthSchema.safeParse(v).success;
    expect(ok("2008-02-29")).toBe(true);
    expect(ok("2009-02-29")).toBe(false);
    expect(ok("2009-04-31")).toBe(false);
    expect(ok("2009-13-01")).toBe(false);
    expect(ok("1899-12-31")).toBe(false);
    expect(ok("2009-3-3")).toBe(false);
  });

  it("makes the three boxes a date only when they are one", () => {
    expect(typedDateOfBirth("3", "3", "2009")).toBe("2009-03-03");
    expect(typedDateOfBirth(" 03 ", "03", "2009")).toBe("2009-03-03");
    expect(typedDateOfBirth("21", "4", "1994")).toBe("1994-04-21");
    expect(typedDateOfBirth("31", "2", "2009")).toBeNull();
    expect(typedDateOfBirth("3", "13", "2009")).toBeNull();
    expect(typedDateOfBirth("3", "0", "2009")).toBeNull();
    expect(typedDateOfBirth("", "3", "2009")).toBeNull();
    expect(typedDateOfBirth("3", "", "2009")).toBeNull();
    expect(typedDateOfBirth("3", "3", "09")).toBeNull();
    expect(dateOfBirthText("2009-03-03")).toBe("3 March 2009");
    expect(dateBoxOrder("en-US")).toEqual(["month", "day", "year"]);
    expect(dateBoxOrder("en-GB")).toEqual(["day", "month", "year"]);
    expect(dateBoxOrder(null)).toEqual(["day", "month", "year"]);
  });
});

describe("a mark the phone kept: a later date of the Terms or the Privacy Policy asks nobody again (Kd, 2026-12-06)", () => {
  const [note, terms, privacy, parent] = START_VERSION.split("|");
  it.each([
    ["today's mark", START_VERSION, true],
    ["an earlier date of both documents", `${note ?? ""}|2026-11-08|2026-11-08|${parent ?? ""}`, true],
    ["an earlier date of the Terms only", `${note ?? ""}|2026-01-01|${privacy ?? ""}|${parent ?? ""}`, true],
    ["v5's paragraph, which said more than today's line (43b)", `v5|${terms ?? ""}|${privacy ?? ""}|${parent ?? ""}`, true],
    ["a notice this app never showed", `v7|${terms ?? ""}|${privacy ?? ""}|${parent ?? ""}`, false],
    ["the fitness notice's older words", `v4|${terms ?? ""}|${privacy ?? ""}|${parent ?? ""}`, false],
    ["the parent's words of another version", `${note ?? ""}|${terms ?? ""}|${privacy ?? ""}|v0`, false],
    ["the old mark of the note alone", "v4", false],
    ["today's note alone, before the documents were agreed", note ?? "", false],
    ["no mark", null, false],
  ] as const)("%s", (_case, mark, covers) => {
    expect(startMarkCovers(mark)).toBe(covers);
  });
});

describe("Settings' change of a date of birth (14e-i-c): under 18 never becomes 18 or over in the app (Kd, 2026-12-06)", () => {
  // Each answer written by hand. Days are the phone's and the account's; 6 Dec 2026 and 7 Dec 2026 across a birthday.
  const cases: [string, string, string, readonly string[], boolean][] = [
    ["17 to 30", "2009-06-01", "1996-06-01", ["2026-12-06"], true],
    ["17 to 18 today", "2009-06-01", "2008-12-06", ["2026-12-06"], true],
    ["17 to 17 a day short of 18", "2009-06-01", "2008-12-07", ["2026-12-06"], false],
    ["17 to 16", "2009-06-01", "2010-06-01", ["2026-12-06"], false],
    ["17 to 15 (the app's age turns that away, not this rule)", "2009-06-01", "2011-06-01", ["2026-12-06"], false],
    ["30 to 17", "1996-06-01", "2009-06-01", ["2026-12-06"], false],
    ["30 to 41", "1996-06-01", "1985-06-01", ["2026-12-06"], false],
    ["18 today to 30", "2008-12-06", "1996-06-01", ["2026-12-06"], false],
    // An 18th birthday on the phone's day but not yet on the account's: still under 18 on one, so refused.
    ["18 on the phone's day, 17 on the account's, to 30", "2008-12-07", "1996-06-01", ["2026-12-07", "2026-12-06"], true],
    // The new date makes them 18 on one day and 17 on the other: 17 counts, so the change keeps the limits and is theirs.
    ["17 to 18 on one day only", "2009-06-01", "2008-12-07", ["2026-12-07", "2026-12-06"], false],
    ["a date after today is never 18 or over", "2009-06-01", "2027-01-01", ["2026-12-06"], false],
    ["born 29 February, 18 on 1 March in a year without one", "2008-02-29", "1990-01-01", ["2026-02-28"], true],
    ["born 29 February, 18 on 1 March: an adult then", "2008-02-29", "1990-01-01", ["2026-03-01"], false],
  ];
  it.each(cases)("%s", (_name, before, after, days, refused) => {
    expect(adultOnlyByUs(before, after, days)).toBe(refused);
  });

  it("takes the date, the phone's place and the parent's version, and nothing else", () => {
    const body = { dateOfBirth: "1996-06-01", timeZone: "America/New_York", locale: "en-US", parent: "v1", appVersion: "1.0.0" };
    expect(dateOfBirthChangeSchema.safeParse(body).success).toBe(true);
    expect(dateOfBirthChangeSchema.safeParse({ ...body, parent: undefined }).success).toBe(true);
    expect(dateOfBirthChangeSchema.safeParse({ ...body, under18: false }).success).toBe(false);
    expect(dateOfBirthChangeSchema.safeParse({ ...body, dateOfBirth: "1996-02-30" }).success).toBe(false);
    expect(dateOfBirthChangeSchema.safeParse({ ...body, parent: "yes" }).success).toBe(false);
  });
});

describe("Before you start's request and words", () => {
  const body = {
    dateOfBirth: "2009-03-03",
    timeZone: "America/New_York",
    locale: "en-US",
    agreed: { note: "v5", terms: "2026-12-05", privacy: "2026-12-05", parent: "v1" },
    appVersion: "1.0.0",
  };
  it("takes the date and the ticks together, and nothing else", () => {
    expect(startRequestSchema.safeParse(body).success).toBe(true);
    expect(startRequestSchema.safeParse({ ...body, age: 30 }).success).toBe(false);
    expect(startRequestSchema.safeParse({ ...body, dateOfBirth: "2009-02-30" }).success).toBe(false);
    expect(startRequestSchema.safeParse({ ...body, agreed: { ...body.agreed, terms: "v1" } }).success).toBe(false);
  });

  it("a month's days and the years a person can be born in: every class of case", () => {
    expect(daysInMonth(null, null)).toBe(31);
    expect(daysInMonth(1, 1994)).toBe(31);
    expect(daysInMonth(4, 1994)).toBe(30);
    expect(daysInMonth(2, 1994)).toBe(28);
    expect(daysInMonth(2, 2008)).toBe(29);
    expect(daysInMonth(2, 1900)).toBe(28);
    expect(daysInMonth(2, 2000)).toBe(29);
    expect(daysInMonth(2, null)).toBe(28);
    const years = birthYears(2026);
    expect(years[0]).toBe(2026);
    expect(years.at(-1)).toBe(1900);
    expect(years).toHaveLength(127);
    expect(MONTH_SHORT).toEqual(["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]);
  });

  it("the agreement kept on the record is the sentence the person reads above the button", () => {
    expect(AGREEMENT_WORDING).toBe(
      "By pressing Agree and continue, you agree to the Terms of Use and the Privacy Policy.",
    );
  });

  it("names no age anywhere a person reads before the date is given", () => {
    const before = [
      START_WORDS.heading, START_WORDS.dateLabel, START_WORDS.day, START_WORDS.month, START_WORDS.year,
      START_WORDS.done, START_WORDS.agreeBefore, START_WORDS.terms, START_WORDS.agreeMiddle, START_WORDS.privacy,
      START_WORDS.agreeAfter, START_WORDS.agreeButton, START_WORDS.parentStillToDo,
      START_WORDS.stillToDo, START_WORDS.notADate,
      START_WORDS.turnedAwayTitle, START_WORDS.turnedAwayText,
    ];
    for (const line of before) expect(line, line).not.toMatch(/\d/);
  });

  it("the mark a phone keeps once the server has said so is one its saved sign-in can read, as the old one was", () => {
    // A mark the saved sign-in refused would sign the person out every time the app opens.
    const kept = (signUpNote: string) =>
      phoneKeptSessionSchema.safeParse({
        refreshToken: "a".repeat(64),
        user: { id: "5d1f0c3e-9a2b-4c7d-8e6f-0a1b2c3d4e5f", email: "ravi@example.com", displayName: "Ravi", emailVerified: true, locale: "en", units: "metric" },
        signUpNote,
      }).success;
    expect(START_VERSION).toMatch(/^v\d+\|\d{4}-\d{2}-\d{2}\|\d{4}-\d{2}-\d{2}\|v\d+$/);
    expect(kept(START_VERSION)).toBe(true);
    expect(kept("v4")).toBe(true);
    expect(kept("v5|nonsense")).toBe(false);
  });
});
