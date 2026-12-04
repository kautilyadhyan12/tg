// KWAZO's Business Terms and Data Processing Agreement accepted for a business (ROADMAP Stage 4 item 15c):
// authenticate, rate-limit, Zod-parse, hand to the service, which owns the authorisation (owners only).
//
//   GET  /v1/orgs/:gymId/business-terms   the current versions and what this business accepted
//   POST /v1/orgs/:gymId/business-terms   an owner accepts today's versions for the business
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { Sql } from "postgres";
import type { z } from "zod";
import { acceptBusinessTermsRequestSchema } from "@app/shared";
import type { RedisLike } from "../../../redis.js";
import { createDualRateLimit } from "../../auth/rateLimit.js";
import { orgParamsSchema } from "../schemas.js";
import * as service from "./service.js";

function parseOr400<S extends z.ZodType>(
  schema: S,
  value: unknown,
  req: FastifyRequest,
  reply: FastifyReply,
): z.output<S> | null {
  const parsed: z.ZodSafeParseResult<z.output<S>> = schema.safeParse(value);
  if (!parsed.success) {
    // Issue paths and codes only, never the offending value.
    void reply.status(400).send({
      error: "validation_error",
      message: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.code}`).join("; "),
      requestId: req.id,
    });
    return null;
  }
  return parsed.data;
}

function requireUserId(req: FastifyRequest): string {
  const userId = req.authUser?.id;
  if (userId === undefined) throw new Error("authenticate preHandler did not run");
  return userId;
}

export function registerBusinessTermsRoutes(app: FastifyInstance, deps: { sql: Sql; redis: RedisLike }): void {
  const termsDeps: service.BusinessTermsDeps = { sql: deps.sql };

  // Read each time an owner opens Overview or Settings; a whole staff can share one address.
  const readLimit = createDualRateLimit({
    name: "orgs_business_terms_read",
    max: 300,
    ipMax: 3000,
    windowMs: 60 * 60 * 1000,
    identifier: (req) => req.authUser?.id ?? null,
    redis: deps.redis,
  });
  // Accepted once for each new version; thirty an hour is far past anybody honest.
  const acceptLimit = createDualRateLimit({
    name: "orgs_business_terms_accept",
    max: 30,
    ipMax: 300,
    windowMs: 60 * 60 * 1000,
    identifier: (req) => req.authUser?.id ?? null,
    redis: deps.redis,
  });

  app.get("/v1/orgs/:gymId/business-terms", { preHandler: [app.authenticate, readLimit] }, async (req, reply) => {
    const params = parseOr400(orgParamsSchema, req.params, req, reply);
    if (params === null) return;
    return reply.status(200).send(await service.getBusinessTerms(termsDeps, requireUserId(req), params.gymId));
  });

  app.post("/v1/orgs/:gymId/business-terms", { preHandler: [app.authenticate, acceptLimit] }, async (req, reply) => {
    const params = parseOr400(orgParamsSchema, req.params, req, reply);
    if (params === null) return;
    const body = parseOr400(acceptBusinessTermsRequestSchema, req.body, req, reply);
    if (body === null) return;
    return reply.status(200).send(await service.acceptBusinessTerms(termsDeps, requireUserId(req), params.gymId, body.agreed));
  });
}
