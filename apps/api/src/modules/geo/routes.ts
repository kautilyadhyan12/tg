// P2.6b — geo routes (thin, R7.1). Web = browse/plan (v1 §12): route
// generation, saved_routes CRUD, runs read. Run RECORDING is mobile (P5).
// R3.3 order on the metered generate: authn → validate (400 never meters) →
// requireQuota("route_gen") → handler. Polylines are the most sensitive data
// the app holds — own-user-only (tenancy WHERE in repo), never logged.
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { Sql } from "postgres";
import { z } from "zod";
import type { AppConfig } from "../../config.js";
import type { RedisLike } from "../../redis.js";
import { createDualRateLimit, giveBackRateLimit } from "../auth/rateLimit.js";
import { historyGate } from "../entitlements/history.js";
import { proOnly } from "../entitlements/service.js";
import { requireQuota } from "../quotas/service.js";
import type { GeocodeResolver } from "./geocode.js";
import { heightMapFor, type HeightMap } from "./heights.adapter.js";
import { mapSourceFor } from "./mapSource.js";
import { createOrsRouteProvider, type RouteProvider } from "./ors.adapter.js";
import { ForeignRunError } from "./repo.js";
import { createRunWork, type RunWork } from "./runWork.js";
import { APP_RUN_REFUSED, APP_RUN_ROUTE_REFUSED, APP_RUN_SENDS_A_DAY_MOST, APP_RUNS_A_DAY_MOST, RUN_MAX_PAUSES, RUN_MAX_POINTS, RUN_WORDS, RUNS_A_DAY_MOST, SAVED_ROUTES_MOST, runPlanAnswersSchema, runPlanQuerySchema, putHeartMaxRequestSchema, putOwnRunPlanRequestSchema, putRunChoiceRequestSchema, changeRunRequestSchema, runDaysQuerySchema, runListQuerySchema } from "@app/shared";
import { appRunRouteRequestSchema, generateRoutesRequestSchema, geoListQuerySchema, runClimbRequestSchema, saveAppRunRequestSchema, saveRunRequestSchema, savedRouteCreateSchema } from "./schemas.js";
import * as service from "./service.js";
import type { GeoDeps } from "./service.js";

declare module "fastify" {
  interface FastifyRequest {
    /** Set by validateGenerate; present on the generate handler after the meter. */
    geoRouteInput?: import("@app/shared").GenerateRoutesRequest;
    /** Gives back the server's turn this request took for a run (`runWork.ts`). */
    geoRunTurnBack?: () => void;
  }
}

export interface GeoRouteOverrides {
  routeProvider?: RouteProvider;
  /** Reserved for P5 (geocoding-on-save is mobile, v1 §12) — no P2.6b route
   *  wires a live resolver; the two-layer cache seam ships resolver-less by
   *  design (G1 ruling). Kept here so the P5 wiring is a one-line change. */
  geocodeResolver?: GeocodeResolver;
  /** The height map a run's elevation gain is read from (37b-ii); unset is the one in HEIGHTS_DIR. */
  heights?: HeightMap;
  /** The run plan's clock (37d-i): which day it is for the person. Unset is the real one. */
  now?: () => Date;
  /** The server's turns for a run's maths (`runWork.ts`); unset is the app's own. */
  runWork?: RunWork;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const authedUserId = (req: FastifyRequest): string => {
  const id = req.authUser?.id;
  if (id === undefined) throw new Error("authenticate preHandler did not run");
  return id;
};

type SafeParseResult<T> = { success: true; data: T } | { success: false; error: z.ZodError };

/** Zod-parse; 400 with issue paths/codes only — never echo values (R3.10). */
function parse<S extends z.ZodType>(
  schema: S,
  value: unknown,
  req: FastifyRequest,
  reply: FastifyReply,
): z.output<S> | null {
  const parsed: SafeParseResult<z.output<S>> = schema.safeParse(value);
  if (!parsed.success) {
    void reply.status(400).send({
      error: "validation_error",
      message: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.code}`).join("; "),
      requestId: req.id,
    });
    return null;
  }
  return parsed.data;
}

const notFound = (req: FastifyRequest, reply: FastifyReply): FastifyReply =>
  reply.status(404).send({ error: "not_found", message: "Resource not found", requestId: req.id });

/** A run of the person's own that is not there: deleted, on this phone or another (37c-i). */
const runNotFound = (req: FastifyRequest, reply: FastifyReply): FastifyReply =>
  reply.status(404).send({ error: "not_found", message: RUN_WORDS.not_found, requestId: req.id });

/** A run sent after the person deleted it: kept nothing; the phone lets it go (37c-i). */
const runDeleted = (req: FastifyRequest, reply: FastifyReply): FastifyReply =>
  reply.status(410).send({ error: "run_deleted", message: RUN_WORDS.run_deleted, requestId: req.id });

// Opaque cursor: base64url({at, id}), Zod-checked on the way back in.
const cursorSchema = z.object({ at: z.iso.datetime(), id: z.uuid() }).strict();
const cursorEncode = (v: { at: Date; id: string }): string =>
  Buffer.from(JSON.stringify({ at: v.at.toISOString(), id: v.id })).toString("base64url");
const cursorDecode = (v: string | undefined): { at: Date; id: string } | null => {
  if (v === undefined) return null;
  try {
    const parsed = cursorSchema.safeParse(JSON.parse(Buffer.from(v, "base64url").toString("utf8")));
    return parsed.success ? { at: new Date(parsed.data.at), id: parsed.data.id } : null;
  } catch {
    return null;
  }
};

export function registerGeoRoutes(
  app: FastifyInstance,
  deps: { sql: Sql; redis: RedisLike; config: AppConfig },
  overrides: GeoRouteOverrides = {},
): void {
  const geoDeps: GeoDeps = {
    sql: deps.sql,
    routeProvider:
      overrides.routeProvider ??
      (deps.config.ORS_API_KEY === undefined ? null : createOrsRouteProvider(deps.config.ORS_API_KEY)),
    log: app.log,
  };
  const readDeps = { sql: deps.sql };
  // The plan's read-gate (ROADMAP Stage 5 21e-iv-a): a free plan reads back its last 7 days of runs.
  const floorOf = async (req: FastifyRequest): Promise<Date | null> => (await historyGate({ sql: deps.sql, redis: deps.redis }, authedUserId(req))).floor;
  const heights = overrides.heights ?? heightMapFor(deps.config, app.log, deps.redis);
  const work = overrides.runWork ?? createRunWork();
  app.decorateRequest("geoRouteInput", undefined);
  app.decorateRequest("geoRunTurnBack", undefined);
  // A request that sends a run takes the server's turn once its body has arrived (after its sign-in and its limit: a
  // stranger's, or one past the limit, never gets so far), before the body is counted and read. It is given back as soon
  // as the maths is done, at once for a run sent again, and in any case once the request is answered or dropped.
  const takeRunTurn = async (req: FastifyRequest): Promise<void> => {
    req.geoRunTurnBack = await work.turn();
  };
  const giveRunTurnBack = (req: FastifyRequest): void => {
    req.geoRunTurnBack?.();
  };
  const turnBackHook = async (req: FastifyRequest): Promise<void> => {
    giveRunTurnBack(req);
    await Promise.resolve();
  };

  // Validation BEFORE the meter (P2.5b finding-1 precedent): a 400 must not burn
  // a route_gen quota slot. Sending a reply here short-circuits the preHandler
  // chain, so the quota preHandler below never runs on a bad body.
  const validateGenerate = async (req: FastifyRequest, reply: FastifyReply): Promise<void> => {
    const input = parse(generateRoutesRequestSchema, req.body, req, reply);
    if (input === null) return;
    req.geoRouteInput = input;
  };
  const quota = requireQuota("route_gen", { sql: deps.sql, redis: deps.redis });

  app.post(
    "/v1/geo/routes/generate",
    { preHandler: [app.authenticate, validateGenerate, quota] },
    async (req, reply) => {
      const input = req.geoRouteInput;
      if (input === undefined) throw new Error("route validation did not run");
      const result = await service.generateRoutes(geoDeps, authedUserId(req), input);
      return reply.status(200).send(result);
    },
  );

  // ── saved_routes CRUD ──────────────────────────────────────────────────────

  // Ten a minute for a person, wherever they are, as a run's save is (the two extra passes over running, security H2).
  const savedRouteLimit = createDualRateLimit({
    name: "geo_saved_route",
    max: 10,
    ipMax: null,
    windowMs: 60 * 1000,
    identifier: (req) => req.authUser?.id ?? null,
    redis: deps.redis,
  });
  app.post("/v1/geo/saved-routes", { preHandler: [app.authenticate, savedRouteLimit] }, async (req, reply) => {
    const v = parse(savedRouteCreateSchema, req.body, req, reply);
    if (v === null) return;
    const kept = await service.createSavedRoute(readDeps, authedUserId(req), v);
    if (kept === "full") {
      return reply.status(409).send({ error: "saved_routes_full", message: `You can keep up to ${String(SAVED_ROUTES_MOST)} saved routes. Delete one to save another.`, requestId: req.id });
    }
    return reply.status(201).send({ savedRoute: kept });
  });

  app.get("/v1/geo/saved-routes", { preHandler: [app.authenticate] }, async (req, reply) => {
    const q = parse(geoListQuerySchema, req.query, req, reply);
    if (q === null) return;
    const cursor = cursorDecode(q.cursor);
    if (q.cursor !== undefined && cursor === null) {
      return reply.status(400).send({ error: "validation_error", message: "cursor: invalid", requestId: req.id });
    }
    const page = await service.listSavedRoutes(readDeps, authedUserId(req), q.limit, cursor);
    return reply.send({
      items: page.items,
      nextCursor: page.next === null ? null : cursorEncode({ at: page.next.createdAt, id: page.next.id }),
    });
  });

  app.get<{ Params: { id: string } }>(
    "/v1/geo/saved-routes/:id",
    { preHandler: [app.authenticate] },
    async (req, reply) => {
      if (!UUID.test(req.params.id)) return notFound(req, reply);
      const route = await service.getSavedRoute(readDeps, authedUserId(req), req.params.id);
      return route === null ? notFound(req, reply) : reply.send({ savedRoute: route });
    },
  );

  app.delete<{ Params: { id: string } }>(
    "/v1/geo/saved-routes/:id",
    { preHandler: [app.authenticate] },
    async (req, reply) => {
      if (!UUID.test(req.params.id)) return notFound(req, reply);
      const deleted = await service.deleteSavedRoute(readDeps, authedUserId(req), req.params.id);
      return deleted ? reply.status(204).send() : notFound(req, reply);
    },
  );

  // ── record a run (ROADMAP 37a) ────────────────────────────────────────────
  // Ten a minute for a person, wherever they are (never by address: a gym's members share one). A
  // phone sends its waiting runs one after another; nobody records ten runs in a minute.
  // The longest run a phone may send, counted as `listLimit.ts` counts: each point is a list
  // item holding four, each pause one holding two, and each still stretch (37k) as a pause. A run's heart
  // rate (37f-i), on its save alone, is one a second at most, each a list item holding two.
  const RUN_LIST_ITEMS_MOST = RUN_MAX_POINTS * 5 + RUN_MAX_PAUSES * 3 * 2;
  const SAVE_RUN_LIST_ITEMS_MOST = RUN_LIST_ITEMS_MOST + RUN_MAX_POINTS * 3;
  // A run's body has about twenty names in all: one made of names no run has is refused from its text, before it is parsed
  // (the two extra passes over watch data, security H1: 4 MiB of them held the server a third of a second).
  const RUN_OBJECT_MEMBERS_MOST = 64;
  const runLimit = createDualRateLimit({
    name: "geo_run_save",
    max: 10,
    ipMax: null,
    windowMs: 60 * 1000,
    identifier: (req) => req.authUser?.id ?? null,
    redis: deps.redis,
  });
  // New runs a day for a person (the two extra passes over running, security L1): nobody records more, and ten a minute
  // was 14,400 a day, about 530 MB of one account's runs. A run sent again is answered before it and is not counted, and
  // one the server was too busy for is refused before it.
  const runDayLimit = createDualRateLimit({
    name: "geo_run_day",
    max: RUNS_A_DAY_MOST,
    ipMax: null,
    windowMs: 24 * 60 * 60 * 1000,
    identifier: (req) => req.authUser?.id ?? null,
    redis: deps.redis,
    message: `You have saved ${String(RUNS_A_DAY_MOST)} runs today. Your run is kept on this phone and saved tomorrow.`,
  });
  // Twelve hours of points at one a second is about 2 MB of JSON, and their heart rate about 0.7 MB more;
  // anything past this is refused before it is read, and so is a stranger's or one past the limit: both
  // run before the body.
  app.post(
    "/v1/geo/runs",
    {
      onRequest: [app.authenticate, runLimit],
      onResponse: turnBackHook,
      onRequestAbort: turnBackHook,
      bodyLimit: 4 * 1024 * 1024,
      config: { listItemsMost: SAVE_RUN_LIST_ITEMS_MOST, objectMembersMost: RUN_OBJECT_MEMBERS_MOST, beforeRead: takeRunTurn },
    },
    async (req, reply) => {
      // A run sent again is answered from the row before its points are read or worked out: a
      // repeat costs the server a lookup, never the maths (round one of 37a, H2).
      const key = req.headers["idempotency-key"];
      if (typeof key === "string" && UUID.test(key)) {
        // A repeat needs no maths: the turn goes back the moment it is known, before its streak and XP are worked out.
        const already = await service.savedRunIfAny({ ...readDeps, log: req.log, repeat: () => {
          giveRunTurnBack(req);
        } }, authedUserId(req), key);
        if (already === "removed") return runDeleted(req, reply);
        if (already !== null) return await reply.status(200).send({ status: "duplicate", run: already });
      }
      const input = parse(saveRunRequestSchema, req.body, req, reply);
      if (input === null) return;
      // The run's own id is its Idempotency-Key (as a workout's is): a mismatch is a broken phone.
      if (req.headers["idempotency-key"] !== input.runId) {
        return reply.status(400).send({
          error: "idempotency_key_mismatch",
          message: "Idempotency-Key header must equal body runId",
          requestId: req.id,
        });
      }
      await runDayLimit(req, reply);
      if (reply.sent) return reply;
      try {
        const saved = await service.saveRun({ sql: deps.sql, now: () => new Date(), heights, work, mathsDone: () => {
          giveRunTurnBack(req);
        }, log: app.log }, authedUserId(req), input);
        return await reply.status(saved.status === "created" ? 201 : 200).send(saved);
      } catch (err) {
        // Another person's run id is answered as every other run route answers it (security L5).
        if (err instanceof ForeignRunError) return runNotFound(req, reply);
        if (err instanceof service.RemovedRunError) return runDeleted(req, reply);
        throw err;
      }
    },
  );

  // ── a run from another app, through Health Connect (ROADMAP 40a) ───────────────
  // A run a watch's app put into Health Connect, brought in by the phone. A first connect brings in up to 30 days of runs
  // one after another, so these have limits of their own, apart from the runs recorded in KWAZO: thirty a minute and
  // APP_RUNS_A_DAY_MOST new ones a day for a person, never by address. Sent again, it is answered from its row first, as
  // a run recorded in KWAZO is, and not counted.
  const appRunLimit = createDualRateLimit({
    name: "geo_app_run_save",
    max: 30,
    ipMax: null,
    windowMs: 60 * 1000,
    identifier: (req) => req.authUser?.id ?? null,
    redis: deps.redis,
  });
  // Counts only the runs kept, as gym workouts' does: a second app's copy, or one refused, gives its turn back, so a
  // person whose watch's app and Strava both write to Health Connect is not stopped at fifty (40f, L1 and L11).
  const appRunDayOptions = {
    name: "geo_app_run_day",
    max: APP_RUNS_A_DAY_MOST,
    ipMax: null,
    windowMs: 24 * 60 * 60 * 1000,
    identifier: (req: FastifyRequest) => req.authUser?.id ?? null,
    redis: deps.redis,
    message: `You have brought in ${String(APP_RUNS_A_DAY_MOST)} runs from other apps today. The rest come in tomorrow.`,
  };
  const appRunDayLimit = createDualRateLimit(appRunDayOptions);
  // Every new run sent, kept or not, never given back: a copy costs the server the same maths as a run it keeps.
  const appRunSendsLimit = createDualRateLimit({
    ...appRunDayOptions,
    name: "geo_app_run_sends",
    max: APP_RUN_SENDS_A_DAY_MOST,
    message: "Too many runs from other apps were sent today. The rest come in tomorrow.",
  });
  app.post(
    "/v1/geo/runs/from-app",
    {
      onRequest: [app.authenticate, appRunLimit],
      onResponse: turnBackHook,
      onRequestAbort: turnBackHook,
      bodyLimit: 4 * 1024 * 1024,
      config: { listItemsMost: SAVE_RUN_LIST_ITEMS_MOST, objectMembersMost: RUN_OBJECT_MEMBERS_MOST, beforeRead: takeRunTurn },
    },
    async (req, reply) => {
      const key = req.headers["idempotency-key"];
      if (typeof key === "string" && UUID.test(key)) {
        const already = await service.savedRunIfAny({ ...readDeps, log: req.log, repeat: () => {
          giveRunTurnBack(req);
        } }, authedUserId(req), key);
        if (already === "removed") return runDeleted(req, reply);
        if (already !== null) return await reply.status(200).send({ status: "duplicate", run: already });
      }
      const input = parse(saveAppRunRequestSchema, req.body, req, reply);
      if (input === null) return;
      if (req.headers["idempotency-key"] !== input.runId) {
        return reply.status(400).send({
          error: "idempotency_key_mismatch",
          message: "Idempotency-Key header must equal body runId",
          requestId: req.id,
        });
      }
      const turnedAway = async (limit: typeof appRunDayLimit): Promise<boolean> => {
        await limit(req, reply);
        return reply.sent;
      };
      if (await turnedAway(appRunDayLimit)) return reply;
      if (await turnedAway(appRunSendsLimit)) {
        await giveBackRateLimit(appRunDayOptions, req);
        return reply;
      }
      try {
        const saved = await service.saveAppRun({ sql: deps.sql, now: () => new Date(), heights, work, mathsDone: () => {
          giveRunTurnBack(req);
        }, log: app.log }, authedUserId(req), input);
        if (saved.status !== "created") await giveBackRateLimit(appRunDayOptions, req);
        return await reply.status(saved.status === "created" ? 201 : 200).send(saved);
      } catch (err) {
        await giveBackRateLimit(appRunDayOptions, req);
        if (err instanceof ForeignRunError) return runNotFound(req, reply);
        if (err instanceof service.RemovedRunError) return runDeleted(req, reply);
        if (err instanceof service.AppRunRefusedError) {
          return reply.status(422).send({ error: "not_a_run", reason: err.reason, message: APP_RUN_REFUSED[err.reason], requestId: req.id });
        }
        throw err;
      }
    },
  );

  // ── a watch run's map, asked for on its page (ROADMAP 40a-ii) ─────────────────
  // The person pressed Show map on a run brought in from Health Connect with no route, and allowed it in Android's own
  // box: the phone sends the run again whole, with its route. Ten a minute for a person, never by address: one press
  // each, and a map waiting on the phone is sent again on the next look. The body is a run's, so it takes the run's turn
  // and is counted as a saved run is.
  const routeLimit = createDualRateLimit({
    name: "geo_run_route",
    max: 10,
    ipMax: null,
    windowMs: 60 * 1000,
    identifier: (req) => req.authUser?.id ?? null,
    redis: deps.redis,
  });
  app.put<{ Params: { id: string } }>(
    "/v1/geo/runs/:id/route",
    {
      onRequest: [app.authenticate, routeLimit],
      onResponse: turnBackHook,
      onRequestAbort: turnBackHook,
      bodyLimit: 4 * 1024 * 1024,
      config: { listItemsMost: SAVE_RUN_LIST_ITEMS_MOST, objectMembersMost: RUN_OBJECT_MEMBERS_MOST, beforeRead: takeRunTurn },
    },
    async (req, reply) => {
      if (!UUID.test(req.params.id)) return runNotFound(req, reply);
      const input = parse(appRunRouteRequestSchema, req.body, req, reply);
      if (input === null) return;
      if (input.runId !== req.params.id) return reply.status(400).send({ error: "run_id_mismatch", message: "Body runId must equal the run in the path", requestId: req.id });
      try {
        const added = await service.addAppRunRoute({ sql: deps.sql, now: () => new Date(), heights, work, mathsDone: () => {
          giveRunTurnBack(req);
        }, log: app.log }, authedUserId(req), req.params.id, input);
        if (added === null) return await runNotFound(req, reply);
        return await reply.send(added);
      } catch (err) {
        if (err instanceof service.AppRunRouteRefusedError) {
          return reply.status(422).send({ error: "route_not_added", reason: err.reason, message: APP_RUN_ROUTE_REFUSED[err.reason], requestId: req.id });
        }
        throw err;
      }
    },
  );

  // ── a run's elevation gain before it is saved (ROADMAP 37b-ii) ────────────────
  // The summary asks with the points it will save. Nothing is kept or logged: the answer is a number.
  // Ten a minute for a person, as saving is, never by address.
  const climbLimit = createDualRateLimit({
    name: "geo_run_climb",
    max: 10,
    ipMax: null,
    windowMs: 60 * 1000,
    identifier: (req) => req.authUser?.id ?? null,
    redis: deps.redis,
  });
  app.post(
    "/v1/geo/runs/climb",
    {
      onRequest: [app.authenticate, climbLimit],
      onResponse: turnBackHook,
      onRequestAbort: turnBackHook,
      bodyLimit: 3 * 1024 * 1024,
      config: { listItemsMost: RUN_LIST_ITEMS_MOST, objectMembersMost: RUN_OBJECT_MEMBERS_MOST, beforeRead: takeRunTurn },
    },
    async (req, reply) => {
      const input = parse(runClimbRequestSchema, req.body, req, reply);
      if (input === null) return;
      return await reply.send({ climb: await service.askClimb({ sql: deps.sql, heights, work, mathsDone: () => {
          giveRunTurnBack(req);
        } }, input, authedUserId(req)) });
    },
  );

  // ── the map under a run (ROADMAP 37b-i) ────────────────────────────────────
  // The same answer for everyone, worked out at start: no database, nothing about the person.
  const map = { map: mapSourceFor(deps.config) };
  app.get("/v1/geo/map", { preHandler: [app.authenticate] }, async (_req, reply) => reply.send(map));

  // ── runs (read) ────────────────────────────────────────────────────────────

  app.get("/v1/geo/runs", { preHandler: [app.authenticate] }, async (req, reply) => {
    const q = parse(runListQuerySchema, req.query, req, reply);
    if (q === null) return;
    const cursor = cursorDecode(q.cursor);
    if (q.cursor !== undefined && cursor === null) {
      return reply.status(400).send({ error: "validation_error", message: "cursor: invalid", requestId: req.id });
    }
    const page = await service.listRuns(readDeps, authedUserId(req), q.limit, cursor, q.upTo ?? null, await floorOf(req));
    return reply.send({
      items: page.items,
      nextCursor: page.next === null ? null : cursorEncode({ at: page.next.startedAt, id: page.next.id }),
      months: page.months,
      total: page.total,
    });
  });

  // ── Your runs (ROADMAP 37c-i): the calendar's month, a run changed or deleted ─────────────────
  app.get("/v1/geo/runs/days", { preHandler: [app.authenticate] }, async (req, reply) => {
    const q = parse(runDaysQuerySchema, req.query, req, reply);
    if (q === null) return;
    return reply.send(await service.runCalendar(readDeps, authedUserId(req), q.month, await floorOf(req)));
  });

  // ── Running records (ROADMAP 37c-ii): the person's own, from their own runs ──────────────────
  app.get("/v1/geo/runs/records", { preHandler: [app.authenticate] }, async (req, reply) =>
    reply.send(await service.runRecords(readDeps, authedUserId(req), await floorOf(req))),
  );

  // ── What an indoor run's steps are measured with (ROADMAP 37q): the person's own height and treadmill runs ──
  app.get("/v1/geo/runs/step-length", { preHandler: [app.authenticate] }, async (req, reply) =>
    reply.send({ stepLength: await service.stepLength(readDeps, authedUserId(req)) }),
  );

  app.get<{ Params: { id: string } }>("/v1/geo/runs/:id", { preHandler: [app.authenticate] }, async (req, reply) => {
    if (!UUID.test(req.params.id)) return runNotFound(req, reply);
    const run = await service.getRun(readDeps, authedUserId(req), req.params.id);
    return run === null ? runNotFound(req, reply) : reply.send({ run });
  });

  // Thirty changes or deletes a minute for a person, wherever they are (never by address: a gym's
  // members share one).
  const changeLimit = createDualRateLimit({
    name: "geo_run_change",
    max: 30,
    ipMax: null,
    windowMs: 60 * 1000,
    identifier: (req) => req.authUser?.id ?? null,
    redis: deps.redis,
  });

  app.patch<{ Params: { id: string } }>("/v1/geo/runs/:id", { preHandler: [app.authenticate, changeLimit] }, async (req, reply) => {
    if (!UUID.test(req.params.id)) return runNotFound(req, reply);
    const input = parse(changeRunRequestSchema, req.body, req, reply);
    if (input === null) return;
    const run = await service.changeRun(readDeps, authedUserId(req), req.params.id, input);
    return run === null ? runNotFound(req, reply) : reply.send({ run });
  });

  app.delete<{ Params: { id: string } }>("/v1/geo/runs/:id", { preHandler: [app.authenticate, changeLimit] }, async (req, reply) => {
    if (!UUID.test(req.params.id)) return runNotFound(req, reply);
    const deleted = await service.deleteRun({ ...readDeps, log: req.log }, authedUserId(req), req.params.id);
    return deleted ? reply.status(204).send() : runNotFound(req, reply);
  });

  // ── The run plan (ROADMAP 37d-i): the person's own answers and the plan from them ─────────────
  const planDeps = { sql: deps.sql, now: overrides.now ?? (() => new Date()) };
  // gyms=1: an app that shows a gym's run plan (37w); only its read marks a plan as reached. null: refused, 400 sent.
  const showsGyms = (req: FastifyRequest, reply: FastifyReply): boolean | null => {
    const q = parse(runPlanQuerySchema, req.query, req, reply);
    return q === null ? null : q.gyms === "1";
  };
  app.get("/v1/geo/run-plan", { preHandler: [app.authenticate] }, async (req, reply) => {
    const canShow = showsGyms(req, reply);
    if (canShow === null) return;
    return reply.send(await service.runPlan(planDeps, authedUserId(req), canShow));
  });

  // Making or changing a run plan is KWAZO Pro's (ROADMAP 21e-iii); the read above answers a free
  // person with the lock itself, after Safe mode.
  const pro = proOnly({ sql: deps.sql, redis: deps.redis });

  // The whole answers each time: a PUT sent twice leaves the same row.
  app.put("/v1/geo/run-plan", { preHandler: [app.authenticate, pro, changeLimit] }, async (req, reply) => {
    const canShow = showsGyms(req, reply);
    if (canShow === null) return;
    const answers = parse(runPlanAnswersSchema, req.body, req, reply);
    if (answers === null) return;
    return reply.send(await service.setRunPlan(planDeps, authedUserId(req), answers, canShow));
  });

  // Suggested, My plan (ROADMAP 37d-iii-b) or a gym's plan (37w), the person's own only.
  app.put("/v1/geo/run-plan/choice", { preHandler: [app.authenticate, pro, changeLimit] }, async (req, reply) => {
    const canShow = showsGyms(req, reply);
    if (canShow === null) return;
    const input = parse(putRunChoiceRequestSchema, req.body, req, reply);
    if (input === null) return;
    return reply.send(await service.setRunChoice(planDeps, authedUserId(req), input, canShow));
  });

  // The person's own week, the whole of it each time: a PUT sent twice leaves the same row.
  app.put("/v1/geo/run-plan/own", { preHandler: [app.authenticate, pro, changeLimit] }, async (req, reply) => {
    const canShow = showsGyms(req, reply);
    if (canShow === null) return;
    const input = parse(putOwnRunPlanRequestSchema, req.body, req, reply);
    if (input === null) return;
    return reply.send(await service.setOwnRunPlan(planDeps, authedUserId(req), input.days, canShow));
  });

  // The maximum heart rate the five heart rate zones are worked from (ROADMAP 37f-ii-a), the person's own only.
  app.get("/v1/geo/heart-max", { preHandler: [app.authenticate] }, async (req, reply) => reply.send(await service.heartMax(readDeps, authedUserId(req))));

  // The person's own maximum, or null for the one from their age: a PUT sent twice leaves the same row.
  app.put("/v1/geo/heart-max", { preHandler: [app.authenticate, changeLimit] }, async (req, reply) => {
    const input = parse(putHeartMaxRequestSchema, req.body, req, reply);
    if (input === null) return;
    return reply.send(await service.setHeartMax(planDeps, authedUserId(req), input.own));
  });
}
