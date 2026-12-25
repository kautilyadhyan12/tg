// RevenueCat's webhook (ROADMAP Stage 5 21e-i; CLAUDE.md §4's webhook rule): verify the HMAC
// signature on the RAW body, keep the event once by RevenueCat's own id ("Retries reuse the same
// id"), answer 200 at once ("defer processing until after the response has been sent"), and leave
// the rest to the worker, which asks RevenueCat for each person's plan before anything changes.
//
// Kept: the event's type and our people it names. Never kept or logged: prices, the country, the
// store's transaction ids, the person's attributes (an email among them, RevenueCat's samples show).
import { revenueCatWebhookBodySchema, storeIdSchema, storeIdsNamed } from "@app/shared";
import type { FastifyInstance } from "fastify";
import type { Sql } from "postgres";
import * as webhooks from "../webhooks/repo.js";
import {
  REVENUECAT_SIGNATURE_HEADER,
  REVENUECAT_SIGNATURE_TOLERANCE_SECONDS,
  revenueCatSignatureTime,
  verifyRevenueCatSignature,
} from "./signature.js";

export const REVENUECAT_WEBHOOK_PATH = "/v1/webhooks/revenuecat";

/** Messages of a purchase made now: their `app_user_id` ("last seen App User ID") is the one who made it. */
const PURCHASES_MADE_NOW = new Set(["INITIAL_PURCHASE", "NON_RENEWING_PURCHASE"]);

/** How many people one kept event names: a message naming more is kept as several, so that one message never holds the
 *  worker for longer than this many questions (21e-v). RevenueCat's own name one person, or a transfer's two. */
export const PEOPLE_AN_EVENT = 10;

/** RevenueCat's bodies are a few kilobytes; this leaves room and no more. */
const BODY_LIMIT = 64 * 1024;

export function registerStorePlanRoutes(
  app: FastifyInstance,
  deps: { sql: Sql; webhookSecret: string | undefined; nowSeconds: () => number },
): void {
  void app.register((scope, _options, done) => {
    // The signature is over the bytes as sent, so nothing may parse them first.
    scope.removeAllContentTypeParsers();
    scope.addContentTypeParser("*", { parseAs: "buffer", bodyLimit: BODY_LIMIT }, (_req, body, next) => {
      next(null, body);
    });
    // A request with no signature of RevenueCat's shape, or one signed outside the window, is
    // refused before its body is read.
    scope.addHook("onRequest", async (req, reply) => {
      const header = req.headers[REVENUECAT_SIGNATURE_HEADER];
      const t = revenueCatSignatureTime(typeof header === "string" ? header : undefined);
      if (t === null || Math.abs(deps.nowSeconds() - t) > REVENUECAT_SIGNATURE_TOLERANCE_SECONDS) {
        await reply.status(401).send();
      }
    });

    scope.post(
      REVENUECAT_WEBHOOK_PATH,
      // RevenueCat delivers from a few addresses; an unsigned request costs one HMAC.
      { config: { rateLimit: { max: 1200, timeWindow: "1 minute" } } },
      async (req, reply) => {
        // Not set up: 503, so RevenueCat keeps the event and tries again later.
        if (deps.webhookSecret === undefined) return reply.status(503).send();
        const header = req.headers[REVENUECAT_SIGNATURE_HEADER];
        const body = req.body;
        if (typeof header !== "string" || !Buffer.isBuffer(body)) return reply.status(401).send();
        if (!verifyRevenueCatSignature(deps.webhookSecret, header, body, deps.nowSeconds())) return reply.status(401).send();

        let json: unknown;
        try {
          json = JSON.parse(body.toString("utf8"));
        } catch {
          json = null;
        }
        const parsed = revenueCatWebhookBodySchema.safeParse(json);
        if (!parsed.success) {
          req.log.warn({ event: "webhook.revenuecat_unreadable" }, "a signed RevenueCat webhook body did not parse");
          return reply.status(200).send();
        }
        const event = parsed.data.event;
        // The dashboard's test message, and any event that names nobody of ours (an anonymous
        // buyer, another app's ids): acknowledged, so RevenueCat does not send it again, and dropped.
        const storeIds = storeIdsNamed(event);
        if (event.type === "TEST" || storeIds.length === 0) {
          req.log.info({ event: "webhook.revenuecat_dropped", type: event.type }, "a RevenueCat event that names nobody of ours");
          return reply.status(200).send();
        }
        const buyer = PURCHASES_MADE_NOW.has(event.type) ? storeIdSchema.safeParse(event.app_user_id) : null;
        // Stopped part of the way, no 200 is sent, RevenueCat sends the message again, and what was kept stays kept once.
        for (let from = 0; from < storeIds.length; from += PEOPLE_AN_EVENT) {
          await webhooks.keepRevenueCatEvent(deps.sql, {
            eventId: from === 0 ? `evt:${event.id}` : `evt:${event.id}:${String(from)}`,
            payload: { type: event.type, storeIds: storeIds.slice(from, from + PEOPLE_AN_EVENT), ...(buyer?.success === true ? { buyer: buyer.data } : {}) },
          });
        }
        return reply.status(200).send();
      },
    );
    done();
  });
}
