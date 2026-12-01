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

/** The builders, each four runs a week: an easy run on Tuesday, the week's tempo or interval run (an easy
 *  run until the week carries one) on Thursday, an easy run on Friday and the long run on Sunday. Their
 *  weeks, the first week's distance and the interval repeat. */
const BUILDERS: Record<RunGoal, { weeks: number; startM: number; repM: number }> = {
  "5k": { weeks: 8, startM: 13_000, repM: 400 },
  "10k": { weeks: 10, startM: 16_000, repM: 800 },
  half: { weeks: 12, startM: 24_000, repM: 800 },
};
const EASY_DAYS = [1, 4] as const;
const QUALITY_DAY = 3;
const LONG_DAY = 6;
/** A week with a tempo or interval run (Daniels: hard running only once the week can carry it). */
export const GYM_RUN_QUALITY_FROM_M = 15_000;
/** A slow easy pace for the long run's time limit: 7:30 a kilometre. */
const SLOW_S_PER_KM = 450;
/** A tempo or interval run's warm-up and cool-down are counted at an easy 6:40 a kilometre. */
export const GYM_RUN_WARM_M_PER_S = 2.5;
const WARM_LEAST_S = 600;
const WARM_MOST_S = 1_800;
/** From week 2 an easy run is at most this share of the week's long run, so the long run stands out. */
export const GYM_RUN_EASY_OF_LONG = 0.85;
const TEMPO_REP_M = 1_000;

/** A week's distance as the member runs it: each easy and long run set by distance, and each tempo or
 *  interval run's warm-up, repeats and cool-down. A run set by time and the jogs between repeats are not
 *  counted, so every share worked out from it is on the safe side. */
export function weekDistanceM(week: readonly GymRunDay[]): number {
  let m = 0;
  for (const d of week) {
    if (d === null || d.kind === "rest" || d.kind === "walk_run") continue;
    if ("go" in d) m += "m" in d.go ? d.go.m : 0;
    else if ("reps" in d) m += (d.warmS + d.coolS) * GYM_RUN_WARM_M_PER_S + ("m" in d.reps.each ? d.reps.count * d.reps.each.m : 0);
  }
  return m;
}

type Quality = { kind: "steady" | "fast"; count: number } | null;

/** One week from its planned distance, the long run wanted and the tempo or interval run. In the plan's
 *  first week the long run has only that week's easy runs before it, so it is at most 10 % past them. */
function weekOf(repM: number, targetM: number, longM: number, first: boolean, q: Quality): GymRunDay[] {
  const each = q === null ? 0 : q.kind === "steady" ? TEMPO_REP_M : repM;
  const repsM = q === null ? 0 : q.count * each;
  // The tempo or interval run takes about what an easy run does, its warm-up and cool-down making it up.
  const share = (targetM - longM) / 3;
  const warmS = q === null ? 0 : Math.min(WARM_MOST_S, Math.max(WARM_LEAST_S, Math.floor((share - repsM) / 2 / GYM_RUN_WARM_M_PER_S / 60) * 60));
  const qualityM = q === null ? 0 : 2 * warmS * GYM_RUN_WARM_M_PER_S + repsM;
  const easyCount = q === null ? 3 : 2;
  let easyM: number;
  let long: number;
  if (first) {
    easyM = Math.min(down((targetM - qualityM) / (easyCount + GYM_RUN_JUMP)), down(longM / GYM_RUN_JUMP));
    long = Math.min(longM, down(easyM * GYM_RUN_JUMP));
  } else {
    easyM = Math.min(down((targetM - longM - qualityM) / easyCount), down(longM * GYM_RUN_EASY_OF_LONG));
    long = longM;
  }
  const days: GymRunDay[] = [REST, REST, REST, REST, REST, REST, REST];
  for (const d of EASY_DAYS) days[d] = easy(easyM);
  days[QUALITY_DAY] =
    q === null
      ? easy(easyM)
      : q.kind === "steady"
        ? { kind: "steady", warmS, reps: { count: q.count, each: { m: TEMPO_REP_M }, restS: 60 }, coolS: warmS, effort: "steady", note: "" }
        : { kind: "fast", warmS, reps: { count: q.count, each: { m: repM }, restS: repM <= 400 ? 90 : 120 }, coolS: warmS, effort: "hard", note: "" };
  days[LONG_DAY] = easy(long, "long");
  return days;
}

/** The week's planned distance grows from the week as built: up 10 % at most after each ordinary week,
 *  never past the goal's week; every fourth week 80 % of the week before it. Then every limit is checked
 *  on the week as built and the week is made smaller until it holds: a tempo or interval run only from
 *  15 km, its repeats 10 % (tempo) or 8 % (interval) of the week, the long run 30 % of the week. */
function builder(goal: RunGoal): GymRunWeeks {
  const b = BUILDERS[goal];
  const peak = RUN_GOAL_PEAK[goal];
  const weeks: GymRunWeeks = [];
  let lastOrdinaryM = 0;
  let lastLong = 0;
  for (let w = 0; w < b.weeks; w += 1) {
    const easier = (w + 1) % EASIER_EVERY === 0;
    const targetM = w === 0 ? b.startM : easier ? down(lastOrdinaryM * EASIER_SHARE) : Math.min(down(lastOrdinaryM * WEEK_GROWTH), peak.weekM);
    // The longest of the 30 days before Sunday: the long run passes it by 10 % at most.
    const before = weeks.flat().slice(-24).map(runDistanceM).filter((x): x is number => x !== null);
    const cap = before.length === 0 ? Infinity : down(Math.max(...before) * GYM_RUN_JUMP);
    let longM = Math.min(down(targetM * LONG_SHARE), peak.longM, down((LONG_MOST_S / SLOW_S_PER_KM) * 1000), cap, easier ? down(lastLong * EASIER_SHARE) : Infinity);
    let q: Quality = null;
    if (targetM >= GYM_RUN_QUALITY_FROM_M) {
      q = w % 2 === 0
        ? { kind: "steady", count: Math.floor(Math.min(targetM * STEADY_SHARE, 5 * TEMPO_REP_M) / TEMPO_REP_M) }
        : { kind: "fast", count: Math.floor(Math.min(targetM * FAST_SHARE, 10_000) / b.repM) };
    }
    for (;;) {
      if (q !== null && q.count < (q.kind === "steady" ? 1 : 2)) q = null;
      const week = weekOf(b.repM, targetM, longM, before.length === 0, q);
      const total = weekDistanceM(week);
      const quality = week[QUALITY_DAY];
      if (q !== null && total < GYM_RUN_QUALITY_FROM_M) {
        q = null;
        continue;
      }
      if (q !== null && quality !== undefined && quality !== null && (quality.kind === "steady" || quality.kind === "fast") && "m" in quality.reps.each) {
        const most = total * (quality.kind === "steady" ? STEADY_SHARE : FAST_SHARE);
        if (quality.reps.count * quality.reps.each.m > most) {
          q = { kind: q.kind, count: q.count - 1 };
          continue;
        }
      }
      const long = runDistanceM(week[LONG_DAY] ?? null) ?? 0;
      if (long > total * LONG_SHARE) {
        longM = long - 100;
        continue;
      }
      weeks.push(week);
      lastLong = long;
      if (!easier) lastOrdinaryM = total;
      break;
    }
  }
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

/** One day as the coach wants it. `version` is the day and `layout` the plan's weeks as the screen showed
 *  them: where either changed, or a week was added or taken out since, it is `plan_changed`. */
export const putGymRunPlanDayRequestSchema = z.object({ changeId: changeIdSchema, version: dayVersionSchema, layout: z.number().int().nonnegative(), run: gymRunDaySchema }).strict();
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
  /** Counts up each time a week is added or taken out; a day is saved at it. */
  layout: z.number().int().nonnegative(),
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
