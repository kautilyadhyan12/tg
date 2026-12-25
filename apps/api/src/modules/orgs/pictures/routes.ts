// People's own pictures (ROADMAP Stage 5 item 44d):
//   GET · PUT · DELETE /v1/users/me/picture                the person's own; none under 18
//   GET  /v1/users/me/picture/:pictureId                   its file, for them
//   POST /v1/orgs/:gymId/pictures                          which of these people have one this member may be shown
//   GET  /v1/orgs/:gymId/pictures/:pictureId               a file: a member who may be shown it, or staff; else 404
//   POST /v1/orgs/:gymId/pictures/:pictureId/report        a member
//   GET  /v1/orgs/:gymId/pictures/reported · /staff/people/:userId, POST …/keep, DELETE …/:pictureId   staff, `posts.manage`
// Every route asks who is reading or writing before its limit, and before a picture's body is read.
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { Sql } from "postgres";
import {
  PERSON_PICTURE_MAX_BYTES,
  addPersonPictureRequestSchema,
  gymPosterParamsSchema,
  keepPersonPictureRequestSchema,
  myPictureParamsSchema,
  personPictureParamsSchema,
  personPicturesRequestSchema,
  reportPersonPictureRequestSchema,
} from "@app/shared";
import type { RedisLike } from "../../../redis.js";
import { createDualRateLimit } from "../../auth/rateLimit.js";
import type { PhotoStore } from "../gymPage/photoStore.js";
import { sendPhoto } from "../gymPage/routes.js";
import type { PhotoCheck } from "../photoCheck/check.js";
import { parseOr400, requireUserId } from "../posts/routes.js";
import { gymInPath, orgParamsSchema } from "../schemas.js";
import * as service from "./service.js";

/** One picture as base64, with JSON's own punctuation. */
const PICTURE_BODY_LIMIT = Math.ceil(PERSON_PICTURE_MAX_BYTES / 3) * 4 + 4 * 1024;
const HOUR_MS = 60 * 60 * 1000;

export function registerPictureRoutes(app: FastifyInstance, deps: { sql: Sql; redis: RedisLike; photos: PhotoStore; photoCheck: PhotoCheck; now: () => Date }): void {
  const pictureDeps: service.PicturesDeps = { sql: deps.sql, now: deps.now, photos: deps.photos, photoCheck: deps.photoCheck, redis: deps.redis, log: app.log };
  // A whole business's members share one address on its wi-fi, hence each `ipMax`.
  const limiter = (name: string, max: number, ipMax: number | null, ipScope?: typeof gymInPath) =>
    createDualRateLimit({ name, max, ipMax, windowMs: HOUR_MS, identifier: (req) => req.authUser?.id ?? null, redis: deps.redis, ...(ipScope === undefined ? {} : { ipScope }) });
  const mineRead = limiter("picture_mine_read", 600, 12_000);
  const mineWrite = limiter("picture_mine_write", 20, 3000);
  // Of its own, and not counted by address: nobody's tries at adding a photo, nor anybody else's, keep one of theirs up.
  const mineRemove = limiter("picture_mine_remove", 60, null);
  const askLimit = limiter("orgs_pictures_ask", 1200, 24_000, gymInPath);
  // A board is up to a hundred people, each picture asked for once by a phone that then keeps it.
  const fileLimit = limiter("orgs_pictures_file", 6000, 60_000, gymInPath);
  const reportLimit = limiter("orgs_pictures_report", 60, 3000, gymInPath);
  const staffRead = limiter("orgs_pictures_staff_read", 1200, 6000, gymInPath);
  const staffWrite = limiter("orgs_pictures_staff_write", 300, 1500, gymInPath);

  const gate = (limit: (req: FastifyRequest, reply: FastifyReply) => Promise<void>, req: FastifyRequest, reply: FastifyReply) => async (): Promise<boolean> => {
    await limit(req, reply);
    return !reply.sent;
  };

  // ── THE PERSON'S OWN ──

  app.get("/v1/users/me/picture", { preHandler: [app.authenticate, mineRead] }, async (req, reply) => reply.status(200).send(await service.getMine(pictureDeps, requireUserId(req))));

  const mayAdd = async (req: FastifyRequest): Promise<void> => {
    await service.requireMayAdd(pictureDeps, requireUserId(req));
  };
  app.put("/v1/users/me/picture", { bodyLimit: PICTURE_BODY_LIMIT, onRequest: [app.authenticate, mayAdd, mineWrite] }, async (req, reply) => {
    const body = parseOr400(addPersonPictureRequestSchema, req.body, req, reply);
    if (body === null) return;
    return reply.status(200).send(await service.putMine(pictureDeps, requireUserId(req), body));
  });

  app.delete("/v1/users/me/picture", { preHandler: [app.authenticate, mineRemove] }, async (req, reply) => reply.status(200).send(await service.removeMine(pictureDeps, requireUserId(req))));

  app.get("/v1/users/me/picture/:pictureId", { preHandler: [app.authenticate, mineRead] }, async (req, reply) => {
    const params = parseOr400(myPictureParamsSchema, req.params, req, reply);
    if (params === null) return;
    return sendPhoto(reply, await service.getMyFile(pictureDeps, requireUserId(req), params.pictureId), "private, no-store");
  });

  // ── AT A BUSINESS ──

  app.post("/v1/orgs/:gymId/pictures", { preHandler: app.authenticate }, async (req, reply) => {
    const params = parseOr400(orgParamsSchema, req.params, req, reply);
    if (params === null) return;
    const body = parseOr400(personPicturesRequestSchema, req.body, req, reply);
    if (body === null) return;
    const found = await service.getPictures(pictureDeps, requireUserId(req), params.gymId, body.people, gate(askLimit, req, reply));
    if (found === null) return;
    return reply.status(200).send(found);
  });

  app.get("/v1/orgs/:gymId/pictures/reported", { preHandler: app.authenticate }, async (req, reply) => {
    const params = parseOr400(orgParamsSchema, req.params, req, reply);
    if (params === null) return;
    const reported = await service.getReported(pictureDeps, requireUserId(req), params.gymId, gate(staffRead, req, reply));
    if (reported === null) return;
    return reply.status(200).send(reported);
  });

  app.get("/v1/orgs/:gymId/pictures/staff/people/:userId", { preHandler: app.authenticate }, async (req, reply) => {
    const params = parseOr400(gymPosterParamsSchema, req.params, req, reply);
    if (params === null) return;
    const found = await service.getStaffPicture(pictureDeps, requireUserId(req), params.gymId, params.userId, gate(staffRead, req, reply));
    if (found === null) return;
    return reply.status(200).send(found);
  });

  // A browser may keep it but asks each time it shows it: "the one you have" while the reader may be shown it, and the
  // 404 from the moment they may not.
  app.get("/v1/orgs/:gymId/pictures/:pictureId", { preHandler: app.authenticate }, async (req, reply) => {
    const params = parseOr400(personPictureParamsSchema, req.params, req, reply);
    if (params === null) return;
    const etag = `"${params.pictureId}"`;
    const file = await service.getPictureFile(pictureDeps, requireUserId(req), params.gymId, params.pictureId, req.headers["if-none-match"] !== etag, gate(fileLimit, req, reply));
    if (file === null) return;
    void reply.header("etag", etag);
    if (file === "same") return reply.status(304).header("cache-control", "private, no-cache").send();
    return sendPhoto(reply, file, "private, no-cache");
  });

  app.post("/v1/orgs/:gymId/pictures/:pictureId/report", { preHandler: app.authenticate }, async (req, reply) => {
    const params = parseOr400(personPictureParamsSchema, req.params, req, reply);
    if (params === null) return;
    const body = parseOr400(reportPersonPictureRequestSchema, req.body, req, reply);
    if (body === null) return;
    const done = await service.report(pictureDeps, requireUserId(req), params.gymId, params.pictureId, body.reason, body.note, gate(reportLimit, req, reply));
    if (done === null) return;
    return reply.status(200).send({ reported: true });
  });

  app.post("/v1/orgs/:gymId/pictures/:pictureId/keep", { preHandler: app.authenticate }, async (req, reply) => {
    const params = parseOr400(personPictureParamsSchema, req.params, req, reply);
    if (params === null) return;
    const body = parseOr400(keepPersonPictureRequestSchema, req.body, req, reply);
    if (body === null) return;
    const done = await service.keepReported(pictureDeps, requireUserId(req), params.gymId, params.pictureId, body.reportsMark, gate(staffWrite, req, reply));
    if (done === null) return;
    return reply.status(200).send({ kept: true });
  });

  app.delete("/v1/orgs/:gymId/pictures/:pictureId", { preHandler: app.authenticate }, async (req, reply) => {
    const params = parseOr400(personPictureParamsSchema, req.params, req, reply);
    if (params === null) return;
    const done = await service.removePicture(pictureDeps, requireUserId(req), params.gymId, params.pictureId, gate(staffWrite, req, reply));
    if (done === null) return;
    return reply.status(200).send({ removed: true });
  });
}
