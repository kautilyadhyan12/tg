// The run plans a gym gives its members (spec Part 6 §16.6; ROADMAP Stage 2 24c). Staff with the
// Fitness plans tick write a week of runs, a day at a time, from the runs a person picks for their own
// week on the phone. A plan is never resized for anybody; who gets it is
// `gymMealPlanGivingService.ts`, one rule for every kind of plan.
import { createHash } from "node:crypto";
import {
  GYM_RUN_PLANS_MOST, GYM_RUN_PLAN_WORDS, gymRunPlanResponseSchema, gymRunPlansResponseSchema, ownWeekM,
  type CreateGymRunPlanRequest, type GymRunPlanResponse, type GymRunPlansResponse, type GymRunPlanSummary, type OwnRun,
  type PutGymRunPlanDayRequest, type RenameGymRunPlanRequest,
} from "@app/shared";
import { requirePrivilege, requireWritablePrivilege } from "../orgs/service.js";
import { reachOfPlans, type GivingDeps } from "./gymMealPlanGivingService.js";
import * as repo from "./gymRunPlanRepo.js";
import { NutritionError } from "./service.js";

const TICK = "plans.manage";
type Limit = () => Promise<boolean>;

const notFound = (): NutritionError => new NutritionError(404, "plan_not_found", GYM_RUN_PLAN_WORDS.not_found);

/** A day's version: its run, its keys in one order, so the same day always reads the same. */
const dayVersion = (run: OwnRun | null): string => {
  const steady = run === null ? "null" : run.kind === "walk_run" ? `walk_run:${String(run.index)}` : `${run.kind}:${String(run.m)}`;
  return createHash("sha256").update(steady).digest("hex").slice(0, 16);
};

const summaryOf = (p: repo.StoredRunPlan): GymRunPlanSummary => ({
  id: p.id,
  name: p.name,
  writtenBy: p.writtenBy,
  changedBy: p.changedBy,
  createdAt: p.createdAt.toISOString(),
  updatedAt: p.updatedAt.toISOString(),
  runs: p.days.filter((d) => d !== null).length,
  weekM: ownWeekM(p.days),
});

const planReply = (p: repo.StoredRunPlan): GymRunPlanResponse =>
  gymRunPlanResponseSchema.parse({ ...summaryOf(p), days: p.days.map((run, at) => ({ day: at + 1, run, version: dayVersion(run) })) });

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

export async function createGymRunPlan(
  deps: Pick<GivingDeps, "sql">, staffId: string, gymId: string, input: CreateGymRunPlanRequest, limit: Limit,
): Promise<GymRunPlanResponse | null> {
  await requireWritablePrivilege(deps, gymId, staffId, TICK);
  if (!(await limit())) return null;
  const made = await repo.createPlan(deps.sql, gymId, staffId, input.id, input.name, GYM_RUN_PLANS_MOST);
  if (made === "elsewhere") throw notFound();
  if (made === "name_taken") throw new NutritionError(409, "name_taken", GYM_RUN_PLAN_WORDS.name_taken);
  if (made === "too_many") throw new NutritionError(409, "too_many", GYM_RUN_PLAN_WORDS.too_many);
  return planReply(await readPlan(deps, gymId, input.id));
}

export async function renameGymRunPlan(
  deps: Pick<GivingDeps, "sql">, staffId: string, gymId: string, planId: string, input: RenameGymRunPlanRequest, limit: Limit,
): Promise<GymRunPlanResponse | null> {
  await requireWritablePrivilege(deps, gymId, staffId, TICK);
  if (!(await limit())) return null;
  const done = await repo.renamePlan(deps.sql, gymId, planId, staffId, input.name);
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

/** One day as the writer sent it: a run, or a rest day. Refused where the day changed since the screen
 *  showed it, so one member of staff never lays a change over another's. */
export async function putGymRunPlanDay(
  deps: Pick<GivingDeps, "sql">, staffId: string, gymId: string, planId: string, day: number, input: PutGymRunPlanDayRequest, limit: Limit,
): Promise<GymRunPlanResponse | null> {
  await requireWritablePrivilege(deps, gymId, staffId, TICK);
  if (!(await limit())) return null;
  const found = await repo.changePlanDays(deps.sql, gymId, planId, staffId, input.changeId, (current) => {
    if (input.version !== undefined && dayVersion(current[day - 1] ?? null) !== input.version) {
      throw new NutritionError(409, "plan_changed", GYM_RUN_PLAN_WORDS.plan_changed);
    }
    return current.map((old, at) => (at === day - 1 ? input.run : old));
  });
  if (!found) throw notFound();
  return planReply(await readPlan(deps, gymId, planId));
}
