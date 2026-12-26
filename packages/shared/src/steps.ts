// A person's steps each day, through Google Health Connect (ROADMAP Stage 5 item 40b; Kd, 2026-11-27 and 2026-12-03).
// On Android 14 and later Health Connect counts the phone's own steps, and holds a watch's: its total for a day counts a
// step once, whichever app saw it (the person orders the apps there; the phone's own come last). The phone asks Health
// Connect for that total, day by day, never adding up the apps' records itself, shows it on the Running page, and sends each
// day's total here, where one number is kept for each person and day: the one read last.
import { z } from "zod";
import { timeZoneNameSchema } from "./appMinutes.js";
import { calendarDaySchema } from "./plan.js";

/** The most steps a day's total may hold. A 24-hour race on foot is about 200,000; anything above is a fault, and that
 *  day is not sent. */
export const STEPS_DAY_MOST = 300_000;
/** The days the phone reads and sends: Health Connect lets an app read 30 days back from when it was first allowed. */
export const STEP_DAYS_READ = 30;
/** How far back a day is still kept here; older ones are answered as ignored. */
export const STEP_DAYS_KEEP_DAYS = 40;
/** The days the Running page's box shows: today and the six before it. */
export const STEP_DAYS_SHOWN = 7;

export const stepDaySchema = z
  .object({
    day: calendarDaySchema,
    steps: z.number().int().min(0).max(STEPS_DAY_MOST),
  })
  .strict();
export type StepDay = z.infer<typeof stepDaySchema>;

/** A day's total is the total so far, never an addition: a day sent again changes nothing, and the reading taken last
 *  (`readAt`, the phone's clock) wins over one that arrives after it. `zone` is the phone's time zone, in which its days
 *  are counted. */
export const stepDaysRequestSchema = z
  .object({
    // Never past the last time JavaScript can name (8.64e15 ms after 1970): a later one is no date at all.
    readAt: z.number().int().positive().max(8_640_000_000_000_000),
    zone: timeZoneNameSchema,
    days: z
      .array(stepDaySchema)
      .min(1)
      .max(STEP_DAYS_READ + 1)
      .refine((days) => new Set(days.map((d) => d.day)).size === days.length, { message: "each day once" }),
  })
  .strict();
export type StepDaysRequest = z.infer<typeof stepDaysRequestSchema>;

/** Every day sent is kept (or already held from a later reading), or ignored (too old, in the future, read at a time the
 *  server cannot believe, or a time zone it does not know). The phone sends a day again when it changes, and sends them all
 *  again later when the server kept none of them. `taken`, sent only where some of the days kept do not now stand as sent
 *  (held from a reading taken later, by a phone whose clock was ahead: 40f, L3): the days that do; the others are sent
 *  again. A phone from before it reads nothing of it and takes every day as settled, as it always has. */
export const stepDaysResponseSchema = z.object({
  kept: z.number().int().nonnegative(),
  ignored: z.number().int().nonnegative(),
  taken: z.array(calendarDaySchema).max(STEP_DAYS_READ + 1).optional(),
});
export type StepDaysResponse = z.infer<typeof stepDaysResponseSchema>;

/** The days Health Connect answered, oldest first, as `[day, total]`; a day with no steps from any app is left out. Read
 *  from the phone's Android code (`stepDays`), never trusted before this. */
export const phoneStepDaysSchema = z
  .array(z.tuple([calendarDaySchema, z.number().int().min(0)]))
  .max(STEP_DAYS_READ + 1)
  .refine((days) => new Set(days.map(([day]) => day)).size === days.length, { message: "each day once" });
export type PhoneStepDays = z.infer<typeof phoneStepDaysSchema>;

// ── The phone's own file for a person's steps (`apps/mobile/src/watch/stepsSync.ts`) ─────────────

/** Each day's total as the server last took it, so a day is sent again only when it changes. Whether the person set up
 *  Health Connect is in a file of its own, one for runs and steps (`healthConnectFileSchema`). */
export const stepsFileSchema = z.object({
  version: z.literal(1),
  sent: z.array(z.tuple([calendarDaySchema, z.number().int().min(0).max(STEPS_DAY_MOST)])).max(STEP_DAYS_KEEP_DAYS),
  sentAt: z.number().nullable(),
});
export type StepsFile = z.infer<typeof stepsFileSchema>;
