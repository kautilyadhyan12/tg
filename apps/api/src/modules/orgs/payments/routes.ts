// A gym's own payment company (ROADMAP 18d-i): authenticate, rate-limit, Zod-parse, hand to
// the service, which owns the authorisation.
//
//   GET    /v1/orgs/:gymId/payments                    the Payments box (any staff)
//   POST   /v1/orgs/:gymId/payments/square/connect     Connect Square: Square's page (the owner)
//   PUT    /v1/orgs/:gymId/payments/square/location    which Square location this gym is (the owner)
//   DELETE /v1/orgs/:gymId/payments/square             Disconnect Square (the owner)
//   POST   /v1/payments/square/finish                  Square's answer, from the return page
//   POST   /v1/webhooks/square                         Square's messages: signed, kept once
//
// A gym's Square Terminals (ROADMAP 18d-ii-b-i), the owner's:
//   POST   /v1/orgs/:gymId/payments/square/terminals/pair                 Pair a Terminal: Square's code
//   GET    /v1/orgs/:gymId/payments/square/terminals/:terminalId/pairing  has a Terminal signed in with it
//   DELETE /v1/orgs/:gymId/payments/square/terminals/:terminalId          Remove
//
// A member's card on file (ROADMAP 18d-ii):
//   GET    /v1/orgs/:gymId/member-list/entries/:entryId/card   Card on file (`billing.members`)
//   POST   /v1/orgs/:gymId/member-list/entries/:entryId/card   save the card typed into Square's form
//   DELETE /v1/orgs/:gymId/member-list/entries/:entryId/card   Remove card
//   GET    …/member-list/entries/:entryId/card/autopay          what Pause or Resume autopay changes (18d-iv-f)
//   POST   …/member-list/entries/:entryId/card/autopay/pause    Pause automatic payments
//   POST   …/member-list/entries/:entryId/card/autopay/resume   Resume autopay
//   GET    /v1/orgs/:gymId/my-card                             the member's own, for the phone
//   POST   /v1/orgs/:gymId/my-card                             the member adds or updates their own
//   POST   /v1/orgs/:gymId/my-card/remove                      the member removes their own, while nothing is charged to it (Stage 5 item 20e)
//
// What a gym sells in the app (ROADMAP 18k-i), for the phone:
//   GET    /v1/orgs/:gymId/for-sale                            the lines a member can buy, as the agreement words them;
//                                                               `?repeating=true` with repeating ones, on their saved card (18k-iv)
//   GET    /v1/orgs/:gymId/my-membership/payments              whether they can pay in the app, and their pages open (18k-ii-a)
//   POST   /v1/orgs/:gymId/my-membership/payments              Pay: Square's own page for the bill they owe
//   GET    /v1/orgs/:gymId/my-membership/payments/:paymentId   how it went, back from Square's page
//   POST   /v1/orgs/:gymId/my-membership/payments/:paymentId/close   they left the page
//   POST   …/member-list/entries/:entryId/memberships/:membershipId/app-payment/close   staff: Close payment page
//   POST   /v1/orgs/:gymId/for-sale/purchases                  Buy: Square's own page for a line sold in the app (18k-iii-a)
//   GET    /v1/orgs/:gymId/for-sale/purchases/:paymentId       how it went, back from Square's page
//   POST   /v1/orgs/:gymId/for-sale/purchases/:paymentId/close they left the page
//   POST   …/member-list/entries/:entryId/app-purchases/:paymentId/close     staff: Close payment page on a purchase
//   POST   …/member-list/entries/:entryId/app-purchases/:paymentId/checked   staff: Mark as checked
//
// Save card on Terminal (ROADMAP 18d-ii-b-ii), `billing.members`:
//   POST   …/member-list/entries/:entryId/card/terminal                 the agreement goes to the Terminal
//   GET    …/member-list/entries/:entryId/card/terminal/:saveId         where it stands (asked every few seconds)
//   POST   …/member-list/entries/:entryId/card/terminal/:saveId/cancel  Cancel
//
// Take payment on Terminal (ROADMAP 18d-vi-a), `billing.members`:
//   GET    …/member-list/entries/:entryId/terminal-payments                          the Terminals, and what waits
//   POST   …/member-list/entries/:entryId/memberships/:membershipId/terminal-payment the amount goes to the Terminal
//   POST   …/member-list/entries/:entryId/memberships/:membershipId/fees/:billId/terminal-payment  a fee's (18d-vi-b-i)
//   GET    …/member-list/entries/:entryId/terminal-payments/:paymentId              where it stands (every few seconds)
//   POST   …/member-list/entries/:entryId/terminal-payments/:paymentId/cancel       Cancel
//
// Charge card on file (ROADMAP 18d-iii-i), `billing.members`:
//   POST   …/member-list/entries/:entryId/memberships/:membershipId/card-charge              a period's
//   POST   …/member-list/entries/:entryId/memberships/:membershipId/fees/:billId/card-charge a fee's
//
// Take payment on Terminal at Sell (ROADMAP 18d-vi-b-ii), `billing.members`:
//   GET    /v1/orgs/:gymId/terminal-sales                     Square ready or not, the Terminals, and the sales waiting
//   POST   /v1/orgs/:gymId/terminal-sales                     the basket goes to the Terminal
//   GET    /v1/orgs/:gymId/terminal-sales/:paymentId          where it stands (every few seconds)
//   POST   /v1/orgs/:gymId/terminal-sales/:paymentId/cancel   Cancel
//
// Refund to card (ROADMAP 18d-iv-a), `billing.members`:
//   GET    …/member-list/entries/:entryId/memberships/:membershipId/payments/:paymentId/card-refund  what Square says of it
//   POST   …/member-list/entries/:entryId/memberships/:membershipId/payments/:paymentId/card-refund  the money goes back
//   GET    /v1/orgs/:gymId/register/sales/:saleId/card-refund   what Square says of a sale paid on the Terminal (18d-iv-b-ii)
//   POST   /v1/orgs/:gymId/register/sales/:saleId/card-refund   the money goes back
//   GET    /v1/orgs/:gymId/register/sales/:saleId/card-refund-all   the same for all that is left of the sale
//   POST   /v1/orgs/:gymId/register/sales/:saleId/card-refund-all   one refund at Square, for all of it
//
// Failed payments (ROADMAP 18d-iii-ii-b), `billing.members`; Try again is Charge card on file above:
//   GET    /v1/orgs/:gymId/failed-payments?from=0             a page of the list
//   GET    /v1/orgs/:gymId/failed-payments/summary            how many, and what they come to (Overview)
//   GET    /v1/orgs/:gymId/card-refunds/:pressId              where a refund on the Terminal stands (18d-iv-c)
//   POST   /v1/orgs/:gymId/card-refunds/:pressId/cancel       stops it, until the person starts
//   POST   /v1/orgs/:gymId/register/sales/:saleId/square-refunds/:pressId/place   which product a refund made in Square was for (18d-iv-d-ii)
//   GET    /v1/orgs/:gymId/chargebacks?from=0                 Overview's list of chargebacks to answer
//   GET    /v1/orgs/:gymId/chargebacks/:chargebackId/start-charges   Who starting automatic charges again changes
//   POST   /v1/orgs/:gymId/chargebacks/:chargebackId/start-charges   Start them again after a lost chargeback
//   GET    /v1/orgs/:gymId/refunds-to-review?from=0           Overview's list of refunds to review
//   POST   /v1/orgs/:gymId/refunds-to-review/fees/:billId/keep            Keep the fee
//   POST   /v1/orgs/:gymId/refunds-to-review/presses/:pressId/no-refund   No refund needed
//
import {
  cardChargeRequestSchema,
  cardFeeChargeRequestSchema,
  cardRefundPressParamsSchema,
  cardRefundRequestSchema,
  saleCardRefundRequestSchema,
  saleWholeCardRefundRequestSchema,
  failedPaymentsQuerySchema,
  refundReviewFeeParamsSchema,
  refundReviewPressParamsSchema,
  placeSquareRefundParamsSchema,
  placeSquareRefundRequestSchema,
  chargebacksQuerySchema,
  chargebackParamsSchema,
  squareDisputeIdSchema,
  refundsToReviewQuerySchema,
  removeMyCardRequestSchema,
  saveCardRequestSchema,
  squareCardIdSchema,
  terminalFeePaymentRequestSchema,
  appPaymentRequestSchema,
  appPurchaseRequestSchema,
  forSaleQuerySchema,
  iphoneQuerySchema,
  terminalPaymentRequestSchema,
  terminalSaleRequestSchema,
  terminalSaveRequestSchema,
  squareFinishRequestSchema,
  squareLocationRequestSchema,
  squareObjectIdSchema,
  squareRefundIdSchema,
  squareWebhookBodySchema,
} from "@app/shared";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import { tellMembershipsAfter, type LiveNewsSender } from "../../live/news.js";
import type { RedisLike } from "../../../redis.js";
import { createDualRateLimit } from "../../auth/rateLimit.js";
import * as webhooks from "../../webhooks/repo.js";
import {
  heldMembershipParamsSchema,
  memberBillParamsSchema,
  memberListEntryParamsSchema,
  memberPaymentParamsSchema,
  orgParamsSchema,
  squareTerminalParamsSchema,
  terminalPaymentParamsSchema,
  terminalSaleParamsSchema,
  terminalSaveParamsSchema,
} from "../schemas.js";
import { staffOnly } from "../staffLimit.js";
import * as autopay from "./autopay.js";
import * as cardCharges from "./cardCharges.js";
import * as cardRefunds from "./cardRefunds.js";
import * as cards from "./cards.js";
import * as failedPayments from "./failedPayments.js";
import { readForSale, type CodeTries } from "./forSale.js";
import * as appPayments from "./appPayments.js";
import * as appPurchases from "./appPurchases.js";
import * as refundsToReview from "./refundsToReview.js";
import * as service from "./service.js";
import { verifySquareSignature } from "./squareSignature.js";
import * as terminalCards from "./terminalCards.js";
import * as terminalPayments from "./terminalPayments.js";
import * as terminals from "./terminals.js";
import { SQUARE_REVOKED_EVENT } from "./work.js";
import { SQUARE_DISPUTE_EVENTS, readChargebackStart, readChargebacks, startCharges } from "./chargebacks.js";
import { SQUARE_REFUND_EVENTS } from "./squareMadeRefunds.js";

export const SQUARE_WEBHOOK_PATH = "/v1/webhooks/square";
/** Square's own messages are a few kilobytes. */
const WEBHOOK_BODY_LIMIT = 64 * 1024;
const HOUR_MS = 60 * 60 * 1000;

function parseOr400<S extends z.ZodType>(schema: S, value: unknown, req: FastifyRequest, reply: FastifyReply): z.output<S> | null {
  const parsed: z.ZodSafeParseResult<z.output<S>> = schema.safeParse(value);
  if (!parsed.success) {
    // Issue paths and codes only, never the offending value: a code from Square is a secret.
    void reply.status(400).send({
      error: "validation_error",
      message: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.code}`).join("; "),
      requestId: req.id,
    });
    return null;
  }
  return parsed.data;
}

function callerId(req: FastifyRequest): string {
  const user = req.authUser;
  if (user === undefined) throw new Error("authenticate preHandler did not run");
  return user.id;
}

/** The person and the sign-in asking: the Square account's changes need THAT sign-in's fresh code. */
function caller(req: FastifyRequest): service.Caller {
  const user = req.authUser;
  if (user === undefined) throw new Error("authenticate preHandler did not run");
  return { id: user.id, familyId: user.familyId };
}

export function registerPaymentRoutes(app: FastifyInstance, deps: Omit<service.PaymentsDeps, "log"> & { redis: RedisLike; news: LiveNewsSender }): void {
  const paymentsDeps: service.PaymentsDeps = { sql: deps.sql, square: deps.square, now: deps.now, log: app.log, ...(deps.agreementCopy === undefined ? {} : { agreementCopy: deps.agreementCopy }) };
  const byPerson = (req: FastifyRequest): string | null => req.authUser?.id ?? null;
  // Settings asks once each time it opens; a gym's staff can share one address.
  const readLimit = createDualRateLimit({ name: "payments_read", max: 300, ipMax: 3000, windowMs: HOUR_MS, identifier: byPerson, redis: deps.redis });
  // An owner connects a handful of times; each press is a row and a trip to Square.
  const connectLimit = createDualRateLimit({ name: "payments_connect", max: 20, ipMax: 300, windowMs: HOUR_MS, identifier: byPerson, redis: deps.redis });
  const finishLimit = createDualRateLimit({ name: "payments_finish", max: 30, ipMax: 300, windowMs: HOUR_MS, identifier: byPerson, redis: deps.redis });
  const changeLimit = createDualRateLimit({ name: "payments_change", max: 30, ipMax: 300, windowMs: HOUR_MS, identifier: byPerson, redis: deps.redis });

  app.get("/v1/orgs/:gymId/payments", { preHandler: [app.authenticate, readLimit] }, async (req, reply) => {
    const params = parseOr400(orgParamsSchema, req.params, req, reply);
    if (params === null) return;
    return reply.status(200).send(await service.readPayments(paymentsDeps, callerId(req), params.gymId));
  });

  app.post("/v1/orgs/:gymId/payments/square/connect", { preHandler: [app.authenticate, connectLimit] }, async (req, reply) => {
    const params = parseOr400(orgParamsSchema, req.params, req, reply);
    if (params === null) return;
    return reply.status(200).send(await service.startSquareConnect(paymentsDeps, caller(req), params.gymId));
  });

  app.put("/v1/orgs/:gymId/payments/square/location", { preHandler: [app.authenticate, changeLimit] }, async (req, reply) => {
    const params = parseOr400(orgParamsSchema, req.params, req, reply);
    if (params === null) return;
    const body = parseOr400(squareLocationRequestSchema, req.body, req, reply);
    if (body === null) return;
    return reply.status(200).send(await service.chooseSquareLocation(paymentsDeps, caller(req), params.gymId, body.locationId));
  });

  app.delete("/v1/orgs/:gymId/payments/square", { preHandler: [app.authenticate, changeLimit] }, async (req, reply) => {
    const params = parseOr400(orgParamsSchema, req.params, req, reply);
    if (params === null) return;
    return reply.status(200).send(await service.disconnectSquare(paymentsDeps, caller(req), params.gymId));
  });

  app.post("/v1/payments/square/finish", { preHandler: [app.authenticate, finishLimit] }, async (req, reply) => {
    const body = parseOr400(squareFinishRequestSchema, req.body, req, reply);
    if (body === null) return;
    return reply.status(200).send(await service.finishSquareConnect(paymentsDeps, caller(req), body));
  });

  // An owner pairs a Terminal a few times; each press is a code made at Square. The console asks
  // every few seconds while a code waits, five minutes at most: about a hundred asks a code.
  const pairLimit = createDualRateLimit({ name: "terminal_pair", max: 30, ipMax: 300, windowMs: HOUR_MS, identifier: byPerson, redis: deps.redis });
  const pairingLimit = createDualRateLimit({ name: "terminal_pairing", max: 1200, ipMax: 6000, windowMs: HOUR_MS, identifier: byPerson, redis: deps.redis });
  const terminalsUrl = "/v1/orgs/:gymId/payments/square/terminals";

  app.post(`${terminalsUrl}/pair`, { preHandler: [app.authenticate, pairLimit] }, async (req, reply) => {
    const params = parseOr400(orgParamsSchema, req.params, req, reply);
    if (params === null) return;
    // The code is for this screen alone.
    return reply.status(200).header("cache-control", "no-store").send(await terminals.pairTerminal(paymentsDeps, callerId(req), params.gymId));
  });

  app.get(`${terminalsUrl}/:terminalId/pairing`, { preHandler: [app.authenticate, pairingLimit] }, async (req, reply) => {
    const params = parseOr400(squareTerminalParamsSchema, req.params, req, reply);
    if (params === null) return;
    const answer = await terminals.checkPairing(paymentsDeps, callerId(req), params.gymId, params.terminalId);
    return reply.status(200).header("cache-control", "no-store").send(answer);
  });

  app.delete(`${terminalsUrl}/:terminalId`, { preHandler: [app.authenticate, changeLimit] }, async (req, reply) => {
    const params = parseOr400(squareTerminalParamsSchema, req.params, req, reply);
    if (params === null) return;
    return reply.status(200).send(await terminals.removeTerminal(paymentsDeps, callerId(req), params.gymId, params.terminalId));
  });

  // Card on file is read with every person's page a payments member of staff opens; a gym's
  // staff share one address. Each save or removal is a trip to Square, and a save asks the
  // card's bank: a ceiling also keeps a stolen card from being tried here over and over.
  const cardReadLimit = createDualRateLimit({ name: "member_card_read", max: 1200, ipMax: 6000, windowMs: HOUR_MS, identifier: byPerson, redis: deps.redis });
  const cardWriteLimit = createDualRateLimit({ name: "member_card_write", max: 60, ipMax: 300, windowMs: HOUR_MS, identifier: byPerson, redis: deps.redis });
  const cardUrl = "/v1/orgs/:gymId/member-list/entries/:entryId/card";

  app.get(cardUrl, { preHandler: [app.authenticate, staffOnly(deps.sql, cardReadLimit)] }, async (req, reply) => {
    const params = parseOr400(memberListEntryParamsSchema, req.params, req, reply);
    if (params === null) return;
    const answer = await cards.readMemberCard(paymentsDeps, callerId(req), params.gymId, params.entryId);
    return reply.status(200).header("cache-control", "no-store").send(answer);
  });

  app.post(cardUrl, { preHandler: [app.authenticate, staffOnly(deps.sql, cardWriteLimit)] }, async (req, reply) => {
    const params = parseOr400(memberListEntryParamsSchema, req.params, req, reply);
    if (params === null) return;
    const body = parseOr400(saveCardRequestSchema, req.body, req, reply);
    if (body === null) return;
    return reply.status(200).send(await cards.saveMemberCard(paymentsDeps, callerId(req), params.gymId, params.entryId, body));
  });

  app.delete(cardUrl, { preHandler: [app.authenticate, staffOnly(deps.sql, cardWriteLimit)] }, async (req, reply) => {
    const params = parseOr400(memberListEntryParamsSchema, req.params, req, reply);
    if (params === null) return;
    return reply.status(200).send(await cards.removeMemberCard(paymentsDeps, callerId(req), params.gymId, params.entryId));
  });

  // Pause and Resume autopay (18d-iv-f): no trip to Square, a row and a line in Staff activity each.
  const autopayLimit = createDualRateLimit({ name: "autopay_change", max: 120, ipMax: 600, windowMs: HOUR_MS, identifier: byPerson, redis: deps.redis });

  app.get(`${cardUrl}/autopay`, { preHandler: [app.authenticate, staffOnly(deps.sql, cardReadLimit)] }, async (req, reply) => {
    const params = parseOr400(memberListEntryParamsSchema, req.params, req, reply);
    if (params === null) return;
    return reply.status(200).header("cache-control", "no-store").send(await autopay.readAutopay(paymentsDeps, callerId(req), params.gymId, params.entryId));
  });

  app.post(`${cardUrl}/autopay/pause`, { preHandler: [app.authenticate, staffOnly(deps.sql, autopayLimit)] }, async (req, reply) => {
    const params = parseOr400(memberListEntryParamsSchema, req.params, req, reply);
    if (params === null) return;
    return reply.status(200).send(await autopay.pauseAutopay(paymentsDeps, callerId(req), params.gymId, params.entryId));
  });

  app.post(`${cardUrl}/autopay/resume`, { preHandler: [app.authenticate, staffOnly(deps.sql, autopayLimit)] }, async (req, reply) => {
    const params = parseOr400(memberListEntryParamsSchema, req.params, req, reply);
    if (params === null) return;
    return reply.status(200).send(await autopay.resumeAutopay(paymentsDeps, callerId(req), params.gymId, params.entryId));
  });

  // Save card on Terminal: a press is a trip to Square and a customer made there, so it counts
  // with the other card writes; while it waits the page asks every 3 seconds, ten minutes at most
  // (both of Square's five-minute steps): about two hundred asks a press.
  const terminalCheckLimit = createDualRateLimit({ name: "terminal_save_check", max: 2400, ipMax: 12_000, windowMs: HOUR_MS, identifier: byPerson, redis: deps.redis });

  app.post(`${cardUrl}/terminal`, { preHandler: [app.authenticate, staffOnly(deps.sql, cardWriteLimit)] }, async (req, reply) => {
    const params = parseOr400(memberListEntryParamsSchema, req.params, req, reply);
    if (params === null) return;
    const body = parseOr400(terminalSaveRequestSchema, req.body, req, reply);
    if (body === null) return;
    const answer = await terminalCards.startTerminalSave(paymentsDeps, callerId(req), params.gymId, params.entryId, body);
    return reply.status(200).header("cache-control", "no-store").send(answer);
  });

  app.get(`${cardUrl}/terminal/:saveId`, { preHandler: [app.authenticate, staffOnly(deps.sql, terminalCheckLimit)] }, async (req, reply) => {
    const params = parseOr400(terminalSaveParamsSchema, req.params, req, reply);
    if (params === null) return;
    const answer = await terminalCards.checkTerminalSave(paymentsDeps, callerId(req), params.gymId, params.entryId, params.saveId);
    return reply.status(200).header("cache-control", "no-store").send(answer);
  });

  app.post(`${cardUrl}/terminal/:saveId/cancel`, { preHandler: [app.authenticate, staffOnly(deps.sql, cardWriteLimit)] }, async (req, reply) => {
    const params = parseOr400(terminalSaveParamsSchema, req.params, req, reply);
    if (params === null) return;
    const answer = await terminalCards.cancelTerminalSave(paymentsDeps, callerId(req), params.gymId, params.entryId, params.saveId);
    return reply.status(200).header("cache-control", "no-store").send(answer);
  });

  // Take payment on Terminal: a press is a trip to Square, and a busy desk takes many in an hour;
  // while one waits the page asks every 3 seconds, six minutes at most (Square's five and a minute
  // more): about a hundred and twenty asks a press. Staff at one desk share an address.
  const payStartLimit = createDualRateLimit({ name: "terminal_payment", max: 120, ipMax: 600, windowMs: HOUR_MS, identifier: byPerson, redis: deps.redis });
  const payCheckLimit = createDualRateLimit({ name: "terminal_payment_check", max: 4800, ipMax: 24_000, windowMs: HOUR_MS, identifier: byPerson, redis: deps.redis });
  const entryUrl = "/v1/orgs/:gymId/member-list/entries/:entryId";
  // A payment started, taken or stopped here tells the gym's open lines to read the person's
  // memberships again (ROADMAP Stage 4 item 18).
  const tellMemberships = tellMembershipsAfter(deps.news);

  app.get(`${entryUrl}/terminal-payments`, { preHandler: [app.authenticate, staffOnly(deps.sql, payCheckLimit)] }, async (req, reply) => {
    const params = parseOr400(memberListEntryParamsSchema, req.params, req, reply);
    if (params === null) return;
    const answer = await terminalPayments.readTerminalPayments(paymentsDeps, callerId(req), params.gymId, params.entryId);
    return reply.status(200).header("cache-control", "no-store").send(answer);
  });

  app.post(`${entryUrl}/memberships/:membershipId/terminal-payment`, { preHandler: [app.authenticate, staffOnly(deps.sql, payStartLimit)], onSend: tellMemberships }, async (req, reply) => {
    const params = parseOr400(heldMembershipParamsSchema, req.params, req, reply);
    if (params === null) return;
    const body = parseOr400(terminalPaymentRequestSchema, req.body, req, reply);
    if (body === null) return;
    const answer = await terminalPayments.startTerminalPayment(paymentsDeps, callerId(req), params.gymId, params.entryId, params.membershipId, body);
    return reply.status(200).header("cache-control", "no-store").send(answer);
  });

  app.post(`${entryUrl}/memberships/:membershipId/fees/:billId/terminal-payment`, { preHandler: [app.authenticate, staffOnly(deps.sql, payStartLimit)], onSend: tellMemberships }, async (req, reply) => {
    const params = parseOr400(memberBillParamsSchema, req.params, req, reply);
    if (params === null) return;
    const body = parseOr400(terminalFeePaymentRequestSchema, req.body, req, reply);
    if (body === null) return;
    const answer = await terminalPayments.startTerminalFeePayment(paymentsDeps, callerId(req), params.gymId, params.entryId, params.membershipId, params.billId, body);
    return reply.status(200).header("cache-control", "no-store").send(answer);
  });

  // Charge card on file: a press is one trip to Square, answered in it; a busy desk takes many.
  const chargeLimit = createDualRateLimit({ name: "card_charge", max: 120, ipMax: 600, windowMs: HOUR_MS, identifier: byPerson, redis: deps.redis });

  app.post(`${entryUrl}/memberships/:membershipId/card-charge`, { preHandler: [app.authenticate, staffOnly(deps.sql, chargeLimit)], onSend: tellMemberships }, async (req, reply) => {
    const params = parseOr400(heldMembershipParamsSchema, req.params, req, reply);
    if (params === null) return;
    const body = parseOr400(cardChargeRequestSchema, req.body, req, reply);
    if (body === null) return;
    const answer = await cardCharges.chargeCardOnFile(paymentsDeps, callerId(req), params.gymId, params.entryId, params.membershipId, body);
    return reply.status(200).header("cache-control", "no-store").send(answer);
  });

  app.post(`${entryUrl}/memberships/:membershipId/fees/:billId/card-charge`, { preHandler: [app.authenticate, staffOnly(deps.sql, chargeLimit)], onSend: tellMemberships }, async (req, reply) => {
    const params = parseOr400(memberBillParamsSchema, req.params, req, reply);
    if (params === null) return;
    const body = parseOr400(cardFeeChargeRequestSchema, req.body, req, reply);
    if (body === null) return;
    const answer = await cardCharges.chargeFeeToCardOnFile(paymentsDeps, callerId(req), params.gymId, params.entryId, params.membershipId, params.billId, body);
    return reply.status(200).header("cache-control", "no-store").send(answer);
  });

  // Close payment page (18k-ii-a): a member's page open on this membership, closed at Square.
  app.post(`${entryUrl}/memberships/:membershipId/app-payment/close`, { preHandler: [app.authenticate, staffOnly(deps.sql, payStartLimit)], onSend: tellMemberships }, async (req, reply) => {
    const params = parseOr400(heldMembershipParamsSchema, req.params, req, reply);
    if (params === null) return;
    const answer = await appPayments.closeAppPaymentByStaff(paymentsDeps, callerId(req), params.gymId, params.entryId, params.membershipId);
    return reply.status(200).header("cache-control", "no-store").send(answer);
  });

  // A purchase in the app (18k-iii-a): Close payment page, and Mark as checked under one that gave nothing.
  app.post(`${entryUrl}/app-purchases/:paymentId/close`, { preHandler: [app.authenticate, staffOnly(deps.sql, payStartLimit)], onSend: tellMemberships }, async (req, reply) => {
    const params = parseOr400(terminalPaymentParamsSchema, req.params, req, reply);
    if (params === null) return;
    const answer = await appPurchases.closePurchaseByStaff(paymentsDeps, callerId(req), params.gymId, params.entryId, params.paymentId);
    return reply.status(200).header("cache-control", "no-store").send(answer);
  });

  app.post(`${entryUrl}/app-purchases/:paymentId/checked`, { preHandler: [app.authenticate, staffOnly(deps.sql, payStartLimit)], onSend: tellMemberships }, async (req, reply) => {
    const params = parseOr400(terminalPaymentParamsSchema, req.params, req, reply);
    if (params === null) return;
    const answer = await appPurchases.markPurchaseChecked(paymentsDeps, callerId(req), params.gymId, params.entryId, params.paymentId);
    return reply.status(200).header("cache-control", "no-store").send(answer);
  });

  app.get(`${entryUrl}/terminal-payments/:paymentId`, { preHandler: [app.authenticate, staffOnly(deps.sql, payCheckLimit)] }, async (req, reply) => {
    const params = parseOr400(terminalPaymentParamsSchema, req.params, req, reply);
    if (params === null) return;
    const { answer, endedNow } = await terminalPayments.checkTerminalPayment(paymentsDeps, callerId(req), params.gymId, params.entryId, params.paymentId);
    // The Terminal took the money, or this ask ended a fee's payment, which lets go of a fee staff took off meanwhile (M4):
    // other screens showing this person read their memberships again. The page that asked reads them itself.
    const feeEnded = endedNow && answer.payment.feeBillId !== null;
    if (answer.payment.outcome === "paid" || feeEnded) deps.news.tell(params.gymId, { what: "memberships", entryId: params.entryId });
    return reply.status(200).header("cache-control", "no-store").send(answer);
  });

  app.post(`${entryUrl}/terminal-payments/:paymentId/cancel`, { preHandler: [app.authenticate, staffOnly(deps.sql, payStartLimit)], onSend: tellMemberships }, async (req, reply) => {
    const params = parseOr400(terminalPaymentParamsSchema, req.params, req, reply);
    if (params === null) return;
    const answer = await terminalPayments.cancelTerminalPayment(paymentsDeps, callerId(req), params.gymId, params.entryId, params.paymentId);
    return reply.status(200).header("cache-control", "no-store").send(answer);
  });

  // Refund to card: the box asks Square once each time it opens; a press is a trip to Square that moves money. Few in an
  // hour, and staff at one desk share an address.
  const refundReadLimit = createDualRateLimit({ name: "card_refund_read", max: 600, ipMax: 3000, windowMs: HOUR_MS, identifier: byPerson, redis: deps.redis });
  const refundLimit = createDualRateLimit({ name: "card_refund", max: 60, ipMax: 300, windowMs: HOUR_MS, identifier: byPerson, redis: deps.redis });
  const refundUrl = `${entryUrl}/memberships/:membershipId/payments/:paymentId/card-refund`;

  app.get(refundUrl, { preHandler: [app.authenticate, staffOnly(deps.sql, refundReadLimit)] }, async (req, reply) => {
    const params = parseOr400(memberPaymentParamsSchema, req.params, req, reply);
    if (params === null) return;
    const answer = await cardRefunds.readCardRefund(paymentsDeps, callerId(req), params.gymId, params.entryId, params.membershipId, params.paymentId);
    return reply.status(200).header("cache-control", "no-store").send(answer);
  });

  app.post(refundUrl, { preHandler: [app.authenticate, staffOnly(deps.sql, refundLimit)], onSend: tellMemberships }, async (req, reply) => {
    const params = parseOr400(memberPaymentParamsSchema, req.params, req, reply);
    if (params === null) return;
    const body = parseOr400(cardRefundRequestSchema, req.body, req, reply);
    if (body === null) return;
    const answer = await cardRefunds.refundToCard(paymentsDeps, callerId(req), params.gymId, params.entryId, params.membershipId, params.paymentId, body);
    return reply.status(200).header("cache-control", "no-store").send(answer);
  });

  const saleRefundUrl = "/v1/orgs/:gymId/register/sales/:saleId/card-refund";
  const saleParamsSchema = z.object({ gymId: z.uuid(), saleId: z.uuid() }).strict();

  app.get(saleRefundUrl, { preHandler: [app.authenticate, staffOnly(deps.sql, refundReadLimit)] }, async (req, reply) => {
    const params = parseOr400(saleParamsSchema, req.params, req, reply);
    if (params === null) return;
    const answer = await cardRefunds.readSaleCardRefund(paymentsDeps, callerId(req), params.gymId, params.saleId);
    return reply.status(200).header("cache-control", "no-store").send(answer);
  });

  app.post(saleRefundUrl, { preHandler: [app.authenticate, staffOnly(deps.sql, refundLimit)] }, async (req, reply) => {
    const params = parseOr400(saleParamsSchema, req.params, req, reply);
    if (params === null) return;
    const body = parseOr400(saleCardRefundRequestSchema, req.body, req, reply);
    if (body === null) return;
    const answer = await cardRefunds.refundSaleToCard(paymentsDeps, callerId(req), params.gymId, params.saleId, body);
    return reply.status(200).header("cache-control", "no-store").send(answer);
  });

  app.post("/v1/orgs/:gymId/register/sales/:saleId/square-refunds/:pressId/place", { preHandler: [app.authenticate, staffOnly(deps.sql, refundLimit)] }, async (req, reply) => {
    const params = parseOr400(placeSquareRefundParamsSchema, req.params, req, reply);
    if (params === null) return;
    const body = parseOr400(placeSquareRefundRequestSchema, req.body, req, reply);
    if (body === null) return;
    const answer = await cardRefunds.placeSquareRefund(paymentsDeps, callerId(req), params.gymId, params.saleId, params.pressId, body);
    return reply.status(200).header("cache-control", "no-store").send(answer);
  });

  app.get(`${saleRefundUrl}-all`, { preHandler: [app.authenticate, staffOnly(deps.sql, refundReadLimit)] }, async (req, reply) => {
    const params = parseOr400(saleParamsSchema, req.params, req, reply);
    if (params === null) return;
    const answer = await cardRefunds.readWholeSaleCardRefund(paymentsDeps, callerId(req), params.gymId, params.saleId);
    return reply.status(200).header("cache-control", "no-store").send(answer);
  });

  app.post(`${saleRefundUrl}-all`, { preHandler: [app.authenticate, staffOnly(deps.sql, refundLimit)] }, async (req, reply) => {
    const params = parseOr400(saleParamsSchema, req.params, req, reply);
    if (params === null) return;
    const body = parseOr400(saleWholeCardRefundRequestSchema, req.body, req, reply);
    if (body === null) return;
    const answer = await cardRefunds.refundWholeSaleToCard(paymentsDeps, callerId(req), params.gymId, params.saleId, body);
    return reply.status(200).header("cache-control", "no-store").send(answer);
  });

  // Failed payments: the list is opened from the menu and Overview asks its count each time it opens.
  const failedLimit = createDualRateLimit({ name: "failed_payments", max: 600, ipMax: 3000, windowMs: HOUR_MS, identifier: byPerson, redis: deps.redis });

  app.get("/v1/orgs/:gymId/failed-payments", { preHandler: [app.authenticate, staffOnly(deps.sql, failedLimit)] }, async (req, reply) => {
    const params = parseOr400(orgParamsSchema, req.params, req, reply);
    if (params === null) return;
    const query = parseOr400(failedPaymentsQuerySchema, req.query, req, reply);
    if (query === null) return;
    const answer = await failedPayments.readFailedPayments(paymentsDeps, callerId(req), params.gymId, query.from);
    return reply.status(200).header("cache-control", "no-store").send(answer);
  });

  app.get("/v1/orgs/:gymId/failed-payments/summary", { preHandler: [app.authenticate, staffOnly(deps.sql, failedLimit)] }, async (req, reply) => {
    const params = parseOr400(orgParamsSchema, req.params, req, reply);
    if (params === null) return;
    const answer = await failedPayments.readFailedSummary(paymentsDeps, callerId(req), params.gymId);
    return reply.status(200).header("cache-control", "no-store").send(answer);
  });

  // A refund on the Terminal: the box asks every few seconds while the person is at the Terminal.
  app.get("/v1/orgs/:gymId/card-refunds/:pressId", { preHandler: [app.authenticate, staffOnly(deps.sql, payCheckLimit)] }, async (req, reply) => {
    const params = parseOr400(cardRefundPressParamsSchema, req.params, req, reply);
    if (params === null) return;
    const answer = await cardRefunds.checkCardRefund(paymentsDeps, callerId(req), params.gymId, params.pressId);
    return reply.status(200).header("cache-control", "no-store").send(answer);
  });

  app.post("/v1/orgs/:gymId/card-refunds/:pressId/cancel", { preHandler: [app.authenticate, staffOnly(deps.sql, refundLimit)] }, async (req, reply) => {
    const params = parseOr400(cardRefundPressParamsSchema, req.params, req, reply);
    if (params === null) return;
    const answer = await cardRefunds.cancelCardRefund(paymentsDeps, callerId(req), params.gymId, params.pressId);
    return reply.status(200).send(answer);
  });

  // Refunds to review: Overview reads it each time it opens; a decision is one press on one row.
  const reviewReadLimit = createDualRateLimit({ name: "refunds_to_review", max: 600, ipMax: 3000, windowMs: HOUR_MS, identifier: byPerson, redis: deps.redis });
  const reviewPressLimit = createDualRateLimit({ name: "refunds_to_review_press", max: 120, ipMax: 1200, windowMs: HOUR_MS, identifier: byPerson, redis: deps.redis });

  // Chargebacks to answer: Overview reads it each time it opens.
  const chargebacksReadLimit = createDualRateLimit({ name: "chargebacks", max: 600, ipMax: 3000, windowMs: HOUR_MS, identifier: byPerson, redis: deps.redis });
  app.get("/v1/orgs/:gymId/chargebacks", { preHandler: [app.authenticate, staffOnly(deps.sql, chargebacksReadLimit)] }, async (req, reply) => {
    const params = parseOr400(orgParamsSchema, req.params, req, reply);
    if (params === null) return;
    const query = parseOr400(chargebacksQuerySchema, req.query, req, reply);
    if (query === null) return;
    const answer = await readChargebacks(paymentsDeps, callerId(req), params.gymId, query.from);
    return reply.status(200).header("cache-control", "no-store").send(answer);
  });

  const chargebacksStartLimit = createDualRateLimit({ name: "chargebacks_start", max: 120, ipMax: 1200, windowMs: HOUR_MS, identifier: byPerson, redis: deps.redis });
  app.get("/v1/orgs/:gymId/chargebacks/:chargebackId/start-charges", { preHandler: [app.authenticate, staffOnly(deps.sql, chargebacksStartLimit)] }, async (req, reply) => {
    const params = parseOr400(chargebackParamsSchema, req.params, req, reply);
    if (params === null) return;
    const answer = await readChargebackStart(paymentsDeps, callerId(req), params.gymId, params.chargebackId);
    return reply.status(200).header("cache-control", "no-store").send(answer);
  });
  app.post("/v1/orgs/:gymId/chargebacks/:chargebackId/start-charges", { preHandler: [app.authenticate, staffOnly(deps.sql, chargebacksStartLimit)] }, async (req, reply) => {
    const params = parseOr400(chargebackParamsSchema, req.params, req, reply);
    if (params === null) return;
    await startCharges(paymentsDeps, callerId(req), params.gymId, params.chargebackId);
    return reply.status(204).send();
  });

  app.get("/v1/orgs/:gymId/refunds-to-review", { preHandler: [app.authenticate, staffOnly(deps.sql, reviewReadLimit)] }, async (req, reply) => {
    const params = parseOr400(orgParamsSchema, req.params, req, reply);
    if (params === null) return;
    const query = parseOr400(refundsToReviewQuerySchema, req.query, req, reply);
    if (query === null) return;
    const answer = await refundsToReview.readRefundsToReview(paymentsDeps, callerId(req), params.gymId, query.from);
    return reply.status(200).header("cache-control", "no-store").send(answer);
  });

  app.post("/v1/orgs/:gymId/refunds-to-review/fees/:billId/keep", { preHandler: [app.authenticate, staffOnly(deps.sql, reviewPressLimit)] }, async (req, reply) => {
    const params = parseOr400(refundReviewFeeParamsSchema, req.params, req, reply);
    if (params === null) return;
    await refundsToReview.keepFee(paymentsDeps, callerId(req), params.gymId, params.billId);
    return reply.status(204).send();
  });

  app.post("/v1/orgs/:gymId/refunds-to-review/presses/:pressId/no-refund", { preHandler: [app.authenticate, staffOnly(deps.sql, reviewPressLimit)] }, async (req, reply) => {
    const params = parseOr400(refundReviewPressParamsSchema, req.params, req, reply);
    if (params === null) return;
    await refundsToReview.noRefundNeeded(paymentsDeps, callerId(req), params.gymId, params.pressId);
    return reply.status(204).send();
  });

  // At Sell, the same limits: a sale is one press, asked about as a bill's is.
  const saleUrl = "/v1/orgs/:gymId/terminal-sales";

  app.get(saleUrl, { preHandler: [app.authenticate, staffOnly(deps.sql, payCheckLimit)] }, async (req, reply) => {
    const params = parseOr400(orgParamsSchema, req.params, req, reply);
    if (params === null) return;
    const answer = await terminalPayments.readTerminalSales(paymentsDeps, callerId(req), params.gymId);
    return reply.status(200).header("cache-control", "no-store").send(answer);
  });

  app.post(saleUrl, { preHandler: [app.authenticate, staffOnly(deps.sql, payStartLimit)] }, async (req, reply) => {
    const params = parseOr400(orgParamsSchema, req.params, req, reply);
    if (params === null) return;
    const body = parseOr400(terminalSaleRequestSchema, req.body, req, reply);
    if (body === null) return;
    const answer = await terminalPayments.startTerminalSale(paymentsDeps, callerId(req), params.gymId, body);
    return reply.status(200).header("cache-control", "no-store").send(answer);
  });

  app.get(`${saleUrl}/:paymentId`, { preHandler: [app.authenticate, staffOnly(deps.sql, payCheckLimit)] }, async (req, reply) => {
    const params = parseOr400(terminalSaleParamsSchema, req.params, req, reply);
    if (params === null) return;
    const answer = await terminalPayments.checkTerminalSale(paymentsDeps, callerId(req), params.gymId, params.paymentId);
    return reply.status(200).header("cache-control", "no-store").send(answer);
  });

  app.post(`${saleUrl}/:paymentId/cancel`, { preHandler: [app.authenticate, staffOnly(deps.sql, payStartLimit)] }, async (req, reply) => {
    const params = parseOr400(terminalSaleParamsSchema, req.params, req, reply);
    if (params === null) return;
    const answer = await terminalPayments.cancelTerminalSale(paymentsDeps, callerId(req), params.gymId, params.paymentId);
    return reply.status(200).header("cache-control", "no-store").send(answer);
  });

  // A whole gym opens the app on one wi-fi address; a member saves a card a handful of times.
  const myCardReadLimit = createDualRateLimit({ name: "my_card_read", max: 600, ipMax: 30_000, windowMs: HOUR_MS, identifier: byPerson, redis: deps.redis });
  const myCardWriteLimit = createDualRateLimit({ name: "my_card_write", max: 10, ipMax: 300, windowMs: HOUR_MS, identifier: byPerson, redis: deps.redis });
  // The phone asks each time the page opens, the whole gym on one address.
  const forSaleLimit = createDualRateLimit({ name: "for_sale_read", max: 600, ipMax: 30_000, windowMs: HOUR_MS, identifier: byPerson, redis: deps.redis });
  // A promo code typed (18k-v): codes that took nothing off are counted, 20 an hour a person and 600 an address (the whole gym
  // on one wi-fi), so a gym's codes are never tried one by one; a code that works is never counted (round one, L2).
  const PROMO_TRIES = { max: 20, ipMax: 600, seconds: HOUR_MS / 1000 };
  const codeTries = (req: FastifyRequest): CodeTries => {
    const keys = [`rl:promo_code_try:id:${callerId(req)}`, `rl:promo_code_try:ip:${req.ip}`] as const;
    return {
      // Counted before the code is looked at, so tries at the same instant never pass the limit together. Redis down: open,
      // as every limit here is (its `incrWithTtl` answers null).
      // The person's first: one past their 20 is refused without counting against the gym's address, so one member never
      // spends the whole wi-fi's tries (the second re-check, N2).
      take: async () => {
        const id = await deps.redis.incrWithTtl(keys[0], PROMO_TRIES.seconds);
        if ((id ?? 0) > PROMO_TRIES.max) return false;
        const ip = await deps.redis.incrWithTtl(keys[1], PROMO_TRIES.seconds);
        return (ip ?? 0) <= PROMO_TRIES.ipMax;
      },
      giveBack: async () => {
        await Promise.all(keys.map((k) => deps.redis.decrIfPositive(k)));
      },
    };
  };
  // Membership first and the limit after it: a stranger's 404 is never a 429.
  const gate = (limit: typeof myCardReadLimit, req: FastifyRequest, reply: FastifyReply) => async (): Promise<boolean> => {
    await limit(req, reply);
    return !reply.sent;
  };

  app.get("/v1/orgs/:gymId/my-card", { preHandler: app.authenticate }, async (req, reply) => {
    const params = parseOr400(orgParamsSchema, req.params, req, reply);
    if (params === null) return;
    const query = parseOr400(iphoneQuerySchema, req.query, req, reply);
    if (query === null) return;
    const mine = await cards.readMyCard(paymentsDeps, callerId(req), params.gymId, gate(myCardReadLimit, req, reply), query.iphone === "true");
    if (mine === null) return;
    return reply.status(200).header("cache-control", "no-store").send(mine);
  });

  app.post("/v1/orgs/:gymId/my-card", { preHandler: app.authenticate }, async (req, reply) => {
    const params = parseOr400(orgParamsSchema, req.params, req, reply);
    if (params === null) return;
    const body = parseOr400(saveCardRequestSchema, req.body, req, reply);
    if (body === null) return;
    const mine = await cards.saveMyCard(paymentsDeps, callerId(req), params.gymId, body, gate(myCardWriteLimit, req, reply));
    if (mine === null) return;
    return reply.status(200).send(mine);
  });

  app.post("/v1/orgs/:gymId/my-card/remove", { preHandler: app.authenticate }, async (req, reply) => {
    const params = parseOr400(orgParamsSchema, req.params, req, reply);
    if (params === null) return;
    const body = parseOr400(removeMyCardRequestSchema, req.body, req, reply);
    if (body === null) return;
    const query = parseOr400(iphoneQuerySchema, req.query, req, reply);
    if (query === null) return;
    const mine = await cards.removeMyCard(paymentsDeps, callerId(req), params.gymId, body, gate(myCardWriteLimit, req, reply), query.iphone === "true");
    if (mine === null) return;
    return reply.status(200).send(mine);
  });

  // Pay in the app (18k-ii-a). A member pays a handful of bills a month; back from Square's page the phone asks how it
  // went every few seconds for a minute or two. The whole gym is on one wi-fi address.
  const appPayLimit = createDualRateLimit({ name: "app_payment", max: 30, ipMax: 3000, windowMs: HOUR_MS, identifier: byPerson, redis: deps.redis });
  const appPayCheckLimit = createDualRateLimit({ name: "app_payment_check", max: 1200, ipMax: 60_000, windowMs: HOUR_MS, identifier: byPerson, redis: deps.redis });
  const appPaymentUrl = "/v1/orgs/:gymId/my-membership/payments";
  const told = (gymId: string, entryId: string | null): void => {
    if (entryId !== null) deps.news.tell(gymId, { what: "memberships", entryId });
  };

  app.get(appPaymentUrl, { preHandler: app.authenticate }, async (req, reply) => {
    const params = parseOr400(orgParamsSchema, req.params, req, reply);
    if (params === null) return;
    const mine = await appPayments.readMyAppPayments(paymentsDeps, callerId(req), params.gymId, gate(appPayCheckLimit, req, reply));
    if (mine === null) return;
    return reply.status(200).header("cache-control", "no-store").send(mine);
  });

  app.post(appPaymentUrl, { preHandler: app.authenticate }, async (req, reply) => {
    const params = parseOr400(orgParamsSchema, req.params, req, reply);
    if (params === null) return;
    const body = parseOr400(appPaymentRequestSchema, req.body, req, reply);
    if (body === null) return;
    const done = await appPayments.startAppPayment(paymentsDeps, callerId(req), params.gymId, body, gate(appPayLimit, req, reply));
    if (done === null) return;
    told(params.gymId, done.tell);
    return reply.status(200).header("cache-control", "no-store").send(done.answer);
  });

  app.get(`${appPaymentUrl}/:paymentId`, { preHandler: app.authenticate }, async (req, reply) => {
    const params = parseOr400(terminalSaleParamsSchema, req.params, req, reply);
    if (params === null) return;
    const done = await appPayments.checkAppPayment(paymentsDeps, callerId(req), params.gymId, params.paymentId, gate(appPayCheckLimit, req, reply));
    if (done === null) return;
    told(params.gymId, done.tell);
    return reply.status(200).header("cache-control", "no-store").send(done.answer);
  });

  app.post(`${appPaymentUrl}/:paymentId/close`, { preHandler: app.authenticate }, async (req, reply) => {
    const params = parseOr400(terminalSaleParamsSchema, req.params, req, reply);
    if (params === null) return;
    const done = await appPayments.closeAppPayment(paymentsDeps, callerId(req), params.gymId, params.paymentId, gate(appPayLimit, req, reply));
    if (done === null) return;
    told(params.gymId, done.tell);
    return reply.status(200).header("cache-control", "no-store").send(done.answer);
  });

  // Buy in the app (18k-iii-a): a member buys a few things a month, and asks how it went as Pay does.
  const purchaseUrl = "/v1/orgs/:gymId/for-sale/purchases";
  app.post(purchaseUrl, { preHandler: app.authenticate }, async (req, reply) => {
    const params = parseOr400(orgParamsSchema, req.params, req, reply);
    if (params === null) return;
    const body = parseOr400(appPurchaseRequestSchema, req.body, req, reply);
    if (body === null) return;
    const query = parseOr400(iphoneQuerySchema, req.query, req, reply);
    if (query === null) return;
    // A code sent with Buy that takes nothing off is a try too (18k-v): Buy says why a code cannot be used.
    const done = await appPurchases.startPurchase(paymentsDeps, callerId(req), params.gymId, body, gate(appPayLimit, req, reply), codeTries(req), query.iphone === "true");
    if (done === null) return;
    told(params.gymId, done.tell);
    return reply.status(200).header("cache-control", "no-store").send(done.answer);
  });

  app.get(`${purchaseUrl}/:paymentId`, { preHandler: app.authenticate }, async (req, reply) => {
    const params = parseOr400(terminalSaleParamsSchema, req.params, req, reply);
    if (params === null) return;
    const done = await appPurchases.checkPurchase(paymentsDeps, callerId(req), params.gymId, params.paymentId, gate(appPayCheckLimit, req, reply));
    if (done === null) return;
    told(params.gymId, done.tell);
    return reply.status(200).header("cache-control", "no-store").send(done.answer);
  });

  app.post(`${purchaseUrl}/:paymentId/close`, { preHandler: app.authenticate }, async (req, reply) => {
    const params = parseOr400(terminalSaleParamsSchema, req.params, req, reply);
    if (params === null) return;
    const done = await appPurchases.closePurchase(paymentsDeps, callerId(req), params.gymId, params.paymentId, gate(appPayLimit, req, reply));
    if (done === null) return;
    told(params.gymId, done.tell);
    return reply.status(200).header("cache-control", "no-store").send(done.answer);
  });

  app.get("/v1/orgs/:gymId/for-sale", { preHandler: app.authenticate }, async (req, reply) => {
    const params = parseOr400(orgParamsSchema, req.params, req, reply);
    if (params === null) return;
    const query = parseOr400(forSaleQuerySchema, req.query, req, reply);
    if (query === null) return;
    const typed = query.code === undefined ? null : { text: query.code, tries: codeTries(req) };
    const list = await readForSale(paymentsDeps, callerId(req), params.gymId, gate(forSaleLimit, req, reply), query.repeating === "true", typed, query.iphone === "true");
    if (list === null) return;
    return reply.status(200).header("cache-control", "no-store").send(list);
  });

  void app.register((scope, _options, done) => {
    // The signature is over the bytes as sent, so nothing may parse them first.
    scope.removeAllContentTypeParsers();
    scope.addContentTypeParser("*", { parseAs: "buffer", bodyLimit: WEBHOOK_BODY_LIMIT }, (_req, body, next) => {
      next(null, body);
    });
    // A request with no signature of the right shape is refused before its body is read.
    scope.addHook("onRequest", async (req, reply) => {
      const header = req.headers["x-square-hmacsha256-signature"];
      if (typeof header !== "string" || !/^[A-Za-z0-9+/]{43}=$/.test(header)) await reply.status(401).send();
    });

    scope.post(
      SQUARE_WEBHOOK_PATH,
      // Square delivers from a few addresses; an unsigned request costs one HMAC.
      { config: { rateLimit: { max: 1200, timeWindow: "1 minute" } } },
      async (req, reply) => {
        // Not set up: 503, so Square keeps the message and tries again later.
        const webhook = deps.square?.webhook ?? null;
        if (webhook === null) return reply.status(503).send();
        const header = req.headers["x-square-hmacsha256-signature"];
        const body = req.body;
        if (typeof header !== "string" || !Buffer.isBuffer(body)) return reply.status(401).send();
        if (!verifySquareSignature(webhook.signatureKey, webhook.url, header, body)) return reply.status(401).send();

        let json: unknown;
        try {
          json = JSON.parse(body.toString("utf8"));
        } catch {
          json = null;
        }
        const event = squareWebhookBodySchema.safeParse(json);
        if (!event.success) {
          req.log.warn({ event: "webhook.square_unreadable" }, "a signed Square webhook body did not parse");
          return reply.status(200).send();
        }
        // A gym taking the app off its account, and a saved card changed or stopped inside Square
        // (18d-ii), are kept for the worker; the rest are acknowledged.
        if (event.data.type === SQUARE_REVOKED_EVENT) {
          await webhooks.keepSquareEvent(deps.sql, {
            eventId: event.data.event_id,
            payload: { type: event.data.type, accountId: event.data.merchant_id },
          });
          return reply.status(200).send();
        }
        if (event.data.type === cards.SQUARE_CUSTOMER_DELETED_EVENT) {
          const customerId = squareObjectIdSchema.safeParse(event.data.data?.id);
          if (!customerId.success) {
            req.log.warn({ event: "webhook.square_customer_unreadable" }, "a signed Square customer message names no customer");
            return reply.status(200).send();
          }
          await webhooks.keepSquareEvent(deps.sql, {
            eventId: event.data.event_id,
            payload: { type: event.data.type, accountId: event.data.merchant_id, customerId: customerId.data },
          });
          return reply.status(200).send();
        }
        // A refund, made here or inside Square (18d-iv-d-i): the worker reads Square's own record of it.
        if (SQUARE_REFUND_EVENTS.includes(event.data.type)) {
          const refundId = squareRefundIdSchema.safeParse(event.data.data?.id);
          if (!refundId.success) {
            req.log.warn({ event: "webhook.square_refund_unreadable" }, "a signed Square refund message names no refund");
            return reply.status(200).send();
          }
          await webhooks.keepSquareEvent(deps.sql, {
            eventId: event.data.event_id,
            payload: { type: event.data.type, accountId: event.data.merchant_id, refundId: refundId.data },
          });
          return reply.status(200).send();
        }
        // A chargeback (18d-iv-e-i): the worker reads Square's own record of it. Square's example names it in its object as well as `data.id`.
        if (SQUARE_DISPUTE_EVENTS.includes(event.data.type)) {
          const disputeId = squareDisputeIdSchema.safeParse(event.data.data?.object?.dispute?.id ?? event.data.data?.id);
          if (!disputeId.success) {
            req.log.warn({ event: "webhook.square_dispute_unreadable" }, "a signed Square dispute message names no dispute");
            return reply.status(200).send();
          }
          await webhooks.keepSquareEvent(deps.sql, {
            eventId: event.data.event_id,
            payload: { type: event.data.type, accountId: event.data.merchant_id, disputeId: disputeId.data },
          });
          return reply.status(200).send();
        }
        if (cards.SQUARE_CARD_EVENTS.includes(event.data.type)) {
          const cardId = squareCardIdSchema.safeParse(event.data.data?.id);
          if (!cardId.success) {
            req.log.warn({ event: "webhook.square_card_unreadable" }, "a signed Square card message names no card");
            return reply.status(200).send();
          }
          await webhooks.keepSquareEvent(deps.sql, {
            eventId: event.data.event_id,
            payload: { type: event.data.type, accountId: event.data.merchant_id, cardId: cardId.data },
          });
        }
        return reply.status(200).send();
      },
    );
    done();
  });
}
