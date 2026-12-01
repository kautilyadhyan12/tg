// The run plans a gym gives its members: the console's routes (ROADMAP Stage 2 24c). Authenticate,
// Zod-parse, and the service asks the Plans tick before the rate limit and the handler. Who gets a plan
// is the meal plan's rule, asked for run plans.
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import {
  addGymRunPlanWeekRequestSchema, changeGymRunPlanRequestSchema, createGymRunPlanRequestSchema, giveGymMealPlanRequestSchema, gymMealPlanEntryParamsSchema, gymRunPlanDayParamsSchema,
  gymRunPlanParamsSchema, gymRunPlanWeekParamsSchema, putGymRunPlanDayRequestSchema, removeGymRunPlanWeekRequestSchema, stopGymMealPlanRequestSchema,
} from "@app/shared";
import { createDualRateLimit } from "../auth/rateLimit.js";
import { parseOr400, requireUserId } from "../orgs/posts/routes.js";
import { gymInPath, orgParamsSchema } from "../orgs/schemas.js";
import * as giving from "./gymMealPlanGivingService.js";
import * as service from "./gymRunPlanService.js";
import type { NutritionDeps } from "./service.js";

export function registerGymRunPlanRoutes(app: FastifyInstance, deps: NutritionDeps): void {
  const limiter = (name: string, max: number, ipMax: number) =>
    createDualRateLimit({
      name,
      max,
      ipMax,
      windowMs: 60 * 60 * 1000,
      identifier: (req) => req.authUser?.id ?? null,
      // Each gym has its own count at an address, asked after who is asking.
      ipScope: gymInPath,
      redis: deps.redis,
    });
  // Several staff of one gym share its wi-fi, hence each explicit `ipMax`. A plan is written a day at a time.
  const readLimit = limiter("gym_run_plans_read", 1200, 6000);
  const writeLimit = limiter("gym_run_plans_write", 600, 3000);
  const gate =
    (limit: (req: FastifyRequest, reply: FastifyReply) => Promise<void>) =>
    (req: FastifyRequest, reply: FastifyReply) =>
    async (): Promise<boolean> => {
      await limit(req, reply);
      return !reply.sent;
    };

  app.get("/v1/orgs/:gymId/run-plans", { preHandler: app.authenticate }, async (req, reply) => {
    const p = parseOr400(orgParamsSchema, req.params, req, reply);
    if (p === null) return;
    const plans = await service.listGymRunPlans(deps, requireUserId(req), p.gymId, gate(readLimit)(req, reply));
    if (plans === null) return;
    return reply.status(200).send(plans);
  });

  app.post("/v1/orgs/:gymId/run-plans", { preHandler: app.authenticate }, async (req, reply) => {
    const p = parseOr400(orgParamsSchema, req.params, req, reply);
    if (p === null) return;
    const body = parseOr400(createGymRunPlanRequestSchema, req.body, req, reply);
    if (body === null) return;
    const plan = await service.createGymRunPlan(deps, requireUserId(req), p.gymId, body, gate(writeLimit)(req, reply));
    if (plan === null) return;
    return reply.status(200).send(plan);
  });

  app.get("/v1/orgs/:gymId/run-plans/groups", { preHandler: app.authenticate }, async (req, reply) => {
    const p = parseOr400(orgParamsSchema, req.params, req, reply);
    if (p === null) return;
    const groups = await giving.groupChoices(deps, requireUserId(req), p.gymId, gate(readLimit)(req, reply));
    if (groups === null) return;
    return reply.status(200).send(groups);
  });

  app.get("/v1/orgs/:gymId/run-plans/:planId", { preHandler: app.authenticate }, async (req, reply) => {
    const p = parseOr400(gymRunPlanParamsSchema, req.params, req, reply);
    if (p === null) return;
    const plan = await service.getGymRunPlan(deps, requireUserId(req), p.gymId, p.planId, gate(readLimit)(req, reply));
    if (plan === null) return;
    return reply.status(200).send(plan);
  });

  app.patch("/v1/orgs/:gymId/run-plans/:planId", { preHandler: app.authenticate }, async (req, reply) => {
    const p = parseOr400(gymRunPlanParamsSchema, req.params, req, reply);
    if (p === null) return;
    const body = parseOr400(changeGymRunPlanRequestSchema, req.body, req, reply);
    if (body === null) return;
    const plan = await service.changeGymRunPlan(deps, requireUserId(req), p.gymId, p.planId, body, gate(writeLimit)(req, reply));
    if (plan === null) return;
    return reply.status(200).send(plan);
  });

  app.delete("/v1/orgs/:gymId/run-plans/:planId", { preHandler: app.authenticate }, async (req, reply) => {
    const p = parseOr400(gymRunPlanParamsSchema, req.params, req, reply);
    if (p === null) return;
    if (!(await service.deleteGymRunPlan(deps, requireUserId(req), p.gymId, p.planId, gate(writeLimit)(req, reply)))) return;
    return reply.status(204).send();
  });

  app.put("/v1/orgs/:gymId/run-plans/:planId/weeks/:week/days/:day", { preHandler: app.authenticate }, async (req, reply) => {
    const p = parseOr400(gymRunPlanDayParamsSchema, req.params, req, reply);
    if (p === null) return;
    const body = parseOr400(putGymRunPlanDayRequestSchema, req.body, req, reply);
    if (body === null) return;
    const plan = await service.putGymRunPlanDay(deps, requireUserId(req), p.gymId, p.planId, p.week, p.day, body, gate(writeLimit)(req, reply));
    if (plan === null) return;
    return reply.status(200).send(plan);
  });

  app.post("/v1/orgs/:gymId/run-plans/:planId/weeks", { preHandler: app.authenticate }, async (req, reply) => {
    const p = parseOr400(gymRunPlanParamsSchema, req.params, req, reply);
    if (p === null) return;
    const body = parseOr400(addGymRunPlanWeekRequestSchema, req.body, req, reply);
    if (body === null) return;
    const plan = await service.addGymRunPlanWeek(deps, requireUserId(req), p.gymId, p.planId, body, gate(writeLimit)(req, reply));
    if (plan === null) return;
    return reply.status(200).send(plan);
  });

  app.post("/v1/orgs/:gymId/run-plans/:planId/weeks/:week/remove", { preHandler: app.authenticate }, async (req, reply) => {
    const p = parseOr400(gymRunPlanWeekParamsSchema, req.params, req, reply);
    if (p === null) return;
    const body = parseOr400(removeGymRunPlanWeekRequestSchema, req.body, req, reply);
    if (body === null) return;
    const plan = await service.removeGymRunPlanWeek(deps, requireUserId(req), p.gymId, p.planId, p.week, body, gate(writeLimit)(req, reply));
    if (plan === null) return;
    return reply.status(200).send(plan);
  });

  // ── Who gets a run plan ──

  app.get("/v1/orgs/:gymId/run-plans/:planId/given", { preHandler: app.authenticate }, async (req, reply) => {
    const p = parseOr400(gymRunPlanParamsSchema, req.params, req, reply);
    if (p === null) return;
    const given = await giving.givenOf(deps, "run", requireUserId(req), p.gymId, p.planId, gate(readLimit)(req, reply));
    if (given === null) return;
    return reply.status(200).send({ given });
  });

  app.post("/v1/orgs/:gymId/run-plans/:planId/give-preview", { preHandler: app.authenticate }, async (req, reply) => {
    const p = parseOr400(gymRunPlanParamsSchema, req.params, req, reply);
    if (p === null) return;
    const body = parseOr400(giveGymMealPlanRequestSchema, req.body, req, reply);
    if (body === null) return;
    const preview = await giving.previewGiveToGroup(deps, "run", requireUserId(req), p.gymId, p.planId, body.to, gate(readLimit)(req, reply));
    if (preview === null) return;
    return reply.status(200).send({ preview });
  });

  app.post("/v1/orgs/:gymId/run-plans/:planId/give", { preHandler: app.authenticate }, async (req, reply) => {
    const p = parseOr400(gymRunPlanParamsSchema, req.params, req, reply);
    if (p === null) return;
    const body = parseOr400(giveGymMealPlanRequestSchema, req.body, req, reply);
    if (body === null) return;
    const given = await giving.giveToGroup(deps, "run", requireUserId(req), p.gymId, p.planId, body.to, gate(writeLimit)(req, reply));
    if (given === null) return;
    return reply.status(200).send({ given });
  });

  app.post("/v1/orgs/:gymId/run-plans/:planId/stop", { preHandler: app.authenticate }, async (req, reply) => {
    const p = parseOr400(gymRunPlanParamsSchema, req.params, req, reply);
    if (p === null) return;
    const body = parseOr400(stopGymMealPlanRequestSchema, req.body, req, reply);
    if (body === null) return;
    const given = await giving.stopGiving(deps, "run", requireUserId(req), p.gymId, p.planId, body.audienceIds, gate(writeLimit)(req, reply));
    if (given === null) return;
    return reply.status(200).send({ given });
  });

  app.get("/v1/orgs/:gymId/member-list/entries/:entryId/run-plan", { preHandler: app.authenticate }, async (req, reply) => {
    const p = parseOr400(gymMealPlanEntryParamsSchema, req.params, req, reply);
    if (p === null) return;
    const answer = await giving.planForRecord(deps, "run", requireUserId(req), p.gymId, p.entryId, gate(readLimit)(req, reply));
    if (answer === null) return;
    return reply.status(200).send(answer);
  });
}
