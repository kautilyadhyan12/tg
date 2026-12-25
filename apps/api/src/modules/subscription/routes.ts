// A person's own subscription (ROADMAP Stage 5 21e-ii; spec Part 5 §5.4, Part 6 §7). Route order: authenticate,
// then the person's own limit, then the handler. Both routes read the signed-in person alone, by their id: no
// body, no id in the address, nothing a caller can point at somebody else.
//
// `POST /v1/subscription/check`: right after a purchase or a restore on the phone, the server asks RevenueCat for
// the person's record itself and writes it through the one rule (`storePlans`), so the plan shows in seconds rather
// than when RevenueCat's message arrives. The phone's word that it bought is never believed.
//
// `POST /v1/subscription/store-id`: the id the phone names the person by to RevenueCat, asked for when they open
// something the app sells (21e-v). Theirs alone: no other route or page sends it. Safe to call twice.
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { Sql } from "postgres";
import type { RedisLike } from "../../redis.js";
import { createDualRateLimit } from "../auth/rateLimit.js";
import { makeStoreId, storeIdOf } from "../storePlans/repo.js";
import { applyStorePlan, type StorePlanDeps } from "../storePlans/service.js";
import { subscriptionView } from "./service.js";

/** A person checks after each purchase or restore, and again from "Check again": ten a minute is room for that,
 *  and each one is a call to RevenueCat. */
export const CHECK_LIMIT = { max: 10, windowMs: 60_000 } as const;

/** The phone keeps the id once it has it, so it asks once; room for a page opened again and again without a signal. */
export const STORE_ID_LIMIT = { max: 30, windowMs: 60_000 } as const;

export function registerSubscriptionRoutes(
  app: FastifyInstance,
  deps: { sql: Sql; redis: RedisLike; storePlans: StorePlanDeps | null },
): void {
  const userIdOf = (req: FastifyRequest): string => {
    const id = req.authUser?.id;
    if (id === undefined) throw new Error("authenticate preHandler did not run");
    return id;
  };

  app.get("/v1/subscription", { preHandler: [app.authenticate] }, async (req, reply) => {
    return reply.status(200).header("cache-control", "no-store").send(await subscriptionView(deps.sql, userIdOf(req)));
  });

  const storeIdLimit = createDualRateLimit({
    name: "subscription_store_id",
    max: STORE_ID_LIMIT.max,
    ipMax: null,
    windowMs: STORE_ID_LIMIT.windowMs,
    identifier: (req) => req.authUser?.id ?? null,
    redis: deps.redis,
    message: "Please wait a minute, then try again.",
  });
  app.post("/v1/subscription/store-id", { preHandler: [app.authenticate, storeIdLimit] }, async (req, reply) => {
    return reply.status(200).header("cache-control", "no-store").send({ storeId: await makeStoreId(deps.sql, userIdOf(req)) });
  });

  const checkLimit = createDualRateLimit({
    name: "subscription_check",
    max: CHECK_LIMIT.max,
    // Keyed on the person alone: a business's members share its wi-fi.
    ipMax: null,
    windowMs: CHECK_LIMIT.windowMs,
    identifier: (req) => req.authUser?.id ?? null,
    redis: deps.redis,
    message: "Please wait a minute, then check again.",
  });
  app.post("/v1/subscription/check", { preHandler: [app.authenticate, checkLimit] }, async (req, reply) => {
    const userId = userIdOf(req);
    if (deps.storePlans === null) {
      return reply.status(503).send({ error: "store_plans_off", message: "Purchases can't be checked right now. Please try again later.", requestId: req.id });
    }
    // Somebody with no store id never opened anything the app sells: RevenueCat does not know them, and asking would
    // make it a customer of them (21e-v). Only a record first known by this person's own id, or one they already hold,
    // is theirs here: the phone names them to RevenueCat by their id before anything else, and a record nobody holds
    // waits for its buyer's message.
    const storeId = await storeIdOf(deps.sql, userId);
    const outcome = storeId === null ? "unchanged" : await applyStorePlan(deps.storePlans, storeId, { mayClaim: false });
    const view = await subscriptionView(deps.sql, userId);
    return reply
      .status(200)
      .header("cache-control", "no-store")
      .send({ view, read: outcome === "unreachable" || outcome === "unreadable" || outcome === "wait" ? "pending" : "read" });
  });
}
