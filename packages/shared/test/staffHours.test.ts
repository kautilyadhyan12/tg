// The rules of staff hours (32a-i): when an open entry is a missed clock-out, and how a period is cut into weeks.
import { describe, expect, it } from "vitest";
import {
  HOURS_REASON_MAX,
  ROLE_PRIVILEGES,
  STAFF_HOURS_DAYS_MAX,
  addHoursRequestSchema,
  approveHoursRequestSchema,
  changeHoursRequestSchema,
  clockOutRequestSchema,
  clockWords,
  daysInPeriod,
  decimalHours,
  hoursWords,
  isLongShift,
  openClockState,
  overlapMessage,
  periodOf,
  removeHoursRequestSchema,
  staffHoursFileName,
  staffHoursQuerySchema,
  weekStartOf,
  weeksOfPeriod,
} from "../src/index.js";

describe("an open entry", () => {
  const inAt = "2026-12-23T03:30:00Z"; // 9:00 am in Kolkata
  const state = (now: string, today: string, workDay = "2026-12-23", clockedInAt = inAt) =>
    openClockState({ clockedInAt: new Date(clockedInAt), now: new Date(now), workDay, today });

  it.each([
    ["a minute later", "2026-12-23T03:31:00Z", "2026-12-23", "running"],
    ["9 h 59 min later", "2026-12-23T13:29:00Z", "2026-12-23", "running"],
    ["10 hours later", "2026-12-23T13:30:00Z", "2026-12-23", "asks"],
    ["exactly 14 hours later", "2026-12-23T17:30:00Z", "2026-12-23", "asks"],
    ["a second past 14 hours", "2026-12-23T17:30:01Z", "2026-12-23", "missed"],
    ["the next morning", "2026-12-24T03:30:00Z", "2026-12-24", "missed"],
    ["three weeks later", "2027-01-13T03:30:00Z", "2027-01-13", "missed"],
  ])("%s", (_what, now, today, expected) => {
    expect(state(now, today)).toBe(expected);
  });

  it("a night shift is asked once it is another day, and not called missed", () => {
    // 10:00 pm; 11:30 pm; 12:30 am; 6:00 am; 12:01 pm.
    const night = (now: string, today: string) => state(now, today, "2026-12-23", "2026-12-23T16:30:00Z");
    expect(night("2026-12-23T18:00:00Z", "2026-12-23")).toBe("running");
    expect(night("2026-12-23T19:00:00Z", "2026-12-24")).toBe("asks");
    expect(night("2026-12-24T00:30:00Z", "2026-12-24")).toBe("asks");
    expect(night("2026-12-24T06:31:00Z", "2026-12-24")).toBe("missed");
  });
});

describe("a period's weeks", () => {
  const spans = (from: string, to: string, start: number) => weeksOfPeriod(from, to, start).map((w) => `${w.from}>${w.to}:${String(w.days.length)}`);

  it("starts each week on the business's own day, and cuts the first and last at the period's edges", () => {
    // 1 December 2026 is a Tuesday.
    expect(spans("2026-12-01", "2026-12-31", 1)).toEqual(["2026-12-01>2026-12-06:6", "2026-12-07>2026-12-13:7", "2026-12-14>2026-12-20:7", "2026-12-21>2026-12-27:7", "2026-12-28>2026-12-31:4"]);
    expect(spans("2026-12-01", "2026-12-31", 7)[0]).toBe("2026-12-01>2026-12-05:5");
    expect(spans("2026-12-01", "2026-12-14", 2)).toEqual(["2026-12-01>2026-12-07:7", "2026-12-08>2026-12-14:7"]);
  });

  it("holds every day of the period once, for every first day, across a year's end and a leap day", () => {
    for (const [from, to] of [["2026-12-29", "2027-01-05"], ["2028-02-25", "2028-03-03"], ["2026-12-23", "2026-12-23"], ["2026-11-01", "2027-01-01"]] as const) {
      for (let start = 1; start <= 7; start += 1) {
        const weeks = weeksOfPeriod(from, to, start);
        const days = weeks.flatMap((w) => w.days);
        expect(days).toHaveLength(daysInPeriod(from, to));
        expect(new Set(days).size).toBe(days.length);
        expect([days[0], days.at(-1)]).toEqual([from, to]);
        // Every week but the first begins on the chosen day, read from the calendar itself.
        for (const w of weeks.slice(1)) expect(new Date(`${w.from}T12:00:00Z`).getUTCDay() || 7).toBe(start);
        expect(weekStartOf(from, start) <= from && daysInPeriod(weekStartOf(from, start), from) <= 7).toBe(true);
      }
    }
  });

  it("the longest period is two whole months, and one day more is refused", () => {
    expect(staffHoursQuerySchema.safeParse({ from: "2026-07-01", to: "2026-08-31" }).success).toBe(true);
    expect(daysInPeriod("2026-07-01", "2026-08-31")).toBe(STAFF_HOURS_DAYS_MAX);
    expect(staffHoursQuerySchema.safeParse({ from: "2026-07-01", to: "2026-09-01" }).success).toBe(false);
  });

  it("no day before 2000 is asked for or typed: the database has no year 0", () => {
    const entryId = "0b6f0a52-8f0e-4b3e-9a52-3f1d2c4b5a69";
    for (const [day, ok] of [["0000-01-01", false], ["0001-01-01", false], ["1999-12-31", false], ["2000-01-01", true], ["2026-12-23", true]] as const) {
      expect(staffHoursQuerySchema.safeParse({ from: day, to: day }).success, day).toBe(ok);
      expect(clockOutRequestSchema.safeParse({ entryId, finished: { day, time: "17:00" } }).success, day).toBe(ok);
    }
  });
});

it("a named period is the business's own week and month", () => {
  const of = (period: "this-week" | "last-week" | "this-month" | "last-month", today: string, start = 1) => Object.values(periodOf({ period }, today, start)).join(">");
  expect(of("this-week", "2026-12-27")).toBe("2026-12-21>2026-12-27");
  expect(of("this-week", "2026-12-27", 7)).toBe("2026-12-27>2027-01-02");
  expect(of("last-week", "2027-01-01")).toBe("2026-12-21>2026-12-27");
  expect(of("last-month", "2027-01-31")).toBe("2026-12-01>2026-12-31");
  expect(of("last-month", "2028-03-31")).toBe("2028-02-01>2028-02-29");
  // Every month's own last day, from its first and its last.
  for (let m = 1; m <= 12; m += 1) {
    const mm = String(m).padStart(2, "0");
    const last = new Date(Date.UTC(2027, m, 0)).toISOString().slice(0, 10);
    expect([of("this-month", `2027-${mm}-01`), of("this-month", last)]).toEqual([`2027-${mm}-01>${last}`, `2027-${mm}-01>${last}`]);
  }
  expect(periodOf({ from: "2026-12-05", to: "2026-12-09" }, "2026-12-27", 1)).toEqual({ from: "2026-12-05", to: "2026-12-09" });
});

it("says hours as a person does", () => {
  expect([0, 45, 60, 65, 480, 507, 2715].map(hoursWords)).toEqual(["0 min", "45 min", "1 h", "1 h 05 min", "8 h", "8 h 27 min", "45 h 15 min"]);
  expect([999 * 60, 1000 * 60, 370062, 1234567 * 60].map(hoursWords)).toEqual(["999 h", "1,000 h", "6,167 h 42 min", "1,234,567 h"]);
});

describe("approving and correcting (32a-ii)", () => {
  const key = "00000000-0000-4000-8000-000000000032";
  const start = { day: "2026-12-22", time: "09:00" };
  const finish = { day: "2026-12-22", time: "17:30" };
  const seen = { clockedInAt: "2026-12-22T03:30:00.000Z", clockedOutAt: null };

  it("the owner has the tick by default and no other role does", () => {
    expect(Object.entries(ROLE_PRIVILEGES).filter(([, held]) => (held as readonly string[]).includes("hours.manage")).map(([role]) => role)).toEqual(["owner"]);
  });

  it("an approval names its days and what was on the screen; nothing else is taken", () => {
    const ask = { key, mark: "a".repeat(32), from: "2026-12-21", to: "2026-12-27" };
    const ok = (over: object) => approveHoursRequestSchema.safeParse({ ...ask, ...over }).success;
    expect([ok({}), ok({ userId: key }), ok({ mark: "" }), ok({ mark: undefined }), ok({ key: "1" }), ok({ to: "2026-12-20" }), ok({ to: "2027-03-31" }), ok({ userId: "everybody" }), ok({ minutes: 9 })]).toEqual([true, true, false, false, false, false, false, false, false]);
  });

  it("no correction without a reason a person can read", () => {
    const reasons: [string, boolean][] = [["Forgot to clock out", true], ["", false], ["   ", false], ["\n\t", false], ["x".repeat(HOURS_REASON_MAX), true], ["x".repeat(HOURS_REASON_MAX + 1), false],
      // Nothing would show: zero-width spaces, a Hangul filler, a Braille blank. Hidden beside real words: a right-to-left mark, a bell, a zero character.
      ["\u200b\u200b", false], ["\u3164", false], ["\u2800", false], ["Left \u202eearly", false], ["Left\u0007 early", false], ["Left\u0000", false],
      ["घड़ी बंद करना भूल गए", true], ["Ill 🤒", true]];
    for (const [reason, ok] of reasons) {
      expect(addHoursRequestSchema.safeParse({ key, start, finish, reason }).success, JSON.stringify(reason)).toBe(ok);
      expect(changeHoursRequestSchema.safeParse({ key, seen, start, finish, reason }).success, JSON.stringify(reason)).toBe(ok);
      expect(removeHoursRequestSchema.safeParse({ key, seen, reason }).success, JSON.stringify(reason)).toBe(ok);
    }
    expect(addHoursRequestSchema.parse({ key, start, finish, reason: "  Left early " }).reason).toBe("Left early");
    expect(changeHoursRequestSchema.safeParse({ key, start, finish, reason: "Wrong time" }).success).toBe(false);
  });

  it("ten hours is a long shift, and not a minute less", () => {
    expect([0, 599, 600, 1440].map(isLongShift)).toEqual([false, false, true, true]);
  });

  it("times on the business's own clock, and the hours a new one runs into", () => {
    expect(["00:00", "00:05", "09:00", "12:00", "23:59"].map((t) => clockWords(t, "12h"))).toEqual(["12:00 AM", "12:05 AM", "9:00 AM", "12:00 PM", "11:59 PM"]);
    expect(clockWords("09:00", "24h")).toBe("09:00");
    expect(overlapMessage({ from: start, to: finish }, "12h")).toContain("9:00 AM to 5:30 PM");
    expect(overlapMessage({ from: start, to: null }, "24h")).toContain("09:00");
  });

  it("hours for a wage sheet are right to the minute once multiplied back", () => {
    for (let m = 0; m <= 1440; m += 1) expect(Math.round(decimalHours(m) * 60)).toBe(m);
    expect([45, 507, 1].map(decimalHours)).toEqual([0.75, 8.45, 0.0167]);
  });

  it("the file is named by its days", () => {
    expect(staffHoursFileName("2026-12-21", "2026-12-27")).toMatch(/21.*Dec.*27.*Dec.*\.xlsx$/);
  });
});
