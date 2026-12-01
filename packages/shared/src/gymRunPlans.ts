// A run plan a gym gives its members (spec Part 6 §16.6; ROADMAP Stage 2 24c). Staff with the
// Fitness plans tick write it once: a week, Monday first, of a run or a rest day each day, the
// runs a person picks for their own week on the phone (`ownWeekSchema`: an easy, long, tempo or
// interval run by its distance, or a Couch to 5K walk and run), so the phone guides a gym's run as
// it guides the person's own. It is never resized for anybody. Who gets it: the shapes of
// `gymMealPlanGiving.ts`, one rule for every kind of plan.
import { z } from "zod";
import { dayVersionSchema } from "./nutrition.js";
import { ownWeekSchema } from "./runPlan.js";

/** The longest name a run plan takes. */
export const GYM_RUN_PLAN_NAME_MAX = 60;
/** The most run plans one gym keeps. */
export const GYM_RUN_PLANS_MOST = 100;

const planIdSchema = z.uuid().toLowerCase();
const changeIdSchema = z.uuid().toLowerCase();
export const gymRunPlanNameSchema = z.string().trim().min(1).max(GYM_RUN_PLAN_NAME_MAX);
/** A day of a run plan: a run, or null for a rest day. */
export const gymRunPlanRunSchema = ownWeekSchema.element;

export const gymRunPlanParamsSchema = z.object({ gymId: z.uuid(), planId: planIdSchema }).strict();
export const gymRunPlanDayParamsSchema = z.object({ gymId: z.uuid(), planId: planIdSchema, day: z.coerce.number().int().min(1).max(7) }).strict();

/** A new plan, every day a rest day, under its name. `id` is the browser's own: sent twice, it is one plan. */
export const createGymRunPlanRequestSchema = z.object({ id: planIdSchema, name: gymRunPlanNameSchema }).strict();
export type CreateGymRunPlanRequest = z.infer<typeof createGymRunPlanRequestSchema>;

export const renameGymRunPlanRequestSchema = z.object({ name: gymRunPlanNameSchema }).strict();
export type RenameGymRunPlanRequest = z.infer<typeof renameGymRunPlanRequestSchema>;

/** One day as the writer wants it. */
export const putGymRunPlanDayRequestSchema = z.object({
  changeId: changeIdSchema,
  /** The day's `version` as the screen showed it: a day changed since is refused (`plan_changed`). */
  version: dayVersionSchema.optional(),
  run: gymRunPlanRunSchema,
}).strict();
export type PutGymRunPlanDayRequest = z.infer<typeof putGymRunPlanDayRequestSchema>;

export const gymRunPlanDaySchema = z.object({
  day: z.number().int().min(1).max(7),
  run: gymRunPlanRunSchema,
  version: dayVersionSchema,
}).strict();
export type GymRunPlanDay = z.infer<typeof gymRunPlanDaySchema>;

/** Who wrote a plan or changed it last: their name, or null for an account no longer there. */
const byNameSchema = z.string().min(1).nullable();

export const gymRunPlanSummarySchema = z.object({
  id: z.uuid(),
  name: z.string().min(1),
  writtenBy: byNameSchema,
  changedBy: byNameSchema,
  createdAt: z.iso.datetime({ offset: true }),
  /** The same as `createdAt` until the plan is first changed. */
  updatedAt: z.iso.datetime({ offset: true }),
  /** How many runs the week holds. */
  runs: z.number().int().nonnegative(),
  /** The week's distance, its walk-and-run days left out (they are run by the clock). */
  weekM: z.number().int().nonnegative(),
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
  days: z.array(gymRunPlanDaySchema).length(7),
}).strict();
export type GymRunPlanResponse = z.infer<typeof gymRunPlanResponseSchema>;

/** The server's sentences for this page, said where the press was made. */
export const GYM_RUN_PLAN_WORDS = {
  not_found: "This run plan was deleted.",
  plan_changed: "This day was changed by someone else. Open it again to make this change.",
  too_many: `You have ${String(GYM_RUN_PLANS_MOST)} run plans, the most you can keep. Delete one to add another.`,
  name_taken: "Another run plan has this name. Give this one another name.",
} as const;
