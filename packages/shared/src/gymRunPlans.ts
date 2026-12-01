// A run plan a gym gives its members (spec Part 6 §16.6; ROADMAP Stage 2 24c; Kd, 2026-12-01, after his
// first click-through: weeks that build up, the coach's own advice on every run, a choice of units).
//
// A plan is 1 to 24 weeks, Monday first. Each day is undecided (null), a rest day, or a run: an easy or
// long run by distance or time; a tempo or interval run as a warm-up, repeats with a recovery between,
// and a cool-down; or a Couch to 5K walk and run. Every run carries its effort and the coach's note. A
// plan can start from Couch to 5K (the NHS plan) or a 5K, 10K or half-marathon builder made by the app's
// own limits (below); after that the coach writes what they like and the app never resizes it. Each
// member starts week 1 on the Monday after the plan reaches them (the phone, Stage 5's 37w). Who gets it:
// the shapes of `gymMealPlanGiving.ts`, one rule for every kind of plan.
import { z } from "zod";
import { dayVersionSchema } from "./nutrition.js";
import { C25K_RUNS_A_WEEK, C25K_WEEK_COUNT, EASIER_EVERY, EASIER_SHARE, FAST_SHARE, LONG_MOST_S, LONG_SHARE, RUN_GOAL_PEAK, RUN_GROWTH, STEADY_SHARE, WEEK_GROWTH, type RunGoal } from "./runPlan.js";

/** The longest name a run plan takes. */
export const GYM_RUN_PLAN_NAME_MAX = 60;
/** The most run plans one gym keeps. */
export const GYM_RUN_PLANS_MOST = 100;
/** The most weeks one plan holds: a half-marathon plan is commonly 12 to 20. */
export const GYM_RUN_PLAN_WEEKS_MOST = 24;
/** The longest coach's note on one run. */
export const GYM_RUN_NOTE_MAX = 280;

export const GYM_RUN_UNITS = ["metric", "imperial"] as const;
export type GymRunUnits = (typeof GYM_RUN_UNITS)[number];
/** Where runners count in miles; everywhere else in kilometres. A new plan starts from its gym's country. */
const MILE_COUNTRIES: ReadonlySet<string> = new Set(["US", "LR", "MM"]);
export const gymRunUnitsFor = (country: string | null): GymRunUnits => (country !== null && MILE_COUNTRIES.has(country) ? "imperial" : "metric");
/** By the talk test: easy, a whole sentence; steady, a few words; hard, a word or two. */
export const GYM_RUN_EFFORTS = ["easy", "steady", "hard"] as const;
export type GymRunEffort = (typeof GYM_RUN_EFFORTS)[number];
/** What a new plan starts from. */
export const GYM_RUN_STARTS = ["c25k", "5k", "10k", "half", "blank"] as const;
export type GymRunStart = (typeof GYM_RUN_STARTS)[number];

const planIdSchema = z.uuid().toLowerCase();
const changeIdSchema = z.uuid().toLowerCase();
export const gymRunPlanNameSchema = z.string().trim().min(1).max(GYM_RUN_PLAN_NAME_MAX);

/** A run's whole length: a distance in whole 100 m from 1 km to 60 km, or a time in whole minutes from 10 min to 4 h. */
const goSchema = z.union([
  z.object({ m: z.number().int().min(1_000).max(60_000).multipleOf(100) }).strict(),
  z.object({ s: z.number().int().min(600).max(14_400).multipleOf(60) }).strict(),
]);
/** One repeat: 100 m to 10 km, or 30 s to an hour. */
const repGoSchema = z.union([
  z.object({ m: z.number().int().min(100).max(10_000).multipleOf(100) }).strict(),
  z.object({ s: z.number().int().min(30).max(3_600).multipleOf(15) }).strict(),
]);
const noteSchema = z.string().trim().max(GYM_RUN_NOTE_MAX);
const effortSchema = z.enum(GYM_RUN_EFFORTS);
const warmSchema = z.number().int().min(0).max(1_800).multipleOf(60);

export const gymRunSchema = z.union([
  z.object({ kind: z.literal("rest") }).strict(),
  z.object({ kind: z.enum(["easy", "long"]), go: goSchema, effort: effortSchema, note: noteSchema }).strict(),
  z.object({
    kind: z.enum(["steady", "fast"]),
    warmS: warmSchema,
    reps: z.object({ count: z.number().int().min(1).max(30), each: repGoSchema, restS: z.number().int().min(0).max(600).multipleOf(15) }).strict(),
    coolS: warmSchema,
    effort: effortSchema,
    note: noteSchema,
  }).strict(),
  z.object({ kind: z.literal("walk_run"), index: z.number().int().min(0).max(C25K_WEEK_COUNT * C25K_RUNS_A_WEEK - 1), effort: effortSchema, note: noteSchema }).strict(),
]);
export type GymRun = z.infer<typeof gymRunSchema>;
/** A day: undecided (null), a rest day or a run. */
export const gymRunDaySchema = gymRunSchema.nullable();
export type GymRunDay = z.infer<typeof gymRunDaySchema>;
export const gymRunWeeksSchema = z.array(z.array(gymRunDaySchema).length(7)).min(1).max(GYM_RUN_PLAN_WEEKS_MOST);
export type GymRunWeeks = z.infer<typeof gymRunWeeksSchema>;

/** The effort a kind starts at. */
export const effortOfKind = (kind: Exclude<GymRun["kind"], "rest">): GymRunEffort => (kind === "steady" ? "steady" : kind === "fast" ? "hard" : "easy");
/** A day that is a run (not a rest day, not undecided). */
export const isRun = (d: GymRunDay): d is Exclude<GymRun, { kind: "rest" }> => d !== null && d.kind !== "rest";
/** The distance of an easy or long run set by distance; null for any other day. */
export const runDistanceM = (d: GymRunDay): number | null => (d !== null && (d.kind === "easy" || d.kind === "long") && "m" in d.go ? d.go.m : null);

// ── A run more than 10 % longer than the plan's longest of the 30 days before it ────────────────
// Frandsen and colleagues, BJSM 2025 (5,205 runners): a single run more than 10 % longer than the longest
// of the last 30 days raised overuse injuries; the week-to-week rise showed almost no link. The console
// says it beside the run, never changes it; the phone checks each member's own runs (37w).

export const GYM_RUN_JUMP = RUN_GROWTH;

/** Each day of the plan ("week:day", both from 1) whose distance is more than 10 % past the longest
 *  distance of the plan's 30 days before it. With no distance in those 30 days, nothing is known and
 *  nothing is said. */
export function tooLongDays(weeks: GymRunWeeks): Set<string> {
  const flat = weeks.flat();
  const out = new Set<string>();
  flat.forEach((d, at) => {
    const m = runDistanceM(d);
    if (m === null) return;
    const before = flat.slice(Math.max(0, at - 30), at).map(runDistanceM).filter((x): x is number => x !== null);
    if (before.length === 0) return;
    if (m > Math.max(...before) * GYM_RUN_JUMP) out.add(`${String(Math.floor(at / 7) + 1)}:${String((at % 7) + 1)}`);
  });
  return out;
}

// ── What a new plan starts from ─────────────────────────────────────────────────────────────────

const easy = (m: number, kind: "easy" | "long" = "easy"): GymRun => ({ kind, go: { m }, effort: "easy", note: "" });
const REST: GymRun = { kind: "rest" };
const down = (m: number): number => Math.floor(m / 100) * 100;

/** Couch to 5K, the NHS plan run for run: nine weeks of three runs, Monday, Wednesday and Saturday, a rest
 *  day between each. */
function couchTo5k(): GymRunWeeks {
  return Array.from({ length: C25K_WEEK_COUNT }, (_, w) =>
    [0, 1, 2, 3, 4, 5, 6].map((d): GymRunDay => {
      const run = [0, 2, 5].indexOf(d);
      return run < 0 ? REST : { kind: "walk_run", index: w * C25K_RUNS_A_WEEK + run, effort: "easy", note: "" };
    }),
  );
}

/** The builders: for somebody who can already run 30 minutes (Couch to 5K's end). Their weeks, where the
 *  first week starts, and the weekdays they run (Monday is 0): an easy run, the week's tempo or interval
 *  run, an easy run where there are four, and the long run on Sunday. */
const BUILDERS: Record<RunGoal, { weeks: number; startM: number; days: readonly number[]; repM: number }> = {
  "5k": { weeks: 8, startM: 12_000, days: [1, 3, 6], repM: 400 },
  "10k": { weeks: 10, startM: 16_000, days: [1, 3, 4, 6], repM: 800 },
  half: { weeks: 12, startM: 20_000, days: [1, 3, 4, 6], repM: 800 },
};
/** A week with a tempo or interval run (Daniels: hard running only once the week can carry it). */
const QUALITY_FROM_M = 15_000;
/** A slow easy pace for the long run's time limit: 7:30 a kilometre. */
const SLOW_S_PER_KM = 450;
/** The warm-up and cool-down of a tempo or interval run, about 1.5 km each at an easy pace. */
const WARM_S = 600;
const WARM_M = 1_500;
/** An easy run is at most this share of the week's long run, so the long run is the week's longest. */
const EASY_OF_LONG = 0.85;

/** The week's planned distance: up by 10 % at most after each ordinary week, never past the goal's week;
 *  every fourth week 80 % of the week before it, the next week growing from where it was. */
export function builderWeeksM(goal: RunGoal): number[] {
  const b = BUILDERS[goal];
  const out: number[] = [];
  let grow = b.startM;
  for (let w = 0; w < b.weeks; w += 1) {
    const easier = (w + 1) % EASIER_EVERY === 0;
    out.push(down(easier ? grow * EASIER_SHARE : grow));
    // From the week as planned (rounded), so no week is more than 10 % past the one before it.
    if (!easier) grow = Math.min(down(grow * WEEK_GROWTH), RUN_GOAL_PEAK[goal].weekM);
  }
  return out;
}

function builder(goal: RunGoal): GymRunWeeks {
  const b = BUILDERS[goal];
  const weeks: GymRunWeeks = [];
  let lastLong = 0;
  builderWeeksM(goal).forEach((weekM, w) => {
    const flat = weeks.flat();
    const easier = (w + 1) % EASIER_EVERY === 0;
    // The longest of the 30 days before Sunday (the week's last day, the narrowest window): no run this
    // week may pass it by more than 10 %.
    const before = flat.slice(-24).map(runDistanceM).filter((x): x is number => x !== null);
    const cap = before.length === 0 ? Infinity : down(Math.max(...before) * GYM_RUN_JUMP);
    const longest = Math.min(down(weekM * LONG_SHARE), RUN_GOAL_PEAK[goal].longM, down((LONG_MOST_S / SLOW_S_PER_KM) * 1000), cap, easier ? down(lastLong * EASIER_SHARE) : Infinity);
    let quality: GymRun | null = null;
    let qualityM = 0;
    if (weekM >= QUALITY_FROM_M) {
      if (w % 2 === 0) {
        const count = Math.max(1, Math.floor(Math.min(weekM * STEADY_SHARE, 5_000) / 1_000));
        quality = { kind: "steady", warmS: WARM_S, reps: { count, each: { m: 1_000 }, restS: 60 }, coolS: WARM_S, effort: "steady", note: "" };
        qualityM = 2 * WARM_M + count * 1_000;
      } else {
        const count = Math.max(2, Math.floor(Math.min(weekM * FAST_SHARE, 10_000) / b.repM));
        quality = { kind: "fast", warmS: WARM_S, reps: { count, each: { m: b.repM }, restS: b.repM <= 400 ? 90 : 120 }, coolS: WARM_S, effort: "hard", note: "" };
        qualityM = 2 * WARM_M + count * b.repM;
      }
    }
    const easyDays = b.days.length - 1 - (quality === null ? 0 : 1);
    const easyM = Math.max(2_000, Math.min(down((weekM - longest - qualityM) / easyDays), down(longest * EASY_OF_LONG)));
    // The plan's first week has only its own easy runs before Sunday: the long run is held to them too.
    const long = before.length === 0 ? Math.min(longest, down(easyM * GYM_RUN_JUMP)) : longest;
    lastLong = long;
    const days: GymRunDay[] = [REST, REST, REST, REST, REST, REST, REST];
    const [first, second, ...rest] = b.days;
    const sunday = b.days[b.days.length - 1];
    if (first !== undefined) days[first] = easy(easyM);
    if (second !== undefined && second !== sunday) days[second] = quality ?? easy(easyM);
    for (const d of rest) if (d !== sunday) days[d] = easy(easyM);
    if (sunday !== undefined) days[sunday] = easy(long, "long");
    weeks.push(days);
  });
  return weeks;
}

/** The weeks a new plan starts with. */
export function gymRunTemplate(start: GymRunStart): GymRunWeeks {
  if (start === "c25k") return couchTo5k();
  if (start === "blank") return [[null, null, null, null, null, null, null]];
  return builder(start);
}

// ── Requests and replies ────────────────────────────────────────────────────────────────────────

export const gymRunPlanParamsSchema = z.object({ gymId: z.uuid(), planId: planIdSchema }).strict();
export const gymRunPlanWeekParamsSchema = z.object({ gymId: z.uuid(), planId: planIdSchema, week: z.coerce.number().int().min(1).max(GYM_RUN_PLAN_WEEKS_MOST) }).strict();
export const gymRunPlanDayParamsSchema = gymRunPlanWeekParamsSchema.extend({ day: z.coerce.number().int().min(1).max(7) }).strict();

/** A new plan under its name, from where it starts. `id` is the browser's own: sent twice, it is one plan.
 *  Its units start from the gym's country, worked out by the server. */
export const createGymRunPlanRequestSchema = z.object({ id: planIdSchema, name: gymRunPlanNameSchema, start: z.enum(GYM_RUN_STARTS) }).strict();
export type CreateGymRunPlanRequest = z.infer<typeof createGymRunPlanRequestSchema>;

/** A new name, other units, or both. */
export const changeGymRunPlanRequestSchema = z
  .object({ name: gymRunPlanNameSchema.optional(), units: z.enum(GYM_RUN_UNITS).optional() })
  .strict()
  .refine((x) => x.name !== undefined || x.units !== undefined, { message: "name or units" });
export type ChangeGymRunPlanRequest = z.infer<typeof changeGymRunPlanRequestSchema>;

/** One day as the coach wants it; `version` is the day as the screen showed it (`plan_changed` if not). */
export const putGymRunPlanDayRequestSchema = z.object({ changeId: changeIdSchema, version: dayVersionSchema.optional(), run: gymRunDaySchema }).strict();
export type PutGymRunPlanDayRequest = z.infer<typeof putGymRunPlanDayRequestSchema>;

/** A week added at the end: a copy of week `copyOf`, or undecided days. `version` is the plan's. */
export const addGymRunPlanWeekRequestSchema = z.object({
  changeId: changeIdSchema,
  version: dayVersionSchema,
  copyOf: z.number().int().min(1).max(GYM_RUN_PLAN_WEEKS_MOST).nullable(),
}).strict();
export type AddGymRunPlanWeekRequest = z.infer<typeof addGymRunPlanWeekRequestSchema>;

/** A week taken out; the weeks after it move up. `version` is the plan's. */
export const removeGymRunPlanWeekRequestSchema = z.object({ changeId: changeIdSchema, version: dayVersionSchema }).strict();
export type RemoveGymRunPlanWeekRequest = z.infer<typeof removeGymRunPlanWeekRequestSchema>;

export const gymRunPlanDayReplySchema = z.object({ day: z.number().int().min(1).max(7), run: gymRunDaySchema, version: dayVersionSchema }).strict();
export type GymRunPlanDayReply = z.infer<typeof gymRunPlanDayReplySchema>;

/** Who wrote a plan or changed it last: their name, or null for an account no longer there. */
const byNameSchema = z.string().min(1).nullable();

export const gymRunPlanSummarySchema = z.object({
  id: z.uuid(),
  name: z.string().min(1),
  units: z.enum(GYM_RUN_UNITS),
  writtenBy: byNameSchema,
  changedBy: byNameSchema,
  createdAt: z.iso.datetime({ offset: true }),
  /** The same as `createdAt` until the plan is first changed. */
  updatedAt: z.iso.datetime({ offset: true }),
  weeks: z.number().int().min(1).max(GYM_RUN_PLAN_WEEKS_MOST),
  /** How many runs the plan holds, rest days and undecided days left out. */
  runs: z.number().int().nonnegative(),
}).strict();
export type GymRunPlanSummary = z.infer<typeof gymRunPlanSummarySchema>;

/** Fitness plans' Run plans: each plan with who it is given to. */
export const gymRunPlanListItemSchema = gymRunPlanSummarySchema.extend({
  givenTo: z.object({
    everyone: z.boolean(),
    /** The membership types' and tags' names, in the order given. */
    groups: z.array(z.string()),
    members: z.number().int().nonnegative(),
  }).strict(),
  /** How many people on the list get it now. */
  gets: z.number().int().nonnegative(),
}).strict();
export type GymRunPlanListItem = z.infer<typeof gymRunPlanListItemSchema>;

export const gymRunPlansResponseSchema = z.object({ plans: z.array(gymRunPlanListItemSchema).max(GYM_RUN_PLANS_MOST) }).strict();
export type GymRunPlansResponse = z.infer<typeof gymRunPlansResponseSchema>;

export const gymRunPlanResponseSchema = gymRunPlanSummarySchema.extend({
  /** The whole plan as the screen showed it: adding or taking out a week names it. */
  version: dayVersionSchema,
  plan: z.array(z.object({ week: z.number().int().min(1), days: z.array(gymRunPlanDayReplySchema).length(7) }).strict()).min(1).max(GYM_RUN_PLAN_WEEKS_MOST),
}).strict();
export type GymRunPlanResponse = z.infer<typeof gymRunPlanResponseSchema>;

/** The server's sentences for this page, said where the press was made. */
export const GYM_RUN_PLAN_WORDS = {
  not_found: "This run plan was deleted.",
  plan_changed: "This plan was changed by someone else. Open it again to make this change.",
  too_many: `You have ${String(GYM_RUN_PLANS_MOST)} run plans, the most you can keep. Delete one to add another.`,
  name_taken: "Another run plan has this name. Give this one another name.",
  weeks_most: `A run plan holds ${String(GYM_RUN_PLAN_WEEKS_MOST)} weeks at most.`,
  last_week: "A run plan keeps at least one week.",
} as const;
