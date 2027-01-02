// What each person on the staff did beside their hours (spec Part 3 §19; ROADMAP Stage 2 item 32b-i): the classes they
// taught, the people who attended them and the personal training sessions they gave, with everything that needs somebody
// to look at it first. Nothing here is money.
//
// What counts is decided in one place on the server (`staffHours/workRepo.ts`), and the summary, the items to review, one
// person's page, the menu's count and the Excel file all read it from there.
import { z } from "zod";
import { ptAppointmentSchema } from "./personalTraining.js";
import { staffHoursPersonRowSchema, weekStartSchema } from "./staffHours.js";

/** The most classes or sessions one answer names, of each. */
export const STAFF_WORK_LIST_MAX = 1000;
/** The most items to review one answer names, of each kind; what is left comes once these are dealt with. */
export const STAFF_REVIEW_LIST_MAX = 100;
/** The most classes one correction settles. */
export const TAUGHT_CLASSES_MAX = 100;
/** A class with people not marked is to be reviewed once it has been over this long: the app marks some by itself first. */
export const ATTENDANCE_DUE_MINUTES = 60;
/** How far before the days on the screen the app looks for whether this business names coaches, or marks attendance, at
 *  all. One that does not is never asked to. */
export const WORK_HABIT_DAYS = 31;

export const STAFF_WORK_WORDS = {
  class_gone: "That class isn't on your calendar any more.",
  class_changed: "Somebody changed this class since you opened it, so nothing was saved. It is shown as it is now.",
  class_not_started: "This class hasn't started yet. Change its coach in Classes.",
  class_cancelled: "This class was cancelled before it started, so it is not counted.",
  coach_not_here: "Choose somebody who works here, or who worked here before.",
} as const;

const count = z.number().int().min(0);
const person = z.object({ userId: z.uuid(), name: z.string() }).strict();

/** counted: it took place and somebody taught it.
 *  no_coach: it took place with nobody named as its coach.
 *  closed_day: it was on the calendar on a day the business was closed, with nobody marked Attended.
 *  not_held: staff said afterwards that it did not take place.
 *  Only `counted` counts, for anybody. */
export const WORK_CLASS_STATES = ["counted", "no_coach", "closed_day", "not_held"] as const;
export type WorkClassState = (typeof WORK_CLASS_STATES)[number];

/** One class that is over, and how it stands. */
export const workClassSchema = z
  .object({
    id: z.uuid(),
    name: z.string(),
    day: z.iso.date(),
    startMinute: count,
    minutes: count,
    /** The repeat it came from, so that the others of the same class at the same time can be settled with it; null for none. */
    slot: z.uuid().nullable(),
    coach: person.nullable(),
    /** Whose class it was before somebody else took it. */
    coveredFor: z.string().nullable(),
    state: z.enum(WORK_CLASS_STATES),
    /** The business was closed that day; `note` is what it wrote ("Christmas Day"). */
    closed: z.object({ note: z.string().nullable() }).strict().nullable(),
    attended: count,
    noShows: count,
    /** Booked, and marked neither Attended nor No-show. */
    notMarked: count,
  })
  .strict();
export type WorkClass = z.infer<typeof workClassSchema>;

/** One personal training session that is over, as the Personal training page shows it. `name` is null for a reader who may
 *  not see who it was with (`canCorrect` false), and for somebody no longer on the list. */
export const workSessionSchema = ptAppointmentSchema.extend({
  trainer: person.nullable(),
  /** Who marked it; null while nobody has, and for one marked before this was kept. */
  markedBy: z.string().nullable(),
});
export type WorkSession = z.infer<typeof workSessionSchema>;

/** A person's totals for the period. */
export const workTotalsSchema = z
  .object({
    classes: count,
    /** People marked Attended in those classes; null where none of them has anybody marked, which is never a nought. */
    attendees: count.nullable(),
    /** Personal training sessions marked Attended. */
    sessions: count,
    noShows: count,
    lateCancels: count,
    /** Sessions that are over and marked neither way. */
    notMarked: count,
  })
  .strict();
export type WorkTotals = z.infer<typeof workTotalsSchema>;
export const NO_WORK: WorkTotals = { classes: 0, attendees: null, sessions: 0, noShows: 0, lateCancels: 0, notMarked: 0 };

const period = { from: z.iso.date(), to: z.iso.date(), today: z.iso.date(), weekStart: weekStartSchema };

/** What waits for this reader in some days: classes and sessions to put right, and people whose hours are to be approved or
 *  have no clock-out. Each is one card of the items to review, so the three always add up to what is listed. */
const toReviewSchema = z.object({ classes: count, sessions: count, people: count }).strict();
export type ToReview = z.infer<typeof toReviewSchema>;
export const reviewCount = (r: ToReview): number => r.classes + r.sessions + r.people;

export const staffWorkRowSchema = staffHoursPersonRowSchema
  .pick({ userId: true, name: true, role: true, roleName: true, coOwner: true, onStaff: true, recordsHours: true, open: true, waiting: true, own: true, ownerApproves: true })
  .extend({
    /** Minutes worked, as the Hours tab adds them up; null for somebody who does not record hours and has none. */
    minutes: count.nullable(),
    work: workTotalsSchema,
  });
export type StaffWorkRow = z.infer<typeof staffWorkRowSchema>;

/** The Summary: one line a person. */
export const staffWorkResponseSchema = z.object({
  ...period,
  people: z.array(staffWorkRowSchema),
  review: toReviewSchema,
  /** Classes and sessions to put right that this reader may not: whoever manages the timetable does. */
  forOthers: z.object({ classes: count, sessions: count }).strict(),
  /** What waits for this reader in the weeks that have ended, as the menu counts it; null for nothing. */
  ended: toReviewSchema.extend({ from: z.iso.date(), to: z.iso.date() }).nullable(),
  /** Classes staff said did not take place, which can be put back. */
  notHeld: count,
  /** Classes that took place where this business names no coach on any of them; 0 once it names one. */
  noCoachAnywhere: count,
});
export type StaffWorkResponse = z.infer<typeof staffWorkResponseSchema>;

/** Somebody who can be named as the one who taught a class. */
const teacherSchema = z.object({ userId: z.uuid(), name: z.string(), onStaff: z.boolean() }).strict();
export type Teacher = z.infer<typeof teacherSchema>;

const correcting = {
  /** Whether this reader may correct classes and sessions: whoever manages the timetable. */
  canCorrect: z.boolean(),
  /** Who can be named as a class's coach; empty for a reader who may not correct one. */
  teachers: z.array(teacherSchema),
  /** The money a session's no-show fee is in; null where the business sells in none. */
  currency: z.string().regex(/^[A-Z]{3}$/).nullable(),
};

/** Everything that needs somebody to look at it, oldest first. `…Total`: how many there are, where not all are named. */
export const staffReviewResponseSchema = z.object({
  ...period,
  ...correcting,
  classes: z.array(workClassSchema),
  classesTotal: count,
  sessions: z.array(workSessionSchema),
  sessionsTotal: count,
  people: z.array(staffWorkRowSchema.pick({ userId: true, name: true, open: true, waiting: true, own: true, ownerApproves: true })),
  notHeld: z.array(workClassSchema),
});
export type StaffReviewResponse = z.infer<typeof staffReviewResponseSchema>;

/** One person's classes and sessions, newest first. */
export const personWorkResponseSchema = z.object({
  ...period,
  ...correcting,
  userId: z.uuid(),
  name: z.string(),
  onStaff: z.boolean(),
  totals: workTotalsSchema,
  /** The ones that count, and the ones of theirs that do not, each with its reason (`state`). */
  classes: z.array(workClassSchema),
  sessions: z.array(workSessionSchema),
});
export type PersonWorkResponse = z.infer<typeof personWorkResponseSchema>;

/** One class as it stood on the screen: one that somebody else changed since is not written over. */
const seenClassSchema = z.object({ id: z.uuid(), coachUserId: z.uuid().nullable(), held: z.boolean() }).strict();

/** What is said about classes that have started.
 *  coach: this person taught them. nobody: they took place without a coach.
 *  held: they took place, as they stand. not_held: they did not; their bookings end, as a cancelled class's do, once
 *  `confirm` is the mark the server sent with who is booked. unmarked: who attended is left as it is, and not asked again. */
export const correctTaughtRequestSchema = z
  .object({
    classes: z.array(seenClassSchema).min(1).max(TAUGHT_CLASSES_MAX),
    taught: z.discriminatedUnion("by", [
      z.object({ by: z.literal("coach"), userId: z.uuid() }).strict(),
      z.object({ by: z.literal("nobody") }).strict(),
      z.object({ by: z.literal("held") }).strict(),
      z.object({ by: z.literal("unmarked") }).strict(),
      z.object({ by: z.literal("not_held"), confirm: z.string().regex(/^[0-9a-f]{64}$/).optional() }).strict(),
    ]),
  })
  .strict()
  .refine((q) => new Set(q.classes.map((c) => c.id)).size === q.classes.length, { path: ["classes"], error: "the same class twice" });
export type CorrectTaughtRequest = z.infer<typeof correctTaughtRequestSchema>;

/** How many classes it changed: 0 where they already stood so. */
export const correctTaughtResponseSchema = z.object({ changed: count });
export type CorrectTaughtResponse = z.infer<typeof correctTaughtResponseSchema>;

// ── The file ────────────────────────────────────────────────────────────────

export const STAFF_CLASSES_FILE_HEADINGS = ["Day", "Start", "Class", "Coach", "Minutes", "Attendees", "No-shows", "Not marked", "Counted", "Notes"] as const;
/** Without the member's name: the file is for working out pay. */
export const STAFF_SESSIONS_FILE_HEADINGS = ["Day", "Start", "Trainer", "Minutes", "Result", "Marked by"] as const;
