// P2.4 — entitlements route (thin, R7.1; DECISIONS GAP-3). R3.3: authn →
// handler. Self-keyed (R3.2); values are server-resolved — the response is a
// display hint, enforcement stays server-side (R3.1).
import type { FastifyInstance } from "fastify";
import type { Sql } from "postgres";
import type { RedisLike } from "../../redis.js";
import { historyGate } from "./history.js";
import { getEntitlements, shownEntitlements } from "./service.js";

export function registerEntitlementRoutes(
  app: FastifyInstance,
  deps: { sql: Sql; redis: RedisLike },
): void {
  app.get("/v1/entitlements/me", { preHandler: [app.authenticate] }, async (req, reply) => {
    const userId = req.authUser?.id;
    if (userId === undefined) throw new Error("authenticate preHandler did not run");
    const [me, gate] = await Promise.all([getEntitlements(deps, userId), historyGate(deps, userId)]);
    // When the plan's days begin, as the reads count them (21e-iv-a review, L2): the phone marks an older day by it, never by
    // its own clock, whose zone may not be the one the server counts in.
    // Each limit as the person is shown it: a business's trial is named by its kind, never by its ids (4a-i review, L2).
    return reply.status(200).send({ ...shownEntitlements(me), history_from: gate.floor === null ? null : gate.floor.toISOString() });
  });
}
