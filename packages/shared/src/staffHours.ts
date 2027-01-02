// Staff hours (spec Part 3 §19; ROADMAP Stage 2 items 32a-i and 32a-ii): clocking in and out in the console, the hours
// each person worked, by day and by week, and their approval and correction by the owner or whoever the owner allows. A
// shift belongs to the day it began, in the business's time zone, and an entry with no clock-out counts no hours.
import { z } from "zod";
import { reminderClock } from "./gymClassReminders.js";
import { dayInWords } from "./gymMessages.js";
import { dayWords } from "./paymentsDownload.js";
import { hasCommentWords } from "./postBasics.js";
import { isVisibleText } from "./visibleText.js";
import type { GymClockFormat } from "./orgs.js";

/** An entry open longer than this is a missed clock-out: the person is asked when they finished. */
export const MISSED_CLOCK_OUT_HOURS = 14;
/** Clock out on an entry open this long, or begun on an earlier day, asks first whether they finished just now. */
export const CLOCK_OUT_ASKS_AFTER_HOURS = 10;
/** A finish time typed afterwards is at most this long after the clock-in. */
export const LONGEST_SHIFT_HOURS = 24;
/** A shift this long is marked, so whoever approves the hours looks at it first. */
export const LONG_SHIFT_HOURS = 10;
/** The longest reason kept with a correction. */
export const HOURS_REASON_MAX = 200;
/** The longest period the Hours page reads at once: two whole months. */
export const STAFF_HOURS_DAYS_MAX = 62;
/** No day before this is asked for or typed. */
export const STAFF_HOURS_FIRST_DAY = "2000-01-01";
const askedDay = z.iso.date().refine((day) => day >= STAFF_HOURS_FIRST_DAY, { error: "too early" });

const HOUR_MS = 60 * 60_000;

export type OpenClockState = "running" | "asks" | "missed";

/** Where an open entry stands now: `missed` cannot be clocked out as of now; `asks` is confirmed first. */
export function openClockState(input: { clockedInAt: Date; now: Date; workDay: string; today: string }): OpenClockState {
  const open = input.now.getTime() - input.clockedInAt.getTime();
  if (open > MISSED_CLOCK_OUT_HOURS * HOUR_MS) return "missed";
  return open >= CLOCK_OUT_ASKS_AFTER_HOURS * HOUR_MS || input.workDay !== input.today ? "asks" : "running";
}

/** Monday is 1 and Sunday 7, as the opening hours count them. */
export const weekStartSchema = z.number().int().min(1).max(7);

const DAY_MS = 24 * HOUR_MS;
const dayNumber = (day: string): number => Math.round(Date.parse(`${day}T00:00:00Z`) / DAY_MS);
const dayOfNumber = (n: number): string => new Date(n * DAY_MS).toISOString().slice(0, 10);
/** 1970-01-01, day 0, was a Thursday (4). */
const weekdayOfNumber = (n: number): number => ((((n + 3) % 7) + 7) % 7) + 1;

/** How many days a period holds, both ends in it. */
export const daysInPeriod = (from: string, to: string): number => dayNumber(to) - dayNumber(from) + 1;

export interface HoursWeek {
  /** The week's days that are inside the period: a week cut by the period's edge is shorter than 7. */
  from: string;
  to: string;
  days: string[];
}

/** A period's weeks, in order, each starting on the business's own first day. */
export function weeksOfPeriod(from: string, to: string, weekStart: number): HoursWeek[] {
  const last = dayNumber(to);
  const weeks: HoursWeek[] = [];
  let start = dayNumber(from);
  while (start <= last) {
    const into = (weekdayOfNumber(start) - weekStart + 7) % 7;
    const end = Math.min(last, start + 6 - into);
    const days: string[] = [];
    for (let n = start; n <= end; n += 1) days.push(dayOfNumber(n));
    weeks.push({ from: dayOfNumber(start), to: dayOfNumber(end), days });
    start = end + 1;
  }
  return weeks;
}

/** The first day of the week that holds `day`. */
export function weekStartOf(day: string, weekStart: number): string {
  const n = dayNumber(day);
  return dayOfNumber(n - ((weekdayOfNumber(n) - weekStart + 7) % 7));
}

/** "7 h 05 min", "45 min", "0 min"; a whole staff's month, "1,234 h". */
export function hoursWords(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${String(m)} min`;
  const hours = `${String(h).replace(/\B(?=(\d{3})+$)/g, ",")} h`;
  return m === 0 ? hours : `${hours} ${String(m).padStart(2, "0")} min`;
}

// ── Clocking ────────────────────────────────────────────────────────────────

/** The caller's own clock, and nobody else's. */
export const staffClockSchema = z.object({
  /** Whether Clock in is offered: the owner switched Records hours on for them. */
  recordsHours: z.boolean(),
  open: z
    .object({
      entryId: z.uuid(),
      clockedInAt: z.iso.datetime(),
      workDay: z.iso.date(),
      state: z.enum(["running", "asks", "missed"]),
    })
    .nullable(),
  today: z.iso.date(),
});
export type StaffClock = z.infer<typeof staffClockSchema>;

/** `key` is one press of Clock in: the same key sent again starts nothing. */
export const clockInRequestSchema = z.object({ key: z.uuid() }).strict();
export type ClockInRequest = z.infer<typeof clockInRequestSchema>;

/** `finished`: when they finished, typed afterwards, in the business's own time. Without it, now. */
export const clockOutRequestSchema = z
  .object({
    entryId: z.uuid(),
    finished: z
      .object({ day: askedDay, time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/) })
      .strict()
      .optional(),
  })
  .strict();
export type ClockOutRequest = z.infer<typeof clockOutRequestSchema>;

export const STAFF_HOURS_WORDS = {
  not_recording: "Your hours aren't recorded here. Ask the owner to switch on Records hours for you.",
  entry_not_found: "That shift was removed. Open your hours to see who removed it and why.",
  missed_clock_out: "You did not clock out. Say when you finished.",
  finish_before_start: "Pick a time after you clocked in.",
  finish_in_future: "Pick a time that has already passed.",
  finish_too_late: `Pick a time within ${String(LONGEST_SHIFT_HOURS)} hours of when you clocked in.`,
  staff_not_found: "That person isn't on your staff.",
  person_not_found: "No hours are kept for that person.",
  own_hours: "An owner approves your own hours.",
  owner_approves: "An owner approves this person's hours.",
  nothing_to_approve: "There are no hours to approve on these days.",
  hours_changed: "These hours have changed since you opened them, so nothing was approved. Check them and approve again.",
  entry_gone: "Those hours aren't here any more.",
  entry_changed: "Somebody changed these hours since you opened them, so yours were not saved. Press Cancel to see them as they are now.",
  no_change: "Change a time before you save.",
  times_backwards: "The finish time must be after the start time.",
  times_in_future: "Pick times that have already passed.",
  shift_too_long: `A shift can be ${String(LONGEST_SHIFT_HOURS)} hours at most.`,
  hours_overlap: "These times overlap other hours of theirs.",
} as const;

/** A moment as the business's own clock shows it: "2026-12-23", "17:00". */
export interface WallTime {
  day: string;
  time: string;
}

/** "17:00" on the business's own clock: "5:00 PM" where it shows 12 hours. */
export function clockWords(time: string, clock: GymClockFormat): string {
  return reminderClock(Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5)), clock) ?? time;
}

/** Why a typed finish was not taken: the entry has another one, which stands. `time` is "17:00". */
export function alreadyFinishedMessage(finish: WallTime, clock: GymClockFormat): string {
  return `That time was not saved. You already have a finish time: ${clockWords(finish.time, clock)} on ${dayInWords(finish.day) ?? finish.day}.`;
}

/** Why hours were not added or changed: they overlap others of that person's, which are named. `to` is null for one with
 *  no clock-out, which holds every time after it began. */
export function overlapMessage(other: { from: WallTime; to: WallTime | null }, clock: GymClockFormat): string {
  const day = dayInWords(other.from.day) ?? other.from.day;
  if (other.to === null) return `They clocked in at ${clockWords(other.from.time, clock)} on ${day} and have no clock-out. Add that finish time first.`;
  const end = other.to.day === other.from.day ? "" : ` on ${dayInWords(other.to.day) ?? other.to.day}`;
  return `These times overlap other hours of theirs: ${clockWords(other.from.time, clock)} to ${clockWords(other.to.time, clock)}${end} (${day}).`;
}

// ── Approving and correcting (32a-ii) ───────────────────────────────────────

/** What makes one shift worth a look before it is approved. */
export const isLongShift = (minutes: number): boolean => minutes >= LONG_SHIFT_HOURS * 60;

/** What was on the screen when Approve was pressed: the server approves those hours and no others. */
const markSchema = z.string().regex(/^[0-9a-f]{32}$/);

/** `key` is one press. `userId`: that person's hours; without it, everybody's. The days are named, never "this week": the
 *  week may have turned since the page was read. */
export const approveHoursRequestSchema = z
  .object({ key: z.uuid(), mark: markSchema, from: askedDay, to: askedDay, userId: z.uuid().optional() })
  .strict()
  .refine((q) => q.from <= q.to, { path: ["to"], error: "before from" })
  .refine((q) => daysInPeriod(q.from, q.to) <= STAFF_HOURS_DAYS_MAX, { path: ["to"], error: "too many days" });
export type ApproveHoursRequest = z.infer<typeof approveHoursRequestSchema>;

/** What was approved. */
export const approveHoursResponseSchema = z.object({ people: z.number().int().min(1), entries: z.number().int().min(1), minutes: z.number().int().min(0) });
export type ApproveHoursResponse = z.infer<typeof approveHoursResponseSchema>;

const wallTimeSchema = z.object({ day: askedDay, time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/) }).strict();
/** What is wrong with a reason as typed: nothing of it would show, or it holds characters nobody can see. */
export function reasonFault(text: string): "empty" | "hidden" | null {
  if (!hasCommentWords(text)) return "empty";
  return isVisibleText(text.trim()) ? null : "hidden";
}
const reasonSchema = z
  .string()
  .trim()
  .max(HOURS_REASON_MAX)
  .refine((text) => reasonFault(text) === null, { error: "no words anybody can read" });
/** The times the entry had on the screen it was opened from: one changed since is not written over. */
const seenSchema = z.object({ clockedInAt: z.iso.datetime(), clockedOutAt: z.iso.datetime().nullable() }).strict();

/** Hours somebody forgot to clock, typed for them by whoever looks after the hours. */
export const addHoursRequestSchema = z.object({ key: z.uuid(), start: wallTimeSchema, finish: wallTimeSchema, reason: reasonSchema }).strict();
export type AddHoursRequest = z.infer<typeof addHoursRequestSchema>;

export const changeHoursRequestSchema = z.object({ key: z.uuid(), seen: seenSchema, start: wallTimeSchema, finish: wallTimeSchema, reason: reasonSchema }).strict();
export type ChangeHoursRequest = z.infer<typeof changeHoursRequestSchema>;

export const removeHoursRequestSchema = z.object({ key: z.uuid(), seen: seenSchema, reason: reasonSchema }).strict();
export type RemoveHoursRequest = z.infer<typeof removeHoursRequestSchema>;

/** The day the corrected hours are on, which may be outside the days on the screen. */
export const correctHoursResponseSchema = z.object({ workDay: z.iso.date() });
export type CorrectHoursResponse = z.infer<typeof correctHoursResponseSchema>;

// ── Reading the hours ───────────────────────────────────────────────────────

/** The periods with a name: the server works out their days, from the business's own today and week. */
export const HOURS_PERIODS = ["this-week", "last-week", "this-month", "last-month"] as const;
export type HoursPeriod = (typeof HOURS_PERIODS)[number];

export const staffHoursQuerySchema = z.union([
  z.object({ period: z.enum(HOURS_PERIODS) }).strict(),
  z
    .object({ from: askedDay, to: askedDay })
    .strict()
    .refine((q) => q.from <= q.to, { path: ["to"], error: "before from" })
    .refine((q) => daysInPeriod(q.from, q.to) <= STAFF_HOURS_DAYS_MAX, { path: ["to"], error: "too many days" }),
]);
export type StaffHoursQuery = z.infer<typeof staffHoursQuerySchema>;

/** The first and last day a query asks for. */
export function periodOf(query: StaffHoursQuery, today: string, weekStart: number): { from: string; to: string } {
  if (!("period" in query)) return { from: query.from, to: query.to };
  const week = dayNumber(weekStartOf(today, weekStart));
  if (query.period === "this-week") return { from: dayOfNumber(week), to: dayOfNumber(week + 6) };
  if (query.period === "last-week") return { from: dayOfNumber(week - 7), to: dayOfNumber(week - 1) };
  const monthStart = dayNumber(`${today.slice(0, 7)}-01`);
  if (query.period === "last-month") return { from: `${dayOfNumber(monthStart - 1).slice(0, 7)}-01`, to: dayOfNumber(monthStart - 1) };
  const nextMonth = dayNumber(`${dayOfNumber(monthStart + 31).slice(0, 7)}-01`);
  return { from: dayOfNumber(monthStart), to: dayOfNumber(nextMonth - 1) };
}

/** An entry not clocked out yet, whenever it began. */
const openNowSchema = z.object({ clockedInAt: z.iso.datetime(), workDay: z.iso.date(), missed: z.boolean() });

const minutes = z.number().int().min(0);
const count = z.number().int().min(0);
const period = { from: z.iso.date(), to: z.iso.date(), today: z.iso.date(), weekStart: weekStartSchema };

export const staffHoursPersonRowSchema = z.object({
  userId: z.uuid(),
  name: z.string(),
  role: z.enum(["owner", "manager", "trainer"]).nullable(),
  roleName: z.string().nullable(),
  coOwner: z.boolean(),
  /** False for somebody taken off the staff, whose hours stay. */
  onStaff: z.boolean(),
  recordsHours: z.boolean(),
  open: openNowSchema.nullable(),
  /** Minutes worked on each day of the period, `from` first. */
  minutes: z.array(minutes),
  /** What waits to be approved: the shifts, their minutes, and how many of them have a time typed in later, a
   *  correction or a long shift, to look at first. */
  waiting: z.object({ entries: count, minutes, check: count }),
  /** The reader's own row. */
  own: z.boolean(),
  /** Only an owner approves these, and the reader is not one: their own, an owner's, or anybody's who looks after the
   *  hours as they do. */
  ownerApproves: z.boolean(),
});
export type StaffHoursPersonRow = z.infer<typeof staffHoursPersonRowSchema>;

/** Everybody's hours for a period: the owner's page, and that of whoever the owner lets look after the hours.
 *  `toApprove`: everything on it this reader may approve; null when there is nothing. */
export const staffHoursResponseSchema = z.object({
  ...period,
  people: z.array(staffHoursPersonRowSchema),
  toApprove: z.object({ mark: markSchema, people: count, entries: count, minutes }).nullable(),
});
export type StaffHoursResponse = z.infer<typeof staffHoursResponseSchema>;

const madeBy = { by: z.string(), at: z.iso.datetime(), reason: z.string() };

/** One correction of a shift, and the times before it: null for hours that were added whole. */
const changeSchema = z.object({ ...madeBy, was: z.object({ clockedInAt: z.iso.datetime(), clockedOutAt: z.iso.datetime().nullable() }).nullable() });
export type HoursChange = z.infer<typeof changeSchema>;

/** One person's days and entries: their own page, or whoever looks after the hours opening them. */
export const staffHoursPersonResponseSchema = z.object({
  ...period,
  userId: z.uuid(),
  name: z.string(),
  recordsHours: z.boolean(),
  open: openNowSchema.nullable(),
  /** What waits here that this reader may approve; null on their own page and when there is nothing. */
  toApprove: z.object({ mark: markSchema, entries: count, minutes }).nullable(),
  /** The reader's own hours. */
  own: z.boolean(),
  /** As on their row: only an owner approves these, and the reader is not one. */
  ownerApproves: z.boolean(),
  days: z.array(
    z.object({
      day: z.iso.date(),
      minutes,
      /** Hours removed from this day, which count nothing, with the corrections made before that. */
      removed: z.array(z.object({ id: z.uuid(), clockedInAt: z.iso.datetime(), clockedOutAt: z.iso.datetime().nullable(), ...madeBy, changes: z.array(changeSchema) })),
      entries: z.array(
        z.object({
          id: z.uuid(),
          clockedInAt: z.iso.datetime(),
          /** Null while it has no clock-out: it counts no hours. */
          clockedOutAt: z.iso.datetime().nullable(),
          /** The finish was typed afterwards, not pressed. */
          addedLater: z.boolean(),
          minutes,
          approved: z.boolean(),
          /** Whose press approved it; null while it is not approved. */
          approvedBy: z.string().nullable(),
          /** Every correction, oldest first, so the times that were clocked are always among them. */
          changes: z.array(changeSchema),
        }),
      ),
    }),
  ),
});
export type StaffHoursPersonResponse = z.infer<typeof staffHoursPersonResponseSchema>;

export const recordsHoursRequestSchema = z.object({ on: z.boolean() }).strict();
export const recordsHoursResponseSchema = z.object({ userId: z.uuid(), recordsHours: z.boolean() });
export const hoursWeekStartRequestSchema = z.object({ weekStart: weekStartSchema }).strict();
export const hoursWeekStartResponseSchema = z.object({ weekStart: weekStartSchema });

// ── The file (32a-ii) ───────────────────────────────────────────────────────

/** Minutes as a payroll program takes them: 548 is 9.1333. */
export const decimalHours = (minutes: number): number => Math.round((minutes / 60) * 10_000) / 10_000;

export const STAFF_HOURS_FILE_HEADINGS = ["Day", "Staff", "Start", "Finish", "Hours", "Decimal hours", "Approval", "Approved by", "Notes"] as const;
export const STAFF_HOURS_TOTALS_HEADINGS = [
  "Staff",
  "Approved hours",
  "Not approved yet",
  "All hours",
  "No clock-out",
  "Classes",
  "Attendees",
  "Personal training",
  "Missed: no-show",
  "Missed: cancelled late",
  "Sessions not marked",
] as const;

/** "Staff hours 21 Dec 2026 – 27 Dec 2026.xlsx". */
export function staffHoursFileName(from: string, to: string): string {
  return from === to ? `Staff hours ${dayWords(from)}.xlsx` : `Staff hours ${dayWords(from)} – ${dayWords(to)}.xlsx`;
}
