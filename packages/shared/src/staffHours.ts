// Staff hours (spec Part 3 §19; ROADMAP Stage 2 item 32a-i): clocking in and out in the console,
// and the hours each person worked, by day and by week. A shift belongs to the day it began, in the
// business's time zone, and an entry with no clock-out counts no hours.
import { z } from "zod";
import { reminderClock } from "./gymClassReminders.js";
import { dayInWords } from "./gymMessages.js";
import type { GymClockFormat } from "./orgs.js";

/** An entry open longer than this is a missed clock-out: the person is asked when they finished. */
export const MISSED_CLOCK_OUT_HOURS = 14;
/** Clock out on an entry open this long, or begun on an earlier day, asks first whether they finished just now. */
export const CLOCK_OUT_ASKS_AFTER_HOURS = 10;
/** A finish time typed afterwards is at most this long after the clock-in. */
export const LONGEST_SHIFT_HOURS = 24;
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
  entry_not_found: "That entry isn't one of yours.",
  missed_clock_out: "You did not clock out. Say when you finished.",
  finish_before_start: "Pick a time after you clocked in.",
  finish_in_future: "Pick a time that has already passed.",
  finish_too_late: `Pick a time within ${String(LONGEST_SHIFT_HOURS)} hours of when you clocked in.`,
  staff_not_found: "That person isn't on your staff.",
  person_not_found: "No hours are kept for that person.",
} as const;

/** Why a typed finish was not taken: the entry has another one, which stands. `time` is "17:00". */
export function alreadyFinishedMessage(finish: { day: string; time: string }, clock: GymClockFormat): string {
  const minute = Number(finish.time.slice(0, 2)) * 60 + Number(finish.time.slice(3, 5));
  return `That time was not saved. You already have a finish time: ${reminderClock(minute, clock) ?? finish.time} on ${dayInWords(finish.day) ?? finish.day}.`;
}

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
});
export type StaffHoursPersonRow = z.infer<typeof staffHoursPersonRowSchema>;

/** Everybody's hours for a period: the owner's page. */
export const staffHoursResponseSchema = z.object({ ...period, people: z.array(staffHoursPersonRowSchema) });
export type StaffHoursResponse = z.infer<typeof staffHoursResponseSchema>;

/** One person's days and entries: their own page, or the owner opening them. */
export const staffHoursPersonResponseSchema = z.object({
  ...period,
  userId: z.uuid(),
  name: z.string(),
  recordsHours: z.boolean(),
  open: openNowSchema.nullable(),
  days: z.array(
    z.object({
      day: z.iso.date(),
      minutes,
      entries: z.array(
        z.object({
          id: z.uuid(),
          clockedInAt: z.iso.datetime(),
          /** Null while it has no clock-out: it counts no hours. */
          clockedOutAt: z.iso.datetime().nullable(),
          /** The finish was typed afterwards, not pressed. */
          addedLater: z.boolean(),
          minutes,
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
