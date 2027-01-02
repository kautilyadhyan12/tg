// THE PAGE AN OWNER ALERT'S BUTTON OPENS (Kd, 2026-12-04; rulings/2026-12-05-owner-alerts.md). No sign-in: the token is
// the whole request, in the body, and names one owner's email about one change and nothing else. Opening the page
// changes nothing; only its own button signs the person out, so a mail program that opens links by itself cannot.
// Limited by the link and by the internet address, as Undo this change's page is.
//   POST /v1/owner-alert/read   what was done (one change, or a summary's run), by whom, when and in which browser, and
//                               where to put it right
//   POST /v1/owner-alert/stop   sign that person out of KWAZO everywhere, once
import { createHash } from "node:crypto";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { Sql } from "postgres";
import { OWNER_ALERT_WORDS, ownerAlertLinkRequestSchema, ownerAlertPageSchema, type OwnerAlertPage } from "@app/shared";
import type { RedisLike } from "../../../redis.js";
import { createDualRateLimit } from "../../auth/rateLimit.js";
import { sha256Hex } from "../../auth/tokens.js";
import { getOrgById } from "../repo.js";
import { alertAbout } from "./about.js";
import * as repo from "./repo.js";

const HOUR_MS = 60 * 60 * 1000;

/** The page, from a link: open, done (by whom and when), or closed. */
async function pageOf(sql: Sql, link: repo.LinkRow, justNow: boolean): Promise<OwnerAlertPage | null> {
  const org = await getOrgById(sql, link.alert.gymId);
  if (org === null) return null;
  // Used or not: past its days, or held by somebody no longer an owner, a link shows nothing of the change. The press
  // that has just signed somebody out was made while it was neither (repo.stop checks both under its lock).
  if (!justNow && !link.live) return { state: "closed", reason: "expired" };
  if (!justNow && link.shut) return { state: "closed", reason: "no_access" };
  if (!justNow && !link.stillOwner) return { state: "closed", reason: "not_owner" };
  // What the email said: one change, or its summary's run.
  const about = await alertAbout(sql, org, link.alert);
  const facts = {
    business: org.name,
    gymSlug: org.slug,
    actor: link.alert.actorName === "" ? "Somebody" : link.alert.actorName,
    isYou: link.alert.actorUserId === link.ownerUserId,
    line: about.line,
    more: about.more,
    total: about.total,
    at: about.at.toISOString(),
    lastAt: about.lastAt === null ? null : about.lastAt.toISOString(),
    timeZone: org.timezone,
    browser: about.browser,
    putBack: about.putBack,
  };
  if (link.alert.stoppedAt === null) return ownerAlertPageSchema.parse({ state: "open", ...facts });
  return ownerAlertPageSchema.parse({
    state: "done",
    ...facts,
    // The reader pressed it: null. Another owner whose account is gone since: named as one.
    stoppedBy: link.alert.stoppedBy === link.ownerUserId ? null : link.alert.stoppedByName || "Another owner",
    stoppedAt: link.alert.stoppedAt.toISOString(),
    justNow,
  });
}

export function registerOwnerAlertRoutes(app: FastifyInstance, deps: { sql: Sql; redis: RedisLike }): void {
  const byLink = (req: FastifyRequest): string | null => {
    const token = (req.body as { token?: unknown } | null | undefined)?.token;
    return typeof token === "string" ? createHash("sha256").update(token, "utf8").digest("hex") : null;
  };
  const readLimit = createDualRateLimit({ name: "owner_alert_read", max: 60, ipMax: 600, windowMs: HOUR_MS, identifier: byLink, redis: deps.redis });
  const stopLimit = createDualRateLimit({ name: "owner_alert_stop", max: 20, ipMax: 200, windowMs: HOUR_MS, identifier: byLink, redis: deps.redis });

  const notValid = (req: FastifyRequest, reply: FastifyReply) =>
    reply.status(404).header("cache-control", "no-store").send({ error: "link_not_valid", message: `${OWNER_ALERT_WORDS.notValidTitle}. ${OWNER_ALERT_WORDS.notValid}`, requestId: req.id });
  const parsed = (req: FastifyRequest, reply: FastifyReply): string | null => {
    const input = ownerAlertLinkRequestSchema.safeParse(req.body);
    if (input.success) return input.data.token;
    // A token that is not one of ours reads as one we do not know: nothing about its shape is told.
    void notValid(req, reply);
    return null;
  };

  app.post("/v1/owner-alert/read", { preHandler: [readLimit] }, async (req, reply) => {
    const token = parsed(req, reply);
    if (token === null) return;
    const link = await repo.readLink(deps.sql, sha256Hex(token));
    const page = link === null ? null : await pageOf(deps.sql, link, false);
    if (page === null) return notValid(req, reply);
    return reply.status(200).header("cache-control", "no-store").send(page);
  });

  app.post("/v1/owner-alert/stop", { preHandler: [stopLimit] }, async (req, reply) => {
    const token = parsed(req, reply);
    if (token === null) return;
    const stopped = await repo.stop(deps.sql, sha256Hex(token));
    if (stopped.kind === "unknown") return notValid(req, reply);
    const page = await pageOf(deps.sql, stopped.link, stopped.kind === "done" && stopped.justNow);
    if (page === null) return notValid(req, reply);
    return reply.status(page.state === "closed" ? 409 : 200).header("cache-control", "no-store").send(page);
  });
}
