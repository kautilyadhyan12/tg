// The run plans a gym gives its members (spec Part 6 §16.6; ROADMAP Stage 2 24c). Staff with the Fitness
// plans tick start a plan from Couch to 5K, a 5K, 10K or half-marathon builder, or blank, and write its
// weeks a day at a time: rest days and runs, each with its effort and the coach's note. A plan is never
// resized for anybody; who gets it is `gymMealPlanGivingService.ts`, one rule for every kind of plan.
import { createHash } from "node:crypto";
import {
  GYM_RUN_PLANS_MOST, GYM_RUN_PLAN_WEEKS_MOST, GYM_RUN_PLAN_WORDS, gymPlanStartOf, gymRunPlanResponseSchema, gymRunPlansResponseSchema, gymRunTemplate, gymRunUnitsFor, isRun, memberGymWeek,
  type AddGymRunPlanWeekRequest, type ChangeGymRunPlanRequest, type CreateGymRunPlanRequest, type GymRunDay, type GymRunPlanResponse, type GymRunPlansResponse,
  type GymRunPlanSummary, type GymRunWeeks, type MemberGymRunPlan, type MyGymRunPlan, type PutGymRunPlanDayRequest, type RemoveGymRunPlanWeekRequest, type RunDay, type RunPick,
} from "@app/shared";
import { requirePrivilege, requireWritablePrivilege } from "../orgs/service.js";
import { isLiveMember } from "./gymMealPlanAudienceRepo.js";
import { gymRunPlansOf, reachOfPlans, type GivingDeps } from "./gymMealPlanGivingService.js";
import * as repo from "./gymRunPlanRepo.js";
import { NutritionError } from "./service.js";

const TICK = "plans.manage";
type Limit = () => Promise<boolean>;

const notFound = (): NutritionError => new NutritionError(404, "plan_not_found", GYM_RUN_PLAN_WORDS.not_found);
const changed = (): NutritionError => new NutritionError(409, "plan_changed", GYM_RUN_PLAN_WORDS.plan_changed);

/** JSON with every object's keys in one order, so the same day always reads the same. */
const steady = (value: unknown): string =>
  Array.isArray(value)
    ? `[${value.map(steady).join(",")}]`
    : value !== null && typeof value === "object"
      ? `{${Object.entries(value).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([k, v]) => `${JSON.stringify(k)}:${steady(v)}`).join(",")}}`
      : JSON.stringify(value);
const versionOf = (value: unknown): string => createHash("sha256").update(steady(value)).digest("hex").slice(0, 16);

const summaryOf = (p: repo.StoredRunPlan): GymRunPlanSummary => ({
  id: p.id,
  name: p.name,
  units: p.units,
  writtenBy: p.writtenBy,
  changedBy: p.changedBy,
  createdAt: p.createdAt.toISOString(),
  updatedAt: p.updatedAt.toISOString(),
  weeks: p.weeks.length,
  runs: p.weeks.flat().filter(isRun).length,
});

const planReply = (p: repo.StoredRunPlan): GymRunPlanResponse =>
  gymRunPlanResponseSchema.parse({
    ...summaryOf(p),
    version: versionOf(p.weeks),
    layout: p.layout,
    plan: p.weeks.map((days, w) => ({ week: w + 1, days: days.map((run, d) => ({ day: d + 1, run, version: versionOf(run) })) })),
  });

async function readPlan(deps: Pick<GivingDeps, "sql">, gymId: string, planId: string): Promise<repo.StoredRunPlan> {
  const plan = await repo.getPlan(deps.sql, gymId, planId);
  if (plan === null) throw notFound();
  return plan;
}

/** The gym's run plans, each with who it is given to and how many on the list get it now. */
export async function listGymRunPlans(deps: GivingDeps, staffId: string, gymId: string, limit: Limit): Promise<GymRunPlansResponse | null> {
  await requirePrivilege(deps, gymId, staffId, TICK);
  if (!(await limit())) return null;
  const plans = await repo.listPlans(deps.sql, gymId);
  const reach = await reachOfPlans(deps, "run", gymId);
  return gymRunPlansResponseSchema.parse({
    plans: plans.map((p) => ({ ...summaryOf(p), ...(reach.get(p.id) ?? { givenTo: { everyone: false, groups: [], members: 0 }, gets: 0 }) })),
  });
}

export async function getGymRunPlan(deps: Pick<GivingDeps, "sql">, staffId: string, gymId: string, planId: string, limit: Limit): Promise<GymRunPlanResponse | null> {
  await requirePrivilege(deps, gymId, staffId, TICK);
  if (!(await limit())) return null;
  return planReply(await readPlan(deps, gymId, planId));
}

/** A new plan from where it starts; its units from the gym's country. */
export async function createGymRunPlan(
  deps: Pick<GivingDeps, "sql">, staffId: string, gymId: string, input: CreateGymRunPlanRequest, limit: Limit,
): Promise<GymRunPlanResponse | null> {
  await requireWritablePrivilege(deps, gymId, staffId, TICK);
  if (!(await limit())) return null;
  const units = gymRunUnitsFor(await repo.gymCountry(deps.sql, gymId));
  const made = await repo.createPlan(deps.sql, gymId, staffId, { id: input.id, name: input.name, units, weeks: gymRunTemplate(input.start) }, GYM_RUN_PLANS_MOST);
  if (made === "elsewhere") throw notFound();
  if (made === "name_taken") throw new NutritionError(409, "name_taken", GYM_RUN_PLAN_WORDS.name_taken);
  if (made === "too_many") throw new NutritionError(409, "too_many", GYM_RUN_PLAN_WORDS.too_many);
  return planReply(await readPlan(deps, gymId, input.id));
}

/** A new name, other units, or both. */
export async function changeGymRunPlan(
  deps: Pick<GivingDeps, "sql">, staffId: string, gymId: string, planId: string, input: ChangeGymRunPlanRequest, limit: Limit,
): Promise<GymRunPlanResponse | null> {
  await requireWritablePrivilege(deps, gymId, staffId, TICK);
  if (!(await limit())) return null;
  const done = await repo.changePlan(deps.sql, gymId, planId, staffId, {
    ...(input.name === undefined ? {} : { name: input.name }),
    ...(input.units === undefined ? {} : { units: input.units }),
  });
  if (done === "name_taken") throw new NutritionError(409, "name_taken", GYM_RUN_PLAN_WORDS.name_taken);
  if (!done) throw notFound();
  return planReply(await readPlan(deps, gymId, planId));
}

export async function deleteGymRunPlan(deps: Pick<GivingDeps, "sql">, staffId: string, gymId: string, planId: string, limit: Limit): Promise<boolean> {
  await requireWritablePrivilege(deps, gymId, staffId, TICK);
  if (!(await limit())) return false;
  // Deleted already, it is gone either way: a second press is not a fault.
  await repo.deletePlan(deps.sql, gymId, planId);
  return true;
}

/** One change to the weeks, made once whatever times it is sent; not found where the plan is not the gym's. */
async function changeWeeks(
  deps: Pick<GivingDeps, "sql">, staffId: string, gymId: string, planId: string, changeId: string, change: (weeks: GymRunWeeks, layout: number) => GymRunWeeks,
): Promise<GymRunPlanResponse> {
  if (!(await repo.changePlanWeeks(deps.sql, gymId, planId, staffId, changeId, change))) throw notFound();
  return planReply(await readPlan(deps, gymId, planId));
}

/** One day as the coach sent it. Refused where the day changed since the screen showed it, or a week was
 *  added or taken out since (the weeks after a removed one move up, so the same number is another week), so
 *  one member of staff never lays a change over another's or into the wrong week. */
export async function putGymRunPlanDay(
  deps: Pick<GivingDeps, "sql">, staffId: string, gymId: string, planId: string, week: number, day: number, input: PutGymRunPlanDayRequest, limit: Limit,
): Promise<GymRunPlanResponse | null> {
  await requireWritablePrivilege(deps, gymId, staffId, TICK);
  if (!(await limit())) return null;
  return await changeWeeks(deps, staffId, gymId, planId, input.changeId, (weeks, layout) => {
    const days = weeks[week - 1];
    if (days === undefined || layout !== input.layout || versionOf(days[day - 1] ?? null) !== input.version) throw changed();
    return weeks.map((d, w) => (w === week - 1 ? d.map((old, at): GymRunDay => (at === day - 1 ? input.run : old)) : d));
  });
}

/** A week at the end: a copy of one, or undecided days. Refused where the plan changed since the screen
 *  showed it, or holds its most. */
export async function addGymRunPlanWeek(
  deps: Pick<GivingDeps, "sql">, staffId: string, gymId: string, planId: string, input: AddGymRunPlanWeekRequest, limit: Limit,
): Promise<GymRunPlanResponse | null> {
  await requireWritablePrivilege(deps, gymId, staffId, TICK);
  if (!(await limit())) return null;
  return await changeWeeks(deps, staffId, gymId, planId, input.changeId, (weeks) => {
    if (versionOf(weeks) !== input.version) throw changed();
    if (weeks.length >= GYM_RUN_PLAN_WEEKS_MOST) throw new NutritionError(409, "weeks_most", GYM_RUN_PLAN_WORDS.weeks_most);
    const copy = input.copyOf === null ? null : weeks[input.copyOf - 1];
    if (copy === undefined) throw changed();
    return [...weeks, copy === null ? [null, null, null, null, null, null, null] : [...copy]];
  });
}

/** A week taken out; the weeks after it move up. Refused where the plan changed since the screen showed it,
 *  or it is the plan's only week. */
export async function removeGymRunPlanWeek(
  deps: Pick<GivingDeps, "sql">, staffId: string, gymId: string, planId: string, week: number, input: RemoveGymRunPlanWeekRequest, limit: Limit,
): Promise<GymRunPlanResponse | null> {
  await requireWritablePrivilege(deps, gymId, staffId, TICK);
  if (!(await limit())) return null;
  return await changeWeeks(deps, staffId, gymId, planId, input.changeId, (weeks) => {
    if (versionOf(weeks) !== input.version || week > weeks.length) throw changed();
    if (weeks.length === 1) throw new NutritionError(409, "last_week", GYM_RUN_PLAN_WORDS.last_week);
    return weeks.filter((_, w) => w !== week - 1);
  });
}

// ── The member's side (ROADMAP Stage 5 37w) ─────────────────────────────────────────────────────

/** A live member of this gym: who may pick its run plan. */
export const isLiveMemberOf = (deps: GivingDeps, gymId: string, userId: string): Promise<boolean> => isLiveMember(deps.sql, gymId, userId);

/** Each gym the member is a live member of, with its run plan as they run it: the week of it today, from the
 *  Monday after it first reached them. `pick` chooses the plan shown from the gyms and when each gave its plan.
 *  A plan reaches the member when it is shown to them: only the shown gym's, and only when the app that asked
 *  can show it (`canShow`), is kept as reached; a plan kept for an earlier day goes on from there, and a different
 *  plan from the gym starts again. Any other gym's plan reads from today, keeping nothing, until it is shown. */
export async function memberGymRunPlans(
  deps: GivingDeps,
  userId: string,
  input: { today: string; runs: readonly RunDay[]; capM: number | null; canShow: boolean; pick: (gyms: readonly { gymId: string; givenAt: string | null }[]) => RunPick },
): Promise<{ gyms: MyGymRunPlan[]; shown: RunPick }> {
  const got = await gymRunPlansOf(deps, userId);
  const shown = input.pick(got.map((g) => ({ gymId: g.gym.gymId, givenAt: g.given?.givenAt.toISOString() ?? null })));
  const mark = input.canShow && shown.choice === "gym" ? shown.gymId : null;
  const starts = got.some((g) => g.given !== null) ? await repo.startsOf(deps.sql, userId) : new Map<string, { planId: string; reachedOn: string }>();
  const gyms = await Promise.all(
    got.map(async ({ gym, given }): Promise<MyGymRunPlan> => {
      let plan: MemberGymRunPlan | null = null;
      if (given !== null) {
        const kept = starts.get(gym.gymId);
        const reachedOn =
          kept !== undefined && kept.planId === given.plan.id
            ? kept.reachedOn
            : gym.gymId === mark
              ? await repo.markReached(deps.sql, userId, gym.gymId, given.plan.id, input.today)
              : input.today;
        const startsOn = gymPlanStartOf(reachedOn);
        plan = {
          id: given.plan.id,
          name: given.plan.name,
          writtenBy: given.plan.writtenBy,
          weeks: given.plan.weeks.length,
          startsOn,
          ...memberGymWeek({ weeks: given.plan.weeks, startsOn, today: input.today, runs: input.runs, capM: input.capM }),
        };
      }
      return { gymId: gym.gymId, name: gym.name, orgType: gym.orgType, contact: { phone: gym.contactPhone, email: gym.contactEmail }, plan };
    }),
  );
  return { gyms, shown };
}
