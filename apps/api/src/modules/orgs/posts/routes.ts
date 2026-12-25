// A GYM'S UPDATES: THE ROUTES (spec Part 3 §15.2, §15.3; ROADMAP 19b-i, 19b-ii-a, 19b-ii-c). Authenticate, Zod-parse,
// and the service decides who may read or write. Registered from `registerOrgRoutes`.
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { z } from "zod";
import {
  GYM_POST_PHOTO_MAX_BYTES,
  GYM_POST_MAX_PHOTOS,
  addGymPostRequestSchema,
  addMemberGymPostRequestSchema,
  gymPostBlockParamsSchema,
  gymPostParamsSchema,
  gymPostPhotoParamsSchema,
  gymPostReactorsQuerySchema,
  gymPostSettingsSchema,
  gymPosterParamsSchema,
  gymPostsQuerySchema,
  keepGymPostRequestSchema,
  pinGymPostRequestSchema,
  reactToGymPostRequestSchema,
  reportGymPostRequestSchema,
} from "@app/shared";
import type { RedisLike } from "../../../redis.js";
import { createDualRateLimit } from "../../auth/rateLimit.js";
import { orgParamsSchema, gymInPath } from "../schemas.js";
import * as service from "./service.js";

export function parseOr400<S extends z.ZodType>(
  schema: S,
  value: unknown,
  req: FastifyRequest,
  reply: FastifyReply,
): z.output<S> | null {
  const parsed: z.ZodSafeParseResult<z.output<S>> = schema.safeParse(value);
  if (!parsed.success) {
    // Issue paths and codes only, never the offending value, and the first few: a body
    // may be megabytes, and a reply must not be.
    void reply.status(400).send({
      error: "validation_error",
      message: parsed.error.issues.slice(0, ISSUES_SAID).map((i) => `${i.path.join(".")}: ${i.code}`).join("; "),
      requestId: req.id,
    });
    return null;
  }
  return parsed.data;
}

const ISSUES_SAID = 10;

export function requireUserId(req: FastifyRequest): string {
  const userId = req.authUser?.id;
  if (userId === undefined) throw new Error("authenticate preHandler did not run");
  return userId;
}

/** A post's words and up to four photos as base64, with JSON's own punctuation. */
const POST_BODY_LIMIT = GYM_POST_MAX_PHOTOS * (Math.ceil(GYM_POST_PHOTO_MAX_BYTES / 3) * 4 + 8) + 16 * 1024;

export function registerPostRoutes(app: FastifyInstance, deps: Omit<service.PostsDeps, "log"> & { redis: RedisLike }): void {
  const postsDeps: service.PostsDeps = { sql: deps.sql, now: deps.now, photos: deps.photos, photoCheck: deps.photoCheck, redis: deps.redis, supportEmail: deps.supportEmail, log: app.log };
  const limiter = (name: string, max: number, ipMax: number) =>
    createDualRateLimit({
      name,
      max,
      ipMax,
      windowMs: 60 * 60 * 1000,
      identifier: (req) => req.authUser?.id ?? null,
      // Each gym has its own count at an address: one gym in a building cannot use up another's. The limit is asked after
      // who is asking, so nobody can charge a gym they are not in.
      ipScope: gymInPath,
      redis: deps.redis,
    });
  // A whole gym's members share one address on its wi-fi, hence each explicit `ipMax`.
  const readLimit = limiter("orgs_posts_read", 600, 6000);
  // A page is up to 23 posts of four photos each.
  const photoLimit = limiter("orgs_posts_photo", 6000, 60_000);
  const reactLimit = limiter("orgs_posts_react", 300, 6000);
  const staffReadLimit = limiter("orgs_posts_staff_read", 1200, 6000);
  const staffPostLimit = limiter("orgs_posts_staff_post", 60, 300);
  const staffWriteLimit = limiter("orgs_posts_staff_write", 300, 1500);
  // A member's ten posts a day are counted in the database; this only stops a flood of
  // tries, each of which reads a body of photos.
  const memberPostLimit = limiter("orgs_posts_member_post", 30, 600);
  const memberWriteLimit = limiter("orgs_posts_member_write", 60, 3000);

  // Every route asks who is reading or writing first and the limit after it, so a
  // stranger's 404 is never a 429 and never counts against the gym's shared address.
  const gate =
    (limit: (req: FastifyRequest, reply: FastifyReply) => Promise<void>) =>
    (req: FastifyRequest, reply: FastifyReply) =>
    async (): Promise<boolean> => {
      await limit(req, reply);
      return !reply.sent;
    };

  // ── MEMBERS ──

  app.get("/v1/orgs/:gymId/posts", { preHandler: app.authenticate }, async (req, reply) => {
    const params = parseOr400(orgParamsSchema, req.params, req, reply);
    if (params === null) return;
    const query = parseOr400(gymPostsQuerySchema, req.query, req, reply);
    if (query === null) return;
    const feed = await service.getPosts(postsDeps, requireUserId(req), params.gymId, query.before, gate(readLimit)(req, reply));
    if (feed === null) return;
    return reply.status(200).send(feed);
  });

  app.get("/v1/orgs/:gymId/posts/:postId", { preHandler: app.authenticate }, async (req, reply) => {
    const params = parseOr400(gymPostParamsSchema, req.params, req, reply);
    if (params === null) return;
    const one = await service.getPost(postsDeps, requireUserId(req), params.gymId, params.postId, gate(readLimit)(req, reply));
    if (one === null) return;
    return reply.status(200).send(one);
  });

  app.put("/v1/orgs/:gymId/posts/:postId/reaction", { preHandler: app.authenticate }, async (req, reply) => {
    const params = parseOr400(gymPostParamsSchema, req.params, req, reply);
    if (params === null) return;
    const body = parseOr400(reactToGymPostRequestSchema, req.body, req, reply);
    if (body === null) return;
    const done = await service.react(postsDeps, requireUserId(req), params.gymId, params.postId, body.reaction, gate(reactLimit)(req, reply));
    if (done === null) return;
    return reply.status(200).send(done);
  });

  // For a member, or staff holding the tick. Served as a picture and nothing else. A
  // browser may keep it but asks again every time it shows it (`no-cache`): a photo never
  // changes, so the answer is "the one you have" (304) while the reader may still see it,
  // and the usual 404 the moment the post is removed or they may not.
  app.get("/v1/orgs/:gymId/posts/:postId/photos/:photoId", { preHandler: app.authenticate }, async (req, reply) => {
    const params = parseOr400(gymPostPhotoParamsSchema, req.params, req, reply);
    if (params === null) return;
    const etag = `"${params.photoId}"`;
    const has = req.headers["if-none-match"] === etag;
    const file = await service.getPhoto(postsDeps, requireUserId(req), params.gymId, params.postId, params.photoId, !has, gate(photoLimit)(req, reply));
    if (file === null) return;
    void reply.header("cache-control", "private, no-cache").header("etag", etag);
    if (file === "same") return reply.status(304).send();
    return reply
      .status(200)
      .header("content-type", file.contentType)
      .header("x-content-type-options", "nosniff")
      .header("content-security-policy", "default-src 'none'; sandbox")
      .send(Buffer.from(file.bytes.buffer, file.bytes.byteOffset, file.bytes.byteLength));
  });

  // A member's own post, where the gym lets its members post. As with staff, who is asking,
  // the gym's switch, a stop on the person and the limit are settled BEFORE the body is read.
  const mayPostAsMember = async (req: FastifyRequest, reply: FastifyReply): Promise<void> => {
    const params = parseOr400(orgParamsSchema, req.params, req, reply);
    if (params === null) return;
    await service.requireMemberPoster(postsDeps, requireUserId(req), params.gymId);
    await memberPostLimit(req, reply);
  };

  app.post("/v1/orgs/:gymId/posts/mine", { bodyLimit: POST_BODY_LIMIT, onRequest: [app.authenticate, mayPostAsMember] }, async (req, reply) => {
    const params = parseOr400(orgParamsSchema, req.params, req, reply);
    if (params === null) return;
    const body = parseOr400(addMemberGymPostRequestSchema, req.body, req, reply);
    if (body === null) return;
    return reply.status(201).send(await service.addMemberPost(postsDeps, requireUserId(req), params.gymId, body));
  });

  app.delete("/v1/orgs/:gymId/posts/mine/:postId", { preHandler: app.authenticate }, async (req, reply) => {
    const params = parseOr400(gymPostParamsSchema, req.params, req, reply);
    if (params === null) return;
    const done = await service.removeOwnPost(postsDeps, requireUserId(req), params.gymId, params.postId, gate(memberWriteLimit)(req, reply));
    if (done === null) return;
    return reply.status(200).send({ removed: true });
  });

  app.post("/v1/orgs/:gymId/posts/:postId/report", { preHandler: app.authenticate }, async (req, reply) => {
    const params = parseOr400(gymPostParamsSchema, req.params, req, reply);
    if (params === null) return;
    const body = parseOr400(reportGymPostRequestSchema, req.body, req, reply);
    if (body === null) return;
    const done = await service.report(postsDeps, requireUserId(req), params.gymId, params.postId, body.reason, body.note, gate(memberWriteLimit)(req, reply));
    if (done === null) return;
    return reply.status(200).send({ reported: true });
  });

  // Block whoever wrote this post.
  app.put("/v1/orgs/:gymId/posts/:postId/block", { preHandler: app.authenticate }, async (req, reply) => {
    const params = parseOr400(gymPostParamsSchema, req.params, req, reply);
    if (params === null) return;
    const done = await service.block(postsDeps, requireUserId(req), params.gymId, params.postId, gate(memberWriteLimit)(req, reply));
    if (done === null) return;
    return reply.status(200).send({ blocked: true });
  });

  app.get("/v1/orgs/:gymId/posts/blocked", { preHandler: app.authenticate }, async (req, reply) => {
    const params = parseOr400(orgParamsSchema, req.params, req, reply);
    if (params === null) return;
    const blocked = await service.getBlocked(postsDeps, requireUserId(req), params.gymId, gate(readLimit)(req, reply));
    if (blocked === null) return;
    return reply.status(200).send(blocked);
  });

  app.delete("/v1/orgs/:gymId/posts/blocked/:blockId", { preHandler: app.authenticate }, async (req, reply) => {
    const params = parseOr400(gymPostBlockParamsSchema, req.params, req, reply);
    if (params === null) return;
    const done = await service.unblock(postsDeps, requireUserId(req), params.gymId, params.blockId, gate(memberWriteLimit)(req, reply));
    if (done === null) return;
    return reply.status(200).send({ blocked: false });
  });

  // One person's posts, on their profile.
  app.get("/v1/orgs/:gymId/posts/people/:userId", { preHandler: app.authenticate }, async (req, reply) => {
    const params = parseOr400(gymPosterParamsSchema, req.params, req, reply);
    if (params === null) return;
    const query = parseOr400(gymPostsQuerySchema, req.query, req, reply);
    if (query === null) return;
    const posts = await service.getPersonPosts(postsDeps, requireUserId(req), params.gymId, params.userId, query.before, gate(readLimit)(req, reply));
    if (posts === null) return;
    return reply.status(200).send(posts);
  });

  // ── STAFF HOLDING `posts.manage` ──

  app.get("/v1/orgs/:gymId/posts/staff/people/:userId", { preHandler: app.authenticate }, async (req, reply) => {
    const params = parseOr400(gymPosterParamsSchema, req.params, req, reply);
    if (params === null) return;
    const query = parseOr400(gymPostsQuerySchema, req.query, req, reply);
    if (query === null) return;
    const posts = await service.getStaffPersonPosts(postsDeps, requireUserId(req), params.gymId, params.userId, query.before, gate(staffReadLimit)(req, reply));
    if (posts === null) return;
    return reply.status(200).send(posts);
  });

  app.get("/v1/orgs/:gymId/posts/staff", { preHandler: app.authenticate }, async (req, reply) => {
    const params = parseOr400(orgParamsSchema, req.params, req, reply);
    if (params === null) return;
    const query = parseOr400(gymPostsQuerySchema, req.query, req, reply);
    if (query === null) return;
    const posts = await service.getStaffPosts(postsDeps, requireUserId(req), params.gymId, query.before, gate(staffReadLimit)(req, reply));
    if (posts === null) return;
    return reply.status(200).send(posts);
  });

  app.get("/v1/orgs/:gymId/posts/:postId/reactions", { preHandler: app.authenticate }, async (req, reply) => {
    const params = parseOr400(gymPostParamsSchema, req.params, req, reply);
    if (params === null) return;
    const query = parseOr400(gymPostReactorsQuerySchema, req.query, req, reply);
    if (query === null) return;
    const who = await service.getReactors(postsDeps, requireUserId(req), params.gymId, params.postId, query.reaction, gate(staffReadLimit)(req, reply));
    if (who === null) return;
    return reply.status(200).send(who);
  });

  // A post's body is up to 5.6 MB of photos, and reading it holds the server's one thread.
  // So who is asking, the tick and the limit are settled BEFORE the body is read: anybody
  // who may not post is answered without it.
  const mayPost = async (req: FastifyRequest, reply: FastifyReply): Promise<void> => {
    // An address that names no gym is answered here too, or its body would be read.
    const params = parseOr400(orgParamsSchema, req.params, req, reply);
    if (params === null) return;
    await service.requirePoster(postsDeps, requireUserId(req), params.gymId);
    await staffPostLimit(req, reply);
  };

  app.post("/v1/orgs/:gymId/posts", { bodyLimit: POST_BODY_LIMIT, onRequest: [app.authenticate, mayPost] }, async (req, reply) => {
    const params = parseOr400(orgParamsSchema, req.params, req, reply);
    if (params === null) return;
    const body = parseOr400(addGymPostRequestSchema, req.body, req, reply);
    if (body === null) return;
    return reply.status(201).send({ post: await service.addPost(postsDeps, requireUserId(req), params.gymId, body) });
  });

  app.put("/v1/orgs/:gymId/posts/:postId/pin", { preHandler: app.authenticate }, async (req, reply) => {
    const params = parseOr400(gymPostParamsSchema, req.params, req, reply);
    if (params === null) return;
    const body = parseOr400(pinGymPostRequestSchema, req.body, req, reply);
    if (body === null) return;
    const post = await service.setPinned(postsDeps, requireUserId(req), params.gymId, params.postId, body.pinned, gate(staffWriteLimit)(req, reply));
    if (post === null) return;
    return reply.status(200).send({ post });
  });

  app.delete("/v1/orgs/:gymId/posts/:postId", { preHandler: app.authenticate }, async (req, reply) => {
    const params = parseOr400(gymPostParamsSchema, req.params, req, reply);
    if (params === null) return;
    const done = await service.removePost(postsDeps, requireUserId(req), params.gymId, params.postId, gate(staffWriteLimit)(req, reply));
    if (done === null) return;
    return reply.status(200).send({ removed: true });
  });

  // The reported posts nobody has answered. Removing one is the DELETE above.
  app.get("/v1/orgs/:gymId/posts/reported", { preHandler: app.authenticate }, async (req, reply) => {
    const params = parseOr400(orgParamsSchema, req.params, req, reply);
    if (params === null) return;
    const reported = await service.getReported(postsDeps, requireUserId(req), params.gymId, gate(staffReadLimit)(req, reply));
    if (reported === null) return;
    return reply.status(200).send(reported);
  });

  app.post("/v1/orgs/:gymId/posts/:postId/keep", { preHandler: app.authenticate }, async (req, reply) => {
    const params = parseOr400(gymPostParamsSchema, req.params, req, reply);
    if (params === null) return;
    const body = parseOr400(keepGymPostRequestSchema, req.body, req, reply);
    if (body === null) return;
    const done = await service.keepReported(postsDeps, requireUserId(req), params.gymId, params.postId, body, gate(staffWriteLimit)(req, reply));
    if (done === null) return;
    return reply.status(200).send(done);
  });

  app.put("/v1/orgs/:gymId/posts/settings", { preHandler: app.authenticate }, async (req, reply) => {
    const params = parseOr400(orgParamsSchema, req.params, req, reply);
    if (params === null) return;
    const body = parseOr400(gymPostSettingsSchema, req.body, req, reply);
    if (body === null) return;
    const settings = await service.setMembersCanPost(postsDeps, requireUserId(req), params.gymId, body.membersCanPost, gate(staffWriteLimit)(req, reply));
    if (settings === null) return;
    return reply.status(200).send(settings);
  });

  app.get("/v1/orgs/:gymId/posts/stopped", { preHandler: app.authenticate }, async (req, reply) => {
    const params = parseOr400(orgParamsSchema, req.params, req, reply);
    if (params === null) return;
    const stopped = await service.getStopped(postsDeps, requireUserId(req), params.gymId, gate(staffReadLimit)(req, reply));
    if (stopped === null) return;
    return reply.status(200).send(stopped);
  });

  for (const [method, stopped] of [["PUT", true], ["DELETE", false]] as const) {
    app.route({
      method,
      url: "/v1/orgs/:gymId/posts/stopped/:userId",
      preHandler: app.authenticate,
      handler: async (req, reply) => {
        const params = parseOr400(gymPosterParamsSchema, req.params, req, reply);
        if (params === null) return;
        const done = await service.setStopped(postsDeps, requireUserId(req), params.gymId, params.userId, stopped, gate(staffWriteLimit)(req, reply));
        if (done === null) return;
        return reply.status(200).send(done);
      },
    });
  }
}
