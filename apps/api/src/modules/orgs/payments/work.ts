// The worker's half of a gym's Square connection (ROADMAP 18d-i), every minute: Square's
// message that a gym took the app off its account, and its messages about a saved card
// (18d-ii), each checked with Square before anything changes (a webhook is a doorbell, never
// a messenger: CLAUDE.md §4); tokens owed a revoke and cards owed a stop; renewals that are
// due; presses of Connect Square that ran out; cards being saved on a Square Terminal whose page
// was closed (18d-ii-b-ii). Safe to run twice: events, revokes, stops, renewals and Terminal
// saves are each leased, and every write names the connection or card it was read for. Bills that
// have fallen due are charged to the card on file (18d-iii-i, `cardCharges.ts`). Payments taken in Square's
// own app are not taken in since Square Point of Sale was taken out (18d-iii-b-v, Kd, 2026-10-30): staff record
// them by hand, and Square's messages about a payment are no longer kept. Refunds to the card Square has not answered or
// not finished are read each minute (18d-iv-a, `cardRefunds.ts`); refunds made inside Square are taken in (18d-iv-d-i, `squareMadeRefunds.ts`).
// Members' payment pages in the app nobody is asking about are read, and closed once their time passes (18k-ii-a, `appPayments.ts`).
// A card saved by a press whose answer Square lost, and kept by nobody, is switched off a quarter of an hour on (M8, `cardSaveChecks.ts`).
// Each step runs on its own, and so does each row inside it: one that fails stops nothing after it (M10, `workGuard.ts`).
import * as webhooks from "../../webhooks/repo.js";
import { insertAudit } from "../repo.js";
import { SQUARE_CARD_EVENTS, SQUARE_CUSTOMER_DELETED_EVENT, checkSquareCard, checkSquareCustomer, sendOwedCardDisables } from "./cards.js";
import * as repo from "./repo.js";
import { SQUARE_REFRESH_EVERY_MS, accessContext, refreshContext, sendOwedRevokes, type PaymentsDeps } from "./service.js";
import type { SquareSettings } from "./settings.js";
import { processTerminalSaves } from "./terminalCards.js";
import { processTerminalPayments } from "./terminalPayments.js";
import { processAppPayments } from "./appPayments.js";
import { processCardCharges, type CardChargeRun } from "./cardCharges.js";
import { processCardRefunds, type CardRefundRun } from "./cardRefunds.js";
import { processCardSaveChecks, type CardSaveCheckRun } from "./cardSaveChecks.js";
import { sendOwedCustomerDeletes, type SquareDeletesRun } from "./squareDeletes.js";
import { SQUARE_DISPUTE_EVENTS, checkSquareDispute, processChargebacks } from "./chargebacks.js";
import { SQUARE_REFUND_EVENTS, checkSquareRefund, processMadeInSquare, type MadeInSquareRun } from "./squareMadeRefunds.js";
import { failureFields, rowGuard, type RowGuard } from "./workGuard.js";

export const SQUARE_REVOKED_EVENT = "oauth.authorization.revoked";

export const SQUARE_WORK = {
  eventsPerRun: 100,
  refreshesPerRun: 50,
  leaseMs: 10 * 60_000,
  /** Square could not be asked about an event: try again this long after. */
  retryAfterMs: [60_000, 5 * 60_000, 15 * 60_000, 60 * 60_000, 3 * 60 * 60_000],
  maxTries: 12,
  /** A token Square still passes after its "removed" message is asked about this many more
   *  times, a minute, five and fifteen apart, before the message is taken as about no gym here. */
  recheckTries: 3,
  /** Square could not be asked for a renewal; or it refused one while the token still works. */
  renewAgainMs: 15 * 60_000,
  renewRefusedAgainMs: 60 * 60_000,
  keepDays: 90,
} as const;

export interface SquareWorkRun {
  /** Connections found taken off inside Square, by an event or a renewal. */
  removed: number;
  /** Events whose every connection still works. */
  unchanged: number;
  deferred: number;
  givenUp: number;
  forgotten: number;
  revokes: { sent: number; deferred: number; givenUp: number };
  /** Cards Square was owed a stop of (18d-ii). */
  cardStops: { sent: number; deferred: number; givenUp: number };
  /** Presses of Save card whose answer was lost, looked into (M8). */
  cardSaveChecks: CardSaveCheckRun;
  /** Customers owed their deletion at Square after a record was deleted for good (18d-iii-b-ii-b-ii-b-ii). */
  customerDeletes: SquareDeletesRun;
  renewed: number;
  renewalsWaiting: number;
  startsForgotten: number;
  /** Saves on a Square Terminal nobody was asking about, and done ones forgotten (18d-ii-b-ii). */
  terminalSaves: { asked: number; forgotten: number };
  terminalPayments: { asked: number; forgotten: number };
  /** Members' payment pages nobody was asking about, and closed ones forgotten (18k-ii-a). */
  appPayments: { asked: number; forgotten: number };
  /** Bills charged to the card on file, and charges Square had not answered (18d-iii-i). */
  cardCharges: CardChargeRun;
  /** Refunds to the card Square was asked about, or read for where they stand (18d-iv-a). */
  cardRefunds: CardRefundRun;
  /** Refunds made inside Square, read each hour, and presses left "We don't know" read against Square's record (18d-iv-d-i). */
  madeInSquare: MadeInSquareRun;
  chargebacks: { reads: number };
  /** The steps that failed this minute, by name (M10); every other step still ran. */
  failedSteps: string[];
}

/** Thrown once every step of a minute has run, when any failed: the job is still marked failed and reported, with
 *  the first failure as its `cause`, and `run` still says what the minute did. */
export class SquareWorkFailed extends Error {
  readonly run: SquareWorkRun;
  constructor(run: SquareWorkRun, cause: unknown) {
    super(`Square work steps failed: ${run.failedSteps.join(", ")}`, { cause });
    this.name = "SquareWorkFailed";
    this.run = run;
  }
}

type Check = "works" | "removed" | "unknown";

/** Does this connection's token still work at Square? A token that no longer opens, or that
 *  Square refuses, is a connection the gym no longer has: it is marked so. */
async function checkConnection(deps: PaymentsDeps, square: SquareSettings, row: repo.ConnectionRow): Promise<Check> {
  const token = row.accessToken === null ? null : square.tokens.open(row.accessToken, accessContext(row.gymId));
  if (token !== null) {
    const status = await square.api.tokenStatus(token);
    if (status.kind === "unavailable") return "unknown";
    if (status.kind === "ok" && status.value.merchant_id === row.accountId) return "works";
    // Only Square's 401 says the token is dead. Any other refusal (a retired Square-Version,
    // a fault of ours) says nothing about the gym: ask again, and say so in the log.
    if (status.kind === "refused" && status.status !== 401) {
      deps.log.error({ event: "square.token_check_refused", gymId: row.gymId, status: status.status, code: status.code }, "Square refused a token check");
      return "unknown";
    }
  } else {
    deps.log.error({ event: "square.token_unreadable", gymId: row.gymId }, "a gym's Square token could not be opened");
  }
  await deps.sql.begin(async (tx) => {
    if (!(await repo.markRemoved(tx, row.gymId, square.environment, row.connectedAt, deps.now()))) return;
    await insertAudit(tx, {
      actorUserId: null,
      gymId: row.gymId,
      action: "org.payments_square_removed_in_square",
      targetType: "gym",
      targetId: row.gymId,
      // `key`: the token was locked under a key this server no longer has (PAYMENT_TOKENS_KEY
      // changed), not taken off in Square.
      meta: { business: row.businessName, reason: token === null ? "key" : "square" },
    });
  });
  return "removed";
}

async function renew(deps: PaymentsDeps, square: SquareSettings, row: repo.ConnectionRow): Promise<"renewed" | "removed" | "waiting"> {
  const again = (ms: number) => repo.setRefreshDue(deps.sql, row.gymId, square.environment, row.connectedAt, new Date(deps.now().getTime() + ms));
  const refreshToken = row.refreshToken === null ? null : square.tokens.open(row.refreshToken, refreshContext(row.gymId));
  if (refreshToken === null) {
    if ((await checkConnection(deps, square, row)) === "removed") return "removed";
    await again(SQUARE_WORK.renewAgainMs);
    return "waiting";
  }
  const result = await square.api.refresh(refreshToken);
  if (result.kind === "unavailable") {
    await again(SQUARE_WORK.renewAgainMs);
    return "waiting";
  }
  if (result.kind === "refused" || result.value.merchant_id !== row.accountId) {
    // Square said no: the gym may have taken the app off, or the fault is ours. Its token
    // decides which.
    const check = await checkConnection(deps, square, row);
    if (check === "removed") return "removed";
    deps.log.error({ event: "square.renewal_refused", gymId: row.gymId, ...(result.kind === "refused" ? { status: result.status, code: result.code } : {}) }, "Square refused a renewal");
    await again(check === "works" ? SQUARE_WORK.renewRefusedAgainMs : SQUARE_WORK.renewAgainMs);
    return "waiting";
  }
  const written = await repo.writeRefreshed(deps.sql, {
    gymId: row.gymId,
    environment: square.environment,
    connectedAt: row.connectedAt,
    accessToken: square.tokens.lock(result.value.access_token, accessContext(row.gymId)),
    refreshToken: square.tokens.lock(result.value.refresh_token, refreshContext(row.gymId)),
    accessExpiresAt: new Date(result.value.expires_at),
    refreshDueAt: new Date(deps.now().getTime() + SQUARE_REFRESH_EVERY_MS),
  });
  return written ? "renewed" : "waiting";
}

/** One kept message of Square's: "finished" when nothing more is owed on it, "again" when Square could not be asked,
 *  or its answer is not believed yet. */
async function handleEvent(deps: PaymentsDeps, square: SquareSettings, run: SquareWorkRun, event: webhooks.ClaimedSquareEvent): Promise<"finished" | "again"> {
  const payload = event.payload;
  const isCard = payload !== null && SQUARE_CARD_EVENTS.includes(payload.type) && payload.cardId !== undefined;
  const isCustomer = payload !== null && payload.type === SQUARE_CUSTOMER_DELETED_EVENT && payload.customerId !== undefined;
  const isRefund = payload !== null && SQUARE_REFUND_EVENTS.includes(payload.type) && payload.refundId !== undefined;
  const isDispute = payload !== null && SQUARE_DISPUTE_EVENTS.includes(payload.type) && payload.disputeId !== undefined;
  // Square's message about a payment, kept before Square Point of Sale was taken out (18d-iii-b-v): nothing to do.
  if (payload?.type.startsWith("payment.") === true) {
    await webhooks.finishEvent(deps.sql, event, "done", deps.now());
    run.unchanged += 1;
    return "finished";
  }
  if (payload === null || (payload.type !== SQUARE_REVOKED_EVENT && !isCard && !isCustomer && !isRefund && !isDispute)) {
    await webhooks.finishEvent(deps.sql, event, "failed", deps.now());
    deps.log.warn({ event: "square.event_unreadable", webhookEventId: event.id }, "a kept Square event no longer parses");
    run.givenUp += 1;
    return "finished";
  }
  let unknown = false;
  if (isDispute && payload.disputeId !== undefined) {
    unknown = (await checkSquareDispute(deps, square, payload.accountId, payload.disputeId)) === "unknown";
  } else if (isRefund && payload.refundId !== undefined) {
    unknown = (await checkSquareRefund(deps, square, payload.accountId, payload.refundId)) === "unknown";
  } else if (isCard && payload.cardId !== undefined) {
    unknown = (await checkSquareCard(deps, square, payload.accountId, payload.cardId)) === "unknown";
  } else if (isCustomer && payload.customerId !== undefined) {
    unknown = (await checkSquareCustomer(deps, square, payload.accountId, payload.customerId)) === "unknown";
  } else {
    let stillWorks = false;
    for (const row of await repo.connectionsOfAccount(deps.sql, square.environment, payload.accountId)) {
      const check = await checkConnection(deps, square, row);
      if (check === "removed") run.removed += 1;
      if (check === "unknown") unknown = true;
      if (check === "works") stillWorks = true;
    }
    // Square's own check can still pass a token for some seconds after its message (seen in
    // its test area, 2026-10-20): a token that works is asked about again before it is believed.
    if (stillWorks && event.tries < SQUARE_WORK.recheckTries) unknown = true;
  }
  if (unknown) return "again";
  await webhooks.finishEvent(deps.sql, event, "done", deps.now());
  run.unchanged += 1;
  return "finished";
}

/** Square's kept messages, one at a time. One whose handling fails is put off and counts a try, as one Square could
 *  not answer, and is given up after `maxTries` (M10): never taken again every ten minutes for ever. */
async function takeEvents(deps: PaymentsDeps, square: SquareSettings, run: SquareWorkRun, eventIds: readonly string[] | null, guard: RowGuard): Promise<void> {
  for (let taken = 0; taken < SQUARE_WORK.eventsPerRun; taken++) {
    const event = await webhooks.claimDueSquareEvent(deps.sql, deps.now(), SQUARE_WORK.leaseMs, eventIds);
    if (event === null) break;
    let failed = false;
    try {
      if ((await handleEvent(deps, square, run, event)) === "finished") continue;
    } catch (err) {
      failed = true;
      guard.failed(err, { webhookEventId: event.id });
    }
    if (event.tries + 1 >= SQUARE_WORK.maxTries) {
      await webhooks.finishEvent(deps.sql, event, "failed", deps.now());
      if (failed) deps.log.error({ event: "square.event_given_up", webhookEventId: event.id, failed }, "a kept Square event kept failing; given up");
      else deps.log.error({ event: "square.event_given_up", webhookEventId: event.id }, "Square could not be asked about an event; given up");
      run.givenUp += 1;
    } else {
      const wait = SQUARE_WORK.retryAfterMs[Math.min(event.tries, SQUARE_WORK.retryAfterMs.length - 1)] ?? 60_000;
      await webhooks.deferEvent(deps.sql, event, new Date(deps.now().getTime() + wait), true);
      run.deferred += 1;
    }
  }
}

/** The renewals that are due, each on its own: one that fails stops no other. */
async function renewDue(deps: PaymentsDeps, square: SquareSettings, run: SquareWorkRun, gymIds: readonly string[] | null, guard: RowGuard): Promise<void> {
  for (const row of await repo.claimDueRefreshes(deps.sql, square.environment, deps.now(), SQUARE_WORK.leaseMs, SQUARE_WORK.refreshesPerRun, gymIds)) {
    try {
      const outcome = await renew(deps, square, row);
      if (outcome === "renewed") run.renewed += 1;
      else if (outcome === "removed") run.removed += 1;
      else run.renewalsWaiting += 1;
    } catch (err) {
      guard.failed(err, { gymId: row.gymId });
    }
  }
}

/** `eventIds`: only these events, and `gymIds`: only these gyms' renewals, revokes, card stops and
 *  presses, for a test sharing its database with a real connection (one run days ahead once
 *  marked Kd's own test connection taken off, 2026-10-20); production passes null for both.
 *  Each step runs on its own (M10): one that fails is logged and the next still runs, and the minute ends by
 *  throwing `SquareWorkFailed` once every step has run. */
export async function processSquareWork(deps: PaymentsDeps, eventIds: readonly string[] | null = null, gymIds: readonly string[] | null = null): Promise<SquareWorkRun> {
  const run: SquareWorkRun = {
    removed: 0,
    unchanged: 0,
    deferred: 0,
    givenUp: 0,
    forgotten: 0,
    revokes: { sent: 0, deferred: 0, givenUp: 0 },
    cardStops: { sent: 0, deferred: 0, givenUp: 0 },
    cardSaveChecks: { looked: 0, stopped: 0, deferred: 0, givenUp: 0 },
    customerDeletes: { deleted: 0, kept: 0, deferred: 0, givenUp: 0 },
    renewed: 0,
    renewalsWaiting: 0,
    startsForgotten: 0,
    terminalSaves: { asked: 0, forgotten: 0 },
    terminalPayments: { asked: 0, forgotten: 0 },
    appPayments: { asked: 0, forgotten: 0 },
    cardCharges: { asked: 0, charged: 0, paid: 0, declined: 0 },
    cardRefunds: { asked: 0, looked: 0 },
    madeInSquare: { reads: 0, lostLooks: 0 },
    chargebacks: { reads: 0 },
    failedSteps: [],
  };
  const square = deps.square;
  if (square === null) return run;

  // Each failed step's first failure; the first of them is the error report's cause.
  const causes: unknown[] = [];
  /** A step that throws leaves its part of the run at nothing; one whose rows failed keeps what it did. */
  const step = async <T>(name: string, nothing: T, work: (guard: RowGuard) => Promise<T>): Promise<T> => {
    const rows = rowGuard(deps.log, name);
    let result = nothing;
    let thrown: { err: unknown } | null = null;
    try {
      result = await work(rows);
    } catch (err) {
      thrown = { err };
      deps.log.error({ event: "square.work_step_failed", step: name, ...failureFields(err) }, "a step of the every-minute Square work failed");
    }
    if (rows.count() > 0 || thrown !== null) {
      run.failedSteps.push(name);
      causes.push(rows.count() > 0 || thrown === null ? rows.first() : thrown.err);
    }
    return result;
  };

  await step("events", undefined, (guard) => takeEvents(deps, square, run, eventIds, guard));
  // Before the money steps (M10): a permission that is not renewed in time ends the connection, for every business.
  await step("renewals", undefined, (guard) => renewDue(deps, square, run, gymIds, guard));
  run.revokes = await step("revokes", run.revokes, (guard) => sendOwedRevokes(deps, square, null, 50, gymIds, guard));
  run.cardStops = await step("cardStops", run.cardStops, (guard) => sendOwedCardDisables(deps, square, null, 50, gymIds, guard));
  run.cardSaveChecks = await step("cardSaveChecks", run.cardSaveChecks, (guard) => processCardSaveChecks(deps, square, gymIds, guard));
  run.customerDeletes = await step("customerDeletes", run.customerDeletes, (guard) => sendOwedCustomerDeletes(deps, square, gymIds, guard));
  run.terminalSaves = await step("terminalSaves", run.terminalSaves, (guard) => processTerminalSaves(deps, square, gymIds, guard));
  run.terminalPayments = await step("terminalPayments", run.terminalPayments, (guard) => processTerminalPayments(deps, square, gymIds, guard));
  // Before the card on file is charged: a page paid meanwhile is on its bill first.
  run.appPayments = await step("appPayments", run.appPayments, (guard) => processAppPayments(deps, square, gymIds, guard));
  run.cardCharges = await step("cardCharges", run.cardCharges, (guard) => processCardCharges(deps, square, gymIds, guard));
  run.cardRefunds = await step("cardRefunds", run.cardRefunds, (guard) => processCardRefunds(deps, square, gymIds, guard));
  run.madeInSquare = await step("madeInSquare", run.madeInSquare, (guard) => processMadeInSquare(deps, square, gymIds, guard));
  run.chargebacks = await step("chargebacks", run.chargebacks, (guard) => processChargebacks(deps, square, gymIds, guard));
  run.startsForgotten = await step("startsForgotten", 0, () => repo.forgetExpiredStarts(deps.sql, square.environment, deps.now(), gymIds));
  run.forgotten = await step("forgotten", 0, () => webhooks.forgetOldSquareEvents(deps.sql, new Date(deps.now().getTime() - SQUARE_WORK.keepDays * 24 * 60 * 60 * 1000), 1000));
  if (run.failedSteps.length > 0) throw new SquareWorkFailed(run, causes[0]);
  return run;
}

/** The worker's job each minute: the minute's line whenever it did anything or failed, then a failed minute fails the
 *  job, so it is still reported. `job`: the job's name, for the line; `eventIds` and `gymIds` as `processSquareWork`'s. */
export async function squareMinute(deps: PaymentsDeps, job: string, eventIds: readonly string[] | null = null, gymIds: readonly string[] | null = null): Promise<void> {
  const startedAt = Date.now();
  let run: SquareWorkRun;
  let failed: SquareWorkFailed | null = null;
  try {
    run = await processSquareWork(deps, eventIds, gymIds);
  } catch (err) {
    if (!(err instanceof SquareWorkFailed)) throw err;
    failed = err;
    run = err.run;
  }
  const revokes = run.revokes.sent + run.revokes.deferred + run.revokes.givenUp;
  const cardStops = run.cardStops.sent + run.cardStops.deferred + run.cardStops.givenUp;
  const cardSaveChecks = run.cardSaveChecks.looked + run.cardSaveChecks.deferred + run.cardSaveChecks.givenUp;
  const customerDeletes = run.customerDeletes.deleted + run.customerDeletes.kept + run.customerDeletes.deferred + run.customerDeletes.givenUp;
  const terminalSaves = run.terminalSaves.asked + run.terminalSaves.forgotten;
  const terminalPayments = run.terminalPayments.asked + run.terminalPayments.forgotten;
  const cardCharges = run.cardCharges.asked + run.cardCharges.charged;
  const cardRefunds = run.cardRefunds.asked + run.cardRefunds.looked;
  if (failed !== null || run.removed + run.unchanged + run.deferred + run.givenUp + run.forgotten + revokes + cardStops + cardSaveChecks + customerDeletes + terminalSaves + terminalPayments + cardRefunds + cardCharges + run.renewed + run.renewalsWaiting > 0) {
    deps.log.info({ ...run, durationMs: Date.now() - startedAt, event: "job.finished", job }, "job finished");
  }
  if (failed !== null) throw failed;
}
