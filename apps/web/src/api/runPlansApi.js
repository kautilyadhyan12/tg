import {
  gymMealPlanForEntryResponseSchema, gymMealPlanGivePreviewResponseSchema, gymMealPlanGivenResponseSchema, gymMealPlanGivenToSelectedResponseSchema,
  gymMealPlanGroupsResponseSchema, gymRunPlanResponseSchema, gymRunPlansResponseSchema,
} from '@app/shared';
import authApi from './authApi';

// THE RUN PLANS A GYM GIVES ITS MEMBERS (spec Part 6 §16.6; ROADMAP Stage 2 24c), for staff holding
// `plans.manage`. The same calls, by the same names, as `mealPlansService` for who gets a plan, so the
// giving boxes serve both kinds. Every answer is read through its contract, so a body this screen cannot
// read is an error, never an empty plan. The server refuses anyone else whatever a screen shows.
function contractError(what) {
  const err = new Error(`response for ${what} did not match its contract`);
  err.isContractError = true;
  return err;
}

async function readThrough(schema, what, request) {
  const res = await request;
  const parsed = schema.safeParse(res.data);
  if (!parsed.success) throw contractError(what);
  return parsed.data;
}

const gymPath = (gymId) => `/v1/orgs/${encodeURIComponent(gymId)}`;
const plansPath = (gymId) => `${gymPath(gymId)}/run-plans`;
const planPath = (gymId, planId) => `${plansPath(gymId)}/${encodeURIComponent(planId)}`;

export const runPlansService = {
  list: (gymId) => readThrough(gymRunPlansResponseSchema, 'the run plans', authApi.get(plansPath(gymId))),
  get: (gymId, planId) => readThrough(gymRunPlanResponseSchema, 'the run plan', authApi.get(planPath(gymId, planId))),
  /** A new plan from where it starts (`start`). `id` is made here: pressed again after a lost reply, it is one plan. */
  create: (gymId, id, name, start) => readThrough(gymRunPlanResponseSchema, 'the run plan', authApi.post(plansPath(gymId), { id, name, start })),
  /** `{ name }`, `{ units }` or both. */
  change: (gymId, planId, change) => readThrough(gymRunPlanResponseSchema, 'the run plan', authApi.patch(planPath(gymId, planId), change)),
  remove: (gymId, planId) => authApi.delete(planPath(gymId, planId)).then(() => undefined),
  /** One day of one week: `{ changeId, version, run }`. `version` is the day as the screen showed it. */
  putDay: (gymId, planId, week, day, body) =>
    readThrough(gymRunPlanResponseSchema, 'the run plan', authApi.put(`${planPath(gymId, planId)}/weeks/${encodeURIComponent(String(week))}/days/${encodeURIComponent(String(day))}`, body)),
  /** A week at the end: `{ changeId, version, copyOf }`, `copyOf` a week's number or null for a blank one. */
  addWeek: (gymId, planId, body) => readThrough(gymRunPlanResponseSchema, 'the run plan', authApi.post(`${planPath(gymId, planId)}/weeks`, body)),
  removeWeek: (gymId, planId, week, body) =>
    readThrough(gymRunPlanResponseSchema, 'the run plan', authApi.post(`${planPath(gymId, planId)}/weeks/${encodeURIComponent(String(week))}/remove`, body)),
  // Who gets a plan.
  groups: (gymId) => readThrough(gymMealPlanGroupsResponseSchema, 'the memberships and tags', authApi.get(`${plansPath(gymId)}/groups`)),
  given: (gymId, planId) => readThrough(gymMealPlanGivenResponseSchema, 'who gets this plan', authApi.get(`${planPath(gymId, planId)}/given`)).then((d) => d.given),
  givePreview: (gymId, planId, to) =>
    readThrough(gymMealPlanGivePreviewResponseSchema, 'who would get it', authApi.post(`${planPath(gymId, planId)}/give-preview`, { to })).then((d) => d.preview),
  give: (gymId, planId, to) => readThrough(gymMealPlanGivenResponseSchema, 'who gets this plan', authApi.post(`${planPath(gymId, planId)}/give`, { to })).then((d) => d.given),
  stop: (gymId, planId, audienceIds) =>
    readThrough(gymMealPlanGivenResponseSchema, 'who gets this plan', authApi.post(`${planPath(gymId, planId)}/stop`, { audienceIds })).then((d) => d.given),
  /** A person's page: the run plan this record gets. */
  forRecord: (gymId, entryId) =>
    readThrough(gymMealPlanForEntryResponseSchema, 'their run plan', authApi.get(`${gymPath(gymId)}/member-list/entries/${encodeURIComponent(entryId)}/run-plan`)),
  /** The people selected on Members. A "Select all" that moved is refused as every selected press is. */
  previewSelected: (gymId, planId, selection) =>
    readThrough(gymMealPlanGivePreviewResponseSchema, 'who would get it', authApi.post(`${gymPath(gymId)}/member-list/selected/run-plan-preview`, { planId, selection })).then((d) => d.preview),
  giveSelected: (gymId, planId, selection) =>
    readThrough(gymMealPlanGivenToSelectedResponseSchema, 'the run plan given', authApi.post(`${gymPath(gymId)}/member-list/selected/run-plan`, { planId, selection })).then((d) => d.given),
};
