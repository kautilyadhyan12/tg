// The photos the check refused whose person asked the staff (ROADMAP Stage 5 item 44e), for staff holding `posts.manage`:
//   GET  /v1/orgs/:gymId/photo-checks                              the ones waiting
//   POST /v1/orgs/:gymId/photo-checks/posts/:postId/allow          a member's post
//   POST /v1/orgs/:gymId/photo-checks/pictures/:pictureId/allow    a person's own photo, at this business
// Who is asking is settled before the limit.
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { Sql } from "postgres";
import { gymPostParamsSchema, personPictureParamsSchema } from "@app/shared";
import type { RedisLike } from "../../../redis.js";
import { createDualRateLimit } from "../../auth/rateLimit.js";
import { parseOr400, requireUserId } from "../posts/routes.js";
import { gymInPath, orgParamsSchema } from "../schemas.js";
import * as service from "./service.js";

export function registerPhotoCheckRoutes(app: FastifyInstance, deps: { sql: Sql; redis: RedisLike; now: () => Date }): void {
  const limiter = (name: string, max: number, ipMax: number) =>
    createDualRateLimit({ name, max, ipMax, windowMs: 60 * 60 * 1000, identifier: (req) => req.authUser?.id ?? null, redis: deps.redis, ipScope: gymInPath });
  const readLimit = limiter("orgs_photo_checks_read", 1200, 6000);
  const writeLimit = limiter("orgs_photo_checks_write", 300, 1500);
  const gate = (limit: (req: FastifyRequest, reply: FastifyReply) => Promise<void>, req: FastifyRequest, reply: FastifyReply) => async (): Promise<boolean> => {
    await limit(req, reply);
    return !reply.sent;
  };

  app.get("/v1/orgs/:gymId/photo-checks", { preHandler: app.authenticate }, async (req, reply) => {
    const params = parseOr400(orgParamsSchema, req.params, req, reply);
    if (params === null) return;
    const asked = await service.getAsked(deps, requireUserId(req), params.gymId, gate(readLimit, req, reply));
    if (asked === null) return;
    return reply.status(200).send(asked);
  });

  app.post("/v1/orgs/:gymId/photo-checks/posts/:postId/allow", { preHandler: app.authenticate }, async (req, reply) => {
    const params = parseOr400(gymPostParamsSchema, req.params, req, reply);
    if (params === null) return;
    const done = await service.allowPost(deps, requireUserId(req), params.gymId, params.postId, gate(writeLimit, req, reply));
    if (done === null) return;
    return reply.status(200).send({ allowed: true });
  });

  app.post("/v1/orgs/:gymId/photo-checks/pictures/:pictureId/allow", { preHandler: app.authenticate }, async (req, reply) => {
    const params = parseOr400(personPictureParamsSchema, req.params, req, reply);
    if (params === null) return;
    const done = await service.allowPicture(deps, requireUserId(req), params.gymId, params.pictureId, gate(writeLimit, req, reply));
    if (done === null) return;
    return reply.status(200).send({ allowed: true });
  });
}
