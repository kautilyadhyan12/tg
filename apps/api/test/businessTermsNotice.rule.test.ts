// The day a new version of KWAZO's Business Terms takes effect for a business (ROADMAP Stage 4 item 15d): never fewer
// than 30 days after its owners' email (one more day for the time between the claim and the email), never before the
// version's own date. The days below were worked out by hand from the time zones' published rules (IANA's tz database:
// New York moves its clocks forward on 14 March 2027, London back on 31 October 2027, Kiritimati is 14 hours ahead,
// India half an hour off the hour), never from the code; then a year in each of nine zones is swept, every 7 hours 13
// minutes so that every hour of the day is met.
import { describe, expect, it } from "vitest";
import { BUSINESS_DOCUMENTS, BUSINESS_DOCUMENT_STORED, type BusinessDocumentFacts, type BusinessDocumentKey } from "@app/shared";
import { documentsToTell, stillInTime, takesEffectOn } from "../src/modules/orgs/businessTerms/notice.js";

const DAY_MS = 24 * 60 * 60 * 1000;

const formats = new Map<string, Intl.DateTimeFormat>();
const localDay = (at: Date, timeZone: string): string => {
  let format = formats.get(timeZone);
  if (format === undefined) {
    format = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" });
    formats.set(timeZone, format);
  }
  return format.format(at);
};

function startOfDay(day: string, timeZone: string): number {
  let lo = Date.parse(`${day}T00:00:00Z`) - 15 * 60 * 60 * 1000;
  let hi = lo + 30 * 60 * 60 * 1000;
  while (hi - lo > 1) {
    const mid = Math.floor((lo + hi) / 2);
    if (localDay(new Date(mid), timeZone) < day) lo = mid;
    else hi = mid;
  }
  return hi;
}
const dayBefore = (day: string): string => new Date(Date.parse(`${day}T12:00:00Z`) - DAY_MS).toISOString().slice(0, 10);

describe("the day a new version takes effect for a business", () => {
  it.each([
    // [what, the version's own date, the claim, the business's time zone, the day]
    ["London, a winter morning", "2026-12-04", "2026-12-04T10:00:00Z", "Europe/London", "2027-01-05"],
    ["India, just after midnight there (still the 4th in London)", "2026-12-04", "2026-12-04T20:00:00Z", "Asia/Kolkata", "2027-01-06"],
    ["New York, half an hour before its midnight, the clocks going forward on the way", "2026-12-04", "2027-02-20T04:30:00Z", "America/New_York", "2027-03-24"],
    ["Kiritimati, a second before its midnight", "2026-12-04", "2026-12-31T09:59:59Z", "Pacific/Kiritimati", "2027-02-01"],
    ["London, the clocks going back on the way", "2026-12-04", "2027-09-30T23:30:00Z", "Europe/London", "2027-11-01"],
    ["across the new year", "2026-12-04", "2026-11-30T23:30:00Z", "Europe/London", "2027-01-01"],
    ["a time zone the server does not know is read as UTC", "2026-12-04", "2026-12-04T10:00:00Z", "Mars/Olympus", "2027-01-05"],
    ["the version's own date, when it is further away", "2099-03-01", "2026-12-04T10:00:00Z", "Europe/London", "2099-03-01"],
    ["the version's own date on exactly the first day allowed", "2027-01-05", "2026-12-04T10:00:00Z", "Europe/London", "2027-01-05"],
  ])("%s", (_what, updatedOn, claim, timeZone, expected) => {
    expect(takesEffectOn(updatedOn, new Date(claim), timeZone)).toBe(expected);
  });

  it("in zones on and off the hour, with and without clock changes, at times across a year and every hour of the day, the day starts more than 31 days after the claim, and the day before it does not", () => {
    const zones = ["UTC", "Europe/London", "America/New_York", "America/St_Johns", "Asia/Kolkata", "Asia/Kathmandu", "Australia/Lord_Howe", "Pacific/Kiritimati", "Pacific/Pago_Pago"];
    const late: string[] = [];
    const early: string[] = [];
    for (const zone of zones) {
      for (let at = Date.parse("2027-01-01T00:17:00Z"); at < Date.parse("2028-01-01T00:00:00Z"); at += 433 * 60 * 1000) {
        const day = takesEffectOn("2000-01-01", new Date(at), zone);
        // The email goes at most a day after its claim: 30 whole days or more still lie between it and the day.
        if (startOfDay(day, zone) - at <= 31 * DAY_MS) early.push(`${zone} ${new Date(at).toISOString()} ${day}`);
        // And no later than needed: the day before starts within those 31 days.
        if (startOfDay(dayBefore(day), zone) - at > 31 * DAY_MS) late.push(`${zone} ${new Date(at).toISOString()} ${day}`);
      }
    }
    expect(early).toEqual([]);
    expect(late).toEqual([]);
  });
});

describe("an owner the first email did not reach is emailed the same day only while it still gives them 30 days", () => {
  // A later run's emails go within the hour after its claim: in time means the day starts more than 30 days and an hour
  // after the claim, where the business is. The boundaries were worked out by hand: London is UTC in winter, India 5 h 30
  // ahead, New York UTC-4 once its clocks go forward on 14 March 2027.
  it.each([
    ["London, a minute before the last moment", "2027-01-05", "2026-12-05T22:59:00Z", "Europe/London", true],
    ["London, a second after it", "2027-01-05", "2026-12-05T23:00:01Z", "Europe/London", false],
    ["India, a minute before", "2027-01-06", "2026-12-06T17:29:00Z", "Asia/Kolkata", true],
    ["India, a minute after", "2027-01-06", "2026-12-06T17:31:00Z", "Asia/Kolkata", false],
    ["New York, its clocks gone forward before the day, a minute before", "2027-03-24", "2027-02-22T02:59:00Z", "America/New_York", true],
    ["New York, a minute after", "2027-03-24", "2027-02-22T03:01:00Z", "America/New_York", false],
    ["a time zone the server does not know is read as UTC", "2027-01-05", "2026-12-05T23:00:01Z", "Mars/Olympus", false],
    ["a version whose own date is far away", "2099-03-01", "2027-06-01T10:00:00Z", "Europe/London", true],
  ])("%s", (_what, day, claim, timeZone, expected) => {
    expect(stillInTime(day, new Date(claim), timeZone)).toBe(expected);
  });

  it("across nine zones and a year: in time exactly while the day starts more than 30 days and an hour after the claim, and always for the first 23 hours after the first claim", () => {
    const zones = ["UTC", "Europe/London", "America/New_York", "America/St_Johns", "Asia/Kolkata", "Asia/Kathmandu", "Australia/Lord_Howe", "Pacific/Kiritimati", "Pacific/Pago_Pago"];
    const wrong: string[] = [];
    for (const zone of zones) {
      for (let first = Date.parse("2027-01-01T00:17:00Z"); first < Date.parse("2028-01-01T00:00:00Z"); first += 3467 * 60 * 1000) {
        const day = takesEffectOn("2000-01-01", new Date(first), zone);
        const start = startOfDay(day, zone);
        for (let at = first; at < first + 2 * DAY_MS; at += 193 * 60 * 1000) {
          const inTime = stillInTime(day, new Date(at), zone);
          if (inTime !== start - at > 30 * DAY_MS + 60 * 60 * 1000 || (at - first < 23 * 60 * 60 * 1000 && !inTime)) {
            wrong.push(`${zone} first ${new Date(first).toISOString()} at ${new Date(at).toISOString()} ${day} ${String(inTime)}`);
          }
        }
      }
    }
    expect(wrong).toEqual([]);
  });
});

describe("which documents a business's owners are told about", () => {
  const documents: Readonly<Record<BusinessDocumentKey, BusinessDocumentFacts>> = {
    businessTerms: { version: "2", updatedOn: "2027-02-01", changes: "Payments are taken on the first of the month." },
    dataAgreement: { version: "1.1", updatedOn: "2027-02-01", changes: "Cloudflare will also store your business's photos." },
  };
  it.each([
    ["accepted nothing (made before 15c): asked in the console, not emailed", [], []],
    ["accepted the earlier version of both", [["business_terms", "1"], ["data_agreement", "1"]], ["businessTerms", "dataAgreement"]],
    ["accepted the new Business Terms already", [["business_terms", "1"], ["business_terms", "2"], ["data_agreement", "1"]], ["dataAgreement"]],
    ["accepted both new versions", [["business_terms", "2"], ["data_agreement", "1.1"]], []],
    ["accepted only the Business Terms, ever", [["business_terms", "1"]], ["businessTerms"]],
  ] as const)("%s", (_what, accepted, expected) => {
    const rows = accepted.map(([document, version]) => ({ document, version }));
    expect(documentsToTell(rows, documents, BUSINESS_DOCUMENT_STORED)).toEqual(expected);
  });

  it("today's versions: a business that accepted them is told of nothing", () => {
    const rows = [
      { document: "business_terms", version: BUSINESS_DOCUMENTS.businessTerms.version },
      { document: "data_agreement", version: BUSINESS_DOCUMENTS.dataAgreement.version },
    ];
    expect(documentsToTell(rows, BUSINESS_DOCUMENTS, BUSINESS_DOCUMENT_STORED)).toEqual([]);
  });
});
