// A CLOSED BUSINESS ANSWERS NOBODY (ROADMAP Stage 2 item 14b; Kd, 2026-12-30, rulings/2026-12-30-14b.md). Every address of one
// business begins `/v1/orgs/:gymId`, and this one gate stands behind the checks of each, last before its handler, however many are
// added later: while Kd has the business closed, its staff are told so and everybody else, its members too, reads the not-found of
// a business that is not theirs. What is not under those addresses asks `gyms.status` itself (`gymHasLivePlan`, the plan a member
// gets, the front desk's own device, the public pages, the worker's emails, charges and notifications).
import type { FastifyInstance, FastifyReply, FastifyRequest, RouteOptions } from "fastify";
import type { Sql } from "postgres";
import { z } from "zod";
import { BUSINESS_CLOSED_MESSAGE, closeReasonSchema, type OrgClosureResponse } from "@app/shared";
import type { RedisLike } from "../../redis.js";
import { createDualRateLimit } from "../auth/rateLimit.js";
import { ORG_NOT_FOUND_MESSAGE, OrgsError } from "./service.js";
import * as repo from "./closedGateRepo.js";

const ONE_BUSINESS = "/v1/orgs/:gymId";
/** The one address a closed business's staff still read: when it was closed, and why. */
const CLOSURE_URL = `${ONE_BUSINESS}/closure`;

/** The business an address names, whatever else it names (a lead, a class): never the strict shape a handler reads its own with,
 *  which would leave every such address open. */
const businessOf = (req: FastifyRequest): string | null => z.object({ gymId: z.uuid() }).safeParse(req.params).data?.gymId ?? null;

const notTheirs = () => new OrgsError(404, "org_not_found", ORG_NOT_FOUND_MESSAGE);

/** Called before any address is added, so that it is behind them all. */
export function registerClosedGate(app: FastifyInstance, deps: { sql: Sql }): void {
  const gate = async (req: FastifyRequest): Promise<void> => {
    const gymId = businessOf(req);
    if (gymId === null) return; // no business has such an id: the handler's own refusal
    if (!(await repo.isClosed(deps.sql, gymId))) return;
    const userId = req.authUser?.id;
    if (userId !== undefined && (await repo.worksThere(deps.sql, gymId, userId))) throw new OrgsError(409, "org_archived", BUSINESS_CLOSED_MESSAGE);
    throw notTheirs();
  };
  app.addHook("onRoute", (route: RouteOptions) => {
    if ((route.url !== ONE_BUSINESS && !route.url.startsWith(`${ONE_BUSINESS}/`)) || route.url === CLOSURE_URL) return;
    const own = route.preHandler === undefined ? [] : Array.isArray(route.preHandler) ? route.preHandler : [route.preHandler];
    route.preHandler = [...own, gate];
  });
}

export function registerClosureRoute(app: FastifyInstance, deps: { sql: Sql; redis: RedisLike }): void {
  const limit = createDualRateLimit({ name: "org_closure", max: 120, ipMax: 600, windowMs: 60 * 1000, identifier: (req) => req.authUser?.id ?? null, redis: deps.redis });
  app.get(CLOSURE_URL, { preHandler: [app.authenticate, limit] }, async (req: FastifyRequest, reply: FastifyReply) => {
    const gymId = businessOf(req);
    const userId = req.authUser?.id;
    if (gymId === null || userId === undefined || !(await repo.worksThere(deps.sql, gymId, userId))) throw notTheirs();
    const row = await repo.closureOf(deps.sql, gymId);
    if (row === null) throw notTheirs();
    const body: OrgClosureResponse = { closedAt: row.closedAt.toISOString(), reason: row.reason === null ? null : closeReasonSchema.parse(row.reason) };
    return reply.header("cache-control", "no-store").status(200).send(body);
  });
}
