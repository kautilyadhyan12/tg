// Staff hours' routes (ROADMAP Stage 2 items 32a-i, 32a-ii and 32b-i): authenticate, the asker's own ceiling, Zod-parse, who may, the
// limit that counts an address, then the work. A refused ask uses up nobody's allowance at the front desk.
//
//   GET  /v1/orgs/:gymId/staff-hours/clock               the caller's own clock (any staff)
//   POST /v1/orgs/:gymId/staff-hours/clock-in   {key}    their own
//   POST /v1/orgs/:gymId/staff-hours/clock-out  {entryId, finished?}   their own
//   GET  /v1/orgs/:gymId/staff-hours/mine?PERIOD         their own days and entries
//   GET  /v1/orgs/:gymId/staff-hours?PERIOD              everybody's (`hours.manage`)
//   GET  /v1/orgs/:gymId/staff-hours/people/:userId?PERIOD    one person's (`hours.manage`)
//        PERIOD: period=this-week (or last-week, this-month, last-month), or from&to
//   GET  /v1/orgs/:gymId/staff-hours/summary?PERIOD      hours, classes and sessions, a line a person (`hours.manage`)
//   GET  /v1/orgs/:gymId/staff-hours/review?PERIOD       what needs somebody to look at it (`hours.manage`)
//   GET  /v1/orgs/:gymId/staff-hours/people/:userId/work?PERIOD   one person's classes and sessions (`hours.manage`)
//   GET  /v1/orgs/:gymId/staff-hours/mine/work?PERIOD    the caller's own
//   POST /v1/orgs/:gymId/staff-hours/classes {classes, taught}    who taught a class that has started, or that it did not
//        take place (`schedule.manage`); 409 `class_has_bookings` names who is booked until they are confirmed
//   POST /v1/orgs/:gymId/staff-hours/approve {key, mark, from, to, userId?}       (`hours.manage`; an owner alone for anybody who holds it)
//   POST /v1/orgs/:gymId/staff-hours/people/:userId/entries {key, start, finish, reason}                         (`hours.manage`)
//   PUT  /v1/orgs/:gymId/staff-hours/people/:userId/entries/:entryId {key, seen, start, finish, reason}          (`hours.manage`)
//   POST /v1/orgs/:gymId/staff-hours/people/:userId/entries/:entryId/remove {key, seen, reason}                  (`hours.manage`)
//   POST /v1/orgs/:gymId/staff-hours/export.xlsx {PERIOD}                         the file (`hours.manage`)
//   PUT  /v1/orgs/:gymId/staff-hours/people/:userId/records {on}   Records hours (the owner)
//   PUT  /v1/orgs/:gymId/staff-hours/week-start {weekStart}        (the owner)
import { Readable } from "node:stream";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { Sql } from "postgres";
import { z } from "zod";
import {
  CLASS_BOOKING_WORDS,
  CLASS_HAS_BOOKINGS_ERROR,
  STAFF_WORK_WORDS,
  addHoursRequestSchema,
  approveHoursRequestSchema,
  changeHoursRequestSchema,
  clockInRequestSchema,
  clockOutRequestSchema,
  correctTaughtRequestSchema,
  hoursWeekStartRequestSchema,
  recordsHoursRequestSchema,
  removeHoursRequestSchema,
  staffHoursQuerySchema,
} from "@app/shared";
import type { RedisLike } from "../../../redis.js";
import { createDualRateLimit } from "../../auth/rateLimit.js";
import type { LiveNewsSender } from "../../live/news.js";
import { contentDisposition } from "../memberList/exportCsv.js";
import { orgParamsSchema } from "../schemas.js";
import { OrgsError } from "../service.js";
import { correctTaught } from "../classes/taught.js";
import { hoursFile } from "./file.js";
import * as service from "./service.js";
import * as work from "./work.js";

const personParamsSchema = z.object({ gymId: z.uuid(), userId: z.uuid() }).strict();
const entryParamsSchema = z.object({ gymId: z.uuid(), userId: z.uuid(), entryId: z.uuid() }).strict();

type Standing<S> = (deps: service.StaffHoursDeps, userId: string, gymId: string) => Promise<S>;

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
  /** Approving and correcting: a month of 100 people's shifts put right in one sitting. */
  const checkLimit = limit("orgs_staff_hours_check", 600, 3000);
  const fileLimit = limit("orgs_staff_hours_file", 20, 60);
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
  async function admit<P extends { gymId: string }, B, S>(
    req: FastifyRequest,
    reply: FastifyReply,
    ask: { params: z.ZodType<P>; input: z.ZodType<B>; from: unknown; standing: Standing<S>; limit: typeof readLimit },
  ): Promise<{ userId: string; params: P; input: B; standing: S } | null> {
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
    const standing = await ask.standing(hoursDeps, userId, params.data.gymId);
    await ask.limit(req, reply);
    return reply.sent ? null : { userId, params: params.data, input: input.data, standing };
  }
  const nothing = z.unknown();
  /** Staff hours reads again, and the person's own clock on another screen of theirs; nobody else's clock does. */
  const tellClocked = (gymId: string, userId: string, changed: boolean): void => {
    if (!changed) return;
    deps.news.tell(gymId, { what: "staffHours", change: "clocked" });
    deps.news.tell(gymId, { what: "staffHours", change: "yours" }, userId);
  };
  /** Every open Staff hours page, bell and menu count, and the person's own page. */
  const tellChecked = (gymId: string, userId: string | null, changed: boolean): void => {
    if (!changed) return;
    deps.news.tell(gymId, { what: "staffHours", change: "checked" });
    if (userId !== null) deps.news.tell(gymId, { what: "staffHours", change: "yours" }, userId);
  };
  const tellSetup = (gymId: string, changed: boolean): void => {
    if (changed) deps.news.tell(gymId, { what: "staffHours", change: "setup" });
  };

  app.get("/v1/orgs/:gymId/staff-hours/clock", guarded, async (req, reply) => {
    const ok = await admit(req, reply, { params: orgParamsSchema, input: nothing, from: null, standing: service.requireOwn, limit: readLimit });
    if (ok === null) return reply;
    return reply.status(200).send(await service.getClock(hoursDeps, ok.userId, ok.params.gymId));
  });

  app.post("/v1/orgs/:gymId/staff-hours/clock-in", guarded, async (req, reply) => {
    const ok = await admit(req, reply, { params: orgParamsSchema, input: clockInRequestSchema, from: req.body, standing: service.requireOwnWrite, limit: writeLimit });
    if (ok === null) return reply;
    const { clock, changed } = await service.clockIn(hoursDeps, ok.userId, ok.params.gymId, ok.input.key);
    tellClocked(ok.params.gymId, ok.userId, changed);
    return reply.status(200).send(clock);
  });

  app.post("/v1/orgs/:gymId/staff-hours/clock-out", guarded, async (req, reply) => {
    const ok = await admit(req, reply, { params: orgParamsSchema, input: clockOutRequestSchema, from: req.body, standing: service.requireOwnWrite, limit: writeLimit });
    if (ok === null) return reply;
    const { clock, changed } = await service.clockOut(hoursDeps, ok.userId, ok.params.gymId, ok.input);
    tellClocked(ok.params.gymId, ok.userId, changed);
    return reply.status(200).send(clock);
  });

  app.get("/v1/orgs/:gymId/staff-hours/mine", guarded, async (req, reply) => {
    const ok = await admit(req, reply, { params: orgParamsSchema, input: staffHoursQuerySchema, from: req.query, standing: service.requireOwn, limit: readLimit });
    if (ok === null) return reply;
    return reply.status(200).send(await service.getPersonHours(hoursDeps, ok.params.gymId, ok.userId, null, ok.input));
  });

  app.get("/v1/orgs/:gymId/staff-hours", guarded, async (req, reply) => {
    const ok = await admit(req, reply, { params: orgParamsSchema, input: staffHoursQuerySchema, from: req.query, standing: service.requireReader, limit: readLimit });
    if (ok === null) return reply;
    return reply.status(200).send(await service.getHours(hoursDeps, ok.params.gymId, ok.standing, ok.input));
  });

  app.get("/v1/orgs/:gymId/staff-hours/people/:userId", guarded, async (req, reply) => {
    const ok = await admit(req, reply, { params: personParamsSchema, input: staffHoursQuerySchema, from: req.query, standing: service.requireReader, limit: readLimit });
    if (ok === null) return reply;
    return reply.status(200).send(await service.getPersonHours(hoursDeps, ok.params.gymId, ok.params.userId, ok.standing, ok.input));
  });

  app.get("/v1/orgs/:gymId/staff-hours/summary", guarded, async (req, reply) => {
    const ok = await admit(req, reply, { params: orgParamsSchema, input: staffHoursQuerySchema, from: req.query, standing: work.requireWorkReader, limit: readLimit });
    if (ok === null) return reply;
    return reply.status(200).send(await work.getSummary(hoursDeps, ok.params.gymId, ok.standing, ok.input));
  });

  app.get("/v1/orgs/:gymId/staff-hours/review", guarded, async (req, reply) => {
    const ok = await admit(req, reply, { params: orgParamsSchema, input: staffHoursQuerySchema, from: req.query, standing: work.requireWorkReader, limit: readLimit });
    if (ok === null) return reply;
    return reply.status(200).send(await work.getReview(hoursDeps, ok.params.gymId, ok.standing, ok.input));
  });

  app.get("/v1/orgs/:gymId/staff-hours/people/:userId/work", guarded, async (req, reply) => {
    const ok = await admit(req, reply, { params: personParamsSchema, input: staffHoursQuerySchema, from: req.query, standing: work.requireWorkReader, limit: readLimit });
    if (ok === null) return reply;
    return reply.status(200).send(await work.getPersonWork(hoursDeps, ok.params.gymId, ok.params.userId, ok.standing, ok.input));
  });

  app.get("/v1/orgs/:gymId/staff-hours/mine/work", guarded, async (req, reply) => {
    const ok = await admit(req, reply, { params: orgParamsSchema, input: staffHoursQuerySchema, from: req.query, standing: work.requireOwnWork, limit: readLimit });
    if (ok === null) return reply;
    return reply.status(200).send(await work.getPersonWork(hoursDeps, ok.params.gymId, ok.userId, ok.standing, ok.input));
  });

  app.post("/v1/orgs/:gymId/staff-hours/classes", guarded, async (req, reply) => {
    const ok = await admit(req, reply, { params: orgParamsSchema, input: correctTaughtRequestSchema, from: req.body, standing: service.requireTimetable, limit: checkLimit });
    if (ok === null) return reply;
    const done = await correctTaught(deps.sql, { gymId: ok.params.gymId, actorUserId: ok.userId, now: deps.now(), ask: ok.input });
    if (done.kind === "has_bookings") {
      return reply.status(409).send({ error: CLASS_HAS_BOOKINGS_ERROR, message: CLASS_BOOKING_WORDS.class_has_bookings, ending: done.ending, requestId: req.id });
    }
    if (done.kind === "refuse") throw new OrgsError(done.word === "class_gone" ? 404 : 409, done.word, STAFF_WORK_WORDS[done.word]);
    if (done.changed > 0) deps.news.tell(ok.params.gymId, { what: "staffHours", change: "work" });
    return reply.status(200).send({ changed: done.changed });
  });

  app.post("/v1/orgs/:gymId/staff-hours/approve", guarded, async (req, reply) => {
    const ok = await admit(req, reply, { params: orgParamsSchema, input: approveHoursRequestSchema, from: req.body, standing: service.requireChecker, limit: checkLimit });
    if (ok === null) return reply;
    const { done, changed } = await service.approveHours(hoursDeps, ok.params.gymId, ok.standing, ok.input);
    // Everybody's own page reads "checked" too: an approval of everybody is news for each of them.
    tellChecked(ok.params.gymId, ok.input.userId ?? null, changed);
    return reply.status(200).send(done);
  });

  app.post("/v1/orgs/:gymId/staff-hours/people/:userId/entries", guarded, async (req, reply) => {
    const ok = await admit(req, reply, { params: personParamsSchema, input: addHoursRequestSchema, from: req.body, standing: service.requireChecker, limit: checkLimit });
    if (ok === null) return reply;
    const { workDay, changed } = await service.addHours(hoursDeps, ok.params.gymId, ok.standing, ok.params.userId, ok.input);
    tellChecked(ok.params.gymId, ok.params.userId, changed);
    return reply.status(200).send({ workDay });
  });

  app.put("/v1/orgs/:gymId/staff-hours/people/:userId/entries/:entryId", guarded, async (req, reply) => {
    const ok = await admit(req, reply, { params: entryParamsSchema, input: changeHoursRequestSchema, from: req.body, standing: service.requireChecker, limit: checkLimit });
    if (ok === null) return reply;
    const { workDay, changed } = await service.changeHours(hoursDeps, ok.params.gymId, ok.standing, ok.params.userId, ok.params.entryId, ok.input);
    tellChecked(ok.params.gymId, ok.params.userId, changed);
    return reply.status(200).send({ workDay });
  });

  app.post("/v1/orgs/:gymId/staff-hours/people/:userId/entries/:entryId/remove", guarded, async (req, reply) => {
    const ok = await admit(req, reply, { params: entryParamsSchema, input: removeHoursRequestSchema, from: req.body, standing: service.requireChecker, limit: checkLimit });
    if (ok === null) return reply;
    const { workDay, changed } = await service.removeHours(hoursDeps, ok.params.gymId, ok.standing, ok.params.userId, ok.params.entryId, ok.input);
    tellChecked(ok.params.gymId, ok.params.userId, changed);
    return reply.status(200).send({ workDay });
  });

  app.post("/v1/orgs/:gymId/staff-hours/export.xlsx", guarded, async (req, reply) => {
    const ok = await admit(req, reply, { params: orgParamsSchema, input: staffHoursQuerySchema, from: req.body, standing: service.requireReader, limit: fileLimit });
    if (ok === null) return reply;
    const file = await hoursFile(hoursDeps, ok.params.gymId, ok.standing, ok.input);
    return await reply
      .status(200)
      .header("content-type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
      .header("content-disposition", contentDisposition(file.filename))
      .header("cache-control", "no-store")
      .send(Readable.from(file.chunks));
  });

  app.put("/v1/orgs/:gymId/staff-hours/people/:userId/records", guarded, async (req, reply) => {
    const ok = await admit(req, reply, { params: personParamsSchema, input: recordsHoursRequestSchema, from: req.body, standing: service.requireManager, limit: writeLimit });
    if (ok === null) return reply;
    tellSetup(ok.params.gymId, await service.setRecordsHours(hoursDeps, ok.userId, ok.params.gymId, ok.params.userId, ok.input.on));
    return reply.status(200).send({ userId: ok.params.userId, recordsHours: ok.input.on });
  });

  app.put("/v1/orgs/:gymId/staff-hours/week-start", guarded, async (req, reply) => {
    const ok = await admit(req, reply, { params: orgParamsSchema, input: hoursWeekStartRequestSchema, from: req.body, standing: service.requireManager, limit: writeLimit });
    if (ok === null) return reply;
    tellSetup(ok.params.gymId, await service.setWeekStart(hoursDeps, ok.userId, ok.params.gymId, ok.input.weekStart));
    return reply.status(200).send({ weekStart: ok.input.weekStart });
  });
}
