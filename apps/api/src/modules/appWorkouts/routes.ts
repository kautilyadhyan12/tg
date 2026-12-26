// Gym workouts from a watch through Google Health Connect (ROADMAP Stage 5 item 40d). Order (CLAUDE.md §4): signed in,
// then the rate limit, then the handler. Every route reads and writes the signed-in person's own: the body and the path
// name no person, and somebody else's workout is the same 404 as one that does not exist.
import {
  APP_WORKOUTS_A_DAY_MOST,
  appWorkoutsQuerySchema,
  saveAppWorkoutRequestSchema,
  type AppWorkoutsList,
} from "@app/shared";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { Sql } from "postgres";
import type { RedisLike } from "../../redis.js";
import { createDualRateLimit, giveBackRateLimit } from "../auth/rateLimit.js";
import { historyGate } from "../entitlements/history.js";
import { parseOr400 } from "../orgs/posts/routes.js";
import * as repo from "./repo.js";
import { asAppWorkout, deleteAppWorkout, FutureWorkoutError, saveAppWorkout } from "./service.js";

export interface AppWorkoutRouteDeps {
  sql: Sql;
  redis: RedisLike;
  now?: () => Date;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const authedUserId = (req: FastifyRequest): string => {
  const id = req.authUser?.id;
  if (id === undefined) throw new Error("app.authenticate did not run");
  return id;
};

const notFound = (req: FastifyRequest, reply: FastifyReply) =>
  reply.status(404).send({ error: "not_found", message: "workout not found", requestId: req.id });

export function registerAppWorkoutRoutes(app: FastifyInstance, deps: AppWorkoutRouteDeps): void {
  const now = deps.now ?? (() => new Date());
  // A first Set up brings in up to 30 days of workouts one after another: thirty a minute and APP_WORKOUTS_A_DAY_MOST new
  // ones a day for a person, never by address (a gym's members share one). One sent again is answered before the day's
  // limit and is not counted.
  const saveLimit = createDualRateLimit({
    name: "app_workout_save",
    max: 30,
    ipMax: null,
    windowMs: 60 * 1000,
    identifier: (req) => req.authUser?.id ?? null,
    redis: deps.redis,
  });
  // Counts only the workouts kept: a send that keeps nothing (another app's copy, one deleted, one refused) gives its
  // turn back, so a person whose watch's app and Strava both write to Health Connect is not stopped at fifty (round
  // one, L2).
  const dayLimitOptions = {
    name: "app_workout_day",
    max: APP_WORKOUTS_A_DAY_MOST,
    ipMax: null,
    windowMs: 24 * 60 * 60 * 1000,
    identifier: (req: FastifyRequest) => req.authUser?.id ?? null,
    redis: deps.redis,
    message: `You have brought in ${String(APP_WORKOUTS_A_DAY_MOST)} workouts from other apps today. The rest come in tomorrow.`,
  };
  const dayLimit = createDualRateLimit(dayLimitOptions);
  const readLimit = createDualRateLimit({
    name: "app_workout_read",
    max: 120,
    ipMax: null,
    windowMs: 60 * 1000,
    identifier: (req) => req.authUser?.id ?? null,
    redis: deps.redis,
  });
  const deleteLimit = createDualRateLimit({
    name: "app_workout_delete",
    max: 30,
    ipMax: null,
    windowMs: 60 * 1000,
    identifier: (req) => req.authUser?.id ?? null,
    redis: deps.redis,
  });

  // The biggest real one (its most heart rates and pauses) is about 100 KB, with twelve names in all: a body of names the
  // route does not know is refused from its text, before it is parsed (the two extra passes over watch data, security H1).
  const save = { onRequest: [app.authenticate, saveLimit], bodyLimit: 256 * 1024, config: { objectMembersMost: 64 } };
  app.post("/v1/training/app-workouts", save, async (req, reply) => {
    const input = parseOr400(saveAppWorkoutRequestSchema, req.body, req, reply);
    if (input === null) return reply;
    // The body's id is read in lower case (`saveAppWorkoutRequestSchema`): the key is compared the same way (round one, L4).
    const key = req.headers["idempotency-key"];
    if (typeof key !== "string" || key.toLowerCase() !== input.workoutId) {
      return reply.status(400).send({ error: "idempotency_key_mismatch", message: "Idempotency-Key header must equal body workoutId", requestId: req.id });
    }
    const userId = authedUserId(req);
    // Sent again: answered from its row, and not counted against the day.
    const counted = !(await repo.answeredBefore(deps.sql, userId, input.workoutId));
    if (counted) {
      await dayLimit(req, reply);
      if (reply.sent) return reply;
    }
    const giveBack = async (): Promise<void> => {
      if (counted) await giveBackRateLimit(dayLimitOptions, req);
    };
    try {
      const saved = await saveAppWorkout({ sql: deps.sql, now, log: req.log }, userId, input);
      if (saved?.status !== "added") await giveBack();
      if (saved === null) return await notFound(req, reply);
      return await reply.status(saved.status === "added" ? 201 : 200).send(saved);
    } catch (err) {
      await giveBack();
      if (err instanceof FutureWorkoutError) {
        return reply.status(422).send({ error: "not_kept", message: "This workout begins more than a day from now.", requestId: req.id });
      }
      throw err;
    }
  });

  app.get("/v1/training/app-workouts", { onRequest: [app.authenticate, readLimit] }, async (req, reply) => {
    const query = parseOr400(appWorkoutsQuerySchema, req.query, req, reply);
    if (query === null) return reply;
    // The plan's read-gate (ROADMAP Stage 5 21e-iv-a), as the workouts' own history reads it.
    const { floor } = await historyGate({ sql: deps.sql, redis: deps.redis }, authedUserId(req));
    const rows = await repo.listAppWorkouts(deps.sql, authedUserId(req), query.limit, floor);
    const answer: AppWorkoutsList = { items: rows.map(asAppWorkout) };
    return reply.status(200).send(answer);
  });

  app.get<{ Params: { id: string } }>("/v1/training/app-workouts/:id", { onRequest: [app.authenticate, readLimit] }, async (req, reply) => {
    if (!UUID.test(req.params.id)) return notFound(req, reply);
    const row = await repo.getAppWorkout(deps.sql, authedUserId(req), req.params.id.toLowerCase());
    return row === null ? notFound(req, reply) : reply.status(200).send(asAppWorkout(row));
  });

  app.delete<{ Params: { id: string } }>("/v1/training/app-workouts/:id", { onRequest: [app.authenticate, deleteLimit] }, async (req, reply) => {
    if (!UUID.test(req.params.id)) return notFound(req, reply);
    const deleted = await deleteAppWorkout({ sql: deps.sql, now, log: req.log }, authedUserId(req), req.params.id.toLowerCase());
    return deleted ? reply.status(204).send() : notFound(req, reply);
  });
}
