// THE PAGE A NEW SIGN-IN ALERT'S BUTTON OPENS (Kd, 2026-12-06; rulings/2026-12-06-new-sign-in-alert.md). No sign-in:
// the token is the whole request, in the body, and names one alert of one account and nothing else. Opening the page
// changes nothing; only its own No signs the account out, so a mail program that opens links by itself cannot.
// Limited by the link and by the internet address, as the owner alert's page is.
//   POST /v1/sign-in-alert/read   when, the device and how it signed in
//   POST /v1/sign-in-alert/stop   sign the account out of KWAZO everywhere, once, and forget that browser
import { createHash } from "node:crypto";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { Sql } from "postgres";
import { SIGN_IN_ALERT_WORDS, signInAlertLinkRequestSchema, signInAlertPageSchema, type SignInAlertPage } from "@app/shared";
import type { RedisLike } from "../../redis.js";
import { createDualRateLimit } from "../auth/rateLimit.js";
import { sha256Hex } from "../auth/tokens.js";
import * as repo from "./repo.js";

const HOUR_MS = 60 * 60 * 1000;

/** The page, from an alert: open, done (when), or closed. A link past its days shows nothing of the sign-in. The
 *  account is named by the address the email went to, never the one it has now: whoever holds an old mailbox learns
 *  nothing new from its link. */
function pageOf(alert: repo.AlertRow, justNow: boolean): SignInAlertPage | null {
  if (alert.sentTo === null || !alert.active) return null;
  if (!justNow && !alert.live) return { state: "closed", reason: "expired" };
  const facts = { account: alert.sentTo, at: alert.at.toISOString(), device: alert.device, method: alert.method, client: alert.client, newDevice: repo.aboutANewDevice(alert) };
  if (alert.stoppedAt === null) return signInAlertPageSchema.parse({ state: "open", ...facts });
  return signInAlertPageSchema.parse({ state: "done", ...facts, stoppedAt: alert.stoppedAt.toISOString(), justNow });
}

export function registerSignInAlertRoutes(app: FastifyInstance, deps: { sql: Sql; redis: RedisLike }): void {
  const byLink = (req: FastifyRequest): string | null => {
    const token = (req.body as { token?: unknown } | null | undefined)?.token;
    return typeof token === "string" ? createHash("sha256").update(token, "utf8").digest("hex") : null;
  };
  const readLimit = createDualRateLimit({ name: "sign_in_alert_read", max: 60, ipMax: 600, windowMs: HOUR_MS, identifier: byLink, redis: deps.redis });
  const stopLimit = createDualRateLimit({ name: "sign_in_alert_stop", max: 20, ipMax: 200, windowMs: HOUR_MS, identifier: byLink, redis: deps.redis });

  const notValid = (req: FastifyRequest, reply: FastifyReply) =>
    reply
      .status(404)
      .header("cache-control", "no-store")
      .send({ error: "link_not_valid", message: `${SIGN_IN_ALERT_WORDS.notValidTitle}. ${SIGN_IN_ALERT_WORDS.notValid}`, requestId: req.id });
  const parsed = (req: FastifyRequest, reply: FastifyReply): string | null => {
    const input = signInAlertLinkRequestSchema.safeParse(req.body);
    if (input.success) return input.data.token;
    // A token that is not one of ours reads as one we do not know: nothing about its shape is told.
    void notValid(req, reply);
    return null;
  };

  app.post("/v1/sign-in-alert/read", { preHandler: [readLimit] }, async (req, reply) => {
    const token = parsed(req, reply);
    if (token === null) return;
    const alert = await repo.readLink(deps.sql, sha256Hex(token));
    const page = alert === null ? null : pageOf(alert, false);
    if (page === null) return notValid(req, reply);
    return reply.status(200).header("cache-control", "no-store").send(page);
  });

  app.post("/v1/sign-in-alert/stop", { preHandler: [stopLimit] }, async (req, reply) => {
    const token = parsed(req, reply);
    if (token === null) return;
    const stopped = await repo.stop(deps.sql, sha256Hex(token));
    if (stopped.kind === "unknown") return notValid(req, reply);
    if (stopped.kind === "closed") return reply.status(409).header("cache-control", "no-store").send({ state: "closed", reason: "expired" } satisfies SignInAlertPage);
    const page = pageOf(stopped.alert, stopped.justNow);
    if (page === null) return notValid(req, reply);
    return reply.status(200).header("cache-control", "no-store").send(page);
  });
}
