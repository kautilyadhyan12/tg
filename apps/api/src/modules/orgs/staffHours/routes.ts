// Staff hours' routes (ROADMAP Stage 2 item 32a-i): authenticate, the asker's own ceiling, Zod-parse, who may, the
// limit that counts an address, then the work. A refused ask uses up nobody's allowance at the front desk.
//
//   GET  /v1/orgs/:gymId/staff-hours/clock               the caller's own clock (any staff)
//   POST /v1/orgs/:gymId/staff-hours/clock-in   {key}    their own
//   POST /v1/orgs/:gymId/staff-hours/clock-out  {entryId, finished?}   their own
//   GET  /v1/orgs/:gymId/staff-hours/mine?PERIOD         their own days and entries
//   GET  /v1/orgs/:gymId/staff-hours?PERIOD              everybody's (`staff.manage`, the owner)
//   GET  /v1/orgs/:gymId/staff-hours/people/:userId?PERIOD    one person's (the owner)
//        PERIOD: period=this-week (or last-week, this-month, last-month), or from&to
//   PUT  /v1/orgs/:gymId/staff-hours/people/:userId/records {on}   Records hours (the owner)
//   PUT  /v1/orgs/:gymId/staff-hours/week-start {weekStart}        (the owner)
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { Sql } from "postgres";
import { z } from "zod";
import { clockInRequestSchema, clockOutRequestSchema, hoursWeekStartRequestSchema, recordsHoursRequestSchema, staffHoursQuerySchema } from "@app/shared";
import type { RedisLike } from "../../../redis.js";
import { createDualRateLimit } from "../../auth/rateLimit.js";
import type { LiveNewsSender } from "../../live/news.js";
import { orgParamsSchema } from "../schemas.js";
import * as service from "./service.js";

const personParamsSchema = z.object({ gymId: z.uuid(), userId: z.uuid() }).strict();

type Standing = (deps: service.StaffHoursDeps, userId: string, gymId: string) => Promise<void>;

export function registerStaffHoursRoutes(app: FastifyInstance, deps: { sql: Sql; redis: RedisLike; news: LiveNewsSender; now: () => Date }): void {
  const hoursDeps: service.StaffHoursDeps = { sql: deps.sql, now: deps.now };
  const HOUR = 60 * 60 * 1000;
  const gymOf = (params: unknown): string | null => orgParamsSchema.pick({ gymId: true }).safeParse(params).data?.gymId ?? null;
  const limit = (name: string, max: number, ipMax: number) =>
    createDualRateLimit({
      name,
      max,
      ipMax,
      windowMs: HOUR,
      identifier: (req) => req.authUser?.id ?? null,
      ipScope: (req) => gymOf(req.params),
      redis: deps.redis,
    });
  // A gym's whole staff clock at one address, at the front desk: counted a gym at a time.
  const readLimit = limit("orgs_staff_hours_read", 600, 6000);
  const writeLimit = limit("orgs_staff_hours_write", 120, 1200);
  /** Every ask, refused ones too, against the asker alone. */
  const askerLimit = createDualRateLimit({
    name: "orgs_staff_hours_asks",
    max: 1200,
    ipMax: null,
    windowMs: HOUR,
    identifier: (req) => req.authUser?.id ?? null,
    redis: deps.redis,
  });
  const guarded = { preHandler: [app.authenticate, askerLimit] };

  /** Parses everything the route takes, then asks who may, then the limit. Null once it has answered. */
  async function admit<P extends { gymId: string }, B>(
    req: FastifyRequest,
    reply: FastifyReply,
    ask: { params: z.ZodType<P>; input: z.ZodType<B>; from: unknown; standing: Standing; write: boolean },
  ): Promise<{ userId: string; params: P; input: B } | null> {
    const params = ask.params.safeParse(req.params);
    const input = ask.input.safeParse(ask.from);
    if (!params.success || !input.success) {
      const issues = [...(params.error?.issues ?? []), ...(input.error?.issues ?? [])];
      // Issue paths and codes only, never the offending value.
      void reply.status(400).send({ error: "validation_error", message: issues.map((i) => `${i.path.map(String).join(".")}: ${i.code}`).join("; "), requestId: req.id });
      return null;
    }
    const userId = req.authUser?.id;
    if (userId === undefined) throw new Error("authenticate preHandler did not run");
    await ask.standing(hoursDeps, userId, params.data.gymId);
    await (ask.write ? writeLimit : readLimit)(req, reply);
    return reply.sent ? null : { userId, params: params.data, input: input.data };
  }
  const nothing = z.unknown();
  /** Hours and pay reads again, and the person's own clock on another screen of theirs; nobody else's clock does. */
  const tellClocked = (gymId: string, userId: string, changed: boolean): void => {
    if (!changed) return;
    deps.news.tell(gymId, { what: "staffHours", change: "clocked" });
    deps.news.tell(gymId, { what: "staffHours", change: "yours" }, userId);
  };
  const tellSetup = (gymId: string, changed: boolean): void => {
    if (changed) deps.news.tell(gymId, { what: "staffHours", change: "setup" });
  };

  app.get("/v1/orgs/:gymId/staff-hours/clock", guarded, async (req, reply) => {
    const ok = await admit(req, reply, { params: orgParamsSchema, input: nothing, from: null, standing: service.requireOwn, write: false });
    if (ok === null) return reply;
    return reply.status(200).send(await service.getClock(hoursDeps, ok.userId, ok.params.gymId));
  });

  app.post("/v1/orgs/:gymId/staff-hours/clock-in", guarded, async (req, reply) => {
    const ok = await admit(req, reply, { params: orgParamsSchema, input: clockInRequestSchema, from: req.body, standing: service.requireOwnWrite, write: true });
    if (ok === null) return reply;
    const { clock, changed } = await service.clockIn(hoursDeps, ok.userId, ok.params.gymId, ok.input.key);
    tellClocked(ok.params.gymId, ok.userId, changed);
    return reply.status(200).send(clock);
  });

  app.post("/v1/orgs/:gymId/staff-hours/clock-out", guarded, async (req, reply) => {
    const ok = await admit(req, reply, { params: orgParamsSchema, input: clockOutRequestSchema, from: req.body, standing: service.requireOwnWrite, write: true });
    if (ok === null) return reply;
    const { clock, changed } = await service.clockOut(hoursDeps, ok.userId, ok.params.gymId, ok.input);
    tellClocked(ok.params.gymId, ok.userId, changed);
    return reply.status(200).send(clock);
  });

  app.get("/v1/orgs/:gymId/staff-hours/mine", guarded, async (req, reply) => {
    const ok = await admit(req, reply, { params: orgParamsSchema, input: staffHoursQuerySchema, from: req.query, standing: service.requireOwn, write: false });
    if (ok === null) return reply;
    return reply.status(200).send(await service.getPersonHours(hoursDeps, ok.params.gymId, ok.userId, ok.input));
  });

  app.get("/v1/orgs/:gymId/staff-hours", guarded, async (req, reply) => {
    const ok = await admit(req, reply, { params: orgParamsSchema, input: staffHoursQuerySchema, from: req.query, standing: service.requireReader, write: false });
    if (ok === null) return reply;
    return reply.status(200).send(await service.getHours(hoursDeps, ok.params.gymId, ok.input));
  });

  app.get("/v1/orgs/:gymId/staff-hours/people/:userId", guarded, async (req, reply) => {
    const ok = await admit(req, reply, { params: personParamsSchema, input: staffHoursQuerySchema, from: req.query, standing: service.requireReader, write: false });
    if (ok === null) return reply;
    return reply.status(200).send(await service.getPersonHours(hoursDeps, ok.params.gymId, ok.params.userId, ok.input));
  });

  app.put("/v1/orgs/:gymId/staff-hours/people/:userId/records", guarded, async (req, reply) => {
    const ok = await admit(req, reply, { params: personParamsSchema, input: recordsHoursRequestSchema, from: req.body, standing: service.requireManager, write: true });
    if (ok === null) return reply;
    tellSetup(ok.params.gymId, await service.setRecordsHours(hoursDeps, ok.userId, ok.params.gymId, ok.params.userId, ok.input.on));
    return reply.status(200).send({ userId: ok.params.userId, recordsHours: ok.input.on });
  });

  app.put("/v1/orgs/:gymId/staff-hours/week-start", guarded, async (req, reply) => {
    const ok = await admit(req, reply, { params: orgParamsSchema, input: hoursWeekStartRequestSchema, from: req.body, standing: service.requireManager, write: true });
    if (ok === null) return reply;
    tellSetup(ok.params.gymId, await service.setWeekStart(hoursDeps, ok.userId, ok.params.gymId, ok.input.weekStart));
    return reply.status(200).send({ weekStart: ok.input.weekStart });
  });
}
