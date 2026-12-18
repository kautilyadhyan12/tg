// PAY ONLINE WHEN JOINING, FROM THE BUSINESS'S WEBSITE (ROADMAP Stage 2 item 29, Q7): public, no sign-in. The email is
// proved by a code behind the sign-in page's own walls (`codeDoor.ts`: the robot check, the address's hour, the day's
// ceiling, the wrong guesses, and the database's own day cap and resend gap for the address).
//
//   POST /v1/public/gyms/:slug/join/quote                  the line as this visitor would pay for it, and its agreement
//   POST /v1/public/gyms/:slug/join/code                   Email me a code
//   POST /v1/public/gyms/:slug/join/payments               Pay: Square's own page
//   GET  /v1/public/gyms/:slug/join/payments/:paymentId    back from Square's page: how it went
import { WEBSITE_JOIN_WORDS, sendCodeRequestSchema, websiteJoinPayRequestSchema, websiteJoinQuoteRequestSchema, type SendCodeResponse } from "@app/shared";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import type { AppConfig } from "../../../config.js";
import type { RedisLike } from "../../../redis.js";
import { createCodeDoor } from "../../auth/codeDoor.js";
import { RobotCheckNeeded } from "../../auth/codes.js";
import { AuthError, WrongGuessError } from "../../auth/errors.js";
import { createDualRateLimit } from "../../auth/rateLimit.js";
import type { LiveNewsSender } from "../../live/news.js";
import type { RobotCheck } from "../gymPage/robotCheck.js";
import { parseOr400 } from "../posts/routes.js";
import type { PaymentsDeps } from "./service.js";
import * as join from "./websiteJoin.js";
import { countJoinAsked } from "../gymPage/visits.js";

const HOUR_MS = 60 * 60 * 1000;
/** A whole gym on its own wi-fi is ONE internet address: 200 people joining in an hour (ROADMAP Stage 4 item 10) are all
 *  served. Each opens Join and sends a code (a price each, and once more for a new code: 3), presses Pay (once more after
 *  Square was out of reach: 2), and is asked about every 2 seconds for up to 90 once back (45). Pay needs a live code,
 *  and the code door has its own walls, so its hour can be the code door's own 500. */
export const WEBSITE_JOIN_PER_ADDRESS = { quote: 1000, pay: 500, check: 10_000 } as const;

const slugParamsSchema = z.object({ slug: z.string().regex(/^[a-z0-9-]{1,100}$/) }).strict();
const paymentParamsSchema = z.object({ slug: z.string().regex(/^[a-z0-9-]{1,100}$/), paymentId: z.uuid() }).strict();

export interface WebsiteJoinRouteDeps extends Omit<PaymentsDeps, "log"> {
  redis: RedisLike;
  news: LiveNewsSender;
  config: AppConfig;
  robotCheck: RobotCheck;
  sendCode: join.JoinCodeSender;
  pageAddress: (slug: string) => string;
}

export function registerWebsiteJoinRoutes(app: FastifyInstance, deps: WebsiteJoinRouteDeps): void {
  const joinDeps: join.WebsiteJoinDeps = {
    sql: deps.sql,
    square: deps.square,
    now: deps.now,
    log: app.log,
    config: deps.config,
    sendCode: deps.sendCode,
    pageAddress: deps.pageAddress,
    redis: deps.redis,
    ...(deps.agreementCopy === undefined ? {} : { agreementCopy: deps.agreementCopy }),
    ...(deps.invites === undefined ? {} : { invites: deps.invites }),
  };
  // By internet address alone: nobody is signed in. A household or a gym's wi-fi shares one, so each is far above what a
  // person joining does (a few looks, one press, a minute of asking how it went).
  const per = WEBSITE_JOIN_PER_ADDRESS;
  const quoteLimit = createDualRateLimit({ name: "website_join_quote", max: per.quote, ipMax: per.quote, windowMs: HOUR_MS, identifier: () => null, redis: deps.redis });
  const payLimit = createDualRateLimit({ name: "website_join_pay", max: per.pay, ipMax: per.pay, windowMs: HOUR_MS, identifier: () => null, redis: deps.redis });
  const checkLimit = createDualRateLimit({ name: "website_join_check", max: per.check, ipMax: per.check, windowMs: HOUR_MS, identifier: () => null, redis: deps.redis });
  const door = createCodeDoor({ config: deps.config, redis: deps.redis, robotCheck: deps.robotCheck });
  const gate = (limit: typeof quoteLimit, req: FastifyRequest, reply: FastifyReply) => async (): Promise<boolean> => {
    await limit(req, reply);
    return !reply.sent;
  };
  const url = "/v1/public/gyms/:slug/join";

  /** A payment page opened to join is an asked to join, from where the website was opened (Q5): once for each payment, however
   *  often Pay is pressed again for it. Never in the way of the payment: Redis down, or the count failing, counts nothing. */
  const countPaymentPage = async (req: FastifyRequest, slug: string, paymentId: string, from: unknown): Promise<void> => {
    try {
      if ((await deps.redis.setNx(`website_join_asked:${paymentId}`, 7 * 24 * 60 * 60, "1")) !== true) return;
      await countJoinAsked(deps.sql, slug, from, deps.now());
    } catch (err) {
      req.log.warn({ event: "website_visit.asked_not_counted", err }, "a join's visit was not counted");
    }
  };

  app.post(`${url}/quote`, async (req, reply) => {
    const params = parseOr400(slugParamsSchema, req.params, req, reply);
    if (params === null) return;
    const body = parseOr400(websiteJoinQuoteRequestSchema, req.body, req, reply);
    if (body === null) return;
    const quote = await join.quoteWebsiteJoin(joinDeps, params.slug, body, gate(quoteLimit, req, reply));
    if (quote === null) return;
    return reply.status(200).header("cache-control", "no-store").send(quote);
  });

  app.post(`${url}/code`, { preHandler: door.beforeSend }, async (req, reply) => {
    const params = parseOr400(slugParamsSchema, req.params, req, reply);
    if (params === null) return;
    const input = parseOr400(sendCodeRequestSchema, req.body, req, reply);
    if (input === null) return;
    let rules: Awaited<ReturnType<typeof join.sendWebsiteJoinCode>>;
    try {
      rules = await join.sendWebsiteJoinCode(joinDeps, params.slug, input.email, door.passedRobot(req) ? "passed" : "not_passed");
    } catch (err) {
      if (err instanceof RobotCheckNeeded) return door.askForRobot(req, reply);
      if (err instanceof AuthError && err.code === "code_limit") throw new AuthError(429, "code_limit", "You've asked for many codes today. Please try again tomorrow, or join at the front desk.", err.retryAfterSeconds);
      throw err;
    }
    await door.countSent();
    return reply.status(200).header("cache-control", "no-store").send({ message: WEBSITE_JOIN_WORDS.codeSent(input.email), ...rules } satisfies SendCodeResponse);
  });

  app.post(`${url}/payments`, { preHandler: [door.guessRoom] }, async (req, reply) => {
    const params = parseOr400(slugParamsSchema, req.params, req, reply);
    if (params === null) return;
    const body = parseOr400(websiteJoinPayRequestSchema, req.body, req, reply);
    if (body === null) return;
    let paid: Awaited<ReturnType<typeof join.payWebsiteJoin>>;
    try {
      paid = await join.payWebsiteJoin(joinDeps, params.slug, body, gate(payLimit, req, reply));
    } catch (err) {
      if (err instanceof WrongGuessError) await door.countWrongGuess(req);
      throw err;
    }
    if (paid === null) return;
    await countPaymentPage(req, params.slug, paid.payment.id, body.from);
    return reply.status(200).header("cache-control", "no-store").send(paid);
  });

  app.get(`${url}/payments/:paymentId`, async (req, reply) => {
    const params = parseOr400(paymentParamsSchema, req.params, req, reply);
    if (params === null) return;
    const done = await join.checkWebsiteJoin(joinDeps, params.slug, params.paymentId, gate(checkLimit, req, reply));
    if (done === null) return;
    // Staff see the new member at once.
    if (done.tell !== null) deps.news.tell(done.tell.gymId, { what: "memberships", entryId: done.tell.entryId });
    return reply.status(200).header("cache-control", "no-store").send(done.answer);
  });
}
