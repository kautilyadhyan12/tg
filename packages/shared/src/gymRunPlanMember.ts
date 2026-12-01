// A GYM'S RUN PLAN, AS ITS MEMBER RUNS IT (ROADMAP Stage 5 37w; spec Part 6 §16.6; `rulings/2026-12-01-24c.md`
// and 37w's). Pure: the server hands in the plan as the gym wrote it, the day it first reached this member,
// today and the member's recorded runs, and the same input always gives the same week.
//
// Week 1 starts on the Monday after the plan first reached the member, so a member given it later starts at
// week 1 too, and a different plan from the gym starts again; after its last week the plan is finished. The
// plan is shown as written and never resized: a run more than 10 % longer than the member's own longest of
// the last 30 days (Frandsen and colleagues, BJSM 2025) is marked, to be said beside it.
//
// Also here: the reply of GET and PUT /v1/geo/run-plan, which carries the gyms' plans beside the app's own
// and the person's, and the PUT of the choice. The app the testers hold (from before 37w) reads `choice`
// alone, which never names a gym; `gymChoice` and `gyms` are new, and an app from before them leaves them out.
import { z } from "zod";
import { GYM_RUN_PLAN_WEEKS_MOST, GYM_RUN_WARM_M_PER_S, gymRunDaySchema, runDistanceM, type GymRun, type GymRunDay, type GymRunWeeks } from "./gymRunPlans.js";
import {
  C25K_COUNTS_FROM,
  C25K_WARM_S,
  RUN_CHOICES,
  c25kParts,
  ownPlanSchema,
  planDayPlus,
  planDaysBetween,
  planWeekdayOf,
  runPlanAnswersSchema,
  runPlanSchema,
  type RunChoice,
  type RunDay,
} from "./runPlan.js";

const daySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

/** Week 1's Monday for a plan that first reached the member on `reachedOn`: the Monday after it, a week on
 *  where that day is itself a Monday. */
export const gymPlanStartOf = (reachedOn: string): string => planDayPlus(reachedOn, 8 - planWeekdayOf(reachedOn));

/** A walk-and-run run counts from three quarters of its runs and walks, as the app's own plans count it. */
const walkRunCountsFrom = (index: number): number => C25K_COUNTS_FROM * (c25kParts(index).reduce((t, p) => t + p.s, 0) - 2 * C25K_WARM_S);

/** Half of a run, as the app's own plans tick a run: by its metres where its length is set by distance, else
 *  by its seconds. A tempo or interval run set by distance counts its warm-up and cool-down at the easy pace
 *  the console counts them at; one set by time counts its jogs between repeats too. */
export function coversGymRun(run: GymRunDay, ran: Pick<RunDay, "longestM" | "movingS">): boolean {
  if (run === null || run.kind === "rest") return false;
  if (run.kind === "walk_run") return ran.movingS >= walkRunCountsFrom(run.index);
  if ("go" in run) return "m" in run.go ? ran.longestM >= run.go.m / 2 : ran.movingS >= run.go.s / 2;
  const { count, each, restS } = run.reps;
  if ("m" in each) return ran.longestM >= ((run.warmS + run.coolS) * GYM_RUN_WARM_M_PER_S + count * each.m) / 2;
  return ran.movingS >= (run.warmS + run.coolS + count * each.s + (count - 1) * restS) / 2;
}

/** More than 10 % longer than the member's longest of the last 30 days (`capM`): a run set by distance only,
 *  as the console says it. */
export const overGymCap = (run: GymRunDay, capM: number | null): boolean => {
  const m = runDistanceM(run);
  return capM !== null && m !== null && m > capM;
};

/** A day that is a run: not a rest day, not undecided. */
export type GymRunToDo = Exclude<GymRun, { kind: "rest" }>;

export interface MemberGymRunDay {
  day: string;
  weekday: number;
  run: GymRunDay;
  done: boolean;
  over: boolean;
}

export interface MemberGymWeek {
  /** The member's week of the plan today, from 1; null before week 1 and after the last. */
  week: number | null;
  finished: boolean;
  /** This week's days, Monday first; before week 1, week 1's on its own dates; none once finished. */
  days: MemberGymRunDay[];
  /** The weeks after the one shown, as written. */
  ahead: { week: number; days: GymRunDay[] }[];
}

export interface MemberGymWeekInput {
  weeks: GymRunWeeks;
  /** Week 1's Monday (`gymPlanStartOf`). */
  startsOn: string;
  today: string;
  /** The member's recorded runs, one row a day. */
  runs: readonly RunDay[];
  capM: number | null;
}

/** The member's week of a gym's plan today. Each run is ticked by a run recorded that day that covers half of
 *  it, or by one on another day of the week that covers it and has no run of its own to fill, the nearest
 *  first (as the app's own plans count a run moved to another day). */
export function memberGymWeek(input: MemberGymWeekInput): MemberGymWeek {
  const { weeks, startsOn, today } = input;
  const before = today < startsOn;
  const at = before ? 0 : Math.floor(planDaysBetween(startsOn, today) / 7);
  const written = weeks[at];
  if (written === undefined) return { week: null, finished: true, days: [], ahead: [] };
  const monday = planDayPlus(startsOn, at * 7);
  const days: MemberGymRunDay[] = written.map((run, i) => {
    const day = planDayPlus(monday, i);
    const ran = day <= today ? input.runs.find((x) => x.day === day) : undefined;
    return { day, weekday: i + 1, run, done: ran !== undefined && coversGymRun(run, ran), over: false };
  });
  const ticked = before ? days : tickMoved(days, input.runs.filter((x) => x.day >= monday && x.day <= today));
  return {
    week: before ? null : at + 1,
    finished: false,
    days: ticked.map((d) => ({ ...d, over: !d.done && overGymCap(d.run, input.capM) })),
    ahead: weeks.slice(at + 1).map((w, i) => ({ week: at + 2 + i, days: w })),
  };
}

/** A run recorded on a day whose own run it did not fill ticks the nearest run of the week not yet ticked
 *  that it covers, the earlier of two as near. */
function tickMoved(days: MemberGymRunDay[], runs: readonly RunDay[]): MemberGymRunDay[] {
  const out = days.map((d) => ({ ...d }));
  for (const ran of runs) {
    const at = out.findIndex((d) => d.day === ran.day);
    if (at < 0 || out[at]?.done === true) continue;
    let best: MemberGymRunDay | null = null;
    let bestGap = Infinity;
    for (const [i, d] of out.entries()) {
      if (d.done || !coversGymRun(d.run, ran)) continue;
      const gap = Math.abs(i - at);
      if (gap < bestGap) {
        best = d;
        bestGap = gap;
      }
    }
    if (best !== null) best.done = true;
  }
  return out;
}

/** The run of a member's week to show next: today's while not yet done, else the next one this week. */
export function nextGymRun(days: readonly MemberGymRunDay[], today: string): { day: MemberGymRunDay & { run: GymRunToDo }; today: boolean } | null {
  const isRun = (d: MemberGymRunDay): d is MemberGymRunDay & { run: GymRunToDo } => d.run !== null && d.run.kind !== "rest" && !d.done;
  const todays = days.find((d) => d.day === today);
  if (todays !== undefined && isRun(todays)) return { day: todays, today: true };
  const later = days.find((d): d is MemberGymRunDay & { run: GymRunToDo } => d.day > today && isRun(d));
  return later === undefined ? null : { day: later, today: false };
}

// ── The reply ──────────────────────────────────────────────────────────────────────────────────
// The member's shapes are not strict, so a field added later never makes an older app refuse the reply.

export const memberGymRunDaySchema = z.object({ day: daySchema, weekday: z.number().int().min(1).max(7), run: gymRunDaySchema, done: z.boolean(), over: z.boolean() });

export const memberGymRunPlanSchema = z.object({
  id: z.uuid(),
  name: z.string().min(1),
  /** Who wrote it; null for an account no longer there. */
  writtenBy: z.string().min(1).nullable(),
  weeks: z.number().int().min(1).max(GYM_RUN_PLAN_WEEKS_MOST),
  /** Week 1's Monday, in the member's own time zone. */
  startsOn: daySchema,
  week: z.number().int().min(1).max(GYM_RUN_PLAN_WEEKS_MOST).nullable(),
  finished: z.boolean(),
  days: z.array(memberGymRunDaySchema).refine((d) => d.length === 0 || d.length === 7, { message: "a week or none" }),
  ahead: z.array(z.object({ week: z.number().int().min(2).max(GYM_RUN_PLAN_WEEKS_MOST), days: z.array(gymRunDaySchema).length(7) })).max(GYM_RUN_PLAN_WEEKS_MOST),
});
export type MemberGymRunPlan = z.infer<typeof memberGymRunPlanSchema>;

/** Each gym the person is a live member of, how members reach it, and the run plan it gives them. */
export const myGymRunPlanSchema = z.object({
  gymId: z.uuid(),
  name: z.string().min(1),
  orgType: z.string(),
  contact: z.object({ phone: z.string().nullable(), email: z.string().nullable() }),
  plan: memberGymRunPlanSchema.nullable(),
});
export type MyGymRunPlan = z.infer<typeof myGymRunPlanSchema>;

/** The query of GET and PUT /v1/geo/run-plan, and of the PUTs of the choice and one's own week: `gyms=1` from an
 *  app that shows a gym's run plan. Only such an app's read, with a gym's plan shown, keeps the day the plan
 *  reached the member; the app the testers hold sends nothing and keeps nothing. */
export const runPlanQuerySchema = z.object({ gyms: z.literal("1").optional() }).strict();
export const RUN_PLAN_SHOWS_GYMS = "?gyms=1";

/** PUT /v1/geo/run-plan/choice: Suggested, My plan, or a gym's plan, named by the gym. */
export const putRunChoiceRequestSchema = z.union([
  z.object({ choice: z.enum(RUN_CHOICES) }).strict(),
  z.object({ choice: z.literal("gym"), gymId: z.uuid().toLowerCase() }).strict(),
]);
export type PutRunChoiceRequest = z.infer<typeof putRunChoiceRequestSchema>;
export type RunPick = PutRunChoiceRequest;

/** The plan shown (spec Part 6 §16.6): the person's pick, while it names Suggested, My plan or a gym they are
 *  still a member of; before any pick, or once that gym is left, the gym that gave its plan most recently,
 *  else My plan where they have one, else Suggested. */
export function runPickOf(picked: RunPick | null, gyms: readonly { gymId: string; givenAt: string | null }[], hasOwn: boolean): RunPick {
  if (picked !== null && (picked.choice !== "gym" || gyms.some((g) => g.gymId === picked.gymId))) return picked;
  let newest: { gymId: string; givenAt: string } | null = null;
  for (const g of gyms) if (g.givenAt !== null && (newest === null || g.givenAt > newest.givenAt || (g.givenAt === newest.givenAt && g.gymId > newest.gymId))) newest = { gymId: g.gymId, givenAt: g.givenAt };
  if (newest !== null) return { choice: "gym", gymId: newest.gymId };
  return { choice: hasOwn ? "mine" : "suggested" };
}

/** What an app from before 37w is told: never a gym, which it cannot read; the person's own pick of
 *  Suggested or My plan where they made one, else My plan where they have one, else Suggested. */
export const choiceBefore37w = (picked: RunPick | null, hasOwn: boolean): RunChoice =>
  picked !== null && picked.choice !== "gym" ? picked.choice : hasOwn ? "mine" : "suggested";

/** GET and PUT /v1/geo/run-plan, and the PUTs of the choice and one's own week: the answers (null before
 *  any), the plan from them (null with no answers, except in Safe mode, which says why), the person's pick,
 *  their own week, and each gym's plan for them. */
export const runPlanResponseSchema = z.object({
  answers: runPlanAnswersSchema.nullable(),
  plan: runPlanSchema.nullable(),
  /** Today in the person's own time zone, as the plan was worked out: the phone lights this day. */
  today: daySchema,
  /** Suggested or My plan, for an app from before 37w (`choiceBefore37w`). */
  choice: z.enum(RUN_CHOICES),
  /** This week of the person's own plan; null with none, and in Safe mode, which shows no run from any plan. */
  own: ownPlanSchema.nullable(),
  /** A run past this many metres is said to be more than 10 % longer than the longest of the last 30 days;
   *  null when none is known, and in Safe mode. */
  capM: z.number().int().positive().nullable(),
  /** The gym whose plan is shown, where it is a gym's (`runPickOf`); null where `choice` is. */
  gymChoice: z.uuid().nullable().default(null),
  /** Each gym the person is a live member of, with its run plan for them; none in Safe mode. */
  gyms: z.array(myGymRunPlanSchema).default([]),
});
export type RunPlanResponse = z.infer<typeof runPlanResponseSchema>;
