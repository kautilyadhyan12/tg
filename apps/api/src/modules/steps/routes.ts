// The phone sends the person's steps each day, as Google Health Connect totalled them (ROADMAP Stage 5 item 40b). Order
// (CLAUDE.md §4): signed in, then the rate limit, then the handler. A person writes only their own days: the body names
// no person.
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { Sql } from "postgres";
import { stepDaysRequestSchema, type StepDaysResponse } from "@app/shared";
import type { RedisLike } from "../../redis.js";
import { knownZones } from "../appMinutes/repo.js";
import { createDualRateLimit } from "../auth/rateLimit.js";
import { parseOr400 } from "../orgs/posts/routes.js";
import { saveStepDays } from "./repo.js";

export interface StepsDeps {
  sql: Sql;
  redis: RedisLike;
  now?: () => Date;
}

const authedUserId = (req: FastifyRequest): string => {
  const id = req.authUser?.id;
  if (id === undefined) throw new Error("app.authenticate did not run");
  return id;
};

export function registerStepsRoutes(app: FastifyInstance, deps: StepsDeps): void {
  // A phone sends at most every few minutes, and only the days that changed; never this often. By the person only: a
  // gym's members share one address.
  const limit = createDualRateLimit({
    name: "step_days",
    max: 30,
    ipMax: null,
    windowMs: 60 * 1000,
    identifier: (req) => req.authUser?.id ?? null,
    redis: deps.redis,
  });
  app.put("/v1/me/step-days", { preHandler: [app.authenticate, limit], bodyLimit: 16 * 1024 }, async (req, reply) => {
    const body = parseOr400(stepDaysRequestSchema, req.body, req, reply);
    if (body === null) return;
    const zones = await knownZones(deps.sql);
    const kept = zones.has(body.zone) ? await saveStepDays(deps.sql, authedUserId(req), body, (deps.now ?? (() => new Date()))()) : 0;
    const answer: StepDaysResponse = { kept, ignored: body.days.length - kept };
    return reply.status(200).send(answer);
  });
}
